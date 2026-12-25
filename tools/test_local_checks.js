#!/usr/bin/env node
/* Town by-law checks (api/v1/local/, built by tools/build_local_checks.py): every file parses, uses known facts and
   element kinds, runs in the engine, and an unconfirmed rule that fails refers the design instead of rejecting it.
   Run: node tools/test_local_checks.js */
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..'), DIR = path.join(ROOT, 'api/v1/local');
const Engine = require(path.join(ROOT, 'assets/engine.js'));
const facts = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/code/facts.json'), 'utf8'));
let bad = 0;
const ok = (c, msg) => { if (!c) { bad++; console.error('FAIL ' + msg); } };
const index = JSON.parse(fs.readFileSync(path.join(DIR, 'index.json'), 'utf8'));
const known = new Set([...Object.keys(facts.facts), ...Object.keys(index.facts || {})]), kinds = new Set(Object.keys(facts.element_kinds.kinds));
const factsIn = (x, out = new Set()) => { if (Array.isArray(x)) x.forEach(v => factsIn(v, out)); else if (x && typeof x === 'object') { if (typeof x.fact === 'string') out.add(x.fact); Object.values(x).forEach(v => factsIn(v, out)); } return out; };

// a small made-up house: low rooms, a thin block foundation standing high out of the ground, a weak wall between two homes
const base = { group: 'C', is_house: false, dwelling_units: 2, secondary_suite: false, sprinklered: false, storeys: 3, homes_stacked: false };
const house = () => [
  { id: 'home', kind: 'home', facts: { ...base } },
  { id: 'living', kind: 'room', facts: { ...base, room: true, room_type: 'living', ceiling_height: 2000, storey_number: 1 } },
  { id: 'bed', kind: 'bedroom', facts: { ...base, room: true, room_type: 'bedroom', bedroom: true, ceiling_height: 2000, storey_number: 1 } },
  { id: 'rec', kind: 'room', facts: { ...base, room: true, room_type: 'other', ceiling_height: 2000, storey_number: 0 } },
  { id: 'fw', kind: 'foundation-wall', facts: { ...base, foundation_wall: true, foundation_material: 'block', wall_thickness: 150, exterior: true, foundation_above_ground: 2000 } },
  { id: 'sep', kind: 'separation', facts: { ...base, separation: true, separation_part: 'wall', fire_rating: 30 } },
];
const run = (doc, elements) => Engine.check({ place: { id: doc.place.id, name: doc.place.name, ruleset_stack: 'local' },
  rulesets: [{ id: doc.ruleset.id, title: doc.ruleset.title, code: doc.ruleset.code, based_on: doc.bylaw.title || doc.ruleset.title, valid_here: 'yes', doc: { edition: doc.as_of, rules: doc.ruleset.rules } }], elements });

