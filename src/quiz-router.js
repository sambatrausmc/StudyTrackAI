const { Router, urlencoded } = require('express');
const { rateLimit } = require('express-rate-limit');
const { requestQuiz } = require('./openai-quiz');
const { reserveQuizGeneration } = require('./quiz-generation-quota');
const { quizOptions, validateQuizInput } = require('./quiz-input');
const { parseQuizQuestions } = require('./quiz-output');
const { createQuizPlayRouter } = require('./quiz-play-router');
const { saveQuiz } = require('./quizzes');
const { isSameOrigin } = require('./request-origin');
const { requireAuth } = require('./require-auth');

function renderQuizForm(response, {
  status = 200,
  values = { questionCount: '5', difficulty: 'medium' },
  errors = {},
  message = '',
} = {}) {
  return response.status(status).render('create-quiz', { values, errors, message, options: quizOptions });
}

function requireQuizOrigin(request, response, next) {
  if (isSameOrigin(request)) return next();
  return renderQuizForm(response, { status: 403, message: 'Open the Create quiz page directly and try again.' });
}

function createQuizRouter(getDatabase) {
  const router = Router();
  const limitGeneration = rateLimit({
    windowMs: 5 * 60 * 1000,
    limit: 10,
    keyGenerator: (request) => request.session.userId,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (request, response) => renderQuizForm(response, {
      status: 429,
      values: validateQuizInput(request.body).values,
      message: 'Too many requests. Your notes are still here. Try again in a few minutes.',
    }),
  });

  router.use(requireAuth);
  router.get('/new', (_request, response) => renderQuizForm(response));
  router.post('/', requireQuizOrigin, urlencoded({ extended: false, limit: '128kb', parameterLimit: 6 }), limitGeneration, async (request, response) => {
    const { values, errors } = validateQuizInput(request.body);
    if (Object.keys(errors).length) {
      return renderQuizForm(response, { status: 422, values, errors });
    }

    const quiz = {
      userId: request.session.userId,
      title: values.title.trim(),
      notes: values.notes.trim(),
      difficulty: values.difficulty,
      questionCount: Number(values.questionCount),
    };

    try {
      const decision = await reserveQuizGeneration(getDatabase(), quiz.userId);
      if (decision === 'account_limit' || decision === 'site_limit') {
        const limitMessage = decision === 'account_limit'
          ? 'You reached your daily quiz limit.'
          : 'StudyTrack AI reached its daily quiz limit.';
        return renderQuizForm(response, {
          status: 429,
          values,
          message: `${limitMessage} Your notes are still here. Try again after midnight UTC.`,
        });
      }
      if (decision !== 'reserved') throw new Error('Unexpected quiz quota decision.');
    } catch (error) {
      console.error('Quiz quota check failed.', error.code || 'UNKNOWN');
      return renderQuizForm(response, {
        status: 503,
        values,
        message: 'Quiz generation is temporarily unavailable. Your notes are still here. Please try again.',
      });
    }

    let text;
    try {
      text = await requestQuiz(quiz);
    } catch (error) {
      console.error('Quiz generation failed.', error.name);
      return renderQuizForm(response, {
        status: 502,
        values,
        message: 'Could not generate a quiz. Your notes are still here. Try again.',
      });
    }

    const questions = parseQuizQuestions(text, quiz.questionCount);
    if (!questions) {
      return renderQuizForm(response, {
        status: 502,
        values,
        message: 'The generated quiz was incomplete or invalid. Your notes are still here. Try again.',
      });
    }

    try {
      await saveQuiz(getDatabase(), { ...quiz, questions });
      return response.redirect(303, '/dashboard?quiz=created');
    } catch (error) {
      console.error('Quiz save failed.', error.code || 'UNKNOWN');
      return renderQuizForm(response, {
        status: 503,
        values,
        message: 'Could not save the quiz. Your notes are still here. Try again.',
      });
    }
  });
  router.use(createQuizPlayRouter(getDatabase));
  return router;
}

module.exports = { createQuizRouter };
