// POST /api/team-invite  { email } — emails a member who was just added in Team & Access, naming their role.
const { app } = require('@azure/functions');
const { makeTeamInviteHandler } = require('../teaminvite');
const infra = require('../infra');

const handle = makeTeamInviteHandler({
  verifyToken: infra.verifyTokenClaims,
  consumeUsage: infra.consumeUsage,
  getCompany: infra.getCompany,
  emailReady: infra.emailReady,
  isPro: infra.isProUid,
  sendEmail: infra.sendEmail
});

app.http('teamInvite', {
  methods: ['POST'],
  authLevel: 'anonymous', // access is enforced by verifying the Firebase ID token
  route: 'team-invite',
  handler: async (request, context) => {
    let body = null;
    try { body = await request.json(); } catch (e) {}
    const out = await handle(request.headers.get('x-firebase-token'), body);
    if (out.status >= 500) context.log('team-invite unavailable');
    return { status: out.status, jsonBody: out.body, headers: { 'Cache-Control': 'no-store' } };
  }
});
