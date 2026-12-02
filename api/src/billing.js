// Pure logic for Pro plan billing with Stripe: start a checkout, open the billing portal, and handle
// Stripe webhooks. Kept free of Azure and of the Stripe SDK so it can be tested directly; the real
// calls are passed in as deps (see functions/billing.js).
//
// The company's plan lives in Firestore at billing/{uid}. Only the server writes it (the webhook);
// the company can read its own document but never change it, so nobody can make themselves Pro.

const INTERVALS = ['monthly', 'annual'];
// Statuses that keep Pro on. past_due keeps access while Stripe retries a failed card.
const PRO_STATUSES = ['active', 'trialing', 'past_due'];

const isPro = (b) => !!(b && PRO_STATUSES.indexOf(b.status) !== -1);

function validateCheckout(body) {
  const interval = body && typeof body.interval === 'string' ? body.interval : '';
  return INTERVALS.indexOf(interval) !== -1 ? { ok: true, value: { interval: interval } } : { ok: false };
}

// The site address Stripe sends people back to. Only http(s) origins are accepted.
function siteUrl(configured, requestUrl) {
  const pick = (u) => { try { const x = new URL(u); return /^https?:$/.test(x.protocol) ? x.origin : ''; } catch (e) { return ''; } };
  return pick(configured || '') || pick(requestUrl || '');
}

const ms = (s) => (typeof s === 'number' && s > 0 ? s * 1000 : null);

// Turns a Stripe subscription into what we store at billing/{uid}.
function fromSubscription(sub) {
  const item = sub && sub.items && sub.items.data && sub.items.data[0];
  const price = item && item.price;
  const every = price && price.recurring && price.recurring.interval;
  const status = String((sub && sub.status) || 'canceled');
  return {
    plan: PRO_STATUSES.indexOf(status) !== -1 ? 'pro' : 'free',
    status: status,
    interval: every === 'year' ? 'annual' : every === 'month' ? 'monthly' : null,
    priceId: (price && price.id) || null,
    customerId: typeof sub.customer === 'string' ? sub.customer : (sub.customer && sub.customer.id) || null,
    subscriptionId: sub.id || null,
    // Newer Stripe API versions keep the period on the subscription item.
    currentPeriodEnd: ms(sub.current_period_end) || ms(item && item.current_period_end),
    cancelAtPeriodEnd: !!sub.cancel_at_period_end
  };
}

// Common sign-in check: a real company account (not a pre-assessment candidate's custom token).
async function companyUid(deps, token) {
  let claims;
  try { claims = await deps.verifyClaims(token); } catch (e) { return { error: e && e.code === 'not_configured' ? 503 : 401 }; }
  if (!claims || !claims.uid) return { error: 401 };
  const provider = claims.firebase && claims.firebase.sign_in_provider;
  if (provider === 'custom') return { error: 403 };
  return { uid: claims.uid, email: claims.email || '' };
}

// POST /api/billing-checkout { interval: 'monthly' | 'annual' } -> { url } of Stripe's payment page.
function makeCheckoutHandler(deps) {
  return async function handle(token, body, site) {
    const who = await companyUid(deps, token);
    if (who.error) return { status: who.error, body: { error: who.error === 503 ? 'not_configured' : who.error === 403 ? 'forbidden' : 'unauthorized' } };
    const v = validateCheckout(body);
    if (!v.ok) return { status: 400, body: { error: 'bad_request' } };
    const price = deps.prices && deps.prices[v.value.interval];
    if (!deps.configured || !price || !site) return { status: 503, body: { error: 'not_configured' } };
    let current = null;
    try { current = await deps.getBilling(who.uid); } catch (e) { return { status: 503, body: { error: 'unavailable' } }; }
    if (isPro(current)) return { status: 409, body: { error: 'already_pro' } };
    const params = {
      mode: 'subscription',
      line_items: [{ price: price, quantity: 1 }],
      client_reference_id: who.uid,
      metadata: { uid: who.uid },
      subscription_data: { metadata: { uid: who.uid } },
      allow_promotion_codes: true,
      success_url: site + '/company-home?billing=success',
      cancel_url: site + '/company-home?billing=cancel'
    };
    if (current && current.customerId) params.customer = current.customerId; // a returning customer keeps their history
    else if (who.email) params.customer_email = who.email;
    try {
      const session = await deps.createCheckout(params);
      return { status: 200, body: { url: session.url } };
    } catch (e) { return { status: 502, body: { error: 'stripe_unavailable' } }; }
  };
}

