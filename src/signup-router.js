const { Router, urlencoded } = require('express');
const { validateSignup } = require('./signup-validation');
const { createUser } = require('./users');

function renderSignup(response, { status = 200, values = {}, errors = {}, message = '', created = false } = {}) {
  return response.status(status).render('signup', { values, errors, message, created });
}

function createSignupRouter(getDatabase) {
  const router = Router();

  router.get('/', (request, response) => {
    return renderSignup(response, { created: request.query.created === '1' });
  });

  router.post('/', urlencoded({ extended: false, limit: '4kb', parameterLimit: 6 }), async (request, response) => {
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
