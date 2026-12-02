// Emails every Pro subscriber about a price increase. Admin only, and deliberate: the admin enters the old and new
// prices and the date they start, can send themselves a preview first, then sends to everyone. Each subscriber gets a
// given announcement at most once. Pure logic, free of Azure/Firebase so it can be tested directly.
const { isAdmin } = require('./admin');
const { checkEmail } = require('./notify');
const SITE = 'https://aiinterviewchat.dev';
const PRO_STATUSES = ['active', 'trialing', 'past_due'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

const dollars = (v) => { const n = typeof v === 'string' ? Number(v.trim()) : v; return typeof n === 'number' && Number.isFinite(n) && n >= 1 && n <= 10000 ? Math.round(n * 100) / 100 : null; };
const money = (n) => '$' + (Number.isInteger(n) ? String(n) : n.toFixed(2));
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
function longDate(iso) { const [y, m, d] = iso.split('-').map(Number); return MONTHS[m - 1] + ' ' + d + ', ' + y; }
function validDate(s) { if (!/^\d{4}-\d{2}-\d{2}$/.test(String(s))) return false; const t = Date.parse(s + 'T00:00:00Z'); return Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === s; }

// Returns { ok: true, value } or { ok: false, error }. Prices only ever go up here.
function validateNotice(body, nowMs) {
  const b = body || {};
  const mode = b.mode === 'send' ? 'send' : b.mode === 'preview' ? 'preview' : '';
  if (!mode) return { ok: false, error: 'bad_mode' };
  const oldMonthly = dollars(b.oldMonthly), newMonthly = dollars(b.newMonthly);
  if (oldMonthly == null || newMonthly == null) return { ok: false, error: 'bad_monthly' };
  if (newMonthly <= oldMonthly) return { ok: false, error: 'not_an_increase' };
  const hasAnnual = b.oldAnnual !== '' && b.oldAnnual != null || b.newAnnual !== '' && b.newAnnual != null;
  let oldAnnual = null, newAnnual = null;
  if (hasAnnual) {
    oldAnnual = dollars(b.oldAnnual); newAnnual = dollars(b.newAnnual);
    if (oldAnnual == null || newAnnual == null) return { ok: false, error: 'bad_annual' };
    if (newAnnual <= oldAnnual) return { ok: false, error: 'not_an_increase' };
  }
  const effective = String(b.effective || '');
  if (!validDate(effective)) return { ok: false, error: 'bad_date' };
  if (Date.parse(effective + 'T00:00:00Z') <= (nowMs || Date.now())) return { ok: false, error: 'date_in_past' };
  return { ok: true, value: { mode: mode, oldMonthly: oldMonthly, newMonthly: newMonthly, oldAnnual: oldAnnual, newAnnual: newAnnual, effective: effective } };
}

const noticeId = (n) => [n.oldMonthly, n.newMonthly, n.oldAnnual || 0, n.newAnnual || 0, n.effective].join('_').replace(/[^0-9a-zA-Z_.-]/g, '');

// The email one subscriber gets. interval: 'monthly' | 'annual'. Returns null if there is no price for that interval.
function priceMessage(interval, n) {
  const annual = interval === 'annual';
  const from = annual ? n.oldAnnual : n.oldMonthly, to = annual ? n.newAnnual : n.newMonthly;
  if (from == null || to == null) return null;
  const per = annual ? 'year' : 'month', when = longDate(n.effective);
  const paras = [
    'We are writing to let you know about an upcoming change to your AI Interview Chat Pro subscription.',
    'Starting ' + when + ', the price of Pro will change from ' + money(from) + ' to ' + money(to) + ' per ' + per + '.',
    'What this means for you: your subscription continues as normal until then. Renewals on or after ' + when + ' will be charged at the new price. You do not need to do anything to keep Pro.',
    'If you would rather not continue at the new price, you can cancel at any time before then from Billing & Plan, under Manage subscription. You will keep Pro until the end of the period you have already paid for.',
    'Thank you for being a Pro subscriber. If you have any questions, just reply to this email.'
  ];
  return {
    subject: 'AI Interview Chat Pro: price change on ' + when,
    text: 'Hello,\n\n' + paras.join('\n\n') + '\n\nThe AI Interview Chat team\n' + SITE,
    html: '<div style="font-family:Arial,Helvetica,sans-serif;color:#1D1F3A;max-width:560px;line-height:1.65"><p>Hello,</p>' +
      paras.map((p) => '<p>' + esc(p) + '</p>').join('') +
      '<p style="background:#F3F4FB;border-radius:12px;padding:14px 16px"><strong>' + esc(money(from)) + ' &rarr; ' + esc(money(to)) + ' per ' + per + '</strong><br><span style="color:#6D7390">from ' + esc(when) + '</span></p>' +
      '<p>The AI Interview Chat team<br><a href="' + SITE + '">aiinterviewchat.dev</a></p></div>'
  };
}

/* deps: verifyTokenClaims(token), listSubscribers() -> [{ uid, interval, status }], emailsFor([uid]) -> { uid: email },
 *       claimSent(id, uid) -> Promise<boolean> (false if this subscriber already got it), releaseSent(id, uid),
 *       sendBatch([{ to, subject, text, html, replyTo }]) -> Promise<boolean>, emailReady(), now() */
function makePriceNoticeHandler(deps) {
  const now = deps.now || Date.now;
  return async function handle(token, body, admins) {
    if (!token) return { status: 401, body: { error: 'unauthorized' } };
    let claims;
    try { claims = await deps.verifyTokenClaims(token); } catch (e) { return { status: e && e.code === 'not_configured' ? 503 : 401, body: { error: e && e.code === 'not_configured' ? 'not_configured' : 'unauthorized' } }; }
    if (!isAdmin(claims, admins)) return { status: 403, body: { error: 'forbidden' } };
    const v = validateNotice(body, now());
    if (!v.ok) return { status: 400, body: { error: v.error } };
    const n = v.value;
    if (!deps.emailReady()) return { status: 503, body: { error: 'email_not_configured' } };
    const replyTo = checkEmail(claims.email);
    const withReply = (m, to) => Object.assign({ to: to, subject: m.subject, text: m.text, html: m.html }, replyTo ? { replyTo: replyTo } : {});
    try {
      if (n.mode === 'preview') {                                    // only ever goes to the admin who asked
        const mails = ['monthly'].concat(n.newAnnual != null ? ['annual'] : []).map((i) => withReply(priceMessage(i, n), replyTo));
        return (await deps.sendBatch(mails)) ? { status: 200, body: { ok: true, preview: mails.length, to: replyTo } } : { status: 502, body: { error: 'delivery_failed' } };
      }
      const id = noticeId(n);
      const subs = (await deps.listSubscribers()).filter((s) => PRO_STATUSES.indexOf(s.status) !== -1);
      const out = { ok: true, subscribers: subs.length, sent: 0, alreadySent: 0, noPrice: 0, noEmail: 0, failed: 0 };
      const emails = await deps.emailsFor(subs.map((s) => s.uid));
      const todo = [];
      for (const s of subs) {
        const msg = priceMessage(s.interval === 'annual' ? 'annual' : 'monthly', n);
        const to = checkEmail(emails[s.uid]);
        if (!msg) { out.noPrice++; continue; }                        // an annual subscriber when no annual price was given
        if (!to) { out.noEmail++; continue; }
        if (!(await deps.claimSent(id, s.uid))) { out.alreadySent++; continue; }
        todo.push({ uid: s.uid, mail: withReply(msg, to) });
      }
      for (let i = 0; i < todo.length; i += 50) {
        const chunk = todo.slice(i, i + 50);
        let ok = false;
        try { ok = await deps.sendBatch(chunk.map((c) => c.mail)); } catch (e) { ok = false; }
        if (ok) out.sent += chunk.length;
        else { out.failed += chunk.length; await Promise.all(chunk.map((c) => deps.releaseSent(id, c.uid).catch(() => {}))); }   // so a retry can reach them
      }
      return { status: 200, body: out };
    } catch (e) { return { status: e && e.code === 'not_configured' ? 503 : 502, body: { error: 'unavailable' } }; }
  };
}

module.exports = { validateNotice, priceMessage, noticeId, makePriceNoticeHandler };
