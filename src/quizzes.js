async function saveQuiz(database, { userId, title, notes, difficulty, questionCount, questions }) {
  await database.query(
    `INSERT INTO studytrack.quizzes (user_id, title, notes, difficulty, question_count, questions)
     VALUES ($1, $2, $3, $4, $5, $6::jsonb)`,
    [userId, title, notes, difficulty, questionCount, JSON.stringify(questions)],
  );
}

async function listQuizzes(database, userId) {
  const { rows } = await database.query(
    `SELECT id, title, difficulty, question_count
     FROM studytrack.quizzes
     WHERE user_id = $1
     ORDER BY created_at DESC, id DESC`,
    [userId],
  );
  return rows;
}

async function findQuiz(database, userId, quizId) {
  const { rows: [quiz] } = await database.query(
    `SELECT id, title, difficulty, question_count, questions
     FROM studytrack.quizzes
     WHERE id = $1 AND user_id = $2`,
    [quizId, userId],
  );
  return quiz;
}

module.exports = { saveQuiz, listQuizzes, findQuiz };
