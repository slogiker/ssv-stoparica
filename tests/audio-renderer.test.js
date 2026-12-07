const {test} = require('node:test');
const assert = require('node:assert/strict');
const renderer = require('../frontend/js/audio-preset-renderer');
const {original, normalize} = require('../backend/audio-preset');
test('renderer and server agree on the default and expanded controls', () => {
  assert.deepEqual(renderer.original, original);
  assert.deepEqual(renderer.normalize({ ...original, repeats: 2, pan: 0.5 }), normalize({ ...original, repeats: 2, pan: 0.5 }));
  assert.equal(renderer.normalize({ ...original, gain: 2 }), null);
  assert.equal(renderer.normalize({ ...original, duration: 80, attack: 100 }), null);
});
test('beep mixes bounded oscillator gains and disconnects', () => {
 const nodes=[]; function node(){const n={disconnect(){this.disconnected=true},connect(){}};nodes.push(n);return n;}
 const values=[];
 const ctx={currentTime:3,destination:{},createGain(){return Object.assign(node(),{gain:{setValueAtTime(v){values.push(v)},linearRampToValueAtTime(v){values.push(v)},exponentialRampToValueAtTime(v){values.push(v)}}})},createOscillator(){return Object.assign(node(),{detune:{value:0},frequency:{setValueAtTime(v){this.value=v}},start(){},stop(t){this.stopAt=t}})}};
 const handle=renderer.create(ctx,{...original,frequency:600,ratio:2,duration:400,gain:.5},.6);
 const oscillators = nodes.filter(node => node.frequency);
 assert.deepEqual(oscillators.map(node => node.frequency.value), [600, 1200]);
 assert.equal(oscillators[0].stopAt, 3.4);
 assert.equal(Math.max(...values), .3);
 handle.dispose(); handle.dispose(); assert.ok(nodes.every(n=>n.disconnected));
});