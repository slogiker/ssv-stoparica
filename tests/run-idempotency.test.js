const {test} = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const {DatabaseSync} = require('node:sqlite');
function setup() {
  class Database extends DatabaseSync { constructor(){super(':memory:')} pragma(s){this.exec('PRAGMA '+s)} }
  const load=(file, deps, extra={})=>{ const module={exports:{}}; vm.runInNewContext(fs.readFileSync(file,'utf8'),{module, exports:module.exports, require:n=>deps[n] || require(n), process:{env:{DB_PATH:'/tmp/ssv-queue-test-memory/db'}}, __dirname:'/tmp', ...extra}); return module.exports; };
  const db=load('backend/db.js',{'better-sqlite3':Database});
  db.prepare("INSERT INTO users (ime,email,geslo_hash) VALUES ('a','a','x'),('b','b','x')").run();
  let post;
  const router={get(){},delete(){},post(path,fn){post=fn}};
  load('backend/routes/runs.js',{express:{Router:()=>router},'../db':db});
  return { db, send(user,body){ const res={statusCode:200,status(n){this.statusCode=n;return this},json(x){this.body=x;return this}}; post({user:{id:user},body},res); return res; }};
}
test('request ids deduplicate per owner and reject conflicting reuse',()=>{
  const a=setup(), body={cas_s:1,request_id:'abc'};
  const first=a.send(1,body), retry=a.send(1,body), other=a.send(2,body);
  assert.equal(first.statusCode,201);
  assert.equal(retry.body.id,first.body.id);
  assert.notEqual(other.body.id,first.body.id);
  assert.equal(a.send(1,{...body,cas_s:2}).statusCode,409);
  assert.equal(a.db.prepare('select count(*) n from runs').get().n,2);
});
