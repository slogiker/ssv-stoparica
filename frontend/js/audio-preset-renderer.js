/* Shared Web Audio renderer for pause beeps; never touches the recorded start signal. */
(function (root) {
  'use strict';
  const waves = ['sine', 'triangle', 'square', 'sawtooth'];
  const limits = { frequency:[100,3000], ratio:[1,3], mix:[0,1], duration:[80,1500], attack:[0,100], release:[10,300], gain:[0,1] };
  const base = {wave:'square', overtone:'sawtooth', ratio:1.5, mix:0.5, attack:20, release:40, gain:0.95};
  const defaults = Object.freeze({begin:Object.freeze({...base,frequency:550,duration:400}),end:Object.freeze({...base,frequency:880,duration:700})});
  function valid(p) {
    return !!p && Object.keys(p).sort().join(',') === 'attack,duration,frequency,gain,mix,overtone,ratio,release,wave' && waves.includes(p.wave) && waves.includes(p.overtone) && Object.entries(limits).every(([key,[min,max]]) => Number.isFinite(p[key]) && p[key]>=min && p[key]<=max) && p.attack+p.release<=p.duration;
  }
  function create(ctx, p, volume = 1) {
    if (!valid(p) || !Number.isFinite(volume) || volume<0 || volume>1) throw Error('Invalid pause cue');
    const nodes = [], output = ctx.createGain();
    const t = ctx.currentTime, end = t + p.duration/1000;
    output.gain.setValueAtTime(0,t);
    output.gain.linearRampToValueAtTime(p.gain*volume,t+p.attack/1000);
    output.gain.setValueAtTime(p.gain*volume,end-p.release/1000);
    output.gain.linearRampToValueAtTime(0,end);
    let playing = true;
    function dispose() {
      if (!playing) return;
      playing = false;
      for (const [osc,gain] of nodes) { osc.onended = null; try {osc.stop();} catch {} osc.disconnect(); gain.disconnect(); }
      output.disconnect();
    }
    function voice(type, frequency, mix) {
      const osc = ctx.createOscillator(), gain = ctx.createGain();
      nodes.push([osc,gain]); osc.type=type; osc.frequency.value=frequency; gain.gain.value=mix;
      osc.connect(gain); gain.connect(output);
    }
    voice(p.wave,p.frequency,1-p.mix);
    voice(p.overtone,p.frequency*p.ratio,p.mix);
    output.connect(ctx.destination);
    nodes[0][0].onended=dispose;
    for (const [osc] of nodes) { osc.start(t); osc.stop(end); }
    return {duration:p.duration, dispose};
  }
  root.AudioPresetRenderer={defaults,valid,create};
  if (typeof module !== 'undefined') module.exports=root.AudioPresetRenderer;
})(typeof window !== 'undefined' ? window : globalThis);
