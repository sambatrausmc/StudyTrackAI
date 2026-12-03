function requireAuth(request, response, next) {
  response.set('Cache-Control', 'no-store');
  if (!request.session?.userId) {
    return response.redirect(302, '/login');
  }

  return next();
}

module.exports = { requireAuth };
