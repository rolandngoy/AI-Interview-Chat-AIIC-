// "Feedback" button on every page: the visitor's note is emailed to the site owner. Pure logic, free of Azure/Firebase.
const { checkEmail } = require('./notify');
const TO = 'aiinterviewchat@gmail.com';
const MAX = 2000;

const oneLine = (s, n) => String(s == null ? '' : s).replace(/[\r\n\t]+/g, ' ').trim().slice(0, n);
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

function validate(body) {
  if (!body || typeof body !== 'object') return { ok: false };
  if (body.website) return { ok: true, spam: true };                       // hidden field only bots fill in
  const message = String(body.message == null ? '' : body.message).replace(/\r\n?/g, '\n').trim().slice(0, MAX);
  if (message.length < 3) return { ok: false };
  return { ok: true, value: { message: message, page: oneLine(body.page, 120), email: checkEmail(body.email), lang: oneLine(body.lang, 8) } };
}

function buildMail(v, who, to) {
  const from = v.email || who.email || '';
  const lines = ['Page: ' + (v.page || '(unknown)'), 'Language: ' + (v.lang || 'en'), 'From: ' + (from || '(no email given)') + (who.name ? ' (' + oneLine(who.name, 60) + ')' : '') + (who.uid ? ' [signed in]' : ' [not signed in]')];
  return Object.assign({
    to: to || TO,
    fromName: 'AI Interview Chat feedback',
    subject: 'Site feedback' + (v.page ? ' — ' + v.page : ''),
    text: lines.join('\n') + '\n\n' + v.message,
    html: '<div style="font-family:Arial,Helvetica,sans-serif;color:#1D1F3A;max-width:560px"><p style="color:#6D7390;font-size:13px;line-height:1.6">' + lines.map(esc).join('<br>') + '</p><p style="white-space:pre-wrap;line-height:1.6">' + esc(v.message) + '</p></div>'
  }, from ? { replyTo: from } : {});
}

/* deps: verifyToken(token) -> claims (optional), consumeUsage(uid, day, limit, bucket), allowAnon(ip) -> boolean,
 *       emailReady(), sendEmail(mail), to */
function makeHandler(deps) {
  return async function handle(token, body, ip) {
    const v = validate(body);
    if (!v.ok) return { status: 400, body: { error: 'bad_request' } };
    if (v.spam) return { status: 200, body: { sent: true } };
    let who = {};
    if (token) {
      try { const c = await deps.verifyToken(token); if (c && c.uid) who = { uid: c.uid, email: checkEmail(c.email), name: c.name || '' }; } catch (e) { /* treated as not signed in */ }
    }
    try {
      const day = new Date().toISOString().slice(0, 10);
      const ok = who.uid ? await deps.consumeUsage(who.uid, day, 5, 'sitefb') : deps.allowAnon(ip || 'unknown');
      if (!ok) return { status: 429, body: { error: 'limit' } };
      if (!deps.emailReady()) return { status: 503, body: { error: 'not_configured' } };
      const sent = (await deps.sendEmail(buildMail(v.value, who, deps.to))) || (await deps.sendEmail(buildMail(v.value, who, deps.to)));
      return sent ? { status: 200, body: { sent: true } } : { status: 502, body: { error: 'unavailable' } };
    } catch (e) { return { status: 502, body: { error: 'unavailable' } }; }
  };
}

module.exports = { validate, buildMail, makeHandler, TO, MAX };
