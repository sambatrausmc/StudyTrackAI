const quizOptions = {
  titleLimit: 120,
  notesLimit: 12000,
  questionCounts: ['5', '10'],
  difficulties: ['easy', 'medium', 'hard'],
};

function readField(value) {
  return typeof value === 'string' ? value : '';
}

function validateQuizInput(body) {
  const values = {
    title: readField(body?.title),
    notes: readField(body?.notes).replace(/\r\n?/g, '\n'),
    questionCount: readField(body?.questionCount),
    difficulty: readField(body?.difficulty),
  };
  const errors = {};

  if (!values.title.trim() || values.title.length > quizOptions.titleLimit || values.title.includes('\0')) {
    errors.title = `Enter a title of 1 to ${quizOptions.titleLimit} characters.`;
  }
  if (!values.notes.trim() || values.notes.length > quizOptions.notesLimit || values.notes.includes('\0')) {
    errors.notes = `Enter study notes of 1 to ${quizOptions.notesLimit.toLocaleString('en-US')} characters.`;
  }
  if (!quizOptions.questionCounts.includes(values.questionCount)) {
    errors.questionCount = 'Choose 5 or 10 questions.';
  }
  if (!quizOptions.difficulties.includes(values.difficulty)) {
    errors.difficulty = 'Choose easy, medium, or hard.';
  }

  return { values, errors };
}

module.exports = { quizOptions, validateQuizInput };
