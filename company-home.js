/* =========================================================
   AI Interview Chat — company dashboard (after a company log in)
   - create pre-assessments: the questions and the candidate emails; each candidate gets their own code
   - review each candidate's interview: answers, grades and AI feedback
   ========================================================= */
(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const BUILDING = '<svg viewBox="0 0 24 24"><path d="M4 21V5a1 1 0 0 1 1-1h8a1 1 0 0 1 1 1v16M14 9h5a1 1 0 0 1 1 1v11M8 8h2M8 12h2M8 16h2M17 13h1M17 17h1M3 21h18"/></svg>';
  const A = window.AIIC_ASSESS;
  const G = window.AIIC_GRADES;
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const fmtDate = (ms) => new Date(ms).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });

  // The same behavioral questions the practice interview uses, offered as "General".
  const GENERAL = [
    'Tell me about yourself and why you are interested in this role.',
    'Describe a time you faced a major challenge. How did you handle it?',
    'Tell me about a time you disagreed with a teammate or manager. What happened?',
    'Describe a goal you set and how you achieved it.',
    'Tell me about a mistake you made and what you learned from it.',
    'Describe a time you had to learn something quickly to get a job done.',
    'Tell me about a time you worked under a tight deadline.',
    'Tell me about a time you took initiative without being asked.',
    'Describe a time you received tough feedback. What did you do with it?',
    'Tell me about a time you had to juggle several priorities at once.',
    'Describe a time you helped a teammate who was struggling.',
    'Tell me about something you are proud of that you accomplished at work or school.'
  ];
  const THEMES = Object.assign({ 'General (behavioral)': GENERAL }, window.AIIC_COMPANY_QUESTIONS || {}); // themes that fit any role
  THEMES['All general questions (every theme)'] = [].concat.apply([], Object.keys(THEMES).map((k) => THEMES[k])).filter((q, i, a) => a.indexOf(q) === i);
  const BANK = Object.assign({}, THEMES, window.AIIC_ROLE_QUESTIONS || {});
  const MAX_Q = 50;

  let user = null;
  let mine = [];        // this company's assessments
  let codes = {};       // assessmentId -> { candidate email -> personal code }
  let editing = null;   // the assessment being edited, or null for a new one
  let draftQs = [];     // questions in the editor
  let draftLimits = []; // seconds allowed for each question in draftQs (0 = no limit)

  const TIMES = [[0, 'No time limit'], [30, '30 seconds'], [60, '1 minute'], [90, '1.5 minutes'], [120, '2 minutes'], [180, '3 minutes'], [300, '5 minutes'], [600, '10 minutes']];
  const defaultLimit = () => { const n = parseInt($('eDefaultTime').value, 10); return isNaN(n) ? 120 : n; };   // 'mixed' -> 2 minutes for new questions
  function timeSelect(value, label) {
    const s = el('select', 'co-input co-q-time'); s.setAttribute('aria-label', label);
    TIMES.forEach(function (t) { const o = el('option', null, t[1]); o.value = String(t[0]); s.appendChild(o); });
    if (!TIMES.some((t) => t[0] === value)) { const o = el('option', null, value + ' seconds'); o.value = String(value); s.appendChild(o); }
    s.value = String(value);
    return s;
  }

  const VIEWS = ['cLoading', 'cNotCompany', 'cAnalyticsView', 'cSettingsView', 'cDashView', 'cListView', 'cPartView', 'cEditView', 'cReviewView', 'cApplicantView'];
  const NAV_OF = { cAnalyticsView: 'analytics', cSettingsView: 'settings', cDashView: 'dash', cListView: 'interviews', cEditView: 'create', cReviewView: 'interviews', cApplicantView: 'participants' };
  // The address bar remembers where the user is (#settings/billing, #review/CODE, ...) so a refresh returns there.
  const START = window.location.hash.replace(/^#/, '');
  let curStab = 'profile';
  function mark(h) { try { history.replaceState(null, '', window.location.pathname + window.location.search + '#' + h); } catch (e) {} }
  const hashFor = (id) => ({ cDashView: 'dash', cListView: 'interviews', cAnalyticsView: 'analytics', cPartView: partMode, cSettingsView: 'settings/' + curStab })[id];
  let partMode = 'participants'; // what the Participants page shows: everyone, or only people with results
  let backTo = 'cDashView';      // where Back / Cancel returns to
  const MAIN_VIEWS = ['cDashView', 'cListView', 'cPartView'];

  function show(id) {
    VIEWS.forEach((v) => $(v).classList.toggle('hidden', v !== id));
    const inShell = id !== 'cLoading' && id !== 'cNotCompany';
    $('caShell').classList.toggle('hidden', !inShell);
    $('caTopNav').classList.toggle('hidden', !inShell);
    $('caUser').classList.toggle('hidden', id === 'cLoading');
    if (MAIN_VIEWS.indexOf(id) !== -1) backTo = id;
    const hf = hashFor(id); if (hf) mark(hf);
    const key = id === 'cPartView' ? partMode : NAV_OF[id];
    document.querySelectorAll('[data-nav]').forEach((b) => b.classList.toggle('is-active', b.dataset.nav === key));
    window.scrollTo(0, 0);
  }

  /* ---------- small helpers ---------- */
  const SVG_NS = 'http://www.w3.org/2000/svg';
  function svg(paths) {
    const s = document.createElementNS(SVG_NS, 'svg');
    s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true');
    paths.forEach((d) => { const p = document.createElementNS(SVG_NS, 'path'); p.setAttribute('d', d); s.appendChild(p); });
    return s;
  }
  const ICON = {
    people: ['M2.5 20c.6-3.6 3.2-5.5 6.5-5.5s5.9 1.9 6.5 5.5', 'M9 11.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z', 'M16 4.8a3.4 3.4 0 0 1 0 6.4', 'M18 14.8c2 .6 3.3 2.4 3.6 5.2'],
    check: ['M5 12.5l4.5 4.5L19 7.5'],
    bars: ['M5 20V10M12 20V4M19 20v-7'],
    clock: ['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z', 'M12 7v5l3 2'],
    laptop: ['M5 5h14a1 1 0 0 1 1 1v9H4V6a1 1 0 0 1 1-1z', 'M2 19h20'],
    health: ['M6 3v6a4 4 0 0 0 8 0V3', 'M10 13v2a4 4 0 0 0 8 0v-1', 'M18 12a2 2 0 1 0 0-4 2 2 0 0 0 0 4z'],
    brief: ['M4 8h16v11a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1z', 'M9 8V5h6v3', 'M4 13h16'],
    question: ['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z', 'M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.4-1 .9-1 1.7', 'M12 17v.5']
  };
  function icon(name, cls) { const s = svg(ICON[name]); if (cls) s.setAttribute('class', cls); return s; }
  const roleIcon = (role) => /nurs|doctor|physician|therap|pharma|medical|dental|health|vet|paramedic/i.test(role) ? 'health' : /engineer|develop|software|data|\bit\b|tech|cyber|cloud|devops|machine|\bai\b/i.test(role) ? 'laptop' : 'brief';
  const initials = (s) => String(s || '?').replace(/@.*/, '').split(/[\s._-]+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || '?';
  const tsMs = (t) => (t && typeof t.toMillis === 'function') ? t.toMillis() : (typeof t === 'number' ? t : 0);
  const fmtDateTime = (ms) => new Date(ms).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) + '\n' + new Date(ms).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  const BAND = { A: 95, B: 85, C: 75, D: 65, F: 45 }; // a letter grade's usual percent band
  // A real grade is one the AI gave. Answers the AI has not graded yet are never scored by the old automatic formula.
  const hasGrade = (r) => !!r && G.POINTS[r.grade] !== undefined;
  const fullyGraded = (s) => !!(s && s.results && s.results.length && s.results.every(hasGrade));
  const scoreOf = (s) => fullyGraded(s) ? Math.round(s.results.reduce((n, r) => n + BAND[r.grade], 0) / s.results.length) : null;
  const doneAt = (s) => tsMs(s.finishedAt) || s.date || 0;
  const minutesOf = (s) => (s && s.complete && s.finishedAt && s.date) ? (tsMs(s.finishedAt) - s.date) / 60000 : null;
  const avg = (a) => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;

  /* ---------- data: people, per interview ---------- */
  let decisionsErr = '';     // why saved decisions could not be loaded, if they could not
  let decisions = {};        // '<interview code>__<candidate uid>' -> the company's pass/fail decision
  let sessionsByCode = {};   // assessment id -> that interview's candidate sessions
  async function loadSessions() {
    const out = {};
    await Promise.all(mine.map(async function (a) {
      try { out[a.code] = await A.sessionsFor(a.code); } catch (e) { out[a.code] = []; }
    }));
    sessionsByCode = out;
    try { decisions = await A.listDecisions(user.uid); decisionsErr = ''; } catch (e) { decisions = {}; decisionsErr = e && e.code === 'permission-denied' ? 'rules' : 'load'; }
  }

  const codeFor = (a, email) => (codes[a.code] || {})[email] || '';

  // One row for every (interview, person): everyone invited, plus anyone who somehow has a session.
  function rows() {
    const out = [];
    mine.forEach(function (a) {
      const ss = sessionsByCode[a.code] || [];
      const by = {};
      ss.forEach((x) => { by[x.email] = x; });
      a.candidates.concat(ss.map((x) => x.email).filter((e) => a.candidates.indexOf(e) === -1)).forEach(function (email) {
        out.push({ a: a, email: email, s: by[email] || null, code: codeFor(a, email) });
      });
    });
    return out;
  }
  const stateOf = (r) => r.s ? (r.s.complete ? 'done' : 'progress') : 'invited';
  const STATE_LABEL = { done: 'Completed', progress: 'In Progress', invited: 'Invited' };
  // The name the company typed for this person, else the name on their session, else the start of their email.
  const personName = (a, email) => (a && a.candidateNames && a.candidateNames[email]) || '';
  const nameOf = (r) => personName(r.a, r.email) || (r.s && r.s.name) || r.email.split('@')[0];

  // Everyone the company has added to any assessment, one entry per email (for the per-person page).
  function applicants() {
    const m = {};
    rows().forEach(function (r) {
      const p = m[r.email] || (m[r.email] = { email: r.email, name: '', items: [] });
      if (!p.name) p.name = personName(r.a, r.email) || (r.s && r.s.name) || '';
      p.items.push({ a: r.a, s: r.s });
    });
    return Object.keys(m).map((k) => m[k]).sort((x, y) => (x.name || x.email).localeCompare(y.name || y.email));
  }

  /* ---------- the Overview numbers ---------- */
  function periodStats(from, to) {
    const emails = new Set(), done = [];
    mine.forEach((a) => { if ((a.createdAt || 0) >= from && (a.createdAt || 0) < to) a.candidates.forEach((e) => emails.add(e)); });
    rows().forEach(function (r) {
      if (!r.s) return;
      if (r.s.date >= from && r.s.date < to) emails.add(r.email);
      if (r.s.complete && doneAt(r.s) >= from && doneAt(r.s) < to) done.push(r.s);
    });
    return { participants: emails.size, completed: done.length, score: avg(done.map(scoreOf).filter((n) => n != null)), time: avg(done.map(minutesOf).filter((n) => n != null && n > 0)) };
  }
  function renderStats() {
    const days = parseInt($('dRange').value, 10) || 0;
    const now = Date.now(), span = days * 86400000;
    const cur = periodStats(days ? now - span : 0, now + 1);
    const prev = days ? periodStats(now - 2 * span, now - span) : null;
    const cards = [
      { ic: 'people', n: String(cur.participants), l: 'Total Participants', v: cur.participants, p: prev && prev.participants, lowerIsBetter: false },
      { ic: 'check', n: String(cur.completed), l: 'Completed Interviews', v: cur.completed, p: prev && prev.completed, lowerIsBetter: false },
      { ic: 'bars', n: cur.score == null ? '—' : Math.round(cur.score) + '%', l: 'Avg. Score', v: cur.score, p: prev && prev.score, lowerIsBetter: false },
      { ic: 'clock', n: cur.time == null ? '—' : (Math.round(cur.time * 10) / 10) + ' min', l: 'Avg. Interview Time', v: cur.time, p: prev && prev.time, lowerIsBetter: true }
    ];
    const host = $('dStats');
    host.replaceChildren();
    cards.forEach(function (c) {
      const card = el('div', 'ca-stat');
      const ic = el('div', 'ca-stat-ic'); ic.appendChild(icon(c.ic));
      const body = el('div', 'ca-stat-body');
      body.append(el('div', 'ca-stat-n', c.n), el('div', 'ca-stat-l', c.l));
      card.append(ic, body);
      if (c.v != null && c.p) {
        const pct = Math.round((c.v - c.p) / c.p * 100);
        if (pct !== 0) {
          const good = c.lowerIsBetter ? pct < 0 : pct > 0;
          card.appendChild(el('span', 'ca-delta' + (good ? '' : ' is-bad'), (pct > 0 ? '↑ +' : '↓ ') + pct + '%'));
        }
      }
      host.appendChild(card);
    });
  }

  /* ---------- pop-up menu (the ⋯ buttons) ---------- */
  let openMenu = null;
  function closeMenu() { if (openMenu) { openMenu.remove(); openMenu = null; } }
  document.addEventListener('click', closeMenu);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeMenu(); });
  function popMenu(anchor, host, items) {
    closeMenu();
    const m = el('div', 'ca-menu'); m.setAttribute('role', 'menu');
    const r = anchor.getBoundingClientRect();
    m.style.top = (r.bottom + 6) + 'px';
    m.style.left = Math.max(8, Math.min(window.innerWidth - 184, r.right - 168)) + 'px';
    items.forEach(function (it) {
      const b = el('button', it.danger ? 'is-danger' : '', it.label); b.type = 'button'; b.setAttribute('role', 'menuitem');
      b.addEventListener('click', function (e) { e.stopPropagation(); closeMenu(); it.run(); });
      m.appendChild(b);
    });
    m.addEventListener('click', (e) => e.stopPropagation());
    document.body.appendChild(m);
    openMenu = m;
  }

  /* ---------- interview cards ---------- */
  async function deleteInterview(a) {
    if (!confirm('Delete "' + a.title + '" and all of its candidates\' sessions? This cannot be undone.')) return;
    try { await A.remove(a.code); await refresh(); }
    catch (e) { alert('Could not delete it. Please try again.'); }
  }

  function interviewCard(a) {
    const card = el('article', 'ca-icard');
    card.tabIndex = 0; card.setAttribute('role', 'button'); card.setAttribute('aria-label', 'Open ' + a.title);
    const top = el('div', 'ca-icard-top');
    const ic = el('div', 'ca-icard-ic'); ic.appendChild(icon(roleIcon(a.role)));
    const t = el('div');
    const pills = el('div', 'ca-pills');
    pills.append(el('span', 'ca-pill', a.role), el('span', 'ca-pill is-active', 'Active'));
    t.append(el('h3', null, a.title), pills);
    top.append(ic, t);
    const meta = el('div', 'ca-icard-meta');
    const q = el('span'); q.append(icon('question'), document.createTextNode(a.questions.length + (a.questions.length === 1 ? ' Question' : ' Questions')));
    const pn = el('span'); pn.append(icon('people'), document.createTextNode(a.candidates.length + (a.candidates.length === 1 ? ' Participant' : ' Participants')));
    meta.append(q, pn);
    const kebab = el('button', 'ca-kebab', '⋮'); kebab.type = 'button'; kebab.setAttribute('aria-label', 'More actions for ' + a.title); kebab.setAttribute('aria-haspopup', 'menu');
    kebab.addEventListener('click', function (e) {
      e.stopPropagation();
      popMenu(kebab, card, [
        { label: 'View participants', run: () => openReview(a) },
        { label: 'Edit interview', run: () => openEditor(a) },
        { label: 'Delete', danger: true, run: () => deleteInterview(a) }
      ]);
    });
    card.append(top, meta, el('p', 'ca-icard-date', 'Last updated: ' + fmtDate(a.updatedAt || a.createdAt || Date.now())), kebab);
    card.addEventListener('click', () => openReview(a));
    card.addEventListener('keydown', (e) => { if (e.target === card && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); openReview(a); } });
    return card;
  }

  function renderList() {
    const ordered = mine.slice();
    $('cEmpty').classList.toggle('hidden', mine.length > 0);
    $('dInterviews').replaceChildren.apply($('dInterviews'), ordered.slice(0, 2).map(interviewCard));
    $('cList').replaceChildren.apply($('cList'), ordered.length ? ordered.map(interviewCard) : [el('p', 'ca-empty', 'You have no interviews yet. Click “Create Interview” to make your first one.')]);
    $('dViewAll').classList.toggle('hidden', mine.length <= 2);
    const sel = $('dSendInterview'), keep = sel.value;
    sel.replaceChildren();
    mine.forEach((a) => { const o = el('option', null, a.title + ' — ' + a.role); o.value = a.code; sel.appendChild(o); });
    if (keep && mine.some((a) => a.code === keep)) sel.value = keep;
    $('dSendGo').disabled = !mine.length;
  }

  /* ---------- participant results table ---------- */
  function copyBtn(code, label) {
    const b = el('button', 'ca-tiny', label || 'Copy code');
    b.type = 'button';
    b.addEventListener('click', function () {
      (navigator.clipboard ? navigator.clipboard.writeText(code) : Promise.reject()).then(
        () => { b.textContent = 'Copied'; setTimeout(() => { b.textContent = label || 'Copy code'; }, 1500); },
        () => { b.textContent = code; });
    });
    return b;
  }
  const copyText = (code, anchor) => {
    (navigator.clipboard ? navigator.clipboard.writeText(code) : Promise.reject()).then(() => {}, () => { window.prompt('Copy this code:', code); });
  };

  function filteredRows(query, status, onlyResults) {
    const q = String(query || '').trim().toLowerCase();
    let list = rows().filter((r) => (!onlyResults || r.s) && (!status || stateOf(r) === status) &&
      (!q || (nameOf(r) + ' ' + r.email + ' ' + r.code + ' ' + r.a.title).toLowerCase().indexOf(q) !== -1));
    const rank = (r) => stateOf(r) === 'done' ? 3 : stateOf(r) === 'progress' ? 2 : 1;
    list.sort((x, y) => onlyResults
      ? ((scoreOf(y.s) || 0) - (scoreOf(x.s) || 0))
      : (rank(y) - rank(x)) || ((y.s ? doneAt(y.s) : y.a.createdAt || 0) - (x.s ? doneAt(x.s) : x.a.createdAt || 0)));
    return list;
  }

  function buildTable(host, list, empty, withDecision) {
    host.replaceChildren();
    if (!list.length) { host.appendChild(el('p', 'ca-empty', empty)); return; }
    const table = el('table', 'ca-table');
    const hr = el('tr');
    ['Participant', 'Interview', 'Code', 'Status', 'Score', 'Completed', 'Actions'].concat(withDecision ? ['Decision'] : []).forEach((h) => hr.appendChild(el('th', null, h)));
    const thead = el('thead'); thead.appendChild(hr); table.appendChild(thead);
    const tb = el('tbody');
    list.forEach(function (r) {
      const st = stateOf(r), tr = el('tr');
      const who = el('button', 'ca-who'); who.type = 'button';
      const av = el('span', 'ca-avatar', initials(nameOf(r)));
      const nm = el('span'); nm.append(el('strong', null, nameOf(r)), el('span', 'ca-em', r.email));
      who.append(av, nm);
      who.addEventListener('click', () => openApplicant(r.email, r.a.code));
      const c1 = el('td'); c1.appendChild(who);
      const c2 = el('td', null, r.a.title);
      const c3 = el('td'); c3.appendChild(r.code ? el('span', 'ca-code', r.code) : el('span', 'ca-date', '—'));
      const c4 = el('td'); c4.appendChild(el('span', 'ca-status is-' + st, STATE_LABEL[st]));
      const sc = r.s ? scoreOf(r.s) : null;
      const c5 = el('td'); c5.appendChild(el('span', 'ca-score', st === 'done' && sc != null ? sc + '%' : '—'));
      const c6 = el('td'); const when = st === 'done' ? fmtDateTime(doneAt(r.s)).split('\n') : null;
      if (when) { const d = el('div', 'ca-date'); d.append(document.createTextNode(when[0]), document.createElement('br'), document.createTextNode(when[1])); c6.appendChild(d); } else c6.appendChild(el('span', 'ca-date', '—'));
      const act = el('div', 'ca-act');
      const rv = el('button', 'ca-review', st === 'done' ? 'Review' : 'View'); rv.type = 'button';
      rv.addEventListener('click', () => openApplicant(r.email, r.a.code));
      const more = el('button', 'ca-more', '⋯'); more.type = 'button'; more.setAttribute('aria-label', 'More actions for ' + r.email); more.setAttribute('aria-haspopup', 'menu');
      more.addEventListener('click', function (e) {
        e.stopPropagation();
        const items = [];
        if (r.code) items.push({ label: 'Copy code', run: () => copyText(r.code) });
        items.push({ label: 'Open interview', run: () => openReview(r.a) });
        if (r.s && decisionFor(r.a.code, r.s)) items.push({ label: 'Delete participant', danger: true, run: () => deleteParticipant(r.a, r.email, r.s) });
        if (r.s) items.push({ label: 'Let them retake', danger: true, run: async function () {
          if (!confirm('Delete ' + r.email + '\'s answers so they can take this interview again?')) return;
          try { await A.resetSession(r.a.code, r.s.uid); await refresh(); } catch (err) { alert('Could not reset it. Please try again.'); }
        } });
        popMenu(more, act, items);
      });
      act.append(rv, more);
      const c7 = el('td'); c7.appendChild(act);
      tr.append(c1, c2, c3, c4, c5, c6, c7);
      if (withDecision) {   // the company's decision: Passed, Failed, or Pending until they decide
        const c8 = el('td');
        const dec = st === 'done' ? decisionFor(r.a.code, r.s) : null;
        if (st !== 'done') c8.appendChild(el('span', 'ca-date', '—'));
        else c8.appendChild(el('span', 'ca-decided is-' + (dec ? dec.decision : 'pending'), dec ? (dec.decision === 'pass' ? 'Passed' : 'Failed') : 'Pending'));
        tr.appendChild(c8);
      }
      tb.appendChild(tr);
    });
    table.appendChild(tb);
    host.appendChild(table);
  }

  const DASH_ROWS = 5;
  function renderDashTable() {
    const list = filteredRows($('dSearch').value, $('dFilter').value, false);
    buildTable($('dTable'), list.slice(0, DASH_ROWS), rows().length ? 'No participants match.' : 'No participants yet. Add an applicant with “Send Interview to Participant”.');
    $('dTableAll').classList.toggle('hidden', list.length <= DASH_ROWS);
  }
  function renderParticipants() {
    const onlyResults = partMode === 'results';
    $('pTitle').textContent = onlyResults ? 'Results & Reviews' : 'Participants';
    $('pSub').textContent = onlyResults ? 'Everyone who has started an interview, best scores first.' : 'Everyone you have invited, across all of your interviews.';
    const n = $('pDecNote'); n.className = 'ca-msg';
    n.textContent = decisionsErr === 'rules' ? 'Saved Pass/Fail decisions cannot be shown yet: the database rules do not allow it. (Site owner: publish the latest firestore.rules in the Firebase console.)' : decisionsErr ? 'Saved Pass/Fail decisions could not be loaded. Refresh the page to try again.' : '';
    const list = filteredRows($('pSearch').value, $('pFilter').value, onlyResults);
    buildTable($('pTable'), list, onlyResults ? 'No results yet. They appear here as participants start their interviews.' : 'No participants yet.', true);
  }

  // Redraws everything that depends on the interviews, codes and sessions.
  function renderAll() {
    renderStats(); renderList(); renderDashTable(); renderParticipants(); renderAnalytics();
    renderBrand();
  }

  // The company's name and logo. The owner types the name in the sidebar; the logo is then found automatically.
  // Kept in this browser, and also in Firestore (companies/{uid}) so it follows the account when that is allowed.
  let profile = null;   // { name, logo? }
  const PLACEHOLDER = 'Add your company name';
  const localKey = () => 'aiic_company_' + (user ? user.uid : '');
  const readLocal = () => { try { return JSON.parse(localStorage.getItem(localKey())); } catch (e) { return null; } };
  const writeLocal = (p) => { try { localStorage.setItem(localKey(), JSON.stringify(p)); } catch (e) {} };
  const persist = (p) => { writeLocal(p); return A.saveCompany(user.uid, JSON.parse(JSON.stringify(Object.assign({ createdAt: Date.now() }, p)))).catch(function () {}); };
  const companyName = () => (profile && profile.name) || (mine[0] && mine[0].company) || '';
  function paintLogo(box, small) {
    box.textContent = '';
    box.classList.remove('hidden', 'has-logo', 'is-initial');
    if (profile && profile.logo && isPro()) {   // a custom logo is Pro only
      const img = el('img'); img.src = profile.logo; img.alt = ''; box.appendChild(img);
      box.classList.add('has-logo');
    } else if (companyName()) {
      box.textContent = companyName().trim()[0].toUpperCase();
      box.classList.add('is-initial');
    } else if (small) {
      box.classList.add('hidden');
    } else {
      box.innerHTML = BUILDING;
    }
  }
  function renderBrand() {
    const name = companyName();
    $('caCompany').textContent = name || PLACEHOLDER;
    $('caCompany').classList.toggle('is-empty', !name);
    $('caUserName').textContent = name || (user && (user.name || user.email)) || '';
    $('dName').textContent = name || (user && (user.name || '').split(' ')[0]) || 'there';
    paintLogo($('caLogo'), false);
    paintLogo($('caUserLogo'), true);
  }
  async function setCompanyName(raw) {
    const name = String(raw || '').trim().slice(0, 80);
    if (!name || (profile && profile.name === name)) { renderBrand(); return; }
    profile = Object.assign({}, profile, { name: name });
    if (profile.logoSource !== 'upload') { delete profile.logo; delete profile.logoSource; delete profile.logoTried; } // a new name means a new logo
    persist(profile); renderBrand();
    await autoLogo(name);
  }
  // Looks the logo up from the name (unless the owner uploaded their own) and keeps it.
  async function autoLogo(name) {
    if (!isPro()) return false;   // finding a logo is part of custom branding (Pro)
    const logo = await A.findLogo(name);
    if (!profile || profile.name !== name || profile.logoSource === 'upload') return !!logo;
    profile = Object.assign({}, profile, { logoTried: true });
    if (logo) { profile.logo = logo; profile.logoSource = 'auto'; }
    persist(profile); renderBrand();
    return !!logo;
  }
  (function nameEditor() {
    const label = $('caCompany'), input = $('caCompanyInput');
    function edit() { input.value = companyName(); label.classList.add('hidden'); input.classList.remove('hidden'); input.focus(); input.select(); }
    function done(save) {
      if (input.classList.contains('hidden')) return;
      input.classList.add('hidden'); label.classList.remove('hidden');
      if (save) setCompanyName(input.value); else renderBrand();
    }
    label.addEventListener('click', edit);
    label.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); edit(); } });
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); done(true); } else if (e.key === 'Escape') done(false); });
    input.addEventListener('blur', () => done(true));
  })();
  const renderSide = renderAll; // older call sites

  $('dRange').addEventListener('change', renderStats);
  $('dSearch').addEventListener('input', renderDashTable);
  $('dFilter').addEventListener('change', renderDashTable);
  $('pSearch').addEventListener('input', renderParticipants);
  $('pFilter').addEventListener('change', renderParticipants);

  /* ---------- navigation ---------- */
  function go(key) {
    if (key === 'dash') show('cDashView');
    else if (key === 'interviews') show('cListView');
    else if (key === 'create') openEditor(null);
    else if (key === 'settings') { fillSettings(); show('cSettingsView'); }
    else if (key === 'analytics') { renderAnalytics(); show('cAnalyticsView'); $('cAnalyticsView').classList.toggle('ca-locked', !isPro()); $('anLock').classList.toggle('hidden', isPro()); }
    else if (key === 'participants' || key === 'results') { partMode = key; renderParticipants(); show('cPartView'); }
  }
  document.querySelectorAll('[data-nav]').forEach((b) => b.addEventListener('click', () => go(b.dataset.nav)));
  $('dViewAll').addEventListener('click', () => go('interviews'));
  $('dTableAll').addEventListener('click', () => go('participants'));
  $('cNew2').addEventListener('click', () => openEditor(null));
  $('dCreateManual').addEventListener('click', () => openEditor(null));
  $('dCreateAI').addEventListener('click', () => openEditor(null, true));

  /* ---------- one person, across all interviews ---------- */
  function openApplicant(email, focusCode) {
    const p = applicants().filter((x) => x.email === email)[0];
    show('cApplicantView'); mark('applicant/' + encodeURIComponent(email));
    const list = $('aList');
    list.replaceChildren();
    if (!p) { $('aHeading').textContent = email; $('aSub').textContent = 'This applicant is no longer on any of your interviews.'; return; }
    $('aHeading').textContent = p.name || p.email;
    $('aSub').textContent = (p.name ? p.email + ' · ' : '') + p.items.length + (p.items.length === 1 ? ' interview' : ' interviews');
    p.items.forEach(function (i) {
      const w = el('div', 'co-app-item');
      const h = el('div', 'co-app-head');
      const t = el('div');
      t.append(el('strong', null, i.a.title), el('span', 'co-sub', ' ' + i.a.role));
      const go2 = el('button', 'btn btn-teal btn-sm', 'Open interview'); go2.type = 'button';
      go2.addEventListener('click', () => openReview(i.a));
      h.append(t, go2);
      const row = candidateRow(i.a, p.email, i.s, async function () { await refresh(); openApplicant(p.email, focusCode); });
      if (focusCode && i.a.code === focusCode) row.open = true;
      w.append(h, row);
      list.appendChild(w);
    });
  }

  /* ---------- loading ---------- */
  // Fetches everything again without showing the loading screen.
  async function refresh() {
    mine = await A.listMine(user.uid);
    try { codes = await A.listCodes(user.uid); } catch (e) { codes = {}; }
    await loadSessions();
    renderAll();
    gradePending();
  }
  async function loadList(target) {
    show('cLoading');
    try { mine = await A.listMine(user.uid); }
    catch (e) { mine = []; $('cLoading').textContent = 'Could not load your interviews. Check your connection and refresh.'; return false; }
    try { codes = await A.listCodes(user.uid); } catch (e) { codes = {}; }
    renderAll();
    show(target || 'cDashView');
    await loadSessions();   // the participants, scores and stats
    renderAll();
    gradePending();
    return true;
  }
  // After a refresh: go back to the page the user was on.
  function restore() {
    if (new URLSearchParams(window.location.search).get('billing')) return;
    const i = START.indexOf('/'), k = i < 0 ? START : START.slice(0, i), rest = i < 0 ? '' : START.slice(i + 1);
    const find = () => mine.filter((x) => x.code === rest)[0];
    if (['dash', 'interviews', 'analytics', 'participants', 'results'].indexOf(k) !== -1) { if (k !== 'dash') go(k); }
    else if (k === 'create') openEditor(null);
    else if (k === 'settings') { go('settings'); if (['profile', 'team', 'integrations', 'billing'].indexOf(rest) !== -1) setStab(rest); }
    else if (k === 'edit') { const a = find(); if (a) openEditor(a); }
    else if (k === 'review') { const a = find(); if (a) openReview(a); }
    else if (k === 'applicant') { try { openApplicant(decodeURIComponent(rest)); } catch (e) {} }
  }

  /* ---------- send an interview to one participant ---------- */
  const newInviteCode = () => { $('dSendCode').value = A.randomCode(); };
  $('dSendNewCode').addEventListener('click', newInviteCode);
  newInviteCode();
  $('dSend').addEventListener('submit', async function (e) {
    e.preventDefault();
    const msg = $('dSendMsg');
    msg.className = 'ca-msg'; msg.textContent = '';
    const a = mine.filter((x) => x.code === $('dSendInterview').value)[0];
    if (!a) { msg.textContent = 'Create an interview first.'; return; }
    const first = A.cleanName($('dSendFirst').value), last = A.cleanName($('dSendLast').value);
    if (!first || !last) { msg.textContent = 'Enter the participant\'s first and last name.'; (first ? $('dSendLast') : $('dSendFirst')).focus(); return; }
    const p = A.parseEmails($('dSendEmail').value);
    if (p.bad.length || p.good.length !== 1) { msg.textContent = 'Enter one valid email address.'; $('dSendEmail').focus(); return; }
    const email = p.good[0];
    if (a.candidates.indexOf(email) !== -1) {
      msg.append(document.createTextNode(email + ' is already invited to this interview. Their code: '), el('code', null, codeFor(a, email) || '(none yet)'));
      return;
    }
    if (a.candidates.length >= 300) { msg.textContent = 'This interview already has 300 participants.'; return; }
    $('dSendGo').disabled = true;
    try {
      const names = Object.assign({}, a.candidateNames || {}); names[email] = A.cleanName(first + ' ' + last);
      const data = Object.assign({}, a, { candidates: a.candidates.concat(email), candidateNames: names, updatedAt: Date.now() });
      const preset = {}; preset[email] = $('dSendCode').value;
      await A.update(data);
      const have = await A.syncCodes(data, user.uid, codes[a.code], preset);
      await refresh();
      msg.className = 'ca-msg is-ok';
      msg.append(document.createTextNode('Invitation created for ' + first + ' ' + last + ' (' + email + '). Their code: '), el('code', null, have[email] || ''), document.createTextNode(' '), copyBtn(have[email] || '', 'Copy'));
      $('dSendEmail').value = ''; $('dSendFirst').value = ''; $('dSendLast').value = '';
      newInviteCode();
    } catch (err) {
      msg.textContent = 'Could not create the invitation. Check your connection and try again.';
    } finally { $('dSendGo').disabled = !mine.length; }
  });

  /* ---------- editor ---------- */
  const form = $('eForm');

  function renderQs() {
    const ol = $('eQs');
    ol.replaceChildren();
    draftQs.forEach(function (q, i) {
      const li = el('li', 'co-q');
      const ta = el('textarea', 'co-input co-q-text');
      ta.rows = 2; ta.maxLength = 500; ta.value = q;
      ta.setAttribute('aria-label', 'Question ' + (i + 1));
      ta.addEventListener('input', () => { draftQs[i] = ta.value; });
      const tools = el('div', 'co-q-tools');
      const mk = (label, title, fn, disabled) => { const b = el('button', 'co-icon', label); b.type = 'button'; b.title = title; b.setAttribute('aria-label', title + ' (question ' + (i + 1) + ')'); b.disabled = !!disabled; b.addEventListener('click', fn); return b; };
      tools.append(
        mk('↑', 'Move up', () => { [draftQs[i - 1], draftQs[i]] = [draftQs[i], draftQs[i - 1]]; [draftLimits[i - 1], draftLimits[i]] = [draftLimits[i], draftLimits[i - 1]]; renderQs(); }, i === 0),
        mk('↓', 'Move down', () => { [draftQs[i + 1], draftQs[i]] = [draftQs[i], draftQs[i + 1]]; [draftLimits[i + 1], draftLimits[i]] = [draftLimits[i], draftLimits[i + 1]]; renderQs(); }, i === draftQs.length - 1),
        mk('✕', 'Remove', () => { draftQs.splice(i, 1); draftLimits.splice(i, 1); renderQs(); })
      );
      const time = timeSelect(draftLimits[i] || 0, 'Time to answer question ' + (i + 1));
      time.addEventListener('change', () => { draftLimits[i] = parseInt(time.value, 10) || 0; });
      const body = el('div', 'co-q-body');
      body.append(ta, time);
      li.append(el('span', 'mono small co-q-n', String(i + 1)), body, tools);
      ol.appendChild(li);
    });
    $('eCount').textContent = draftQs.length + ' / ' + MAX_Q;
    if (!draftQs.length) ol.appendChild(el('li', 'co-empty', 'No questions yet.'));
  }

  function addQuestions(list) {
    let added = 0;
    list.forEach(function (q) {
      q = String(q || '').trim();
      if (q && draftQs.length < MAX_Q && draftQs.indexOf(q) === -1) { draftQs.push(q); draftLimits.push(defaultLimit()); added++; }
    });
    renderQs();
    if (draftQs.length >= MAX_Q) $('eMsg').textContent = 'A pre-assessment can have up to ' + MAX_Q + ' questions.';
    return added;
  }

  const SEARCH_CAP = 400;
  function renderBank() {
    const role = $('eBankRole').value;
    const q = $('eBankSearch').value.trim().toLowerCase();
    const box = $('eBankList');
    box.replaceChildren();
    let items = [];
    if (q) {
      const seen = new Set();
      Object.keys(BANK).forEach(function (k) {
        BANK[k].forEach(function (text) { if (text.toLowerCase().indexOf(q) !== -1 && !seen.has(text)) { seen.add(text); items.push({ text: text, src: k }); } });
      });
    } else {
      items = (BANK[role] || []).map((text) => ({ text: text, src: '' }));
      // For a role, also offer every general question after the role's own (the role-specific lists are short).
      if (!Object.prototype.hasOwnProperty.call(THEMES, role) && $('eBankGeneral').checked) {
        const have = new Set(items.map((x) => x.text));
        Object.keys(THEMES).forEach(function (k) {
          if (k.indexOf('All general') === 0) return;
          THEMES[k].forEach(function (text) { if (!have.has(text)) { have.add(text); items.push({ text: text, src: k }); } });
        });
      }
    }
    const total = items.length;
    items = items.slice(0, SEARCH_CAP);
    items.forEach(function (it, i) {
      const id = 'bank' + i;
      const row = el('label', 'co-check');
      row.htmlFor = id;
      const cb = el('input'); cb.type = 'checkbox'; cb.id = id; cb.value = it.text;
      if (draftQs.indexOf(it.text) !== -1) { cb.checked = true; cb.disabled = true; }
      const t = el('span'); t.append(document.createTextNode(it.text));
      if (it.src) t.append(el('em', 'co-src', ' · ' + it.src));
      row.append(cb, t);
      box.appendChild(row);
    });
    if (q && !total) box.appendChild(el('p', 'co-empty', 'No questions match that search.'));
    $('eBankCount').textContent = q ? total + ' match' + (total === 1 ? '' : 'es') + (total > SEARCH_CAP ? ' (showing ' + SEARCH_CAP + ')' : '') : total + ' questions';
  }
  const bankBoxes = () => Array.from($('eBankList').querySelectorAll('input[type=checkbox]:not(:disabled)'));
  $('eBankAll').addEventListener('click', () => bankBoxes().forEach((c) => { c.checked = true; }));
  $('eBankNone').addEventListener('click', () => bankBoxes().forEach((c) => { c.checked = false; }));
  $('eBankSearch').addEventListener('input', renderBank);
  $('eBankGeneral').addEventListener('change', renderBank);

  function pickBankRole(role) {
    const sel = $('eBankRole');
    sel.value = BANK[role] ? role : 'General (behavioral)';
    $('eBankSearch').value = '';
    renderBank();
  }

  function updateCandCount() {
    const p = A.parseParticipants(form.elements.candidates.value);
    $('eCandCount').textContent = p.good.length ? String(p.good.length) : '';
  }

  function openEditor(a, ai) {
    if (!a && !isPro() && mine.length >= FREE_TEMPLATES) { goUpgrade('The Free plan includes up to ' + FREE_TEMPLATES + ' interview templates, and you have ' + mine.length + '.'); return; }
    editing = a || null;
    $('eMsg').textContent = '';
    $('eHeading').textContent = a ? 'Edit interview' : 'New interview';
    const last = mine[0];
    form.elements.company.value = a ? a.company : (last ? last.company : companyName());
    form.elements.title.value = a ? a.title : '';
    form.elements.role.value = a ? a.role : '';
    form.elements.dueDate.value = a && a.dueDate ? a.dueDate : '';
    form.elements.candidates.value = a ? a.candidates.map((e) => (personName(a, e) ? personName(a, e) + ', ' : '') + e).join('\n') : '';
    draftQs = a ? a.questions.slice() : [];
    draftLimits = draftQs.map((_, i) => (a && a.timeLimits && a.timeLimits[i]) || 0);
    const same = draftLimits.length && draftLimits.every((x) => x === draftLimits[0]);
    $('eDefaultTime').value = a ? (same ? String(draftLimits[0]) : (draftLimits.length ? 'mixed' : String(defTime()))) : String(defTime());
    if (!a) draftLimits = draftQs.map(() => defTime());
    $('eOwn').value = '';
    $('eBank').open = !a;
    renderQs();
    pickBankRole(a ? a.role : '');
    updateCandCount();
    $('eAiText').value = ''; $('eAiMsg').textContent = '';
    $('eAi').open = !!ai;
    show('cEditView'); mark(a ? 'edit/' + a.code : 'create');
    if (ai) $('eAiText').focus();
  }
  form.elements.role.addEventListener('change', function () { if (BANK[this.value.trim()]) pickBankRole(this.value.trim()); });
  form.elements.candidates.addEventListener('input', updateCandCount);
  $('eBankRole').addEventListener('change', renderBank);
  $('eAddOwn').addEventListener('click', function () {
    $('eMsg').textContent = '';
    if (addQuestions([$('eOwn').value])) $('eOwn').value = '';
    $('eOwn').focus();
  });
  $('eBankAdd').addEventListener('click', function () {
    $('eMsg').textContent = '';
    const picked = Array.from($('eBankList').querySelectorAll('input:checked:not(:disabled)')).map((c) => c.value);
    if (!picked.length) { $('eMsg').textContent = 'Tick the questions you want to add first.'; return; }
    addQuestions(picked);
    renderBank();
  });
  $('eAiGo').addEventListener('click', async function () {
    const msg = $('eAiMsg'), btn = this;
    msg.textContent = '';
    const text = $('eAiText').value.trim();
    const role = form.elements.role.value.trim();
    if (!text && !role) { msg.textContent = 'Describe the role, skills, or paste a job description first (or fill in the Role above).'; $('eAiText').focus(); return; }
    if (!window.AIIC_AUTH || !AIIC_AUTH.auth || !AIIC_AUTH.auth.currentUser) { msg.textContent = 'Please log in again.'; return; }
    btn.disabled = true; btn.textContent = 'Generating…';
    try {
      const token = await AIIC_AUTH.auth.currentUser.getIdToken();
      const res = await fetch('/api/interviewer', {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Firebase-Token': token },
        body: JSON.stringify({ mode: 'generate', role: role, description: text, count: parseInt($('eAiCount').value, 10) || 8 })
      });
      if (res.status === 429) { msg.textContent = 'You have reached today\'s AI limit. It resets tomorrow.'; return; }
      if (!res.ok) { msg.textContent = 'The AI could not generate questions right now (' + res.status + '). Please try again, or add questions manually.'; return; }
      const out = await res.json();
      const qs = Array.isArray(out.questions) ? out.questions : [];
      if (!qs.length) { msg.textContent = 'The AI did not return any questions. Try describing the role in more detail.'; return; }
      addQuestions(qs);
      msg.textContent = 'Added ' + qs.length + ' questions below. Edit, reorder or remove any of them.';
    } catch (e) { msg.textContent = 'Could not reach the AI. Check your connection and try again.'; }
    finally { btn.disabled = false; btn.textContent = 'Generate questions'; }
  });
  document.querySelectorAll('.co-back').forEach((b) => b.addEventListener('click', () => { show(backTo); }));

  form.addEventListener('submit', async function (e) {
    e.preventDefault();
    const msg = $('eMsg');
    msg.textContent = '';
    const f = form.elements;
    const company = f.company.value.trim(), title = f.title.value.trim(), role = f.role.value.trim();
    const kept = draftQs.map((q, i) => ({ q: q.trim(), t: draftLimits[i] || 0 })).filter((x) => x.q);
    const questions = kept.map((x) => x.q);
    const emails = A.parseParticipants(f.candidates.value);
    if (!company) { msg.textContent = 'Enter your company name.'; f.company.focus(); return; }
    if (!title) { msg.textContent = 'Give the pre-assessment a title.'; f.title.focus(); return; }
    if (!role) { msg.textContent = 'Enter the role you are hiring for.'; f.role.focus(); return; }
    if (!questions.length) { msg.textContent = 'Add at least one question.'; return; }
    if (emails.bad.length) { msg.textContent = 'Each line needs an email (First Last, email). Check: ' + emails.bad.slice(0, 5).join(', '); f.candidates.focus(); return; }
    if (!emails.good.length) { msg.textContent = 'Add at least one candidate email.'; f.candidates.focus(); return; }

    const data = {
      code: editing ? editing.code : A.newId(), ownerUid: user.uid, ownerEmail: (user.email || '').toLowerCase(),
      company: company, title: title, role: role, questions: questions.slice(0, MAX_Q), timeLimits: kept.map((x) => x.t).slice(0, MAX_Q), candidates: emails.good.slice(0, 300), candidateNames: emails.names, dueDate: /^\d{4}-\d{2}-\d{2}$/.test(f.dueDate.value) ? f.dueDate.value : '',
      aiScoring: editing && typeof editing.aiScoring === 'boolean' ? editing.aiScoring : aiScoringDefault(),
      format: editing && editing.format ? editing.format : formatDefault(),
      createdAt: editing ? editing.createdAt : Date.now(), updatedAt: Date.now()
    };
    $('eSave').disabled = true;
    try {
      if (editing) await A.update(data);
      else await A.create(data);
      // Every candidate gets their own personal code.
      await A.syncCodes(data, user.uid, codes[data.code]);
      await loadList('cListView');
    } catch (err) {
      msg.textContent = err && err.code === 'permission-denied'
        ? 'Could not save: the database rules do not allow this account yet. (Site owner: publish the latest firestore.rules in the Firebase console.)'
        : 'Could not save. Check your connection and try again.';
    } finally { $('eSave').disabled = false; }
  });

  /* ---------- review ---------- */
  function tile(label, value) {
    const d = el('div', 'iv-score');
    d.append(el('span', 'iv-score-n', String(value)), el('span', 'iv-score-l mono small', label));
    return d;
  }

  function answerBox(r) {
    const box = el('div', 'hist-answer');
    const head = el('div', 'co-ans-head');
    head.append(el('p', 'hist-q', r.q), hasGrade(r) ? el('strong', 'iv-chip grade-' + r.grade, r.grade) : el('strong', 'iv-chip grade-pending', '…'));
    box.append(head, el('p', r.kind === 'code' ? 'hist-a hist-code' : 'hist-a', r.a));
    if (r.kind === 'code' && r.s && r.s.tests) box.appendChild(el('p', 'mono small hist-m', 'Tests passed ' + r.s.tests.passed + '/' + r.s.tests.total));
    if (r.feedback && !isPro()) {
      box.appendChild(el('p', 'mono small hist-m', 'Detailed AI feedback and tips to improve are part of the Pro plan.'));
    } else if (r.feedback) {
      box.appendChild(el('p', 'hist-a', r.feedback));
      if (r.improve) box.appendChild(el('p', 'hist-a', 'To improve: ' + r.improve));
    } else {
      box.appendChild(el('p', 'mono small hist-m', hasGrade(r) ? '' : 'Not graded yet. The AI grade appears here once it has reviewed this answer.'));
    }
    return box;
  }

  // One candidate's row: status, grade, AI summary and every answer. s is their session, or null if they have not started.
  /* ---------- real grades: ask the server to have the AI grade finished answers that were left ungraded ---------- */
  const gradeState = {};      // '<code>__<uid>' -> 'running' | 'tried'
  let gradeChain = Promise.resolve();
  // Shows the view the address bar names again, so new grades appear (used after grading finishes).
  function reopenCurrent() {
    const h = window.location.hash.replace(/^#/, ''), i = h.indexOf('/'), k = i < 0 ? h : h.slice(0, i), rest = i < 0 ? '' : h.slice(i + 1);
    if (k === 'review') { const a = mine.filter((x) => x.code === rest)[0]; if (a) openReview(a); }
    else if (k === 'applicant') { try { openApplicant(decodeURIComponent(rest)); } catch (e) {} }
  }
  function gradeOne(a, s, manual) {
    const key = a.code + '__' + s.uid;
    if (gradeState[key] === 'running') return gradeChain;
    gradeState[key] = 'running';
    gradeChain = gradeChain.then(async function () {
      try {
        const token = await AIIC_AUTH.auth.currentUser.getIdToken();
        await fetch('/api/grade-session', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Firebase-Token': token }, body: JSON.stringify({ code: a.code, uid: s.uid }) });
      } catch (e) { /* shown as "Not graded yet"; the Grade with AI button tries again */ }
      gradeState[key] = 'tried';
      try { await loadSessions(); renderAll(); reopenCurrent(); } catch (e) {}
    });
    return gradeChain;
  }
  // Every finished candidate whose answers have no AI grade yet is graded once per visit.
  function gradePending() {
    let n = 0;
    mine.forEach((a) => (sessionsByCode[a.code] || []).forEach(function (s) {
      if (s && s.uid && s.complete && s.results && s.results.length && !fullyGraded(s) && !gradeState[a.code + '__' + s.uid] && n < 25) { n++; gradeOne(a, s); }
    }));
  }

  // The company's decision for this candidate's current attempt, or null (a retake starts fresh).
  function decisionFor(code, s) {
    const d = s && s.uid ? decisions[code + '__' + s.uid] : null;
    if (!d) return null;
    // It belongs to this attempt if it names the attempt, or if it was made after the attempt started.
    // A retake starts a new attempt later than the old decision, so the old decision no longer shows.
    const started = Number(s.date) || 0;
    if (d.sessionDate != null && Number(d.sessionDate) === started) return d;
    const at = Number(d.at) || 0;
    return !started || at >= started ? d : null;
  }
  // Deletes a participant who has been decided on: they leave the interview (code, answers and decision are removed).
  // A passed participant is only deleted after the company confirms it already emailed them the next step.
  async function deleteParticipant(a, email, s, onDone) {
    const d = decisionFor(a.code, s);
    if (!d) return;
    const who = personName(a, email) || (s && s.name) || email;
    const sure = d.decision === 'pass'
      ? confirm('Have you already emailed ' + who + ' about the next step?\n\nPress OK if you have. ' + who + ' will then be deleted, along with their answers and code. This cannot be undone.\n\nPress Cancel to keep them for now.')
      : confirm('Are you sure you want to delete ' + who + '?\n\nTheir answers and code will be removed. This cannot be undone.');
    if (!sure) return;
    try {
      if (a.candidates.indexOf(email) !== -1) {
        const names = Object.assign({}, a.candidateNames); delete names[email];
        const data = Object.assign({}, a, { candidates: a.candidates.filter((e) => e !== email), candidateNames: names, updatedAt: Date.now() });
        await A.update(data);
        await A.syncCodes(data, user.uid, codes[a.code]);   // removes their code
      }
      await A.resetSession(a.code, s.uid);
      try {   // tidy up the saved decision (it is only ever written by the server)
        const token = await AIIC_AUTH.auth.currentUser.getIdToken();
        await fetch('/api/decision', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Firebase-Token': token }, body: JSON.stringify({ code: a.code, uid: s.uid, decision: 'clear' }) });
      } catch (e) {}
      delete decisions[a.code + '__' + s.uid];
      await refresh();
      if (onDone) onDone();
    } catch (err) {
      alert(err && err.code === 'permission-denied' ? 'Could not delete: the database rules do not allow it. (Site owner: publish the latest firestore.rules in the Firebase console.)' : 'Could not delete ' + who + '. Check your connection and try again.');
    }
  }
  // Pass and Fail buttons. Fail also emails the candidate (once); Pass only records the decision.
  function decisionBar(a, s, email, shown, onDone) {
    const wrap = el('div', 'co-decide co-pad');
    wrap.appendChild(el('strong', 'co-decide-l', 'Your decision'));
    const pass = el('button', 'btn-pass', 'Pass'), fail = el('button', 'btn-fail', 'Fail');
    pass.type = fail.type = 'button';
    const del = el('button', 'btn btn-ghost btn-sm co-danger co-decide-del', 'Delete participant'); del.type = 'button';
    del.addEventListener('click', () => deleteParticipant(a, email, s, onDone));
    const note = el('span', 'co-decide-note'); note.setAttribute('role', 'status');
    const who = shown || email;
    function paint(msg) {
      const d = decisionFor(a.code, s);
      del.classList.toggle('hidden', !d);   // deleting is offered once a decision has been made
      pass.classList.toggle('is-on', !!d && d.decision === 'pass'); fail.classList.toggle('is-on', !!d && d.decision === 'fail');
      pass.textContent = (d && d.decision === 'pass' ? '✓ ' : '') + 'Pass'; fail.textContent = (d && d.decision === 'fail' ? '✓ ' : '') + 'Fail';
      note.textContent = msg || (!d ? (decisionsErr === 'rules' ? 'Earlier decisions cannot be shown: publish the latest firestore.rules in the Firebase console. ' : '') + 'Pass or fail this candidate. Failing sends them a kind email that you will not be moving forward.'
        : d.decision === 'pass' ? 'Marked as passed. Nothing was sent, so you can email them the next step yourself.'
        : 'Marked as failed' + (d.emailedAt ? '. An email was sent to ' + email + '.' : '. The email has not been sent yet. Click Fail to try again.'));
    }
    async function send(decision) {
      const cur = decisionFor(a.code, s);
      if (decision === 'fail') {
        if (cur && cur.decision === 'fail' && cur.emailedAt) { paint(); return; }   // already failed and emailed
        if (!confirm('Mark ' + who + ' as failed?\n\nAn email will be sent to ' + email + ' to tell them you will not be moving forward with their application.')) return;
      }
      pass.disabled = fail.disabled = true;
      note.textContent = decision === 'fail' ? 'Saving and sending the email…' : 'Saving…';
      try {
        const token = await AIIC_AUTH.auth.currentUser.getIdToken();
        const res = await fetch('/api/decision', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Firebase-Token': token }, body: JSON.stringify({ code: a.code, uid: s.uid, decision: decision }) });
        let body = {}; try { body = await res.json(); } catch (e) {}
        if (!res.ok) { paint(res.status === 429 ? 'Too many decisions today. Try again tomorrow.' : 'Could not save the decision. Check your connection and try again.'); return; }
        decisions[a.code + '__' + s.uid] = { decision: decision, sessionDate: typeof s.date === 'number' ? s.date : 0, emailedAt: body.emailed ? (Date.now() || 1) : 0, email: email };
        renderParticipants();   // the Decision column
        if (decision === 'fail' && body.emailError === 'not_configured') paint('Marked as failed, but the email was not sent: email is not set up on the server yet. (Site owner: see Email in the README.)');
        else if (decision === 'fail' && body.emailError) paint('Marked as failed, but the email could not be sent. Click Fail to try again.');
        else paint();
      } catch (e) { paint('Could not reach the server. Check your connection and try again.'); }
      finally { pass.disabled = fail.disabled = false; }
    }
    pass.addEventListener('click', () => send('pass'));
    fail.addEventListener('click', () => send('fail'));
    paint();
    wrap.append(pass, fail, del, note);
    return wrap;
  }

  function candidateRow(a, email, s, onReset) {
    const d = el('details', 'hist-item');
    const sum = el('summary');
    const who = el('span');
    const status = !s ? 'Not started' : s.complete ? 'Completed ' + fmtDate(s.date) : 'In progress · ' + s.results.length + ' of ' + s.total + ' answered';
    const shown = personName(a, email) || (s && s.name) || '';
    who.append(el('strong', null, shown || email), el('span', 'co-sub', ' ' + (shown ? email + ' · ' : '') + status));
    sum.appendChild(who);
    if (s && s.complete && s.results && s.results.length) {
      if (fullyGraded(s)) { const g = G.POINTS[s.grade] !== undefined ? s.grade : G.overall(s.results); sum.appendChild(el('strong', 'iv-chip grade-' + g, g)); }
      else sum.appendChild(el('strong', 'iv-chip grade-pending', '…'));   // no automatic F: the grade shows once the AI has graded the answers
    }
    d.appendChild(sum);
    // This candidate's own code, to send to them.
    const myCode = codeFor(a, email);
    const codeLine = el('div', 'co-actions co-actions-left co-pad');
    if (myCode) codeLine.append(el('span', 'co-codebadge mono', myCode), copyBtn(myCode));
    else codeLine.appendChild(el('span', 'small co-hint', 'No code yet. Click Edit, then Save, to create one.'));
    d.appendChild(codeLine);
    if (s && s.complete) d.appendChild(decisionBar(a, s, email, shown, onReset));
    if (!s) {
      d.appendChild(el('p', 'hist-a hist-summary', 'This candidate has not started yet. Send them their code and ask them to open the Pre-assessment page.'));
    } else {
      if (s.overall && s.overall.summary) d.appendChild(el('p', 'hist-a hist-summary', s.overall.summary));
      const lists = el('div', 'iv-twocol co-twocol');
      const mkList = (title, items) => { const w = el('div'); w.appendChild(el('h3', 'mono small iv-h', title)); const ul = el('ul', 'iv-bullets'); (items || []).forEach((t) => ul.appendChild(el('li', null, t))); w.appendChild(ul); return w; };
      if (!isPro() && s.overall && ((s.overall.strengths || []).length || (s.overall.focus || []).length)) {
        const up = el('p', 'mono small hist-m co-pad', 'Strengths, areas to improve and detailed feedback on each answer are part of the Pro plan. ');
        const ub = el('button', 'btn btn-teal btn-sm', 'Upgrade to Pro'); ub.type = 'button';
        ub.addEventListener('click', () => goUpgrade('Advanced AI feedback is a Pro feature.'));
        up.appendChild(ub); d.appendChild(up);
      } else if (s.overall && ((s.overall.strengths || []).length || (s.overall.focus || []).length)) {
        lists.append(mkList('Strengths', s.overall.strengths), mkList('Areas to improve', s.overall.focus));
        d.appendChild(lists);
      }
      (s.results || []).forEach((r) => d.appendChild(answerBox(r)));
      const actions = el('div', 'co-actions co-actions-left co-pad');
      if (s.complete && !fullyGraded(s)) {
        const gb = el('button', 'btn btn-teal btn-sm', gradeState[a.code + '__' + s.uid] === 'running' ? 'Grading…' : 'Grade with AI'); gb.type = 'button';
        gb.disabled = gradeState[a.code + '__' + s.uid] === 'running';
        gb.addEventListener('click', () => gradeOne(a, s, true));
        actions.appendChild(gb);
      }
      const reset = el('button', 'btn btn-ghost btn-sm co-danger', 'Let them retake'); reset.type = 'button';
      reset.addEventListener('click', async function () {
        if (!confirm('Delete ' + email + '\'s answers so they can take the pre-assessment again?')) return;
        reset.disabled = true;
        try { await A.resetSession(a.code, s.uid); onReset(); }
        catch (e) { reset.disabled = false; alert('Could not reset it. Please try again.'); }
      });
      actions.appendChild(reset);
      d.appendChild(actions);
    }
    return d;
  }

  async function openReview(a) {
    show('cReviewView'); mark('review/' + a.code);
    $('rHeading').textContent = a.title;
    $('rSub').textContent = a.role + ' · ' + a.questions.length + ' questions';
    $('rList').replaceChildren();
    $('rStats').replaceChildren();
    $('rLoading').classList.remove('hidden');
    $('rLoading').textContent = 'Loading sessions…';
    let sessions;
    try { sessions = await A.sessionsFor(a.code); }
    catch (e) { $('rLoading').textContent = 'Could not load sessions. Check your connection and try again.'; return; }
    $('rLoading').classList.add('hidden');
    sessionsByCode[a.code] = sessions; renderSide();
    gradePending();

    const byEmail = {};
    sessions.forEach((s) => { byEmail[s.email] = s; });
    const emails = a.candidates.concat(sessions.map((s) => s.email).filter((e) => a.candidates.indexOf(e) === -1));
    const done = sessions.filter((s) => s.complete);
    $('rStats').append(
      tile('Invited', a.candidates.length),
      tile('Completed', done.length),
      tile('In progress', sessions.length - done.length),
      tile('Not started', a.candidates.filter((e) => !byEmail[e]).length)
    );

    // Completed first, best grade first; then in progress; then not started.
    const rank = (e) => { const s = byEmail[e]; return !s ? 0 : s.complete ? 100 + (fullyGraded(s) ? G.POINTS[G.POINTS[s.grade] !== undefined ? s.grade : G.overall(s.results)] : 0) : 50; };
    emails.sort((x, y) => rank(y) - rank(x));

    emails.forEach((email) => $('rList').appendChild(candidateRow(a, email, byEmail[email], () => openReview(mine.filter((x) => x.code === a.code)[0] || a))));
    if (!emails.length) $('rList').appendChild(el('p', 'co-empty', 'No candidates yet. Add their emails with Edit.'));
  }


  /* ---------- company settings ---------- */
  const INDUSTRIES = ['Technology', 'Healthcare', 'Finance & Banking', 'Education', 'Retail & E-commerce', 'Manufacturing', 'Hospitality & Food', 'Legal', 'Construction', 'Transportation & Logistics', 'Media & Entertainment', 'Nonprofit', 'Government', 'Other'];
  const DEFAULT_COLOR = '#4B3BD6';
  const formatDefault = () => ['voice', 'text', 'both'].indexOf(settingsOf().format) >= 0 ? settingsOf().format : 'voice';
  const settingsOf = () => (profile && profile.settings) || {};
  function defTime() { const t = settingsOf().defaultTime; return typeof t === 'number' && TIMES.some((x) => x[0] === t) ? t : 120; }
  function aiScoringDefault() { return settingsOf().aiScoring !== false; }
  const HEX = /^#[0-9a-f]{6}$/i;
  function lighten(hex, k) {
    const n = parseInt(hex.slice(1), 16), ch = [n >> 16 & 255, n >> 8 & 255, n & 255].map((v) => Math.round(v + (255 - v) * k));
    return '#' + ch.map((v) => v.toString(16).padStart(2, '0')).join('');
  }
  function applyColor() {
    const c = isPro() && profile && profile.color && HEX.test(profile.color) ? profile.color : DEFAULT_COLOR;   // custom color is Pro only
    document.body.style.setProperty('--ca-primary', c);
    document.body.style.setProperty('--ca-primary-2', c === DEFAULT_COLOR ? '#6A4DF0' : lighten(c, 0.22));
    document.body.style.setProperty('--ca-soft', lighten(c, 0.9));
  }
  function paintBox(box, big) {
    box.textContent = '';
    if (profile && profile.logo && isPro()) { const img = el('img'); img.src = profile.logo; img.alt = ''; box.appendChild(img); }
    else if (companyName()) box.textContent = companyName().trim()[0].toUpperCase();
    else if (big) box.innerHTML = BUILDING;
  }
  // Free companies can change the company name but not the logo or color.
  function brandLock() {
    const pro = isPro();
    ['sColor', 'sColorHex', 'sLogoChange', 'sLogoFind', 'sLogoRemove'].forEach((id) => { $(id).disabled = !pro || (id === 'sLogoRemove' && !(profile && profile.logo)); });
    $('sBrandNote').classList.toggle('hidden', pro);
    if (!pro) { $('sColor').value = DEFAULT_COLOR; $('sColorHex').value = DEFAULT_COLOR; }
  }
  function fillSettings() {
    const p = profile || {};
    $('sName').value = p.name || companyName();
    $('sDesc').value = p.description || '';
    $('sSite').value = p.website || '';
    const ind = $('sIndustry');
    if (!ind.options.length) {
      const none = el('option', null, 'Select an industry'); none.value = ''; ind.appendChild(none);
      INDUSTRIES.forEach((i) => { const o = el('option', null, i); o.value = i; ind.appendChild(o); });
    }
    ind.value = p.industry || '';
    const col = p.color && HEX.test(p.color) ? p.color : DEFAULT_COLOR;
    $('sColor').value = col; $('sColorHex').value = col.toUpperCase();
    $('sAccount').textContent = (user && (user.email || user.name)) || '';
    const tn = teamOf().length;
    $('sTeamSum').textContent = tn ? 'You and ' + tn + (tn === 1 ? ' invited teammate' : ' invited teammates') + '. Add or remove members and set their roles.' : 'Just you for now. Add team members and set their roles.';
    $('sMsg').textContent = '';
    paintBox($('sLogoBox'), true); paintBox($('sLogoPrev'), false);
    $('sLogoRemove').disabled = !(p.logo);
    brandLock();
    setStab('profile');
  }
  const SOON = {};
  function setStab(which) {
    curStab = which; mark('settings/' + which);
    document.querySelectorAll('.ca-stab').forEach((b) => { const on = b.dataset.stab === which; b.classList.toggle('is-active', on); b.setAttribute('aria-selected', on); });
    const soon = SOON[which];
    const integ = which === 'integrations', bill = which === 'billing', team = which === 'team';
    $('sGrid').classList.toggle('hidden', !!soon || integ || bill || team);
    $('sIntegrations').classList.toggle('hidden', !integ);
    $('sBilling').classList.toggle('hidden', !bill);
    $('sTeam').classList.toggle('hidden', !team);
    $('sSoon').classList.toggle('hidden', !soon);
    $('sSave').classList.toggle('hidden', !!soon || integ || bill || team);
    $('sMsg').classList.toggle('hidden', !!soon || integ || bill || team);
    if (integ) fillIntegrations();
    if (bill) fillBilling();
    if (team) fillTeam();
    if (soon) { $('sSoonTitle').textContent = soon[0]; $('sSoonText').textContent = soon[1]; }
  }
  document.querySelectorAll('.ca-stab').forEach((b) => b.addEventListener('click', () => setStab(b.dataset.stab)));

  $('anUpgrade').addEventListener('click', () => { go('settings'); setStab('billing'); });
  $('sBrandUp').addEventListener('click', () => goUpgrade('Custom branding is a Pro feature.'));
  $('sColor').addEventListener('input', function () { $('sColorHex').value = this.value.toUpperCase(); });
  $('sColorHex').addEventListener('input', function () { if (HEX.test(this.value.trim())) $('sColor').value = this.value.trim(); });

  // Shrinks a chosen logo to a small data URL (so it can live in the company's Firestore document).
  function readLogo(file) {
    return new Promise(function (resolve, reject) {
      if (!/^image\//.test(file.type)) return reject(new Error('Choose an image file (PNG, JPG, WebP or GIF).'));
      if (file.size > 8 * 1024 * 1024) return reject(new Error('That file is too large. Use one under 8 MB.'));
      const url = URL.createObjectURL(file), img = new Image();
      img.onload = function () {
        URL.revokeObjectURL(url);
        for (const max of [192, 128, 96]) {
          const k = Math.min(1, max / Math.max(img.width, img.height)), c = document.createElement('canvas');
          c.width = Math.max(1, Math.round(img.width * k)); c.height = Math.max(1, Math.round(img.height * k));
          c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
          const out = c.toDataURL('image/png');
          if (out.length <= 70000) return resolve(out);
        }
        reject(new Error('That logo is too detailed to save. Try a simpler or smaller image.'));
      };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('That image could not be read.')); };
      img.src = url;
    });
  }
  const say = (t, ok) => { const m = $('sMsg'); m.className = 'ca-msg' + (ok ? ' is-ok' : ''); m.textContent = t; };
  function logoChanged() { persist(profile); renderBrand(); paintBox($('sLogoBox'), true); paintBox($('sLogoPrev'), false); $('sLogoRemove').disabled = !profile.logo; }
  $('sLogoChange').addEventListener('click', () => $('sLogoFile').click());
  $('sLogoFile').addEventListener('change', async function () {
    const f = this.files[0]; this.value = '';
    if (!f) return;
    try {
      const logo = await readLogo(f);
      profile = Object.assign({}, profile, { logo: logo, logoSource: 'upload', logoTried: true, name: (profile && profile.name) || $('sName').value.trim() || companyName() });
      if (!profile.name) { say('Enter a company name first.', false); delete profile.logo; return; }
      logoChanged(); say('Logo updated.', true);
    } catch (err) { say(err.message, false); }
  });
  $('sLogoRemove').addEventListener('click', function () {
    if (!profile || !profile.logo) return;
    profile = Object.assign({}, profile, { logoTried: true }); delete profile.logo; delete profile.logoSource;
    logoChanged(); say('Logo removed.', true);
  });
  $('sLogoFind').addEventListener('click', async function () {
    const name = $('sName').value.trim() || companyName();
    if (!name) { say('Enter a company name first.', false); return; }
    this.disabled = true; say('Looking for your logo…', true);
    try {
      profile = Object.assign({}, profile, { name: (profile && profile.name) || name });
      if (profile.logoSource === 'upload') { delete profile.logoSource; }
      const found = await autoLogo(profile.name);
      paintBox($('sLogoBox'), true); paintBox($('sLogoPrev'), false); $('sLogoRemove').disabled = !(profile && profile.logo);
      say(found ? 'Logo found.' : 'No logo was found for that name. You can upload one with Change Logo.', found);
    } finally { this.disabled = false; }
  });

  function cleanSite(v) {
    v = v.trim();
    if (!v) return '';
    if (!/^https?:\/\//i.test(v)) v = 'https://' + v;
    try { const u = new URL(v); if (!/^https?:$/.test(u.protocol) || u.hostname.indexOf('.') === -1) return null; return u.href.replace(/\/$/, '').slice(0, 200); } catch (e) { return null; }
  }
  $('sSave').addEventListener('click', async function () {
    const name = $('sName').value.trim();
    if (!name) { say('Enter your company name.', false); $('sName').focus(); return; }
    const site = cleanSite($('sSite').value);
    if (site === null) { say('That website does not look right. Try something like https://yourcompany.com.', false); $('sSite').focus(); return; }
    const hex = $('sColorHex').value.trim();
    if (!HEX.test(hex)) { say('Use a color code like #4B3BD6.', false); $('sColorHex').focus(); return; }
    const renamed = !profile || profile.name !== name;
    const next = Object.assign({}, profile, {
      name: name, description: $('sDesc').value.trim().slice(0, 400), website: site, industry: $('sIndustry').value,
      color: (isPro() ? hex : ((profile && profile.color) || DEFAULT_COLOR)).toUpperCase(), settings: settingsOf()
    });
    if (renamed && next.logoSource !== 'upload') { delete next.logo; delete next.logoSource; delete next.logoTried; }
    profile = next;
    this.disabled = true;
    try {
      await persist(profile);
      applyColor(); renderBrand(); say('Saved.', true);
      if (renamed && profile.logoSource !== 'upload') autoLogo(name).then(() => { paintBox($('sLogoBox'), true); paintBox($('sLogoPrev'), false); $('sLogoRemove').disabled = !(profile && profile.logo); });
    } finally { this.disabled = false; }
  });
  $('sManageTeam').addEventListener('click', () => { setStab('team'); window.scrollTo(0, 0); });
  $('sLogout').addEventListener('click', () => { AIIC_AUTH.signOut().then(() => { window.location.href = '/company'; }); });





  /* ---------- analytics ---------- */
  const STRONG = 85, POTENTIAL = 70;
  const outcomeOf = (n) => n >= STRONG ? 'strong' : n >= POTENTIAL ? 'potential' : 'no';
  const OUTCOME = { strong: ['Strong Match', 'is-strong'], potential: ['Potential Match', 'is-pot'], no: ['Not a Match', 'is-no'] };
  const SVGNS = 'http://www.w3.org/2000/svg';
  const s_el = (tag, attrs) => { const n = document.createElementNS(SVGNS, tag); Object.keys(attrs || {}).forEach((k) => n.setAttribute(k, attrs[k])); return n; };

  function anStats(from, to) {
    const made = mine.filter((a) => (a.createdAt || 0) >= from && (a.createdAt || 0) < to);
    const invites = made.reduce((n, a) => n + a.candidates.length, 0);
    const done = rows().filter((r) => r.s && r.s.complete && doneAt(r.s) >= from && doneAt(r.s) < to);
    const scores = done.map((r) => scoreOf(r.s)).filter((n) => n != null);
    return { created: made.length, invites: invites, completed: done.length, rate: invites ? Math.min(100, Math.round(done.length / invites * 100)) : null, score: avg(scores) == null ? null : Math.round(avg(scores)), done: done };
  }
  function anCards(cur, prev) {
    const host = $('anStats'); host.replaceChildren();
    const defs = [
      ['people', 'Interviews Created', String(cur.created), cur.created, prev && prev.created, 'pct'],
      ['clock', 'Invites Sent', String(cur.invites), cur.invites, prev && prev.invites, 'pct'],
      ['check', 'Completed Interviews', String(cur.completed), cur.completed, prev && prev.completed, 'pct'],
      ['bars', 'Completion Rate', cur.rate == null ? '—' : cur.rate + '%', cur.rate, prev && prev.rate, 'pp'],
      ['bars', 'Average Score', cur.score == null ? '—' : cur.score + '%', cur.score, prev && prev.score, 'pp']
    ];
    defs.forEach(function (d) {
      const card = el('div', 'ca-stat');
      const ic = el('div', 'ca-stat-ic'); ic.appendChild(icon(d[0]));
      const body = el('div', 'ca-stat-body'); body.append(el('div', 'ca-stat-n', d[2]), el('div', 'ca-stat-l', d[1]));
      card.append(ic, body);
      if (d[3] != null && d[4] != null && d[4] !== undefined) {
        const delta = d[5] === 'pp' ? d[3] - d[4] : (d[4] ? Math.round((d[3] - d[4]) / d[4] * 100) : null);
        if (delta) card.appendChild(el('span', 'ca-delta' + (delta < 0 ? ' is-bad' : ''), (delta > 0 ? '↑ +' : '↓ ') + delta + (d[5] === 'pp' ? ' pp' : '%')));
      }
      host.appendChild(card);
    });
  }

  function niceMax(n) { if (n <= 5) return 5; const p = Math.pow(10, Math.floor(Math.log10(n))), f = n / p; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p; }
  function drawChart(from, now) {
    const box = $('anChart'); box.replaceChildren();
    const sentEv = mine.filter((a) => a.createdAt).map((a) => [a.createdAt, a.candidates.length]);
    const doneEv = rows().filter((r) => r.s && r.s.complete).map((r) => [doneAt(r.s), 1]);
    const all = sentEv.concat(doneEv).filter((e) => e[0] > 0);
    if (!all.length) { box.appendChild(el('p', 'ca-empty', 'No interview activity yet.')); return; }
    const start = from || Math.min.apply(null, all.map((e) => e[0]));
    const DAY = 86400000, startDay = Math.floor(start / DAY) * DAY, totalDays = Math.max(1, Math.ceil((now - startDay) / DAY));
    const step = totalDays > 95 ? 7 : 1, n = Math.ceil(totalDays / step) + 1;
    const sent = new Array(n).fill(0), done = new Array(n).fill(0);
    const put = (arr, ev) => ev.forEach(function (e) { if (e[0] < startDay) { arr[0] += e[1]; return; } const i = Math.min(n - 1, Math.floor((e[0] - startDay) / DAY / step)); arr[i] += e[1]; });
    put(sent, sentEv); put(done, doneEv);
    for (let i = 1; i < n; i++) { sent[i] += sent[i - 1]; done[i] += done[i - 1]; }
    const W = 640, H = 270, L = 44, R = 14, T = 14, B = 34, pw = W - L - R, ph = H - T - B;
    const max = niceMax(Math.max(sent[n - 1], done[n - 1], 1));
    const X = (i) => L + (n === 1 ? 0 : pw * i / (n - 1)), Y = (v) => T + ph - ph * v / max;
    const svgEl = s_el('svg', { viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': 'Invites sent and interviews completed over time', class: 'ca-chart-svg' });
    for (let k = 0; k <= 5; k++) {
      const v = max * k / 5, y = Y(v);
      svgEl.appendChild(s_el('line', { x1: L, x2: W - R, y1: y, y2: y, stroke: '#E4E6F2', 'stroke-width': 1 }));
      const t = s_el('text', { x: L - 8, y: y + 4, 'text-anchor': 'end', class: 'ca-ax' }); t.textContent = String(Math.round(v)); svgEl.appendChild(t);
    }
    const labels = Math.min(7, n);
    for (let k = 0; k < labels; k++) {
      const i = labels === 1 ? 0 : Math.round((n - 1) * k / (labels - 1));
      const d = new Date(startDay + i * step * DAY);
      const t = s_el('text', { x: X(i), y: H - 10, 'text-anchor': k === 0 ? 'start' : k === labels - 1 ? 'end' : 'middle', class: 'ca-ax' });
      t.textContent = d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }); svgEl.appendChild(t);
    }
    const line = (arr, color, op) => {
      const pts = arr.map((v, i) => X(i) + ',' + Y(v)).join(' ');
      svgEl.appendChild(s_el('polygon', { points: X(0) + ',' + Y(0) + ' ' + pts + ' ' + X(n - 1) + ',' + Y(0), fill: color, opacity: op * 0.25 }));
      svgEl.appendChild(s_el('polyline', { points: pts, fill: 'none', stroke: color, 'stroke-width': 2.5, 'stroke-linejoin': 'round', 'stroke-linecap': 'round', opacity: op }));
      if (n <= 32) arr.forEach((v, i) => svgEl.appendChild(s_el('circle', { cx: X(i), cy: Y(v), r: 3.2, fill: '#FFFFFF', stroke: color, 'stroke-width': 2, opacity: op })));
    };
    line(sent, 'var(--ca-primary)', 1); line(done, 'var(--ca-primary-2)', 0.65);
    box.appendChild(svgEl);
  }

  function drawDonut(done) {
    const box = $('anDonut'); box.replaceChildren();
    const counts = { strong: 0, potential: 0, no: 0 };
    done.forEach((r) => { const sc = scoreOf(r.s); if (sc != null) counts[outcomeOf(sc)]++; });
    const total = counts.strong + counts.potential + counts.no;
    if (!total) { box.appendChild(el('p', 'ca-empty', 'No completed interviews in this period.')); return; }
    const R = 70, C = 2 * Math.PI * R, svgEl = s_el('svg', { viewBox: '0 0 200 200', class: 'ca-donut', role: 'img', 'aria-label': 'Candidate outcomes' });
    const colors = { strong: 'var(--ca-primary)', potential: 'var(--ca-primary-2)', no: 'var(--ca-soft-2, #D9D2FF)' };
    let off = 0;
    ['strong', 'potential', 'no'].forEach(function (k) {
      if (!counts[k]) return;
      const len = C * counts[k] / total;
      svgEl.appendChild(s_el('circle', { cx: 100, cy: 100, r: R, fill: 'none', stroke: colors[k], 'stroke-width': 28, 'stroke-dasharray': len + ' ' + (C - len), 'stroke-dashoffset': -off, transform: 'rotate(-90 100 100)' }));
      off += len;
    });
    const t1 = s_el('text', { x: 100, y: 104, 'text-anchor': 'middle', class: 'ca-donut-n' }); t1.textContent = String(total);
    const t2 = s_el('text', { x: 100, y: 126, 'text-anchor': 'middle', class: 'ca-donut-l' }); t2.textContent = 'Completed';
    svgEl.append(t1, t2);
    const legend = el('ul', 'ca-donut-legend');
    ['strong', 'potential', 'no'].forEach(function (k) {
      const li = el('li'); const sw = el('i'); sw.style.background = colors[k];
      li.append(sw, document.createTextNode(OUTCOME[k][0] + ' (' + Math.round(counts[k] / total * 100) + '%)')); legend.appendChild(li);
    });
    box.append(svgEl, legend);
  }

  function drawRoles(from, to) {
    const box = $('anRoles'); box.replaceChildren();
    const data = mine.map(function (a) {
      const ss = (sessionsByCode[a.code] || []).filter((s) => s.complete && doneAt(s) >= from && doneAt(s) < to);
      const sc = ss.map(scoreOf).filter((n) => n != null);
      const inRange = (a.createdAt || 0) >= from && (a.createdAt || 0) < to;
      return { a: a, invites: a.candidates.length, completed: ss.length, rate: a.candidates.length ? Math.min(100, Math.round(ss.length / a.candidates.length * 100)) : null, score: sc.length ? Math.round(avg(sc)) : null, show: inRange || ss.length > 0 };
    }).filter((x) => x.show).sort((x, y) => y.completed - x.completed);
    const head = el('div', 'ca-an-row is-head'); ['Interview', 'Invites', 'Completed', 'Completion Rate', 'Avg. Score'].forEach((t) => head.appendChild(el('span', null, t))); box.appendChild(head);
    data.forEach(function (d) {
      const row = el('div', 'ca-an-row');
      const nm = el('span', 'ca-an-name'); const ic = el('i', 'ca-an-ic'); ic.appendChild(svg(['M3 8h18v12H3zM9 8V5h6v3M3 13h18'])); nm.append(ic, el('strong', null, d.a.title));
      const rate = el('span'); rate.appendChild(el('b', 'ca-pillv ' + (d.rate == null ? '' : d.rate >= 75 ? 'is-good' : 'is-mid'), d.rate == null ? '—' : d.rate + '%'));
      const sc = el('span'); sc.appendChild(el('b', 'ca-pillv is-score', d.score == null ? '—' : d.score + '%'));
      row.append(nm, el('span', null, String(d.invites)), el('span', null, String(d.completed)), rate, sc);
      box.appendChild(row);
    });
    if (!data.length) box.appendChild(el('p', 'ca-empty', 'No interviews in this period.'));
  }

  function drawTop(done) {
    const box = $('anTop'); box.replaceChildren();
    const list = done.map((r) => ({ r: r, sc: scoreOf(r.s) })).filter((x) => x.sc != null).sort((x, y) => y.sc - x.sc).slice(0, 5);
    const head = el('div', 'ca-an-row is-head ca-an-top'); ['Candidate', 'Interview', 'Score', 'Status'].forEach((t) => head.appendChild(el('span', null, t))); box.appendChild(head);
    list.forEach(function (x) {
      const nm = nameOf(x.r), row = el('div', 'ca-an-row ca-an-top');
      const who = el('span', 'ca-an-name'); const av = el('i', 'ca-av', initialsOf(nm, x.r.email)); av.style.background = avColor(x.r.email); who.append(av, el('strong', null, nm));
      const sc = el('span'); sc.appendChild(el('b', 'ca-pillv is-good', x.sc + '%'));
      const o = OUTCOME[outcomeOf(x.sc)], st = el('span'); st.appendChild(el('b', 'ca-pillv ' + o[1], o[0]));
      row.append(who, el('span', null, x.r.a.role || x.r.a.title), sc, st);
      box.appendChild(row);
    });
    if (!list.length) box.appendChild(el('p', 'ca-empty', 'No scored interviews in this period.'));
  }

  function renderAnalytics() {
    if (!$('anRange')) return;
    const days = parseInt($('anRange').value, 10) || 0;
    const now = Date.now(), span = days * 86400000, from = days ? now - span : 0;
    const cur = anStats(from, now + 1), prev = days ? anStats(now - 2 * span, now - span) : null;
    anCards(cur, prev); drawChart(from, now); drawDonut(cur.done); drawRoles(from, now + 1); drawTop(cur.done);
  }
  $('anRange').addEventListener('change', renderAnalytics);
  $('anAll').addEventListener('click', () => go('results'));

  /* ---------- team & access (a roster for now: invited teammates are recorded as Pending) ---------- */
  const ROLES = {
    admin: { name: 'Company Admin', cls: 'is-admin', access: 'Full access', desc: 'Full access to all features, settings, billing, and team.' },
    recruiter: { name: 'Recruiter', cls: 'is-rec', access: 'Create & manage interviews, view results', desc: 'Create and manage interviews, invite candidates, and view results.' },
    interviewer: { name: 'Interviewer', cls: 'is-int', access: 'Conduct interviews, view candidate results', desc: 'Conduct interviews and view assigned results.' },
    viewer: { name: 'Viewer', cls: 'is-view', access: 'View interviews and results only', desc: 'View interviews and results only (no editing).' }
  };
  const ROLE_ICON = {
    admin: 'M3 8l4 4 5-7 5 7 4-4-2 11H5z',
    recruiter: 'M9 11.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20c.6-3.6 3.2-5.5 6.5-5.5s5.9 1.9 6.5 5.5',
    interviewer: 'M5 5h14a1 1 0 0 1 1 1v9H4V6a1 1 0 0 1 1-1zM2 19h20',
    viewer: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z'
  };
  const MAX_TEAM = 10;   // Pro; the Free plan is just the one company user
  const teamOf = () => (profile && Array.isArray(profile.team) ? profile.team : []);
  const initialsOf = (n, e) => { const w = String(n || e || '?').trim().split(/\s+/); return ((w[0] || '?')[0] + (w.length > 1 ? w[w.length - 1][0] : '')).toUpperCase(); };
  const AV = ['#5B45E6', '#2E7D6B', '#B4541F', '#8A3FB5', '#2B6CB0', '#B0354A'];
  const avColor = (s) => AV[Array.from(String(s)).reduce((n, c) => n + c.charCodeAt(0), 0) % AV.length];
  function saveTeam(patch) {
    profile = Object.assign({}, profile, patch);
    if (!profile.name) profile.name = companyName() || (user && user.name) || 'Company';
    return persist(profile);
  }
  function teamRows() {
    const me = { self: true, name: (user && user.name) || '', email: (user && user.email) || '', role: 'admin', status: 'active' };
    return [me].concat(teamOf().map((m) => Object.assign({}, m, { status: 'pending' })));
  }
  function renderTeam() {
    const q = $('tSearch').value.trim().toLowerCase();
    const all = teamRows();
    $('tCount').textContent = '(' + all.length + ')';
    const list = all.filter((m) => !q || (m.name + ' ' + m.email + ' ' + ROLES[m.role].name).toLowerCase().indexOf(q) !== -1);
    const box = $('tTable'); box.replaceChildren();
    const head = el('div', 'ca-team-row is-head'); ['Name', 'Role', 'Access', 'Status', ''].forEach((t) => head.appendChild(el('span', null, t))); box.appendChild(head);
    list.forEach(function (m) {
      const r = ROLES[m.role];
      const row = el('div', 'ca-team-row');
      const who = el('span', 'ca-team-who');
      const av = el('i', 'ca-av', initialsOf(m.name, m.email)); av.style.background = avColor(m.email || m.name);
      const nm = el('span'); nm.append(el('strong', null, m.name || m.email), el('em', null, m.email));
      who.append(av, nm);
      const role = el('span'); role.appendChild(el('b', 'ca-role ' + r.cls, r.name));
      const st = el('span'); st.appendChild(el('b', 'ca-status ' + (m.status === 'active' ? 'is-active' : 'is-pending'), m.status === 'active' ? 'Active' : 'Pending'));
      const act = el('span', 'ca-team-act');
      if (!m.self) {
        const more = el('button', 'ca-more', '⋯'); more.type = 'button'; more.setAttribute('aria-label', 'Actions for ' + (m.name || m.email)); more.setAttribute('aria-haspopup', 'menu');
        more.addEventListener('click', function (e) {
          e.stopPropagation();
          const items = Object.keys(ROLES).filter((k) => k !== m.role).map((k) => ({ label: 'Make ' + ROLES[k].name, run: () => { saveTeam({ team: teamOf().map((x) => x.email === m.email ? Object.assign({}, x, { role: k }) : x) }); renderTeam(); } }));
          items.push({ label: 'Resend invite', run: () => emailInvite(m.email, m.name) });
          items.push({ label: 'Remove', danger: true, run: () => { if (confirm('Remove ' + (m.name || m.email) + ' from the team?')) { saveTeam({ team: teamOf().filter((x) => x.email !== m.email) }); renderTeam(); } } });
          popMenu(more, row, items);
        });
        act.appendChild(more);
      }
      row.append(who, role, el('span', 'ca-team-acc', r.access), st, act);
      box.appendChild(row);
    });
    if (!list.length) box.appendChild(el('p', 'ca-empty', 'No team members match that search.'));
  }
  function fillTeam() {
    const sel = $('tRole');
    if (!sel.options.length) {
      Object.keys(ROLES).filter((k) => k !== 'admin').forEach((k) => { const o = el('option', null, ROLES[k].name); o.value = k; sel.appendChild(o); });
      const rb = $('tRoles');
      Object.keys(ROLES).forEach(function (k) {
        const r = ROLES[k], row = el('div', 'ca-why-i');
        const ic = el('span', 'ca-int-ic'); ic.appendChild(svg([ROLE_ICON[k]]));
        const t = el('div'); t.append(el('strong', null, r.name), el('span', null, r.desc));
        row.append(ic, t); rb.appendChild(row);
      });
    }
    const acc = (profile && profile.access) || {};
    $('tDomOn').checked = !!acc.domainOn; $('tDom').value = acc.domain || ''; $('tDomRow').classList.toggle('hidden', !acc.domainOn);
    $('tInvMsg').textContent = ''; $('tDomMsg').textContent = ''; $('tInvite').classList.add('hidden'); $('tSearch').value = '';
    $('tInviteBtn').textContent = isPro() ? '+ Invite Member' : '🔒 Invite Member (Pro)';
    renderTeam();
  }
  // Emails the teammate their invitation, which names the role they were given.
  async function emailInvite(email, name) {
    const say = (t, ok) => { const p = $('tInvMsg'); p.className = 'ca-msg' + (ok ? ' is-ok' : ''); p.textContent = t; };
    say('Sending the invitation to ' + email + '…', true);
    try {
      const token = await AIIC_AUTH.auth.currentUser.getIdToken();
      const res = await fetch('/api/team-invite', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Firebase-Token': token }, body: JSON.stringify({ email: email }) });
      if (res.ok) say('Invitation emailed to ' + (name || email) + '.', true);
      else if (res.status === 402) say('Team members are a Pro feature, so no invitation email was sent. Upgrade to Pro to invite your team.', false);
      else if (res.status === 503) say('Saved, but the email was not sent: email sending is not set up on the server yet. (Site owner: see Email in the README.)', false);
      else if (res.status === 429) say('Too many invitation emails today. Try again tomorrow.', false);
      else say('Saved, but the invitation email could not be sent. Use "Resend invite" in the ⋯ menu to try again.', false);
    } catch (e) { say('Saved, but the invitation email could not be sent. Check your connection and use "Resend invite".', false); }
  }
  const cleanDomain = (v) => { v = String(v || '').trim().toLowerCase().replace(/^@/, ''); return /^([a-z0-9-]+\.)+[a-z]{2,}$/.test(v) ? v : ''; };
  $('tSearch').addEventListener('input', renderTeam);
  $('tInviteBtn').addEventListener('click', function () {
    if (!isPro()) { goUpgrade('Team members are a Pro feature. The Free plan is just you, one company user.'); return; }
    $('tInvite').classList.toggle('hidden'); $('tMsg').textContent = '';
    const acc = (profile && profile.access) || {};
    if (acc.domainOn && acc.domain && !$('tEmail').value) $('tEmail').placeholder = 'name@' + acc.domain;
    $('tName').focus();
  });
  $('tInviteCancel').addEventListener('click', () => { $('tInvite').classList.add('hidden'); });
  $('tInvite').addEventListener('submit', async function (e) {
    e.preventDefault();
    const m = $('tMsg'); m.className = 'ca-msg'; m.textContent = '';
    const name = A.cleanName($('tName').value), email = $('tEmail').value.trim().toLowerCase(), role = $('tRole').value;
    if (!name) { m.textContent = 'Enter the teammate\'s full name.'; $('tName').focus(); return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { m.textContent = 'Enter a valid email address.'; $('tEmail').focus(); return; }
    if (teamRows().some((x) => (x.email || '').toLowerCase() === email)) { m.textContent = 'That email is already on the team.'; return; }
    if (teamOf().length + 1 >= MAX_TEAM) { m.textContent = 'The Pro plan includes up to ' + MAX_TEAM + ' team members.'; return; }
    const acc = (profile && profile.access) || {};
    if (acc.domainOn && acc.domain && email.split('@')[1] !== acc.domain) { m.textContent = 'Invites are limited to @' + acc.domain + ' addresses. Change this under Access Controls.'; return; }
    $('tInviteGo').disabled = true;
    try {
      await saveTeam({ team: teamOf().concat([{ name: name, email: email, role: role, invitedAt: Date.now() }]) });
      $('tName').value = ''; $('tEmail').value = ''; $('tInvite').classList.add('hidden');
      renderTeam();
      emailInvite(email, name);
    } finally { $('tInviteGo').disabled = false; }
  });
  async function saveAccess() {
    const on = $('tDomOn').checked, dom = cleanDomain($('tDom').value), m = $('tDomMsg');
    $('tDomRow').classList.toggle('hidden', !on);
    if (on && !dom) { m.className = 'ca-msg'; m.textContent = 'Enter a domain like @yourcompany.com to turn this on.'; return; }
    await saveTeam({ access: { domainOn: on, domain: on ? dom : cleanDomain($('tDom').value) } });
    m.className = 'ca-msg is-ok'; m.textContent = on ? 'Saved. New invites must end with @' + dom + '.' : 'Saved.';
  }
  $('tDomOn').addEventListener('change', saveAccess);
  $('tDom').addEventListener('change', saveAccess);

  /* ---------- billing & plan (Stripe) ----------
     The plan lives at billing/{uid}. Only the server's Stripe webhook writes it; this page just reads it.
     Upgrading opens Stripe's own payment page; "Manage subscription" opens Stripe's billing portal. */
  const FREE_INTERVIEWS = 3;
  const FREE_TEMPLATES = 3;
  // Sends a Free company to Billing & Plan with a note about the Pro feature it tried to use.
  function goUpgrade(what) {
    go('settings'); setStab('billing');
    const m = $('bMsg'); m.className = 'ca-msg'; m.dataset.keep = '1';
    m.textContent = what + ' Upgrade to Pro to use it.';
  }
  const PRO_STATUSES = ['active', 'trialing', 'past_due'];
  let bpAnnual = false;
  let billing = null; // { plan, status, interval, currentPeriodEnd, cancelAtPeriodEnd, customerId } or null
  let adminAcct = false;   // the site admin: every Pro feature is included and no plan is needed
  let adminChecked = false;
  const paidPro = () => !!(billing && PRO_STATUSES.indexOf(billing.status) !== -1);
  const isPro = () => adminAcct || paidPro();
  async function checkAdmin() {
    if (adminChecked || !window.AIIC_AUTH || !AIIC_AUTH.auth || !AIIC_AUTH.auth.currentUser) return;
    try {
      const res = await fetch('/api/whoami', { method: 'POST', headers: { 'X-Firebase-Token': await AIIC_AUTH.auth.currentUser.getIdToken() } });
      if (res.ok) { adminAcct = !!(await res.json()).admin; adminChecked = true; }
    } catch (e) { /* not the admin as far as we can tell; try again next time */ }
  }
  const fmtDay = (msv) => new Date(msv).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  async function loadBilling() {
    if (!user) return billing;
    try {
      const snap = await firebase.firestore().collection('billing').doc(user.uid).get();
      billing = snap.exists ? snap.data() : null;
    } catch (e) { /* keep what we had */ }
    await checkAdmin();
    if (profile) { applyColor(); renderBrand(); }   // custom branding is Pro only
    return billing;
  }
  function paintBilling() {
    $('bpMonthly').classList.toggle('is-on', !bpAnnual); $('bpAnnual').classList.toggle('is-on', bpAnnual);
    $('bpProPrice').textContent = bpAnnual ? '$16' : '$20';
    $('bpProAlt').innerHTML = bpAnnual ? 'billed <b>$192</b> /year (<b>save 20%</b> vs $20/month)' : 'or $192 /year ($16/month, <b>save 20%</b>)';
  }
  function fillBilling() {
    const pro = isPro();
    const nowD = new Date(), from = new Date(nowD.getFullYear(), nowD.getMonth(), 1).getTime(), reset = new Date(nowD.getFullYear(), nowD.getMonth() + 1, 1);
    let used = 0;
    mine.forEach((a) => (sessionsByCode[a.code] || []).forEach((s) => { if ((s.date || 0) >= from || doneAt(s) >= from) used++; }));
    const cap = pro ? 100 : FREE_INTERVIEWS;
    $('bUseText').textContent = used + ' of ' + cap + ' interviews';
    $('bUseBar').style.width = Math.min(100, Math.round(used / cap * 100)) + '%';
    $('bReset').textContent = 'Resets on ' + fmtDay(reset.getTime());
    const paid = paidPro(), freeAdmin = adminAcct && !paid;   // the admin has everything without paying
    $('bPlanBadge').textContent = freeAdmin ? 'Pro Plan (Admin)' : pro ? 'Pro Plan' : 'Free Plan';
    $('bpFreeBtn').textContent = pro ? 'Free' : '✓ Current Plan';
    const up = $('bUpgrade');
    up.disabled = false;
    up.textContent = pro ? 'Manage subscription' : '↑ Upgrade to Pro';
    up.classList.toggle('hidden', freeAdmin);
    const m = $('bMsg');
    if (!m.dataset.keep) {
      m.className = 'ca-msg is-ok';
      if (freeAdmin) m.textContent = '✓ Admin account: every Pro feature is included. No payment is needed.';
      else if (pro) {
        const every = billing.interval === 'annual' ? 'annual' : 'monthly';
        const when = billing.currentPeriodEnd ? fmtDay(billing.currentPeriodEnd) : '';
        m.textContent = '✓ You are on Pro (' + every + '). ' + (billing.status === 'past_due' ? 'Your last payment failed. Please update your card.'
          : when ? (billing.cancelAtPeriodEnd ? 'It ends on ' + when + '.' : 'Renews on ' + when + '.') : '');
        if (billing.status === 'past_due') m.className = 'ca-msg';
      } else m.textContent = '';
    }
    const hasCustomer = !!(billing && billing.customerId);
    $('bPayTitle').textContent = freeAdmin ? 'No payment needed' : pro ? 'Card on file with Stripe' : 'No payment method added';
    $('bPaySub').textContent = freeAdmin ? 'Admin accounts include every Pro feature.' : pro ? 'Update your card any time.' : 'You add a card when you upgrade to Pro.';
    $('bPayBtn').classList.toggle('hidden', !hasCustomer);
    $('bHistEmpty').classList.toggle('hidden', hasCustomer);
    $('bHistPortal').classList.toggle('hidden', !hasCustomer);
    paintBilling();
  }
  // Calls one of the billing API functions and sends the browser to the Stripe page it returns.
  async function goStripe(path, payload, btn) {
    const m = $('bMsg');
    m.className = 'ca-msg'; m.textContent = ''; delete m.dataset.keep;
    if (!window.AIIC_AUTH || !AIIC_AUTH.auth || !AIIC_AUTH.auth.currentUser) { m.textContent = 'Please log in again.'; return; }
    const label = btn.textContent;
    btn.disabled = true; btn.textContent = 'Opening Stripe…';
    try {
      const token = await AIIC_AUTH.auth.currentUser.getIdToken();
      const res = await fetch('/api/' + path, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Firebase-Token': token }, body: JSON.stringify(payload || {}) });
      const out = await res.json().catch(() => ({}));
      if (res.ok && out.url) { window.location.href = out.url; return; }
      if (res.status === 409) { await loadBilling(); fillBilling(); m.className = 'ca-msg is-ok'; m.textContent = 'You are already on Pro.'; return; }
      m.textContent = res.status === 503 ? 'Payments are not set up yet. Please try again later.'
        : res.status === 404 ? 'No subscription found for this account yet.'
        : 'Could not open Stripe right now (' + res.status + '). Please try again.';
    } catch (e) { m.textContent = 'Could not reach the server. Check your connection.'; }
    btn.disabled = false; btn.textContent = label;
  }
  const openPortal = (btn) => goStripe('billing-portal', null, btn);
  $('bpMonthly').addEventListener('click', () => { bpAnnual = false; paintBilling(); });
  $('bpAnnual').addEventListener('click', () => { bpAnnual = true; paintBilling(); });
  $('bUsageLink').addEventListener('click', () => go('analytics'));
  $('bUpgrade').addEventListener('click', function () {
    if (isPro()) openPortal(this);
    else goStripe('billing-checkout', { interval: bpAnnual ? 'annual' : 'monthly' }, this);
  });
  $('bPayBtn').addEventListener('click', function () { openPortal(this); });
  $('bHistBtn').addEventListener('click', function () { openPortal(this); });
  // Back from Stripe: ?billing=success | cancel | portal. The webhook may take a few seconds to update the plan.
  async function billingReturn() {
    const q = new URLSearchParams(window.location.search).get('billing');
    if (!q) { loadBilling().then(fillBilling); return; }
    history.replaceState(null, '', window.location.pathname);
    go('settings'); setStab('billing');
    const m = $('bMsg');
    await loadBilling();
    if (q === 'cancel') { m.className = 'ca-msg'; m.dataset.keep = '1'; m.textContent = 'Checkout canceled. You were not charged.'; fillBilling(); return; }
    if (q !== 'success') { fillBilling(); return; }
    m.className = 'ca-msg is-ok'; m.dataset.keep = '1'; m.textContent = 'Payment received. Activating Pro…';
    for (let i = 0; i < 10 && !isPro(); i++) { await new Promise((r) => setTimeout(r, 2000)); await loadBilling(); }
    delete m.dataset.keep;
    if (isPro()) { fillBilling(); m.textContent = '🎉 Welcome to Pro! ' + m.textContent.replace('✓ ', ''); }
    else { fillBilling(); m.className = 'ca-msg is-ok'; m.textContent = 'Payment received. Pro will appear here in a minute. Refresh the page if it does not.'; }
  }

  /* ---------- integrations ---------- */
  const ATS_LIST = [['Workday', '#F5821F', 'W'], ['Greenhouse', '#24A47F', 'g'], ['Indeed', '#2164F3', 'i'], ['Glassdoor', '#0CAA41', 'G'], ['LinkedIn', '#0A66C2', 'in']];
  // The "More" list: other job sites and hiring tools (picking one labels the results sent to the webhook).
  const MORE_ATS = [['ZipRecruiter', '#2B6B3F'], ['Monster', '#6E46AE'], ['CareerBuilder', '#1F5AA6'], ['Handshake', '#E8501B'], ['Dice', '#E4002B'], ['SimplyHired', '#1D6FE0'], ['Wellfound', '#222222'], ['Google Jobs', '#4285F4'], ['Lever', '#4C4C4C'], ['BambooHR', '#73C41D'], ['Workable', '#1D77C8'], ['SmartRecruiters', '#00A5D9'], ['iCIMS', '#2F6FB4'], ['Jobvite', '#00AEEF'], ['Taleo', '#C74634'], ['SuccessFactors', '#0A6ED1'], ['JazzHR', '#EF6A32'], ['Recruitee', '#2FB79B'], ['Breezy HR', '#00B38C'], ['Ashby', '#5B3FD3'], ['Teamtailor', '#E05E8E'], ['Zoho Recruit', '#D9302A'], ['Bullhorn', '#F58220'], ['ADP', '#D0271D'], ['UKG', '#00A9CE'], ['Paycor', '#0C7BDC'], ['Rippling', '#F2B01E'], ['Oracle Recruiting', '#C74634']];
  const intOf = () => (profile && profile.integrations) || {};
  function saveIntegrations(patch) {
    const next = Object.assign({}, intOf(), patch);
    Object.keys(next).forEach((k) => { if (!next[k]) delete next[k]; });
    profile = Object.assign({}, profile, { integrations: next });
    if (!profile.name) profile.name = companyName() || (user && user.name) || 'Company';
    return persist(profile);
  }
  const iSay = (id, t, ok) => { const m = $(id); m.className = 'ca-msg' + (ok ? ' is-ok' : ''); m.textContent = t; };
  function paintIntegrations() {
    const cfg = intOf();
    const on = (id, yes) => { const p = $(id); p.textContent = yes ? 'Connected' : 'Not connected'; p.classList.toggle('is-on', yes); };
    on('iAtsPill', !!cfg.webhookUrl); on('iSlackPill', !!cfg.slackWebhook); if ($('iCalPill')) on('iCalPill', !!cfg.calendarToken);
    if (!isPro()) ['iAts', 'iCal', 'iSlack'].forEach(function (id) { $(id).classList.add('is-locked'); const p = $(id + 'Pill'); if (p) { p.textContent = '🔒 Pro'; p.classList.remove('is-on'); } });
    else ['iAts', 'iCal', 'iSlack'].forEach((id) => $(id).classList.remove('is-locked'));
    $('iHookOff').classList.toggle('hidden', !cfg.webhookUrl); $('iSlackOff').classList.toggle('hidden', !cfg.slackWebhook);
    const mailOn = !cfg.emailOff, acct = ((user && user.email) || '').toLowerCase();
    $('iEmailPill').textContent = mailOn ? 'On' : 'Off'; $('iEmailPill').classList.toggle('is-on', mailOn);
    $('iEmailOn').checked = mailOn;
    $('iEmailTo').value = cfg.emailTo || acct; $('iEmailTo').placeholder = acct || 'you@yourcompany.com';
    $('iEmailNote').textContent = 'Sent to ' + (cfg.emailTo || acct || 'your account email') + '.';
    $('iHookUrl').value = cfg.webhookUrl || ''; $('iSlackUrl').value = cfg.slackWebhook || '';
    $('iAtsChips').querySelectorAll('.ca-chip').forEach((c) => c.classList.toggle('is-picked', c.dataset.more ? (!!cfg.ats && !ATS_LIST.some((x) => x[0] === cfg.ats)) : c.dataset.ats === cfg.ats));
    $('iAtsMoreList').querySelectorAll('.ca-chip').forEach((c) => c.classList.toggle('is-picked', c.dataset.ats === cfg.ats));
    const moreChip = $('iAtsChips').querySelector('[data-more]');
    if (moreChip) moreChip.lastChild.textContent = cfg.ats && !ATS_LIST.some((x) => x[0] === cfg.ats) ? cfg.ats : 'More';
    if ($('iCalChips')) $('iCalChips').querySelectorAll('.ca-chip').forEach((c) => c.classList.toggle('is-picked', !!cfg.calendarToken && c.dataset.cal === cfg.calendar));
    paintCalendar();
  }
  function setBody(id, open) {
    $(id).classList.toggle('hidden', !open);
    const b = document.querySelector('[data-toggle="' + id + '"]'); if (b) b.setAttribute('aria-expanded', open);
  }
  const openBody = (id) => setBody(id, true);

  /* ---- calendar: a private subscription link (iCalendar) that Google, Outlook and Apple calendars can follow ---- */
  const CAL_LIST = [['google', 'Google Calendar', '#4285F4', 'G'], ['outlook', 'Microsoft Outlook', '#0A64C8', 'O'], ['apple', 'Apple Calendar', '#E5484D', '17']];
  function newCalToken() {
    const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789', buf = new Uint32Array(32);
    crypto.getRandomValues(buf);
    return Array.from(buf, (n) => abc[n % abc.length]).join('');
  }
  const calHttps = () => location.origin + '/api/calendar-feed?t=' + intOf().calendarToken;
  const calWebcal = () => calHttps().replace(/^https?:/, 'webcal:');
  function paintCalendar() {
    if (!$('iCalChips')) return;   // the calendar card is shown as "Soon" for now
    const cfg = intOf(), has = !!cfg.calendarToken;
    $('iCalUrl').value = has ? calHttps() : '';
    ['iCalCopy', 'iCalNew', 'iCalOff'].forEach((id) => { $(id).classList.toggle('hidden', !has); });
    $('iCalUrl').closest('.ca-field').classList.toggle('hidden', !has);
    const add = $('iCalAdd'); add.replaceChildren();
    if (!has) return;
    const mk = (text, onclick, ghost) => { const b = el('button', 'btn btn-' + (ghost ? 'ghost' : 'teal') + ' btn-sm', text); b.type = 'button'; b.addEventListener('click', onclick); add.appendChild(b); };
    const pick = cfg.calendar || 'google';
    if (pick === 'google') mk('Add to Google Calendar', () => window.open('https://calendar.google.com/calendar/r?cid=' + encodeURIComponent(calWebcal()), '_blank', 'noopener'));
    if (pick === 'outlook') mk('Add to Outlook', () => window.open('https://outlook.live.com/calendar/0/addfromweb?url=' + encodeURIComponent(calHttps()) + '&name=' + encodeURIComponent('AI Interview Chat'), '_blank', 'noopener'));
    if (pick === 'apple') mk('Add to Apple Calendar', () => { window.location.href = calWebcal(); });
  }
  function fillCalChips() {
    const box = $('iCalChips');
    if (!box) return;
    if (box.children.length) return;
    CAL_LIST.forEach(function (c) {
      const b = el('button', 'ca-chip'); b.type = 'button'; b.dataset.cal = c[0];
      const badge = el('b', null, c[3]); badge.style.background = c[2];
      b.append(badge, document.createTextNode(c[1]));
      b.addEventListener('click', async function () {
        const cfg = intOf();
        await saveIntegrations({ calendar: c[0], calendarToken: cfg.calendarToken || newCalToken() });
        paintIntegrations(); openBody('iCalBody');
        iSay('iCalMsg', 'Click the button above to add the calendar, or copy the link into ' + c[1] + '.', true);
      });
      box.appendChild(b);
    });
    $('iCalCopy').addEventListener('click', async function () {
      try { await navigator.clipboard.writeText($('iCalUrl').value); iSay('iCalMsg', 'Link copied.', true); }
      catch (e) { $('iCalUrl').select(); iSay('iCalMsg', 'Press Ctrl+C (or Cmd+C) to copy the selected link.', true); }
    });
    $('iCalNew').addEventListener('click', async function () {
      if (!confirm('Make a new link? Calendars using the old link will stop updating.')) return;
      await saveIntegrations({ calendarToken: newCalToken() }); paintIntegrations();
      iSay('iCalMsg', 'New link made. Add it to your calendar again.', true);
    });
    $('iCalOff').addEventListener('click', async function () {
      if (!confirm('Disconnect the calendar? The link will stop working.')) return;
      await saveIntegrations({ calendarToken: '', calendar: '' }); paintIntegrations(); iSay('iCalMsg', 'Disconnected.', true);
    });
  }
  // ATS, Calendar and Slack are Pro features: a Free company is sent to Billing & Plan when it tries to use them.
  ['iAts', 'iCal', 'iSlack'].forEach((id) => $(id).addEventListener('click', function (e) {
    if (isPro()) return;
    e.preventDefault(); e.stopPropagation();
    goUpgrade('Integrations (ATS, Calendar and Slack) are a Pro feature.');
  }, true));
  function fillIntegrations() {
    fillCalChips();
    const box = $('iAtsChips');
    if (!box.children.length) {
      const pickAts = function (name) {
        const picking = intOf().ats !== name;
        saveIntegrations({ ats: picking ? name : '' }); paintIntegrations();
        if (picking) {   // open the setup so it is clear what to do next
          openBody('iAtsBody');
          iSay('iHookMsg', name + ' selected. Paste its incoming webhook address below, then click Connect.', true);
          $('iHookUrl').focus();
        } else iSay('iHookMsg', '', true);
      };
      ATS_LIST.concat([['More', '#667085', '+']]).forEach(function (a) {
        const b = el('button', 'ca-chip'); b.type = 'button'; b.dataset.ats = a[0];
        const badge = el('b', null, a[2]); badge.style.background = a[1];
        b.append(badge, document.createTextNode(a[0]));
        if (a[0] === 'More') {
          b.dataset.ats = ''; b.dataset.more = '1'; b.setAttribute('aria-expanded', 'false');
          b.addEventListener('click', function () {
            const open = $('iAtsMore').classList.contains('hidden');
            $('iAtsMore').classList.toggle('hidden', !open); b.setAttribute('aria-expanded', open);
            if (open) $('iAtsFind').focus();
          });
        } else b.addEventListener('click', () => pickAts(a[0]));
        box.appendChild(b);
      });
      MORE_ATS.forEach(function (a) {
        const b = el('button', 'ca-chip'); b.type = 'button'; b.dataset.ats = a[0];
        const badge = el('b', null, a[0].trim()[0].toUpperCase()); badge.style.background = a[1];
        b.append(badge, document.createTextNode(a[0]));
        b.addEventListener('click', () => pickAts(a[0]));
        $('iAtsMoreList').appendChild(b);
      });
      $('iAtsFind').addEventListener('input', function () {
        const q = this.value.trim().toLowerCase(); let n = 0;
        $('iAtsMoreList').querySelectorAll('.ca-chip').forEach((c) => { const hit = !q || c.dataset.ats.toLowerCase().indexOf(q) !== -1; c.classList.toggle('hidden', !hit); if (hit) n++; });
        $('iAtsNone').classList.toggle('hidden', n > 0);
      });
      $('iAtsOwnUse').addEventListener('click', function () {
        const name = $('iAtsOwn').value.trim().replace(/\s+/g, ' ').slice(0, 30);
        if (!name) { $('iAtsOwn').focus(); return; }
        if (intOf().ats !== name) pickAts(name);
      });
      document.querySelectorAll('[data-toggle]').forEach((b) => b.addEventListener('click', function () {
        const body = $(b.dataset.toggle);
        setBody(b.dataset.toggle, body.classList.contains('hidden'));
      }));
    }
    paintIntegrations();
  }
  async function sendTest(kind, url, msgId) {
    iSay(msgId, 'Sending a test…', true);
    try {
      const token = await AIIC_AUTH.auth.currentUser.getIdToken();
      const res = await fetch('/api/integration-notify', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Firebase-Token': token }, body: JSON.stringify({ mode: 'test', target: kind, url: url, ats: intOf().ats || '' }) });
      if (res.ok) iSay(msgId, kind === 'slack' ? 'Test sent. Check your Slack channel.' : 'Test sent to your webhook.', true);
      else if (res.status === 429) iSay(msgId, 'Too many tests today. Try again tomorrow.', false);
      else if (res.status === 400) iSay(msgId, kind === 'slack' ? 'That is not a Slack webhook URL (it starts with https://hooks.slack.com/services/).' : 'Use a public https:// address.', false);
      else iSay(msgId, 'The test could not be delivered. Check the address and try again.', false);
    } catch (e) { iSay(msgId, 'Could not reach the server. Check your connection.', false); }
  }
  function hookUrl(id, kind, msgId) {
    const v = $(id).value.trim();
    const ok = kind === 'slack' ? /^https:\/\/hooks\.slack\.com\/services\/[A-Za-z0-9_\/-]{10,200}$/.test(v) : /^https:\/\/[^\s/:@]+\.[^\s/:@]+(\/\S*)?$/.test(v) && !/^https:\/\/(localhost|\d+\.\d+\.\d+\.\d+)/i.test(v);
    if (!ok) { iSay(msgId, kind === 'slack' ? 'Paste the Slack webhook URL (https://hooks.slack.com/services/…).' : 'Enter a public https:// webhook address.', false); $(id).focus(); return ''; }
    return v;
  }
  const MAIL_RE = /^[^\s@<>",;:\\]{1,64}@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/;
  async function saveEmail() {
    const to = $('iEmailTo').value.trim().toLowerCase(), acct = ((user && user.email) || '').toLowerCase();
    if (!MAIL_RE.test(to)) { iSay('iEmailMsg', 'Enter a valid email address.', false); $('iEmailTo').focus(); return false; }
    await saveIntegrations({ emailTo: to === acct ? '' : to, emailOff: !$('iEmailOn').checked });
    paintIntegrations();
    return true;
  }
  $('iEmailSave').addEventListener('click', async function () {
    if (!(await saveEmail())) return;
    iSay('iEmailMsg', $('iEmailOn').checked ? 'Saved. You will get an email when a candidate finishes an interview.' : 'Saved. Email notifications are off.', true);
  });
  $('iEmailOn').addEventListener('change', async function () { if (await saveEmail()) iSay('iEmailMsg', this.checked ? 'Email notifications are on.' : 'Email notifications are off.', true); else this.checked = !this.checked; });
  $('iEmailTest').addEventListener('click', async function () {
    if (!(await saveEmail())) return;
    this.disabled = true; iSay('iEmailMsg', 'Sending a test email…', true);
    try {
      const token = await AIIC_AUTH.auth.currentUser.getIdToken();
      // The test goes to the address that was just saved. A saved address of "" means the account email, so save it explicitly first.
      if (!intOf().emailTo) await saveIntegrations({ emailTo: $('iEmailTo').value.trim().toLowerCase() });
      const res = await fetch('/api/integration-notify', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Firebase-Token': token }, body: JSON.stringify({ mode: 'test', target: 'email' }) });
      if (res.ok) iSay('iEmailMsg', 'Test email sent to ' + $('iEmailTo').value.trim() + '. Check your inbox (and spam).', true);
      else if (res.status === 503) iSay('iEmailMsg', 'Email sending is not set up on the server yet. (Site owner: add RESEND_API_KEY and EMAIL_FROM in Azure, see the README.)', false);
      else if (res.status === 429) iSay('iEmailMsg', 'Too many test emails today. Try again tomorrow.', false);
      else iSay('iEmailMsg', 'The test email could not be sent. Check the address and try again.', false);
    } catch (e) { iSay('iEmailMsg', 'Could not reach the server. Check your connection.', false); }
    finally { this.disabled = false; }
  });
  $('iSlackSave').addEventListener('click', async function () {
    const v = hookUrl('iSlackUrl', 'slack', 'iSlackMsg'); if (!v) return;
    await saveIntegrations({ slackWebhook: v }); paintIntegrations();
    iSay('iSlackMsg', 'Connected. You will get a Slack message when a candidate finishes an interview.', true);
  });
  $('iSlackTest').addEventListener('click', function () { const v = hookUrl('iSlackUrl', 'slack', 'iSlackMsg'); if (v) sendTest('slack', v, 'iSlackMsg'); });
  $('iSlackOff').addEventListener('click', async function () { await saveIntegrations({ slackWebhook: '' }); paintIntegrations(); iSay('iSlackMsg', 'Disconnected.', true); });
  $('iHookSave').addEventListener('click', async function () {
    const v = hookUrl('iHookUrl', 'webhook', 'iHookMsg'); if (!v) return;
    await saveIntegrations({ webhookUrl: v }); paintIntegrations();
    iSay('iHookMsg', 'Connected. Results are sent to this address when a candidate finishes.', true);
  });
  $('iHookTest').addEventListener('click', function () { const v = hookUrl('iHookUrl', 'webhook', 'iHookMsg'); if (v) sendTest('webhook', v, 'iHookMsg'); });
  $('iHookOff').addEventListener('click', async function () { await saveIntegrations({ webhookUrl: '' }); paintIntegrations(); iSay('iHookMsg', 'Disconnected.', true); });

  /* ---------- start ---------- */
  (function fillRoles() {
    const dl = $('eRoles'), sel = $('eBankRole');
    const themes = el('optgroup'); themes.label = 'General themes (any role)';
    const roles = el('optgroup'); roles.label = 'Roles';
    Object.keys(BANK).forEach(function (r) {
      const isTheme = Object.prototype.hasOwnProperty.call(THEMES, r);
      if (!isTheme) { const o = el('option'); o.value = r; dl.appendChild(o); }
      const o2 = el('option', null, r); o2.value = r;
      (isTheme ? themes : roles).appendChild(o2);
    });
    sel.append(themes, roles);
  })();

  (function fillTimes() {
    const sel = $('eDefaultTime');
    TIMES.forEach(function (t) { const o = el('option', null, t[1]); o.value = String(t[0]); sel.appendChild(o); });
    const mixed = el('option', null, 'Different for each question'); mixed.value = 'mixed'; sel.appendChild(mixed);
    sel.value = '120';
    sel.addEventListener('change', function () { if (sel.value === 'mixed') return; draftLimits = draftQs.map(() => defaultLimit()); renderQs(); });
  })();

  $('cSwitch').addEventListener('click', function () {
    AIIC_AUTH.signOut().then(() => { window.location.href = '/company'; });
  });

  AIIC_AUTH.ready.then(async function () {
    user = AIIC_AUTH.getUser();
    if (!user) return; // auth.js sends signed-out visitors to the company log in
    await A.loadCompany(user.uid);
    if (!A.isCompanyUser()) { show('cNotCompany'); return; }
    profile = A.getCompany() || readLocal();
    await loadBilling();   // the plan decides which features are available
    renderBrand();
    // An older account that has a name but no logo yet: look it up once.
    if (profile && profile.name && !profile.logo && !profile.logoTried) autoLogo(profile.name);
    applyColor();
    loadList('cDashView').then(function (ok) { if (ok) restore(); });
    billingReturn();
  });
})();
