'use strict';

// Default values and accepted ranges mirror frontend/js/audio-preset-renderer.js.
const numbers = {
  frequency: [880, 100, 3000],
  ratio: [1.5, 0.5, 3],
  mix: [0.5, 0, 1],
  duration: [700, 80, 2500],
  attack: [20, 0, 500],
  release: [40, 0, 1000],
  gain: [0.95, 0, 1],
  glide: [0, -24, 24],
  detune: [0, -100, 100],
  repeats: [1, 1, 4],
  gap: [100, 0, 750],
  lowpass: [0, 0, 16000],
  highpass: [0, 0, 4000],
  tremoloRate: [7, 1, 30],
  tremoloDepth: [0, 0, 1],
  pan: [0, -1, 1],
};
const original = Object.freeze({
  ...Object.fromEntries(Object.entries(numbers).map(([key, [value]]) => [key, value])),
  wave: 'square', overtone: 'sawtooth', releaseCurve: 'exponential',
});
const waves = ['sine', 'triangle', 'square', 'sawtooth'];

function normalize(preset) {
  if (!preset || typeof preset !== 'object' || Array.isArray(preset)
    || Object.keys(preset).some(key => !Object.hasOwn(original, key))
    || ['wave', 'overtone', 'frequency', 'ratio', 'mix', 'duration', 'attack', 'release', 'gain']
      .some(key => !Object.hasOwn(preset, key))) return null;
  const value = { ...original, ...preset };
  if (!waves.includes(value.wave) || !waves.includes(value.overtone)
    || !['exponential', 'linear'].includes(value.releaseCurve)
    || Object.entries(numbers).some(([key, [, min, max]]) =>
      !Number.isFinite(value[key]) || value[key] < min || value[key] > max)
    || !Number.isInteger(value.repeats) || value.attack + value.release > value.duration
    || (value.lowpass > 0 && value.highpass >= value.lowpass)
    || value.repeats * value.duration + (value.repeats - 1) * value.gap > 8000) return null;
  return value;
}

module.exports = { normalize, original };
