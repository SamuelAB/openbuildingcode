/* VIM reader for the house checker (check.html).
   VIM is an open file format for building models (https://github.com/vimaec/vim-format, MIT licence), exported
   from Revit with the free VIM exporter. This reader turns a .vim file into the same design facts and report input
   as assets/ifc.js, using Revit's own parameters (Actual Riser Height, Actual Tread Depth, Railing Height...).
   It needs the vim-format library, loaded on demand from assets/vendor/vim-format.js (window.VimFormat).
   Values in a VIM file are Revit's internal units: feet for lengths, square feet for areas.
   Facts Revit has no parameter for come from OpenBEP shared parameters (OB_Stair_Headroom, OB_Window_OpeningClearArea,
   OB_Window_OpeningClearDimensionMin, OB_Guard_InfillOpeningMax, OB_SmokeAlarm_Interconnected, OB_Room_Use, OB_Room_Sleeping...). Older models can
   still use parameters named after the facts in data/code/facts.json (stair_width, headroom, guard_gap, drop), in mm. */
(function (root) {
  const VERSION = '1.0.0';
  const FT = 304.8, FT2 = 0.09290304;
  // Zoning: OpenBEP project parameter -> fact the zoning rules read (data/code/zoning.json lists the same pairs, and
  // tools/test_zoning.js checks that they match). kind: text, number, m (a length in metres), m2 (an area).
  const ZONING_PARAMS = [['zone_code', 'OB_Zoning_Zone', 'text'], ['zone_uses', 'OB_Zoning_Uses', 'text'],
    ['zone_dwellings_min', 'OB_Zoning_DwellingUnitsMin', 'number'], ['zone_dwellings_max', 'OB_Zoning_DwellingUnitsMax', 'number'],
    ['zone_storeys_min', 'OB_Zoning_StoreysMin', 'number'], ['zone_storeys_max', 'OB_Zoning_StoreysMax', 'number'],
    ['zone_height_max', 'OB_Zoning_HeightMax', 'm'], ['zone_coverage_min', 'OB_Zoning_LotCoverageMin', 'number'], ['zone_coverage_max', 'OB_Zoning_LotCoverageMax', 'number'],
    ['zone_setback_front_min', 'OB_Zoning_SetbackFront', 'm'], ['zone_setback_side_min', 'OB_Zoning_SetbackSide', 'm'], ['zone_setback_rear_min', 'OB_Zoning_SetbackRear', 'm'],
    ['building_height', 'OB_Building_Height', 'm'], ['lot_area', 'OB_Site_Area', 'm2']];
  const r1 = v => Math.round(v * 10) / 10;

  // The columns the reader needs, by name. read() takes them from a .vim file with vim-format; a host that already
  // has the model open (the VIM Flex workflow, which queries it in SQL) can pass the same columns to build().
  const COLUMNS = [['catName', 'category', 'Name'], ['elCat', 'element', 'CategoryIndex'], ['elName', 'element', 'Name'], ['elId', 'element', 'Id'], ['elLevel', 'element', 'LevelIndex'], ['elRoom', 'element', 'RoomIndex'], ['elUid', 'element', 'UniqueId'],
    ['lvEl', 'level', 'ElementIndex'], ['lvElev', 'level', 'Elevation'], ['roomEl', 'room', 'ElementIndex'],
    ['fiEl', 'familyInstance', 'ElementIndex'], ['fiType', 'familyInstance', 'FamilyTypeIndex'], ['fiFrom', 'familyInstance', 'FromRoomIndex'], ['fiTo', 'familyInstance', 'ToRoomIndex'], ['ftEl', 'familyType', 'ElementIndex'],
    ['pEl', 'parameter', 'ElementIndex'], ['pVal', 'parameter', 'Value'], ['pDesc', 'parameter', 'ParameterDescriptorIndex'], ['dName', 'parameterDescriptor', 'Name'], ['dType', 'parameterDescriptor', 'ParameterType'],
    ['dGuid', 'parameterDescriptor', 'Guid'], ['dShared', 'parameterDescriptor', 'IsShared'], ['dInst', 'parameterDescriptor', 'IsInstance'], ['dStorage', 'parameterDescriptor', 'StorageType'],
    ['sysEl', 'system', 'ElementIndex'], ['esSys', 'elementInSystem', 'SystemIndex'], ['esEl', 'elementInSystem', 'ElementIndex']];

  async function read(buffer, fileName, opts = {}) {
    const t0 = Date.now();
    const V = root.VimFormat || globalThis.VimFormat;
    if (!V) throw new Error('The VIM reader did not load.');
    const doc = await V.VimDocument.createFromBfast(new V.BFast({ buffer }));
    if (!doc || !doc.element) throw new Error('This is not a VIM file, or it holds no building data.');
    const all = async (t, col) => (doc[t] && doc[t]['getAll' + col]) ? (await doc[t]['getAll' + col]()) || [] : [];
    const vals = await Promise.all(COLUMNS.map(([, t, c]) => all(t, c)));
    const out = build(Object.fromEntries(COLUMNS.map(([k], i) => [k, vals[i]])), fileName, opts);
    out.ms = Date.now() - t0;
    return out;
  }

  // cols: one array per entry of COLUMNS, indexed as in the VIM tables (element index, level index...). Missing columns count as empty.
  function build(cols, fileName, opts = {}) {
    const t0 = Date.now();
    const { catName, elCat, elName, elId, elLevel, elRoom, elUid, lvEl, lvElev, roomEl, fiEl, fiType, fiFrom, fiTo, ftEl, pEl, pVal, pDesc, dName, dType, sysEl, esSys, esEl } = Object.fromEntries(COLUMNS.map(([k]) => [k, cols[k] || []]));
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
    const typeEl = new Map(); for (let i = 0; i < fiEl.length; i++) if (fiType[i] >= 0) typeEl.set(fiEl[i], ftEl[fiType[i]]);
    // a window or door's From/To room (Revit fills these on family instances even where the element's own RoomIndex is empty)
    const sideRooms = new Map(); for (let i = 0; i < fiEl.length; i++) { const r = [fiFrom[i], fiTo[i]].filter(x => x !== null && x !== undefined && x >= 0); if (r.length) sideRooms.set(fiEl[i], r); }
    const inRoom = (e, ri) => elRoom[e] === ri || (sideRooms.get(e) || []).includes(ri);
    const P0 = (e, nm) => (params.get(e) || {})[nm] || (typeEl.has(e) ? (params.get(typeEl.get(e)) || {})[nm] : undefined);
    // OpenBEP names put the subject first since Builder v0.85 (OB_Room_Use, was OB_Room_Use). A model made before still
    // carries the old names: they are read too, and the report says which to rename. The table (LEGACY) is at the end of this file.
    const oldNames = new Map();
    const P = (e, nm) => { const p = P0(e, nm); if (p || !LEGACY[nm]) return p; for (const o of LEGACY[nm]) { const q = P0(e, o); if (q) { oldNames.set(o, nm); return q; } } };
    // IFC-sourced VIMs name categories by IFC class (IfcWindow); Revit's IFC export keeps the Revit category as a "Category" parameter.
    const rcat = i => { const c = cat(i); if (!/^Ifc/.test(c)) return c; const p = P(i, 'Category'); return p && p.raw ? String(p.shown || p.raw) : c; };
    const num = p => { if (!p) return undefined; const x = parseFloat(p.raw); return isFinite(x) ? x : undefined; };
    // A VIM made from IFC (ifc2vim) keeps IFC property values as they were written, untyped and in the IFC file's
    // length unit (Revit's IFC export writes mm), so an untyped length there is not in feet.
    const fromIfc = catName.some(c => /^Ifc/.test(c || ''));
    const len = (e, nm) => { const p = P(e, nm); const x = num(p); return x === undefined ? undefined : /length|distance/i.test(p.type) ? r1(x * FT) : !p.type ? (fromIfc ? r1(x) : r1(x * FT)) : x; };
    // OpenBEP names come first; the older fact-named parameters still work. A Revit Length or Area parameter is stored in
    // feet or square feet, so it is converted; a number parameter is taken as already in mm or m2.
    const OB = { headroom: 'OB_Stair_Headroom', window_opening_area: 'OB_Window_OpeningClearArea', window_opening_min_side: 'OB_Window_OpeningClearDimensionMin', guard_gap: 'OB_Guard_InfillOpeningMax', interconnected: 'OB_SmokeAlarm_Interconnected' };
    // A value that does not fit the fact (text in a length, "Maybe" in a yes/no) is dropped and reported, so the rule
    // says "missing information" instead of comparing a string with a number.
    const BOOL = new Set(['hardwired', 'battery_backup', 'on_ceiling', 'interconnected']), TEXT = new Set(['listed_standard']);
    const bad = new Map();
    const obc = (e, fact) => {
      for (const nm of [OB[fact], fact, 'OBC ' + fact, 'OpenBuildingCode.' + fact]) {
        if (!nm) continue; const p = P(e, nm); if (!p || p.raw === '') continue;
        if (TEXT.has(fact)) return p.raw;
        const x = parseFloat(p.raw), raw = String(p.raw).trim();
        if (BOOL.has(fact)) {
          if (/^(true|yes|oui|1)$/i.test(raw)) return true;
          if (/^(false|no|non|0)$/i.test(raw)) return false;
        } else if (isFinite(x) && /^-?[\d.]+(e-?\d+)?$/i.test(raw)) {
          if (/area/i.test(p.type)) return Math.round(x * FT2 * 1000) / 1000;
          if (/length|distance/i.test(p.type)) return r1(x * FT);
          return x;
        }
        const k = nm + ' = "' + (p.shown || p.raw) + '"'; bad.set(k, (bad.get(k) || 0) + 1);
        return undefined;
      }
      return undefined;
    };
    const via = fact => OB[fact] ? `Parameter ${OB[fact]} (or the older ${fact})` : 'Parameter ' + fact;
    const typeName = e => typeEl.has(e) ? name(typeEl.get(e)) : '';

    const prov = {}; const note = (id, f, from, t) => { (prov[id] = prov[id] || {})[f] = { from, note: t }; };
    const warnings = [];
    const ov = opts.overrides || {};
    const base = {}, baseProv = {};
    const setBase = (k, v, from, t) => { if (ov[k] !== undefined && ov[k] !== null && ov[k] !== '') { base[k] = ov[k]; baseProv[k] = { from: 'user', note: 'You set this', was: v !== undefined ? { v, from, note: t } : null }; } else if (v !== undefined) { base[k] = v; baseProv[k] = { from, note: t }; } };
    // OpenBEP project parameters (OB_...), as in assets/ifc.js: on Project Information first, else on any element
    const projFirst = [...params.keys()].sort((a, b) => (/project information|informations sur le projet/i.test(cat(b)) ? 1 : 0) - (/project information|informations sur le projet/i.test(cat(a)) ? 1 : 0));
    const pp1 = nm => { for (const e of projFirst) { const p = params.get(e)[nm]; if (p && p.raw !== '') return { v: /bool|yes/i.test(p.type) && /^[01]$/.test(p.raw) ? p.raw === '1' : p.raw, key: nm, e }; } };
    const ALIAS = { OB_SiteAddress: ['Project Address', 'OB_SiteAddress', 'OB_ProjectAddress'] };
    const pp = nm => { for (const k of ALIAS[nm] || [nm]) { const r = pp1(k); if (r) return r; } for (const o of LEGACY[nm] || []) { const r = pp1(o); if (r) { oldNames.set(o, nm); return r; } } };
    const yes = v => v === true || v === 1 || /^(true|yes|oui|1)$/i.test(String(v).trim());
    const where = r => r.key + (/project information/i.test(cat(r.e)) ? ' on the project' : ' in the model');
    const ppMO = pp('OB_Code_MajorOccupancy');
    const ppG = ppMO && (/\b([A-F][1-4]?)\b/.exec(String(ppMO.v).replace(/group|groupe/i, '').trim().toUpperCase()) || /resid/i.test(ppMO.v) && [0, 'C'] || [])[1];
    if (ppG) setBase('group', ppG, 'obc', where(ppMO)); else setBase('group', 'C', 'assumed', 'Assumed residential (Group C): this demo checks houses');
    setBase('occupancy', base.group === 'C' ? 'residential' : ['F1', 'F2', 'F3'].includes(base.group) ? 'industrial' : 'other', ppG ? 'derived' : 'assumed', 'From the major occupancy group');
    const ppDU = pp('OB_Building_DwellingUnits');
    if (ppDU && Number(ppDU.v) > 0) setBase('dwelling_units', Number(ppDU.v), 'obc', where(ppDU)); else setBase('dwelling_units', 1, 'assumed', 'Assumed one home: a VIM file does not say how many');
    const ppSS = pp('OB_Building_SecondarySuite');
    if (ppSS) setBase('secondary_suite', yes(ppSS.v), 'obc', where(ppSS)); else setBase('secondary_suite', false, 'assumed', 'Assumed none');
    if (base.secondary_suite && base.dwelling_units !== 2) { base.dwelling_units = 2; baseProv.dwelling_units = { from: 'derived', note: 'A house with a secondary suite holds two homes' }; }
    base.is_house = base.dwelling_units === 1 || (base.dwelling_units === 2 && base.secondary_suite === true);
    baseProv.is_house = { from: 'derived', note: base.is_house ? (base.secondary_suite ? 'A house with a secondary suite' : 'One home') : base.dwelling_units + ' homes: not a single house' };
    if (ov.stairs_shared !== undefined && ov.stairs_shared !== null) { base.serves_one_home = !ov.stairs_shared; baseProv.serves_one_home = { from: 'user', note: 'You set this' }; }
    else setBase('serves_one_home', base.is_house && !base.secondary_suite, 'derived', base.is_house && !base.secondary_suite ? 'The building is one home' : 'The building holds more than one home');
    setBase('homes_served', base.is_house ? (base.secondary_suite ? 2 : 1) : base.dwelling_units, 'derived', 'Homes in the building');
    let spk; for (const [e, ps] of params) if (ps.OB_Code_Sprinklered || ps.sprinklered) { const p = ps.OB_Code_Sprinklered || ps.sprinklered; spk = /^(true|1|yes)$/i.test(String(p.raw)); break; }
    if (spk !== undefined) setBase('sprinklered', spk, 'ifc', 'OpenBEP parameter OB_Code_Sprinklered'); else setBase('sprinklered', false, 'assumed', 'Assumed not sprinklered');
    setBase('service_only', false, 'assumed', 'Assumed the stairs serve living space, not only service rooms');

    // levels that are storeys
    const ROOF = /roof|toit|t\.?\s?o\.?\s|top of|footing|parapet|ridge|plate/i;
    const levels = lvEl.map((e, li) => ({ li, e, name: name(e), elev: r1((lvElev[li] || 0) * FT), story: (P(e, 'Building Story') || {}).raw })).filter(l => l.e >= 0);
    const storeys = levels.filter(l => l.story !== '0' && !ROOF.test(l.name)).sort((a, b) => a.elev - b.elev);
    const above = storeys.filter(l => l.elev >= -300);
    const ppST = pp('OB_Building_StoreysAboveGrade');
    if (ppST && Number(ppST.v) > 0) setBase('storeys', Number(ppST.v), 'obc', where(ppST));
    else setBase('storeys', above.length || undefined, 'derived', `Counted ${above.length} building storeys at or above ground level`);
    // building facts given as parameters on any element (models converted from IFC put them on the building)
    let bArea; for (const [e, ps] of params) if (ps.building_area || ps['OBC building_area']) { bArea = obc(e, 'building_area'); break; }
    const ppBA = pp('OB_Building_Area');
    // Revit stores an Area parameter in square feet, whatever the project shows
    const ppBAType = ppBA && ((params.get(ppBA.e) || {})[ppBA.key] || {}).type;
    if (ppBA && Number(ppBA.v) > 0) setBase('building_area', /area/i.test(ppBAType || '') ? Math.round(Number(ppBA.v) * FT2 * 10) / 10 : Number(ppBA.v), 'obc', where(ppBA));
    else if (typeof bArea === 'number') setBase('building_area', bArea, 'obc', 'Parameter building_area'); else setBase('building_area', undefined);
    const levelOf = i => elLevel[i];

    // rooms
    const BED = /(bed ?room|bdrm|sleeping|chambre|\bbr ?\d|dormitor)/i, HALL = /(hall|corridor|couloir|passage|landing|palier)/i;
    // OpenBEP first: OB_Room_Sleeping (yes/no) and OB_Room_Use (Bedroom, Hallway, ...). The room name is only a fallback.
    const roomKind = e => {
      const sp = P(e, 'OB_Room_Sleeping'), up = P(e, 'OB_Room_Use'), use = up && up.raw !== '' ? String(up.shown || up.raw) : '';
      const sleep = sp && sp.raw !== '' ? /^(1|true|yes|oui)$/i.test(String(sp.raw).trim()) : undefined, lbl = name(e);
      if (sleep !== undefined || use) return { bedroom: sleep ?? /^bedroom$/i.test(use), hall: !sleep && /(hallway|corridor|couloir)/i.test(use), how: 'OpenBEP' };
      return { bedroom: BED.test(lbl), hall: !BED.test(lbl) && HALL.test(lbl), how: 'name' };
    };
    const rooms = roomEl.map((e, ri) => ({ ri, e, label: (/^IfcSpace$/.test(cat(e)) && P(e, 'Name') && P(e, 'Name').raw) ? String(P(e, 'Name').raw) : name(e), level: elLevel[e] })).filter(r => r.e >= 0).map(r => ({ ...r, ...roomKind(r.e) }));
    const byName = rooms.filter(r => r.how === 'name').length;
    if (byName) warnings.push(`${byName} of ${rooms.length} rooms have no OB_Room_Use or OB_Room_Sleeping, so bedrooms and hallways in them were guessed from the room name.`);

    // smoke alarms
    const SMOKE = /smoke|fum[ée]e|d[ée]tecteur/i;
    const alarmCats = /fire alarm|security|electrical fixture|communication|generic|specialty|data device|nurse/i;
    const alarms = [];
    for (let i = 0; i < n; i++) if (alarmCats.test(rcat(i)) && (SMOKE.test(name(i)) || SMOKE.test(typeName(i))) && typeEl.has(i)) alarms.push({ i, room: elRoom[i], level: levelOf(i), name: name(i) });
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
    for (const [f, k] of [['alarms_hardwired', 'hardwired'], ['alarms_battery_backup', 'battery_backup'], ['alarms_on_ceiling', 'on_ceiling'], ['alarms_interconnected', 'interconnected']]) { const v = every(k); if (v !== undefined) { hf[f] = v; note(hid, f, 'obc', `${via(k)} on each alarm`); } }
    if (alarms.length >= 2 && hf.alarms_interconnected === undefined) {
      const sets = alarms.map(a => sysOf.get(a.i) || new Set()); const shared = [...sets[0]].filter(s => sets.every(x => x.has(s)));
      if (shared.length) { hf.alarms_interconnected = true; note(hid, 'alarms_interconnected', 'derived', 'All alarms belong to one system in the model'); }
    }
    // zoning: the zone's limits, and the building's height and lot, from OpenBEP project parameters
    for (const [fact, nm, kind] of ZONING_PARAMS) {
      const r = pp(nm); if (!r) continue;
      const t = (P(r.e, nm) || {}).type || '';
      let v = r.v;
      if (kind === 'text') v = String(v).trim();
      else {
        const x = parseFloat(v);
        if (!isFinite(x)) { const k = nm + ' = "' + v + '"'; bad.set(k, (bad.get(k) || 0) + 1); continue; }
        // Revit stores lengths in feet and areas in square feet; an untyped length from an IFC file is in mm when large
        v = kind === 'm' ? (/length|distance/i.test(t) ? x * FT / 1000 : !t && fromIfc && x > 300 ? x / 1000 : x) : kind === 'm2' && /area/i.test(t) ? x * FT2 : x;
        v = Math.round(v * 1000) / 1000;
      }
      hf[fact] = v; note(hid, fact, 'obc', where(r));
    }
    if (hf.building_height === undefined) {
      const roofs = levels.filter(l => /roof|toit/i.test(l.name)), first = above[0];
      if (roofs.length && first) { const top = Math.max(...roofs.map(l => l.elev)); hf.building_height = Math.round(top - first.elev) / 1000; note(hid, 'building_height', 'derived', `From the ${first.name} level to the highest roof level (${roofs.find(l => l.elev === top).name}); the by-law may measure from the ground`); }
    }
    if (hf.lot_area > 0 && base.building_area > 0) { hf.lot_coverage = Math.round(base.building_area / hf.lot_area * 1000) / 10; note(hid, 'lot_coverage', 'derived', `Building area ${base.building_area} m² on a lot of ${hf.lot_area} m²`); }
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
        note(id, 'storey_has_bedrooms', 'derived', beds.length ? `Bedrooms (${beds.some(b => b.how === 'name') ? 'some guessed from the name' : 'OB_Room_Sleeping / OB_Room_Use'}): ${beds.map(b => b.label).join(', ')}` : 'No room on this level is a bedroom');
        // a corridor shared by several homes is not the hallway that serves a home's bedrooms
        const raw = (r, nm) => { const p = P(r.e, nm); return p && p.raw !== '' ? String(p.shown || p.raw) : ''; };
        const suites = !base.is_house && rooms.some(r => raw(r, 'OB_Room_Suite'));
        const isShared = r => !base.is_house && (/public corridor|corridor commun/i.test(raw(r, 'OB_Room_Use')) || (suites && !raw(r, 'OB_Room_Suite')));
        const halls = rs.filter(r => r.hall && !isShared(r));
        if (beds.length && halls.length) { const inHall = here.filter(a => halls.some(h => h.ri === a.room)); f.alarm_between_bedrooms = inHall.length > 0; note(id, 'alarm_between_bedrooms', 'derived', inHall.length ? 'Alarm in the hallway' : `No alarm in the hallway (${halls.map(h => h.label).join(', ')})`); }
      }
      add('storey', id, st.name, f);
    }
    if (!rooms.length) warnings.push('The model has no rooms, so bedrooms and hallways could not be found. Place Revit rooms (with names such as Bedroom) before exporting.');

    // bedrooms
    const windows = []; for (let i = 0; i < n; i++) if (/^windows$/i.test(rcat(i)) && typeEl.has(i)) windows.push(i);
    for (const b of rooms.filter(r => r.bedroom)) {
      const id = gid(b.e), f = { bedroom: true, drop: 0 };
      note(id, 'drop', 'assumed', 'A room floor has no drop beside it');
      const al = alarms.filter(a => a.room === b.ri); f.alarm_in_room = al.length > 0;
      note(id, 'alarm_in_room', 'derived', al.length ? `${al[0].name} is in this room` : 'No smoke alarm found in this room');
      const ws = windows.filter(w => inRoom(w, b.ri));
      const w = ws.map(i => ({ i, area: obc(i, 'window_opening_area'), side: obc(i, 'window_opening_min_side'), well: obc(i, 'window_well_clearance') })).sort((a, c) => (c.area || 0) - (a.area || 0))[0];
      if (w) {
        if (w.area !== undefined) { f.window_opening_area = w.area; note(id, 'window_opening_area', 'obc', via('window_opening_area')); }
        if (w.side !== undefined) { f.window_opening_min_side = w.side; note(id, 'window_opening_min_side', 'obc', via('window_opening_min_side')); }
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
      if (/^stairs$/i.test(rcat(i)) && P(i, 'Actual Number of Risers')) stairIdx.push(i);
      else if (/^railings$/i.test(rcat(i)) && typeEl.has(i)) {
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
      set('headroom', obc(i, 'headroom'), 'obc', via('headroom'));
      if (f.risers && f.rise) set('flight_height', Math.round(f.risers * f.rise), 'derived', `${f.risers} risers × ${f.rise} mm (whole stair: Revit gives the total, not each flight)`);
      const nos = len(i, 'Nosing Length') ?? len(i, 'NosingLength');
      if (f.run !== undefined) set('tread_depth', obc(i, 'tread_depth') ?? (nos !== undefined ? r1(f.run + nos) : undefined), 'derived', `Run + nosing (${nos} mm, Revit: Nosing Length)`);
      for (const k of ['rise_diff_adjacent', 'rise_diff_flight', 'run_diff_adjacent', 'run_diff_flight']) { const o = obc(i, k); if (o !== undefined) set(k, o, 'obc', 'Parameter ' + k); else if (f.rise !== undefined) set(k, 0, 'derived', 'Revit computes one riser height and one tread depth for the whole stair, so every step is the same'); }
      const tn = name(i) + ' ' + typeName(i) + ' ' + ((P(i, 'Function') || {}).shown || '');
      f.exterior = /exterior|ext[ée]rieur/i.test(tn); nt('exterior', 'ifc', f.exterior ? 'Revit type or function says exterior' : 'Assumed indoors: the type does not say exterior');
      f.within_home = !f.exterior && base.is_house; nt('within_home', 'derived', f.within_home ? 'An indoor stair in a house is inside the home' : 'Outdoors, or not a house');
      f.exit_stair = false; nt('exit_stair', 'assumed', 'Assumed not a required exit stair');
      f.stair_class = base.service_only ? 'service' : (base.is_house || base.serves_one_home) ? 'private' : 'public'; nt('stair_class', 'derived', f.stair_class === 'service' ? 'Service: it serves only service rooms' : f.stair_class === 'private' ? (base.is_house && !base.serves_one_home ? 'Private: inside a house with a secondary suite' : 'Private: it serves one home') : 'Public: it serves more than one home');
      f.tapered_treads = /spiral|winder|curv|tournant|h[ée]lico/i.test(tn); nt('tapered_treads', f.tapered_treads ? 'ifc' : 'assumed', f.tapered_treads ? 'The stair type names a spiral, curve or winder' : 'Assumed straight: the stair type names no spiral, curve or winder');
      // railings Revit hosts on the stair come right after it; otherwise match railings that name the stair
      const bn = baseName(i);
      // an IFC conversion drops the host link (every railing gets a level): there, a railing on the level of the only
      // stair on that level is taken to be that stair's
      const soleOnLevel = fromIfc && stairIdx.filter(j => !skipStair.has(j) && levelOf(j) === levelOf(i)).length === 1;
      const mine = rails.filter(r => !r.used && ((r.hosted && r.i > i && r.i < next) || (bn.length > 3 && name(r.i).toLowerCase().includes(bn)) || (soleOnLevel && !r.hosted && levelOf(r.i) === levelOf(i))));
      mine.forEach(r => { r.used = true; });
      const hr = mine.filter(r => r.kind === 'handrail' && r.h != null).map(r => r.h).sort((a, b) => a - b);
      if (hr.length) set('handrail_height', hr[0] < 865 ? hr[0] : hr[hr.length - 1], 'derived', 'Revit: Railing Height of the handrail hosted on this stair (matched by its place in the model)');
      const gs = mine.filter(r => r.kind === 'guard');
      const gh = gs.filter(r => r.h != null).map(r => r.h);
      set('has_guard', gs.length > 0, 'derived', gs.length ? 'A guard is hosted on this stair' : 'No guard hosted on this stair');
      if (gh.length) set('guard_height', Math.min(...gh), 'derived', 'Revit: Railing Height of the lowest guard hosted on this stair');
      const gg = gs.map(r => r.gap).filter(v => v != null); if (gg.length) set('guard_gap', Math.max(...gg), 'obc', via('guard_gap'));
      const dr = [obc(i, 'drop'), ...gs.map(r => r.drop)].filter(v => v != null);
      if (dr.length) set('drop', Math.max(...dr), 'obc', 'Parameter drop');
      else if (gs.length && f.flight_height) set('drop', f.flight_height, 'derived', 'The stair has a guard, so its open side is taken to drop the full height of the stair');
      const sub = []; for (let k = i + 1; k < next; k++) if (/stair|railing|landing|support|run/i.test(rcat(k))) sub.push(k);
      add('stair', id, name(i) || 'Stair', f, [i, ...sub]);
    }
    for (const r of rails.filter(r => !r.used && r.kind === 'guard')) {
      const id = gid(r.i), f = {};
      f.has_guard = true; note(id, 'has_guard', 'ifc', 'A railing in the model');
      if (r.h != null) { f.guard_height = r.h; note(id, 'guard_height', 'ifc', 'Revit: Railing Height'); }
      if (r.gap != null) { f.guard_gap = r.gap; note(id, 'guard_gap', 'obc', via('guard_gap')); }
      if (r.drop != null) { f.drop = r.drop; note(id, 'drop', 'obc', 'Parameter drop'); }
      f.exterior = /exterior|balcon|deck|porch/i.test(name(r.i) + typeName(r.i)); note(id, 'exterior', 'derived', f.exterior ? 'Named as a balcony, deck or exterior railing' : 'Assumed indoors');
      f.within_home = !f.exterior && base.is_house; note(id, 'within_home', 'derived', 'Indoors in a house');
      add('guard', id, name(r.i) || 'Guard', f, [r.i]);
    }
    const loose = rails.filter(r => !r.used && r.kind === 'handrail').length;
    if (loose) warnings.push(`${loose} handrail${loose > 1 ? 's are' : ' is'} not hosted on a stair, so ${loose > 1 ? 'they were' : 'it was'} not checked.`);

    // Buildings with more than one home: which home each room belongs to (OpenBEP OB_Room_Suite on the room), shared
    // corridors, the doors from each home onto them, and the fire separations between homes (walls flagged with
    // OB_Assembly_FireCompartmentBoundary). As in assets/ifc.js, widths come only from parameters, never from geometry.
    const txt = (e, nm) => { const p = P(e, nm); return p && p.raw !== '' ? String(p.shown || p.raw).trim() : ''; };
    const unitOf = new Map(rooms.map(r => [r.ri, txt(r.e, 'OB_Room_Suite')]));
    const units = [...new Set([...unitOf.values()].filter(Boolean))];
    const unitStoreys = u => new Set(rooms.filter(r => unitOf.get(r.ri) === u).map(r => r.level)).size;
    const homeStoreys = units.length ? Math.max(...units.map(unitStoreys)) : undefined;
    const sharedRoom = r => !base.is_house && units.length > 0 && !unitOf.get(r.ri);
    if (!base.is_house && !units.length && rooms.length) warnings.push(`The building holds ${base.dwelling_units} homes but no room has OB_Room_Suite, so shared corridors, suite doors and the walls between homes could not be told apart.`);
    if (homeStoreys !== undefined) {
      const h = elements.find(x => x.id === hid);
      h.facts.home_storeys = homeStoreys; note(hid, 'home_storeys', 'derived', `The most floors any home (OB_Room_Suite) has rooms on: ${homeStoreys}`);
    }
    // a length parameter in mm: Revit Length parameters are in feet; a plain number is taken as mm
    const mm = (e, nm) => { const p = P(e, nm); if (!p || p.raw === '') return undefined; const x = num(p); if (x === undefined) { const k = nm + ' = "' + (p.shown || p.raw) + '"'; bad.set(k, (bad.get(k) || 0) + 1); return undefined; } return /length|distance/i.test(p.type) || (!p.type && !fromIfc) ? Math.round(x * FT) : Math.round(x); };
    const STAIRUSE = /stair|escalier/i;
    for (const r of rooms.filter(r => r.hall)) {
      const id = gid(r.e), f = { hallway: true };
      const w = mm(r.e, 'OB_Room_WidthClear');
      if (w !== undefined) { f.hallway_width = w; note(id, 'hallway_width', 'obc', 'OpenBEP OB_Room_WidthClear on the room'); }
      f.public_corridor = sharedRoom(r) || (!base.is_house && /public corridor|corridor commun/i.test(txt(r.e, 'OB_Room_Use')));
      note(id, 'public_corridor', 'derived', f.public_corridor ? (/public corridor/i.test(txt(r.e, 'OB_Room_Use')) ? 'OB_Room_Use is "Public corridor"' : 'A corridor that belongs to no home (no OB_Room_Suite) in a building with several homes') : base.is_house ? 'A hallway in a house' : `A hallway inside ${unitOf.get(r.ri) || 'a home'}`);
      const nok = obc(r.e, 'hallway_narrow_ok');
      f.hallway_narrow_ok = nok === undefined ? false : !!nok; note(id, 'hallway_narrow_ok', nok === undefined ? 'derived' : 'obc', nok === undefined ? 'The model does not mark a second way out at the bedroom end of this hallway, so the full 860 mm applies' : 'Parameter hallway_narrow_ok');
      if (w === undefined) warnings.push(`${r.label}: no OB_Room_WidthClear, so its width could not be checked.`);
      add('hallway', id, r.label, f, [r.e]);
    }
    const roomByRi = new Map(rooms.map(r => [r.ri, r]));
    const BATH = /bath|salle de bain|wc|toilet|water closet/i, CLOSET = /closet|\bclo\b|\bw\.?i\.?c\b|garde-?robe|wardrobe|\blinen\b|\blingerie\b/i;
    let closets = 0;
    for (let i = 0; i < n; i++) {
      if (!/^doors$/i.test(rcat(i)) || !typeEl.has(i)) continue;
      const sides = (sideRooms.get(i) || []).map(ri => roomByRi.get(ri)).filter(Boolean);
      const id = gid(i), f = { door: true };
      const shared = sides.find(r => sharedRoom(r) && (r.hall || STAIRUSE.test(txt(r.e, 'OB_Room_Use') + ' ' + r.label)));
      // a closet door is not a room door: the door table allows 610 mm for a "walk-in closet" and never defines it (bug CA-036), so its size is not checked, as in ifc.js
      const uses = sides.map(r => txt(r.e, 'OB_Room_Use') + ' ' + r.label), bath = uses.some(u => BATH.test(u)), closet = !bath && uses.some(u => CLOSET.test(u));
      const outside = sides.length === 1 && !closet;
      if (closet) closets++;
      f.door_role = outside ? 'outside' : bath ? 'bathroom' : closet ? 'closet' : 'room';
      note(id, 'door_role', 'derived', outside ? 'A door with a room on one side only: taken as an outside door' : closet ? 'A door to a closet' : 'A door between rooms');
      f.exterior = outside; note(id, 'exterior', 'derived', outside ? 'Revit gives a room on one side only' : closet ? 'A door to a closet' : 'Rooms on both sides');
      f.suite_exit = !base.is_house && !!shared && sides.some(r => unitOf.get(r.ri));
      note(id, 'suite_exit', 'derived', f.suite_exit ? `The door out of ${sides.map(r => unitOf.get(r.ri)).filter(Boolean)[0]} onto the shared ${shared.label}` : base.is_house ? 'Doors in a house are exempt from the exit door sizes' : 'Not a door from a home onto a shared corridor or stair');
      const w = mm(i, 'Width') ?? mm(i, 'Overall Width') ?? mm(i, 'Rough Width'), h = mm(i, 'Height') ?? mm(i, 'Overall Height') ?? mm(i, 'Rough Height'), cw = mm(i, 'OB_Door_WidthClear');
      if (w !== undefined) { f.door_width = w; note(id, 'door_width', 'ifc', fromIfc ? 'IFC: door OverallWidth' : 'Revit: door Width (the leaf)'); }
      if (h !== undefined) { f.door_height = h; note(id, 'door_height', 'ifc', fromIfc ? 'IFC: door OverallHeight' : 'Revit: door Height'); }
      if (cw !== undefined) { f.door_clear_width = cw; note(id, 'door_clear_width', 'obc', 'OpenBEP OB_Door_WidthClear on the door'); }
      f.drop = 0; note(id, 'drop', 'assumed', 'Assumed no drop beside the door');
      add('door', id, (name(i) && name(i) !== typeName(i) ? name(i) + ' (' + typeName(i) + ')' : typeName(i) || 'Door') + (sides.length ? ': ' + sides.map(r => r.label).join(' / ') : ''), f, [i]);
    }
    if (closets) warnings.push(`${closets} closet door${closets > 1 ? 's were' : ' was'} not checked for size: the code allows 610 mm for "walk-in closets" but does not define them (bug CA-036).`);
    const RATE = v => { const s = String(v).toLowerCase().replace(',', '.'); const x = parseFloat(s); if (!isFinite(x)) return undefined; if (/min/.test(s)) return Math.round(x); if (/h|hr|heure/.test(s) || x <= 4) return Math.round(x * 60); return Math.round(x); };
    // OB_Wall_SeparatesSuites on a wall (OB_Floor_SeparatesSuites on a floor): what it stands between, "U201 / U202" or "U201 / Public corridor". It makes the wall a
    // separation between homes (or not, when no side is a home), and gives the storeys of the homes it actually bounds.
    let seps = 0, unsaid = 0;
    const unitSet = new Set(units.map(u => u.toUpperCase()));
    for (let i = 0; i < n; i++) {
      if (!/^(walls|floors)$/i.test(rcat(i))) continue;
      const fb = P(i, 'OB_Assembly_FireCompartmentBoundary'), sepName = /floor/i.test(rcat(i)) ? 'OB_Floor_SeparatesSuites' : 'OB_Wall_SeparatesSuites', between = txt(i, sepName);
      if (!(fb && yes(fb.raw)) && !between) continue;
      if (/^floors$/i.test(rcat(i)) && !between) continue; // a floor counts only when it says which homes it separates
      seps++;
      const id = gid(i), f = { separation: true };
      const sides = between ? between.split(/\s*(?:\/|\||;|,| and | et )\s*/i).map(s => s.trim()).filter(Boolean) : [];
      const homes = [...new Set(sides.filter(s => unitSet.has(s.toUpperCase())))];
      if (between) {
        f.separates = sides.join(' / ');
        f.separation = homes.length > 0 && !(sides.length === 2 && sides[0].toUpperCase() === sides[1].toUpperCase());
        note(id, 'separation', 'obc', f.separation ? `${sepName}: "${between}"` : `${sepName}: "${between}" names no two different spaces with a home among them, so it is not a separation between homes`);
        note(id, 'separates', 'obc', 'OpenBEP ' + sepName + ' on the ' + rcat(i).toLowerCase().replace(/s$/, ''));
        const odd = sides.filter(s => !unitSet.has(s.toUpperCase()) && !/corridor|stair|escalier|couloir|garage|service|mechanical|storage|commercial|exterior|outside/i.test(s));
        if (units.length && odd.length) warnings.push(`${name(i) || typeName(i) || 'A wall'}: ${sepName} names ${odd.map(s => '"' + s + '"').join(', ')}, which is not an OB_Room_Suite of any room.`);
      } else { note(id, 'separation', 'obc', 'OpenBEP OB_Assembly_FireCompartmentBoundary on the wall'); if (!base.is_house) unsaid++; }
      // the rating in minutes, then Revit's own Fire Rating, then the text rating older models carry on walls (OpenBEP
      // keeps that one for dampers only, so its old name is not in the table of old names for a wall)
      const tn = typeName(i); let fr, how;
      const mins = P(i, 'OB_Element_FireResistanceRating_min'), m0 = mins ? parseFloat(mins.raw) : NaN;
      if (m0 > 0) { fr = m0; how = `OpenBEP OB_Element_FireResistanceRating_min: ${m0} min`; }
      for (const [nm, label] of [['Fire Rating', 'Revit Fire Rating'], [OLD_WALL_RATING, 'Older OpenBEP ' + OLD_WALL_RATING], ['OB_Damper_FireResistanceRating', 'OpenBEP OB_Damper_FireResistanceRating']]) {
        if (fr !== undefined) break;
        const rp = P0(i, nm); if (!rp || rp.raw === '') continue;
        fr = RATE(rp.shown || rp.raw);
        if (fr !== undefined) how = `${label}: "${rp.shown || rp.raw}"`; else { const k = nm + ' = "' + (rp.shown || rp.raw) + '"'; bad.set(k, (bad.get(k) || 0) + 1); }
      }
      if (fr === undefined) { const m = /(\d+(?:[.,]\d+)?)\s*(h|hr|hour|heure|min)\b/i.exec(tn); if (m) { fr = RATE(m[1] + ' ' + m[2]); how = `Guessed from the wall type name "${tn}"`; } }
      if (fr !== undefined) { f.fire_rating = fr; note(id, 'fire_rating', how.startsWith('Guessed') ? 'derived' : how.startsWith('Revit') ? 'ifc' : 'obc', how); }
      if (homes.length) { f.home_storeys = Math.max(...homes.map(h => unitStoreys(units.find(u => u.toUpperCase() === h.toUpperCase())))); note(id, 'home_storeys', 'derived', `The most floors ${homes.join(' or ')} has rooms on`); }
      else if (homeStoreys !== undefined) { f.home_storeys = homeStoreys; note(id, 'home_storeys', 'derived', 'The most floors any home in the building has rooms on (the wall does not say which homes it separates: OB_Wall_SeparatesSuites)'); }
      const lv = levels.find(l => l.li === elLevel[i]);
      add('separation', id, `${name(i) && name(i) !== tn ? name(i) + ': ' : ''}${tn || 'Wall'}${lv ? ' (' + lv.name + ')' : ''}`, f, [i]);
    }
    if (!base.is_house && !seps) warnings.push('No wall has OB_Assembly_FireCompartmentBoundary or OB_Wall_SeparatesSuites, so the fire separations between homes could not be checked.');
    if (unsaid) warnings.push(`${unsaid} fire separation${unsaid > 1 ? 's do' : ' does'} not say what ${unsaid > 1 ? 'they separate' : 'it separates'} (OB_Wall_SeparatesSuites, for example "U201 / Public corridor"), so ${unsaid > 1 ? 'each was' : 'it was'} taken as a separation between homes, with the storeys of the tallest home.`);

    for (const e of elements) for (const k of Object.keys(e.facts)) if (!(prov[e.id] || {})[k] && baseProv[k]) note(e.id, k, baseProv[k].from, baseProv[k].note);
    const projectFacts = Object.fromEntries([['address', 'OB_SiteAddress'], ['municipality', 'OB_Site_Municipality'], ['province', 'OB_Site_Region'], ['zone', 'OB_Zoning_Zone'], ['code', 'OB_Code_Applicable']].map(([k, nm]) => [k, pp(nm) && String(pp(nm).v)]).filter(x => x[1]));
    if (oldNames.size) warnings.push('The model uses older OpenBEP names, read for now: rename ' + [...oldNames].map(([o, n]) => o + ' to ' + n).join(', ') + '.');
    for (const [k, c] of bad) warnings.push(`${c} element${c > 1 ? 's have' : ' has'} ${k}, which is not a ${/OB_SmokeAlarm_Interconnected|interconnected|hardwired|battery|ceiling/i.test(k) ? 'yes/no' : 'number'}, so it was left out.`);
    return {
      reader: { name: 'openbuildingcode VIM reader', version: VERSION }, schema: 'VIM',
      counts: { entities: n, storeys: storeys.length, spaces: rooms.length, stairs: stairIdx.length, railings: rails.length, alarms: alarms.length, windows: windows.length },
      building: { name: '', guid: '' },
      project: projectFacts,
      elements, provenance: prov, plan: [], parts, warnings, ms: Date.now() - t0
    };
  }
  const OLD_WALL_RATING = 'OB_' + 'FireResistanceRating';   // in two pieces so tools/openbep_rename.py leaves it alone
  // new OpenBEP name -> the names it had before, written by tools/openbep_rename.py
  // LEGACY-NAMES-BEGIN
    const LEGACY = {"OB_AirHandler_AirflowOutdoorMin":["OB_MinimumOutdoorAirflow"],"OB_AirHandler_AirflowSupplyDesign":["OB_DesignSupplyAirflow"],"OB_AirHandler_CapacityCoolingTotal":["OB_TotalCoolingCapacity"],"OB_AirHandler_CapacityHeating":["OB_HeatingCapacity"],"OB_AirHandler_Construction":["OB_Construction"],"OB_AirHandler_FanArrangement":["OB_FanArrangement"],"OB_AirHandler_FilterRating":["OB_FilterRating"],"OB_AirHandler_HeatRecoveryEffectiveness":["OB_HeatRecoveryEffectivenessPercent"],"OB_AirHandler_PressureStaticExternal":["OB_ExternalStaticPressure"],"OB_AirTerminal_DamperIntegral":["OB_HasIntegralDamperControl"],"OB_AirTerminal_FaceShape":["OB_Shape"],"OB_AirTerminal_FaceType":["OB_FaceType"],"OB_AirTerminal_NoiseCriterion":["OB_NoiseCriterionAtDesignFlow"],"OB_AirTerminal_Throw":["OB_ThrowLength"],"OB_Appliance_ClearanceToCombustibles":["OB_ClearanceToCombustibles"],"OB_Appliance_TemperatureSurfaceMax":["OB_SurfaceTemperatureMax"],"OB_Assembly_ASTC":["OB_ASTC"],"OB_Assembly_AcousticRating":["OB_AcousticRating"],"OB_Assembly_CombustibleConstruction":["OB_CombustibleConstruction"],"OB_Assembly_FireCompartmentBoundary":["OB_FireCompartmentBoundary"],"OB_Assembly_FireRatingFromAbove_min":["OB_FireRatingFromAbove_min"],"OB_Assembly_FireRatingFromBelow_min":["OB_FireRatingFromBelow_min"],"OB_Assembly_FireRatingFromInside_min":["OB_FireRatingFromInside_min"],"OB_Assembly_FireRatingFromOutside_min":["OB_FireRatingFromOutside_min"],"OB_Assembly_FlameSpreadRating":["OB_SurfaceFlameSpreadRating"],"OB_Assembly_STC":["OB_STC"],"OB_Asset_Barcode":["OB_BarcodeAssetLabel"],"OB_Asset_InstallationDate":["OB_InstallationDate"],"OB_Asset_OwnerIdentifier":["OB_OwnerAssetIdentifier"],"OB_Asset_SerialNumber":["OB_SerialNumber"],"OB_Asset_ServiceLifeExpected":["OB_ExpectedServiceLife"],"OB_Asset_WarrantyDuration":["OB_WarrantyDuration"],"OB_Asset_WarrantyStartDate":["OB_WarrantyStartDate"],"OB_BaggageSystem_BeltHeightTop":["OB_TopOfBeltHeight"],"OB_BaggageSystem_BeltSpeed":["OB_BaggageSystem_ConveyorSpeed"],"OB_BaggageSystem_BeltWidth":["OB_BeltWidth"],"OB_BaggageSystem_ControlZone":["OB_ControlZone"],"OB_BaggageSystem_ConveyorSectionIdentifier":["OB_ConveyorSectionID"],"OB_BaggageSystem_ConveyorSpeed":["OB_ConveyorSpeed"],"OB_BaggageSystem_Function":["OB_BaggageSystemFunction"],"OB_BaggageSystem_ThroughputDesign":["OB_DesignThroughput"],"OB_Battery_Capacity":["OB_BatteryCapacity"],"OB_Beam_FireProtection":["OB_FireProtection"],"OB_BoardingBridge_AircraftServed":["OB_AircraftServed"],"OB_BoardingBridge_CabFloorHeightRange":["OB_CabFloorHeightRange"],"OB_BoardingBridge_GateNumber":["OB_GateNumber"],"OB_BoardingBridge_GroundPower400Hz":["OB_GroundPower400Hz"],"OB_BoardingBridge_LengthExtended":["OB_ExtendedLength"],"OB_BoardingBridge_LengthRetracted":["OB_RetractedLength"],"OB_BoardingBridge_PreconditionedAir":["OB_PreconditionedAirUnit"],"OB_BoardingBridge_Type":["OB_BoardingBridgeType"],"OB_Boiler_FiringMode":["OB_FiringOperatingMode"],"OB_Boiler_OutputHeating":["OB_HeatingOutput"],"OB_Boiler_PressureRated":["OB_PressureRating"],"OB_Boiler_TemperatureSupplyDesign":["OB_DesignSupplyTemperature"],"OB_BridgeBearing_CapacityVertical":["OB_VerticalLoadCapacity"],"OB_BridgeBearing_DisplacementAccommodated":["OB_DisplacementAccommodated"],"OB_BridgeBearing_MovementLongitudinalDesign":["OB_MovementRangeLongitudinal"],"OB_BridgeBearing_MovementTransverseDesign":["OB_MovementRangeTransverse"],"OB_BridgeBearing_RotationAccommodated":["OB_RotationAccommodated"],"OB_BridgeBearing_SettingTemperaturePreset":["OB_SettingTemperaturePreset"],"OB_Bridge_InspectionElementReference":["OB_InspectionElementReference"],"OB_Bridge_LoadLiveDesignCode":["OB_DesignCodeAndLiveLoad"],"OB_Bridge_Prestressing":["OB_Prestressing"],"OB_Bridge_ScourProtection":["OB_ScourProtection"],"OB_Bridge_StructureNumber":["OB_StructureNumber"],"OB_Bridge_WearingSurfaceWaterproofing":["OB_WearingSurfaceWaterproofing"],"OB_Building_AirChangesAt50Pa":["OB_AirChangesAt50Pa"],"OB_Building_Area":["OB_BuildingArea","OB_BuildingArea_m2"],"OB_Building_DwellingUnit":["OB_DwellingUnit"],"OB_Building_DwellingUnits":["OB_DwellingUnits"],"OB_Building_Height":["OB_BuildingHeight"],"OB_Building_Identifier":["OB_BuildingIdentifier"],"OB_Building_SmokeAlarmsModelled":["OB_SmokeAlarmsModelled"],"OB_Building_StoreyAboveGrade":["OB_StoreyAboveGrade"],"OB_Building_StoreysAboveGrade":["OB_StoreysAboveGrade"],"OB_Building_SuiteSecondary":["OB_SecondarySuite"],"OB_Cable_Insulation":["OB_CableInsulation"],"OB_Catenary_ContactWireHeight":["OB_ContactWireHeight"],"OB_Catenary_ElectricalClearance":["OB_ElectricalClearance"],"OB_Catenary_PoleHeight":["OB_PoleHeight"],"OB_Catenary_PoleStrength":["OB_PoleStrength"],"OB_Catenary_Stagger":["OB_Stagger"],"OB_Catenary_SupportType":["OB_SupportType"],"OB_Catenary_SystemHeight":["OB_SystemHeight"],"OB_Ceiling_Accessible":["OB_AccessibleCeiling"],"OB_Ceiling_Finish":["OB_Finish"],"OB_Ceiling_GypsumType":["OB_GypsumType"],"OB_Ceiling_SoundAbsorption":["OB_SoundAbsorption"],"OB_Ceiling_System":["OB_CeilingSystem"],"OB_Chamber_CoverFrame":["OB_CoverFrame"],"OB_Chamber_Depth":["OB_Depth"],"OB_Chamber_DropStructure":["OB_DropStructure"],"OB_Chamber_ElevationInvert":["OB_InvertElevation"],"OB_Chamber_ElevationRim":["OB_RimCoverElevation"],"OB_Chamber_LengthDiameter":["OB_ChamberLength"],"OB_Chamber_Steps":["OB_HasStepsLadder"],"OB_Chamber_Width":["OB_ChamberWidth"],"OB_Chiller_CapacityCooling":["OB_CoolingCapacity"],"OB_Chiller_EfficiencyFullLoad":["OB_FullLoadEfficiency"],"OB_Chiller_EfficiencyPartLoad":["OB_PartLoadEfficiency"],"OB_Chiller_HeatRejectionRate":["OB_HeatRejectionRate"],"OB_Chiller_PowerInput":["OB_InputPower"],"OB_Chiller_Refrigerant":["OB_Refrigerant"],"OB_Circuit_Designation":["OB_CircuitDesignation"],"OB_Closure_FireProtectionRating_min":["OB_FireProtectionRating_min"],"OB_Code_Applicable":["OB_ApplicableCode"],"OB_Code_MajorOccupancy":["OB_MajorOccupancy"],"OB_Code_Part":["OB_CodePart"],"OB_Code_Sprinklered":["OB_Sprinklered"],"OB_CommunicationDevice_NetworkReference":["OB_NetworkHeadEndReference"],"OB_CommunicationDevice_PowerSource":["OB_PowerSource"],"OB_CommunicationDevice_SecurityZone":["OB_SecurityZone"],"OB_CommunicationDevice_VideoResolution":["OB_VideoResolution"],"OB_Concrete_Cover":["OB_ConcreteCover"],"OB_Concrete_ExposureClass":["OB_ConcreteExposureClass"],"OB_Concrete_ReinforcementRatio":["OB_ReinforcementRatio"],"OB_Conductor_Ampacity":["OB_Ampacity"],"OB_Conductor_ClearanceGroundMin":["OB_MinimumClearanceToGround"],"OB_Conductor_CountPerPhase":["OB_ConductorsPerPhase"],"OB_Conductor_InsulatorString":["OB_InsulatorString"],"OB_Conductor_Phase":["OB_ElectricalPhase"],"OB_Conductor_SagDesign":["OB_DesignSag"],"OB_Conductor_TensionDesign":["OB_DesignTension"],"OB_Conductor_TypeSize":["OB_ConductorTypeAndSize"],"OB_ControlPanel_Function":["OB_ProtectionOrControlFunction"],"OB_CoolingTower_CapacityHeatRejection":["OB_HeatRejectionCapacity"],"OB_CoolingTower_CellCount":["OB_NumberOfCells"],"OB_CoolingTower_CircuitType":["OB_CircuitType"],"OB_CoolingTower_FlowMakeUpWater":["OB_MakeUpWaterRequirement"],"OB_CoolingTower_TemperatureWetBulbDesign":["OB_DesignWetBulbTemperature"],"OB_Culvert_DepthClear":["OB_CulvertClearDepth"],"OB_Culvert_WidthInternal":["OB_CulvertInternalWidth"],"OB_CurtainWall_System":["OB_CurtainWallSystem"],"OB_Damper_AccessDoor":["OB_AccessDoorProvided"],"OB_Damper_Actuation":["OB_ActuationOperation"],"OB_Damper_AirflowNominal":["OB_NominalAirflow"],"OB_Damper_FireResistanceRating":["OB_FireResistanceRating"],"OB_Damper_LeakageClosed":["OB_LeakageWhenClosed"],"OB_Damper_RatingDynamicStatic":["OB_DynamicStaticRating"],"OB_Damper_TemperatureRelease":["OB_ReleaseTemperature"],"OB_Door_BarrierFree":["OB_BarrierFree"],"OB_Door_FireExit":["OB_FireExit"],"OB_Door_ForcedEntryResistant":["OB_ForcedEntryResistant"],"OB_Door_GlazingArea":["OB_GlazedArea"],"OB_Door_HardwareSet":["OB_HardwareSet"],"OB_Door_HoldOpenDevice":["OB_HoldOpenDevice"],"OB_Door_LeafMaterial":["OB_LeafMaterial"],"OB_Door_OperationType":["OB_OperationType"],"OB_Door_SecurityRating":["OB_SecurityRating"],"OB_Door_SelfClosing":["OB_SelfClosing"],"OB_Door_SmokeStop":["OB_SmokeStop"],"OB_Door_ThresholdHeight":["OB_ThresholdHeight"],"OB_Door_Weatherstripped":["OB_Weatherstripped"],"OB_Door_WidthClear":["OB_ClearOpeningWidth","OB_ClearWidth","OB_Door_ClearWidth"],"OB_DuctBank_DuctArrangement":["OB_DuctArrangement"],"OB_DuctBank_SpareDuctCount":["OB_SpareDucts"],"OB_Duct_PressureClass":["OB_PressureClass"],"OB_Duct_SealClass":["OB_SealLeakageClass"],"OB_Duct_SectionShape":["OB_CrossSectionShape"],"OB_Earthworks_VolumeCutFill":["OB_CutFillVolumes"],"OB_Element_AlignmentReference":["OB_ReferenceAlignment"],"OB_Element_BarrierFree":["OB_BarrierFreeFeatures"],"OB_Element_CarbonEmbodied":["OB_EmbodiedCarbon"],"OB_Element_ChainageRange":["OB_StationChainageRange"],"OB_Element_ContentRecycled":["OB_RecycledContent"],"OB_Element_DepthBurial":["OB_BurialDepth"],"OB_Element_EPDReference":["OB_EPDReference"],"OB_Element_FabricationMark":["OB_PieceFabricationMark"],"OB_Element_FinishColour":["OB_FinishColour"],"OB_Element_FireResistanceRating_min":["OB_FireResistanceRating_min"],"OB_Element_GISFeatureIdentifier":["OB_GISFeatureIdentifier"],"OB_Element_InfoSource":["OB_InfoSource"],"OB_Element_InfoStatus":["OB_InfoStatus"],"OB_Element_MassGross":["OB_Element_WeightGross"],"OB_Element_MountingType":["OB_MountingType"],"OB_Element_PositionAccuracy":["OB_PositionalAccuracy"],"OB_Element_Prefabricated":["OB_Prefabricated"],"OB_Element_SpecificationSection":["OB_SpecificationSection"],"OB_Element_StampedBy":["OB_StampedBy"],"OB_Element_StampedDate":["OB_StampedDate"],"OB_Element_SupplyInstallResponsibility":["OB_SupplyInstallResponsibility"],"OB_Element_VoltageRatedMax":["OB_RatedMaximumVoltage"],"OB_Element_VoltageSystemNominal":["OB_NominalSystemVoltage"],"OB_Element_WeightGross":["OB_GrossWeight"],"OB_Elevator_CarDepthClear":["OB_CarClearDepth"],"OB_Elevator_CarHeightClear":["OB_CarClearHeight"],"OB_Elevator_CarLoadRated":["OB_Elevator_LoadRated"],"OB_Elevator_CarSpeedRated":["OB_Elevator_SpeedRated"],"OB_Elevator_CarWidthClear":["OB_CarClearWidth"],"OB_Elevator_FirefighterUse":["OB_FirefightersElevator"],"OB_Elevator_LoadRated":["OB_RatedLoad"],"OB_Elevator_PassengersRated":["OB_RatedPassengers"],"OB_Elevator_RegulatorNumber":["OB_RegulatorDeviceNumber"],"OB_Elevator_SpeedRated":["OB_RatedSpeed"],"OB_Elevator_StopsOpenings":["OB_StopsOpenings"],"OB_Equipment_AutomationReference":["OB_BuildingAutomationReference"],"OB_Equipment_DepthWater":["OB_WaterDepth"],"OB_Equipment_DriveType":["OB_DriveType"],"OB_Equipment_EfficiencyThermal":["OB_ThermalEfficiencyPercent"],"OB_Equipment_EmergencyPower":["OB_OnEmergencyLifeSafetyPower"],"OB_Equipment_EnergySource":["OB_EnergySourceFuel"],"OB_Equipment_HeatGain":["OB_HeatGainToSpace"],"OB_Equipment_InputRating":["OB_InputRating"],"OB_Equipment_PowerMotorNameplate":["OB_MotorNameplatePower"],"OB_Equipment_UtilityConnections":["OB_UtilityConnections"],"OB_ExteriorWall_CladdingCombustible":["OB_CombustibleCladding"],"OB_ExteriorWall_DistanceLimiting":["OB_LimitingDistance","OB_LimitingDistance_m"],"OB_Fan_CapacityControl":["OB_CapacityControl"],"OB_Fan_PowerMotor":["OB_FanMotorPower"],"OB_Fan_PressureStatic":["OB_StaticPressure"],"OB_Fan_SpeedNominal":["OB_NominalSpeedRpm"],"OB_Fenestration_AirInfiltrationRate":["OB_AirLeakageRate_Lsm2","OB_Fenestration_AirLeakageRate"],"OB_Fenestration_AirLeakageRate":["OB_AirLeakageRate"],"OB_Fenestration_FrameMaterial":["OB_FrameMaterial"],"OB_Fenestration_GlazingBirdFriendly":["OB_BirdFriendlyGlazing"],"OB_Fenestration_GlazingMakeUp":["OB_GlazingMakeUp"],"OB_Fenestration_PerformanceClass":["OB_PerformanceClass"],"OB_FireAlarmDevice_DetectorType":["OB_DetectorType"],"OB_FireAlarmDevice_SignalAudiblePattern":["OB_AudibleSignalPattern"],"OB_FireAlarm_DetectionSetPoint":["OB_DetectionSetPoint"],"OB_FireAlarm_DeviceAddress":["OB_DeviceAddress"],"OB_FireAlarm_Listing":["OB_DetectorListing","OB_ListingCertification"],"OB_FireAlarm_VisualSignalIntensity":["OB_VisualSignalIntensity"],"OB_FireProtection_CoverageArea":["OB_CoverageArea"],"OB_Floor_FramingSpacing":["OB_FramingSpacing"],"OB_Floor_GypsumType":["OB_GypsumType"],"OB_Floor_IIC":["OB_IIC"],"OB_Floor_LoadLiveDesign":["OB_DesignLiveLoad"],"OB_Floor_LoadLiveSpecified":["OB_Floor_LoadLiveDesign"],"OB_Floor_ResistanceSlip":["OB_SlipResistance"],"OB_Floor_SeparatesSuites":["OB_SeparatesSuites"],"OB_Floor_SoilGasBarrier":["OB_SoilGasBarrier"],"OB_Footing_DepthFrostProtection":["OB_FrostProtectionDepth"],"OB_Footing_ResistanceBearingDesign":["OB_DesignBearingResistance"],"OB_Footing_ResistanceBearingFactored":["OB_Footing_ResistanceBearingDesign"],"OB_Furniture_BuiltIn":["OB_BuiltIn"],"OB_Furniture_DimensionsNominal":["OB_NominalDimensions"],"OB_Furniture_SeismicRestraint":["OB_SeismicRestraint"],"OB_Generator_Efficiency":["OB_GeneratorEfficiencyPercent"],"OB_Generator_FuelAutonomy":["OB_FuelAutonomyHours"],"OB_Generator_FuelTankCapacity":["OB_FuelTankCapacity"],"OB_Generator_OutputRated":["OB_RatedOutput"],"OB_Grounding_ResistanceMeasured":["OB_MeasuredGroundResistance"],"OB_Guard_Climbable":["OB_Climbable"],"OB_Guard_InfillOpeningMax":["OB_Guard_InfillMaxOpening","OB_InfillMaxOpening"],"OB_Guard_InfillType":["OB_InfillType"],"OB_Guard_LoadLineDesign":["OB_DesignLineLoad"],"OB_Guard_LoadLineHorizontal":["OB_DesignLoad_kNm","OB_Guard_LoadLineDesign"],"OB_HVEquipment_BasicInsulationLevel":["OB_BasicInsulationLevel"],"OB_HVEquipment_ClearancePhaseGround":["OB_PhaseToGroundClearance"],"OB_HVEquipment_CurrentWithstandShortTimeRated":["OB_ShortTimeWithstandCurrent"],"OB_HVEquipment_GasMass":["OB_HVEquipment_InsulatingGasMass"],"OB_HVEquipment_InsulatingGasMass":["OB_InsulatingGasMass"],"OB_HVEquipment_InsulatingMedium":["OB_InsulatingMedium"],"OB_HVEquipment_PhaseSpacing":["OB_PhaseSpacing"],"OB_Handrail_Diameter":["OB_HandrailDiameter"],"OB_HeatExchanger_CapacityHeatTransfer":["OB_HeatTransferCapacity"],"OB_HeatExchanger_FlowArrangement":["OB_FlowArrangement"],"OB_HeatExchanger_FlowPrimaryDesign":["OB_DesignFlowPrimary"],"OB_HeatExchanger_FlowSecondaryDesign":["OB_DesignFlowSecondary"],"OB_HeatExchanger_PlateCount":["OB_NumberOfPlates"],"OB_InstrumentTransformer_AccuracyClass":["OB_AccuracyClass"],"OB_InstrumentTransformer_TransformationRatio":["OB_TransformationRatio"],"OB_Luminaire_CatalogueNumber":["OB_CatalogueArticleNumber"],"OB_Luminaire_ColourRenderingIndex":["OB_ColourRenderingIndex"],"OB_Luminaire_EmergencyLightingType":["OB_EmergencySecurityLightingType"],"OB_Luminaire_IPRating":["OB_IPRating"],"OB_Luminaire_LightSourceCount":["OB_NumberOfLightSources"],"OB_Luminaire_LightSourceType":["OB_LampLightSourceType"],"OB_Luminaire_Placing":["OB_Placing"],"OB_Material_PermeanceVapour":["OB_VapourPermeance"],"OB_OverheadLine_SpanLength":["OB_SpanLength"],"OB_Panelboard_Main":["OB_MainBoard"],"OB_Parking_StallCount":["OB_ParkingStalls"],"OB_Parking_Use":["OB_ParkingUse"],"OB_PavementLayer_Function":["OB_LayerFunction"],"OB_PavementLayer_Mass":["OB_LayerMass"],"OB_PavementLayer_MassTotal":["OB_PavementLayer_Mass"],"OB_PavementLayer_MixSpecification":["OB_MixMaterialSpecification"],"OB_PavementLayer_Thickness":["OB_LayerThickness"],"OB_PavementLayer_Volume":["OB_LayerVolume"],"OB_Pavement_CurbType":["OB_CurbType"],"OB_Pavement_Marking":["OB_PavementMarking"],"OB_Pavement_RoughnessHandover":["OB_RoughnessIRIAtHandover"],"OB_Pavement_SlopeCross":["OB_CrossSlopePercent"],"OB_Pavement_Thickness":["OB_PavementThickness"],"OB_Pavement_Type":["OB_PavementType"],"OB_Pile_DiameterSection":["OB_DiameterSection"],"OB_Pile_InstallationRecord":["OB_InstallationRecord"],"OB_Pile_ResistanceAxialDesign":["OB_DesignAxialResistance"],"OB_Pipe_JointType":["OB_JointType"],"OB_Pipe_PressureWorking":["OB_WorkingPressureRating"],"OB_Platform_EdgeOffsetTrack":["OB_EdgeOffsetFromTrack"],"OB_Platform_HeightAboveRail":["OB_PlatformHeightAboveRail"],"OB_Platform_Length":["OB_PlatformLength"],"OB_Platform_TactileWarningSurface":["OB_TactileWarningSurface"],"OB_PlumbingFixture_BarrierFree":["OB_BarrierFreeFixture"],"OB_PlumbingFixture_FlowRate":["OB_FixtureFlowRate"],"OB_PlumbingFixture_FlushVolume":["OB_FlushVolume"],"OB_PlumbingFixture_LengthNominal":["OB_NominalLength"],"OB_PlumbingFixture_WidthNominal":["OB_NominalWidth"],"OB_PowerTransformer_CoolingClass":["OB_CoolingClass"],"OB_PowerTransformer_InsulatingLiquidVolume":["OB_InsulatingLiquidVolume"],"OB_PowerTransformer_PowerRatedByCoolingMode":["OB_RatedPowerByCoolingMode"],"OB_PowerTransformer_SoundPressureLevel":["OB_SoundPressureLevelDBA"],"OB_PowerTransformer_SwitchingImpulseLevel":["OB_SwitchingImpulseLevel"],"OB_PowerTransformer_TapChanger":["OB_TapChanger"],"OB_PowerTransformer_WindingVoltages":["OB_WindingVoltages"],"OB_Pump_BaseType":["OB_BaseType"],"OB_Pump_ConnectionSize":["OB_ConnectionSize"],"OB_Pump_DriveConnectionType":["OB_DriveConnectionType"],"OB_Pump_HeadDesign":["OB_DesignHead"],"OB_Pump_VariableFrequencyDrive":["OB_VariableFrequencyDrive"],"OB_Raceway_Cover":["OB_HasCover"],"OB_Raceway_FillRatio":["OB_FillRatioPercent"],"OB_Raceway_Type":["OB_TrayConduitType"],"OB_RailSignal_AspectCount":["OB_NumberOfLampsAspects"],"OB_RailSignal_DistanceSightingRequired":["OB_RequiredSightingDistance"],"OB_RailSignal_SpeedApproach":["OB_ApproachSpeed"],"OB_RailSignal_SpeedOnApproach":["OB_RailSignal_SpeedApproach"],"OB_RailSignal_Type":["OB_SignalType"],"OB_Ramp_ResistanceSlip":["OB_SlipResistance"],"OB_Rebar_Coating":["OB_BarCoating"],"OB_Rebar_Grade":["OB_ReinforcementGrade"],"OB_Rebar_Mass":["OB_Rebar_MassTotal"],"OB_Rebar_MassTotal":["OB_TotalMass"],"OB_Receptacle_Configuration":["OB_CSAConfiguration"],"OB_RetainingWall_Drainage":["OB_DrainageProvisions"],"OB_RetainingWall_System":["OB_WallSystem"],"OB_RightOfWay_LandRight":["OB_LandRight"],"OB_RightOfWay_LotNumber":["OB_LotNumber"],"OB_RightOfWay_VegetationClass":["OB_VegetationManagementClass"],"OB_RightOfWay_Width":["OB_RightOfWayWidth"],"OB_RoadBarrier_EndTerminal":["OB_EndTerminal"],"OB_RoadBarrier_Moveable":["OB_MoveableTemporary"],"OB_RoadBarrier_PostSpacing":["OB_PostSpacing"],"OB_RoadBarrier_SystemTestLevel":["OB_BarrierSystemTestLevel"],"OB_RoadBarrier_TransitionSection":["OB_TransitionSection"],"OB_Road_LaneWidth":["OB_LaneWidth"],"OB_Road_SpeedDesign":["OB_DesignSpeed"],"OB_Road_SpeedGeometricDesign":["OB_Road_SpeedDesign"],"OB_Roof_FramingSpacing":["OB_FramingSpacing"],"OB_Roof_MembraneSystem":["OB_RoofingMembraneSystem"],"OB_Roof_SolarReflectanceIndex":["OB_SolarReflectanceIndex"],"OB_Room_AirflowOutdoor":["OB_OutdoorAirVentilation"],"OB_Room_AreaFloorGross":["OB_GrossFloorArea"],"OB_Room_AreaProgram":["OB_ProgramArea"],"OB_Room_Classification":["OB_SpaceClassification"],"OB_Room_DepthWater":["OB_WaterDepth"],"OB_Room_FireGrowthRate":["OB_FireGrowthRate"],"OB_Room_FireLoadDensity":["OB_FireLoadDensity"],"OB_Room_IlluminanceMaintained":["OB_Room_IlluminanceRequired"],"OB_Room_IlluminanceRequired":["OB_RequiredIlluminance"],"OB_Room_OccupantLoad":["OB_OccupantLoad"],"OB_Room_SetPointCooling":["OB_CoolingSetPoint"],"OB_Room_SetPointHeating":["OB_HeatingSetPoint"],"OB_Room_Sleeping":["OB_SleepingRoom"],"OB_Room_Suite":["OB_SuiteId"],"OB_Room_Use":["OB_RoomUse"],"OB_Room_WidthClear":["OB_ClearWidth","OB_Room_ClearWidth"],"OB_Sign_Category":["OB_SignCategory"],"OB_Sign_Height":["OB_SignHeight"],"OB_Sign_Message":["OB_LegendMessage"],"OB_Sign_RetroreflectiveSheeting":["OB_RetroreflectiveSheeting"],"OB_Sign_StandardCode":["OB_StandardSignCode"],"OB_Sign_TactileBraille":["OB_TactileBraille"],"OB_Sign_Width":["OB_SignWidth"],"OB_Site_Area":["OB_LotArea_m2","OB_SiteArea"],"OB_Site_CoordinateReferenceSystem":["OB_CoordinateReferenceSystem"],"OB_Site_ElevationGrade":["OB_GradeElevation","OB_GradeElevation_mm"],"OB_Site_FireStationDriveTime":["OB_FireStationDriveTime"],"OB_Site_GeotechnicalReport":["OB_GeotechnicalReport"],"OB_Site_Identifier":["OB_SiteIdentifier"],"OB_Site_Municipality":["OB_Municipality"],"OB_Site_Region":["OB_ProvinceTerritory","OB_Site_ProvinceTerritory"],"OB_Site_SurveySourceDate":["OB_SurveySourceAndDate"],"OB_SmokeAlarm_Interconected":["OB_Interconected"],"OB_SmokeAlarm_Interconnected":["OB_Interconnected"],"OB_Sprinkler_HazardClassification":["OB_HazardClassification"],"OB_Sprinkler_KFactor":["OB_KFactor"],"OB_Sprinkler_Response":["OB_Response"],"OB_Sprinkler_ResponseTimeIndex":["OB_ResponseTimeIndex"],"OB_Sprinkler_TemperatureRating":["OB_TemperatureRating"],"OB_Sprinkler_Type":["OB_SprinklerType"],"OB_Stair_Headroom":["OB_Headroom"],"OB_Stair_NonSlipSurface":["OB_NonSlipSurface"],"OB_Stair_PartOfExit":["OB_PartOfAnExit"],"OB_Stair_ResistanceSlip":["OB_SlipResistance"],"OB_Structure_CorrosionProtection":["OB_CoatingCorrosionProtection"],"OB_Structure_DelegatedDesign":["OB_DelegatedDesign"],"OB_Structure_Span":["OB_Span"],"OB_Substation_BayDesignation":["OB_BayDesignation"],"OB_Substation_SingleLineDiagramReference":["OB_SingleLineDiagramReference"],"OB_Substation_VoltageControl":["OB_ControlVoltage"],"OB_SurgeArrester_VoltageOperatingContinuousMax":["OB_MaximumContinuousOperatingVoltage"],"OB_Switchgear_CurrentBreakingShortCircuitRated":["OB_ShortCircuitBreakingCurrent"],"OB_Switchgear_CurrentContinuousRated":["OB_RatedContinuousCurrent"],"OB_Switchgear_OperatingMechanism":["OB_OperatingMechanism"],"OB_TerminalUnit_AirflowRange":["OB_MinimumMaximumAirflow"],"OB_TerminalUnit_FanPowered":["OB_FanPowered"],"OB_TerminalUnit_InletSize":["OB_InletSize"],"OB_TerminalUnit_ReheatType":["OB_ReheatType"],"OB_Tower_FoundationType":["OB_LineFoundationType"],"OB_Tower_Height":["OB_StructureHeight"],"OB_Tower_LineAngle":["OB_LineAngle"],"OB_Tower_Type":["OB_LineStructureType"],"OB_Track_BallastDepth":["OB_BallastDepth"],"OB_Track_Ballasted":["OB_BallastedTrack"],"OB_Track_Cant":["OB_Cant"],"OB_Track_ContinuousWeldedRail":["OB_ContinuousWeldedRail"],"OB_Track_FasteningSystem":["OB_FasteningSystem"],"OB_Track_Gauge":["OB_TrackGauge"],"OB_Track_Identifier":["OB_TrackIdentifier"],"OB_Track_RailSection":["OB_RailSection"],"OB_Track_SpeedLine":["OB_LineSpeed"],"OB_Track_SpeedLineMax":["OB_Track_SpeedLine"],"OB_Track_TieSpacing":["OB_TieSpacing"],"OB_Track_TieType":["OB_TieSleeperType"],"OB_Transformer_Efficiency":["OB_EfficiencyPercent"],"OB_Transformer_ImpedanceShortCircuit":["OB_ShortCircuitImpedance"],"OB_Transformer_PowerApparentRated":["OB_RatedApparentPower"],"OB_Transformer_Type":["OB_Type"],"OB_Transformer_VectorGroup":["OB_VectorGroup"],"OB_Transformer_VoltagePrimary":["OB_PrimaryVoltage"],"OB_Transformer_VoltageSecondary":["OB_SecondaryVoltage"],"OB_Tunnel_DiameterInternal":["OB_InternalDiameter"],"OB_Tunnel_GasketWaterproofing":["OB_GasketWaterproofing"],"OB_Tunnel_LiningThickness":["OB_LiningThickness"],"OB_Tunnel_RingSegmentType":["OB_RingSegmentType"],"OB_Turnout_Hand":["OB_Hand"],"OB_Turnout_PointMachineCount":["OB_PointMachines"],"OB_Turnout_RadiusDiverging":["OB_DivergingRadius"],"OB_Turnout_SpeedDiverging":["OB_DivergingSpeed"],"OB_Turnout_SpeedDivergingMax":["OB_Turnout_SpeedDiverging"],"OB_Turnout_SwitchHeater":["OB_SwitchHeater"],"OB_Turnout_Type":["OB_TurnoutType"],"OB_Utility_BeddingClass":["OB_BeddingClass"],"OB_Utility_DepthCover":["OB_DepthOfCover"],"OB_Utility_PipeClass":["OB_PipeClass"],"OB_Utility_ServiceType":["OB_UtilityService"],"OB_Utility_StructureFromTo":["OB_FromToStructure"],"OB_Valve_BackflowPreventionType":["OB_BackflowPreventionType"],"OB_Valve_FlowCoefficient":["OB_FlowCoefficient"],"OB_Valve_Mechanism":["OB_ValveMechanism"],"OB_Valve_NormallyOpen":["OB_NormallyOpen"],"OB_Valve_Operation":["OB_Operation"],"OB_Valve_PressureWorkingTest":["OB_WorkingTestPressure"],"OB_View_DrawingSet":["OB_ViewSet"],"OB_View_Type":["OB_ViewType"],"OB_Wall_ExtendsToStructure":["OB_ExtendsToStructure"],"OB_Wall_FireRatingBaseJoint_min":["OB_FireRatingBaseJoint_min"],"OB_Wall_FireRatingHeadJoint_min":["OB_FireRatingHeadJoint_min"],"OB_Wall_FramingSpacing":["OB_FramingSpacing"],"OB_Wall_GypsumType":["OB_GypsumType"],"OB_Wall_SeparatesSuites":["OB_SeparatesSuites"],"OB_WaterHeater_CapacityStorage":["OB_StorageCapacity"],"OB_WaterHeater_RecoveryRate":["OB_RecoveryRate"],"OB_WaterHeater_SetPointStorage":["OB_StorageSetPoint"],"OB_Window_Egress":["OB_EgressWindow"],"OB_Window_ForcedEntryResistant":["OB_ForcedEntryResistant"],"OB_Window_OpeningClearArea":["OB_ClearOpeningArea","OB_Window_ClearOpeningArea"],"OB_Window_OpeningClearDimensionMin":["OB_ClearOpeningMinDimension","OB_Window_ClearOpeningMinDimension"],"OB_Window_OperationPartitioning":["OB_OperationPartitioning"],"OB_WiringDevice_GangCount":["OB_NumberOfGangs"],"OB_WiringDevice_GroundFaultProtected":["OB_GroundFaultProtected"],"OB_WiringDevice_SocketCount":["OB_NumberOfSockets"],"OB_WiringDevice_SwitchFunction":["OB_SwitchFunction"],"OB_Zone_Area":["OB_ZoneArea"],"OB_Zone_MemberSpaces":["OB_MemberSpaces"],"OB_Zone_Type":["OB_ZoneType"],"OB_Zoning_Bylaw":["OB_ZoningBylaw"],"OB_Zoning_DwellingUnitsMax":["OB_DwellingUnitsMax"],"OB_Zoning_DwellingUnitsMin":["OB_DwellingUnitsMin"],"OB_Zoning_HeightMax":["OB_HeightMax","OB_MaxBuildingHeight_m"],"OB_Zoning_LotCoverageMax":["OB_LotCoverageMax","OB_MaxLotCoverage_pct"],"OB_Zoning_LotCoverageMin":["OB_LotCoverageMin"],"OB_Zoning_SetbackFront":["OB_FrontSetback_m","OB_SetbackFront"],"OB_Zoning_SetbackRear":["OB_RearSetback_m","OB_SetbackRear"],"OB_Zoning_SetbackSide":["OB_SetbackSide","OB_SideSetback_m"],"OB_Zoning_StoreysMax":["OB_MaxStoreys","OB_StoreysMax"],"OB_Zoning_StoreysMin":["OB_StoreysMin"],"OB_Zoning_Uses":["OB_ZoneUses"],"OB_Zoning_Zone":["OB_ZoneCode"]};
  // LEGACY-NAMES-END
  const api = { VERSION, COLUMNS, read, build, ZONING_PARAMS, OLD_NAMES: LEGACY };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.OBCVim = api;
})(typeof self !== 'undefined' ? self : this);
