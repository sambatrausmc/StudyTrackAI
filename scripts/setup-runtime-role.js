const { createHash, createHmac, pbkdf2Sync, randomBytes } = require('node:crypto');
const { readFile } = require('node:fs/promises');
const path = require('node:path');
const { getPool } = require('../src/database');

function makePasswordVerifier(password) {
  if (typeof password !== 'string' || !/^[A-Za-z0-9_-]{32,128}$/.test(password)) {
    throw new Error('Set STUDYTRACK_RUNTIME_PASSWORD to a random base64url value of 32 to 128 characters.');
  }

  // PostgreSQL accepts a SCRAM verifier so the SQL statement carries no plaintext password.
  const iterations = 4096;
  const salt = randomBytes(16);
  const saltedPassword = pbkdf2Sync(password, salt, iterations, 32, 'sha256');
  const clientKey = createHmac('sha256', saltedPassword).update('Client Key').digest();
  const storedKey = createHash('sha256').update(clientKey).digest('base64');
  const serverKey = createHmac('sha256', saltedPassword).update('Server Key').digest('base64');
  return `SCRAM-SHA-256$${iterations}:${salt.toString('base64')}$${storedKey}:${serverKey}`;
}

async function configureRuntimeRole(client, password) {
  const verifier = makePasswordVerifier(password);
  const grants = await readFile(path.join(__dirname, 'runtime-role.sql'), 'utf8');
  await client.query(grants);
  const { rows: [row] } = await client.query(
    "SELECT format('ALTER ROLE studytrack_app PASSWORD %L', $1::text) AS statement",
    [verifier],
  );
  await client.query(row.statement);
}

async function main() {
  const pool = getPool();
  try {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      // Serialize role preparation when more than one administrator runs this command.
      await client.query("SELECT pg_advisory_xact_lock(hashtext('studytrack.runtime_role')::bigint)");
      await configureRuntimeRole(client, process.env.STUDYTRACK_RUNTIME_PASSWORD);
      await client.query('COMMIT');
      console.log('Prepared the studytrack_app database login.');
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {});
      throw error;
    } finally {
      client.release();
    }
  } finally {
    await pool.end();
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error('Runtime database setup failed. Check the admin connection, migrations, and runtime password.', error.code || '');
    process.exitCode = 1;
  });
}

module.exports = { configureRuntimeRole };
