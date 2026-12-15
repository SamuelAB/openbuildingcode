/* Escape through smoke: walks each person in a building out through the rooms of a recorded smoke simulation.
   Works in the browser (window.OBCSmoke) and in Node (module.exports).

   plan: written by tools/smoke/ifc2plan.py from an IFC model (rooms, doors, open connections, stairs, alarms).
   run:  written by tools/smoke/run_cfast.py from a CFAST run (per room, every few seconds: height of the bottom
         of the smoke layer, temperature, soot and carbon monoxide above and below it).

   OBCSmoke.simulate(plan, run, { when: 'night' | 'day' }) -> { people, alarm, summary }
   Every number that is a choice is in OBCSmoke.ASSUME, with where it comes from. */
(function (root) {
  'use strict';

  const ASSUME = {
    head_m: 2.0,            // smoke counts as "on you" once its underside is below this (New Zealand C/VM2 measures at 2.0 m)
    walk_ms: 1.2,           // walking speed on the flat, m/s (C/VM2)
    stair_ms: 0.75,         // speed along the slope of a stair, m/s (our choice; published values run about 0.6 to 0.9)
    crawl_factor: 0.25,     // slowest speed in thick smoke, as a share of normal
    clear_view_m: 10,       // seeing this far or more does not slow anyone
    wait_s: {               // time between hearing the alarm and starting to move (C/VM2, people who know the building)
      night: { fire_room: 60, elsewhere: 300 },
      day: { fire_room: 30, elsewhere: 60 }
    },
    alarm_soot_mgm3: 26,    // soot at the ceiling that sets off a smoke alarm (optical density about 0.1 per metre)
    alarm_layer_m: 0.15,    // and the smoke under the ceiling must be this deep to reach the alarm
    alarm_floor_s: 30,      // no alarm is credited sooner than this
    dose_limit: 0.3,        // dose at which the most sensitive people are in trouble (C/VM2, ISO 13571)
    dose_overcome: 1.0,     // dose at which an average person can no longer move
    extinction_m2kg: 8700,  // how strongly soot blocks light (Mulholland and Croarkin 2000), as CFAST uses
    co_ppm_min: 35000,      // carbon monoxide dose: parts per million times minutes (ISO 13571)
    rise_floor_m: 0.3       // rooms are simulated floor to floor; the ceiling is taken this much lower when judging smoke at head height
  };

  // ---- reading the recorded run -------------------------------------------------
  function at(run, roomId, t) {
    const r = run.rooms[roomId]; if (!r) return null;
    const n = run.time.length, step = run.step || (run.time[1] - run.time[0]);
    const f = Math.max(0, Math.min(n - 1, t / step)), i = Math.min(n - 2, Math.floor(f)), k = f - i;
    const v = key => r[key][i] + (r[key][i + 1] - r[key][i]) * k;
    return { h: v('h'), tu: v('tu'), tl: v('tl'), su: v('su'), sl: v('sl'), cu: v('cu'), cl: v('cl') };
  }
  // how far you can see through smoke of this soot density (mg/m3), in metres: 3 / extinction coefficient
  function view(soot) { const k = ASSUME.extinction_m2kg * soot * 1e-6; return k > 0.001 ? Math.min(30, 3 / k) : 30; }
  // what a standing person in this room is breathing and feeling
  function exposure(s) {
    const inSmoke = s.h - ASSUME.rise_floor_m < ASSUME.head_m;
    const T = inSmoke ? s.tu : s.tl, co = inSmoke ? s.cu : s.cl, soot = inSmoke ? s.su : s.sl;
    let heat = T > 40 ? Math.pow(T, 3.4) / 5e7 : 0;                 // hot air on skin, share of the limit per minute (ISO 13571)
    if (!inSmoke) {                                                  // heat radiating down from the hot layer above
      const q = 5.67e-11 * Math.pow(s.tu + 273, 4);
      if (q > 2.5) heat += Math.pow(q, 1.56) / 6.9;
    }
    return { inSmoke, T, co, soot, view: view(soot), gas: co / ASSUME.co_ppm_min, heat };
  }

  // ---- when the alarms sound ----------------------------------------------------
  function alarmTimes(plan, run) {
    const out = {};
    for (const a of plan.alarms || []) {
      const room = plan.rooms.find(r => r.id === a.room), r = run.rooms[a.room];
      let t = null;
      if (room && r) {
        const H = plan.storeys[room.storey].height;
        for (let i = 0; i < run.time.length; i++) {
          if (r.su[i] >= ASSUME.alarm_soot_mgm3 && H - r.h[i] >= ASSUME.alarm_layer_m) { t = Math.max(run.time[i], ASSUME.alarm_floor_s); break; }
        }
      }
      out[a.id] = t;
    }
    return out;
  }

  // ---- the routes ---------------------------------------------------------------
  function graph(plan) {
    const nodes = [], edges = [];
    const room = id => plan.rooms.find(r => r.id === id);
    const add = n => { n.i = nodes.length; n.out = []; nodes.push(n); return n; };
    const link = (a, b, rooms, stair) => {
      const flat = Math.hypot(a.x - b.x, a.y - b.y);
      const rise = stair ? Math.abs(plan.storeys[a.storey].elev - plan.storeys[b.storey].elev) : 0;
      const len = Math.hypot(flat, rise), e = { a: a.i, b: b.i, len, rooms, stair: !!stair };
      a.out.push(e); b.out.push({ a: b.i, b: a.i, len, rooms, stair: !!stair }); edges.push(e);
    };
    const inRoom = {};
    const put = (rid, n) => { if (rid) (inRoom[rid] || (inRoom[rid] = [])).push(n); };
    for (const d of plan.doors) {
      const n = add({ kind: 'door', id: d.id, x: d.x, y: d.y, storey: d.storey });
      put(d.a, n); put(d.b, n);
      if (d.exit && !(d.a && d.b)) {
        const r = room(d.a || d.b), cx = r.x + r.dx / 2, cy = r.y + r.dy / 2;
        const o = d.along === 'x' ? { x: d.x, y: d.y + (d.y < cy ? -1.5 : 1.5) } : { x: d.x + (d.x < cx ? -1.5 : 1.5), y: d.y };
        const out = add({ kind: 'outside', id: d.id + '-out', x: o.x, y: o.y, storey: d.storey, outside: true });
        link(n, out, [], false);
      }
    }
    for (const o of plan.openings || []) { const n = add({ kind: 'opening', id: o.id, x: o.x, y: o.y, storey: o.storey }); put(o.a, n); put(o.b, n); }
    for (const s of plan.stairs || []) {
      const mid = s.along === 'x' ? s.y + s.dy / 2 : s.x + s.dx / 2;
      const lo = s.up > 0 ? (s.along === 'x' ? s.x : s.y) : (s.along === 'x' ? s.x + s.dx : s.y + s.dy);
      const hi = s.up > 0 ? (s.along === 'x' ? s.x + s.dx : s.y + s.dy) : (s.along === 'x' ? s.x : s.y);
      const P = v => s.along === 'x' ? { x: v, y: mid } : { x: mid, y: v };
      const a = add(Object.assign({ kind: 'stair', id: s.id + '-low', storey: s.from }, P(lo)));
      const b = add(Object.assign({ kind: 'stair', id: s.id + '-high', storey: s.to }, P(hi)));
      put(s.low_room, a); put(s.high_room, b);
      link(a, b, [s.low_room, s.high_room].filter(Boolean), true);
    }
    for (const rid of Object.keys(inRoom)) {
      const ns = inRoom[rid];
      for (let i = 0; i < ns.length; i++) for (let j = i + 1; j < ns.length; j++) link(ns[i], ns[j], [rid], false);
    }
    return { nodes, edges, inRoom };
  }
  // shortest walking time from a point in a room to outside; returns the legs in order
  function route(plan, g, start) {
    const N = g.nodes.length, time = new Array(N + 1).fill(Infinity), prev = new Array(N + 1).fill(null), done = new Array(N + 1).fill(false);
    const cost = e => e.len / (e.stair ? ASSUME.stair_ms : ASSUME.walk_ms);
    const first = (g.inRoom[start.room] || []).map(n => ({ a: N, b: n.i, len: Math.hypot(n.x - start.x, n.y - start.y), rooms: [start.room], stair: false }));
    time[N] = 0;
    for (;;) {
      let u = -1;
      for (let i = 0; i <= N; i++) if (!done[i] && time[i] < Infinity && (u < 0 || time[i] < time[u])) u = i;
      if (u < 0) return null;
      if (u < N && g.nodes[u].outside) {
        const legs = []; for (let k = u; prev[k]; k = prev[k].a) legs.unshift(prev[k]);
        return legs;
      }
      done[u] = true;
      for (const e of (u === N ? first : g.nodes[u].out)) {
        const t = time[u] + cost(e);
        if (t < time[e.b]) { time[e.b] = t; prev[e.b] = e; }
      }
    }
  }

  // ---- who is where -------------------------------------------------------------
  function occupants(plan, when) {
    const people = [];
    const total = plan.rooms.reduce((n, r) => n + (r.people || 0), 0);
    if (when === 'day') {
      // awake: the same number of people, in the kitchen and living rooms above ground
      const order = ['KITCHEN', 'LIVING', 'DINING'];
      let rooms = plan.rooms.filter(r => order.includes(r.use) && plan.storeys[r.storey].elev >= -0.5)
        .sort((a, b) => order.indexOf(a.use) - order.indexOf(b.use));
      if (!rooms.length) rooms = plan.rooms.filter(r => r.people);
      for (let i = 0; i < total; i++) people.push({ room: rooms[i % rooms.length].id });
    } else {
      for (const r of plan.rooms) for (let i = 0; i < (r.people || 0); i++) people.push({ room: r.id });
    }
    const count = {};
    return people.map((p, i) => {
      const r = plan.rooms.find(x => x.id === p.room), k = count[r.id] = (count[r.id] || 0) + 1;
      const off = [[0, 0], [0.9, 0.3], [-0.9, -0.3], [0.4, -0.8], [-0.4, 0.8]][(k - 1) % 5];
      return { id: 'P' + (i + 1), room: r.id, room_name: r.name, storey: r.storey, x: r.x + r.dx / 2 + off[0] * Math.min(1, r.dx / 4), y: r.y + r.dy / 2 + Math.min(0.75, r.dy / 4) + off[1] * 0.4, asleep: when !== 'day' };
    });
  }

  // ---- the walk -----------------------------------------------------------------
  function simulate(plan, run, opts) {
    const when = (opts && opts.when) === 'day' ? 'day' : 'night';
    const g = graph(plan), alarms = alarmTimes(plan, run), end = run.time[run.time.length - 1];
    const sounding = Object.entries(alarms).filter(e => e[1] != null).sort((a, b) => a[1] - b[1]);
    const linked = (plan.alarms || []).length > 0 && plan.alarms.every(a => a.interconnected);
    const elev = k => plan.storeys[k].elev;
    const people = occupants(plan, when).map(p => {
      // hears the first alarm if they are wired together; otherwise the first one on the same storey
      let heard = null;
      if (linked) heard = sounding.length ? sounding[0][1] : null;
      else { const s = sounding.find(e => plan.alarms.find(a => a.id === e[0]).storey === p.storey); heard = s ? s[1] : null; }
      // with no alarm, a person notices when smoke comes down to head height in their own room
      let noticed = null;
      const r = run.rooms[p.room];
      if (r) for (let i = 0; i < run.time.length; i++) if (r.h[i] - ASSUME.rise_floor_m < ASSUME.head_m && r.su[i] > 5) { noticed = run.time[i]; break; }
      const cue = heard == null ? noticed : (noticed == null || when !== 'day' ? heard : Math.min(heard, noticed));
      const wait = ASSUME.wait_s[when][p.room === run.room ? 'fire_room' : 'elsewhere'];
      const legs = route(plan, g, p);
      return Object.assign(p, {
        alerted: cue, alerted_by: cue == null ? null : (cue === heard ? 'alarm' : 'smoke'), wait, starts: cue == null ? null : cue + wait,
        legs, gas: 0, heat: 0, worst_view: 30, out: null, overcome: null, track: [], leg: 0, done: 0, cur: { x: p.x, y: p.y, z: elev(p.storey), room: p.room }
      });
    });
    const dt = 1;
    for (let t = 0; t <= end; t += dt) {
      for (const p of people) {
        if (p.out != null) continue;
        let rooms = [p.cur.room];
        if (p.overcome == null && p.starts != null && t >= p.starts && p.legs) {
          // move along the route for one second, slower in smoke
          let left = dt;
          while (left > 1e-6 && p.leg < p.legs.length) {
            const e = p.legs[p.leg];
            rooms = e.rooms.length ? e.rooms : rooms;
            let slow = 1;
            for (const rid of rooms) { const s = at(run, rid, t); if (s) { const x = exposure(s); slow = Math.min(slow, Math.max(ASSUME.crawl_factor, x.view / ASSUME.clear_view_m)); } }
            const v = (e.stair ? ASSUME.stair_ms : ASSUME.walk_ms) * slow, need = (e.len - p.done) / v;
            if (need <= left) { left -= need; p.leg++; p.done = 0; } else { p.done += v * left; left = 0; }
          }
          const N = g.nodes.length;
          if (p.leg >= p.legs.length) {
            const last = g.nodes[p.legs[p.legs.length - 1].b];
            p.out = t + dt - left; p.cur = { x: last.x, y: last.y, z: elev(last.storey), room: null };
          } else {
            const e = p.legs[p.leg], A = e.a === N ? { x: p.x, y: p.y, storey: p.storey } : g.nodes[e.a], B = g.nodes[e.b], k = p.done / e.len;
            p.cur = { x: A.x + (B.x - A.x) * k, y: A.y + (B.y - A.y) * k, z: elev(A.storey) + (elev(B.storey) - elev(A.storey)) * k, room: e.rooms[e.rooms.length - 1] || p.cur.room, stair: e.stair };
            rooms = e.rooms.length ? e.rooms : rooms;
          }
        }
        if (p.out == null) {
          // dose for this second: the worse of the rooms the person is passing between
          let gas = 0, heat = 0, v = 30;
          for (const rid of rooms) { const s = at(run, rid, t); if (!s) continue; const x = exposure(s); gas = Math.max(gas, x.gas); heat = Math.max(heat, x.heat); v = Math.min(v, x.view); }
          p.gas += gas * dt / 60; p.heat += heat * dt / 60; p.worst_view = Math.min(p.worst_view, v);
          if (p.overcome == null && Math.max(p.gas, p.heat) >= ASSUME.dose_overcome) p.overcome = t;
        }
        p.track.push([+p.cur.x.toFixed(2), +p.cur.y.toFixed(2), +p.cur.z.toFixed(2), +p.gas.toFixed(3), +p.heat.toFixed(3)]);
      }
    }
    for (const p of people) { p.dose = Math.max(p.gas, p.heat); delete p.legs; delete p.leg; delete p.done; delete p.cur; }
    const outs = people.filter(p => p.out != null);
    const summary = {
      when, people: people.length,
      first_alarm: sounding.length ? sounding[0][1] : null,
      out: outs.length, last_out: outs.length === people.length && people.length ? Math.max.apply(null, outs.map(p => p.out)) : null,
      not_out: people.length - outs.length,
      overcome: people.filter(p => p.overcome != null).length,
      over_limit: people.filter(p => p.dose >= ASSUME.dose_limit).length,
      worst_dose: people.length ? Math.max.apply(null, people.map(p => p.dose)) : 0,
      worst_view: people.length ? Math.min.apply(null, people.map(p => p.worst_view)) : 30
    };
    // one plain result per fire: 'harm' if anyone is overcome, left inside or over the dose limit
    summary.result = !people.length ? 'nobody' : (summary.not_out || summary.overcome || summary.over_limit) ? 'harm' : 'out';
    return { people, alarms, summary, end };
  }

  const api = { ASSUME, at, view, exposure, alarmTimes, graph, route, occupants, simulate };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.OBCSmoke = api;
})(typeof window !== 'undefined' ? window : globalThis);
