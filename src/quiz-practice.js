function loadMissedQuestions(request, _response, next) {
  request.missedQuestions = request.quiz.questions.filter(
    ({ correctIndex }, index) => request.attempt.answers[index] !== correctIndex,
  );
  return next();
}

function renderPractice(request, response) {
  const { id, title } = request.quiz;
  return response.render('quiz-practice', {
    title,
    resultPath: `/quizzes/${id}/attempts/${request.params.attemptId}`,
    questions: request.missedQuestions.map(({ prompt, choices }) => ({ prompt, choices })),
    answers: [],
  });
}

module.exports = { loadMissedQuestions, renderPractice };
