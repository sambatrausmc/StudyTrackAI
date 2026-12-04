const { reviewAnswers, scoreQuiz } = require('./quiz-scoring');

function loadMissedQuestions(request, _response, next) {
  request.missedQuestions = request.quiz.questions.filter(
    ({ correctIndex }, index) => request.attempt.answers[index] !== correctIndex,
  );
  return next();
}

function renderPractice(request, response, { status = 200, answers = [], message = '', review = null } = {}) {
  const { id, title } = request.quiz;
  return response.status(status).render('quiz-practice', {
    title,
    resultPath: `/quizzes/${id}/attempts/${request.params.attemptId}`,
    questions: request.missedQuestions.map(({ prompt, choices }) => ({ prompt, choices })),
    answers,
    message,
    review,
  });
}

function submitPractice(request, response) {
  const questions = request.missedQuestions;
  if (questions.length === 0) return renderPractice(request, response);

  const { answers, correctCount } = scoreQuiz(questions, request.body);
  if (correctCount === null) {
    return renderPractice(request, response, {
      status: 422, answers, message: 'Choose one answer for every practice question.',
    });
  }

  return renderPractice(request, response, { review: reviewAnswers(questions, answers) });
}

module.exports = { loadMissedQuestions, renderPractice, submitPractice };
