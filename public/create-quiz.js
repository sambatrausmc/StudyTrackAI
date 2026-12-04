const form = document.querySelector('#create-quiz');
const button = form.querySelector('button[type="submit"]');
const statusMessage = form.querySelector('[role="status"]');

form.addEventListener('submit', (event) => {
  if (button.disabled) {
    event.preventDefault();
    return;
  }
  button.disabled = true;
  statusMessage.textContent = 'Creating your quiz…';
});

window.addEventListener('pageshow', () => {
  button.disabled = false;
  statusMessage.textContent = '';
});
