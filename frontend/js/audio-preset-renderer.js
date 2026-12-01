/* Shared renderer for the lab and stopwatch. Playback rate shifts both pitch and duration. */
(function (root) {
 'use strict';
 const defaults = Object.freeze({semitones:0, filter:'none', frequency:1000, q:0.7, gain:1});
 function valid(p) {
  return !!p && Object.keys(p).sort().join(',') === 'filter,frequency,gain,q,semitones' && ['none','lowpass','highpass','bandpass'].includes(p.filter) && [p.semitones,p.frequency,p.q,p.gain].every(Number.isFinite) && p.semitones>=-12 && p.semitones<=12 && p.frequency>=80 && p.frequency<=12000 && p.q>=0.1 && p.q<=8 && p.gain>=0 && p.gain<=1;
 }
 function create(ctx, element, preset, volume = 1) {
  if (!valid(preset) || !Number.isFinite(volume) || volume < 0 || volume > 1) throw Error('Invalid audio preset');
  const source = ctx.createMediaElementSource(element), gain = ctx.createGain();
  element.preservesPitch = false;
  element.playbackRate = 2 ** (preset.semitones / 12);
  gain.gain.value = preset.gain * volume;
  let filter = null;
  if (preset.filter !== 'none') {
   filter = ctx.createBiquadFilter(); filter.type = preset.filter;
   filter.frequency.value = preset.frequency; filter.Q.value = preset.q;
   source.connect(filter); filter.connect(gain);
  } else source.connect(gain);
  gain.connect(ctx.destination);
  return {dispose() { element.pause(); source.disconnect(); if (filter) filter.disconnect(); gain.disconnect(); }};
 }
 root.AudioPresetRenderer = {defaults, valid, create};
 if (typeof module !== 'undefined') module.exports = root.AudioPresetRenderer;
})(typeof window !== 'undefined' ? window : globalThis);
