// Checks the rules on what a house is made of (walls, floors, roof, foundation, columns, ramps, fixtures) on our two
// sample houses: the good one passes every rule it reaches, and each mistake built into the other one is found.
// Run: node tools/test_model_rules.js
const fs = require('fs'), path = require('path'), assert = require('assert');
const ROOT = path.join(__dirname, '..'), read = p => fs.readFileSync(path.join(ROOT, p), 'utf8');
const reader = require(path.join(ROOT, 'assets/ifc.js')), engine = require(path.join(ROOT, 'assets/engine.js'));
const doc = JSON.parse(read('data/code/nbc2020-part9.json')); doc.rules = doc.rules.filter(r => Array.isArray(r.applies_to));
let n = 0; const same = (a, b, m) => { assert.deepStrictEqual(a, b, m); n++; };

const parse = text => reader.read(text, 'sample.ifc');
async function run(text) {
  const p = parse(text);
  same(new Set(p.elements.map(e => e.id)).size, p.elements.length, 'every part has its own id');
  const report = await engine.check({ place: { id: 'NB', name: 'New Brunswick', ruleset_stack: 'NBC2020' }, rulesets: [{ id: 'nbc', code: 'NBC 2020', doc }], elements: p.elements });
  const of = s => [...new Set(report.results.filter(r => r.status === s).map(r => r.rule))].sort();
  return { p, pass: of('pass'), fail: of('fail'), missing: of('missing-info') };
}
const facts = (p, kind, name) => p.elements.find(e => e.kind === kind && (!name || e.label.includes(name))).facts;
// rules on the parts added with reader 2.2, and the mistake each one finds in the second sample house
const MISTAKES = ['capillary-break', 'co-alarms', 'finish-gypsum-supports', 'foam-plastic', 'footing-sizes', 'footing-thickness', 'foundation-above-grade',
  'foundation-wall-thickness', 'garage-columns', 'garage-height', 'landing-size', 'masonry-columns', 'masonry-veneer-thickness', 'ramp-slope', 'ramp-width-height',
  'required-fixtures', 'roof-sheathing', 'roof-slopes', 'slab-concrete', 'slab-dampproofing', 'slab-gravel', 'steel-columns', 'studs', 'subfloor', 'wall-sheathing', 'wood-columns'];

(async () => {
  const goodText = read('data/examples/sample-house.ifc'), good = await run(goodText), bad = await run(read('data/examples/sample-house-mistakes.ifc'));
  same(good.fail, [], 'the good house fails nothing');
  same(good.missing, [], 'the good house answers every question');
  same(MISTAKES.filter(r => !good.pass.includes(r)), [], 'the good house passes each of these rules');
  same(MISTAKES.filter(r => !bad.fail.includes(r)), [], 'the house with mistakes fails each of these rules');

  // the measurements themselves
  const w = facts(good.p, 'wall-type', 'W1');
  same([w.sheathing_thickness, w.framing_depth, w.support_spacing, w.gypsum_thickness], [12.7, 140, 400, 12.7], 'wall layers and stud spacing');
  const b = facts(bad.p, 'foundation-wall');
  same([b.wall_thickness, facts(bad.p, 'footing').footing_width], [150, 300], 'foundation wall and footing sizes');
  same(Math.round(100 * facts(good.p, 'roof-type').roof_slope), 50, 'roof slope from the tilt of the roof');
  same(Math.round(1000 * facts(good.p, 'ramp').ramp_slope), 83, 'ramp slope, 1 in 12');

  // what the model does not say stays a question, never a pass or a fail
  const silent = await run(goodText.replace(/ at \d+ mm o\.c\./g, '')), thin = await run(goodText.replace(/ at \d+ mm o\.c\./g, '').replace(/12\.7\b/g, '9.5'));
  same([silent.missing, silent.fail], [['studs'], []], 'no spacing in the model: the stud rule waits');
  same(['finish-gypsum-supports', 'roof-sheathing'].filter(r => !thin.missing.includes(r) || thin.pass.includes(r)), [], 'thin boards on an unknown spacing wait too');
  // panels thick enough for the widest spacing in the tables still fail on supports that are further apart
  const wide = await run(goodText.replace(/ at \d+ mm o\.c\./g, ' at 800 mm o.c.'));
  same(['finish-gypsum-supports', 'roof-sheathing', 'studs', 'subfloor', 'wall-sheathing'].filter(r => !wide.fail.includes(r)), [], 'supports 800 mm apart fail');
  console.log(`test_model_rules: ${n} checks pass (${good.pass.length} rules pass on the good house, ${bad.fail.length} fail on the one with mistakes)`);
})().catch(e => { console.error(e.message); process.exit(1); });
