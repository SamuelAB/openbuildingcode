// Visitor log for openbuildingcode.ca and openbep.com (Cloudflare Worker, runs in front of the sites).
// It passes every request through untouched, and for page views records who asked: network owner (ASN
// organization), city, browser string, referrer, and whether the visitor's browser ran JavaScript.
// It then sorts each visit into: person (browser ran our script), search/AI bot, cloud server, or unconfirmed.
// The private report lives at https://visitor-log.samuelab.workers.dev/ (needs the KEY secret).
// The same private place shows the bug reports people send from openbuildingcode.ca/report.html, at /reports.
// Bindings: DB (D1 database "visitors"), REPORTS (D1 database "reports", see reports.sql), secret KEY. Cron: daily clean-up of rows older than KEEP_DAYS.
// Deploy notes: tools/visitor-log/README.md

const KEEP_DAYS = 180;
const BEACON = '/__v';

// Browser strings that announce a robot. AI crawlers are listed apart so they can be counted apart.
const AI_UA = /GPTBot|ChatGPT-User|OAI-SearchBot|ClaudeBot|Claude-User|Claude-SearchBot|anthropic-ai|PerplexityBot|Perplexity-User|Google-Extended|CCBot|Bytespider|Amazonbot|Applebot-Extended|meta-externalagent|Meta-ExternalFetcher|cohere-ai|Diffbot|YouBot|MistralAI|DuckAssistBot|AI2Bot|Timpibot|ImagesiftBot|PetalBot/i;
const BOT_UA = /bot\b|bot\/|crawl|spider|slurp|scrap|fetch|monitor|uptime|preview|python|curl|wget|httpx|okhttp|java\/|go-http|node-fetch|axios|libwww|headless|phantom|lighthouse|pingdom|semrush|ahrefs|mj12|dotbot|bingpreview|facebookexternalhit|embedly|whatsapp|telegram|slackbot|discordbot|linkedinbot|twitterbot|skypeuripreview|validator|feed|rss|archive\.org|ia_archiver|zgrab|masscan|nmap|nuclei|censys|expanse|^$/i;
// Hosting and cloud networks: a "visitor" from here without our script running is almost always a program.
const CLOUD_ASN = new Set([16509, 14618, 8987, 15169, 396982, 19527, 8075, 8068, 14061, 16276, 24940, 63949, 31898, 45102, 37963, 132203, 51167, 20473, 36352, 55286, 62567, 9009, 212238, 60068, 202425, 204428, 213230, 46606, 26496, 398101, 135377, 13335, 209242, 54113, 32934, 22612, 393406, 399629, 30633, 40021, 53667, 11878, 36351, 7979, 35916, 57523, 211252, 51396, 47583, 49981, 12876, 197540, 29802, 23470, 25369, 35540, 3223, 136907, 55990, 4134, 4837]);
// Consumer internet providers: the network name says nothing about who the person is.
const ISP = /bell|sympatico|rogers|vid[eé]otron|telus|shaw|cogeco|eastlink|sasktel|bell aliant|bell mts|tbaytel|teksavvy|distributel|ebox|fizz|freedom mobile|xplornet|starlink|space exploration|comcast|verizon|at&t|charter|cox comm|t-mobile|sprint|frontier|centurylink|lumen|windstream|mediacom|altice|optimum|orange|free sas|bouygues|sfr|deutsche telekom|vodafone|british telecom|virgin|sky uk|telefonica|movistar|telstra|optus|ntt|kddi|softbank|chinanet|china unicom|china mobile|airtel|jio|claro|vivo|tim |swisscom|proximus|kpn|ziggo|telenor|telia|cellular|wireless|mobile|broadband|cable|internet service|dsl|fibre|fiber|telecom|communications inc/i;
// Networks worth a second look: governments, code bodies, universities, cities, utilities, big firms.
const NOTABLE = /gouv|govern|government|province|provincial|ministry|minist[eè]re|parliament|parlement|senate|s[eé]nat|assembl|shared services canada|services partag|national research council|conseil national de recherches|nrc|cnrc|cmhc|schl|canada mortgage|housing|infrastructure canada|natural resources|rbq|r[eé]gie du b[aâ]timent|csa group|standards council|iccsafe|universit|coll[eè]ge|cegep|c[eé]gep|polytechn|[eé]cole|school|institute|institut|city of|ville de|municipal|municipalit|regional|r[eé]gion|county|town of|township|hydro|metrolinx|architect|engineer|ing[eé]nier|construction|builders|homebuild|autodesk|bentley|nemetschek|graphisoft|trimble|bank|banque|insurance|assurance|law|avocat|legal|media|cbc|radio-canada|la presse|globe and mail|postmedia|bloomberg|reuters/i;

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.hostname.endsWith('.workers.dev')) return report(request, env, ctx);
    if (url.pathname === BEACON + '.js') return beaconScript();
    if (url.pathname === BEACON) {
      ctx.waitUntil(markPerson(env, url.searchParams.get('i'), url.searchParams.get('w')).catch(() => {}));
      return new Response(null, { status: 204, headers: { 'cache-control': 'no-store' } });
    }
    const res = await fetch(request);
    try {
      if (!isPageView(request, url, res)) return res;
      const id = crypto.randomUUID();
      ctx.waitUntil(logVisit(env, request, url, res, id).catch(() => {}));
      const ct = res.headers.get('content-type') || '';
      if (request.method === 'GET' && res.status === 200 && ct.includes('text/html')) {
        return new HTMLRewriter().on('body', { element(el) { el.append(`<script src="${BEACON}.js" data-i="${id}" async></script>`, { html: true }); } }).transform(res);
      }
    } catch (e) { /* never break the site */ }
    return res;
  },
  async scheduled(event, env, ctx) {
    const cut = Date.now() - KEEP_DAYS * 86400000;
    await env.DB.prepare('DELETE FROM visits WHERE ts < ?').bind(cut).run();
    await env.DB.prepare('DELETE FROM names WHERE ts < ?').bind(Date.now() - 30 * 86400000).run();
    if (env.REPORTS) await env.REPORTS.prepare('UPDATE reports SET sender = NULL WHERE sender IS NOT NULL AND ts < ?').bind(Date.now() - 86400000).run();
  },
};

