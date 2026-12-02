const assert = require('assert');
const G = require('../src/gradesession');

(async function () {
  const saved = [];
  const session = () => ({ complete: true, role: 'Nurse', date: 5, grade: 'F', overall: null, results: [
    { q: 'Tell me about yourself', a: 'I am a nurse with five years in the ER and I reduced wait times by 20%.', s: { overall: 20 } },
    { q: 'Follow-up: What did you learn?', a: 'To communicate clearly under pressure.', s: { overall: 10 } },
    { q: 'Describe a conflict', a: '', s: { overall: 0 } },
    { q: 'Handle stress', a: 'I take a breath and prioritise.', s: { overall: 30 }, grade: 'B', feedback: 'Good.' }
  ] });
  const model = (calls) => async (system, user, schema) => {
    calls.push(user);
    if (schema.required && schema.required[0] === 'answers') {
      const ids = [...user.matchAll(/<item id="(\d+)"/g)].map((m) => Number(m[1]));
      return { text: JSON.stringify({ answers: ids.map((id) => ({ id: id, grade: id === 0 ? 'A' : 'C', feedback: 'Feedback ' + id, improve: 'Improve ' + id, better: 'Better ' + id })) }) };
    }
    return { text: JSON.stringify({ summary: 'A solid candidate.', strengths: ['Clear'], focus: ['More detail'] }) };
  };
  const base = (calls) => ({
    verifyTokenClaims: async (t) => (t === 'co' ? { uid: 'owner1' } : t === 'other' ? { uid: 'owner2' } : t === 'cand' ? { uid: 'c1', candCode: 'a1', candEmail: 'j@x.com' } : null),
    consumeUsage: async () => true,
    getAssessment: async () => ({ ownerUid: 'owner1', role: 'Nurse' }),
    getSession: async () => session(),
    saveGraded: async (c, u, p) => { saved.push([c, u, p]); },
    callModel: model(calls || []), now: () => 99
  });
  const run = (over, token, body, calls) => G.makeGradeSessionHandler(Object.assign(base(calls), over || {}))(token, body, 100);
  const req = { code: 'a1', uid: 'cu1' };

  const calls = [];
  let r = await run(null, 'co', req, calls);
  assert.deepStrictEqual([r.status, r.body.graded, r.body.remaining], [200, 3, 0]);                       // two AI-graded, one empty answer = F
  const p = saved[0][2];
  assert.deepStrictEqual(p.results.map((x) => x.grade), ['A', 'C', 'F', 'B']);                            // the already graded one is left alone
  assert.ok(p.results[0].feedback === 'Feedback 0' && p.results[2].feedback === 'No answer was given.' && p.results[3].feedback === 'Good.');
  assert.strictEqual(p.overall.summary, 'A solid candidate.');
  assert.strictEqual(p.grade, 'C');                                                                       // (4+2+0+3)/4 = 2.25
  assert.ok(calls.length === 2 && calls[0].includes('Follow-up') === false && /follow-up="yes"/.test(calls[0]));
  // nothing left to grade: nothing is called
  saved.length = 0;
  r = await run({ getSession: async () => Object.assign(session(), { overall: { summary: 'x' }, results: session().results.map((x) => Object.assign({}, x, { grade: 'B', feedback: 'ok' })) }) }, 'co', req);
  assert.deepStrictEqual([r.status, r.body.graded, saved.length], [200, 0, 0]);
  // AI down: nothing is saved and the caller is told
  const noEmpty = () => Object.assign(session(), { results: session().results.filter((x) => x.a) });
  saved.length = 0;
  r = await run({ getSession: async () => noEmpty(), callModel: async () => { throw new Error('down'); } }, 'co', req);
  assert.deepStrictEqual([r.status, r.body.error, saved.length], [502, 'ai_unavailable', 0]);
  r = await run({ callModel: async () => { throw new Error('down'); } }, 'co', req);                       // partly done: the empty answer is graded, the rest is reported as remaining
  assert.deepStrictEqual([r.status, r.body.graded, r.body.remaining], [200, 1, 2]);
  // access
  assert.strictEqual((await run(null, 'other', req)).status, 403);
  assert.strictEqual((await run(null, 'cand', req)).status, 403);
  assert.strictEqual((await run(null, 'nope', req)).status, 401);
  assert.strictEqual((await run(null, 'co', { code: 'a/1', uid: 'x' })).status, 400);
  assert.strictEqual((await run({ getSession: async () => Object.assign(session(), { complete: false }) }, 'co', req)).status, 409);
  assert.strictEqual((await run({ consumeUsage: async () => false }, 'co', req)).status, 429);
  console.log('grade session tests passed');
})();
