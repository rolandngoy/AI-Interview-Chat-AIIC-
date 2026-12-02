const assert = require('assert');
const D = require('../src/decision');

const m = D.rejectionMessage({ name: 'Jordan <b>Miles</b>', role: 'Nurse\r\nBcc: x@y.com', company: 'Acme' });
assert.ok(!/[\r\n]/.test(m.subject) && m.subject.includes('Acme') && m.text.startsWith('Hi Jordan,'));
assert.ok(m.text.length > 1100 && /not a reflection of your worth/.test(m.text) && /sorry/.test(m.text) && /Warm regards,\nThe Acme hiring team/.test(m.text));   // long and kind
assert.ok(m.html.includes('&lt;') === false || !m.html.includes('<b>Miles'));
assert.ok(!D.rejectionMessage({ name: '<img onerror=x>', company: 'A' }).html.includes('<img'));

(async function () {
  const saved = {}, sent = [];
  const base = () => ({
    verifyToken: async (t) => (t === 'co' ? { uid: 'owner1', email: 'boss@acme.com' } : t === 'other' ? { uid: 'owner2' } : t === 'cand' ? { uid: 'c1', candCode: 'a1', candEmail: 'j@x.com' } : null),
    consumeUsage: async () => true, now: () => 1000,
    getAssessment: async () => ({ ownerUid: 'owner1', ownerEmail: 'boss@acme.com', role: 'Nurse', company: 'Acme', candidates: ['j@x.com'], candidateNames: { 'j@x.com': 'Jordan Miles' } }),
    getSession: async () => ({ complete: true, email: 'J@x.com', name: 'J', date: 42 }),
    getCompany: async () => ({ name: 'Acme Inc' }),
    getDecision: async (c, u) => saved[c + '__' + u] || null,
    saveDecision: async (c, u, d) => { saved[c + '__' + u] = d; },
    deleteDecision: async (c, u) => { delete saved[c + '__' + u]; },
    emailReady: () => true,
    sendEmail: async (mail) => { sent.push(mail); return true; }
  });
  const run = (over, token, body) => D.makeDecisionHandler(Object.assign(base(), over || {}))(token, body);
  const fail = { code: 'a1', uid: 'cu1', decision: 'fail' };

  let r = await run(null, 'co', fail);
  assert.deepStrictEqual([r.status, r.body.emailSent, sent.length, sent[0].to, sent[0].replyTo], [200, true, 1, 'j@x.com', 'boss@acme.com']);
  assert.strictEqual(sent[0].fromName, 'Acme');                                                         // shown as sent by the company
  assert.ok(!/AI Interview Chat/.test(sent[0].text + sent[0].html) && /sent by Acme\./.test(sent[0].text));
  assert.ok(sent[0].text.includes('Hi Jordan') && sent[0].text.includes('Nurse') && saved['a1__cu1'].emailedAt === 1000 && saved['a1__cu1'].decision === 'fail');
  r = await run(null, 'co', fail);                                                                      // failing again never emails twice
  assert.deepStrictEqual([r.body.emailSent, sent.length], [false, 1]);
  r = await run(null, 'co', { code: 'a1', uid: 'cu1', decision: 'pass' });                              // pass: recorded, no email
  assert.deepStrictEqual([r.status, r.body.decision, sent.length], [200, 'pass', 1]);
  r = await run(null, 'co', fail);                                                                      // pass then fail again: already emailed, so no second email
  assert.strictEqual(sent.length, 1);
  // pass never emails
  const s2 = [];
  r = await run({ getDecision: async () => null, sendEmail: async (x) => { s2.push(x); return true; } }, 'co', { code: 'a1', uid: 'cu9', decision: 'pass' });
  assert.deepStrictEqual([r.status, s2.length], [200, 0]);
  // a retake (different session date) can be emailed again
  Object.keys(saved).forEach((k) => delete saved[k]); sent.length = 0;
  await run(null, 'co', fail);
  await run({ getSession: async () => ({ complete: true, email: 'j@x.com', date: 99 }) }, 'co', fail);
  assert.strictEqual(sent.length, 2);
  // clearing a decision (when a participant is deleted): owner only, works even though the session is gone
  saved['a1__cuX'] = { decision: 'pass' };
  r = await run({ getSession: async () => null }, 'co', { code: 'a1', uid: 'cuX', decision: 'clear' });
  assert.deepStrictEqual([r.status, r.body.cleared, 'a1__cuX' in saved], [200, true, false]);
  assert.strictEqual((await run(null, 'other', { code: 'a1', uid: 'cuX', decision: 'clear' })).status, 403);
  assert.strictEqual((await run(null, 'cand', { code: 'a1', uid: 'cuX', decision: 'clear' })).status, 403);
  // access and input checks
  assert.strictEqual((await run(null, 'other', fail)).status, 403);                                     // not the owner
  assert.strictEqual((await run(null, 'cand', fail)).status, 403);
  assert.strictEqual((await run(null, 'nope', fail)).status, 401);
  assert.strictEqual((await run(null, 'co', { code: 'a1', uid: 'cu1', decision: 'maybe' })).status, 400);
  assert.strictEqual((await run(null, 'co', { code: 'a/1', uid: 'cu1', decision: 'fail' })).status, 400);
  assert.strictEqual((await run({ getSession: async () => ({ complete: false, email: 'j@x.com' }) }, 'co', fail)).status, 409);
  assert.strictEqual((await run({ getSession: async () => ({ complete: true, email: 'stranger@x.com' }) }, 'co', fail)).status, 403);
  assert.strictEqual((await run({ consumeUsage: async () => false }, 'co', fail)).status, 429);
  // email not set up / failing: the decision is still saved, and it can be retried
  Object.keys(saved).forEach((k) => delete saved[k]);
  r = await run({ emailReady: () => false }, 'co', fail);
  assert.deepStrictEqual([r.status, r.body.emailError, saved['a1__cu1'].decision, saved['a1__cu1'].emailedAt], [200, 'not_configured', 'fail', 0]);
  r = await run({ sendEmail: async () => false }, 'co', fail);
  assert.deepStrictEqual([r.body.emailError, r.body.emailed], ['failed', false]);
  console.log('decision tests passed');
})();
