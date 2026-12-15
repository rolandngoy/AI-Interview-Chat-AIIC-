const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { NAMES, normLang, langLine } = require('../src/langs');
const L = require('../src/lib');
const F = require('../src/feedback');

assert.strictEqual(normLang('es'), 'es');
assert.strictEqual(normLang('xx'), 'en');
assert.strictEqual(normLang('__proto__'), 'en');
assert.strictEqual(normLang(5), 'en');
assert.strictEqual(langLine('en'), '');
assert.ok(langLine('ar').includes('Arabic') && langLine('zh').includes('Chinese'));

// the interviewer and grading requests carry the language
const base = { interviewer: 'roland', role: 'Nurse', question: 'Tell me about yourself', answer: 'I am a nurse.' };
assert.strictEqual(L.validate(Object.assign({ lang: 'fr' }, base)).value.lang, 'fr');
assert.strictEqual(L.validate(base).value.lang, 'en');
assert.strictEqual(L.validateConverse(Object.assign({ lang: 'pt' }, base)).value.lang, 'pt');
assert.strictEqual(F.validateAnswers({ mode: 'answers', lang: 'ru', role: 'Nurse', items: [{ id: 1, question: 'q', answer: 'a' }] }).value.lang, 'ru');
assert.strictEqual(F.validateOverall({ mode: 'overall', lang: 'hi', role: 'Nurse', items: [{ question: 'q', grade: 'A', feedback: 'f' }] }).value.lang, 'hi');

// translate mode
assert.ok(!L.validateTranslate({ mode: 'translate', lang: 'en', texts: ['Hi'] }).ok);
assert.ok(!L.validateTranslate({ mode: 'translate', lang: 'es', texts: [] }).ok);
assert.ok(!L.validateTranslate({ mode: 'translate', lang: 'es', texts: [''] }).ok);
const tv = L.validateTranslate({ mode: 'translate', lang: 'es', texts: ['Hello', 'Do you have any questions for us?'] });
assert.ok(tv.ok && tv.value.texts.length === 2 && L.buildTranslateSystem(tv.value).includes('Spanish'));
assert.deepStrictEqual(L.parseTranslate('{"translations":["Hola","¿Tienes preguntas?"]}', tv.value), ['Hola', '¿Tienes preguntas?']);
assert.strictEqual(L.parseTranslate('{"translations":["Hola"]}', tv.value), null);

(async function () {
  const th = L.makeHandler({ verifyToken: async () => 'u', consumeUsage: async () => true, callModel: async () => ({ text: '{"translations":["Hola","Adiós"]}' }) });
  const tr = await th('t', { mode: 'translate', lang: 'es', texts: ['Hello', 'Bye'] }, 10);
  assert.deepStrictEqual(tr.body.translations, ['Hola', 'Adiós']);

  let seen = '';
  const h = L.makeHandler({ verifyToken: async () => 'u', consumeUsage: async () => true, callModel: async (sys) => { seen = sys; return { text: '{"reaction":"ok","followUp":null}' }; } });
  await h('t', Object.assign({ lang: 'es' }, base), 10);
  assert.ok(seen.includes('Spanish'));
  await h('t', base, 10);
  assert.ok(!seen.includes('Language: the candidate uses'));

  // every language file has every id the English list has
  const root = path.join(__dirname, '..', '..');
  const src = fs.readFileSync(path.join(root, 'i18n.js'), 'utf8');
  const en = JSON.parse(/const EN = (\{[\s\S]*?\n\});/.exec(src)[1]);
  const ids = Object.keys(en);
  assert.ok(ids.length > 50);
  Object.keys(NAMES).filter((c) => c !== 'en').forEach(function (c) {
    let dict = {}; const AIIC_I18N = { add: (code, d) => { dict = Object.assign(dict, d); } };
    new Function('AIIC_I18N', fs.readFileSync(path.join(root, 'lang', c + '.js'), 'utf8'))(AIIC_I18N);
    assert.deepStrictEqual(Object.keys(dict).sort(), ids.slice().sort(), c + ' ids');
    ids.forEach((i) => assert.ok(dict[i] && dict[i].trim(), c + ' ' + i));
  });
  console.log('langs tests passed');
})();

// answer mode: the candidate's closing questions are answered by the interviewer
(function () {
  const L = require('../src/lib');
  assert.ok(!L.validateAnswerQ({ mode: 'answer', interviewer: 'roland', role: 'Nurse' }).ok);
  assert.ok(!L.validateAnswerQ({ mode: 'answer', interviewer: 'bob', role: 'Nurse', text: 'hi?' }).ok);
  const ok = L.validateAnswerQ({ mode: 'answer', interviewer: 'makenzie', role: 'Nurse', text: 'What is a typical day?', lang: 'fr' });
  assert.ok(ok.ok && ok.value.lang === 'fr');
  assert.ok(/never invent facts/.test(L.buildAnswerSystem(ok.value)));
  assert.deepStrictEqual(L.parseAnswerQ('{"answer":"Busy.","done":false}'), { answer: 'Busy.', done: false });
  assert.strictEqual(L.parseAnswerQ('nope'), null);
  const h = L.makeHandler({ verifyToken: async () => 'u', consumeUsage: async () => true, callModel: async () => ({ text: '{"answer":"Shifts vary.","done":false}' }) });
  h('t', { mode: 'answer', interviewer: 'roland', role: 'Nurse', text: 'Hours?' }, 5).then((r) => { assert.strictEqual(r.status, 200); assert.strictEqual(r.body.answer, 'Shifts vary.'); console.log('answer mode tests passed'); });
})();
