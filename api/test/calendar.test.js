const assert = require('assert');
const C = require('../src/calendar');

assert.strictEqual(C.esc('a,b;c\nd\\'), 'a\\,b\\;c\\nd\\\\');
const long = C.fold('SUMMARY:' + 'x'.repeat(200));
assert.ok(long.split('\r\n').every((l, i) => Buffer.byteLength(i ? l.slice(1) : l) <= 75));
assert.strictEqual(long.replace(/\r\n /g, ''), 'SUMMARY:' + 'x'.repeat(200));
assert.ok(C.validDate('2026-12-31') && !C.validDate('2026-13-40') && !C.validDate('x'));

const list = [{
  id: 'a1', title: 'Nurse Screening', role: 'Nurse', dueDate: '2026-12-31', candidates: ['j@x.com', 'k@x.com'], candidateNames: { 'j@x.com': 'Jordan Miles' },
  sessions: [{ email: 'j@x.com', complete: true, grade: 'B', whenMs: Date.UTC(2026, 11, 1, 15), results: [1, 2] }, { email: 'k@x.com', complete: false, whenMs: 5 }]
}, { id: 'a2', title: 'No date', candidates: [], sessions: [] }];
const ev = C.buildEvents(list);
assert.strictEqual(ev.length, 2);                               // a deadline and one finished interview; unfinished and undated are skipped
const ics = C.buildIcs(ev, Date.UTC(2026, 11, 2));
assert.ok(ics.startsWith('BEGIN:VCALENDAR\r\n') && ics.endsWith('END:VCALENDAR\r\n'));
assert.ok(ics.includes('DTSTART;VALUE=DATE:20261231') && ics.includes('DTEND;VALUE=DATE:20270101'));
assert.ok(ics.includes('Completed: Jordan Miles — Nurse Screening (grade B)'.replace(/([;,])/g, '\\$1')));
assert.ok(ics.includes('BEGIN:VALARM') && ics.includes('DTSTART:20261201T150000Z'));
assert.ok(!ics.includes('k@x.com'));

(async function () {
  const mk = (over) => C.makeCalendarHandler(Object.assign({ findCompany: async (t) => (t === 'a'.repeat(32) ? { uid: 'u1' } : null), loadAssessments: async () => list, now: () => 0 }, over || {}));
  assert.strictEqual((await mk()('short')).status, 404);
  assert.strictEqual((await mk()('b'.repeat(32))).status, 404);                 // unknown token
  const ok = await mk()('a'.repeat(32));
  assert.ok(ok.status === 200 && ok.text.includes('BEGIN:VEVENT'));
  assert.strictEqual((await mk({ isPro: async () => false })('a'.repeat(32))).status, 402);                      // Pro only
  assert.strictEqual((await mk({ isPro: async () => true })('a'.repeat(32))).status, 200);
  assert.strictEqual((await mk({ loadAssessments: async () => { throw new Error('x'); } })('a'.repeat(32))).status, 502);
  assert.strictEqual((await mk({ findCompany: async () => { throw Object.assign(new Error('x'), { code: 'not_configured' }); } })('a'.repeat(32))).status, 503);
  console.log('calendar tests passed');
})();
