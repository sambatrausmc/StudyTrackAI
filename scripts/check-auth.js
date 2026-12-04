const assert = require('node:assert/strict');
const { randomBytes, randomUUID } = require('node:crypto');
const { once } = require('node:events');
const { getPool } = require('../src/database');
const { createApp } = require('../src/server');

async function expectLoginRedirect(baseUrl, headers) {
  const response = await fetch(`${baseUrl}/dashboard`, { headers, redirect: 'manual' });
  assert.equal(response.status, 302);
  assert.equal(response.headers.get('location'), '/login');
  assert.equal(response.headers.get('cache-control'), 'no-store');
  await response.text();
}

async function signUp(baseUrl, account) {
  const response = await fetch(`${baseUrl}/signup`, {
    method: 'POST',
    redirect: 'manual',
    headers: { Origin: baseUrl },
    body: new URLSearchParams(account),
  });
  assert.equal(response.status, 303);
  assert.equal(response.headers.get('location'), '/signup?created=1');
  await response.text();

  const confirmation = await fetch(`${baseUrl}/signup?created=1`);
  assert.equal(confirmation.status, 200);
  assert.match(await confirmation.text(), /<h1>Account created<\/h1>/);
}

async function signIn(baseUrl, identifier, password) {
  const response = await fetch(`${baseUrl}/login`, {
    method: 'POST',
    redirect: 'manual',
    headers: { Origin: baseUrl },
    body: new URLSearchParams({ identifier, password }),
  });
  assert.equal(response.status, 303);
  assert.equal(response.headers.get('location'), '/dashboard');
  const sessionCookie = response.headers.get('set-cookie');
  assert.ok(sessionCookie, 'Successful login should issue a session cookie.');
  await response.text();
  return { Cookie: sessionCookie.split(';')[0] };
}

async function verifyDashboard(baseUrl, headers, username) {
  const dashboard = await fetch(`${baseUrl}/dashboard?username=other-user`, { headers });
  assert.equal(dashboard.status, 200);
  assert.equal(dashboard.headers.get('cache-control'), 'no-store');
  const page = await dashboard.text();
  assert.ok(page.includes(`<strong>${username}</strong>`), 'The dashboard should render the session username.');
  assert.ok(page.includes('<form method="post" action="/logout">'), 'The dashboard should offer a logout form.');
}

async function verifyLogout(baseUrl, headers, client, userId) {
  const getLogout = await fetch(`${baseUrl}/logout`, { headers, redirect: 'manual' });
  assert.equal(getLogout.status, 404);
  await getLogout.text();

  const crossOrigin = await fetch(`${baseUrl}/logout`, {
    method: 'POST',
    headers: { ...headers, Origin: 'https://example.test' },
  });
  assert.equal(crossOrigin.status, 403);
  assert.equal(crossOrigin.headers.get('set-cookie'), null);
  await crossOrigin.text();

  const dashboard = await fetch(`${baseUrl}/dashboard`, { headers, redirect: 'manual' });
  assert.equal(dashboard.status, 200, 'Rejected logout requests should leave the session active.');
  await dashboard.text();

  const logout = await fetch(`${baseUrl}/logout`, {
    method: 'POST',
    headers: { ...headers, Origin: baseUrl },
    redirect: 'manual',
  });
  assert.equal(logout.status, 303);
  assert.equal(logout.headers.get('location'), '/login');
  const clearedCookie = logout.headers.get('set-cookie');
  assert.ok(clearedCookie?.startsWith('studytrack.sid=;'), 'Logout should clear the session cookie.');
  const expiry = clearedCookie.match(/;\s*Expires=([^;]+)/i)?.[1];
  assert.ok(Date.parse(expiry) < Date.now(), 'The cleared cookie should expire in the past.');
  await logout.text();

  const sessions = await client.query(
    "SELECT 1 FROM studytrack.sessions WHERE sess->>'userId' = $1",
    [userId],
  );
  assert.equal(sessions.rowCount, 0, 'Logout should delete the session from PostgreSQL.');
  await expectLoginRedirect(baseUrl, headers);
}

async function withServer(client, sessionSecret, check) {
  const app = createApp({ getDatabase: () => client, sessionSecret });
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    return await check(`http://127.0.0.1:${server.address().port}`);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

async function verifyAuth(client) {
  const username = 'auth_' + randomUUID().slice(0, 8);
  const email = `${username}@example.test`;
  const password = randomBytes(24).toString('base64url');
  const sessionSecret = randomBytes(32).toString('base64url');

  const headers = await withServer(client, sessionSecret, async (baseUrl) => {
    await expectLoginRedirect(baseUrl);
    await signUp(baseUrl, { username, email, password });
    const loginHeaders = await signIn(baseUrl, username, password);
    await verifyDashboard(baseUrl, loginHeaders, username);

    const home = await fetch(baseUrl, { headers: loginHeaders });
    assert.match(await home.text(), /href="\/dashboard"/);
    return loginHeaders;
  });

  const account = await client.query('SELECT id FROM studytrack.users WHERE username = $1', [username]);
  assert.equal(account.rowCount, 1, 'Signup should persist the new account.');
  const userId = account.rows[0].id;

  await withServer(client, sessionSecret, async (baseUrl) => {
    await verifyDashboard(baseUrl, headers, username);
    await verifyLogout(baseUrl, headers, client, userId);

    const nextHeaders = await signIn(baseUrl, email, password);
    const expired = await client.query(
      "UPDATE studytrack.sessions SET expire = CURRENT_TIMESTAMP - INTERVAL '1 minute' WHERE sess->>'userId' = $1",
      [userId],
    );
    assert.equal(expired.rowCount, 1);
    await expectLoginRedirect(baseUrl, nextHeaders);
  });
}

async function withTestDatabase(check) {
  const pool = getPool();
  try {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await check(client);
    } finally {
      try { await client.query('ROLLBACK'); } finally { client.release(); }
    }
  } finally {
    await pool.end();
  }
}

if (require.main === module) {
  withTestDatabase(verifyAuth).then(() => {
    console.log('Auth checks passed for signup, sign-in, dashboard access across server instances, logout, and session expiry. Test data was rolled back.');
  }).catch((error) => {
    console.error('Auth check failed.', error.message);
    process.exitCode = 1;
  });
}

module.exports = { signIn, signUp, withServer, withTestDatabase };
