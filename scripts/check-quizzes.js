const assert = require('node:assert/strict');
const { randomBytes, randomUUID } = require('node:crypto');
const { signIn, signUp, withServer, withTestDatabase } = require('./check-auth');
const { requestQuiz } = require('../src/openai-quiz');
const { parseQuizQuestions } = require('../src/quiz-output');

const sampleNotes = [
  'Water evaporates when it changes from a liquid to a gas.',
  'Condensation turns water vapor into liquid droplets.',
  'Precipitation is water falling from clouds as rain, snow, sleet, or hail.',
  'Runoff flows over land into streams and rivers.',
  'Infiltration happens when water seeps into the ground.',
  'Transpiration releases water vapor from plants.',
].join('\n');

const quiz = { title: 'Water cycle practice', notes: sampleNotes, questionCount: '5', difficulty: 'medium' };

function fixtureQuestions(count) {
  return Array.from({ length: count }, (_, index) => ({
    prompt: `Sample question ${index + 1}?`,
    choices: ['Evaporation', 'Condensation', 'Runoff', 'Infiltration'],
    correctIndex: 0,
    explanation: 'Sample explanation for the answer key.',
  }));
}

function fixtureOpenAiResponse(options) {
  const request = JSON.parse(options.body);
  assert.equal(request.store, false);
  assert.equal(request.text.format.strict, true);
  assert.equal(options.headers.Authorization, 'Bearer quiz-test-key');

  if (request.input === 'Provider failure fixture') return new Response(null, { status: 503 });
  const count = request.text.format.schema.properties.questions.minItems;
  assert.ok(count === 5 || count === 10);
  const questions = fixtureQuestions(count);
  if (request.input === 'Invalid output fixture') questions[0].choices[1] = ' evaporation ';

  return Response.json({
    status: 'completed',
    output: [
      { type: 'reasoning' },
      {
        type: 'message',
        role: 'assistant',
        content: [{ type: 'output_text', text: JSON.stringify({ questions }) }],
      },
    ],
  });
}

function submitQuiz(baseUrl, headers, fields, origin = baseUrl) {
  return fetch(`${baseUrl}/quizzes`, {
    method: 'POST',
    headers: { ...headers, Origin: origin },
    body: new URLSearchParams(fields),
    redirect: 'manual',
  });
}

async function dashboardPage(baseUrl, headers, path = '/dashboard') {
  const response = await fetch(`${baseUrl}${path}`, { headers, redirect: 'manual' });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  return response.text();
}

async function createAccount(baseUrl) {
  const username = 'quiz_' + randomUUID().slice(0, 8);
  const password = randomBytes(20).toString('base64url');
  await signUp(baseUrl, { username, email: `${username}@example.test`, password });
  return { username, password };
}

async function verifyGuestAccess(baseUrl) {
  const page = await fetch(`${baseUrl}/quizzes/new`, { redirect: 'manual' });
  const post = await submitQuiz(baseUrl, {}, quiz);
  for (const response of [page, post]) {
    assert.equal(response.status, 302);
    assert.equal(response.headers.get('location'), '/login');
    await response.text();
  }
}

async function verifyQuizErrors(baseUrl, headers) {
  const crossOrigin = await submitQuiz(baseUrl, headers, quiz, 'https://example.test');
  assert.equal(crossOrigin.status, 403);
  await crossOrigin.text();

  const invalidInput = await submitQuiz(baseUrl, headers, { ...quiz, questionCount: '7', title: '' });
  assert.equal(invalidInput.status, 422);
  assert.match(await invalidInput.text(), /Choose 5 or 10 questions/);

  for (const notes of ['Provider failure fixture', 'Invalid output fixture']) {
    const response = await submitQuiz(baseUrl, headers, { ...quiz, notes, questionCount: '10', difficulty: 'hard' });
    assert.equal(response.status, 502);
    const form = await response.text();
    assert.ok(form.includes(notes));
    assert.match(form, /<option value="10" selected/);
    assert.match(form, /<option value="hard" selected/);
    assert.match(form, /Your notes are still here/);
  }

  assert.match(await dashboardPage(baseUrl, headers), /create your first quiz/i);
}

