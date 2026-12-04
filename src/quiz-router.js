const { Router } = require('express');
const { quizOptions } = require('./quiz-input');
const { requireAuth } = require('./require-auth');

function renderQuizForm(response, {
  status = 200,
  values = { questionCount: '5', difficulty: 'medium' },
  errors = {},
  message = '',
} = {}) {
  return response.status(status).render('create-quiz', { values, errors, message, options: quizOptions });
}

function createQuizRouter() {
  const router = Router();
  router.use(requireAuth);
  router.get('/new', (_request, response) => renderQuizForm(response));
  return router;
}

module.exports = { createQuizRouter };
