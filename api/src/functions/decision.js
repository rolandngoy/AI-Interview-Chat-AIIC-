// POST /api/decision  { code, uid, decision: 'pass' | 'fail' } — a company's decision on a finished candidate; failing emails them once.
const { app } = require('@azure/functions');
const { makeDecisionHandler } = require('../decision');
const infra = require('../infra');

const handle = makeDecisionHandler({
  verifyToken: infra.verifyTokenClaims,
  consumeUsage: infra.consumeUsage,
  getAssessment: infra.getAssessment,
  getSession: infra.getSession,
  getCompany: infra.getCompany,
  getDecision: infra.getDecision,
  saveDecision: infra.saveDecision,
  deleteDecision: infra.deleteDecision,
  emailReady: infra.emailReady,
  sendEmail: infra.sendEmail
});

app.http('decision', {
  methods: ['POST'],
  authLevel: 'anonymous', // access is enforced by verifying the Firebase ID token
  route: 'decision',
  handler: async (request, context) => {
    let body = null;
    try { body = await request.json(); } catch (e) {}
    const out = await handle(request.headers.get('x-firebase-token'), body);
    if (out.status >= 500) context.log('decision unavailable');
    return { status: out.status, jsonBody: out.body, headers: { 'Cache-Control': 'no-store' } };
  }
});
