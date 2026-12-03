function normalize(value) {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

function readPassword(body) {
  return typeof body?.password === 'string' ? body.password : '';
}

function exceedsPasswordLimit(password) {
  return Buffer.byteLength(password, 'utf8') > 72;
}

function validateSignup(body) {
  const username = normalize(body?.username);
  const email = normalize(body?.email);
  const password = readPassword(body);
  const errors = {};

  if (!/^[a-z0-9_]{3,32}$/.test(username)) {
    errors.username = 'Use 3 to 32 letters, numbers, or underscores.';
  } else if (username === 'test') {
    errors.username = 'Choose a different username. This one is reserved.';
  }

  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(email)) {
    errors.email = 'Enter a valid email address.';
  }

  if (Array.from(password).length < 8 || !password.trim()) {
    errors.password = 'Use at least 8 characters for your password.';
  } else if (exceedsPasswordLimit(password)) {
    errors.password = 'Use a shorter password. The limit is 72 bytes.';
  }

  return { values: { username, email }, password, errors };
}

function validateLogin(body) {
  const identifier = normalize(body?.identifier);
  const password = readPassword(body);
  const valid = Boolean(identifier && identifier.length <= 254 && password.trim() && !exceedsPasswordLimit(password));

  return { identifier, password, valid };
}

module.exports = { validateSignup, validateLogin };
