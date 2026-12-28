-- Existing bookings retain the 60-minute duration in effect at creation.
ALTER TABLE reservations ADD COLUMN duration INTEGER NOT NULL DEFAULT 60 CHECK(duration BETWEEN 30 AND 180);
ALTER TABLE reservations ADD COLUMN service_state TEXT CHECK(service_state IN ('arrived','seated','completed','no_show'));
ALTER TABLE reservations ADD COLUMN service_start INTEGER CHECK(service_start BETWEEN 0 AND 1439);
ALTER TABLE reservations ADD COLUMN changed_by TEXT;
ALTER TABLE reservations ADD COLUMN request_key TEXT;
ALTER TABLE reservations ADD COLUMN request_hash TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_reservations_request ON reservations(request_key) WHERE request_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_reservations_pending ON reservations(status,date);

CREATE TABLE IF NOT EXISTS service_settings (
  slot INTEGER PRIMARY KEY CHECK(slot=1),
  version INTEGER NOT NULL DEFAULT 1,
  closedDays TEXT NOT NULL DEFAULT '[1]',
  duration INTEGER NOT NULL DEFAULT 60,
  lunchStart TEXT NOT NULL DEFAULT '12:00',
  lunchEnd TEXT NOT NULL DEFAULT '15:00',
  dinnerStart TEXT NOT NULL DEFAULT '19:00',
  dinnerEnd TEXT NOT NULL DEFAULT '22:00',
  changed_by TEXT
);
INSERT OR IGNORE INTO service_settings(slot) VALUES(1);
CREATE TABLE IF NOT EXISTS settings_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT, actor TEXT NOT NULL, settings TEXT NOT NULL,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE TRIGGER IF NOT EXISTS service_settings_audit AFTER UPDATE ON service_settings BEGIN
  INSERT INTO settings_history(actor,settings) VALUES(NEW.changed_by,
    json_object('duration',NEW.duration,'closedDays',json(NEW.closedDays),'lunchStart',NEW.lunchStart,
                'lunchEnd',NEW.lunchEnd,'dinnerStart',NEW.dinnerStart,'dinnerEnd',NEW.dinnerEnd));
END;
-- Keep existing status, group, table and contact triggers; attach the authenticated actor in the same statement.
CREATE TRIGGER IF NOT EXISTS history_operator AFTER INSERT ON reservation_history WHEN NEW.actor IS NULL BEGIN
  UPDATE reservation_history SET actor=(SELECT changed_by FROM reservations WHERE id=NEW.reservation_id) WHERE id=NEW.id;
END;
CREATE TRIGGER IF NOT EXISTS service_audit AFTER UPDATE OF service_state ON reservations
WHEN NEW.service_state IS NOT OLD.service_state BEGIN
  INSERT INTO reservation_history(reservation_id,action,actor) VALUES(NEW.id,
    CASE NEW.service_state
      WHEN 'arrived' THEN 'Chegou'
      WHEN 'seated' THEN 'Grupo sentado'
      WHEN 'completed' THEN 'Visita concluída'
      WHEN 'no_show' THEN 'Não compareceu'
      ELSE 'Voltou a confirmada' END, NEW.changed_by);
END;
