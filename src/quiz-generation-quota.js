const DAILY_ACCOUNT_LIMIT = 10;
const DAILY_SITE_LIMIT = 50;

async function reserveQuizGeneration(database, userId) {
  const { rows: [row] } = await database.query(
    'SELECT studytrack.reserve_quiz_generation($1, $2, $3) AS decision',
    [userId, DAILY_ACCOUNT_LIMIT, DAILY_SITE_LIMIT],
  );
  return row.decision;
}

module.exports = { reserveQuizGeneration, DAILY_ACCOUNT_LIMIT, DAILY_SITE_LIMIT };
