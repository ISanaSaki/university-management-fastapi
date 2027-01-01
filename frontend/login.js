import { login } from './api.js';

const form = document.querySelector('#loginForm');
const button = document.querySelector('#loginButton');
const errorBox = document.querySelector('#loginError');
const params = new URLSearchParams(window.location.search);
const requestedNext = params.get('next') || '#dashboard';
const next = requestedNext.startsWith('#') ? requestedNext : '#dashboard';

form.addEventListener('submit', async event => {
  event.preventDefault();
  const username = form.elements.username.value.trim();
  const password = form.elements.password.value;
  errorBox.hidden = true;
  if (!username || !password) {
    errorBox.textContent = 'نام کاربری و گذرواژه را وارد کن.';
    errorBox.hidden = false;
    (!username ? form.elements.username : form.elements.password).focus();
    return;
  }
  button.disabled = true;
  button.textContent = 'در حال ورود…';
  try {
    await login(username, password);
    window.location.replace(`/${next}`);
  } catch (error) {
    errorBox.textContent = error.message;
    errorBox.hidden = false;
    form.elements.password.focus();
  } finally {
    button.disabled = false;
    button.textContent = 'ورود';
  }
});

form.elements.username.focus();
