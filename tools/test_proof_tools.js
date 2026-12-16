#!/usr/bin/env node
// Hand checks for assets/spatial.js (fire spread to neighbours) and assets/firerating.js (Appendix D).
// Every expected number comes from the NBC 2020 PDF (Table 9.10.15.4., its Note A-9.10.15.4.(2), Tables D-2.3.4.-A to -G).
// Run: node tools/test_proof_tools.js
const S = require('../assets/spatial.js'), F = require('../assets/firerating.js'), assert = require('assert');
const eq = (a, b, m) => assert.strictEqual(a, b, `${m}: got ${a}, expected ${b}`);
const near = (a, b, tol, m) => assert(Math.abs(a - b) <= tol, `${m}: got ${a}, expected ${b}`);
let n = 0; const ok = () => n++;

// ---------- Table 9.10.15.4., every printed cell ----------
const printed = {
  30: [0, 7, 9, 12, 39, 88, 100, 100, 100, 100, 100, 100],
  40: [0, 7, 8, 11, 32, 69, 100, 100, 100, 100, 100, 100],
  50: [0, 7, 8, 10, 28, 57, 100, 100, 100, 100, 100, 100],
  100: [0, 7, 8, 9, 18, 34, 56, 84, 100, 100, 100, 100],
  1000: [0, 7, 7, 8, 12, 19, 28, 40, 55, 92, 100, 100]
};
const cols = [1.0, 1.2, 1.5, 2.0, 4.0, 6.0, 8.0, 10.0, 12.0, 16.0, 20.0, 25.0];
for (const [a, row] of Object.entries(printed)) row.forEach((v, j) => { eq(S.permittedPercent(+a, cols[j]), v, `table ${a} m2 at ${cols[j]} m`); ok(); });
// a value between columns takes the lesser column; interpolation is optional (Note A-9.10.15.4.(2), over 1.2 m only)
eq(S.permittedPercent(50, 6.4), 57, 'lesser column'); ok();
near(S.permittedPercent(50, 7, { interpolate: true }), 78.5, 0.01, 'interpolated'); ok();
eq(S.permittedPercent(50, 1.19, { interpolate: true }), 0, 'no interpolation below 1.2 m'); ok();

// ---------- Figure A-9.10.15.4.(2)-C: skewed wall of a house, total face 50 m2 ----------
const figC = S.checkFace({ portions: [
  { id: 'p1', name: 'portion 1', area: 1.0 * 2.4, ld: 0.54, openings: [] },
  { id: 'p2', name: 'portion 2', area: 3.8 * 2.4, ld: 0.62, openings: [] },
  { id: 'p3', name: 'portion 3', area: 9.0 * 2.4, ld: 1.2, openings: [{ id: 'w3', area: 1.5 }] },
  { id: 'p4', name: 'portion 4', area: 5.0 * 2.4, ld: 6.4, openings: [{ id: 'w4', area: 6.8 }] },
  { id: 'p5', name: 'portion 5', area: 2.0 * 2.4, ld: 9.3, openings: [{ id: 'w5', area: 4.8 }] }
] }, { grouping: 'element' });
eq(figC.table_row, '50', 'Figure C row');
const byId = Object.fromEntries(figC.portions.map(p => [p.id, p]));
eq(byId.p1.percent, 0, 'Fig C portion 1 %'); eq(byId.p1.construction.rule, '9.10.15.5.(2)', 'Fig C portion 1 construction');
eq(byId.p2.construction.rule, '9.10.15.5.(3)', 'Fig C portion 2 construction');
eq(byId.p3.percent, 7, 'Fig C portion 3 %'); near(byId.p3.allowed, 1.51, 0.01, 'Fig C portion 3 area (9.0 x 2.4 x 0.07 = 1.51)');
eq(byId.p4.percent, 57, 'Fig C portion 4 %'); near(byId.p4.allowed, 6.84, 0.01, 'Fig C portion 4 area (5.0 x 2.4 x 0.57 = 6.84)');
eq(byId.p5.percent, 100, 'Fig C portion 5 %'); near(byId.p5.allowed, 4.8, 0.01, 'Fig C portion 5 area');
assert(figC.ok_area, 'Fig C glazing within limits'); ok();