// POST /api/billing-portal -> { url } of Stripe's portal (cancel, change plan, update card, invoices).
function makePortalHandler(deps) {
  return async function handle(token, site) {
    const who = await companyUid(deps, token);
    if (who.error) return { status: who.error, body: { error: who.error === 503 ? 'not_configured' : who.error === 403 ? 'forbidden' : 'unauthorized' } };
    if (!deps.configured || !site) return { status: 503, body: { error: 'not_configured' } };
    let current = null;
    try { current = await deps.getBilling(who.uid); } catch (e) { return { status: 503, body: { error: 'unavailable' } }; }
    if (!current || !current.customerId) return { status: 404, body: { error: 'no_customer' } };
    try {
      const portal = await deps.createPortal({ customer: current.customerId, return_url: site + '/company-home?billing=portal' });
      return { status: 200, body: { url: portal.url } };
    } catch (e) { return { status: 502, body: { error: 'stripe_unavailable' } }; }
  };
}

// POST /api/stripe-webhook. Stripe signs every call; anything unsigned or forged is rejected.
// deps.saveBilling(uid, data) must ignore data older than what is stored (data.eventAt).
const SITE = 'https://aiinterviewchat.dev';
const SUPPORT = 'aiinterviewchat@gmail.com';
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const escHtml = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// The short "sorry to see you go" email. endsAt: ms when Pro stops (null if it already has). Sent as AI Interview Chat.
function cancellationMessage(name, endsAt, now) {
  const first = String(name || '').replace(/[\r\n]+/g, ' ').trim().split(/\s+/)[0].slice(0, 40);
  const hi = first ? 'Hi ' + first + ',' : 'Hi there,';
  const d = endsAt ? new Date(endsAt) : null;
  const date = d ? MONTHS[d.getUTCMonth()] + ' ' + d.getUTCDate() + ', ' + d.getUTCFullYear() : '';
  const ending = d && endsAt > (now || Date.now());
  const link = SITE + '/company-home#settings/billing';
  const lines = [
    "We're sorry to see you go.",
    ending ? 'Your Pro plan has been cancelled. You keep full Pro access until ' + date + ', and you will not be charged again.' : 'Your Pro plan has ended, and you will not be charged again.',
    'Here is what you will miss on the Free plan:'
  ];
  const bullets = ['Advanced AI feedback on every answer', 'Up to 100 participant interviews a month (Free has 3)', 'Unlimited interview templates, team members and advanced analytics'];
  const close = (ending ? 'Changed your mind, or was it a mistake? You can keep Pro any time before ' + date + ' from Billing & Plan, under Manage subscription. It takes one click and nothing changes.' : 'If you would like Pro back, it is one click from Billing & Plan, and your interviews and settings are all still there.') +
    ' And if something let you down, just reply and tell us. We read every message and want to make it right.';
  const cta = ending ? 'Keep my Pro plan' : 'Bring back Pro';
  return {
    subject: "We're sorry to see you go",
    text: hi + '\n\n' + lines.join('\n\n') + '\n' + bullets.map((b) => '- ' + b).join('\n') + '\n\n' + close + '\n\n' + cta + ': ' + link + '\n\nThe AI Interview Chat team',
    html: '<div style="font-family:Arial,Helvetica,sans-serif;color:#1D1F3A;max-width:540px;line-height:1.65"><p>' + escHtml(hi) + '</p>' +
      lines.map((l, i) => '<p' + (i === 0 ? ' style="font-size:18px"><strong' : '><span') + '>' + escHtml(l) + (i === 0 ? '</strong>' : '</span>') + '</p>').join('') +
      '<ul style="padding-left:20px;margin:0 0 14px">' + bullets.map((b) => '<li>' + escHtml(b) + '</li>').join('') + '</ul><p>' + escHtml(close) + '</p>' +
      '<p style="margin:22px 0"><a href="' + link + '" style="background:#4B3BD6;color:#FFFFFF;text-decoration:none;padding:11px 18px;border-radius:999px;font-weight:bold">' + cta + '</a></p>' +
      '<p>The AI Interview Chat team</p></div>'
  };
}

