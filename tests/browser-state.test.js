const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { test } = require('node:test');

function load(script, globals) {
  const context = vm.createContext({ ...globals, console: { log() {} } });
  vm.runInContext(fs.readFileSync(`${__dirname}/../frontend/js/${script}.js`, 'utf8'), context);
  return context;
}

test('account menu recognizes the role claim used by the backend', () => {
  const authToken = `header.${Buffer.from(JSON.stringify({ role: 'admin' })).toString('base64url')}.signature`;
  const context = load('auth', { authToken, window: { atob } });
  assert.equal(context.getRoleFromToken(), 'admin');
});

test('failed notification subscription releases the connection and can be retried', async () => {
  let fail = true;
  let cleanup = 0;
  const char = { startNotifications: async () => { if (fail) throw new Error('subscription failed'); }, addEventListener() {}, removeEventListener() {} };
  const gatt = {
    connected: false,
    async connect() { this.connected = true; return this; },
    async getPrimaryService() { return { getCharacteristic: async () => char }; },
    disconnect() { this.connected = false; cleanup++; }
  };
  const context = load('ble', {
    bleDevice: { name: 'SSV test', gatt, removeEventListener() {}, addEventListener() {} },
    bleChar: null, bleServer: null,
    navigator: {}, window: { location: { search: '' } }, URLSearchParams,
    DEFAULT_SVC: 'svc', DEFAULT_CHR: 'chr', savedDevices: [],
    _reconnectAttempts: 0, _reconnectDelay: 2000, _reconnectCountdownInterval: null,
    localStorage: { setItem() {}, getItem() { return null; } }, sessionStorage: { getItem() { return null; } },
    document: { getElementById() { return null; } }, startRssiWatch() {}, clearSignalUI() {}
  });
  const rejected = assert.rejects(context.bleGattConnect('svc', 'chr'), /subscription failed/);
  await rejected;
  assert.equal(context.bleChar, null);
  assert.equal(context.bleServer, null);
  assert.equal(cleanup, 1);
  fail = false;
  await context.bleGattConnect('svc', 'chr');
  assert.equal(context.bleChar, char);
});
