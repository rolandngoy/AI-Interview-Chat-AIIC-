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
  // Slack and webhooks are Pro only
  posts.length = 0;
  r = await run({ isPro: async () => false }, 'cand', { mode: 'completed', code: 'a1' });
  assert.deepStrictEqual([r.body.sent, posts.length], [false, 0]);                                       // a Free company: nothing is posted
  r = await run({ isPro: async () => true }, 'cand', { mode: 'completed', code: 'a1' });
  assert.deepStrictEqual([r.body.sent, posts.length], [true, 2]);
  assert.strictEqual((await run({ isPro: async () => false }, 'co', { mode: 'test', target: 'slack', url: 'https://hooks.slack.com/services/T000/B000/XXXXXXXX' })).status, 402);
  posts.length = 0;
  r = await run({ isPro: async () => false, emailReady: () => true, sendEmail: async () => true, getAssessment: async () => ({ ownerUid: 'owner1', ownerEmail: 'b@x.com', title: 'T', role: 'R' }) }, 'cand', { mode: 'completed', code: 'a1' });
  assert.deepStrictEqual([r.body.sent, posts.length], [true, 0]);                                        // the email to the company stays free
  // email
  assert.strictEqual(N.fromHeader('AI Interview Chat <notifications@aiinterviewchat.dev>', 'Acme Inc'), '"Acme Inc" <notifications@aiinterviewchat.dev>');
  assert.strictEqual(N.fromHeader('notifications@x.com', 'Acme'), '"Acme" <notifications@x.com>');
  assert.strictEqual(N.fromHeader('AI Interview Chat <n@x.com>', 'Evil\r\nBcc: a@b.com <x@y.com>"'), '"Evil Bcc a b.com x y.com" <n@x.com>');
  assert.strictEqual(N.fromHeader('AI Interview Chat <n@x.com>', ''), 'AI Interview Chat <n@x.com>');
  assert.ok(N.checkEmail('Boss@Acme.com') === 'boss@acme.com' && !N.checkEmail('a@b') && !N.checkEmail('a b@c.com') && !N.checkEmail('x@y.com,z@w.com') && !N.checkEmail('<a@b.com>'));
  const em = N.emailMessage({ name: 'Jordan <b>Miles</b>', email: 'j@x.com', title: 'Screening\r\nBcc: x@y.com', role: 'Nurse', grade: 'B', answered: 6, assessmentId: 'a1' });
  assert.ok(!/[\r\n]/.test(em.subject) && em.html.includes('&lt;b&gt;') && !em.html.includes('<b>Miles') && em.html.includes('/company-home#review/a1'));
  const mails = [];
  const mailDeps = { emailReady: () => true, sendEmail: async (m) => { mails.push(m); return true; } };
  const noHooks = { getCompany: async () => ({}), getAssessment: async () => ({ ownerUid: 'owner1', ownerEmail: 'Boss@Acme.com', title: 'Screening', role: 'Nurse', candidateNames: {} }) };
  r = await run(Object.assign({}, mailDeps, noHooks), 'cand', { mode: 'completed', code: 'a1' });
  assert.deepStrictEqual([r.body.sent, mails.length, mails[0].to], [true, 1, 'boss@acme.com']);       // defaults to the account email, even with no Slack or webhook
  mails.length = 0;
  await run(Object.assign({}, mailDeps, noHooks, { getCompany: async () => ({ integrations: { emailTo: 'hr@acme.com' } }) }), 'cand', { mode: 'completed', code: 'a1' });
  assert.strictEqual(mails[0].to, 'hr@acme.com');                                                        // the saved address wins
  mails.length = 0;
  r = await run(Object.assign({}, mailDeps, noHooks, { getCompany: async () => ({ integrations: { emailOff: true } }) }), 'cand', { mode: 'completed', code: 'a1' });
  assert.deepStrictEqual([r.body.sent, mails.length], [false, 0]);                                       // switched off
  r = await run(Object.assign({}, noHooks), 'cand', { mode: 'completed', code: 'a1' });
  assert.strictEqual(r.body.sent, false);                                                                // provider not set up
  let tries = 0;
  r = await run(Object.assign({}, noHooks, { emailReady: () => true, sendEmail: async () => (++tries > 1) }), 'cand', { mode: 'completed', code: 'a1' });
  assert.deepStrictEqual([r.body.sent, tries], [true, 2]);                                               // one retry
  assert.strictEqual((await run(Object.assign({}, mailDeps, noHooks, { markNotified: async () => false }), 'cand', { mode: 'completed', code: 'a1' })).body.sent, false);
  // email test goes only to the saved address
  mails.length = 0;
  r = await run(Object.assign({}, mailDeps, { getCompany: async () => ({ integrations: { emailTo: 'hr@acme.com' } }) }), 'co', { mode: 'test', target: 'email', to: 'victim@x.com' });
  assert.deepStrictEqual([r.status, mails.length, mails[0].to], [200, 1, 'hr@acme.com']);
  assert.strictEqual((await run(mailDeps, 'co', { mode: 'test', target: 'email' })).status, 400);        // nothing saved
  assert.strictEqual((await run({ emailReady: () => false }, 'co', { mode: 'test', target: 'email' })).status, 503);
  assert.strictEqual((await run(Object.assign({}, mailDeps, { consumeUsage: async () => false }), 'co', { mode: 'test', target: 'email' })).status, 429);
  console.log('notify tests passed');
})();
