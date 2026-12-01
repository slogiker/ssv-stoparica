'use strict';
const express = require('express');
const db = require('../db');
const { requireAdmin } = require('../middleware');
const { DEFAULT, validate } = require('../audio-preset');
const router = express.Router();
db.exec(`CREATE TABLE IF NOT EXISTS pause_cue_versions (
 id INTEGER PRIMARY KEY AUTOINCREMENT, phase TEXT NOT NULL CHECK(phase IN ('begin','end')),
 preset TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, user_id INTEGER REFERENCES users(id) ON DELETE SET NULL
)`);
const validPhase = d => d === 'begin' || d === 'end';
const latest = db.prepare('SELECT id, preset FROM pause_cue_versions WHERE phase = ? ORDER BY id DESC LIMIT 1');
const insert = db.prepare('INSERT INTO pause_cue_versions (phase, preset, user_id) VALUES (?, ?, ?)');
function effective(d) {
 const row = latest.get(d);
 if (!row) return { version: 0, preset: {...DEFAULT[d]} };
 return {version: row.id, preset: validate(JSON.parse(row.preset))};
}
router.get('/:phase', (req, res) => {
 res.set('Cache-Control', 'no-store');
 if (!validPhase(req.params.phase)) return res.status(404).json({napaka:'Neznana faza premora'});
 try { res.json(effective(req.params.phase)); } catch (_) { res.status(500).json({napaka:'Neveljavne nastavitve zvoka'}); }
});
router.put('/:phase', requireAdmin, (req, res) => {
 const d = req.params.phase;
 if (!validPhase(d)) return res.status(404).json({napaka:'Neznana faza premora'});
 try {
  const {preset, baseVersion} = req.body || {};
  if (!Number.isSafeInteger(baseVersion) || baseVersion < 0 || Object.keys(req.body).sort().join(',') !== 'baseVersion,preset') throw new Error('Invalid request');
  const clean = validate(preset);
  const save = db.transaction(() => {
   if (effective(d).version !== baseVersion) return null;
   const result = insert.run(d, JSON.stringify(clean), req.user.id);
   return {version:Number(result.lastInsertRowid), preset:clean};
  });
  const result = save();
  if (!result) return res.status(409).json({napaka:'Nastavitve so se spremenile. Znova naložite.'});
  res.set('Cache-Control','no-store').json(result);
 } catch (_) { res.status(400).json({napaka:'Neveljavne nastavitve zvoka'}); }
});
router.get('/:phase/history', requireAdmin, (req, res) => {
 if (!validPhase(req.params.phase)) return res.sendStatus(404);
 const rows = db.prepare('SELECT id, preset, created_at FROM pause_cue_versions WHERE phase = ? ORDER BY id DESC LIMIT 100').all(req.params.phase);
 res.set('Cache-Control','no-store').json(rows.map(r => ({version:r.id, preset:validate(JSON.parse(r.preset)), created_at:r.created_at})));
});
module.exports = router;
