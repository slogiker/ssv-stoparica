'use strict';
const DEFAULT = Object.freeze({ semitones: 0, filter: 'none', frequency: 1000, q: 0.7, gain: 1 });
function validate(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).sort().join(',') !== Object.keys(DEFAULT).sort().join(',')) throw new Error('Invalid preset fields');
  const {semitones, filter, frequency, q, gain} = value;
  if (![semitones, frequency, q, gain].every(Number.isFinite) || semitones < -12 || semitones > 12 || frequency < 80 || frequency > 12000 || q < 0.1 || q > 8 || gain < 0 || gain > 1 || !['none', 'lowpass', 'highpass', 'bandpass'].includes(filter)) throw new Error('Invalid preset values');
  return {semitones, filter, frequency, q, gain};
}
module.exports = { DEFAULT, validate };
