// Checks that the scoreboard adds up and matches the catalogue and our reading of the drawings, and that the model
// reader keeps the fixes this test led to. Run: node tools/test_scoreboard.js
const fs = require('fs'), path = require('path'), assert = require('assert');
const ROOT = path.join(__dirname, '..'), json = p => JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8'));
const board = json('data/examples/cmhc-scoreboard.json'), cat = json('data/examples/cmhc-catalogue.json'), rev = json('data/examples/cmhc-reviews.json');
const reader = require(path.join(ROOT, 'assets/ifc.js'));
let n = 0; const ok = (c, m) => { assert(c, m); n++; }, same = (a, b, m) => { assert.deepStrictEqual(a, b, m); n++; };

const ids = l => [...new Set(l)].sort();
same(ids(board.models.map(m => m.id)), ids(cat.items.map(i => i.id)), 'the scoreboard and the catalogue list the same designs');
same(board.models.length, cat.items.reduce((s, i) => s + i.ifc.length, 0), 'one row per model');
for (const k of ['pass', 'fail', 'missing', 'person']) same(board.totals[k], board.models.reduce((s, m) => s + m[k], 0), `total of ${k}`);
same(board.totals.checks, board.totals.pass + board.totals.fail + board.totals.missing + board.totals.person, 'total checks');
for (const m of board.models) {
  same(m.fails.reduce((s, f) => s + f.checks, 0), m.fail, `${m.id}: the listed failures add up`);
  for (const f of m.fails) ok(rev.verdict_kinds[f.verdict] && f.note, `${m.id} ${f.rule}: read the drawings and add a verdict to cmhc-reviews.json`);
}
for (const v of rev.verdicts) ok(board.models.some(m => m.id === v.id && m.fails.some(f => f.rule === v.rule)), `${v.id} ${v.rule}: a verdict for a check that no longer fails`);
same(rev.first_run.failed - rev.fixed.reduce((s, f) => s + f.checks, 0) + rev.later_rules.failed, board.totals.fail, 'first run, less our own mistakes, plus what the rules added since found, is the count shown');
same(board.reader, reader.VERSION, 'the scoreboard was made with the current reader: run tools/score_catalogue.js again');

// the reader fixes, on our own sample house
const sample = fs.readFileSync(path.join(ROOT, 'data/examples/sample-house.ifc'), 'utf8');
const bedroom = t => reader.read(t, 'sample-house.ifc').elements.filter(e => e.kind === 'bedroom').map(e => e.facts.has_escape_opening);
const renamed = name => sample.replace(/(=\s*IFCWINDOW\('[^']*',[^,]*,)'[^']*'/g, `$1'${name}'`);
ok(renamed('x') !== sample, 'the sample house has windows');
const storeys = t => reader.read(t, 'sample-house.ifc').elements.find(e => e.facts.storeys !== undefined).facts.storeys;
same(bedroom(renamed('Fixed:900 x 1200:1')), [false, false, false, false], 'a fixed window is no way out');
same(bedroom(renamed('Fixed:900 x 1200 CASEMENT:1')), [true, true, true, true], 'the type "casement" wins over a family called "Fixed"');
same(storeys(sample), 2, 'two storeys above ground');
same(storeys(sample.replace("'Upper floor'", "'Mezzanine'")), 1, 'a level named mezzanine is not counted as a storey');
console.log(`test_scoreboard: ${n} checks pass (${board.totals.models} models, ${board.totals.checks} results)`);
