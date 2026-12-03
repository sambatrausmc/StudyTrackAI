const session = require('express-session');
const { getSessionCookieOptions, SESSION_COOKIE_NAME, SESSION_TTL_SECONDS } = require('./session-config');
const { createSessionStore } = require('./session-store');

function createSessionMiddleware(getDatabase, { secret, secure }) {
  const store = createSessionStore({
    query: async (sql, values) => getDatabase().query(sql, values),
  });

  return session({
    name: SESSION_COOKIE_NAME,
    secret,
    store,
    resave: false,
    saveUninitialized: false,
    cookie: {
      ...getSessionCookieOptions(secure),
      maxAge: SESSION_TTL_SECONDS * 1000,
    },
  });
}

module.exports = { createSessionMiddleware };
