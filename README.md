# AI Interview Chat — Landing Page

> Rehearse the room before you walk in.

The marketing site for **AI Interview Chat**, an AI interviewer that asks realistic questions for your target role, scores every answer on structure, clarity, impact and relevance, and saves your progress between sessions.

It's a static site with no build step and no dependencies: plain HTML, CSS and JavaScript.

## Files

| File | What it does |
|---|---|
| `index.html` | Page structure: nav, hero, problem, live demo, how it works, progress, call to action, footer |
| `styles.css` | All styling. Change `--accent` at the top to re-theme the whole page |
| `script.js` | Hero waveform, role marquee, interactive demo, scroll-reveal animations |
| `favicon.svg` | Browser tab icon |

## Run it locally

Open `index.html` in a browser, or serve the folder:

```bash
python3 -m http.server 8000
# then visit http://localhost:8000
```

## Deploy to GitHub Pages

1. Create a **public** repository on GitHub named `ai-interview-chat`.
2. Upload these files to the root of the repo (drag and drop them on the repo page and click **Commit changes**), or push from the command line:

   ```bash
   git init
   git add .
   git commit -m "Add AI Interview Chat landing page"
   git branch -M main
   git remote add origin https://github.com/rolandngoy/ai-interview-chat.git
   git push -u origin main
   ```

3. In the repo, go to **Settings → Pages**.
4. Under **Build and deployment**, set **Source** to *Deploy from a branch*, choose **main** and **/ (root)**, and click **Save**.
5. After a minute or two the site is live at:

   **https://rolandngoy.github.io/ai-interview-chat/**

Every time you push a change to `main`, the same URL updates automatically.

### Optional: custom domain

In **Settings → Pages → Custom domain**, enter your domain (for example `aiinterviewchat.com`), then add the DNS records GitHub shows you at your domain registrar. Tick **Enforce HTTPS** once it's available.

## Customizing

- **Accent color:** edit `--accent` in `styles.css` (alternatives that work well: `#6EE7D2`, `#C6F36D`, `#F2A86B`).
- **Demo questions:** edit the `DEMO` array in `script.js`. Each role has a question, a sample answer, four scores and a coaching tip.
- **Call-to-action links:** the buttons currently scroll to the demo. When the app has a live sign-up URL, change their `href` in `index.html`.

## Accessibility

- Semantic buttons, links and landmarks; visible keyboard focus.
- Respects `prefers-reduced-motion`: all animation turns off for users who ask for it.
- Responsive down to phone width.

---

