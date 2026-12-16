/* AI Interview Chat — "Feedback" button on every page (bottom right). The note is emailed to the site owner by /api/sitefeedback. */
(function () {
  'use strict';
  if (document.getElementById('aiicFbBtn')) return;
  const css = '#aiicFbBtn{position:fixed;bottom:14px;right:14px;z-index:60;background:var(--accent,#2563eb);color:#fff;border:0;border-radius:999px;padding:10px 16px;font:600 14px Inter,system-ui,sans-serif;cursor:pointer;box-shadow:0 8px 24px -8px rgba(0,0,0,.45)}' +
    '#aiicFbBtn:hover{filter:brightness(1.08)}' +
    '.fb-back{position:fixed;inset:0;z-index:110;background:rgba(0,0,0,.6);display:flex;align-items:center;justify-content:center;padding:16px}' +
    '.fb-back[hidden]{display:none}' +
    '.fb-box{width:100%;max-width:460px;background:#fff;color:#1D1F3A;border-radius:16px;padding:22px;box-shadow:0 24px 60px -16px rgba(0,0,0,.6);font-family:Inter,system-ui,sans-serif}' +
    '.fb-box h2{margin:0 0 6px;font:700 20px "Space Grotesk",Inter,system-ui,sans-serif}' +
    '.fb-box p{margin:0 0 12px;font-size:14px;line-height:1.5;color:#5B6078}' +
    '.fb-box textarea,.fb-box input[type=email]{width:100%;box-sizing:border-box;border:1px solid #CBD0E3;border-radius:10px;padding:10px 12px;font:15px/1.5 Inter,system-ui,sans-serif;color:#1D1F3A;background:#fff}' +
    '.fb-box textarea{min-height:130px;resize:vertical;margin-bottom:10px}' +
    '.fb-row{display:flex;gap:10px;justify-content:flex-end;margin-top:14px}' +
    '.fb-row button{border:0;border-radius:999px;padding:10px 18px;font:600 14px Inter,system-ui,sans-serif;cursor:pointer;color:#fff}' +
    '#fbSend{background:var(--accent,#2563eb)}#fbCancel{background:#5B6078}.fb-row button:disabled{opacity:.6;cursor:default}' +
    '#fbMsg{min-height:20px;margin:10px 0 0;font-size:14px;color:#B3261E}#fbMsg.ok{color:#1B7F4B}' +
    '.fb-hp{position:absolute;left:-9999px;width:1px;height:1px;opacity:0}';
  const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);

  const btn = document.createElement('button');
  btn.type = 'button'; btn.id = 'aiicFbBtn'; btn.textContent = 'Feedback';
  const back = document.createElement('div');
  back.className = 'fb-back'; back.hidden = true;
  back.innerHTML = '<div class="fb-box" role="dialog" aria-modal="true" aria-labelledby="fbTitle">' +
    '<h2 id="fbTitle">Send feedback</h2>' +
    '<p>Tell us what you think: what works, what doesn\'t, and what you would like to see.</p>' +
    '<textarea id="fbText" maxlength="2000" placeholder="Type your feedback here"></textarea>' +
    '<input type="email" id="fbEmail" autocomplete="email" placeholder="Your email (optional, so we can reply)">' +
    '<input type="text" id="fbWebsite" class="fb-hp" tabindex="-1" autocomplete="off" aria-hidden="true">' +
    '<p id="fbMsg" role="status"></p>' +
    '<div class="fb-row"><button type="button" id="fbCancel">Cancel</button><button type="button" id="fbSend">Send</button></div></div>';
  document.body.appendChild(btn); document.body.appendChild(back);
  const $ = (id) => document.getElementById(id);
  const msg = (t, ok) => { $('fbMsg').textContent = t || ''; $('fbMsg').className = ok ? 'ok' : ''; };
  const open = () => { back.hidden = false; msg(''); setTimeout(() => $('fbText').focus(), 30); };
  const close = () => { back.hidden = true; btn.focus(); };
  btn.addEventListener('click', open);
  $('fbCancel').addEventListener('click', close);
  back.addEventListener('click', (e) => { if (e.target === back) close(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !back.hidden) close(); });

  $('fbSend').addEventListener('click', async function () {
    const message = $('fbText').value.trim();
    if (message.length < 3) { msg('Please write your feedback first.'); return; }
    $('fbSend').disabled = true; msg('Sending…', true);
    try {
      const headers = { 'Content-Type': 'application/json' };
      try { const u = window.AIIC_AUTH && AIIC_AUTH.auth && AIIC_AUTH.auth.currentUser; if (u) headers['X-Firebase-Token'] = await u.getIdToken(); } catch (e) {}
      const res = await fetch('/api/sitefeedback', {
        method: 'POST', headers: headers,
        body: JSON.stringify({ message: message, email: $('fbEmail').value.trim(), page: location.pathname, lang: window.AIIC_I18N ? AIIC_I18N.code() : 'en', website: $('fbWebsite').value })
      });
      if (res.ok) { msg('Thank you! Your feedback was sent.', true); $('fbText').value = ''; setTimeout(function () { if (!back.hidden) close(); }, 1800); }
      else msg(res.status === 429 ? 'Too many messages. Please try again later.' : 'Could not send your feedback. Please try again.');
    } catch (e) { msg('Could not send your feedback. Please try again.'); }
    $('fbSend').disabled = false;
  });
})();
