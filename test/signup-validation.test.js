const assert = require('node:assert/strict');
const test = require('node:test');
const { validateSignup } = require('../src/signup-validation');

const validInput = {
  username: '  Student_1  ',
  email: '  Student@example.test  ',
  password: ' Passphrase! ',
};

test('signup normalizes the username and email and preserves the password', () => {
  const result = validateSignup(validInput);

  assert.deepEqual(result.values, { username: 'student_1', email: 'student@example.test' });
  assert.equal(result.password, validInput.password);
  assert.deepEqual(result.errors, {});
});

test('signup rejects missing fields, invalid values, and non-string form fields', () => {
  assert.deepEqual(Object.keys(validateSignup(undefined).errors), ['username', 'email', 'password']);
  const malformed = validateSignup({ ...validInput, username: 'bad name', email: 'invalid.email' });
  assert.ok(malformed.errors.username);
  assert.ok(malformed.errors.email);
  assert.ok(validateSignup({ ...validInput, username: ['one', 'two'] }).errors.username);
  assert.ok(validateSignup({ ...validInput, username: ' TEST ' }).errors.username);
});

test('signup enforces the password minimum and bcrypt byte limit', () => {
  assert.ok(validateSignup({ ...validInput, password: 'short' }).errors.password);
  assert.ok(validateSignup({ ...validInput, password: '        ' }).errors.password);
  assert.equal(validateSignup({ ...validInput, password: 'é'.repeat(36) }).errors.password, undefined);
  assert.ok(validateSignup({ ...validInput, password: 'é'.repeat(37) }).errors.password);
});
