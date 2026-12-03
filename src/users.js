const { compare, hash } = require('bcryptjs');

const PASSWORD_COST = 12;
// A missing account still takes a bcrypt comparison with the normal cost.
const DUMMY_PASSWORD_HASH = '$2b$12$BhF0w48.D1MWqMDPw.obueyNA9Nef3kLye.WEyUuy7plS04AUm7gm';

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

async function authenticateUser(database, { identifier, password }) {
  const query = identifier.includes('@')
    ? 'SELECT id, username, password_hash FROM studytrack.users WHERE email = $1'
    : 'SELECT id, username, password_hash FROM studytrack.users WHERE username = $1';
  const { rows: [user] } = await database.query(query, [identifier]);
  const matches = await compare(password, user?.password_hash ?? DUMMY_PASSWORD_HASH);

  return user && matches ? { id: user.id, username: user.username } : null;
}

module.exports = { createUser, authenticateUser };
