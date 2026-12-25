// Checks the data files the pages are built from, so a bad record fails here instead of breaking a live page.
// Run: node tools/check_data.js   (exit code 1 when anything is wrong)
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const bad = [];
const read = p => JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8'));
const walk = d => fs.readdirSync(path.join(ROOT, d), { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(d + '/' + e.name) : [d + '/' + e.name]);

// 1. every JSON file parses
let n = 0;
for (const f of [...walk('data'), ...walk('api'), ...walk('schema')].filter(f => f.endsWith('.json'))) {
  n++;
  try { read(f); } catch (e) { bad.push(`${f}: not valid JSON (${String(e.message).slice(0, 80)})`); }
}

// 2. facts: every fact has a type and a label, and a list fact names its values (code.html builds drop-down lists from them)
const facts = read('data/code/facts.json').facts;
for (const [k, d] of Object.entries(facts)) {
  if (!d.type) bad.push(`facts.json: "${k}" has no type`);
  if (!d.label && d.type !== 'derived') bad.push(`facts.json: "${k}" has no label`);
  if (d.type === 'enum' && !(Array.isArray(d.values) && d.values.length)) bad.push(`facts.json: list fact "${k}" has no values`);
}

// 3. house rules: unique ids, and every condition tests a known fact with a value that fact can take
const part9 = read('data/code/nbc2020-part9.json').rules;
const seen = new Set();
const conds = x => !x || typeof x !== 'object' ? [] : Array.isArray(x) ? x.flatMap(conds) : [...(typeof x.fact === 'string' ? [x] : []), ...Object.values(x).flatMap(conds)];
for (const r of part9) {
  if (seen.has(r.id)) bad.push(`nbc2020-part9.json: rule id "${r.id}" is used twice`);
  seen.add(r.id);
  for (const c of conds([r.when, r.require])) {
    const d = facts[c.fact];
    if (!d) { bad.push(`nbc2020-part9.json: rule "${r.id}" tests the fact "${c.fact}", which facts.json does not define`); continue; }
    if (d.type === 'enum') for (const v of [].concat(c.is ?? [], c.in ?? []).filter(v => typeof v === 'string'))
      if (!(d.values || []).includes(v)) bad.push(`nbc2020-part9.json: rule "${r.id}" tests ${c.fact} = "${v}", which is not one of its values`);
  }
}
for (const r of part9) for (const id of r.overridden_by || []) if (!seen.has(id)) bad.push(`nbc2020-part9.json: rule "${r.id}" is overridden by "${id}", which does not exist`);

// 4. bugs and fixes: unique ids, known categories, at least one source with a link, fixes close bugs that exist
const I = read('data/issues.json'), ids = new Set();
// withdrawn bugs are kept with their reason, never share an id with a live bug, and no rule still points to one
for (const w of I.withdrawn || []) {
  if (!w.withdrawn || !String(w.withdrawn.reason || '').trim() || !w.withdrawn.date) bad.push(`issues.json: withdrawn bug ${w.id} has no reason or no date`);
  if (I.issues.some(i => i.id === w.id)) bad.push(`issues.json: ${w.id} is both in the list and withdrawn`);
}
{ const live = new Set(I.issues.map(i => i.id));
  for (const f of fs.readdirSync(path.join(ROOT, 'data/code')).filter(f => /^(nbc2020-.*|nfc2020|npc2020|necb2020)\.json$/.test(f)))
    for (const r of read('data/code/' + f).rules || []) for (const id of r.issues || []) if (!live.has(id)) bad.push(`data/code/${f}: rule ${r.id} points to bug ${id}, which is not in the list`); }
for (const i of I.issues) {
  if (ids.has(i.id)) bad.push(`issues.json: bug id ${i.id} is used twice`);
  ids.add(i.id);
  for (const k of ['title', 'summary', 'proposed_fix']) if (!String(i[k] || '').trim()) bad.push(`issues.json: ${i.id} has no ${k}`);
  if (!I.categories[i.category]) bad.push(`issues.json: ${i.id} has the unknown category "${i.category}"`);
  if (!I.severity_scale[i.severity]) bad.push(`issues.json: ${i.id} has the unknown severity "${i.severity}"`);
  if (!I.status_scale[i.status]) bad.push(`issues.json: ${i.id} has the unknown status "${i.status}"`);
  if (!(i.evidence || []).length) bad.push(`issues.json: ${i.id} has no source`);
  for (const e of i.evidence || []) if (!e.url || !e.label) bad.push(`issues.json: ${i.id} has a source with no link or no label`);
}
const fixes = read('data/fixes.json'); let nf = 0;
for (const f of fixes.fixes || fixes) { nf++; for (const id of f.closes || []) if (!ids.has(id)) bad.push(`fixes.json: ${f.id} closes ${id}, which is not a bug`); }

if (bad.length) { console.error(bad.join('\n')); console.error(`\n${bad.length} data problem(s).`); process.exit(1); }
console.log(`check_data: ${n} JSON files, ${Object.keys(facts).length} facts, ${part9.length} house rules, ${ids.size} bugs and ${nf} fixes are consistent.`);
