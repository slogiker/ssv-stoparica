const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const token = id => 'x.' + Buffer.from(JSON.stringify({id})).toString('base64url') + '.x';
function app(items, fetch) {
  const store = {ssv_offline_queue: JSON.stringify(items)};
  const ctx = vm.createContext({console, authToken: token(1), atob, fetch, setTimeout: () => 1, clearTimeout(){}, showToast(){}, localStorage:{getItem:k=>store[k] ?? null,setItem:(k,v)=>store[k]=v,removeItem:k=>delete store[k]}});
  vm.runInContext(fs.readFileSync('frontend/js/api.js','utf8'), ctx);
  return {ctx, store};
}
test('flush sends only owned entries and preserves legacy and other users', async () => {
  const sent=[];
  const a=app([{ownerId:1,requestId:'abc',cas_s:1},{ownerId:2,requestId:'def',cas_s:2},{cas_s:3}], async (_,r)=>{sent.push(JSON.parse(r.body));return {ok:true,headers:{get:()=> 'application/json'},json:async()=>({})}});
  await vm.runInContext('flushOfflineQueue()',a.ctx);
  assert.equal(sent.length,1);
  assert.equal(sent[0].request_id,'abc');
  assert.equal(JSON.parse(a.store.ssv_offline_queue).length,2);
});
test('coalesced flush keeps appended records and captures session token', async () => {
  let release, calls=0, authorization;
  const a=app([{ownerId:1,requestId:'abc',cas_s:1}], async (_,r)=>{calls++; authorization=r.headers.Authorization; await new Promise(resolve=>release=resolve); return {ok:true,headers:{get:()=> 'application/json'},json:async()=>({})}});
  const p=vm.runInContext('flushOfflineQueue()',a.ctx);
  const p2=vm.runInContext('flushOfflineQueue()',a.ctx);
  vm.runInContext(`enqueueOfflineRun({ownerId:1,requestId:'new',cas_s:2}); authToken = '${token(2)}'`,a.ctx);
  release(); await Promise.all([p,p2]);
  assert.equal(calls,1);
  assert.equal(authorization,'Bearer '+token(1));
  assert.equal(JSON.parse(a.store.ssv_offline_queue)[0].requestId,'new');
});
test('invalid queue is preserved for recovery', async () => {
  const a=app([], async()=>{throw Error('must not fetch')});
  a.store.ssv_offline_queue='not json';
  await vm.runInContext('flushOfflineQueue()',a.ctx);
  assert.equal(a.store.ssv_offline_queue,'not json');
});
