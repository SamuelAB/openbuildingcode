#!/usr/bin/env node
// Checks the zoning rules (data/code/zoning.json) and the Montréal zone table:
// 1. the readers (assets/vim.js, assets/ifc.js) map the same OpenBEP parameters to the same facts as zoning.json;
// 2. the Montreal test buildings' project files (tools/testbuildings/plans/*.obc-project.json) and their models'
//    project values (tools/testbuildings/mtl_*.json) give the zoning results their answer keys expect;
// 3. a building over the zone's limits fails, and a zone that sets no limit leaves that requirement out;
// 4. the Montréal zone table's home counts agree with its housing categories (H.2-4 = 2 to 8 homes).
// Run: node tools/test_zoning.js
const fs = require('fs'), path = require('path'), assert = require('assert');
const root = path.join(__dirname, '..');
const J = p => JSON.parse(fs.readFileSync(path.join(root, p), 'utf8'));
const E = require(path.join(root, 'assets/engine.js')), V = require(path.join(root, 'assets/vim.js')), I = require(path.join(root, 'assets/ifc.js'));
const Z = J('data/code/zoning.json');
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };

const pairs = Z.facts_from_openbep.map(x => [x.fact, x.param, x.kind]);
ok(JSON.stringify(V.ZONING_PARAMS) === JSON.stringify(pairs), 'assets/vim.js reads the zoning parameters zoning.json lists');
ok(JSON.stringify(I.ZONING_PARAMS) === JSON.stringify(pairs), 'assets/ifc.js reads the zoning parameters zoning.json lists');
const reg = new Set(J('data/openbep-register.json').params.map(p => p.name));
for (const [, p] of pairs) ok(reg.has(p), `${p} is in the OpenBEP register`);

const ruleset = { id: 'clear-code/zoning', code: 'Zoning', valid_here: 'yes', doc: Z };
const check = facts => E.check({ place: { id: 'QC-montreal', name: 'Montréal', ruleset_stack: 'NBC2020+QC+MTL' }, rulesets: [ruleset], elements: [{ id: 'home', kind: 'home', label: 'The building', facts }], created: '2026-01-01T00:00:00Z' });
const status = (rep, rule) => (rep.results.find(r => r.rule === rule) || {}).status;
// facts the way the readers make them: zone limits from parameters, plus homes, storeys, footprint and coverage
function facts(values, unit) {
  const f = { home: true, group: 'C', dwelling_units: Number(values.OB_Building_DwellingUnits) || 1, storeys: Number(values.OB_Building_StoreysAboveGrade), building_area: Number(values.OB_Building_Area) };
  for (const [fact, p, kind] of pairs) if (values[p] !== undefined && values[p] !== null && values[p] !== '') f[fact] = kind === 'text' ? String(values[p]) : kind === 'm' ? Number(values[p]) / unit : Number(values[p]);
  if (f.lot_area > 0 && f.building_area > 0) f.lot_coverage = Math.round(f.building_area / f.lot_area * 1000) / 10;
  return f;
}

(async () => {
  for (const b of ['walkup', 'triplex']) {
    // the project file: values as Start a project writes them (lengths in m)
    const proj = J(`tools/testbuildings/plans/mtl_${b}.obc-project.json`);
    const rep = await check(facts(Object.fromEntries(proj.parameters.map(p => [p.name, p.value])), 1));
    // a rule the answer key names but zoning.json does not encode yet (zoning-rear-setback needs the rear yard from the
    // lot line, which no OB_ parameter carries; zoning-setbacks sends it to the site check) is listed, not failed
    const known = new Set(Z.rules.map(r => r.id));
    for (const e of proj.expected.zoning.filter(e => !known.has(e.rule))) console.log(`  ${b}: ${e.rule} not encoded yet (${e.why})`);
    for (const e of proj.expected.zoning.filter(e => known.has(e.rule))) ok(status(rep, e.rule) === e.result, `${b} project file, ${e.rule}: expected ${e.result}, got ${status(rep, e.rule)}`);
    // the test model's Project Information, as the builder sets it (Length parameters in mm)
    const spec = J(`tools/testbuildings/mtl_${b}.json`);
    const rm = await check(facts(spec.project.values, 1000));
    const want = spec.expected.code.filter(e => /^zoning-/.test(e.rule));
    for (const e of want) ok(e.result.split(' or ').includes(status(rm, e.rule)), `${b} model, ${e.rule}: expected ${e.result}, got ${status(rm, e.rule)}`);
  }
  // over the limits
  const base = { home: true, zone_code: '0390', zone_dwellings_min: 2, zone_dwellings_max: 8, zone_storeys_min: 3, zone_storeys_max: 3, zone_height_max: 12.5, zone_coverage_max: 70, dwelling_units: 9, storeys: 4, building_height: 13, lot_coverage: 72 };
  const over = await check(base);
  for (const r of ['zoning-uses', 'zoning-storeys', 'zoning-height', 'zoning-coverage']) ok(status(over, r) === 'fail', `${r} fails over the limit`);
  ok(over.decision.outcome === 'reject', 'and the decision is reject');
  const open = await check({ home: true, zone_code: 'X', dwelling_units: 3, storeys: 2 });
  ok(status(open, 'zoning-storeys') === 'pass' && status(open, 'zoning-height') === 'pass', 'a zone with no storey or height limit leaves those requirements out');
  ok(status(open, 'zoning-uses') === 'not-automated', 'a zone with no home count says a person must read its uses');
  const setb = (await check({ ...base, zone_setback_side_min: 1.5 })).results.find(r => r.rule === 'zoning-setbacks');
  ok(setb.status === 'pass' && setb.site_checks && setb.site_checks.length === 1, 'setbacks with no lot lines in the model go to the site plan check, without blocking');
  const none = await check({ home: true, dwelling_units: 3 });
  ok(none.results.every(r => r.status === 'not-applicable'), 'no zone in the model: the zoning rules do not apply');

  // Montréal zone table
  const M = J('data/zoning/zones/QC-montreal.json'), H = M.housing_categories;
  const range = uses => { const m = /^H\.(\d)(?:-(\d))?$/.exec(uses); const lo = H['H.' + m[1]], hi = H['H.' + (m[2] || m[1])]; return [lo[0], hi[1]]; };
  ok(JSON.stringify(range('H.2-4')) === '[2,8]' && JSON.stringify(range('H.1')) === '[1,1]', 'H.2-4 is 2 to 8 homes, H.1 is one');
  for (const [k, z] of Object.entries(M.zones)) {
    const [lo, hi] = range(z.facts.uses.value);
    ok(z.facts.units_min.value === lo && z.facts.units_max.value === hi, `zone ${k}: home counts match ${z.facts.uses.value}`);
    ok(M.boroughs[k.split(':')[0]], `zone ${k} names a borough in the table`);
  }
  ok(Object.keys(M.boroughs).length === 19, 'all 19 boroughs are listed');
  const src = J('data/zoning/sources.json').places['QC-montreal'];
  ok(src.pick_zone && src.zones === '/data/zoning/zones/QC-montreal.json', 'sources.json sends Montréal to the zone table');
  console.log(`test_zoning: ${n} checks pass`);
})().catch(e => { console.error(e.message); process.exitCode = 1; });
