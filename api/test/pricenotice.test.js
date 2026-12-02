const assert = require('assert');
const P = require('../src/pricenotice');

const NOW = Date.parse('2026-12-02T00:00:00Z');
const ok = { mode: 'send', oldMonthly: 20, newMonthly: 25, oldAnnual: 192, newAnnual: 240, effective: '2027-01-15' };
const bad = (over) => P.validateNotice(Object.assign({}, ok, over), NOW);

assert.deepStrictEqual(P.validateNotice(ok, NOW).value, { mode: 'send', oldMonthly: 20, newMonthly: 25, oldAnnual: 192, newAnnual: 240, effective: '2027-01-15' });
assert.strictEqual(bad({ newMonthly: 20 }).error, 'not_an_increase');                       // prices only go up here
assert.strictEqual(bad({ newMonthly: 15 }).error, 'not_an_increase');
assert.strictEqual(bad({ newMonthly: 'abc' }).error, 'bad_monthly');
assert.strictEqual(bad({ newAnnual: 100 }).error, 'not_an_increase');
assert.strictEqual(bad({ newAnnual: '' }).error, 'bad_annual');                             // an annual price needs both numbers
assert.strictEqual(bad({ effective: '2026-12-01' }).error, 'date_in_past');
assert.strictEqual(bad({ effective: '2027-13-40' }).error, 'bad_date');
assert.strictEqual(bad({ mode: 'x' }).error, 'bad_mode');
assert.strictEqual(P.validateNotice(Object.assign({}, ok, { oldAnnual: '', newAnnual: '' }), NOW).value.newAnnual, null);   // annual is optional

const m = P.priceMessage('monthly', ok.mode && P.validateNotice(ok, NOW).value), a = P.priceMessage('annual', P.validateNotice(ok, NOW).value);
assert.ok(m.subject.includes('January 15, 2027') && m.text.includes('from $20 to $25 per month') && m.text.includes('cancel') && m.html.includes('$20 &rarr; $25'));
assert.ok(a.text.includes('from $192 to $240 per year'));
assert.strictEqual(P.priceMessage('annual', P.validateNotice(Object.assign({}, ok, { oldAnnual: '', newAnnual: '' }), NOW).value), null);

(async function () {
  const claimed = new Set(), batches = [];
  const base = () => ({
    now: () => NOW, emailReady: () => true,
    verifyTokenClaims: async (t) => (t === 'admin' ? { uid: 'a1', email: 'Boss@Site.com', email_verified: true } : t === 'unverified' ? { uid: 'a1', email: 'boss@site.com', email_verified: false } : t === 'user' ? { uid: 'u9', email: 'x@y.com', email_verified: true } : null),
    listSubscribers: async () => [{ uid: 'u1', interval: 'monthly', status: 'active' }, { uid: 'u2', interval: 'annual', status: 'trialing' }, { uid: 'u3', interval: 'monthly', status: 'canceled' }, { uid: 'u4', interval: 'monthly', status: 'past_due' }, { uid: 'u5', interval: 'monthly', status: 'active' }],
    emailsFor: async () => ({ u1: 'one@x.com', u2: 'two@x.com', u3: 'three@x.com', u4: 'four@x.com' }),    // u5 has no email
    claimSent: async (id, uid) => { const k = id + uid; if (claimed.has(k)) return false; claimed.add(k); return true; },
    releaseSent: async (id, uid) => { claimed.delete(id + uid); },
    sendBatch: async (mails) => { batches.push(mails); return true; }
  });
  const run = (over, token, body) => P.makePriceNoticeHandler(Object.assign(base(), over || {}))(token, body, ['boss@site.com']);

  // only the verified admin
  assert.strictEqual((await run(null, 'user', ok)).status, 403);
  assert.strictEqual((await run(null, 'unverified', ok)).status, 403);
  assert.strictEqual((await run(null, '', ok)).status, 401);
  assert.strictEqual((await run(null, 'admin', Object.assign({}, ok, { newMonthly: 5 }))).status, 400);
  assert.strictEqual((await run({ emailReady: () => false }, 'admin', ok)).status, 503);
  // preview goes only to the admin
  let r = await run(null, 'admin', Object.assign({}, ok, { mode: 'preview' }));
  assert.deepStrictEqual([r.status, r.body.preview, batches[0].map((x) => x.to).join()], [200, 2, 'boss@site.com,boss@site.com']);
  assert.strictEqual(claimed.size, 0);
  // send: active, trialing and past_due subscribers get it; canceled ones do not
  batches.length = 0;
  r = await run(null, 'admin', ok);
  assert.deepStrictEqual([r.status, r.body.subscribers, r.body.sent, r.body.noEmail, r.body.alreadySent], [200, 4, 3, 1, 0]);
  const got = batches[0].map((x) => x.to).sort();
  assert.deepStrictEqual(got, ['four@x.com', 'one@x.com', 'two@x.com']);
  assert.ok(batches[0].find((x) => x.to === 'two@x.com').text.includes('per year') && batches[0].find((x) => x.to === 'one@x.com').replyTo === 'boss@site.com');
  // sending the same announcement again reaches nobody twice
  batches.length = 0;
  r = await run(null, 'admin', ok);
  assert.deepStrictEqual([r.body.sent, r.body.alreadySent, batches.length], [0, 3, 0]);
  // a failed send is released so it can be retried
  claimed.clear(); batches.length = 0;
  r = await run({ sendBatch: async () => false }, 'admin', ok);
  assert.deepStrictEqual([r.body.failed, r.body.sent, claimed.size], [3, 0, 0]);
  r = await run(null, 'admin', ok);
  assert.strictEqual(r.body.sent, 3);
  // no annual price given: annual subscribers are skipped and counted
  claimed.clear(); batches.length = 0;
  r = await run(null, 'admin', Object.assign({}, ok, { oldAnnual: '', newAnnual: '' }));
  assert.deepStrictEqual([r.body.sent, r.body.noPrice], [2, 1]);
  console.log('price notice tests passed');
})();
