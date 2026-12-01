'use strict';
const bcrypt = require('bcrypt');

async function seedDemo(db) {
  const adminEmail = process.env.ADMIN_EMAIL || 'admin@ssv.test';
  const testEmail  = process.env.TEST_EMAIL  || 'test@ssv.test';
  const adminPass  = process.env.ADMIN_PASSWORD || 'admin-password';
  const testPass   = process.env.TEST_PASSWORD  || 'test1234';

  // Only insert Admin if they don't exist
  const admin = db.prepare("SELECT id FROM users WHERE email = ?").get(adminEmail);
  if (!admin) {
    const adminHash = await bcrypt.hash(adminPass, 12);
    db.prepare("INSERT INTO users (ime, email, geslo_hash, role) VALUES ('admin', ?, ?, 'admin')").run(adminEmail, adminHash);
    console.log('[seed-demo] Created admin user.');
  } else {
    // Ensure admin role is set
    db.prepare("UPDATE users SET role = 'admin' WHERE id = ?").run(admin.id);
  }

  // Only insert Test if they don't exist
  const test = db.prepare("SELECT id FROM users WHERE email = ?").get(testEmail);
  if (!test) {
    const testHash = await bcrypt.hash(testPass, 12);
    db.prepare(
      "INSERT INTO users (ime, email, geslo_hash) VALUES ('test', ?, ?)"
    ).run(testEmail, testHash);
    console.log('[seed-demo] Created test user.');
  }

  if (process.env.SSV_PREVIEW_FIXTURES === '1') {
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
