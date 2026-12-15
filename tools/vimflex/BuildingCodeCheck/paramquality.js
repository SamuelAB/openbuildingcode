/* Is each OpenBEP parameter in the model set up the way OpenBEP defines it, and filled with a value OpenBEP accepts?
   Works from the model's parameter descriptors (one per parameter definition, so two parameters with the same name but
   different GUIDs are two descriptors) and from data/openbep/reference.json (OpenBEP's shared-parameter file, manifest
   and validation rules, plus the parameters this project proposes).

   Setup problems, per descriptor:
     not-shared      a project or family parameter with an OpenBEP name: it will not schedule, tag or export as OpenBEP's
     wrong-guid      a shared parameter with an OpenBEP name but another GUID: from another shared-parameter file
     renamed         OpenBEP's GUID under another name
     near-miss       a name one or two letters away from an OpenBEP name (OB_Head_room, ob_headroom, OB_Headrom)
     wrong-type      a data type OpenBEP does not use for it (text where OpenBEP has a length, for example)
     instance-type   bound to instances where OpenBEP binds it to types, or the other way round
   Value problems, per element: empty, placeholder (TBD, N/A, Default...), not-allowed (outside OpenBEP's list),
   bad-pattern, out-of-range.

   Revit's data type names as VIM stores them are not yet checked against a Revit export, so wrong-type is reported
   as "check" until a model from Revit confirms the mapping. */
