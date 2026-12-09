/* =========================================================
   AI Interview Chat — languages
   - The most widely spoken languages. The user picks one after logging in (asked once per account),
     and can change it any time with the language box in the corner.
   - English is built in (EN below). Other languages load from lang/<code>.js, which maps the same ids to text.
   - Text is swapped in place: any text, placeholder, aria-label or title that matches an English entry is
     translated, including text the page adds later. Anything without an entry stays in English.
   ========================================================= */
(function () {
  'use strict';
  const LANGS = [
    { code: 'en', name: 'English', speech: 'en-US' },
    { code: 'zh', name: '中文 (普通话)', speech: 'zh-CN' },
    { code: 'hi', name: 'हिन्दी', speech: 'hi-IN' },
    { code: 'es', name: 'Español', speech: 'es-ES' },
    { code: 'ar', name: 'العربية', speech: 'ar-SA', rtl: true },
    { code: 'fr', name: 'Français', speech: 'fr-FR' },
    { code: 'bn', name: 'বাংলা', speech: 'bn-BD' },
    { code: 'pt', name: 'Português', speech: 'pt-BR' },
    { code: 'ru', name: 'Русский', speech: 'ru-RU' },
    { code: 'ur', name: 'اردو', speech: 'ur-PK', rtl: true },
    { code: 'de', name: 'Deutsch', speech: 'de-DE' },
    { code: 'id', name: 'Bahasa Indonesia', speech: 'id-ID' },
    { code: 'ja', name: '日本語', speech: 'ja-JP' },
    { code: 'tr', name: 'Türkçe', speech: 'tr-TR' },
    { code: 'vi', name: 'Tiếng Việt', speech: 'vi-VN' },
    { code: 'ko', name: '한국어', speech: 'ko-KR' },
    { code: 'ln', name: 'Lingála', speech: 'fr-CD' },
    { code: 'sw', name: 'Kiswahili', speech: 'sw-KE' },
    { code: 'it', name: 'Italiano', speech: 'it-IT' },
    { code: 'pl', name: 'Polski', speech: 'pl-PL' }
  ];
  const byCode = (c) => LANGS.find((l) => l.code === c);
  const KEY = 'aiic_lang';
  const store = {
    get: (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} }
  };

  // id -> English text. The exact wording the pages use, so it can be found and replaced.
  const EN = {
 "back_home": "← Back to home",
 "ret_roles": "← Return to roles",
 "welcome": "Welcome back",
 "login_sub": "Log in or create an account to start practicing.",
 "g_cont": "Continue with Google",
 "or_email": "or use your email",
 "login": "Log in",
 "create_an": "Create an account",
 "email": "Email",
 "password": "Password",
 "forgot": "Forgot password?",
 "first": "First name",
 "last": "Last name",
 "pw8": "Password (8+ characters)",
 "confirm": "Confirm password",
 "create": "Create account",
 "e_exists": "An account with this email already exists. Log in instead.",
 "e_bad": "Incorrect email or password.",
 "e_weak": "Use a password of at least 8 characters.",
 "e_mismatch": "Passwords do not match.",
 "e_email": "Enter a valid email address.",
 "e_many": "Too many attempts. Wait a few minutes and try again.",
 "e_net": "Network error. Check your connection and try again.",
 "e_popup": "Your browser blocked the Google pop-up. Allow pop-ups for this site and try again.",
 "e_gen": "Something went wrong. Please try again.",
 "e_enter": "Enter your email above, then click \"Forgot password?\".",
 "e_reset": "If an account exists for that email, a reset link is on its way.",
 "co_login": "Company log in",
 "co_sub": "Log in, or create an account with any email.",
 "or": "or",
 "ms": "Sign in with Microsoft",
 "gg": "Sign in with Google",
 "role_q": "What role are you applying for?",
 "role_sub": "pick the closest match and we'll tailor your practice questions.",
 "role_search": "Search roles…",
 "role_none": "No match. Enter your role below.",
 "dont_see": "Don't see yours?",
 "type_role": "Type your role",
 "cont": "Continue",
 "hist_title": "Your practice history",
 "hist_loading": "Loading your history…",
 "hist_none": "No sessions yet. Finish a question to see it here.",
 "hist_new": "Start a new interview",
 "hist_clear": "Clear history",
 "hist_note": "Your history is saved to your account, so you can see it on any device you log in from.",
 "begin": "Begin interview",
 "skip_intro": "Skip the introductions",
 "listen_q": "Listen to question",
 "tap": "Tap to answer",
 "listen_ans": "▶ Listen to your answer",
 "record_again": "Record again",
 "ok_cont": "OK, continue",
 "prefer_type": "Prefer to type? Type your answer",
 "use_voice": "Use my voice instead",
 "your_answer": "Your answer",
 "submit": "Submit answer",
 "results": "Your interview results",
 "went_well": "What went well",
 "focus_next": "Focus on next",
 "practice_again": "Practice again",
 "pick_another": "Pick another role",
 "sound_on": "Sound on",
 "type_ph": "Type your answer. Aim for 80–200 words.",
 "wait": "Please wait while our AI grades your interview",
 "retry_fb": "Try AI feedback again",
 "pre_title": "Pre-assessment",
 "pre_sub": "Log in with the email the company invited and your personal code. No account needed.",
 "your_email": "Your email",
 "code": "Code",
 "start_iv": "Start interview",
 "why": "Why it works",
 "live_demo": "Live demo",
 "how": "How it works",
 "progress": "Progress",
 "for_co": "For companies",
 "start_prac": "Start practicing",
 "company": "Company",
 "hero1": "Rehearse",
 "hero2": "the room",
 "hero3": "before you walk in.",
 "hero_sub": "An AI interviewer that asks the real questions, listens to your answers, and scores every response on structure, clarity and impact. Instantly.",
 "try_live": "Try a live question",
 "see_how": "See how it works",
 "perf": "Interviews are a performance.",
 "perf2": "Almost nobody gets to rehearse with a real audience.",
 "step1": "Choose your role",
 "step2": "Answer out loud",
 "step3": "Get scored instantly",
 "step4": "Come back stronger",
 "cta1": "Walk in",
 "cta2": "ready.",
 "cta_sub": "Create a free account, pick your role, and answer your first question in under a minute.",
 "cta_btn": "Start your first interview",
 "refund": "Refund policy",
 "goco": "Go to the Company page",
 "d1": "Dashboard",
 "d2": "Interviews",
 "d3": "Participants",
 "d4": "Analytics",
 "d5": "Settings",
 "d6": "Company Admin",
 "d7": "Loading…",
 "d8": "Company tools",
 "d9": "Log out and go to Company log in",
 "d10": "Add your company name",
 "d11": "Company Account",
 "d12": "Overview",
 "d13": "Create Interview",
 "d14": "My Interviews",
 "d15": "Results & Reviews",
 "d16": "Company Settings",
 "d17": "AI Interview Assistant",
 "d18": "Create, run, and analyze interviews with AI.",
 "d19": "Track interview performance, candidate progress, and hiring insights.",
 "d20": "Time range",
 "d21": "Last 7 Days",
 "d22": "Last 30 Days",
 "d23": "Last 90 Days",
 "d24": "All time",
 "d25": "Advanced analytics & reports is a Pro feature",
 "d26": "Upgrade to Pro",
 "d27": "Interview Activity",
 "d28": "Invites Sent",
 "d29": "Interviews Completed",
 "d30": "Candidate Outcomes",
 "d31": "Interview Performance by Role",
 "d32": "Top Candidates",
 "d33": "View All Results →",
 "d34": "Manage your company, team, interview preferences, and integrations.",
 "d35": "Company Profile",
 "d36": "Team & Access",
 "d37": "Integrations",
 "d38": "Billing & Plan",
 "d39": "Update your company's information and branding.",
 "d40": "Company Name",
 "d41": "Company Description",
 "d42": "Website",
 "d43": "(Optional)",
 "d44": "Industry",
 "d45": "Branding",
 "d46": "Customize your company's look. The color is used across this dashboard.",
 "d47": "Custom branding is a Pro feature.",
 "d48": "Upgrade to Pro to add your logo and choose your color.",
 "d49": "Primary Color",
 "d50": "Company Logo",
 "d51": "Change Logo",
 "d52": "Find automatically",
 "d53": "Remove",
 "d54": "Security & Access",
 "d55": "Manage account security and company access.",
 "d56": "Two-Factor Authentication (2FA)",
 "d57": "Soon",
 "d58": "Add an extra layer of security to your account.",
 "d59": "Team Access",
 "d60": "Add or remove team members and set their roles.",
 "d61": "Manage Team →",
 "d62": "Signed in as",
 "d63": "Log out",
 "d64": "Connect your tools to streamline your hiring workflow.",
 "d65": "Applicant Tracking System (ATS)",
 "d66": "Send finished interview results to your ATS.",
 "d67": "Not connected",
 "d68": "More job sites and hiring tools",
 "d69": "Use this",
 "d70": "Webhook URL",
 "d71": "Connect",
 "d72": "Send test",
 "d73": "Disconnect",
 "d74": "Calendar",
 "d75": "Sync interviews, deadlines, and reminders with your calendar.",
 "d76": "Calendar link",
 "d77": "Copy",
 "d78": "Make a new link",
 "d79": "Get an email every time a candidate finishes an interview.",
 "d80": "On",
 "d81": "Email me when a candidate finishes",
 "d82": "Send to",
 "d83": "Save",
 "d84": "Send test email",
 "d85": "Slack",
 "d86": "Get real-time interview updates and results in your Slack workspace.",
 "d87": "Slack webhook URL",
 "d88": "Why Integrate?",
 "d89": "Seamless Workflow",
 "d90": "Keep your hiring tools connected and up to date.",
 "d91": "Real-Time Updates",
 "d92": "Get interview completions, results, and notifications automatically.",
 "d93": "Save Time",
 "d94": "Reduce manual work and focus on hiring the right talent.",
 "d95": "Manage your subscription, usage, and payment details.",
 "d96": "Monthly",
 "d97": "Annual",
 "d98": "Save 20%",
 "d99": "Free",
 "d100": "For small teams getting started.",
 "d101": "/month",
 "d102": "Up to 3 active interview templates",
 "d103": "3 participant interviews per month",
 "d104": "Create your own custom questions",
 "d105": "Basic AI question generation",
 "d106": "Email invitations with unique codes",
 "d107": "Basic results (scores & summaries)",
 "d108": "1 company user",
 "d109": "✓ Current Plan",
 "d110": "Pro",
 "d111": "Recommended",
 "d112": "For growing teams that need more power and scale.",
 "d113": "Unlimited",
 "d114": "interview templates",
 "d115": "participant interviews per month",
 "d116": "Advanced AI feedback (scores, strengths, areas to improve)",
 "d117": "Up to",
 "d118": "team members",
 "d119": "Advanced analytics & reports",
 "d120": "Custom branding (logo, colors, company name)",
 "d121": "Integrations (ATS, Calendar, Slack)",
 "d122": "↑ Upgrade to Pro",
 "d123": "refund policy",
 "d124": "Your Subscription",
 "d125": "Free Plan",
 "d126": "Usage (This Month)",
 "d127": "Resets on",
 "d128": "View Usage Details →",
 "d129": "Payment Method",
 "d130": "No payment method added",
 "d131": "You add a card when you upgrade to Pro.",
 "d132": "Update card",
 "d133": "Billing History",
 "d134": "Date",
 "d135": "Description",
 "d136": "Amount",
 "d137": "Status",
 "d138": "No invoices yet. The Free plan does not generate any.",
 "d139": "View invoices →",
 "d140": "Manage your team members, roles, and permissions.",
 "d141": "Team Members",
 "d142": "+ Invite Member",
 "d143": "Full name",
 "d144": "Work email",
 "d145": "Role",
 "d146": "Send invite",
 "d147": "Cancel",
 "d148": "Pending",
 "d149": "Roles & Permissions",
 "d150": "Access Controls",
 "d151": "Coming soon",
 "d152": "Save changes",
 "d153": "Welcome back,",
 "d154": "Your Interviews",
 "d155": "View All →",
 "d156": "You have no interviews yet. Create one to get started. Each participant you add gets their own code.",
 "d157": "Create Custom Interview",
 "d158": "Build your own interview with AI or from scratch.",
 "d159": "Create with AI",
 "d160": "Generate questions from a role, skills, or job description",
 "d161": "Create Manually",
 "d162": "Write and organize your own custom questions",
 "d163": "Send Interview to Participant",
 "d164": "Interview",
 "d165": "First Name",
 "d166": "Last Name",
 "d167": "Applicant Email",
 "d168": "Participant Code",
 "d169": "Create Invitation",
 "d170": "Participant Results",
 "d171": "Track interview completion, scores, and review responses.",
 "d172": "Filter",
 "d173": "Completed",
 "d174": "In Progress",
 "d175": "Invited",
 "d176": "View all participants →",
 "d177": "+ Create Interview",
 "d178": "← Back",
 "d179": "New interview",
 "d180": "Company name",
 "d181": "Title",
 "d182": "Finish by (optional)",
 "d183": "Generate questions with AI",
 "d184": "Role, skills, or job description",
 "d185": "How many questions",
 "d186": "Generate questions",
 "d187": "Questions",
 "d188": "Time to answer each question",
 "d189": "Write your own question",
 "d190": "Add question",
 "d191": "Add from the practice questions",
 "d192": "Theme or role",
 "d193": "Search all questions",
 "d194": "Select all",
 "d195": "Clear",
 "d196": "Add selected questions",
 "d197": "Candidates",
 "d198": "Save interview",
 "d199": "Sessions",
 "d200": "Loading sessions…",
 "d201": "Applicant",
 "d202": "Search participants...",
 "d203": "Search…",
 "d204": "Search team members…",
 "d205": "Name",
 "d206": "Score",
 "d207": "Decision",
 "d208": "Actions",
 "d209": "Review",
 "d210": "Pass",
 "d211": "Fail",
 "d212": "Passed",
 "d213": "Failed",
 "d214": "Grade with AI",
 "d215": "Delete",
 "d216": "Copied",
 "d217": "Not started",
 "d218": "In progress",
 "d219": "Copy code",
 "d220": "Edit interview",
 "d221": "Open interview",
 "d222": "Delete participant",
 "d223": "Let them retake",
 "d224": "Resend invite",
 "d225": "Manage subscription",
 "d226": "View participants",
 "d227": "Date candidates should finish by",
 "d228": "Company sections",
 "d229": "Settings sections"
};
  const dicts = { en: EN };
  let current = 'en';
  let reverse = null; // English text -> id
  const norm = (s) => String(s).replace(/\s+/g, ' ').trim();
  function buildReverse() { reverse = Object.create(null); Object.keys(EN).forEach((id) => { reverse[norm(EN[id])] = id; }); }

  function tr(english) { // English text -> current language (or the same text)
    if (!reverse) buildReverse();
    const id = reverse[norm(english)];
    const d = dicts[current];
    return id && d && d[id] ? d[id] : english;
  }

  /* ----- applying a language to the page ----- */
  const ATTRS = ['placeholder', 'aria-label', 'title', 'alt'];
  const orig = new WeakMap(); // node or element -> the English it started with
  let writing = false;

  function textNode(n) {
    const raw = n.nodeValue;
    if (!raw || !raw.trim()) return;
    const lead = /^\s*/.exec(raw)[0], trail = /\s*$/.exec(raw)[0];
    const core = raw.slice(lead.length, raw.length - trail.length);
    let rec = orig.get(n);
    if (!rec || (rec.shown !== core && rec.en !== core)) rec = { en: core, shown: core }; // new, or changed by the page
    const out = tr(rec.en);
    rec.shown = out;
    orig.set(n, rec);
    if (out !== core) n.nodeValue = lead + out + trail;
  }
  function attrs(el) {
    for (let i = 0; i < ATTRS.length; i++) {
      const a = ATTRS[i];
      if (!el.hasAttribute || !el.hasAttribute(a)) continue;
      const raw = el.getAttribute(a);
      const key = a + '|' + raw;
      let rec = orig.get(el) || {};
      const r = rec[a];
      if (!r || (r.shown !== raw && r.en !== raw)) rec[a] = { en: raw, shown: raw };
      const out = tr(rec[a].en);
      rec[a].shown = out;
      orig.set(el, rec);
      if (out !== raw) el.setAttribute(a, out);
    }
  }
  function walk(root) {
    if (!root) return;
    if (root.nodeType === 3) { if (root.parentNode && !/^(SCRIPT|STYLE|TEXTAREA|CODE|PRE)$/.test(root.parentNode.nodeName) && !(root.parentNode.closest && root.parentNode.closest('[data-i18n-skip]'))) textNode(root); return; }
    if (root.nodeType !== 1 || /^(SCRIPT|STYLE)$/.test(root.nodeName) || (root.closest && root.closest('[data-i18n-skip]'))) return;
    attrs(root);
    for (let c = root.firstChild; c; c = c.nextSibling) walk(c);
  }
  function titleOf() {
    const t = document.title;
    if (!orig.has(document)) orig.set(document, { en: t, shown: t });
    let rec = orig.get(document);
    if (rec.shown !== t && rec.en !== t) rec = { en: t, shown: t };
    const m = /^(.*) — (AI Interview Chat)$/.exec(rec.en);
    const out = m ? tr(m[1]) + ' — ' + m[2] : tr(rec.en);
    rec.shown = out; orig.set(document, rec);
    if (document.title !== out) document.title = out;
  }
  function apply() {
    writing = true;
    try {
      const l = byCode(current);
      document.documentElement.setAttribute('lang', current);
      document.documentElement.setAttribute('dir', l && l.rtl ? 'rtl' : 'ltr');
      walk(document.body);
      titleOf();
    } finally { writing = false; }
  }

  let observer = null;
  function watch() {
    if (observer || !window.MutationObserver) return;
    observer = new MutationObserver(function (muts) {
      if (writing || current === 'en') return;
      writing = true;
      try {
        muts.forEach(function (m) {
          if (m.type === 'characterData') walk(m.target);
          else if (m.type === 'attributes') attrs(m.target);
          else m.addedNodes.forEach(walk);
        });
      } finally { writing = false; }
    });
    observer.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  }

  function load(code) {
    return new Promise(function (resolve) {
      if (dicts[code]) return resolve();
      const s = document.createElement('script');
      s.src = '/lang/' + code + '.js';
      s.onload = () => resolve(); s.onerror = () => resolve();
      document.head.appendChild(s);
    });
  }

  // The choice is also kept in the account (users/{uid}/prefs/language), so it follows the user to other devices.
  function db() { try { return window.firebase && firebase.firestore && AIIC_AUTH.auth ? firebase.firestore() : null; } catch (e) { return null; } }
  function saveRemote(uid, code) { try { const d = db(); if (d) d.doc('users/' + uid + '/prefs/language').set({ code: code }).catch(function () {}); } catch (e) {} }
  function loadRemote(uid) {
    return new Promise(function (resolve) {
      try {
        const d = db(); if (!d) return resolve(null);
        const t = setTimeout(() => resolve(null), 4000);
        d.doc('users/' + uid + '/prefs/language').get().then(function (snap) { clearTimeout(t); const c = snap.exists && snap.data().code; resolve(c && byCode(c) ? c : null); }, function () { clearTimeout(t); resolve(null); });
      } catch (e) { resolve(null); }
    });
  }

  function set(code, uid) {
    if (!byCode(code)) code = 'en';
    store.set(KEY, code);
    if (uid) { store.set(KEY + '_' + uid, code); saveRemote(uid, code); }
    return load(code).then(function () {
      current = dicts[code] || code === 'en' ? code : 'en';
      apply(); watch();
      const sel = document.getElementById('aiicLang'); if (sel) sel.value = current;
      document.dispatchEvent(new CustomEvent('aiic-lang', { detail: current }));
    });
  }

  /* ----- the language box and the first-login question ----- */
  const css = '#aiicLang{position:fixed;bottom:14px;left:14px;z-index:60;background:var(--accent,#2563eb);color:#fff;border:0;border-radius:10px;padding:8px 10px;font:600 14px Inter,system-ui,sans-serif;cursor:pointer;max-width:48vw}' +
    '#aiicLang option{color:#111;background:#fff}' +
    '.lg-back{position:fixed;inset:0;z-index:100;background:rgba(0,0,0,.6);display:flex;align-items:center;justify-content:center;padding:16px}' +
    '.lg-card{background:var(--bg,#0f172a);color:var(--text,#f8fafc);border:1px solid rgba(255,255,255,.18);border-radius:16px;padding:24px;max-width:520px;width:100%;max-height:90vh;overflow:auto}' +
    '.lg-card h2{margin:0 0 6px;font-size:22px}.lg-card p{margin:0 0 16px;opacity:.8;font-size:14px}' +
    '.lg-grid{display:grid;grid-template-columns:repeat(2,1fr);gap:10px}' +
    '.lg-grid button{background:var(--accent,#2563eb);color:#fff;border:0;border-radius:10px;padding:12px;font:600 16px Inter,system-ui,sans-serif;cursor:pointer}' +
    '.lg-grid button:hover{filter:brightness(1.12)}';
  function addStyle() { if (document.getElementById('aiicLangCss')) return; const s = document.createElement('style'); s.id = 'aiicLangCss'; s.setAttribute('data-i18n-skip', ''); s.textContent = css; document.head.appendChild(s); }

  function box(uid) {
    if (document.getElementById('aiicLang')) return;
    const sel = document.createElement('select');
    sel.id = 'aiicLang'; sel.setAttribute('data-i18n-skip', ''); sel.setAttribute('aria-label', 'Language');
    LANGS.forEach((l) => { const o = document.createElement('option'); o.value = l.code; o.textContent = l.name; sel.appendChild(o); });
    sel.value = current;
    sel.addEventListener('change', () => set(sel.value, currentUid()));
    document.body.appendChild(sel);
  }

  function ask(uid) { // "What language do you want the system to be in?" shown in every language at once
    if (document.getElementById('aiicLangAsk')) return;
    const back = document.createElement('div');
    back.className = 'lg-back'; back.id = 'aiicLangAsk'; back.setAttribute('data-i18n-skip', '');
    back.innerHTML = '<div class="lg-card" role="dialog" aria-modal="true" aria-labelledby="lgT"><h2 id="lgT">Choose your language · 选择语言 · भाषा चुनें · Elige tu idioma · اختر لغتك</h2>' +
      '<p>Which language should the site use? You can change it later with the language box in the corner.</p><div class="lg-grid"></div></div>';
    const grid = back.querySelector('.lg-grid');
    LANGS.forEach(function (l) {
      const b = document.createElement('button'); b.type = 'button'; b.textContent = l.name; b.lang = l.code;
      b.addEventListener('click', function () { set(l.code, uid).then(() => back.remove()); });
      grid.appendChild(b);
    });
    document.body.appendChild(back);
  }

  let uidNow = null;
  const currentUid = () => uidNow;

  function init() {
    addStyle();
    const saved = store.get(KEY);
    if (saved && byCode(saved)) set(saved); else apply();
    box();
    const A = window.AIIC_AUTH;
    if (!A || !A.ready) return;
    A.ready.then(function () {
      const u = A.getUser && A.getUser();
      if (!u || !u.uid) return;
      uidNow = u.uid;
      const mine = store.get(KEY + '_' + u.uid);
      if (mine && byCode(mine)) { if (mine !== current) set(mine); return; }
      loadRemote(u.uid).then(function (remote) {
        if (remote) { store.set(KEY + '_' + u.uid, remote); if (remote !== current) set(remote); }
        else ask(u.uid);
      });
    });
  }

  window.AIIC_I18N = {
    LANGS: LANGS, t: tr, set: set, apply: apply,
    code: () => current,
    speech: () => (byCode(current) || LANGS[0]).speech,
    add: function (code, dict) { dicts[code] = dict; },
    supports: (c) => !!byCode(c)
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
