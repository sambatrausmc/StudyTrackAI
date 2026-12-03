const assert = require('node:assert/strict');
const test = require('node:test');
const { startAuthenticatedSession } = require('../src/authenticated-session');

test('login saves only the account identity in a fresh session', async () => {
  const request = {};
  const previousSession = {
    anonymousValue: 'old',
    regenerate(callback) {
      assert.equal(this, previousSession);
      request.session = {
        save(saved) {
          assert.equal(this.userId, 'sample-id');
          assert.equal(this.username, 'student');
          saved();
        },
      };
      callback();
    },
  };
  request.session = previousSession;

  await startAuthenticatedSession(request, { id: 'sample-id', username: 'student', password_hash: 'fixture' });

  assert.notEqual(request.session, previousSession);
  assert.equal(request.session.anonymousValue, undefined);
  assert.equal(request.session.password_hash, undefined);
});

test('login destroys the new session when saving it fails', async () => {
  const failure = new Error('Storage unavailable');
  const request = {
    session: {
      regenerate(callback) {
        request.session = {
          save(saved) { saved(failure); },
          destroy(destroyed) { delete request.session; destroyed(); },
        };
        callback();
      },
    },
  };

  await assert.rejects(startAuthenticatedSession(request, { id: 'sample-id', username: 'student' }), failure);
  assert.equal(request.session, undefined);
});
