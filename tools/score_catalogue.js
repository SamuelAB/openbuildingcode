#!/usr/bin/env node
// Runs every model of the federal Housing Design Catalogue through the house checker and writes the scoreboard data.
// CMHC's terms don't allow copies, so the models are not in this repository. Download each package listed in
// data/examples/cmhc-catalogue.json from CMHC, and put its IFC files in one folder as <design id>__<file name>.ifc.
// Run: node tools/score_catalogue.js FOLDER   → data/examples/cmhc-scoreboard.json
// Only counts and the facts the checker worked out are written, never any part of a model.
const fs = require('fs'), path = require('path'), os = require('os');
const { Worker, isMainThread, parentPort, workerData } = require('worker_threads');
const ROOT = path.join(__dirname, '..');
const json = p => JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8'));
const reader = require(path.join(ROOT, 'assets/ifc.js')), engine = require(path.join(ROOT, 'assets/engine.js'));
const RULES = 'clear-code/nbc2020-part9';

async function score(job, doc) {
  const parsed = reader.read(fs.readFileSync(job.path, 'utf8'), job.name, {});
  const a = json(`api/v1/applies/${job.place}.json`), rs = a.rulesets.find(r => r.id === RULES);
  // the rules as they read in the design's province or territory (data/code/overlays), as on the web checker
  const overlays = (rs.overlays || []).map(o => { const f = path.join(ROOT, 'data/code/overlays', o.place + '.json'); return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : null; }).filter(Boolean);
  const report = await engine.check({
    place: { id: job.place, name: a.place.name, ruleset_stack: a.ruleset_stack },
    rulesets: [{ id: RULES, code: 'NBC 2020', valid_here: rs.valid_here, amended_articles: rs.changed_articles || [], doc: engine.localize(doc, overlays).doc, ...(rs.overlays ? { overlays: rs.overlays } : {}) }],
    elements: parsed.elements
  });
  const live = report.results.filter(r => r.status !== 'not-applicable');
  const count = s => live.filter(r => r.status === s).length;
  const facts = new Map(parsed.elements.map(e => [e.id, e.facts]));
  const fails = new Map(), missing = {};
  for (const r of live) {
    if (r.status === 'missing-info') for (const f of new Set(r.missing || [])) missing[f] = (missing[f] || 0) + 1;
    if (r.status !== 'fail') continue;
    const x = fails.get(r.rule) || { rule: r.rule, title: r.title, provision: r.source.provision, amended_here: !!r.source.amended_here, ...(r.layer && r.layer.how !== 'same' ? { tested_at: r.layer.code || r.layer.place } : {}), checks: 0, fact: null, actual: [], test: null, required: null };
    x.checks++;
    const c = (r.checks || []).find(k => !k.ok);
    if (c) { x.fact = c.fact; x.test = c.test; x.required = c.required; if (!x.actual.includes(c.actual)) x.actual.push(c.actual); }
    fails.set(r.rule, x);
  }
  const home = parsed.elements[0].facts, from = parsed.provenance[parsed.elements[0].id] || {};
  return {
    id: job.id, file: job.file, pass: count('pass'), fail: count('fail'), missing: count('missing-info'), person: count('not-automated'),
    rules: [...new Set(live.map(r => r.rule))], rules_answered: [...new Set(live.filter(r => r.status === 'pass' || r.status === 'fail').map(r => r.rule))],
    rooms: parsed.counts.spaces, alarms: parsed.counts.alarms,
    read: { dwelling_units: home.dwelling_units, storeys: home.storeys, building_area: home.building_area, sprinklered: home.sprinklered, sprinklers_stated: !!from.sprinklered && from.sprinklered.from !== 'assumed' },
    fails: [...fails.values()], missing_facts: missing
  };
}

