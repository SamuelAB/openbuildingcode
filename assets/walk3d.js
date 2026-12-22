/* Walk-through on a real building model.
   Turns the triangles of an IFC or VIM model into a walkable map, then sends a simulated wheelchair user and
   simulated walkers through it. Works in the browser (window.BCWalk3D) and in Node (require).

   load: BCWalk3D.fromIfc(bytes, IfcAPI)   -> model   (IfcAPI = web-ifc's class, already given its wasm path)
         BCWalk3D.fromVim(arrayBuffer, VimFormat) -> model
   run:  BCWalk3D.run(model, opts) -> result

   model = { name, source, elements: [{ id, kind, type, name, room, props, tris: Float32Array (mm, z up) }],
             spaces: [{ name, tris }], storeys: [{ name, elev }] }
   kind: floor | stair | ramp | door | guard | obstacle | control | skip

   How the walkable map is made (the idea used by game engines for "navigation meshes"):
   1. The floor plan is cut into square cells (50 mm for a house, up to 150 mm for a big building).
   2. In each cell, every upward-facing surface of a floor, stair, ramp or the ground is a place a person could stand.
   3. Everything else (walls, furniture, railings, ceilings, the underside of floors above) is an obstacle at the
      heights it occupies. A place to stand is usable if nothing blocks the body from 25 mm to 1 800 mm above it.
   4. Neighbouring places connect if a walker can step between them (200 mm up or down at most), or, for a
      wheelchair, if the change in height is 13 mm or less and the slope is no steeper than 1 in 12.
   5. A wheelchair also needs about 800 mm of clear width (our assumption), so it keeps its centre 400 mm from any
      edge it cannot cross. */
