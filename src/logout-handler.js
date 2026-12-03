const { promisify } = require('node:util');
const { isSameOrigin } = require('./request-origin');
const { getSessionCookieOptions, SESSION_COOKIE_NAME } = require('./session-config');

function createLogoutHandler(secure) {
  const cookieOptions = getSessionCookieOptions(secure);

  return async (request, response) => {
    response.set('Cache-Control', 'no-store');
    if (!isSameOrigin(request)) {
      return response.status(403).send('Open the dashboard and try again.');
    }

    const session = request.session;
    if (session?.userId) {
      try {
        await promisify(session.destroy).call(session);
      } catch (error) {
        console.error('Sign-out failed.', error.code || 'UNKNOWN');
        return response.status(503).send('Could not log out. Please try again.');
      }
    }

    response.clearCookie(SESSION_COOKIE_NAME, cookieOptions);
    return response.redirect(303, '/login');
  };
}

module.exports = { createLogoutHandler };
