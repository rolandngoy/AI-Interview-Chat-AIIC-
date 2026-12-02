const assert = require('assert');
const B = require('../src/billing');

assert.deepStrictEqual(B.validateCheckout({ interval: 'monthly' }).value, { interval: 'monthly' });
assert.ok(B.validateCheckout({ interval: 'annual' }).ok);
for (const bad of [null, {}, { interval: 'weekly' }, { interval: 1 }]) assert.strictEqual(B.validateCheckout(bad).ok, false);

assert.strictEqual(B.siteUrl('https://aiinterviewchat.net/', 'https://x.azurestaticapps.net/api/a'), 'https://aiinterviewchat.net');
assert.strictEqual(B.siteUrl('', 'https://x.azurestaticapps.net/api/a'), 'https://x.azurestaticapps.net');
assert.strictEqual(B.siteUrl('javascript:alert(1)', 'not a url'), '');

const sub = (over) => Object.assign({
  id: 'sub_1', status: 'active', customer: 'cus_1', cancel_at_period_end: false,
  items: { data: [{ current_period_end: 1800000000, price: { id: 'price_m', recurring: { interval: 'month' } } }] },
  metadata: { uid: 'u1' }
}, over || {});
assert.deepStrictEqual(B.fromSubscription(sub()), { plan: 'pro', status: 'active', interval: 'monthly', priceId: 'price_m', customerId: 'cus_1', subscriptionId: 'sub_1', currentPeriodEnd: 1800000000000, cancelAtPeriodEnd: false });
assert.strictEqual(B.fromSubscription(sub({ status: 'canceled' })).plan, 'free');
assert.strictEqual(B.fromSubscription(sub({ status: 'past_due' })).plan, 'pro');
assert.strictEqual(B.fromSubscription(sub({ current_period_end: 1700000000 })).currentPeriodEnd, 1700000000000); // older API versions
assert.strictEqual(B.fromSubscription(sub({ items: { data: [{ price: { id: 'p', recurring: { interval: 'year' } } }] } })).interval, 'annual');
assert.strictEqual(B.fromSubscription(sub({ customer: { id: 'cus_9' } })).customerId, 'cus_9');

