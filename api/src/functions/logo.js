// POST /api/company-logo — finds a company's logo from its name: the AI names the official website,
// then the logo is fetched from a favicon service and returned as a small data URL.
// Settings (Azure app settings): the same AI keys as the interviewer, FIREBASE_SERVICE_ACCOUNT,
//   DAILY_LOGO_LOOKUPS   per-user daily limit, default 10
const { app } = require('@azure/functions');
const { makeLogoHandler } = require('../logo');
const infra = require('../infra');

const deps = {
  verifyToken: infra.verifyToken,
  consumeUsage: (uid, day, limit) => infra.consumeUsage(uid, day, limit, 'logo'),
  callModel: async (system, userText, schema) => {
    if (infra.useOpenAI()) {
      return infra.openaiChat(system, userText, { model: process.env.OPENAI_MODEL || 'gpt-4.1-mini', maxTokens: 200, timeoutMs: 12000, schema: schema, schemaName: 'logo' });
    }
    const res = await infra.client().messages.create({
      model: process.env.AI_MODEL || 'claude-opus-5-5',
      max_tokens: 1000,
      output_config: { effort: 'low', format: { type: 'json_schema', schema: schema } },
      system: system,
      messages: [{ role: 'user', content: userText }]
    }, { timeout: 12000, maxRetries: 0 });
    if (res.stop_reason === 'refusal') return { refused: true };
    return { text: res.content.filter((b) => b.type === 'text').map((b) => b.text).join('') };
  },
  fetchImage: async (url) => {
    const res = await fetch(url, { signal: AbortSignal.timeout(6000), redirect: 'follow' });
    return { ok: res.ok, type: res.headers.get('content-type') || '', bytes: Buffer.from(await res.arrayBuffer()) };
  }
};

const handle = makeLogoHandler(deps);

app.http('companyLogo', {
  methods: ['POST'],
  authLevel: 'anonymous', // access is enforced by verifying the Firebase ID token
  route: 'company-logo',
  handler: async (request, context) => {
    let body = null;
    try { body = await request.json(); } catch (e) {}
    const limit = parseInt(process.env.DAILY_LOGO_LOOKUPS, 10) || 10;
    const out = await handle(request.headers.get('x-firebase-token'), body, limit);
    if (out.status >= 500) context.log('company-logo unavailable');
    return { status: out.status, jsonBody: out.body, headers: { 'Cache-Control': 'no-store' } };
  }
});
