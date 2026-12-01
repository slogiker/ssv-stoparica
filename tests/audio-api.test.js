'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const {createRequire} = require('node:module');
const backend = createRequire(path.join(__dirname,'../backend/package.json'));
const express = backend('express'), jwt = backend('jsonwebtoken');
const {DEFAULT} = require('../backend/audio-preset');
test('public read, DB-backed admin writes, conflict and revision history', async () => {
 const dir = fs.mkdtempSync(path.join(process.env.AUDIO_TEST_TMP || os.tmpdir(),'ssv-audio-'));
 process.env.DB_PATH = path.join(dir,'test.db'); process.env.JWT_SECRET = 'test-secret';
 const db = require('../backend/db');
 const add = db.prepare('INSERT INTO users (ime,email,geslo_hash,role) VALUES (?,?,?,?)');
 const admin = Number(add.run('Admin','admin@example.test','x','admin').lastInsertRowid);
 const user = Number(add.run('User','user@example.test','x','user').lastInsertRowid);
 const app = express(); app.use(express.json()); app.use('/api/audio-presets',require('../backend/routes/audio-presets'));
 const server = app.listen(0,'127.0.0.1'); await new Promise(resolve=>server.once('listening',resolve));
 const url = `http://127.0.0.1:${server.address().port}/api/audio-presets/letna`;
 const request = async (method='GET', token, body) => {const r=await fetch(url,{method,headers:{...(token?{Authorization:`Bearer ${token}`} : {}),...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});return [r.status,await r.json()];};
 const token = id => jwt.sign({id,role:'admin'},process.env.JWT_SECRET);
 try {
  assert.deepEqual(await request(),[200,{version:0,preset:DEFAULT}]);
  const body={baseVersion:0,preset:{...DEFAULT,gain:.5}};
  assert.equal((await request('PUT',null,body))[0],401);
  assert.equal((await request('PUT',token(user),body))[0],403);
  const [status,saved]=await request('PUT',token(admin),body); assert.equal(status,200); assert.equal(saved.preset.gain,.5);
  assert.deepEqual(await request(),[200,saved]);
  assert.equal((await request('PUT',token(admin),body))[0],409);
  assert.equal((await request('PUT',token(admin),{baseVersion:saved.version,preset:{...DEFAULT,gain:2}}))[0],400);
  assert.equal((await request('PUT',token(admin),{baseVersion:saved.version,preset:DEFAULT}))[0],200);
  const history=await fetch(url+'/history',{headers:{Authorization:`Bearer ${token(admin)}`}}); assert.equal(history.status,200); assert.equal((await history.json()).length,2);
  db.prepare('UPDATE users SET role=? WHERE id=?').run('user',admin);
  assert.equal((await request('PUT',token(admin),body))[0],403);
 } finally { await new Promise(resolve=>server.close(resolve)); db.close(); fs.rmSync(dir,{recursive:true,force:true}); }
});
