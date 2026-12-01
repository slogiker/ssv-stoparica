'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const renderer = require('../frontend/js/audio-preset-renderer');

test('both pause boundaries default to the exact historical beep', () => {
  assert.deepEqual(renderer.defaults.begin, {wave:'square', overtone:'sawtooth', frequency:880, ratio:1.5, mix:0.5, duration:700, attack:20, release:40, gain:0.95});
  assert.deepEqual(renderer.defaults.end, renderer.defaults.begin);
  assert.equal(renderer.valid({...renderer.defaults.end, frequency:0}), false);
});

test('cue transition plays at each pause boundary, not at preparation start or with a skipped pause', () => {
  const elements = {};
  const env = vm.createContext({console, window:{}, document:{getElementById:id=>elements[id]??={value:'50'}}, requestAnimationFrame:()=>1, cancelAnimationFrame(){}, setTimeout:(fn,delay)=>{ env.pending={fn,delay}; return 1; }, clearTimeout(){}, pauseSeconds: 2, soundOn:true, _pripravaEnd:0, _pripravaRaf:null, _pripravaPauseTimeout:null, vibrate(){}, pripravaPauseSeconds:2});
  vm.runInContext(fs.readFileSync(require.resolve('../frontend/js/timer.js'),'utf8'),env);
  vm.runInContext('var played=[]; var starts=0; playPauseCue = phase => { played.push(phase); return 0; }; startSoundPhase=()=>starts++; tickPriprava();',env);
  assert.deepEqual(Array.from(env.played),['begin']);
  assert.equal(env.pending.delay,2000);
  env.pending.fn();
  assert.deepEqual(Array.from(env.played),['begin','end']);
  assert.equal(env.starts,1);
  vm.runInContext('pripravaPauseSeconds=0; tickPriprava();',env);
  assert.deepEqual(Array.from(env.played),['begin','end']);
  assert.equal(env.starts,2);
});
