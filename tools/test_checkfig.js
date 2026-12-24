// Checks how a hallway is measured (assets/ifc.js, passages) and the drawings of failed sizes (assets/checkfig.js):
// a narrow stretch people walk through counts, a niche with nothing in it does not, and both show on the drawing.
// Run: node tools/test_checkfig.js
const fs = require('fs'), path = require('path'), assert = require('assert');
const ROOT = path.join(__dirname, '..'), read = p => fs.readFileSync(path.join(ROOT, p), 'utf8');
const reader = require(path.join(ROOT, 'assets/ifc.js')), engine = require(path.join(ROOT, 'assets/engine.js')), fig = require(path.join(ROOT, 'assets/checkfig.js'));
let n = 0; const same = (a, b, m) => { assert.deepStrictEqual(a, b, m); n++; }, ok = (c, m) => { assert(c, m); n++; };
const width = (pts, doors) => { const w = reader.passages(pts, doors).find(s => s.counted); return w && Math.round(w.w); };
const why = (pts, doors, w) => (reader.passages(pts, doors).find(s => Math.round(s.w) === w) || {}).why;

// a hallway 1 000 mm wide with a niche 769 mm wide and 1 200 mm deep off its side
const hall = [[0, 0], [1000, 0], [1000, 2000], [2200, 2000], [2200, 2769], [1000, 2769], [1000, 6000], [0, 6000]], ends = [[500, 100], [500, 5900]];
same(width([[0, 0], [10000, 0], [10000, 800], [0, 800]], [[100, 400], [9900, 400]]), 800, 'a straight hallway');
same(width(hall, ends), 1000, 'an empty niche is not the width of the hallway');
same(why(hall, ends, 769), 'dead-end', 'and it says why');
same(width(hall, [...ends, [2100, 2400]]), 769, 'with a door at its end, people walk through it, so it counts');
same(width(hall, []), 769, 'with no door known, nothing can be called a niche');
same(width(hall.map(p => p[0] === 2200 ? [3000, p[1]] : p), ends), 769, 'a dead end 2 m deep is too long to be a niche');
same(width(hall.map(([x, y]) => [x * Math.cos(0.5) - y * Math.sin(0.5), x * Math.sin(0.5) + y * Math.cos(0.5)]), ends.map(([x, y]) => [x * Math.cos(0.5) - y * Math.sin(0.5), x * Math.sin(0.5) + y * Math.cos(0.5)])), 1000, 'the same on a plan turned 29 degrees');
// 1 200 mm wide, then 780 mm for 1.4 m on the way to the far door, then 1 200 mm again
const pinched = [[0, 0], [1200, 0], [1200, 3000], [780, 3000], [780, 4400], [1200, 4400], [1200, 7000], [0, 7000]], doors = [[600, 100], [600, 6900]];
same(width(pinched, doors), 780, 'a narrow stretch on the way counts');
const short = pinched.map(p => p[1] === 4400 ? [p[0], 3500] : p);
same([width(short, doors), why(short, doors, 780)], [1200, 'short'], 'a pinch 500 mm long does not');

// the drawing shows where it is too narrow and where it is wide enough
const plan = (pts, openings) => ({ plan: [{ rooms: [{ id: 'h', label: 'Hall', pts, widths: reader.passages(pts, openings) }], items: [], doors: [] }] });
const draw = (pts, openings) => fig.draw(plan(pts, openings), { id: 'h', facts: {} }, { fact: 'hallway_width', test: 'min', actual: width(pts, openings), required: 860, ok: width(pts, openings) >= 860 }, 'mm');
const a = draw(pinched, doors);
same([(a.svg.match(/cf-zone no/g) || []).length, (a.svg.match(/cf-zone ok/g) || []).length], [1, 2], 'one red stretch between two green ones');
ok(a.svg.includes('>780 mm<') && a.svg.includes('>1,200 mm<'), 'each with its width');
const b = draw(hall, ends);
ok(!b.svg.includes('cf-zone no') && b.svg.includes('cf-zone na') && b.svg.includes('>769 mm<'), 'the niche is hatched, with its width, and nothing is red');

// the sample house with mistakes: every failed size gets a drawing
(async () => {
  const doc = JSON.parse(read('data/code/nbc2020-part9.json')), F = JSON.parse(read('data/code/facts.json')), facts = F.facts || F;
  doc.rules = doc.rules.filter(r => Array.isArray(r.applies_to));
  const p = reader.read(read('data/examples/sample-house-mistakes.ifc'), 'sample.ifc');
  const report = await engine.check({ place: { id: 'NB', name: 'New Brunswick', ruleset_stack: 'NBC2020' }, rulesets: [{ id: 'nbc', code: 'NBC 2020', doc }], elements: p.elements });
  let drawn = 0;
  for (const r of report.results.filter(x => x.status === 'fail')) for (const c of r.checks.filter(x => !x.ok && (x.test === 'min' || x.test === 'max') && ((facts[x.fact] || {}).type === 'mm' || /_slope$/.test(x.fact)))) {
    const d = fig.draw(p, p.elements.find(e => e.id === r.element), c, (facts[c.fact] || {}).type);
    ok(d && d.svg.startsWith('<svg') && !/NaN|undefined|Infinity/.test(d.svg), `${r.rule}: a drawing of ${c.fact}`); drawn++;
  }
  ok(drawn > 20, 'the sample has many failed sizes');
  console.log(`test_checkfig: ${n} checks pass (${drawn} failed sizes drawn)`);
})();
