// POST /api/grade-session  { code, uid } — grades a finished candidate's answers with the AI (company that owns the interview only).
// Settings: DAILY_GRADE_CALLS (per company per day, default 100), plus the AI settings used by /api/feedback.
const { app } = require('@azure/functions');
const { makeGradeSessionHandler } = require('../gradesession');
const infra = require('../infra');

const handle = makeGradeSessionHandler({
  verifyTokenClaims: infra.verifyTokenClaims,
  consumeUsage: (uid, day, limit) => infra.consumeUsage(uid, day, limit, 'gradesession'),
  getAssessment: infra.getAssessment,
  getSession: infra.getSession,
  saveGraded: infra.saveGraded,
  callModel: infra.callFeedbackModel
});

app.http('gradeSession', {
  methods: ['POST'],
  authLevel: 'anonymous', // access is enforced by verifying the Firebase ID token and ownership of the interview
  route: 'grade-session',
  handler: async (request, context) => {
    let body = null;
    try { body = await request.json(); } catch (e) {}
    const out = await handle(request.headers.get('x-firebase-token'), body, parseInt(process.env.DAILY_GRADE_CALLS, 10) || 100);
    if (out.status >= 500) context.log('grade-session unavailable: ' + out.body.error);
    return { status: out.status, jsonBody: out.body, headers: { 'Cache-Control': 'no-store' } };
  }
});
