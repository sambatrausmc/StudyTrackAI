function scoreQuiz(questions, body) {
  const answers = questions.map(({ choices }, index) => {
    const value = body?.[`answer-${index}`];
    if (typeof value !== 'string' || !/^[0-3]$/.test(value)) return null;

    const choiceIndex = Number(value);
    return choiceIndex < choices.length ? choiceIndex : null;
  });

  if (answers.includes(null)) return { answers, correctCount: null };

  const correctCount = answers.filter((answer, index) => answer === questions[index].correctIndex).length;
  return { answers, correctCount };
}

module.exports = { scoreQuiz };
