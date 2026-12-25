/* Small IFC reader for the house checker (check.html).
   Reads an IFC file (the open file format for building models, ISO 16739, text "STEP" encoding, IFC2x3 or IFC4)
   and turns it into the design facts the rule files test (data/code/facts.json), one element per stair, guard,
   bedroom, storey and home. It reads only what it needs, in the browser, with no upload to any server.

   Where each fact comes from is recorded: 'ifc' (a standard IFC attribute or property set), 'obc' (a property set
   named OpenBuildingCode whose property names are fact names), 'derived' (worked out from the model, with the
   reasoning) or 'assumed' (not in the model; a default the person can change).
   Works in the browser (window.OBCIfc) and in Node (require('./assets/ifc.js')). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.OBCIfc = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const VERSION = '2.3.1';

  // ---------- 1. STEP file: index every entity, parse attributes on demand ----------
  function index(text) {
    const start = text.indexOf('DATA;');
    if (start < 0 || !/ISO-10303-21/.test(text.slice(0, 200))) throw new Error('This is not an IFC file in text (STEP) format. Export the model as .ifc, not .ifcxml or .ifczip.');
    const schema = ((text.slice(0, start).match(/FILE_SCHEMA\s*\(\s*\(\s*'([^']+)'/) || [])[1] || '').toUpperCase();
    const ents = new Map(), byType = new Map();
    const n = text.length;
    let i = start + 5;
    while (i < n) {
      const c = text.charCodeAt(i);
      if (c === 35) { // '#'
        let j = i + 1, id = 0;
        while (j < n) { const d = text.charCodeAt(j); if (d < 48 || d > 57) break; id = id * 10 + d - 48; j++; }
        while (j < n && text[j] !== '=') j++;
        j++;
        while (j < n && /\s/.test(text[j])) j++;
        const t0 = j;
        while (j < n && text[j] !== '(' && !/\s/.test(text[j])) j++;
        const type = text.slice(t0, j).toUpperCase();
        while (j < n && text[j] !== '(') j++;
        const a0 = j;
        // find the matching ')' then ';', skipping strings
        let depth = 0;
        for (; j < n; j++) {
          const ch = text[j];
          if (ch === "'") { j++; while (j < n) { if (text[j] === "'") { if (text[j + 1] === "'") j += 2; else break; } else j++; } continue; }
          if (ch === '(') depth++;
          else if (ch === ')') { depth--; if (depth === 0) break; }
        }
        const e = { id, type, a0, a1: j + 1, args: null };
        ents.set(id, e);
        if (!byType.has(type)) byType.set(type, []);
        byType.get(type).push(e);
        while (j < n && text[j] !== ';') j++;
        i = j + 1;
      } else if (c === 69 && text.startsWith('ENDSEC', i)) break;
      else if (c === 47 && text[i + 1] === '*') { const k = text.indexOf('*/', i + 2); i = k < 0 ? n : k + 2; }
      else i++;
    }
    return { text, schema, ents, byType };
  }

  function decodeString(s) {
    return s.replace(/''/g, "'")
      .replace(/\\X2\\([0-9A-F]+)\\X0\\/gi, (_, h) => h.match(/.{4}/g).map(x => String.fromCharCode(parseInt(x, 16))).join(''))
      .replace(/\\X\\([0-9A-F]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))
      .replace(/\\S\\(.)/g, (_, ch) => String.fromCharCode(ch.charCodeAt(0) + 128));
  }

  // Parse "(a,b,(c,d),#12,'x',.T.,IFCLABEL('y'))" into JS values.
  function parseArgs(s) {
    let i = 0;
    function val() {
      while (s[i] === ' ' || s[i] === '\n' || s[i] === '\r' || s[i] === '\t') i++;
      const c = s[i];
      if (c === '(') { i++; const out = []; while (true) { while (/\s/.test(s[i])) i++; if (s[i] === ')') { i++; return out; } out.push(val()); while (/\s/.test(s[i])) i++; if (s[i] === ',') i++; } }
      if (c === "'") { let j = i + 1, b = ''; while (j < s.length) { if (s[j] === "'") { if (s[j + 1] === "'") { b += "''"; j += 2; continue; } break; } b += s[j++]; } i = j + 1; return decodeString(b); }
      if (c === '#') { let j = i + 1; while (/[0-9]/.test(s[j])) j++; const r = { ref: +s.slice(i + 1, j) }; i = j; return r; }
      if (c === '$' || c === '*') { i++; return null; }
      if (c === '.') { const j = s.indexOf('.', i + 1); const v = s.slice(i + 1, j); i = j + 1; return v === 'T' ? true : v === 'F' ? false : v === 'U' ? null : { enum: v }; }
      if (/[A-Za-z]/.test(c)) { let j = i; while (/[A-Za-z0-9_]/.test(s[j])) j++; const type = s.slice(i, j).toUpperCase(); i = j; while (/\s/.test(s[i])) i++; i++; const inner = val(); while (s[i] !== ')') i++; i++; return { type, value: inner }; }
      let j = i; while (j < s.length && /[-+0-9.Ee]/.test(s[j])) j++; const num = parseFloat(s.slice(i, j)); i = j; return num;
    }
    return val();
  }

  // ---------- 2. Model helpers ----------
  function model(text) {
    const m = index(text);
    const get = id => { const e = m.ents.get(id); if (!e) return null; if (!e.args) e.args = parseArgs(m.text.slice(e.a0, e.a1)); return e; };
    const deref = v => v && typeof v === 'object' && 'ref' in v ? get(v.ref) : null;
    const all = (...types) => types.flatMap(t => (m.byType.get(t) || []).map(e => get(e.id)));
    return { ...m, get, deref, all };
  }

  const str = v => typeof v === 'string' ? v : v && typeof v === 'object' && 'value' in v ? str(v.value) : '';
  const enumOf = v => v && typeof v === 'object' && 'enum' in v ? v.enum : '';

  // Length unit in millimetres per model unit.
  function lengthScale(M) {
    const PREFIX = { MILLI: 0.001, CENTI: 0.01, DECI: 0.1, KILO: 1000 };
    const proj = M.all('IFCPROJECT')[0];
    let units = [];
    if (proj) { const ua = M.deref(proj.args[8]); if (ua) units = ua.args[0].map(M.deref).filter(Boolean); }
    if (!units.length) units = M.all('IFCSIUNIT', 'IFCCONVERSIONBASEDUNIT');
    for (const u of units) {
      if (enumOf(u.args[1]) !== 'LENGTHUNIT') continue;
      if (u.type === 'IFCSIUNIT') return 1000 * (PREFIX[enumOf(u.args[2])] || 1);
      if (u.type === 'IFCCONVERSIONBASEDUNIT') { const nm = str(u.args[2]).toUpperCase(); if (nm.includes('FOOT') || nm === 'FT') return 304.8; if (nm.includes('INCH') || nm === 'IN') return 25.4; }
    }
    return 1000;
  }

  // ---------- 3. Geometry: placements and plan outlines ----------
  const I4 = () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  function mul(a, b) { const r = new Array(16).fill(0); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) for (let k = 0; k < 4; k++) r[i * 4 + j] += a[i * 4 + k] * b[k * 4 + j]; return r; }
  function axisMatrix(M, ap) {
    if (!ap) return I4();
    const p = M.deref(ap.args[0]); const loc = p ? p.args[0] : [0, 0, 0];
    if (ap.type === 'IFCAXIS2PLACEMENT2D') {
      const rd = M.deref(ap.args[1]); const x = rd ? rd.args[0] : [1, 0]; const l = Math.hypot(x[0], x[1]) || 1;
      return [x[0] / l, -x[1] / l, 0, loc[0] || 0, x[1] / l, x[0] / l, 0, loc[1] || 0, 0, 0, 1, 0, 0, 0, 0, 1];
    }
    const az = M.deref(ap.args[1]), rx = M.deref(ap.args[2]);
    let z = az ? az.args[0].slice() : [0, 0, 1]; let x = rx ? rx.args[0].slice() : [1, 0, 0];
    const nz = Math.hypot(...z) || 1; z = z.map(v => v / nz);
    const d = x[0] * z[0] + x[1] * z[1] + x[2] * z[2]; x = x.map((v, i) => v - d * z[i]); const nx = Math.hypot(...x) || 1; x = x.map(v => v / nx);
    const y = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]];
    return [x[0], y[0], z[0], loc[0] || 0, x[1], y[1], z[1], loc[1] || 0, x[2], y[2], z[2], loc[2] || 0, 0, 0, 0, 1];
  }
  function placementMatrix(M, lp, seen = 0) {
    if (!lp || lp.type !== 'IFCLOCALPLACEMENT' || seen > 50) return I4();
    const parent = M.deref(lp.args[0]);
    return mul(placementMatrix(M, parent, seen + 1), axisMatrix(M, M.deref(lp.args[1])));
  }
  const apply = (T, p) => [T[0] * p[0] + T[1] * p[1] + T[2] * (p[2] || 0) + T[3], T[4] * p[0] + T[5] * p[1] + T[6] * (p[2] || 0) + T[7], T[8] * p[0] + T[9] * p[1] + T[10] * (p[2] || 0) + T[11]];

  // Plan outline (world x,y in model units) and height of a product whose body is an extrusion. null if not found.
  function outline(M, prod) {
    const T = placementMatrix(M, M.deref(prod.args[5]));
    const pds = M.deref(prod.args[6]);
    if (!pds) return null;
    for (const rr of pds.args[2] || []) {
      const rep = M.deref(rr); if (!rep) continue;
      for (const ir of rep.args[3] || []) {
        let item = M.deref(ir), T2 = T;
        if (item && item.type === 'IFCMAPPEDITEM') continue;
        if (item && item.type === 'IFCBOOLEANCLIPPINGRESULT') item = M.deref(item.args[1]);
        if (!item || item.type !== 'IFCEXTRUDEDAREASOLID') continue;
        T2 = mul(T, axisMatrix(M, M.deref(item.args[1])));
        const pp = profilePts(M, M.deref(item.args[0]));
        const pts = pp && pp.map(p => apply(T2, p));
        if (pts && pts.length >= 3) {
          const zs = pts.map(p => p[2]);
          return { pts: pts.map(p => [p[0], p[1]]), z0: Math.min(...zs), height: item.args[3] || 0 };
        }
      }
    }
    return null;
  }
  function inside(pt, poly) {
    let c = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [xi, yi] = poly[i], [xj, yj] = poly[j];
      if (((yi > pt[1]) !== (yj > pt[1])) && (pt[0] < (xj - xi) * (pt[1] - yi) / (yj - yi) + xi)) c = !c;
    }
    return c;
  }

  // Outline of a profile in its own plane, or null.
  function profilePts(M, prof) {
    if (!prof) return null;
    if (prof.type === 'IFCRECTANGLEPROFILEDEF') {
      const P = axisMatrix(M, M.deref(prof.args[2])); const w = prof.args[3] / 2, h = prof.args[4] / 2;
      return [[-w, -h], [w, -h], [w, h], [-w, h]].map(p => apply(P, p));
    }
    if (prof.type === 'IFCARBITRARYCLOSEDPROFILEDEF' || prof.type === 'IFCARBITRARYPROFILEDEFWITHVOIDS') return curvePts(M, M.deref(prof.args[2]));
    return null;
  }
  function curvePts(M, c) {
    if (!c) return null;
    if (c.type === 'IFCPOLYLINE') return c.args[0].map(r => M.deref(r).args[0]);
    if (c.type === 'IFCINDEXEDPOLYCURVE') { const pl = M.deref(c.args[0]); return pl ? pl.args[0] : null; }
    if (c.type === 'IFCCOMPOSITECURVE') {
      const out = [];
      for (const sr of c.args[0] || []) { const seg = M.deref(sr); const pc = seg && M.deref(seg.args[2]); const pts = pc && (pc.type === 'IFCTRIMMEDCURVE' ? null : curvePts(M, pc)); if (pts) out.push(...pts); }
      return out.length >= 3 ? out : null;
    }
    return null;
  }
  // IfcCartesianTransformationOperator3D as a matrix
  function opMatrix(M, op) {
    if (!op) return I4();
    const ax = i => { const d = M.deref(op.args[i]); return d ? d.args[0] : null; };
    const x = ax(0) || [1, 0, 0], y = ax(1) || [0, 1, 0], z = (op.args.length > 4 && ax(4)) || [0, 0, 1];
    const o = M.deref(op.args[2]); const l = o ? o.args[0] : [0, 0, 0]; const k = typeof op.args[3] === 'number' ? op.args[3] : 1;
    return [x[0] * k, y[0] * k, z[0] * k, l[0] || 0, x[1] * k, y[1] * k, z[1] * k, l[1] || 0, (x[2] || 0) * k, (y[2] || 0) * k, (z[2] === undefined ? 1 : z[2]) * k, l[2] || 0, 0, 0, 0, 1];
  }
  // World points (model units) of a product's shape: enough to measure its extent. Reads extrusions, faceted solids,
  // surface models, triangle sets and mapped (repeated) shapes. Capped so that a huge mesh cannot slow the page.
  function shapePoints(M, prod, cap = 3000) {
    const out = [];
    const pds = M.deref(prod.args[6]);
    if (!pds) return out;
    const T0 = placementMatrix(M, M.deref(prod.args[5]));
    const add = (T, p) => { if (out.length < cap) out.push(apply(T, p)); };
    const loop = (T, f) => { for (const br of f.args[0] || []) { const b = M.deref(br); const lp = b && M.deref(b.args[0]); if (lp && lp.type === 'IFCPOLYLOOP') for (const pr of lp.args[0]) { const pt = M.deref(pr); if (pt) add(T, pt.args[0]); } } };
    const shell = (T, sh) => { if (sh) for (const fr of sh.args[0] || []) { if (out.length >= cap) return; const f = M.deref(fr); if (f) loop(T, f); } };
    function walk(item, T, depth) {
      if (!item || depth > 8 || out.length >= cap) return;
      switch (item.type) {
        case 'IFCMAPPEDITEM': {
          const src = M.deref(item.args[0]); if (!src) return;
          const T2 = mul(mul(T, opMatrix(M, M.deref(item.args[1]))), axisMatrix(M, M.deref(src.args[0])));
          const rep = M.deref(src.args[1]); for (const ir of (rep && rep.args[3]) || []) walk(M.deref(ir), T2, depth + 1);
          return;
        }
        case 'IFCBOOLEANCLIPPINGRESULT': case 'IFCBOOLEANRESULT': return walk(M.deref(item.args[1]), T, depth + 1);
        case 'IFCEXTRUDEDAREASOLID': {
          const T2 = mul(T, axisMatrix(M, M.deref(item.args[1]))); const pts = profilePts(M, M.deref(item.args[0])); if (!pts) return;
          const d = M.deref(item.args[2]); const dir = d ? d.args[0] : [0, 0, 1]; const h = item.args[3] || 0;
          for (const p of pts) { add(T2, [p[0], p[1], p[2] || 0]); add(T2, [p[0] + dir[0] * h, p[1] + dir[1] * h, (p[2] || 0) + (dir[2] === undefined ? 1 : dir[2]) * h]); }
          return;
        }
        case 'IFCFACETEDBREP': case 'IFCFACETEDBREPWITHVOIDS': return shell(T, M.deref(item.args[0]));
        case 'IFCFACEBASEDSURFACEMODEL': case 'IFCSHELLBASEDSURFACEMODEL': for (const sr of item.args[0] || []) { const fs = M.deref(sr); if (fs) shell(T, fs); } return;
        case 'IFCTRIANGULATEDFACESET': case 'IFCPOLYGONALFACESET': { const pl = M.deref(item.args[0]); for (const p of (pl && pl.args[0]) || []) add(T, p); return; }
        case 'IFCPOLYLINE': for (const pr of item.args[0]) { const pt = M.deref(pr); if (pt) add(T, pt.args[0]); } return;
      }
    }
    for (const rr of pds.args[2] || []) {
      const rep = M.deref(rr); if (!rep) continue;
      const idn = str(rep.args[1]); if (idn && !/^(Body|Facetation|Axis|FootPrint)$/i.test(idn)) continue;
      if (/^Axis$/i.test(idn) && out.length) continue;
      for (const ir of rep.args[3] || []) walk(M.deref(ir), T0, 0);
    }
    return out;
  }
  const bboxOf = pts => { if (!pts.length) return null; const b = { x0: Infinity, y0: Infinity, z0: Infinity, x1: -Infinity, y1: -Infinity, z1: -Infinity }; for (const p of pts) { b.x0 = Math.min(b.x0, p[0]); b.x1 = Math.max(b.x1, p[0]); b.y0 = Math.min(b.y0, p[1]); b.y1 = Math.max(b.y1, p[1]); b.z0 = Math.min(b.z0, p[2] || 0); b.z1 = Math.max(b.z1, p[2] || 0); } return b; };
  const polyArea = pts => { let a = 0; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) a += (pts[j][0] + pts[i][0]) * (pts[j][1] - pts[i][1]); return Math.abs(a) / 2; };
  const centroid = pts => [pts.reduce((s, q) => s + q[0], 0) / pts.length, pts.reduce((s, q) => s + q[1], 0) / pts.length];
  // The clear widths along a hallway, from its outline in mm: every stretch where two walls face each other with nothing
  // in between, as { w: width, run: length, rect: its four corners, line: the two ends of the measurement, counted, why }.
  // Not counted as the hallway's width:
  //   'short'    a pinch less than 900 mm long, such as a door recess or a column
  //   'nook'     the same, in a corner nobody walks through
  //   'dead-end' a small niche (up to 1.5 m deep) with no door, stair or open side in it, so nobody has to walk through it
  // `openings` are the points where people enter or leave. With none known, nothing can be called a niche.
  const RUN_MIN = 900, NICHE_MAX = 1500;
  function passages(raw, openings) {
    // drop points that sit on a straight wall (exporters split one wall into several segments)
    let pts = raw.filter((p, i) => { const q = raw[(i + 1) % raw.length]; return Math.hypot(p[0] - q[0], p[1] - q[1]) > 1e-3; });
    pts = pts.filter((p, i) => { const a = pts[(i - 1 + pts.length) % pts.length], b = pts[(i + 1) % pts.length]; const cr = (p[0] - a[0]) * (b[1] - p[1]) - (p[1] - a[1]) * (b[0] - p[0]); return Math.abs(cr) > 1e-3 * Math.hypot(p[0] - a[0], p[1] - a[1]) * Math.hypot(b[0] - p[0], b[1] - p[1]); });
    const n = pts.length, out = [];
    const crosses = (p, q, skip) => { for (let k = 0; k < n; k++) { if (skip.includes(k)) continue; const c = pts[k], d = pts[(k + 1) % n], s = (u, v, w) => (v[0] - u[0]) * (w[1] - u[1]) - (v[1] - u[1]) * (w[0] - u[0]); if (s(p, q, c) * s(p, q, d) < 0 && s(c, d, p) * s(c, d, q) < 0) return true; } return false; };
    for (let i = 0; i < n; i++) {
      const a = pts[i], b = pts[(i + 1) % n], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 300) continue;
      const dx = (b[0] - a[0]) / L, dy = (b[1] - a[1]) / L, T = p => (p[0] - a[0]) * dx + (p[1] - a[1]) * dy, N = p => (p[0] - a[0]) * -dy + (p[1] - a[1]) * dx;
      const at = (t, v) => [a[0] + dx * t - dy * v, a[1] + dy * t + dx * v];
      for (let j = i + 1; j < n; j++) {
        const c = pts[j], d = pts[(j + 1) % n], vx = d[0] - c[0], vy = d[1] - c[1], L2 = Math.hypot(vx, vy); if (L2 < 300) continue;
        if ((dx * vx + dy * vy) / L2 > -0.985) continue; // must run the opposite way: two sides of one passage
        const lo = Math.max(0, Math.min(T(c), T(d))), hi = Math.min(L, Math.max(T(c), T(d))), v = N(c); if (hi - lo < 300 || Math.abs(v) < 1) continue;
        // where something sticks out between the two walls, the stretch stops and starts again after it
        const cuts = [lo, ...pts.map(T).filter(t => t > lo + 1 && t < hi - 1).sort((x, y) => x - y), hi];
        let from = null;
        for (let k = 0; k < cuts.length; k++) {
          const m = (cuts[k] + cuts[k + 1]) / 2, clear = k + 1 < cuts.length && inside(at(m, v / 2), pts) && !crosses(at(m, 0), at(m, v), [i, j]);
          if (clear && from === null) from = cuts[k];
          if (!clear && from !== null) { const to = cuts[k], run = to - from; if (run >= 300) out.push({ w: Math.abs(v), run, rect: [at(from, 0), at(to, 0), at(to, v), at(from, v)], line: [at((from + to) / 2, 0), at((from + to) / 2, v)], counted: run >= RUN_MIN, why: run >= RUN_MIN ? null : 'short' }); from = null; }
        }
      }
    }
    out.sort((x, y) => x.w - y.w);
    if (openings && openings.length) {
      // a coarse floor grid: take the stretch away and see from which of its two ends an opening can still be reached
      const C = 50, xs = pts.map(p => p[0]), ys = pts.map(p => p[1]), x0 = Math.min(...xs) - C, y0 = Math.min(...ys) - C;
      const W = Math.ceil((Math.max(...xs) - x0) / C) + 2, H = Math.ceil((Math.max(...ys) - y0) / C) + 2;
      const cell = p => Math.floor((p[0] - x0) / C) + W * Math.floor((p[1] - y0) / C), mid = k => [x0 + (k % W + 0.5) * C, y0 + (Math.floor(k / W) + 0.5) * C];
      let floor = null;
      for (const s of out) {
        if (s.run > NICHE_MAX || W * H > 4e5) continue;
        floor = floor || Uint8Array.from({ length: W * H }, (_, k) => inside(mid(k), pts) ? 1 : 0);
        const [p, q, , r] = s.rect, ux = (q[0] - p[0]) / s.run, uy = (q[1] - p[1]) / s.run, vx = (r[0] - p[0]) / s.w, vy = (r[1] - p[1]) / s.w;
        const uv = z => [(z[0] - p[0]) * ux + (z[1] - p[1]) * uy, (z[0] - p[0]) * vx + (z[1] - p[1]) * vy], within = (z, e) => { const [t, o] = uv(z); return t > -e && t < s.run + e && o > -e && o < s.w + e; };
        if (openings.some(o => within(o, C))) continue; // a door, a stair or an open side in the stretch itself
        const goal = new Set(openings.map(cell)), leads = end => {
          const seen = new Set(), todo = [];
          for (let o = C / 2; o < s.w; o += C) { const t = end ? s.run + 1.5 * C : -1.5 * C, k = cell([p[0] + ux * t + vx * o, p[1] + uy * t + vy * o]); if (floor[k] && !seen.has(k)) { seen.add(k); todo.push(k); } }
          while (todo.length) { const k = todo.pop(); if (goal.has(k)) return true; for (const m of [k - 1, k + 1, k - W, k + W]) if (floor[m] && !seen.has(m) && !within(mid(m), C / 2)) { seen.add(m); todo.push(m); } }
          return false;
        };
        const ends = [leads(false), leads(true)];
        if (ends[0] !== ends[1]) { s.why = s.counted ? 'dead-end' : 'nook'; s.counted = false; }
      }
    }
    return out;
  }
  // Smallest rectangle around a set of plan points: [long side, short side]. Tries the direction of every hull edge.
  function minRect(pts2) {
    const P = pts2.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]); if (P.length < 3) return null;
    const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const lower = []; for (const p of P) { while (lower.length >= 2 && cr(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop(); lower.push(p); }
    const upper = []; for (const p of P.slice().reverse()) { while (upper.length >= 2 && cr(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop(); upper.push(p); }
    const H = lower.slice(0, -1).concat(upper.slice(0, -1)); if (H.length < 3) return null;
    let best = null;
    for (let i = 0; i < H.length; i++) {
      const a = H[i], b = H[(i + 1) % H.length]; const L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 1e-9) continue;
      const dx = (b[0] - a[0]) / L, dy = (b[1] - a[1]) / L; let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
      for (const p of H) { const u = p[0] * dx + p[1] * dy, v = -p[0] * dy + p[1] * dx; u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
      const w = u1 - u0, h = v1 - v0; if (!best || w * h < best.a) best = { a: w * h, w: Math.max(w, h), h: Math.min(w, h) };
    }
    return best && [best.w, best.h];
  }

  // ---------- 4. Read the model into design facts ----------
  // opts.overrides: { is_house, secondary_suite, sprinklered, building_area, storeys } set by the person; they win over the model.
  // Zoning: OpenBEP project parameter -> fact the zoning rules read. Same list as assets/vim.js and data/code/zoning.json
  // (tools/test_zoning.js checks that they match). kind: text, number, m (a length in metres), m2 (an area).
  const ZONING_PARAMS = [['zone_code', 'OB_Zoning_Zone', 'text'], ['zone_uses', 'OB_Zoning_Uses', 'text'],
    ['zone_dwellings_min', 'OB_Zoning_DwellingUnitsMin', 'number'], ['zone_dwellings_max', 'OB_Zoning_DwellingUnitsMax', 'number'],
    ['zone_storeys_min', 'OB_Zoning_StoreysMin', 'number'], ['zone_storeys_max', 'OB_Zoning_StoreysMax', 'number'],
    ['zone_height_max', 'OB_Zoning_HeightMax', 'm'], ['zone_coverage_min', 'OB_Zoning_LotCoverageMin', 'number'], ['zone_coverage_max', 'OB_Zoning_LotCoverageMax', 'number'],
    ['zone_setback_front_min', 'OB_Zoning_SetbackFront', 'm'], ['zone_setback_side_min', 'OB_Zoning_SetbackSide', 'm'], ['zone_setback_rear_min', 'OB_Zoning_SetbackRear', 'm'],
    ['building_height', 'OB_Building_Height', 'm'], ['lot_area', 'OB_Site_Area', 'm2']];
  function read(text, fileName, opts = {}) {
    const t0 = Date.now();
    const M = model(text);
    const S = lengthScale(M); // mm per model unit
    const mm = v => Math.round(v * S * 10) / 10;
    const warnings = [];
    const gid = e => str(e.args[0]);
    const name = e => str(e.args[2]);

    // relationships
    const parentOf = new Map(), kids = new Map(), container = new Map(), psetsOf = new Map(), typeOf = new Map(), groupsOf = new Map(), boundaries = new Map();
    for (const r of M.all('IFCRELAGGREGATES', 'IFCRELNESTS')) {
      const p = r.args[4]; for (const c of r.args[5] || []) { parentOf.set(c.ref, p.ref); if (!kids.has(p.ref)) kids.set(p.ref, []); kids.get(p.ref).push(c.ref); }
    }
    for (const r of M.all('IFCRELCONTAINEDINSPATIALSTRUCTURE')) for (const c of r.args[4] || []) container.set(c.ref, r.args[5].ref);
    for (const r of M.all('IFCRELDEFINESBYPROPERTIES')) { const d = r.args[5]; for (const o of r.args[4] || []) { if (!psetsOf.has(o.ref)) psetsOf.set(o.ref, []); psetsOf.get(o.ref).push(d.ref); } }
    for (const r of M.all('IFCRELDEFINESBYTYPE')) for (const o of r.args[4] || []) typeOf.set(o.ref, r.args[5].ref);
    for (const r of M.all('IFCRELASSIGNSTOGROUP')) for (const o of r.args[4] || []) { if (!groupsOf.has(o.ref)) groupsOf.set(o.ref, []); groupsOf.get(o.ref).push(r.args[6].ref); }
    for (const r of M.all('IFCRELSPACEBOUNDARY', 'IFCRELSPACEBOUNDARY1STLEVEL', 'IFCRELSPACEBOUNDARY2NDLEVEL')) {
      if (!r.args[4] || !r.args[5]) continue; const el = r.args[5].ref; if (!boundaries.has(el)) boundaries.set(el, new Set()); boundaries.get(el).add(r.args[4].ref);
    }

    // properties: { 'Pset_Name.Prop': {v, t} } from the type first, then the occurrence (which wins)
    function readSet(d, out) {
      const set = M.get(d); if (!set) return;
      const sname = str(set.args[2]);
      if (set.type === 'IFCPROPERTYSET') for (const pr of set.args[4] || []) {
        const p = M.deref(pr); if (!p || p.type !== 'IFCPROPERTYSINGLEVALUE') continue;
        const nv = p.args[2]; if (nv === null || nv === undefined) continue;
        out[sname + '.' + str(p.args[0])] = nv && typeof nv === 'object' && 'type' in nv ? { v: nv.value, t: nv.type } : { v: nv, t: '' };
      } else if (set.type === 'IFCELEMENTQUANTITY') for (const qr of set.args[5] || []) {
        const q = M.deref(qr); if (!q) continue;
        const t = { IFCQUANTITYLENGTH: 'IFCLENGTHMEASURE', IFCQUANTITYAREA: 'IFCAREAMEASURE', IFCQUANTITYCOUNT: 'IFCCOUNTMEASURE', IFCQUANTITYVOLUME: 'IFCVOLUMEMEASURE' }[q.type];
        if (t) out[sname + '.' + str(q.args[0])] = { v: q.args[3], t };
      }
    }
    const propCache = new Map();
    function props(id) {
      if (propCache.has(id)) return propCache.get(id);
      const out = {};
      const ty = typeOf.get(id); if (ty) { const te = M.get(ty); if (te) for (const d of te.args[5] || []) readSet(d.ref, out); }
      for (const d of psetsOf.get(id) || []) readSet(d, out);
      propCache.set(id, out); return out;
    }
    // the type's own value of one property, to catch occurrences that disagree with their type
    function typeProp(id, key) {
      const out = {}; const ty = typeOf.get(id); const te = ty && M.get(ty);
      if (te) for (const d of te.args[5] || []) readSet(d.ref, out);
      return out[key] ? { key, ...out[key] } : null;
    }
    const LEN = /LENGTHMEASURE$/;
    // find a property: exact 'Pset.Name' keys, or a regex on 'Pset.Name'
    function prop(id, keys) {
      const P = props(id);
      for (const k of keys) {
        if (typeof k === 'string') { if (k in P) return { key: k, ...P[k] }; }
        else for (const kk of Object.keys(P)) if (k.test(kk)) return { key: kk, ...P[kk] };
      }
      return null;
    }
    // Standard properties are in model units, whatever their type (Revit writes Pset_RailingCommon.Height as IfcReal in metres).
    // OpenBuildingCode properties are in the units of facts.json (mm), unless typed as a length measure.
    const lenOf = p => p && typeof p.v === 'number' ? (String(p.key).startsWith('OpenBuildingCode.') && !LEN.test(p.t) ? p.v : mm(p.v)) : null;
    const obc = (id, fact) => { const p = props(id)['OpenBuildingCode.' + fact]; return p ? (typeof p.v === 'number' && LEN.test(p.t) ? mm(p.v) : p.v) : undefined; };

    const building = M.all('IFCBUILDING')[0];
    const storeyOf = id => { let x = id, guard = 0; while (x && guard++ < 20) { const e = M.get(x); if (!e) return null; if (e.type === 'IFCBUILDINGSTOREY') return x; x = container.get(x) || parentOf.get(x); } return null; };
    const spaceOf = id => { let x = container.get(id) || parentOf.get(id), guard = 0; while (x && guard++ < 20) { const e = M.get(x); if (!e) return null; if (e.type === 'IFCSPACE') return x; if (e.type === 'IFCBUILDINGSTOREY') return null; x = container.get(x) || parentOf.get(x); } return null; };

    // storeys
    // levels that are datums, not floors people use (Revit exports every level as a storey)
    const NOT_FLOOR = /roof|toit|parapet|grade|max(imum)? height|hauteur max|datum|sol fini|footing|semelle|fondation|foundation|top of (wall|plate|beam|steel)|\bt[./]o\.? ?(roof|parapet|plate|wall|footing|beam|steel)|\bu[./]s\.? |wall (stud )?framing|deck beam|ceiling|dormer|ridge|midpoint|(main|second) walls/i;
    const storeys = M.all('IFCBUILDINGSTOREY').map(s => ({ e: s, id: s.id, guid: gid(s), name: name(s) || str(s.args[7]) || 'Storey', elev: mm(typeof s.args[9] === 'number' ? s.args[9] : apply(placementMatrix(M, M.deref(s.args[5])), [0, 0, 0])[2]) })).sort((a, b) => a.elev - b.elev);
    // ---------- rooms: what each space is, from its name ----------
    // Order matters: the first pattern that matches wins ("STAIR / CORRIDOR" is a stair, "WR/LAUNDRY" a bathroom).
    const ROOM_TYPES = [
      ['unit', /^\s*(unit|logement|suite|apt\.?|apartment)\s*#?\s*[0-9a-z]{1,3}\s*$|\dplex|\d\s*plex|^row\d|^adu\d|-l\d\s*$/i],
      ['area', /^\s*(area|room|pi[eè]ce|gross floor.*|level \d+ area|.*\barea)\s*$/i],
      ['bedroom', /bed ?room|bdrm|sleeping|chambre|\bbr ?\d|dormitor|primary suite|master/i],
      ['bathroom', /bath|wash ?r(oo)?m|\bw\.?r\.?\b|\bw\.?c\.?\b|powder|toilet|ensuite|salle de bain|shower|douche|salle d'eau/i],
      ['kitchen', /k[it]{2}chen|kitchenette|cuisine/i],
      ['stair', /stair|escalier|^exit\b|\bexit$/i],
      ['entry', /entry|entrance|foyer|vestibule|mud ?room|entr[ée]e|lobby/i],
      ['hallway', /hall|corr\b|corr\.|corridor|couloir|passage|landing|palier/i],
      ['living', /living|family|great room|salon|s[ée]jour|multi-? ?purpose|\bden\b|office|study|bureau|\brec\b|recreation|lounge/i],
      ['dining', /dining|salle [àa] manger|eating|breakfast/i],
      ['laundry', /la[un]{2}dry|laundry|buanderie|lavage/i],
      ['garage', /garage|carport|parking/i],
      ['service', /mech|elec|furnace|utility|water tank|\btanks?\b|sprinkler|boiler|m[ée]canique|chaufferie/i],
      ['closet', /closet|\bclo\b|w\.?i\.?c\.?|garde-?robe|wardrobe/i],
      ['storage', /storage|rangement|pantry|locker|garde-manger|cold room/i],
      ['outdoor', /balcon|porch|deck|terrace|terrasse|patio|veranda/i]
    ];
    const ROOM_LABEL = { bedroom: 'bedroom', bathroom: 'bathroom', kitchen: 'kitchen', stair: 'stair', entry: 'entrance', hallway: 'hallway', living: 'living space', dining: 'dining room', laundry: 'laundry', garage: 'garage', service: 'service room', closet: 'closet', storage: 'storage', outdoor: 'balcony or deck', other: 'room' };
    const roomType = label => { for (const [t, re] of ROOM_TYPES) if (re.test(label)) return t; return 'other'; };
    const spaces = M.all('IFCSPACE').map(s => {
      const label = (str(s.args[7]) || name(s) || str(s.args[4])).trim();
      const o = outline(M, s);
      const st = storeyOf(s.id);
      const hq = prop(s.id, ['Qto_SpaceBaseQuantities.Height', 'Qto_SpaceBaseQuantities.FinishCeilingHeight', /\.(Unbounded )?Height$/i]);
      const type = roomType(label);
      const aq = prop(s.id, ['Qto_SpaceBaseQuantities.NetFloorArea', 'Qto_SpaceBaseQuantities.GrossFloorArea', /\.(Net|Gross)?(Floor)?Area$/i]);
      return { e: s, id: s.id, guid: gid(s), label, type, storey: st, outline: o, height: hq ? mm(hq.v) : o ? mm(o.height) : null, hkey: hq ? hq.key : o ? 'height of the room shape' : '',
        area: o ? Math.round(polyArea(o.pts) * S * S / 1e4) / 100 : aq && typeof aq.v === 'number' ? Math.round(aq.v * (aq.t === 'IFCAREAMEASURE' ? S * S / 1e6 : 1) * 100) / 100 : null,
        bedroom: type === 'bedroom', hall: type === 'hallway' };
    });
    const spaceById = new Map(spaces.map(s => [s.id, s]));
    const rooms = spaces.filter(s => s.type !== 'unit' && s.type !== 'area');
    const unitSpaces = spaces.filter(s => s.type === 'unit' && s.outline);
    // the home (dwelling unit) a point sits in, where the model outlines homes as spaces named UNIT 1, UNIT 2...
    const unitName = s => (s.label.match(/^\s*(?:unit|logement|suite|apt\.?|apartment)\s*#?\s*([0-9a-z]{1,3})\s*$/i) || [])[1];
    const namedUnits = unitSpaces.filter(s => unitName(s));
    const unitAt = (pt, st) => { const u = namedUnits.find(s => (!st || s.storey === st) && inside(pt, s.outline.pts)); return u ? 'Unit ' + unitName(u).toUpperCase() : null; };
    for (const r of rooms) r.unit = r.outline ? unitAt(centroid(r.outline.pts), r.storey) : null;
    // the room at a point in plan, on one storey
    const roomAt = (pt, st) => { const c = rooms.filter(s => s.outline && (!st || s.storey === st) && inside(pt, s.outline.pts)); return c.sort((a, b) => (a.area || 1e9) - (b.area || 1e9))[0] || null; };
    // where a product sits: its space (containment, space boundary, or point in plan outline) and storey
    function locate(e) {
      let sp = spaceOf(e.id), how = sp ? 'contained in the room in the model' : '';
      const pt = apply(placementMatrix(M, M.deref(e.args[5])), [0, 0, 0]);
      let st = storeyOf(e.id);
      if (!sp && boundaries.has(e.id)) { sp = [...boundaries.get(e.id)][0]; how = 'bounds the room in the model'; }
      if (sp && spaceById.get(sp) && (spaceById.get(sp).type === 'unit' || spaceById.get(sp).type === 'area')) sp = null;
      if (!sp) {
        const cands = rooms.filter(s => s.outline && (!st || s.storey === st) && inside(pt, s.outline.pts));
        const z = mm(pt[2]);
        const hit = cands.find(s => { const st2 = storeys.find(x => x.id === s.storey); const base = st2 ? st2.elev : 0; return z >= base - 50 && z <= base + (s.height || 3000) + 600; }) || cands[0];
        if (hit) { sp = hit.id; how = 'its position falls inside the room outline'; }
      }
      if (!st && sp) st = spaceById.get(sp).storey;
      return { space: sp, storey: st, how, pt, z: mm(pt[2]) };
    }
    // A door or window sits in a wall, between two rooms or between a room and the outside. Step a little to each side of
    // its middle and see which room is there. Returns the rooms on the two sides (null = no room: outside, or not drawn).
    function sides(e, width) {
      const T = placementMatrix(M, M.deref(e.args[5]));
      const st = storeyOf(e.id);
      const w = typeof width === 'number' ? width : 0;
      const found = [null, null];
      for (const step of [350, 700, 1100]) {
        for (const k of [0, 1]) {
          if (found[k]) continue;
          const d = (k ? -1 : 1) * step / S;
          // the wall's thickness runs along the opening's local Y; some exporters use local Z for the opening direction
          const p = apply(T, [w / 2, d, 0]);
          found[k] = roomAt(p, st);
        }
      }
      return { rooms: found, storey: st, mid: apply(T, [w / 2, 0, 0]) };
    }

    // ---------- building facts ----------
    const prov = {}; // element id -> fact -> {from, note}
    const note = (el, fact, from, text) => { (prov[el] = prov[el] || {})[fact] = { from, note: text }; };
    const bid = building ? building.id : 0;
    const base = {}; const baseProv = {};
    const ov = opts.overrides || {};
    const isSet = v => v !== undefined && v !== null && v !== '';
    const setBase = (k, v, from, text) => {
      if (isSet(ov[k])) { base[k] = ov[k]; baseProv[k] = { from: 'user', note: 'You set this', was: isSet(v) ? { v, from, note: text } : null }; return; }
      if (!isSet(v)) return;
      base[k] = v; baseProv[k] = { from, note: text };
    };
    const g = building && obc(bid, 'group');
    const homeRooms = rooms.filter(r => ['bedroom', 'kitchen', 'living', 'dining', 'bathroom'].includes(r.type));
    // Project parameters (OpenBEP names, OB_...): facts about the whole project that a model can carry on its
    // building, site or project, in any property set. See docs/COMPLIANCE-REPORT.md for the list.
    const projIds = [bid, ...M.all('IFCSITE').map(e => e.id), ...M.all('IFCPROJECT').map(e => e.id)].filter(x => x !== undefined && x !== null);
    const pp1 = nm => { for (const id of projIds) { const P = props(id); for (const k in P) if (k.split('.').pop() === nm && P[k].v !== '' && P[k].v !== null && P[k].v !== undefined) return { v: P[k].v, t: P[k].t, key: k }; } };
    const ALIAS = { OB_SiteAddress: ['Project Address', 'OB_SiteAddress', 'OB_ProjectAddress'] }; // names in the OpenBEP register first, older proposals after
    // OpenBEP names put the subject first since Builder v0.85 (OB_Zoning_Zone, was OB_Zoning_Zone). A model made before still
    // carries the old names: they are read too, and the report says which to rename. Table written by tools/openbep_rename.py.
    // LEGACY-NAMES-BEGIN
    const LEGACY = {"OB_AirHandler_AirflowOutdoorMin":["OB_MinimumOutdoorAirflow"],"OB_AirHandler_AirflowSupplyDesign":["OB_DesignSupplyAirflow"],"OB_AirHandler_CapacityCoolingTotal":["OB_TotalCoolingCapacity"],"OB_AirHandler_CapacityHeating":["OB_HeatingCapacity"],"OB_AirHandler_Construction":["OB_Construction"],"OB_AirHandler_FanArrangement":["OB_FanArrangement"],"OB_AirHandler_FilterRating":["OB_FilterRating"],"OB_AirHandler_HeatRecoveryEffectiveness":["OB_HeatRecoveryEffectivenessPercent"],"OB_AirHandler_PressureStaticExternal":["OB_ExternalStaticPressure"],"OB_AirTerminal_DamperIntegral":["OB_HasIntegralDamperControl"],"OB_AirTerminal_FaceShape":["OB_Shape"],"OB_AirTerminal_FaceType":["OB_FaceType"],"OB_AirTerminal_NoiseCriterion":["OB_NoiseCriterionAtDesignFlow"],"OB_AirTerminal_Throw":["OB_ThrowLength"],"OB_Appliance_ClearanceToCombustibles":["OB_ClearanceToCombustibles"],"OB_Appliance_TemperatureSurfaceMax":["OB_SurfaceTemperatureMax"],"OB_Assembly_ASTC":["OB_ASTC"],"OB_Assembly_AcousticRating":["OB_AcousticRating"],"OB_Assembly_CombustibleConstruction":["OB_CombustibleConstruction"],"OB_Assembly_FireCompartmentBoundary":["OB_FireCompartmentBoundary"],"OB_Assembly_FireRatingFromAbove_min":["OB_FireRatingFromAbove_min"],"OB_Assembly_FireRatingFromBelow_min":["OB_FireRatingFromBelow_min"],"OB_Assembly_FireRatingFromInside_min":["OB_FireRatingFromInside_min"],"OB_Assembly_FireRatingFromOutside_min":["OB_FireRatingFromOutside_min"],"OB_Assembly_FlameSpreadRating":["OB_SurfaceFlameSpreadRating"],"OB_Assembly_STC":["OB_STC"],"OB_Asset_Barcode":["OB_BarcodeAssetLabel"],"OB_Asset_InstallationDate":["OB_InstallationDate"],"OB_Asset_OwnerIdentifier":["OB_OwnerAssetIdentifier"],"OB_Asset_SerialNumber":["OB_SerialNumber"],"OB_Asset_ServiceLifeExpected":["OB_ExpectedServiceLife"],"OB_Asset_WarrantyDuration":["OB_WarrantyDuration"],"OB_Asset_WarrantyStartDate":["OB_WarrantyStartDate"],"OB_BaggageSystem_BeltHeightTop":["OB_TopOfBeltHeight"],"OB_BaggageSystem_BeltSpeed":["OB_BaggageSystem_ConveyorSpeed"],"OB_BaggageSystem_BeltWidth":["OB_BeltWidth"],"OB_BaggageSystem_ControlZone":["OB_ControlZone"],"OB_BaggageSystem_ConveyorSectionIdentifier":["OB_ConveyorSectionID"],"OB_BaggageSystem_ConveyorSpeed":["OB_ConveyorSpeed"],"OB_BaggageSystem_Function":["OB_BaggageSystemFunction"],"OB_BaggageSystem_ThroughputDesign":["OB_DesignThroughput"],"OB_Battery_Capacity":["OB_BatteryCapacity"],"OB_Beam_FireProtection":["OB_FireProtection"],"OB_BoardingBridge_AircraftServed":["OB_AircraftServed"],"OB_BoardingBridge_CabFloorHeightRange":["OB_CabFloorHeightRange"],"OB_BoardingBridge_GateNumber":["OB_GateNumber"],"OB_BoardingBridge_GroundPower400Hz":["OB_GroundPower400Hz"],"OB_BoardingBridge_LengthExtended":["OB_ExtendedLength"],"OB_BoardingBridge_LengthRetracted":["OB_RetractedLength"],"OB_BoardingBridge_PreconditionedAir":["OB_PreconditionedAirUnit"],"OB_BoardingBridge_Type":["OB_BoardingBridgeType"],"OB_Boiler_FiringMode":["OB_FiringOperatingMode"],"OB_Boiler_OutputHeating":["OB_HeatingOutput"],"OB_Boiler_PressureRated":["OB_PressureRating"],"OB_Boiler_TemperatureSupplyDesign":["OB_DesignSupplyTemperature"],"OB_BridgeBearing_CapacityVertical":["OB_VerticalLoadCapacity"],"OB_BridgeBearing_DisplacementAccommodated":["OB_DisplacementAccommodated"],"OB_BridgeBearing_MovementLongitudinalDesign":["OB_MovementRangeLongitudinal"],"OB_BridgeBearing_MovementTransverseDesign":["OB_MovementRangeTransverse"],"OB_BridgeBearing_RotationAccommodated":["OB_RotationAccommodated"],"OB_BridgeBearing_SettingTemperaturePreset":["OB_SettingTemperaturePreset"],"OB_Bridge_InspectionElementReference":["OB_InspectionElementReference"],"OB_Bridge_LoadLiveDesignCode":["OB_DesignCodeAndLiveLoad"],"OB_Bridge_Prestressing":["OB_Prestressing"],"OB_Bridge_ScourProtection":["OB_ScourProtection"],"OB_Bridge_StructureNumber":["OB_StructureNumber"],"OB_Bridge_WearingSurfaceWaterproofing":["OB_WearingSurfaceWaterproofing"],"OB_Building_AirChangesAt50Pa":["OB_AirChangesAt50Pa"],"OB_Building_Area":["OB_BuildingArea","OB_BuildingArea_m2"],"OB_Building_DwellingUnit":["OB_DwellingUnit"],"OB_Building_DwellingUnits":["OB_DwellingUnits"],"OB_Building_Height":["OB_BuildingHeight"],"OB_Building_Identifier":["OB_BuildingIdentifier"],"OB_Building_SmokeAlarmsModelled":["OB_SmokeAlarmsModelled"],"OB_Building_StoreyAboveGrade":["OB_StoreyAboveGrade"],"OB_Building_StoreysAboveGrade":["OB_StoreysAboveGrade"],"OB_Building_SuiteSecondary":["OB_SecondarySuite"],"OB_Cable_Insulation":["OB_CableInsulation"],"OB_Catenary_ContactWireHeight":["OB_ContactWireHeight"],"OB_Catenary_ElectricalClearance":["OB_ElectricalClearance"],"OB_Catenary_PoleHeight":["OB_PoleHeight"],"OB_Catenary_PoleStrength":["OB_PoleStrength"],"OB_Catenary_Stagger":["OB_Stagger"],"OB_Catenary_SupportType":["OB_SupportType"],"OB_Catenary_SystemHeight":["OB_SystemHeight"],"OB_Ceiling_Accessible":["OB_AccessibleCeiling"],"OB_Ceiling_Finish":["OB_Finish"],"OB_Ceiling_GypsumType":["OB_GypsumType"],"OB_Ceiling_SoundAbsorption":["OB_SoundAbsorption"],"OB_Ceiling_System":["OB_CeilingSystem"],"OB_Chamber_CoverFrame":["OB_CoverFrame"],"OB_Chamber_Depth":["OB_Depth"],"OB_Chamber_DropStructure":["OB_DropStructure"],"OB_Chamber_ElevationInvert":["OB_InvertElevation"],"OB_Chamber_ElevationRim":["OB_RimCoverElevation"],"OB_Chamber_LengthDiameter":["OB_ChamberLength"],"OB_Chamber_Steps":["OB_HasStepsLadder"],"OB_Chamber_Width":["OB_ChamberWidth"],"OB_Chiller_CapacityCooling":["OB_CoolingCapacity"],"OB_Chiller_EfficiencyFullLoad":["OB_FullLoadEfficiency"],"OB_Chiller_EfficiencyPartLoad":["OB_PartLoadEfficiency"],"OB_Chiller_HeatRejectionRate":["OB_HeatRejectionRate"],"OB_Chiller_PowerInput":["OB_InputPower"],"OB_Chiller_Refrigerant":["OB_Refrigerant"],"OB_Circuit_Designation":["OB_CircuitDesignation"],"OB_Closure_FireProtectionRating_min":["OB_FireProtectionRating_min"],"OB_Code_Applicable":["OB_ApplicableCode"],"OB_Code_MajorOccupancy":["OB_MajorOccupancy"],"OB_Code_Part":["OB_CodePart"],"OB_Code_Sprinklered":["OB_Sprinklered"],"OB_CommunicationDevice_NetworkReference":["OB_NetworkHeadEndReference"],"OB_CommunicationDevice_PowerSource":["OB_PowerSource"],"OB_CommunicationDevice_SecurityZone":["OB_SecurityZone"],"OB_CommunicationDevice_VideoResolution":["OB_VideoResolution"],"OB_Concrete_Cover":["OB_ConcreteCover"],"OB_Concrete_ExposureClass":["OB_ConcreteExposureClass"],"OB_Concrete_ReinforcementRatio":["OB_ReinforcementRatio"],"OB_Conductor_Ampacity":["OB_Ampacity"],"OB_Conductor_ClearanceGroundMin":["OB_MinimumClearanceToGround"],"OB_Conductor_CountPerPhase":["OB_ConductorsPerPhase"],"OB_Conductor_InsulatorString":["OB_InsulatorString"],"OB_Conductor_Phase":["OB_ElectricalPhase"],"OB_Conductor_SagDesign":["OB_DesignSag"],"OB_Conductor_TensionDesign":["OB_DesignTension"],"OB_Conductor_TypeSize":["OB_ConductorTypeAndSize"],"OB_ControlPanel_Function":["OB_ProtectionOrControlFunction"],"OB_CoolingTower_CapacityHeatRejection":["OB_HeatRejectionCapacity"],"OB_CoolingTower_CellCount":["OB_NumberOfCells"],"OB_CoolingTower_CircuitType":["OB_CircuitType"],"OB_CoolingTower_FlowMakeUpWater":["OB_MakeUpWaterRequirement"],"OB_CoolingTower_TemperatureWetBulbDesign":["OB_DesignWetBulbTemperature"],"OB_Culvert_DepthClear":["OB_CulvertClearDepth"],"OB_Culvert_WidthInternal":["OB_CulvertInternalWidth"],"OB_CurtainWall_System":["OB_CurtainWallSystem"],"OB_Damper_AccessDoor":["OB_AccessDoorProvided"],"OB_Damper_Actuation":["OB_ActuationOperation"],"OB_Damper_AirflowNominal":["OB_NominalAirflow"],"OB_Damper_FireResistanceRating":["OB_FireResistanceRating"],"OB_Damper_LeakageClosed":["OB_LeakageWhenClosed"],"OB_Damper_RatingDynamicStatic":["OB_DynamicStaticRating"],"OB_Damper_TemperatureRelease":["OB_ReleaseTemperature"],"OB_Door_BarrierFree":["OB_BarrierFree"],"OB_Door_FireExit":["OB_FireExit"],"OB_Door_ForcedEntryResistant":["OB_ForcedEntryResistant"],"OB_Door_GlazingArea":["OB_GlazedArea"],"OB_Door_HardwareSet":["OB_HardwareSet"],"OB_Door_HoldOpenDevice":["OB_HoldOpenDevice"],"OB_Door_LeafMaterial":["OB_LeafMaterial"],"OB_Door_OperationType":["OB_OperationType"],"OB_Door_SecurityRating":["OB_SecurityRating"],"OB_Door_SelfClosing":["OB_SelfClosing"],"OB_Door_SmokeStop":["OB_SmokeStop"],"OB_Door_ThresholdHeight":["OB_ThresholdHeight"],"OB_Door_Weatherstripped":["OB_Weatherstripped"],"OB_Door_WidthClear":["OB_ClearOpeningWidth","OB_ClearWidth","OB_Door_ClearWidth"],"OB_DuctBank_DuctArrangement":["OB_DuctArrangement"],"OB_DuctBank_SpareDuctCount":["OB_SpareDucts"],"OB_Duct_PressureClass":["OB_PressureClass"],"OB_Duct_SealClass":["OB_SealLeakageClass"],"OB_Duct_SectionShape":["OB_CrossSectionShape"],"OB_Earthworks_VolumeCutFill":["OB_CutFillVolumes"],"OB_Element_AlignmentReference":["OB_ReferenceAlignment"],"OB_Element_BarrierFree":["OB_BarrierFreeFeatures"],"OB_Element_CarbonEmbodied":["OB_EmbodiedCarbon"],"OB_Element_ChainageRange":["OB_StationChainageRange"],"OB_Element_ContentRecycled":["OB_RecycledContent"],"OB_Element_DepthBurial":["OB_BurialDepth"],"OB_Element_EPDReference":["OB_EPDReference"],"OB_Element_FabricationMark":["OB_PieceFabricationMark"],"OB_Element_FinishColour":["OB_FinishColour"],"OB_Element_FireResistanceRating_min":["OB_FireResistanceRating_min"],"OB_Element_GISFeatureIdentifier":["OB_GISFeatureIdentifier"],"OB_Element_InfoSource":["OB_InfoSource"],"OB_Element_InfoStatus":["OB_InfoStatus"],"OB_Element_MassGross":["OB_Element_WeightGross"],"OB_Element_MountingType":["OB_MountingType"],"OB_Element_PositionAccuracy":["OB_PositionalAccuracy"],"OB_Element_Prefabricated":["OB_Prefabricated"],"OB_Element_SpecificationSection":["OB_SpecificationSection"],"OB_Element_StampedBy":["OB_StampedBy"],"OB_Element_StampedDate":["OB_StampedDate"],"OB_Element_SupplyInstallResponsibility":["OB_SupplyInstallResponsibility"],"OB_Element_VoltageRatedMax":["OB_RatedMaximumVoltage"],"OB_Element_VoltageSystemNominal":["OB_NominalSystemVoltage"],"OB_Element_WeightGross":["OB_GrossWeight"],"OB_Elevator_CarDepthClear":["OB_CarClearDepth"],"OB_Elevator_CarHeightClear":["OB_CarClearHeight"],"OB_Elevator_CarLoadRated":["OB_Elevator_LoadRated"],"OB_Elevator_CarSpeedRated":["OB_Elevator_SpeedRated"],"OB_Elevator_CarWidthClear":["OB_CarClearWidth"],"OB_Elevator_FirefighterUse":["OB_FirefightersElevator"],"OB_Elevator_LoadRated":["OB_RatedLoad"],"OB_Elevator_PassengersRated":["OB_RatedPassengers"],"OB_Elevator_RegulatorNumber":["OB_RegulatorDeviceNumber"],"OB_Elevator_SpeedRated":["OB_RatedSpeed"],"OB_Elevator_StopsOpenings":["OB_StopsOpenings"],"OB_Equipment_AutomationReference":["OB_BuildingAutomationReference"],"OB_Equipment_DepthWater":["OB_WaterDepth"],"OB_Equipment_DriveType":["OB_DriveType"],"OB_Equipment_EfficiencyThermal":["OB_ThermalEfficiencyPercent"],"OB_Equipment_EmergencyPower":["OB_OnEmergencyLifeSafetyPower"],"OB_Equipment_EnergySource":["OB_EnergySourceFuel"],"OB_Equipment_HeatGain":["OB_HeatGainToSpace"],"OB_Equipment_InputRating":["OB_InputRating"],"OB_Equipment_PowerMotorNameplate":["OB_MotorNameplatePower"],"OB_Equipment_UtilityConnections":["OB_UtilityConnections"],"OB_ExteriorWall_CladdingCombustible":["OB_CombustibleCladding"],"OB_ExteriorWall_DistanceLimiting":["OB_LimitingDistance","OB_LimitingDistance_m"],"OB_Fan_CapacityControl":["OB_CapacityControl"],"OB_Fan_PowerMotor":["OB_FanMotorPower"],"OB_Fan_PressureStatic":["OB_StaticPressure"],"OB_Fan_SpeedNominal":["OB_NominalSpeedRpm"],"OB_Fenestration_AirInfiltrationRate":["OB_AirLeakageRate_Lsm2","OB_Fenestration_AirLeakageRate"],"OB_Fenestration_AirLeakageRate":["OB_AirLeakageRate"],"OB_Fenestration_FrameMaterial":["OB_FrameMaterial"],"OB_Fenestration_GlazingBirdFriendly":["OB_BirdFriendlyGlazing"],"OB_Fenestration_GlazingMakeUp":["OB_GlazingMakeUp"],"OB_Fenestration_PerformanceClass":["OB_PerformanceClass"],"OB_FireAlarmDevice_DetectorType":["OB_DetectorType"],"OB_FireAlarmDevice_SignalAudiblePattern":["OB_AudibleSignalPattern"],"OB_FireAlarm_DetectionSetPoint":["OB_DetectionSetPoint"],"OB_FireAlarm_DeviceAddress":["OB_DeviceAddress"],"OB_FireAlarm_Listing":["OB_DetectorListing","OB_ListingCertification"],"OB_FireAlarm_VisualSignalIntensity":["OB_VisualSignalIntensity"],"OB_FireProtection_CoverageArea":["OB_CoverageArea"],"OB_Floor_FramingSpacing":["OB_FramingSpacing"],"OB_Floor_GypsumType":["OB_GypsumType"],"OB_Floor_IIC":["OB_IIC"],"OB_Floor_LoadLiveDesign":["OB_DesignLiveLoad"],"OB_Floor_LoadLiveSpecified":["OB_Floor_LoadLiveDesign"],"OB_Floor_ResistanceSlip":["OB_SlipResistance"],"OB_Floor_SeparatesSuites":["OB_SeparatesSuites"],"OB_Floor_SoilGasBarrier":["OB_SoilGasBarrier"],"OB_Footing_DepthFrostProtection":["OB_FrostProtectionDepth"],"OB_Footing_ResistanceBearingDesign":["OB_DesignBearingResistance"],"OB_Footing_ResistanceBearingFactored":["OB_Footing_ResistanceBearingDesign"],"OB_Furniture_BuiltIn":["OB_BuiltIn"],"OB_Furniture_DimensionsNominal":["OB_NominalDimensions"],"OB_Furniture_SeismicRestraint":["OB_SeismicRestraint"],"OB_Generator_Efficiency":["OB_GeneratorEfficiencyPercent"],"OB_Generator_FuelAutonomy":["OB_FuelAutonomyHours"],"OB_Generator_FuelTankCapacity":["OB_FuelTankCapacity"],"OB_Generator_OutputRated":["OB_RatedOutput"],"OB_Grounding_ResistanceMeasured":["OB_MeasuredGroundResistance"],"OB_Guard_Climbable":["OB_Climbable"],"OB_Guard_InfillOpeningMax":["OB_Guard_InfillMaxOpening","OB_InfillMaxOpening"],"OB_Guard_InfillType":["OB_InfillType"],"OB_Guard_LoadLineDesign":["OB_DesignLineLoad"],"OB_Guard_LoadLineHorizontal":["OB_DesignLoad_kNm","OB_Guard_LoadLineDesign"],"OB_HVEquipment_BasicInsulationLevel":["OB_BasicInsulationLevel"],"OB_HVEquipment_ClearancePhaseGround":["OB_PhaseToGroundClearance"],"OB_HVEquipment_CurrentWithstandShortTimeRated":["OB_ShortTimeWithstandCurrent"],"OB_HVEquipment_GasMass":["OB_HVEquipment_InsulatingGasMass"],"OB_HVEquipment_InsulatingGasMass":["OB_InsulatingGasMass"],"OB_HVEquipment_InsulatingMedium":["OB_InsulatingMedium"],"OB_HVEquipment_PhaseSpacing":["OB_PhaseSpacing"],"OB_Handrail_Diameter":["OB_HandrailDiameter"],"OB_HeatExchanger_CapacityHeatTransfer":["OB_HeatTransferCapacity"],"OB_HeatExchanger_FlowArrangement":["OB_FlowArrangement"],"OB_HeatExchanger_FlowPrimaryDesign":["OB_DesignFlowPrimary"],"OB_HeatExchanger_FlowSecondaryDesign":["OB_DesignFlowSecondary"],"OB_HeatExchanger_PlateCount":["OB_NumberOfPlates"],"OB_InstrumentTransformer_AccuracyClass":["OB_AccuracyClass"],"OB_InstrumentTransformer_TransformationRatio":["OB_TransformationRatio"],"OB_Luminaire_CatalogueNumber":["OB_CatalogueArticleNumber"],"OB_Luminaire_ColourRenderingIndex":["OB_ColourRenderingIndex"],"OB_Luminaire_EmergencyLightingType":["OB_EmergencySecurityLightingType"],"OB_Luminaire_IPRating":["OB_IPRating"],"OB_Luminaire_LightSourceCount":["OB_NumberOfLightSources"],"OB_Luminaire_LightSourceType":["OB_LampLightSourceType"],"OB_Luminaire_Placing":["OB_Placing"],"OB_Material_PermeanceVapour":["OB_VapourPermeance"],"OB_OverheadLine_SpanLength":["OB_SpanLength"],"OB_Panelboard_Main":["OB_MainBoard"],"OB_Parking_StallCount":["OB_ParkingStalls"],"OB_Parking_Use":["OB_ParkingUse"],"OB_PavementLayer_Function":["OB_LayerFunction"],"OB_PavementLayer_Mass":["OB_LayerMass"],"OB_PavementLayer_MassTotal":["OB_PavementLayer_Mass"],"OB_PavementLayer_MixSpecification":["OB_MixMaterialSpecification"],"OB_PavementLayer_Thickness":["OB_LayerThickness"],"OB_PavementLayer_Volume":["OB_LayerVolume"],"OB_Pavement_CurbType":["OB_CurbType"],"OB_Pavement_Marking":["OB_PavementMarking"],"OB_Pavement_RoughnessHandover":["OB_RoughnessIRIAtHandover"],"OB_Pavement_SlopeCross":["OB_CrossSlopePercent"],"OB_Pavement_Thickness":["OB_PavementThickness"],"OB_Pavement_Type":["OB_PavementType"],"OB_Pile_DiameterSection":["OB_DiameterSection"],"OB_Pile_InstallationRecord":["OB_InstallationRecord"],"OB_Pile_ResistanceAxialDesign":["OB_DesignAxialResistance"],"OB_Pipe_JointType":["OB_JointType"],"OB_Pipe_PressureWorking":["OB_WorkingPressureRating"],"OB_Platform_EdgeOffsetTrack":["OB_EdgeOffsetFromTrack"],"OB_Platform_HeightAboveRail":["OB_PlatformHeightAboveRail"],"OB_Platform_Length":["OB_PlatformLength"],"OB_Platform_TactileWarningSurface":["OB_TactileWarningSurface"],"OB_PlumbingFixture_BarrierFree":["OB_BarrierFreeFixture"],"OB_PlumbingFixture_FlowRate":["OB_FixtureFlowRate"],"OB_PlumbingFixture_FlushVolume":["OB_FlushVolume"],"OB_PlumbingFixture_LengthNominal":["OB_NominalLength"],"OB_PlumbingFixture_WidthNominal":["OB_NominalWidth"],"OB_PowerTransformer_CoolingClass":["OB_CoolingClass"],"OB_PowerTransformer_InsulatingLiquidVolume":["OB_InsulatingLiquidVolume"],"OB_PowerTransformer_PowerRatedByCoolingMode":["OB_RatedPowerByCoolingMode"],"OB_PowerTransformer_SoundPressureLevel":["OB_SoundPressureLevelDBA"],"OB_PowerTransformer_SwitchingImpulseLevel":["OB_SwitchingImpulseLevel"],"OB_PowerTransformer_TapChanger":["OB_TapChanger"],"OB_PowerTransformer_WindingVoltages":["OB_WindingVoltages"],"OB_Pump_BaseType":["OB_BaseType"],"OB_Pump_ConnectionSize":["OB_ConnectionSize"],"OB_Pump_DriveConnectionType":["OB_DriveConnectionType"],"OB_Pump_HeadDesign":["OB_DesignHead"],"OB_Pump_VariableFrequencyDrive":["OB_VariableFrequencyDrive"],"OB_Raceway_Cover":["OB_HasCover"],"OB_Raceway_FillRatio":["OB_FillRatioPercent"],"OB_Raceway_Type":["OB_TrayConduitType"],"OB_RailSignal_AspectCount":["OB_NumberOfLampsAspects"],"OB_RailSignal_DistanceSightingRequired":["OB_RequiredSightingDistance"],"OB_RailSignal_SpeedApproach":["OB_ApproachSpeed"],"OB_RailSignal_SpeedOnApproach":["OB_RailSignal_SpeedApproach"],"OB_RailSignal_Type":["OB_SignalType"],"OB_Ramp_ResistanceSlip":["OB_SlipResistance"],"OB_Rebar_Coating":["OB_BarCoating"],"OB_Rebar_Grade":["OB_ReinforcementGrade"],"OB_Rebar_Mass":["OB_Rebar_MassTotal"],"OB_Rebar_MassTotal":["OB_TotalMass"],"OB_Receptacle_Configuration":["OB_CSAConfiguration"],"OB_RetainingWall_Drainage":["OB_DrainageProvisions"],"OB_RetainingWall_System":["OB_WallSystem"],"OB_RightOfWay_LandRight":["OB_LandRight"],"OB_RightOfWay_LotNumber":["OB_LotNumber"],"OB_RightOfWay_VegetationClass":["OB_VegetationManagementClass"],"OB_RightOfWay_Width":["OB_RightOfWayWidth"],"OB_RoadBarrier_EndTerminal":["OB_EndTerminal"],"OB_RoadBarrier_Moveable":["OB_MoveableTemporary"],"OB_RoadBarrier_PostSpacing":["OB_PostSpacing"],"OB_RoadBarrier_SystemTestLevel":["OB_BarrierSystemTestLevel"],"OB_RoadBarrier_TransitionSection":["OB_TransitionSection"],"OB_Road_LaneWidth":["OB_LaneWidth"],"OB_Road_SpeedDesign":["OB_DesignSpeed"],"OB_Road_SpeedGeometricDesign":["OB_Road_SpeedDesign"],"OB_Roof_FramingSpacing":["OB_FramingSpacing"],"OB_Roof_MembraneSystem":["OB_RoofingMembraneSystem"],"OB_Roof_SolarReflectanceIndex":["OB_SolarReflectanceIndex"],"OB_Room_AirflowOutdoor":["OB_OutdoorAirVentilation"],"OB_Room_AreaFloorGross":["OB_GrossFloorArea"],"OB_Room_AreaProgram":["OB_ProgramArea"],"OB_Room_Classification":["OB_SpaceClassification"],"OB_Room_DepthWater":["OB_WaterDepth"],"OB_Room_FireGrowthRate":["OB_FireGrowthRate"],"OB_Room_FireLoadDensity":["OB_FireLoadDensity"],"OB_Room_IlluminanceMaintained":["OB_Room_IlluminanceRequired"],"OB_Room_IlluminanceRequired":["OB_RequiredIlluminance"],"OB_Room_OccupantLoad":["OB_OccupantLoad"],"OB_Room_SetPointCooling":["OB_CoolingSetPoint"],"OB_Room_SetPointHeating":["OB_HeatingSetPoint"],"OB_Room_Sleeping":["OB_SleepingRoom"],"OB_Room_Suite":["OB_SuiteId"],"OB_Room_Use":["OB_RoomUse"],"OB_Room_WidthClear":["OB_ClearWidth","OB_Room_ClearWidth"],"OB_Sign_Category":["OB_SignCategory"],"OB_Sign_Height":["OB_SignHeight"],"OB_Sign_Message":["OB_LegendMessage"],"OB_Sign_RetroreflectiveSheeting":["OB_RetroreflectiveSheeting"],"OB_Sign_StandardCode":["OB_StandardSignCode"],"OB_Sign_TactileBraille":["OB_TactileBraille"],"OB_Sign_Width":["OB_SignWidth"],"OB_Site_Area":["OB_LotArea_m2","OB_SiteArea"],"OB_Site_CoordinateReferenceSystem":["OB_CoordinateReferenceSystem"],"OB_Site_ElevationGrade":["OB_GradeElevation","OB_GradeElevation_mm"],"OB_Site_FireStationDriveTime":["OB_FireStationDriveTime"],"OB_Site_GeotechnicalReport":["OB_GeotechnicalReport"],"OB_Site_Identifier":["OB_SiteIdentifier"],"OB_Site_Municipality":["OB_Municipality"],"OB_Site_Region":["OB_ProvinceTerritory","OB_Site_ProvinceTerritory"],"OB_Site_SurveySourceDate":["OB_SurveySourceAndDate"],"OB_SmokeAlarm_Interconected":["OB_Interconected"],"OB_SmokeAlarm_Interconnected":["OB_Interconnected"],"OB_Sprinkler_HazardClassification":["OB_HazardClassification"],"OB_Sprinkler_KFactor":["OB_KFactor"],"OB_Sprinkler_Response":["OB_Response"],"OB_Sprinkler_ResponseTimeIndex":["OB_ResponseTimeIndex"],"OB_Sprinkler_TemperatureRating":["OB_TemperatureRating"],"OB_Sprinkler_Type":["OB_SprinklerType"],"OB_Stair_Headroom":["OB_Headroom"],"OB_Stair_NonSlipSurface":["OB_NonSlipSurface"],"OB_Stair_PartOfExit":["OB_PartOfAnExit"],"OB_Stair_ResistanceSlip":["OB_SlipResistance"],"OB_Structure_CorrosionProtection":["OB_CoatingCorrosionProtection"],"OB_Structure_DelegatedDesign":["OB_DelegatedDesign"],"OB_Structure_Span":["OB_Span"],"OB_Substation_BayDesignation":["OB_BayDesignation"],"OB_Substation_SingleLineDiagramReference":["OB_SingleLineDiagramReference"],"OB_Substation_VoltageControl":["OB_ControlVoltage"],"OB_SurgeArrester_VoltageOperatingContinuousMax":["OB_MaximumContinuousOperatingVoltage"],"OB_Switchgear_CurrentBreakingShortCircuitRated":["OB_ShortCircuitBreakingCurrent"],"OB_Switchgear_CurrentContinuousRated":["OB_RatedContinuousCurrent"],"OB_Switchgear_OperatingMechanism":["OB_OperatingMechanism"],"OB_TerminalUnit_AirflowRange":["OB_MinimumMaximumAirflow"],"OB_TerminalUnit_FanPowered":["OB_FanPowered"],"OB_TerminalUnit_InletSize":["OB_InletSize"],"OB_TerminalUnit_ReheatType":["OB_ReheatType"],"OB_Tower_FoundationType":["OB_LineFoundationType"],"OB_Tower_Height":["OB_StructureHeight"],"OB_Tower_LineAngle":["OB_LineAngle"],"OB_Tower_Type":["OB_LineStructureType"],"OB_Track_BallastDepth":["OB_BallastDepth"],"OB_Track_Ballasted":["OB_BallastedTrack"],"OB_Track_Cant":["OB_Cant"],"OB_Track_ContinuousWeldedRail":["OB_ContinuousWeldedRail"],"OB_Track_FasteningSystem":["OB_FasteningSystem"],"OB_Track_Gauge":["OB_TrackGauge"],"OB_Track_Identifier":["OB_TrackIdentifier"],"OB_Track_RailSection":["OB_RailSection"],"OB_Track_SpeedLine":["OB_LineSpeed"],"OB_Track_SpeedLineMax":["OB_Track_SpeedLine"],"OB_Track_TieSpacing":["OB_TieSpacing"],"OB_Track_TieType":["OB_TieSleeperType"],"OB_Transformer_Efficiency":["OB_EfficiencyPercent"],"OB_Transformer_ImpedanceShortCircuit":["OB_ShortCircuitImpedance"],"OB_Transformer_PowerApparentRated":["OB_RatedApparentPower"],"OB_Transformer_Type":["OB_Type"],"OB_Transformer_VectorGroup":["OB_VectorGroup"],"OB_Transformer_VoltagePrimary":["OB_PrimaryVoltage"],"OB_Transformer_VoltageSecondary":["OB_SecondaryVoltage"],"OB_Tunnel_DiameterInternal":["OB_InternalDiameter"],"OB_Tunnel_GasketWaterproofing":["OB_GasketWaterproofing"],"OB_Tunnel_LiningThickness":["OB_LiningThickness"],"OB_Tunnel_RingSegmentType":["OB_RingSegmentType"],"OB_Turnout_Hand":["OB_Hand"],"OB_Turnout_PointMachineCount":["OB_PointMachines"],"OB_Turnout_RadiusDiverging":["OB_DivergingRadius"],"OB_Turnout_SpeedDiverging":["OB_DivergingSpeed"],"OB_Turnout_SpeedDivergingMax":["OB_Turnout_SpeedDiverging"],"OB_Turnout_SwitchHeater":["OB_SwitchHeater"],"OB_Turnout_Type":["OB_TurnoutType"],"OB_Utility_BeddingClass":["OB_BeddingClass"],"OB_Utility_DepthCover":["OB_DepthOfCover"],"OB_Utility_PipeClass":["OB_PipeClass"],"OB_Utility_ServiceType":["OB_UtilityService"],"OB_Utility_StructureFromTo":["OB_FromToStructure"],"OB_Valve_BackflowPreventionType":["OB_BackflowPreventionType"],"OB_Valve_FlowCoefficient":["OB_FlowCoefficient"],"OB_Valve_Mechanism":["OB_ValveMechanism"],"OB_Valve_NormallyOpen":["OB_NormallyOpen"],"OB_Valve_Operation":["OB_Operation"],"OB_Valve_PressureWorkingTest":["OB_WorkingTestPressure"],"OB_View_DrawingSet":["OB_ViewSet"],"OB_View_Type":["OB_ViewType"],"OB_Wall_ExtendsToStructure":["OB_ExtendsToStructure"],"OB_Wall_FireRatingBaseJoint_min":["OB_FireRatingBaseJoint_min"],"OB_Wall_FireRatingHeadJoint_min":["OB_FireRatingHeadJoint_min"],"OB_Wall_FramingSpacing":["OB_FramingSpacing"],"OB_Wall_GypsumType":["OB_GypsumType"],"OB_Wall_SeparatesSuites":["OB_SeparatesSuites"],"OB_WaterHeater_CapacityStorage":["OB_StorageCapacity"],"OB_WaterHeater_RecoveryRate":["OB_RecoveryRate"],"OB_WaterHeater_SetPointStorage":["OB_StorageSetPoint"],"OB_Window_Egress":["OB_EgressWindow"],"OB_Window_ForcedEntryResistant":["OB_ForcedEntryResistant"],"OB_Window_OpeningClearArea":["OB_ClearOpeningArea","OB_Window_ClearOpeningArea"],"OB_Window_OpeningClearDimensionMin":["OB_ClearOpeningMinDimension","OB_Window_ClearOpeningMinDimension"],"OB_Window_OperationPartitioning":["OB_OperationPartitioning"],"OB_WiringDevice_GangCount":["OB_NumberOfGangs"],"OB_WiringDevice_GroundFaultProtected":["OB_GroundFaultProtected"],"OB_WiringDevice_SocketCount":["OB_NumberOfSockets"],"OB_WiringDevice_SwitchFunction":["OB_SwitchFunction"],"OB_Zone_Area":["OB_ZoneArea"],"OB_Zone_MemberSpaces":["OB_MemberSpaces"],"OB_Zone_Type":["OB_ZoneType"],"OB_Zoning_Bylaw":["OB_ZoningBylaw"],"OB_Zoning_DwellingUnitsMax":["OB_DwellingUnitsMax"],"OB_Zoning_DwellingUnitsMin":["OB_DwellingUnitsMin"],"OB_Zoning_HeightMax":["OB_HeightMax","OB_MaxBuildingHeight_m"],"OB_Zoning_LotCoverageMax":["OB_LotCoverageMax","OB_MaxLotCoverage_pct"],"OB_Zoning_LotCoverageMin":["OB_LotCoverageMin"],"OB_Zoning_SetbackFront":["OB_FrontSetback_m","OB_SetbackFront"],"OB_Zoning_SetbackRear":["OB_RearSetback_m","OB_SetbackRear"],"OB_Zoning_SetbackSide":["OB_SetbackSide","OB_SideSetback_m"],"OB_Zoning_StoreysMax":["OB_MaxStoreys","OB_StoreysMax"],"OB_Zoning_StoreysMin":["OB_StoreysMin"],"OB_Zoning_Uses":["OB_ZoneUses"],"OB_Zoning_Zone":["OB_ZoneCode"]};
    // LEGACY-NAMES-END
    const oldNames = new Map();
    const pp = nm => { for (const n of ALIAS[nm] || [nm]) { const r = pp1(n); if (r) return r; } for (const o of LEGACY[nm] || []) { const r = pp1(o); if (r) { oldNames.set(o, nm); return r; } } };
    const yes = v => v === true || v === 1 || /^(true|yes|oui|1|\.t\.)$/i.test(String(v).trim());
    const ppMO = pp('OB_Code_MajorOccupancy');
    const ppG = ppMO && (/\b([A-F][1-4]?)\b/.exec(String(ppMO.v).replace(/group|groupe/i, '').trim().toUpperCase()) || /resid/i.test(ppMO.v) && [0, 'C'] || [])[1];
    if (!g && ppG) setBase('group', ppG, 'obc', ppMO.key + ' on the project');
    else if (g) setBase('group', g, 'obc', 'OpenBuildingCode.group on the building');
    else if (homeRooms.length) setBase('group', 'C', 'derived', `Residential (Group C): the rooms are those of homes (${[...new Set(homeRooms.map(r => ROOM_LABEL[r.type]))].join(', ')})`);
    else setBase('group', 'C', 'assumed', 'Assumed residential (Group C): the model does not name its rooms');
    setBase('occupancy', base.group === 'C' ? 'residential' : ['F1', 'F2', 'F3'].includes(base.group) ? 'industrial' : 'other', 'derived', 'From the major occupancy group');

    // how many homes: a property, a name that says so (duplex, fourplex...), home outlines, or one kitchen per home
    const fullName = ((building ? name(building) : '') + ' ' + (fileName || '')).replace(/[_-]+/g, ' ');
    const KIND = [[/six ?plex|6 ?plex/i, 6, 'sixplex'], [/five ?plex|5 ?plex/i, 5, 'fiveplex'], [/four ?plex|quad(ru)?plex|4 ?plex/i, 4, 'fourplex'], [/tri ?plex|3 ?plex/i, 3, 'triplex'], [/duplex|semi[- ]?detached|jumel/i, 2, 'duplex'],
      [/row ?house|town ?house|town ?home|maison en rang[ée]e/i, 0, 'row of houses'], [/\badu\b|accessory dwelling|laneway|garden suite|coach house|tiny house/i, 1, 'accessory dwelling'], [/house|maison|bungalow|cottage|chalet/i, 1, 'house']];
    const kindHit = KIND.find(k => k[0].test(fullName));
    const unitNames = [...new Set(namedUnits.map(u => unitName(u).toUpperCase()))];
    const kitchens = rooms.filter(r => r.type === 'kitchen').length;
    const ppDU = pp('OB_Building_DwellingUnits');
    const du = building && obc(bid, 'dwelling_units');
    if (typeof du === 'number') setBase('dwelling_units', du, 'obc', 'OpenBuildingCode.dwelling_units on the building');
    else if (ppDU && Number(ppDU.v) > 0) setBase('dwelling_units', Number(ppDU.v), 'obc', ppDU.key + ' on the project');
    else if (kindHit && kindHit[1] > 0) setBase('dwelling_units', kindHit[1], 'derived', `The model is named a ${kindHit[2]}`);
    else if (kindHit) setBase('dwelling_units', Math.max(2, unitNames.length, kitchens), 'derived', `The model is named a ${kindHit[2]}${Math.max(unitNames.length, kitchens) > 2 ? `, and ${unitNames.length > kitchens ? unitNames.length + ' homes are outlined' : kitchens + ' rooms are kitchens'}` : ': at least 2 homes'}`);
    else if (unitNames.length) setBase('dwelling_units', unitNames.length, 'derived', `${unitNames.length} home${unitNames.length > 1 ? 's are' : ' is'} outlined in the model (${unitNames.map(u => 'Unit ' + u).join(', ')})`);
    else if (kitchens) setBase('dwelling_units', kitchens, 'derived', `${kitchens} room${kitchens > 1 ? 's are kitchens' : ' is a kitchen'}: one kitchen per home`);
    else setBase('dwelling_units', 1, 'assumed', 'Assumed one home: the model does not say how many');
    const ppSS = pp('OB_Building_SecondarySuite');
    const ss = building && obc(bid, 'secondary_suite') !== undefined ? obc(bid, 'secondary_suite') : ppSS ? yes(ppSS.v) : undefined;
    setBase('secondary_suite', ss === undefined ? false : !!ss, ss === undefined ? 'assumed' : 'obc', ss === undefined ? 'Assumed none' : ppSS && !(building && obc(bid, 'secondary_suite') !== undefined) ? ppSS.key + ' on the project' : 'OpenBuildingCode.secondary_suite');
    if (base.secondary_suite && base.dwelling_units !== 2) { base.dwelling_units = 2; baseProv.dwelling_units = { from: 'derived', note: 'A house with a secondary suite holds two homes' }; }
    const ih = building && obc(bid, 'is_house');
    if (ih !== undefined) setBase('is_house', !!ih, 'obc', 'OpenBuildingCode.is_house on the building');
    else setBase('is_house', base.dwelling_units === 1 || (base.dwelling_units === 2 && base.secondary_suite === true), 'derived', base.dwelling_units === 1 ? 'One home' : base.secondary_suite ? 'A house with a secondary suite' : `${base.dwelling_units} homes: not a single house`);
    setBase('serves_one_home', base.is_house && !base.secondary_suite, 'derived', base.is_house && !base.secondary_suite ? 'The building is one home' : 'The building holds more than one home');
    setBase('homes_served', base.is_house ? (base.secondary_suite ? 2 : 1) : base.dwelling_units, 'derived', 'Homes in the building');
    const spk = building && prop(bid, ['Pset_BuildingCommon.SprinklerProtection', 'OpenBuildingCode.sprinklered', 'OpenBEP.OB_Code_Sprinklered']);
    setBase('sprinklered', spk ? !!spk.v : /sprinkler/i.test(rooms.map(r => r.label).join(' ')) ? true : false, spk ? 'ifc' : /sprinkler/i.test(rooms.map(r => r.label).join(' ')) ? 'derived' : 'assumed', spk ? spk.key + ' on the building' : /sprinkler/i.test(rooms.map(r => r.label).join(' ')) ? 'The model has a sprinkler room' : 'Assumed not sprinklered: the model does not say');
    setBase('service_only', false, 'assumed', 'Assumed the stairs serve living space, not only service rooms');

    // floors people use: levels that hold rooms, doors, windows or stairs (Revit also exports datum levels as storeys)
    const holds = new Map();
    for (const e of [...rooms.map(r => r.e), ...M.all('IFCDOOR', 'IFCWINDOW', 'IFCSTAIR', 'IFCSTAIRFLIGHT', 'IFCDOORSTANDARDCASE', 'IFCWINDOWSTANDARDCASE')]) { const st = storeyOf(e.id); if (st) holds.set(st, (holds.get(st) || 0) + 1); }
    const floorish = s => !NOT_FLOOR.test(s.name) && (!holds.size || holds.has(s.id));
    // A level that holds only windows is a high window, not a storey, as long as other levels hold doors, stairs or rooms.
    const lived = new Set([...rooms.map(r => r.e), ...M.all('IFCDOOR', 'IFCDOORSTANDARDCASE', 'IFCSTAIR')].map(e => storeyOf(e.id)).filter(Boolean));
    const lowest = storeys.find(s => lived.has(s.id)); // storeys run from the lowest up
    const onlyWindows = s => floorish(s) && !!lowest && s.elev > lowest.elev && !lived.has(s.id);
    const floors = storeys.filter(s => floorish(s) && !onlyWindows(s)).filter((s, i, a) => i === 0 || s.elev - a[i - 1].elev > 300);
    // ground level: a level named grade, else 0
    const gradeLvl = storeys.find(s => /grade|sol fini|niveau du sol/i.test(s.name));
    const grade = gradeLvl ? gradeLvl.elev : null;
    const firstStorey = floors.filter(s => s.elev <= (grade === null ? 0 : grade) + 2000).pop() || floors[0];
    const upFrom = floors.filter(s => firstStorey && s.elev >= firstStorey.elev - 1);
    // A mezzanine counts as a storey only past the size limits in the code, so a level named one is left out and the note says so.
    const mezz = upFrom.filter(s => s !== firstStorey && /mezzanine|mezz\b/i.test(s.name));
    const highWindow = storeys.filter(onlyWindows);
    const above = upFrom.filter(s => !mezz.includes(s));
    const nst = (building && prop(bid, ['OpenBuildingCode.storeys'])) || (pp('OB_Building_StoreysAboveGrade') && { v: Number(pp('OB_Building_StoreysAboveGrade').v), key: pp('OB_Building_StoreysAboveGrade').key });
    if (nst) setBase('storeys', nst.v, 'obc', nst.key + ' on the building');
    else if (above.length) setBase('storeys', above.length, 'derived', `Counted ${above.length} floor${above.length > 1 ? 's' : ''} from the ${firstStorey.name} up${grade !== null ? ` (ground at ${Math.round(grade)} mm)` : ''}: ${above.map(s => s.name).join(', ')}${mezz.length ? '. The mezzanine is not counted: check that it is small enough not to be a storey' : ''}${highWindow.length ? `. Not counted, as it holds no door, stair or room: ${highWindow.map(s => s.name).join(', ')}` : ''}`);
    else setBase('storeys', undefined);
    // footprint: the largest floor slab, else the rectangle the rooms and walls fit in (an upper bound)
    const ba = (pp('OB_Building_Area') && { v: Number(pp('OB_Building_Area').v), key: 'Open: ' + pp('OB_Building_Area').key }) || (building && prop(bid, ['OpenBuildingCode.building_area', 'Qto_BuildingBaseQuantities.FootprintArea']));
    if (ba) setBase('building_area', ba.v, ba.key.startsWith('Open') ? 'obc' : 'ifc', ba.key + ' on the building');
    else {
      // No footprint in the model: take the rectangle that holds every outside wall above ground. The real footprint
      // cannot be larger, so a pass against a size limit is safe. If that rectangle is over the limit, fall back on the
      // floor with the most room area.
      const floorSet = new Set(above.map(x => x.id));
      const wl = M.all('IFCWALL', 'IFCWALLSTANDARDCASE').filter(w => floorSet.has(storeyOf(w.id)));
      const extW = wl.filter(w => (prop(w.id, ['Pset_WallCommon.IsExternal']) || {}).v === true);
      const pts = (extW.length >= 3 ? extW : wl).flatMap(w => { const o = outline(M, w); return o ? o.pts : shapePoints(M, w, 60); });
      const bb = pts.length ? bboxOf(pts) : null;
      let best = bb ? (bb.x1 - bb.x0) * (bb.y1 - bb.y0) * S * S / 1e6 : 0, what = 'The rectangle that holds every outside wall above ground in the model: the real footprint is no larger';
      if (!best || best > 600) {
        const byFloor = above.map(st => spaces.filter(x => x.storey === st.id && x.type !== 'unit' && x.type !== 'area' && x.area).reduce((t, x) => t + x.area, 0));
        const top = Math.max(0, ...byFloor);
        if (top > 0 && (!best || top * 1.2 < best)) { best = top * 1.2; what = 'The room areas of the largest floor, plus 20% for walls (an estimate)'; }
      }
      if (best > 1) setBase('building_area', Math.round(best), 'derived', what); else setBase('building_area', undefined);
    }

    // is any home above another? Read from the outlines of the homes, where the model has them
    if (base.is_house || base.dwelling_units === 1) setBase('homes_stacked', false, 'derived', 'The building is one house');
    else if (new Set(namedUnits.map(unitName)).size > 1) {
      const over = namedUnits.some(a => namedUnits.some(b => a.storey !== b.storey && unitName(a) !== unitName(b) && [centroid(a.outline.pts), centroid(b.outline.pts)].some(q => inside(q, a.outline.pts) && inside(q, b.outline.pts))));
      setBase('homes_stacked', over, 'derived', over ? 'One home outlined in the model is above another' : 'No home outlined in the model is above another');
    } else if (kindHit && kindHit[2] === 'row of houses') setBase('homes_stacked', false, 'derived', 'A row of houses: the homes are side by side');

    const elements = [];
    const tidy = {};
    const add = (kind, e, label, facts, extra = {}) => {
      // Revit names a part "Family:Type:Id". Say what it is and where, and keep the id so it can be found in Revit.
      const rv = /^([^:]+):([^:]+):(\d{4,})$/.exec(label || '');
      if (rv && (kind === 'stair' || kind === 'guard')) {
        tidy[kind] = (tidy[kind] || 0) + 1;
        const sn = (storeys.find(x => x.id === extra._storey) || {}).name;
        label = `${kind === 'stair' ? 'Stair' : 'Guard'} ${tidy[kind]}${sn ? ', ' + sn.toLowerCase().replace(/^./, c => c.toUpperCase()) : ''} (Revit id ${rv[3]})`;
      }
      const id = extra.id || (e ? gid(e) : 'home');
      const f = { ...base, ...facts };
      prov[id] = { ...baseProv, ...(prov[id] || {}) };
      elements.push({ id, kind, label, source: { kind: 'ifc', file: fileName || 'model.ifc', ...(e ? { ifc_guid: gid(e) } : {}) }, facts: f, ...extra });
      return id;
    };

    // ---------- doors and windows: their size and the rooms on each side ----------
    const num = v => typeof v === 'number' ? v : null;
    const OPERABLE = /casement|awning|slid|hung|operable|ouvrant|battant|coulissant|guillotine|auvent|tilt|hopper/i, FIXED = /fixed|\bfixe\b|\bfb\b|picture/i;
    // Revit names a window "Family:Type". The type says more than the family: "Fixed:800 x 2000 CASEMENT" is a casement
    // window made from a family called Fixed. With no type to go by, the word "fixed" wins.
    const opens = names => {
      const types = names.map(x => x.split(':')[1] || '').join(' '), all = names.join(' ');
      if (OPERABLE.test(types) && !FIXED.test(types)) return true;
      return FIXED.test(all) ? false : OPERABLE.test(all) ? true : null;
    };
    // Some exporters mark every door as inside. The IsExternal flag is used only where at least one door has it set.
    const extTrusted = M.all('IFCDOOR', 'IFCDOORSTANDARDCASE').some(d => (prop(d.id, ['Pset_DoorCommon.IsExternal']) || {}).v === true);
    const doors = M.all('IFCDOOR', 'IFCDOORSTANDARDCASE').map(d => {
      const w = num(d.args[9]), h = num(d.args[8]);
      const sd = sides(d, w);
      const ext = prop(d.id, ['Pset_DoorCommon.IsExternal']);
      const roomsHere = rooms.some(r => r.outline && r.storey === sd.storey);
      const oneSide = !!sd.rooms[0] !== !!sd.rooms[1];
      const outside = extTrusted ? !!(ext && ext.v === true) : roomsHere && oneSide;
      return { e: d, id: d.id, guid: gid(d), name: name(d), w: w === null ? null : mm(w), h: h === null ? null : mm(h), rooms: sd.rooms, storey: sd.storey, mid: sd.mid, outside,
        how: extTrusted ? 'Pset_DoorCommon.IsExternal' : 'a room on one side only', selfClosing: prop(d.id, ['Pset_DoorCommon.SelfClosing', 'OpenBuildingCode.self_closing']) };
    });
    const windows = M.all('IFCWINDOW', 'IFCWINDOWSTANDARDCASE').map(w => {
      const W = num(w.args[9]), H = num(w.args[8]); const sd = sides(w, W); const loc = locate(w);
      const ty = typeOf.get(w.id) ? M.get(typeOf.get(w.id)) : null; const names = [name(w), str(w.args[4]), ty ? str(ty.args[2]) : ''], nm = names.join(' ');
      return { e: w, id: w.id, name: name(w).replace(/:\d+$/, ''), w: W === null ? null : mm(W), h: H === null ? null : mm(H), rooms: sd.rooms.filter(Boolean), storey: sd.storey || loc.storey, space: loc.space, pt: loc.pt, z: loc.z,
        operable: opens(names), style: /casement|battant/i.test(nm) ? 'casement' : /slid|coulissant/i.test(nm) ? 'slider' : /hung|guillotine/i.test(nm) ? 'hung' : /awning|auvent|hopper/i.test(nm) ? 'awning' : '' };
    });
    const windowsPlaced = windows.some(w => w.rooms.length || w.space);
    // Clear opening of a window. A property wins. Otherwise an estimate from the frame size and the way it opens, which
    // the result says is an estimate; or, when even the whole frame is too small, the frame itself (a sure failure).
    function opening(w) {
      const a = obc(w.id, 'window_opening_area'), sdim = obc(w.id, 'window_opening_min_side');
      if (a !== undefined) return { area: a, side: sdim, from: 'obc', note: `${w.name || 'Window'}: OpenBuildingCode.window_opening_area` };
      if (w.w === null || w.h === null) return null;
      if (w.operable !== false) {
        let ow = null, oh = null;
        if (w.style === 'casement') { ow = w.w - 100; oh = w.h - 100; }
        else if (w.style === 'slider') { ow = w.w / 2 - 60; oh = w.h - 100; }
        else if (w.style === 'hung') { ow = w.w - 100; oh = w.h / 2 - 60; }
        if (ow !== null && ow > 0 && oh > 0) return { area: Math.round(ow * oh / 1e4) / 100, side: Math.round(Math.min(ow, oh)), from: 'derived', note: `Estimate for ${w.name || 'the window'}: a ${w.style} window ${Math.round(w.w)} × ${Math.round(w.h)} mm opens about ${Math.round(ow)} × ${Math.round(oh)} mm (frame less 50 mm a side${w.style === 'casement' ? '' : ', half the sash'}). Put the maker's clear opening in OpenBuildingCode.window_opening_area to replace it` };
      }
      const fa = w.w * w.h / 1e6;
      if (fa < 0.35 || Math.min(w.w, w.h) < 380) return { area: Math.round(fa * 100) / 100, side: Math.round(Math.min(w.w, w.h)), from: 'derived', note: `${w.name || 'Window'}: the whole frame is ${Math.round(w.w)} × ${Math.round(w.h)} mm, so the opening cannot be larger` };
      return null;
    }

    // ---------- smoke alarms ----------
    const SMOKE = /smoke|fum[ée]e/i;
    const alarmCands = M.all('IFCSENSOR', 'IFCALARM', 'IFCDISTRIBUTIONCONTROLELEMENT', 'IFCFLOWTERMINAL', 'IFCBUILDINGELEMENTPROXY', 'IFCFIREALARM', 'IFCDISTRIBUTIONELEMENT', 'IFCDISTRIBUTIONFLOWELEMENT', 'IFCFLOWCONTROLLER');
    const alarms = alarmCands.filter(e => {
      const pt = e.type === 'IFCSENSOR' ? enumOf(e.args[8]) : '';
      const ty = typeOf.get(e.id) ? M.get(typeOf.get(e.id)) : null;
      const tpt = ty && /SENSORTYPE/.test(ty.type) ? enumOf(ty.args[9]) : '';
      if (pt === 'SMOKESENSOR' || tpt === 'SMOKESENSOR') return true;
      return SMOKE.test(name(e) + ' ' + str(e.args[4]) + ' ' + (ty ? str(ty.args[2]) : ''));
    }).map(e => ({ e, id: e.id, guid: gid(e), name: name(e), ...locate(e) }));
    for (const a of alarms) {
      a.listed = (() => { const p = prop(a.id, ['OpenBuildingCode.listed_standard', /S531/i, /(Standard|Listing|Listed)/i]); return p ? (/S531/i.test(str(p.v)) || /S531/i.test(p.key) && p.v === true) : null; })();
      a.hardwired = obc(a.id, 'hardwired'); a.battery = obc(a.id, 'battery_backup'); a.inter = obc(a.id, 'interconnected');
      const sp = a.space && spaceById.get(a.space);
      const st = a.storey && storeys.find(s => s.id === a.storey);
      a.ceiling = obc(a.id, 'on_ceiling');
      if (a.ceiling === undefined && sp && sp.height && st) a.ceiling = a.z >= st.elev + sp.height - 300 ? true : (a.z < st.elev + sp.height - 600 ? false : undefined);
    }
    const allTrue = (arr, k) => arr.length && arr.every(a => a[k] === true) ? true : arr.some(a => a[k] === false) ? false : undefined;

    // ---------- home element ----------
    // A model with no smoke alarm at all has most likely left them out of the drawing. Saying "fails" would be a guess, so the alarm questions stay open until the person says the model is complete.
    const alarmsDrawn = alarms.length > 0 || ov.alarms_drawn === true || !!(pp('OB_Building_SmokeAlarmsModelled') && yes(pp('OB_Building_SmokeAlarmsModelled').v));
    const homeFacts = { home: true };
    if (alarmsDrawn) homeFacts.alarm_count = alarms.length;
    const hid = building ? gid(building) : 'home';
    const nh = (f, from, t) => note(hid, f, from, t);
    if (alarmsDrawn) nh('alarm_count', ov.alarms_drawn === true && !alarms.length ? 'user' : 'ifc', ov.alarms_drawn === true && !alarms.length ? 'You said the model is complete, and it has no smoke alarms' : `${alarms.length} smoke alarm${alarms.length === 1 ? '' : 's'} found (IfcSensor of type SMOKESENSOR, or a device named smoke alarm)`);
    const L = allTrue(alarms, 'listed'); if (L !== undefined) { homeFacts.alarms_listed = L; nh('alarms_listed', 'obc', L ? 'Every alarm names CAN/ULC-S531' : 'At least one alarm names another standard'); }
    const HW = allTrue(alarms, 'hardwired'); if (HW !== undefined) { homeFacts.alarms_hardwired = HW; nh('alarms_hardwired', 'obc', 'OpenBuildingCode.hardwired on each alarm'); }
    const BB = allTrue(alarms, 'battery'); if (BB !== undefined) { homeFacts.alarms_battery_backup = BB; nh('alarms_battery_backup', 'obc', 'OpenBuildingCode.battery_backup on each alarm'); }
    const CE = allTrue(alarms, 'ceiling'); if (CE !== undefined) { homeFacts.alarms_on_ceiling = CE; nh('alarms_on_ceiling', 'derived', CE ? 'Every alarm sits within 300 mm of its room\'s ceiling. Our reading: the code says "on or near" without a number' : 'At least one alarm sits more than 600 mm below the ceiling'); }
    if (alarms.length >= 2) {
      const explicit = allTrue(alarms, 'inter');
      const gsets = alarms.map(a => new Set(groupsOf.get(a.id) || []));
      const shared = [...gsets[0]].filter(gr => gsets.every(s => s.has(gr)));
      if (explicit !== undefined) { homeFacts.alarms_interconnected = explicit; nh('alarms_interconnected', 'obc', 'OpenBuildingCode.interconnected on the alarms'); }
      else if (shared.length) { homeFacts.alarms_interconnected = true; nh('alarms_interconnected', 'derived', `All alarms belong to one system in the model: ${str(M.get(shared[0]).args[2]) || 'unnamed'}`); }
    }
    const og = building ? obc(bid, 'off_grid') : undefined;
    homeFacts.off_grid = !!og; nh('off_grid', og === undefined ? 'assumed' : 'obc', og === undefined ? 'Assumed the building has electricity' : 'OpenBuildingCode.off_grid on the building');
    // rooms, people and the way out
    const beds = rooms.filter(r => r.type === 'bedroom');
    if (rooms.length) {
      homeFacts.bedrooms = beds.length; nh('bedrooms', 'derived', beds.length ? `Rooms named as bedrooms: ${beds.length}` : 'No room is named as a bedroom');
      if (beds.length) { homeFacts.occupant_load = 2 * beds.length; nh('occupant_load', 'derived', `2 people × ${beds.length} bedroom${beds.length > 1 ? 's' : ''}`); }
    }
    const entries = doors.filter(d => d.outside && d.w !== null && !d.rooms.some(r => r && (r.type === 'garage' || r.type === 'outdoor')));
    if (entries.length) { const wd = entries.reduce((a, b) => b.w > a.w ? b : a); homeFacts.entrance_door_width = wd.w; nh('entrance_door_width', 'ifc', `The widest of ${entries.length} outside door${entries.length > 1 ? 's' : ''}: ${wd.name.replace(/:\d+$/, '') || 'door'}`); }
    // Storeys between each floor of a home and a floor with a way out. A way out is a door with the home on one side only.
    const floorIdx = new Map(floors.map((s, i) => [s.id, i]));
    function wayOut(unit) {
      const mine = r => r && (unit === null ? true : r.unit === unit);
      const used = [...new Set((unit === null ? (rooms.length ? rooms : spaces) : rooms.filter(mine)).map(r => r.storey).filter(st => floorIdx.has(st)))];
      if (unit === null && !used.length) floors.forEach(s => used.push(s.id));
      const exits = doors.filter(d => {
        if (unit === null) { if (!d.outside) return false; }
        else if (!(mine(d.rooms[0]) !== mine(d.rooms[1]))) return false;
        const st = storeys.find(s => s.id === d.storey);
        const open = !d.rooms[0] || !d.rooms[1]; // leads straight outside: must be within 1.5 m of the ground
        return floorIdx.has(d.storey) && !(open && st && grade !== null && st.elev - grade > 1500) && !(open && st && grade === null && firstStorey && st.elev - firstStorey.elev > 1500);
      }).map(d => floorIdx.get(d.storey));
      if (!used.length) return null;
      let worst = 0, far = null;
      if (exits.length) for (const st of used) { const i = floorIdx.get(st); const dmin = Math.min(...exits.map(j => Math.abs(i - j))); if (dmin > worst) { worst = dmin; far = st; } }
      return { storeys: used.length, worst: exits.length ? worst : null, far, exitNames: [...new Set(exits)].map(j => floors[j].name) };
    }
    const scopes = base.is_house && !base.secondary_suite ? [null] : [...new Set(rooms.map(r => r.unit).filter(Boolean))];
    const ways = scopes.map(u => ({ u, w: wayOut(u) })).filter(x => x.w);
    if (ways.length && ways.length === scopes.length) {
      const hs = ways.reduce((a, b) => b.w.storeys > a.w.storeys ? b : a), wo = ways.reduce((a, b) => (b.w.worst || 0) > (a.w.worst || 0) ? b : a);
      homeFacts.home_storeys = hs.w.storeys; nh('home_storeys', 'derived', hs.u ? `${hs.u} has rooms on ${hs.w.storeys} floor${hs.w.storeys > 1 ? 's' : ''}, the most of any home` : `Rooms on ${hs.w.storeys} floor${hs.w.storeys > 1 ? 's' : ''}, basement included`);
      if (ways.every(x => x.w.worst !== null)) { homeFacts.storeys_to_way_out = wo.w.worst; nh('storeys_to_way_out', 'derived', `${wo.u ? wo.u + ': ' : ''}way out on ${wo.w.exitNames.join(' and ')}${wo.w.worst ? `; ${storeys.find(s => s.id === wo.w.far).name} is ${wo.w.worst} storey${wo.w.worst > 1 ? 's' : ''} away` : '; every floor with rooms is within one storey'}`); }
      if (wo.w.worst > 1) {
        // the alternative: a balcony, or a window at least 1 m high and 0.55 m wide, sill within 1 m of the floor and 7 m of the ground
        const st = storeys.find(s => s.id === wo.w.far);
        const balc = rooms.some(r => r.type === 'outdoor' && r.storey === st.id);
        const win = windows.find(w => w.storey === st.id && w.operable !== false && w.h >= 1000 && w.w >= 550 && w.z - st.elev <= 1000 && w.z - (grade === null ? firstStorey.elev : grade) <= 7000);
        homeFacts.far_floor_escape = !!(balc || win); nh('far_floor_escape', 'derived', balc ? `${st.name} has a balcony` : win ? `${st.name} has an openable window ${Math.round(win.w)} × ${Math.round(win.h)} mm with its sill ${Math.round(win.z - st.elev)} mm above the floor` : `${st.name} has no balcony and no window that is large, low and openable enough`);
      }
    }
    // zoning: the zone's limits, and the building's height and lot, from OpenBEP project parameters
    for (const [fact, nm, kind] of ZONING_PARAMS) {
      const r = pp(nm); if (!r) continue;
      let v = r.v;
      if (kind === 'text') v = String(v).trim();
      else {
        const x = typeof v === 'number' ? v : parseFloat(v);
        if (!isFinite(x)) { warnings.push(`${r.key} = "${v}" is not a number, so it was left out.`); continue; }
        // a length measure is in the file's length unit; a plain number (IfcReal, as Start a project writes) is in metres
        v = kind === 'm' ? (/LENGTHMEASURE/i.test(r.t || '') ? mm(x) / 1000 : x) : x;
        v = Math.round(v * 1000) / 1000;
      }
      homeFacts[fact] = v; nh(fact, 'obc', r.key + ' on the project');
    }
    if (homeFacts.building_height === undefined && firstStorey) {
      const roofs = storeys.filter(s => /roof|toit/i.test(s.name));
      if (roofs.length) { const top = roofs.reduce((a, b) => b.elev > a.elev ? b : a); homeFacts.building_height = Math.round(top.elev - firstStorey.elev) / 1000; nh('building_height', 'derived', `From the ${firstStorey.name} storey to the highest roof storey (${top.name}); the by-law may measure from the ground`); }
    }
    if (homeFacts.lot_area > 0 && base.building_area > 0) { homeFacts.lot_coverage = Math.round(base.building_area / homeFacts.lot_area * 1000) / 10; nh('lot_coverage', 'derived', `Building area ${base.building_area} m² on a lot of ${homeFacts.lot_area} m²`); }
    // plumbing fixtures, by name. Fewer of a fixture than there are homes is taken as not drawn for every home, not as missing from the design.
    const FIXTURE = [['toilet', /toilet|water ?closet|\bwc\b|toilette/i], ['bath', /bath ?tub|\btub\b|shower(?! ?(head|curtain))|baignoire|douche/i], ['sink', /\bsinks?\b|lavator|wash ?basin|vanity|[ée]vier|lavabo/i]];
    const fixtures = M.all('IFCFLOWTERMINAL', 'IFCSANITARYTERMINAL', 'IFCBUILDINGELEMENTPROXY', 'IFCFURNISHINGELEMENT', 'IFCFURNITURE').map(e => {
      const nm = name(e) + ' ' + str(e.args[4]), k = (FIXTURE.find(x => x[1].test(nm)) || [])[0];
      if (!k || /paper|holder|partition|grab|exhaust|\bfan\b|w\/? ?o(ut)? sink/i.test(nm)) return null;
      const at = locate(e), r = at.space && spaceById.get(at.space);
      return { kind: k === 'sink' ? (r ? (r.type === 'kitchen' ? 'kitchen_sink' : r.type === 'bathroom' ? 'basin' : 'sink') : /kitchen/i.test(nm) ? 'kitchen_sink' : /lavator|basin|vanity|washroom|lavabo/i.test(nm) ? 'basin' : 'sink') : k, room: r };
    }).filter(Boolean);
    for (const [fact, k, what] of [['toilets', 'toilet', 'toilet'], ['baths', 'bath', 'tub or shower'], ['kitchen_sinks', 'kitchen_sink', 'kitchen sink'], ['basins', 'basin', 'washbasin']]) {
      const n = fixtures.filter(x => x.kind === k).length, o = building ? obc(bid, fact) : undefined;
      if (o !== undefined) { homeFacts[fact] = o; nh(fact, 'obc', 'OpenBuildingCode.' + fact); }
      else if (n && n >= (base.dwelling_units || 1)) { homeFacts[fact] = n; nh(fact, 'ifc', `${n} part${n > 1 ? 's' : ''} of the model named as a ${what}`); }
    }
    // a secondary suite and the main home, from their outlines on every floor
    if (base.secondary_suite) {
      const by = new Map(); for (const u of namedUnits) { const k = unitName(u).toUpperCase(); by.set(k, (by.get(k) || 0) + (u.area || 0)); }
      const two = [...by].sort((a, b) => a[1] - b[1]);
      for (const [k, i] of [['suite_area', 0], ['main_home_area', 1]]) {
        const o = building ? obc(bid, k) : undefined;
        if (o !== undefined) { homeFacts[k] = o; nh(k, 'obc', 'OpenBuildingCode.' + k); }
        else if (two.length === 2 && two[i][1] > 0) { homeFacts[k] = Math.round(two[i][1] * 10) / 10; nh(k, 'derived', `Unit ${two[i][0]}, the ${i ? 'larger' : 'smaller'} of the two homes outlined in the model, on all its floors`); }
      }
    }
    // carbon monoxide: is there something that makes it?
    const burner = M.all('IFCBUILDINGELEMENTPROXY', 'IFCFLOWTERMINAL', 'IFCENERGYCONVERSIONDEVICE', 'IFCUNITARYEQUIPMENT', 'IFCBOILER', 'IFCBURNER', 'IFCSPACEHEATER', 'IFCFLOWSTORAGEDEVICE').find(e => /(gas|propane|oil|wood|pellet)[ _-]*(fired|burning)?[ _-]*(furnace|boiler|stove|fireplace|range|water heater|heater)|wood ?stove|fireplace|po[êe]le [àa] bois|foyer au/i.test(name(e) + ' ' + str(e.args[4])));
    const attached = rooms.find(r => r.type === 'garage' && doors.some(d => d.rooms.includes(r) && d.rooms.some(x => x && x !== r && x.type !== 'outdoor')));
    const coNeed = building ? obc(bid, 'co_source') : undefined;
    const CO = coNeed !== undefined ? [!!coNeed, 'obc', 'OpenBuildingCode.co_source on the building'] : burner ? [true, 'ifc', `${name(burner).replace(/:\d+$/, '')} burns fuel`] : attached && base.is_house ? [true, 'derived', 'A garage is attached to the home'] : [false, 'assumed', 'Assumed none: the model shows no fuel-burning appliance and no garage opening into the home'];
    const coAlarms = alarmCands.filter(e => /carbon monoxide|\bco2?[ _-]*(alarm|detector|sensor)|smoke[ _]*(and|&|\/|\+)[ _]*co\b|monoxyde/i.test(name(e) + ' ' + str(e.args[4]))).map(e => ({ e, name: name(e), ...locate(e) }));
    add('home', building, base.is_house ? 'The whole house' : 'The whole building', homeFacts);

    // ---------- storeys ----------
    const hasSpaces = rooms.length > 0;
    for (const st of floors) {
      const sps = rooms.filter(s => s.storey === st.id);
      if (hasSpaces && !sps.length) continue;
      const f = { storey: true }; const id = st.guid;
      const here = alarms.filter(a => a.storey === st.id);
      if (alarmsDrawn) f.alarm_on_storey = here.length > 0;
      if (alarmsDrawn) note(id, 'alarm_on_storey', 'ifc', here.length ? `${here.length} alarm${here.length > 1 ? 's' : ''} on this storey` : 'No smoke alarm found on this storey');
      if (hasSpaces) {
        const beds = sps.filter(s => s.bedroom);
        f.storey_has_bedrooms = beds.length > 0;
        note(id, 'storey_has_bedrooms', 'derived', beds.length ? `Rooms named as bedrooms: ${beds.map(b => b.label).join(', ')}` : 'No room on this storey is named as a bedroom');
        if (beds.length) {
          const halls = sps.filter(s => s.hall);
          if (halls.length) {
            const inHall = here.filter(a => halls.some(h => h.id === a.space));
            if (alarmsDrawn) f.alarm_between_bedrooms = inHall.length > 0;
            if (alarmsDrawn) note(id, 'alarm_between_bedrooms', 'derived', inHall.length ? `Alarm in ${spaceById.get(inHall[0].space).label}` : `No alarm in the hallway (${halls.map(h => h.label).join(', ')})`);
          } else {
            const v = obc(st.id, 'alarm_between_bedrooms');
            if (v !== undefined) { f.alarm_between_bedrooms = !!v; note(id, 'alarm_between_bedrooms', 'obc', 'OpenBuildingCode.alarm_between_bedrooms on the storey'); }
          }
        }
      }
      const ix = above.findIndex(x => x.id === st.id), low = !!firstStorey && st.elev < firstStorey.elev;
      if (ix >= 0 || low) { f.storey_number = low ? 0 : ix + 1; note(id, 'storey_number', 'derived', low ? 'Below the first storey' : `Counted from the ${firstStorey.name}`); }
      const mineW = windows.filter(w => w.storey === st.id && w.w !== null && w.h !== null);
      if (!base.is_house && (f.storey_number === 0 || f.storey_number === 2 || f.storey_number === 3)) {
        // a window tall, wide and low enough for a firefighter; frame sizes, so a window that is too small is certain
        const o = obc(st.id, 'firefighter_opening'), big = mineW.find(w => w.h >= 1100 && w.w >= 550 && w.z - st.elev <= 900), dr = doors.find(d => d.outside && d.storey === st.id);
        if (o !== undefined) { f.firefighter_opening = !!o; note(id, 'firefighter_opening', 'obc', 'OpenBuildingCode.firefighter_opening'); }
        else if (big || dr) { f.firefighter_opening = true; note(id, 'firefighter_opening', 'derived', big ? `${big.name || 'A window'} is ${Math.round(big.w)} × ${Math.round(big.h)} mm with its sill ${Math.round(big.z - st.elev)} mm above the floor` : 'A door leads outside from this storey'); }
        else if (mineW.length) { f.firefighter_opening = false; note(id, 'firefighter_opening', 'derived', `None of the ${mineW.length} windows on this storey is at least 550 × 1 100 mm with its sill within 900 mm of the floor`); }
      }
      if (low && !base.is_house) {
        const pts = sps.filter(r => r.outline).flatMap(r => r.outline.pts), bx = pts.length ? minRect(pts) : null;
        if (bx) { f.basement_length = Math.round(mm(bx[0])); note(id, 'basement_length', 'derived', 'The longer side of the rectangle that holds every room of the basement'); }
      }
      add('storey', st.e, st.name, f, { _storey: st.id });
    }

    // ---------- rooms: bedrooms (smoke alarm, escape window), hallways (width) and the rest (ceiling height) ----------
    const publicCorridor = r => {
      if (base.is_house) return [false, 'derived', 'The building is one house, so every hallway is inside a home'];
      if (r.unit) return [false, 'derived', `Inside ${r.unit}`];
      if (namedUnits.length) return [true, 'derived', 'Outside every home outlined in the model, so it is shared'];
      const near = doors.filter(d => d.rooms.some(x => x && x.id === r.id)).flatMap(d => d.rooms).filter(x => x && x.id !== r.id);
      const priv = near.find(x => x.type === 'bedroom' || x.type === 'bathroom');
      if (priv) return [false, 'derived', `A door leads straight to ${priv.label.toLowerCase()}, so this hallway is inside a home`];
      return [undefined];
    };
    const ceilings = M.all('IFCCOVERING').filter(c => { const t = enumOf(c.args[8]); return t === 'CEILING' || (!t || t === 'NOTDEFINED' || t === 'USERDEFINED') && /ceiling|plafond/i.test(name(c) + ' ' + str(c.args[4])); }).filter(c => !/soffit|soffite/i.test(name(c)))
      .map(c => { const b = bboxOf(shapePoints(M, c, 400).map(p => [mm(p[0]), mm(p[1]), mm(p[2])])); return b && { ...b, name: name(c).replace(/:\d+$/, '') }; }).filter(Boolean);
    // Ceiling height: a property that says so, else the ceiling drawn over the room. The height of the room object
    // itself is not used: in Revit it is a default (often 8 feet), not the ceiling.
    function ceilingOf(b) {
      const chp = prop(b.id, ['OpenBuildingCode.ceiling_height', 'Qto_SpaceBaseQuantities.FinishCeilingHeight', /\.(Finish ?)?Ceiling ?Height$/i, /\.Clear ?Height$/i]);
      const bst = storeys.find(s => s.id === b.storey);
      if (chp && typeof chp.v === 'number' && chp.v > 0) return { v: Math.round(lenOf(chp)), from: chp.key.startsWith('Open') ? 'obc' : 'ifc', note: chp.key };
      if (!b.outline || !bst || !ceilings.length) return null;
      const c = centroid(b.outline.pts).map(v => mm(v));
      const nextUp = storeys.filter(x => x.elev > bst.elev + 1800 && !/ceiling|plafond/i.test(x.name)).map(x => x.elev)[0]; const top = Math.min(bst.elev + 4500, nextUp === undefined ? Infinity : nextUp + 50);
      const over = ceilings.filter(k => k.x0 <= c[0] && c[0] <= k.x1 && k.y0 <= c[1] && c[1] <= k.y1 && k.z0 > bst.elev + 1500 && k.z0 < top).sort((x, y) => x.z0 - y.z0)[0];
      return over ? { v: Math.round(over.z0 - bst.elev), from: 'derived', note: `The ceiling drawn over the middle of the room (${over.name || 'IfcCovering'}) is ${Math.round(over.z0 - bst.elev)} mm above the floor level` } : null;
    }
    // Where people enter or leave a room, as points in mm just inside it: its doors, stairs that start or end there, and
    // sides it shares with another room with no wall between them.
    const stairPts = [];
    for (const x of M.all('IFCSTAIR', 'IFCSTAIRFLIGHT')) { const p = shapePoints(M, x).map(q => q.map(mm)), z = bboxOf(p); if (z) stairPts.push({ pts: p, z0: z.z0, z1: z.z1 }); }
    function openingsOf(b) {
      const O = b.outline.pts.map(p => [mm(p[0]), mm(p[1])]), out = [], st = storeys.find(s => s.id === b.storey);
      for (const d of doors) if (d.rooms.includes(b)) {
        const m = d.mid.map(mm), T = placementMatrix(M, M.deref(d.e.args[5])), o = apply(T, [0, 0, 0]), y = apply(T, [0, 1, 0]), v = [y[0] - o[0], y[1] - o[1]];
        for (const k of [1, -1]) for (let t = 50; t <= 500; t += 50) { const q = [m[0] + v[0] * t * k, m[1] + v[1] * t * k]; if (inside(q, O)) { out.push(q); break; } }
      }
      if (st) for (const x of stairPts) if (Math.min(Math.abs(x.z0 - st.elev), Math.abs(x.z1 - st.elev)) < 400) for (const p of x.pts) {
        if (Math.abs(p[2] - st.elev) > 400) continue; // the rest of the flight passes above or below this floor
        if (inside(p, O)) out.push(p); else for (const [i, j] of [[100, 0], [-100, 0], [0, 100], [0, -100]]) if (inside([p[0] + i, p[1] + j], O)) out.push([p[0] + i, p[1] + j]);
      }
      const others = rooms.filter(r => r !== b && r.storey === b.storey && r.outline).map(r => r.outline.pts.map(p => [mm(p[0]), mm(p[1])]));
      O.forEach((p, i) => {
        const q = O[(i + 1) % O.length], L = Math.hypot(q[0] - p[0], q[1] - p[1]);
        for (let t = 50; t < L; t += 100) {
          const m = [p[0] + (q[0] - p[0]) * t / L, p[1] + (q[1] - p[1]) * t / L], v = [(q[1] - p[1]) / L, (p[0] - q[0]) / L];
          for (const k of [1, -1]) { const near = [m[0] + v[0] * 40 * k, m[1] + v[1] * 40 * k]; if (inside(near, O) && others.some(o => inside([m[0] - v[0] * 40 * k, m[1] - v[1] * 40 * k], o))) out.push(near); }
        }
      });
      return out;
    }
    const roomList = [];
    for (const b of rooms) {
      const stName = (storeys.find(s => s.id === b.storey) || {}).name || '';
      roomList.push({ id: b.guid, label: b.label, type: b.type, type_label: ROOM_LABEL[b.type] || b.type, storey: stName, area: b.area, height: b.height, unit: b.unit });
      if (!['bedroom', 'hallway', 'living', 'dining', 'kitchen', 'bathroom', 'entry', 'laundry', 'other'].includes(b.type)) continue;
      const id = b.guid, f = { room: true, room_type: b.type };
      note(id, 'room_type', 'derived', `Named "${b.label}" in the model`);
      if (b.area !== null) { f.room_area = b.area; note(id, 'room_area', 'derived', 'Area of the room outline'); }
      const ch = ceilingOf(b); if (ch) { f.ceiling_height = ch.v; note(id, 'ceiling_height', ch.from, ch.note); }
      let kind = 'room', parts = [b.id];
      if (b.type === 'hallway') {
        kind = 'hallway';
        const widths = b.outline ? passages(b.outline.pts.map(p => [mm(p[0]), mm(p[1])]), openingsOf(b)) : [], cw = widths.find(w => w.counted);
        if (cw) {
          f.hallway_width = Math.round(cw.w); b.widths = widths;
          const niche = widths.find(w => w.why === 'dead-end' && w.w < cw.w);
          note(id, 'hallway_width', 'derived', 'The narrowest distance between two facing walls of the room outline, where they face each other for at least 900 mm (a shorter pinch, such as a door recess, is not counted)' + (niche ? `. A niche ${Math.round(niche.w)} mm wide is left out: it has no door or stair in it, so nobody walks through it` : ''));
        }
        const [pc, from, why] = publicCorridor(b);
        if (pc !== undefined) { f.public_corridor = pc; b.public = pc; note(id, 'public_corridor', from, why); }
        // the bathroom doors off this hallway, and which kinds of fixture the wide ones lead to
        const wcs = doors.filter(d => d.w !== null && d.rooms.includes(b) && d.rooms.some(r => r && r.type === 'bathroom')).map(d => ({ w: Math.round(d.w), r: d.rooms.find(r => r && r.type === 'bathroom') }));
        if (wcs.length) {
          const kindsIn = l => new Set(fixtures.filter(x => (x.kind === 'toilet' || x.kind === 'bath') && l.some(d => d.r === x.room)).map(x => x.kind));
          const top = Math.max(...wcs.map(d => d.w)), wide = wcs.filter(d => d.w >= 760), all = kindsIn(wcs), got = kindsIn(wide);
          f.widest_bathroom_door = top; note(id, 'widest_bathroom_door', 'ifc', `The widest of ${wcs.length} door${wcs.length > 1 ? 's' : ''} from this hallway to a bathroom`);
          if (!wide.length || new Set(wide.map(d => d.r)).size === new Set(wcs.map(d => d.r)).size) { f.wide_door_reaches_all = !!wide.length; note(id, 'wide_door_reaches_all', 'derived', wide.length ? 'Every bathroom off this hallway has a door at least 760 mm wide' : 'No bathroom door off this hallway is 760 mm wide'); }
          else if (all.size && [...new Set(wcs.map(d => d.r))].every(r => fixtures.some(x => x.room === r))) { f.wide_door_reaches_all = [...all].every(k => got.has(k)); note(id, 'wide_door_reaches_all', 'derived', `Fixtures drawn in the bathrooms: ${[...all].map(k => k === 'bath' ? 'tub or shower' : k).join(', ')}; behind a wide door: ${[...got].map(k => k === 'bath' ? 'tub or shower' : k).join(', ') || 'none'}`); }
        }
        const nok = obc(b.id, 'hallway_narrow_ok');
        f.hallway_narrow_ok = nok === undefined ? false : !!nok; note(id, 'hallway_narrow_ok', nok === undefined ? 'derived' : 'obc', nok === undefined ? 'The model does not mark a second way out at the bedroom end of this hallway, so the full 860 mm applies' : 'OpenBuildingCode.hallway_narrow_ok');
      }
      if (b.type === 'bedroom') {
        kind = 'bedroom'; f.bedroom = true; f.drop = 0;
        note(id, 'drop', 'assumed', 'A room floor has no drop beside it');
        const al = alarms.filter(a => a.space === b.id);
        if (alarmsDrawn) f.alarm_in_room = al.length > 0;
        if (alarmsDrawn) note(id, 'alarm_in_room', 'derived', al.length ? `${al[0].name || 'Smoke alarm'} (${al[0].how})` : 'No smoke alarm found in this room');
        f.co_source = CO[0]; note(id, 'co_source', CO[1], CO[2]);
        const cod = obc(b.id, 'co_alarm_distance');
        if (cod !== undefined) { f.co_alarm_distance = cod; f.co_alarm_on_floor = true; note(id, 'co_alarm_on_floor', 'obc', 'A distance to an alarm is given'); note(id, 'co_alarm_distance', 'obc', 'OpenBuildingCode.co_alarm_distance'); }
        else if (coAlarms.some(a => a.space === b.id)) { f.co_alarm_distance = 0; f.co_alarm_on_floor = true; note(id, 'co_alarm_on_floor', 'derived', 'A carbon monoxide alarm is in this bedroom'); note(id, 'co_alarm_distance', 'derived', 'A carbon monoxide alarm is in this bedroom'); }
        else {
          const bd = doors.filter(d => d.rooms.includes(b) && !d.outside), near5 = coAlarms.filter(a => a.storey === b.storey).flatMap(a => bd.map(d => Math.hypot(a.pt[0] - d.mid[0], a.pt[1] - d.mid[1])));
          if (coAlarms.length) { f.co_alarm_on_floor = near5.length > 0; note(id, 'co_alarm_on_floor', 'derived', near5.length ? 'A carbon monoxide alarm is on this floor' : `The model has ${coAlarms.length} carbon monoxide alarm${coAlarms.length > 1 ? 's' : ''}, none of them on this floor`); }
          if (near5.length) { f.co_alarm_distance = Math.round(mm(Math.min(...near5))); note(id, 'co_alarm_distance', 'derived', 'In a straight line from the bedroom door to the nearest carbon monoxide alarm on this floor. The code measures along hallways and through doorways, which can be longer'); }
        }
        const ws = windows.filter(w => w.space === b.id || (boundaries.get(w.id) || new Set()).has(b.id) || w.rooms.some(r => r.id === b.id));
        const outDoors = doors.filter(d => d.outside && d.rooms.some(r => r && r.id === b.id));
        const eo = obc(b.id, 'has_escape_opening');
        if (eo !== undefined) { f.has_escape_opening = !!eo; note(id, 'has_escape_opening', 'obc', 'OpenBuildingCode.has_escape_opening'); }
        else if (outDoors.length) { f.has_escape_opening = true; note(id, 'has_escape_opening', 'derived', 'A door leads outside from this room'); }
        else if (ws.some(w => w.operable !== false)) { f.has_escape_opening = true; note(id, 'has_escape_opening', 'derived', `${ws.length} window${ws.length > 1 ? 's' : ''} on this room's outside wall${ws.some(w => w.operable) ? ', at least one that opens' : ''}`); }
        else if (ws.length) { f.has_escape_opening = false; note(id, 'has_escape_opening', 'derived', 'Every window in this room is fixed shut'); }
        else if (b.outline && windowsPlaced) { f.has_escape_opening = false; note(id, 'has_escape_opening', 'derived', 'No outside window or door touches this room'); }
        else warnings.push(`${b.label}: the model does not place its windows in rooms, so this bedroom's escape window can't be found.`);
        if (ws.length) {
          const scored = ws.map(w => ({ w, o: opening(w), well: obc(w.id, 'window_well_clearance'), inwell: obc(w.id, 'window_in_well') }));
          scored.sort((x, y) => ((y.o && y.o.from === 'obc') - (x.o && x.o.from === 'obc')) || ((y.o ? y.o.area : -1) - (x.o ? x.o.area : -1)));
          const w = scored[0];
          if (w.o) {
            f.window_opening_area = w.o.area; note(id, 'window_opening_area', w.o.from, w.o.note + (ws.length > 1 ? ` (the largest of ${ws.length} windows)` : ''));
            if (w.o.side !== undefined) { f.window_opening_min_side = w.o.side; note(id, 'window_opening_min_side', w.o.from, w.o.from === 'obc' ? 'OpenBuildingCode.window_opening_min_side' : 'From the same estimate'); }
          }
          const st = storeys.find(s => s.id === b.storey);
          if (w.inwell !== undefined) { f.window_in_well = !!w.inwell; note(id, 'window_in_well', 'obc', 'OpenBuildingCode.window_in_well'); }
          else if (w.well !== undefined) { f.window_in_well = true; note(id, 'window_in_well', 'derived', 'The window has a window well clearance, so it opens into a well'); }
          else if (st && firstStorey && st.elev >= firstStorey.elev - 1) { f.window_in_well = false; note(id, 'window_in_well', 'derived', 'A window on a storey at or above ground does not open into a well'); }
          if (w.well !== undefined) { f.window_well_clearance = w.well; note(id, 'window_well_clearance', 'obc', 'OpenBuildingCode.window_well_clearance'); }
        }
        parts = [b.id, ...ws.map(w => w.id), ...al.map(a => a.id)];
      }
      { // which floor the room is on (0 = below the first storey), for rules that set a height per floor
        const sx = above.findIndex(x => x.id === b.storey), sb = storeys.find(x => x.id === b.storey), lowS = !!(sb && firstStorey) && sb.elev < firstStorey.elev;
        if (sx >= 0 || lowS) { f.storey_number = lowS ? 0 : sx + 1; note(id, 'storey_number', 'derived', lowS ? 'Below the first storey' : `Storey ${sx + 1}, counted from the ${firstStorey.name}`); }
      }
      add(kind, b.e, b.label + (b.unit ? `, ${b.unit}` : '') + (kind !== 'bedroom' && stName ? ` (${stName.toLowerCase()})` : ''), f, { _space: b.id, _storey: b.storey, _parts: parts });
    }

    // ---------- doors ----------
    let doorsSkipped = 0;
    const doorSeen = new Map();
    for (const d of doors) {
      const [ra, rb] = d.rooms;
      if ((!ra && !rb) || d.w === null) continue;
      const types = [ra, rb].filter(Boolean).map(r => r.type);
      let role;
      if (types.includes('garage')) role = types.length === 2 && types.some(t => t !== 'garage') ? 'garage' : null;
      else if (types.includes('bathroom')) role = 'bathroom';
      else if (types.some(t => ['closet', 'storage', 'service', 'stair'].includes(t))) role = null;
      else if (d.outside && !types.includes('outdoor')) role = 'outside';
      else if (ra && ra === rb) role = null; // the same room on both sides: a closet drawn inside the room's outline
      else if (!ra || !rb) role = null; // a room on one side only and not an outside door: most often a closet with no room drawn
      else role = 'room';
      if (!role) { doorsSkipped++; continue; }
      const id = d.guid, f = { door: true, door_role: role, door_width: Math.round(d.w) };
      const sideName = r => r ? r.label.toLowerCase() : 'outside';
      note(id, 'door_role', 'derived', { garage: 'Between the garage and the home', bathroom: 'A door to a bathroom', outside: `An outside door (${d.how})`, room: 'A door between rooms' }[role]);
      note(id, 'door_width', 'ifc', 'Door width in the model (IfcDoor OverallWidth): the door leaf, not the clear opening');
      if (d.h !== null) { f.door_height = Math.round(d.h); note(id, 'door_height', 'ifc', 'Door height in the model (IfcDoor OverallHeight)'); }
      f.exterior = d.outside; note(id, 'exterior', 'derived', d.outside ? `Outside door (${d.how})` : 'A room on both sides');
      const shared = [ra, rb].find(r => r && (r.public === true || (namedUnits.length && !r.unit && ['hallway', 'stair', 'entry'].includes(r.type))));
      f.suite_exit = !base.is_house && !!shared; note(id, 'suite_exit', 'derived', f.suite_exit ? `Opens onto the shared ${ROOM_LABEL[shared.type]}` : base.is_house ? 'Doors in a house are exempt from the exit door sizes' : 'Does not open onto a shared corridor or stair');
      const dd = obc(d.id, 'drop');
      f.drop = dd !== undefined ? dd : 0; note(id, 'drop', dd !== undefined ? 'obc' : ra && rb ? 'derived' : 'assumed', dd !== undefined ? 'OpenBuildingCode.drop' : ra && rb ? 'A room on both sides, on the same floor' : 'An outside door is taken to open onto the ground, a landing, a balcony or a deck');
      const cw = obc(d.id, 'door_clear_width'); if (cw !== undefined) { f.door_clear_width = cw; note(id, 'door_clear_width', 'obc', 'OpenBuildingCode.door_clear_width'); }
      if (role === 'garage') {
        f.opens_into_bedroom = types.includes('bedroom'); note(id, 'opens_into_bedroom', 'derived', `The door leads to ${sideName(ra && ra.type === 'garage' ? rb : ra)}`);
        if (d.selfClosing && typeof d.selfClosing.v === 'boolean') { f.self_closing = d.selfClosing.v; note(id, 'self_closing', 'ifc', d.selfClosing.key); }
      }
      // identical doors between the same kinds of room are listed once, with a count
      const st = (storeys.find(s => s.id === d.storey) || {}).name || '';
      add('door', d.e, `Door: ${sideName(ra)} / ${sideName(rb)}${st ? ` (${st.toLowerCase()})` : ''}`, f, { _storey: d.storey, _parts: [d.id] });
    }
    if (doorsSkipped) warnings.push(`${doorsSkipped} door${doorsSkipped > 1 ? 's' : ''} to closets, storage, service rooms, stairs and garages ${doorsSkipped > 1 ? 'were' : 'was'} not checked for size: the code's door table names "walk-in closets" and "utility rooms" without defining them (bug CA-036).`);
    if (doors.length && !rooms.some(r => r.outline)) warnings.push(`The model has ${doors.length} doors but no room outlines, so the checker can't tell which room each door serves. Only the main entrance was checked.`);

    // ---------- what the walls, floors and roofs are made of ----------
    // Layers from the outside in (walls) or from the top down (floors and roofs), as the model lists them. A part with no layers of its own takes its type's.
    const matOf = new Map();
    for (const r of M.all('IFCRELASSOCIATESMATERIAL')) for (const o of r.args[4] || []) if (r.args[5] && !matOf.has(o.ref)) matOf.set(o.ref, r.args[5].ref);
    const near = (v, ...sizes) => { const hit = sizes.find(s => Math.abs(v - s) <= 0.75); return hit === undefined ? v : hit; };
    const layerSetOf = id => {
      let e = M.get(matOf.get(id) || matOf.get(typeOf.get(id))); if (!e) return null;
      if (e.type === 'IFCMATERIALLAYERSETUSAGE') e = M.deref(e.args[0]);
      if (!e || e.type !== 'IFCMATERIALLAYERSET') return null;
      const out = (e.args[0] || []).map(x => M.deref(x)).filter(x => x && typeof x.args[1] === 'number').map(x => { const m = M.deref(x.args[0]); return { name: m ? str(m.args[0]).replace(/_+/g, ' ').trim() : '', t: mm(x.args[1]) }; });
      return out.length ? out : null;
    };
    const materialName = id => { const e = M.get(matOf.get(id) || matOf.get(typeOf.get(id))); if (!e) return ''; return e.type === 'IFCMATERIAL' ? str(e.args[0]) : e.type === 'IFCMATERIALLIST' ? (e.args[0] || []).map(x => str((M.deref(x) || { args: [] }).args[0])).join(' ') : (layerSetOf(id) || []).map(l => l.name).join(' '); };
    const IS = {
      gypsum: n => /gypsum(?! ?crete)|drywall|\bgwb\b|gypse|placo/i.test(n), concrete: n => /concrete|b[ée]ton/i.test(n) && !/block|bloc\b|cmu|topping/i.test(n), block: n => /(concrete|cinder) ?block|\bcmu\b|bloc de b[ée]ton/i.test(n),
      brick: n => /brick|brique|stone veneer/i.test(n), air: n => /\bair\b|cavity|lame d'air/i.test(n) && !/barrier|vapou?r/i.test(n), furring: n => /furring|strapping|fourrure/i.test(n),
      wood: n => /wood fram|lumber|2x fram|\bstud|colombage|joist|rafter/i.test(n), steel: n => /(metal|steel) stud|metal fram/i.test(n),
      foam: n => /rigid|\bxps\b|\beps\b|polystyrene|polyiso|polyurethane|spray ?foam|foamed|polystyr[èe]ne/i.test(n) && !/mineral|rock ?wool|fibre board|fireproof|vinyl|pvc/i.test(n),
      panel: n => /plywood|\bosb\b|waferboard|contreplaqu/i.test(n), gravel: n => /gravel|crushed stone|granular|gravier|pierre concass/i.test(n),
      membrane: n => /polyethylene|vapou?r (barrier|retarder)|membrane|\bpoly\b|pare-vapeur/i.test(n)
    };
    const has = (L, k) => L.some(l => IS[k](l.name));
    const typeName = e => (str(e.args[4]) || name(e)).replace(/^(Basic Wall|Floor|Basic Roof|Foundation Slab|Compound Ceiling|Wall Foundation):/, '').replace(/:\d{4,}.*$/, '').trim() || name(e);
    const NOT_BUILDING = /^x?site\b|\bsite\b|grass|asphalt|walkway|sidewalk|driveway|paving|paver|landscap|patio|terrain|gazon|trottoir/i;
    // spacing of studs, joists or rafters, where the type or material name gives it ("16in O.C.", "@ 400 mm")
    const spacingIn = text => {
      let m = text.match(/(\d+(?:\.\d+)?)\s*(?:in\b|"|po\b)\s*(?:o\.?\s*c|c\/c)/i); if (m) return near(Math.round(+m[1] * 25.4), 400, 600, 300);
      m = text.match(/(\d{3})\s*(?:mm)?\s*(?:o\.?\s*c|c\/c)/i) || text.match(/@\s*(\d{3})\s*mm/i); return m ? +m[1] : null;
    };
    const sp16 = v => v === null ? null : Math.abs(v - 406) < 8 ? 400 : Math.abs(v - 610) < 12 ? 600 : Math.abs(v - 305) < 8 ? 300 : v;
    const groupBy = (list, key) => { const m = new Map(); for (const e of list) { const k = key(e); if (k === null) continue; if (!m.has(k)) m.set(k, []); m.get(k).push(e); } return m; };
    const many = (list, one) => `${list.length} ${one}${list.length > 1 ? 's' : ''}`;
    const floorIndex = st => { const i = above.findIndex(x => x.id === st); return i < 0 ? null : i; };
    const zTop = e => { const x = outline(M, e); if (x) return mm(x.z0 + x.height); const p = shapePoints(M, e, 400); return p.length ? mm(Math.max(...p.map(q => q[2]))) : null; };
    const zBottom = e => { const x = outline(M, e); if (x) return mm(x.z0); const p = shapePoints(M, e, 400); return p.length ? mm(Math.min(...p.map(q => q[2]))) : null; };
    const planPts = e => { const o = outline(M, e); return o ? o.pts : shapePoints(M, e, 400).map(p => [p[0], p[1]]); };
    const allWalls = M.all('IFCWALL', 'IFCWALLSTANDARDCASE', 'IFCWALLELEMENTEDCASE');
    const isExternal = id => { const p = prop(id, ['Pset_WallCommon.IsExternal']); return p && typeof p.v === 'boolean' ? p.v : null; };
    // no layer says how a panel is stamped or how its edges are held, so only the project's own properties can
    const askPanels = (e, f, id) => { for (const k of ['panel_rated', 'panel_edges_supported', 'wood_strip_floor']) { const v = obc(e.id, k); if (v !== undefined) { f[k] = !!v; note(id, k, 'obc', 'OpenBuildingCode.' + k); } } };
    const askSpacing = (e, f, id, L) => {
      const o = obc(e.id, 'support_spacing'), s = sp16(spacingIn(typeName(e) + ' ' + L.filter(l => IS.wood(l.name) || IS.steel(l.name)).map(l => l.name).join(' ')));
      if (o !== undefined) { f.support_spacing = o; note(id, 'support_spacing', 'obc', 'OpenBuildingCode.support_spacing'); }
      else if (s) { f.support_spacing = s; note(id, 'support_spacing', 'ifc', 'The type or material name gives the spacing'); }
    };
    const layerText = L => L.map(l => `${l.name.replace(/^C[HM]{2}C *(- )?/, '') || 'unnamed'} ${l.t}`).join(', ');

    // ---------- walls and floors between homes (fire separations) ----------
    // A fire rating as minutes, from a property ("45MIN", "1", "1 HR") or a wall type name ("Demising Wall - 1 HR FRR").
    const rating = v => {
      const t = String(v === null || v === undefined ? '' : v).trim(); if (!t) return null;
      let m;
      if ((m = t.match(/(\d+(?:[.,]\d+)?)\s*(?:h\b|hr|hour|heure)/i))) return Math.round(parseFloat(m[1].replace(',', '.')) * 60);
      if ((m = t.match(/(\d+)\s*min/i))) return +m[1];
      if (/^\d+(\.\d+)?$/.test(t)) { const n = parseFloat(t); return n === 0 ? null : n <= 4 ? Math.round(n * 60) : n; }
      return null;
    };
    const separations = new Map();
    if ((!base.is_house || base.secondary_suite) && namedUnits.length > 0) {
      for (const w of M.all('IFCWALL', 'IFCWALLSTANDARDCASE')) {
        const o = outline(M, w); if (!o || o.pts.length < 3) continue;
        const st = storeyOf(w.id); if (!st || !namedUnits.some(u => u.storey === st)) continue;
        let L = 0, dir = [1, 0];
        for (let i = 0; i < o.pts.length; i++) { const a = o.pts[i], b = o.pts[(i + 1) % o.pts.length]; const l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l > L) { L = l; dir = [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; } }
        const mr = minRect(o.pts); if (!mr || mm(L) < 600) continue;
        const c = centroid(o.pts), n = [-dir[1], dir[0]], off = mr[1] / 2 + 250 / S;
        const A = [c[0] + n[0] * off, c[1] + n[1] * off], B = [c[0] - n[0] * off, c[1] - n[1] * off];
        const who = pt => { const u = unitAt(pt, st); if (u) return u; const r = roomAt(pt, st); return r && !r.unit && ['hallway', 'stair', 'entry'].includes(r.type) ? 'the shared ' + ROOM_LABEL[r.type] : null; };
        const ua = who(A), ub = who(B);
        if (!ua || !ub || ua === ub || (!/^Unit /.test(ua) && !/^Unit /.test(ub))) continue;
        const tn = (str(w.args[4]) || name(w)).replace(/^Basic Wall:/, '').replace(/:\d+$/, '');
        const pr = prop(w.id, ['OpenBuildingCode.fire_rating', 'Pset_WallCommon.FireRating']);
        const fromProp = pr ? rating(pr.v) : null, fromName = rating((tn.match(/\d+(?:[.,]\d+)?\s*(?:h\b|hr|hour|heure|min)[^,;]*/i) || [''])[0]);
        const key = [ua, ub].sort().join(' and ') + '|' + tn;
        if (!separations.has(key)) separations.set(key, { e: w, pair: [ua, ub].sort(), tn, ids: [], fromProp, fromName, pkey: pr && pr.key, storey: st });
        separations.get(key).ids.push(w.id);
      }
      // the sound rating, and the thinnest gypsum board on each face that needs it
      const soundAndBoard = (e, tn, id, f, faces) => {
        for (const [k, re] of [['stc', /(?:^|[^A])STC\s*[:=]?\s*(\d{2})/i], ['astc', /ASTC\s*[:=]?\s*(\d{2})/i]]) {
          const o = obc(e.id, k), ac = prop(e.id, ['Pset_WallCommon.AcousticRating', 'Pset_SlabCommon.AcousticRating']), m = tn.match(re) || (ac && String(ac.v).match(re)) || (k === 'stc' && ac && String(ac.v).match(/^\s*(\d{2})\s*(dB)?\s*$/));
          if (o !== undefined) { f[k] = o; note(id, k, 'obc', 'OpenBuildingCode.' + k); } else if (m) { f[k] = +m[1]; note(id, k, 'ifc', tn.match(re) ? `The type is named "${tn}"` : ac.key); }
        }
        const L = layerSetOf(e.id), g = L && faces(L);
        if (g) { f.gypsum_each_side = Math.min(...g.map(s => s.length ? Math.max(...s.map(x => near(x[1], 12.7, 15.9))) : 0)); note(id, 'gypsum_each_side', 'ifc', `Layers: ${layerText(L)} mm`); }
      };
      const unitStoreys = u => new Set(namedUnits.filter(x => 'Unit ' + unitName(x).toUpperCase() === u).map(x => x.storey)).size;
      for (const sp of separations.values()) {
        const id = gid(sp.e), f = { separation: true };
        const r = sp.fromProp !== null && sp.fromName !== null ? Math.max(sp.fromProp, sp.fromName) : sp.fromProp !== null ? sp.fromProp : sp.fromName;
        if (r !== null) { f.fire_rating = r; note(id, 'fire_rating', 'ifc', sp.fromName !== null && sp.fromName !== sp.fromProp ? `The wall type is named "${sp.tn}"${sp.pkey ? `; its ${sp.pkey} property says ${sp.fromProp === null ? 'nothing' : sp.fromProp + ' min'}` : ''}` : sp.pkey); }
        f.home_storeys = Math.max(...sp.pair.filter(u => /^Unit /.test(u)).map(unitStoreys)); note(id, 'home_storeys', 'derived', 'The most floors any home beside this wall is outlined on');
        f.separation_part = 'wall'; note(id, 'separation_part', 'derived', 'A wall with a home on at least one side');
        f.beside_corridor = sp.pair.some(u => /hallway/.test(u)); note(id, 'beside_corridor', 'derived', f.beside_corridor ? 'A shared hallway is on one side of this wall' : 'A home, or a shared stair or entrance, is on each side');
        soundAndBoard(sp.e, sp.tn, id, f, L => { const g = L.map((l, i) => IS.gypsum(l.name) ? [i, l.t] : null).filter(Boolean), k = L.findIndex(l => (IS.wood(l.name) || IS.steel(l.name)) && l.t >= 60); return k < 0 ? null : [g.filter(x => x[0] < k), g.filter(x => x[0] > k)]; });
        add('separation', sp.e, `Wall between ${sp.pair.join(' and ')}: ${sp.tn} (${sp.ids.length} wall${sp.ids.length > 1 ? 's' : ''})`, f, { _storey: sp.storey, _parts: sp.ids });
      }
      // floors with a different home above and below
      const decks = M.all('IFCSLAB', 'IFCSLABSTANDARDCASE').filter(x => enumOf(x.args[8]) !== 'ROOF' && !NOT_BUILDING.test(typeName(x))).map(x => ({ x, o: outline(M, x) })).filter(x => x.o).map(d => ({ ...d, z1: mm(d.o.z0 + d.o.height), z0: mm(d.o.z0) }));
      const stacked = new Map();
      for (const up of namedUnits) for (const lo of namedUnits) {
        const a = floors.findIndex(s => s.id === up.storey), c = floors.findIndex(s => s.id === lo.storey);
        if (c < 0 || a !== c + 1 || unitName(up).toUpperCase() === unitName(lo).toUpperCase()) continue;
        const at = [centroid(up.outline.pts), centroid(lo.outline.pts)].find(q => inside(q, up.outline.pts) && inside(q, lo.outline.pts));
        const d = at && decks.filter(d => Math.abs(d.z1 - floors[a].elev) < 250 && inside(at, d.o.pts)).sort((x, y) => (y.z1 - y.z0) - (x.z1 - x.z0))[0];
        if (!d) continue;
        const pair = ['Unit ' + unitName(lo).toUpperCase(), 'Unit ' + unitName(up).toUpperCase()], key = pair.join('|') + '|' + typeName(d.x);
        if (!stacked.has(key)) stacked.set(key, { d, pair, storey: up.storey });
      }
      for (const [key, q] of stacked) {
        const e = q.d.x, tn = typeName(e), id = gid(e) + '-' + q.pair.map(u => u.slice(5)).join('-'), f = { separation: true, separation_part: 'floor', beside_corridor: false };
        note(id, 'separation_part', 'derived', 'A floor with a different home above and below');
        const pr = prop(e.id, ['OpenBuildingCode.fire_rating', 'Pset_SlabCommon.FireRating']), a = pr ? rating(pr.v) : null, c = rating((tn.match(/\d+(?:[.,]\d+)?\s*(?:h\b|hr|hour|heure|min)[^,;]*/i) || [''])[0]);
        if (a !== null || c !== null) { f.fire_rating = Math.max(a || 0, c || 0); note(id, 'fire_rating', 'ifc', a !== null ? pr.key : `The floor type is named "${tn}"`); }
        f.home_storeys = Math.max(...q.pair.map(unitStoreys)); note(id, 'home_storeys', 'derived', 'The most floors either home is outlined on');
        soundAndBoard(e, tn, id, f, L => { const k = L.findIndex(l => IS.wood(l.name) && l.t >= 80); return k < 0 ? null : [L.map((l, i) => IS.gypsum(l.name) && i > k ? [i, l.t] : null).filter(Boolean)]; });
        add('separation', e, `Floor between ${q.pair.join(' and ')}: ${tn}`, f, { id, _storey: q.storey, _parts: [e.id] });
      }
    }
    if (!base.is_house && !separations.size) warnings.push(namedUnits.length ? 'No wall was found between two of the homes outlined in the model, so fire separations were not checked.' : 'Fire separations between homes were not checked: the model does not outline each home. Add a space named UNIT 1, UNIT 2 and so on around each home.');

    // A foundation is often drawn as a wall below the floor and another above it. The top is the top of the upper one.
    let castWalls = null;
    const topOf = w => {
      castWalls = castWalls || allWalls.filter(x => (layerSetOf(x.id) || []).some(l => (IS.concrete(l.name) || IS.block(l.name)) && l.t >= 100)).map(x => { const p = planPts(x); return p.length ? { b: bboxOf(p), z0: zBottom(x), z1: zTop(x) } : null; }).filter(Boolean);
      const p = planPts(w), t = zTop(w); if (!p.length || t === null) return t;
      const b = bboxOf(p), pad = 150 / S;
      return Math.max(t, ...castWalls.filter(x => x.z0 > t - 700 && x.z0 < t + 700 && x.b.x0 - pad < b.x1 && b.x0 - pad < x.b.x1 && x.b.y0 - pad < b.y1 && b.y0 - pad < x.b.y1).map(x => x.z1));
    };

    // walls, one element for each wall type
    for (const [tn, ws] of groupBy(allWalls, w => { const n = typeName(w); return NOT_BUILDING.test(n) ? null : n; })) {
      const e = ws.find(w => layerSetOf(w.id)), L = e && layerSetOf(e.id);
      if (!L) continue;
      const cast = L.filter(l => IS.concrete(l.name) && l.t >= 100), block = L.filter(l => IS.block(l.name) && l.t >= 100);
      const ext = ws.map(w => isExternal(w.id)), id = gid(e) + '-type', f = { wall_type: true };
      const outer = /demising|party wall|mitoyen|\bint(erior)?\b|partition/i.test(tn) ? false : ext.some(x => x === true) ? true : ext.every(x => x === false) ? false : null; // a wall between homes is often flagged as external
      if (outer !== null) { f.exterior = outer; note(id, 'exterior', 'ifc', outer || ext.every(x => x === false) ? 'Pset_WallCommon.IsExternal' : 'The type is named as an inside wall or a wall between homes'); }
      const frame = L.filter(l => (IS.wood(l.name) || IS.steel(l.name)) && !IS.furring(l.name) && l.t >= 60).sort((a, b) => b.t - a.t)[0];
      if (frame) {
        f.framing = IS.steel(frame.name) ? 'steel' : 'wood'; note(id, 'framing', 'ifc', `Layer "${frame.name}"`);
        f.framing_depth = near(frame.t, 64, 89, 140, 184, 235); note(id, 'framing_depth', 'ifc', `Layer "${frame.name}", ${frame.t} mm`);
        if (outer) {
          const at = ws.map(w => floorIndex(storeyOf(w.id))).filter(i => i !== null);
          if (at.length) { const n = above.length - 1 - Math.min(...at); f.floors_supported = n; note(id, 'floors_supported', 'derived', `Used from the ${above[Math.min(...at)].name}, with ${n} floor${n === 1 ? '' : 's'} above it: the most this wall can carry besides the roof`); }
        }
      }
      askSpacing(e, f, id, L); askPanels(e, f, id);
      const gyp = L.filter(l => IS.gypsum(l.name) && l.t >= 6 && l.t < 30);
      const inner = gyp.filter(l => !/sheath|exterior|densglass/i.test(l.name));
      if (inner.length && frame) { const t = Math.min(...inner.map(l => near(l.t, 9.5, 12.7, 15.9))); f.gypsum_thickness = t; note(id, 'gypsum_thickness', 'ifc', `The thinnest gypsum board in the wall (${layerText(inner)} mm). A board drawn within 0.75 mm of a stock size is taken as that size`); }
      const fi = frame ? L.indexOf(frame) : -1;
      if (outer && fi >= 0) {
        const gypAfter = L.slice(fi + 1).some(l => IS.gypsum(l.name)), gypBefore = L.slice(0, fi).some(l => IS.gypsum(l.name));
        const out = gypAfter && !gypBefore ? L.slice(0, fi) : gypBefore && !gypAfter ? L.slice(fi + 1) : L;
        const sh = out.filter(l => IS.panel(l.name) && l.t >= 3);
        if (sh.length) { f.sheathing_thickness = Math.max(...sh.map(l => l.t)); note(id, 'sheathing_thickness', 'ifc', `Layer "${sh[0].name}"`); }
        // the drained space behind the cladding: an air space or furring outside the sheathing
        const gap = out.filter(l => (IS.air(l.name) || IS.furring(l.name)) && l.t < 80 && L.indexOf(l) > 0 && L.indexOf(l) < L.length - 1);
        if (gap.length) { f.cladding_gap = Math.max(...gap.map(l => l.t)); note(id, 'cladding_gap', 'ifc', `Layer "${gap[0].name}" outside the framing`); }
      }
      const br = L.filter(l => IS.brick(l.name))[0];
      if (br && outer && frame) {
        f.veneer_thickness = br.t; note(id, 'veneer_thickness', 'ifc', `Layer "${br.name}"`);
        const i = L.indexOf(br), beside = [L[i - 1], L[i + 1]].find(l => l && IS.air(l.name));
        if (beside) { f.veneer_air_space = beside.t; note(id, 'veneer_air_space', 'ifc', `Layer "${beside.name}" beside the brick`); }
      }
      const foam = L.filter(l => IS.foam(l.name) && l.t >= 10);
      if (!foam.length) f.foam_in_wall = false;
      if (!foam.length) note(id, 'foam_in_wall', 'ifc', 'No foam layer in this wall type');
      if (foam.length) {
        f.foam_in_wall = true; note(id, 'foam_in_wall', 'ifc', `Layer "${foam[0].name}"`);
        const i0 = L.indexOf(foam[0]), i1 = L.indexOf(foam[foam.length - 1]);
        const cover = l => IS.gypsum(l.name) && l.t >= 12 || IS.concrete(l.name) && l.t >= 50 || IS.block(l.name) || IS.panel(l.name) && l.t >= 11;
        const o = obc(e.id, 'foam_covered');
        const boardSide = [L.slice(0, i0), L.slice(i1 + 1)].find(s => s.some(l => IS.gypsum(l.name) && l.t >= 12)), bothSides = L.slice(0, i0).some(cover) && L.slice(i1 + 1).some(cover);
        if (o !== undefined) { f.foam_covered = !!o; note(id, 'foam_covered', 'obc', 'OpenBuildingCode.foam_covered'); }
        else if (boardSide) { f.foam_covered = true; note(id, 'foam_covered', 'derived', 'Gypsum board covers the foam on the room side'); }
        else if (bothSides) { f.foam_covered = true; note(id, 'foam_covered', 'derived', 'Concrete, block or panels cover the foam on both sides'); }
      }
      if (frame || foam.length || br) add('wall-type', e, `Wall type: ${tn} (${many(ws, 'wall')})`, f, { id, _storey: storeyOf(e.id), _parts: ws.map(w => w.id) });

      // concrete and block walls that hold back soil
      const mass = cast.length ? cast : block;
      if (mass.length && !frame && (outer !== false || /foundation|fondation/i.test(tn))) {
        const low = ws.filter(w => { const b = zBottom(w); return b !== null && b < (grade === null ? 0 : grade); });
        if (!low.length) continue;
        const g = { foundation_wall: true }, fid = gid(e) + '-foundation';
        const n = (k, from, t) => note(fid, k, from, t);
        if (outer !== null) { g.exterior = outer; n('exterior', 'ifc', 'Pset_WallCommon.IsExternal'); }
        g.foundation_material = cast.length ? 'concrete' : 'block'; n('foundation_material', 'ifc', `Layer "${mass[0].name}"`);
        g.wall_thickness = Math.max(...mass.map(l => near(l.t, 150, 190, 200, 240, 250, 290, 300))); n('wall_thickness', 'ifc', `Layer "${mass[0].name}", ${mass[0].t} mm`);
        const hs = low.map(w => { const a = zTop(w), b = zBottom(w); return a !== null && b !== null ? a - b : null; }).filter(v => v !== null && v > 0);
        if (hs.length) { g.wall_height = Math.round(Math.max(...hs)); n('wall_height', 'derived', `The tallest of ${many(low, 'wall')} of this type`); }
        const so = obc(e.id, 'soil_height');
        if (so !== undefined) { g.soil_height = so; n('soil_height', 'obc', 'OpenBuildingCode.soil_height'); }
        else if (grade !== null && floors.length) { const d = Math.max(0, Math.round(grade - floors[0].elev)); g.soil_height = d; n('soil_height', 'derived', d ? `Ground (${Math.round(grade)} mm) above the lowest floor, ${floors[0].name}` : `The lowest floor, ${floors[0].name}, is above the ground, so there is soil of the same height on both sides. Over a crawl space, measure from its ground cover`); }
        const ts = obc(e.id, 'wall_top_supported');
        g.wall_top_supported = ts === undefined ? true : !!ts; n('wall_top_supported', ts === undefined ? 'assumed' : 'obc', ts === undefined ? 'Assumed the floor above braces the top of the wall' : 'OpenBuildingCode.wall_top_supported');
        for (const k of ['concrete_strength', 'wall_reinforced']) { const v = obc(e.id, k); if (v !== undefined) { g[k] = v; n(k, 'obc', 'OpenBuildingCode.' + k); } }
        if (g.concrete_strength === undefined) { const m = mass[0].name.match(/(\d{2})\s*MPa/i); if (m) { g.concrete_strength = +m[1]; n('concrete_strength', 'ifc', `The material is named "${mass[0].name}"`); } }
        const top = obc(e.id, 'foundation_above_ground');
        if (top !== undefined) { g.foundation_above_ground = top; n('foundation_above_ground', 'obc', 'OpenBuildingCode.foundation_above_ground'); }
        else if (grade !== null && outer) {
          const ts2 = low.map(topOf).filter(v => v !== null);
          if (ts2.length) { g.foundation_above_ground = Math.round(Math.max(...ts2) - grade); n('foundation_above_ground', 'derived', `Top of the foundation here (this wall and any concrete wall standing on it), against the ground level drawn in the model (${gradeLvl.name}, ${Math.round(grade)} mm)`); }
        }
        add('foundation-wall', e, `Foundation wall: ${tn} (${many(low, 'wall')})`, g, { _storey: storeyOf(e.id), _parts: low.map(w => w.id), id: fid });
      }
    }

    // floors, slabs on the ground and roofs, one element for each type
    const roofPart = e => e.type === 'IFCROOF' || enumOf(e.args[8]) === 'ROOF';
    const LANDING = /landing|palier/i, DECK = /deck|balcon|porch|terrace|patio|canopy|soffit|fascia|ramp|awning/i, PAD = /footing|semelle|\bpad\b/i;
    const slabs = M.all('IFCSLAB', 'IFCSLABSTANDARDCASE', 'IFCROOF').filter(e => !NOT_BUILDING.test(typeName(e)) && enumOf(e.args[8]) !== 'LANDING' && !(e.type === 'IFCROOF' && (kids.get(e.id) || []).length)); // a roof made of parts is read from its parts
    for (const [tn, ss] of groupBy(slabs.filter(e => !roofPart(e)), typeName)) {
      if (LANDING.test(tn) || PAD.test(tn)) continue;
      const e = ss.find(s => layerSetOf(s.id)), L = e && layerSetOf(e.id);
      if (!L) continue;
      const id = gid(e) + '-type', frame = L.find(l => (IS.wood(l.name) || IS.steel(l.name)) && l.t >= 80);
      const conc = L.filter(l => IS.concrete(l.name) && l.t >= 25);
      const onGround = !frame && conc.length && !/exterior|ext[eé]rieur/i.test(tn) && (/grade|ground|\bsog\b|basement|foundation|sous-sol|garage/i.test(tn) || has(L, 'gravel') || (storeyOf(e.id) && floors[0] && storeyOf(e.id) === floors[0].id));
      if (onGround) {
        const f = { slab_on_ground: true };
        f.concrete_thickness = Math.round(conc.reduce((a, l) => a + l.t, 0) * 10) / 10; note(id, 'concrete_thickness', 'ifc', `Concrete layer "${conc[0].name}"`);
        const gr = L.filter(l => IS.gravel(l.name));
        if (gr.length) { f.gravel_thickness = gr.reduce((a, l) => a + l.t, 0); note(id, 'gravel_thickness', 'ifc', `Layer "${gr[0].name}" under the slab`); }
        const below = L.slice(L.indexOf(conc[0]) + 1).find(l => IS.membrane(l.name) || IS.foam(l.name)) || L.find(l => IS.membrane(l.name) || IS.foam(l.name));
        if (below) { f.slab_dampproofed = true; note(id, 'slab_dampproofed', 'ifc', `Layer "${below.name}" with the slab`); }
        const inGarage = /garage|carport/i.test(tn); f.garage_slab = inGarage; note(id, 'garage_slab', 'derived', inGarage ? 'The slab is named as a garage slab' : 'The slab is not named as a garage slab');
        for (const k of ['concrete_thickness', 'gravel_thickness', 'slab_dampproofed']) { const v = obc(e.id, k); if (v !== undefined) { f[k] = v; note(id, k, 'obc', 'OpenBuildingCode.' + k); } }
        add('slab', e, `Slab on the ground: ${tn} (${many(ss, 'slab')})`, f, { id, _storey: storeyOf(e.id), _parts: ss.map(s => s.id) });
      } else if (frame && !DECK.test(tn) && !/roof|toit/i.test(tn)) {
        const i = L.indexOf(frame), up = L.slice(0, i), sub = up.filter(l => IS.panel(l.name));
        if (!sub.length) continue;
        const f = { floor_type: true }; f.framing_depth = frame.t; note(id, 'framing_depth', 'ifc', `Layer "${frame.name}"`);
        f.subfloor_thickness = Math.max(...sub.map(l => l.t)); note(id, 'subfloor_thickness', 'ifc', `Layer "${sub[0].name}" over the joists`);
        const top = up.find(l => /topping|gypcrete|gyp-?crete|underlay|chape/i.test(l.name)); f.subfloor_topping = !!top || sub.length > 1; note(id, 'subfloor_topping', 'ifc', top ? `Layer "${top.name}"` : sub.length > 1 ? 'Two layers of panel' : 'No topping or underlay layer over the subfloor');
        const strip = up.find(l => /hardwood|wood strip|wood floor|bois franc/i.test(l.name) && !/engineered|laminate/i.test(l.name) && l.t >= 19);
        if (strip) { f.wood_strip_floor = true; note(id, 'wood_strip_floor', 'ifc', `Layer "${strip.name}"`); }
        askSpacing(e, f, id, L); askPanels(e, f, id);
        add('floor-type', e, `Floor type: ${tn} (${many(ss, 'floor')})`, f, { id, _storey: storeyOf(e.id), _parts: ss.map(s => s.id) });
      }
    }
    const COVERING = [['asphalt-shingles', /asphalt shingle|bardeau d'asphalte|\bshingle/i], ['wood-shingles', /(wood|cedar) shingle|bardeau de c/i], ['shakes', /shake/i], ['tile-slate', /slate|clay tile|ardoise/i], ['membrane', /membrane|modified bitumen|sbs|sopra|\btpo\b|\bepdm\b/i], ['metal', /metal roof|standing seam|corrugated|profiled metal|tôle|steel roof/i]];
    // The slope of a roof part drawn as one flat plane: the plane that fits its corners, if every corner lies within the roof's thickness of it.
    const planeSlope = e => {
      const p = shapePoints(M, e, 400).map(q => [mm(q[0]), mm(q[1]), mm(q[2])]); if (p.length < 6) return null;
      const m = [0, 1, 2].map(k => p.reduce((a, q) => a + q[k], 0) / p.length); let xx = 0, yy = 0, xy = 0, xz = 0, yz = 0;
      for (const q of p) { const x = q[0] - m[0], y = q[1] - m[1], z = q[2] - m[2]; xx += x * x; yy += y * y; xy += x * y; xz += x * z; yz += y * z; }
      const det = xx * yy - xy * xy; if (!(det > 1e-6 * xx * yy)) return null;
      const a = (xz * yy - yz * xy) / det, b = (yz * xx - xz * xy) / det, v = Math.round(Math.hypot(a, b) * 1000) / 1000;
      const T = (layerSetOf(e.id) || []).reduce((t, l) => t + l.t, 0) * Math.hypot(1, v), off = Math.max(...p.map(q => Math.abs(q[2] - m[2] - a * (q[0] - m[0]) - b * (q[1] - m[1]))));
      return v >= 0.005 && v < 5 && off <= T * 0.6 + 5 ? { v, key: 'Measured from the shape: every corner lies on one sloped plane', from: 'derived' } : null;
    };
    const slopeOf = e => { const p = prop(e.id, ['OpenBuildingCode.roof_slope']); if (p) return { v: +p.v, key: p.key, from: 'obc' }; const a = prop(e.id, ['Pset_SlabCommon.PitchAngle', 'Pset_RoofCommon.ProjectedPitch']); if (a && typeof a.v === 'number' && a.v > 0 && a.v < 80) return { v: Math.round(Math.tan(a.v * Math.PI / 180) * 1000) / 1000, key: `${a.key}, ${Math.round(a.v * 10) / 10}°`, from: 'ifc' }; return planeSlope(e); };
    for (const [key, rs] of groupBy(slabs.filter(e => roofPart(e) && !DECK.test(typeName(e))), e => { const s = slopeOf(e); return layerSetOf(e.id) ? typeName(e) + '|' + (s ? s.v : '') : null; })) {
      const e = rs[0], tn = typeName(e), L = layerSetOf(e.id), id = gid(e) + '-type', f = { roof_type: true }, s = slopeOf(e);
      const cov = L.map(l => ({ l, k: (COVERING.find(c => c[1].test(l.name) && !(c[0] === 'membrane' && IS.membrane(l.name) && /vapou?r|air/i.test(l.name))) || [])[0] })).find(x => x.k);
      const wood = cov && COVERING[1][1].test(cov.l.name) ? 'wood-shingles' : cov && cov.k; // "cedar shingle" also matches the shingle pattern
      // on Z-girts the membrane is the layer under the real roofing, which goes on the girts
      if (cov && L.indexOf(cov.l) <= 2 && !(cov.k === 'membrane' && /z[- ]?gi?ri?t/i.test(tn))) { f.roof_covering = wood; note(id, 'roof_covering', 'ifc', `Layer "${cov.l.name}"`); }
      if (s && !(s.v === 0 && s.from === 'ifc')) { f.roof_slope = s.v; note(id, 'roof_slope', s.from, s.key); }
      const sh = L.filter(l => IS.panel(l.name) && l.t >= 3);
      if (sh.length) { f.sheathing_thickness = Math.max(...sh.map(l => l.t)); note(id, 'sheathing_thickness', 'ifc', `Layer "${sh[0].name}"`); }
      askSpacing(e, f, id, L); askPanels(e, f, id);
      for (const k of ['low_slope_system']) { const v = obc(e.id, k); if (v !== undefined) { f[k] = v; note(id, k, 'obc', 'OpenBuildingCode.' + k); } }
      if (f.roof_covering || f.sheathing_thickness) add('roof-type', e, `Roof: ${tn}${s && s.v ? `, slope ${Math.round(s.v * 100) / 100} in 1` : ''} (${many(rs, 'part')})`, f, { id, _storey: storeyOf(e.id), _parts: rs.map(r => r.id) });
    }

    // ---------- footings and columns ----------
    const sizeIn = t => { const m = t.match(/(\d+(?:\.\d+)?)\s*(mm|"|in)?\s*x\s*(\d+(?:\.\d+)?)\s*(mm|"|in)?/i); if (!m) return null; const k = /"|in/i.test((m[2] || '') + (m[4] || '')) ? 25.4 : 1; return [+m[1] * k, +m[3] * k]; };
    const footSize = e => {
      const o = outline(M, e), r = o && minRect(o.pts), h = o && mm(o.height), nm = sizeIn(typeName(e));
      if (nm && Math.min(...nm) >= 90) return { w: Math.round(Math.max(...nm)), t: Math.round(Math.min(...nm)), from: 'ifc', note: `The footing type is named "${typeName(e)}": the larger number is its width` };
      return r && h > 0 ? { w: Math.round(mm(r[1])), t: Math.round(h), from: 'derived', note: 'Measured from the footing\'s shape' } : null;
    };
    const wallsLow = allWalls.map(w => ({ w, o: outline(M, w) })).filter(x => x.o);
    const wallOver = e => { // the wall standing on a footing, found near the footing's middle
      const p = planPts(e); if (!p.length) return null;
      const c = centroid(p), top = zTop(e), r = minRect(p); if (!r) return null;
      return wallsLow.map(x => ({ ...x, r: minRect(x.o.pts), z: mm(x.o.z0) })).filter(x => x.r && Math.abs(x.z - top) < 400 && (inside(c, x.o.pts) || inside(centroid(x.o.pts), p))).sort((a, b) => b.r[0] - a.r[0])[0] || null;
    };
    const strips = M.all('IFCFOOTING').filter(e => !/PAD|PILE/.test(enumOf(e.args[8])));
    const underSlab = !!firstStorey && floors[0].id === firstStorey.id && elements.some(x => x.kind === 'slab' && x._storey === firstStorey.id); // the ground floor is a slab on the ground
    const carried = above.length ? Math.min(3, Math.max(1, above.length - (underSlab ? 1 : 0))) : null;
    for (const [key, fs] of groupBy(strips.map(e => { const s = footSize(e), w = s && wallOver(e); return s && { e, s, w, use: w ? isExternal(w.w.id) : null }; }).filter(Boolean), x => `${x.s.w}|${x.s.t}|${x.use}`)) {
      const { e, s, w, use } = fs[0], id = gid(e), f = { footing: true };
      f.footing_width = s.w; note(id, 'footing_width', s.from, s.note); f.footing_thickness = s.t; note(id, 'footing_thickness', s.from, s.note);
      if (use !== null) { f.footing_under = use ? 'outside wall' : 'inside wall'; note(id, 'footing_under', 'derived', `The wall standing on it is ${use ? '' : 'not '}marked as an outside wall`); }
      if (w) { const p = Math.max(0, Math.round((s.w - mm(w.r[1])) / 2)); f.footing_projection = p; note(id, 'footing_projection', 'derived', `Half of the footing width less the wall's ${Math.round(mm(w.r[1]))} mm, taking the wall as centred`); }
      const o = obc(e.id, 'floors_supported');
      if (o !== undefined) { f.floors_supported = o; note(id, 'floors_supported', 'obc', 'OpenBuildingCode.floors_supported'); }
      else if (carried) { f.floors_supported = carried; note(id, 'floors_supported', 'derived', `${above.length} storey${above.length > 1 ? 's' : ''} above ground${underSlab ? '; the ground floor is taken to rest on the ground, not on the footing' : ', the ground floor included, as no slab on the ground is drawn for it'}`); }
      add('footing', e, `Strip footing ${s.w} × ${s.t} mm${use === null ? '' : use ? ', under outside walls' : ', under inside walls'} (${many(fs, 'footing')})`, f, { _storey: storeyOf(e.id), _parts: fs.map(x => x.e.id) });
    }
    const cols = M.all('IFCCOLUMN', 'IFCCOLUMNSTANDARDCASE').map(e => {
      const o = outline(M, e), pts = o ? o.pts : shapePoints(M, e, 300).map(p => [p[0], p[1]]), r = pts.length >= 3 && minRect(pts); if (!r) return null;
      const text = typeName(e) + ' ' + str(e.args[2]) + ' ' + materialName(e.id);
      const kind = /steel|\bhss\b|\bcft|pipe|metal(?!.*wood)|acier|\bw\d+x/i.test(text) && !/lumber|timber|wood/i.test(text) ? 'steel' : /block|\bcmu\b|masonry/i.test(text) ? 'block' : /concrete|b[ée]ton/i.test(text) ? 'concrete' : /lumber|timber|wood|bois|\bply\b|glulam/i.test(text) ? 'wood' : null;
      const long = mm(r[0]), short = mm(r[1]), round = o && o.pts.length > 8 && Math.abs(long - short) < 4;
      return kind && short > 30 && long < 1200 ? { e, kind, long: near(long, 89, 140, 184, 190, 200, 240, 290, 300), short: near(short, 89, 140, 184, 190, 200, 240, 290, 300), round, tn: typeName(e) } : null;
    }).filter(Boolean);
    for (const [key, cs] of groupBy(cols, c => `${c.kind}|${c.tn}|${Math.round(c.long)}|${Math.round(c.short)}`)) {
      const c = cs[0], id = gid(c.e), f = { column: true, column_material: c.kind }, loc = locate(c.e), r = loc.space && spaceById.get(loc.space);
      note(id, 'column_material', 'ifc', `Read from the type and material names: ${c.tn}`);
      f.column_width = Math.round(c.short); note(id, 'column_width', 'derived', `Measured from the column's shape: ${Math.round(c.long)} × ${Math.round(c.short)} mm${c.round ? ', round' : ''}`);
      f.column_depth = Math.round(c.long); note(id, 'column_depth', 'derived', 'Measured from the column\'s shape');
      f.column_round = !!c.round; note(id, 'column_round', 'derived', c.round ? 'A round shape' : 'Not a round shape');
      const wt = obc(c.e.id, 'column_wall_thickness'); if (wt !== undefined) { f.column_wall_thickness = wt; note(id, 'column_wall_thickness', 'obc', 'OpenBuildingCode.column_wall_thickness'); }
      else { const m = c.tn.match(/(\d+(?:\.\d+)?)x(\d+(?:\.\d+)?)$/i); if (c.kind === 'steel' && m && +m[2] < 20) { f.column_wall_thickness = +m[2]; note(id, 'column_wall_thickness', 'ifc', `The type is named "${c.tn}"`); } }
      const ok = obc(c.e.id, 'column_calculated'); if (ok !== undefined) { f.column_calculated = !!ok; note(id, 'column_calculated', 'obc', 'OpenBuildingCode.column_calculated'); }
      f.garage_column = !!(r && r.type === 'garage'); note(id, 'garage_column', 'derived', f.garage_column ? `Stands in ${r.label}` : 'Not in a garage or carport drawn in the model');
      add('column', c.e, `${c.kind[0].toUpperCase() + c.kind.slice(1)} column: ${c.tn} (${many(cs, 'column')})`, f, { _storey: loc.storey, _parts: cs.map(x => x.e.id) });
    }

    // ---------- garages ----------
    for (const g of rooms.filter(r => r.type === 'garage')) {
      const id = g.guid, f = { garage: true }, st = storeys.find(s => s.id === g.storey);
      const ch = ceilingOf(g); if (ch) { f.ceiling_height = ch.v; note(id, 'ceiling_height', ch.from, ch.note); }
      const link = doors.find(d => d.rooms.includes(g) && d.rooms.some(r => r && r !== g && r.type !== 'outdoor'));
      const step = obc(g.id, 'garage_floor_step');
      if (step !== undefined) { f.garage_floor_step = step; note(id, 'garage_floor_step', 'obc', 'OpenBuildingCode.garage_floor_step'); }
      else if (link && g.outline) { const d = mm(link.mid[2]) - mm(g.outline.z0); if (Math.abs(d) < 1500) { f.garage_floor_step = Math.round(d); note(id, 'garage_floor_step', 'derived', 'The bottom of the door to the home, above the garage floor'); } }
      f.garage_attached = !!link; note(id, 'garage_attached', 'derived', link ? 'A door leads from the garage to the home' : 'No door leads from the garage to the home');
      const dr = obc(g.id, 'garage_drained'); if (dr !== undefined) { f.garage_drained = !!dr; note(id, 'garage_drained', 'obc', 'OpenBuildingCode.garage_drained'); }
      add('garage', g.e, g.label + (st ? ` (${st.name.toLowerCase()})` : ''), f, { _space: g.id, _storey: g.storey, _parts: [g.id] });
    }

    // ---------- ramps ----------
    for (const r of M.all('IFCRAMP', 'IFCRAMPFLIGHT').filter(r => !(r.type === 'IFCRAMP' && (kids.get(r.id) || []).some(k => (M.get(k) || {}).type === 'IFCRAMPFLIGHT')))) {
      const id = gid(r), f = { ramp: true }, pts = shapePoints(M, r, 800), box = pts.length >= 6 ? minRect(pts.map(p => [p[0], p[1]])) : null;
      let geo = null;
      if (box) { // the top surface at each end, along the longer side of the ramp
        const c = centroid(pts.map(p => [p[0], p[1]])), far = pts.reduce((a, b) => Math.hypot(b[0] - c[0], b[1] - c[1]) > Math.hypot(a[0] - c[0], a[1] - c[1]) ? b : a);
        const bb = bboxOf(pts), dir = bb.x1 - bb.x0 >= bb.y1 - bb.y0 ? [1, 0] : [0, 1], at = p => p[0] * dir[0] + p[1] * dir[1];
        const lo = Math.min(...pts.map(at)), hi = Math.max(...pts.map(at)), tip = v => Math.max(...pts.filter(p => Math.abs(at(p) - v) < (hi - lo) * 0.02).map(p => p[2]));
        const rise = Math.abs(mm(tip(lo)) - mm(tip(hi))), len = mm(hi - lo);
        if (rise > 20 && len > 300 && far) geo = { rise: Math.round(rise), slope: Math.round(rise / len * 1000) / 1000, width: Math.round(mm(box[1])) };
      }
      const got = (k, v, from, t) => { const o = obc(r.id, k); if (o !== undefined) { f[k] = o; note(id, k, 'obc', 'OpenBuildingCode.' + k); } else if (v !== undefined && v !== null) { f[k] = v; note(id, k, from, t); } };
      const ang = prop(r.id, ['Pset_RampFlightCommon.Slope', 'Pset_RampCommon.RequiredSlope']);
      got('ramp_slope', geo ? geo.slope : ang && typeof ang.v === 'number' && ang.v > 0 && ang.v < 45 ? Math.round(Math.tan(ang.v * Math.PI / 180) * 1000) / 1000 : null, geo ? 'derived' : 'ifc', geo ? 'Rise over length of the ramp\'s top surface' : ang && ang.key);
      got('ramp_rise', geo && geo.rise, 'derived', 'Difference in height between the two ends of the ramp');
      got('ramp_width', geo && geo.width, 'derived', 'The shorter side of the ramp in plan');
      const h = prop(r.id, [/\.(Headroom|RequiredHeadroom)$/i]); got('headroom', h ? lenOf(h) : null, 'ifc', h && h.key);
      const ex = prop(r.id, ['Pset_RampCommon.IsExternal']); if (ex) { f.exterior = !!ex.v; note(id, 'exterior', 'ifc', ex.key); }
      const af = obc(r.id, 'barrier_free_ramp'); f.barrier_free_ramp = !!af; note(id, 'barrier_free_ramp', af === undefined ? 'assumed' : 'obc', af === undefined ? 'Assumed not part of a barrier-free path, which has stricter limits (Section 3.8)' : 'OpenBuildingCode.barrier_free_ramp');
      add('ramp', r, name(r) || 'Ramp', f, { _storey: storeyOf(r.id), _outline: outline(M, r), _parts: [r.id, ...(kids.get(r.id) || [])] });
    }

    // ---------- stairs and guards ----------
    const railConflicts = [];
    const railings = M.all('IFCRAILING', 'IFCRAILINGSTANDARDCASE').map(r => {
      const pt = enumOf(r.args[8]); const nm = name(r) + ' ' + str(r.args[4]);
      const kind = pt === 'HANDRAIL' ? 'handrail' : (pt === 'GUARDRAIL' || pt === 'BALUSTRADE') ? 'guard' : /hand ?rail|main courante/i.test(nm) ? 'handrail' : 'guard';
      const h = prop(r.id, ['OpenBuildingCode.guard_height', 'OpenBuildingCode.handrail_height', 'Pset_RailingCommon.Height', /\.(Railing )?Height$/i]);
      const gap = obc(r.id, 'guard_gap') ?? lenOf(prop(r.id, [/baluster spacing|clear (opening|gap)/i]));
      let height = h ? lenOf(h) : null;
      if (h && h.key === 'Pset_RailingCommon.Height') {
        const th = lenOf(typeProp(r.id, h.key));
        if (th != null && height != null && Math.abs(th - height) > 10) {
          railConflicts.push(`${Math.round(height)} mm on the railing, ${Math.round(th)} mm on its type`);
          height = null;
        }
      }
      return { e: r, id: r.id, kind, height, hkey: h && h.key, gap, drop: obc(r.id, 'drop'), above: obc(r.id, 'surface_above_ground'), ext: (prop(r.id, ['Pset_RailingCommon.IsExternal']) || {}).v, used: false };
    });
    if (railConflicts.length) warnings.push(`${railConflicts.length} railing${railConflicts.length > 1 ? 's give' : ' gives'} two different heights (for example ${railConflicts[0]}), so their heights were not checked. Put the real height in OpenBuildingCode.handrail_height or guard_height.`);
    const railById = new Map(railings.map(r => [r.id, r]));
    // extent of a product and everything grouped under it, in millimetres
    const bbCache = new Map();
    const descAll = id => { const out = [id]; const stk = [id]; while (stk.length) { const x = stk.pop(); for (const k of kids.get(x) || []) { out.push(k); stk.push(k); } } return out; };
    const extent = id => {
      if (bbCache.has(id)) return bbCache.get(id);
      const pts = descAll(id).flatMap(x => { const e = M.get(x); return e && e.args.length > 6 ? shapePoints(M, e, 1500) : []; });
      const b = bboxOf(pts.map(p => [mm(p[0]), mm(p[1]), mm(p[2])])); bbCache.set(id, b ? { ...b, pts } : null); return bbCache.get(id);
    };
    const overlap = (a, b, pad) => a && b && a.x0 - pad < b.x1 && b.x0 - pad < a.x1 && a.y0 - pad < b.y1 && b.y0 - pad < a.y1 && Math.min(a.z1, b.z1) - Math.max(a.z0, b.z0) > 300;
    const STRAIGHT = /^(STRAIGHT_RUN_STAIR|TWO_STRAIGHT_RUN_STAIR|QUARTER_LANDING_STAIR|HALF_LANDING_STAIR|THREE_QUARTER_TURN_STAIR|DOUBLE_RETURN_STAIR|STRAIGHT)$/;
    const TAPER = /(WINDING|SPIRAL|CURVED|FREEFORM)/;
    const stairs = M.all('IFCSTAIR');
    const flightsDone = new Set();
    // Homes outlined only above the ground floor, and indoor stairs that start on the ground floor outside every outline.
    // With at least one such stair per upstairs home, the model does not say whether each stair serves one home or all of them.
    const lowUnits = new Set(namedUnits.filter(u => firstStorey && u.storey === firstStorey.id).map(u => unitName(u).toUpperCase()));
    const upperHomes = unitNames.filter(u => !lowUnits.has(u)).length;
    const isOutdoor = s => (prop(s.id, ['Pset_StairCommon.IsExternal']) || {}).v === true;
    const entryStairs = !upperHomes ? 0 : stairs.filter(s => {
      if (isOutdoor(s) || !firstStorey || storeyOf(s.id) !== firstStorey.id) return false;
      const x = extent(s.id), at = x ? [(x.x0 + x.x1) / 2 / S, (x.y0 + x.y1) / 2 / S] : locate(s).pt;
      return !unitAt(at, null);
    }).length;
    const oneStairPerUpperHome = upperHomes > 0 && entryStairs >= upperHomes;
    const desc = id => { const out = []; const st = [id]; while (st.length) { const x = st.pop(); for (const k of kids.get(x) || []) { out.push(k); st.push(k); } } return out; };
    function stairElement(stairE, flightE, label) {
      const sid = stairE ? stairE.id : flightE.id;
      const id = gid(flightE || stairE), f = { stair: true };
      const n = (k, from, t) => note(id, k, from, t);
      const src = flightE || stairE;
      const pick = (fact, keys, attrIdx, unitless) => {
        const o = obc(src.id, fact) ?? (stairE ? obc(stairE.id, fact) : undefined);
        if (o !== undefined) { f[fact] = o; n(fact, 'obc', `OpenBuildingCode.${fact}`); return; }
        const p = prop(src.id, keys) || (stairE && stairE !== src ? prop(stairE.id, keys) : null);
        if (p && typeof p.v === 'number' && p.v > 0) { f[fact] = unitless ? p.v : lenOf(p); n(fact, 'ifc', p.key); return; }
        if (attrIdx !== undefined && flightE && typeof flightE.args[attrIdx] === 'number') { f[fact] = unitless ? flightE.args[attrIdx] : mm(flightE.args[attrIdx]); n(fact, 'ifc', `IfcStairFlight attribute ${['NumberOfRisers', 'NumberOfTreads', 'RiserHeight', 'TreadLength'][attrIdx - 8]}`); }
      };
      pick('risers', ['Pset_StairFlightCommon.NumberOfRiser', 'Pset_StairCommon.NumberOfRiser', /Actual Number of Risers$/i, /NumberOfRisers?$/i], 8, true);
      pick('rise', ['Pset_StairFlightCommon.RiserHeight', 'Pset_StairCommon.RiserHeight', /Actual Riser Height$/i], 10);
      pick('run', ['Pset_StairFlightCommon.TreadLength', 'Pset_StairCommon.TreadLength', /Actual Tread Depth$/i], 11);
      pick('stair_width', [/Actual Run Width$/i, /\.(Clear ?)?Width$/i]);
      let straightShape = false;
      if (flightE && f.risers && f.run) {
        // no width property: measure the flight's own shape. One side of the smallest rectangle around it is the going
        // (treads × run); the other is the width.
        const ex = extent(flightE.id); const mr = ex && minRect(ex.pts.map(q => [mm(q[0]), mm(q[1])]));
        if (mr && f.stair_width !== undefined) { const going = (f.risers - 1) * f.run; straightShape = Math.min(Math.abs(mr[0] - going), Math.abs(mr[1] - going)) < Math.max(150, going * 0.12); }
        else if (mr) {
          const going = (f.risers - 1) * f.run; const wd = Math.abs(mr[0] - going) <= Math.abs(mr[1] - going) ? mr[1] : mr[0];
          const fits = Math.min(Math.abs(mr[0] - going), Math.abs(mr[1] - going)) < Math.max(150, going * 0.12);
          if (fits) straightShape = true;
          if (fits && wd >= 500 && wd <= 3000) { f.stair_width = Math.round(wd); n('stair_width', 'derived', `Measured from the flight's shape in the model: ${Math.round(Math.max(mr[0], mr[1]))} × ${Math.round(Math.min(mr[0], mr[1]))} mm in plan, of which ${Math.round(going)} mm is the going`); }
        }
      }
      if (f.stair_width !== undefined && f.stair_width < 300) delete f.stair_width;
      pick('headroom', [/\.Headroom$/i]);
      pick('flight_height', []);
      if (f.flight_height === undefined && f.risers && f.rise) { f.flight_height = Math.round(f.risers * f.rise); n('flight_height', 'derived', `${f.risers} risers × ${f.rise} mm`); }
      const td = obc(src.id, 'tread_depth');
      if (td !== undefined) { f.tread_depth = td; n('tread_depth', 'obc', 'OpenBuildingCode.tread_depth'); }
      else if (f.run !== undefined) {
        const no = prop(src.id, ['Pset_StairFlightCommon.NosingLength', 'Pset_StairCommon.NosingLength', /Nosing Length$/i]);
        if (no) { f.tread_depth = Math.round((f.run + lenOf(no)) * 10) / 10; n('tread_depth', 'derived', `Run + nosing (${lenOf(no)} mm, ${no.key})`); }
      }
      for (const k of ['rise_diff_adjacent', 'rise_diff_flight', 'run_diff_adjacent', 'run_diff_flight']) {
        const o = obc(src.id, k);
        if (o !== undefined) { f[k] = o; n(k, 'obc', 'OpenBuildingCode.' + k); }
        else if (f.rise !== undefined && f.run !== undefined) { f[k] = 0; n(k, 'derived', 'The model gives one riser height and one run for the whole flight, so every step is the same'); }
      }
      const ext = prop(sid, ['Pset_StairCommon.IsExternal', 'Pset_StairFlightCommon.IsExternal']);
      f.exterior = ext ? !!ext.v : false; n('exterior', ext ? 'ifc' : 'assumed', ext ? ext.key : 'Assumed indoors');
      // does the stair serve one home?
      let one, oneFrom = 'derived', oneWhy;
      const sLoc = locate(flightE || stairE); const sRoom = sLoc.space && spaceById.get(sLoc.space);
      // the home the stair sits in: by the middle of its shape, against the home outlines of its own floor, then of any floor
      const sEx = extent((flightE || stairE).id); const sMid = sEx ? [(sEx.x0 + sEx.x1) / 2 / S, (sEx.y0 + sEx.y1) / 2 / S] : sLoc.pt;
      const sUnit = unitAt(sMid, sLoc.storey) || unitAt(sLoc.pt, sLoc.storey) || unitAt(sMid, null) || unitAt(sLoc.pt, null);
      const outlinedAll = namedUnits.some(u => u.storey === sLoc.storey) && unitNames.length >= base.dwelling_units;
      if (base.is_house) { one = !base.secondary_suite; oneWhy = one ? 'The building is one home' : 'A house with a secondary suite: the stair may serve both homes'; }
      else if (isSet(ov.stairs_shared)) { one = !ov.stairs_shared; oneFrom = 'user'; oneWhy = 'You set this'; }
      else if (sUnit) { one = true; oneWhy = `Inside ${sUnit}`; }
      else if (sRoom && sRoom.unit) { one = true; oneWhy = `Inside ${sRoom.unit}`; }
      else if (outlinedAll && kindHit && kindHit[2] === 'row of houses') { one = true; oneFrom = 'assumed'; oneWhy = 'Outside the homes outlined in the model, but taken to serve one home, as stairs in a row of houses do. Change it under About the building'; }
      else if (outlinedAll && !oneStairPerUpperHome) { one = false; oneWhy = 'Outside every home outlined in the model, so it is shared'; }
      else if (outlinedAll) one = undefined; // as many stairs as upstairs homes: each may serve one home, or all may be shared
      else if (kindHit && kindHit[2] === 'row of houses') { one = true; oneWhy = 'In a row of houses each stair is inside one home'; }
      else { one = true; oneFrom = 'assumed'; oneWhy = 'Assumed inside one home: the model does not outline its homes. Change it under About the building'; }
      if (one !== undefined) {
        f.serves_one_home = one; n('serves_one_home', oneFrom, oneWhy);
        f.homes_served = one ? 1 : base.dwelling_units; n('homes_served', 'derived', one ? 'One home' : 'Every home in the building');
      }
      if (one !== undefined || f.exterior) f.within_home = !f.exterior && (base.is_house || one);
      if (f.within_home !== undefined) n('within_home', 'derived', f.within_home ? 'An indoor stair inside a home' : f.exterior ? 'Outdoors' : 'Shared between homes');
      const fe = prop(sid, ['Pset_StairCommon.FireExit']);
      f.exit_stair = fe ? !!fe.v : false; n('exit_stair', fe ? 'ifc' : 'assumed', fe ? fe.key : 'Assumed not a required exit stair (a stair inside a house usually is not)');
      if (one !== undefined || base.service_only) f.stair_class = base.service_only ? 'service' : (base.is_house || one) ? 'private' : 'public'; if (f.stair_class) n('stair_class', 'derived', f.stair_class === 'private' ? (base.is_house && !one ? 'Private: inside a house with a secondary suite' : 'Private: it serves one home') : 'Public: it serves more than one home');
      const slope = obc(src.id, 'lands_on_slope');
      f.lands_on_slope = slope === undefined ? false : !!slope; n('lands_on_slope', slope !== undefined ? 'obc' : f.exterior ? 'assumed' : 'derived', slope !== undefined ? 'OpenBuildingCode.lands_on_slope' : f.exterior ? 'Assumed to land on level ground' : 'An indoor stair lands on level floors');
      const tp = stairE ? enumOf(stairE.args[8]) : '';
      const tt = obc(sid, 'tapered_treads');
      if (tt !== undefined) { f.tapered_treads = !!tt; n('tapered_treads', 'obc', 'OpenBuildingCode.tapered_treads'); }
      else if (STRAIGHT.test(tp)) { f.tapered_treads = false; n('tapered_treads', 'ifc', `Stair type ${tp.toLowerCase().replace(/_/g, ' ')}: no tapered treads`); }
      else if (TAPER.test(tp)) { f.tapered_treads = true; n('tapered_treads', 'ifc', `Stair type ${tp.toLowerCase().replace(/_/g, ' ')}`); }
      else if (straightShape) { f.tapered_treads = false; n('tapered_treads', 'derived', 'The flight is a straight rectangle in plan, as long as its treads: no tapered treads'); }
      f.spiral = /SPIRAL/.test(tp) || /spiral|colima[çc]on/i.test(label); n('spiral', 'derived', f.spiral ? 'The stair is typed or named as a spiral stair' : 'Not typed or named as a spiral stair');
      const opr = obc(src.id, 'open_risers') ?? (prop(sid, [/Open ?Risers?$/i]) || {}).v;
      if (typeof opr === 'boolean') { f.open_risers = opr; n('open_risers', 'ifc', 'A property of the stair says so'); }
      // railings that belong to this stair
      const mine = desc(sid).map(x => railById.get(x)).filter(Boolean);
      // railings drawn beside the stair but not grouped with it (Revit exports them apart): match them by position
      const sx = extent(sid);
      const along = (a, b) => { // how much of railing b's plan extent lies over stair a (padded 150 mm)
        if (!overlap(a, b, 150)) return 0;
        const w = Math.max(100, b.x1 - b.x0), h = Math.max(100, b.y1 - b.y0);
        const ox = Math.min(a.x1 + 150, b.x1) - Math.max(a.x0 - 150, b.x0), oy = Math.min(a.y1 + 150, b.y1) - Math.max(a.y0 - 150, b.y0);
        return Math.max(0, Math.min(w, Math.max(ox, 100))) * Math.max(0, Math.min(h, Math.max(oy, 100))) / (w * h);
      };
      if (sx && !mine.length) for (const r of railings) if (!r.used && along(sx, extent(r.id)) >= 0.5) { mine.push(r); r.near = true; }
      if (mine.length) {
        f.handrail_count = mine.length;
        n('handrail_count', 'derived', mine.length ? `${mine.length} railing${mine.length > 1 ? 's' : ''} along the stair in the model${mine.some(r => r.near) ? ' (matched by position)' : ''}. A railing on a stair is taken to carry a handrail` : 'No railing in the model runs along this stair');
      }
      const gz = obc(src.id, 'glazing_beside_stair');
      if (gz !== undefined) { f.glazing_beside_stair = !!gz; n('glazing_beside_stair', 'obc', 'OpenBuildingCode.glazing_beside_stair'); }
      else if (sx) {
        const wn = windows.find(w => { const x = mm(w.pt[0]), y = mm(w.pt[1]); return x > sx.x0 - 300 && x < sx.x1 + 300 && y > sx.y0 - 300 && y < sx.y1 + 300 && w.z > sx.z0 - 200 && w.z < sx.z1 + 1070; });
        f.glazing_beside_stair = !!wn; n('glazing_beside_stair', 'derived', wn ? `${wn.name || 'A window'} sits within 300 mm of the stair` : 'No window in the model is within 300 mm of the stair');
      }
      mine.forEach(r => { r.used = true; });
      const hr = mine.filter(r => r.kind === 'handrail' && r.height != null).map(r => r.height).sort((a, b) => a - b);
      if (hr.length) { f.handrail_height = hr[0] < 865 ? hr[0] : hr[hr.length - 1]; n('handrail_height', 'ifc', `Handrail height (${mine.find(r => r.kind === 'handrail').hkey})${hr.length > 1 ? `, the worst of ${hr.length}` : ''}`); }
      const gs = mine.filter(r => r.kind === 'guard');
      const gh = gs.filter(r => r.height != null).map(r => r.height);
      f.has_guard = gs.length > 0; n('has_guard', 'ifc', gs.length ? `${gs.length} guard${gs.length > 1 ? 's' : ''} along the stair` : 'No guard along the stair');
      if (gh.length) { f.guard_height = Math.min(...gh); n('guard_height', 'ifc', `Lowest guard along the stair (${gs[0].hkey})`); }
      const gg = gs.map(r => r.gap).filter(v => v != null);
      if (gg.length) { f.guard_gap = Math.max(...gg); n('guard_gap', 'obc', 'OpenBuildingCode.guard_gap on the guard (largest)'); }
      const drops = [obc(src.id, 'drop'), stairE && obc(stairE.id, 'drop'), ...gs.map(r => r.drop)].filter(v => v != null);
      if (drops.length) { f.drop = Math.max(...drops); n('drop', 'obc', 'OpenBuildingCode.drop (largest given for the stair and its guards)'); }
      else if (gs.length && f.flight_height) { f.drop = f.flight_height; n('drop', 'derived', 'The stair has a guard, so its open side is taken to drop the full height of the flight'); }
      const st = storeyOf(sid);
      const o = outline(M, flightE || stairE) || (stairE && outline(M, stairE));
      return add('stair', flightE || stairE, label, f, { _storey: st, _outline: o, _rails: mine.map(r => r.id), _parts: [...new Set([sid, ...(flightE ? [flightE.id, ...desc(flightE.id)] : desc(sid)), ...mine.map(r => r.id)])] });
    }
    for (const s of stairs) {
      const fl = desc(s.id).map(x => M.get(x)).filter(x => x && x.type === 'IFCSTAIRFLIGHT');
      if (!fl.length) stairElement(s, null, name(s) || 'Stair');
      fl.forEach((x, i) => { flightsDone.add(x.id); stairElement(s, x, (name(s) || 'Stair') + (fl.length > 1 ? `, flight ${i + 1}` : '')); });
    }
    for (const x of M.all('IFCSTAIRFLIGHT')) if (!flightsDone.has(x.id)) stairElement(null, x, name(x) || 'Stair flight');
    // the landings that belong to a stair, against the widest flight of that stair
    for (const s of stairs) for (const x of desc(s.id).map(k => M.get(k)).filter(k => k && k.type.startsWith('IFCSLAB') && enumOf(k.args[8]) === 'LANDING')) {
      const id = gid(x), pts = planPts(x), r = pts.length >= 3 && minRect(pts); if (!r || mm(r[1]) < 200) continue;
      const mineF = elements.filter(e => e.kind === 'stair' && desc(s.id).some(k => M.get(k) && M.get(k).type === 'IFCSTAIRFLIGHT' && gid(M.get(k)) === e.id));
      const f = { landing: true, landing_size: Math.round(mm(r[1])) }; note(id, 'landing_size', 'derived', `The shorter side of the landing in plan: ${Math.round(mm(r[0]))} × ${Math.round(mm(r[1]))} mm`);
      const wd = mineF.map(e => e.facts.stair_width).filter(v => v !== undefined); const wide = Math.max(...wd);
      // a width measured from the flight's shape includes its stringers, so a landing just short of it is not surely too small
      const measured = mineF.some(e => e.facts.stair_width === wide && ((prov[e.id] || {}).stair_width || {}).from === 'derived');
      if (wd.length && !(measured && f.landing_size < wide && f.landing_size > wide - 100)) { f.stair_width = wide; note(id, 'stair_width', 'derived', 'The widest flight of the stair this landing belongs to'); }
      if (mineF[0] && mineF[0].facts.serves_one_home !== undefined) { f.serves_one_home = mineF[0].facts.serves_one_home; note(id, 'serves_one_home', 'derived', 'As its stair'); }
      const lt = obc(x.id, 'landing_turns'); if (lt !== undefined) { f.landing_turns = !!lt; note(id, 'landing_turns', 'obc', 'OpenBuildingCode.landing_turns'); }
      else { const t = enumOf(s.args[8]); if (/STRAIGHT/.test(t)) { f.landing_turns = false; note(id, 'landing_turns', 'ifc', 'The stair goes straight on after the landing'); } else if (/QUARTER|HALF|DOUBLE/.test(t)) { f.landing_turns = true; note(id, 'landing_turns', 'ifc', 'The stair turns at the landing'); } }
      add('landing', x, `Landing of ${(mineF[0] && mineF[0].label.replace(/, flight.*$/, '').replace(/ \(Revit.*$/, '')) || name(s) || 'a stair'}`, f, { _storey: storeyOf(s.id), _outline: outline(M, x), _parts: [x.id] });
    }

    for (const r of railings.filter(r => !r.used)) {
      if (r.kind === 'handrail') { warnings.push(`${name(r.e) || 'A handrail'} is not linked to a stair in the model, so it was not checked. Group it with its stair (IfcRelAggregates).`); continue; }
      const id = gid(r.e), f = {};
      f.has_guard = true; note(id, 'has_guard', 'ifc', 'A railing in the model');
      if (r.height != null) { f.guard_height = r.height; note(id, 'guard_height', 'ifc', r.hkey); }
      if (r.gap != null) { f.guard_gap = r.gap; note(id, 'guard_gap', 'obc', 'OpenBuildingCode.guard_gap'); }
      if (r.drop != null) { f.drop = r.drop; note(id, 'drop', 'obc', 'OpenBuildingCode.drop'); }
      if (r.above != null) { f.surface_above_ground = r.above; note(id, 'surface_above_ground', 'obc', 'OpenBuildingCode.surface_above_ground'); }
      f.exterior = r.ext === true; note(id, 'exterior', r.ext == null ? 'assumed' : 'ifc', r.ext == null ? 'Assumed indoors' : 'Pset_RailingCommon.IsExternal');
      const gl = locate(r.e); const gOne = base.is_house || !!unitAt(gl.pt, gl.storey);
      f.within_home = !f.exterior && gOne; note(id, 'within_home', 'derived', f.within_home ? 'An indoor guard inside a home' : f.exterior ? 'Outdoors' : 'Not inside a home outlined in the model');
      const loc = locate(r.e);
      add('guard', r.e, name(r.e) || 'Guard', f, { _storey: loc.storey, _outline: outline(M, r.e), _parts: [r.id, ...desc(r.id)] });
    }

    // drawing data: storeys with room outlines, alarm points, window points
    const plan = floors.map(st => ({
      id: st.id, guid: st.guid, name: st.name, elev: st.elev,
      rooms: (rooms.length ? rooms : spaces).filter(s => s.storey === st.id && s.outline).map(s => ({ id: s.guid, label: s.label, type: s.type, bedroom: s.bedroom, hall: s.hall, pts: s.outline.pts.map(p => [mm(p[0]), mm(p[1])]), ...(s.widths ? { widths: s.widths } : {}) })),
      doors: doors.filter(d => d.storey === st.id && d.w !== null).map(d => { const T = placementMatrix(M, M.deref(d.e.args[5])), o = apply(T, [0, 0, 0]), x = apply(T, [1, 0, 0]); return { id: d.guid, w: d.w, pt: [mm(d.mid[0]), mm(d.mid[1])], dir: [x[0] - o[0], x[1] - o[1]], rooms: d.rooms.filter(Boolean).map(r => r.guid) }; }),
      alarms: alarms.filter(a => a.storey === st.id).map(a => ({ id: a.guid, name: a.name, pt: [mm(a.pt[0]), mm(a.pt[1])] })),
      items: elements.filter(e => e._storey === st.id && e._outline).map(e => ({ id: e.id, kind: e.kind, label: e.label, pts: e._outline.pts.map(p => [mm(p[0]), mm(p[1])]) }))
    }));
    const parts = {}; for (const e of elements) if (e._parts) parts[e.id] = e._parts.filter(x => typeof x === 'number');
    const clean = elements.map(({ _storey, _outline, _rails, _space, _parts, ...e }) => e);
    for (const e of clean) for (const k of Object.keys(e.facts)) if (!(prov[e.id] || {})[k] && baseProv[k]) note(e.id, k, baseProv[k].from, baseProv[k].note);
    const projectFacts = Object.fromEntries([['address', 'OB_SiteAddress'], ['municipality', 'OB_Site_Municipality'], ['province', 'OB_Site_Region'], ['zone', 'OB_Zoning_Zone'], ['code', 'OB_Code_Applicable']].map(([k, nm]) => [k, pp(nm) && String(pp(nm).v)]).filter(x => x[1]));
    if (oldNames.size) warnings.push('The model uses older OpenBEP names, read for now: rename ' + [...oldNames].map(([o, n]) => o + ' to ' + n).join(', ') + '.');
    return {
      reader: { name: 'openbuildingcode IFC reader', version: VERSION }, schema: M.schema, unit_mm: S,
      alarms_drawn: alarmsDrawn,
      counts: { entities: M.ents.size, storeys: floors.length, spaces: rooms.length, doors: doors.length, homes: base.dwelling_units, stairs: stairs.length, railings: railings.length, alarms: alarms.length, windows: windows.length },
      building: { name: building ? name(building) : '', guid: building ? gid(building) : '' },
      project: projectFacts,
      elements: clean, provenance: prov, plan, parts, warnings, rooms: roomList, ms: Date.now() - t0
    };
  }

  return { VERSION, read, index, parseArgs, passages, ZONING_PARAMS };
});