(function (root) {
  'use strict';
  const VERSION = '1.0.0';
  const BODY = 1800, STEP = 220, WC_STEP = 13, WC_SLOPE = 1 / 12, WC_HALF = 400, TURN_HALF = 850, HEAD = 1950, GUARD = 900, DROP = 600, LEAF_LOSS = 60;

  // ---------- loaders ----------
  const IFC_KIND = t => {
    t = t.toUpperCase();
    if (/^IFC(SLAB|SLABSTANDARDCASE|SLABELEMENTEDCASE|SITE|GEOGRAPHICELEMENT)$/.test(t)) return 'floor';
    if (/^IFCCOVERING$/.test(t)) return 'covering';
    if (/^IFCSTAIR(FLIGHT)?$/.test(t)) return 'stair';
    if (/^IFCRAMP(FLIGHT)?$/.test(t)) return 'ramp';
    if (/^IFCDOOR(STANDARDCASE)?$/.test(t)) return 'door';
    if (/^IFCRAILING$/.test(t)) return 'guard';
    if (/^IFC(OPENINGELEMENT|SPACE|ANNOTATION|GRID|VIRTUALELEMENT|FOOTING|PILE)$/.test(t)) return 'skip';
    if (/^IFC(SWITCHINGDEVICE|ALARM|ELECTRICAPPLIANCE|OUTLET|COMMUNICATIONSAPPLIANCE|UNITARYCONTROLELEMENT|CONTROLLER)$/.test(t)) return 'control';
    if (/^IFCSENSOR$/.test(t)) return 'skip';
    return 'obstacle';
  };
  const VIM_KIND = c => {
    if (/^(Floors|Topography|Toposolid|Site|Pads|Parking)$/i.test(c)) return 'floor';
    if (/^(Stairs|Runs|Landings)$/i.test(c)) return 'stair';
    if (/^Ramps$/i.test(c)) return 'ramp';
    if (/^Doors$/i.test(c)) return 'door';
    if (/Railings|Top Rails|Handrails/i.test(c)) return 'guard';
    if (/^(Rooms|Areas|Spaces|Levels|Grids|Lines|Mass|Cameras|Views|Sheets|Supports|Structural Foundations|<.*>)$/i.test(c)) return 'skip';
    if (/Lighting Devices|Electrical Fixtures|Fire Alarm|Communication|Data Devices|Security Devices|Nurse Call|Telephone/i.test(c)) return 'control';
    return 'obstacle';
  };

  // IFC property sets read straight from the text, for OpenBEP parameters (OB_Stair_NonSlipSurface, Width, Railing Height...)
  function ifcProps(text) {
    const ent = new Map(), re = /#(\d+)\s*=\s*(IFC[A-Z0-9]+)\s*\(([\s\S]*?)\);\s*(?=#|ENDSEC)/g;
    let m; while ((m = re.exec(text))) if (/^IFC(RELDEFINESBYPROPERTIES|PROPERTYSET|PROPERTYSINGLEVALUE|ELEMENTQUANTITY|QUANTITYLENGTH)$/.test(m[2])) ent.set(+m[1], [m[2], m[3]]);
    const ids = s => (s.match(/#\d+/g) || []).map(x => +x.slice(1));
    const out = new Map();
    for (const [, [t, a]] of ent) {
      if (t !== 'IFCRELDEFINESBYPROPERTIES') continue;
      const refs = ids(a), def = refs.pop(), objs = refs;
      const ps = ent.get(def); if (!ps) continue;
      for (const pid of ids(ps[1])) {
        const p = ent.get(pid); if (!p || !/SINGLEVALUE|QUANTITYLENGTH/.test(p[0])) continue;
        const nm = (p[1].match(/^'((?:[^']|'')*)'/) || [])[1]; if (!nm) continue;
        let v = (p[1].match(/IFC[A-Z]+\(([^)]*)\)/) || [])[1];
        if (v === undefined && /QUANTITYLENGTH/.test(p[0])) v = (p[1].split(',')[3] || '').trim();
        if (v === undefined) continue;
        v = v === '.T.' ? true : v === '.F.' ? false : /^'/.test(v) ? v.slice(1, -1) : isFinite(parseFloat(v)) ? parseFloat(v) : v;
        for (const o of objs) { let r = out.get(o); if (!r) out.set(o, r = {}); if (!(nm in r)) r[nm] = v; }
      }
    }
    // how each door opens (IfcDoorStyle / IfcDoorType through IfcRelDefinesByType, or the door's own OperationType)
    const OP = /\.((?:SINGLE|DOUBLE)_[A-Z_]*|[A-Z_]*(?:SWING|SLIDING|FOLDING|REVOLVING|ROLLINGUP)[A-Z_]*)\./;
    const styles = new Map(), re2 = /#(\d+)\s*=\s*(IFCDOORSTYLE|IFCDOORTYPE|IFCRELDEFINESBYTYPE|IFCDOOR|IFCDOORSTANDARDCASE)\s*\(([\s\S]*?)\);\s*(?=#|ENDSEC)/g;
    const rels = [];
    while ((m = re2.exec(text))) {
      const op = (m[3].match(OP) || [])[1];
      if (/STYLE|TYPE$/.test(m[2]) && m[2] !== 'IFCRELDEFINESBYTYPE') { if (op) styles.set(+m[1], op); }
      else if (m[2] === 'IFCRELDEFINESBYTYPE') rels.push(ids(m[3]));
      else if (op) { let r = out.get(+m[1]); if (!r) out.set(+m[1], r = {}); r._op = op; }
    }
    for (const refs of rels) { const t = refs.pop(), op = styles.get(t); if (!op) continue; for (const o of refs) { let r = out.get(o); if (!r) out.set(o, r = {}); if (!r._op) r._op = op; } }
    return out;
  }

  function fromIfc(bytes, IfcAPI, api) {
    const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    const mid = api.OpenModel(u8, { COORDINATE_TO_ORIGIN: true });
    const CM = api.GetCoordinationMatrix(mid), tx = CM[12] || 0, ty = CM[13] || 0, tz = CM[14] || 0;
    const text = new TextDecoder().decode(u8);
    const props = ifcProps(text);
    const scaleM = (() => { const u = text.match(/IFCSIUNIT\(\*,\.LENGTHUNIT\.,(\.[A-Z]+\.|\$),\.METRE\.\)/); return u && u[1] === '.MILLI.' ? 1 : 1000; })();
    const els = new Map();
    const addFm = (fm, space) => {
      const id = fm.expressID, type = api.GetNameFromTypeCode(api.GetLineType(mid, id));
      let e = els.get(id);
      if (!e) {
        const L = api.GetLine(mid, id) || {};
        let kind = space ? 'space' : IFC_KIND(type);
        const pre = L.PredefinedType && L.PredefinedType.value;
        if (kind === 'covering') kind = /FLOORING/i.test(pre || '') ? 'floor' : 'obstacle';
        if (kind === 'floor' && /ROOF/i.test(pre || '')) kind = 'obstacle';
        e = { id, type, kind, name: (L.LongName && L.LongName.value) || (L.Name && L.Name.value) || type.replace(/^Ifc/i, ''), props: props.get(id) || {}, parts: [] };
        if (L.OverallWidth && L.OverallWidth.value) e.props.OverallWidth = L.OverallWidth.value * scaleM;
        els.set(id, e);
      }
      const gs = fm.geometries;
      for (let i = 0; i < gs.size(); i++) {
        const pg = gs.get(i), g = api.GetGeometry(mid, pg.geometryExpressID), T = pg.flatTransformation;
        const v = api.GetVertexArray(g.GetVertexData(), g.GetVertexDataSize()), ix = api.GetIndexArray(g.GetIndexData(), g.GetIndexDataSize());
        const out = new Float32Array(ix.length * 3);
        for (let k = 0; k < ix.length; k++) {
          const o = ix[k] * 6, x = v[o], y = v[o + 1], z = v[o + 2];
          const X = T[0] * x + T[4] * y + T[8] * z + T[12] - tx, Y = T[1] * x + T[5] * y + T[9] * z + T[13] - ty, Z = T[2] * x + T[6] * y + T[10] * z + T[14] - tz;
          out[k * 3] = X * 1000; out[k * 3 + 1] = -Z * 1000; out[k * 3 + 2] = Y * 1000; // web-ifc is y-up in metres; we use z-up millimetres
        }
        if (e.kind === 'door' && !e.axes) e.axes = { x: [T[0], -T[2]], y: [-T[8], T[10]] }; // the door's own x (along the leaf) and y (the side it swings to) in plan
        e.parts.push(out); g.delete();
      }
    };
    api.StreamAllMeshes(mid, fm => addFm(fm, false));
    try { api.StreamAllMeshesWithTypes(mid, [3856911033], fm => addFm(fm, true)); } catch (e) { /* no spaces */ }
    const storeys = [];
    const st = api.GetLineIDsWithType(mid, 3124254112);
    for (let i = 0; i < st.size(); i++) { const L = api.GetLine(mid, st.get(i)); if (L && L.Elevation) storeys.push({ name: (L.LongName && L.LongName.value) || (L.Name && L.Name.value) || 'Storey', elev: L.Elevation.value * scaleM }); }
    api.CloseModel(mid);
    const elements = [], spaces = [];
    for (const e of els.values()) {
      const n = e.parts.reduce((s, p) => s + p.length, 0), tris = new Float32Array(n); let o = 0; for (const p of e.parts) { tris.set(p, o); o += p.length; }
      delete e.parts; e.tris = tris;
      (e.kind === 'space' ? spaces : elements).push(e);
    }
    return { source: 'ifc', elements, spaces, storeys: storeys.sort((a, b) => a.elev - b.elev) };
  }

  async function fromVim(buffer, V) {
    const FT = 304.8;
    const bf = new V.BFast({ buffer });
    const g = await V.G3d.createFromBfast(await bf.getBfast('geometry'));
    const doc = await V.VimDocument.createFromBfast(bf);
    const all = async (t, c) => (doc[t] && doc[t]['getAll' + c]) ? (await doc[t]['getAll' + c]()) || [] : [];
    const [catName, elCat, elName, elRoom, roomEl, lvEl, lvElev, pEl, pVal, pDesc, dName, fiEl, fiType, ftEl, nodeEl] = await Promise.all([
      all('category', 'Name'), all('element', 'CategoryIndex'), all('element', 'Name'), all('element', 'RoomIndex'), all('room', 'ElementIndex'),
      all('level', 'ElementIndex'), all('level', 'Elevation'), all('parameter', 'ElementIndex'), all('parameter', 'Value'), all('parameter', 'ParameterDescriptorIndex'),
      all('parameterDescriptor', 'Name'), all('familyInstance', 'ElementIndex'), all('familyInstance', 'FamilyTypeIndex'), all('familyType', 'ElementIndex'), all('node', 'ElementIndex')]);
    const WANT = /^(OB_Stair_NonSlipSurface|Width|Railing Height|Height|Elevation from Level|Sill Height|OB_Element_BarrierFree)$/;
    // names OpenBEP used before, still in older models (in two pieces so tools/openbep_rename.py leaves them alone)
    const OLD = { ['OB_' + 'NonSlipSurface']: 'OB_Stair_NonSlipSurface', ['OB_' + 'BarrierFreeFeatures']: 'OB_Element_BarrierFree' };
    const params = new Map();
    for (let i = 0; i < pEl.length; i++) {
      const nm = OLD[dName[pDesc[i]]] || dName[pDesc[i]]; if (!WANT.test(nm || '')) continue;
      const v = String(pVal[i] ?? ''), k = v.indexOf('|'), raw = k >= 0 ? v.slice(0, k) : v;
      let m = params.get(pEl[i]); if (!m) params.set(pEl[i], m = {});
      m[nm] = /^(true|false)$/i.test(raw) ? /^true$/i.test(raw) : isFinite(parseFloat(raw)) ? parseFloat(raw) * (/Width|Height|Elevation/.test(nm) ? FT : 1) : raw;
    }
    const typeEl = new Map(); for (let i = 0; i < fiEl.length; i++) if (fiType[i] >= 0) typeEl.set(fiEl[i], ftEl[fiType[i]]);
    const els = new Map();
    const n = g.getInstanceCount();
    for (let inst = 0; inst < n; inst++) {
      const mesh = g.getInstanceMesh(inst); if (mesh < 0) continue;
      const nd = g.instanceNodes ? g.instanceNodes[inst] : inst, el = nodeEl.length ? nodeEl[nd] : nd; if (el == null || el < 0) continue;
      let e = els.get(el);
      if (!e) {
        const c = catName[elCat[el]] || '';
        const pr = Object.assign({}, params.get(typeEl.get(el)) || {}, params.get(el) || {});
        if (pr.Width) pr.OverallWidth = pr.Width;
        e = { id: el, type: c, kind: VIM_KIND(c), name: elName[el] || c, room: elRoom[el] >= 0 ? elName[roomEl[elRoom[el]]] : undefined, props: pr, parts: [] };
        els.set(el, e);
      }
      if (e.kind === 'skip') continue;
      const M = g.getInstanceMatrix(inst), i0 = g.getMeshIndexStart(mesh, 'all'), i1 = g.getMeshIndexEnd(mesh, 'all'), v0 = g.getMeshVertexStart(mesh);
      const out = new Float32Array((i1 - i0) * 3);
      for (let k = i0, o = 0; k < i1; k++, o += 3) {
        const p = (g.indices[k] + v0) * 3, x = g.positions[p], y = g.positions[p + 1], z = g.positions[p + 2];
        out[o] = (M[0] * x + M[4] * y + M[8] * z + M[12]) * FT; out[o + 1] = (M[1] * x + M[5] * y + M[9] * z + M[13]) * FT; out[o + 2] = (M[2] * x + M[6] * y + M[10] * z + M[14]) * FT;
      }
      e.parts.push(out);
    }
    const elements = [];
    for (const e of els.values()) {
      if (!e.parts.length) continue;
      const len = e.parts.reduce((s, p) => s + p.length, 0), tris = new Float32Array(len); let o = 0; for (const p of e.parts) { tris.set(p, o); o += p.length; }
      delete e.parts; e.tris = tris; elements.push(e);
    }
    const storeys = lvEl.map((e, i) => ({ name: elName[e] || 'Level', elev: (lvElev[i] || 0) * FT })).filter(s => !/roof|t\.?\s?o\.?\s|top of|footing|parapet|ridge|plate|fdn/i.test(s.name)).sort((a, b) => a.elev - b.elev);
    return { source: 'vim', elements, spaces: [], storeys };
  }

  // ---------- the walkable map ----------
  function build(model, opts = {}) {
    const els = model.elements.filter(e => e.kind !== 'skip' && e.tris.length);
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, zMin = Infinity, zMax = -Infinity;
    for (const e of els) { const t = e.tris; for (let i = 0; i < t.length; i += 3) { if (t[i] < x0) x0 = t[i]; if (t[i] > x1) x1 = t[i]; if (t[i + 1] < y0) y0 = t[i + 1]; if (t[i + 1] > y1) y1 = t[i + 1]; if (t[i + 2] < zMin) zMin = t[i + 2]; if (t[i + 2] > zMax) zMax = t[i + 2]; } }
    if (!isFinite(x0)) throw new Error('This model has no geometry the walk-through can use.');
    const area = (x1 - x0) * (y1 - y0) / 1e6;
    const C = opts.cell || (area < 600 ? 50 : area < 3000 ? 100 : 150);
    const M = opts.margin ?? 2000; x0 -= M; y0 -= M;
    const W = Math.ceil((x1 + M - x0) / C) + 1, H = Math.ceil((y1 + M - y0) / C) + 1;
    const surf = new Map();   // cell -> [[z, elIndex, slope]]
    const obst = new Map();   // cell -> [[z0, z1, elIndex]]
    const push = (m, k, v) => { const a = m.get(k); if (a) a.push(v); else m.set(k, [v]); };
    const elIdx = new Map(els.map((e, i) => [e, i]));
    for (const e of els) {
      const ei = elIdx.get(e), t = e.tris, walk = e.kind === 'floor' || e.kind === 'stair' || e.kind === 'ramp';
      if (e.kind === 'door' || e.kind === 'control') continue; // doors are taken as open; switches don't block
      const own = new Map(); // this element's height range over each cell: a closed solid fills the column between its faces
      const put = (cell, a, b) => { const r = own.get(cell); if (r) { if (a < r[0]) r[0] = a; if (b > r[1]) r[1] = b; } else own.set(cell, [a, b]); };
      for (let i = 0; i + 8 < t.length; i += 9) {
        const ax = t[i], ay = t[i + 1], az = t[i + 2], bx = t[i + 3], by = t[i + 4], bz = t[i + 5], cx = t[i + 6], cy = t[i + 7], cz = t[i + 8];
        const ux = bx - ax, uy = by - ay, uz = bz - az, vx = cx - ax, vy = cy - ay, vz = cz - az;
        const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, nl = Math.hypot(nx, ny, nz); if (!nl) continue;
        const nZ = nz / nl;
        const up = nZ > 0.6, down = nZ < -0.6;
        if (walk && !up && !down) continue;           // stair risers and slab edges: not obstacles to the stair itself
        const k0 = Math.max(0, Math.floor((Math.min(ax, bx, cx) - x0) / C) - 1), k1 = Math.min(W - 1, Math.ceil((Math.max(ax, bx, cx) - x0) / C) + 1);
        const j0 = Math.max(0, Math.floor((Math.min(ay, by, cy) - y0) / C) - 1), j1 = Math.min(H - 1, Math.ceil((Math.max(ay, by, cy) - y0) / C) + 1);
        const den = uy * vx - ux * vy, flat = Math.abs(nZ) > 0.2;
        const zlo = Math.min(az, bz, cz), zhi = Math.max(az, bz, cz), slope = up ? Math.hypot(nx, ny) / Math.abs(nz) : 0;
        for (let j = j0; j <= j1; j++) for (let k = k0; k <= k1; k++) {
          const px = x0 + (k + .5) * C, py = y0 + (j + .5) * C;
          // barycentric position of the cell centre on the projected triangle
          let inside = false, s = 0, r = 0;
          if (Math.abs(den) > 1e-9) { s = ((px - ax) * vy - (py - ay) * vx) / -den; r = ((py - ay) * ux - (px - ax) * uy) / -den; inside = s >= -1e-6 && r >= -1e-6 && s + r <= 1 + 1e-6; }
          const cell = j * W + k;
          if (walk && up) { if (inside) push(surf, cell, [az + s * uz + r * vz, ei, slope]); continue; }
          if (walk && down) { if (inside) { const z = az + s * uz + r * vz; push(obst, cell, [z, z, ei]); } continue; }
          // obstacle: the cell is touched if its centre is within half a cell of the projected triangle
          if (!inside && dist2(px, py, ax, ay, bx, by, cx, cy) > C * C * 0.25) continue;
          if (flat && inside) { const z = az + s * uz + r * vz; put(cell, z, z); continue; }
          if (flat) { put(cell, zlo, zhi); continue; }
          // a vertical face: take only the part of it that lies over this cell
          const hl = Math.hypot(nx, ny) || 1, dx = -ny / hl, dy = nx / hl, sc = px * dx + py * dy;
          const zr = clipZ(ax * dx + ay * dy, az, bx * dx + by * dy, bz, cx * dx + cy * dy, cz, sc - C * .5, sc + C * .5);
          if (zr) put(cell, zr[0], zr[1]);
        }
      }
      for (const [cell, r] of own) push(obst, cell, [r[0], r[1], ei]);
    }
    // rooms with no floor under them (some models leave floors out): stand on the bottom of the room's own outline
    const SPF = els.length; let spf = 0;
    for (const sp of model.spaces || []) {
      const t = sp.tris;
      for (let i = 0; i + 8 < t.length; i += 9) {
        const ax = t[i], ay = t[i + 1], az = t[i + 2], ux = t[i + 3] - ax, uy = t[i + 4] - ay, uz = t[i + 5] - az, vx = t[i + 6] - ax, vy = t[i + 7] - ay, vz = t[i + 8] - az;
        const nz = ux * vy - uy * vx, nl = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, nz); if (!nl || nz / nl > -0.6) continue;
        const den = uy * vx - ux * vy; if (Math.abs(den) < 1e-9) continue;
        const k0 = Math.max(0, Math.floor((Math.min(ax, ax + ux, ax + vx) - x0) / C)), k1 = Math.min(W - 1, Math.ceil((Math.max(ax, ax + ux, ax + vx) - x0) / C));
        const j0 = Math.max(0, Math.floor((Math.min(ay, ay + uy, ay + vy) - y0) / C)), j1 = Math.min(H - 1, Math.ceil((Math.max(ay, ay + uy, ay + vy) - y0) / C));
        for (let j = j0; j <= j1; j++) for (let k = k0; k <= k1; k++) {
          const px = x0 + (k + .5) * C, py = y0 + (j + .5) * C, ss = ((px - ax) * vy - (py - ay) * vx) / -den, rr = ((py - ay) * ux - (px - ax) * uy) / -den;
          if (ss < -1e-6 || rr < -1e-6 || ss + rr > 1 + 1e-6) continue;
          const z = az + ss * uz + rr * vz, c = j * W + k;
          if ((surf.get(c) || []).some(q => Math.abs(q[0] - z) < 300)) continue;
          push(surf, c, [z, SPF, 0]); spf++;
        }
      }
    }
    // doorways: models often stop floors at the wall, so put a floor across each door's own opening
    for (const e of els) {
      if (e.kind !== 'door') continue;
      let zl = Infinity, bx0 = Infinity, bx1 = -Infinity, by0 = Infinity, by1 = -Infinity; const t = e.tris;
      for (let i = 0; i < t.length; i += 3) { zl = Math.min(zl, t[i + 2]); bx0 = Math.min(bx0, t[i]); bx1 = Math.max(bx1, t[i]); by0 = Math.min(by0, t[i + 1]); by1 = Math.max(by1, t[i + 1]); }
      // the floor height beside the door, so the doorway is level with the rooms it joins
      const R = Math.ceil(600 / C), jj0 = Math.floor((by0 - y0) / C), jj1 = Math.floor((by1 - y0) / C), kk0 = Math.floor((bx0 - x0) / C), kk1 = Math.floor((bx1 - x0) / C);
      let fz = -Infinity; for (let j = jj0 - R; j <= jj1 + R; j++) for (let k = kk0 - R; k <= kk1 + R; k++) for (const [z] of surf.get(j * W + k) || []) if (z > zl - 60 && z < zl + 300 && z > fz) fz = z;
      if (!isFinite(fz)) fz = zl;
      for (let j = jj0; j <= jj1; j++) for (let k = kk0; k <= kk1; k++) {
        const c = j * W + k; if ((surf.get(c) || []).some(q => Math.abs(q[0] - zl) < 300)) continue; push(surf, c, [fz, SPF, 0]); spf++;
      }
    }
    els.push({ kind: 'floor', type: 'room outline', name: 'the floor of a room (the model has no floor here)', props: {}, tris: new Float32Array(0), virtual: true });
    // nodes: a place to stand, with nothing in the way of a body above it
    const nz_ = [], ncell = [], nel = [], nslope = [], nhead = [];
    const byCell = new Map();
    for (const [cell, list] of surf) {
      list.sort((a, b) => a[0] - b[0]);
      const merged = []; for (const s of list) { const l = merged[merged.length - 1]; if (l && s[0] - l[0] < 40) { if (s[0] >= l[0]) merged[merged.length - 1] = s; } else merged.push(s); }
      const ob = obst.get(cell) || [];
      for (let q = 0; q < merged.length; q++) {
        const [z, ei, sl] = merged[q], nxt = merged[q + 1];
        let head = nxt ? nxt[0] - z : Infinity, blocked = false;
        for (const [a, b] of ob) { if (b > z + 25 && a < z + BODY) { blocked = true; break; } if (a >= z + BODY && a - z < head) head = a - z; }
        if (blocked || head < BODY) continue;
        const id = nz_.length; nz_.push(z); ncell.push(cell); nel.push(ei); nslope.push(sl); nhead.push(head);
        let a = byCell.get(cell); if (!a) byCell.set(cell, a = []); a.push(id);
      }
    }
    // the ground outside: models rarely include it, so every column with nothing in it becomes level ground,
    // at the height of the lowest door that opens onto it (we assume the entrance is level with the ground)
    const GROUND = els.length;
    let groundZ = Infinity; const gc = [];
    for (const e of els) {
      if (e.kind !== 'door') continue;
      let zl = Infinity, bx0 = Infinity, bx1 = -Infinity, by0 = Infinity, by1 = -Infinity; const t = e.tris;
      for (let i = 0; i < t.length; i += 3) { zl = Math.min(zl, t[i + 2]); bx0 = Math.min(bx0, t[i]); bx1 = Math.max(bx1, t[i]); by0 = Math.min(by0, t[i + 1]); by1 = Math.max(by1, t[i + 1]); }
      const k0 = Math.floor((bx0 - 900 - x0) / C), k1 = Math.floor((bx1 + 900 - x0) / C), j0 = Math.floor((by0 - 900 - y0) / C), j1 = Math.floor((by1 + 900 - y0) / C);
      let out = false; for (let j = j0; j <= j1 && !out; j++) for (let k = k0; k <= k1; k++) { const c = j * W + k; if (!surf.has(c) && !obst.has(c)) { out = true; break; } }
      if (!out) continue;
      // the floor in the doorway: assume the ground outside is level with it (a level entrance)
      let fz = -Infinity; const m9 = Math.round(900 / C); for (let j = j0 + m9 - 1; j <= j1 - m9 + 1; j++) for (let k = k0 + m9 - 1; k <= k1 - m9 + 1; k++) for (const [z] of surf.get(j * W + k) || []) if (z < zl + 300 && z > fz) fz = z;
      gc.push(isFinite(fz) ? fz : zl);
    }
    // most outside doors share one level: take the most common one (ties go to the lowest)
    if (gc.length) { const cnt = new Map(); for (const g of gc) { const k = Math.round(g / 100); cnt.set(k, (cnt.get(k) || 0) + 1); } let bk = null, bn = 0; for (const [k, n] of cnt) if (n > bn || (n === bn && k < bk)) { bn = n; bk = k; } groundZ = Math.min(...gc.filter(g => Math.round(g / 100) === bk)); }
    if (!isFinite(groundZ) && opts.ground !== false) { let lo = Infinity; for (const z of nz_) if (z > -400 && z < lo) lo = z; groundZ = isFinite(lo) ? lo : 0; }
    if (opts.ground !== false) for (let j = 0; j < H; j++) for (let k = 0; k < W; k++) {
      const c = j * W + k; if (surf.has(c) || (obst.get(c) || []).some(([a, b]) => b > groundZ + 25 && a < groundZ + BODY)) continue;
      const id = nz_.length; nz_.push(groundZ); ncell.push(c); nel.push(GROUND); nslope.push(0); nhead.push(Infinity); byCell.set(c, [id]);
    }
    els.push({ kind: 'ground', type: 'ground', name: 'the ground outside', props: {}, tris: new Float32Array(0), virtual: true });
    const N = nz_.length;
    const G = { groundZ, spaceFloorCells: spf, C, W, H, x0, y0, zMin, zMax, N, z: Float32Array.from(nz_), cell: Int32Array.from(ncell), el: Int32Array.from(nel), slope: Float32Array.from(nslope), head: Float32Array.from(nhead), byCell, obst, els, model };
    // neighbours: 8 directions, the place in the next cell closest in height
    const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
    G.nb = new Int32Array(N * 8).fill(-1);
    for (let i = 0; i < N; i++) {
      const c = G.cell[i], x = c % W, y = (c / W) | 0;
      for (let d = 0; d < 8; d++) {
        const X = x + DIRS[d][0], Y = y + DIRS[d][1]; if (X < 0 || Y < 0 || X >= W || Y >= H) continue;
        const a = byCell.get(Y * W + X); if (!a) continue;
        let best = -1, bd = Infinity; for (const b of a) { const dz = Math.abs(G.z[b] - G.z[i]); if (dz < bd) { bd = dz; best = b; } }
        if (bd <= STEP) G.nb[i * 8 + d] = best;
      }
    }
    G.DIRS = DIRS;
    G.cx = i => x0 + (G.cell[i] % W + .5) * C; G.cy = i => y0 + (((G.cell[i] / W) | 0) + .5) * C;
    G.kind = i => els[G.el[i]].kind;
    return G;
  }
  // z range of the triangle (s, z) clipped to the band s0 <= s <= s1
  function clipZ(sa, za, sb, zb, sc, zc, s0, s1) {
    let lo = Infinity, hi = -Infinity; const P = [[sa, za], [sb, zb], [sc, zc]];
    for (let i = 0; i < 3; i++) { const [s, z] = P[i], [t, w] = P[(i + 1) % 3];
      if (s >= s0 && s <= s1) { lo = Math.min(lo, z); hi = Math.max(hi, z); }
      for (const b of [s0, s1]) if ((s - b) * (t - b) < 0) { const zz = z + (w - z) * (b - s) / (t - s); lo = Math.min(lo, zz); hi = Math.max(hi, zz); } }
    return lo <= hi ? [lo, hi] : null;
  }
  function dist2(px, py, ax, ay, bx, by, cx, cy) { return Math.min(seg2(px, py, ax, ay, bx, by), seg2(px, py, bx, by, cx, cy), seg2(px, py, cx, cy, ax, ay)); }
  function seg2(px, py, ax, ay, bx, by) { const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy; let t = L ? ((px - ax) * dx + (py - ay) * dy) / L : 0; t = t < 0 ? 0 : t > 1 ? 1 : t; const qx = ax + t * dx - px, qy = ay + t * dy - py; return qx * qx + qy * qy; }

  // ---------- movement ----------
  function wheelEdge(G, i, j, d) { const dz = Math.abs(G.z[i] - G.z[j]), run = d < 4 ? G.C : G.C * Math.SQRT2; return dz <= WC_STEP + run * WC_SLOPE && G.slope[j] <= WC_SLOPE + 0.01 && G.kind(j) !== 'stair'; }
  function walkEdge(G, i, j, d) { if (d < 4) return true; const a = G.nb[i * 8 + (G.DIRS[d][0] > 0 ? 0 : 1)], b = G.nb[i * 8 + (G.DIRS[d][1] > 0 ? 2 : 3)]; return a >= 0 && b >= 0; }

  // distance from each place to the nearest edge a wheelchair cannot cross (a wall, a step, a drop)
  function clearance(G) {
    const { N, C } = G, d = new Float64Array(N).fill(Infinity), heap = new Heap();
    for (let i = 0; i < N; i++) { let edge = false; for (let k = 0; k < 4; k++) { const j = G.nb[i * 8 + k]; if (j < 0 || !wheelEdge(G, i, j, k)) { edge = true; break; } } if (edge) { d[i] = C / 2; heap.push(d[i], i); } }
    while (heap.size) { const [dd, i] = heap.pop(); if (dd > d[i]) continue; for (let k = 0; k < 8; k++) { const j = G.nb[i * 8 + k]; if (j < 0 || !wheelEdge(G, i, j, k)) continue; const nd = dd + (k < 4 ? C : C * Math.SQRT2); if (nd < d[j]) { d[j] = nd; heap.push(nd, j); } } }
    return d;
  }
  class Heap { constructor() { this.a = []; } get size() { return this.a.length; }
    push(k, v) { const a = this.a; a.push([k, v]); let i = a.length - 1; while (i) { const p = (i - 1) >> 1; if (a[p][0] <= a[i][0]) break; [a[p], a[i]] = [a[i], a[p]]; i = p; } }
    pop() { const a = this.a, t = a[0], l = a.pop(); if (a.length) { a[0] = l; let i = 0; for (;;) { const L = 2 * i + 1, R = L + 1; let m = i; if (L < a.length && a[L][0] < a[m][0]) m = L; if (R < a.length && a[R][0] < a[m][0]) m = R; if (m === i) break; [a[m], a[i]] = [a[i], a[m]]; i = m; } } return t; } }
  function dijkstra(G, starts, ok) {
    const { N, C } = G, dist = new Float64Array(N).fill(Infinity), prev = new Int32Array(N).fill(-1), h = new Heap();
    for (const s of starts) { dist[s] = 0; h.push(0, s); }
    while (h.size) { const [d, i] = h.pop(); if (d > dist[i]) continue;
      for (let k = 0; k < 8; k++) { const j = G.nb[i * 8 + k]; if (j < 0 || !ok(i, j, k)) continue; const nd = d + (k < 4 ? C : C * Math.SQRT2) + Math.abs(G.z[j] - G.z[i]); if (nd < dist[j]) { dist[j] = nd; prev[j] = i; h.push(nd, j); } } }
    return { dist, prev };
  }
  const path = (prev, i) => { const p = []; while (i >= 0 && p.length < 1e6) { p.push(i); i = prev[i]; } return p.reverse(); };

  // ---------- run ----------
  function run(model, opts = {}) {
    const t0 = Date.now(), G = build(model, opts), { N, C, W } = G, els = G.els;
    const T = opts.log ? (m => opts.log(m + ' ' + (Date.now() - t0) + ' ms')) : () => {}; T('map');
    if (!N) throw new Error('No floor, stair or ramp in this model gives a place to stand.');
    // which element covers each place in plan (doors, guards, controls)
    const cellsOf = e => { const s = new Set(), t = e.tris; for (let i = 0; i < t.length; i += 3) { const k = Math.floor((t[i] - G.x0) / C), j = Math.floor((t[i + 1] - G.y0) / C); s.add(j * W + k); } return s; };
    const doorAt = new Int32Array(N).fill(-1), doors = els.map((e, i) => [e, i]).filter(([e]) => e.kind === 'door');
    for (const [e, di] of doors) {
      let zl = Infinity, zh = -Infinity, bx0 = Infinity, bx1 = -Infinity, by0 = Infinity, by1 = -Infinity; const t = e.tris;
      for (let i = 0; i < t.length; i += 3) { zl = Math.min(zl, t[i + 2]); zh = Math.max(zh, t[i + 2]); bx0 = Math.min(bx0, t[i]); bx1 = Math.max(bx1, t[i]); by0 = Math.min(by0, t[i + 1]); by1 = Math.max(by1, t[i + 1]); }
      e.box = { zl, zh, bx0, bx1, by0, by1 };
      for (let i = 0; i < N; i++) { const x = G.cx(i), y = G.cy(i), z = G.z[i]; if (x >= bx0 - C && x <= bx1 + C && y >= by0 - C && y <= by1 + C && z > zl - 300 && z < zl + 300) doorAt[i] = di; }
    }
    T('doors');
    // the outside: places with open sky above, or the floor of doors that open onto nothing
    const sky = new Uint8Array(N);
    for (let i = 0; i < N; i++) { const ob = G.obst.get(G.cell[i]) || []; let open = isFinite(G.head[i]); if (open) for (const [a] of ob) if (a > G.z[i] + 25) { open = false; break; } sky[i] = open ? 1 : 0; }
    let starts = [];
    const extDoors = new Set(), GROUND = els.length - 1, isGround = i => G.el[i] === GROUND;
    for (let i = 0; i < N; i++) { if (doorAt[i] < 0) continue; for (let k = 0; k < 8; k++) { const j = G.nb[i * 8 + k]; if (j >= 0 && isGround(j)) { extDoors.add(doorAt[i]); starts.push(j); } } }
    // also count doors that reach the ground within a metre (a step, a porch or a wall thickness in between)
    if (extDoors.size < doors.length) { const D = dijkstra(G, [...Array(N).keys()].filter(isGround), (i, j, k) => walkEdge(G, i, j, k));
      for (let i = 0; i < N; i++) if (doorAt[i] >= 0 && !extDoors.has(doorAt[i]) && D.dist[i] < 1000) { extDoors.add(doorAt[i]); let p = i; while (p >= 0 && !isGround(p)) p = D.prev[p]; if (p >= 0) starts.push(p); } }
    starts = [...new Set(starts)]; T('starts ' + starts.length + ' ext ' + extDoors.size);
    let startNote = '';
    if (!starts.length) {
      const g = [...Array(N).keys()].filter(isGround);
      if (g.length) { starts = g; startNote = 'The model has no door to the outside, so the simulated people start anywhere outside the building.'; }
      else { let best = 0; for (let i = 1; i < N; i++) if (G.z[i] >= -300 && (G.z[best] < -300 || G.z[i] < G.z[best] - 1)) best = i; starts = [best]; startNote = 'No way in from outside was found, so the simulated people start inside, on the lowest floor at or above ground.'; }
    }
    const groundZ = isFinite(G.groundZ) ? G.groundZ : Math.min(...starts.map(i => G.z[i]));
    const walkOk = (i, j, k) => walkEdge(G, i, j, k);
    const clr = clearance(G); T('clearance');
    // a door whose clear width (leaf less open leaf and stop) is under the wheelchair's width stops it, whatever the map says
    const tightDoor = new Set(doors.filter(([e]) => e.props.OverallWidth && e.props.OverallWidth - LEAF_LOSS < 2 * WC_HALF).map(([, di]) => di));
    const wcCan = i => clr[i] >= WC_HALF - C * 0.25 && !(doorAt[i] >= 0 && tightDoor.has(doorAt[i]));
    const wcOk = (i, j, k) => wheelEdge(G, i, j, k) && wcCan(j) && (k < 4 || (G.nb[i * 8 + (G.DIRS[k][0] > 0 ? 0 : 1)] >= 0 && G.nb[i * 8 + (G.DIRS[k][1] > 0 ? 2 : 3)] >= 0));
    const walk = dijkstra(G, starts, walkOk); T('walk');
    // the wheelchair user arrives anywhere on the ground near an outside door where there is room for the chair
    const wcStarts = []; for (let i = 0; i < N; i++) if (isGround(i) && walk.dist[i] <= 3000 && wcCan(i)) wcStarts.push(i);
    const wc = dijkstra(G, wcStarts.length ? wcStarts : starts.filter(wcCan), wcOk);

    T('paths');
    // rooms: the walkable floor split at doors and stairs
    const roomOf = new Int32Array(N).fill(-1), rooms = [];
    for (let s = 0; s < N; s++) {
      if (roomOf[s] >= 0 || doorAt[s] >= 0 || G.kind(s) === 'stair' || isGround(s)) continue;
      const r = rooms.length, q = [s]; roomOf[s] = r; let n = 0, sx = 0, sy = 0, sz = 0;
      while (q.length) { const i = q.pop(); n++; sx += G.cx(i); sy += G.cy(i); sz += G.z[i];
        for (let k = 0; k < 4; k++) { const j = G.nb[i * 8 + k]; if (j < 0 || roomOf[j] >= 0 || doorAt[j] >= 0 || G.kind(j) === 'stair' || isGround(j) || Math.abs(G.z[j] - G.z[i]) > 100) continue; roomOf[j] = r; q.push(j); } }
      rooms.push({ id: r, cells: n, area: n * C * C / 1e6, cx: sx / n, cy: sy / n, z: sz / n, outside: false });
    }
    T('rooms');
    // name rooms from the model's spaces (IFC) or from elements that say which room they are in (VIM)
    const names = rooms.map(() => new Map());
    (model.spaces || []).forEach(sp => {
      const cs = cellsOf(sp); let zl = Infinity, zh = -Infinity; for (let i = 2; i < sp.tris.length; i += 3) { zl = Math.min(zl, sp.tris[i]); zh = Math.max(zh, sp.tris[i]); }
      for (const c of cs) for (const i of G.byCell.get(c) || []) if (roomOf[i] >= 0 && G.z[i] > zl - 200 && G.z[i] < zh) names[roomOf[i]].set(sp.name, (names[roomOf[i]].get(sp.name) || 0) + 1);
    });
    els.forEach(e => { if (!e.room || e.kind === 'door') return; let zl = Infinity; for (let i = 2; i < e.tris.length; i += 3) zl = Math.min(zl, e.tris[i]); for (const c of cellsOf(e)) for (const i of G.byCell.get(c) || []) if (roomOf[i] >= 0 && G.z[i] < zl + 300 && G.z[i] > zl - 3500) names[roomOf[i]].set(e.room, (names[roomOf[i]].get(e.room) || 0) + 1); });
    // line the model's storey list up with the floors we found (some files shift heights when moved to the origin)
    const bins = new Map(); for (let i = 0; i < N; i++) if (!isGround(i)) { const b = Math.round(G.z[i] / 50); bins.set(b, (bins.get(b) || 0) + 1); }
    const peaks = [...bins].filter(([, n]) => n * C * C >= 4e6).map(([b]) => b * 50);
    let dz0 = 0, bestN = -1; const SL = model.storeys || [];
    for (const p of peaks) for (const st of SL) { const d = p - st.elev; let n = 0; for (const t of SL) { const e = Math.min(...peaks.map(q => Math.abs(q - t.elev - d))); if (e < 300) n += 1 - e / 1000; } if (n > bestN + 1e-9 || (Math.abs(n - bestN) < 1e-9 && Math.abs(d) < Math.abs(dz0))) { bestN = n; dz0 = d; } }
    T('levels offset ' + dz0 + ' peaks ' + peaks.join(','));
    const levelName = z => { z -= dz0; const s = SL.filter(s => s.elev <= z + 400).pop(); return s ? s.name : `the level at ${(z / 1000).toFixed(1)} m`; };
    rooms.forEach((r, i) => {
      let best = null, bn = 0; for (const [k, v] of names[i]) if (v > bn) { bn = v; best = k; }
      let sk = 0; for (let j = 0; j < N; j++) if (roomOf[j] === i && sky[j]) sk++;
      r.outside = sk > r.cells * 0.5;
      r.level = levelName(r.z);
      r.name = best || (r.outside ? 'Outside' : `Room ${i + 1}`);
    });
    // the main rooms: big enough to matter
    const main = rooms.filter(r => r.area >= 1.5);
    const dup = {}; main.forEach(r => { const k = r.name + '|' + r.level; dup[k] = (dup[k] || 0) + 1; });
    const seen = {}; main.forEach(r => { const k = r.name + '|' + r.level; if (dup[k] > 1) r.name += ` (${seen[k] = (seen[k] || 0) + 1})`; });
    for (const r of main) {
      let bw = Infinity, bwc = Infinity, iw = -1, iwc = -1, turn = false;
      for (let i = 0; i < N; i++) if (roomOf[i] === r.id) { if (walk.dist[i] < bw) { bw = walk.dist[i]; iw = i; } if (wc.dist[i] < bwc) { bwc = wc.dist[i]; iwc = i; } if (isFinite(wc.dist[i]) && clr[i] >= TURN_HALF - C * .25) turn = true; }
      Object.assign(r, { walk: bw, wheel: bwc, iw, iwc, reached: isFinite(bwc), walkReached: isFinite(bw), turn });
    }
    T('roomstats');
    // why a wheelchair cannot get in: follow a walker from where the wheelchair can go
    const wcSet = []; for (let i = 0; i < N; i++) if (isFinite(wc.dist[i])) wcSet.push(i);
    const fromWc = dijkstra(G, wcSet.length ? wcSet : starts, walkOk);
    const doorName = di => { const e = els[di]; const n = String(e.name || '').split(':')[0].replace(/^M_/, '').replace(/[_-]+/g, ' ').replace(/SMARTBIM/i, '').trim(); const w = e.props.OverallWidth ? ` ${Math.round(e.props.OverallWidth)} mm` : ''; return n && !/^doors?$/i.test(n) ? `the${w} door "${n}"` : `a${w} door`; };
    for (const r of main) {
      if (r.reached || !r.walkReached) continue;
      let best = -1; for (let i = 0; i < N; i++) if (roomOf[i] === r.id && (best < 0 || fromWc.dist[i] < fromWc.dist[best])) best = i;
      const p = path(fromWc.prev, best); let k = p.findIndex(i => !isFinite(wc.dist[i])); if (k < 0) k = 0;
      const win = p.slice(Math.max(0, k - 2), k + Math.ceil(1500 / C));
      const stair = win.find(i => G.kind(i) === 'stair'), di = (win.find(i => doorAt[i] >= 0) ?? -1);
      let step = 0, steep = 0; for (let m = 1; m < win.length; m++) { const dz = Math.abs(G.z[win[m]] - G.z[win[m - 1]]); if (dz > WC_STEP + 9) step = Math.max(step, dz); steep = Math.max(steep, G.slope[win[m]]); }
      const dn = win.filter(i => doorAt[i] >= 0), narrow = Math.round(2 * Math.max(...(dn.length ? dn : win).map(i => clr[i])) / 10) * 10;
      if (stair !== undefined) r.blocker = { kind: 'stair', text: 'the only way there is by stairs, with no ramp or lift' };
      else if (step) r.blocker = { kind: 'step', text: `${di >= 0 ? `at ${doorName(doorAt[di])}, ` : ''}a ${Math.round(step)} mm step or threshold; a wheelchair can roll over ${WC_STEP} mm at most` };
      else if (steep > WC_SLOPE + 0.01) r.blocker = { kind: 'slope', text: `a slope of 1 in ${Math.round(1 / steep)}; a wheelchair needs 1 in 12 or gentler` };
      else if (di >= 0) { const e = els[doorAt[di]], cw = e.props.OverallWidth ? Math.round((e.props.OverallWidth - LEAF_LOSS) / 10) * 10 : narrow; r.blocker = cw < 2 * WC_HALF ? { kind: 'door', text: `${doorName(doorAt[di])} leaves only about ${cw} mm of clear width; a wheelchair needs about 800 mm and the code asks for 850 mm` }
        : { kind: 'narrow', text: `the way through ${doorName(doorAt[di])} is only about ${narrow} mm wide once the walls and furniture beside it are counted; a wheelchair needs about 800 mm` }; }
      else r.blocker = { kind: 'narrow', text: `the way in is only about ${narrow} mm wide; a wheelchair needs about 800 mm` };
      r.blockAt = p[k];
    }

    T('blockers');
    // walkers: from every main room to every other, to learn which places people pass most
    const traffic = new Uint16Array(N), reps = main.filter(r => r.walkReached).sort((a, b) => b.area - a.area).slice(0, opts.maxRooms || 24);
    let trips = 0;
    reps.forEach((a, ai) => { const D = dijkstra(G, [a.iw], walkOk); reps.forEach((b, bi) => { if (bi <= ai || !isFinite(D.dist[b.iw])) return; trips++; for (const i of path(D.prev, b.iw)) traffic[i]++; }); });
    for (const s of starts) for (const r of reps) { /* trips from the entrance count too */ }
    { const D = walk; reps.forEach(b => { if (!isFinite(D.dist[b.iw])) return; trips++; for (const i of path(D.prev, b.iw)) traffic[i]++; }); }
    const near = (i, rad) => { let t = 0; const c = G.cell[i], x = c % W, y = (c / W) | 0, R = Math.ceil(rad / C);
      for (let Y = y - R; Y <= y + R; Y++) for (let X = x - R; X <= x + R; X++) for (const b of G.byCell.get(Y * W + X) || []) if (Math.abs(G.z[b] - G.z[i]) < 300) t = Math.max(t, traffic[b]); return t; };

    T('traffic');
    // hazards
    const hz = [];
    const group = (cells, kind, mk) => { const set = new Set(cells), used = new Set();
      for (const s of cells) { if (used.has(s)) continue; const g = [s]; used.add(s);
        for (let q = 0; q < g.length; q++) for (let k = 0; k < 8; k++) { const j = G.nb[g[q] * 8 + k]; if (j >= 0 && set.has(j) && !used.has(j)) { used.add(j); g.push(j); } }
        const h = mk(g); if (h) hz.push(Object.assign({ kind, at: g[(g.length / 2) | 0], cells: g, routes: Math.max(...g.map(i => near(i, 600))) }, h)); } };
    // trips: a change in height a walker crosses that is not part of a stair or ramp
    const tripCells = [], tripDz = new Float32Array(N);
    for (let i = 0; i < N; i++) { if (!isFinite(walk.dist[i]) || G.kind(i) === 'stair' || G.kind(i) === 'ramp' || isGround(i)) continue;
      for (let k = 0; k < 4; k++) { const j = G.nb[i * 8 + k]; if (j < 0 || G.kind(j) === 'stair' || G.kind(j) === 'ramp') continue; const dz = G.z[j] - G.z[i]; if (dz > 6 && dz <= STEP) { tripCells.push(i); tripDz[i] = Math.max(tripDz[i], dz); } } }
    group(tripCells, 'trip', g => { const dz = Math.max(...g.map(i => tripDz[i])); const di = g.map(i => doorAt[i]).find(d => d >= 0);
      return { what: `${dz <= 13 ? 'a small' : 'a single'} ${Math.round(dz)} mm change in floor height${di !== undefined ? ` at ${doorName(di)}` : ''} in ${(main.find(r => r.id === roomOf[g[0]]) || {}).name || 'a passage'}`, why: dz <= 13 ? 'A lip this small should be bevelled; it catches toes and wheelchair casters.' : 'A single step is easy to miss: people expect a level floor. A wheelchair cannot cross it.' }; });
    // falls: an open edge with a drop of more than 600 mm and no guard 900 mm high
    const fallCells = [], fallInfo = new Map();
    for (let i = 0; i < N; i++) {
      if (!isFinite(walk.dist[i]) || isGround(i)) continue;
      const c = G.cell[i], x = c % W, y = (c / W) | 0, z = G.z[i];
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const cc = (y + dy) * W + x + dx, a = G.byCell.get(cc) || [];
        if (a.some(b => Math.abs(G.z[b] - z) <= STEP)) continue;
        const ob = (G.obst.get(cc) || []).concat(G.obst.get(c) || []);
        if (ob.some(([p, q]) => q > z + 25 && p < z + BODY)) { const top = Math.max(...ob.filter(([p, q]) => q > z + 25 && p < z + BODY).map(([, q]) => q)) - z;
          if (top < GUARD && ob.some(([p, q, e]) => q > z + 25 && els[e].kind === 'guard')) { const below = Math.max(-Infinity, ...a.filter(b => G.z[b] < z).map(b => G.z[b])); const drop = z - (isFinite(below) ? below : groundZ); if (drop > DROP) { fallCells.push(i); fallInfo.set(i, { drop, low: top }); } }
          continue; }
        const below = Math.max(-Infinity, ...a.filter(b => G.z[b] < z).map(b => G.z[b]));
        const drop = z - (isFinite(below) ? below : Math.min(groundZ, G.zMin));
        if (drop > DROP) { fallCells.push(i); fallInfo.set(i, { drop }); break; }
      }
    }
    group([...new Set(fallCells)], 'fall', g => { const f = g.map(i => fallInfo.get(i)), drop = Math.max(...f.map(x => x.drop)), low = f.find(x => x.low);
      if (g.length * C < 200) return null;
      const where = (main.find(r => r.id === roomOf[g[0]]) || {}).name || (G.kind(g[0]) === 'stair' ? 'a stair' : 'a raised floor');
      return { what: low ? `a guard only ${Math.round(low.low)} mm high along a ${(drop / 1000).toFixed(1)} m drop, in ${where}` : `an open edge about ${(g.length * C / 1000).toFixed(1)} m long with a ${(drop / 1000).toFixed(1)} m drop and no guard, in ${where}`,
        why: `A guard at least 900 mm high is required where the drop is more than 600 mm (higher in most buildings that are not homes).` }; });
    // slips: floors the model marks as not slip-resistant
    const slipCells = []; for (let i = 0; i < N; i++) if (isFinite(walk.dist[i]) && els[G.el[i]].props.OB_Stair_NonSlipSurface === false) slipCells.push(i);
    group(slipCells, 'slip', g => g.length * C * C < 2e5 ? null : { what: `a floor not marked slip-resistant (${els[G.el[g[0]]].name}) in ${(main.find(r => r.id === roomOf[g[0]]) || {}).name || 'a room'}`, why: 'The model says this floor finish is not slip-resistant (OpenBEP parameter OB_Stair_NonSlipSurface is false).' });
    // head bumps: something hangs lower than 1 950 mm over a place people walk
    const headCells = []; for (let i = 0; i < N; i++) if (isFinite(walk.dist[i]) && G.head[i] < HEAD) headCells.push(i);
    group(headCells, 'head', g => { const h = Math.min(...g.map(i => G.head[i])); return g.length < 2 ? null : { what: `only ${Math.round(h)} mm of headroom${G.kind(g[0]) === 'stair' ? ' over a stair' : ''}`, why: 'Stairs need at least 1 950 mm of headroom in homes (2 050 mm in other buildings); people hit their heads below that.' }; });
    hz.forEach(h => { const i = h.at; h.x = G.cx(i); h.y = G.cy(i); h.z = G.z[i]; h.level = levelName(G.z[i]); });
    hz.sort((a, b) => (b.kind === 'fall') - (a.kind === 'fall') || b.routes - a.routes);

    T('hazards');
    // switches and other things people reach for
    const items = els.filter(e => e.kind === 'control').map(e => {
      const t = e.tris; let x = 0, y = 0, zl = Infinity, zh = -Infinity, n = t.length / 3; for (let i = 0; i < t.length; i += 3) { x += t[i]; y += t[i + 1]; zl = Math.min(zl, t[i + 2]); zh = Math.max(zh, t[i + 2]); } x /= n; y /= n;
      const zc = (zl + zh) / 2; let floor = -Infinity, reach = Infinity;
      for (let i = 0; i < N; i++) { const d = Math.hypot(G.cx(i) - x, G.cy(i) - y); if (G.z[i] <= zc && G.z[i] > zc - 3000 && d < 1500) { if (G.z[i] > floor) floor = G.z[i]; if (isFinite(wc.dist[i]) && Math.abs(G.z[i] - floor) < 300) reach = Math.min(reach, d); } }
      const height = isFinite(floor) ? zc - floor : null;
      return { name: e.name, type: e.type, x, y, z: zc, height, heightOk: height != null && height >= 400 && height <= 1200, approach: reach <= 600, ceiling: height != null && height > 2000 };
    }).filter(it => !it.ceiling);
    items.forEach(it => { it.ok = it.heightOk && it.approach; });
    // smoke alarms (any device named smoke alarm or detector, in English or French): where they are and the floor below them
    const SMOKE = /smoke|fum[ée]e|d[ée]tecteur|S531/i;
    const alarms = els.filter(e => e.kind === 'control' && (SMOKE.test(e.name || '') || SMOKE.test(e.type || '') || SMOKE.test(String(e.props && (e.props.Type || e.props.Family) || '')))).map(e => {
      const t = e.tris; let x = 0, y = 0, zl = Infinity, zh = -Infinity, n = t.length / 3; for (let i = 0; i < t.length; i += 3) { x += t[i]; y += t[i + 1]; zl = Math.min(zl, t[i + 2]); zh = Math.max(zh, t[i + 2]); } x /= n; y /= n;
      const k = Math.floor((x - G.x0) / C), j = Math.floor((y - G.y0) / C); let node = -1, bz = -Infinity;
      for (let dj = -2; dj <= 2 && node < 0; dj++) for (let dk = -2; dk <= 2; dk++) { const a = G.byCell.get((j + dj) * W + (k + dk)); if (a) for (const i of a) if (G.z[i] < zl && G.z[i] > bz && G.kind(i) !== 'ground') { bz = G.z[i]; node = i; } }
      return { name: e.name, type: e.type, x, y, z: zh, node, room: node >= 0 ? roomOf[node] : -1, height: node >= 0 ? zh - G.z[node] : null };
    }).filter(a => a.x === a.x);

    // floor levels to draw, from the heights where there is the most floor
    const pk = [...bins].filter(([b, n]) => n * C * C >= 3e6).sort((a, b) => a[0] - b[0]).map(([b]) => b * 50);
    const levels = []; for (const z of pk) { const l = levels[levels.length - 1]; if (l && z - l.z < 1200) { if ((bins.get(z / 50) || 0) > l.n) { l.z = z; l.n = bins.get(z / 50); } } else levels.push({ z, n: bins.get(z / 50) || 0 }); }
    levels.forEach(l => { l.name = levelName(l.z); });
    return { version: VERSION, G, walk, wc, clr, starts, startNote, sky, doorAt, roomOf, rooms: main, hazards: hz, items, alarms, traffic, trips, levels, groundZ, ms: Date.now() - t0,
      doors: doors.map(([e, di]) => doorPlan(e, di)) };

    // each door as an architect draws it in plan: the opening, the leaf and its swing
    function doorPlan(e, di) {
      const t = e.tris; let ax = e.axes && e.axes.x, ay = e.axes && e.axes.y, guessed = false;
      const len = v => v ? Math.hypot(v[0], v[1]) : 0;
      if (!(len(ax) > 0.5 && len(ay) > 0.5 && Math.abs(ax[0] * ay[0] + ax[1] * ay[1]) < 0.3)) {
        // no usable placement: the long direction of the door in plan is its width
        let mx = 0, my = 0, n = t.length / 3; for (let i = 0; i < t.length; i += 3) { mx += t[i]; my += t[i + 1]; } mx /= n; my /= n;
        let sxx = 0, syy = 0, sxy = 0; for (let i = 0; i < t.length; i += 3) { const dx = t[i] - mx, dy = t[i + 1] - my; sxx += dx * dx; syy += dy * dy; sxy += dx * dy; }
        const a = 0.5 * Math.atan2(2 * sxy, sxx - syy); ax = [Math.cos(a), Math.sin(a)]; ay = [-Math.sin(a), Math.cos(a)]; guessed = true;
      }
      const lx = len(ax), ly = len(ay); ax = [ax[0] / lx, ax[1] / lx]; ay = [ay[0] / ly, ay[1] / ly];
      let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
      for (let i = 0; i < t.length; i += 3) { const u = t[i] * ax[0] + t[i + 1] * ax[1], v = t[i] * ay[0] + t[i + 1] * ay[1]; if (u < u0) u0 = u; if (u > u1) u1 = u; if (v < v0) v0 = v; if (v > v1) v1 = v; }
      const at = (u, v) => [u * ax[0] + v * ay[0], u * ax[1] + v * ay[1]];
      const op = e.props._op || (guessed ? '' : 'SINGLE_SWING_LEFT'), uc = (u0 + u1) / 2, leafW = Math.min(e.props.OverallWidth || (u1 - u0), u1 - u0);
      // looking the way the door swings (+y), is the left jamb at the high or the low end of x?
      const leftHigh = (ax[0] * -ay[1] + ax[1] * ay[0]) > 0;
      const leaves = [];
      if (/SLIDING|FOLDING|ROLLING|REVOLVING/.test(op)) { /* drawn as an opening only */ }
      else if (/^DOUBLE/.test(op)) { leaves.push(-1, 1); }
      else leaves.push((/RIGHT/.test(op) ? !leftHigh : leftHigh) ? 1 : -1);
      const legs = leaves.map(side => { const w = leaves.length > 1 ? leafW / 2 : leafW, hu = uc + side * leafW / 2, tipU = hu - side * w;
        return { hinge: at(hu, v1), closed: at(tipU, v1), open: at(hu, v1 + w), r: w, sweep: side }; });
      const dn = []; for (let i = 0; i < N; i++) if (doorAt[i] === di) dn.push(i);
      // clear width: the leaf width less the open leaf and the door stop (our assumption), or else measured on the map
      const clear = e.props.OverallWidth ? Math.round((e.props.OverallWidth - LEAF_LOSS) / 10) * 10 : dn.length ? Math.round(2 * Math.max(...dn.map(i => clr[i])) / 10) * 10 : null;
      return { name: e.name, label: doorName(di), width: e.props.OverallWidth || Math.round(u1 - u0), outside: extDoors.has(di), z: e.box ? e.box.zl : 0,
        jambs: [at(u0, (v0 + v1) / 2), at(u1, (v0 + v1) / 2)], leaves: legs, guessed: guessed || !e.props._op, clear,
        used: dn.some(i => isFinite(walk.dist[i])), wheelOk: clear == null ? null : clear >= 2 * WC_HALF, codeOk: clear == null ? null : clear >= 850 };
    }
  }

  const api = { VERSION, fromIfc, fromVim, build, run, path, ifcProps, dijkstra, walkEdge };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.BCWalk3D = api;
})(typeof window !== 'undefined' ? window : globalThis);
