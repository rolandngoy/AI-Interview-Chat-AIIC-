// Shared server plumbing for the API functions: Firebase sign-in checks, daily usage counters and the AI clients.
// Secrets live only in Azure app settings (never in the website code):
//   OPENAI_API_KEY or ANTHROPIC_API_KEY, and FIREBASE_SERVICE_ACCOUNT.
// When OPENAI_API_KEY is set, OpenAI is used; otherwise Anthropic.
let ready, anthropic, authAdmin, db;

const useOpenAI = () => !!process.env.OPENAI_API_KEY;

function initFirebase() {
  if (authAdmin) return;
  const { initializeApp, cert, getApps } = require('firebase-admin/app');
  const { getAuth } = require('firebase-admin/auth');
  const { getFirestore } = require('firebase-admin/firestore');
  const notConfigured = (why) => Object.assign(new Error('not configured'), { code: 'not_configured', why: why });
  if (!process.env.FIREBASE_SERVICE_ACCOUNT) throw notConfigured('FIREBASE_SERVICE_ACCOUNT is not set');
  try {
    if (!getApps().length) initializeApp({ credential: cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)) });
  } catch (e) { throw notConfigured('FIREBASE_SERVICE_ACCOUNT is not valid service-account JSON'); }
  authAdmin = getAuth();
  db = getFirestore();
}

function init() {
  if (ready) return;
  if (!(useOpenAI() || process.env.ANTHROPIC_API_KEY)) throw new Error('not configured');
  initFirebase();
  if (!useOpenAI()) {
    const mod = require('@anthropic-ai/sdk');
    const Anthropic = mod.default || mod;
    anthropic = new Anthropic({ timeout: 25000, maxRetries: 1 });
  }
  ready = true;
}

// Calls OpenAI's Chat Completions API from the server. Returns { text } or { refused: true }.
// opts: { model, maxTokens, timeoutMs, schema, schemaName }
async function openaiChat(system, user, opts) {
  if (!process.env.OPENAI_API_KEY) throw new Error('not configured');
  const body = {
    model: opts.model,
    max_completion_tokens: opts.maxTokens,
    messages: [{ role: 'system', content: system }, { role: 'user', content: user }]
  };
  if (opts.schema) body.response_format = { type: 'json_schema', json_schema: { name: opts.schemaName || 'result', strict: true, schema: opts.schema } };
  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + process.env.OPENAI_API_KEY },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(opts.timeoutMs || 25000)
  });
  if (!res.ok) throw new Error('openai ' + res.status); // the error body is not logged so nothing sensitive leaks
  const data = await res.json();
  const msg = data.choices && data.choices[0] && data.choices[0].message;
  if (!msg) throw new Error('openai empty');
  if (msg.refusal) return { refused: true };
  return { text: msg.content || '' };
}

async function verifyToken(token) {
  init();
  return (await authAdmin.verifyIdToken(token)).uid;
}

// Returns the decoded Firebase token (uid, email, email_verified, ...). Does not need the Claude key.
async function verifyTokenClaims(token) {
  initFirebase();
  return authAdmin.verifyIdToken(token);
}

// Every account with its number of saved interviews. Admin use only (the caller checks).
async function listAllUsers() {
  initFirebase();
  const users = [];
  let pageToken;
  do {
    const page = await authAdmin.listUsers(1000, pageToken);
    users.push.apply(users, page.users);
    pageToken = page.pageToken;
  } while (pageToken && users.length < 5000);
  const counts = {};
  for (let i = 0; i < users.length; i += 25) {
    await Promise.all(users.slice(i, i + 25).map(async (u) => {
      try { counts[u.uid] = (await db.collection('users').doc(u.uid).collection('sessions').count().get()).data().count; }
      catch (e) { counts[u.uid] = null; }
    }));
  }
  return { users: users, counts: counts };
}

// The record behind a candidate's personal code ({ assessmentId, email }), or null. Server side only.
async function getInvite(code) {
  initFirebase();
  const snap = await db.collection('candidateCodes').doc(code).get();
  return snap.exists ? snap.data() : null;
}

// The company's pre-assessment (questions and invited emails), or null. Server side only.
async function getAssessment(code) {
  initFirebase();
  const snap = await db.collection('assessments').doc(code).get();
  return snap.exists ? snap.data() : null;
}

