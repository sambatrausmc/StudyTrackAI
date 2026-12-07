const path = require('node:path');
const express = require('express');
const helmet = require('helmet');
const { getPool } = require('./database');
const { createLoginRouter } = require('./login-router');
const { createLogoutHandler } = require('./logout-handler');
const { listAttempts } = require('./quiz-attempts');
const { createQuizRouter } = require('./quiz-router');
const { listQuizzes } = require('./quizzes');
const { requireAuth } = require('./require-auth');
const { getSessionSecret } = require('./session-config');
const { createSessionMiddleware } = require('./session-middleware');
const { createSignupRouter } = require('./signup-router');

function createApp({ getDatabase = getPool, sessionSecret = getSessionSecret() } = {}) {
  const app = express();
  const production = app.get('env') === 'production';

  app.disable('x-powered-by');
  if (production) app.set('trust proxy', 1);
  app.use(helmet({
    contentSecurityPolicy: {
      directives: {
        styleSrc: ["'self'"],
        frameAncestors: ["'none'"],
        upgradeInsecureRequests: production ? [] : null,
      },
    },
    referrerPolicy: { policy: 'same-origin' },
    strictTransportSecurity: production ? { maxAge: 31536000, includeSubDomains: false } : false,
    xFrameOptions: { action: 'deny' },
  }));
  app.set('view engine', 'ejs');
  app.set('views', path.join(__dirname, '..', 'views'));
  app.use(express.static(path.join(__dirname, '..', 'public')));

  app.get('/health', async (_request, response) => {
    try {
      await getDatabase().query('SELECT 1');
      response.json({ status: 'ok' });
    } catch {
      response.status(503).json({ status: 'database_unavailable' });
    }
  });

  app.use(createSessionMiddleware(getDatabase, { secret: sessionSecret, secure: production }));
  app.use((request, response, next) => {
    response.locals.signedIn = Boolean(request.session?.userId);
    next();
  });

  app.get('/', (_request, response) => {
    response.set('Cache-Control', 'no-store').render('welcome');
  });

  app.get('/dashboard', requireAuth, async (request, response) => {
    const { username, userId } = request.session;
    try {
      const quizzes = await listQuizzes(getDatabase(), userId);
      return response.render('dashboard', { username, quizzes, created: request.query.quiz === 'created', message: '' });
    } catch (error) {
      console.error('Could not load quizzes.', error.code || 'UNKNOWN');
      return response.status(503).render('dashboard', {
        username, quizzes: [], created: false, message: 'Could not load your saved quizzes. Refresh to try again.',
      });
    }
  });

  app.get('/history', requireAuth, async (request, response) => {
    try {
      const attempts = await listAttempts(getDatabase(), request.session.userId);
      return response.render('history', { attempts, message: '' });
    } catch (error) {
      console.error('Could not load attempt history.', error.code || 'UNKNOWN');
      return response.status(503).render('history', {
        attempts: [], message: 'Could not load your attempt history. Refresh to try again.',
      });
    }
  });

  app.use('/signup', createSignupRouter(getDatabase));
  app.use('/login', createLoginRouter(getDatabase));
  app.use('/quizzes', createQuizRouter(getDatabase));
  app.post('/logout', createLogoutHandler(production));

  return app;
}

if (require.main === module) {
  const host = process.env.NODE_ENV === 'production' ? '0.0.0.0' : '127.0.0.1';
  const port = Number(process.env.PORT || 3000);
  createApp().listen(port, host, () => {
    console.log(`StudyTrack AI is running at http://${host}:${port}`);
  });
}

module.exports = { createApp };
