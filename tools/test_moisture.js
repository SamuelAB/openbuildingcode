#!/usr/bin/env node
/* Hand checks for assets/moisture.js (where low-permeance layers may go, Article 9.25.5.2.). Run: node tools/test_moisture.js */
'use strict';
const assert = require('assert');
const M = require('../assets/moisture.js');
let n = 0; const ok = () => n++, eq = (a, b, m) => assert.strictEqual(a, b, m), near = (a, b, tol, m) => assert(Math.abs(a - b) <= tol, `${m}: ${a} vs ${b}`);

// Table 9.25.5.2.
eq(M.minRatio(4999), 0.20, 'up to 4 999'); eq(M.minRatio(5000), 0.30, '5 000'); eq(M.minRatio(7999), 0.40, '7 000 to 7 999'); eq(M.minRatio(12000), 0.75, '12 000 or more'); ok();

// Figure A-9.25.5.2.: vinyl siding 0.12, insulating sheathing 0.87, 89 mm batt 2.11, 13 mm gypsum 0.08 -> 1.02 / 2.31 = 0.44,
// "acceptable in areas with Celsius degree-day values up to 7999". (Siding and sheathing given by name with the Note's values.)
const L = (name, thickness, fn) => ({ name, thickness, function: fn || '' });
const wall = (sheath, cavity) => [L('Vinyl siding', 10), sheath, L('Wood - Stud Layer', cavity), L('Fiberglass batt', cavity), L('Polyethylene vapour barrier', 0.15), L('Gypsum Wall Board', 13)];
// 0.87 RSI of foil-faced polyiso is 22.1 mm (0.03937 per mm); the Note's siding is 0.12, ours 0.11, so allow 0.01
const xps = L('Foil-faced polyisocyanurate', 22.1);
const ex = M.check(wall(xps, 89), { hdd: 7999 });
const sh = ex.materials.find(m => /polyiso/.test(m.label));
near(sh.outboard, 1.02, 0.015, 'outboard 1.02'); near(sh.inboard, 2.31, 0.005, 'inboard 2.31'); near(sh.ratio, 0.44, 0.01, 'ratio 0.44'); ok();
eq(sh.status, 'pass', 'passes up to 7 999'); eq(sh.maxHdd, 8000, 'good below 8 000 degree-days'); ok();
eq(M.check(wall(xps, 89), { hdd: 8000 }).materials.find(m => /polyiso/.test(m.label)).status, 'fail', 'fails at 8 000'); ok();
eq(ex.materials.find(m => /polyethylene/.test(m.label)).rule, '9.25.5.2.(1)(a)', 'the polyethylene is on the warm face'); ok();
// "for a similar assembly with a 140 mm stud cavity filled with an RSI 3.52 batt, the ratio would be 0.28" -> up to 4 999 only
const w140 = M.check(wall(xps, 140), { hdd: 4999 }).materials.find(m => /polyiso/.test(m.label));
near(w140.ratio, 0.28, 0.01, '140 mm: 0.28'); eq(w140.status, 'pass', 'OK in Ottawa (4 440)'); eq(M.check(wall(xps, 140), { hdd: 5000 }).status, 'fail', 'not at 5 000'); ok();
// "if half the thickness ... the ratio with an 89 mm cavity would be 0.25 ... with a 140 mm cavity would be 0.16; ... could not be used anywhere"
const half = L('Foil-faced polyisocyanurate', 11.05);
near(M.check(wall(half, 89), { hdd: 4000 }).materials.find(m => /polyiso/.test(m.label)).ratio, 0.25, 0.01, 'half thickness, 89 mm: 0.25'); ok();
const h140 = M.check(wall(half, 140), { hdd: 3000 }).materials.find(m => /polyiso/.test(m.label));
near(h140.ratio, 0.16, 0.01, 'half thickness, 140 mm: 0.16'); eq(h140.status, 'fail', 'not allowed anywhere'); eq(h140.maxHdd, null, 'no climate allows it'); ok();

