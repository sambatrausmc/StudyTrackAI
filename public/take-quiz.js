const takeQuizForm = document.querySelector('#take-quiz');
const questions = Array.from(takeQuizForm.querySelectorAll('[data-question]'));
const jumps = Array.from(takeQuizForm.querySelectorAll('[data-jump]'));
const previousButton = takeQuizForm.querySelector('[data-previous]');
const nextButton = takeQuizForm.querySelector('[data-next]');
const submitQuizButton = takeQuizForm.querySelector('button[type="submit"]');
const progress = takeQuizForm.querySelector('[data-progress]');
const progressBar = takeQuizForm.querySelector('[data-progress-bar]');
let current = Math.max(0, questions.findIndex((question) => !question.querySelector('input:checked')));

function updateQuizView() {
  let answered = 0;
  questions.forEach((question, index) => {
    const isAnswered = Boolean(question.querySelector('input:checked'));
    if (isAnswered) answered += 1;
    question.hidden = index !== current;

    const jump = jumps[index];
    jump.setAttribute('aria-current', index === current ? 'step' : 'false');
    jump.dataset.answered = String(isAnswered);
    jump.setAttribute('aria-label', `Question ${index + 1}, ${isAnswered ? 'answered' : 'unanswered'}`);
  });

  const summary = `${answered} of ${questions.length} answered`;
  if (progress.textContent !== summary) progress.textContent = summary;
  progressBar.value = answered;
  previousButton.disabled = current === 0;
  nextButton.disabled = current === questions.length - 1;
  submitQuizButton.disabled = answered !== questions.length;
}

function showQuestion(index) {
  current = index;
  updateQuizView();
  questions[current].querySelector('legend').focus();
}

previousButton.addEventListener('click', () => showQuestion(current - 1));
nextButton.addEventListener('click', () => showQuestion(current + 1));
jumps.forEach((jump, index) => jump.addEventListener('click', () => showQuestion(index)));
takeQuizForm.addEventListener('change', updateQuizView);
takeQuizForm.addEventListener('submit', () => {
  submitQuizButton.disabled = true;
  submitQuizButton.textContent = 'Scoring quiz…';
});
window.addEventListener('pageshow', () => {
  submitQuizButton.textContent = 'Submit quiz';
  updateQuizView();
});

updateQuizView();
takeQuizForm.querySelectorAll('[data-quiz-enhancement]').forEach((element) => { element.hidden = false; });
