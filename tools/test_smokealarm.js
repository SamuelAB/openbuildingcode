#!/usr/bin/env node
/* Hand checks for assets/smokealarm.js (when do the smoke alarms sound?). Run: node tools/test_smokealarm.js */
'use strict';
const assert = require('assert');
const W3 = require('../assets/walk3d.js'), S = require('../assets/smokealarm.js');
let n = 0; const ok = () => n++, eq = (a, b, m) => assert.strictEqual(a, b, m), near = (a, b, tol, m) => assert(Math.abs(a - b) <= tol, `${m}: ${a} vs ${b}`);

// 1. NIST's worked example (Evans and Stroup, NBSIR 85-3167, Appendix A): heat detector RTI 370.34 (m s)^1/2, 21.1 °C room,
//    alarm at 54.4 °C, 3.66 m ceiling, 3.05 m spacing (r = 2.16 m), medium t-squared fire 11.71 W/s². DETACT-T2 prints 297.88 s, 1 038 kW.
const ex = { alpha: 0.011711, H: 3.66, r: 0.5 * Math.SQRT2 * 3.05, ambient: 21.1, rise: 54.4 - 21.1, rti: 370.34, dt: 0.01 };
const listing = S.activation(Object.assign({ arrival: 2 }, ex));
near(listing.t, 297.88, 0.5, 'with the plume arrival time counted twice, as the scanned DETACT-T2 listing does, we get its 297.88 s'); ok();
near(listing.Q, 1038, 5, 'and its 1 038 kW'); ok();
const printed = S.activation(ex);
near(printed.t, 276.7, 0.5, 'the equations as printed in the report give 276.7 s (7 % sooner; the report says DETACT matches the NFPA tables within 7.5 %)'); ok();

// 2. the closed form for smoke alarms (no lag) agrees with stepping the detector equation with a tiny lag
const sm = { alpha: S.GROWTH.fast, H: 2.4, r: 3, rise: 13 };
near(S.activation(sm).t, S.activation(Object.assign({ rti: 0.1, dt: 0.002 }, sm)).t, 0.3, 'closed form = time-stepped'); ok();
// and the closed form gives back 13 °C at that moment
near(S.ceilingJet(S.activation(sm).t, 3, 2.4, S.GROWTH.fast).dT, 13, 1e-6, 'jet is 13 °C warmer at the alarm time'); ok();

// 3. common sense
const t = o => S.activation(Object.assign({}, sm, o)).t;
assert(t({ r: 6 }) > t({ r: 3 }), 'farther alarm sounds later'); ok();
assert(t({ H: 3.6 }) > t({ H: 2.4 }), 'higher ceiling sounds later'); ok();
assert(t({ alpha: S.GROWTH.slow }) > t({ alpha: S.GROWTH.fast }), 'slower fire, later alarm'); ok();
near(S.GROWTH.fast * 150 * 150, 1055, 1, 'a fast fire reaches 1 055 kW at 150 s'); ok();

// 4. a made-up house: a bedroom (10 m of 1 m squares, alarm at its door end) opening onto a hall (10 m, no alarm),
//    ceilings 2.4 m everywhere. A fire at the far end of the hall is 20 m from the only alarm.
function house(alarmRoom) {
  const N = 20, z = new Float64Array(N), nb = new Int32Array(N * 8).fill(-1);
  for (let i = 0; i + 1 < N; i++) { nb[i * 8] = i + 1; nb[(i + 1) * 8 + 1] = i; }
  const roomOf = Int32Array.from({ length: N }, (_, i) => i < 10 ? 1 : 2), xs = i => i * 1000 + 500;
  const G = { N, C: 1000, z, nb, head: new Float32Array(N).fill(2400), kind: () => 'floor', cx: xs, cy: () => 500, DIRS: [] };
  const rooms = [{ id: 1, name: 'Bedroom 1', level: 'Main', area: 10, cx: 5000, cy: 500, walkReached: true }, { id: 2, name: 'Hall', level: 'Main', area: 10, cx: 15000, cy: 500, walkReached: true }];
  const alarms = alarmRoom === 1 ? [{ name: 'Smoke alarm, bedroom', node: 9, room: 1, x: xs(9), y: 500 }] : [{ name: 'Smoke alarm, hall', node: 10, room: 2, x: xs(10), y: 500 }];
  return { G, roomOf, rooms, alarms };
}
const a1 = S.analyse(house(1), { growth: 'fast' }, W3);
const hall = a1.fires.find(f => f.name === 'Hall'), bed = a1.fires.find(f => f.name === 'Bedroom 1');
eq(hall.r, 10, 'worst place in the hall is its far end, 10 m from the bedroom alarm'); eq(hall.same_room, false, 'heard in another room'); eq(hall.estimate, true, 'flagged as an estimate'); ok();
eq(bed.r, 9, 'worst place in the bedroom is 9 m from its own alarm'); ok();
near(hall.t, S.activation({ alpha: S.GROWTH.fast, H: 2.4, r: 10 }).t, 1e-9, 'time from the published correlation'); ok();
assert(a1.findings.some(f => f.rule === '9.10.19.3.(1)(b)(ii)' && f.status === 'fail'), 'no alarm in the hall outside the bedroom'); ok();
const a2 = S.analyse(house(2), { growth: 'fast' }, W3);
assert(a2.findings.some(f => f.rule === '9.10.19.3.(1)(b)(i)' && f.status === 'fail' && /Bedroom 1/.test(f.text)), 'bedroom without an alarm'); ok();
assert(a2.findings.some(f => f.rule === '9.10.19.3.(1)(b)(ii)' && f.status === 'pass'), 'hall alarm counts'); ok();
const none = S.analyse(Object.assign(house(1), { alarms: [] }), {}, W3);
eq(none.findings[0].status, 'missing', 'no alarms drawn: missing, not fail'); ok();

console.log(`smokealarm.js: ${n} hand checks pass (NIST DETACT-T2 example reproduced: ${listing.t.toFixed(2)} s)`);
