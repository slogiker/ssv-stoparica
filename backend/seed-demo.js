'use strict';
const bcrypt = require('bcrypt');

async function seedDemo(db) {
  const adminEmail = (process.env.ADMIN_EMAIL || 'admin@ssv.test').trim().toLowerCase();
  const testEmail  = process.env.TEST_EMAIL  || 'test@ssv.test';
  const adminPass  = process.env.ADMIN_PASSWORD;
  const testPass   = process.env.TEST_PASSWORD  || 'test1234';

  // Only insert Admin if they don't exist
  const admin = db.prepare("SELECT id FROM users WHERE email = ?").get(adminEmail);
  if (!admin && adminPass) {
    const adminHash = await bcrypt.hash(adminPass, 12);
    db.prepare("INSERT INTO users (ime, email, geslo_hash, role) VALUES ('admin', ?, ?, 'admin')").run(adminEmail, adminHash);
    console.log('[seed-demo] Created admin user.');
  }

  // Only insert Test if they don't exist
  const test = db.prepare("SELECT id FROM users WHERE email = ?").get(testEmail);
  if (!test) {
    const testHash = await bcrypt.hash(testPass, 12);
    db.transaction(() => {
      const { lastInsertRowid: userId } = db.prepare(
        "INSERT INTO users (ime, email, geslo_hash) VALUES ('test', ?, ?)"
      ).run(testEmail, testHash);
      const insert = db.prepare('INSERT INTO runs (user_id, ekipa, disciplina, cas_s, datum) VALUES (?, ?, ?, ?, ?)');
      for (let i = 0; i < 50; i++) {
        const discipline = i % 2 ? 'letna' : 'zimska';
        const time = (i % 2 ? 43 : 26) + i * 0.06 + ((i * 13) % 17) / 10;
        const date = new Date(Date.now() - i * 86400000).toISOString().slice(0, 19).replace('T', ' ');
        insert.run(userId, i % 3 ? 'Člani-A' : 'Člani-B', discipline, time, date);
      }
    })();
    console.log('[seed-demo] Created test user.');
  }
}

module.exports = { seedDemo };
