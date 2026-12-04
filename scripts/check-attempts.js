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

function postAnswers(baseUrl, path, headers, fields, origin = baseUrl) {
  return fetch(`${baseUrl}${path}`, {
    method: 'POST',
    headers: { ...headers, Origin: origin },
    body: fields,
    redirect: 'manual',
  });
}

async function verifyRejections(baseUrl, path, headers, fields) {
  const guest = await postAnswers(baseUrl, path, {}, fields);
  assert.equal(guest.status, 302);
  assert.equal(guest.headers.get('location'), '/login');
  await guest.text();

  const crossOrigin = await postAnswers(baseUrl, path, headers, fields, 'https://example.test');
  assert.equal(crossOrigin.status, 403);
  await crossOrigin.text();

  const incomplete = new URLSearchParams(fields);
  incomplete.delete('answer-4');
  const rejection = await postAnswers(baseUrl, path, headers, incomplete);
  assert.equal(rejection.status, 422);
  const form = await rejection.text();
  assert.equal(getAttemptId(form), fields.get('attemptId'));
  assert.match(form, /Choose one answer for every question/);
  assert.match(form, /name="answer-0" value="1" required\s+checked/);

  const repeated = new URLSearchParams(fields);
  repeated.append('answer-0', '0');
  const repeatedAnswer = await postAnswers(baseUrl, path, headers, repeated);
  assert.equal(repeatedAnswer.status, 422);
  await repeatedAnswer.text();

  const badId = new URLSearchParams(fields);
  badId.set('attemptId', 'invalid');
  const invalidAttempt = await postAnswers(baseUrl, path, headers, badId);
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
  const history = await getPage(baseUrl, '/history', other.headers);
  assert.match(history, /Complete a quiz to see your results here/);
  assert.ok(!history.includes(resultPath));
  for (const path of [quiz.path, resultPath, `${resultPath}/practice`]) {
    const response = await fetch(`${baseUrl}${path}`, { headers: other.headers, redirect: 'manual' });
    assert.equal(response.status, 404);
    await response.text();
  }
  for (const path of [`${quiz.path}/attempts`, `${resultPath}/practice`]) {
    const response = await postAnswers(baseUrl, path, other.headers, fields);
    assert.equal(response.status, 404);
    await response.text();
  }
}

async function verifyMissedPractice(baseUrl, headers, resultPath, perfectResultPath) {
  const path = `${resultPath}/practice`;
  const result = await getPage(baseUrl, resultPath, headers);
  assert.ok(result.includes(`href="${path}">Practice missed questions`));

  const practice = await getPage(baseUrl, path, headers);
  assert.ok(practice.includes(`href="${resultPath}"`));
  assert.match(practice, /Unscored practice/);
  assert.match(practice, /Sample question 1 &lt;practice&gt;/);
  assert.match(practice, /Sample question 2 &lt;practice&gt;/);
  assert.doesNotMatch(practice, /Sample question [345] &lt;practice&gt;|name="answer-2"/);
  assert.ok(!practice.includes(explanation));

  const incomplete = await postAnswers(baseUrl, path, headers, new URLSearchParams({ 'answer-0': '0' }));
  assert.equal(incomplete.status, 422);
  const form = await incomplete.text();
  assert.match(form, /Choose one answer for every practice question/);
  assert.match(form, /name="answer-0" value="0" required\s+checked/);

  const fields = new URLSearchParams({ 'answer-0': '0', 'answer-1': '0' });
  const crossOrigin = await postAnswers(baseUrl, path, headers, fields, 'https://example.test');
  assert.equal(crossOrigin.status, 403);
  await crossOrigin.text();
  const submitted = await postAnswers(baseUrl, path, headers, fields);
  assert.equal(submitted.status, 200);
  const feedback = await submitted.text();
  assert.match(feedback, /answer-correct/);
  assert.match(feedback, /answer-incorrect/);
  assert.ok(feedback.includes(explanation));
  assert.ok(feedback.includes(`href="${path}">Practice again`));
  assert.doesNotMatch(feedback, /Sample question [345] &lt;practice&gt;/);

  const perfectResult = await getPage(baseUrl, perfectResultPath, headers);
  assert.doesNotMatch(perfectResult, /Practice missed questions/);
  const emptyPractice = await getPage(baseUrl, `${perfectResultPath}/practice`, headers);
  assert.match(emptyPractice, /You got every question right/);
  assert.doesNotMatch(emptyPractice, /Check answers/);
}

