const path = require('node:path');
const express = require('express');
const { getPool } = require('./database');
const { createSignupRouter } = require('./signup-router');

const app = express();
const host = '127.0.0.1';
const port = Number(process.env.PORT || 3000);

app.disable('x-powered-by');
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, '..', 'views'));
app.use(express.static(path.join(__dirname, '..', 'public')));

app.get('/', (_request, response) => {
  response.render('welcome');
});

app.use('/signup', createSignupRouter(getPool));

app.get('/health', async (_request, response) => {
  try {
    await getPool().query('SELECT 1');
    response.json({ status: 'ok' });
  } catch {
    response.status(503).json({ status: 'database_unavailable' });
  }
});

app.listen(port, host, () => {
  console.log(`StudyTrack AI is running at http://${host}:${port}`);
});
