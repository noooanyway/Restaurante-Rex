-- Leave earlier confirmed reservations and personal data intact.
ALTER TABLE reservations ADD COLUMN walk_in INTEGER NOT NULL DEFAULT 0 CHECK(walk_in IN (0,1));
ALTER TABLE reservations ADD COLUMN service_end INTEGER CHECK(service_end BETWEEN 0 AND 1439);
ALTER TABLE reservations ADD COLUMN created_at INTEGER;
UPDATE reservations SET created_at=coalesce((
  SELECT min(created_at) FROM reservation_history h WHERE h.reservation_id=reservations.id
),unixepoch()) WHERE created_at IS NULL;
CREATE TRIGGER reservation_timestamp AFTER INSERT ON reservations WHEN NEW.created_at IS NULL BEGIN
  UPDATE reservations SET created_at=unixepoch() WHERE id=NEW.id;
END;

ALTER TABLE service_settings ADD COLUMN minNotice INTEGER NOT NULL DEFAULT 60;
ALTER TABLE service_settings ADD COLUMN maxDays INTEGER NOT NULL DEFAULT 60;
ALTER TABLE service_settings ADD COLUMN grace INTEGER NOT NULL DEFAULT 15;
ALTER TABLE service_settings ADD COLUMN warnAfter INTEGER NOT NULL DEFAULT 10;
ALTER TABLE service_settings ADD COLUMN urgentAfter INTEGER NOT NULL DEFAULT 30;
ALTER TABLE service_settings ADD COLUMN buffer INTEGER NOT NULL DEFAULT 0;
ALTER TABLE service_settings ADD COLUMN pendingHours INTEGER NOT NULL DEFAULT 24;
ALTER TABLE service_settings ADD COLUMN retentionDays INTEGER NOT NULL DEFAULT 90;
CREATE TABLE privacy_runs (slot INTEGER PRIMARY KEY, last_run INTEGER NOT NULL, removed INTEGER NOT NULL);

DROP TRIGGER IF EXISTS service_settings_audit;
CREATE TRIGGER service_settings_audit AFTER UPDATE ON service_settings BEGIN
  INSERT INTO settings_history(actor,settings) VALUES(NEW.changed_by,
    json_object('duration',NEW.duration,'closedDays',json(NEW.closedDays),'lunchStart',NEW.lunchStart,
      'lunchEnd',NEW.lunchEnd,'dinnerStart',NEW.dinnerStart,'dinnerEnd',NEW.dinnerEnd,
      'minNotice',NEW.minNotice,'maxDays',NEW.maxDays,'grace',NEW.grace,'warnAfter',NEW.warnAfter,
      'urgentAfter',NEW.urgentAfter,'buffer',NEW.buffer,'pendingHours',NEW.pendingHours,'retentionDays',NEW.retentionDays));
END;
DROP TRIGGER IF EXISTS reservation_history_created;
CREATE TRIGGER reservation_history_created AFTER INSERT ON reservations BEGIN
  INSERT INTO reservation_history(reservation_id,action) VALUES(NEW.id,
    CASE WHEN NEW.walk_in=1 THEN 'Grupo sentado sem reserva' ELSE 'Pedido registado' END);
END;
CREATE TRIGGER reservation_history_duration AFTER UPDATE OF duration ON reservations
WHEN NEW.duration IS NOT OLD.duration BEGIN
  INSERT INTO reservation_history(reservation_id,action,actor)
    VALUES(NEW.id,'Duração alterada para ' || NEW.duration || ' min',NEW.changed_by);
END;