// exemptions
const osb = M.check([L('Vinyl siding', 10), L('OSB sheathing', 11), L('Wood - Stud Layer', 140), L('Polyethylene', 0.15), L('Gypsum Wall Board', 12.7)], { hdd: 9000 });
eq(osb.materials.find(m => m.label === 'oriented strandboard').status, 'exempt', 'OSB up to 12.5 mm is exempt (9.25.5.1.(3))'); ok();
assert(osb.notes.some(t => /batts/.test(t)), 'empty stud layer read as full of batts, and said so'); ok();
const ply127 = M.check([L('Plaster and Lathe', 19.1), L('Wood - Sheathing - plywood', 12.7), L('Wood - Stud Layer', 139.7), L('Gypsum Wall Board', 12.7)], { hdd: 3000 });
const p = ply127.materials.find(m => m.label === 'plywood'); eq(p.status, 'exempt', 'Revit 12.7 mm plywood read as nominal 1/2 inch'); assert(/12\.5 mm/.test(p.why), 'and says so'); ok();
const eps = M.check([L('Vinyl siding', 10), L('EPS', 25), L('Wood - Stud Layer', 89), L('Gypsum Wall Board', 12.7)], { hdd: 4000 });
eq(eps.materials.length, 0, '25 mm EPS at 86 ng is not a low-permeance material'); ok();
const epsW = (t, hdd) => M.check([L('Vinyl siding', 10), L('EPS Type 2', t), L('Wood - Stud Layer', 89), L('Gypsum Wall Board', 12.7)], { hdd }).materials[0];
eq(epsW(60, 5500).rule, '9.25.5.1.(4)', '60 mm EPS (36 ng, RSI 1.68) under 6 000 degree-days is exempt'); ok();
eq(epsW(60, 6500).rule, '9.25.5.2.(1)(b)', 'at 6 500 degree-days the ratio rule applies'); ok();
eq(epsW(75, 5500).rule, '9.25.5.2.(1)(b)', '75 mm EPS is under 30 ng, so Sentence (4) does not exempt it'); ok();

// dew point profile at the January design temperature (information only)
const prr = M.check(wall(half, 140), { hdd: 4440, tOut: -25 }), pr = prr.profile;
near(pr.points[1].T, -25 + 46 * 0.03 / prr.total, 1e-9, 'temperature drop across the outside air film proportional to its resistance'); near(prr.total, 0.03 + 0.11 + 0.435 + 3.52 + 0.0793 + 0.12, 0.002, 'total RSI'); ok();
assert(pr.points[pr.points.length - 1].T === 21 && Math.abs(pr.points[pr.points.length - 1].p - 0.35 * M.psat(21)) < 1e-6, 'inside: 21 °C, 35 %'); ok();
near(M.psat(20), 2337, 3, 'saturation pressure at 20 °C'); near(M.psat(-10), 260, 2, 'over ice at -10 °C'); ok();
const noVB = M.check([L('Vinyl siding', 10), L('XPS', 25), L('Wood - Stud Layer', 140), L('Gypsum Wall Board', 12.7)], { hdd: 4440, tOut: -25, assumeVapourBarrier: false });
assert(noVB.profile.condensation.length > 0, 'thin foam outside a 140 mm cavity without a vapour barrier: dew point inside the wall on the coldest day'); ok();

const withVB = M.check([L('Vinyl siding', 10), L('XPS', 50), L('Wood - Stud Layer', 140), L('Gypsum Wall Board', 12.7)], { hdd: 4440, tOut: -25 });
assert(withVB.layers.some(c => c.assumed && c.id === 'poly') && withVB.notes.some(t => /vapour barrier/.test(t)), 'missing vapour barrier assumed, as 9.25.4.1. requires, and said so'); eq(withVB.profile.condensation.length, 0, 'with it, no dew point inside the wall'); ok();

// model walls
const items = [{ id: 1, kind: 'wall', assembly: { name: 'Exterior - Stucco on Studs', exterior: true, layers: [L('Plaster and Lathe', 19.1), L('Wood - Sheathing - plywood', 12.7), L('Wood - Stud Layer', 139.7), L('Gypsum Wall Board', 12.7)] } },
  { id: 2, kind: 'wall', assembly: { name: 'Exterior - Stucco on Studs', exterior: true, layers: [] } },
  { id: 3, kind: 'wall', assembly: { name: 'Interior Partition', exterior: false, layers: [L('Gypsum Wall Board', 12.7), L('Wood - Stud Layer', 89), L('Gypsum Wall Board', 12.7)] } }];
const mw = M.checkModel(items, { hdd: 4440 });
eq(mw.length, 1, 'one exterior wall type'); eq(mw[0].count, 1, 'counted once with layers'); ok();

console.log(`moisture.js: ${n} hand checks pass (Note A-9.25.5.2. worked examples reproduced: 0.44, 0.28, 0.25, 0.16)`);
