#!/usr/bin/env node
// Checks the escape model (assets/smoke-escape.js) and the recorded fires of the sample house.
// Run: node tools/test_smoke.js
const fs = require('fs'), path = require('path'), assert = require('assert');
const root = path.join(__dirname, '..'), S = require(path.join(root, 'assets/smoke-escape.js'));
const dir = path.join(root, 'data/smoke/sample-house'), J = f => JSON.parse(fs.readFileSync(path.join(dir, f)));
const plan = J('plan.json'), index = J('index.json'), summary = J('summary.json');
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };

// every room has a fire with the doors open and shut, and every run reached the end
ok(index.runs.length === plan.rooms.length * 2, 'two fires per room');
for (const r of index.runs) ok(r.complete, r.id + ' stops at ' + r.reached + ' s instead of running to the end');

// a house with no smoke at all: everyone walks out, nobody takes a dose
const calm = { room: plan.rooms[0].id, step: 5, time: [...Array(121)].map((_, i) => i * 5), rooms: {}, glass_out: {}, shut_doors: [] };
for (const r of plan.rooms) { const H = plan.storeys[r.storey].height, z = v => calm.time.map(() => v); calm.rooms[r.id] = { h: z(H), tu: z(20), tl: z(20), su: z(0), sl: z(0), cu: z(0), cl: z(0) }; }
const c = S.simulate(plan, calm, { when: 'day' });
ok(c.summary.first_alarm === null && c.summary.not_out === c.summary.people, 'with no smoke nobody is alerted, so nobody moves');
// the same house with an alarm at 30 s and thin smoke under the ceiling: all out, in order of distance, no dose
for (const a of plan.alarms) { const d = calm.rooms[a.room]; d.su = d.su.map((_, i) => i >= 6 ? 40 : 0); d.h = d.h.map((h, i) => i >= 6 ? h - 0.2 : h); }
const w = S.simulate(plan, calm, { when: 'night' });
ok(w.summary.first_alarm === 30, 'alarm at 30 s');
ok(w.summary.result === 'out' && w.summary.worst_dose === 0, 'everyone out with no dose');
for (const p of w.people) {
  const wait = S.ASSUME.wait_s.night[p.room === calm.room ? 'fire_room' : 'elsewhere'];
  ok(p.starts === 30 + wait, 'starts after the waiting time');
  ok(p.out - p.starts > 5 && p.out - p.starts < 40, 'a walk out of a house takes seconds, not minutes: ' + (p.out - p.starts));
}
// routes: every room can reach outside, and an upstairs route uses the stair
const g = S.graph(plan);
for (const r of plan.rooms) { const legs = S.route(plan, g, { room: r.id, x: r.x + r.dx / 2, y: r.y + r.dy / 2 }); ok(legs && legs.length, r.name + ' has a way out'); if (r.storey !== plan.doors.find(d => d.exit).storey) ok(legs.some(e => e.stair), r.name + ' uses a stair'); }
// thick smoke slows people and hot smoke harms them
ok(S.view(0) === 30 && S.view(345) < 1.01 && S.view(34) > 9, 'visibility from soot');
ok(S.exposure({ h: 1, tu: 200, tl: 30, su: 500, sl: 0, cu: 3500, cl: 0 }).gas === 0.1, 'carbon monoxide dose rate');
ok(S.exposure({ h: 2.6, tu: 400, tl: 30, su: 500, sl: 0, cu: 3500, cl: 0 }).heat > 0, 'heat from a hot layer overhead');
// the published summary is what the model gives today
for (const r of index.runs) for (const when of ['night', 'day']) {
  const s = S.simulate(plan, J(r.id + '.json'), { when }).summary, p = summary.runs[r.id][when];
  ok(s.result === p.result && s.overcome === p.overcome && s.not_out === p.not_out, 'summary.json is out of date for ' + r.id + ' ' + when + ' (run tools/smoke/summarise.js)');
}
// shutting bedroom doors keeps the bedrooms clearer: compare smoke in each bedroom at 5 minutes, fire elsewhere
let better = 0, cases = 0;
for (const f of plan.rooms.filter(r => !r.sleeping)) {
  const a = J(f.id + '-open.json'), b = J(f.id + '-shut.json');
  for (const bed of plan.rooms.filter(r => r.sleeping)) { cases++; if (S.at(b, bed.id, 300).su <= S.at(a, bed.id, 300).su) better++; }
}
ok(better / cases > 0.9, 'shut doors keep bedrooms clearer in ' + better + ' of ' + cases + ' cases');
console.log(n + ' checks passed.');
