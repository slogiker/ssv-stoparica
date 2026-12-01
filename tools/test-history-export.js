const assert = require('assert');
const fs = require('fs');
const vm = require('vm');
const { Blob } = require('buffer');
let click, blob, filename;
const document = { readyState: 'loading', addEventListener(type, cb) { if (type === 'DOMContentLoaded') cb(); else if (type === 'click') click = cb; }, createElement() { return { click() { filename = this.download; } }; } };
const ctx = { document, window: {}, Blob, TextEncoder, Uint8Array, DataView, URL: { createObjectURL(b) { blob = b; return 'blob:test'; }, revokeObjectURL() {} }, setTimeout, getHvFiltered: () => [{ id: 1, ekipa: '=Član', disc: 'A,"B', ms: 12345, time: '12.345', datum: 'dan' }], getSortedHv: x => x, showToast() {} };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync('frontend/js/history-export.js', 'utf8'), ctx);
async function run() {
  assert(click, 'delegated export click handler installed');
  const invoke = async format => { click({ target: { closest: () => ({ dataset: { historyExport: format } }) }, preventDefault() {} }); return Buffer.from(await blob.arrayBuffer()); };
  const csv = (await invoke('csv')).toString();
  assert(csv.includes("'=Član")); assert(csv.includes('12.345')); assert(csv.includes('"A,""B"'));
  const xlsx = await invoke('xlsx'); assert.equal(filename, 'ssv-rezultati.xlsx'); assert.equal(xlsx.subarray(0, 2).toString(), 'PK'); fs.writeFileSync('/tmp/ssv-history-test.xlsx', xlsx);
  await invoke('sheets'); assert.equal(filename, 'ssv-rezultati-sheets.csv');
  console.log('history export tests passed');
}
run().catch(e => { console.error(e); process.exitCode = 1; });
