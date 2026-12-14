/* Report form. Sends to /api/report (a Cloudflare Pages Function, functions/api/report.js) when it is
   switched on. Otherwise the visitor can copy the report as text. */
(function () {
  const form = document.querySelector('#report'), note = document.querySelector('#r-note'), send = document.querySelector('#r-send');
  const API = 'api/report';
  let enabled = false;
  const say = (cls, html) => { note.innerHTML = html ? `<p class="note ${cls}">${html}</p>` : ''; };
  const data = () => Object.fromEntries([...new FormData(form)].map(([k, v]) => [k, String(v).trim()]));
  const asText = d => [
    `Jurisdiction: ${d.jurisdiction}${d.municipality ? ' / ' + d.municipality : ''}`,
    d.article && `Code and article: ${d.article}`,
    `\nWhat happens:\n${d.what}`,
    d.evidence && `\nEvidence:\n${d.evidence}`,
    d.fix && `\nProposed fix:\n${d.fix}`,
    d.role && `\nReported by: ${d.role}`
  ].filter(Boolean).join('\n');
  function valid(d) {
    if (!d.jurisdiction) { say('err', 'Please choose where the rule applies.'); form.jurisdiction.focus(); return false; }
    if (d.what.length < 20) { say('err', 'Please describe what happens, in a sentence or two.'); form.what.focus(); return false; }
    return true;
  }
  // CAPTCHA (Cloudflare Turnstile), shown only when the server has a key for it
  function captcha(sitekey) {
    const s = document.createElement('script');
    s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'; s.async = true;
    s.onload = () => window.turnstile && turnstile.ready(() => turnstile.render('#r-captcha', { sitekey, theme: 'auto' }));
    document.head.appendChild(s);
  }
  fetch(API).then(r => r.ok ? r.json() : {}).then(j => { enabled = !!j.enabled; if (enabled && j.sitekey) captcha(j.sitekey); }).catch(() => {}).finally(() => {
    if (!enabled) say('inf', 'Sending from this page is not switched on yet. Fill in the form, press <b>Copy as text</b>, and paste it into a <a href="https://github.com/SamuelAB/building-code-canada/issues/new?template=code-bug.yml">GitHub issue</a>.');
  });
  document.querySelector('#r-copy').addEventListener('click', async () => {
    const d = data();
    if (!valid(d)) return;
    try { await navigator.clipboard.writeText(asText(d)); say('ok', 'Copied. You can paste it anywhere.'); }
    catch (e) { say('err', 'Your browser blocked copying. Select the text in the boxes and copy it by hand.'); }
  });
  form.addEventListener('submit', async ev => {
    ev.preventDefault();
    const d = data();
    if (!valid(d)) return;
    if (!enabled) { document.querySelector('#r-copy').click(); return; }
    send.disabled = true; say('inf', 'Sending…');
    try {
      const r = await fetch(API, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(d) });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || r.status);
      form.reset(); if (window.turnstile) turnstile.reset(); say('ok', '<b>Thank you, your report was received.</b> We will check the sources and add it to the list.');
    } catch (e) {
      if (window.turnstile) turnstile.reset();
      if (e.message === 'captcha') { say('err', 'Please complete the "I am human" check just above the Send button, then send again.'); return; }
      say('err', 'The report could not be sent. Press <b>Copy as text</b> so you do not lose it, then try again later.');
    } finally { send.disabled = false; }
  });
})();
