const { promisify } = require('node:util');

async function startAuthenticatedSession(request, user) {
  const previousSession = request.session;
  await promisify(previousSession.regenerate).call(previousSession);

  const session = request.session;
  session.userId = user.id;
  session.username = user.username;

  try {
    await promisify(session.save).call(session);
  } catch (error) {
    await promisify(session.destroy).call(session).catch(() => {});
    throw error;
  }
}

module.exports = { startAuthenticatedSession };
