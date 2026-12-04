const path = require('node:path');
const express = require('express');
const { getPool } = require('./database');
const { createLoginRouter } = require('./login-router');
const { createLogoutHandler } = require('./logout-handler');
const { createQuizRouter } = require('./quiz-router');
const { requireAuth } = require('./require-auth');
const { getSessionSecret } = require('./session-config');
const { createSessionMiddleware } = require('./session-middleware');
const { createSignupRouter } = require('./signup-router');

function createApp({ getDatabase = getPool, sessionSecret = getSessionSecret() } = {}) {
  const app = express();
  const production = app.get('env') === 'production';

  app.disable('x-powered-by');
  if (production) app.set('trust proxy', 1);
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

  app.get('/', (request, response) => {
    const username = request.session?.userId ? request.session.username : null;
    response.set('Cache-Control', 'no-store').render('welcome', { username });
  });

  app.get('/dashboard', requireAuth, (request, response) => {
    response.render('dashboard', { username: request.session.username });
  });

  app.use('/signup', createSignupRouter(getDatabase));
  app.use('/login', createLoginRouter(getDatabase));
  app.use('/quizzes', createQuizRouter());
  app.post('/logout', createLogoutHandler(production));

  return app;
}

if (require.main === module) {
  const host = '127.0.0.1';
  const port = Number(process.env.PORT || 3000);
  createApp().listen(port, host, () => {
    console.log(`StudyTrack AI is running at http://${host}:${port}`);
  });
}

module.exports = { createApp };
