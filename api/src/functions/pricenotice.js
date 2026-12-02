// POST /api/price-notice — emails every Pro subscriber about a price increase. Site admin only (see ADMIN_EMAILS).
//   { mode: 'preview' | 'send', oldMonthly, newMonthly, oldAnnual?, newAnnual?, effective: 'YYYY-MM-DD' }
const { app } = require('@azure/functions');
const { adminEmails } = require('../admin');
const { makePriceNoticeHandler } = require('../pricenotice');
const infra = require('../infra');

const handle = makePriceNoticeHandler({
  verifyTokenClaims: infra.verifyTokenClaims,
  listSubscribers: infra.listSubscribers,
  emailsFor: infra.emailsFor,
  claimSent: infra.claimNoticeSent,
  releaseSent: infra.releaseNoticeSent,
  sendBatch: infra.sendEmailBatch,
  emailReady: infra.emailReady
});

app.http('priceNotice', {
  methods: ['POST'],
  authLevel: 'anonymous', // access is enforced by verifying the Firebase ID token and the admin email
  route: 'price-notice',
  handler: async (request, context) => {
    let body = null;
    try { body = await request.json(); } catch (e) {}
    const out = await handle(request.headers.get('x-firebase-token'), body, adminEmails(process.env.ADMIN_EMAILS));
    if (out.status >= 500) context.log('price-notice unavailable');
    return { status: out.status, jsonBody: out.body, headers: { 'Cache-Control': 'no-store' } };
  }
});
