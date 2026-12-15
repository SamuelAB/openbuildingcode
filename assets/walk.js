/* Walk-through simulation: agents walk every route in a floor plan to find where a wheelchair user cannot go,
   how far they must detour, where they cannot turn or reach, and where walkers meet trip, slip and fall hazards.
   Works in the browser (window.BCWalk) and in Node (require).

   Plan format (millimetres; see data/examples/walk-clinic.json):
   { name, entrance:[x,y],
     rooms:  [{ name, pts:[[x,y],...], elev, slip:true|false, outside:true|false, ramp:{axis:'x'|'y', from, to, elev0, elev1} }],
     walls:  [[x1,y1,x2,y2,thickness]],
     doors:  [{ name, at:[x,y], along:'x'|'y', width, threshold }],    // width = clear width; along = direction of the wall
     guards: [[x1,y1,x2,y2,height]],
     items:  [{ kind:'control'|'dispenser'|'counter', name, at:[x,y], height }] }
   Model data maps to OpenBEP parameters: door Width, OB_NonSlipSurface (slip), Railing Height (guards).

   The agents:
   - Walker: can step up or down any change in level up to 200 mm per step (a stair step), cannot pass walls.
   - Wheelchair: needs a clear width of 800 mm (a manual wheelchair is about 700 mm wide, plus hands on the wheels;
     our assumption), cannot cross a change in level over 13 mm except on a ramp no steeper than 1 in 12
     (Clauses 3.8.3.2.(3)(e), (f) and 3.8.3.5.(1)(b) of the National Building Code 2020).
   The code's own numbers are reported beside what the agent could physically do. */
