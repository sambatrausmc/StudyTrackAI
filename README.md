# StudyTrack AI

**Live app** · [https://studytrackai-nn52.onrender.com/](https://studytrackai-nn52.onrender.com/)

StudyTrack AI turns pasted study notes into saved multiple-choice quizzes. Students can answer at their own pace, compare scores across retakes, and practice the questions they missed on a particular attempt.

## Features

- **Accounts and sessions.** Sign up with a username, email, and password. Sign in with your username or email to access your private dashboard. Passwords are hashed with bcrypt, and sessions are stored in PostgreSQL with an eight-hour expiry. Logging out ends the current session.
- **Quiz creation.** Enter a title, paste study notes, and choose 5 or 10 questions at easy, medium, or hard difficulty. The dashboard lists your saved quizzes with the question count and difficulty.
- **Quiz taking and scoring.** Answer one question at a time, use the numbered navigation to revisit questions, and track how many you have answered. The server requires an answer to every question and grades against the saved answer key. The results page shows your score, chosen answers, correct answers, and explanations.
- **History and retakes.** Reopen any saved result from **History**, which lists completed attempts newest first. A retake saves a separate result. Repeat submissions of the same attempt preserve the first result.
- **Missed-question practice.** From a saved result, retry only the questions you missed on that attempt. This unscored round gives feedback and explanations while preserving the saved result.
- **Responsive pages.** The app uses a grayscale theme with shared navigation, visible keyboard focus, and layouts that adapt to narrow screens.

## Run locally

Use **Node.js 24.x**, npm, a Supabase PostgreSQL connection, and an OpenAI API key with available API credits for quiz generation.

1. Open a terminal at the repository root and run `npm ci`.
2. On first setup, copy [`.env.example`](.env.example) to `.env` and fill in the settings below. Generate a session secret with:

   ```sh
   node -p "require('node:crypto').randomBytes(32).toString('base64url')"
   ```

3. Apply the database migrations and start the server:

   ```sh
   npm run db:migrate
   npm start
   ```

4. Open [StudyTrack AI](http://127.0.0.1:3000) in your browser. The [health endpoint](http://127.0.0.1:3000/health) returns HTTP 200 with `{"status":"ok"}` when the database responds and HTTP 503 when the connection is unavailable.

In Windows PowerShell, `npm.cmd` works in place of `npm`. Use `npm run dev` to restart the server when JavaScript changes. Restart the server after changing `.env`.

### Environment settings

| Variable | Value |
| --- | --- |
| `DATABASE_URL` | The PostgreSQL connection URI. In Supabase, copy the Session pooler URI from **Connect** and fill in the database password. |
| `SESSION_SECRET` | A random value of at least 32 bytes for signing session cookies. Keep the same value across restarts in each environment. |
| `OPENAI_API_KEY` | A server-side OpenAI Platform API key. Required for live quiz generation. |
| `OPENAI_MODEL` | Optional model override. Defaults to `gpt-5.4-mini`. Use a model that supports Structured Outputs. |
| `PORT` | The listener port. Defaults to `3000` locally. Render supplies it when hosted. |
| `NODE_ENV` | Use `development` for local HTTP and `production` for hosted HTTPS. |
| `STUDYTRACK_RUNTIME_PASSWORD` | Local administrator setup only. A random base64url password for `npm run db:setup-runtime-role`. |

Keep the filled-in `.env` private. The server verifies the Supabase pooler over TLS using the bundled root certificate. [Database connection code](src/database.js)

## OpenAI API and quiz validation

The Express server calls the **OpenAI Responses API** at `POST /v1/responses`. It sends the study notes, difficulty, and question count, and asks for Structured Outputs matching a quiz JSON schema. Each question has a `prompt`, four `choices`, a zero-based `correctIndex`, and an `explanation`. [API documentation](https://developers.openai.com/api/docs/guides/structured-outputs?api-mode=responses) · [OpenAI client](src/openai-quiz.js)

Before saving the quiz, the server checks the question count, distinct prompts and choices, nonempty explanations, and an answer index from 0 to 3. If generation fails, the form keeps the title, notes, and settings for retry. During a quiz, the page shows prompts and choices. The server reveals the answer key and explanations on the results page after grading. [Quiz validator](src/quiz-output.js) · [Quiz routes](src/quiz-play-router.js)

Valid requests reserve space in both daily quotas before contacting OpenAI. Each account can reserve 10 requests per UTC day, and the whole app can reserve 50. An outbound request consumes its reservation even if generation fails. PostgreSQL keeps the counters across server restarts. When a quota is reached or the database cannot confirm it, the app preserves the form so the user can retry later. [Quiz quota code](src/quiz-generation-quota.js)

## Database schema

PostgreSQL stores app data in the private `studytrack` schema. Each user owns quizzes through `quizzes.user_id`, and each attempt belongs to a quiz through `attempts.quiz_id`. The server scopes dashboard, quiz, history, and results queries to the signed-in account.

| Table | Columns | Keys and constraints |
| --- | --- | --- |
| `studytrack.users` | `id` UUID, `username` text, `email` text, `password_hash` text, `created_at` timestamp with time zone | Primary key `id`. Username and email are unique and normalized to lowercase. |
| `studytrack.sessions` | `sid` varchar, `sess` JSON, `expire` timestamp | Primary key `sid`. Authenticated session data includes the user ID and username. An index supports expiry cleanup. |
| `studytrack.quizzes` | `id` UUID, `user_id` UUID, `title` text, `notes` text, `difficulty` text, `question_count` smallint, `questions` JSONB, `created_at` timestamp with time zone | Primary key `id`. Foreign key `user_id` references `users.id`. The difficulty is easy, medium, or hard. The JSON array length must match the selected count of 5 or 10. |
| `studytrack.attempts` | `quiz_id` UUID, `id` UUID, `answers` JSONB, `question_count` smallint, `correct_count` smallint, `completed_at` timestamp with time zone | Composite primary key `(quiz_id, id)` prevents duplicate saves. Foreign key `quiz_id` references `quizzes.id`. The answers array holds one choice index per question. The score ranges from zero to the question count. |
| `studytrack.quiz_generation_daily` | `day` date, `request_count` integer | Primary key `day`. Records site-wide reservations by UTC day. |
| `studytrack.quiz_generation_daily_users` | `user_id` UUID, `day` date, `request_count` integer | Composite primary key `(user_id, day)`. Foreign key `user_id` references `users.id`. Records reservations per account and UTC day. |
| `studytrack.schema_migrations` | `filename` text, `applied_at` timestamp with time zone | Primary key `filename`. The migration runner uses it to track applied changes. |

Schema definitions are versioned in [`migrations/`](migrations/) and applied by the [migration runner](scripts/migrate.js). The quota function reserves the account and site slots together in one database operation.

## Testing

| Command | What it checks |
| --- | --- |
| `npm test` | Unit tests for authentication, session configuration, and quiz scoring. |
| `npm run test:auth` | Signup, sign-in, session persistence, logout, and session expiry. |
| `npm run test:quizzes` | Both quiz lengths, form validation, error recovery, saving, and account isolation with controlled OpenAI responses. |
| `npm run test:attempts` | Grading, invalid answers, repeated submissions, retakes, history, missed-question practice, and account isolation. |
| `npm run test:security` | Signup rate limits, browser headers, restricted database permissions, and persistent OpenAI quotas. Run with the admin connection to a migrated development database. Role and data changes are rolled back. |
| `npm run test:quizzes -- --live` | Sends sample notes to the live OpenAI API and validates the returned questions. |

Run the database integration checks against a migrated development database. They roll back their temporary accounts, sessions, quizzes, and attempts when finished.

For a browser check, create a fresh account and generate a five-question quiz from notes such as the following:

> Evaporation turns liquid water into vapor. Condensation turns water vapor into droplets as it cools. Precipitation is water falling from clouds. Runoff moves over land into streams and rivers. Infiltration is water soaking into the ground. Transpiration releases water vapor from plants.

Submit at least one incorrect answer so you can check **Practice missed questions**. Retake the quiz, sign out, and sign back in. Confirm **History** shows both attempts and that the original score is still available.

## Deploy to Render

### Prepare deployment credentials

1. With the **admin** Supabase connection configured locally, run `npm run db:migrate` before publishing schema changes. Render's Free Web Service proceeds from build to start. [Render deploy steps](https://render.com/docs/deploys#pre-deploy-command)
2. Generate a runtime database password with the same Node random-value command from local setup. Save it locally as `STUDYTRACK_RUNTIME_PASSWORD`, keep the admin URI in the local `DATABASE_URL`, and run `npm run db:setup-runtime-role`. This prepares a `studytrack_app` login with the permissions required to serve the app. Rerun setup with the current password when refreshing grants, or plan a credential rotation when choosing a new password. [Role grants](scripts/runtime-role.sql)
3. For Render's `DATABASE_URL`, use the same Supabase Session pooler host, port, and database, with `studytrack_app.PROJECT_REF` as the username and the runtime password. Keep the admin URI and the setup variable local. [Supabase pooler usernames](https://supabase.com/docs/guides/database/connecting-to-postgres#shared-pooler-session-mode)
4. Create a dedicated OpenAI project key for the hosted app and limit it to the permission needed to create Responses. Enable an enforced project or key spend limit if available. Spend alerts are useful for monitoring, and the app quotas still apply to every deployment. [OpenAI key permissions and spend limits](https://help.openai.com/en/articles/9186755-managing-projects-in-the-api-platform)

### Configure and verify Render

1. Create a **Free Web Service**, choose **Node**, and connect the release branch on GitHub. Set **Build Command** to `npm ci`, **Start Command** to `npm start`, and **Health Check Path** to `/health`. [Render Express setup](https://render.com/docs/deploy-node-express-app) · [Health checks](https://render.com/docs/health-checks)
2. Set `NODE_ENV=production`, the restricted `DATABASE_URL`, the dedicated `OPENAI_API_KEY`, and a separate `SESSION_SECRET` in Render's environment settings. Express listens on `0.0.0.0` using Render's `PORT` and trusts one reverse proxy in production. [Render environment settings](https://render.com/docs/configure-environment-variables) · [Server entry point](src/server.js)
3. Open the public HTTPS URL and repeat the browser check. Confirm sign-in issues a `Secure`, `HttpOnly`, `SameSite=Lax` session cookie, and verify that Express sees the client IP through Render so signup and sign-in throttling apply per client. Check that quiz generation, submission, and logout work over HTTPS. [Express proxy behavior](https://expressjs.com/en/guide/behind-proxies/)
4. Submit the public URL, the GitHub repository URL, and the instructor test account specified in the assignment.

## Project layout

| Path | Responsibility |
| --- | --- |
| [`src/server.js`](src/server.js) | Starts the Express server and connects the application routes. |
| [`src/`](src/) | Authentication, sessions, quiz generation and validation, scoring, and database queries. |
| [`views/`](views/) and [`public/`](public/) | EJS pages, shared templates, CSS, and browser-side quiz controls. |
| [`migrations/`](migrations/) and [`scripts/migrate.js`](scripts/migrate.js) | PostgreSQL schema and migration runner. |
| [`test/`](test/) and [`scripts/`](scripts/) | Unit tests and integration checks. |
