// Runs the site search (assets/search.js) in Node on the real index: typical searches must put the right thing first,
// and every result must point at a page that exists. Run: node tools/test_search.js   (exit code 1 when something is wrong)
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..'), S = require('../assets/search.js');
const read = p => JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8'));
const bad = [], index = read('data/search-index.json');
const titles = S.prepare(index), full = S.prepare(index); // the header box knows titles only, the results page the long text too
S.addText(full, read('data/search-text.json'));

for (const d of full) if (!fs.existsSync(path.join(ROOT, d.href.replace(/[?#].*$/, '')))) bad.push(`"${d.title}" points at a missing page: ${d.href}`);

// [search, type that must come first, pattern its title or the line under it must match]
const FIRST = [
  ['Hudson', 'town', /^Hudson/], ['montreal', 'town', /^Montr/], ['Ontario', 'town', /^Ontario/], ['CA-001', 'bug', /Bug CA-001/], ['ca 301', 'bug', /Bug CA-301/],
  ['9.8.4.2', 'rule', /Article 9\.8\.4\.2\./], ['9.8.4.2.', 'rule', /Article 9\.8\.4\.2\./], ['S115', 'standard', /S115/], ['CAN/ULC-S115-11', 'standard', /S115/], ['code map', 'page', /^Code map/]
];
for (const [q, type, re] of FIRST) for (const [name, list] of [['box', titles], ['page', full]]) {
  const h = S.search(list, q).hits[0];
  if (!h || h.type !== type || !re.test(h.title + ' ' + h.where)) bad.push(`"${q}" (${name}): expected a ${type} like ${re}, got ${h ? `${h.type} "${h.title}" (${h.where})` : 'nothing'}`);
}
// searches that must find something of this type among the first 10 of that type, on the results page
const FINDS = [
  ['railing height', 'rule', /guard|handrail/i], ['smoke detector', 'rule', /smoke alarm/i], ['basement suite', 'rule', /secondary suite/i], ['backwater valve Gatineau', 'bylaw', /Gatineau/], ['règlement Hudson', 'bylaw', /Hudson/],
  ['stairs', 'rule', /stair/i], ['paywall', 'bug', /./], ['firestop', 'standard', /firestop/i]
];
for (const [q, type, re] of FINDS) {
  const r = S.search(full, q), l = r.hits.filter(h => h.type === type).slice(0, 10);
  if (!r.all || !l.some(h => re.test(h.title))) bad.push(`"${q}": no ${type} like ${re} near the top (got ${l.map(h => h.title).slice(0, 3).join(' / ') || 'none'})`);
}
if (S.search(full, 'zzzzqqq').hits.length) bad.push('a nonsense word finds something');
if (!S.search(full, 'the').hits.length) bad.push('a search made only of small words finds nothing');
const m = S.marks('Règlement de construction', 'reglement'); if (JSON.stringify(m) !== '[[0,9]]') bad.push('accents move the highlight: ' + JSON.stringify(m));

if (bad.length) { console.error(bad.join('\n')); process.exit(1); }
console.log(`test_search: ${full.length} entries point at real pages, ${FIRST.length + FINDS.length} typical searches give the right answer.`);
