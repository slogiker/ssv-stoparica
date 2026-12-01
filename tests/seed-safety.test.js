'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const backendRequire = require('node:module').createRequire(require('node:path').resolve(__dirname, '../backend/package.json'));
const Database = backendRequire('better-sqlite3');
const { seedDemo } = require('../backend/seed-demo');

function database() {
  const db = new Database(':memory:');
  db.exec(`CREATE TABLE users (id INTEGER PRIMARY KEY, ime TEXT NOT NULL, email TEXT UNIQUE NOT NULL, geslo_hash TEXT NOT NULL, role TEXT DEFAULT 'user');
    CREATE TABLE runs (id INTEGER PRIMARY KEY, user_id INTEGER, ekipa TEXT, disciplina TEXT, cas_s REAL, datum TEXT);`);
  return db;
}

test('default seeding creates no accounts', async () => {
  const db = database();
  await seedDemo(db);
  assert.equal(db.prepare('SELECT count(*) AS n FROM users').get().n, 0);
  db.close();
});

const bcrypt = backendRequire('bcrypt');
async function withEnv(vars, fn) {
  const keys = ['SSV_PREVIEW_FIXTURES', 'SSV_BOOTSTRAP_ADMIN', 'ADMIN_EMAIL', 'ADMIN_PASSWORD', 'TEST_EMAIL', 'TEST_PASSWORD'];
  const old = Object.fromEntries(keys.map(k => [k, process.env[k]]));
  for (const key of keys) delete process.env[key];
  Object.assign(process.env, vars);
  try { await fn(); } finally {
    for (const key of keys) old[key] === undefined ? delete process.env[key] : process.env[key] = old[key];
  }
}

test('credentials alone do not enable bootstrap or preview', async () => withEnv({ADMIN_EMAIL:'a@example.org', ADMIN_PASSWORD:'private-password'}, async () => {
  const db = database(); await seedDemo(db);
  assert.equal(db.prepare('SELECT count(*) n FROM users').get().n, 0); db.close();
}));

test('bootstrap requires both nonblank credentials and creates no account on failure', async () => {
  for (const vars of [{}, {ADMIN_EMAIL:'a@example.org'}, {ADMIN_PASSWORD:'something'}, {ADMIN_EMAIL:' ', ADMIN_PASSWORD:'something'}]) {
    await withEnv({SSV_BOOTSTRAP_ADMIN:'1', ...vars}, async () => {
      const db = database(); await assert.rejects(seedDemo(db), /required/);
      assert.equal(db.prepare('SELECT count(*) n FROM users').get().n, 0); db.close();
    });
  }
});

test('bootstrap creates only configured admin and preserves it on subsequent starts', async () => withEnv({SSV_BOOTSTRAP_ADMIN:'1', ADMIN_EMAIL:'Admin@Example.org', ADMIN_PASSWORD:'private-password'}, async () => {
  const db = database(); await seedDemo(db);
  const row = db.prepare('SELECT * FROM users').get();
  assert.equal(row.email, 'admin@example.org'); assert.equal(row.role, 'admin');
  assert.equal(await bcrypt.compare('private-password', row.geslo_hash), true);
  process.env.ADMIN_PASSWORD = 'changed-password'; await seedDemo(db);
  assert.deepEqual(db.prepare('SELECT * FROM users').get(), row); db.close();
}));

test('bootstrap never elevates or resets an existing account, including case variants', async () => withEnv({SSV_BOOTSTRAP_ADMIN:'1', ADMIN_EMAIL:'user@example.org', ADMIN_PASSWORD:'private-password'}, async () => {
  const db = database(); db.prepare("INSERT INTO users (ime,email,geslo_hash,role) VALUES ('old','User@example.org','old-hash','user')").run();
  const before = db.prepare('SELECT * FROM users').all(); await seedDemo(db);
  assert.deepEqual(db.prepare('SELECT * FROM users').all(), before); db.close();
}));

test('preview adds varied fixtures once, preserves existing runs and never restores deleted fixtures', async () => withEnv({SSV_PREVIEW_FIXTURES:'1', SSV_BOOTSTRAP_ADMIN:'1', ADMIN_EMAIL:'admin@example.org', ADMIN_PASSWORD:'private-password'}, async () => {
  const db = database();
  const hash = await bcrypt.hash('test1234', 12);
  db.prepare("INSERT INTO users (id, ime, email, geslo_hash) VALUES (10, 'test', 'test@ssv.test', ?)").run(hash);
  db.prepare("INSERT INTO runs (user_id, ekipa, disciplina, cas_s, datum) VALUES (10, 'Ročni vnos', 'letna', 31, '2026-01-01')").run();
  await seedDemo(db);
  const user = db.prepare("SELECT * FROM users WHERE email = 'test@ssv.test'").get();
  assert.equal(user.role, 'user'); assert.equal(await bcrypt.compare('test1234', user.geslo_hash), true);
  const stats = db.prepare('SELECT count(*) n, count(DISTINCT ekipa) teams, count(DISTINCT disciplina) discs, count(DISTINCT cas_s) times FROM runs WHERE user_id = ?').get(user.id);
  assert.equal(stats.n, 97);
  assert.equal(stats.teams, 9);
  assert.equal(stats.discs, 2);
  assert.ok(stats.times > 70);
  assert.equal(db.prepare('SELECT ekipa FROM runs WHERE id = 1').get().ekipa, 'Ročni vnos');
  db.prepare('DELETE FROM runs WHERE id > 1').run();
  const before = db.prepare('SELECT * FROM users ORDER BY id').all(); await seedDemo(db);
  assert.deepEqual(db.prepare('SELECT * FROM users ORDER BY id').all(), before);
  assert.equal(db.prepare('SELECT count(*) n FROM runs').get().n, 1); db.close();
}));

test('preview refuses to use demo account as bootstrap admin', async () => withEnv({SSV_PREVIEW_FIXTURES:'1', SSV_BOOTSTRAP_ADMIN:'1', ADMIN_EMAIL:'TEST@ssv.test', ADMIN_PASSWORD:'private-password'}, async () => {
  const db = database(); await assert.rejects(seedDemo(db), /different emails/);
  assert.equal(db.prepare('SELECT count(*) n FROM users').get().n, 0); db.close();
}));
