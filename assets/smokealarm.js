/* When do the smoke alarms sound? A growing fire in each room of a real building model, on the walk-through's map
   (assets/walk3d.js). Works in the browser (window.BCSmokeAlarm), in Node (require) and in .NET through Jint.

   Method (published, checked in tools/test_smokealarm.js):
   - The fire grows as Q = alpha t² (the "t-squared" fires of NFPA 72: slow, medium, fast, ultra-fast reach 1 055 kW
     at 600, 300, 150 and 75 s).
   - The hot gas spreading under the ceiling (the ceiling jet) is given by Heskestad and Delichatsios' correlations for
     t-squared fires in the form Beyler fitted and NIST used in DETACT-T2 (Evans and Stroup, NBSIR 85-3167, 1985, eq. 2):
       t2* = t / (A^-1/5 alpha^-1/5 H^4/5),  dT2* = dT / (A^2/5 (Too/g) alpha^2/5 H^-3/5),  U2* = U / (A alpha H)^1/5
       dT2* = ((t2* - 0.954 (1 + r/H)) / (0.188 + 0.313 r/H))^4/3,  U2* = 0.59 (r/H)^-0.63 dT2*^1/2,  A = g / (cp Too rhoo)
   - A heat detector heats as dTd/dt = U^1/2 / RTI (T - Td). A smoke alarm is treated, as in the same NIST report (section 4),
     as a heat detector with no lag that sounds when the gas under the ceiling is 13 °C warmer than the room: the rise
     that goes with the smoke density at which an ionization alarm sounds in a wood fire (Heskestad and Delichatsios).
   - Alarms in other rooms: the ceiling jet is followed along the route through open doors (r = route length). Door heads
     hold smoke back until the fire room fills down to them, so for those alarms the time is an early estimate; the smoke
     simulation being built (CFAST) gives the firm number.
   Code rules checked from the model (NBC 2020): 9.10.19.3.(1)(a) an alarm on every storey, (b)(i) in every bedroom,
   (b)(ii) between the bedrooms and the rest of the storey, in the hallway where there is one; 9.10.19.5. interconnection. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BCSmokeAlarm = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const VERSION = '1.0.0';
  const G0 = 9.8, CP = 1.0035, RHO = 1.1768; // the constants of DETACT-T2's listing (SI branch)
  const GROWTH = { slow: 0.00293, medium: 0.01172, fast: 0.0469, ultrafast: 0.1876 }; // kW/s²: 1 055 kW at 600/300/150/75 s
  const SMOKE_RISE = 13; // °C, Evans and Stroup 1985, section 4

  function scales(alpha, H, Tinf) {
    const A = G0 / (CP * Tinf * RHO);
    return { A, t: Math.pow(A, -0.2) * Math.pow(alpha, -0.2) * Math.pow(H, 0.8), T: Math.pow(A, 0.4) * (Tinf / G0) * Math.pow(alpha, 0.4) * Math.pow(H, -0.6), U: Math.pow(A * alpha * H, 0.2) };
  }
  // gas temperature rise (°C) and speed (m/s) under the ceiling at time t (s), r m from the fire, ceiling H m above it
  function ceilingJet(t, r, H, alpha, o = {}) {
    const Tinf = (o.ambient == null ? 20 : o.ambient) + 273.15, S = scales(alpha, H, Tinf), rh = Math.max(r, 1e-6) / H;
    const arrive = (o.arrival || 1) * 0.954 * (1 + rh), ts = t / S.t;
    if (ts <= arrive) return { dT: 0, U: 0 };
    const d2 = Math.pow((ts - arrive) / (0.188 + 0.313 * rh), 4 / 3);
    return { dT: d2 * S.T, U: 0.59 * Math.pow(rh, -0.63) * Math.sqrt(d2) * S.U };
  }
  // time (s) at which a detector r m from the fire sounds. rise: °C above the room; rti: (m s)^1/2, 0 for no lag (smoke alarms)
  function activation(o) {
    const alpha = o.alpha, H = o.H, r = o.r, rise = o.rise == null ? SMOKE_RISE : o.rise, rti = o.rti || 0;
    const Tinf = (o.ambient == null ? 20 : o.ambient) + 273.15, S = scales(alpha, H, Tinf), rh = Math.max(r, 1e-6) / H;
    if (!rti) { // closed form: invert the temperature correlation
      const t = S.t * ((o.arrival || 1) * 0.954 * (1 + rh) + (0.188 + 0.313 * rh) * Math.pow(rise / S.T, 0.75));
      return { t, Q: alpha * t * t };
    }
    let Td = 0, t = 0; const dt = o.dt || 0.02, tmax = o.tmax || 3600;
    for (; t < tmax; t += dt) { const j = ceilingJet(t, r, H, alpha, o); Td += dt * Math.sqrt(j.U) / rti * (j.dT - Td); if (Td >= rise) return { t, Q: alpha * t * t }; }
    return { t: Infinity, Q: Infinity };
  }

  const BED = /bed|chambre|sleep|dortoir/i, HALL = /hall|corridor|couloir|passage|landing|palier/i;
  function median(a) { if (!a.length) return NaN; a = a.slice().sort((x, y) => x - y); return a[a.length >> 1]; }

  /* analyse(res, opts, W3)  res = BCWalk3D.run(model)
     opts = { growth: 'fast' | number (kW/s²), fuelHeight: m above the floor (0), ambient: °C (20), interconnected: true }
     -> { alarms, fires: [{ room, name, level, H, alarm, r, t, Q, same_room, estimate }], findings, version } */
  function analyse(res, opts = {}, W3 = (typeof BCWalk3D !== 'undefined' ? BCWalk3D : null)) {
    if (!W3 || !W3.dijkstra) throw new Error('The walk-through engine (assets/walk3d.js) is needed.');
    const G = res.G, alpha = typeof opts.growth === 'number' ? opts.growth : GROWTH[opts.growth || 'fast'];
    const fuel = (opts.fuelHeight || 0) * 1000, findings = [];
    const rooms = res.rooms.filter(r => !r.outside && r.area >= 2);
    const alarms = (res.alarms || []).filter(a => a.node >= 0);
    const roomCells = new Map(); for (let i = 0; i < G.N; i++) { const r = res.roomOf[i]; if (r >= 0) { let a = roomCells.get(r); if (!a) roomCells.set(r, a = []); a.push(i); } }
    const ceilingOf = id => { const h = median((roomCells.get(id) || []).map(i => G.head[i]).filter(isFinite)); return isFinite(h) && h > 1500 && h < 12000 ? h : null; };
    // one search outward from every alarm, never climbing (smoke from a fire rises to an alarm, never sinks to it):
    // near[i] = distance along the ceiling route from place i to the nearest alarm, from = which alarm
    const near = W3.dijkstra(G, alarms.map(a => a.node), (i, j, k) => W3.walkEdge(G, i, j, k) && G.z[j] <= G.z[i] + 30);
    const from = new Int32Array(G.N).fill(-1); alarms.forEach((a, n) => { from[a.node] = n; });
    { const order = Array.from({ length: G.N }, (_, i) => i).filter(i => isFinite(near.dist[i])).sort((x, y) => near.dist[x] - near.dist[y]);
      for (const i of order) if (from[i] < 0 && near.prev[i] >= 0) from[i] = from[near.prev[i]]; }
    const ceil = new Map(rooms.map(r => [r.id, ceilingOf(r.id)]));
    const Hof = i => { const h = ceil.get(res.roomOf[i]); return ((h || 2400) - fuel) / 1000; };
    const fires = rooms.map(room => {
      const cells = roomCells.get(room.id) || []; if (!cells.length) return null;
      const head = ceil.get(room.id), H = ((head || 2400) - fuel) / 1000;
      // the worst place in the room for a fire to start: the farthest from every alarm
      let at = -1, worst = -1; for (const i of cells) { const d = near.dist[i]; if (d > worst) { worst = d; at = i; } }
      const base = { room: room.id, name: room.name, level: room.level, bedroom: BED.test(room.name), H, ceiling_from_model: !!head, at };
      if (!isFinite(worst)) return Object.assign(base, { alarm: null, reached: !!room.walkReached });
      const al = alarms[from[at]] || {}, r = worst / 1000, act = activation({ alpha, H, r, ambient: opts.ambient });
      return Object.assign(base, { alarm: al.name || null, alarm_room: al.room, r, t: act.t, Q: act.Q, same_room: al.room === room.id, estimate: al.room !== room.id });
    }).filter(Boolean);

    // NBC 9.10.19.3.(1): where alarms must be
    const roomById = new Map(res.rooms.map(r => [r.id, r]));
    const levelsWith = new Set(rooms.map(r => r.level));
    if (!alarms.length) findings.push({ status: 'missing', rule: '9.10.19.1.', text: 'The model has no smoke alarms, so their timing cannot be checked. They are often on the electrical drawings only.' });
    else {
      for (const lv of levelsWith) {
        const here = alarms.filter(a => (roomById.get(a.room) || {}).level === lv);
        findings.push(here.length ? { status: 'pass', rule: '9.10.19.3.(1)(a)', level: lv, text: `${lv}: ${here.length} smoke alarm${here.length > 1 ? 's' : ''}.` }
          : { status: 'fail', rule: '9.10.19.3.(1)(a)', level: lv, text: `${lv}: no smoke alarm on this storey.` });
        const beds = rooms.filter(r => r.level === lv && BED.test(r.name));
        if (!beds.length) continue;
        for (const b of beds) if (!alarms.some(a => a.room === b.id)) findings.push({ status: 'fail', rule: '9.10.19.3.(1)(b)(i)', level: lv, text: `${b.name} (${lv}) is a bedroom with no smoke alarm in it.` });
        const halls = rooms.filter(r => r.level === lv && HALL.test(r.name));
        const outside = alarms.filter(a => { const r = roomById.get(a.room); return r && r.level === lv && !BED.test(r.name); });
        if (halls.length) findings.push(outside.some(a => halls.some(h => h.id === a.room))
          ? { status: 'pass', rule: '9.10.19.3.(1)(b)(ii)', level: lv, text: `${lv}: an alarm in the hallway outside the bedrooms.` }
          : { status: 'fail', rule: '9.10.19.3.(1)(b)(ii)', level: lv, text: `${lv}: the bedrooms open onto ${halls.map(h => h.name).join(', ')}, which has no smoke alarm.` });
        else findings.push(outside.length ? { status: 'person', rule: '9.10.19.3.(1)(b)(ii)', level: lv, text: `${lv}: an alarm outside the bedrooms; a person should confirm it lies between them and the rest of the storey.` }
          : { status: 'fail', rule: '9.10.19.3.(1)(b)(ii)', level: lv, text: `${lv}: no alarm between the bedrooms and the rest of the storey.` });
      }
      if (alarms.length > 1) findings.push(opts.interconnected === false
        ? { status: 'fail', rule: '9.10.19.5.(1)', text: 'More than one alarm and the model says they are not interconnected.' }
        : { status: 'assumed', rule: '9.10.19.5.(1)', text: 'The alarms are taken to be interconnected, so the first one to sense the fire sets them all off (OpenBEP OB_SmokeAlarm_Interconnected would confirm it).' });
    }
    const unheard = fires.filter(f => f.alarm == null);
    const closed = unheard.filter(f => !f.reached), open = unheard.filter(f => f.reached);
    if (alarms.length && open.length) findings.push({ status: 'fail', rule: '9.10.19.3.', text: `Smoke from a fire in ${open.map(f => f.name).join(', ')} has no route under the ceilings to any alarm on its storey or above. Either the model is missing an inside door, or ${open.length > 1 ? 'these rooms need' : 'this room needs'} an alarm.` });
    if (alarms.length && closed.length) findings.push({ status: 'missing', rule: '9.10.19.3.', text: `${closed.map(f => f.name).join(', ')}: the model has no door into ${closed.length > 1 ? 'these rooms' : 'this room'}, so the smoke's route out cannot be followed.` });
    return { version: VERSION, alpha, growth: typeof opts.growth === 'number' ? 'custom' : (opts.growth || 'fast'), alarms, fires, findings, near, from, Hof };
  }

  // if a fire starts at place i, when does the first alarm sound (s)? (for the map)
  function timeAt(an, i, o = {}) {
    const d = an.near.dist[i]; if (!isFinite(d)) return Infinity;
    return activation({ alpha: an.alpha, H: an.Hof(i), r: d / 1000, ambient: o.ambient }).t;
  }

  return { VERSION, GROWTH, SMOKE_RISE, ceilingJet, activation, analyse, timeAt };
});
