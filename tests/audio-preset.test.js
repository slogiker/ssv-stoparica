const { test } = require('node:test');
const assert = require('node:assert/strict');
const { validate, DEFAULT: {begin: DEFAULT} } = require('../backend/audio-preset');
test('preset accepts defaults and rejects unsafe or extra fields', () => {
  assert.deepEqual(validate(DEFAULT), DEFAULT);
  assert.throws(() => validate({...DEFAULT, gain: 2}));
  assert.throws(() => validate({...DEFAULT, frequency: NaN}));
  assert.throws(() => validate({...DEFAULT, injected: true}));
});
