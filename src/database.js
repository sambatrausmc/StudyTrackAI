const path = require('node:path');
const { Pool } = require('pg');

let pool;

function getPool() {
  if (pool) return pool;

  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('Set DATABASE_URL in .env to connect to PostgreSQL.');
  }

  const url = new URL(connectionString);
  if (!['postgres:', 'postgresql:'].includes(url.protocol)) {
    throw new Error('DATABASE_URL must be a PostgreSQL connection string.');
  }

  url.searchParams.set('sslmode', 'verify-full');
  if (url.hostname.endsWith('.pooler.supabase.com')) {
    url.searchParams.set('sslrootcert', path.join(__dirname, '..', 'certs', 'supabase-root-ca.crt'));
  }
  pool = new Pool({
    connectionString: url.toString(),
    connectionTimeoutMillis: 5000,
    max: 5,
  });

  pool.on('error', (error) => {
    console.error('An idle database connection closed unexpectedly.', error.code || 'UNKNOWN');
  });

  return pool;
}

module.exports = { getPool };
