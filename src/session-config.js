const SESSION_COOKIE_NAME = 'studytrack.sid';
const SESSION_TTL_SECONDS = 8 * 60 * 60;

function getSessionSecret(env = process.env) {
  const secret = env.SESSION_SECRET;
  if (typeof secret !== 'string' || !secret.trim() || Buffer.byteLength(secret, 'utf8') < 32) {
    throw new Error('Set SESSION_SECRET in .env to a random value of at least 32 bytes.');
  }
  return secret;
}

function getSessionCookieOptions(secure) {
  return { path: '/', httpOnly: true, sameSite: 'lax', secure };
}

module.exports = { getSessionCookieOptions, getSessionSecret, SESSION_COOKIE_NAME, SESSION_TTL_SECONDS };
