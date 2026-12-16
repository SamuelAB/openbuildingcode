/* Fire spread to the house next door: spatial separation of houses (NBC 2020 Subsection 9.10.15.)
   and a radiation check of the same wall.
   Works in the browser (window.BCSpatial), in Node (require) and in .NET through Jint (see tools/dotnet).

   Two layers:
   1. Code rules, pure arithmetic, no geometry:
        permittedPercent(totalArea_m2, ld_m, { interpolate })      Table 9.10.15.4.
        checkFace(face, opts) -> result                             Sentences 9.10.15.3., 9.10.15.4.(1)(3)(7), 9.10.15.5.(2)(3)(8)(9)(11)
      face = { portions: [{ id, name, area, ld, openings: [{ id, name, area, egress? }] }], soffitDistance? }
      (areas in m2, distances in m)
   2. Reading a building model (the triangles from assets/walk3d.js loaders) against a property line:
        exposure(model, line, opts) -> { face, grid, ... }
      It "photographs" the building from the property line: every 100 mm square of the view keeps the nearest
      wall, window, door or roof. That gives, without guessing, the exposing building face (the wall area facing
      the line, between finished ground and the uppermost ceiling), the glazed area of each window as seen from
      the line, and the distance of every point from the line.
   3. Radiation (the physics the table was built on):
        radiation(exp, opts) -> peak heat flux on the notional mirror building, for the actual windows and for the
        same wall with the most glazing the table allows (the benchmark for an alternative solution).

   Sources (checked in the NBC 2020 PDF, NRC): Table 9.10.15.4. and Sentences 9.10.15.2. to 9.10.15.5.;
   radiation basis from NRC report A1-024217-01 (Gomaa, Bénichou, Bwalya, 2025, doi:10.4224/40003941):
   emissive power 178 kW/m2 (lower fire load) or 356 kW/m2 (higher), critical heat flux 12.5 kW/m2 for piloted
   ignition of wood, limiting distance measured to a mirror image of the building across the property line. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BCSpatial = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const VERSION = '1.0.0';
  const FLAME = 1.8288; // m, NRC A1-024217-01

  // ---------- Table 9.10.15.4. Maximum Area of Glazed Openings in Exterior Walls of Houses ----------
  // Rows: maximum total area of exposing building face (m2). Columns: limiting distance (m).
  // The first column is "less than 1.2". A dash in the table means the row already reached 100 %.
  const TABLE = {
    source: 'NBC 2020 Div. B Table 9.10.15.4.',
    areas: [30, 40, 50, 100, Infinity],
    lds: [1.2, 1.5, 2.0, 4.0, 6.0, 8.0, 10.0, 12.0, 16.0, 20.0, 25.0],
    rows: [
      [7, 9, 12, 39, 88, 100, null, null, null, null, null],
      [7, 8, 11, 32, 69, 100, null, null, null, null, null],
      [7, 8, 10, 28, 57, 100, null, null, null, null, null],
      [7, 8, 9, 18, 34, 56, 84, 100, null, null, null],
      [7, 7, 8, 12, 19, 28, 40, 55, 92, 100, null]
    ]
  };
  const cell = (row, j) => { for (let k = j; k >= 0; k--) if (row[k] != null) return k === j ? row[j] : 100; return 0; };

  // Which row: the first whose "maximum total area" is not less than the face's area (strict reading).
  function tableRow(totalArea) { let i = TABLE.areas.findIndex(a => totalArea <= a + 1e-9); return i < 0 ? TABLE.areas.length - 1 : i; }

  /* Percent of the exposing building face that may be glazed.
     ld < 1.2 m gives 0. Otherwise the column for the largest listed distance not more than ld ("choose the column
     for the lesser limiting distance", Note A-9.10.15.4.(2)), or linear interpolation when interpolate is true
     (the same Note allows it for limiting distances over 1.2 m). */
  function permittedPercent(totalArea, ld, opts = {}) {
    const r = TABLE.rows[tableRow(totalArea)];
    if (!(ld >= 1.2 - 1e-9)) return 0;
    const L = TABLE.lds;
    let j = 0; while (j + 1 < L.length && L[j + 1] <= ld + 1e-9) j++;
    const a = cell(r, j);
    if (!opts.interpolate || j + 1 >= L.length || a >= 100) return a;
    const b = cell(r, j + 1);
    return Math.min(100, a + (b - a) * (ld - L[j]) / (L[j + 1] - L[j]));
  }

  const round = (x, n = 2) => Math.round(x * 10 ** n) / 10 ** n;

  /* checkFace: the rules of Subsection 9.10.15. for one exposing building face (or one fire compartment's face).
     opts: sprinklered (all rooms next to the face, Sentence 9.10.15.4.(7)(b)), glassBlock (all openings glass block),
           slowFireResponse (first truck takes over 10 min in 10 % of calls, Sentence 9.10.15.3.), interpolate,
           facingOwnGarage (Sentences 9.10.15.4.(6) and 9.10.15.5.(4)), publicWay (soffits may reach the line, 9.10.15.5.(10)) */
  function checkFace(face, opts = {}) {
    const portions = face.portions || [];
    const total = portions.reduce((s, p) => s + p.area, 0);
    const halve = !!opts.slowFireResponse && !opts.sprinklered;
    const times = (opts.sprinklered || opts.glassBlock) ? 2 : 1;
    const row = tableRow(total);
    const out = { version: VERSION, total_area: round(total), table_row: TABLE.areas[row] === Infinity ? 'Over 100' : String(TABLE.areas[row]), ld_halved: halve, factor: times, portions: [], findings: [] };
    const say = (status, rule, text, extra) => out.findings.push(Object.assign({ status, rule, text }, extra || {}));
    if (opts.facingOwnGarage) {
      say('not-applicable', '9.10.15.4.(6)', 'This face looks onto a detached garage or accessory building that serves only this home on the same property, so the window limits and the wall construction rules do not apply.');
      out.ok = true; return out;
    }
    let allowedSum = 0, actualSum = 0;
    const minLd = portions.length ? Math.min(...portions.map(p => p.ld)) : Infinity;
    const groups = group(portions, opts.grouping || 'band', halve);
    out.grouping = opts.grouping || 'band';
    for (const p of groups) {
      const ldUsed = halve ? p.ld / 2 : p.ld;
      const pct = permittedPercent(total, ldUsed, opts);
      const allowed = p.area * pct / 100 * times;
      const glazed = (p.openings || []).reduce((s, o) => s + o.area, 0);
      const r = { id: p.id, name: p.name, members: p.members, area: round(p.area), ld: round(p.ld), ld_used: round(ldUsed), percent: round(pct, 1), allowed: round(allowed), glazed: round(glazed), ok: glazed <= allowed + 1e-6, openings: (p.openings || []).map(o => ({ id: o.id, name: o.name, area: round(o.area) })) };
      // Construction of the wall (Sentences 9.10.15.5.(2) and (3)), on the limiting distance used as input.
      if (ldUsed < 0.6) r.construction = { rule: '9.10.15.5.(2)', frr_min: 45, cladding: 'metal or noncombustible cladding, or the other cladding systems of Sentence (2)' };
      else if (ldUsed < 1.2) r.construction = { rule: '9.10.15.5.(3)', frr_min: 45, cladding: 'metal or noncombustible cladding, or the other cladding systems of Sentence (3)' };
      else r.construction = null;
      out.portions.push(r);
      allowedSum += allowed; actualSum += glazed;
    }
    // Clause 9.10.15.4.(1)(c): where the limiting distance is at least 1.2 m, the aggregate area may instead be up to LD squared.
    const ldFace = halve ? minLd / 2 : minLd;
    const sq = ldFace >= 1.2 ? ldFace * ldFace * times : 0;
    out.allowed_by_table = round(allowedSum); out.glazed = round(actualSum);
    out.allowed_by_ld_squared = round(sq);
    const portionsOk = out.portions.every(p => p.ok);
    const sqOk = sq > 0 && actualSum <= sq + 1e-6;
    out.ok_area = portionsOk || sqOk;
    out.path = portionsOk ? 'table' : sqOk ? 'ld-squared' : null;
    if (portionsOk) say('pass', '9.10.15.4.(1)(a)', `Glazed area ${round(actualSum)} m² is within what Table 9.10.15.4. allows (${round(allowedSum)} m²${times > 1 ? ', doubled for ' + (opts.sprinklered ? 'sprinklers' : 'glass block') : ''}).`);
    else if (sqOk) say('pass', '9.10.15.4.(1)(c)', `Too much glazing for the table, but within the limiting distance squared (${round(ldFace)} m)² = ${round(sq)} m², which Clause (1)(c) also allows.`);
    else for (const p of out.portions.filter(q => !q.ok)) say('fail', '9.10.15.4.(1)', `${p.name || 'Wall'} at ${p.ld} m${halve ? ' (halved to ' + p.ld_used + ' m for slow fire department response)' : ''}: ${p.glazed} m² of glazing, ${p.allowed} m² allowed (${p.percent} % of ${p.area} m²).`, { portion: p.id });

    // Sentence 9.10.15.4.(3): where LD is 2 m or less (actual LD, not halved), no single opening or group over 50 % of the
    // maximum aggregate area, except sprinklered buildings and an openable egress window of 0.35 m2.
    if (!opts.sprinklered) for (const p of groups) {
      if (p.ld > 2 + 1e-9) continue;
      const maxAgg = Math.max(out.portions.find(q => q.id === p.id).allowed, 0);
      for (const o of p.openings || []) {
        if (o.egress && o.area <= 0.35 + 1e-6) continue;
        if (o.area > maxAgg * 0.5 + 1e-6) say('fail', '9.10.15.4.(3)', `${o.name || 'An opening'} is ${round(o.area)} m², more than half of the ${round(maxAgg)} m² allowed on a wall this close (2 m or less) to the line.`, { opening: o.id });
      }
      if ((p.openings || []).length > 1) say('not-automated', '9.10.15.4.(4)', `${p.name || 'A wall'} is within 2 m of the line and has more than one opening: openings serving one room must be 2 m apart. The model does not yet tell us which room each window serves.`, { portion: p.id });
    }
    for (const p of out.portions) if (p.construction) say('requirement', p.construction.rule, `${p.name || 'Wall'} is ${p.ld_used} m from the line: it needs a fire-resistance rating of at least 45 min and ${p.construction.cladding}.`, { portion: p.id });
    // Soffits, Sentences 9.10.15.5.(8), (9) and (11).
    if (face.soffitDistance != null && !opts.publicWay) {
      const s = face.soffitDistance;
      if (minLd <= 0.45 && s < minLd + 0.05) say('fail', '9.10.15.5.(8)', `The wall is ${round(minLd)} m from the line, so no roof soffit may project over it, but one does.`);
      else if (minLd > 0.45 && s < 0.45 - 1e-6) say('fail', '9.10.15.5.(9)', `A roof soffit reaches ${round(s)} m from the line; it must stay at least 0.45 m away.`);
      if (s < 1.2) say('requirement', '9.10.15.5.(11)', `A roof soffit is ${round(s)} m from the line (under 1.2 m): it must have no openings (no vents) and be protected (for example 0.38 mm sheet steel, unvented aluminum, 12.7 mm gypsum soffit board, 11 mm plywood).`);
    }
    out.ok = out.ok_area && !out.findings.some(f => f.status === 'fail');
    return out;
  }

  /* How the face is divided into portions (Subclause 9.10.15.2.(1)(b)(iii) and Note A-9.10.15.4.(2): "any number of
     portions, not necessarily of equal size"):
       'whole'   one portion at the least limiting distance (always allowed, most severe);
       'element' one portion per wall element in the model;
       'band'    (default) the parts of the face that fall in the same column of the table are taken together, so
                 glazing can be spread over all the wall at that distance. This is our reading of the Note. */
  function group(portions, how, halve) {
    if (how === 'element') return portions.map(p => Object.assign({}, p, { members: [p.id] }));
    const key = p => { if (how === 'whole') return 'all'; const ld = halve ? p.ld / 2 : p.ld; if (ld < 1.2) return 'lt1.2'; let j = 0; while (j + 1 < TABLE.lds.length && TABLE.lds[j + 1] <= ld + 1e-9) j++; return String(TABLE.lds[j]); };
    const m = new Map();
    for (const p of portions) {
      const k = key(p); let g = m.get(k);
      if (!g) m.set(k, g = { id: 'band-' + k, name: k === 'all' ? 'Whole face' : k === 'lt1.2' ? 'Wall closer than 1.2 m' : `Wall ${k} m or more from the line`, area: 0, ld: Infinity, openings: [], members: [] });
      g.area += p.area; g.ld = Math.min(g.ld, p.ld); g.openings.push(...(p.openings || [])); g.members.push(p.id);
    }
    return [...m.values()].sort((a, b) => a.ld - b.ld);
  }

  // ---------- reading a model against a property line ----------
  const KIND = {
    ifc: t => /^IFC(WALL|WALLSTANDARDCASE|WALLELEMENTEDCASE|CURTAINWALL|MEMBER|COLUMN)$/i.test(t) ? 'wall'
      : /^IFCWINDOW(STANDARDCASE)?$/i.test(t) ? 'window' : /^IFCPLATE$/i.test(t) ? 'window' : /^IFCDOOR(STANDARDCASE)?$/i.test(t) ? 'door' : /^IFCROOF$/i.test(t) ? 'roof' : null,
    vim: t => /^(Walls|Curtain Wall Mullions|Columns|Structural Columns|Wall Sweeps)$/i.test(t) ? 'wall'
      : /^(Windows|Curtain Panels)$/i.test(t) ? 'window' : /^Doors$/i.test(t) ? 'door' : /^(Roofs|Fascias|Gutters|Roof Soffits|Soffits)$/i.test(t) ? 'roof' : null
  };
  const SITE = /garden|fence|retaining|landscape|site wall|privacy screen/i; // not part of the building's face
  const GLAZED_DOOR = /glass|glaz|patio|slid|french|storefront|vitr/i;

  /* line = { a: [x, y], b: [x, y] } in model millimetres (plan). The building must be on one side.
     opts: cell (mm, default 100), groundZ, ceilingZ (mm; default: from the model), sideHint ([x, y] a point inside the building) */
  function exposure(model, line, opts = {}) {
    const C = opts.cell || 100;
    const ax = line.a[0], ay = line.a[1], ux0 = line.b[0] - ax, uy0 = line.b[1] - ay, Lm = Math.hypot(ux0, uy0);
    if (!(Lm > 0)) throw new Error('The property line needs two different points.');
    const ux = ux0 / Lm, uy = uy0 / Lm;
    let nx = -uy, ny = ux; // normal; flipped so the building is on the positive side
    const skip = opts.exclude ? new Set(opts.exclude.map(String)) : new Set();
    const els = model.elements.map(e => ({ e, k: (model.source === 'vim' ? KIND.vim : KIND.ifc)(e.type || '') }))
      .filter(x => x.k && x.e.tris && x.e.tris.length && !skip.has(String(x.e.id)) && !SITE.test(x.e.name || ''));
    let cx = 0, cy = 0, cn = 0;
    for (const { e, k } of els) if (k === 'wall') { const t = e.tris; for (let i = 0; i < t.length; i += 27) { cx += t[i]; cy += t[i + 1]; cn++; } }
    const hint = opts.sideHint || (cn ? [cx / cn, cy / cn] : null);
    if (hint && (hint[0] - ax) * nx + (hint[1] - ay) * ny < 0) { nx = -nx; ny = -ny; }
    // heights
    let zmin = Infinity, zmax = -Infinity;
    for (const { e, k } of els) if (k !== 'roof') { const t = e.tris; for (let i = 2; i < t.length; i += 3) { if (t[i] < zmin) zmin = t[i]; if (t[i] > zmax) zmax = t[i]; } }
    const st = (model.storeys || []).filter(s => isFinite(s.elev)).sort((a, b) => a.elev - b.elev);
    let groundZ = opts.groundZ, ceilingZ = opts.ceilingZ, guessed = [];
    if (groundZ == null) {
      // the bottom of the lowest door seen from the line; else the storey nearest elevation 0
      let lowDoor = Infinity;
      for (const { e, k } of els) if (k === 'door') { const t = e.tris; let m = Infinity; for (let i = 2; i < t.length; i += 3) m = Math.min(m, t[i]); lowDoor = Math.min(lowDoor, m); }
      groundZ = isFinite(lowDoor) ? lowDoor : st.length ? st.reduce((b, s) => Math.abs(s.elev) < Math.abs(b.elev) ? s : b).elev : zmin;
      guessed.push('finished ground level (taken as the bottom of the lowest door)');
    }
    if (ceilingZ == null) {
      const above = st.filter(s => s.elev >= groundZ - 300);
      const gaps = above.slice(1).map((s, i) => s.elev - above[i].elev).filter(g => g > 2000 && g < 6000).sort((a, b) => a - b);
      const h = gaps.length ? gaps[gaps.length >> 1] : 2700;
      const top = above.length ? above[above.length - 1].elev : groundZ;
      ceilingZ = Math.min(zmax, top + h - (gaps.length ? 300 : 0));
      if (ceilingZ <= groundZ + 1000) ceilingZ = Math.min(zmax, groundZ + 2700);
      guessed.push('uppermost ceiling (taken from the storey levels)');
    }
    // project every triangle to (s along the line, z) with depth d from the line
    let s0 = Infinity, s1 = -Infinity;
    const P = [];
    for (const x of els) {
      const t = x.e.tris, n = t.length, a = new Float32Array(n);
      for (let i = 0; i < n; i += 3) {
        const X = t[i] - ax, Y = t[i + 1] - ay;
        a[i] = X * ux + Y * uy; a[i + 1] = t[i + 2]; a[i + 2] = X * nx + Y * ny;
        if (x.k !== 'roof') { if (a[i] < s0) s0 = a[i]; if (a[i] > s1) s1 = a[i]; }
      }
      P.push({ ...x, p: a });
    }
    if (!isFinite(s0)) throw new Error('No walls, windows or doors were found in this model.');
    const W = Math.max(1, Math.ceil((s1 - s0) / C)), H = Math.max(1, Math.ceil((ceilingZ - groundZ) / C));
    const depth = new Float32Array(W * H).fill(Infinity), who = new Int32Array(W * H).fill(-1);
    let soffit = Infinity, behind = 0;
    P.forEach((x, idx) => {
      const p = x.p;
      for (let i = 0; i < p.length; i += 9) {
        const S = [p[i], p[i + 3], p[i + 6]], Z = [p[i + 1], p[i + 4], p[i + 7]], D = [p[i + 2], p[i + 5], p[i + 8]];
        if (x.k === 'roof') {
          // soffit: the nearest point of the roof that lies over the wall's span on plan
          for (let k = 0; k < 3; k++) if (S[k] >= s0 - 600 && S[k] <= s1 + 600 && D[k] < soffit) soffit = D[k];
          continue;
        }
        if (Math.min(...D) < 0) behind++;
        // rasterise the triangle in (s, z); keep the nearest (smallest d)
        const minS = Math.max(0, Math.floor((Math.min(...S) - s0) / C)), maxS = Math.min(W - 1, Math.floor((Math.max(...S) - s0) / C));
        const minZ = Math.max(0, Math.floor((Math.min(...Z) - groundZ) / C)), maxZ = Math.min(H - 1, Math.floor((Math.max(...Z) - groundZ) / C));
        if (minS > maxS || minZ > maxZ) continue;
        const x0 = S[0], y0 = Z[0], x1 = S[1], y1 = Z[1], x2 = S[2], y2 = Z[2];
        const den = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2);
        if (Math.abs(den) < 1e-6) continue; // seen edge-on: no area facing the line
        for (let j = minZ; j <= maxZ; j++) {
          const pz = groundZ + (j + 0.5) * C;
          for (let k = minS; k <= maxS; k++) {
            const ps = s0 + (k + 0.5) * C;
            const l0 = ((y1 - y2) * (ps - x2) + (x2 - x1) * (pz - y2)) / den, l1 = ((y2 - y0) * (ps - x2) + (x0 - x2) * (pz - y2)) / den, l2 = 1 - l0 - l1;
            if (l0 < -1e-6 || l1 < -1e-6 || l2 < -1e-6) continue;
            const d = l0 * D[0] + l1 * D[1] + l2 * D[2], c = j * W + k;
            if (d < depth[c]) { depth[c] = d; who[c] = idx; }
          }
        }
      }
    });
    // group the picture into portions (one per wall element seen) and openings (one per window or glazed door seen)
    const A = (C / 1000) ** 2;
    const portions = new Map(), openings = new Map();
    const glazedDoor = e => GLAZED_DOOR.test(e.name || '') || e.props && (e.props.OB_Door_GlazingArea > 0);
    for (let c = 0; c < W * H; c++) {
      const i = who[c]; if (i < 0) continue;
      const x = P[i], d = depth[c] / 1000;
      const isOpening = x.k === 'window' || (x.k === 'door' && glazedDoor(x.e));
      if (isOpening) {
        let o = openings.get(i); if (!o) openings.set(i, o = { id: x.e.id, name: x.e.name, kind: x.k, cells: [], area: 0, d: Infinity, s: [Infinity, -Infinity], z: [Infinity, -Infinity] });
        o.cells.push(c); o.area += A; o.d = Math.min(o.d, d);
      } else {
        let p = portions.get(i); if (!p) portions.set(i, p = { id: x.e.id, name: x.e.name, kind: x.k, cells: 0, area: 0, ld: Infinity, openings: [] });
        p.cells++; p.area += A; p.ld = Math.min(p.ld, d);
      }
    }
    // each opening belongs to the wall that surrounds it most
    for (const [, o] of openings) {
      const votes = new Map();
      for (const c of o.cells) {
        const j = (c / W) | 0, k = c % W;
        o.s[0] = Math.min(o.s[0], k); o.s[1] = Math.max(o.s[1], k); o.z[0] = Math.min(o.z[0], j); o.z[1] = Math.max(o.z[1], j);
        for (const [dk, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const kk = k + dk, jj = j + dj; if (kk < 0 || jj < 0 || kk >= W || jj >= H) continue; const w = who[jj * W + kk]; if (w >= 0 && portions.has(w)) votes.set(w, (votes.get(w) || 0) + 1); }
      }
      let host = null, best = 0; for (const [w, v] of votes) if (v > best) { best = v; host = w; }
      if (host == null) { let bd = Infinity; for (const [w, p] of portions) if (Math.abs(p.ld - o.d) < bd) { bd = Math.abs(p.ld - o.d); host = w; } }
      const p = portions.get(host);
      if (p) { p.openings.push(o); p.area += o.area; p.ld = Math.min(p.ld, o.d); }
    }
    // tiny slivers (trim, sweeps seen at the edges) are merged into the nearest real wall
    const list = [...portions.values()];
    const big = list.filter(p => p.area >= 0.5 || p.openings.length);
    for (const p of list) if (!big.includes(p) && big.length) { const q = big.reduce((b, r) => Math.abs(r.ld - p.ld) < Math.abs(b.ld - p.ld) ? r : b); q.area += p.area; }
    const face = {
      portions: (big.length ? big : list).map(p => ({ id: p.id, name: p.name, area: p.area, ld: p.ld, openings: p.openings.map(o => ({ id: o.id, name: o.name, area: o.area, egress: false })) })),
      soffitDistance: isFinite(soffit) ? soffit / 1000 : null
    };
    return { version: VERSION, face, cell: C, W, H, s0, groundZ, ceilingZ, line: { a: line.a, b: line.b, u: [ux, uy], n: [nx, ny] }, depth, who, parts: P.map(x => ({ id: x.e.id, name: x.e.name, kind: x.k })), openings: [...openings.values()].map(o => ({ id: o.id, name: o.name, kind: o.kind, area: o.area, d: o.d, s: [s0 + o.s[0] * C, s0 + (o.s[1] + 1) * C], z: [groundZ + o.z[0] * C, groundZ + (o.z[1] + 1) * C], cells: o.cells })), guessed, crossesLine: behind > 0 };
  }

  /* Radiation from the openings to the notional mirror building (and to the property line itself).
     Each 100 mm square of glazing radiates as a grey body with emissive power E (kW/m2); the received flux at a
     target point is E times the configuration factor dA cos1 cos2 / (pi r2), summed over all squares. Emitters and
     targets are taken parallel to the property line, as the code's own method does.
     The benchmark is the same wall with the table's maximum glazing spread evenly over each portion
     (the "grey radiator" idea behind the table). opts: E (default 178), critical (12.5), target ('mirror' | 'line'), step (mm, 250) */
  function radiation(exp, check, opts = {}) {
    const E = opts.E || 178, crit = opts.critical || 12.5, C = exp.cell, W = exp.W, H = exp.H, step = opts.step || 250;
    const A = (C / 1000) ** 2;
    const target = opts.target || 'mirror';
    // flame-front allowance: flames out of the window bring the radiating surface closer (NRC: 1.8288 m, 6 ft)
    const flame = target === 'mirror' ? (opts.flame ?? FLAME) : 0;
    // column depth of the face (nearest point in each column) for the mirror building
    const colD = new Float32Array(W).fill(Infinity);
    for (let c = 0; c < W * H; c++) if (exp.who[c] >= 0) { const k = c % W; colD[k] = Math.min(colD[k], exp.depth[c]); }
    const pct = new Map();
    for (const p of check.portions || []) for (const m of (p.members || [p.id])) pct.set(String(m), p.percent / 100 * (check.factor || 1));
    const openIds = new Set(exp.openings.map(o => String(o.id)));
    const hostOf = new Map(); for (const p of exp.face.portions) for (const o of p.openings) hostOf.set(String(o.id), String(p.id));
    const em = [], bm = [];
    for (let c = 0; c < W * H; c++) {
      const i = exp.who[c]; if (i < 0) continue;
      const k = c % W, j = (c / W) | 0, s = exp.s0 + (k + 0.5) * C, z = exp.groundZ + (j + 0.5) * C, d = exp.depth[c];
      const part = exp.parts[i], open = openIds.has(String(part.id));
      if (open) em.push(s, z, d);
      const pid = open ? hostOf.get(String(part.id)) : String(part.id);
      const f = Math.min(1, pct.get(pid) ?? 0);
      if (f > 0) bm.push(s, z, d, f);
    }
    const tgts = [];
    for (let k = 0; k < W; k += Math.max(1, Math.round(step / C))) for (let j = 0; j < H; j += Math.max(1, Math.round(step / C))) {
      const dt = target === 'line' ? 0 : (isFinite(colD[k]) ? colD[k] : Infinity); if (!isFinite(dt)) continue;
      tgts.push(exp.s0 + (k + 0.5) * C, exp.groundZ + (j + 0.5) * C, dt);
    }
    const flux = (src, stride, wIdx) => {
      let best = 0, at = null;
      for (let t = 0; t < tgts.length; t += 3) {
        const ts = tgts[t], tz = tgts[t + 1], td = tgts[t + 2];
        let F = 0;
        for (let e = 0; e < src.length; e += stride) {
          const sep = Math.max(0.1, (src[e + 2] + td) / 1000 - flame);
          const ds = (src[e] - ts) / 1000, dz = (src[e + 1] - tz) / 1000, r2 = ds * ds + dz * dz + sep * sep;
          F += (wIdx ? src[e + 3] : 1) * A * sep * sep / (Math.PI * r2 * r2);
        }
        if (F > best) { best = F; at = [ts, tz, td]; }
      }
      return { q: E * best, F: best, at };
    };
    const act = flux(em, 3, false), ben = flux(bm, 4, true);
    return {
      E, critical: crit, target, flame,
      actual: { q: round(act.q, 1), at: act.at },
      benchmark: { q: round(ben.q, 1), at: ben.at },
      ok_vs_benchmark: act.q <= ben.q + 1e-6,
      ok_vs_critical: act.q <= crit + 1e-6
    };
  }

  /* Heat flux at the centre of a parallel target from a uniformly glazed rectangle w x h (m) at separation sep (m),
     fraction f glazed: closed-form configuration factor (four corner rectangles). Used for the table cross-check. */
  function cornerF(a, b, c) { const X = a / c, Y = b / c; return (1 / (2 * Math.PI)) * (X / Math.sqrt(1 + X * X) * Math.atan(Y / Math.sqrt(1 + X * X)) + Y / Math.sqrt(1 + Y * Y) * Math.atan(X / Math.sqrt(1 + Y * Y))); }
  function centreFlux(w, h, sep, f, E = 178) { return E * f * 4 * cornerF(w / 2, h / 2, Math.max(0.1, sep)); }
  /* The table cross-check: flux at the mirror building (2 x LD away, less the flame-front allowance) from a face
     w x h glazed at the table's limit. If the method is right, this sits near the 12.5 kW/m2 critical flux. */
  function tableFlux(w, h, ld, E = 178) { return centreFlux(w, h, 2 * ld - FLAME, permittedPercent(w * h, ld) / 100, E); }

  return { VERSION, TABLE, FLAME, permittedPercent, tableRow, checkFace, exposure, radiation, cornerF, centreFlux, tableFlux };
});
