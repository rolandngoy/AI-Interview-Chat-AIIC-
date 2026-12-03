// POST /api/whoami — { admin: true | false } for the signed-in account (admins are the verified emails in ADMIN_EMAILS).
const { app } = require('@azure/functions');
const { makeWhoamiHandler, adminEmails } = require('../admin');
const infra = require('../infra');

const handle = makeWhoamiHandler({ verifyTokenClaims: infra.verifyTokenClaims });

app.http('whoami', {
  methods: ['POST'],
  authLevel: 'anonymous', // the answer is about the caller's own verified token
  route: 'whoami',
  handler: async (request) => {
    const out = await handle(request.headers.get('x-firebase-token'), adminEmails(process.env.ADMIN_EMAILS));
    return { status: out.status, jsonBody: out.body, headers: { 'Cache-Control': 'no-store' } };
  }
});
