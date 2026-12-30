-- Apply once as a single D1 import. The existing password, TOTP, optional
-- owner_passkey and staff_id IS NULL sessions belong to the technical admin.
-- Existing invitations / staff never acquire new permissions implicitly.
ALTER TABLE passkey_logins ADD COLUMN staff_ids TEXT;
CREATE TABLE staff_next (
  slot INTEGER PRIMARY KEY,
  id TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('invited','pending','active')),
  invite_hash TEXT UNIQUE,
  expires_at INTEGER,
  verification TEXT,
  credential_id TEXT UNIQUE,
  public_key TEXT UNIQUE,
  counter INTEGER NOT NULL DEFAULT 0,
  last_login INTEGER,
  role TEXT NOT NULL DEFAULT 'manager' CHECK(role IN ('owner','manager')),
  CHECK ((state='active' AND expires_at IS NULL) OR (state!='active' AND expires_at IS NOT NULL)),
  CHECK ((state='invited' AND invite_hash IS NOT NULL) OR
         (state!='invited' AND invite_hash IS NULL AND credential_id IS NOT NULL AND public_key IS NOT NULL))
);
INSERT INTO staff_next SELECT *, 'manager' FROM staff_access;
-- DROP triggers ON DELETE CASCADE even with deferred FK checks. Save the
-- dependent rows in this transaction. Technical sessions stay in place.
CREATE TABLE saved_challenges AS SELECT * FROM staff_challenges;
CREATE TABLE saved_sessions AS SELECT * FROM admin_sessions WHERE staff_id IS NOT NULL;
DROP TABLE staff_access;
ALTER TABLE staff_next RENAME TO staff_access;
CREATE UNIQUE INDEX one_restaurant_owner ON staff_access(role) WHERE role='owner';
INSERT INTO staff_challenges SELECT * FROM saved_challenges;
INSERT INTO admin_sessions SELECT * FROM saved_sessions;
DROP TABLE saved_challenges;
DROP TABLE saved_sessions;
