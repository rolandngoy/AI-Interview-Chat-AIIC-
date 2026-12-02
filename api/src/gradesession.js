// Grades a finished pre-assessment on the server, for the company that owns it. Candidates' browsers normally ask for the AI
// grades right after the last answer, but if they close the page first (or the AI is busy) the answers are left ungraded.
// This fills them in: real AI grades, feedback and a summary, written back to the candidate's session. Pure logic.
const F = require('./feedback');
const POINTS = { A: 4, B: 3, C: 2, D: 1, F: 0 };

const clean = (q) => String(q || '').replace(/^(Follow-up|Coding problem): /, '');
const hasGrade = (r) => !!r && POINTS[r.grade] !== undefined;
const fromPercent = (p) => (p >= 90 ? 'A' : p >= 80 ? 'B' : p >= 70 ? 'C' : p >= 60 ? 'D' : 'F');
const gradeOf = (r) => (hasGrade(r) ? r.grade : fromPercent((r && r.s && r.s.overall) || 0));
function overallGrade(results) {
  if (!results || !results.length) return 'F';
  const avg = results.reduce((n, r) => n + POINTS[gradeOf(r)], 0) / results.length;
  return avg >= 3.5 ? 'A' : avg >= 2.5 ? 'B' : avg >= 1.5 ? 'C' : avg >= 0.75 ? 'D' : 'F';
}

/* deps: verifyTokenClaims(token), consumeUsage(uid, day, limit), getAssessment(code), getSession(code, uid),
 *       saveGraded(code, uid, patch), callModel(system, user, schema) -> { text, refused }, now() */
function makeGradeSessionHandler(deps) {
  const day = () => new Date().toISOString().slice(0, 10);
  return async function handle(token, body, limit) {
    const code = typeof (body && body.code) === 'string' ? body.code.trim().slice(0, 60) : '';
    const uid = typeof (body && body.uid) === 'string' ? body.uid.trim().slice(0, 128) : '';
    if (!code || !uid || /[\/\s]/.test(code + uid)) return { status: 400, body: { error: 'bad_request' } };
    let claims;
    try { claims = await deps.verifyTokenClaims(token); } catch (e) { return { status: e && e.code === 'not_configured' ? 503 : 401, body: { error: e && e.code === 'not_configured' ? 'not_configured' : 'unauthorized' } }; }
    if (!claims || !claims.uid) return { status: 401, body: { error: 'unauthorized' } };
    if (claims.candCode || claims.candEmail) return { status: 403, body: { error: 'forbidden' } };
    try {
      const a = await deps.getAssessment(code);
      if (!a || a.ownerUid !== claims.uid) return { status: 403, body: { error: 'forbidden' } };      // only the company that owns the interview
      const s = await deps.getSession(code, uid);
      if (!s || s.complete !== true || !Array.isArray(s.results)) return { status: 409, body: { error: 'not_finished' } };
      const results = s.results.map((r) => Object.assign({}, r));
      const todo = results.map((r, i) => ({ r: r, i: i })).filter((x) => !hasGrade(x.r));
      if (!todo.length && s.overall) return { status: 200, body: { graded: 0, remaining: 0 } };
      if (!(await deps.consumeUsage(claims.uid, day(), limit || 100))) return { status: 429, body: { error: 'limit' } };

      const role = String(a.role || s.role || 'the role').slice(0, 80), intern = /\bintern(ship)?\b/i.test(role);
      // An empty answer is simply failing; everything else goes to the AI, three answers at a time.
      const asked = [];
      todo.forEach((x) => {
        if (!String(x.r.a || '').trim()) { x.r.grade = 'F'; x.r.feedback = 'No answer was given.'; x.r.improve = 'Give a complete answer next time, even a short one.'; }
        else asked.push(x);
      });
      const chunks = [];
      for (let k = 0; k < asked.length; k += 3) chunks.push(asked.slice(k, k + 3));
      const gradeChunk = async function (chunk) {
        const payload = { mode: 'answers', role: role, intern: intern, items: chunk.map((x) => ({
          id: x.i, kind: x.r.kind === 'code' ? 'code' : 'text', followUp: String(x.r.q || '').indexOf('Follow-up: ') === 0,
          question: x.r.kind === 'code' ? (x.r.prompt || clean(x.r.q)) : clean(x.r.q), answer: x.r.a, tests: x.r.kind === 'code' && x.r.s ? x.r.s.tests : undefined })) };
        const v = F.validateAnswers(payload);
        if (!v.ok) return;
        try {
          const out = await deps.callModel(F.answersSystem(v.value.role, v.value.intern), F.answersUser(v.value.items), F.ANSWERS_SCHEMA);
          if (out.refused) return;
          (F.parseAnswers(out.text, v.value.items.map((i) => i.id)) || []).forEach((g) => { const r = results[g.id]; if (r) { r.grade = g.grade; r.feedback = g.feedback; r.improve = g.improve; r.better = g.better; } });
        } catch (e) { /* this group stays ungraded; the company can try again */ }
      };
      for (let k = 0; k < chunks.length; k += 4) await Promise.all(chunks.slice(k, k + 4).map(gradeChunk));

      const remaining = results.filter((r) => !hasGrade(r)).length;
      let overall = s.overall || null;
      if (!remaining && results.some((r) => r.feedback) && (!overall || todo.length)) {
        try {
          const o = F.validateOverall({ mode: 'overall', role: role, intern: intern, items: results.map((r) => ({ question: clean(r.q), grade: gradeOf(r), feedback: r.feedback || (r.tips && r.tips[0]) || '' })) });
          if (o.ok) {
            const out = await deps.callModel(F.overallSystem(o.value.role, o.value.intern), F.overallUser(o.value.items), F.OVERALL_SCHEMA);
            const parsed = out.refused ? null : F.parseOverall(out.text);
            if (parsed) overall = parsed;
          }
        } catch (e) { /* the summary is optional */ }
      }
      const gradedNow = todo.length - remaining;
      if (gradedNow > 0 || overall !== (s.overall || null)) await deps.saveGraded(code, uid, { results: results, overall: overall, grade: overallGrade(results), gradedAt: (deps.now || Date.now)() });
      return { status: gradedNow > 0 || !todo.length ? 200 : 502, body: gradedNow > 0 || !todo.length ? { graded: gradedNow, remaining: remaining } : { error: 'ai_unavailable' } };
    } catch (e) { return { status: e && e.code === 'not_configured' ? 503 : 502, body: { error: 'unavailable' } }; }
  };
}

module.exports = { makeGradeSessionHandler, overallGrade, hasGrade };
