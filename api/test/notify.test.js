const assert = require('assert');
const N = require('../src/notify');

// URL checks
assert.ok(N.checkUrl('https://hooks.slack.com/services/T000/B000/XXXXXXXX', 'slack'));
assert.strictEqual(N.checkUrl('https://evil.com/services/T000/B000/XXXXXXXX', 'slack'), '');
assert.strictEqual(N.checkUrl('http://hooks.slack.com/services/T000/B000/XXXXXXXX', 'slack'), '');
assert.ok(N.checkUrl('https://hooks.zapier.com/hooks/catch/1/abc/', 'webhook'));
for (const bad of ['http://example.com/x', 'https://localhost/x', 'https://127.0.0.1/x', 'https://10.0.0.5/x', 'https://x.internal/x', 'https://example.com:8443/x', 'https://u:p@example.com/x', 'ftp://example.com', 'nonsense', 'https://[::1]/x']) assert.strictEqual(N.checkUrl(bad, 'webhook'), '', bad);
for (const ip of ['127.0.0.1', '10.1.2.3', '172.16.0.1', '192.168.1.1', '169.254.169.254', '100.64.0.1', '::1', 'fd00::1', '::ffff:10.0.0.1', '0.0.0.0']) assert.ok(N.isPrivateIp(ip), ip);
for (const ip of ['8.8.8.8', '172.32.0.1', '2606:4700::1111']) assert.ok(!N.isPrivateIp(ip), ip);

// validation
assert.strictEqual(N.validate(null), null);
assert.strictEqual(N.validate({ mode: 'test', target: 'slack', url: 'https://x.com' }), null);
assert.strictEqual(N.validate({ mode: 'completed' }), null);
assert.deepStrictEqual(N.validate({ mode: 'completed', code: 'abc' }), { mode: 'completed', code: 'abc' });

// messages
const info = { name: 'Jordan Miles', title: 'Screening', role: 'Nurse', grade: 'B', answered: 6, assessmentId: 'a1', email: 'j@x.com', ats: 'Greenhouse' };
assert.ok(N.slackMessage(info).text.includes('*Jordan Miles*') && N.slackMessage(info).text.includes('grade *B*'));
assert.strictEqual(N.webhookPayload(info).candidate.email, 'j@x.com');
assert.strictEqual(N.webhookPayload({ test: true }).event, 'test');

(async function () {
  const posts = [];
  const base = () => ({
    verifyToken: async (t) => (t === 'cand' ? { uid: 'cand_1', candCode: 'a1', candEmail: 'J@X.com' } : t === 'co' ? { uid: 'owner1' } : null),
    consumeUsage: async () => true,
    getAssessment: async () => ({ ownerUid: 'owner1', title: 'Screening', role: 'Nurse', company: 'Acme', candidateNames: { 'j@x.com': 'Jordan Miles' } }),
    getSession: async () => ({ complete: true, grade: 'B', results: [1, 2, 3], date: 5 }),
    markNotified: async () => true,
    getCompany: async () => ({ integrations: { slackWebhook: 'https://hooks.slack.com/services/T000/B000/XXXXXXXX', webhookUrl: 'https://hooks.zapier.com/hooks/catch/1/abc/', ats: 'Lever' } }),
    post: async (url, kind, json) => { posts.push([kind, json]); return true; }
  });
  const run = (over, token, body) => N.makeNotifyHandler(Object.assign(base(), over || {}))(token, body);

  let r = await run(null, 'cand', { mode: 'completed', code: 'a1' });
  assert.deepStrictEqual([r.status, r.body.sent, posts.length], [200, true, 2]);
  assert.ok(posts.find((p) => p[0] === 'slack')[1].text.includes('Jordan Miles'));
  assert.strictEqual(posts.find((p) => p[0] === 'webhook')[1].ats, 'Lever');
  // not the candidate's own assessment / not a candidate / bad token
  assert.strictEqual((await run(null, 'cand', { mode: 'completed', code: 'other' })).status, 403);
  assert.strictEqual((await run(null, 'co', { mode: 'completed', code: 'a1' })).status, 403);
  assert.strictEqual((await run(null, 'nope', { mode: 'completed', code: 'a1' })).status, 401);
  // not finished, already sent, nothing configured
  posts.length = 0;
  assert.strictEqual((await run({ getSession: async () => ({ complete: false }) }, 'cand', { mode: 'completed', code: 'a1' })).body.sent, false);
  assert.strictEqual((await run({ markNotified: async () => false }, 'cand', { mode: 'completed', code: 'a1' })).body.sent, false);
  assert.strictEqual((await run({ getCompany: async () => ({}) }, 'cand', { mode: 'completed', code: 'a1' })).body.sent, false);
  assert.strictEqual(posts.length, 0);
  // a bad stored URL is never used
  assert.strictEqual((await run({ getCompany: async () => ({ integrations: { webhookUrl: 'https://127.0.0.1/x' } }) }, 'cand', { mode: 'completed', code: 'a1' })).body.sent, false);
  // test message
  r = await run(null, 'co', { mode: 'test', target: 'slack', url: 'https://hooks.slack.com/services/T000/B000/XXXXXXXX' });
  assert.deepStrictEqual([r.status, r.body.ok], [200, true]);
  assert.strictEqual((await run({ post: async () => false }, 'co', { mode: 'test', target: 'webhook', url: 'https://hooks.zapier.com/x' })).status, 502);
  assert.strictEqual((await run({ consumeUsage: async () => false }, 'co', { mode: 'test', target: 'webhook', url: 'https://hooks.zapier.com/x' })).status, 429);
  assert.strictEqual((await run(null, 'co', { mode: 'test', target: 'webhook', url: 'http://10.0.0.1/x' })).status, 400);
  console.log('notify tests passed');
})();
