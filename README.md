# StudyTrack AI

StudyTrack AI is a study app for turning notes into practice quizzes and reviewing missed questions.

The app runs a Node.js and Express server with EJS templates. Create an account and sign in with your username or email to open your dashboard. Use **Log out** on the dashboard to end your session and return to the sign-in page.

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

After the connection check passes, run `npm run db:migrate` to apply any pending SQL migrations. The first migration prepares the private `studytrack` schema for authentication:

- `studytrack.users` stores unique normalized usernames and emails, password hashes, and account creation times.
- `studytrack.sessions` stores server-side session data and expiry times.
- `studytrack.schema_migrations` records which migration files have been applied.

## Authentication checks

Run `npm test` for the unit tests. After applying the database migrations, run `npm run test:auth` against the development database to verify signup, sign-in, dashboard access after starting a fresh server instance, logout, and session expiry. The check rolls back its temporary account and session records.

## Project structure

- `src/server.js` configures Express and serves the welcome route.
- `src/signup-router.js` handles the account creation page and form submission.
- `src/login-router.js` handles sign-in and saves the authenticated session.
- `src/logout-handler.js` ends the authenticated session and clears its cookie.
- `src/database.js` manages the shared PostgreSQL connection pool.
- `migrations/` contains versioned database changes.
- `views/` contains the EJS templates.
- `public/` contains the browser styles.
