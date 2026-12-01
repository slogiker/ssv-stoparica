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
  const teams = ['Člani A', 'Člani B', 'Članice A', 'Članice B', 'Mladinci', 'Mladinke', 'Veterani', 'PGD Šentjur'];
  const daysAgo = [0, 1, 2, 4, 6, 9, 14, 21, 29, 65, 180, 400];
  // Mark the batch independently of run rows: deletions in the preview stay deleted.
  db.exec('CREATE TABLE IF NOT EXISTS preview_fixture_batches (user_id INTEGER NOT NULL, batch TEXT NOT NULL, PRIMARY KEY (user_id, batch))');
  const mark = db.prepare('INSERT OR IGNORE INTO preview_fixture_batches (user_id, batch) VALUES (?, ?)');
  const insert = db.prepare('INSERT INTO runs (user_id, ekipa, disciplina, cas_s, datum) VALUES (?, ?, ?, ?, ?)');
  db.transaction(() => {
    if (!mark.run(userId, 'history-filter-demo-v2').changes) return;
    const now = Date.now();
    daysAgo.forEach((days, dayIndex) => {
      const date = new Date(now);
      date.setDate(date.getDate() - days);
      teams.forEach((team, teamIndex) => {
        const index = dayIndex * teams.length + teamIndex;
        const isSummer = (dayIndex + teamIndex) % 2 === 0;
        const time = (isSummer ? 34 : 24) + ((index * 197) % 1709) / 100;
        insert.run(userId, team, isSummer ? 'letna' : 'zimska', time, date.toISOString());
      });
    });
  })();
}

module.exports = { seedDemo };
