const assert = require('node:assert/strict');
const { test } = require('node:test');
const { scoreQuiz } = require('../src/quiz-scoring');

const choices = ['First', 'Second', 'Third', 'Fourth'];
const questions = [{ choices, correctIndex: 0 }, { choices, correctIndex: 2 }];

test('scoring uses the saved answer key and ignores a client score', () => {
  assert.deepEqual(scoreQuiz(questions, { 'answer-0': '0', 'answer-1': '3', correctCount: '2' }), {
    answers: [0, 3],
    correctCount: 1,
  });
  assert.equal(scoreQuiz(questions, { 'answer-0': '1', 'answer-1': '3' }).correctCount, 0);
});

test('scoring rejects missing, repeated, and out-of-range answers while preserving valid choices', () => {
  for (const invalid of [undefined, '', '4', '-1', '1.5', '01', ['2', '3'], 2]) {
    assert.deepEqual(scoreQuiz(questions, { 'answer-0': '0', 'answer-1': invalid }), {
      answers: [0, null],
      correctCount: null,
    });
  }
});
