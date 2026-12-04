const assert = require('node:assert/strict');
const { randomBytes, randomUUID } = require('node:crypto');
const { signIn, signUp, withServer, withTestDatabase } = require('./check-auth');
const { listQuizzes, saveQuiz } = require('../src/quizzes');

const explanation = 'This explanation appears after scoring.';

async function createAccount(baseUrl) {
  const username = 'attempt_' + randomUUID().slice(0, 8);
  const password = randomBytes(24).toString('base64url');
  await signUp(baseUrl, { username, email: `${username}@example.test`, password });
  return { username, password, headers: await signIn(baseUrl, username, password) };
}

async function createQuiz(client, username, questionCount) {
  const { rows: [account] } = await client.query('SELECT id FROM studytrack.users WHERE username = $1', [username]);
  const title = `Practice with ${questionCount} questions`;
  const questions = Array.from({ length: questionCount }, (_, index) => ({
    prompt: `Sample question ${index + 1} <practice>?`,
    choices: ['First choice', 'Second choice', 'Third choice', 'Fourth choice'],
    correctIndex: index % 4,
    explanation,
  }));
  await saveQuiz(client, { userId: account.id, title, notes: 'Sample notes', difficulty: 'medium', questionCount, questions });
  const quiz = (await listQuizzes(client, account.id)).find((item) => item.title === title);
  assert.ok(quiz);
  return { path: `/quizzes/${quiz.id}`, questions, id: quiz.id };
}

async function getPage(baseUrl, path, headers) {
  const page = await fetch(`${baseUrl}${path}`, { headers, redirect: 'manual' });
  assert.equal(page.status, 200, `Expected a visible page at ${path}.`);
  assert.equal(page.headers.get('cache-control'), 'no-store');
  return page.text();
}

function getAttemptId(page) {
  const attemptId = page.match(/name="attemptId" value="([0-9a-f-]+)"/)?.[1];
  assert.ok(attemptId, 'The quiz form must contain an attempt ID.');
  return attemptId;
}

function answerFields(questions, attemptId, wrongCount = 0) {
  const fields = new URLSearchParams({ attemptId });
  questions.forEach(({ correctIndex }, index) => {
    fields.set(`answer-${index}`, index < wrongCount ? (correctIndex + 1) % 4 : correctIndex);
  });
  return fields;
}

function submitQuiz(baseUrl, path, headers, fields, origin = baseUrl) {
  return fetch(`${baseUrl}${path}/attempts`, {
    method: 'POST',
    headers: { ...headers, Origin: origin },
    body: fields,
    redirect: 'manual',
  });
}

async function verifyRejections(baseUrl, path, headers, fields) {
  const guest = await submitQuiz(baseUrl, path, {}, fields);
  assert.equal(guest.status, 302);
  assert.equal(guest.headers.get('location'), '/login');
  await guest.text();

  const crossOrigin = await submitQuiz(baseUrl, path, headers, fields, 'https://example.test');
  assert.equal(crossOrigin.status, 403);
  await crossOrigin.text();

  const incomplete = new URLSearchParams(fields);
  incomplete.delete('answer-4');
  const rejection = await submitQuiz(baseUrl, path, headers, incomplete);
  assert.equal(rejection.status, 422);
  const form = await rejection.text();
  assert.equal(getAttemptId(form), fields.get('attemptId'));
  assert.match(form, /Choose one answer for every question/);
  assert.match(form, /name="answer-0" value="1" required\s+checked/);

  const repeated = new URLSearchParams(fields);
  repeated.append('answer-0', '0');
  const repeatedAnswer = await submitQuiz(baseUrl, path, headers, repeated);
  assert.equal(repeatedAnswer.status, 422);
  await repeatedAnswer.text();

  const badId = new URLSearchParams(fields);
  badId.set('attemptId', 'invalid');
  const invalidAttempt = await submitQuiz(baseUrl, path, headers, badId);
  assert.equal(invalidAttempt.status, 422);
  assert.match(await invalidAttempt.text(), /attempt ID was invalid/);
}

async function assertSaved(response, resultPath) {
  assert.equal(response.status, 303);
  assert.equal(response.headers.get('location'), resultPath);
  await response.text();
}

async function verifyIsolation(baseUrl, quiz, resultPath, fields) {
  const other = await createAccount(baseUrl);
  const access = await fetch(`${baseUrl}${quiz.path}`, { headers: other.headers, redirect: 'manual' });
  assert.equal(access.status, 404);
  await access.text();
  const result = await fetch(`${baseUrl}${resultPath}`, { headers: other.headers, redirect: 'manual' });
  assert.equal(result.status, 404);
  await result.text();
  const submission = await submitQuiz(baseUrl, quiz.path, other.headers, fields);
  assert.equal(submission.status, 404);
  await submission.text();
}