(async function () {
  const claims = { good: { uid: 'u1', email: 'hr@acme.com', firebase: { sign_in_provider: 'google.com' } }, cand: { uid: 'c1', firebase: { sign_in_provider: 'custom' } } };
  let made = null, saved = [];
  const deps = (over) => Object.assign({
    configured: true,
    prices: { monthly: 'price_m', annual: 'price_y' },
    verifyClaims: async (t) => { if (!claims[t]) throw new Error('bad'); return claims[t]; },
    getBilling: async () => null,
    createCheckout: async (p) => { made = p; return { url: 'https://checkout.stripe.com/c/1' }; },
    createPortal: async (p) => { made = p; return { url: 'https://billing.stripe.com/p/1' }; },
    retrieveSubscription: async () => sub(),
    findUidByCustomer: async (c) => (c === 'cus_1' ? 'u1' : null),
    saveBilling: async (uid, d) => { saved.push([uid, d]); },
    constructEvent: (raw, sig) => { if (sig !== 'ok') throw new Error('bad sig'); return JSON.parse(raw); }
  }, over || {});
  const SITE = 'https://aiinterviewchat.net';

  // checkout
  const co = (d, t, body) => B.makeCheckoutHandler(d)(t, body, SITE);
  assert.strictEqual((await co(deps(), 'nope', { interval: 'monthly' })).status, 401);
  assert.strictEqual((await co(deps(), 'cand', { interval: 'monthly' })).status, 403);
  assert.strictEqual((await co(deps(), 'good', { interval: 'x' })).status, 400);
  assert.strictEqual((await co(deps({ configured: false }), 'good', { interval: 'monthly' })).status, 503);
  assert.strictEqual((await co(deps({ prices: {} }), 'good', { interval: 'annual' })).status, 503);
  assert.strictEqual((await co(deps({ getBilling: async () => ({ status: 'active' }) }), 'good', { interval: 'monthly' })).status, 409);
  const ok = await co(deps(), 'good', { interval: 'annual' });
  assert.strictEqual(ok.status, 200);
  assert.strictEqual(ok.body.url, 'https://checkout.stripe.com/c/1');
  assert.strictEqual(made.line_items[0].price, 'price_y');
  assert.strictEqual(made.client_reference_id, 'u1');
  assert.strictEqual(made.subscription_data.metadata.uid, 'u1');
  assert.strictEqual(made.customer_email, 'hr@acme.com');
  assert.strictEqual(made.success_url, SITE + '/company-home?billing=success');
  await co(deps({ getBilling: async () => ({ status: 'canceled', customerId: 'cus_1' }) }), 'good', { interval: 'monthly' });
  assert.ok(made.customer === 'cus_1' && !made.customer_email); // returning customer
  assert.strictEqual((await co(deps({ createCheckout: async () => { throw new Error('x'); } }), 'good', { interval: 'monthly' })).status, 502);

  // portal
  const po = (d, t) => B.makePortalHandler(d)(t, SITE);
  assert.strictEqual((await po(deps(), 'nope')).status, 401);
  assert.strictEqual((await po(deps(), 'good')).status, 404);
  const p = await po(deps({ getBilling: async () => ({ customerId: 'cus_1' }) }), 'good');
  assert.ok(p.status === 200 && p.body.url.startsWith('https://billing.stripe.com') && made.customer === 'cus_1');

  // webhook
  const wh = (d, ev, sig) => B.makeWebhookHandler(d)(JSON.stringify(ev), sig || 'ok');
  assert.strictEqual((await wh(deps(), { type: 'x' }, 'forged')).status, 400);
  assert.strictEqual((await wh(deps({ configured: false }), { type: 'x' })).status, 503);
  saved = [];
  await wh(deps(), { type: 'checkout.session.completed', created: 10, data: { object: { mode: 'subscription', client_reference_id: 'u1', subscription: 'sub_1' } } });
  assert.strictEqual(saved.length, 1);
  assert.strictEqual(saved[0][0], 'u1');
  assert.strictEqual(saved[0][1].plan, 'pro');
  assert.strictEqual(saved[0][1].eventAt, 10);
  saved = [];
  await wh(deps(), { type: 'customer.subscription.deleted', created: 20, data: { object: sub({ status: 'canceled', metadata: {} }) } });
  assert.ok(saved.length === 1 && saved[0][0] === 'u1' && saved[0][1].plan === 'free'); // found by customer id
  saved = [];
  await wh(deps(), { type: 'customer.subscription.updated', created: 30, data: { object: sub({ cancel_at_period_end: true }) } });
  assert.ok(saved[0][1].cancelAtPeriodEnd === true && saved[0][1].plan === 'pro');
  saved = [];
  const ignored = await wh(deps(), { type: 'invoice.paid', created: 40, data: { object: {} } });
  assert.ok(ignored.status === 200 && saved.length === 0);
  assert.strictEqual((await wh(deps({ saveBilling: async () => { throw new Error('db'); } }), { type: 'customer.subscription.updated', created: 1, data: { object: sub() } })).status, 500);
  // "sorry to see you go" email
  const msg = B.cancellationMessage('Sam <b>Lee</b>', Date.UTC(2027, 0, 15), Date.UTC(2026, 11, 2));
  assert.ok(msg.subject.startsWith("We're sorry to see you go") && msg.text.includes('Hi Sam') && msg.text.includes('until January 15, 2027') && msg.text.includes('Keep my Pro plan') && !msg.html.includes('<b>Lee'));
  assert.ok(msg.text.length < 1300);                                                                      // short
  assert.ok(B.cancellationMessage('', null, 0).text.includes('Your Pro plan has ended') && B.cancellationMessage('', null, 0).text.startsWith('Hi there,'));
  const mails = [], claimed = new Set();
  const mailDeps = (o) => deps(Object.assign({ emailReady: () => true, sendEmail: async (m) => { mails.push(m); return true; }, claimCancelEmail: async (id) => !claimed.has(id) && !!claimed.add(id), releaseCancelEmail: async (id) => { claimed.delete(id); }, getUserInfo: async () => ({ email: 'sam@x.com', name: 'Sam Lee' }) }, o || {}));
  const cancelEv = (extra) => Object.assign({ type: 'customer.subscription.updated', created: 50, data: { object: sub({ cancel_at_period_end: true }), previous_attributes: { cancel_at_period_end: false } } }, extra || {});
  await wh(mailDeps(), cancelEv());
  assert.deepStrictEqual([mails.length, mails[0].to, mails[0].replyTo], [1, 'sam@x.com', 'aiinterviewchat@gmail.com']);
  await wh(mailDeps(), cancelEv());                                                                       // the same cancellation never emails twice
  await wh(mailDeps(), { type: 'customer.subscription.deleted', created: 60, data: { object: sub({ status: 'canceled', metadata: {} }) } });   // and the later end-of-period event does not repeat it
  assert.strictEqual(mails.length, 1);
  await wh(mailDeps(), { type: 'customer.subscription.updated', created: 55, data: { object: sub({ cancel_at_period_end: false }), previous_attributes: { cancel_at_period_end: true } } });   // resumed
  await wh(mailDeps(), cancelEv());                                                                       // cancels again later: a new email
  assert.strictEqual(mails.length, 2);
  claimed.clear(); mails.length = 0;
  await wh(mailDeps(), { type: 'customer.subscription.deleted', created: 70, data: { object: sub({ status: 'canceled', metadata: {} }) } });   // cancelled straight away
  assert.ok(mails.length === 1 && mails[0].text.includes('has ended'));
  claimed.clear(); mails.length = 0;
  await wh(mailDeps(), { type: 'customer.subscription.deleted', created: 71, data: { object: sub({ status: 'incomplete_expired', metadata: {} }) } });  // an abandoned checkout is not a cancellation
  await wh(mailDeps(), { type: 'customer.subscription.updated', created: 72, data: { object: sub(), previous_attributes: { status: 'trialing' } } });   // ordinary updates send nothing
  assert.strictEqual(mails.length, 0);
  // email trouble never fails the webhook
  assert.strictEqual((await wh(mailDeps({ sendEmail: async () => { throw new Error('mail'); } }), cancelEv())).status, 200);
  assert.strictEqual((await wh(mailDeps({ emailReady: () => false }), cancelEv({ created: 80 }))).status, 200);
  console.log('billing tests passed');
})().catch((e) => { console.error(e); process.exit(1); });
