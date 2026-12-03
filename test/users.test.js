const assert = require('node:assert/strict');
const test = require('node:test');
const { compare, getRounds } = require('bcryptjs');
const { createUser } = require('../src/users');

const fields = { username: 'student_1', email: 'student@example.test', password: 'Test passphrase!' };

test('createUser sends the password hash and binds account values separately', async () => {
  const database = {
    async query(sql, values) {
      assert.match(sql, /VALUES \(\$1, \$2, \$3\)/);
      assert.deepEqual(values.slice(0, 2), [fields.username, fields.email]);
      assert.notEqual(values[2], fields.password);
      assert.equal(getRounds(values[2]), 12);
      assert.equal(await compare(fields.password, values[2]), true);
      return { rows: [{ id: 'sample-id' }] };
    },
  };

  assert.equal(await createUser(database, fields), 'sample-id');
});

test('createUser reports a duplicate without overwriting an account', async () => {
  const database = {
    async query(sql) {
      assert.match(sql, /ON CONFLICT DO NOTHING/);
      return { rows: [] };
    },
  };

  assert.equal(await createUser(database, fields), null);
});