(async () => {
  const files = fs.readdirSync(DIR).filter(f => f.endsWith('.json') && f !== 'index.json');
  ok(files.length === index.towns.length, `index lists ${index.towns.length} towns, folder holds ${files.length}`);
  let rules = 0, failed = 0;
  for (const f of files) {
    let doc;
    try { doc = JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8')); } catch (e) { ok(false, `${f} does not parse`); continue; }
    ok(doc.api === 'local/1' && doc.place && doc.place.id + '.json' === f && doc.ruleset && Array.isArray(doc.ruleset.rules) && Array.isArray(doc.paper), `${f}: shape`);
    const ids = new Set();
    for (const r of doc.ruleset.rules) {
      rules++;
      ok(!ids.has(r.id), `${f}: rule id ${r.id} twice`); ids.add(r.id);
      ok(r.title && r.plain && r.source && r.source.article !== undefined && r.subject, `${f} ${r.id}: title, plain, source, subject`);
      ok(r.layer && r.layer.level === 'local' && r.layer.place === doc.place.id, `${f} ${r.id}: layer`);
      ok(r.advisory || r.confirmed, `${f} ${r.id}: neither advisory nor confirmed`);
      for (const k of factsIn(r)) ok(known.has(k), `${f} ${r.id}: unknown fact ${k}`);
      for (const k of r.applies_to || []) ok(kinds.has(k), `${f} ${r.id}: unknown element kind ${k}`);
      ok(Array.isArray(r.applies_to) && r.applies_to.length, `${f} ${r.id}: no applies_to`);
    }
    if (!doc.ruleset.rules.length) continue;
    let rep;
    try { rep = await run(doc, house()); } catch (e) { ok(false, `${f}: engine threw ${e.message}`); continue; }
    const fails = rep.results.filter(r => r.status === 'fail');
    failed += fails.length;
    // the made-up house breaks every kind of rule there is, so each town's rules must find something or wait for a fact
    ok(rep.results.some(r => r.status === 'fail' || r.status === 'missing-info'), `${f}: no rule failed or waited on the bad house`);
    const hard = fails.filter(r => !r.advisory);
    ok(rep.decision.outcome === (hard.length ? 'reject' : fails.length ? 'refer' : rep.decision.outcome), `${f}: decision ${rep.decision.outcome} with ${hard.length} confirmed and ${fails.length - hard.length} unconfirmed failures`);
    for (const r of fails) ok(r.layer && r.layer.level === 'local' && r.source.code === doc.ruleset.code, `${f} ${r.rule}: result carries layer and by-law name`);
  }
  ok(rules === index.totals.rules, `index counts ${index.totals.rules} rules, files hold ${rules}`);

  // known cases
  const get = id => JSON.parse(fs.readFileSync(path.join(DIR, id + '.json'), 'utf8'));
  const granby = await run(get('QC-granby'), house());
  ok(granby.results.some(r => r.rule === 'local-no-block-foundation' && r.element === 'fw' && r.status === 'fail'), 'Granby bans block foundations: the block wall must fail');
  if (granby.results.filter(r => r.status === 'fail').every(r => r.advisory)) ok(granby.decision.outcome === 'refer', `Granby: unconfirmed failures must refer, got ${granby.decision.outcome}`);
  const good = house(); good[4].facts.foundation_material = 'concrete';
  ok((await run(get('QC-granby'), good)).results.some(r => r.rule === 'local-no-block-foundation' && r.status === 'pass'), 'Granby: a concrete wall must pass');
  const mr = await run(get('QC-mont-royal'), house());
  ok(mr.results.some(r => r.rule === 'local-ceiling-height' && r.element === 'living' && r.status === 'fail'), 'Mont-Royal asks for 2 400 mm: a 2 000 mm living room must fail');
  ok(mr.results.some(r => r.rule === 'local-ceiling-height' && r.element === 'rec' && r.status === 'not-applicable'), 'Mont-Royal: the basement room is outside the ceiling rule');
  ok(mr.results.some(r => r.rule === 'local-foundation-wall' && r.status === 'fail') && mr.results.some(r => r.rule === 'local-sprinklers' && r.status === 'fail'), 'Mont-Royal: 250 mm walls and sprinklers at 3 storeys');
  const silent = house(); delete silent[1].facts.storey_number;
  ok((await run(get('QC-mont-royal'), silent)).results.some(r => r.rule === 'local-ceiling-height' && r.element === 'living' && r.status === 'missing-info'), 'a room with no storey waits, it does not fail');
  const soft = { ...get('QC-granby') }; const hardDoc = JSON.parse(JSON.stringify(soft)); hardDoc.ruleset.rules.forEach(r => delete r.advisory);
  ok((await run(hardDoc, house())).decision.outcome === 'reject', 'a confirmed local rule that fails rejects');

  console.log(bad ? `${bad} problem(s)` : `ok: ${files.length} towns, ${rules} local rules, ${failed} failures found on the made-up house`);
  process.exit(bad ? 1 : 0);
})();
