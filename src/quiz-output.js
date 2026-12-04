function isUsableText(value) {
  return typeof value === 'string' && value.trim() !== '' && value.isWellFormed() && !value.includes('\0');
}

function comparisonText(value) {
  return value.normalize('NFKC').replace(/\s+/gu, ' ').toLowerCase();
}

function normalizeQuestion(question) {
  if (!isUsableText(question?.prompt) || !isUsableText(question?.explanation)) return null;

  const { choices, correctIndex } = question;
  if (!Array.isArray(choices) || choices.length !== 4 || !choices.every(isUsableText)) return null;
  if (!Number.isInteger(correctIndex) || correctIndex < 0 || correctIndex >= choices.length) return null;

  const trimmedChoices = choices.map((choice) => choice.trim());
  if (new Set(trimmedChoices.map(comparisonText)).size !== trimmedChoices.length) return null;

  return {
    prompt: question.prompt.trim(),
    choices: trimmedChoices,
    correctIndex,
    explanation: question.explanation.trim(),
  };
}

function parseQuizQuestions(text, expectedCount) {
  let quiz;
  try {
    quiz = JSON.parse(text);
  } catch {
    return null;
  }

  if (!Array.isArray(quiz?.questions) || quiz.questions.length !== expectedCount) return null;
  const questions = quiz.questions.map(normalizeQuestion);
  if (questions.some((question) => question === null)) return null;

  const prompts = new Set(questions.map(({ prompt }) => comparisonText(prompt)));
  return prompts.size === questions.length ? questions : null;
}

module.exports = { parseQuizQuestions };
