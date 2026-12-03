// Team invitations: when a company admin adds a member in Team & Access, the member gets an email that names the role.
// Pure logic, free of Azure/Firebase so it can be tested directly.
const { checkEmail } = require('./notify');
const SITE = 'https://aiinterviewchat.dev';

const ROLES = {
  admin: ['Company Admin', 'Full access to all features, settings, billing, and team.'],
  recruiter: ['Recruiter', 'Create and manage interviews, invite candidates, and view results.'],
  interviewer: ['Interviewer', 'Conduct interviews and view assigned results.'],
  viewer: ['Viewer', 'View interviews and results only (no editing).']
};
const clip = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : '');
const oneLine = (s) => String(s == null ? '' : s).replace(/[\r\n]+/g, ' ').trim();
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// { subject, text, html } for one invited member.
function inviteMessage(m) {
  const role = ROLES[m.role] || ROLES.viewer;
  const company = oneLine(m.company) || 'a company', name = oneLine(m.name), link = SITE + '/company';
  const hi = name ? 'Hi ' + name + ',' : 'Hello,';
  return {
    subject: oneLine(company + ' invited you to join their team on AI Interview Chat as ' + role[0]).slice(0, 150),
    text: hi + '\n\n' + company + ' added you to their team on AI Interview Chat.\n\nYour role: ' + role[0] + '\n' + role[1] +
      '\n\nTo get started, log in or create an account with this email address: ' + link + '\n\nIf you were not expecting this, you can ignore this email.',
    html: '<div style="font-family:Arial,Helvetica,sans-serif;color:#1D1F3A;max-width:520px">' +
      '<h2 style="margin:0 0 12px">You have been invited to join ' + esc(company) + '</h2>' +
      '<p>' + esc(hi) + '</p><p><strong>' + esc(company) + '</strong> added you to their team on AI Interview Chat.</p>' +
      '<div style="background:#F3F4FB;border-radius:12px;padding:14px 16px;margin:16px 0"><div style="color:#6D7390;font-size:13px">Your role</div>' +
      '<div style="font-size:18px;font-weight:bold;margin:2px 0 6px">' + esc(role[0]) + '</div><div>' + esc(role[1]) + '</div></div>' +
      '<p style="margin:20px 0"><a href="' + esc(link) + '" style="background:#4B3BD6;color:#FFFFFF;text-decoration:none;padding:11px 18px;border-radius:999px;font-weight:bold">Log in or create an account</a></p>' +
      '<p style="color:#6D7390;font-size:12px">Use this email address when you sign up. If you were not expecting this, you can ignore this email.</p></div>'
  };
}

/* deps: verifyToken(token) -> claims, consumeUsage(uid, day, limit, bucket), getCompany(uid) -> { name, team: [...] } | null,
 *       emailReady(), sendEmail({ to, subject, text, html, replyTo }) -> Promise<boolean> */
function makeTeamInviteHandler(deps) {
  const day = () => new Date().toISOString().slice(0, 10);
  return async function handle(token, body) {
    const email = checkEmail(body && body.email);
    if (!email) return { status: 400, body: { error: 'bad_request' } };
    let claims;
    try { claims = await deps.verifyToken(token); } catch (e) { return { status: e && e.code === 'not_configured' ? 503 : 401, body: { error: e && e.code === 'not_configured' ? 'not_configured' : 'unauthorized' } }; }
    if (!claims || !claims.uid) return { status: 401, body: { error: 'unauthorized' } };
    if (claims.candCode || claims.candEmail) return { status: 403, body: { error: 'forbidden' } };     // pre-assessment candidates cannot invite
    if (deps.isPro && !(await deps.isPro(claims.uid))) return { status: 402, body: { error: 'pro_required' } };   // team members are a Pro feature
    if (!deps.emailReady()) return { status: 503, body: { error: 'not_configured' } };
    try {
      if (!(await deps.consumeUsage(claims.uid, day(), 25, 'teaminvite'))) return { status: 429, body: { error: 'limit' } };
      const co = await deps.getCompany(claims.uid);
      // Only people already on this company's saved team can be emailed, so this cannot be used to mail strangers.
      const member = co && Array.isArray(co.team) ? co.team.filter((x) => x && checkEmail(x.email) === email)[0] : null;
      if (!member) return { status: 404, body: { error: 'not_on_team' } };
      const m = inviteMessage({ name: clip(member.name, 80), role: member.role, company: clip(co.name, 80) });
      const mail = { to: email, subject: m.subject, text: m.text, html: m.html };
      const replyTo = checkEmail(claims.email);
      if (replyTo) mail.replyTo = replyTo;
      const ok = (await deps.sendEmail(mail)) || (await deps.sendEmail(mail));
      return ok ? { status: 200, body: { ok: true } } : { status: 502, body: { error: 'delivery_failed' } };
    } catch (e) { return { status: e && e.code === 'not_configured' ? 503 : 502, body: { error: 'unavailable' } }; }
  };
}

module.exports = { inviteMessage, makeTeamInviteHandler, ROLES };
