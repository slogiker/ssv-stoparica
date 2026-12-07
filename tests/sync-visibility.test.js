const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const helpers = fs.readFileSync(`${__dirname}/../frontend/js/run-storage.js`, 'utf8');
const token = id => 'x.' + Buffer.from(JSON.stringify({id})).toString('base64url') + '.x';
const queue = run => JSON.stringify([{ ownerId:1, requestId:'pending', cas_s:run / 1000 }]);
const auth = fs.readFileSync(`${__dirname}/../frontend/js/auth.js`, 'utf8');
function setup(get) {
  const storage = new Map();
  const c = vm.createContext({ authToken:token(1), atob, history:[], pr:null, apiGet:get, fmtFull: ms => String(ms),
    safeStorage:{local:{set:(k,v)=>storage.set(k,v),get:k=>storage.get(k)||null}},
    refreshRunSummary() { vm.runInContext('history = readAccountRuns(accountId(authToken))', c); },
    localStorage:{setItem:(k,v)=>storage.set(k,v),getItem:k=>storage.get(k)||null},
    document:{getElementById:()=>null}, navigator:{onLine:true}, console:{warn(){}},
    showToast(){}, _TRANSIENT_MSG:'temporary', setTimeout:()=>1, clearTimeout(){} });
  vm.runInContext(helpers,c); vm.runInContext(auth,c); return {c,storage};
}
const fixture = [
 {id:1,datum:'2026-01-01 10:00:00',ekipa:'A',disciplina:'zimska',cas_s:12},
 {id:2,datum:'2026-01-02T10:00:00.000Z',ekipa:'B',disciplina:'letna',cas_s:13}
];
test('sync accepts SQLite and ISO timestamps', async () => {
 const {c}=setup(async()=>fixture); await c.syncRunsFromServer();
 assert.equal(c.history.length,2); assert.equal(c.history[1].datumIso,'2026-01-01T10:00:00.000Z'); assert.equal(c.history[0].datumIso,'2026-01-02T10:00:00.000Z');
});
test('late response cannot replace a different account', async () => {
 let resolve; const {c}=setup(()=>new Promise(r=>resolve=r));
 const pending=c.syncRunsFromServer(); c.authToken=token(2); c.history=[{id:99}]; resolve(fixture); await pending;
 assert.equal(c.history[0].id,99);
});
test('sync preserves locally saved runs added while request is pending', async () => {
 let resolve; const {c,storage}=setup(()=>new Promise(r=>resolve=r));
 const pending=c.syncRunsFromServer(); storage.set('ssv_offline_queue', queue(1000)); resolve(fixture); await pending;
 assert.ok(c.history.some(r=>r.pending && r.ms===1000));
});
test('in-flight local run existing before sync is retained', async () => {
 const {c,storage}=setup(async()=>fixture); storage.set('ssv_offline_queue', queue(1000));
 await c.syncRunsFromServer(); assert.ok(c.history.some(r=>r.pending && r.ms===1000));
});
test('newer sync wins over a late older sync', async () => {
 let resolve; let calls=0; const {c}=setup(()=>++calls === 1 ? new Promise(r=>resolve=r) : Promise.resolve([fixture[1]]));
 const old=c.syncRunsFromServer(); await c.syncRunsFromServer(); resolve([fixture[0]]); await old;
 assert.equal(c.history.length,1); assert.equal(c.history[0].id,2);
});
test('bad response preserves cached runs', async () => {
 const {c,storage}=setup(async()=>[{...fixture[0],datum:'invalid'}]); c.history=[{id:99}]; storage.set('ssv_h_user_1','cached');
 await c.syncRunsFromServer(); assert.equal(c.history[0].id,99); assert.equal(storage.get('ssv_h_user_1'),'cached');
});
