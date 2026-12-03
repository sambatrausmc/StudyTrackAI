const assert = require('node:assert/strict');
const test = require('node:test');
const { hash } = require('bcryptjs');
const { validateLogin } = require('../src/auth-validation');
const { authenticateUser } = require('../src/users');

test('login normalizes the identifier and leaves the password unchanged', () => {
  assert.deepEqual(validateLogin({ identifier: '  Student@EXAMPLE.TEST  ', password: ' keep spaces ' }), {
    identifier: 'student@example.test',
    password: ' keep spaces ',
    valid: true,
  });
  assert.equal(validateLogin({ identifier: 'test', password: 'test' }).valid, true);
});

test('login rejects incomplete, repeated, and oversized fields', () => {
  assert.equal(validateLogin().valid, false);
  assert.equal(validateLogin({ identifier: ['student', 'other'], password: 'password' }).valid, false);
  assert.equal(validateLogin({ identifier: 'student', password: 'é'.repeat(37) }).valid, false);
});

test('authentication uses the indexed username or email and returns only account identity', async () => {
  const password = 'Example login test';
  const user = { id: 'sample-id', username: 'student', password_hash: await hash(password, 4) };
  for (const [identifier, field] of [['student', 'username'], ['student@example.test', 'email']]) {
    const database = {
      async query(query, values) {
        assert.ok(query.endsWith('WHERE ' + field + ' = $1'));
        assert.deepEqual(values, [identifier]);
        return { rows: [user] };
      },
    };
    assert.deepEqual(await authenticateUser(database, { identifier, password }), { id: 'sample-id', username: 'student' });
  }
});

test('authentication gives wrong passwords and missing accounts the same result', async () => {
  const user = { id: 'sample-id', username: 'student', password_hash: await hash('correct password', 4) };
  const fields = { identifier: 'student', password: 'wrong password' };
  assert.equal(await authenticateUser({ query: async () => ({ rows: [user] }) }, fields), null);
  assert.equal(await authenticateUser({ query: async () => ({ rows: [] }) }, fields), null);
});
