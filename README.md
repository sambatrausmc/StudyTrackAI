# StudyTrack AI

StudyTrack AI turns study notes into saved practice quizzes.

The app runs a Node.js and Express server with EJS templates. Create an account and sign in with your username or email to open your dashboard. Use **Log out** on the dashboard to end your session and return to the sign-in page.

Use **Create quiz** to turn pasted notes into 5 or 10 multiple-choice questions at easy, medium, or hard difficulty. Generated quizzes are saved to your account and listed on the dashboard.

Choose **Open quiz** to work through questions one at a time. After submitting, see your score, your answers, the correct answers, and explanations. **Retake quiz** creates a separate attempt and preserves the previous score.

Open **History** to revisit saved results, ordered newest first. From a result with mistakes, choose **Practice missed questions** to answer just those questions again and receive feedback in an unscored practice round.

## Run locally

Install Node.js 24 and npm. Copy `.env.example` to `.env` and set `SESSION_SECRET` using the instructions below. Then run these commands from the project folder:

```sh
npm ci
npm start
```

Open [StudyTrack AI](http://127.0.0.1:3000) in your browser. Use `npm run dev` to restart the server automatically when JavaScript changes.

## Session setup

Generate a secret with `node -p "require('node:crypto').randomBytes(32).toString('base64url')"` and put the result in `SESSION_SECRET` in your local `.env`. Use the same secret across server restarts so signed session cookies remain valid.

Sessions expire after eight hours. Logging out deletes the current session from PostgreSQL and clears the browser cookie. Production uses HTTPS-only cookies and expects a single trusted reverse proxy.

## Database connection

Set `DATABASE_URL` in `.env` to your PostgreSQL connection string. For Supabase, use the Session pooler URI from the project's Connect dialog and fill in your database password locally. Keep the completed `.env` private.

The app uses the bundled [Supabase public root certificate](https://supabase.com/docs/guides/platform/ssl-enforcement) to verify the pooler's host over TLS. The certificate is in `certs/`.

After starting the server, open [`/health`](http://127.0.0.1:3000/health) to check the database connection. It returns HTTP 200 when PostgreSQL responds and HTTP 503 when the database is unavailable. The welcome page can run while the database is being configured.

After the connection check passes, run `npm run db:migrate` to apply any pending SQL migrations. The app uses the private `studytrack` schema.

- `studytrack.users` stores unique normalized usernames and emails, password hashes, and account creation times.
- `studytrack.sessions` stores server-side session data and expiry times.
- `studytrack.quizzes` stores the owning account, title, study notes, difficulty, question count, generated questions with their answer key, and creation time.
- `studytrack.attempts` stores the quiz, attempt ID, chosen answers, question count, score, and completion time. Each quiz and attempt ID can be saved once.
- `studytrack.schema_migrations` records which migration files have been applied.

## OpenAI setup

Add `OPENAI_API_KEY` to your local `.env` to enable quiz generation. The server uses the [OpenAI Responses API](https://developers.openai.com/api/docs/guides/structured-outputs?api-mode=responses) to request structured quiz data and validates it before saving. The default model is `gpt-5.4-mini`. Set `OPENAI_MODEL` to choose a different model that supports Structured Outputs. Restart the server after updating `.env`.

## Checks

Run `npm test` for the unit tests. After applying the database migrations, run `npm run test:auth` against the development database to verify signup, sign-in, dashboard access after starting a fresh server instance, logout, and session expiry. The check rolls back its temporary account and session records.

Run `npm run test:quizzes` to verify quiz creation with both question counts, recovery from errors, and account isolation. It uses controlled AI responses and rolls back its temporary PostgreSQL records. With an OpenAI API key configured, `npm run test:quizzes -- --live` sends sample notes to the live API and validates the returned questions.

Run `npm run test:attempts` to verify taking and scoring saved quizzes, validation, repeat submissions, retakes, history, missed-question practice, and account isolation. The check rolls back its temporary PostgreSQL records.

## Project structure

- `src/server.js` configures Express and serves the welcome route.
- `src/signup-router.js` handles the account creation page and form submission.
- `src/login-router.js` handles sign-in and saves the authenticated session.
- `src/logout-handler.js` ends the authenticated session and clears its cookie.
- `src/quiz-router.js` handles the protected quiz form and saves validated quizzes.
- `src/quiz-play-router.js` opens owned quizzes, records scored attempts, and shows results.
- `src/openai-quiz.js` requests structured quiz data from OpenAI.
- `src/database.js` manages the shared PostgreSQL connection pool.
- `migrations/` contains versioned database changes.
- `views/` contains the EJS templates.
- `public/` contains the browser styles.
