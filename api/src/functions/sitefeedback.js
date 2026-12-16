// POST /api/sitefeedback  { message, page?, email?, lang? } — emails a visitor's feedback to the site owner.
const { app } = require('@azure/functions');
const { makeHandler, TO } = require('../sitefeedback');
const infra = require('../infra');

// Visitors who are not signed in: at most 5 notes per hour per address (best effort, per server instance).
const seen = new Map();
function allowAnon(ip) {
  const now = Date.now(), hour = 3600000;
  const list = (seen.get(ip) || []).filter((t) => now - t < hour);
  if (list.length >= 5) { seen.set(ip, list); return false; }
  list.push(now); seen.set(ip, list);
  if (seen.size > 5000) seen.clear();
  return true;
}

const handle = makeHandler({
  verifyToken: infra.verifyTokenClaims,
  consumeUsage: infra.consumeUsage,
  allowAnon: allowAnon,
  emailReady: infra.emailReady,
  sendEmail: infra.sendEmail,
  to: process.env.FEEDBACK_TO || TO
});

app.http('sitefeedback', {
  methods: ['POST'],
  authLevel: 'anonymous',
  route: 'sitefeedback',
  handler: async (request, context) => {
    let body = null;
    try { body = await request.json(); } catch (e) {}
    const ip = String(request.headers.get('x-forwarded-for') || '').split(',')[0].trim().replace(/:\d+$/, '');
    const out = await handle(request.headers.get('x-firebase-token'), body, ip);
    if (out.status >= 500) context.log('sitefeedback unavailable');
    return { status: out.status, jsonBody: out.body, headers: { 'Cache-Control': 'no-store' } };
  }
});
