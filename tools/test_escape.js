#!/usr/bin/env node
// Hand-checks for assets/escape.js against the published constants. Run: node tools/test_escape.js
const E = require('../assets/escape.js'), assert = require('assert');
const near = (a, b, tol, m) => assert(Math.abs(a - b) <= tol, `${m}: got ${a}, expected ${b}`);
// greatest specific flow = k/(4a): corridor 1.3, stairs 0.94 / 1.01 / 1.09 / 1.16 persons/s/m (SFPE Handbook)
near(E.FSM(E.K_LEVEL), 1.32, 0.01, 'corridor flow');
[['191/254', 0.94], ['178/279', 1.01], ['165/305', 1.09], ['165/330', 1.16]].forEach(([k, f]) => near(E.FSM(E.STEPS[k].k), f, 0.01, 'stair flow ' + k));
// NFPA 92 t-squared filling: H 3 m, A 100 m2, fast fire, smoke at 2 m -> about 94 s (hand calculation)
const s = E.smoke({ ceiling: 3, roomArea: 100, clearHeight: 2, growth: 'fast' });
near(s.aset, 93.9, 1, 'smoke filling time');
// a room outside the tested shape is clamped (smaller area = faster filling = safer answer)
assert(E.smoke({ ceiling: 3, roomArea: 1000, clearHeight: 2, growth: 'fast' }).notes.length === 1, 'clamp note');
// benchmark: 4-storey apartment needs 2 exits; a 1-storey 140 m2 unsprinklered shop with a 15 m walk may have 1
const base = { use: 'apartments', bedroomsPerFloor: 12, floorArea: 450, storeys: 4, storeyHeight: 3, sprinklered: true, exits: 1, stairWidth: 1100, doorWidth: 900, travel: 25, step: '178/279', detection: 60, premove: 300, roomArea: 30, ceiling: 2.6, clearHeight: 1.8, growth: 'fast', roomDoor: 850, roomPremove: 30 };
assert.strictEqual(E.benchmark(base).exits, 2);
assert.strictEqual(E.benchmark({ ...base, use: 'shop1', storeys: 1, floorArea: 140, sprinklered: false, travel: 15 }).exits, 1);
// a single-stair design must never pass the blocked-exit check
const r = E.run(base); assert(!r.checks.find(c => c.id === 'blocked').ok, 'single stair fails blocked check');
assert(E.run({ ...base, exits: 2 }).checks.find(c => c.id === 'blocked').ok, 'two stairs pass blocked check');
console.log('escape.js: all hand checks pass');
