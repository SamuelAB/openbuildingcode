#!/usr/bin/env node
// Checks that every page follows the site rules: a menu with an icon on every item, a drawing,
// and frozen headers on tables. Run: node tools/check_pages.js   (exit code 1 if anything is missing)
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'), read = f => fs.readFileSync(path.join(root, f), 'utf8');
const icons = new Set([...read('assets/icons.svg').matchAll(/id="(i-[a-z-]+)"/g)].map(m => m[1]));
const art = read('assets/art.js');
const hasArt = k => art.includes(`W.${k} =`) || art.includes(`S['${k}']`) || art.includes(`S.${k} =`) || new RegExp(`['"]?${k}['"]?\\s*:`).test(art);
// pages whose drawing is built by their own script, and the element that holds it
const OWN = { 'tree.html': 'id="tree-svg"', 'find.html': 'id="map', 'diff.html': 'id="diff-books"', 'code.html': 'assets/code.js', 'book.html': 'assets/book.js', 'codemap.html': 'assets/codemap.js', 'bylaws.html': 'id="bylaw-map"', 'openbep.html': 'id="ob-flow"', 'smoke.html': 'assets/smoke-ui.js' };
const pages = [...fs.readdirSync(root).filter(f => f.endsWith('.html')), ...fs.readdirSync(path.join(root, 'docs')).filter(f => f.endsWith('.html')).map(f => 'docs/' + f)];
const menu = [...read('index.html').matchAll(/<a (?:class="cta" )?href="([^"]+)"[^>]*><svg class="ni"/g)].map(m => m[1]);
const bad = [];
for (const f of pages) {
  const h = read(f), nav = (h.match(/<nav class="top-links"[\s\S]*?<\/nav>/) || [''])[0], up = f.includes('/') ? '../' : '';
  if (!nav) { bad.push(`${f}: no top menu`); continue; }
  const links = [...nav.matchAll(/<a [^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g)];
  for (const [, href, inner] of links) {
    const id = (inner.match(/icons\.svg(?:\?v=[0-9a-f]+)?#(i-[a-z-]+)/) || [])[1];
    if (!id) bad.push(`${f}: menu item ${href} has no icon`);
    else if (!icons.has(id)) bad.push(`${f}: menu icon ${id} is not in assets/icons.svg`);
  }
  // the menu is grouped: every group heading carries an icon, and every page loads the script that opens and closes the groups
  const heads = [...nav.matchAll(/<summary>([\s\S]*?)<\/summary>/g)];
  if (heads.length < 2) bad.push(`${f}: the top menu is not grouped (run python3 tools/build_nav.py)`);
  for (const [, inner] of heads) { const id = (inner.match(/class="ni"[\s\S]*?#(i-[\w-]+)"/) || [])[1]; if (!id) bad.push(`${f}: a menu group has no icon`); else if (!icons.has(id)) bad.push(`${f}: menu group icon ${id} is not in assets/icons.svg`); }
  if (!h.includes('assets/menu.js')) bad.push(`${f}: does not load assets/menu.js, so its menu groups will not close`);
  for (const m of menu) if (!links.some(l => l[1] === up + m)) bad.push(`${f}: menu is missing ${m} (menus must match index.html)`);
  const keys = [...h.matchAll(/data-art="([^"]+)"/g)].map(m => m[1]);
  if (!keys.length && !(OWN[f] && h.includes(OWN[f]))) bad.push(`${f}: no drawing (add <div data-art="KEY"> and a drawing in assets/art.js)`);
  for (const k of keys) if (!hasArt(k)) bad.push(`${f}: drawing "${k}" is not in assets/art.js`);
  if (keys.length && !/assets\/art\.js/.test(h)) bad.push(`${f}: uses data-art but does not load assets/art.js`);
}
// every table, in a page or built by a script, must sit in a .table-wrap frame (that is what freezes its header)
for (const f of [...pages, ...fs.readdirSync(path.join(root, 'assets')).filter(f => f.endsWith('.js')).map(f => 'assets/' + f)]) {
  const h = read(f); let i = -1;
  while ((i = h.indexOf('<table', i + 1)) >= 0) if (!/class="table-wrap[^"]*">\s*$/.test(h.slice(Math.max(0, i - 80), i))) bad.push(`${f}: a table is not inside <div class="table-wrap">, so its header will not stay frozen`);
}
// a page's main drawing must be its own, not one borrowed from another page
const SHARE_OK = new Set(['docs/REFORM-PROPOSALS.html', 'CONTRIBUTING.html']); // a pointer page, and the long form of Report a bug
const firstArt = {};
for (const f of pages) { const k = (read(f).match(/<h1[\s\S]*?data-art="([^"]+)"/) || [])[1]; if (!k || SHARE_OK.has(f)) continue;
  if (firstArt[k]) bad.push(`${f}: its main drawing "${k}" is already the main drawing of ${firstArt[k]}; draw one for this page`); else firstArt[k] = f; }
// every page must be reachable through a link that carries an icon: the top menu or the home page cards
const home = read('index.html'), iconLinks = new Set([...home.matchAll(/<a [^>]*href="([^"#]+)[^"]*"[^>]*><svg class="ni"/g)].map(m => m[1]));
for (const f of pages) if (f !== 'index.html' && f !== '404.html' && !SHARE_OK.has(f) && f !== 'docs/CLEAR-CODE.html' && !iconLinks.has(f)) bad.push(`${f}: no link with an icon leads here (add it to the menu or to the home page cards)`);
// a page that is not in the top menu must be named here on purpose (Sam, Dec 15: a page reachable only by its URL is lost)
const OFF_MENU = new Set(['index.html', '404.html', 'CONTRIBUTING.html', 'tools/README.html']);
for (const f of pages) if (!f.startsWith('docs/') && !OFF_MENU.has(f) && !menu.some(m => m.split('#')[0] === f)) bad.push(`${f}: not in the top menu. Add it to the menu of every page (and tools/build_docs.py), or to OFF_MENU in tools/check_pages.js with a home-page card`);
// every bug and every fix has its own drawing (Sam's standing rule). A new bug without one fails the publish: add S['<id>'] in assets/art.js
{ const g = global, keep = [g.window, g.document]; g.window = {}; g.document = { addEventListener() {}, querySelectorAll() { return []; } };
  require(path.join(root, 'assets/art.js')); const has = g.window.BCArt.has; [g.window, g.document] = keep;
  for (const x of [...JSON.parse(read('data/issues.json')).issues, ...JSON.parse(read('data/fixes.json')).fixes]) if (!has(x.id)) bad.push(`assets/art.js: no drawing for ${x.id} (${x.title})`); }
// the site's script policy (_headers) blocks inline scripts and on...= attributes, so a page that uses one would break silently
for (const rel of fs.readdirSync(root).filter(f => f.endsWith('.html')).concat(fs.readdirSync(path.join(root, 'docs')).filter(f => f.endsWith('.html')).map(f => 'docs/' + f), ['tools/README.html'])) {
  const html = read(rel);
  if (/<script(?![^>]*\bsrc=)[^>]*>\s*[^<\s]/i.test(html.replace(/<script[^>]*type="application\/(ld\+)?json"[^>]*>[\s\S]*?<\/script>/gi, ''))) bad.push(`${rel}: has an inline <script>. The script policy blocks it; move the code to a file in assets/`);
  const on = html.match(/<[a-z][^>]*\son[a-z]+\s*=\s*["'][^>]*>/i);
  if (on) bad.push(`${rel}: has an inline event attribute (${on[0].slice(0, 60)}…). The script policy blocks it; use addEventListener in a script file`);
}
// a failed merge must never be published: no conflict markers in any page, script, style or data file
for (const dir of ['', 'docs', 'tools', 'assets', 'data']) for (const f of fs.readdirSync(path.join(root, dir)).filter(f => /\.(html|js|css|json|svg|py|md)$/.test(f))) {
  const rel = dir ? dir + '/' + f : f; if (rel === 'tools/check_pages.js') continue;
  if (/^(<{7} |>{7} |={7}$)/m.test(read(rel))) bad.push(`${rel}: holds merge conflict markers (<<<<<<< or >>>>>>>). Resolve the merge before publishing`); }
// no filler that describes the page instead of giving facts (Sam, Dec 15)
const FILLER = /(how to (find|read|use) (and read )?this|this page (shows|lists|explains|reads|is about)|this section (shows|lists|explains)|here you (can|will)|in this section|learn more|click here|each one has a drawing|rules? (have|has|carry) (their|its) own|ha(ve|s) (their own |a )?(drawing|table|tables|drawings)\b)/i;
for (const f of [...pages, ...fs.readdirSync(path.join(root, 'assets')).filter(f => f.endsWith('.js')).map(f => 'assets/' + f), ...fs.readdirSync(path.join(root, 'data')).filter(f => /^(fixes|issues|access-tree|codes-directory|standards)\.json$/.test(f)).map(f => 'data/' + f)]) {
  const m = read(f).replace(/<!--[\s\S]*?-->|\/\/[^\n]*/g, '').match(FILLER); if (m) bad.push(`${f}: filler text "${m[0]}". Give the fact instead of describing the page`);
}
// stylesheet and script links must carry the current version stamp
try { require('child_process').execFileSync('python3', [path.join(__dirname, 'stamp.py'), '--check'], { stdio: 'pipe' }); } catch (e) { bad.push(String(e.stdout || e.message).trim()); }
// the Code map must show every published Clear Code rule, bug and town reading
try { require('child_process').execFileSync('python3', [path.join(__dirname, 'build_codemap.py'), '--check'], { stdio: 'pipe', cwd: root }); } catch (e) { bad.push(String(e.stdout || e.message).trim()); }
if (bad.length) { console.log(bad.join('\n')); process.exit(1); }
console.log(`All ${pages.length} pages have a full menu with icons, a drawing, framed tables and no filler text.`);
