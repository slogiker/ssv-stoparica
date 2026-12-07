const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
function app(saved = {}) {
  const store = {...saved};
  const elements = {};
  const context = vm.createContext({console, performance:{now: () => 1}, localStorage: {getItem: k => store[k] ?? null, setItem: (k,v) => store[k] = String(v)}, document: {getElementById: id => elements[id] ||= {value:'', textContent:'', className:'', style:{}}, querySelectorAll: () => []}, window: {addEventListener(){}, matchMedia(){return {matches:false}}}, navigator:{}, setTimeout, clearTimeout, requestAnimationFrame(){}, cancelAnimationFrame(){}});
  for (const f of ['run-storage','audio-preset-renderer','state','ui','timer']) vm.runInContext(fs.readFileSync(`frontend/js/${f}.js`, 'utf8'), context);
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
  a.run(`setPripravaPause(7); _pripravaEnd = performance.now() - 1; var delay; var cue; setTimeout = (fn, ms) => { delay = ms; return 1; }; playCue = preset => { cue = preset; }; _pausePreset = 'begin'; tickPriprava()`);
  assert.equal(a.run('delay'), 7000);
  assert.equal(a.run('cue'), 'begin');
  assert.equal(a.elements.timerMain.textContent, '00:07');
  assert.equal(a.elements.lsTimer.textContent, '00:07');
});

test('zero pause starts the signal without scheduling a wait', () => {
  const a = app();
  a.run('setPripravaPause(0); _pripravaEnd = performance.now() - 1; var starts = 0; startSoundPhase = () => starts++; tickPriprava()');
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

test('preparation duration is independent per discipline and uses match defaults', () => {
  const a = app();
  a.run("setDisc('zimska')");
  assert.equal(a.run('getPripravaDuration()'), 60);
  a.run('setPripravaDuration(425)');
  assert.equal(a.run('getPripravaDuration()'), 425);
  a.run("setDisc('letna')");
  assert.equal(a.run('getPripravaDuration()'), 180);
  a.run('setPripravaDuration(15)');
  a.run("setDisc('zimska')");
  assert.equal(a.run('getPripravaDuration()'), 425);
  assert.equal(app(a.store).run("setDisc('zimska'); getPripravaDuration()"), 425);
  a.run('resetPripravaDuration()');
  assert.equal(a.run('getPripravaDuration()'), 60);
  assert.equal(a.run('pripravaPauseSeconds'), 2.5);
});

test('timer uses configured preparation duration on both displays', async () => {
  const a = app();
  a.run("setDisc('zimska'); setPripravaDuration(425); pripravaOn = true; unlockAudio = () => {}; vibrate = () => {}; playLoudPrepTone = () => {};");
  await a.run('handleStart()');
  assert.equal(a.elements.timerMain.textContent, '07:05');
  assert.equal(a.elements.lsTimer.textContent, '07:05');
});

test('duration input is bounded and malformed storage falls back', () => {
  const a = app({ssv_priprava_duration_zimska:'garbage'});
  a.run("setDisc('zimska')");
  assert.equal(a.run('getPripravaDuration()'), 60);
  a.run('setPripravaDuration(10000)');
  assert.equal(a.run('getPripravaDuration()'), 600);
  a.run('setPripravaDuration(-1)');
  assert.equal(a.run('getPripravaDuration()'), 15);
});
