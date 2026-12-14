// Cloudflare Pages Function behind report.html.
// GET  /api/report  -> {enabled: true|false}
// POST /api/report  -> files the report as an issue in the (private) GitHub repository.
// Stays switched off until a GITHUB_TOKEN secret is set on the Pages project
// (fine-grained token, this repository only, permission "Issues: read and write").
// CAPTCHA: when TURNSTILE_SITE_KEY and TURNSTILE_SECRET are set, every report must pass Cloudflare Turnstile.
const REPO = 'SamuelAB/building-code-canada';
const LIMITS = { jurisdiction: 60, municipality: 100, article: 200, what: 4000, evidence: 2000, fix: 2000, role: 60, email: 200 };
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

export function onRequestGet({ env }) {
  return json({ enabled: Boolean(env.GITHUB_TOKEN), sitekey: (env.TURNSTILE_SECRET && env.TURNSTILE_SITE_KEY) || null });
}

export async function onRequestPost({ request, env }) {
  if (!env.GITHUB_TOKEN) return json({ error: 'not-configured' }, 503);
  // Same-site browsers only: a form on another site cannot post here.
  const origin = request.headers.get('origin');
  if (!origin || new URL(origin).host !== new URL(request.url).host) return json({ error: 'bad-origin' }, 403);
  if (Number(request.headers.get('content-length') || 0) > 20000) return json({ error: 'too-large' }, 413);
  let d;
  try { d = await request.json(); } catch (e) { return json({ error: 'bad-json' }, 400); }
  if (!d || typeof d !== 'object') return json({ error: 'bad-json' }, 400);
  if (d.website) return json({ ok: true }); // hidden field: only bots fill it in
  if (env.TURNSTILE_SECRET) {
    const form = new URLSearchParams({ secret: env.TURNSTILE_SECRET, response: String(d['cf-turnstile-response'] || '').slice(0, 2048) });
    const ip = request.headers.get('cf-connecting-ip');
    if (ip) form.set('remoteip', ip);
    const v = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body: form }).then(r => r.json()).catch(() => null);
    if (!v || !v.success) return json({ error: 'captcha' }, 403);
  }
  const f = {};
  // The zero-width space after @ stops visitor text from notifying GitHub users.
  for (const [k, max] of Object.entries(LIMITS)) f[k] = String(d[k] ?? '').trim().slice(0, max).replace(/@/g, '@\u200b');
  if (!f.jurisdiction || f.what.length < 20) return json({ error: 'missing-fields' }, 400);

  const where = f.municipality ? `${f.jurisdiction} / ${f.municipality}` : f.jurisdiction;
  const title = `[Report] ${where}: ${f.what.replace(/\s+/g, ' ').slice(0, 70)}`;
  const quote = s => s.split('\n').map(l => '> ' + l).join('\n'); // visitor text stays inside quote blocks
  const body = [
    `**Jurisdiction:** ${where}`,
    f.article && `**Code and article:** ${f.article}`,
    `**What happens**\n${quote(f.what)}`,
    f.evidence && `**Evidence**\n${quote(f.evidence)}`,
    f.fix && `**Proposed fix**\n${quote(f.fix)}`,
    f.role && `**Reported by:** ${f.role}`,
    f.email && `**Contact (private):** ${f.email}`,
    '_Sent from the report form on the site. Not yet verified._'
  ].filter(Boolean).join('\n\n');

  const r = await fetch(`https://api.github.com/repos/${REPO}/issues`, {
    method: 'POST',
    headers: { authorization: `Bearer ${env.GITHUB_TOKEN}`, accept: 'application/vnd.github+json', 'user-agent': 'building-code-bug-tracker', 'content-type': 'application/json' },
    body: JSON.stringify({ title, body, labels: ['bug-report'] })
  });
  if (!r.ok) return json({ error: 'upstream' }, 502);
  return json({ ok: true });
}
