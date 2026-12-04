async function saveAttempt(database, { quizId, attemptId, userId, answers, correctCount }) {
  await database.query(
    `INSERT INTO studytrack.attempts (quiz_id, id, answers, question_count, correct_count)
     SELECT id, $2, $4::jsonb, question_count, $5
     FROM studytrack.quizzes
     WHERE id = $1 AND user_id = $3
     ON CONFLICT (quiz_id, id) DO NOTHING`,
    [quizId, attemptId, userId, JSON.stringify(answers), correctCount],
  );
}

async function findAttempt(database, userId, quizId, attemptId) {
  const { rows: [attempt] } = await database.query(
    `SELECT attempt.answers, attempt.question_count, attempt.correct_count
     FROM studytrack.attempts AS attempt
     JOIN studytrack.quizzes AS quiz ON quiz.id = attempt.quiz_id
     WHERE quiz.user_id = $1 AND attempt.quiz_id = $2 AND attempt.id = $3`,
    [userId, quizId, attemptId],
  );
  return attempt;
}

module.exports = { saveAttempt, findAttempt };