Built by [Roland Ngoy](https://www.linkedin.com/in/roland-ngoy-5319532a7/).

## Accounts and history (Firebase)

Accounts and practice history are stored in Firebase so they follow users across devices.

1. Create a project at [console.firebase.google.com](https://console.firebase.google.com).
2. **Build → Authentication → Get started.** Enable the **Email/Password** and **Google** providers.
3. **Authentication → Settings → Authorized domains:** add your live site's domain (for example `your-app.azurestaticapps.net`). `localhost` is already allowed.
4. **Build → Firestore Database → Create database.** Then open the **Rules** tab and paste the contents of `firestore.rules`.
5. **Project settings → Your apps → Web (`</>`).** Register an app and copy the config values into `config.js`.

### Company accounts (Company page)

The Company page (`company.html`) has **Log in** and **Create account** (any email and a password), plus Google. There is no company sign-up form: after logging in, the owner clicks "Add your company name" in the dashboard's sidebar and types it. The logo is then found automatically: `/api/company-logo` has the AI name the company's official website, then fetches that site's icon (Google's favicon service, then DuckDuckGo's). The name and logo are kept in this browser and in `companies/{uid}` in Firestore, and show in the sidebar and top bar (with no match, a letter badge is shown). The lookup uses the same AI keys as the interviewer and `DAILY_LOGO_LOOKUPS` (default 10 per user per day). Any email or Google account can use the company tools, so **publish the updated `firestore.rules`** (Firebase console → Firestore → Rules) and make sure Email/Password sign-in is enabled. **Sign in with Microsoft** (Entra External ID) is also available; see "Microsoft sign-in" below.

### Company integrations (Settings → Integrations)

A company can connect **Slack** (an Incoming Webhook URL) and a **custom webhook** (the ATS card: for Zapier, Make, or an ATS's own incoming webhook; picking Workday, Greenhouse, Indeed, Glassdoor or LinkedIn just labels the payload). When a candidate finishes a pre-assessment, the browser calls `/api/integration-notify`; the server checks the candidate's token, reads the company's saved addresses from `companies/{uid}.integrations`, and posts a message (Slack) or JSON (webhook) once per candidate (`notifiedAt` on the session). Addresses are checked on the server: Slack must be `https://hooks.slack.com/services/…`, a webhook must be a public `https://` address (private/internal addresses are refused and redirects are not followed). **Send test** posts a test message. **Calendar** gives the company a private iCalendar link (`/api/calendar-feed?t=TOKEN`, token stored in `companies/{uid}.integrations.calendarToken`) that Google Calendar, Outlook and Apple Calendar can subscribe to, with an "Add to…" button for each. It lists each interview's optional **Finish by** date (set in the interview editor, with a reminder) and every completed interview. Anyone with the link can read candidate names, so the company can make a new link or disconnect to revoke it. It does not use each provider's sign-in, so it needs no extra setup. This needs `FIREBASE_SERVICE_ACCOUNT` and the latest `firestore.rules`.

### Billing & Plan (Settings → Billing & Plan)

Laid out like `images/Billing.jpg`: a Monthly / Annual toggle, a **Free** plan ($0) and a **Pro** plan ($20/month, or $192/year = $16/month), **Your Subscription** with this month's usage (participant interviews started or finished this calendar month, against the Free plan's 3, resetting on the 1st), a payment-method area and billing history. No payments are taken: every company is on Free, **Add Payment Method** is disabled, there are no invoices, and **Upgrade to Pro** saves `planRequest` (plan and billing period) on `companies/{uid}`. The plan limits (3 templates, 3 interviews a month, and so on) are shown but **not enforced**. Real paid plans would need a payment provider (for example Stripe) and server keys in Azure.

### Team & Access (Settings → Team & Access)

A roster for now. The owner appears as **Company Admin**; the company can invite teammates (name, email, role: Recruiter, Interviewer or Viewer), search, change roles and remove them. Invited people are saved on `companies/{uid}.team` as **Pending** and cannot yet sign in to the company's interviews (shared access needs email verification and a rules change, and is not built). **Restrict invites to my domain** is real: when on, invites must use that email domain. "Require 2FA" is shown as Soon. Up to 25 team members.

### Analytics (company dashboard → Analytics)

Built from the company's own interviews and sessions, for Last 7 / 30 / 90 days or all time: five numbers (interviews created, invites sent, completed interviews, completion rate, average score, each compared with the period before), a cumulative **Interview Activity** line chart, **Candidate Outcomes** (Strong Match is a score of 85% or more, Potential Match 70–84%, Not a Match below 70%, from the same score the dashboard uses), **Interview Performance by Role** and the **Top Candidates**. Invites are counted on the day an interview is created, so completion rate is completed interviews divided by invites in the period (capped at 100%).

### Microsoft sign-in (Company page, Entra External ID)

The Company page (`company.html`) offers **Sign in with Microsoft** through Microsoft Entra External ID (an OpenID Connect provider in Firebase), next to email and Google. It needs this one-time setup:

1. **Upgrade Firebase Authentication to Identity Platform** (Firebase console → Authentication → *Upgrade*). OpenID Connect providers need it.
2. In the [Microsoft Entra admin center](https://entra.microsoft.com), use your external tenant. **App registrations → New registration**, with **Redirect URI** (Web) `https://ai-interview-chat-52c57.firebaseapp.com/__/auth/handler`. Copy the **Application (client) ID**, then **Certificates & secrets → New client secret** and copy the secret *value*.
3. Under **User flows**, create a sign-up and sign-in flow and add this app to it.
4. In Firebase: **Authentication → Sign-in method → Add new provider → OpenID Connect.** Choose the *code flow*, set the **Provider ID** to `entra` (it becomes `oidc.entra`, which `config.js` expects), paste the client ID and secret, and for **Issuer** use `https://<tenant-subdomain>.ciamlogin.com/<tenant-id>/v2.0`. Save.

The client secret goes only into the Firebase console, never into this repo. If you use a different Provider ID, change `entraProviderId` in `config.js` (`microsoft.com` switches to Firebase's built-in Microsoft provider).

### Languages

The site is offered in 20 languages: English, Mandarin Chinese, Hindi, Spanish, Arabic, French, Bengali, Portuguese, Russian, Urdu, German, Indonesian, Japanese, Turkish, Vietnamese, Korean, Lingala, Swahili, Italian and Polish (Arabic and Urdu switch the page to right-to-left). After logging in, a new account is asked which language it wants; the answer is remembered in this browser for that account, and the language box in the bottom-left corner changes it any time. `i18n.js` holds the English list and swaps matching text, placeholders and labels in place (including messages the page adds later); each other language is a file in `lang/` with the same ids (`api/test/langs.test.js` checks that none is missing). To translate more text, add an id to the English list in `i18n.js` and to every file in `lang/`. Text with no entry stays in English. The interviewers also *speak* the chosen language: their scripted lines (introductions, the question list, hand-offs) are translated by the AI in batches (`mode: 'translate'` on `/api/interviewer`, cached per language, counts toward `DAILY_AI_REPLIES`), and lines the AI writes arrive in that language already. Roland always gets a man's voice and Makenzie a woman's: voices are matched by name against lists of known male and female voices for each language; a voice of unknown gender is pitch-shifted instead, and if only the wrong gender is installed the pitch is shifted hard (a browser cannot create a voice it does not have, so install a voice for the language in the system settings for the best result). The chosen language is also used for the interview itself: speech recognition and the interviewers' voices, and the AI's follow-ups, reactions, grading feedback and summaries (`lang` is sent to `/api/interviewer` and `/api/feedback`). The practice question bank, the company dashboard's long text and the emails are still English.

### Company pre-assessments

After a Microsoft or Google log in, `/company-home` is the company dashboard, laid out like `images/companyview.jpg`: a dark top bar and sidebar (Overview, Create Interview, My Interviews, Participants, Results & Reviews) around a light work area. Overview shows four numbers for a chosen time range (Total Participants, Completed Interviews, Avg. Score, Avg. Interview Time, each compared with the period before it), the latest interviews, **Create with AI** / **Create Manually**, **Send Interview to Participant** (pick an interview, enter an email, and a personal code is made; copy the code and send it, since the site does not send email) and a searchable, filterable **Participant Results** table with a Review button per person. The score is the average of the answers' letter grades (A about 95, B 85, C 75, D 65, F 45). Analytics and Settings are shown as "Soon". **Create with AI** asks the AI (`/api/interviewer`, `mode: generate`, counts toward `DAILY_AI_REPLIES`) for questions from a role, skills or job description. The interview actions:

- **New pre-assessment:** company name, title, role, the questions, and the candidate emails. There is no shared code: each candidate email gets its own personal code (like `ABCD-EFGH`) when the assessment is saved, shown next to that candidate on the dashboard with a Copy button. Existing assessments made with the old shared code need one **Edit → Save** to create personal codes. Questions can be written by the company, picked from the practice questions (`questions.js`, by role, plus general behavioral questions), or both. Up to 50 questions (the AI can generate up to 30 at a time) and 300 candidates. The company also sets how long a candidate has to answer: one time for every question (30 seconds up to 10 minutes, or no limit) and, if wanted, a different time for any single question.
- **Review sessions:** every invited candidate with their status (not started, in progress, completed), overall grade, AI summary, and each answer with its grade and feedback. **Let them retake** deletes a candidate's answers so they can start again.

Candidates open `pre-assessment.html`, type the invited email and their personal code, and click **Log in**. No account is created. The server (`/api/candidate-login`, needs `FIREBASE_SERVICE_ACCOUNT`) checks that the code was made for that email (`candidateCodes/{CODE}`, readable only by the company) and signs the candidate in with a Firebase custom token that is valid for that one pre-assessment only. A wrong code and an email that was not invited look the same ("not found"), and each network address gets 60 attempts a day. Roland and Makenzie then ask exactly the company's questions (no extra AI follow-up questions). When a question has a time limit, the interviewer says how long the candidate has, a countdown shows on screen, and when it reaches zero the answer given so far is sent automatically (or "no answer" if nothing was said). The candidate does not see grades; the session is saved for the company at `assessments/{id}/sessions/{uid}`. You can also send each candidate a link that fills in their code: `/pre-assessment?code=ABCD-1234`.

Who can do what is enforced by `firestore.rules`, so **paste the updated rules into Firestore → Rules and publish them** whenever they change:

- Any email or Google account can create pre-assessments (pre-assessment candidates cannot), and only the company that created one can see, edit or delete it and its sessions.
- A candidate's token carries their invited email and the one pre-assessment (internal id) their code belongs to, so they can only open that pre-assessment and only their own session.
- A finished session can be updated for 2 hours (so the AI grades can be saved) and is then locked.

Note: the email and code are the only proof, so anyone who knows both an invited email and that email's own code can log in as that candidate (the email is not verified by sending a message to it). Send each candidate only their own code. Taking an email off the list removes its code.

The values in `config.js` are public by design; the Firestore rules are what keep each user's history private.

## AI interviewers (OpenAI or Claude)

Two AI interviewers, Makenzie and Roland, hold a real conversation in practice interviews. Roland opens with small talk ("How are you doing today?"), and after every answer the AI replies to what the candidate actually said, including personal things ("I'm not having a good day" gets a caring reply, and up to 3 short check-ins), then asks the next question in its own words, or a follow-up when the answer calls for one. A planned list of topics still guides the interview so it covers the role and ends at 15 questions; only real interview questions are graded, small talk is not. If the AI is unavailable, the interview falls back to the planned questions with simple reactions. Company pre-assessments are not changed: they still ask exactly the company's questions. The browser calls `/api/interviewer`, a small Azure Function in `api/` that is deployed with the site. The AI key (OpenAI or Anthropic) is stored only in Azure's server settings and never reaches the browser or this repo.

**One-time setup**

1. Create an API key at [platform.openai.com/api-keys](https://platform.openai.com/api-keys) (or [console.anthropic.com](https://console.anthropic.com) for Claude), and set a monthly **budget limit** there. Never put the key in a file in this repo.
2. In Firebase: **Project settings → Service accounts → Generate new private key.** This downloads a JSON file.
3. In the Azure portal, open your Static Web App → **Settings → Environment variables** and add:

   | Name | Value |
   |---|---|
   | `OPENAI_API_KEY` | your OpenAI API key. When set, OpenAI is used. |
   | `OPENAI_MODEL` | optional: defaults to `gpt-4.1-mini` |
   | `OPENAI_FEEDBACK_MODEL` | optional: model for grades and feedback. Defaults to `OPENAI_MODEL`. |
   | `ANTHROPIC_API_KEY` | only if you use Claude instead of OpenAI |
   | `FIREBASE_SERVICE_ACCOUNT` | the full contents of the service account JSON |
   | `DAILY_AI_REPLIES` | optional: interviewer replies per user per day (default `60`, about 4 interviews) |
   | `AI_MODEL` | optional: defaults to `claude-opus-5-5`. `claude-haiku-5-5` is much cheaper and faster. |
   | `AI_FEEDBACK_MODEL` | optional: model for the end-of-interview grades and feedback. Defaults to `AI_MODEL`, then `claude-opus-5-5`. |
   | `DAILY_AI_FEEDBACK_CALLS` | optional: grading requests per user per day (default `60`, about 6 interviews; one interview uses about 7). |
   | `ADMIN_EMAILS` | optional: comma-separated admin emails for `admin.html` (default `rolandngoy0703@gmail.com`). The admin must sign in with Google, or a verified email, because the server only accepts verified emails. The admin page needs `FIREBASE_SERVICE_ACCOUNT` but not the Claude key. |

4. Push to `main`. The workflow deploys the `api/` folder with the site.

If the key is missing, the limit is reached, or the API is down, interviews carry on with the built-in questions.

**Characters:** the faces and voices are in `interviewers.js` and the personalities are in `api/src/personas.js`. Photos are in `images/` (full-size originals are kept locally in `images/originals/`, which git ignores).

**Grades and feedback:** when an interview ends, the browser sends the answers to `/api/feedback` a few at a time (the platform allows about 45 seconds per request) and then once for the overall summary. Each answer gets a grade from A (strong) to F (failing), feedback, one tip and an example of a stronger answer. Without the AI, the results page falls back to automatic scores. `interviewer` and `feedback` are separate Azure Functions in `api/src/functions/`.

**Tests:** `cd api && npm install && npm test`.

## Pro plan payments (Stripe)

Companies upgrade to Pro ($20/month or $192/year) from **Company Settings → Billing & Plan**. Payment happens on Stripe's own checkout page, and companies cancel, switch plans, update cards and download invoices in Stripe's billing portal. Card details never touch this app.

How it fits together:

| Piece | What it does |
|---|---|
| `api/src/functions/billing.js` | `POST /api/billing-checkout`, `POST /api/billing-portal`, `POST /api/stripe-webhook` |
| `api/src/billing.js` | The logic (tested in `api/test/billing.test.js`) |
| Firestore `billing/{uid}` | The company's plan. **Only the webhook writes it**; companies can read theirs but never change it (see `firestore.rules`) |

### Set up

1. **Stripe → Product catalog:** the product *AI Interview Chat Pro (Companies)* has a monthly and a yearly price. Copy each price ID (`price_...`).
2. **Stripe → Developers → Webhooks → Add endpoint:**
   - URL: `https://<your-site>/api/stripe-webhook`
   - Events: `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`
   - Copy the **signing secret** (`whsec_...`).
3. **Stripe → Settings → Billing → Customer portal:** turn on canceling, switching between the monthly and yearly prices, and updating payment methods, then save.
4. **Azure → your Static Web App → Settings → Environment variables:** add

   | Name | Value |
   |---|---|
   | `STRIPE_SECRET_KEY` | `sk_test_...` (Developers → API keys) |
   | `STRIPE_WEBHOOK_SECRET` | `whsec_...` from step 2 |
   | `STRIPE_PRICE_MONTHLY` | the $20/month price ID |
   | `STRIPE_PRICE_YEARLY` | the $192/year price ID |
   | `SITE_URL` | optional, e.g. `https://aiinterviewchat.net` |

5. **Firebase → Firestore → Rules:** paste the updated `firestore.rules` and publish.

Test with card `4242 4242 4242 4242`, any future date and any CVC. To go live, turn off test mode in Stripe, finish **Verify your business**, recreate the product and webhook in live mode, and swap the four values for the live ones.

### Email notifications (a company gets an email when a candidate finishes)

On by default for every company, sent to the account's email (they can change the address or switch it off on Integrations → Email). It uses the same trigger as Slack and the webhook (`/api/integration-notify`, once per finished interview), so it only runs after the candidate's final answer. Settings live in `companies/{uid}.integrations` (`emailTo`, `emailOff`). The email names the candidate and interview, shows the overall grade and links to `/company-home#review/<interview>`. **Send test email** only ever sends to the address the company has saved (5 a day).

Sending needs an email provider. The code uses [Resend](https://resend.com) (free for 3,000 emails a month):
1. Create a Resend account → **Domains** → add your domain (for example `aiinterviewchat.dev`) and add the DNS records it shows (SPF and DKIM) at your domain host. Wait until it says Verified.
2. **API Keys** → create a key with "Sending access".
3. Azure → your Static Web App → **Environment variables**, add:
   - `RESEND_API_KEY` = the key
   - `EMAIL_FROM` = `AI Interview Chat <notifications@aiinterviewchat.dev>` (an address on the verified domain)
4. Save. Until both are set, no emails are sent and the test button says email is not set up.

**Team invitations:** adding someone under Team & Access → **+ Invite Member** also emails them (same Resend setup as above) through `/api/team-invite`. The email names their role and what it allows, and replies go to the admin. The server only mails addresses that are on the company's saved team, and a candidate login cannot call it (25 a day per company). **Resend invite** is in each member's ⋯ menu. Note: teammates can only be recorded for now. They cannot yet sign in to the company's workspace, so the email just tells them to create an account.

**Welcome email:** every brand-new account gets one email (same Resend setup): practice accounts (login page, email or Google) get a "start practicing" email, company accounts (Company page) get a "set up your first interview" email. The browser asks `/api/welcome` right after the account is created; the server only sends if the account was created in the last 30 minutes and has not been welcomed before (`welcomed/{uid}` in Firestore, written by the server only), and never to pre-assessment candidates. People who already had an account do not get one.

### Pass / Fail on a finished candidate

Results & Reviews → **Review** (or an interview's candidate list) → expand a finished candidate → **Your decision: Pass | Fail** (green and red). **Fail** asks for confirmation and then emails the candidate a kind, fairly long message saying the company will not move forward (sent once per attempt; it shows the company's name as the sender, signs off as the company's hiring team and never mentions AI Interview Chat, although the address it is sent from is still your verified domain's; replies go to the company's email; it never includes scores or feedback). **Pass** only records the decision: nothing is sent, so the company writes to the candidate itself. A small Passed/Failed tag also shows in the Status column. Decisions are saved by the server (`/api/decision`) in `decisions/{interviewCode}__{candidateUid}`; the rules let the owning company read them but nobody write them, so **publish the updated `firestore.rules`** (Firebase console → Firestore → Rules). If the email provider is not set up, the decision is still saved and the page says the email was not sent (click Fail again to retry). A retake counts as a fresh attempt with no decision.

**Deleting a participant:** once a decision has been made, a **Delete participant** button appears on the candidate (review page) and in the table's ⋯ menu. For a candidate who **passed**, the page first asks whether you already emailed them the next step; for one who **failed** it simply asks "Are you sure?". Deleting removes them from the interview (their name and code), deletes their answers, and clears the saved decision (`/api/decision` with `decision: 'clear'`). It cannot be undone, and nothing is emailed.

### Announcing a Pro price increase to every subscriber

Admin page (`/admin`, the site admin only) → **Announce a Pro price increase**. Enter the monthly price now and the new one (and optionally the yearly pair), pick the date the new price starts, click **Send me a preview** (goes only to the admin's own email), then **Email all subscribers**. Every Pro subscriber (active, trialing or past due; found in `billing/{uid}`) gets one email: the old and new price for their interval, the start date, that nothing needs doing to keep Pro, and how to cancel before then. Each subscriber gets a given announcement once (`priceNotices/{id}/sent/{uid}`, written by the server), so clicking twice is safe, and a failed send is released so it can be retried. The page asks for confirmation (and warns if the start is under 30 days away). Only increases are accepted. Uses the same Resend setup as the other emails.

This only emails people. It does not change what Stripe charges: create the new price in Stripe, update the price IDs in Azure for new customers, and move existing subscriptions to the new price (or leave them on the old one) in Stripe. The prices shown on the Billing & Plan page are in `company-home.html` and `company-home.js` and must be updated by hand.

**Cancellation email:** when a Pro subscriber cancels (Stripe's `customer.subscription.updated` with `cancel_at_period_end` turning on, or `customer.subscription.deleted` for an immediate cancel), the Stripe webhook emails them a short "We're sorry to see you go" message from AI Interview Chat: Pro stays until the period ends, what they would miss, a "Keep my Pro plan" button to Billing & Plan, and an invitation to reply (replies go to `aiinterviewchat@gmail.com`). One email per subscription (`cancelEmails/{subscriptionId}`, written by the server; resuming and cancelling again sends a new one). Abandoned checkouts and ordinary updates send nothing, and an email problem never fails the webhook. The Stripe webhook must send both `customer.subscription.updated` and `customer.subscription.deleted` (see the Stripe steps above).

### Real grades for company interviews (no more automatic F)

A candidate's browser asks the AI for grades right after the last answer, but if they close the page first (or the AI is busy) the answers are left without an AI grade, and the old automatic formula used to show an F for them. The company pages now never show that formula's grade: an answer without an AI grade shows "…" and "Not graded yet", and the score stays "—". When the company opens its results, every finished candidate whose answers are not all graded is sent to `/api/grade-session` (once per visit, one at a time). The server, for the company that owns the interview only, has the AI grade the missing answers (an empty answer is an F), writes the grades, feedback, summary and overall grade back to the candidate's session, and the page refreshes with the real grades. A **Grade with AI** button retries it. It uses the same AI settings as `/api/feedback` (`OPENAI_API_KEY` or the Anthropic key in Azure) and `DAILY_GRADE_CALLS` (default 100 requests per company per day). It grades regardless of the old "AI scoring" setting.

**Admin and Pro:** the site admin (the verified emails in `ADMIN_EMAILS`, default `rolandngoy0703@gmail.com`) is treated as having every Pro feature without a plan. The company page asks `/api/whoami` (checked on the server from the signed-in token, never from the browser) and the Billing & Plan page then shows "Pro Plan (Admin)", the 100-interview allowance, and no upgrade button. If plan limits are ever enforced, check the same admin flag on the server so the admin is never blocked.

### Free and Pro: what is locked

Everything on the Pro list only works for a company with an active Pro subscription (or the site admin). Free keeps what is on the Free list.

| Pro feature | How it is locked |
|---|---|
| 100 participant interviews a month (Free: 3) | **Server**: a candidate's log in (`/api/candidate-login`) counts against the company's month (`usage/{owner}_{yyyymm}`, server only). When it is used up the candidate sees "This company has reached the number of interviews it can run this month." Someone who already started may always resume. |
| Integrations: Slack, webhook/ATS, Calendar | **Server**: `/api/integration-notify` only posts to Slack/webhooks for Pro companies (the email to the company stays free), and `/api/calendar-feed` returns 402 for Free. **Page**: the three cards show 🔒 Pro and send a Free company to Billing & Plan. |
| Up to 10 team members (Free: just you) | **Server**: `/api/team-invite` returns 402 for Free. **Page**: Invite Member is locked. |
| Unlimited interview templates (Free: 3) | **Page only**: creating a 4th interview sends a Free company to Billing & Plan. |
| Advanced analytics & reports | **Page only**: the Analytics page shows an upgrade card. |
| Custom branding (logo, color) | **Page only**: Free companies keep their name, but the logo and color controls are locked and the default look is shown. |
| Advanced AI feedback (strengths, areas to improve, per-answer feedback) | **Page only**: Free sees grades and the short summary; the detailed feedback shows an upgrade note. |

"Page only" rows are enforced in the browser, because those actions write straight to Firestore, so a technical user could get around them. Making them unbreakable would mean moving interview creation and saving through the server.
