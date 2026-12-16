const assert = require('assert');
const S = require('../src/sitefeedback');

assert.ok(!S.validate(null).ok && !S.validate({}).ok && !S.validate({ message: 'hi' }).ok);
assert.ok(S.validate({ message: 'x', website: 'spam.com' }).spam);
const v = S.validate({ message: '  Love it!\r\nMore roles please  ', page: '/roles\n', email: 'A@B.com', lang: 'fr' });
assert.ok(v.ok && v.value.message === 'Love it!\nMore roles please' && v.value.page === '/roles' && v.value.email === 'a@b.com');
assert.strictEqual(S.validate({ message: 'x'.repeat(5000) }).value.message.length, S.MAX);
assert.strictEqual(S.validate({ message: 'hello there', email: 'nope' }).value.email, '');

const m = S.buildMail({ message: '<b>Hi</b> there', page: '/', email: '', lang: 'en' }, { uid: 'u', email: 'me@x.com', name: 'Me' }, 'aiinterviewchat@gmail.com');
assert.strictEqual(m.to, 'aiinterviewchat@gmail.com');
assert.strictEqual(m.replyTo, 'me@x.com');
assert.ok(m.html.includes('&lt;b&gt;') && !m.html.includes('<b>Hi'));
assert.ok(!S.buildMail({ message: 'abc', page: '', email: '' }, {}, 'a@b.co').replyTo);

(async function () {
  const sent = [];
  const mk = (o) => S.makeHandler(Object.assign({ verifyToken: async () => ({ uid: 'u1', email: 'u@x.com' }), consumeUsage: async () => true, allowAnon: () => true, emailReady: () => true, sendEmail: async (x) => { sent.push(x); return true; }, to: S.TO }, o || {}));
  assert.strictEqual((await mk()('', { message: '' }, 'ip')).status, 400);
  assert.deepStrictEqual((await mk()('t', { message: 'Great site', page: '/' }, 'ip')).body, { sent: true });
  assert.strictEqual(sent[0].to, 'aiinterviewchat@gmail.com');
  assert.strictEqual(sent[0].replyTo, 'u@x.com');
  assert.strictEqual((await mk({ consumeUsage: async () => false })('t', { message: 'Great site' }, 'ip')).status, 429);   // signed in: daily cap
  assert.strictEqual((await mk({ allowAnon: () => false })('', { message: 'Great site' }, 'ip')).status, 429);           // anonymous: per-address cap
  assert.strictEqual((await mk({ verifyToken: async () => { throw new Error('bad'); } })('bad', { message: 'Great site' }, 'ip')).status, 200); // bad token = anonymous
  assert.strictEqual((await mk({ emailReady: () => false })('', { message: 'Great site' }, 'ip')).status, 503);
  assert.strictEqual((await mk({ sendEmail: async () => false })('', { message: 'Great site' }, 'ip')).status, 502);
  const n = sent.length;
  assert.deepStrictEqual((await mk()('', { message: 'buy now', website: 'x.com' }, 'ip')).body, { sent: true });
  assert.strictEqual(sent.length, n);                                                                                    // bots get a fake success, nothing is sent
  console.log('site feedback tests passed');
})();
