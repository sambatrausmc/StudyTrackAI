function isSameOrigin(request) {
  const source = request.get('Origin') || request.get('Referer');
  try {
    return new URL(source).origin === new URL(`${request.protocol}://${request.get('Host')}`).origin;
  } catch {
    return false;
  }
}

module.exports = { isSameOrigin };
