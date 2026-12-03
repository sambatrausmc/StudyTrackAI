const { Router, urlencoded } = require('express');
const { rateLimit } = require('express-rate-limit');
const { validateLogin } = require('./auth-validation');
const { startAuthenticatedSession } = require('./authenticated-session');
const { authenticateUser } = require('./users');

const INVALID_LOGIN = 'Username, email, or password is incorrect.';

function renderLogin(response, { status = 200, identifier = '', message = '' } = {}) {
  return response.status(status).render('login', { identifier, message });
}

function requireSameOrigin(request, response, next) {
  const source = request.get('Origin') || request.get('Referer');
  try {
    if (new URL(source).origin === new URL(`${request.protocol}://${request.get('Host')}`).origin) {
      return next();
    }
  } catch {
    // Missing or malformed source headers do not establish a same-origin form submission.
  }

  return renderLogin(response, { status: 403, message: 'Open the sign-in page directly and try again.' });
}

function createLoginRouter(getDatabase) {
  const router = Router();
  const limitAttempts = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    skipSuccessfulRequests: true,
    handler: (_request, response) => renderLogin(response, {
      status: 429,
      message: 'Too many sign-in attempts. Please try again later.',
    }),
  });

  router.use((_request, response, next) => {
    response.set('Cache-Control', 'no-store');
    next();
  });
  router.get('/', (_request, response) => renderLogin(response));

  router.post('/', requireSameOrigin, limitAttempts, urlencoded({ extended: false, limit: '4kb', parameterLimit: 6 }), async (request, response) => {
    const { identifier, password, valid } = validateLogin(request.body);
    if (!valid) return renderLogin(response, { status: 401, identifier, message: INVALID_LOGIN });

    try {
      const user = await authenticateUser(getDatabase(), { identifier, password });
      if (!user) return renderLogin(response, { status: 401, identifier, message: INVALID_LOGIN });

      await startAuthenticatedSession(request, user);
      return response.redirect(303, '/dashboard');
    } catch (error) {
      console.error('Sign-in failed.', error.code || 'UNKNOWN');
      return renderLogin(response, { status: 503, identifier, message: 'Sign-in is temporarily unavailable. Please try again.' });
    }
  });

  return router;
}

module.exports = { createLoginRouter };
