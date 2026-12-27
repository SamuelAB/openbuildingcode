// Cloudflare Pages Function behind the form on report.html: takes a bug report from someone with no GitHub account.
// GET  /api/report  -> {enabled, sitekey, waiting}   waiting = how many reports nobody has handled yet (a number, never their text)
// POST /api/report  -> saves one report in the private D1 database, answers {ok, number}
// Nothing sent here is published by itself. We read reports in the private viewer (tools/visitor-log) and open the GitHub issue from there.
// Bindings on the Pages project: REPORTS (D1 database "reports", tables in tools/visitor-log/reports.sql). The form is off without it.
// Optional: TURNSTILE_SITE_KEY + TURNSTILE_SECRET switch on Cloudflare's "are you human" check.
const LIMITS = { about: 10, jurisdiction: 60, municipality: 100, article: 200, what: 4000, evidence: 2000, fix: 2000, role: 60, email: 200, page: 300 };
const MAX_BYTES = 60000, PER_VISITOR_DAY = 10, PER_DAY = 300, DAY = 86400000;
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
const captchaOn = env => Boolean(env.TURNSTILE_SECRET && env.TURNSTILE_SITE_KEY);

export async function onRequestGet({ env }) {
  if (!env.REPORTS) return json({ enabled: false, sitekey: null, waiting: 0 });
  try {
    const row = await env.REPORTS.prepare("SELECT COUNT(*) AS n FROM reports WHERE status = 'new'").first();
    return json({ enabled: true, sitekey: captchaOn(env) ? env.TURNSTILE_SITE_KEY : null, waiting: row.n });
  } catch (e) { return json({ enabled: false, sitekey: null, waiting: 0 }); }
}

export async function onRequestPost({ request, env }) {
  if (!env.REPORTS) return json({ error: 'not-configured' }, 503);
  // Only the form on this site may post here, not a form on someone else's.
  let from = '';
  try { from = new URL(request.headers.get('origin')).host; } catch (e) { /* no origin, or not an address */ }
  if (from !== new URL(request.url).host) return json({ error: 'bad-origin' }, 403);
  if (Number(request.headers.get('content-length') || 0) > MAX_BYTES) return json({ error: 'too-large' }, 413);
  let d;
  try {
    const text = await request.text();
    if (text.length > MAX_BYTES) return json({ error: 'too-large' }, 413);
    d = JSON.parse(text);
  } catch (e) { return json({ error: 'bad-json' }, 400); }
  if (!d || typeof d !== 'object') return json({ error: 'bad-json' }, 400);
  if (d.website) return json({ ok: true }); // hidden box: only robots fill it in, and they are told all went well

  const f = {};
  for (const [k, max] of Object.entries(LIMITS)) f[k] = (typeof d[k] === 'string' ? d[k] : '').trim().slice(0, max);
  f.about = f.about === 'site' ? 'site' : 'code';
  if (f.what.length < 20 || (f.about === 'code' && !f.jurisdiction)) return json({ error: 'missing-fields' }, 400);
  if (f.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email)) return json({ error: 'bad-email' }, 400);

  const ip = request.headers.get('cf-connecting-ip') || '';
  if (captchaOn(env)) {
    const form = new URLSearchParams({ secret: env.TURNSTILE_SECRET, response: String(d['cf-turnstile-response'] || '').slice(0, 2048) });
    if (ip) form.set('remoteip', ip);
    const v = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body: form }).then(r => r.json()).catch(() => null);
    if (!v || !v.success) return json({ error: 'captcha' }, 403);
  }

  try {
    const now = Date.now(), db = env.REPORTS;
    // The sender's network address is kept only as a hash, only for a day, and only to stop floods.
    const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('report|' + ip));
    const sender = [...new Uint8Array(hash)].slice(0, 12).map(x => x.toString(16).padStart(2, '0')).join('');
    await db.prepare('UPDATE reports SET sender = NULL WHERE sender IS NOT NULL AND ts < ?').bind(now - DAY).run();
    const c = await db.prepare('SELECT COUNT(*) AS everyone, COALESCE(SUM(sender = ?), 0) AS mine FROM reports WHERE ts > ?').bind(sender, now - DAY).first();
    if (c.mine >= PER_VISITOR_DAY || c.everyone >= PER_DAY) return json({ error: 'too-many' }, 429);
    const cols = Object.keys(LIMITS);
    const row = await db.prepare(`INSERT INTO reports (ts, status, sender, ${cols.join(', ')}) VALUES (?, 'new', ?, ${cols.map(() => '?').join(', ')}) RETURNING id`)
      .bind(now, sender, ...cols.map(k => f[k])).first();
    return json({ ok: true, number: row.id });
  } catch (e) { return json({ error: 'not-saved' }, 500); }
}
