const assert = require('node:assert/strict');
const { randomBytes, randomUUID } = require('node:crypto');
const { once } = require('node:events');
const { getPool } = require('../src/database');
const { createApp } = require('../src/server');
const { createUser } = require('../src/users');

async function expectLoginRedirect(baseUrl, headers) {
  const response = await fetch(`${baseUrl}/dashboard`, { headers, redirect: 'manual' });
  assert.equal(response.status, 302);
  assert.equal(response.headers.get('location'), '/login');
  assert.equal(response.headers.get('cache-control'), 'no-store');
  await response.text();
}

async function verifyDashboard(client) {
  const username = 'dashboard_' + randomUUID().slice(0, 8);
  const password = randomBytes(24).toString('base64url');
  const userId = await createUser(client, { username, email: `${username}@example.test`, password });
  assert.ok(userId, 'Could not create the temporary dashboard test account.');

  const app = createApp({ getDatabase: () => client, sessionSecret: randomBytes(32).toString('base64url') });
  const server = app.listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    const baseUrl = `http://127.0.0.1:${server.address().port}`;
    await expectLoginRedirect(baseUrl);

    const login = await fetch(`${baseUrl}/login`, {
      method: 'POST',
      redirect: 'manual',
      headers: { Origin: baseUrl },
      body: new URLSearchParams({ identifier: username, password }),
    });
    assert.equal(login.status, 303);
    assert.equal(login.headers.get('location'), '/dashboard');
    const sessionCookie = login.headers.get('set-cookie');
    assert.ok(sessionCookie, 'Successful login should issue a session cookie.');
    const headers = { Cookie: sessionCookie.split(';')[0] };
    await login.text();

    const dashboard = await fetch(`${baseUrl}/dashboard?username=other-user`, { headers });
    assert.equal(dashboard.status, 200);
    assert.equal(dashboard.headers.get('cache-control'), 'no-store');
    assert.ok((await dashboard.text()).includes(`<strong>${username}</strong>`), 'The dashboard should render the session username.');

    const home = await fetch(baseUrl, { headers });
    assert.match(await home.text(), /href="\/dashboard"/);

    const expired = await client.query(
      "UPDATE studytrack.sessions SET expire = CURRENT_TIMESTAMP - INTERVAL '1 minute' WHERE sess->>'userId' = $1",
      [userId],
    );
    assert.equal(expired.rowCount, 1);
    await expectLoginRedirect(baseUrl, headers);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

async function main() {
  const pool = getPool();
  try {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await verifyDashboard(client);
    } finally {
      try { await client.query('ROLLBACK'); } finally { client.release(); }
    }
    console.log('Dashboard checks passed for signed-out, signed-in, and expired sessions. Test data was rolled back.');
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  console.error('Dashboard check failed.', error.message);
  process.exitCode = 1;
});
