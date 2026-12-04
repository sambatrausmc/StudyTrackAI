const { Router } = require('express');
const { findQuiz } = require('./quizzes');

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function createQuizPlayRouter(getDatabase) {
  const router = Router();

  router.param('quizId', async (request, response, next, quizId) => {
    if (!UUID_PATTERN.test(quizId)) return response.status(404).send('Quiz not found.');

    try {
      const quiz = await findQuiz(getDatabase(), request.session.userId, quizId);
      if (!quiz) return response.status(404).send('Quiz not found.');
      request.quiz = quiz;
      return next();
    } catch (error) {
      console.error('Could not load quiz.', error.code || 'UNKNOWN');
      return response.status(503).send('Could not load this quiz. Please try again.');
    }
  });

  router.get('/:quizId', (request, response) => {
    const { title, difficulty, question_count: questionCount } = request.quiz;
    return response.render('take-quiz', { title, difficulty, questionCount });
  });

  return router;
}

module.exports = { createQuizPlayRouter };