function isPageView(request, url, res) {
  if (request.method !== 'GET' && request.method !== 'HEAD') return false;
  const p = url.pathname;
  if (/^\/(robots\.txt|sitemap\.xml|llms\.txt|security\.txt|\.well-known\/.*|ads\.txt|feed.*|.*\.(php|env|asp|aspx|jsp|cgi|git.*|sql|bak))$/i.test(p)) return true; // robot and scanner signals
  if (p.startsWith('/api/')) return true;
  if (/\.[a-z0-9]{1,5}$/i.test(p) && !/\.html?$/i.test(p)) return false; // images, styles, scripts, data
  return true;
}

function classify(ua, asn) {
  if (AI_UA.test(ua)) return 'ai';
  if (BOT_UA.test(ua)) return 'bot';
  if (CLOUD_ASN.has(asn)) return 'cloud';
  return 'unconfirmed';
}

async function logVisit(env, request, url, res, id) {
  const cf = request.cf || {};
  const ua = (request.headers.get('user-agent') || '').slice(0, 400);
  const asn = +cf.asn || 0;
  await env.DB.prepare('INSERT INTO visits (id, ts, host, path, status, ip, country, region, city, asn, org, ua, ref, lang, kind, js) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,0)').bind(
    id, Date.now(), url.hostname.replace(/^www\./, ''), (url.pathname + url.search).slice(0, 300), res.status,
    request.headers.get('cf-connecting-ip') || '', cf.country || '', cf.region || '', cf.city || '', asn, (cf.asOrganization || '').slice(0, 120), ua,
    (request.headers.get('referer') || '').slice(0, 300), (request.headers.get('accept-language') || '').slice(0, 40), classify(ua, asn)
  ).run();
}

