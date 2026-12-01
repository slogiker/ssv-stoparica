const {test} = require('node:test');
const assert = require('node:assert/strict');
const renderer = require('../frontend/js/audio-preset-renderer');
const {DEFAULT,validate} = require('../backend/audio-preset');
test('renderer and server agree on valid values and reject unsafe gain', () => {
 assert.equal(renderer.valid(DEFAULT), true); assert.deepEqual(validate(renderer.defaults), DEFAULT);
 assert.equal(renderer.valid({...DEFAULT,gain:2}),false);
 assert.equal(renderer.valid({...DEFAULT,frequency:NaN}),false);
});
test('renderer wires rate, filter and bounded output and disconnects', () => {
 const nodes=[]; function node(){const n={connections:[],disconnect(){this.disconnected=true},connect(x){this.connections.push(x)}};nodes.push(n);return n;}
 const ctx={destination:{}, createMediaElementSource:node, createGain(){return Object.assign(node(),{gain:{}})}, createBiquadFilter(){return Object.assign(node(),{frequency:{},Q:{}})}};
 const el={pause(){this.paused=true}};
 const handle=renderer.create(ctx,el,{...DEFAULT,semitones:12,filter:'highpass',frequency:500,q:2,gain:.5},.6);
 assert.equal(el.playbackRate,2); assert.equal(el.preservesPitch,false); assert.equal(nodes[1].gain.value,.3); assert.equal(nodes[2].frequency.value,500); assert.equal(nodes[0].connections[0],nodes[2]);
 handle.dispose(); assert.equal(el.paused,true); assert.ok(nodes.every(n=>n.disconnected));
});