// A candidate's session in a pre-assessment, or null. Server side only.
async function getSession(code, uid) {
  initFirebase();
  const snap = await db.collection('assessments').doc(code).collection('sessions').doc(uid).get();
  return snap.exists ? snap.data() : null;
}

// Marks the "interview finished" notification as sent. Returns false if it had already been sent.
async function markNotified(code, uid) {
  initFirebase();
  const { FieldValue } = require('firebase-admin/firestore');
  const ref = db.collection('assessments').doc(code).collection('sessions').doc(uid);
  return db.runTransaction(async (t) => {
    const snap = await t.get(ref);
    if (!snap.exists || snap.data().notifiedAt) return false;
    t.update(ref, { notifiedAt: FieldValue.serverTimestamp() });
    return true;
  });
}

// The company's profile document (name, integrations...), or null. Server side only.
async function getCompany(uid) {
  initFirebase();
  const snap = await db.collection('companies').doc(uid).get();
  return snap.exists ? snap.data() : null;
}

// The company that owns a calendar-feed token: { uid }, or null. Server side only.
async function findCompanyByCalendarToken(token) {
  initFirebase();
  const snap = await db.collection('companies').where('integrations.calendarToken', '==', token).limit(1).get();
  return snap.empty ? null : { uid: snap.docs[0].id };
}

// A company's interviews with their sessions, shaped for the calendar feed.
async function loadAssessmentsForCalendar(uid) {
  initFirebase();
  const snap = await db.collection('assessments').where('ownerUid', '==', uid).get();
  const out = [];
  for (const d of snap.docs.slice(0, 60)) {
    const a = d.data();
    const ss = await d.ref.collection('sessions').get();
    out.push({
      id: d.id, title: a.title || '', role: a.role || '', dueDate: a.dueDate || '', candidates: a.candidates || [], candidateNames: a.candidateNames || {},
      sessions: ss.docs.map((x) => {
        const s = x.data();
        const f = s.finishedAt && typeof s.finishedAt.toMillis === 'function' ? s.finishedAt.toMillis() : (typeof s.date === 'number' ? s.date : 0);
        return { email: s.email || '', name: s.name || '', complete: s.complete === true, grade: s.grade || '', whenMs: f, results: s.results };
      })
    });
  }
  return out;
}

// Sends JSON to a company's webhook. Refuses addresses that point inside a network (SSRF) and never follows redirects.
async function postJson(url, kind, json) {
  const { checkUrl, isPrivateIp } = require('./notify');
  const safe = checkUrl(url, kind);
  if (!safe) return false;
  const u = new URL(safe);
  if (kind !== 'slack') {
    const addrs = await require('dns').promises.lookup(u.hostname, { all: true });
    if (!addrs.length || addrs.some((a) => isPrivateIp(a.address))) return false;
  }
  const res = await fetch(safe, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(json), redirect: 'error', signal: AbortSignal.timeout(8000) });
  return res.ok;
}

// When a Firebase account was created (milliseconds), or 0. Server side only.
async function userCreatedAt(uid) {
  initFirebase();
  const u = await authAdmin.getUser(uid);
  const t = Date.parse(u.metadata && u.metadata.creationTime);
  return Number.isFinite(t) ? t : 0;
}

// Records that the welcome email was sent. Returns false if it had already been.
async function markWelcomed(uid) {
  initFirebase();
  const { FieldValue } = require('firebase-admin/firestore');
  const ref = db.collection('welcomed').doc(uid);
  return db.runTransaction(async (t) => {
    if ((await t.get(ref)).exists) return false;
    t.set(ref, { at: FieldValue.serverTimestamp() });
    return true;
  });
}

// A company's pass/fail decision on one candidate (written only by the server). Document id: <interview code>__<candidate uid>.
async function getDecision(code, uid) {
  initFirebase();
  const snap = await db.collection('decisions').doc(code + '__' + uid).get();
  return snap.exists ? snap.data() : null;
}
async function saveDecision(code, uid, data) {
  initFirebase();
  await db.collection('decisions').doc(code + '__' + uid).set(data);
}

async function deleteDecision(code, uid) {
  initFirebase();
  await db.collection('decisions').doc(code + '__' + uid).delete();
}

