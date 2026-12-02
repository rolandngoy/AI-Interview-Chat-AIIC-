// A company's pass / fail decision on a candidate who finished a pre-assessment. Failing sends the candidate a kind email once;
// passing only records the decision (the company writes to the candidate itself). Pure logic, free of Azure/Firebase.
const { checkEmail } = require('./notify');
const SITE = 'https://aiinterviewchat.dev';

const clip = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : '');
const oneLine = (s) => String(s == null ? '' : s).replace(/[\r\n]+/g, ' ').trim();
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const firstName = (n) => oneLine(n).split(/\s+/)[0].slice(0, 40);

// The email a candidate gets when the company will not move forward: { subject, text, html }.
function rejectionMessage(m) {
  const company = oneLine(m.company) || 'the company', role = oneLine(m.role);
  const forRole = role ? ' for the ' + role + ' position' : '';
  const hi = firstName(m.name) ? 'Hi ' + firstName(m.name) + ',' : 'Hello,';
  const paras = [
    'Thank you for taking the time to complete the interview' + forRole + ' at ' + company + '. We know that setting aside time to prepare and answer questions takes real effort, and we truly appreciate the care you put into it.',
    'After careful consideration, we have decided not to move forward with your application for this role. This was not an easy decision to make. This outcome is not a reflection of your worth or your potential. It reflects what this particular role needs at this particular time.',
    'We understand that this news may be disappointing, and we are sorry to be the ones to share it. Please know that your time and effort were noticed and valued.',
    'We encourage you to keep going. The right opportunity is out there, and the skills you showed are worth building on. If it would help, you can keep practicing your interview skills for free at ' + SITE + ', where you can rehearse answers out loud and get feedback at your own pace.',
    'Thank you again for your interest in ' + company + '. We wish you every success in your search, and all the best in whatever comes next.'
  ];
  const sign = 'Warm regards,\nThe ' + company + ' hiring team';
  const foot = 'This email was sent by ' + company + '.';
  return {
    from: company,
    subject: oneLine('Your application' + forRole + ' at ' + company).slice(0, 150),
    text: hi + '\n\n' + paras.join('\n\n') + '\n\n' + sign + '\n\n--\n' + foot,
    html: '<div style="font-family:Arial,Helvetica,sans-serif;color:#1D1F3A;max-width:560px;line-height:1.65">' +
      '<p>' + esc(hi) + '</p>' + paras.map((p) => '<p>' + esc(p) + '</p>').join('') +
      '<p>Warm regards,<br>The ' + esc(company) + ' hiring team</p>' +
      '<p style="color:#6D7390;font-size:12px;border-top:1px solid #E3E5F2;padding-top:12px;margin-top:24px">' + esc(foot) + '</p></div>'
  };
}

/* deps: verifyToken(token) -> claims, consumeUsage(uid, day, limit, bucket), getAssessment(code), getSession(code, uid),
 *       getCompany(uid), getDecision(code, uid), saveDecision(code, uid, data), deleteDecision(code, uid), emailReady(), sendEmail(mail), now() */
function makeDecisionHandler(deps) {
  const day = () => new Date().toISOString().slice(0, 10);
  const now = deps.now || Date.now;
  return async function handle(token, body) {
    const code = clip(body && body.code, 60), uid = clip(body && body.uid, 128);
    const decision = body && (body.decision === 'pass' || body.decision === 'fail' || body.decision === 'clear') ? body.decision : '';   // 'clear' removes the record when a participant is deleted
    if (!code || !uid || !decision || /[\/\s]/.test(code + uid)) return { status: 400, body: { error: 'bad_request' } };
    let claims;
    try { claims = await deps.verifyToken(token); } catch (e) { return { status: e && e.code === 'not_configured' ? 503 : 401, body: { error: e && e.code === 'not_configured' ? 'not_configured' : 'unauthorized' } }; }
    if (!claims || !claims.uid) return { status: 401, body: { error: 'unauthorized' } };
    if (claims.candCode || claims.candEmail) return { status: 403, body: { error: 'forbidden' } };
    try {
      const a = await deps.getAssessment(code);
      if (!a || a.ownerUid !== claims.uid) return { status: 403, body: { error: 'forbidden' } };       // only the company that owns the interview
      if (decision === 'clear') { await deps.deleteDecision(code, uid); return { status: 200, body: { ok: true, cleared: true } }; }
      const s = await deps.getSession(code, uid);
      if (!s || s.complete !== true) return { status: 409, body: { error: 'not_finished' } };
      const email = checkEmail(s.email);
      if (!email || !(Array.isArray(a.candidates) && a.candidates.map((x) => String(x).toLowerCase()).indexOf(email) !== -1)) return { status: 403, body: { error: 'forbidden' } };
      if (!(await deps.consumeUsage(claims.uid, day(), 300, 'decision'))) return { status: 429, body: { error: 'limit' } };
      const sessionDate = typeof s.date === 'number' ? s.date : 0;
      const prev = await deps.getDecision(code, uid);
      const rec = { ownerUid: claims.uid, code: code, uid: uid, email: email, decision: decision, sessionDate: sessionDate, at: now(), emailedAt: prev && prev.sessionDate === sessionDate && prev.emailedAt ? prev.emailedAt : 0 };
      const out = { ok: true, decision: decision, emailed: !!rec.emailedAt, emailSent: false };
      if (decision === 'fail' && !rec.emailedAt) {                                                       // the rejection email goes out once
        if (!deps.emailReady()) out.emailError = 'not_configured';
        else {
          const names = a.candidateNames && typeof a.candidateNames === 'object' ? a.candidateNames : {};
          const co = a.ownerUid ? await deps.getCompany(a.ownerUid) : null;
          const m = rejectionMessage({ name: clip(names[email] || s.name, 80), role: clip(a.role, 80), company: clip(a.company, 120) || clip(co && co.name, 80) });
          const mail = { to: email, subject: m.subject, text: m.text, html: m.html, fromName: m.from };   // shows as sent by the company
          const reply = checkEmail(a.ownerEmail) || checkEmail(claims.email);
          if (reply) mail.replyTo = reply;
          let ok = false;
          try { ok = (await deps.sendEmail(mail)) || (await deps.sendEmail(mail)); } catch (e) { ok = false; }
          if (ok) { rec.emailedAt = now(); out.emailed = true; out.emailSent = true; } else out.emailError = 'failed';
        }
      }
      await deps.saveDecision(code, uid, rec);
      return { status: 200, body: out };
    } catch (e) { return { status: e && e.code === 'not_configured' ? 503 : 502, body: { error: 'unavailable' } }; }
  };
}

module.exports = { rejectionMessage, makeDecisionHandler };
