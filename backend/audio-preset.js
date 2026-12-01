'use strict';
const waves=['sine','triangle','square','sawtooth'];
const limits={frequency:[100,3000],ratio:[1,3],mix:[0,1],duration:[80,1500],attack:[0,100],release:[10,300],gain:[0,1]};
const base={wave:'square',overtone:'sawtooth',ratio:1.5,mix:0.5,attack:20,release:40,gain:0.95};
const DEFAULT=Object.freeze({begin:Object.freeze({...base,frequency:550,duration:400}),end:Object.freeze({...base,frequency:880,duration:700})});
function validate(p) {
  if (!p || Object.keys(p).sort().join(',') !== 'attack,duration,frequency,gain,mix,overtone,ratio,release,wave' || !waves.includes(p.wave) || !waves.includes(p.overtone) || !Object.entries(limits).every(([k,[min,max]]) => Number.isFinite(p[k]) && p[k]>=min && p[k]<=max) || p.attack+p.release>p.duration) throw new Error('Invalid pause cue');
  return {...p};
}
module.exports={DEFAULT,validate};
