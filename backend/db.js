const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');

const DB_PATH = process.env.DB_PATH || path.join(__dirname, 'data', 'stoparica.db');

// Ensure the parent directory exists - better-sqlite3 throws if it doesn't.
fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });

const db = new Database(DB_PATH);

// Enable WAL mode for better concurrent read performance
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

// Run migrations - idempotent, safe to call on every startup
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    ime         TEXT NOT NULL,
    email       TEXT UNIQUE NOT NULL,
    geslo_hash  TEXT NOT NULL,
    role        TEXT DEFAULT 'user',
    created_at  DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS runs (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id     INTEGER REFERENCES users(id),
    ekipa       VARCHAR(50),
    disciplina  TEXT CHECK(disciplina IN ('zimska', 'letna')),
    cas_s       REAL NOT NULL,
    datum       DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS devices (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id       INTEGER REFERENCES users(id),
    svc_uuid      TEXT NOT NULL,
    char_uuid     TEXT NOT NULL,
    friendly_name TEXT,
    created_at    DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  -- Indexes for the most common query patterns
  CREATE INDEX IF NOT EXISTS idx_runs_user_datum    ON runs    (user_id, datum DESC);
  CREATE INDEX IF NOT EXISTS idx_runs_user_cas      ON runs    (user_id, cas_s);
  CREATE INDEX IF NOT EXISTS idx_devices_user       ON devices (user_id);
`);

try {
  db.prepare("ALTER TABLE users ADD COLUMN role TEXT DEFAULT 'user'").run();
} catch (e) {
  // Ignore if column already exists
}

try {
  db.prepare("ALTER TABLE devices ADD COLUMN svc_uuid TEXT NOT NULL DEFAULT ''").run();
} catch (e) {
  // Ignore if column already exists
}

try {
  db.prepare("ALTER TABLE devices ADD COLUMN char_uuid TEXT NOT NULL DEFAULT ''").run();
} catch (e) {
  // Ignore if column already exists
}

try {
  db.prepare("UPDATE devices SET svc_uuid = uuid WHERE (svc_uuid IS NULL OR svc_uuid = '') AND uuid IS NOT NULL").run();
} catch (e) {
  // Ignore if uuid column doesn't exist
}

try {
  db.prepare("ALTER TABLE devices DROP COLUMN uuid").run();
} catch (e) {
  // Ignore if uuid column does not exist
}

// Migrate old databases before creating the per-owner idempotency index.
if (!db.prepare("PRAGMA table_info(runs)").all().some(column => column.name === 'request_id')) {
  db.prepare('ALTER TABLE runs ADD COLUMN request_id TEXT').run();
}
db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_runs_user_request ON runs(user_id, request_id) WHERE request_id IS NOT NULL');

module.exports = db;
