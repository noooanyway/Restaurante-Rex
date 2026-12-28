-- Only in the dedicated BACKUPS database, never in the reservations database.
CREATE TABLE IF NOT EXISTS backup_state (
  kind TEXT PRIMARY KEY CHECK(kind IN ('local','remote')),
  last_attempt INTEGER NOT NULL,
  last_success INTEGER,
  failed INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS backup_snapshots (
  stamp INTEGER PRIMARY KEY,
  digest TEXT NOT NULL,
  parts INTEGER NOT NULL,
  verified INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS backup_chunks (
  stamp INTEGER NOT NULL REFERENCES backup_snapshots(stamp) ON DELETE CASCADE,
  seq INTEGER NOT NULL,
  chunk TEXT NOT NULL,
  PRIMARY KEY (stamp,seq)
);
