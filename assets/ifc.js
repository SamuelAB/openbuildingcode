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
  const VERSION = '1.0.0';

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
        const prof = M.deref(item.args[0]); let pts = null;
        if (prof && prof.type === 'IFCRECTANGLEPROFILEDEF') {
          const P = mul(T2, axisMatrix(M, M.deref(prof.args[2]))); const w = prof.args[3] / 2, h = prof.args[4] / 2;
          pts = [[-w, -h], [w, -h], [w, h], [-w, h]].map(p => apply(P, p));
        } else if (prof && prof.type === 'IFCARBITRARYCLOSEDPROFILEDEF') {
          const c = M.deref(prof.args[2]);
          if (c && c.type === 'IFCPOLYLINE') pts = c.args[0].map(r => apply(T2, M.deref({ ref: r.ref }).args[0]));
          else if (c && c.type === 'IFCINDEXEDPOLYCURVE') { const pl = M.deref(c.args[0]); if (pl) pts = pl.args[0].map(p => apply(T2, p)); }
        }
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

  // ---------- 4. Read the model into design facts ----------
  // opts.overrides: { is_house, secondary_suite, sprinklered, building_area, storeys } set by the person; they win over the model.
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
    const NOT_FLOOR = /roof|toit|parapet|grade|max(imum)? height|hauteur max|datum|sol fini|footing|semelle|fondation|foundation|top of (wall|plate|beam|steel)|\bt[./]o\.? ?(roof|parapet|plate|wall|footing|beam|steel)|\bu[./]s\.? /i;
    const storeys = M.all('IFCBUILDINGSTOREY').map(s => ({ e: s, id: s.id, guid: gid(s), name: name(s) || str(s.args[7]) || 'Storey', elev: mm(typeof s.args[9] === 'number' ? s.args[9] : apply(placementMatrix(M, M.deref(s.args[5])), [0, 0, 0])[2]) })).sort((a, b) => a.elev - b.elev);
    // spaces
    const BED = /(bed ?room|bdrm|sleeping|chambre|\bbr ?\d|dormitor)/i, HALL = /(hall|corridor|couloir|passage|landing|palier)/i;
    const spaces = M.all('IFCSPACE').map(s => {
      const label = str(s.args[7]) || name(s) || str(s.args[4]);
      const o = outline(M, s);
      const st = storeyOf(s.id);
      const hq = prop(s.id, ['Qto_SpaceBaseQuantities.Height', 'Qto_SpaceBaseQuantities.FinishCeilingHeight', /\.(Unbounded )?Height$/i]);
      return { e: s, id: s.id, guid: gid(s), label, storey: st, outline: o, height: hq ? mm(hq.v) : o ? mm(o.height) : null, bedroom: BED.test(label), hall: !BED.test(label) && HALL.test(label) };
    });
    const spaceById = new Map(spaces.map(s => [s.id, s]));
    // where a product sits: its space (containment, space boundary, or point in plan outline) and storey
    function locate(e) {
      let sp = spaceOf(e.id), how = sp ? 'contained in the room in the model' : '';
      const pt = apply(placementMatrix(M, M.deref(e.args[5])), [0, 0, 0]);
      let st = storeyOf(e.id);
      if (!sp && boundaries.has(e.id)) { sp = [...boundaries.get(e.id)][0]; how = 'bounds the room in the model'; }
      if (!sp) {
        const cands = spaces.filter(s => s.outline && (!st || s.storey === st) && inside(pt, s.outline.pts));
        const z = mm(pt[2]);
        const hit = cands.find(s => { const st2 = storeys.find(x => x.id === s.storey); const base = st2 ? st2.elev : 0; return z >= base - 50 && z <= base + (s.height || 3000) + 600; }) || cands[0];
        if (hit) { sp = hit.id; how = 'its position falls inside the room outline'; }
      }
      if (!st && sp) st = spaceById.get(sp).storey;
      return { space: sp, storey: st, how, pt, z: mm(pt[2]) };
    }

    // ---------- building facts ----------
    const prov = {}; // element id -> fact -> {from, note}
    const note = (el, fact, from, text) => { (prov[el] = prov[el] || {})[fact] = { from, note: text }; };
    const bid = building ? building.id : 0;
    const base = {}; const baseProv = {};
    const ov = opts.overrides || {};
    const setBase = (k, v, from, text) => {
      if (ov[k] !== undefined && ov[k] !== null && ov[k] !== '') { base[k] = ov[k]; baseProv[k] = { from: 'user', note: 'Set by you under About the building' }; return; }
      base[k] = v; baseProv[k] = { from, note: text };
    };
    const g = building && obc(bid, 'group');
    if (g) setBase('group', g, 'obc', 'OpenBuildingCode.group on the building');
    else setBase('group', 'C', 'assumed', 'Assumed residential (Group C): this demo checks houses');
    setBase('occupancy', 'residential', g && g !== 'C' ? 'derived' : 'assumed', 'Residential, from the major occupancy');
    if (g && g !== 'C') base.occupancy = 'other';
    const ih = building && obc(bid, 'is_house');
    setBase('is_house', ih === undefined ? true : !!ih, ih === undefined ? 'assumed' : 'obc', ih === undefined ? 'Assumed a house: change it under About the building' : 'OpenBuildingCode.is_house on the building');
    const ss = building && obc(bid, 'secondary_suite');
    setBase('secondary_suite', !!ss, ss === undefined ? 'assumed' : 'obc', ss === undefined ? 'Assumed no secondary suite' : 'OpenBuildingCode.secondary_suite');
    setBase('serves_one_home', base.is_house && !base.secondary_suite, 'derived', 'A house with no secondary suite is one home');
    setBase('homes_served', base.secondary_suite ? 2 : 1, 'derived', 'Homes in a house');
    const spk = building && prop(bid, ['Pset_BuildingCommon.SprinklerProtection', 'OpenBuildingCode.sprinklered', 'OpenBEP.OB_Sprinklered']);
    setBase('sprinklered', spk ? !!spk.v : false, spk ? 'ifc' : 'assumed', spk ? spk.key + ' on the building' : 'Assumed not sprinklered');
    setBase('service_only', false, 'assumed', 'Assumed the stairs serve living space, not only service rooms');
    const floorish = s => !NOT_FLOOR.test(s.name) && (!spaces.length || spaces.some(x => x.storey === s.id));
    const above = storeys.filter(s => s.elev >= -300 && floorish(s)).filter((s, i, a) => i === 0 || s.elev - a[i - 1].elev > 300);
    const nst = building && prop(bid, ['OpenBuildingCode.storeys']);
    if (nst) setBase('storeys', nst.v, 'obc', nst.key + ' on the building');
    else if (above.length) setBase('storeys', above.length, 'derived', `Counted ${above.length} storey${above.length > 1 ? 's' : ''} at or above ground level`);
    const ba = building && prop(bid, ['OpenBuildingCode.building_area', 'Qto_BuildingBaseQuantities.FootprintArea']);
    if (ba) setBase('building_area', ba.v, ba.key.startsWith('Open') ? 'obc' : 'ifc', ba.key + ' on the building');
    else if (ov.building_area) setBase('building_area', null);
    if (!('storeys' in base) && ov.storeys) setBase('storeys', null);

    const elements = [];
    const add = (kind, e, label, facts, extra = {}) => {
      const id = e ? gid(e) : 'home';
      const f = { ...base, ...facts };
      prov[id] = { ...baseProv, ...(prov[id] || {}) };
      elements.push({ id, kind, label, source: { kind: 'ifc', file: fileName || 'model.ifc', ...(e ? { ifc_guid: id } : {}) }, facts: f, ...extra });
      return id;
    };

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
    const homeFacts = { home: true, alarm_count: alarms.length };
    const hid = building ? gid(building) : 'home';
    const nh = (f, from, t) => note(hid, f, from, t);
    nh('alarm_count', 'ifc', `${alarms.length} smoke alarm${alarms.length === 1 ? '' : 's'} found (IfcSensor of type SMOKESENSOR, or a device named smoke alarm)`);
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
    add('home', building, 'The whole house', homeFacts);

    // ---------- storeys ----------
    const hasSpaces = spaces.length > 0;
    for (const st of storeys) {
      const sps = spaces.filter(s => s.storey === st.id);
      if ((hasSpaces && !sps.length) || NOT_FLOOR.test(st.name)) continue;
      const f = { storey: true }; const id = st.guid;
      const here = alarms.filter(a => a.storey === st.id);
      f.alarm_on_storey = here.length > 0;
      note(id, 'alarm_on_storey', 'ifc', here.length ? `${here.length} alarm${here.length > 1 ? 's' : ''} on this storey` : 'No smoke alarm found on this storey');
      if (hasSpaces) {
        const beds = sps.filter(s => s.bedroom);
        f.storey_has_bedrooms = beds.length > 0;
        note(id, 'storey_has_bedrooms', 'derived', beds.length ? `Rooms named as bedrooms: ${beds.map(b => b.label).join(', ')}` : 'No room on this storey is named as a bedroom');
        if (beds.length) {
          const halls = sps.filter(s => s.hall);
          if (halls.length) {
            const inHall = here.filter(a => halls.some(h => h.id === a.space));
            f.alarm_between_bedrooms = inHall.length > 0;
            note(id, 'alarm_between_bedrooms', 'derived', inHall.length ? `Alarm in ${spaceById.get(inHall[0].space).label}` : `No alarm in the hallway (${halls.map(h => h.label).join(', ')})`);
          } else {
            const v = obc(st.id, 'alarm_between_bedrooms');
            if (v !== undefined) { f.alarm_between_bedrooms = !!v; note(id, 'alarm_between_bedrooms', 'obc', 'OpenBuildingCode.alarm_between_bedrooms on the storey'); }
          }
        }
      }
      add('storey', st.e, st.name, f, { _storey: st.id });
    }

    // ---------- bedrooms (smoke alarm, escape window) ----------
    const windows = M.all('IFCWINDOW', 'IFCWINDOWSTANDARDCASE').map(w => ({ e: w, id: w.id, ...locate(w) }));
    for (const b of spaces.filter(s => s.bedroom)) {
      const id = b.guid, f = { bedroom: true, drop: 0 };
      note(id, 'drop', 'assumed', 'A room floor has no drop beside it');
      const al = alarms.filter(a => a.space === b.id);
      f.alarm_in_room = al.length > 0;
      note(id, 'alarm_in_room', 'derived', al.length ? `${al[0].name || 'Smoke alarm'} (${al[0].how})` : 'No smoke alarm found in this room');
      const ws = windows.filter(w => w.space === b.id || (boundaries.get(w.id) || new Set()).has(b.id));
      if (ws.length) {
        const scored = ws.map(w => ({ w, area: obc(w.id, 'window_opening_area'), side: obc(w.id, 'window_opening_min_side'), well: obc(w.id, 'window_well_clearance'), inwell: obc(w.id, 'window_in_well') }));
        scored.sort((a, b) => (b.area || 0) - (a.area || 0));
        const w = scored[0];
        if (w.area !== undefined) { f.window_opening_area = w.area; note(id, 'window_opening_area', 'obc', `${name(w.w.e) || 'Window'}: OpenBuildingCode.window_opening_area (largest of ${ws.length})`); }
        if (w.side !== undefined) { f.window_opening_min_side = w.side; note(id, 'window_opening_min_side', 'obc', `${name(w.w.e) || 'Window'}: OpenBuildingCode.window_opening_min_side`); }
        const st = storeys.find(s => s.id === b.storey);
        if (w.inwell !== undefined) { f.window_in_well = !!w.inwell; note(id, 'window_in_well', 'obc', 'OpenBuildingCode.window_in_well'); }
        else if (w.well !== undefined) { f.window_in_well = true; note(id, 'window_in_well', 'derived', 'The window has a window well clearance, so it opens into a well'); }
        else if (st && st.elev >= -300) { f.window_in_well = false; note(id, 'window_in_well', 'derived', 'A window on a storey at or above ground does not open into a well'); }
        if (w.well !== undefined) { f.window_well_clearance = w.well; note(id, 'window_well_clearance', 'obc', 'OpenBuildingCode.window_well_clearance'); }
      } else warnings.push(`${b.label}: no window found in this bedroom. Put windows in the room (spatial containment or space boundaries) so its escape window can be checked.`);
      add('bedroom', b.e, b.label, f, { _space: b.id, _storey: b.storey, _parts: [b.id, ...ws.map(w => w.id), ...al.map(a => a.id)] });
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
    const STRAIGHT = /^(STRAIGHT_RUN_STAIR|TWO_STRAIGHT_RUN_STAIR|QUARTER_LANDING_STAIR|HALF_LANDING_STAIR|THREE_QUARTER_TURN_STAIR|DOUBLE_RETURN_STAIR|STRAIGHT)$/;
    const TAPER = /(WINDING|SPIRAL|CURVED|FREEFORM)/;
    const stairs = M.all('IFCSTAIR');
    const flightsDone = new Set();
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
        if (p && typeof p.v === 'number') { f[fact] = unitless ? p.v : lenOf(p); n(fact, 'ifc', p.key); return; }
        if (attrIdx !== undefined && flightE && typeof flightE.args[attrIdx] === 'number') { f[fact] = unitless ? flightE.args[attrIdx] : mm(flightE.args[attrIdx]); n(fact, 'ifc', `IfcStairFlight attribute ${['NumberOfRisers', 'NumberOfTreads', 'RiserHeight', 'TreadLength'][attrIdx - 8]}`); }
      };
      pick('risers', ['Pset_StairFlightCommon.NumberOfRiser', 'Pset_StairCommon.NumberOfRiser', /Actual Number of Risers$/i, /NumberOfRisers?$/i], 8, true);
      pick('rise', ['Pset_StairFlightCommon.RiserHeight', 'Pset_StairCommon.RiserHeight', /Actual Riser Height$/i], 10);
      pick('run', ['Pset_StairFlightCommon.TreadLength', 'Pset_StairCommon.TreadLength', /Actual Tread Depth$/i], 11);
      pick('stair_width', [/Actual Run Width$/i, /\.(Clear ?)?Width$/i]);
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
      f.within_home = !f.exterior && base.is_house; n('within_home', 'derived', f.within_home ? 'An indoor stair in a house is inside the home' : 'Outdoors, or not a house');
      const fe = prop(sid, ['Pset_StairCommon.FireExit']);
      f.exit_stair = fe ? !!fe.v : false; n('exit_stair', fe ? 'ifc' : 'assumed', fe ? fe.key : 'Assumed not a required exit stair (a stair inside a house usually is not)');
      f.stair_class = base.service_only ? 'service' : base.serves_one_home ? 'private' : 'public'; n('stair_class', 'derived', f.stair_class === 'private' ? 'Private: it serves one home' : 'Public: it serves more than one home');
      const tp = stairE ? enumOf(stairE.args[8]) : '';
      const tt = obc(sid, 'tapered_treads');
      if (tt !== undefined) { f.tapered_treads = !!tt; n('tapered_treads', 'obc', 'OpenBuildingCode.tapered_treads'); }
      else if (STRAIGHT.test(tp)) { f.tapered_treads = false; n('tapered_treads', 'ifc', `Stair type ${tp.toLowerCase().replace(/_/g, ' ')}: no tapered treads`); }
      else if (TAPER.test(tp)) { f.tapered_treads = true; n('tapered_treads', 'ifc', `Stair type ${tp.toLowerCase().replace(/_/g, ' ')}`); }
      // railings that belong to this stair
      const mine = desc(sid).map(x => railById.get(x)).filter(Boolean);
      mine.forEach(r => { r.used = true; });
      const hr = mine.filter(r => r.kind === 'handrail' && r.height != null).map(r => r.height).sort((a, b) => a - b);
      if (hr.length) { f.handrail_height = hr[0] < 865 ? hr[0] : hr[hr.length - 1]; n('handrail_height', 'ifc', `Handrail height (${mine.find(r => r.kind === 'handrail').hkey})${hr.length > 1 ? `, the worst of ${hr.length}` : ''}`); }
      const gs = mine.filter(r => r.kind === 'guard');
      const gh = gs.filter(r => r.height != null).map(r => r.height);
      f.has_guard = gs.length > 0; n('has_guard', 'ifc', gs.length ? `${gs.length} guard${gs.length > 1 ? 's' : ''} grouped with the stair` : 'No guard grouped with the stair');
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

    for (const r of railings.filter(r => !r.used)) {
      if (r.kind === 'handrail') { warnings.push(`${name(r.e) || 'A handrail'} is not linked to a stair in the model, so it was not checked. Group it with its stair (IfcRelAggregates).`); continue; }
      const id = gid(r.e), f = {};
      f.has_guard = true; note(id, 'has_guard', 'ifc', 'A railing in the model');
      if (r.height != null) { f.guard_height = r.height; note(id, 'guard_height', 'ifc', r.hkey); }
      if (r.gap != null) { f.guard_gap = r.gap; note(id, 'guard_gap', 'obc', 'OpenBuildingCode.guard_gap'); }
      if (r.drop != null) { f.drop = r.drop; note(id, 'drop', 'obc', 'OpenBuildingCode.drop'); }
      if (r.above != null) { f.surface_above_ground = r.above; note(id, 'surface_above_ground', 'obc', 'OpenBuildingCode.surface_above_ground'); }
      f.exterior = r.ext === true; note(id, 'exterior', r.ext == null ? 'assumed' : 'ifc', r.ext == null ? 'Assumed indoors' : 'Pset_RailingCommon.IsExternal');
      f.within_home = !f.exterior && base.is_house; note(id, 'within_home', 'derived', f.within_home ? 'An indoor guard in a house is inside the home' : 'Outdoors, or not a house');
      const loc = locate(r.e);
      add('guard', r.e, name(r.e) || 'Guard', f, { _storey: loc.storey, _outline: outline(M, r.e), _parts: [r.id, ...desc(r.id)] });
    }

    // drawing data: storeys with room outlines, alarm points, window points
    const plan = storeys.filter(st => !NOT_FLOOR.test(st.name)).map(st => ({
      id: st.id, guid: st.guid, name: st.name, elev: st.elev,
      rooms: spaces.filter(s => s.storey === st.id && s.outline).map(s => ({ id: s.guid, label: s.label, bedroom: s.bedroom, hall: s.hall, pts: s.outline.pts.map(p => [mm(p[0]), mm(p[1])]) })),
      alarms: alarms.filter(a => a.storey === st.id).map(a => ({ id: a.guid, name: a.name, pt: [mm(a.pt[0]), mm(a.pt[1])] })),
      items: elements.filter(e => e._storey === st.id && e._outline).map(e => ({ id: e.id, kind: e.kind, label: e.label, pts: e._outline.pts.map(p => [mm(p[0]), mm(p[1])]) }))
    }));
    const parts = {}; for (const e of elements) if (e._parts) parts[e.id] = e._parts.filter(x => typeof x === 'number');
    const clean = elements.map(({ _storey, _outline, _rails, _space, _parts, ...e }) => e);
    for (const e of clean) for (const k of Object.keys(e.facts)) if (!(prov[e.id] || {})[k] && baseProv[k]) note(e.id, k, baseProv[k].from, baseProv[k].note);
    return {
      reader: { name: 'openbuildingcode IFC reader', version: VERSION }, schema: M.schema, unit_mm: S,
      counts: { entities: M.ents.size, storeys: storeys.length, spaces: spaces.length, stairs: stairs.length, railings: railings.length, alarms: alarms.length, windows: windows.length },
      building: { name: building ? name(building) : '', guid: building ? gid(building) : '' },
      elements: clean, provenance: prov, plan, parts, warnings, ms: Date.now() - t0
    };
  }

  return { VERSION, read, index, parseArgs };
});
