/* Travel distance to the way out, on the walk-through's map of a real building model (assets/walk3d.js).
   Works in the browser (window.BCTravel), in Node (require) and in .NET through Jint.

   travel(res, opts) -> result      res = BCWalk3D.run(model)
     opts = { use: 'dwelling' | 'business' | 'other', sprinklered: bool, stairsAreExits: bool }
   For every place a person can stand, the walking distance along the floor to the nearest exit: a door to the
   outside (or, with stairsAreExits, the top or bottom of a stair that is an enclosed exit stair). Then, per floor:
     - Sentence 9.9.8.2.(1): from any point of a floor area to the nearest exit, at most 30 m, 40 m for business and
       personal services, 45 m where the floor area is sprinklered (houses are not floor areas in this sense:
       dwelling units are governed by Subsection 9.9.9.).
     - Sentence 9.9.9.1.(1): in a dwelling unit of more than 1 storey, no one should have to go up or down more than
       1 storey to reach a level with an exit door no more than 1.5 m above the ground, unless the level has an
       openable window of 1 m x 0.55 m with its sill no more than 1 m above the floor and 7 m above the ground
       (Sentence (2)), or a balcony (Sentence (3)).
   Travel distance follows the path a person walks (Article 9.9.8.1.); on stairs it counts the walking line plus the rise. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BCTravel = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const VERSION = '1.0.0';
  const LIMITS = { business: 40, sprinklered: 45, other: 30 }; // m, Sentence 9.9.8.2.(1)
  const limitFor = o => o.sprinklered ? LIMITS.sprinklered : o.use === 'business' ? LIMITS.business : LIMITS.other;

  function travel(res, opts = {}, W3 = (typeof BCWalk3D !== 'undefined' ? BCWalk3D : null)) {
    const G = res.G, N = G.N, use = opts.use || 'dwelling';
    const isGround = i => G.kind(i) === 'ground';
    let dist = res.walk.dist, prev = res.walk.prev, exitStairs = 0;
    if (opts.stairsAreExits) {
      if (!W3 || !W3.dijkstra) throw new Error('The walk-through engine (assets/walk3d.js) is needed to treat stairs as exits.');
      // an exit stair: entering it is reaching the exit, so its first step counts as the exit
      const starts = res.starts.slice();
      for (let i = 0; i < N; i++) if (G.kind(i) === 'stair') { starts.push(i); exitStairs++; }
      const D = W3.dijkstra(G, starts, (i, j, k) => W3.walkEdge(G, i, j, k));
      dist = D.dist; prev = D.prev;
    }
    // floors: each place belongs to the drawn level nearest its height
    const L = res.levels.map((l, k) => ({ index: k, name: l.name, z: l.z, max: 0, at: -1, places: 0, unreached: 0, rooms: new Map() }));
    const levelOf = new Int32Array(N).fill(-1);
    for (let i = 0; i < N; i++) {
      if (isGround(i) || G.kind(i) === 'stair' || G.kind(i) === 'ramp') continue;
      let b = -1, bd = 1200; for (const l of L) { const d = Math.abs(G.z[i] - l.z); if (d < bd) { bd = d; b = l.index; } }
      if (b < 0) continue; levelOf[i] = b; const l = L[b]; l.places++;
      const r = res.roomOf[i];
      if (r >= 0 && res.rooms.find(x => x.id === r && x.outside)) { l.places--; levelOf[i] = -1; continue; }
      if (!isFinite(dist[i])) { l.unreached++; continue; }
      if (dist[i] > l.max) { l.max = dist[i]; l.at = i; }
      if (r >= 0) { const m = l.rooms.get(r) || { max: 0, at: -1 }; if (dist[i] > m.max) { m.max = dist[i]; m.at = i; } l.rooms.set(r, m); }
    }
    // which levels have a door to the outside no more than 1.5 m above the ground next to it
    const exitLevel = new Set();
    for (const s of res.starts) {
      for (let k = 0; k < 8; k++) { const j = G.nb[s * 8 + k]; if (j < 0 || isGround(j)) continue; if (G.z[j] - G.z[s] <= 1500 + 1) { let b = -1, bd = 1200; for (const l of L) { const d = Math.abs(G.z[j] - l.z); if (d < bd) { bd = d; b = l.index; } } if (b >= 0) exitLevel.add(b); } }
    }
    // storeys: landings and split levels less than 1.8 m above the last storey belong to it
    const order = L.map(l => l.index).sort((a, b) => L[a].z - L[b].z), storey = new Int32Array(L.length); let st = 0, sz = order.length ? L[order[0]].z : 0;
    for (const k of order) { if (L[k].z - sz >= 1800) { st++; sz = L[k].z; } storey[k] = st; }
    const findings = [], lim = limitFor(opts);
    const levels = L.filter(l => l.places > 0).map(l => {
      const rooms = [...l.rooms].map(([id, m]) => { const r = res.rooms.find(x => x.id === id) || {}; return { id, name: r.name || 'a room', max: m.max / 1000, at: m.at }; }).sort((a, b) => b.max - a.max);
      const storeysToExit = exitLevel.size ? Math.min(...[...exitLevel].map(e => Math.abs(storey[e] - storey[l.index]))) : null;
      const out = { name: l.name, z: l.z, max: l.max / 1000, at: l.at, worst_room: rooms[0] ? rooms[0].name : null, rooms, unreached: l.unreached, exit_level: exitLevel.has(l.index), storeys_to_exit: storeysToExit };
      if (use !== 'dwelling') {
        out.limit = lim;
        out.ok = l.max / 1000 <= lim + 1e-9;
        findings.push(out.ok
          ? { status: 'pass', rule: '9.9.8.2.(1)', level: l.name, text: `${l.name}: the farthest point is ${(l.max / 1000).toFixed(1)} m from an exit, within ${lim} m.` }
          : { status: 'fail', rule: '9.9.8.2.(1)', level: l.name, text: `${l.name}: from ${rooms[0] ? rooms[0].name : 'the farthest point'} it is ${(l.max / 1000).toFixed(1)} m to the nearest exit; the limit is ${lim} m.` });
      } else if (storeysToExit != null && storeysToExit > 1) {
        findings.push({ status: 'requirement', rule: '9.9.9.1.(2) and (3)', level: l.name, text: `${l.name} is ${storeysToExit} storeys from a level with a door to the outside. Unless the home is not above or below another suite and this level has an openable window at least 1 m high and 0.55 m wide with its sill no more than 1 m above the floor and 7 m above the ground, or a balcony, it needs its own exit.` });
      } else if (storeysToExit != null) {
        findings.push({ status: 'pass', rule: '9.9.9.1.(1)', level: l.name, text: `${l.name}: ${storeysToExit === 0 ? 'has a door to the outside' : 'is one storey from a door to the outside'}.` });
      }
      if (l.unreached) findings.push({ status: 'warn', rule: '9.9.8.1.', level: l.name, text: `${l.name}: ${Math.round(l.unreached * G.C * G.C / 1e6)} m² of floor has no walking route to an exit in the model (a missing door, or a stair the walkers could not climb).` });
      return out;
    });
    if (!exitLevel.size) findings.push({ status: 'warn', rule: '9.9.9.1.', text: 'No door to the outside was found, so the number of storeys to an exit could not be counted.' });
    return { version: VERSION, use, sprinklered: !!opts.sprinklered, stairs_are_exits: !!opts.stairsAreExits, exit_stair_places: exitStairs, limit: use === 'dwelling' ? null : lim, levels, findings, dist, prev };
  }

  return { VERSION, LIMITS, limitFor, travel };
});
