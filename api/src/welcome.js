// Welcome email for a brand-new account (a practice user or a company). Pure logic, free of Azure/Firebase.
const { checkEmail } = require('./notify');
const SITE = 'https://aiinterviewchat.dev';
const FRESH_MS = 30 * 60 * 1000;   // only accounts created in the last 30 minutes count as new

const oneLine = (s) => String(s == null ? '' : s).replace(/[\r\n]+/g, ' ').trim();
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const first = (n) => oneLine(n).split(/\s+/)[0].slice(0, 40);

function welcomeMessage(kind, name) {
  const hi = first(name) ? 'Hi ' + first(name) + ',' : 'Hi there,';
  const company = kind === 'company';
  const link = SITE + (company ? '/company-home' : '/roles');
  const steps = company
    ? ['Add your company name in the sidebar (your logo is found automatically).', 'Create an interview: pick questions from the bank or write your own.', 'Add your candidates\' names and emails. Each gets a personal code.', 'Review their answers, grades and AI feedback, and get an email when each one finishes.']
    : ['Pick the role you are interviewing for.', 'Answer the questions out loud, like a real interview.', 'Get a grade and feedback on every answer.', 'Come back any time: your history is saved.'];
  const title = company ? 'Welcome to AI Interview Chat for companies' : 'Welcome to AI Interview Chat';
  const intro = company ? 'Your company account is ready. Assess applicants before an in-person interview, and see how each one answers.' : 'Your account is ready. Practice real interview questions with AI interviewers and get feedback on every answer.';
  const cta = company ? 'Open your dashboard' : 'Start practicing';
  return {
    subject: title,
    text: hi + '\n\n' + intro + '\n\nHow to get started:\n' + steps.map((s, i) => (i + 1) + '. ' + s).join('\n') + '\n\n' + cta + ': ' + link + '\n\nYou get this email once, when your account is created.',
    html: '<div style="font-family:Arial,Helvetica,sans-serif;color:#1D1F3A;max-width:520px">' +
      '<h2 style="margin:0 0 12px">' + esc(title) + '</h2><p>' + esc(hi) + '</p><p>' + esc(intro) + '</p>' +
      '<p style="margin:16px 0 6px"><strong>How to get started</strong></p><ol style="padding-left:20px;line-height:1.6;margin:0">' + steps.map((s) => '<li>' + esc(s) + '</li>').join('') + '</ol>' +
      '<p style="margin:22px 0"><a href="' + esc(link) + '" style="background:#4B3BD6;color:#FFFFFF;text-decoration:none;padding:11px 18px;border-radius:999px;font-weight:bold">' + esc(cta) + '</a></p>' +
      '<p style="color:#6D7390;font-size:12px">You get this email once, when your account is created.</p></div>'
  };
}

/* deps: verifyToken(token) -> claims, consumeUsage(uid, day, limit, bucket), createdAtMs(uid) -> number,
 *       markWelcomed(uid) -> Promise<boolean> (false if already sent), emailReady(), sendEmail(mail), now() */
function makeWelcomeHandler(deps) {
  const day = () => new Date().toISOString().slice(0, 10);
  const now = deps.now || Date.now;
  return async function handle(token, body) {
    const kind = body && body.kind === 'company' ? 'company' : body && body.kind === 'practice' ? 'practice' : '';
    if (!kind) return { status: 400, body: { error: 'bad_request' } };
    let claims;
    try { claims = await deps.verifyToken(token); } catch (e) { return { status: e && e.code === 'not_configured' ? 503 : 401, body: { error: e && e.code === 'not_configured' ? 'not_configured' : 'unauthorized' } }; }
    if (!claims || !claims.uid) return { status: 401, body: { error: 'unauthorized' } };
    if (claims.candCode || claims.candEmail || (claims.firebase && claims.firebase.sign_in_provider === 'custom')) return { status: 200, body: { sent: false } };
    const to = checkEmail(claims.email);
    if (!to) return { status: 200, body: { sent: false } };
    if (!deps.emailReady()) return { status: 503, body: { error: 'not_configured' } };
    try {
      if (!(await deps.consumeUsage(claims.uid, day(), 3, 'welcome'))) return { status: 429, body: { error: 'limit' } };
      const created = await deps.createdAtMs(claims.uid);
      if (!(created > 0) || now() - created > FRESH_MS) return { status: 200, body: { sent: false } };   // an existing account
      if (!(await deps.markWelcomed(claims.uid))) return { status: 200, body: { sent: false } };         // already welcomed
      const m = welcomeMessage(kind, claims.name);
      const mail = { to: to, subject: m.subject, text: m.text, html: m.html };
      const ok = (await deps.sendEmail(mail)) || (await deps.sendEmail(mail));
      return { status: 200, body: { sent: !!ok } };
    } catch (e) { return { status: e && e.code === 'not_configured' ? 503 : 502, body: { error: 'unavailable' } }; }
  };
}

module.exports = { welcomeMessage, makeWelcomeHandler, FRESH_MS };
