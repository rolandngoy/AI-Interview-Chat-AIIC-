// POST /api/welcome  { kind: 'practice' | 'company' } — emails a brand-new account once.
const { app } = require('@azure/functions');
const { makeWelcomeHandler } = require('../welcome');
const infra = require('../infra');

const handle = makeWelcomeHandler({
  verifyToken: infra.verifyTokenClaims,
  consumeUsage: infra.consumeUsage,
  createdAtMs: infra.userCreatedAt,
  markWelcomed: infra.markWelcomed,
  emailReady: infra.emailReady,
  sendEmail: infra.sendEmail
});

app.http('welcome', {
  methods: ['POST'],
  authLevel: 'anonymous', // access is enforced by verifying the Firebase ID token
  route: 'welcome',
  handler: async (request, context) => {
    let body = null;
    try { body = await request.json(); } catch (e) {}
    const out = await handle(request.headers.get('x-firebase-token'), body);
    if (out.status >= 500) context.log('welcome unavailable');
    return { status: out.status, jsonBody: out.body, headers: { 'Cache-Control': 'no-store' } };
  }
});
