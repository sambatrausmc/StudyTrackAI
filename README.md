# StudyTrack AI

StudyTrack AI is a study app for turning notes into practice quizzes and reviewing missed questions.

The current version runs a Node.js and Express server that renders a welcome page with EJS. Signup and login are the next milestone.

## Run locally

Install Node.js 24 and npm, then run these commands from the project folder:

```sh
npm ci
npm start
```

Open [StudyTrack AI](http://127.0.0.1:3000) in your browser. Use `npm run dev` to restart the server automatically when JavaScript changes.

## Project structure

- `src/server.js` configures Express and serves the welcome route.
- `views/` contains the EJS templates.
- `public/` contains the browser styles.
