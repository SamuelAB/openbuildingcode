// Checks the walk-through engine on the sample clinic: each deliberate problem must be found.
const W = require('../assets/walk.js'), plan = require('../data/examples/walk-clinic.json');
const r = W.run(plan), room = n => r.rooms.find(x => x.name === n);
const ok = (c, m) => { if (!c) { console.error('FAIL', m); process.exitCode = 1; } else console.log('ok  ', m); };
ok(room('Lobby').reached && room('Corridor').reached, 'wheelchair gets in by the ramp');
ok(!room('Exam room 2').reached && /760 mm/.test(room('Exam room 2').blocker.text), '760 mm door stops the wheelchair');
ok(!room('Office').reached && /threshold/.test(room('Office').blocker.text), '25 mm threshold stops the wheelchair');
ok(!room('Reading platform').reached && room('Reading platform').blocker.kind === 'stair', 'platform reached only by steps');
ok(room('Washroom').reached && !room('Washroom').turn, 'washroom too narrow to turn around');
ok(room('Storage').turn, 'storage has turning space');
ok(r.hazards.filter(h => h.kind === 'fall').length === 2, 'two unguarded platform edges, guarded side not flagged');
ok(r.hazards.some(h => h.kind === 'slip' && /Washroom/.test(h.what)), 'slippery washroom');
ok(r.hazards.some(h => h.kind === 'trip' && /50 mm/.test(h.what)), 'single 50 mm step');
ok(r.items.filter(i => !i.ok).map(i => i.name).join() === 'light switch, Exam room 1,paper towel dispenser, washroom', 'two items out of reach');
ok(room('Lobby').wheel > room('Lobby').walk, 'ramp is a detour');