(function (root) {
  const VERSION = '1.0.0';
  const CELL = 50;                       // grid size, mm
  const WC_CLEAR = 800, TURN = 1700;     // wheelchair clear width (our assumption), turning circle 1 700 mm (3.8.3.2.(6)(a))
  const CODE = { path: 1000, door: 850, threshold: 13, ramp: 1 / 12, reachLo: 400, reachHi: 1200, guardDrop: 600, step: 200 };

  function inPoly(x, y, p) {
    let c = false;
    for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
      const [xi, yi] = p[i], [xj, yj] = p[j];
      if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c;
    }
    return c;
  }
  function segDist(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1, dy = y2 - y1, L = dx * dx + dy * dy;
    let t = L ? ((px - x1) * dx + (py - y1) * dy) / L : 0; t = Math.max(0, Math.min(1, t));
    return Math.hypot(px - x1 - t * dx, py - y1 - t * dy);
  }

  // ---------- 1. rasterize the plan ----------
  function grid(plan) {
    const xs = [], ys = [];
    plan.rooms.forEach(r => r.pts.forEach(([x, y]) => { xs.push(x); ys.push(y); }));
    const x0 = Math.min(...xs) - CELL, y0 = Math.min(...ys) - CELL;
    const W = Math.ceil((Math.max(...xs) - x0) / CELL) + 2, H = Math.ceil((Math.max(...ys) - y0) / CELL) + 2;
    const N = W * H, room = new Int16Array(N).fill(-1), elev = new Float32Array(N), wall = new Uint8Array(N), door = new Int16Array(N).fill(-1);
    const cx = i => x0 + (i % W + .5) * CELL, cy = i => y0 + (Math.floor(i / W) + .5) * CELL;
    for (let i = 0; i < N; i++) {
      const x = cx(i), y = cy(i);
      for (let r = plan.rooms.length - 1; r >= 0; r--) {
        const R = plan.rooms[r];
        if (!inPoly(x, y, R.pts)) continue;
        room[i] = r; elev[i] = R.elev || 0;
        if (R.ramp) { const a = R.ramp.axis === 'x' ? x : y, t = Math.max(0, Math.min(1, (a - R.ramp.from) / (R.ramp.to - R.ramp.from))); elev[i] = R.ramp.elev0 + t * (R.ramp.elev1 - R.ramp.elev0); }
        break;
      }
    }
    (plan.walls || []).forEach(([x1, y1, x2, y2, t]) => {
      const i0 = Math.max(0, Math.floor((Math.min(x1, x2) - t - x0) / CELL)), i1 = Math.min(W - 1, Math.ceil((Math.max(x1, x2) + t - x0) / CELL));
      const j0 = Math.max(0, Math.floor((Math.min(y1, y2) - t - y0) / CELL)), j1 = Math.min(H - 1, Math.ceil((Math.max(y1, y2) + t - y0) / CELL));
      for (let j = j0; j <= j1; j++) for (let k = i0; k <= i1; k++) { const i = j * W + k; if (segDist(cx(i), cy(i), x1, y1, x2, y2) <= t / 2) wall[i] = 1; }
    });
    // doors cut through walls: an opening of the clear width, across the wall
    (plan.doors || []).forEach((d, di) => {
      const [x, y] = d.at, hw = d.width / 2, depth = 400;
      for (let i = 0; i < N; i++) {
        const dx = cx(i) - x, dy = cy(i) - y, a = d.along === 'x' ? dx : dy, b = d.along === 'x' ? dy : dx;
        if (Math.abs(a) <= hw && Math.abs(b) <= depth / 2) { if (wall[i]) { wall[i] = 0; door[i] = di; } else if (Math.abs(b) <= 120) door[i] = di; }
      }
    });
    // a door cell sits between two rooms: give it the lower floor, the threshold is counted when crossing it
    for (let i = 0; i < N; i++) if (door[i] >= 0 && room[i] < 0) room[i] = -2;
    const free = new Uint8Array(N);
    for (let i = 0; i < N; i++) free[i] = (room[i] !== -1) && !wall[i] ? 1 : 0;
    return { W, H, N, x0, y0, room, elev, wall, door, free, cx, cy };
  }
  function nb4(i, W, H) { const x = i % W, y = (i / W) | 0, o = []; if (x > 0) o.push(i - 1); if (x < W - 1) o.push(i + 1); if (y > 0) o.push(i - W); if (y < H - 1) o.push(i + W); return o; }
  const DIRS = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2]];

  // distance (mm) from each free cell to the nearest blocked cell, by a two-pass chamfer transform
  function clearance(G, blocked) {
    const { W, H, N } = G, d = new Float32Array(N);
    for (let i = 0; i < N; i++) d[i] = blocked(i) ? 0 : 1e9;
    const pass = (fw) => {
      for (let jj = 0; jj < H; jj++) { const j = fw ? jj : H - 1 - jj;
        for (let kk = 0; kk < W; kk++) { const k = fw ? kk : W - 1 - kk, i = j * W + k; if (!d[i]) continue;
          for (const [dx, dy, c] of fw ? [[-1, 0, 1], [0, -1, 1], [-1, -1, 1.41], [1, -1, 1.41]] : [[1, 0, 1], [0, 1, 1], [1, 1, 1.41], [-1, 1, 1.41]]) {
            const x = k + dx, y = j + dy; if (x < 0 || y < 0 || x >= W || y >= H) { d[i] = Math.min(d[i], c * CELL / 2); continue; }
            d[i] = Math.min(d[i], d[y * W + x] + c * CELL);
          } } }
    };
    pass(true); pass(false);
    return d;
  }

  // ---------- 2. who can move where ----------
  // walker: any free cell, steps up to 200 mm; wheelchair: centre must have WC_CLEAR/2 clearance, level changes <= 13 mm
  // between neighbours unless both cells are on a ramp no steeper than 1 in 12, thresholds <= 13 mm
  function agents(plan, G) {
    const rampOk = r => { const R = plan.rooms[r]; if (!R || !R.ramp) return false; return Math.abs(R.ramp.elev1 - R.ramp.elev0) / Math.abs(R.ramp.to - R.ramp.from) <= CODE.ramp + 1e-9; };
    const wcBlocked = i => !G.free[i];
    // a change in level over 13 mm is an edge a wheelchair cannot cross; mark cells on the high side as blocked-adjacent
    const clr = clearance(G, wcBlocked);
    const walkStep = (a, b) => G.free[b] && Math.abs(G.elev[a] - G.elev[b]) <= CODE.step + 1;
    const thr = i => G.door[i] >= 0 ? (plan.doors[G.door[i]].threshold || 0) : 0;
    const wcStep = (a, b) => {
      if (!G.free[b] || clr[b] - CELL / 2 < WC_CLEAR / 2 - 1) return false;
      const dz = Math.abs(G.elev[a] - G.elev[b]);
      if (G.room[a] >= 0 && G.room[a] === G.room[b] && plan.rooms[G.room[a]].ramp) return rampOk(G.room[a]);
      if (dz > CODE.threshold && !(rampOk(G.room[a]) && dz < 30) && !(rampOk(G.room[b]) && dz < 30)) return false;
      if (thr(b) > CODE.threshold && G.door[a] !== G.door[b]) return false;
      return true;
    };
    return { walkStep, wcStep, clr };
  }

  function dijkstra(G, starts, step) {
    const { W, H, N } = G, dist = new Float64Array(N).fill(Infinity), prev = new Int32Array(N).fill(-1);
    const heap = []; const push = (d, i) => { heap.push([d, i]); let k = heap.length - 1; while (k) { const p = (k - 1) >> 1; if (heap[p][0] <= heap[k][0]) break; [heap[p], heap[k]] = [heap[k], heap[p]]; k = p; } };
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let k = 0; for (;;) { const l = 2 * k + 1, r = l + 1; let m = k; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === k) break; [heap[m], heap[k]] = [heap[k], heap[m]]; k = m; } } return top; };
    for (const s of starts) { dist[s] = 0; push(0, s); }
    while (heap.length) {
      const [d, i] = pop(); if (d > dist[i]) continue;
      const x = i % W, y = (i / W) | 0;
      for (const [dx, dy, c] of DIRS) {
        const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const j = ny * W + nx; if (!step(i, j)) continue;
        if (dx && dy && (!step(i, y * W + nx) || !step(i, ny * W + x))) continue; // no corner cutting
        const nd = d + c * CELL; if (nd < dist[j]) { dist[j] = nd; prev[j] = i; push(nd, j); }
      }
    }
    return { dist, prev };
  }
  const cellAt = (G, x, y) => { const k = Math.floor((x - G.x0) / CELL), j = Math.floor((y - G.y0) / CELL); return j * G.W + k; };
  function path(prev, i) { const p = []; while (i >= 0) { p.push(i); i = prev[i]; } return p.reverse(); }

  // ---------- 3. run ----------
  function run(plan) {
    const G = grid(plan), A = agents(plan, G);
    const start = cellAt(G, plan.entrance[0], plan.entrance[1]);
    const walk = dijkstra(G, [start], A.walkStep);
    const wc = dijkstra(G, A.wcStep(start, start) ? [start] : [], A.wcStep);
    const rooms = plan.rooms.map((R, r) => {
      let bw = Infinity, bwc = Infinity, iw = -1, iwc = -1, turn = false, cells = 0;
      for (let i = 0; i < G.N; i++) if (G.room[i] === r && G.free[i]) {
        cells++;
        if (walk.dist[i] < bw) { bw = walk.dist[i]; iw = i; }
        if (wc.dist[i] < bwc) { bwc = wc.dist[i]; iwc = i; }
        if (isFinite(wc.dist[i]) && A.clr[i] - CELL / 2 >= TURN / 2 - 1) turn = true;
      }
      // the room's turning check considers only floor of this room
      return { name: R.name, outside: !!R.outside, walk: bw, wheel: bwc, reached: isFinite(bwc), walkReached: isFinite(bw), detour: isFinite(bwc) && bw > 0 ? bwc / bw : null, turn, cellW: iw, cellWc: iwc, cells };
    });
    // why can a wheelchair not get there? follow the walker's route and find the first place the wheelchair cannot pass
    const wcCells = []; for (let i = 0; i < G.N; i++) if (isFinite(wc.dist[i])) wcCells.push(i);
    const fromWc = dijkstra(G, wcCells, A.walkStep);
    rooms.forEach((rm, r) => {
      if (rm.reached || !rm.walkReached || rm.cellW < 0) return;
      let best = -1; for (let i = 0; i < G.N; i++) if (G.room[i] === r && G.free[i] && (best < 0 || fromWc.dist[i] < fromWc.dist[best])) best = i;
      const p = path(fromWc.prev, best); let k = p.findIndex(i => !isFinite(wc.dist[i])); if (k < 0) return;
      let d = -1; for (let m = Math.max(0, k - 4); m < Math.min(p.length, k + 24) && d < 0; m++) if (G.door[p[m]] >= 0) d = G.door[p[m]];
      const c = p[Math.min(p.length - 1, k + 1)], a = p[Math.max(0, k - 1)], R = plan.rooms[G.room[c]] || {};
      let maxDz = 0; for (let m = Math.max(1, k - 4); m < Math.min(p.length, k + 24); m++) maxDz = Math.max(maxDz, Math.abs(G.elev[p[m]] - G.elev[p[m - 1]]));
      if (R.stair || (plan.rooms[G.room[p[Math.min(p.length - 1, k + 3)]]] || {}).stair) rm.blocker = { kind: 'stair', text: 'only steps lead there, with no ramp or lift' };
      else if (d >= 0 && (plan.doors[d].threshold || 0) > CODE.threshold) rm.blocker = { kind: 'threshold', door: d, text: `${plan.doors[d].name} has a ${plan.doors[d].threshold} mm threshold; a wheelchair can roll over ${CODE.threshold} mm at most` };
      else if (d >= 0 && plan.doors[d].width < WC_CLEAR) rm.blocker = { kind: 'door', door: d, text: `${plan.doors[d].name} is ${plan.doors[d].width} mm wide; a wheelchair needs about ${WC_CLEAR} mm and the code asks for ${CODE.door} mm` };
      else if (maxDz > CODE.threshold) rm.blocker = { kind: 'step', text: `a ${Math.round(maxDz)} mm step on the way in` };
      else rm.blocker = { kind: 'narrow', text: `the way in is narrower than ${WC_CLEAR} mm` };
      rm.blockAt = [G.cx(p[k]), G.cy(p[k])];
    });
    // doors: code width and physical passage
    const doors = (plan.doors || []).map(d => ({ name: d.name, width: d.width, threshold: d.threshold || 0, codeOk: d.width >= CODE.door && (d.threshold || 0) <= CODE.threshold, fits: d.width >= WC_CLEAR && (d.threshold || 0) <= CODE.threshold }));
    // reach: controls within 400-1 200 mm and next to floor the wheelchair reaches (within 600 mm)
    const items = (plan.items || []).map(it => {
      let near = Infinity; for (let i = 0; i < G.N; i++) if (isFinite(wc.dist[i])) near = Math.min(near, Math.hypot(G.cx(i) - it.at[0], G.cy(i) - it.at[1]));
      const heightOk = it.height >= CODE.reachLo && it.height <= CODE.reachHi;
      return { ...it, heightOk, approach: near <= 600, ok: heightOk && near <= 600 };
    });
    // walkers: every room to every other room; count how many routes cross each cell
    const traffic = new Uint16Array(G.N), reps = rooms.map(r => r.cellW).filter(i => i >= 0);
    const routes = [];
    reps.forEach((s, a) => { const D = dijkstra(G, [s], A.walkStep); reps.forEach((t, b) => { if (b <= a || !isFinite(D.dist[t])) return; const p = path(D.prev, t); p.forEach(i => traffic[i]++); routes.push(p.length); }); });
    const hazards = findHazards(plan, G, A, traffic);
    const reachedShare = rooms.filter(r => !r.outside && r.walkReached).length ? rooms.filter(r => !r.outside && r.reached).length / rooms.filter(r => !r.outside && r.walkReached).length : 0;
    return { version: VERSION, plan: plan.name, G, walk, wc, rooms, doors, items, traffic, routes: routes.length, hazards, reachedShare, start };
  }

  // trip, slip and fall hazards on the routes walkers take
  function findHazards(plan, G, A, traffic) {
    const H = [], { W } = G;
    const near = (x, y, r = 1000) => { let t = 0; const R = Math.ceil(r / CELL), k0 = Math.floor((x - G.x0) / CELL), j0 = Math.floor((y - G.y0) / CELL);
      for (let j = j0 - R; j <= j0 + R; j++) for (let k = k0 - R; k <= k0 + R; k++) { if (k < 0 || j < 0 || k >= W || j >= G.H) continue; t = Math.max(t, traffic[j * W + k]); } return t; };
    // changes in level between rooms that walkers cross
    const seen = new Map();
    for (let i = 0; i < G.N; i++) { if (!G.free[i] || !traffic[i]) continue;
      for (const j of nb4(i, W, G.H)) { if (!G.free[j]) continue; const dz = G.elev[j] - G.elev[i];
        const ri = plan.rooms[G.room[i]] || {}, rj = plan.rooms[G.room[j]] || {};
        if (Math.abs(dz) > 6 && G.room[i] !== G.room[j] && !ri.ramp && !rj.ramp && !ri.stair && !rj.stair) {
          const key = [Math.min(G.room[i], G.room[j]), Math.max(G.room[i], G.room[j])].join('-');
          const s = seen.get(key) || { x: 0, y: 0, n: 0, dz: Math.abs(dz), t: 0 }; s.x += G.cx(i); s.y += G.cy(i); s.n++; s.t = Math.max(s.t, traffic[i]); seen.set(key, s);
        } } }
    for (const [key, s] of seen) { const [a, b] = key.split('-').map(Number); const ra = plan.rooms[a] || {}, rb = plan.rooms[b] || {};
      const steps = Math.round(s.dz / 180) || 1;
      H.push({ kind: 'trip', at: [s.x / s.n, s.y / s.n], routes: s.t, what: steps === 1 ? `a single ${Math.round(s.dz)} mm step between ${ra.name || 'a doorway'} and ${rb.name || 'a doorway'}` : `${steps} steps (${Math.round(s.dz)} mm) between ${ra.name || 'a doorway'} and ${rb.name || 'a doorway'}`,
        why: steps === 1 ? 'A single step is easy to miss: people expect a level floor.' : 'Walkers manage steps; wheelchairs cannot.' }); }
    // thresholds walkers cross
    (plan.doors || []).forEach(d => { if ((d.threshold || 0) > CODE.threshold) H.push({ kind: 'trip', at: d.at, routes: near(d.at[0], d.at[1], 600), what: `a ${d.threshold} mm threshold at ${d.name}`, why: `Thresholds over ${CODE.threshold} mm catch toes and block wheelchairs.` }); });
    // slippery floors on routes
    plan.rooms.forEach((R, r) => { if (R.slip !== true) return; let t = 0, x = 0, y = 0, n = 0; for (let i = 0; i < G.N; i++) if (G.room[i] === r) { t = Math.max(t, traffic[i]); x += G.cx(i); y += G.cy(i); n++; }
      H.push({ kind: 'slip', at: [x / n, y / n], routes: t, what: `slippery floor in ${R.name}`, why: 'The floor finish is not marked slip-resistant (OpenBEP OB_NonSlipSurface is false).' }); });
    // drops over 600 mm without a guard
    const guarded = (x, y) => (plan.guards || []).some(([x1, y1, x2, y2, h]) => h >= 900 && segDist(x, y, x1, y1, x2, y2) <= CELL * 1.5);
    const edges = [];
    for (let i = 0; i < G.N; i++) { if (!G.free[i]) continue;
      for (const j of nb4(i, W, G.H)) { const low = G.free[j] ? G.elev[j] : (G.room[j] === -1 && !G.wall[j] ? -Infinity : null); if (low === null) continue;
        const drop = G.elev[i] - (isFinite(low) ? low : (plan.ground ?? G.elev[i]));
        if (drop > CODE.guardDrop && !guarded((G.cx(i) + G.cx(j)) / 2, (G.cy(i) + G.cy(j)) / 2)) edges.push([i, drop]); } }
    // group edge cells into runs
    const used = new Set(), edgeSet = new Map(edges);
    edges.forEach(([i, drop]) => { if (used.has(i)) return; const grp = [i]; used.add(i);
      for (let k = 0; k < grp.length; k++) for (const n of nb4(grp[k], W, G.H)) if (!used.has(n) && edgeSet.has(n)) { used.add(n); grp.push(n); }
      const x = grp.reduce((s, c) => s + G.cx(c), 0) / grp.length, y = grp.reduce((s, c) => s + G.cy(c), 0) / grp.length;
      const fr = plan.rooms[G.room[grp[0]]] || {};
      H.push({ kind: 'fall', at: [x, y], room: fr.name, routes: near(x, y), length: grp.length * CELL, what: `an open edge of ${fr.name || 'a raised floor'}, about ${Math.round(grp.length * CELL / 100) / 10} m long, with a ${Math.round(drop)} mm drop and no guard`, why: `A guard at least 900 mm high is required where the drop is more than ${CODE.guardDrop} mm.` }); });
    return H.sort((a, b) => (b.kind === 'fall') - (a.kind === 'fall') || b.routes - a.routes);
  }

  const api = { run, grid, VERSION, CELL, WC_CLEAR, TURN, CODE, path };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.BCWalk = api;
})(typeof window !== 'undefined' ? window : globalThis);