// ---------- Table A-9.10.15.4.(2): setback wall, total 52.8 m2 ----------
// The Note reads 10 %, 57 % and 100 % (the 50 m2 row), but 52.8 m2 is over 50 m2, so a strict reading of the table
// uses the 100 m2 row: 9 %, 34 % and 56 %. We follow the table and report the difference (logged as a code bug).
const tA = S.checkFace({ portions: [
  { id: 'A1', area: 9.6, ld: 2, openings: [] }, { id: 'A2', area: 26.4, ld: 6, openings: [] }, { id: 'A3', area: 16.8, ld: 8, openings: [] }
] }, { grouping: 'element' });
eq(tA.table_row, '100', 'strict row for 52.8 m2');
eq(tA.portions.map(p => p.percent).join(','), '9,34,56', 'strict reading of the Note example'); ok();

// ---------- Clause 9.10.15.4.(1)(c), sprinklers, slow fire department ----------
const big = { portions: [{ id: 'w', area: 30, ld: 3, openings: [{ id: 'o', area: 8.5 }] }] };
const c1 = S.checkFace(big, { grouping: 'element' });
eq(c1.portions[0].percent, 12, '30 m2 at 3 m reads the 2.0 column');
eq(c1.path, 'ld-squared', '8.5 m2 fails the table (3.6 m2) but passes LD squared (9 m2)'); ok();
eq(S.checkFace(big, { grouping: 'element', sprinklered: true }).portions[0].allowed, 7.2, 'sprinklered doubles the table area'); ok();
const slow = S.checkFace({ portions: [{ id: 'w', area: 40, ld: 4, openings: [] }] }, { slowFireResponse: true, grouping: 'element' });
eq(slow.portions[0].ld_used, 2, 'slow fire department halves LD'); eq(slow.portions[0].percent, 11, '40 m2 at 2 m'); ok();
eq(S.checkFace({ portions: [{ id: 'w', area: 40, ld: 4, openings: [] }] }, { slowFireResponse: true, sprinklered: true, grouping: 'element' }).portions[0].ld_used, 4, 'no halving when sprinklered'); ok();
// Sentence 9.10.15.4.(3): within 2 m, no single opening over half the allowed aggregate (egress window of 0.35 m2 excepted)
const s3 = S.checkFace({ portions: [{ id: 'w', area: 30, ld: 1.5, openings: [{ id: 'big', area: 1.5 }, { id: 'egress', area: 0.35, egress: true }] }] }, { grouping: 'element' });
assert(s3.findings.some(f => f.rule === '9.10.15.4.(3)' && f.opening === 'big'), 'big opening near the line fails (3)');
assert(!s3.findings.some(f => f.rule === '9.10.15.4.(3)' && f.opening === 'egress'), 'egress window exempt'); ok();
// default grouping takes parts at the same distance band together
const band = S.checkFace({ portions: [{ id: 'a', area: 20, ld: 4.2, openings: [{ id: 'o', area: 4 }] }, { id: 'b', area: 20, ld: 5, openings: [] }] });
eq(band.portions.length, 1, 'one band'); eq(band.portions[0].allowed, 12.8, '40 m2 at 4 m, 32 %'); assert(band.ok, 'band passes'); ok();

// ---------- the radiation method reproduces the table's basis ----------
// Face glazed at the table limit, flux at the mirror building (2 x LD, less the 1.83 m flame front), E = 178 kW/m2:
// should sit near the 12.5 kW/m2 critical flux the table was built on (NRC A1-024217-01).
const q = [];
for (const w of [6, 8, 10, 15, 20, 30]) for (const h of [2.5, 5, 7.5]) for (const ld of [1.2, 1.5, 2, 4, 6, 8, 10, 12]) {
  if (w * h > 200 || S.permittedPercent(w * h, ld) >= 100) continue; q.push(S.tableFlux(w, h, ld));
}
q.sort((a, b) => a - b);
const med = q[q.length >> 1];
near(med, 12.5, 2, 'median flux at the table limit'); assert(q[q.length - 1] < 15, 'no table case far above 12.5 kW/m2'); ok();
console.log(`  radiation check: ${q.length} table cases, flux at the limit ${q[0].toFixed(1)} to ${q[q.length - 1].toFixed(1)} kW/m², median ${med.toFixed(1)}`);

