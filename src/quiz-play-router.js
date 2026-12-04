const { randomUUID } = require('node:crypto');
const { Router, urlencoded } = require('express');
const { findAttempt, saveAttempt } = require('./quiz-attempts');
const { scoreQuiz } = require('./quiz-scoring');
const { findQuiz } = require('./quizzes');
const { isSameOrigin } = require('./request-origin');

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function renderTakeQuiz(response, quiz, { status = 200, answers = [], attemptId = randomUUID(), message = '' } = {}) {
  const { id, title, difficulty, questions } = quiz;
  return response.status(status).render('take-quiz', {
    id,
    title,
    difficulty,
    questions: questions.map(({ prompt, choices }) => ({ prompt, choices })),
    answers,
    attemptId,
    message,
  });
}

function requireAttemptOrigin(request, response, next) {
  if (isSameOrigin(request)) return next();
  return response.status(403).send('Open the quiz directly and try again.');
}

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

  router.get('/:quizId', (request, response) => renderTakeQuiz(response, request.quiz));

  router.post('/:quizId/attempts', requireAttemptOrigin, urlencoded({ extended: false, limit: '4kb', parameterLimit: 20 }), async (request, response) => {
    const { quiz } = request;
    const { answers, correctCount } = scoreQuiz(quiz.questions, request.body);
    const attemptId = request.body?.attemptId;
    if (typeof attemptId !== 'string' || !UUID_PATTERN.test(attemptId)) {
      return renderTakeQuiz(response, quiz, {
        status: 422, answers, message: 'This attempt ID was invalid. Check your answers and submit again.',
      });
    }
    if (correctCount === null) {
      return renderTakeQuiz(response, quiz, {
        status: 422, answers, attemptId, message: 'Choose one answer for every question before submitting.',
      });
    }

    try {
      await saveAttempt(getDatabase(), {
        userId: request.session.userId, quizId: quiz.id, attemptId, answers, correctCount,
      });
      return response.redirect(303, `/quizzes/${quiz.id}/attempts/${attemptId}`);
    } catch (error) {
      console.error('Could not save quiz attempt.', error.code || 'UNKNOWN');
      return renderTakeQuiz(response, quiz, {
        status: 503, answers, attemptId, message: 'Could not save your result. Your answers are still here. Try again.',
      });
    }
  });

  router.get('/:quizId/attempts/:attemptId', async (request, response) => {
    const { attemptId } = request.params;
    if (!UUID_PATTERN.test(attemptId)) return response.status(404).send('Attempt not found.');

    try {
      const attempt = await findAttempt(getDatabase(), request.session.userId, request.quiz.id, attemptId);
      if (!attempt) return response.status(404).send('Attempt not found.');
      const { id, title, questions } = request.quiz;
      const review = questions.map(({ prompt, choices, correctIndex, explanation }, index) => {
        const chosenIndex = attempt.answers[index];
        return {
          prompt,
          chosen: choices[chosenIndex],
          correct: choices[correctIndex],
          isCorrect: chosenIndex === correctIndex,
          explanation,
        };
      });
      return response.render('quiz-result', {
        id,
        title,
        review,
        correctCount: attempt.correct_count,
        questionCount: attempt.question_count,
        percentage: Math.round(100 * attempt.correct_count / attempt.question_count),
      });
    } catch (error) {
      console.error('Could not load quiz result.', error.code || 'UNKNOWN');
      return response.status(503).send('Could not load this result. Please try again.');
    }
  });

  return router;
}

module.exports = { createQuizPlayRouter };
