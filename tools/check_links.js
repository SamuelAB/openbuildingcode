// Checks that the outside links in the data still answer. A source that has moved or been deleted leaves a bug
// with no evidence, so this runs every week (.github/workflows/links.yml) and opens an issue listing the dead ones.
// Dead means: the page is gone (404 or 410) or the site's name no longer exists. A site that refuses robots (403)
// or is slow is not counted, since a person can still open it.
// Run: node tools/check_links.js [--all]   (--all also prints refused and failed links)   exit code 1 when a link is dead
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const FILES = ['data/issues.json', 'data/fixes.json', 'data/jurisdictions.json', 'data/codes-directory.json', 'data/access-tree.json'];
const UA = 'Mozilla/5.0 (compatible; openbuildingcode.ca link check; +https://openbuildingcode.ca/about.html)';
const where = new Map();
for (const f of FILES) {
  const text = fs.readFileSync(path.join(ROOT, f), 'utf8');
  for (const m of text.matchAll(/https?:\/\/[^"\s\\<>]+/g)) { const u = m[0].replace(/[),.;]+$/, ''); if (!where.has(u)) where.set(u, new Set()); where.get(u).add(f); }
}
async function check(u) {
  for (const method of ['HEAD', 'GET']) {
    try {
      const r = await fetch(u, { method, redirect: 'follow', headers: { 'user-agent': UA, accept: 'text/html,application/pdf,*/*' }, signal: AbortSignal.timeout(30000) });
      if (r.body) r.body.cancel().catch(() => {});
      if (r.status === 404 || r.status === 410) { if (method === 'GET') return { u, state: 'dead', why: `answers ${r.status}` }; continue; } // some servers refuse HEAD
      if (r.ok) return { u, state: 'ok' };
      if (method === 'GET') return { u, state: 'refused', why: `answers ${r.status}` };
    } catch (e) {
      const code = (e.cause && e.cause.code) || e.name;
      if (code === 'ENOTFOUND') return { u, state: 'dead', why: 'the site name no longer exists' };
      if (method === 'GET') return { u, state: 'failed', why: String(code) };
    }
  }
}
(async () => {
  const urls = [...where.keys()], out = [];
  const perHost = new Map(); // one request at a time to each site, eight sites at once
  for (const u of urls) { const h = new URL(u).host; if (!perHost.has(h)) perHost.set(h, []); perHost.get(h).push(u); }
  const queues = [...perHost.values()];
  await Promise.all(Array.from({ length: 8 }, async () => { for (let q; (q = queues.pop());) for (const u of q) out.push(await check(u)); }));
  const by = s => out.filter(r => r.state === s);
  console.log(`${urls.length} outside links in ${FILES.length} data files: ${by('ok').length} answer, ${by('refused').length} refuse robots, ${by('failed').length} did not answer in time, ${by('dead').length} dead.`);
  const list = rows => rows.map(r => `- ${r.u}\n  ${r.why}; used in ${[...where.get(r.u)].join(', ')}`).join('\n');
  if (process.argv.includes('--all') && (by('refused').length || by('failed').length)) console.log('\nNot counted (open these by hand if in doubt):\n' + list([...by('refused'), ...by('failed')]));
  if (by('dead').length) { console.log('\nDead links:\n' + list(by('dead'))); process.exit(1); }
})();
