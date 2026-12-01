/* =========================================================
   AI Interview Chat — company log in and create account
   - Log in with email and password (or Google).
   - Create account: company name, email and password. The name is saved, and the logo is found
     automatically (AI + favicon service), in Firestore (companies/{uid}) and shown on the company dashboard.
   ========================================================= */
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const gbtn = $('companyGoogleBtn');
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

  const controls = () => Array.from(document.querySelectorAll('.login-form button, .login-form input, #companyGoogleBtn'));
  const setBusy = (b) => controls().forEach((c) => { c.disabled = b; });

  if (!auth) {
    msg.textContent = 'Accounts are not set up yet. Add your Firebase settings in config.js.';
    setBusy(true);
    return;
  }

  // Already signed in as a company: go straight to the dashboard. Other accounts (practice users,
  // candidates) stay on this page so they can log in to a company account instead.
  let busy = false;
  AIIC_AUTH.ready.then(async function () {
    const fb = auth.currentUser;
    if (!fb || busy) return;
    await A.loadCompany(fb.uid);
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
      case 'auth/operation-not-allowed': return 'That sign-in method is not turned on yet. Enable it in the Firebase console (see the README).';
      case 'auth/popup-blocked': return 'Your browser blocked the sign-in pop-up. Allow pop-ups for this site and try again.';
      case 'auth/account-exists-with-different-credential': return 'An account with this email already exists with a different sign-in method. Use that method to log in.';
      case 'auth/unauthorized-domain': return 'This site\'s domain is not authorized in Firebase yet.';
      case 'auth/network-request-failed': return 'Network error. Check your connection and try again.';
      default: return 'Something went wrong. Please try again.';
    }
  }

  // After any log in: only company accounts may continue.
  async function finishLogin(fb) {
    await A.loadCompany(fb.uid);
    if (A.isCompanyUser()) { window.location.href = '/company-home'; return; }
    await AIIC_AUTH.signOut();
    AIIC_AUTH.suppressRedirect = false;
    showTab('signup');
    msg.textContent = 'That account is not a company account. Create one for your company here.';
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
      await finishLogin(cred.user);
    });
  });

  gbtn.addEventListener('click', function () {
    run(async function () {
      const p = new firebase.auth.GoogleAuthProvider();
      p.setCustomParameters({ prompt: 'select_account' });
      const cred = await auth.signInWithPopup(p);
      await finishLogin(cred.user);
    });
  });

  signupForm.addEventListener('submit', function (e) {
    e.preventDefault();
    const f = signupForm.elements;
    const name = f.company.value.trim();
    const pw = f.password.value;
    if (!name) { msg.textContent = 'Enter your company name.'; return; }
    if (pw.length < 8) { msg.textContent = 'Use a password of at least 8 characters.'; return; }
    if (pw !== f.confirm.value) { msg.textContent = 'Passwords do not match.'; return; }
    run(async function () {
      const cred = await auth.createUserWithEmailAndPassword(f.email.value.trim(), pw);
      try {
        await cred.user.updateProfile({ displayName: name });
        // The logo is found automatically from the company name (a few seconds at most); no logo is fine.
        const logo = await A.findLogo(name);
        const profile = { name: name, createdAt: Date.now(), logoTried: true };
        if (logo) profile.logo = logo;
        await A.saveCompany(cred.user.uid, profile);
      } catch (err) {
        // Without the company profile this would be an ordinary account, so undo it and let them retry.
        try { await cred.user.delete(); } catch (e2) {}
        const bad = new Error('save failed');
        bad.userMessage = err && err.code === 'permission-denied'
          ? 'Your account could not be set up: the database rules do not allow company accounts yet. (Site owner: publish the latest firestore.rules in the Firebase console.)'
          : 'Your account could not be set up. Please try again in a moment.';
        throw bad;
      }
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
