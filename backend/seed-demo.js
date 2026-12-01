'use strict';
const bcrypt = require('bcrypt');

async function seedDemo(db) {
  const preview = process.env.SSV_PREVIEW_FIXTURES === '1';
  const bootstrap = process.env.SSV_BOOTSTRAP_ADMIN === '1';
  const adminEmail = process.env.ADMIN_EMAIL;
  const adminPass = process.env.ADMIN_PASSWORD;
  if (bootstrap && (!adminEmail || !adminEmail.trim() || !adminPass || !adminPass.trim())) {
    throw new Error('ADMIN_EMAIL and ADMIN_PASSWORD are required for admin bootstrap');
  }
  if (preview && bootstrap && adminEmail.trim().toLowerCase() === 'test@ssv.test') {
    throw new Error('Preview admin and demo user must have different emails');
  }
  if (bootstrap) {
    const email = adminEmail.trim().toLowerCase();
    const existing = db.prepare('SELECT id FROM users WHERE lower(email) = ?').get(email);
    if (!existing) {
      const hash = await bcrypt.hash(adminPass, 12);
      // A concurrently created account must never be promoted or overwritten.
      db.prepare("INSERT OR IGNORE INTO users (ime, email, geslo_hash, role) VALUES ('admin', ?, ?, 'admin')").run(email, hash);
    }
  }

  if (preview) {
    const testEmail = 'test@ssv.test';
    const existing = db.prepare('SELECT id FROM users WHERE lower(email) = ?').get(testEmail);
    if (!existing) {
      const hash = await bcrypt.hash('test1234', 12);
      db.prepare("INSERT OR IGNORE INTO users (ime, email, geslo_hash) VALUES ('test', ?, ?)").run(testEmail, hash);
    }
    const user = db.prepare("SELECT id FROM users WHERE email = ? AND role = 'user'").get(testEmail);
    if (user) seedPreviewRuns(db, user.id);
  }
}

function seedPreviewRuns(db, userId) {
  const teams = ['Člani A', 'Člani B', 'Članice A', 'Mladinci'];
  const counts = db.prepare('SELECT COUNT(*) AS count FROM runs WHERE user_id = ?');
  const insert = db.prepare('INSERT INTO runs (user_id, ekipa, disciplina, cas_s, datum) VALUES (?, ?, ?, ?, ?)');
  db.transaction(() => {
    if (counts.get(userId).count) return;
    const now = Date.now();
    for (let i = 0; i < 60; i++) {
      const date = new Date(now - i * 18 * 3600000).toISOString();
      insert.run(userId, teams[i % teams.length], i % 3 === 0 ? 'letna' : 'zimska', 26 + ((i * 197) % 1331) / 100, date);
    }
  })();
}

module.exports = { seedDemo };
