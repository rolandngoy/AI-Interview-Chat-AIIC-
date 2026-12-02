// Pro plan payments with Stripe.
//   POST /api/billing-checkout  { interval: 'monthly' | 'annual' }  -> { url }  Stripe's payment page
//   POST /api/billing-portal                                        -> { url }  Stripe's billing portal
//   POST /api/stripe-webhook    (called by Stripe, signed)          updates billing/{uid} in Firestore
// Settings (Azure Static Web App -> Environment variables). Never put these in the website code or GitHub:
//   STRIPE_SECRET_KEY       sk_test_... while testing, sk_live_... when you go live
//   STRIPE_WEBHOOK_SECRET   whsec_... from the webhook endpoint you add in Stripe
//   STRIPE_PRICE_MONTHLY    price_... for $20 / month
//   STRIPE_PRICE_YEARLY     price_... for $192 / year
//   SITE_URL                optional, e.g. https://aiinterviewchat.net (defaults to the site that was called)
//   FIREBASE_SERVICE_ACCOUNT  (already set for the other functions)
const { app } = require('@azure/functions');
const billing = require('../billing');
const infra = require('../infra');

let stripeClient;
function stripe() {
  if (!stripeClient) {
    const Stripe = require('stripe');
    stripeClient = new Stripe(process.env.STRIPE_SECRET_KEY, { maxNetworkRetries: 1, timeout: 15000 });
  }
  return stripeClient;
}

const deps = () => ({
  configured: !!process.env.STRIPE_SECRET_KEY,
  prices: { monthly: process.env.STRIPE_PRICE_MONTHLY, annual: process.env.STRIPE_PRICE_YEARLY },
  verifyClaims: infra.verifyTokenClaims,
  getBilling: infra.getBilling,
  saveBilling: infra.saveBilling,
  findUidByCustomer: infra.findUidByCustomer,
  emailReady: infra.emailReady,
  sendEmail: infra.sendEmail,
  claimCancelEmail: infra.claimCancelEmail,
  releaseCancelEmail: infra.releaseCancelEmail,
  getUserInfo: infra.getUserInfo,
  createCheckout: (params) => stripe().checkout.sessions.create(params),
  createPortal: (params) => stripe().billingPortal.sessions.create(params),
  retrieveSubscription: (id) => stripe().subscriptions.retrieve(id),
  constructEvent: (raw, sig) => {
    if (!process.env.STRIPE_WEBHOOK_SECRET) throw new Error('no webhook secret');
    return stripe().webhooks.constructEvent(raw, sig, process.env.STRIPE_WEBHOOK_SECRET);
  }
});

const reply = (out) => ({ status: out.status, jsonBody: out.body, headers: { 'Cache-Control': 'no-store' } });
const site = (request) => billing.siteUrl(process.env.SITE_URL, request.url);

app.http('billingCheckout', {
  methods: ['POST'],
  authLevel: 'anonymous', // access is enforced by verifying the Firebase ID token
  route: 'billing-checkout',
  handler: async (request, context) => {
    let body = null;
    try { body = await request.json(); } catch (e) {}
    const out = await billing.makeCheckoutHandler(deps())(request.headers.get('x-firebase-token'), body, site(request));
    if (out.status >= 500) context.log('billing-checkout ' + out.status + ' ' + out.body.error);
    return reply(out);
  }
});

app.http('billingPortal', {
  methods: ['POST'],
  authLevel: 'anonymous',
  route: 'billing-portal',
  handler: async (request, context) => {
    const out = await billing.makePortalHandler(deps())(request.headers.get('x-firebase-token'), site(request));
    if (out.status >= 500) context.log('billing-portal ' + out.status + ' ' + out.body.error);
    return reply(out);
  }
});

app.http('stripeWebhook', {
  methods: ['POST'],
  authLevel: 'anonymous', // access is enforced by Stripe's signature
  route: 'stripe-webhook',
  handler: async (request, context) => {
    const raw = await request.text(); // the signature is checked against the exact raw body
    const out = await billing.makeWebhookHandler(deps())(raw, request.headers.get('stripe-signature'));
    if (out.status !== 200) context.log('stripe-webhook ' + out.status + ' ' + out.body.error);
    return reply(out);
  }
});