// Pro subscribers for the price-change email: [{ uid, interval, status }]. Server side only.
async function listSubscribers() {
  initFirebase();
  const snap = await db.collection('billing').where('plan', '==', 'pro').get();
  return snap.docs.map((d) => ({ uid: d.id, interval: d.data().interval || 'monthly', status: d.data().status || '' }));
}
// The sign-in email of each account: { uid: email }.
async function emailsFor(uids) {
  initFirebase();
  const out = {};
  for (let i = 0; i < uids.length; i += 100) {
    const res = await authAdmin.getUsers(uids.slice(i, i + 100).map((uid) => ({ uid: uid })));
    res.users.forEach((u) => { if (u.email) out[u.uid] = u.email; });
  }
  return out;
}
// Marks one subscriber as having received a price notice. Returns false if they already had.
async function claimNoticeSent(id, uid) {
  initFirebase();
  try { await db.collection('priceNotices').doc(id).collection('sent').doc(uid).create({ at: Date.now() }); return true; }
  catch (e) { if (e && (e.code === 6 || /already exists/i.test(String(e.message)))) return false; throw e; }
}
async function releaseNoticeSent(id, uid) {
  initFirebase();
  await db.collection('priceNotices').doc(id).collection('sent').doc(uid).delete();
}

// One cancellation email per Stripe subscription. Returns false if it was already sent.
async function claimCancelEmail(subId) {
  initFirebase();
  try { await db.collection('cancelEmails').doc(subId).create({ at: Date.now() }); return true; }
  catch (e) { if (e && (e.code === 6 || /already exists/i.test(String(e.message)))) return false; throw e; }
}
async function releaseCancelEmail(subId) {
  initFirebase();
  await db.collection('cancelEmails').doc(subId).delete().catch(() => {});
}
// { email, name } of an account, or null.
async function getUserInfo(uid) {
  initFirebase();
  try { const u = await authAdmin.getUser(uid); return { email: u.email || '', name: u.displayName || '' }; } catch (e) { return null; }
}

// Writes AI grades into a candidate's session (server side only; the candidate's own rules are not involved).
async function saveGraded(code, uid, patch) {
  initFirebase();
  await db.collection('assessments').doc(code).collection('sessions').doc(uid).set(patch, { merge: true });
}

// The AI call used for grading answers (shared by /api/feedback and /api/grade-session).
async function callFeedbackModel(system, user, schema) {
  if (useOpenAI()) {
    return openaiChat(system, user, {
      model: process.env.OPENAI_FEEDBACK_MODEL || process.env.OPENAI_MODEL || 'gpt-4.1-mini',
      maxTokens: 6000, timeoutMs: 38000, schema: schema, schemaName: 'feedback'
    });
  }
  const res = await client().messages.create({
    model: process.env.AI_FEEDBACK_MODEL || process.env.AI_MODEL || 'claude-opus-5-5',
    max_tokens: 6000,
    output_config: { effort: 'low', format: { type: 'json_schema', schema: schema } },
    system: system,
    messages: [{ role: 'user', content: user }]
  }, { timeout: 38000, maxRetries: 0 }); // must finish inside the platform's request limit
  if (res.stop_reason === 'refusal') return { refused: true };
  return { text: res.content.filter((b) => b.type === 'text').map((b) => b.text).join('') };
}

// Is this account on Pro? A paid subscription (active, trialing or past due), or the site admin. Server side only.
async function isProUid(uid) {
  const { isPaid } = require('./plan');
  if (isPaid(await getBilling(uid))) return true;
  try {
    const { isAdmin, adminEmails } = require('./admin');
    const u = await authAdmin.getUser(uid);
    return isAdmin({ email: u.email, email_verified: u.emailVerified }, adminEmails(process.env.ADMIN_EMAILS));
  } catch (e) { return false; }
}

// Counts a candidate against the company's monthly interview allowance the first time they log in this month
// (3 on Free, 100 on Pro). Returns false when the allowance is used up. Someone who already has a session may always resume.
async function claimMonthlySlot(ownerUid, code, candUid) {
  const { limitsFor, monthKey } = require('./plan');
  initFirebase();
  if (await getSession(code, candUid)) return true;
  const cap = limitsFor(await isProUid(ownerUid)).interviewsPerMonth;
  const ref = db.collection('usage').doc(ownerUid + '_' + monthKey(Date.now()));
  const seen = ref.collection('seen').doc(code + '__' + candUid);
  return db.runTransaction(async (t) => {
    if ((await t.get(seen)).exists) return true;
    const u = await t.get(ref);
    const n = u.exists ? (u.data().started || 0) : 0;
    if (n >= cap) return false;
    t.set(seen, { at: Date.now() });
    t.set(ref, { started: n + 1, ownerUid: ownerUid }, { merge: true });
    return true;
  });
}

