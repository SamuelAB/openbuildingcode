#!/usr/bin/env node
/* Hand checks for assets/travel.js (distance to the way out, 9.9.8.2. and 9.9.9.1.) on a made-up grid. Run: node tools/test_travel.js */
'use strict';
const assert = require('assert');
const W3 = require('../assets/walk3d.js'), T = require('../assets/travel.js');
let n = 0; const ok = () => n++, eq = (a, b, m) => assert.strictEqual(a, b, m);

// A corridor of 1 m squares: the door outside at square 0, 40 m of floor on the ground level,
// a stair at the far end climbing to a 5 m landing on the first floor and another stair to 5 m on the second.
function grid() {
  const z = [], kinds = [], nb = [];
  const add = (zz, k) => { z.push(zz); kinds.push(k); for (let d = 0; d < 8; d++) nb.push(-1); return z.length - 1; };
  const link = (a, b) => { nb[a * 8] = b; nb[b * 8 + 1] = a; };
  const start = add(0, 'ground'); let last = start;
  for (let i = 1; i <= 40; i++) { const j = add(0, 'floor'); link(last, j); last = j; }
  const climb = (z0) => { for (let s = 1; s <= 3; s++) { const j = add(z0 + s * 1000, 'stair'); link(last, j); last = j; } for (let i = 0; i < 5; i++) { const j = add(z0 + 3000, 'floor'); link(last, j); last = j; } };
  climb(0); climb(3000);
  const G = { N: z.length, C: 1000, z: Float64Array.from(z), nb: Int32Array.from(nb), kind: i => kinds[i], DIRS: [] };
  const walk = W3.dijkstra(G, [start], (i, j, k) => W3.walkEdge(G, i, j, k));
  return { G, walk, starts: [start], roomOf: new Int32Array(G.N).fill(-1), rooms: [], levels: [{ z: 0, name: 'Ground' }, { z: 3000, name: 'First' }, { z: 6000, name: 'Second' }] };
}
const res = grid();

const other = T.travel(res, { use: 'other' });
eq(other.levels[0].max, 40, 'farthest ground point is 40 m along the corridor'); ok();
eq(other.levels[0].ok, false, '40 m is more than the 30 m limit'); ok();
assert(other.findings.some(f => f.status === 'fail' && f.rule === '9.9.8.2.(1)' && f.level === 'Ground'), 'fail reported for the ground floor'); ok();
eq(T.travel(res, { use: 'business' }).levels[0].ok, true, 'offices: 40 m is within 40 m'); ok();
eq(T.travel(res, { use: 'other', sprinklered: true }).limit, 45, 'sprinklered floor areas get 45 m'); ok();
eq(other.levels[1].max, 51, 'stairs count plan step plus rise: 40 + 3 x (1 + 1) + 5'); ok();

const exitStairs = T.travel(res, { use: 'other', stairsAreExits: true }, W3);
eq(exitStairs.levels[0].max, 21, 'ground floor: the midpoint, 21 m to the door or 20 m plus the first riser to the stair'); ok();
eq(exitStairs.levels[1].max, 3, 'with enclosed exit stairs the first-floor landing (between two stairs) is at most 3 m from one'); ok();

const home = T.travel(res, { use: 'dwelling' });
eq(home.limit, null, 'no distance limit inside a dwelling unit'); ok();
eq(home.levels[0].storeys_to_exit, 0, 'ground has the door'); eq(home.levels[1].storeys_to_exit, 1, 'first floor is one storey up'); ok();
assert(home.findings.some(f => f.level === 'Second' && f.status === 'requirement' && /9\.9\.9\.1\.\(2\)/.test(f.rule)), 'second floor needs a window, balcony or its own exit'); ok();
assert(!home.findings.some(f => f.level === 'First' && f.status === 'requirement'), 'first floor is fine'); ok();
eq(T.limitFor({ use: 'business', sprinklered: true }), 45, 'sprinklers win over the office limit'); ok();

console.log(`travel.js: ${n} hand checks pass`);
