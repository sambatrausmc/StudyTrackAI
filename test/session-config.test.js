const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const test = require('node:test');
const { getSessionSecret } = require('../src/session-config');

test('session configuration rejects a missing, blank, or short secret', () => {
  for (const env of [{}, { SESSION_SECRET: ' '.repeat(32) }, { SESSION_SECRET: 'too-short' }]) {
    assert.throws(() => getSessionSecret(env), /Set SESSION_SECRET/);
  }
});

test('session configuration preserves a valid secret for cookie signing', () => {
  const secret = randomBytes(32).toString('base64url');
  assert.equal(getSessionSecret({ SESSION_SECRET: secret }), secret);
});