async function verifyAttempts(client, baseUrl) {
  const { username, password, headers } = await createAccount(baseUrl);
  const quiz = await createQuiz(client, username, 5);
  const dashboard = await getPage(baseUrl, '/dashboard', headers);
  assert.ok(dashboard.includes(`href="${quiz.path}"`));
  assert.match(dashboard, /href="\/history">History/);

  const page = await getPage(baseUrl, quiz.path, headers);
  assert.match(page, /Sample question 1 &lt;practice&gt;/);
  assert.match(page, /<script src="\/take-quiz\.js"/);
  assert.ok(!page.includes(explanation), 'Explanations must stay on the server until scoring.');
  assert.doesNotMatch(page, /correctIndex|data-correct/);

  const attemptId = getAttemptId(page);
  const submitPath = `${quiz.path}/attempts`;
  const resultPath = `${submitPath}/${attemptId}`;
  const fields = answerFields(quiz.questions, attemptId, 2);
  fields.set('correctCount', '5');
  await verifyRejections(baseUrl, submitPath, headers, fields);

  const submissions = await Promise.all([
    postAnswers(baseUrl, submitPath, headers, fields),
    postAnswers(baseUrl, submitPath, headers, fields),
  ]);
  await Promise.all(submissions.map((response) => assertSaved(response, resultPath)));
  const changed = await postAnswers(baseUrl, submitPath, headers, answerFields(quiz.questions, attemptId));
  await assertSaved(changed, resultPath);

  const result = await getPage(baseUrl, resultPath, headers);
  assert.match(result, /3 \/ 5<\/strong> correct \(60%\)/);
  assert.match(result, /Your answer[\s\S]*Second choice[\s\S]*Correct answer[\s\S]*First choice/);
  assert.match(result, /answer-incorrect/);
  assert.ok(result.includes(explanation));
  assert.ok(result.includes(`href="${quiz.path}">Retake quiz`));
  assert.match(result, /href="\/history">History/);

  // PostgreSQL's now() stays fixed within the test transaction.
  await client.query(
    "UPDATE studytrack.attempts SET completed_at = now() - interval '1 hour' WHERE quiz_id = $1 AND id = $2",
    [quiz.id, attemptId],
  );
  const retakeId = getAttemptId(await getPage(baseUrl, quiz.path, headers));
  assert.notEqual(retakeId, attemptId);
  const retakePath = `${submitPath}/${retakeId}`;
  const retake = await postAnswers(baseUrl, submitPath, headers, answerFields(quiz.questions, retakeId));
  await assertSaved(retake, retakePath);
  assert.match(await getPage(baseUrl, retakePath, headers), /5 \/ 5<\/strong> correct \(100%\)/);

  const ten = await createQuiz(client, username, 10);
  const tenId = getAttemptId(await getPage(baseUrl, ten.path, headers));
  const tenPath = `${ten.path}/attempts/${tenId}`;
  const tenSubmission = await postAnswers(baseUrl, `${ten.path}/attempts`, headers, answerFields(ten.questions, tenId, 3));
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
  for (const path of ['/history', resultPath, `${resultPath}/practice`]) {
    const signedOut = await fetch(`${baseUrl}${path}`, { headers, redirect: 'manual' });
    assert.equal(signedOut.status, 302);
    assert.equal(signedOut.headers.get('location'), '/login');
    await signedOut.text();
  }
  const freshHeaders = await signIn(baseUrl, username, password);
  const history = await getPage(baseUrl, '/history', freshHeaders);
  const olderLink = history.indexOf(`href="${resultPath}"`);
  const retakeLink = history.indexOf(`href="${retakePath}"`);
  assert.ok(retakeLink >= 0 && olderLink > retakeLink, 'History should show the newer retake before the original.');
  assert.ok(history.includes(`href="${tenPath}"`));
  assert.match(history, /<time datetime="[^"]+Z"/);
  assert.match(history, /3 \/ 5 correct/);
  assert.match(history, /5 \/ 5 correct/);

  await verifyMissedPractice(baseUrl, freshHeaders, resultPath, retakePath);
  assert.equal(await getPage(baseUrl, '/history', freshHeaders), history);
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
  console.log('Quiz attempt checks passed for scoring, validation, duplicate submissions, retakes, history, missed-question practice, and account isolation. Test data was rolled back.');
}).catch((error) => {
  console.error('Quiz attempt check failed.', error.message);
  process.exitCode = 1;
});