// Sends the cancellation email once per subscription, when someone cancels. Never throws: an email problem must not fail the webhook.
async function maybeCancellationEmail(deps, event, obj, data, uid) {
  try {
    if (!deps.sendEmail || !deps.claimCancelEmail || !deps.emailReady || !deps.emailReady() || !obj || !obj.id) return;
    const prev = (event.data && event.data.previous_attributes) || {};
    if (event.type === 'customer.subscription.updated' && obj.cancel_at_period_end === false && prev.cancel_at_period_end === true) { await deps.releaseCancelEmail(obj.id); return; }   // they resumed
    const scheduled = event.type === 'customer.subscription.updated' && obj.cancel_at_period_end === true && prev.cancel_at_period_end === false && PRO_STATUSES.indexOf(obj.status) !== -1;
    const ended = event.type === 'customer.subscription.deleted' && obj.status === 'canceled';
    if (!scheduled && !ended) return;
    if (!(await deps.claimCancelEmail(obj.id))) return;                  // already sent for this subscription
    const who = await deps.getUserInfo(uid);
    if (!who || !who.email) { await deps.releaseCancelEmail(obj.id); return; }
    const m = cancellationMessage(who.name, scheduled ? data.currentPeriodEnd : null, (event.created || 0) * 1000);
    const mail = { to: who.email, subject: m.subject, text: m.text, html: m.html, replyTo: SUPPORT };
    const ok = (await deps.sendEmail(mail)) || (await deps.sendEmail(mail));
    if (!ok) await deps.releaseCancelEmail(obj.id);
  } catch (e) { /* ignored on purpose */ }
}

function makeWebhookHandler(deps) {
  return async function handle(rawBody, signature) {
    if (!deps.configured) return { status: 503, body: { error: 'not_configured' } };
    let event;
    try { event = deps.constructEvent(rawBody, signature); } catch (e) { return { status: 400, body: { error: 'bad_signature' } }; }
    const obj = event && event.data && event.data.object;
    const eventAt = (event && event.created) || 0;
    try {
      if (event.type === 'checkout.session.completed') {
        const uid = obj.client_reference_id || (obj.metadata && obj.metadata.uid);
        if (uid && obj.mode === 'subscription' && obj.subscription) {
          const sub = await deps.retrieveSubscription(typeof obj.subscription === 'string' ? obj.subscription : obj.subscription.id);
          await deps.saveBilling(uid, Object.assign(fromSubscription(sub), { eventAt: eventAt }));
        }
      } else if (/^customer\.subscription\.(created|updated|deleted|paused|resumed)$/.test(event.type)) {
        const data = fromSubscription(obj);
        const uid = (obj.metadata && obj.metadata.uid) || (data.customerId ? await deps.findUidByCustomer(data.customerId) : null);
        if (uid) {
          await deps.saveBilling(uid, Object.assign(data, { eventAt: eventAt }));
          await maybeCancellationEmail(deps, event, obj, data, uid);
        }
      }
    } catch (e) { return { status: 500, body: { error: 'save_failed' } }; } // Stripe retries on errors
    return { status: 200, body: { received: true } };
  };
}

module.exports = { cancellationMessage, INTERVALS, PRO_STATUSES, isPro, validateCheckout, siteUrl, fromSubscription, makeCheckoutHandler, makePortalHandler, makeWebhookHandler };
