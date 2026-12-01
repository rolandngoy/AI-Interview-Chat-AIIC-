// Pure logic for company integrations: when a candidate finishes a pre-assessment, post a message to the company's
// Slack channel (an Incoming Webhook) and/or send the result to the company's own webhook (Zapier, Make, an ATS bridge).
// Kept free of Azure/Firebase so it can be tested directly.
const SLACK_RE = /^https:\/\/hooks\.slack\.com\/services\/[A-Za-z0-9_\/-]{10,200}$/;
const SITE = 'https://aiinterviewchat.dev';

const clip = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : '');

function isPrivateIp(ip) {
  ip = String(ip || '').toLowerCase();
  if (ip.indexOf(':') !== -1) {                       // IPv6
    if (ip === '::1' || ip === '::') return true;
    if (/^f[cd]/.test(ip) || /^fe[89ab]/.test(ip)) return true;   // unique local, link-local
    const m = ip.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    return m ? isPrivateIp(m[1]) : false;
  }
  const p = ip.split('.').map(Number);
  if (p.length !== 4 || p.some((n) => !(n >= 0 && n <= 255))) return true;
  return p[0] === 10 || p[0] === 127 || p[0] === 0 || (p[0] === 169 && p[1] === 254) || (p[0] === 172 && p[1] >= 16 && p[1] <= 31) ||
    (p[0] === 192 && p[1] === 168) || (p[0] === 100 && p[1] >= 64 && p[1] <= 127) || p[0] >= 224;
}

// kind: 'slack' | 'webhook'. Returns the URL if it may be used, else ''.
function checkUrl(url, kind) {
  url = clip(url, 500);
  if (kind === 'slack') return SLACK_RE.test(url) ? url : '';
  let u;
  try { u = new URL(url); } catch (e) { return ''; }
  const h = u.hostname.toLowerCase();
  if (u.protocol !== 'https:' || u.port || u.username || u.password) return '';
  if (!h.includes('.') || /^\d+\.\d+\.\d+\.\d+$/.test(h) || h.includes(':') || /\.(local|internal|localhost|lan|home)$/.test(h) || h === 'localhost') return '';
  return u.href;
}

function validate(body) {
  if (!body || typeof body !== 'object') return null;
  if (body.mode === 'completed') {
    const code = clip(body.code, 60);
    return code ? { mode: 'completed', code: code } : null;
  }
  if (body.mode === 'test') {
    const target = body.target === 'slack' ? 'slack' : body.target === 'webhook' ? 'webhook' : '';
    const url = target ? checkUrl(body.url, target) : '';
    return url ? { mode: 'test', target: target, url: url, ats: clip(body.ats, 30) } : null;
  }
  return null;
}

const plural = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');

function slackMessage(info) {
  return { text: info.test
    ? ':white_check_mark: AI Interview Chat is connected to this channel. You will get a message here when a candidate finishes an interview.'
    : ':white_check_mark: *' + info.name + '* finished *' + info.title + '*' + (info.role ? ' (' + info.role + ')' : '') +
      ' — overall grade *' + (info.grade || 'n/a') + '*, ' + plural(info.answered, 'answer') + '.\n<' + SITE + '/company-home|Open the results>' };
}

function webhookPayload(info) {
  if (info.test) return { event: 'test', message: 'AI Interview Chat webhook is connected.', ats: info.ats || '' };
  return {
    event: 'interview.completed', ats: info.ats || '', company: info.company || '',
    interview: { id: info.assessmentId, title: info.title, role: info.role },
    candidate: { name: info.name, email: info.email },
    result: { grade: info.grade || '', answered: info.answered, completedAt: info.completedAt || null },
    resultsUrl: SITE + '/company-home'
  };
}

/* deps:
 *   verifyToken(token) -> { uid, candCode?, candEmail? }
 *   consumeUsage(uid, day, limit, bucket) -> Promise<boolean>
 *   getAssessment(id), getSession(id, uid), markNotified(id, uid) -> Promise<boolean> (false if it was already sent)
 *   getCompany(uid) -> { integrations: {slackWebhook, webhookUrl, ats} } | null
 *   post(url, kind, json) -> Promise<boolean>
 */
function makeNotifyHandler(deps) {
  const day = () => new Date().toISOString().slice(0, 10);
  return async function handle(token, body) {
    const v = validate(body);
    if (!v) return { status: 400, body: { error: 'bad_request' } };
    let claims;
    try { claims = await deps.verifyToken(token); } catch (e) { return { status: e && e.code === 'not_configured' ? 503 : 401, body: { error: e && e.code === 'not_configured' ? 'not_configured' : 'unauthorized' } }; }
    if (!claims || !claims.uid) return { status: 401, body: { error: 'unauthorized' } };
    try {
      if (v.mode === 'test') {
        if (!(await deps.consumeUsage(claims.uid, day(), 20, 'notifytest'))) return { status: 429, body: { error: 'limit' } };
        const info = { test: true, ats: v.ats };
        const ok = await deps.post(v.url, v.target, v.target === 'slack' ? slackMessage(info) : webhookPayload(info));
        return ok ? { status: 200, body: { ok: true } } : { status: 502, body: { error: 'delivery_failed' } };
      }
      // A candidate reports that they finished. Only their own assessment and session count.
      if (!claims.candCode || claims.candCode !== v.code || !claims.candEmail) return { status: 403, body: { error: 'forbidden' } };
      if (!(await deps.consumeUsage(claims.uid, day(), 10, 'notify'))) return { status: 429, body: { error: 'limit' } };
      const a = await deps.getAssessment(v.code);
      const s = a ? await deps.getSession(v.code, claims.uid) : null;
      if (!a || !s || s.complete !== true) return { status: 200, body: { sent: false } };
      const company = a.ownerUid ? await deps.getCompany(a.ownerUid) : null;
      const cfg = (company && company.integrations) || {};
      const slack = checkUrl(cfg.slackWebhook, 'slack'), hook = checkUrl(cfg.webhookUrl, 'webhook');
      if (!slack && !hook) return { status: 200, body: { sent: false } };
      if (!(await deps.markNotified(v.code, claims.uid))) return { status: 200, body: { sent: false } };
      const email = String(claims.candEmail).toLowerCase();
      const names = a.candidateNames && typeof a.candidateNames === 'object' ? a.candidateNames : {};
      const info = {
        assessmentId: v.code, title: clip(a.title, 120), role: clip(a.role, 80), company: clip(a.company, 120),
        name: clip(names[email] || s.name, 80) || email, email: email, grade: ['A', 'B', 'C', 'D', 'F'].indexOf(s.grade) !== -1 ? s.grade : '',
        answered: Array.isArray(s.results) ? s.results.length : 0, completedAt: s.date || null, ats: clip(cfg.ats, 30)
      };
      const sent = [];
      if (slack) sent.push(deps.post(slack, 'slack', slackMessage(info)).catch(() => false));
      if (hook) sent.push(deps.post(hook, 'webhook', webhookPayload(info)).catch(() => false));
      const res = await Promise.all(sent);
      return { status: 200, body: { sent: res.some(Boolean) } };
    } catch (e) {
      return { status: e && e.code === 'not_configured' ? 503 : 502, body: { error: 'unavailable' } };
    }
  };
}

module.exports = { isPrivateIp, checkUrl, validate, slackMessage, webhookPayload, makeNotifyHandler, SLACK_RE };
