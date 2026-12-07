'use strict';

const router = require('express').Router();
const db = require('../db');
const { requireAdmin } = require('../middleware');
const { normalize, original } = require('../audio-preset');

// Keep the existing table and version IDs from installations with the two-cue editor.
db.exec(`CREATE TABLE IF NOT EXISTS pause_cue_versions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  phase TEXT NOT NULL CHECK(phase IN ('begin','end')),
  preset TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL
)`);
const versions = db.prepare(`
  SELECT id AS version, preset, created_at FROM pause_cue_versions
  WHERE phase = 'begin' ORDER BY id DESC LIMIT ?
`);
const insert = db.prepare("INSERT INTO pause_cue_versions (phase, preset, user_id) VALUES ('begin', ?, ?)");

function readVersion(row) {
  try {
    const preset = normalize(JSON.parse(row.preset));
    return preset ? { ...row, preset } : null;
  } catch {
    return null;
  }
}

function current() {
  const [row] = versions.all(1);
  if (!row) return { version: 0, preset: original };
  // Preserve optimistic locking even if a stored row is damaged.
  return readVersion(row) || { version: row.version, preset: original };
}

const save = db.transaction((preset, baseVersion, userId) => {
  const active = current();
  if (active.version !== baseVersion) return null;
  const { lastInsertRowid } = insert.run(JSON.stringify(preset), userId);
  return { version: Number(lastInsertRowid), preset };
});

router.use((req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});
router.get('/begin', (req, res) => {
  const { preset, version } = current();
  res.json({ preset, version });
});
router.get('/begin/history', requireAdmin, (req, res) => {
  res.json(versions.all(100).map(readVersion).filter(Boolean));
});
router.put('/begin', requireAdmin, (req, res) => {
  const { preset, baseVersion } = req.body || {};
  const clean = normalize(preset);
  if (!clean || !Number.isSafeInteger(baseVersion) || baseVersion < 0) {
    return res.status(400).json({ napaka: 'Neveljavne nastavitve zvoka.' });
  }
  const result = save.immediate(clean, baseVersion, req.user.id);
  if (!result) return res.status(409).json({ napaka: 'Skupni zvok se je spremenil. Pred objavo ga znova naložite.' });
  res.json(result);
});
router.use((req, res) => res.status(404).json({ napaka: 'Neznan zvok premora.' }));

module.exports = router;
