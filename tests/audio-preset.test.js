const { test } = require('node:test');
const assert = require('node:assert/strict');
const { normalize, original } = require('../backend/audio-preset');
test('preset accepts defaults and rejects unsafe or extra fields', () => {
  assert.deepEqual(normalize(original), original);
  assert.equal(normalize({...original, gain: 2}), null);
  assert.equal(normalize({...original, frequency: NaN}), null);
  assert.equal(normalize({...original, injected: true}), null);
});
