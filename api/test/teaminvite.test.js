const assert = require('assert');
const T = require('../src/teaminvite');

const m = T.inviteMessage({ name: 'Sam <b>Lee</b>', role: 'recruiter', company: 'Acme\r\nBcc: x@y.com' });
assert.ok(!/[\r\n]/.test(m.subject) && m.subject.includes('Recruiter') && m.text.includes('Your role: Recruiter') && m.text.includes('Create and manage interviews'));
assert.ok(m.html.includes('&lt;b&gt;') && !m.html.includes('<b>Lee') && m.html.includes('/company'));
assert.ok(T.inviteMessage({ name: '', role: 'bogus', company: '' }).text.includes('Viewer'));        // unknown role falls back to the lowest access

(async function () {
  const sent = [];
  const base = () => ({
    verifyToken: async (t) => (t === 'co' ? { uid: 'u1', email: 'Boss@Acme.com' } : t === 'cand' ? { uid: 'c1', candCode: 'a1', candEmail: 'x@y.com' } : null),
    consumeUsage: async () => true,
    getCompany: async () => ({ name: 'Acme', team: [{ name: 'Sam Lee', email: 'sam@acme.com', role: 'interviewer' }] }),
    emailReady: () => true,
    sendEmail: async (mail) => { sent.push(mail); return true; }
  });
  const run = (over, token, body) => T.makeTeamInviteHandler(Object.assign(base(), over || {}))(token, body);

  let r = await run(null, 'co', { email: 'Sam@Acme.com' });
  assert.deepStrictEqual([r.status, sent.length, sent[0].to, sent[0].replyTo], [200, 1, 'sam@acme.com', 'boss@acme.com']);
  assert.ok(sent[0].subject.includes('Interviewer') && sent[0].text.includes('Hi Sam Lee'));
  assert.strictEqual((await run({ isPro: async () => false }, 'co', { email: 'sam@acme.com' })).status, 402);   // team members are Pro
  assert.strictEqual((await run({ isPro: async () => true }, 'co', { email: 'sam@acme.com' })).status, 200);
  assert.strictEqual((await run(null, 'co', { email: 'stranger@x.com' })).status, 404);               // not on the saved team
  assert.strictEqual((await run(null, 'co', { email: 'not-an-email' })).status, 400);
  assert.strictEqual((await run(null, 'nope', { email: 'sam@acme.com' })).status, 401);
  assert.strictEqual((await run(null, 'cand', { email: 'sam@acme.com' })).status, 403);               // a candidate cannot send invites
  assert.strictEqual((await run({ emailReady: () => false }, 'co', { email: 'sam@acme.com' })).status, 503);
  assert.strictEqual((await run({ consumeUsage: async () => false }, 'co', { email: 'sam@acme.com' })).status, 429);
  assert.strictEqual((await run({ getCompany: async () => null }, 'co', { email: 'sam@acme.com' })).status, 404);
  let n = 0;
  assert.strictEqual((await run({ sendEmail: async () => ++n > 1 }, 'co', { email: 'sam@acme.com' })).status, 200);   // one retry
  assert.strictEqual((await run({ sendEmail: async () => false }, 'co', { email: 'sam@acme.com' })).status, 502);
  console.log('team invite tests passed');
})();
