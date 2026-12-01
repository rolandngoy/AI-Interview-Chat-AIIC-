const assert = require('assert');
const L = require('../src/logo');

assert.strictEqual(L.validate(null).ok, false);
assert.strictEqual(L.validate({ name: '  ' }).ok, false);
assert.strictEqual(L.validate({ name: 'x'.repeat(200) }).value.name.length, 80);

assert.strictEqual(L.parseDomain('{"domain":"Microsoft.com"}'), 'microsoft.com');
assert.strictEqual(L.parseDomain('{"domain":"https://www.apple.com/store"}'), 'apple.com');
assert.strictEqual(L.parseDomain('```json\n{"domain":"nike.com"}\n```'), 'nike.com');
for (const bad of ['', 'localhost', '127.0.0.1', 'a b.com', '../x', 'javascript:alert(1)', 'no-tld']) assert.strictEqual(L.parseDomain(JSON.stringify({ domain: bad })), '', bad);
assert.strictEqual(L.parseDomain('not json'), '');
assert.ok(L.system().includes('untrusted') && L.user('Acme') === '<name>Acme</name>');

(async function () {
  const png = Buffer.alloc(500, 1);
  const img = (type, len) => ({ ok: true, type: type, bytes: Buffer.alloc(len, 1) });
  assert.ok((await L.findImage('a.com', async () => ({ ok: true, type: 'image/png', bytes: png }))).startsWith('data:image/png;base64,'));
  // first source fails, second works
  let calls = 0;
  assert.ok((await L.findImage('a.com', async () => { calls++; return calls === 1 ? { ok: false } : img('image/x-icon', 500); })).startsWith('data:image/x-icon'));
  assert.strictEqual(await L.findImage('a.com', async () => img('text/html', 500)), '');           // not an image
  assert.strictEqual(await L.findImage('a.com', async () => img('image/png', 90000)), '');         // too large
  assert.strictEqual(await L.findImage('a.com', async () => { throw new Error('x'); }), '');

  const deps = (over) => Object.assign({
    verifyToken: async (t) => (t === 'good' ? 'u1' : null),
    consumeUsage: async () => true,
    callModel: async () => ({ text: '{"domain":"microsoft.com"}' }),
    fetchImage: async () => ({ ok: true, type: 'image/png', bytes: png })
  }, over || {});
  const run = (d, token, body) => L.makeLogoHandler(d)(token, body, 10);
  assert.strictEqual((await run(deps(), 'bad', { name: 'Microsoft' })).status, 401);
  assert.strictEqual((await run(deps(), 'good', {})).status, 400);
  assert.strictEqual((await run(deps({ consumeUsage: async () => false }), 'good', { name: 'Microsoft' })).status, 429);
  const ok = await run(deps(), 'good', { name: 'Microsoft' });
  assert.ok(ok.status === 200 && ok.body.domain === 'microsoft.com' && ok.body.logo.startsWith('data:image/png'));
  assert.deepStrictEqual((await run(deps({ callModel: async () => ({ text: '{"domain":""}' }) }), 'good', { name: 'asdf' })).body, { domain: '', logo: '' });
  assert.strictEqual((await run(deps({ callModel: async () => { throw new Error('x'); } }), 'good', { name: 'Microsoft' })).status, 502);
  console.log('logo tests passed');
})();