async function markPerson(env, id, webdriver) {
  if (!id || !/^[0-9a-f-]{36}$/.test(id)) return;
  // Only browsers that ran our script and are not remote-controlled count as people. Known bots keep their label.
  await env.DB.prepare("UPDATE visits SET js = ?, kind = CASE WHEN kind IN ('ai','bot') THEN kind WHEN ? = 1 THEN 'cloud' ELSE 'person' END WHERE id = ? AND ts > ?")
    .bind(webdriver === '1' ? 2 : 1, webdriver === '1' ? 1 : 0, id, Date.now() - 3600000).run();
}

function beaconScript() {
  const js = `(function(){try{var s=document.currentScript,i=s&&s.getAttribute('data-i');if(!i)return;var w=navigator.webdriver?1:0;var u='${BEACON}?i='+i+'&w='+w;if(navigator.sendBeacon)navigator.sendBeacon(u);else fetch(u,{method:'POST',keepalive:true});}catch(e){}})();`;
  return new Response(js, { headers: { 'content-type': 'application/javascript; charset=utf-8', 'cache-control': 'public, max-age=86400' } });
}

// ---------- Private report ----------

async function sha(s) { const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)); return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join(''); }
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const html = (body, headers = {}, title = 'Who visits') => new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${title}</title><style>${CSS}</style></head><body>${body}</body></html>`, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-frame-options': 'DENY', ...headers } });
const CSS = `body{font:14px/1.45 system-ui,sans-serif;margin:0;padding:20px 24px;color:#1d2530;background:#f6f7f9}h1{font-size:22px;margin:0 0 4px}h2{font-size:16px;margin:28px 0 8px}p.s{color:#5a6675;margin:0 0 14px}table{border-collapse:collapse;width:100%;background:#fff;font-size:13px}td,th{padding:5px 8px;border-bottom:1px solid #e6e9ee;text-align:left;vertical-align:top}th{background:#eef1f5;font-weight:600}.n{text-align:right;font-variant-numeric:tabular-nums}.tag{display:inline-block;padding:1px 7px;border-radius:9px;font-size:12px;white-space:nowrap}.person{background:#d9f2df;color:#135c27}.unconfirmed{background:#eceff3;color:#3c4654}.bot{background:#fde6d4;color:#8a3b00}.ai{background:#efe0fb;color:#5b1f8c}.cloud{background:#fbe3e3;color:#8c1f1f}.star{background:#fff1b8;color:#6b5100;font-weight:600}.tiles{display:flex;gap:10px;flex-wrap:wrap}.tile{background:#fff;border:1px solid #e1e5eb;border-radius:8px;padding:10px 14px;min-width:120px}.tile b{display:block;font-size:22px}nav a{margin-right:12px}small{color:#6b7684}.ua{max-width:320px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}form.f{margin:12px 0}.r{background:#fff;border:1px solid #e1e5eb;border-radius:8px;padding:14px 16px;margin:14px 0;max-width:800px}.r h2{margin:0}.r h3{font-size:13px;margin:12px 0 2px}.t{margin:0;white-space:pre-wrap;overflow-wrap:anywhere}.b{display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin-top:14px}button{font:inherit;padding:4px 10px}input,select{font:inherit;padding:4px 6px}`;
const KIND_NAME = { person: 'person', unconfirmed: 'unconfirmed', bot: 'search/other bot', ai: 'AI bot', cloud: 'cloud server' };
const tag = k => `<span class="tag ${k}">${KIND_NAME[k] || k}</span>`;
const orgKind = (org, asn) => CLOUD_ASN.has(+asn) ? 'cloud' : NOTABLE.test(org || '') && !ISP.test(org || '') ? 'notable' : ISP.test(org || '') ? 'isp' : 'other';

async function report(request, env, ctx) {
  const url = new URL(request.url);
  if (!env.KEY) return new Response('KEY secret not set', { status: 500 });
  const want = await sha(env.KEY);
  if (request.method === 'POST' && url.pathname === '/login') {
    const f = await request.formData();
    if (await sha(String(f.get('key') || '')) === want) return new Response(null, { status: 303, headers: { location: '/', 'set-cookie': `vk=${want}; Path=/; Max-Age=31536000; HttpOnly; Secure; SameSite=Strict` } });
    return html('<h1>Wrong key</h1><p><a href="/">Try again</a></p>');
  }
  const cookie = (request.headers.get('cookie') || '').match(/(?:^|;\s*)vk=([0-9a-f]{64})/);
  if (!cookie || cookie[1] !== want) return html('<h1>Who visits</h1><p class="s">Private visitor report for openbuildingcode.ca and openbep.com.</p><form class="f" method="post" action="/login"><input type="password" name="key" placeholder="Key" autofocus> <button>Open</button></form>');
  if (url.pathname === '/reports') return bugReports(request, env, url);

  const days = Math.min(Math.max(+url.searchParams.get('days') || 7, 1), KEEP_DAYS);
  const site = url.searchParams.get('site') || '';
  const since = Date.now() - days * 86400000;
  const w = site ? 'ts > ?1 AND host = ?2' : 'ts > ?1';
  const b = site ? [since, site] : [since];
  const q = (sql) => env.DB.prepare(sql).bind(...b).all().then(r => r.results);
  const waiting = env.REPORTS ? await env.REPORTS.prepare("SELECT COUNT(*) AS n FROM reports WHERE status = 'new'").first().then(r => r.n).catch(() => null) : null;
  const [kinds, orgs, people, pages, refs, bots, sites] = await Promise.all([
    q(`SELECT kind, COUNT(*) c, COUNT(DISTINCT ip) ips FROM visits WHERE ${w} GROUP BY kind`),
    q(`SELECT org, asn, COUNT(*) c, COUNT(DISTINCT ip) ips, SUM(kind='person') p, GROUP_CONCAT(DISTINCT city) cities, GROUP_CONCAT(DISTINCT host) hosts, MAX(ts) last FROM visits WHERE ${w} AND kind IN ('person','unconfirmed') GROUP BY asn ORDER BY c DESC LIMIT 300`),
    q(`SELECT ip, org, asn, city, region, country, host, COUNT(*) c, GROUP_CONCAT(DISTINCT path) paths, MIN(ts) first, MAX(ts) last, MAX(ref) ref, MAX(ua) ua, MAX(lang) lang FROM visits WHERE ${w} AND kind = 'person' GROUP BY ip, host ORDER BY last DESC LIMIT 150`),
    q(`SELECT host, path, COUNT(*) c, SUM(kind='person') p FROM visits WHERE ${w} GROUP BY host, path ORDER BY p DESC, c DESC LIMIT 40`),
    q(`SELECT ref, COUNT(*) c FROM visits WHERE ${w} AND ref != '' AND kind = 'person' AND ref NOT LIKE '%openbuildingcode.ca%' AND ref NOT LIKE '%openbep.com%' GROUP BY ref ORDER BY c DESC LIMIT 30`),
    q(`SELECT kind, CASE WHEN kind IN ('bot','ai') THEN SUBSTR(ua, 1, 90) ELSE org END who, COUNT(*) c, MAX(ts) last FROM visits WHERE ${w} AND kind IN ('bot','ai','cloud') GROUP BY kind, who ORDER BY c DESC LIMIT 40`),
    env.DB.prepare('SELECT DISTINCT host FROM visits').all().then(r => r.results.map(x => x.host)),
  ]);
  // Reverse DNS names often say more than the network owner (e.g. a city or a government department).
  const ips = [...new Set(people.map(p => p.ip))].slice(0, 150);
  const names = await lookupNames(env, ips);

  const k = Object.fromEntries(kinds.map(r => [r.kind, r]));
  const total = kinds.reduce((s, r) => s + r.c, 0);
  const notable = orgs.filter(o => orgKind(o.org, o.asn) === 'notable' || orgKind(o.org, o.asn) === 'other');
  const t = ts => new Date(ts).toLocaleString('en-CA', { timeZone: 'America/Toronto', dateStyle: 'medium', timeStyle: 'short' });
  const opt = (v, l, cur) => `<option value="${esc(v)}"${String(cur) === String(v) ? ' selected' : ''}>${esc(l)}</option>`;

  return html(`${env.REPORTS ? `<nav><b>Who visits</b> &nbsp; <a href="/reports">Bug reports${waiting ? ` (${waiting} new)` : ''}</a></nav>` : ''}<h1>Who visits</h1><p class="s">Page views on ${site ? esc(site) : 'all sites'}, last ${days} day${days > 1 ? 's' : ''}. Times are Eastern. A <b>person</b> is a browser that ran the site's script; <b>unconfirmed</b> did not (old browser, script blocked, or a quiet robot).</p>
<form class="f">Site <select name="site">${opt('', 'All', site)}${sites.map(s => opt(s, s, site)).join('')}</select> Period <select name="days">${[1, 7, 30, 90, 180].map(d => opt(d, d + ' days', days)).join('')}</select> <button>Show</button></form>
<div class="tiles">${['person', 'unconfirmed', 'ai', 'bot', 'cloud'].map(x => `<div class="tile">${tag(x)}<b>${k[x]?.c || 0}</b><small>${k[x]?.ips || 0} addresses</small></div>`).join('')}<div class="tile">All<b>${total}</b><small>page views</small></div></div>

<h2>Organizations (networks that are not home internet providers)</h2><p class="s">The network a visitor came from. Governments, universities, cities and firms that run their own network show up here by name. Yellow ones match words like government, city, university or engineering.</p>
<table><tr><th>Network owner</th><th class="n">Views</th><th class="n">People</th><th class="n">Addresses</th><th>Cities</th><th>Site</th><th>Last seen</th></tr>${notable.map(o => `<tr><td>${orgKind(o.org, o.asn) === 'notable' ? `<span class="tag star">${esc(o.org)}</span>` : esc(o.org)} <small>AS${o.asn}</small></td><td class="n">${o.c}</td><td class="n">${o.p}</td><td class="n">${o.ips}</td><td>${esc(o.cities)}</td><td>${esc(o.hosts)}</td><td>${t(o.last)}</td></tr>`).join('') || '<tr><td colspan="7">None yet.</td></tr>'}</table>

<h2>Recent people</h2><p class="s">Each row is one address on one site. The computer name (reverse DNS) sometimes names a company or department even when the network is a home provider.</p>
<table><tr><th>Last seen</th><th>Network</th><th>Computer name</th><th>Place</th><th>Site</th><th class="n">Views</th><th>Pages</th><th>Came from</th><th>Browser</th></tr>${people.map(p => `<tr><td>${t(p.last)}</td><td>${orgKind(p.org, p.asn) === 'notable' ? `<span class="tag star">${esc(p.org)}</span>` : esc(p.org)}</td><td><small>${esc(names[p.ip] || '')}</small></td><td>${esc([p.city, p.region, p.country].filter(Boolean).join(', '))}</td><td>${esc(p.host)}</td><td class="n">${p.c}</td><td><small>${esc(String(p.paths).split(',').slice(0, 6).join('  '))}</small></td><td><small>${esc(p.ref)}</small></td><td class="ua"><small title="${esc(p.ua)}">${esc(p.ua)}</small></td></tr>`).join('') || '<tr><td colspan="9">None yet.</td></tr>'}</table>

<h2>Where people came from</h2><table><tr><th>Referring page</th><th class="n">Views</th></tr>${refs.map(r => `<tr><td>${esc(r.ref)}</td><td class="n">${r.c}</td></tr>`).join('') || '<tr><td colspan="2">None yet.</td></tr>'}</table>

<h2>Top pages</h2><table><tr><th>Site</th><th>Page</th><th class="n">People</th><th class="n">All views</th></tr>${pages.map(r => `<tr><td>${esc(r.host)}</td><td>${esc(r.path)}</td><td class="n">${r.p}</td><td class="n">${r.c}</td></tr>`).join('')}</table>

<h2>Robots</h2><table><tr><th>Kind</th><th>Robot or network</th><th class="n">Views</th><th>Last seen</th></tr>${bots.map(r => `<tr><td>${tag(r.kind)}</td><td><small>${esc(r.who)}</small></td><td class="n">${r.c}</td><td>${t(r.last)}</td></tr>`).join('') || '<tr><td colspan="4">None yet.</td></tr>'}</table>
<p class="s" style="margin-top:20px">Rows older than ${KEEP_DAYS} days are deleted automatically.</p>`);
}

// ---------- Bug reports sent from the form on the site ----------

const REPO = 'SamuelAB/openbuildingcode';
const STATUS = { new: 'New', done: 'Done', spam: 'Spam' };

// A link that opens GitHub's new-issue page already filled in. Nothing is posted until it is submitted there.
// The email never goes in. Visitor text sits in quote blocks, and the invisible space after @ stops it from notifying GitHub users.
function issueLink(r) {
  const safe = s => String(s || '').replace(/@/g, '@\u200b');
  const quote = s => safe(s).split('\n').map(l => '> ' + l).join('\n');
  const where = r.about === 'site' ? 'This site' : safe([r.jurisdiction, r.municipality].filter(Boolean).join(' / '));
  const short = safe(r.what).replace(/\s+/g, ' ');
  const cut = s => s.length > 1500 ? s.slice(0, 1500) + ' [cut, paste the rest from the report]' : s; // GitHub refuses very long addresses
  const body = [`**Where:** ${where}`, r.article && `**Code and article:** ${safe(r.article)}`, r.page && `**Page:** ${safe(r.page)}`, `**What is wrong**\n${quote(cut(r.what))}`,
    r.evidence && `**Evidence**\n${quote(cut(r.evidence))}`, r.fix && `**Proposed fix**\n${quote(cut(r.fix))}`, r.role && `**Reported by:** ${safe(r.role)}`,
    `_Sent from the form on the site, report number ${r.id}. Not yet verified._`].filter(Boolean).join('\n\n');
  return `https://github.com/${REPO}/issues/new?${new URLSearchParams({ labels: 'bug-report', title: `[Report] ${where}: ${short.length > 70 ? short.slice(0, 70) + '…' : short}`, body })}`;
}

// The login cookie is SameSite=Strict, so another site cannot press these buttons for us.
async function bugReports(request, env, url) {
  if (!env.REPORTS) return html('<h1>Bug reports</h1><p>The REPORTS database is not connected to this Worker.</p>');
  if (request.method === 'POST') {
    const f = await request.formData(), id = +f.get('id'), to = String(f.get('to'));
    if (to === 'delete') await env.REPORTS.prepare('DELETE FROM reports WHERE id = ?').bind(id).run();
    else if (STATUS[to]) await env.REPORTS.prepare('UPDATE reports SET status = ? WHERE id = ?').bind(to, id).run();
    return new Response(null, { status: 303, headers: { location: `/reports?show=${STATUS[f.get('show')] ? f.get('show') : 'new'}` } });
  }
  const show = STATUS[url.searchParams.get('show')] ? url.searchParams.get('show') : 'new';
  const [rows, counts] = await Promise.all([
    env.REPORTS.prepare('SELECT * FROM reports WHERE status = ? ORDER BY ts DESC LIMIT 200').bind(show).all().then(r => r.results),
    env.REPORTS.prepare('SELECT status, COUNT(*) c FROM reports GROUP BY status').all().then(r => Object.fromEntries(r.results.map(x => [x.status, x.c]))),
  ]);
  const t = ts => new Date(ts).toLocaleString('en-CA', { timeZone: 'America/Toronto', dateStyle: 'medium', timeStyle: 'short' });
  const part = (label, v) => v ? `<h3>${label}</h3><p class="t">${esc(v)}</p>` : '';
  const btn = (r, to, label) => `<form method="post" action="/reports"><input type="hidden" name="id" value="${r.id}"><input type="hidden" name="show" value="${show}"><input type="hidden" name="to" value="${to}"><button>${label}</button></form>`;
  return html(`<nav><a href="/">Who visits</a> &nbsp; <b>Bug reports</b></nav><h1>Bug reports</h1><p class="s">Sent from the form on openbuildingcode.ca. Only you can see these. Times are Eastern.</p>
<nav>${Object.entries(STATUS).map(([k, l]) => k === show ? `<b>${l} (${counts[k] || 0})</b> &nbsp; ` : `<a href="/reports?show=${k}">${l} (${counts[k] || 0})</a>`).join('')}</nav>
${rows.map(r => `<article class="r"><h2>${r.id}. ${esc(r.about === 'site' ? 'Mistake on this site' : [r.jurisdiction, r.municipality].filter(Boolean).join(' / '))}</h2><small>${t(r.ts)}${r.role ? ' · ' + esc(r.role) : ''}${r.page ? ' · came from ' + esc(r.page) : ''}</small>
${part('What is wrong', r.what)}${part('Code and article', r.article)}${part('Evidence', r.evidence)}${part('Proposed fix', r.fix)}${part('Email (private)', r.email)}
<div class="b"><a href="${esc(issueLink(r))}" target="_blank" rel="noopener noreferrer">Open as a GitHub issue</a>${show !== 'done' ? btn(r, 'done', 'Mark done') : ''}${show !== 'spam' ? btn(r, 'spam', 'Spam') : ''}${show !== 'new' ? btn(r, 'new', 'Back to new') : ''}${show === 'spam' ? btn(r, 'delete', 'Delete for good') : ''}</div></article>`).join('') || '<p>Nothing here.</p>'}`, {}, 'Bug reports');
}

async function lookupNames(env, ips) {
  const out = {};
  if (!ips.length) return out;
  const known = await env.DB.prepare(`SELECT ip, ptr FROM names WHERE ip IN (${ips.map(() => '?').join(',')})`).bind(...ips).all();
  for (const r of known.results) out[r.ip] = r.ptr;
  const todo = ips.filter(ip => !(ip in out)).slice(0, 40);
  await Promise.all(todo.map(async ip => {
    let ptr = '';
    try {
      const name = ip.includes(':') ? ip6arpa(ip) : ip.split('.').reverse().join('.') + '.in-addr.arpa';
      const r = await fetch(`https://cloudflare-dns.com/dns-query?name=${name}&type=PTR`, { headers: { accept: 'application/dns-json' } });
      const j = await r.json();
      ptr = (j.Answer || []).map(a => a.data.replace(/\.$/, '')).join(' ');
    } catch (e) { }
    out[ip] = ptr;
    await env.DB.prepare('INSERT OR REPLACE INTO names (ip, ptr, ts) VALUES (?,?,?)').bind(ip, ptr, Date.now()).run();
  }));
  return out;
}

function ip6arpa(ip) {
  const [head, tail = ''] = ip.split('::');
  const h = head ? head.split(':') : [], t = tail ? tail.split(':') : [];
  const full = [...h, ...Array(8 - h.length - t.length).fill('0'), ...t].map(x => x.padStart(4, '0')).join('');
  return full.split('').reverse().join('.') + '.ip6.arpa';
}
