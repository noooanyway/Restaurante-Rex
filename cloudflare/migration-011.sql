-- One optional discoverable passkey for the owner. Only a public key is held here.
-- Re-enrolment always issues a fresh random user handle.
CREATE TABLE IF NOT EXISTS owner_passkey (
  slot INTEGER PRIMARY KEY CHECK(slot=1),
  id TEXT NOT NULL UNIQUE,
  credential_id TEXT NOT NULL UNIQUE,
  public_key TEXT NOT NULL,
  counter INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);

-- A recent two-factor check only authorises enrolment in the same session.
CREATE TABLE IF NOT EXISTS owner_enrolments (
  session_id TEXT PRIMARY KEY REFERENCES admin_sessions(id) ON DELETE CASCADE,
  challenge TEXT NOT NULL UNIQUE,
  user_id TEXT NOT NULL,
  origin TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);

-- One challenge covers both eligible accounts and is consumed just once.
-- The browser receives neither an account list nor any credential identifiers.
CREATE TABLE IF NOT EXISTS passkey_logins (
  challenge TEXT PRIMARY KEY,
  owner_id TEXT,
  manager_id TEXT,
  origin TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_passkey_login_expiry ON passkey_logins(expires_at);
