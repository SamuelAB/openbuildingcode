// Opens every page of the site in a real browser, straight from this folder, and fails when a page throws a script
// error or asks for a file of ours that does not exist. This is the check that would have caught a page going blank.
// Needs Playwright: npm install --no-save playwright && npx playwright install chromium
// Run: node tools/test_pages.js [page.html ...]   (exit code 1 when a page is broken)
const fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const ROOT = path.join(__dirname, '..'), ORIGIN = 'http://site.test';
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.wasm': 'application/wasm', '.csv': 'text/csv', '.md': 'text/markdown' };
const htmlIn = d => fs.readdirSync(path.join(ROOT, d)).filter(f => f.endsWith('.html')).map(f => (d ? d + '/' : '') + f);
const pages = process.argv.length > 2 ? process.argv.slice(2) : [...htmlIn(''), ...htmlIn('docs'), ...htmlIn('tools')];

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await ctx.route('**/*', route => {
    const u = new URL(route.request().url());
    if (u.origin !== ORIGIN) return route.abort();           // sample models and map services on other sites are not part of this test
    if (u.pathname.startsWith('/api/') && !fs.existsSync(path.join(ROOT, u.pathname))) return route.fulfill({ status: 503, body: '{}' }); // server functions do not run here
    let f = path.join(ROOT, decodeURIComponent(u.pathname));
    if (!f.startsWith(ROOT)) return route.fulfill({ status: 404, body: 'not found' });
    if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
    if (!fs.existsSync(f)) return route.fulfill({ status: 404, body: 'not found' });
    route.fulfill({ status: 200, contentType: TYPES[path.extname(f)] || 'application/octet-stream', body: fs.readFileSync(f) });
  });
  const bad = [];
  for (const p of pages) {
    const page = await ctx.newPage(), errs = new Set();
    page.on('pageerror', e => errs.add('script error: ' + String(e.message || e).slice(0, 200)));
    page.on('response', r => { if (r.status() === 404) errs.add('missing file: ' + r.url().replace(ORIGIN, '')); });
    try { await page.goto(`${ORIGIN}/${p}`, { waitUntil: 'load', timeout: 60000 }); await page.waitForTimeout(1500); }
    catch (e) { errs.add('did not load: ' + String(e.message).split('\n')[0].slice(0, 160)); }
    const info = await page.evaluate(() => ({ h1: !!document.querySelector('h1'), text: document.body.innerText.length, nav: document.querySelectorAll('nav.top-links a').length })).catch(() => null);
    if (!info) errs.add('page closed before it could be read');
    else { if (!info.h1) errs.add('no main heading'); if (info.text < 300) errs.add('almost no text on the page'); if (!info.nav) errs.add('top menu is empty'); }
    for (const e of errs) bad.push(`${p}: ${e}`);
    await Promise.race([page.close(), new Promise(r => setTimeout(r, 5000))]);
  }
  await browser.close();
  if (bad.length) { console.error(bad.join('\n')); console.error(`\n${bad.length} problem(s) on ${new Set(bad.map(b => b.split(':')[0])).size} page(s).`); process.exit(1); }
  console.log(`test_pages: ${pages.length} pages open with no script error and no missing file.`);
})();