// Email (Resend). Needs RESEND_API_KEY and EMAIL_FROM (for example "AI Interview Chat <notifications@yourdomain.com>").
const emailReady = () => !!(process.env.RESEND_API_KEY && process.env.EMAIL_FROM);
async function sendEmail(mail) {
  if (!emailReady()) return false;
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + process.env.RESEND_API_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify(Object.assign({ from: require('./notify').fromHeader(process.env.EMAIL_FROM, mail.fromName), to: [mail.to], subject: mail.subject, text: mail.text, html: mail.html }, mail.replyTo ? { reply_to: mail.replyTo } : {})),
    signal: AbortSignal.timeout(10000)
  });
  return res.ok;
}

// Sends many emails in one go (Resend's batch endpoint takes up to 100). True if they were all accepted.
async function sendEmailBatch(mails) {
  if (!emailReady() || !mails.length) return false;
  const { fromHeader } = require('./notify');
  const res = await fetch('https://api.resend.com/emails/batch', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + process.env.RESEND_API_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify(mails.map((m) => Object.assign({ from: fromHeader(process.env.EMAIL_FROM, m.fromName), to: [m.to], subject: m.subject, text: m.text, html: m.html }, m.replyTo ? { reply_to: m.replyTo } : {}))),
    signal: AbortSignal.timeout(20000)
  });
  return res.ok;
}

// A Firebase custom token for a pre-assessment candidate (signed locally with the service account key).
async function createCandidateToken(uid, claims) {
  initFirebase();
  return authAdmin.createCustomToken(uid, claims);
}

// Atomically counts one use for this user today in the given bucket; false once they are over the limit.
async function consumeUsage(uid, day, limit, bucket) {
  initFirebase();
  const { FieldValue } = require('firebase-admin/firestore');
  const ref = db.collection('aiUsage').doc(uid + '_' + day + (bucket ? '_' + bucket : ''));
  return db.runTransaction(async (t) => {
    const snap = await t.get(ref);
    const n = snap.exists ? snap.data().count : 0;
    if (n >= limit) return false;
    t.set(ref, { uid: uid, day: day, bucket: bucket || 'replies', count: n + 1, updatedAt: FieldValue.serverTimestamp() });
    return true;
  });
}

function client() { init(); return anthropic; }

// ---------- Pro plan billing (billing/{uid}; written only by the server, see billing.js) ----------
async function getBilling(uid) {
  initFirebase();
  const snap = await db.collection('billing').doc(uid).get();
  return snap.exists ? snap.data() : null;
}

// Saves the company's plan from a Stripe event. Stripe can deliver events out of order,
// so an event older than the one already stored is ignored.
async function saveBilling(uid, data) {
  initFirebase();
  const { FieldValue } = require('firebase-admin/firestore');
  const ref = db.collection('billing').doc(uid);
  return db.runTransaction(async (t) => {
    const snap = await t.get(ref);
    if (snap.exists && (snap.data().eventAt || 0) > (data.eventAt || 0)) return false;
    t.set(ref, Object.assign({}, data, { updatedAt: FieldValue.serverTimestamp() }), { merge: true });
    return true;
  });
}

async function findUidByCustomer(customerId) {
  initFirebase();
  const snap = await db.collection('billing').where('customerId', '==', customerId).limit(1).get();
  return snap.empty ? null : snap.docs[0].id;
}

module.exports = { getBilling, saveBilling, findUidByCustomer, findCompanyByCalendarToken, loadAssessmentsForCalendar, getSession, markNotified, getCompany, postJson, emailReady, sendEmail, userCreatedAt, markWelcomed, getDecision, saveDecision, deleteDecision, isProUid, claimMonthlySlot, saveGraded, callFeedbackModel, claimCancelEmail, releaseCancelEmail, getUserInfo, listSubscribers, emailsFor, claimNoticeSent, releaseNoticeSent, sendEmailBatch, verifyToken, verifyTokenClaims, listAllUsers, getAssessment, getInvite, createCandidateToken, consumeUsage, client, useOpenAI, openaiChat };
