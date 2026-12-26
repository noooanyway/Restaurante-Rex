-- A session id is a revocation handle, never a bearer credential.
CREATE TABLE IF NOT EXISTS admin_sessions (
  id TEXT PRIMARY KEY,
  staff_id TEXT REFERENCES staff_access(id) ON DELETE CASCADE,
  device TEXT NOT NULL,
  started_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  last_activity INTEGER NOT NULL,
  seen_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_session_staff ON admin_sessions(staff_id);
CREATE INDEX IF NOT EXISTS idx_session_expiry ON admin_sessions(expires_at);

-- Keep the latest sign-in visible after closing the owner's last session.
-- The invited person's equivalent field is staff_access.last_login.
CREATE TABLE IF NOT EXISTS owner_login (
  slot INTEGER PRIMARY KEY CHECK(slot=1),
  last_login INTEGER NOT NULL
);
