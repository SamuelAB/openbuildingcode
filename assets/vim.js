/* VIM reader for the house checker (check.html).
   VIM is an open file format for building models (https://github.com/vimaec/vim-format, MIT licence), exported
   from Revit with the free VIM exporter. This reader turns a .vim file into the same design facts and report input
   as assets/ifc.js, using Revit's own parameters (Actual Riser Height, Actual Tread Depth, Railing Height...).
   It needs the vim-format library, loaded on demand from assets/vendor/vim-format.js (window.VimFormat).
   Values in a VIM file are Revit's internal units: feet for lengths, square feet for areas.
   Facts Revit has no parameter for can be added as shared parameters named after the facts in data/code/facts.json
   (for example stair_width, headroom, guard_gap, drop), in millimetres. */
(function (root) {
  const VERSION = '1.1.0';
  const FT = 304.8, FT2 = 0.09290304;
  const r1 = v => Math.round(v * 10) / 10;

  async function read(buffer, fileName, opts = {}) {
    const t0 = Date.now();
    const V = root.VimFormat || globalThis.VimFormat;
    if (!V) throw new Error('The VIM reader did not load.');
    const doc = await V.VimDocument.createFromBfast(new V.BFast({ buffer }));
    if (!doc || !doc.element) throw new Error('This is not a VIM file, or it holds no building data.');
    const all = async (t, col) => (doc[t] && doc[t]['getAll' + col]) ? (await doc[t]['getAll' + col]()) || [] : [];
    const [catName, elCat, elName, elId, elLevel, elRoom, elUid, lvEl, lvElev, roomEl, fiEl, fiType, ftEl, pEl, pVal, pDesc, dName, dType, sysEl, esSys, esEl] = await Promise.all([
      all('category', 'Name'), all('element', 'CategoryIndex'), all('element', 'Name'), all('element', 'Id'), all('element', 'LevelIndex'), all('element', 'RoomIndex'), all('element', 'UniqueId'),
      all('level', 'ElementIndex'), all('level', 'Elevation'), all('room', 'ElementIndex'),
      all('familyInstance', 'ElementIndex'), all('familyInstance', 'FamilyTypeIndex'), all('familyType', 'ElementIndex'),
      all('parameter', 'ElementIndex'), all('parameter', 'Value'), all('parameter', 'ParameterDescriptorIndex'), all('parameterDescriptor', 'Name'), all('parameterDescriptor', 'ParameterType'),
      all('system', 'ElementIndex'), all('elementInSystem', 'SystemIndex'), all('elementInSystem', 'ElementIndex')]);
    const n = elCat.length;
    const cat = i => catName[elCat[i]] || '';
    const name = i => elName[i] || '';
    const gid = i => 'vim-' + String(elId[i] ?? i);

    // parameters by element: name -> { raw, shown, type }
    const params = new Map();
    for (let i = 0; i < pEl.length; i++) {
      const e = pEl[i]; if (e < 0) continue;
      const v = pVal[i] ?? '', k = v.indexOf('|');
      let m = params.get(e); if (!m) params.set(e, m = {});
      m[dName[pDesc[i]]] = { raw: k >= 0 ? v.slice(0, k) : v, shown: k >= 0 ? v.slice(k + 1) : v, type: dType[pDesc[i]] || '' };
    }
    // project parameters: Revit keeps them on Project Information, which a VIM file lists as the document's own element.
    // "Start a project" (project.html) writes the OpenBEP ones there through its Revit script.
    const docEl = await all('bimDocument', 'ElementIndex');
    const projEls = [...new Set(docEl.filter(e => e >= 0))];
    const pj = (...names) => {
      for (const nm of names) for (const e of projEls) { const q = (params.get(e) || {})[nm]; if (q && String(q.raw).trim() !== '') return { ...q, name: nm }; }
      for (const nm of names) if (nm.startsWith('OB_')) for (const [, ps] of params) { const q = ps[nm]; if (q && String(q.raw).trim() !== '') return { ...q, name: nm }; }
    };
    const pjText = (...names) => { const q = pj(...names); const v = q && String(q.shown || q.raw).trim(); return v && !/^enter address here$/i.test(v) ? v : undefined; };
    const pjYes = q => /^(true|1|yes|oui)$/i.test(String(q.raw).trim());
    const pjNum = (q, unit) => { const x = parseFloat(q.raw); if (!isFinite(x)) return undefined; return /area/i.test(q.type) && unit === 'm2' ? r1(x * FT2) : /length|distance/i.test(q.type) && unit === 'm' ? r1(x * FT / 1000) : x; };
    const project = { address: pjText('Project Address', 'OB_SiteAddress'), municipality: pjText('OB_Municipality'), province: pjText('OB_ProvinceTerritory'), zone: pjText('OB_ZoneCode'), code: pjText('OB_ApplicableCode') };
    const typeEl = new Map(); for (let i = 0; i < fiEl.length; i++) if (fiType[i] >= 0) typeEl.set(fiEl[i], ftEl[fiType[i]]);
    const P = (e, nm) => (params.get(e) || {})[nm] || (typeEl.has(e) ? (params.get(typeEl.get(e)) || {})[nm] : undefined);
    const num = p => { if (!p) return undefined; const x = parseFloat(p.raw); return isFinite(x) ? x : undefined; };
    const len = (e, nm) => { const p = P(e, nm); const x = num(p); return x === undefined ? undefined : /length|distance/i.test(p.type) || !p.type ? r1(x * FT) : x; };
    const obc = (e, fact) => { for (const nm of [fact, 'OBC ' + fact, 'OpenBuildingCode.' + fact]) { const p = P(e, nm); if (p) { const x = parseFloat(p.raw); return /^(true|false)$/i.test(p.raw) ? /^true$/i.test(p.raw) : /yes|no/i.test(p.shown) && /bool/.test(p.type) ? p.raw === '1' : isFinite(x) ? x : p.raw; } } return undefined; };
    const typeName = e => typeEl.has(e) ? name(typeEl.get(e)) : '';

    const prov = {}; const note = (id, f, from, t) => { (prov[id] = prov[id] || {})[f] = { from, note: t }; };
    const warnings = [];
    const ov = opts.overrides || {};
    const base = {}, baseProv = {};
    const setBase = (k, v, from, t) => { if (ov[k] !== undefined && ov[k] !== null && ov[k] !== '') { base[k] = ov[k]; baseProv[k] = { from: 'user', note: 'You set this', was: v !== undefined ? { v, from, note: t } : null }; } else if (v !== undefined) { base[k] = v; baseProv[k] = { from, note: t }; } };
    const pMO = pj('OB_MajorOccupancy'), pG = pMO && (/\b([A-F][1-4]?)\b/.exec(String(pMO.raw).replace(/group|groupe/i, '').trim().toUpperCase()) || [])[1];
    if (pG) setBase('group', pG, 'obc', 'OpenBEP parameter OB_MajorOccupancy on the project'); else setBase('group', 'C', 'assumed', 'Assumed residential (Group C): this demo checks houses');
    setBase('occupancy', 'residential', 'assumed', 'Residential, from the major occupancy');
    const pDU = pj('OB_DwellingUnits'), nDU = pDU && parseInt(pDU.raw, 10);
    if (nDU > 0) setBase('dwelling_units', nDU, 'obc', 'OpenBEP parameter OB_DwellingUnits on the project'); else setBase('dwelling_units', 1, 'assumed', 'Assumed one home: this VIM file does not say how many');
    const pSS = pj('OB_SecondarySuite');
    if (pSS) setBase('secondary_suite', pjYes(pSS), 'obc', 'OpenBEP parameter OB_SecondarySuite on the project'); else setBase('secondary_suite', false, 'assumed', 'Assumed none');
    if (base.secondary_suite && base.dwelling_units !== 2) { base.dwelling_units = 2; baseProv.dwelling_units = { from: 'derived', note: 'A house with a secondary suite holds two homes' }; }
    base.is_house = base.dwelling_units === 1 || (base.dwelling_units === 2 && base.secondary_suite === true);
    baseProv.is_house = { from: 'derived', note: base.is_house ? (base.secondary_suite ? 'A house with a secondary suite' : 'One home') : base.dwelling_units + ' homes: not a single house' };
    if (ov.stairs_shared !== undefined && ov.stairs_shared !== null) { base.serves_one_home = !ov.stairs_shared; baseProv.serves_one_home = { from: 'user', note: 'You set this' }; }
    else setBase('serves_one_home', base.is_house && !base.secondary_suite, 'derived', base.is_house && !base.secondary_suite ? 'The building is one home' : 'The building holds more than one home');
    setBase('homes_served', base.is_house ? (base.secondary_suite ? 2 : 1) : base.dwelling_units, 'derived', 'Homes in the building');
    let spk; const pSp = pj('OB_Sprinklered'); if (pSp) spk = pjYes(pSp);
    else for (const [e, ps] of params) if (ps.sprinklered) { spk = /^(true|1|yes)$/i.test(String(ps.sprinklered.raw)); break; }
    if (spk !== undefined) setBase('sprinklered', spk, 'ifc', 'OpenBEP parameter OB_Sprinklered'); else setBase('sprinklered', false, 'assumed', 'Assumed not sprinklered');
    setBase('service_only', false, 'assumed', 'Assumed the stairs serve living space, not only service rooms');

    // levels that are storeys
    const ROOF = /roof|toit|t\.?\s?o\.?\s|top of|footing|parapet|ridge|plate/i;
    const levels = lvEl.map((e, li) => ({ li, e, name: name(e), elev: r1((lvElev[li] || 0) * FT), story: (P(e, 'Building Story') || {}).raw })).filter(l => l.e >= 0);
    const storeys = levels.filter(l => l.story !== '0' && !ROOF.test(l.name)).sort((a, b) => a.elev - b.elev);
    const above = storeys.filter(l => l.elev >= -300);
    const pSt = pj('OB_StoreysAboveGrade'), nSt = pSt && parseInt(pSt.raw, 10);
    if (nSt > 0) setBase('storeys', nSt, 'obc', 'OpenBEP parameter OB_StoreysAboveGrade on the project'); else setBase('storeys', above.length || undefined, 'derived', `Counted ${above.length} building storeys at or above ground level`);
    // building facts given as parameters on any element (models converted from IFC put them on the building)
    let bArea; for (const [e, ps] of params) if (ps.building_area || ps['OBC building_area']) { bArea = obc(e, 'building_area'); break; }
    const pBA = pj('OB_BuildingArea', 'OB_BuildingArea_m2'), nBA = pBA && pjNum(pBA, 'm2');
    if (nBA > 0) setBase('building_area', nBA, 'obc', 'OpenBEP parameter ' + pBA.name + ' on the project');
    else if (typeof bArea === 'number') setBase('building_area', bArea, 'obc', 'Parameter building_area'); else setBase('building_area', undefined);
    const levelOf = i => elLevel[i];

    // rooms
    const BED = /(bed ?room|bdrm|sleeping|chambre|\bbr ?\d|dormitor)/i, HALL = /(hall|corridor|couloir|passage|landing|palier)/i;
    const rooms = roomEl.map((e, ri) => ({ ri, e, label: name(e), level: elLevel[e] })).filter(r => r.e >= 0).map(r => ({ ...r, bedroom: BED.test(r.label), hall: !BED.test(r.label) && HALL.test(r.label) }));

    // smoke alarms
    const SMOKE = /smoke|fum[ée]e|d[ée]tecteur/i;
    const alarmCats = /fire alarm|security|electrical fixture|communication|generic|specialty|data device|nurse/i;
    const alarms = [];
    for (let i = 0; i < n; i++) if (alarmCats.test(cat(i)) && (SMOKE.test(name(i)) || SMOKE.test(typeName(i))) && typeEl.has(i)) alarms.push({ i, room: elRoom[i], level: levelOf(i), name: name(i) });
    const sysOf = new Map(); for (let k = 0; k < esEl.length; k++) { if (!sysOf.has(esEl[k])) sysOf.set(esEl[k], new Set()); sysOf.get(esEl[k]).add(esSys[k]); }

    const elements = [];
    const parts = {};
    const add = (kind, id, label, facts, pts) => { if (pts) parts[id] = pts.filter(x => x >= 0); prov[id] = { ...baseProv, ...(prov[id] || {}) }; elements.push({ id, kind, label, source: { kind: 'revit', file: fileName || 'model.vim' }, facts: { ...base, ...facts } }); };

    // home
    const hid = 'vim-home', hf = { home: true, alarm_count: alarms.length, off_grid: false };
    note(hid, 'alarm_count', 'ifc', `${alarms.length} smoke alarm${alarms.length === 1 ? '' : 's'} found (devices named smoke alarm or smoke detector)`);
    note(hid, 'off_grid', 'assumed', 'Assumed the building has electricity');
    const every = (f) => { const v = alarms.map(a => obc(a.i, f)); return v.length && v.every(x => x === true || x === 1) ? true : v.some(x => x === false || x === 0) ? false : undefined; };
    const L = alarms.length && alarms.every(a => /S531/i.test(String(obc(a.i, 'listed_standard') || (P(a.i, 'Description') || {}).shown || ''))) ? true : undefined;
    if (L !== undefined) { hf.alarms_listed = L; note(hid, 'alarms_listed', 'obc', 'Every alarm names CAN/ULC-S531'); }
    for (const [f, k] of [['alarms_hardwired', 'hardwired'], ['alarms_battery_backup', 'battery_backup'], ['alarms_on_ceiling', 'on_ceiling'], ['alarms_interconnected', 'interconnected']]) { const v = every(k); if (v !== undefined) { hf[f] = v; note(hid, f, 'obc', `Parameter ${k} on each alarm`); } }
    if (alarms.length >= 2 && hf.alarms_interconnected === undefined) {
      const sets = alarms.map(a => sysOf.get(a.i) || new Set()); const shared = [...sets[0]].filter(s => sets.every(x => x.has(s)));
      if (shared.length) { hf.alarms_interconnected = true; note(hid, 'alarms_interconnected', 'derived', 'All alarms belong to one system in the model'); }
    }
    add('home', hid, 'The whole house', hf);

    // storeys
    for (const st of storeys) {
      const rs = rooms.filter(r => r.level === st.li);
      if (rooms.length && !rs.length) continue;
      const id = gid(st.e), f = { storey: true };
      const here = alarms.filter(a => a.level === st.li || (a.room >= 0 && rooms.find(r => r.ri === a.room && r.level === st.li)));
      f.alarm_on_storey = here.length > 0; note(id, 'alarm_on_storey', 'ifc', here.length ? `${here.length} alarm(s) on this level` : 'No smoke alarm found on this level');
      if (rooms.length) {
        const beds = rs.filter(r => r.bedroom); f.storey_has_bedrooms = beds.length > 0;
        note(id, 'storey_has_bedrooms', 'derived', beds.length ? `Rooms named as bedrooms: ${beds.map(b => b.label).join(', ')}` : 'No room on this level is named as a bedroom');
        const halls = rs.filter(r => r.hall);
        if (beds.length && halls.length) { const inHall = here.filter(a => halls.some(h => h.ri === a.room)); f.alarm_between_bedrooms = inHall.length > 0; note(id, 'alarm_between_bedrooms', 'derived', inHall.length ? 'Alarm in the hallway' : `No alarm in the hallway (${halls.map(h => h.label).join(', ')})`); }
      }
      add('storey', id, st.name, f);
    }
    if (!rooms.length) warnings.push('The model has no rooms, so bedrooms and hallways could not be found. Place Revit rooms (with names such as Bedroom) before exporting.');

    // bedrooms
    const windows = []; for (let i = 0; i < n; i++) if (/^windows$/i.test(cat(i)) && typeEl.has(i)) windows.push(i);
    for (const b of rooms.filter(r => r.bedroom)) {
      const id = gid(b.e), f = { bedroom: true, drop: 0 };
      note(id, 'drop', 'assumed', 'A room floor has no drop beside it');
      const al = alarms.filter(a => a.room === b.ri); f.alarm_in_room = al.length > 0;
      note(id, 'alarm_in_room', 'derived', al.length ? `${al[0].name} is in this room` : 'No smoke alarm found in this room');
      const ws = windows.filter(w => elRoom[w] === b.ri);
      const w = ws.map(i => ({ i, area: obc(i, 'window_opening_area'), side: obc(i, 'window_opening_min_side'), well: obc(i, 'window_well_clearance') })).sort((a, c) => (c.area || 0) - (a.area || 0))[0];
      if (w) {
        if (w.area !== undefined) { f.window_opening_area = w.area; note(id, 'window_opening_area', 'obc', 'Parameter window_opening_area'); }
        if (w.side !== undefined) { f.window_opening_min_side = w.side; note(id, 'window_opening_min_side', 'obc', 'Parameter window_opening_min_side'); }
        if (w.well !== undefined) { f.window_well_clearance = w.well; f.window_in_well = true; note(id, 'window_in_well', 'derived', 'The window has a window well clearance'); }
      }
      const st = storeys.find(s => s.li === b.level);
      if (f.window_in_well === undefined && st && st.elev >= -300) { f.window_in_well = false; note(id, 'window_in_well', 'derived', 'A window on a storey at or above ground does not open into a well'); }
      if (!ws.length) warnings.push(`${b.label}: no window found in this room.`);
      add('bedroom', id, b.label, f, [b.e, ...ws, ...al.map(a => a.i)]);
    }

    // stairs, and the railings Revit hosts on them (listed right after the stair in the model)
    const stairIdx = [], rails = [];
    for (let i = 0; i < n; i++) {
      if (/^stairs$/i.test(cat(i)) && P(i, 'Actual Number of Risers')) stairIdx.push(i);
      else if (/^railings$/i.test(cat(i)) && typeEl.has(i)) {
        const nm = name(i) + ' ' + typeName(i);
        rails.push({ i, kind: /guard|balcon|balust|garde/i.test(nm) ? 'guard' : /hand|main courante/i.test(nm) ? 'handrail' : 'guard', h: obc(i, 'guard_height') ?? len(i, 'Railing Height') ?? len(i, 'Height'), gap: obc(i, 'guard_gap'), drop: obc(i, 'drop'), hosted: elLevel[i] < 0, used: false });
      }
    }
    // a stair and its flights can both carry riser counts (models converted from IFC): keep the flights
    const baseName = i => name(i).replace(/[\s,]+(flight|run|vol[ée]e)\b.*$/i, '').trim().toLowerCase();
    const isFlight = i => /\b(flight|run|vol[ée]e)\b/i.test(name(i));
    const skipStair = new Set(stairIdx.filter(i => !isFlight(i) && stairIdx.some(j => j !== i && isFlight(j) && baseName(j) === baseName(i))));
    for (let s = 0; s < stairIdx.length; s++) {
      const i = stairIdx[s], next = stairIdx[s + 1] ?? n, id = gid(i), f = { stair: true };
      if (skipStair.has(i)) continue;
      const nt = (k, from, t) => note(id, k, from, t);
      const set = (k, v, from, t) => { if (v !== undefined && v !== null && !Number.isNaN(v)) { f[k] = v; nt(k, from, t); } };
      set('risers', obc(i, 'risers') ?? num(P(i, 'Actual Number of Risers')), 'ifc', 'Revit: Actual Number of Risers');
      set('rise', obc(i, 'rise') ?? len(i, 'Actual Riser Height'), 'ifc', 'Revit: Actual Riser Height');
      set('run', obc(i, 'run') ?? len(i, 'Actual Tread Depth'), 'ifc', 'Revit: Actual Tread Depth (the run)');
      set('stair_width', obc(i, 'stair_width') ?? len(i, 'Actual Run Width') ?? len(i, 'Width'), 'ifc', 'Revit: stair width');
      set('headroom', obc(i, 'headroom'), 'obc', 'Parameter headroom');
      if (f.risers && f.rise) set('flight_height', Math.round(f.risers * f.rise), 'derived', `${f.risers} risers × ${f.rise} mm (whole stair: Revit gives the total, not each flight)`);
      const nos = len(i, 'Nosing Length') ?? len(i, 'NosingLength');
      if (f.run !== undefined) set('tread_depth', obc(i, 'tread_depth') ?? (nos !== undefined ? r1(f.run + nos) : undefined), 'derived', `Run + nosing (${nos} mm, Revit: Nosing Length)`);
      for (const k of ['rise_diff_adjacent', 'rise_diff_flight', 'run_diff_adjacent', 'run_diff_flight']) { const o = obc(i, k); if (o !== undefined) set(k, o, 'obc', 'Parameter ' + k); else if (f.rise !== undefined) set(k, 0, 'derived', 'Revit computes one riser height and one tread depth for the whole stair, so every step is the same'); }
      const tn = name(i) + ' ' + typeName(i) + ' ' + ((P(i, 'Function') || {}).shown || '');
      f.exterior = /exterior|ext[ée]rieur/i.test(tn); nt('exterior', 'ifc', f.exterior ? 'Revit type or function says exterior' : 'Assumed indoors: the type does not say exterior');
      f.within_home = !f.exterior && base.is_house; nt('within_home', 'derived', f.within_home ? 'An indoor stair in a house is inside the home' : 'Outdoors, or not a house');
      f.exit_stair = false; nt('exit_stair', 'assumed', 'Assumed not a required exit stair');
      f.stair_class = base.serves_one_home ? 'private' : 'public'; nt('stair_class', 'derived', f.stair_class === 'private' ? 'Private: it serves one home' : 'Public');
      f.tapered_treads = /spiral|winder|curv|tournant|h[ée]lico/i.test(tn); nt('tapered_treads', f.tapered_treads ? 'ifc' : 'assumed', f.tapered_treads ? 'The stair type names a spiral, curve or winder' : 'Assumed straight: the stair type names no spiral, curve or winder');
      // railings Revit hosts on the stair come right after it; otherwise match railings that name the stair
      const bn = baseName(i);
      const mine = rails.filter(r => !r.used && ((r.hosted && r.i > i && r.i < next) || (bn.length > 3 && name(r.i).toLowerCase().includes(bn))));
      mine.forEach(r => { r.used = true; });
      const hr = mine.filter(r => r.kind === 'handrail' && r.h != null).map(r => r.h).sort((a, b) => a - b);
      if (hr.length) set('handrail_height', hr[0] < 865 ? hr[0] : hr[hr.length - 1], 'derived', 'Revit: Railing Height of the handrail hosted on this stair (matched by its place in the model)');
      const gs = mine.filter(r => r.kind === 'guard');
      const gh = gs.filter(r => r.h != null).map(r => r.h);
      set('has_guard', gs.length > 0, 'derived', gs.length ? 'A guard is hosted on this stair' : 'No guard hosted on this stair');
      if (gh.length) set('guard_height', Math.min(...gh), 'derived', 'Revit: Railing Height of the lowest guard hosted on this stair');
      const gg = gs.map(r => r.gap).filter(v => v != null); if (gg.length) set('guard_gap', Math.max(...gg), 'obc', 'Parameter guard_gap');
      const dr = [obc(i, 'drop'), ...gs.map(r => r.drop)].filter(v => v != null);
      if (dr.length) set('drop', Math.max(...dr), 'obc', 'Parameter drop');
      else if (gs.length && f.flight_height) set('drop', f.flight_height, 'derived', 'The stair has a guard, so its open side is taken to drop the full height of the stair');
      const sub = []; for (let k = i + 1; k < next; k++) if (/stair|railing|landing|support|run/i.test(cat(k))) sub.push(k);
      add('stair', id, name(i) || 'Stair', f, [i, ...sub]);
    }
    for (const r of rails.filter(r => !r.used && r.kind === 'guard')) {
      const id = gid(r.i), f = {};
      f.has_guard = true; note(id, 'has_guard', 'ifc', 'A railing in the model');
      if (r.h != null) { f.guard_height = r.h; note(id, 'guard_height', 'ifc', 'Revit: Railing Height'); }
      if (r.gap != null) { f.guard_gap = r.gap; note(id, 'guard_gap', 'obc', 'Parameter guard_gap'); }
      if (r.drop != null) { f.drop = r.drop; note(id, 'drop', 'obc', 'Parameter drop'); }
      f.exterior = /exterior|balcon|deck|porch/i.test(name(r.i) + typeName(r.i)); note(id, 'exterior', 'derived', f.exterior ? 'Named as a balcony, deck or exterior railing' : 'Assumed indoors');
      f.within_home = !f.exterior && base.is_house; note(id, 'within_home', 'derived', 'Indoors in a house');
      add('guard', id, name(r.i) || 'Guard', f, [r.i]);
    }
    const loose = rails.filter(r => !r.used && r.kind === 'handrail').length;
    if (loose) warnings.push(`${loose} handrail${loose > 1 ? 's are' : ' is'} not hosted on a stair, so ${loose > 1 ? 'they were' : 'it was'} not checked.`);

    for (const e of elements) for (const k of Object.keys(e.facts)) if (!(prov[e.id] || {})[k] && baseProv[k]) note(e.id, k, baseProv[k].from, baseProv[k].note);
    return {
      reader: { name: 'openbuildingcode VIM reader', version: VERSION }, schema: 'VIM',
      counts: { entities: n, storeys: storeys.length, spaces: rooms.length, stairs: stairIdx.length, railings: rails.length, alarms: alarms.length, windows: windows.length },
      building: { name: '', guid: '' }, project, elements, provenance: prov, plan: [], parts, warnings, ms: Date.now() - t0
    };
  }
  const api = { VERSION, read };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.OBCVim = api;
})(typeof self !== 'undefined' ? self : this);
