// Pure logic for the company calendar feed (an iCalendar subscription URL that Google Calendar, Outlook and
// Apple Calendar can all subscribe to). Events: each interview's "finish by" date, and every finished interview.
// Kept free of Azure/Firebase so it can be tested directly.
const TOKEN_RE = /^[A-Za-z0-9]{24,64}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const SITE = 'https://aiinterviewchat.dev';
const MAX_EVENTS = 300;

const esc = (s) => String(s == null ? '' : s).replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/([;,])/g, '\\$1');

// RFC 5545: lines are at most 75 octets; longer ones are folded with CRLF + space.
function fold(line) {
  const out = [];
  let cur = '', bytes = 0;
  for (const ch of line) {
    const n = Buffer.byteLength(ch);
    if (bytes + n > (out.length ? 74 : 75)) { out.push(cur); cur = ''; bytes = 0; }
    cur += ch; bytes += n;
  }
  out.push(cur);
  return out.join('\r\n ');
}

const stamp = (ms) => new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
const dayStr = (s) => s.replace(/-/g, '');
function nextDay(s) { const d = new Date(s + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10); }
const validDate = (s) => typeof s === 'string' && DATE_RE.test(s) && !isNaN(new Date(s + 'T00:00:00Z').getTime());

/* assessments: [{ id, title, role, dueDate?, candidates:[], sessions:[{ email, name?, complete, grade?, whenMs, results? }] , candidateNames? }] */
function buildEvents(assessments) {
  const ev = [];
  assessments.forEach(function (a) {
    const sessions = a.sessions || [];
    const done = sessions.filter((s) => s.complete).length;
    if (validDate(a.dueDate)) {
      ev.push({
        uid: 'due-' + a.id + '@aiinterviewchat.dev', allDay: a.dueDate, summary: 'Interview deadline: ' + a.title,
        description: (a.role ? a.role + '. ' : '') + done + ' of ' + (a.candidates || []).length + ' participants have finished.\n' + SITE + '/company-home',
        alarm: true
      });
    }
    sessions.filter((s) => s.complete && s.whenMs > 0).forEach(function (s) {
      const names = a.candidateNames || {};
      const who = names[s.email] || s.name || s.email;
      ev.push({
        uid: 'done-' + a.id + '-' + String(s.email).replace(/[^a-z0-9]/gi, '') + '@aiinterviewchat.dev', startMs: s.whenMs, endMs: s.whenMs + 30 * 60000,
        summary: 'Completed: ' + who + ' — ' + a.title + (s.grade ? ' (grade ' + s.grade + ')' : ''),
        description: (a.role ? a.role + '. ' : '') + (Array.isArray(s.results) ? s.results.length + ' answers.\n' : '') + SITE + '/company-home'
      });
    });
  });
  ev.sort((x, y) => (y.startMs || Date.parse(y.allDay)) - (x.startMs || Date.parse(x.allDay)));
  return ev.slice(0, MAX_EVENTS);
}

function buildIcs(events, nowMs) {
  const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//AI Interview Chat//Company calendar//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    'X-WR-CALNAME:AI Interview Chat', 'REFRESH-INTERVAL;VALUE=DURATION:PT1H', 'X-PUBLISHED-TTL:PT1H'];
  events.forEach(function (e) {
    L.push('BEGIN:VEVENT', 'UID:' + e.uid, 'DTSTAMP:' + stamp(nowMs));
    if (e.allDay) L.push('DTSTART;VALUE=DATE:' + dayStr(e.allDay), 'DTEND;VALUE=DATE:' + dayStr(nextDay(e.allDay)));
    else L.push('DTSTART:' + stamp(e.startMs), 'DTEND:' + stamp(e.endMs));
    L.push('SUMMARY:' + esc(e.summary), 'DESCRIPTION:' + esc(e.description), 'TRANSP:TRANSPARENT');
    if (e.alarm) L.push('BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + esc(e.summary), 'TRIGGER:-PT15H', 'END:VALARM');
    L.push('END:VEVENT');
  });
  L.push('END:VCALENDAR');
  return L.map(fold).join('\r\n') + '\r\n';
}

/* deps: findCompany(token) -> { uid } | null ; loadAssessments(uid) -> assessments for buildEvents ; now() */
function makeCalendarHandler(deps) {
  return async function handle(token) {
    if (!TOKEN_RE.test(String(token || ''))) return { status: 404, text: 'Not found' };
    try {
      const c = await deps.findCompany(token);
      if (!c || !c.uid) return { status: 404, text: 'Not found' };
      if (deps.isPro && !(await deps.isPro(c.uid))) return { status: 402, text: 'The calendar is a Pro feature.' };
      const list = await deps.loadAssessments(c.uid);
      return { status: 200, text: buildIcs(buildEvents(list), deps.now ? deps.now() : Date.now()) };
    } catch (e) {
      return { status: e && e.code === 'not_configured' ? 503 : 502, text: 'Unavailable' };
    }
  };
}

module.exports = { TOKEN_RE, esc, fold, buildEvents, buildIcs, makeCalendarHandler, validDate };
