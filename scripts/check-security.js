const assert = require('node:assert/strict');
const { randomBytes, randomUUID } = require('node:crypto');
const { signIn, signUp, withServer, withTestDatabase } = require('./check-auth');
const { configureRuntimeRole } = require('./setup-runtime-role');
const { DAILY_ACCOUNT_LIMIT, DAILY_SITE_LIMIT } = require('../src/quiz-generation-quota');
const { listQuizzes } = require('../src/quizzes');

const notes = 'Water vapor condenses into liquid droplets. Precipitation falls from clouds.';
const fields = { title: 'Security check quiz', notes, difficulty: 'medium', questionCount: '5' };

function postForm(baseUrl, route, { fields: body, headers, origin = baseUrl }) {
  return fetch(baseUrl + route, {
    method: 'POST',
    redirect: 'manual',
    headers: { ...headers, Origin: origin },
    body: new URLSearchParams(body),
  });
}

async function verifySignupAndHeaders() {
  await withServer({}, randomBytes(32).toString('base64url'), async (baseUrl) => {
    const page = await fetch(baseUrl + '/signup');
    assert.equal(page.status, 200);
    assert.equal(page.headers.get('cache-control'), 'no-store');
    assert.equal(page.headers.get('x-frame-options'), 'DENY');
    assert.equal(page.headers.get('referrer-policy'), 'same-origin');
    const csp = page.headers.get('content-security-policy');
    assert.match(csp, /frame-ancestors 'none'/);
    assert.match(csp, /script-src 'self'/);
    assert.match(csp, /style-src 'self'/);
    assert.doesNotMatch(csp, /upgrade-insecure-requests/);
    await page.text();

    const rejected = await postForm(baseUrl, '/signup', { fields: {}, origin: 'https://example.test' });
    assert.equal(rejected.status, 403);
    await rejected.text();
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const incomplete = await postForm(baseUrl, '/signup', { fields: {} });
      assert.equal(incomplete.status, 422);
      await incomplete.text();
    }
    const throttled = await postForm(baseUrl, '/signup', { fields: {} });
    assert.equal(throttled.status, 429);
    assert.ok(Number(throttled.headers.get('retry-after')) > 0);
    assert.match(await throttled.text(), /Too many signup attempts/);
  });
}

async function prepareTestRole(client) {
  const password = randomBytes(32).toString('base64url');
  await configureRuntimeRole(client, password);
  await configureRuntimeRole(client, password);
  const { rows: [privileges] } = await client.query(`
    SELECT has_schema_privilege('studytrack_app', 'studytrack', 'CREATE') AS schema_create,
           has_table_privilege('studytrack_app', 'studytrack.schema_migrations', 'SELECT') AS migration_read,
           has_table_privilege('studytrack_app', 'studytrack.quizzes', 'DELETE') AS quiz_delete
  `);
  assert.deepEqual(privileges, { schema_create: false, migration_read: false, quiz_delete: false });
  await client.query('GRANT studytrack_app TO CURRENT_USER WITH SET TRUE');
  await client.query('SET LOCAL ROLE studytrack_app');
}

async function testAccount(baseUrl, client) {
  const username = 'secure_' + randomUUID().slice(0, 8);
  const password = randomBytes(24).toString('base64url');
  await signUp(baseUrl, { username, email: `${username}@example.test`, password });
  const headers = await signIn(baseUrl, username, password);
  const { rows: [user] } = await client.query('SELECT id FROM studytrack.users WHERE username = $1', [username]);
  return { headers, id: user.id };
}

async function setSiteUsage(client, count) {
  await client.query(
    `INSERT INTO studytrack.quiz_generation_daily (day, request_count)
     VALUES ((statement_timestamp() AT TIME ZONE 'UTC')::date, $1)
     ON CONFLICT (day) DO UPDATE SET request_count = EXCLUDED.request_count`,
    [count],
  );
}

async function verifyAttemptAndLogout(client, baseUrl, account) {
  const [quiz] = await listQuizzes(client, account.id);
  const quizPath = `/quizzes/${quiz.id}`;
  const page = await fetch(baseUrl + quizPath, { headers: account.headers, redirect: 'manual' });
  assert.equal(page.status, 200);
  const attemptId = (await page.text()).match(/name="attemptId" value="([0-9a-f-]+)"/)?.[1];
  assert.ok(attemptId);
  const answers = { attemptId, 'answer-0': '1', 'answer-1': '0', 'answer-2': '0', 'answer-3': '0', 'answer-4': '0' };
  const saved = await postForm(baseUrl, quizPath + '/attempts', { headers: account.headers, fields: answers });
  assert.equal(saved.status, 303);
  const resultPath = saved.headers.get('location');
  await saved.text();
  const result = await fetch(baseUrl + resultPath, { headers: account.headers });
  assert.match(await result.text(), /4 \/ 5<\/strong> correct/);
  const history = await fetch(baseUrl + '/history', { headers: account.headers });
  assert.ok((await history.text()).includes(resultPath));
  const practice = await postForm(baseUrl, resultPath + '/practice', { headers: account.headers, fields: { 'answer-0': '0' } });
  assert.match(await practice.text(), /answer-correct/);
  const logout = await postForm(baseUrl, '/logout', { headers: account.headers, fields: {} });
  assert.equal(logout.status, 303);
  await logout.text();
}

