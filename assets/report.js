/* The bug report form on report.html. Sends to /api/report (functions/api/report.js), which saves the report privately.
   If the server cannot take reports, the visitor is told before typing and can still copy the text. */
(function () {
  const $ = s => document.querySelector(s), form = $('#report'), note = $('#r-note'), send = $('#r-send'), API = 'api/report';
  let captchaOn = false, wantsCaptcha = false;
  const say = (cls, html) => { note.innerHTML = html ? `<p class="note ${cls}">${html}</p>` : ''; };
  const about = () => form.elements.about.value;
  const data = () => {
    const d = Object.fromEntries([...new FormData(form)].map(([k, v]) => [k, String(v).trim()]));
    // which page of ours sent them here, so "this is wrong" can be traced to the right page
    try { const r = new URL(document.referrer); if (r.host === location.host) d.page = r.pathname; } catch (e) { /* came from nowhere */ }
    return d;
  };
  const asText = d => [
    d.jurisdiction && `Where: ${d.jurisdiction}${d.municipality ? ' / ' + d.municipality : ''}`,
    d.article && `Code and article: ${d.article}`,
    `What is wrong:\n${d.what}`,
    d.evidence && `Evidence:\n${d.evidence}`,
    d.fix && `Proposed fix:\n${d.fix}`
  ].filter(Boolean).join('\n\n');
  const wrong = (el, msg) => { say('err', msg); el.setAttribute('aria-invalid', 'true'); el.focus(); return false; };
  function valid(d) {
    form.querySelectorAll('[aria-invalid]').forEach(e => e.removeAttribute('aria-invalid'));
    if (d.about === 'code' && !d.jurisdiction) return wrong($('#r-jur'), 'Please choose where the rule applies.');
    if (d.what.length < 20) return wrong($('#r-what'), 'Please describe what is wrong, in a sentence or two.');
    if (d.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email)) return wrong($('#r-mail'), 'That email address does not look complete. Fix it, or leave the box empty.');
    return true;
  }
  // A mistake on this site needs no province or article number, so those boxes go away.
  const showFor = () => { const site = about() === 'site'; form.querySelectorAll('[data-code-only]').forEach(e => { e.hidden = site; e.querySelectorAll('input,select,textarea').forEach(i => { i.disabled = site; }); }); };
  form.addEventListener('change', e => { if (e.target.name === 'about') showFor(); });
  if (new URLSearchParams(location.search).get('about') === 'site') form.querySelector('[name=about][value=site]').checked = true;
  showFor();

  function captcha(sitekey) {
    wantsCaptcha = true;
    const s = document.createElement('script');
    s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'; s.async = true;
    // loaded with async, so its own ready() is not allowed; by the time onload runs it can draw
    s.onload = () => { if (window.turnstile) { window.turnstile.render('#r-captcha', { sitekey, theme: 'auto' }); captchaOn = true; } };
    document.head.appendChild(s);
  }
  const off = () => { send.disabled = true; say('inf', 'This form cannot take reports right now. You can still press <b>Copy as text</b> to keep what you write, or <a href="#github">report on GitHub</a>.'); };
  fetch(API).then(r => r.ok ? r.json() : {}).then(j => { if (!j.enabled) off(); else if (j.sitekey) captcha(j.sitekey); }).catch(off);

  $('#r-copy').addEventListener('click', async () => {
    const d = data();
    if (!valid(d)) return;
    try { await navigator.clipboard.writeText(asText(d)); say('ok', 'Copied. You can paste it anywhere.'); }
    catch (e) { say('err', 'Your browser blocked copying. Select the text in the boxes and copy it by hand.'); }
  });
  const WHY = {
    captcha: 'Please complete the "I am human" check above the Send button, then send again.',
    'bad-email': 'That email address does not look complete. Fix it, or leave the box empty.',
    'too-many': 'We have received too many reports today to take another. Press <b>Copy as text</b> to keep yours, and send it tomorrow.'
  };
  form.addEventListener('submit', async ev => {
    ev.preventDefault();
    const d = data();
    if (!valid(d)) return;
    if (wantsCaptcha && !captchaOn) return say('err', 'The "I am human" check did not load. Turn off your script blocker for this page and reload it. Press <b>Copy as text</b> first so you do not lose your report.');
    send.disabled = true; say('inf', 'Sending…');
    try {
      const r = await fetch(API, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(d) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.ok) throw new Error(j.error || r.status);
      form.reset(); showFor();
      say('ok', `<b>Thank you, we have your report.</b>${j.number ? ` It is report number ${Number(j.number)}.` : ''} We will check the sources before we publish anything.`);
    } catch (e) {
      say('err', WHY[e.message] || 'The report could not be sent. Press <b>Copy as text</b> so you do not lose it, then try again in a few minutes.');
    } finally { send.disabled = false; if (captchaOn) window.turnstile.reset('#r-captcha'); }
  });
})();
