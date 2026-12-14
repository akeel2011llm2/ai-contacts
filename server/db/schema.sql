PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS contacts (
  g_id        TEXT PRIMARY KEY,
  name        TEXT,
  phones      TEXT,               -- JSON: [{value, type}]
  emails      TEXT,               -- JSON: [{value, type}]
  orgs        TEXT,               -- JSON: [{name, title}]
  photo_url   TEXT,
  birthday    TEXT,               -- e.g. "1990-05-14" or "1990"
  biography   TEXT,               -- last known Google-side notes (source of truth for push diff)
  raw_updated_at TEXT,            -- people/updatedAt from Google
  synced_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS notes (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  g_id          TEXT NOT NULL REFERENCES contacts(g_id) ON DELETE CASCADE,
  body          TEXT NOT NULL,
  tags          TEXT NOT NULL DEFAULT '[]',   -- JSON array of strings
  pushed_to_google INTEGER NOT NULL DEFAULT 0,
  created_at    TEXT NOT NULL,
  updated_at    TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_notes_g_id ON notes(g_id);

CREATE TABLE IF NOT EXISTS embeddings (
  entity     TEXT NOT NULL,       -- 'contact' | 'note'
  entity_id  TEXT NOT NULL,
  model      TEXT NOT NULL,
  vector     BLOB NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (entity, entity_id)
);

CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value TEXT
);

CREATE TABLE IF NOT EXISTS sync_state (
  key   TEXT PRIMARY KEY,
  value TEXT
);