(function (root) {
  const FT = 304.8, FT2 = 0.09290304, FT3 = 0.028316846592;
  // OpenBEP data type -> what VIM's parameterType should look like, and Revit's storage type as a fallback
  const TYPE = {
    TEXT: { re: /^(text|string|multilinetext|url)$/i, storage: [3] },
    MULTILINETEXT: { re: /text/i, storage: [3] },
    URL: { re: /url|text/i, storage: [3] },
    LENGTH: { re: /length|distance/i, storage: [2] },
    AREA: { re: /area/i, storage: [2] },
    VOLUME: { re: /volume/i, storage: [2] },
    YESNO: { re: /yes|bool/i, storage: [1] },
    INTEGER: { re: /integer/i, storage: [1] },
    NUMBER: { re: /number|double|currency/i, storage: [2] }
  };
  const SHOWN = { 'not-shared': 'Not a shared parameter', 'wrong-guid': 'Shared, but not OpenBEP\'s GUID', renamed: 'OpenBEP\'s GUID under another name', 'near-miss': 'Name close to an OpenBEP name', 'wrong-type': 'Wrong data type', 'instance-type': 'Instance or type differs from OpenBEP', empty: 'Empty', placeholder: 'Placeholder value', 'not-allowed': 'Not one of OpenBEP\'s values', 'bad-pattern': 'Does not match OpenBEP\'s format', 'out-of-range': 'Outside OpenBEP\'s range' };
  const norm = s => String(s || '').toLowerCase().replace(/^ob[_ .-]/, '').replace(/[^a-z0-9]/g, '');
  const guidOf = g => String(g || '').toLowerCase().replace(/[{}]/g, '').trim();
  const yes = v => v === true || v === 1 || /^(true|1|yes)$/i.test(String(v));
  function lev(a, b, cap) {
    if (Math.abs(a.length - b.length) > cap) return cap + 1;
    let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      const cur = [i]; let best = i;
      for (let j = 1; j <= b.length; j++) { cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); best = Math.min(best, cur[j]); }
      if (best > cap) return cap + 1; prev = cur;
    }
    return prev[b.length];
  }
  // a raw VIM value (feet, square feet...) in the rule's unit, or undefined when the conversion is not known
  // fileMm: the VIM was made from IFC, whose values stay in the IFC file's unit (Revit writes mm), not in feet
  function inUnit(x, type, unit, fileMm) {
    if (type === 'LENGTH' && fileMm) return unit === 'mm' ? x : unit === 'm' ? x / 1000 : undefined;
    if (type === 'AREA' && fileMm) return unit === 'm²' ? x : undefined;
    if (type === 'LENGTH') return unit === 'mm' ? x * FT : unit === 'm' ? x * FT / 1000 : undefined;
    if (type === 'AREA') return unit === 'm²' ? x * FT2 : undefined;
    if (type === 'VOLUME') return unit === 'm³' ? x * FT3 : undefined;
    if (type === 'INTEGER' || (type === 'NUMBER' && !unit)) return x;
    return undefined;
  }

  // cols: the reader's columns (vim.js COLUMNS, with dGuid, dShared, dInst, dStorage when the host has them).
  // ref: reference.json's params. Returns { params: [...], summary }.
  function quality(cols, ref) {
    const c = k => cols[k] || [];
    const dName = c('dName'), dType = c('dType'), dGuid = c('dGuid'), dShared = c('dShared'), dInst = c('dInst'), dStorage = c('dStorage');
    const pEl = c('pEl'), pVal = c('pVal'), pDesc = c('pDesc');
    const byNorm = new Map(), byGuid = new Map(), names = Object.keys(ref);
    for (const n of names) { const r = ref[n]; if (/^OB_/.test(n)) byNorm.set(norm(n), n); if (r.guid) byGuid.set(r.guid, n); }
    const out = new Map();   // OpenBEP name -> { name, status, descriptors, problems: Map kind -> { kind, text, elements: Set, values: Map } }
    const entry = n => { let e = out.get(n); if (!e) out.set(n, e = { name: n, status: ref[n].status, builtin: !ref[n].shared, descriptors: [], problems: new Map() }); return e; };
    const add = (e, kind, text, el, val) => { let p = e.problems.get(kind); if (!p) e.problems.set(kind, p = { kind, title: SHOWN[kind], text, elements: new Set(), values: new Map() }); if (el !== undefined && el >= 0) p.elements.add(el); if (val !== undefined) p.values.set(val, (p.values.get(val) || 0) + 1); };

    // 1. what each descriptor is, against OpenBEP
    const target = [];   // descriptor index -> OpenBEP name whose values it holds (exact or renamed), else undefined
    // A file whose descriptors carry no GUID at all (an IFC conversion, for one) cannot say what is shared, and one
    // where every parameter has the same data type has lost the types: say so rather than flag every parameter.
    const okGuid = g => { g = guidOf(g); return !!g && !/^-/.test(g) && !/^0{8}-/.test(g); };
    const sharingKnown = dGuid.some(okGuid);
    // An IFC conversion leaves most data types blank, every storage type 0 and every parameter marked "type": a column
    // that is mostly blank or all one value says nothing, so its checks are skipped and the limit is reported.
    const typed = dType.filter(v => v !== undefined && v !== null && v !== '' && v !== -1).map(String);
    const types = new Set(typed);
    const typesKnown = types.size > 1 && typed.length * 2 >= dName.filter(Boolean).length;
    const fileMm = c('catName').some(v => /^Ifc/.test(v || ''));
    const distinct = a => new Set(a.filter(v => v !== undefined && v !== '').map(String)).size;
    const storageKnown = sharingKnown || distinct(dStorage) > 1;
    const instKnown = sharingKnown || distinct(dInst) > 1;
    const limits = [];
    if (!sharingKnown) limits.push('This file has no parameter GUIDs, so shared, not-shared and wrong-GUID cannot be checked.');
    if (!typesKnown) limits.push(types.size > 1 ? 'Most parameters in this file have no data type, so data types cannot be checked.' : 'Every parameter in this file has the same data type' + (types.size ? ' (' + [...types][0] + ')' : '') + ', so data types cannot be checked.');
    if (!instKnown && distinct(dInst) === 1 && dName.filter(Boolean).length > 1) limits.push('Every parameter in this file is marked the same way (instance or type), so instance-or-type cannot be checked.');
    for (let d = 0; d < dName.length; d++) {
      const nm = dName[d]; if (!nm) continue;
      const g = guidOf(dGuid[d]), hasGuid = okGuid(dGuid[d]);
      const shared = !sharingKnown ? undefined : dShared[d] === undefined || dShared[d] === '' ? hasGuid : yes(dShared[d]) && hasGuid;
      let n = ref[nm] ? nm : undefined, how = 'name';
      if (!n && hasGuid && byGuid.has(g)) { n = byGuid.get(g); how = 'guid'; }
      if (!n) {
        if (!/^ob[_ .-]/i.test(nm)) continue;   // only names meant to be OpenBEP's: Revit's own names are left alone
        const k = norm(nm); let m = byNorm.get(k);
        if (!m && k.length > 4) for (const [kk, v] of byNorm) if (lev(k, kk, 2) <= 2) { m = v; break; }
        if (m && m !== nm) add(entry(m), 'near-miss', `"${nm}" looks like ${m}: rename it to ${m} (OpenBEP shared parameter)`, undefined, nm);
        continue;
      }
      const r = ref[n], e = entry(n);
      e.descriptors.push(d); target[d] = n;
      if (how === 'guid') add(e, 'renamed', `OpenBEP's ${n} is named "${nm}" in this model`, undefined, nm);
      if (r.shared && sharingKnown) {
        if (shared === false) add(e, 'not-shared', `${n} is a project or family parameter. Load it from the OpenBEP shared-parameter file (GUID ${r.guid}).`, undefined, nm);
        else if (hasGuid && g !== r.guid) add(e, 'wrong-guid', `${n} has GUID ${g}; OpenBEP's is ${r.guid}. It came from another shared-parameter file.`, undefined, g);
      }
      const t = TYPE[r.type], vt = String(dType[d] || '');
      if (t && typesKnown && (vt ? !t.re.test(vt) : storageKnown && dStorage[d] !== undefined && dStorage[d] !== '' && !t.storage.includes(Number(dStorage[d]))))
        add(e, 'wrong-type', `${n} is ${vt || 'storage type ' + dStorage[d]} in this model; OpenBEP defines it as ${r.type}${r.unit ? ' (' + r.unit + ')' : ''}.`, undefined, vt || String(dStorage[d]));
      if (r.shared && r.instance && instKnown && dInst[d] !== undefined && dInst[d] !== '' && (yes(dInst[d]) ? 'instance' : 'type') !== r.instance)
        add(e, 'instance-type', `${n} is a ${yes(dInst[d]) ? 'instance' : 'type'} parameter here; OpenBEP binds it to ${r.instance === 'type' ? 'types' : 'instances'}.`);
    }

    // 2. values. A built-in Revit parameter means something else outside OpenBEP's categories (a floor's
    // "Height Offset From Level" of 0 is normal; OpenBEP only rules on the ceiling's), so values are
    // judged only on elements of a listed category, when the element's category is known.
    const catName = c('catName'), elCat = c('elCat');
    const IFC = { ifcslab: ['floors', 'roofs', 'structural foundations'], ifcroof: ['roofs'], ifccovering: ['ceilings'], ifcwall: ['walls'], ifcwallstandardcase: ['walls'],
      ifcdoor: ['doors'], ifcwindow: ['windows'], ifcspace: ['rooms', 'spaces', 'areas'], ifcstair: ['stairs'], ifcstairflight: ['stairs'], ifcrailing: ['railings'],
      ifcbeam: ['structural framing'], ifccolumn: ['structural columns', 'columns'], ifcfooting: ['structural foundations'], ifcramp: ['ramps'] };
    const catsOf = el => { const cn = String(catName[elCat[el]] || '').toLowerCase(); if (!cn) return null; return IFC[cn] || (/^ifc/.test(cn) ? null : [cn]); };
    const outside = (r, el) => { if (!r.categories || !r.categories.length || el === undefined || el < 0) return false; const cs = catsOf(el); if (!cs) return false;
      const want = r.categories.map(x => x.toLowerCase()); return !cs.some(x => want.includes(x)); };
    for (let i = 0; i < pEl.length; i++) {
      const n = target[pDesc[i]]; if (!n) continue;
      const r = ref[n], e = out.get(n), v = pVal[i] ?? '', k = v.indexOf('|');
      if (!r.shared && outside(r, pEl[i])) continue;
      const raw = (k >= 0 ? v.slice(0, k) : v).trim(), shown = (k >= 0 ? v.slice(k + 1) : v).trim(), el = pEl[i];
      if (raw === '' && shown === '') { add(e, 'empty', `${n} is empty`, el); continue; }
      const ph = (r.placeholders || []).find(p => p.toLowerCase() === shown.toLowerCase() || p.toLowerCase() === raw.toLowerCase());
      if (ph && !(ph === '0' && r.type === 'YESNO')) { add(e, 'placeholder', `${n} holds a placeholder`, el, shown || raw); continue; }
      // IFC writes a Yes/No parameter as an IfcBoolean, which readers give back as True/False (or .T./.F.): that is Yes/No, not a wrong value.
      const yn = x => r.type === 'YESNO' ? (/^(\.?t\.?|true)$/i.test(x) ? 'Yes' : /^(\.?f\.?|false)$/i.test(x) ? 'No' : x) : x;
      if (r.allowed && r.allowed.length && !r.allowed.some(a => String(a).toLowerCase() === yn(shown).toLowerCase() || String(a).toLowerCase() === yn(raw).toLowerCase()))
        add(e, 'not-allowed', `${n} must be one of: ${r.allowed.join(', ')}`, el, shown || raw);
      if (r.pattern) { let re; try { re = new RegExp(r.pattern); } catch (_) { re = null; } if (re && !re.test(shown) && !re.test(raw)) add(e, 'bad-pattern', `${n} must match ${r.pattern}`, el, shown || raw); }
      if (r.min != null || r.max != null) {
        const x = parseFloat(raw), y = isFinite(x) ? inUnit(x, r.type, r.unit, fileMm) : undefined;
        if (y !== undefined && ((r.min != null && y < r.min - 1e-9) || (r.max != null && y > r.max + 1e-9)))
          add(e, 'out-of-range', `${n} must be${r.min != null ? ' at least ' + r.min : ''}${r.min != null && r.max != null ? ' and' : ''}${r.max != null ? ' at most ' + r.max : ''}${r.unit ? ' ' + r.unit : ''}`, el, shown || raw);
      }
    }

    const params = [...out.values()].map(e => ({
      name: e.name, status: e.status, builtin: e.builtin, descriptors: e.descriptors.length,
      problems: [...e.problems.values()].map(p => ({ kind: p.kind, title: p.title, text: p.text, elements: [...p.elements], values: [...p.values].map(([value, count]) => ({ value, count })) }))
    })).sort((a, b) => b.problems.length - a.problems.length || a.name.localeCompare(b.name));
    const SETUP = new Set(['not-shared', 'wrong-guid', 'renamed', 'near-miss', 'wrong-type', 'instance-type']);
    const summary = { found: params.filter(p => p.descriptors).length, setup: 0, values: 0, by: {} };
    for (const p of params) for (const q of p.problems) { summary.by[q.kind] = (summary.by[q.kind] || 0) + 1; if (SETUP.has(q.kind)) summary.setup++; else summary.values++; }
    return { params, summary, limits, typesCalibrated: false };
  }

  const api = { quality, SHOWN, norm, lev };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.OBCQuality = api;
})(typeof window !== 'undefined' ? window : globalThis);
