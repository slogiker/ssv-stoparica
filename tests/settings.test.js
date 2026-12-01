const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
function app(saved = {}) {
  const store = {...saved};
  const elements = {};
  const context = vm.createContext({console, localStorage: {getItem: k => store[k] ?? null, setItem: (k,v) => store[k] = String(v)}, document: {getElementById: id => elements[id] ||= {value:'', textContent:'', className:'', style:{}}, querySelectorAll: () => []}, window: {addEventListener(){}, matchMedia(){return {matches:false}}}, navigator:{}, setTimeout, clearTimeout, requestAnimationFrame(){}, cancelAnimationFrame(){}});
  for (const f of ['state','ui','timer']) vm.runInContext(fs.readFileSync(`frontend/js/${f}.js`, 'utf8'), context);
  return {context, store, elements, run: s => vm.runInContext(s, context)};
}
test('pause defaults to existing 2.5 seconds and persists bounded values', () => {
  const a = app();
  assert.equal(a.run('pripravaPauseSeconds'), 2.5);
  a.run('setPripravaPause(8)');
  assert.equal(a.store.ssv_priprava_pause, '8');
  assert.equal(app(a.store).run('pripravaPauseSeconds'), 8);
  a.run('setPripravaPause(1000)');
  assert.equal(a.run('pripravaPauseSeconds'), 180);
  a.run('setPripravaPause(0)');
  assert.equal(app(a.store).run('pripravaPauseSeconds'), 0);
  assert.equal(app({ssv_priprava_pause:'bad'}).run('pripravaPauseSeconds'), 2.5);
});

test('preparation completion schedules chosen pause and uses distinct cue', () => {
  const a = app();
  a.run(`setPripravaPause(7); _pripravaEnd = Date.now() - 1; var delay; var cue; setTimeout = (fn, ms) => { delay = ms; return 1; }; playLoudPrepTone = (f, d) => { cue = [f,d]; }; tickPriprava()`);
  assert.equal(a.run('delay'), 7000);
  assert.equal(a.run('cue[0]'), 550);
  assert.equal(a.elements.timerMain.textContent, '00:07');
  assert.equal(a.elements.lsTimer.textContent, '00:07');
});

test('zero pause starts the signal without scheduling a wait', () => {
  const a = app();
  a.run('setPripravaPause(0); _pripravaEnd = Date.now() - 1; var starts = 0; startSoundPhase = () => starts++; tickPriprava()');
  assert.equal(a.run('starts'), 1);
  assert.equal(a.run('_pripravaPauseTimeout'), null);
});

test('preview offers distinct preparation cues without starting timer', () => {
  const a = app();
  a.run(`var tones = []; playLoudPrepTone = (f,d) => tones.push(f); previewPrepCue('begin'); previewPrepCue('end')`);
  assert.notEqual(a.run('tones[0]'), a.run('tones[1]'));
  assert.equal(a.run('isRunning'), false);
});

test('cancelling during pause clears scheduled start', () => {
  const a = app();
  a.run(`var cancelled = null; clearTimeout = id => cancelled = id; _pripravaPauseTimeout = 42; cancelAudio()`);
  assert.equal(a.run('cancelled'), 42);
  assert.equal(a.run('_pripravaPauseTimeout'), null);
  assert.equal(a.run('soundPlaying'), false);
});
