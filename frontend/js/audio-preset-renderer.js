/* Shared Web Audio renderer for pause beeps; never touches the recorded start signal. */
(function (root) {
  'use strict';
  const waves = ['sine', 'triangle', 'square', 'sawtooth'];
  const limits = { frequency:[100,3000], ratio:[1,3], mix:[0,1], duration:[80,1500], attack:[0,100], release:[10,300], gain:[0,1] };
  const original = Object.freeze({wave:'square', overtone:'sawtooth', frequency:880, ratio:1.5, mix:0.5, duration:700, attack:20, release:40, gain:0.95});
  const defaults = Object.freeze({begin:original,end:original});
  function valid(p) {
    return !!p && Object.keys(p).sort().join(',') === 'attack,duration,frequency,gain,mix,overtone,ratio,release,wave' && waves.includes(p.wave) && waves.includes(p.overtone) && Object.entries(limits).every(([key,[min,max]]) => Number.isFinite(p[key]) && p[key]>=min && p[key]<=max) && p.attack+p.release<=p.duration;
  }
  function create(ctx, p, volume = 1) {
    if (!valid(p) || !Number.isFinite(volume) || volume<0 || volume>1) throw Error('Invalid pause cue');
    const nodes = [], output = ctx.createGain();
    const t = ctx.currentTime, end = t + p.duration/1000;
    const level = p.gain * volume;
    const floor = Math.min(0.0001, level);
    output.gain.setValueAtTime(floor,t);
    output.gain.linearRampToValueAtTime(level,t+p.attack/1000);
    output.gain.setValueAtTime(level,t+(p.duration-p.release)/1000);
    if (floor > 0) output.gain.exponentialRampToValueAtTime(floor,end);
    let playing = true;
    function dispose() {
      if (!playing) return;
      playing = false;
      for (const [osc,gain] of nodes) { osc.onended = null; try {osc.stop();} catch {} osc.disconnect(); gain.disconnect(); }
      output.disconnect();
    }
    function voice(type, frequency, mix) {
      const osc = ctx.createOscillator(), gain = ctx.createGain();
      nodes.push([osc,gain]); osc.type=type; osc.frequency.setValueAtTime(frequency,t); gain.gain.value=mix;
      osc.connect(gain); gain.connect(output);
    }
    // At the original 50/50 balance both voices have unity gain, as in 7a54cc4.
    voice(p.wave,p.frequency,Math.min(1,2*(1-p.mix)));
    voice(p.overtone,p.frequency*p.ratio,Math.min(1,2*p.mix));
    output.connect(ctx.destination);
    nodes[0][0].onended=dispose;
    for (const [osc] of nodes) { osc.start(t); osc.stop(end); }
    return {duration:p.duration, dispose};
  }
  root.AudioPresetRenderer={original,defaults,valid,create};
  if (typeof module !== 'undefined') module.exports=root.AudioPresetRenderer;
})(typeof window !== 'undefined' ? window : globalThis);