async function saveFromForm(baseUrl, headers, fields) {
  const response = await submitQuiz(baseUrl, headers, fields);
  assert.equal(response.status, 303);
  assert.equal(response.headers.get('location'), '/dashboard?quiz=created');
  await response.text();
}

async function verifyQuizzes(client, baseUrl) {
  await verifyGuestAccess(baseUrl);
  const owner = await createAccount(baseUrl);
  const headers = await signIn(baseUrl, owner.username, owner.password);
  assert.match(await dashboardPage(baseUrl, headers), /href="\/quizzes\/new"/);

  const form = await fetch(`${baseUrl}/quizzes/new`, { headers, redirect: 'manual' });
  assert.equal(form.status, 200);
  assert.match(await form.text(), /name="notes"/);
  await verifyQuizErrors(baseUrl, headers);

  await saveFromForm(baseUrl, headers, { ...quiz, notes: sampleNotes.replaceAll('\n', '\r\n'), userId: randomUUID() });
  await saveFromForm(baseUrl, headers, { ...quiz, title: 'Water cycle challenge', questionCount: '10', difficulty: 'hard' });

  const page = await dashboardPage(baseUrl, headers, '/dashboard?quiz=created');
  assert.match(page, /Quiz saved to your account/);
  assert.match(page, /Water cycle practice/);
  assert.match(page, /Water cycle challenge/);
  assert.match(page, /5 questions · medium/);
  assert.match(page, /10 questions · hard/);
  assert.doesNotMatch(page, /Sample explanation for the answer key/);

  const logout = await fetch(`${baseUrl}/logout`, {
    method: 'POST', headers: { ...headers, Origin: baseUrl }, redirect: 'manual',
  });
  assert.equal(logout.status, 303);
  await logout.text();

  const nextHeaders = await signIn(baseUrl, owner.username, owner.password);
  const reopened = await dashboardPage(baseUrl, nextHeaders);
  assert.match(reopened, /Water cycle practice/);
  assert.match(reopened, /Water cycle challenge/);

  const other = await createAccount(baseUrl);
  const otherHeaders = await signIn(baseUrl, other.username, other.password);
  assert.doesNotMatch(await dashboardPage(baseUrl, otherHeaders), /Water cycle (practice|challenge)/);
  await saveFromForm(baseUrl, otherHeaders, { ...quiz, title: 'Separate account quiz' });
  assert.doesNotMatch(await dashboardPage(baseUrl, nextHeaders), /Separate account quiz/);

  const { rows } = await client.query(
    `SELECT quiz.question_count, quiz.questions, quiz.notes
     FROM studytrack.quizzes AS quiz
     JOIN studytrack.users AS owner ON owner.id = quiz.user_id
     WHERE owner.username = $1
     ORDER BY quiz.question_count`,
    [owner.username],
  );
  assert.deepEqual(rows.map(({ question_count, questions }) => [question_count, questions.length]), [[5, 5], [10, 10]]);
  assert.equal(rows[0].questions[0].correctIndex, 0);
  assert.equal(rows[0].notes, sampleNotes);
}

async function checkWithControlledResponses() {
  const originalFetch = globalThis.fetch;
  process.env.OPENAI_API_KEY = 'quiz-test-key';
  globalThis.fetch = (url, options) => url === 'https://api.openai.com/v1/responses'
    ? Promise.resolve(fixtureOpenAiResponse(options))
    : originalFetch(url, options);
  try {
    const secret = randomBytes(32).toString('base64url');
    await withTestDatabase((client) => withServer(client, secret, (baseUrl) => verifyQuizzes(client, baseUrl)));
    console.log('Quiz checks passed for both counts, retry, persistence, and account isolation. Test data was rolled back.');
  } finally {
    globalThis.fetch = originalFetch;
  }
}

async function checkLiveOpenAi() {
  const input = { notes: sampleNotes, questionCount: 5, difficulty: 'medium' };
  assert.ok(parseQuizQuestions(await requestQuiz(input), input.questionCount), 'OpenAI should return five valid questions.');
  console.log('The live OpenAI API returned five valid questions from the sample notes.');
}

const check = process.argv.includes('--live') ? checkLiveOpenAi : checkWithControlledResponses;
check().catch((error) => {
  console.error('Quiz check failed.', error.message);
  process.exitCode = 1;
});
