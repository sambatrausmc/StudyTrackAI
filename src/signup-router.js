const { Router, urlencoded } = require('express');
const { rateLimit } = require('express-rate-limit');
const { validateSignup } = require('./auth-validation');
const { isSameOrigin } = require('./request-origin');
const { createUser } = require('./users');

function renderSignup(response, { status = 200, values = {}, errors = {}, message = '', created = false } = {}) {
  return response.status(status).render('signup', { values, errors, message, created });
}

function requireSignupOrigin(request, response, next) {
  if (isSameOrigin(request)) return next();
  return renderSignup(response, { status: 403, message: 'Open the signup page directly and try again.' });
}

function createSignupRouter(getDatabase) {
  const router = Router();
  const limitSignup = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 5,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_request, response) => renderSignup(response, {
      status: 429,
      message: 'Too many signup attempts. Please try again in a few minutes.',
    }),
  });

  router.use((_request, response, next) => {
    response.set('Cache-Control', 'no-store');
    next();
  });
  router.get('/', (request, response) => {
    return renderSignup(response, { created: request.query.created === '1' });
  });

  router.post('/', requireSignupOrigin, limitSignup, urlencoded({ extended: false, limit: '4kb', parameterLimit: 6 }), async (request, response) => {
    const { values, password, errors } = validateSignup(request.body);
    if (Object.keys(errors).length) {
      return renderSignup(response, { status: 422, values, errors });
    }

    try {
      const userId = await createUser(getDatabase(), { ...values, password });
      if (!userId) {
        return renderSignup(response, { status: 409, values, message: 'That username or email is already in use.' });
      }

      return response.redirect(303, '/signup?created=1');
    } catch (error) {
      console.error('Could not save the new account.', error.code || 'UNKNOWN');
      return renderSignup(response, { status: 503, values, message: 'Account creation is temporarily unavailable. Please try again.' });
    }
  });

  return router;
}

module.exports = { createSignupRouter };
