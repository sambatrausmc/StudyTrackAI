const session = require('express-session');
const PostgresStore = require('connect-pg-simple')(session);
const { SESSION_TTL_SECONDS } = require('./session-config');

function createSessionStore(pool) {
  return new PostgresStore({
    pool,
    schemaName: 'studytrack',
    tableName: 'sessions',
    createTableIfMissing: false,
    ttl: SESSION_TTL_SECONDS,
    disableTouch: true,
    errorLog: (error) => console.error('Session store error.', error?.code || 'UNKNOWN'),
  });
}

module.exports = { createSessionStore };
