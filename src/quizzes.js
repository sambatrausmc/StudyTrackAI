async function saveQuiz(database, { userId, title, notes, difficulty, questionCount, questions }) {
  await database.query(
    `INSERT INTO studytrack.quizzes (user_id, title, notes, difficulty, question_count, questions)
     VALUES ($1, $2, $3, $4, $5, $6::jsonb)`,
    [userId, title, notes, difficulty, questionCount, JSON.stringify(questions)],
  );
}

async function listQuizzes(database, userId) {
  const { rows } = await database.query(
    `SELECT title, difficulty, question_count
     FROM studytrack.quizzes
     WHERE user_id = $1
     ORDER BY created_at DESC, id DESC`,
    [userId],
  );
  return rows;
}

module.exports = { saveQuiz, listQuizzes };