async function main() {
  const dir = process.argv[2];
  if (!dir) { console.error('Usage: node tools/score_catalogue.js FOLDER'); process.exit(1); }
  const cat = json('data/examples/cmhc-catalogue.json'), reviews = json('data/examples/cmhc-reviews.json'), F = json('data/code/facts.json');
  const jobs = [];
  for (const it of cat.items) it.ifc.forEach((f, i) => {
    const p = path.join(dir, `${it.id}__${path.basename(f.name)}`);
    if (!fs.existsSync(p)) throw new Error(`Missing model: ${p}`);
    jobs.push({ id: it.id, file: i, name: path.basename(f.name), place: it.place, path: p });
  });
  const queue = jobs.map((j, i) => [i, j]), out = [];
  await Promise.all(Array.from({ length: Math.min(4, os.cpus().length) }, () => new Promise((ok, no) => {
    const w = new Worker(__filename, { workerData: true });
    const next = () => { const q = queue.shift(); if (q) w.postMessage(q); else { w.terminate(); ok(); } };
    w.on('message', ([i, r]) => { out[i] = r; next(); }); w.on('error', no); next();
  })));

  const facts = F.facts || F, missing = {}, all = new Set(), answered = new Set();
  const models = out.map((m, i) => {
    const it = cat.items.find(x => x.id === m.id);
    for (const [f, n] of Object.entries(m.missing_facts)) { const x = missing[f] = missing[f] || { fact: f, label: (facts[f] || {}).label || f, designs: new Set(), checks: 0 }; x.checks += n; x.designs.add(m.id); }
    m.rules.forEach(r => all.add(r)); m.rules_answered.forEach(r => answered.add(r));
    const { missing_facts, rules, rules_answered, ...rest } = m;
    return { ...rest, title: it.title, option: it.ifc.length > 1 ? m.file + 1 : undefined, region: it.region, region_name: it.region_name, place: it.place, page: it.page, rules: rules.length, rules_answered: rules_answered.length,
      sheet: reviews.sheets[m.id],
      fails: m.fails.map(x => { const v = reviews.verdicts.find(v => v.id === m.id && v.rule === x.rule); return { ...x, verdict: v ? v.verdict : null, note: v ? v.note : null }; }) };
  });
  const sum = k => models.reduce((t, m) => t + m[k], 0);
  const verdicts = {}; for (const m of models) for (const f of m.fails) verdicts[f.verdict || 'unread'] = (verdicts[f.verdict || 'unread'] || 0) + f.checks;
  // how often the checker read the same fact as the designers' own code sheet, one count per design
  const firsts = models.filter(m => m.file === 0), agree = {};
  for (const k of ['dwelling_units', 'storeys', 'building_area', 'sprinklered']) {
    const c = firsts.filter(m => m.sheet && m.sheet[k] !== null);
    agree[k] = { compared: c.length, same: c.filter(m => k === 'building_area' ? Math.abs(m.read[k] - m.sheet[k]) <= m.sheet[k] * 0.1 : m.read[k] === m.sheet[k]).length };
  }
  const data = {
    about: 'Every model of the federal Housing Design Catalogue, run through the house checker with nothing filled in by hand. A test of the checker and of what a model says, not a grade of the designs. No CMHC file or drawing is stored here.',
    source: cat.source, owner: cat.owner, built_by: 'tools/score_catalogue.js', run_on: new Date().toISOString().slice(0, 10), reader: reader.VERSION, engine: engine.VERSION,
    totals: { designs: firsts.length, models: models.length, checks: sum('pass') + sum('fail') + sum('missing') + sum('person'), pass: sum('pass'), fail: sum('fail'), missing: sum('missing'), person: sum('person'),
      designs_with_fail: new Set(models.filter(m => m.fail).map(m => m.id)).size, designs_without_rooms: firsts.filter(m => !m.rooms).length, designs_with_alarms: firsts.filter(m => m.alarms).length,
      rules_automated: json('data/code/nbc2020-part9.json').rules.filter(r => Array.isArray(r.applies_to)).length, rules_reached: all.size, rules_answered: answered.size, verdicts, agree },
    first_run: reviews.first_run, fixed: reviews.fixed, later_rules: reviews.later_rules, verdict_kinds: reviews.verdict_kinds,
    missing: Object.values(missing).map(x => ({ ...x, designs: x.designs.size })).sort((a, b) => b.designs - a.designs || b.checks - a.checks).slice(0, 12),
    models
  };
  fs.writeFileSync(path.join(ROOT, 'data/examples/cmhc-scoreboard.json'), JSON.stringify(data, null, 1) + '\n');
  console.log(JSON.stringify(data.totals)); if (verdicts.unread) console.log('Failures with no verdict yet: read the drawings and add them to data/examples/cmhc-reviews.json');
}

if (isMainThread) main().catch(e => { console.error(e.message); process.exit(1); });
else {
  const doc = json('data/code/nbc2020-part9.json'), subset = { ...doc, rules: doc.rules.filter(r => Array.isArray(r.applies_to)) };
  parentPort.on('message', async ([i, job]) => parentPort.postMessage([i, await score(job, subset)]));
}
