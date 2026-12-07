'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const renderer = require('../frontend/js/audio-preset-renderer');

test('the start-of-pause cue keeps the original waveform', () => {
  const { wave, overtone, frequency, ratio, mix, duration, attack, release, gain } = renderer.original;
  assert.deepEqual({ wave, overtone, frequency, ratio, mix, duration, attack, release, gain },
    {wave:'square', overtone:'sawtooth', frequency:880, ratio:1.5, mix:0.5, duration:700, attack:20, release:40, gain:0.95});
  assert.equal(renderer.normalize({...renderer.original, frequency:0}), null);
});

test('cue transition plays once when the pause begins, followed by the official signal', () => {
  const elements = {};
  const env = vm.createContext({console, performance:{now:()=>1}, fmt:String, window:{}, document:{getElementById:id=>elements[id]??={value:'50'}}, requestAnimationFrame:()=>1, cancelAnimationFrame(){}, setTimeout:(fn,delay)=>{ env.pending={fn,delay}; return 1; }, clearTimeout(){}, pauseSeconds: 2, soundOn:true, _pripravaEnd:0, _pripravaRaf:null, _pripravaPauseTimeout:null, vibrate(){}, pripravaPauseSeconds:2});
  vm.runInContext(fs.readFileSync(require.resolve('../frontend/js/timer.js'),'utf8'),env);
  vm.runInContext('var played=[]; var starts=0; playCue = preset => played.push(preset); _pausePreset = "begin"; startSoundPhase=()=>starts++; tickPriprava();',env);
  assert.deepEqual(Array.from(env.played),['begin']);
  assert.equal(env.pending.delay,2000);
  env.pending.fn();
  assert.deepEqual(Array.from(env.played),['begin']);
  assert.equal(env.starts,1);
  vm.runInContext('pripravaPauseSeconds=0; tickPriprava();',env);
  assert.deepEqual(Array.from(env.played),['begin']);
  assert.equal(env.starts,2);
});
