/* =========================================================
   AI Interview Chat — company log in and create account
   - Log in or create an account with any email and password (or sign in with Google).
   - The company name is typed in on the dashboard after logging in; the logo is then found automatically.
   ========================================================= */
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const gbtn = $('companyGoogleBtn');
  const mbtn = $('companyMsBtn');
  const msg = $('formMsg');
  const loginForm = $('loginForm');
  const signupForm = $('signupForm');
  const tabLogin = $('tabLogin');
  const tabSignup = $('tabSignup');
  const auth = window.AIIC_AUTH && AIIC_AUTH.auth;
  const A = window.AIIC_ASSESS;
  if (!loginForm) return;

  function showTab(which) {
    const login = which === 'login';
    loginForm.classList.toggle('hidden', !login);
    signupForm.classList.toggle('hidden', login);
    tabLogin.setAttribute('aria-selected', login);
    tabSignup.setAttribute('aria-selected', !login);
    msg.textContent = '';
  }
  tabLogin.addEventListener('click', () => showTab('login'));
  tabSignup.addEventListener('click', () => showTab('signup'));

  const controls = () => Array.from(document.querySelectorAll('.login-form button, .login-form input, #companyGoogleBtn, #companyMsBtn'));
  const setBusy = (b) => controls().forEach((c) => { c.disabled = b; });

  if (!auth) {
    msg.textContent = 'Accounts are not set up yet. Add your Firebase settings in config.js.';
    setBusy(true);
    return;
  }

  // Already signed in: go straight to the dashboard. (Pre-assessment candidates have no email sign-in
  // and cannot use company tools, so they stay here.)
  let busy = false;
  AIIC_AUTH.ready.then(function () {
    if (!busy && A.isCompanyUser()) window.location.replace('/company-home');
  });

  function friendly(err) {
    switch (err && err.code) {
      case 'auth/email-already-in-use': return 'An account with this email already exists. Log in instead.';
      case 'auth/invalid-credential':
      case 'auth/user-not-found':
      case 'auth/wrong-password': return 'Incorrect email or password.';
      case 'auth/weak-password': return 'Use a password of at least 8 characters.';
      case 'auth/invalid-email': return 'Enter a valid email address.';
      case 'auth/too-many-requests': return 'Too many attempts. Wait a few minutes and try again.';
      case 'auth/invalid-provider-id': return 'The Microsoft (Entra External ID) provider is not set up in Firebase yet. See the README.';
      case 'auth/operation-not-allowed': return 'That sign-in method is not turned on yet. Enable it in the Firebase console (see the README).';
      case 'auth/popup-blocked': return 'Your browser blocked the sign-in pop-up. Allow pop-ups for this site and try again.';
      case 'auth/account-exists-with-different-credential': return 'An account with this email already exists with a different sign-in method. Use that method to log in.';
      case 'auth/unauthorized-domain': return 'This site\'s domain is not authorized in Firebase yet.';
      case 'auth/network-request-failed': return 'Network error. Check your connection and try again.';
      default: return 'Something went wrong. Please try again.';
    }
  }

  // After any log in: pre-assessment candidates cannot use company tools.
  async function finishLogin() {
    if (A.isCompanyUser()) { window.location.href = '/company-home'; return; }
    await AIIC_AUTH.signOut();
    AIIC_AUTH.suppressRedirect = false;
    msg.textContent = 'This log in cannot use company tools. Log in with an email or Google account.';
  }

  async function run(fn) {
    msg.textContent = '';
    busy = true; setBusy(true);
    try { await fn(); }
    catch (err) {
      const c = err && err.code;
      if (c === 'auth/popup-closed-by-user' || c === 'auth/cancelled-popup-request') { /* closed on purpose */ }
      else msg.textContent = err && err.userMessage ? err.userMessage : friendly(err);
    } finally { busy = false; setBusy(false); }
  }

  loginForm.addEventListener('submit', function (e) {
    e.preventDefault();
    run(async function () {
      const cred = await auth.signInWithEmailAndPassword(loginForm.elements.email.value.trim(), loginForm.elements.password.value);
      await finishLogin();
    });
  });

  gbtn.addEventListener('click', function () {
    run(async function () {
      const p = new firebase.auth.GoogleAuthProvider();
      p.setCustomParameters({ prompt: 'select_account' });
      const cred = await auth.signInWithPopup(p);
      if (cred.additionalUserInfo && cred.additionalUserInfo.isNewUser) await AIIC_AUTH.welcome('company');
      await finishLogin();
    });
  });

  mbtn.addEventListener('click', function () {
    run(async function () {
      const id = (window.AIIC_CONFIG && AIIC_CONFIG.entraProviderId) || 'oidc.entra';
      const p = new firebase.auth.OAuthProvider(id);
      if (id === 'microsoft.com') p.setCustomParameters({ prompt: 'select_account' });
      const cred = await auth.signInWithPopup(p);
      if (cred.additionalUserInfo && cred.additionalUserInfo.isNewUser) await AIIC_AUTH.welcome('company');
      await finishLogin();
    });
  });

  signupForm.addEventListener('submit', function (e) {
    e.preventDefault();
    const f = signupForm.elements;
    const pw = f.password.value;
    if (pw.length < 8) { msg.textContent = 'Use a password of at least 8 characters.'; return; }
    if (pw !== f.confirm.value) { msg.textContent = 'Passwords do not match.'; return; }
    run(async function () {
      await auth.createUserWithEmailAndPassword(f.email.value.trim(), pw);
      await AIIC_AUTH.welcome('company');
      window.location.href = '/company-home';
    });
  });

  $('forgotBtn').addEventListener('click', async function () {
    const email = loginForm.elements.email.value.trim();
    if (!email) { msg.textContent = 'Enter your email above, then click "Forgot password?".'; return; }
    try {
      await auth.sendPasswordResetEmail(email);
      msg.textContent = 'If an account exists for that email, a reset link is on its way.';
    } catch (err) { msg.textContent = friendly(err); }
  });
})();