// ---------- exposure() on a simple box model ----------
// A 10 m long wall, 6 m tall, 2 m from the line, with a 2 m x 1.5 m window; ceiling at 5 m.
function quad(x0, y0, z0, x1, y1, z1) { // vertical rectangle from (x0,y0) to (x1,y1), z0..z1 (mm)
  return [x0, y0, z0, x1, y1, z0, x1, y1, z1, x0, y0, z0, x1, y1, z1, x0, y0, z1];
}
const wallTris = [].concat(quad(0, 2000, 0, 4000, 2000, 6000), quad(6000, 2000, 0, 10000, 2000, 6000), quad(4000, 2000, 0, 6000, 2000, 1000), quad(4000, 2000, 2500, 6000, 2000, 6000),
  quad(0, 2000, 0, 0, 8000, 6000), quad(10000, 2000, 0, 10000, 8000, 6000), quad(0, 8000, 0, 10000, 8000, 6000));
const model = { source: 'ifc', storeys: [], elements: [
  { id: 1, type: 'IFCWALL', name: 'Wall', tris: new Float32Array(wallTris) },
  { id: 2, type: 'IFCWINDOW', name: 'Window', tris: new Float32Array(quad(4000, 2050, 1000, 6000, 2050, 2500)) }
] };
const ex = S.exposure(model, { a: [-5000, 0], b: [15000, 0] }, { groundZ: 0, ceilingZ: 5000 });
const p = ex.face.portions[0];
near(p.area, 50, 0.01, 'face area 10 m x 5 m'); near(p.ld, 2.0, 0.01, 'limiting distance'); near(p.openings[0].area, 3, 0.01, 'window area 2 x 1.5'); ok();
const exc = S.checkFace(ex.face);
eq(exc.portions[0].allowed, 5, '50 m2 at 2 m: 10 % = 5 m2'); assert(exc.ok_area, 'passes'); ok();
// One 3 m2 window is more than half the 5 m2 allowed this close to the line (Sentence 9.10.15.4.(3)), and the
// radiation check agrees: concentrated in one window, it sends more heat to the neighbour than 5 m2 spread evenly.
assert(exc.findings.some(f => f.rule === '9.10.15.4.(3)'), 'one big window near the line fails (3)');
const rad = S.radiation(ex, exc);
assert(rad.actual.q > rad.benchmark.q, `concentrated window radiates more than the evenly spread limit (${rad.actual.q} vs ${rad.benchmark.q})`); ok();
// the same wall 6 m away: 28 % allowed, the window is now well within, and radiates less than the benchmark
const far = S.exposure(model, { a: [-5000, -4000], b: [15000, -4000] }, { groundZ: 0, ceilingZ: 5000 });
const farc = S.checkFace(far.face), farr = S.radiation(far, farc);
assert(farc.ok && farr.actual.q < farr.benchmark.q && farr.actual.q < 12.5, `far wall passes both ways (${farr.actual.q} vs ${farr.benchmark.q})`); ok();

