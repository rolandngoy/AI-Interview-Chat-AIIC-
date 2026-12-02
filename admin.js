/* =========================================================
   AI Interview Chat — admin page: every account that has signed up or logged in.
   The server checks the admin email; this page just displays what it is allowed to return.
   ========================================================= */
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  let users = [];

  const fmt = (t) => t ? new Date(t).toLocaleString(undefined, { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : '–';
  function tile(label, value) {
    const d = document.createElement('div'); d.className = 'iv-score';
    const n = document.createElement('span'); n.className = 'iv-score-n'; n.textContent = value;
    const l = document.createElement('span'); l.className = 'iv-score-l mono small'; l.textContent = label;
    d.append(n, l);
    return d;
  }
  function render() {
    const q = $('aSearch').value.trim().toLowerCase();
    const shown = users.filter((u) => !q || (u.name + ' ' + u.email).toLowerCase().includes(q));
    const rows = shown.map(function (u) {
      const tr = document.createElement('tr');
      [u.name || '–', u.email || '–', u.provider || '–', fmt(u.created), fmt(u.lastSignIn), u.interviews == null ? '–' : String(u.interviews)].forEach(function (v, i) {
        const td = document.createElement('td'); td.textContent = v;
        td.dataset.label = ['Name', 'Email', 'Sign-in', 'Joined', 'Last login', 'Interviews'][i];
        tr.appendChild(td);
      });
      return tr;
    });
    $('aBody').replaceChildren.apply($('aBody'), rows);
    $('aWrap').classList.toggle('hidden', !shown.length);
    $('aStatus').textContent = shown.length ? '' : 'No accounts match.';
    $('aStatus').classList.toggle('hidden', !!shown.length);
  }
  function fail(text) {
    $('aStatus').textContent = text; $('aStatus').classList.remove('hidden');
    $('aWrap').classList.add('hidden'); $('aStats').classList.add('hidden');
    $('aRetry').classList.remove('hidden');
  }
  async function load() {
    $('aRetry').classList.add('hidden');
    $('aStatus').textContent = 'Loading accounts…'; $('aStatus').classList.remove('hidden');
    try {
      const fb = AIIC_AUTH.auth && AIIC_AUTH.auth.currentUser;
      if (!fb) { window.location.replace('/login'); return; }
      const res = await fetch('/api/accounts-list', { method: 'POST', headers: { 'X-Firebase-Token': await fb.getIdToken(true) } });
      if (!res.ok) {
        let info = {}; try { info = await res.json(); } catch (e) {}
        $('aRetry').classList.remove('hidden'); $('aWrap').classList.add('hidden'); $('aStats').classList.add('hidden');
        $('aStatus').classList.remove('hidden');
        if (res.status === 403) {
          $('aRetry').classList.add('hidden');
          $('aStatus').textContent = 'This page is only for the site admin. You are signed in as ' + (info.email || 'another account') + (info.email && !info.verified ? ', and that email is not verified. Sign in with Google instead.' : '. Sign in with the admin Google account.');
        } else if (res.status === 404) {
          $('aStatus').textContent = 'The accounts service is not running on the server yet. Wait a minute for the latest deploy to finish, then try again.';
        } else if (info.error === 'not_configured') {
          $('aStatus').textContent = 'The server is missing its Firebase setup: ' + (info.detail || 'FIREBASE_SERVICE_ACCOUNT') + '. Add it in Azure (see the README).';
        } else if (info.error === 'server_error') {
          $('aStatus').textContent = 'The server could not check your sign-in (' + (info.detail || 'unknown') + '). Its Firebase service account may belong to a different project, or lack permission.';
        } else {
          $('aStatus').textContent = 'The server rejected your sign-in (' + res.status + '). Log out, log in with Google again, then reload this page.';
        }
        return;
      }
      users = (await res.json()).users || [];
    } catch (e) { return fail('Could not load accounts. Check your connection and try again.'); }
    const week = Date.now() - 7 * 864e5;
    $('aStats').replaceChildren(
      tile('Accounts', users.length),
      tile('Active this week', users.filter((u) => u.lastSignIn && u.lastSignIn > week).length),
      tile('New this week', users.filter((u) => u.created && u.created > week).length),
      tile('Interviews', users.reduce((n, u) => n + (u.interviews || 0), 0))
    );
    $('aStats').classList.remove('hidden');
    render();
  }
  /* ---------- Pro price increase announcement ---------- */
  const pnMsg = (t, ok) => { const m = $('pnMsg'); m.textContent = t; m.classList.toggle('is-ok', !!ok); };
  const PN_ERR = {
    bad_monthly: 'Enter the monthly price now and the new monthly price (numbers like 20 or 24.99).',
    bad_annual: 'For a yearly price, fill in both the price now and the new price, or leave both empty.',
    not_an_increase: 'The new price must be higher than the current price.',
    bad_date: 'Choose the date the new price starts.',
    date_in_past: 'The start date must be in the future.',
    email_not_configured: 'Email is not set up on the server yet (RESEND_API_KEY and EMAIL_FROM in Azure, see the README).',
    forbidden: 'Only the site admin can send this.',
    delivery_failed: 'The email service refused the message. Try again in a moment.'
  };
  async function pnCall(mode) {
    const f = $('pnForm').elements;
    const body = { mode: mode, oldMonthly: f.oldMonthly.value, newMonthly: f.newMonthly.value, oldAnnual: f.oldAnnual.value, newAnnual: f.newAnnual.value, effective: f.effective.value };
    const fb = AIIC_AUTH.auth && AIIC_AUTH.auth.currentUser;
    if (!fb) { window.location.replace('/login'); return null; }
    const res = await fetch('/api/price-notice', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Firebase-Token': await fb.getIdToken(true) }, body: JSON.stringify(body) });
    let out = {}; try { out = await res.json(); } catch (e) {}
    return { ok: res.ok, status: res.status, out: out, body: body };
  }
  async function pnRun(mode) {
    $('pnPreview').disabled = $('pnSend').disabled = true;
    pnMsg(mode === 'send' ? 'Sending…' : 'Sending a preview…', true);
    try {
      const r = await pnCall(mode);
      if (!r) return;
      if (!r.ok) { pnMsg(PN_ERR[r.out.error] || 'Could not send (' + r.status + '). Try again.', false); return; }
      if (mode === 'preview') { pnMsg('Preview sent to ' + r.out.to + '. Check your inbox' + (r.out.preview > 1 ? ' (one email for monthly, one for yearly subscribers).' : '.'), true); return; }
      const o = r.out;
      pnMsg('Done. Sent to ' + o.sent + ' of ' + o.subscribers + ' subscribers.' + (o.alreadySent ? ' ' + o.alreadySent + ' had already received this announcement.' : '') + (o.noPrice ? ' ' + o.noPrice + ' yearly subscriber(s) skipped because no yearly price was entered.' : '') + (o.noEmail ? ' ' + o.noEmail + ' had no email address.' : '') + (o.failed ? ' ' + o.failed + ' could not be sent. Click the button again to retry them.' : ''), !o.failed);
    } catch (e) { pnMsg('Could not reach the server. Check your connection and try again.', false); }
    finally { $('pnPreview').disabled = $('pnSend').disabled = false; }
  }
  $('pnPreview').addEventListener('click', () => pnRun('preview'));
  $('pnSend').addEventListener('click', function () {
    const f = $('pnForm').elements;
    const days = f.effective.value ? Math.round((Date.parse(f.effective.value + 'T00:00:00') - Date.now()) / 864e5) : null;
    const warn = days != null && days < 30 ? '\n\nThe new price starts in under 30 days. Many places expect at least 30 days of notice for a price increase.' : '';
    if (!confirm('Email ALL active Pro subscribers that Pro goes from $' + f.oldMonthly.value + ' to $' + f.newMonthly.value + ' per month' + (f.effective.value ? ' on ' + f.effective.value : '') + '?\n\nThis cannot be unsent.' + warn)) return;
    pnRun('send');
  });

  $('aSearch').addEventListener('input', render);
  $('aRetry').addEventListener('click', load);
  AIIC_AUTH.ready.then(function () {
    if (!AIIC_AUTH.getUser()) { window.location.replace('/login'); return; }
    load();
  });
})();
