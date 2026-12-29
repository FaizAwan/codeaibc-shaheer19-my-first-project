/* Demo login / signup. Sessions are browser-only and no real passwords are stored. */
function demoSession(user, role){
  sessionStorage.setItem('mp_user', user);
  sessionStorage.setItem('mp_role', role);
  toast('Signed in as demo ' + role + '. Redirecting...', 'success');
  setTimeout(() => { location.href = role === 'superadmin' ? 'admin.html' : 'app.html'; }, 800);
}
document.addEventListener('DOMContentLoaded', () => {
  const loginForm = document.getElementById('login-form');
  if (loginForm) {
    loginForm.addEventListener('submit', e => {
      e.preventDefault();
      const email = document.getElementById('l-email').value.trim();
      const role = document.getElementById('l-role').value;
      const pass = document.getElementById('l-pass').value;
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { toast('Enter a valid email.', 'error'); return; }
      if (pass.length < 4) { toast('Demo password needs at least 4 characters.', 'error'); return; }
      demoSession(email, role);
    });
  }
  const signupForm = document.getElementById('signup-form');
  if (signupForm) {
    signupForm.addEventListener('submit', e => {
      e.preventDefault();
      const name = document.getElementById('s-name').value.trim();
      const email = document.getElementById('s-email').value.trim();
      const role = document.getElementById('s-role').value;
      const pass = document.getElementById('s-pass').value;
      let ok = true;
      if (name.length < 2) { toast('Please enter your name.', 'error'); ok = false; }
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { toast('Enter a valid email.', 'error'); ok = false; }
      if (pass.length < 4) { toast('Demo password needs at least 4 characters.', 'error'); ok = false; }
      if (!ok) return;
      demoSession(email, role);
    });
  }
  const logout = document.getElementById('logout-btn');
  if (logout) logout.addEventListener('click', () => {
    sessionStorage.removeItem('mp_user');
    sessionStorage.removeItem('mp_role');
    toast('Signed out of the demo.', 'success');
    setTimeout(() => { location.href = 'login.html'; }, 600);
  });
});