async function verifyAttempts(client, baseUrl) {
  const { username, password, headers } = await createAccount(baseUrl);
  const quiz = await createQuiz(client, username, 5);
  const dashboard = await getPage(baseUrl, '/dashboard', headers);
  assert.ok(dashboard.includes(`href="${quiz.path}"`));

  const page = await getPage(baseUrl, quiz.path, headers);
  assert.match(page, /Sample question 1 &lt;practice&gt;/);
  assert.match(page, /<script src="\/take-quiz\.js"/);
  assert.ok(!page.includes(explanation), 'Explanations must stay on the server until scoring.');
  assert.doesNotMatch(page, /correctIndex|data-correct/);

  const attemptId = getAttemptId(page);
  const resultPath = `${quiz.path}/attempts/${attemptId}`;
  const fields = answerFields(quiz.questions, attemptId, 2);
  fields.set('correctCount', '5');
  await verifyRejections(baseUrl, quiz.path, headers, fields);

  const submissions = await Promise.all([
    submitQuiz(baseUrl, quiz.path, headers, fields),
    submitQuiz(baseUrl, quiz.path, headers, fields),
  ]);
  await Promise.all(submissions.map((response) => assertSaved(response, resultPath)));
  const changed = await submitQuiz(baseUrl, quiz.path, headers, answerFields(quiz.questions, attemptId));
  await assertSaved(changed, resultPath);

  const result = await getPage(baseUrl, resultPath, headers);
  assert.match(result, /3 \/ 5<\/strong> correct \(60%\)/);
  assert.match(result, /Your answer[\s\S]*Second choice[\s\S]*Correct answer[\s\S]*First choice/);
  assert.match(result, /answer-incorrect/);
  assert.ok(result.includes(explanation));
  assert.ok(result.includes(`href="${quiz.path}">Retake quiz`));

  const retakeId = getAttemptId(await getPage(baseUrl, quiz.path, headers));
  assert.notEqual(retakeId, attemptId);
  const retakePath = `${quiz.path}/attempts/${retakeId}`;
  const retake = await submitQuiz(baseUrl, quiz.path, headers, answerFields(quiz.questions, retakeId));
  await assertSaved(retake, retakePath);
  assert.match(await getPage(baseUrl, retakePath, headers), /5 \/ 5<\/strong> correct \(100%\)/);

  const ten = await createQuiz(client, username, 10);
  const tenId = getAttemptId(await getPage(baseUrl, ten.path, headers));
  const tenPath = `${ten.path}/attempts/${tenId}`;
  const tenSubmission = await submitQuiz(baseUrl, ten.path, headers, answerFields(ten.questions, tenId, 3));
  await assertSaved(tenSubmission, tenPath);
  assert.match(await getPage(baseUrl, tenPath, headers), /7 \/ 10<\/strong> correct \(70%\)/);
  const wrongQuiz = await fetch(`${baseUrl}${ten.path}/attempts/${attemptId}`, { headers, redirect: 'manual' });
  assert.equal(wrongQuiz.status, 404);
  await wrongQuiz.text();

  const logout = await fetch(`${baseUrl}/logout`, {
    method: 'POST', headers: { ...headers, Origin: baseUrl }, redirect: 'manual',
  });
  assert.equal(logout.status, 303);
  await logout.text();
  const signedOut = await fetch(`${baseUrl}${resultPath}`, { headers, redirect: 'manual' });
  assert.equal(signedOut.status, 302);
  assert.equal(signedOut.headers.get('location'), '/login');
  await signedOut.text();
  const freshHeaders = await signIn(baseUrl, username, password);
  assert.match(await getPage(baseUrl, resultPath, freshHeaders), /3 \/ 5<\/strong> correct/);

  await verifyIsolation(baseUrl, quiz, resultPath, fields);
  const { rows } = await client.query(
    'SELECT correct_count FROM studytrack.attempts WHERE quiz_id = $1 ORDER BY correct_count',
    [quiz.id],
  );
  assert.deepEqual(rows.map(({ correct_count }) => correct_count), [3, 5]);
}

withTestDatabase((client) => {
  const secret = randomBytes(32).toString('base64url');
  return withServer(client, secret, (baseUrl) => verifyAttempts(client, baseUrl));
}).then(() => {
  console.log('Quiz attempt checks passed for scoring, invalid answers, duplicate submissions, retakes, and account isolation. Test data was rolled back.');
}).catch((error) => {
  console.error('Quiz attempt check failed.', error.message);
  process.exitCode = 1;
});
