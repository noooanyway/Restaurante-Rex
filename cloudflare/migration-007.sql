-- One additional person. A replacement always gets a new id, including after revocation.
CREATE TABLE IF NOT EXISTS staff_access (
  slot INTEGER PRIMARY KEY CHECK (slot=1),
  id TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('invited','pending','active')),
  invite_hash TEXT,
  expires_at INTEGER,
  verification TEXT,
  credential_id TEXT,
  public_key TEXT,
  counter INTEGER NOT NULL DEFAULT 0,
  last_login INTEGER,
  CHECK ((state='active' AND expires_at IS NULL) OR (state!='active' AND expires_at IS NOT NULL)),
  CHECK ((state='invited' AND invite_hash IS NOT NULL) OR
         (state!='invited' AND invite_hash IS NULL AND credential_id IS NOT NULL AND public_key IS NOT NULL))
);

CREATE TABLE IF NOT EXISTS staff_challenges (
  challenge TEXT PRIMARY KEY,
  purpose TEXT NOT NULL CHECK (purpose IN ('register','login')),
  access_id TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  FOREIGN KEY (access_id) REFERENCES staff_access(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_staff_challenge_expiry ON staff_challenges(expires_at);
