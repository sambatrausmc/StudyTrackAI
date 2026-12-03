const { hash } = require('bcryptjs');

const PASSWORD_COST = 12;

async function createUser(database, { username, email, password }) {
  const passwordHash = await hash(password, PASSWORD_COST);
  const { rows } = await database.query(
    `INSERT INTO studytrack.users (username, email, password_hash)
     VALUES ($1, $2, $3)
     ON CONFLICT DO NOTHING
     RETURNING id`,
    [username, email, passwordHash],
  );

  return rows[0]?.id ?? null;
}

module.exports = { createUser };
