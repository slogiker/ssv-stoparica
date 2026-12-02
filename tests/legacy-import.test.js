const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { webcrypto } = require('node:crypto');
const auth = fs.readFileSync(`${__dirname}/../frontend/js/auth.js`, 'utf8');
const guest = { id: 1, ms: 12005, ekipa: 'A', disc: 'zimska' };
function session(storage, post, token = 'account-a') {
  const c = vm.createContext({ authToken: token, history: [], crypto: webcrypto,
    offlineOwner: t => t === 'account-a' ? 1 : 2, apiPost: post, syncRunsFromServer() {}, showToast() {},
    document: { getElementById: () => null }, localStorage: {
      getItem: k => storage.get(k) ?? null, setItem: (k,v) => storage.set(k,v), removeItem: k => storage.delete(k)
    }
  });
  vm.runInContext(auth, c);
  c.syncRunsFromServer = () => {};
  return c;
}

test('lost response and reload retry the same legacy run without creating a duplicate', async () => {
  const storage = new Map([['ssv_h', JSON.stringify([guest])]]);
  const server = [];
  async function post(_, body) {
    const existing = body.request_id && server.find(row => row.request_id === body.request_id);
    if (existing) return existing;
    server.push(body);
    if (server.length === 1) throw Error('Response lost after commit');
    return body;
  }
  const first = session(storage, post);
  first.stageGuestRuns('account-a');
  first.checkMigration();
  await first.resolveMigration(true);
  // Normal signed-in sync is free to replace its own cache.
  storage.set('ssv_h', JSON.stringify([{id: 300, ms: 3000}]));
  const reloaded = session(storage, post);
  const prompt = reloaded.checkMigration();
  assert.ok(prompt, 'unconfirmed run should survive reload and account-cache refresh');
  await reloaded.resolveMigration(true);
  await prompt;
  assert.equal(server.length, 1);
  assert.equal(reloaded.checkMigration(), undefined);
});

test('a different account cannot import pending rows and identical times stay distinct', async () => {
  const storage = new Map([['ssv_h', JSON.stringify([guest, {...guest, id:2}])]]);
  const first = session(storage, async () => { throw Error('Offline'); });
  first.stageGuestRuns('account-a');
  first.checkMigration();
  await first.resolveMigration(true);
  const uploaded = [];
  const post = async (_, body, token) => uploaded.push({body, token});
  assert.equal(session(storage, post, 'account-b').checkMigration(), undefined);
  const original = session(storage, post);
  original.checkMigration();
  await original.resolveMigration(true);
  assert.deepEqual(uploaded.map(x => x.token), ['account-a', 'account-a']);
  assert.ok(uploaded.every(x => x.body.request_id && x.body.cas_s === 12.005));
  assert.notEqual(uploaded[0].body.request_id, uploaded[1].body.request_id);
});