async function verifyQuotas(client, calls) {
  await prepareTestRole(client);
  await setSiteUsage(client, 0);
  const secret = randomBytes(32).toString('base64url');
  const accounts = await withServer(client, secret, async (baseUrl) => {
    const owner = await testAccount(baseUrl, client);
    const other = await testAccount(baseUrl, client);
    const incomplete = await postForm(baseUrl, '/quizzes', { headers: owner.headers, fields: {} });
    assert.equal(incomplete.status, 422);
    await incomplete.text();
    await client.query(
      `INSERT INTO studytrack.quiz_generation_daily_users (user_id, day, request_count)
       VALUES ($1, (statement_timestamp() AT TIME ZONE 'UTC')::date, $2)`,
      [owner.id, DAILY_ACCOUNT_LIMIT - 1],
    );
    const generated = await postForm(baseUrl, '/quizzes', { fields, headers: owner.headers });
    assert.equal(generated.status, 303);
    await generated.text();
    assert.equal(calls.length, 1);
    return { owner, other };
  });

  await withServer(client, secret, async (baseUrl) => {
    const denied = await postForm(baseUrl, '/quizzes', { fields, headers: accounts.owner.headers });
    assert.equal(denied.status, 429);
    const form = await denied.text();
    assert.match(form, /reached your daily quiz limit/);
    assert.ok(form.includes(notes));
    assert.equal(calls.length, 1);
    const { rows: [site] } = await client.query(
      "SELECT request_count FROM studytrack.quiz_generation_daily WHERE day = (statement_timestamp() AT TIME ZONE 'UTC')::date",
    );
    assert.equal(site.request_count, 1, 'The account rejection should preserve the site quota.');
    await verifyAttemptAndLogout(client, baseUrl, accounts.owner);

    await setSiteUsage(client, DAILY_SITE_LIMIT - 1);
    const responses = await Promise.all([
      postForm(baseUrl, '/quizzes', { fields, headers: accounts.other.headers }),
      postForm(baseUrl, '/quizzes', { fields, headers: accounts.other.headers }),
    ]);
    assert.deepEqual(responses.map((response) => response.status).sort(), [303, 429]);
    for (const response of responses) {
      const body = await response.text();
      if (response.status === 429) assert.match(body, /StudyTrack AI reached its daily quiz limit/);
    }
    assert.equal(calls.length, 2, 'Only one request should take the final site-wide slot.');
  });

  const unavailable = {
    query(sql, params) {
      if (sql.includes('studytrack.reserve_quiz_generation')) return Promise.reject(new Error('Controlled database failure'));
      return client.query(sql, params);
    },
  };
  await withServer(unavailable, secret, async (baseUrl) => {
    const denied = await postForm(baseUrl, '/quizzes', { fields, headers: accounts.other.headers });
    assert.equal(denied.status, 503);
    assert.match(await denied.text(), /Your notes are still here/);
    assert.equal(calls.length, 2);
  });
}

async function main() {
  const realFetch = globalThis.fetch;
  const calls = [];
  process.env.NODE_ENV = 'test';
  process.env.OPENAI_API_KEY = 'security-test-fixture';
  globalThis.fetch = (url, options) => {
    if (url !== 'https://api.openai.com/v1/responses') return realFetch(url, options);

    calls.push(true);
    const questions = Array.from({ length: 5 }, (_, index) => ({
      prompt: `Fixture question ${index + 1}?`,
      choices: ['Condensation', 'Runoff', 'Precipitation', 'Infiltration'],
      correctIndex: 0,
      explanation: 'The notes describe condensation.',
    }));
    return Promise.resolve(Response.json({
      status: 'completed',
      output: [{ type: 'message', role: 'assistant', content: [
        { type: 'output_text', text: JSON.stringify({ questions }) },
      ] }],
    }));
  };
  try {
    await verifySignupAndHeaders();
    await withTestDatabase((client) => verifyQuotas(client, calls));
  } finally {
    globalThis.fetch = realFetch;
  }
  console.log('Signup, security headers, restricted database access, and persistent generation quotas passed. Test changes were rolled back.');
}

main().catch((error) => {
  console.error('Security check failed.', error.message);
  process.exitCode = 1;
});
