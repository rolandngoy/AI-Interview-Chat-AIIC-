const assert = require('assert');
const W = require('../src/welcome');

const p = W.welcomeMessage('practice', 'Sam <b>Lee</b> Jr'), c = W.welcomeMessage('company', 'Dana\r\nRoe');
assert.ok(p.text.includes('Hi Sam') && p.text.includes('/roles') && !/[\r\n]/.test(p.subject) && p.html.includes('Start practicing'));
assert.ok(c.text.includes('Hi Dana') && c.text.includes('/company-home') && c.subject.includes('companies') && c.html.includes('Open your dashboard'));
assert.ok(!W.welcomeMessage('practice', '<img onerror=x>').html.includes('<img'));
assert.ok(W.welcomeMessage('practice', '').text.startsWith('Hi there,'));

(async function () {
  const sent = [], marked = new Set();
  const NOW = 1_000_000_000_000;
  const base = () => ({
    verifyToken: async (t) => (t === 'new' ? { uid: 'u1', email: 'Sam@X.com', name: 'Sam Lee' } : t === 'cand' ? { uid: 'c1', candCode: 'a1', candEmail: 'x@y.com', firebase: { sign_in_provider: 'custom' } } : t === 'noemail' ? { uid: 'u2' } : null),
    consumeUsage: async () => true, now: () => NOW,
    createdAtMs: async () => NOW - 60 * 1000,
    markWelcomed: async (uid) => { if (marked.has(uid)) return false; marked.add(uid); return true; },
    emailReady: () => true,
    sendEmail: async (m) => { sent.push(m); return true; }
  });
  const run = (over, token, body) => W.makeWelcomeHandler(Object.assign(base(), over || {}))(token, body);

  let r = await run(null, 'new', { kind: 'company' });
  assert.deepStrictEqual([r.status, r.body.sent, sent.length, sent[0].to], [200, true, 1, 'sam@x.com']);
  assert.ok(sent[0].subject.includes('companies'));
  r = await run(null, 'new', { kind: 'company' });                                                          // a second call never sends again
  assert.deepStrictEqual([r.body.sent, sent.length], [false, 1]);
  assert.strictEqual((await run({ createdAtMs: async () => NOW - 3 * 3600 * 1000 }, 'new', { kind: 'practice' })).body.sent, false);   // an older account
  assert.strictEqual((await run(null, 'cand', { kind: 'practice' })).body.sent, false);                      // candidates get nothing
  assert.strictEqual((await run(null, 'noemail', { kind: 'practice' })).body.sent, false);
  assert.strictEqual((await run(null, 'new', { kind: 'other' })).status, 400);
  assert.strictEqual((await run(null, 'nope', { kind: 'practice' })).status, 401);
  assert.strictEqual((await run({ emailReady: () => false }, 'new', { kind: 'practice' })).status, 503);
  assert.strictEqual((await run({ consumeUsage: async () => false }, 'new', { kind: 'practice' })).status, 429);
  marked.clear(); let n = 0;
  assert.strictEqual((await run({ sendEmail: async () => ++n > 1 }, 'new', { kind: 'practice' })).body.sent, true);   // one retry
  console.log('welcome tests passed');
})();
