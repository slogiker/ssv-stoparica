const {test} = require('node:test');
const assert = require('node:assert/strict');
const renderer = require('../frontend/js/audio-preset-renderer');
const {DEFAULT,validate} = require('../backend/audio-preset');
test('renderer and server agree on phase defaults and validation', () => {
 for (const phase of ['begin','end']) { assert.equal(renderer.valid(DEFAULT[phase]),true); assert.deepEqual(validate(renderer.defaults[phase]),DEFAULT[phase]); }
 assert.equal(renderer.valid({...DEFAULT.begin,gain:2}),false);
 assert.equal(renderer.valid({...DEFAULT.begin,duration:80,attack:100}),false);
});
test('beep mixes bounded oscillator gains and disconnects', () => {
 const nodes=[]; function node(){const n={disconnect(){this.disconnected=true},connect(){}};nodes.push(n);return n;}
 const values=[];
 const ctx={currentTime:3,destination:{},createGain(){return Object.assign(node(),{gain:{setValueAtTime(v){values.push(v)},linearRampToValueAtTime(v){values.push(v)},exponentialRampToValueAtTime(v){values.push(v)}}})},createOscillator(){return Object.assign(node(),{frequency:{setValueAtTime(v){this.value=v}},start(){},stop(t){this.stopAt=t}})}};
 const handle=renderer.create(ctx,{...DEFAULT.begin,frequency:600,ratio:2,duration:400,gain:.5},.6);
 assert.equal(handle.duration,400); assert.equal(nodes[1].frequency.value,600); assert.equal(nodes[3].frequency.value,1200); assert.equal(nodes[1].stopAt,3.4); assert.equal(Math.max(...values),.3);
 handle.dispose(); handle.dispose(); assert.ok(nodes.every(n=>n.disconnected));
});