// ---------- Appendix D ----------
const L = (name, thickness, fn) => ({ name, thickness, function: fn || '' });
const X127 = L('Gypsum Wall Board - Type X', 12.7), X159 = L('Gypsum Board Type X', 15.9), GWB = L('Gypsum Wall Board', 12.7);
const STUD = L('Wood - Stud Layer', 89, 'Structure'), MSTUD = L('Metal - Stud Layer', 92, 'Structure'), ROCK = L('Rock wool batt insulation', 89, 'Insulation');
const r = a => F.rate(Object.assign({ kind: 'wall', exterior: false, loadbearing: true, spacing: 400 }, a));
eq(r({ layers: [X127, STUD, X127] }).rating, 45, 'LB wood wall, 12.7 X each side, 400 o.c.: 25 + 20'); ok();
eq(r({ layers: [X127, STUD, ROCK, X127] }).rating, 60, 'with rock wool: + 15'); ok();
eq(r({ layers: [X127, STUD, X127], spacing: 600 }).rating, 40, '600 o.c.: 25 + 15'); ok();
eq(r({ layers: [X127, X127, STUD, X127, X127], loadbearing: false }).rating, 90, 'NLB double 12.7 X: 80 + 20, capped at 90'); ok();
eq(r({ layers: [X127, X127, STUD, X127, X127] }).rating, 70, 'LB double 12.7 X: 50 + 20'); ok();
eq(r({ layers: [GWB, STUD, GWB] }).status, 'not-covered', 'regular gypsum gets no time'); ok();
eq(r({ layers: [X127, MSTUD, X127] }).status, 'not-covered', 'Table A: 12.7 X on loadbearing walls is for wood studs only'); ok();
eq(r({ layers: [X127, MSTUD, X127], loadbearing: false }).rating, 35, 'NLB steel studs 400 o.c., 12.7 X: 25 + 10'); ok();
const wnlb = r({ layers: [X159, STUD, X159], loadbearing: false });
eq(wnlb.rating, 60, 'NLB wood with 15.9 X read as 40 + 20'); eq(wnlb.status, 'unclear', 'flagged as a gap in Table A'); ok();
eq(r({ layers: [X127, L('Resilient channel', 13), STUD, X127] }).rating, 35, 'single layer on resilient channels, loadbearing: - 10'); ok();
const unk = r({ layers: [X127, STUD, X127], loadbearing: null }); eq(unk.rating, 45, 'unknown loadbearing uses the lower'); ok();
const ext = r({ exterior: true, layers: [L('Siding', 10), L('OSB sheathing', 11), STUD, ROCK, X127] });
eq(ext.sides.length, 1, 'exterior wall rated from inside only'); eq(ext.rating, 60, 'exterior: 25 + 20 + 15'); ok();
const fl = a => F.rate(Object.assign({ kind: 'floor', loadbearing: true, spacing: 400 }, a));
const SUB = L('OSB subfloor', 15.9), JOIST = L('Wood - Dimensional Lumber joists', 235, 'Structure');
eq(fl({ layers: [SUB, JOIST, L('Resilient channel', 13), X159] }).rating, 50, 'floor: 15.9 X on channels 40 + joists 10'); ok();
eq(fl({ layers: [SUB, JOIST, ROCK, X159] }).rating, 55, 'floor with rock wool: + 5'); ok();
eq(fl({ layers: [L('Concrete topping', 38), SUB, JOIST, X127, X127], spacing: 600 }).rating, 60, 'double 12.7 X at 600: 45 + 10 + 5 topping'); ok();
assert(fl({ layers: [JOIST, X127] }).gaps.some(g => /subfloor/.test(g)), 'missing subfloor reported (Table D-2.3.5.)'); ok();
eq(F.rate({ kind: 'roof', spacing: 600, layers: [L('Roofing', 5), L('Plywood sheathing', 12.5), L('Wood truss', 300, 'Structure'), X127] }).rating, 30, 'roof trusses 600 o.c., 12.7 X: 25 + 5'); ok();
// OpenBEP OB_Wall_GypsumType = Type X makes plain-named board count as Type X (same rating as X in the name)
eq(r({ layers: [GWB, STUD, GWB], gypsumType: 'Type X' }).rating, r({ layers: [X127, STUD, X127] }).rating, 'OB_Wall_GypsumType Type X reads the board as Type X'); ok();
assert(r({ layers: [GWB, STUD, GWB], gypsumType: 'Regular' }).rating == null || r({ layers: [GWB, STUD, GWB], gypsumType: 'Regular' }).rating !== r({ layers: [X127, STUD, X127] }).rating, 'Regular stays regular'); ok();
const decl = r({ layers: [GWB, STUD, GWB], declared: '2 hr' }); assert(decl.declared && decl.declared.min === 120 && decl.declared.supported === false, 'declared rating not supported'); ok();

console.log(`spatial.js and firerating.js: ${n} hand checks pass`);
