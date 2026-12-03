// POST /api/integration-notify — company integrations (email, Slack and a custom webhook).
//   { mode: 'completed', code }          a candidate reports that they finished; the server notifies their company
//   { mode: 'test', target, url, ats }   a company sends itself a test message
const { app } = require('@azure/functions');
const { makeNotifyHandler } = require('../notify');
const infra = require('../infra');

const handle = makeNotifyHandler({
  verifyToken: infra.verifyTokenClaims,
  consumeUsage: infra.consumeUsage,
  getAssessment: infra.getAssessment,
  getSession: infra.getSession,
  markNotified: infra.markNotified,
  getCompany: infra.getCompany,
  post: infra.postJson,
  emailReady: infra.emailReady,
  isPro: infra.isProUid,
  sendEmail: infra.sendEmail
});

app.http('integrationNotify', {
  methods: ['POST'],
  authLevel: 'anonymous', // access is enforced by verifying the Firebase ID token
  route: 'integration-notify',
  handler: async (request, context) => {
    let body = null;
    try { body = await request.json(); } catch (e) {}
    const out = await handle(request.headers.get('x-firebase-token'), body);
    if (out.status >= 500) context.log('integration-notify unavailable');
    return { status: out.status, jsonBody: out.body, headers: { 'Cache-Control': 'no-store' } };
  }
});
