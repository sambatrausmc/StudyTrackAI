const { readFile, readdir } = require('node:fs/promises');
const path = require('node:path');
const { getPool } = require('../src/database');

const migrationsDir = path.join(__dirname, '..', 'migrations');

async function applyMigrations(client) {
  const files = (await readdir(migrationsDir)).filter((name) => name.endsWith('.sql')).sort();
  await client.query('BEGIN');

  try {
    // Only one process should select and apply pending migrations at a time.
    await client.query("SELECT pg_advisory_xact_lock(hashtext('studytrack.schema_migrations')::bigint)");
    await client.query(`
      CREATE SCHEMA IF NOT EXISTS studytrack;
      REVOKE ALL ON SCHEMA studytrack FROM PUBLIC;
      CREATE TABLE IF NOT EXISTS studytrack.schema_migrations (
        filename text PRIMARY KEY,
        applied_at timestamptz NOT NULL DEFAULT now()
      );
    `);
    const { rows } = await client.query('SELECT filename FROM studytrack.schema_migrations');
    const applied = new Set(rows.map((row) => row.filename));
    const pending = files.filter((filename) => !applied.has(filename));

    for (const filename of pending) {
      await client.query(await readFile(path.join(migrationsDir, filename), 'utf8'));
      await client.query('INSERT INTO studytrack.schema_migrations (filename) VALUES ($1)', [filename]);
    }

    await client.query('COMMIT');
    return pending;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  }
}

async function main() {
  const pool = getPool();
  try {
    const client = await pool.connect();
    try {
      const applied = await applyMigrations(client);
      console.log(applied.length ? `Applied migrations: ${applied.join(', ')}` : 'Database is up to date.');
    } finally {
      client.release();
    }
  } finally {
    await pool.end();
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error('Database migration failed. Check DATABASE_URL and database access.', error.code || '');
    process.exitCode = 1;
  });
}

module.exports = { applyMigrations };
