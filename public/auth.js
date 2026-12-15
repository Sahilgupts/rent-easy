async function submitAuth(url, payload) {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'same-origin',
    body: JSON.stringify(payload)
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || 'Unable to complete this request.');
  return result;
}
function showAuthMessage(message, isError = false) {
  const output = document.getElementById('auth-message');
  if (!output) return;
  output.textContent = message;
  output.classList.toggle('auth-error', isError);
}
const loginForm = document.getElementById('login-form');
if (loginForm) loginForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = new FormData(loginForm);
  try {
    await submitAuth('/api/auth/login', { login: form.get('login'), password: form.get('password') });
    window.location.assign('/');
  } catch (error) { showAuthMessage(error.message, true); }
});
const signupForm = document.getElementById('signup-form');
if (signupForm) signupForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = new FormData(signupForm);
  if (form.get('password') !== form.get('confirmPassword')) {
    showAuthMessage('Passwords do not match.', true);
    return;
  }
  const payload = Object.fromEntries(form.entries());
  delete payload.confirmPassword;
  payload.dateOfBirth = payload.dob;
  delete payload.dob;
  try {
    await submitAuth('/api/auth/signup', payload);
    window.location.assign('/');
  } catch (error) { showAuthMessage(error.message, true); }
});
