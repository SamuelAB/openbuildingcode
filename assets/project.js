/* Start a project (project.html).
   1. An address gives the town, the code in force, the zone and its limits, and the nearest fire station.
   2. A few questions about the building give its classification: which Part of the code applies.
   3. The answers are written out as OpenBEP project parameters: a values file, a script that fills them into
      Revit's Project Information, and straight into an IFC model. The house checker (check.html) reads them back.
   OBCProject.build / toIfc / toRevitScript are also usable from Node (tools and tests). */
(function (root) {
  'use strict';
  const KEY = 'obc-project';

  // Which Part of the national code applies (NBC 2020 Division A 1.3.3.2. and 1.3.3.3.):
  // Part 9 covers buildings of 3 storeys or less, 600 m2 or less in building area, used for
  // homes (C), offices and services (D), shops (E) or medium and low hazard industry (F2, F3).
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // [group, name, examples, icon, colour]. Icons are 24 x 24 line drawings.
  const USES = [
    ['C', 'Homes', 'houses, suites, apartments, rooming houses', '<path d="M3 11 12 4l9 7"/><path d="M5 10v10h14V10"/><path d="M10 20v-6h4v6"/>', '#2C7A4B'],
    ['D', 'Offices and services', 'offices, clinics without overnight stay, salons, banks', '<rect x="5" y="3" width="14" height="18"/><path d="M9 7h2M13 7h2M9 11h2M13 11h2M9 15h2M13 15h2"/>', '#1C55C9'],
    ['E', 'Shops', 'stores, markets, showrooms', '<path d="M3 9l2-5h14l2 5"/><path d="M3 9c0 2 3 2 3 0 0 2 3 2 3 0 0 2 3 2 3 0 0 2 3 2 3 0 0 2 3 2 3 0 0 2 3 2 3 0"/><path d="M5 11v9h14v-9"/><path d="M9 20v-5h4v5"/>', '#9A6A00'],
    ['F3', 'Low hazard industry', 'storage, workshops, parking garages', '<path d="M3 20V9l9-5 9 5v11"/><path d="M7 20v-7h10v7"/><path d="M7 16h10"/>', '#5A6662'],
    ['F2', 'Medium hazard industry', 'repair garages, factories, warehouses', '<path d="M3 20V10l5 3v-3l5 3v-3l5 3V4h3v16z"/><path d="M7 17h2M12 17h2"/>', '#7A4E9C'],
    ['B4', 'Home-type care', 'small care homes run like a household', '<path d="M3 11 12 4l9 7"/><path d="M5 10v10h14V10"/><path d="M12 17.5c-2.5-1.6-3.6-2.9-3.6-4.2 0-1 .8-1.8 1.8-1.8.7 0 1.4.4 1.8 1 .4-.6 1.1-1 1.8-1 1 0 1.8.8 1.8 1.8 0 1.3-1.1 2.6-3.6 4.2z"/>', '#B8400E'],
    ['A', 'Assembly', 'restaurants, schools, churches, halls, daycares', '<circle cx="7" cy="8" r="2"/><circle cx="17" cy="8" r="2"/><circle cx="12" cy="6" r="2"/><path d="M3 19c0-3 2-5 4-5s4 2 4 5M13 19c0-3 2-5 4-5s4 2 4 5M8 13c1-2.500 2.500-3.500 4-3.500s3 1 4 3.500"/>', '#B8400E'],
    ['B', 'Care, treatment or detention', 'hospitals, nursing homes, jails', '<path d="M3 18v-8M3 14h18v4M21 18v-6a3 3 0 0 0-3-3h-7v5"/><circle cx="7" cy="11" r="1.600"/>', '#B8400E'],
    ['F1', 'High hazard industry', 'spray painting, flammable liquids, grain', '<path d="M12 3c1 4 5 5 5 10a5 5 0 0 1-10 0c0-2 1-3 2-4 0 2 1 3 2 3 0-3-1-5 1-9z"/>', '#B8400E']
  ];
  const USE = Object.fromEntries(USES.map(u => [u[0], u]));
  const icon = (k, size) => `<svg class="pj-ic" viewBox="0 0 24 24" width="${size || 26}" height="${size || 26}" fill="none" stroke="currentColor" stroke-width="1.600" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${(USE[k] || [])[3] || ''}</svg>`;
  const PART9_USES = ['C', 'D', 'E', 'F2', 'F3', 'B4'];
  const OLD_USE = { A2: 'A', B3: 'B' };
  const M2_PER_FT2 = 0.09290304;
  // answers saved by the first version of this page held one use
  const usesOf = a => { const u = Array.isArray(a.uses) ? a.uses : a.use ? [a.use] : []; return USES.map(x => x[0]).filter(k => u.map(x => OLD_USE[x] || x).includes(k)); };
  const list = xs => xs.length < 2 ? xs.join('') : xs.slice(0, -1).join(', ') + ' and ' + xs[xs.length - 1];
  function classify(a) {
    const why = [], notes = [], uses = usesOf(a);
    if (!uses.length) return { part: null, uses, why: ['Choose what the building is used for'], notes };
    const out = uses.filter(u => !PART9_USES.includes(u));
    if (out.length) why.push(`${list(out.map(u => USE[u][1].toLowerCase()))} ${out.length > 1 ? 'are' : 'is'} not a use Part 9 covers${uses.length > 1 ? ', and one such use puts the whole building under Part 3' : ''}`);
    if (a.storeys > 3) why.push(`${a.storeys} storeys is more than 3`);
    if (a.area > 600) why.push(`a footprint of ${Math.round(a.area)} m² is more than 600 m²`);
    const missing = [a.storeys ? '' : 'the number of storeys', a.area ? '' : 'the footprint'].filter(Boolean);
    if (why.length) return { part: 3, uses, why, notes };
    if (uses.length > 1) {
      notes.push('A building with more than one use is classified under all of them. Part 9 asks for a fire-rated separation between different uses (Subsection 9.10.9.).');
      notes.push('A use that takes 10% or less of a storey can be ignored when the fire ratings of floors are set, unless it is medium hazard industry (Article 9.10.2.4.).');
    }
    if (uses.includes('F2') && uses.includes('C') && a.homes > 1) notes.push(`Part 9 allows only one home in a medium hazard industrial building (Article 9.10.9.14.). You entered ${a.homes}.`);
    if (missing.length) return { part: null, uses, why: [`Add ${missing.join(' and ')} to decide`], notes };
    return { part: 9, uses, why: [`${a.storeys} storey${a.storeys > 1 ? 's' : ''}, ${Math.round(a.area)} m², and ${uses.length > 1 ? 'uses' : 'a use'} Part 9 covers`], notes };
  }

  /* figure(answers) → a drawing of the building as stacked floors beside the largest building Part 9 covers
     (3 storeys, 600 m² footprint), with a typical house and a person for scale. */
  function figure(a) {
    const uses = usesOf(a), st = Math.max(1, Math.min(a.storeys || 2, 40)), area = a.area || 110, H = 3, guess = !a.area || !a.storeys;
    const side = Math.sqrt(area), LIM = Math.sqrt(600);
    const pts = [];
    const P = (x, y, z) => { const q = [+((x - y) * 0.866).toFixed(2), +((x + y) * 0.5 - z).toFixed(2)]; pts.push(q); return q; };
    const poly = (ps, cls, style) => `<polygon points="${ps.map(q => q.join(',')).join(' ')}" class="${cls}"${style ? ` style="${style}"` : ''}/>`;
    const box = (cx, cy, s, z0, z1, cls, col) => {
      const h = s / 2, st2 = col ? `--c:${col}` : '';
      return poly([P(cx - h, cy + h, z0), P(cx + h, cy + h, z0), P(cx + h, cy + h, z1), P(cx - h, cy + h, z1)], cls + ' l', st2)
        + poly([P(cx + h, cy - h, z0), P(cx + h, cy + h, z0), P(cx + h, cy + h, z1), P(cx + h, cy - h, z1)], cls + ' r', st2)
        + poly([P(cx - h, cy - h, z1), P(cx + h, cy - h, z1), P(cx + h, cy + h, z1), P(cx - h, cy + h, z1)], cls + ' t', st2);
    };
    // which use sits on which floor: other uses at the bottom, homes above (only an example of how they might stack)
    const low = uses.filter(u => u !== 'C'), hasC = uses.includes('C');
    const floorUse = i => { if (!uses.length) return null; if (!hasC) return low[Math.min(i, low.length - 1)]; if (!low.length) return 'C'; return i < Math.min(low.length, st - 1) ? low[i] : 'C'; };
    // three things in a row, to the same scale: a typical house, your building, the largest building Part 9 covers
    const HOUSE = 10.5, GAP = 5;
    const half = v => v * 0.866; // half the width a square of side v takes on the screen
    let cx = half(HOUSE); const at = [cx]; cx += half(HOUSE) + GAP + half(side); at.push(cx); cx += half(side) + GAP + half(LIM); at.push(cx);
    const C = i => [at[i] / 1.732, -at[i] / 1.732]; // a centre that lands at screen x = at[i], on the same ground line
    let g = '';
    g += box(...C(0), HOUSE, 0, 3, 'pj-ghost') + box(...C(0), HOUSE, 3, 6, 'pj-ghost');
    for (let i = 0; i < st; i++) { const u = floorUse(i); g += box(...C(1), side, i * H, (i + 1) * H, 'pj-fl' + (guess ? ' guess' : ''), u ? USE[u][4] : ''); }
    for (let i = 0; i < 3; i++) g += box(...C(2), LIM, i * H, (i + 1) * H, 'pj-limbox');
    // a person 1.7 m tall in front of your building
    const f = P(C(1)[0] + side / 2 + 1.2, C(1)[1] + side / 2 + 1.2, 0);
    g += `<g class="pj-man"><circle cx="${f[0]}" cy="${(f[1] - 1.55).toFixed(2)}" r=".28"/><path d="M${f[0]} ${(f[1] - 1.25).toFixed(2)}v.75m-.35-.5h.7m-.35 .5l-.3 .5m.3-.5l.3 .5"/></g>`;
    const ys0 = pts.map(q => q[1]), xs0 = pts.map(q => q[0]);
    const x0 = Math.min(...xs0) - 1, w = Math.max(...xs0) - x0 + 1, fs = +(w / 52).toFixed(2), base = Math.max(...ys0) + fs * 1.6;
    const y0 = Math.min(...ys0) - 1, h = base + fs * 1.9 - y0;
    const ft2 = v => Math.round(v / M2_PER_FT2 / 10) * 10;
    const txt = (x, y, t, cls) => `<text x="${x.toFixed(2)}" y="${y.toFixed(2)}" font-size="${fs}" class="${cls}" text-anchor="middle">${t}</text>`;
    const two = (i, t1, t2, cls) => txt(at[i], base, t1, 'pj-t ' + cls + ' b') + txt(at[i], base + fs * 1.25, t2, 'pj-t ' + cls);
    g += two(0, 'Typical house', '2 storeys, 110 m²', '');
    g += two(1, 'Your building', guess ? 'add storeys and footprint' : `${st} storey${st > 1 ? 's' : ''}, ${Math.round(area)} m²`, 'you');
    g += two(2, 'Largest Part 9 building', '3 storeys, 600 m²', 'lim');
    const over = (a.storeys > 3 || a.area > 600);
    const alt = `Drawing: ${guess ? 'a placeholder building' : `your building of ${st} storeys and ${Math.round(area)} m²`} between a typical house and the largest building Part 9 covers, 3 storeys and 600 m², all to the same scale.${over ? ' Your building is larger than Part 9 covers.' : ''}`;
    const key = uses.map(u => `<span class="pj-key" style="--c:${USE[u][4]}"><i></i>${esc(USE[u][1])}</span>`).join('');
    return `<figure class="pj-fig"><svg viewBox="${x0.toFixed(1)} ${y0.toFixed(1)} ${w.toFixed(1)} ${h.toFixed(1)}" role="img" aria-label="${esc(alt)}">${g}</svg>
      <figcaption>${key}${key ? ' ' : ''}<span class="fine">All three are drawn to the same scale, with a person beside yours. 600 m² is about ${ft2(600).toLocaleString('en-CA')} ft², a square about 24.5 m (80 ft) on each side.${uses.length > 1 ? ' The floors are coloured as one way the uses might stack.' : ''}</span></figcaption></figure>`;
  }

  /* build(answers, site) → the OpenBEP project parameters.
     Each: { name, value, type: text|yesno|integer|number, unit, from: typed|address|zoning|worked-out, label }
     Names follow the OpenBEP register on this site (data/openbep-register.json); tools/test_project_names.js fails on
     any other name. builtin: the Revit built-in it fills instead of an OpenBEP parameter. */
  const LOC = 'Project Base Point / Survey Point (latitude, longitude)';
  function build(a, site) {
    const out = [], s = site || {}, z = (s.zoning && s.zoning.status === 'found' && s.zoning.facts) || {};
    const add = (name, value, type, from, label, unit, builtin) => { if (value !== undefined && value !== null && value !== '') out.push({ name, value, type, from, label, ...(unit ? { unit } : {}), ...(builtin ? { builtin } : {}) }); };
    add('Project Address', s.address, 'text', 'typed', 'Site address', undefined, 'Project Address');
    add('OB_Site_Municipality', s.town, 'text', 'address', 'City or town that issues the permit');
    add('OB_Site_Region', s.region || s.province, 'text', 'address', 'Province or territory (ISO 3166-2 code)');
    // Latitude and longitude are Revit's own site location (Manage > Location), not OpenBEP parameters: the register
    // says to use the built-in rather than copy it (data/openbep/needs.json, builtin_to_add). IFC: IfcSite.RefLatitude.
    add('Latitude', s.lat, 'number', 'address', 'Latitude of the site (Revit site location)', 'degrees', LOC);
    add('Longitude', s.lon, 'number', 'address', 'Longitude of the site (Revit site location)', 'degrees', LOC);
    add('OB_Code_Applicable', s.code, 'text', 'address', 'Building code in force');
    const c = classify(a);
    add('OB_Code_Part', c.part ? 'Part ' + c.part : undefined, 'text', 'worked-out', 'Part of the code that applies');
    const uses = usesOf(a);
    add('OB_Code_MajorOccupancy', uses.join(', '), 'text', 'typed', uses.length > 1 ? 'Major occupancy groups (' + uses.map(u => USE[u][1].toLowerCase()).join(', ') + ')' : 'Major occupancy group' + (uses[0] ? ' (' + USE[uses[0]][1].toLowerCase() + ')' : ''));
    add('OB_Building_Area', a.area, 'number', 'typed', 'Footprint (building area)', 'm2');
    add('OB_Site_Area', a.lot, 'number', 'typed', 'Lot area', 'm2');
    add('OB_Building_StoreysAboveGrade', a.storeys, 'integer', 'typed', 'Storeys above ground');
    if (uses.includes('C')) {
      add('OB_Building_DwellingUnits', a.homes, 'integer', 'typed', 'Homes in the building');
      add('OB_Building_SecondarySuite', a.homes === 2 ? !!a.suite : false, 'yesno', 'typed', 'One of the homes is a secondary suite');
      add('OB_Room_OccupantLoad', a.bedrooms ? a.bedrooms * 2 : undefined, 'number', 'worked-out', 'People the building is designed for (two per bedroom)');
    }
    add('OB_Code_Sprinklered', !!a.sprinklered, 'yesno', 'typed', 'Sprinklers throughout');
    add('OB_Assembly_CombustibleConstruction', a.combustible === undefined ? undefined : !!a.combustible, 'yesno', 'typed', 'Wood or other combustible structure');
    const zv = k => z[k] && z[k].value;
    add('OB_Zoning_Zone', zv('zone'), 'text', 'zoning', 'Zoning zone of the lot');
    add('OB_Zoning_Bylaw', s.zoning && s.zoning.bylaw && (s.zoning.bylaw.name || s.zoning.bylaw.title), 'text', 'zoning', 'Zoning by-law');
    // zoning limits, named as in the OpenBEP register (OB_Zoning_HeightMax, OB_Zoning_StoreysMax, OB_Zoning_SetbackSide...)
    add('OB_Zoning_Uses', typeof zv('uses') === 'string' ? zv('uses') : undefined, 'text', 'zoning', 'Uses the zone allows, as the by-law writes them');
    add('OB_Zoning_DwellingUnitsMin', zv('units_min'), 'integer', 'zoning', 'Fewest homes the zone allows');
    add('OB_Zoning_DwellingUnitsMax', zv('units_max'), 'integer', 'zoning', 'Most homes the zone allows');
    add('OB_Zoning_HeightMax', zv('height_max_m'), 'number', 'zoning', 'Height the zone allows', 'm');
    add('OB_Zoning_StoreysMin', zv('storeys_min'), 'integer', 'zoning', 'Fewest storeys the zone allows');
    add('OB_Zoning_StoreysMax', zv('storeys_max'), 'integer', 'zoning', 'Storeys the zone allows');
    add('OB_Zoning_SetbackFront', zv('front_setback_min_m'), 'number', 'zoning', 'Front setback, at least', 'm');
    add('OB_Zoning_SetbackSide', zv('side_setback_min_m'), 'number', 'zoning', 'Side setback, at least', 'm');
    add('OB_Zoning_SetbackRear', zv('rear_setback_min_m'), 'number', 'zoning', 'Rear setback, at least', 'm');
    add('OB_Zoning_LotCoverageMin', zv('coverage_min_pct'), 'number', 'zoning', 'Share of the lot a building must cover, at least', '%');
    add('OB_Zoning_LotCoverageMax', zv('coverage_max_pct'), 'number', 'zoning', 'Share of the lot a building may cover', '%');
    const f = s.fire && s.fire.status === 'found' && s.fire.nearest;
    add('OB_Site_FireStationDriveTime', f && f.minutes, 'number', 'address', 'Drive time from the nearest fire station', 'min');
    return out;
  }

  // ---------- into an IFC file: a property set named OpenBEP on the building ----------
  const G64 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_$';
  const guid = () => { let s = G64[Math.floor(Math.random() * 4)]; for (let i = 0; i < 21; i++) s += G64[Math.floor(Math.random() * 64)]; return s; };
  const ifcStr = v => "'" + String(v).replace(/\\/g, '\\\\').replace(/'/g, "''").replace(/[^\x20-\x7e]/g, ch => '\\X2\\' + ch.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0') + '\\X0\\') + "'";
  const ifcVal = p => p.type === 'yesno' ? `IFCBOOLEAN(${p.value ? '.T.' : '.F.'})` : p.type === 'integer' ? `IFCINTEGER(${Math.round(p.value)})` : p.type === 'number' ? `IFCREAL(${Number(p.value).toString().includes('.') ? p.value : p.value + '.'})` : `IFCTEXT(${ifcStr(p.value)})`;
  function toIfc(text, params) {
    const b = /#(\d+)\s*=\s*IFCBUILDING\s*\(\s*'[^']*'\s*,\s*(#\d+|\$)/i.exec(text);
    if (!b) throw new Error('This IFC file has no building (IfcBuilding) to attach the project parameters to.');
    const end = text.lastIndexOf('ENDSEC;');
    if (end < 0) throw new Error('This does not look like a complete IFC file.');
    let max = 0; const re = /^\s*#(\d+)\s*=/gm; let m;
    while ((m = re.exec(text))) { const n = +m[1]; if (n > max) max = n; }
    // an earlier OpenBEP project set written by this page is replaced, not doubled
    text = text.replace(/^#\d+\s*=\s*IFC(PROPERTYSINGLEVALUE|PROPERTYSET|RELDEFINESBYPROPERTIES)\([^\n]*\/\*obc-project\*\/[^\n]*\r?\n/gm, '');
    const end2 = text.lastIndexOf('ENDSEC;');
    const TAG = ' /*obc-project*/';
    const lines = [], ids = [];
    for (const p of params.filter(p => p.builtin !== LOC)) { const id = ++max; ids.push('#' + id); lines.push(`#${id}=IFCPROPERTYSINGLEVALUE(${ifcStr(p.name)},${ifcStr(p.label || '')},${ifcVal(p)},$);${TAG}`); }
    const ps = ++max; lines.push(`#${ps}=IFCPROPERTYSET('${guid()}',${b[2]},'OpenBEP','Project parameters written by openbuildingcode.ca',(${ids.join(',')}));${TAG}`);
    lines.push(`#${++max}=IFCRELDEFINESBYPROPERTIES('${guid()}',${b[2]},$,$,(#${b[1]}),#${ps});${TAG}`);
    return text.slice(0, end2) + lines.join('\n') + '\n' + text.slice(end2);
  }

  // ---------- into Revit: a Python script for pyRevit or RevitPythonShell ----------
  function toRevitScript(params, title) {
    const py = v => typeof v === 'boolean' ? (v ? 'True' : 'False') : typeof v === 'number' ? String(v) : 'u' + JSON.stringify(String(v));
    const rows = params.map(p => `    (${py(p.name)}, ${py(p.value)}, ${py(p.unit || '')}),`).join('\n');
    return `# -*- coding: utf-8 -*-
# OpenBEP project parameters for: ${String(title || 'this project').replace(/[\r\n]/g, ' ')}
# Written by openbuildingcode.ca/project.html
#
# What it does: fills the project parameters below into Project Information of the open Revit model.
# How to run it: paste it into pyRevit (RevitPythonShell works too) with the model open.
# It only fills parameters that already exist in the model. Load OpenBEP's shared parameters first,
# bound to Project Information. Parameters it cannot find are listed at the end, and nothing else is changed.
import math
from Autodesk.Revit.DB import Transaction, StorageType, UnitUtils
try:
    from Autodesk.Revit.DB import UnitTypeId
    UNITS = {'m': UnitTypeId.Meters, 'm2': UnitTypeId.SquareMeters}
except ImportError:  # Revit 2020 and older
    UNITS = {}

VALUES = [
${rows}
]

doc = __revit__.ActiveUIDocument.Document
info = doc.ProjectInformation
done, missing = [], []
t = Transaction(doc, 'OpenBEP project parameters')
t.Start()
for name, value, unit in VALUES:
    if name == 'Project Address':
        info.Address = value
        done.append(name)
        continue
    if name in ('Latitude', 'Longitude'):  # Revit's own site location, in radians
        loc = doc.SiteLocation
        if name == 'Latitude':
            loc.Latitude = math.radians(value)
        else:
            loc.Longitude = math.radians(value)
        done.append(name)
        continue
    p = info.LookupParameter(name)
    if p is None or p.IsReadOnly:
        missing.append(name)
        continue
    st = p.StorageType
    if st == StorageType.String:
        p.Set(u'Yes' if value is True else u'No' if value is False else unicode(value))
    elif st == StorageType.Integer:
        p.Set(int(value))  # yes/no parameters are integers in Revit: 1 or 0
    elif st == StorageType.Double:
        v = float(value)
        if unit in UNITS:
            try:
                if UnitUtils.IsMeasurableSpec(p.Definition.GetDataType()):
                    v = UnitUtils.ConvertToInternalUnits(v, UNITS[unit])
            except Exception:
                pass
        p.Set(v)
    else:
        missing.append(name)
        continue
    done.append(name)
t.Commit()
print('Filled %d project parameters: %s' % (len(done), ', '.join(done)))
if missing:
    print('Not in this model (add them as shared parameters on Project Information): %s' % ', '.join(missing))
`;
  }
  const toCsv = params => 'Parameter,Value,Unit,Filled from,Meaning\n' + params.map(p => [p.name, p.value === true ? 'Yes' : p.value === false ? 'No' : p.value, p.unit || '', p.from, p.label].map(x => /[",\n]/.test(String(x)) ? '"' + String(x).replace(/"/g, '""') + '"' : x).join(',')).join('\n') + '\n';

  const api = { USES, classify, build, figure, usesOf, toIfc, toRevitScript, toCsv, KEY };
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; return; }
  root.OBCProject = api;
  if (!document.getElementById('pj')) return; // other pages only use the functions above

  // ---------- the page ----------
  (async function () {
    const $ = s => document.querySelector(s);
    const get = u => fetch(u).then(r => r.ok ? r.json() : null).catch(() => null);
    const [dir, muni] = await Promise.all([get('data/codes-directory.json'), get('data/municipalities.json')]);
    const provs = (dir?.places || []).filter(p => p.kind === 'province' || p.kind === 'territory');
    const provName = Object.fromEntries(provs.map(p => [p.code, p.name]));
    const towns = (muni?.places || []).filter(t => t.id);
    let saved = {}; try { saved = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) { saved = {}; }
    const site = saved.site || {};
    const ans = Object.assign({ uses: ['C'], area_unit: 'm2', homes: 1, suite: false, storeys: 2, area: undefined, bedrooms: undefined, lot: undefined, sprinklered: false, combustible: true }, saved.answers || {});
    let ap = null;

    ans.uses = usesOf(ans); delete ans.use;
    $('#pj-uses').innerHTML = USES.map(([k, n, eg, , col]) => `<label class="pj-use" style="--c:${col}"><input type="checkbox" value="${k}"${ans.uses.includes(k) ? ' checked' : ''}>${icon(k)}<span><b>${esc(n)}</b><small>${esc(eg)}</small></span></label>`).join('');
    $('#pj-uses').addEventListener('change', () => { ans.uses = [...document.querySelectorAll('#pj-uses input:checked')].map(i => i.value); render(); });
    // a number outside the box's own limits (a negative area, 0 storeys) counts as not answered
    const inRange = el => { const v = el.value === '' ? NaN : Number(el.value); return isFinite(v) && !(el.min !== '' && v < +el.min) && !(el.max !== '' && v > +el.max) ? v : undefined; };
    const F = { homes: $('#pj-homes'), suite: $('#pj-suite'), storeys: $('#pj-storeys'), bedrooms: $('#pj-bedrooms'), lot: $('#pj-lot'), sprinklered: $('#pj-spr'), combustible: $('#pj-comb') };
    for (const k in F) { if (F[k].type === 'checkbox') F[k].checked = !!ans[k]; else F[k].value = ans[k] ?? ''; }
    // every keystroke counts: nobody should have to press Enter to see the answer
    // ('input' only: a second redraw on 'change' would replace a button in the middle of a click)
    for (const k in F) for (const ev of ['input']) F[k].addEventListener(ev, () => {
      ans[k] = F[k].type === 'checkbox' ? F[k].checked : inRange(F[k]);
      render();
    });
    // footprint in square metres or square feet; the parameter is always written in m²
    const A = $('#pj-area'), AU = $('#pj-area-unit');
    const shownArea = () => ans.area === undefined ? '' : ans.area_unit === 'ft2' ? Math.round(ans.area / M2_PER_FT2) : +ans.area.toFixed(1);
    AU.value = ans.area_unit === 'ft2' ? 'ft2' : 'm2'; A.value = shownArea();
    const readArea = () => { const v = inRange(A); ans.area = v === undefined ? undefined : ans.area_unit === 'ft2' ? +(v * M2_PER_FT2).toFixed(1) : v; render(); };
    A.addEventListener('input', readArea);
    AU.addEventListener('change', () => { ans.area_unit = AU.value; A.value = shownArea(); render(); });

    async function applies(id) {
      let a = await get(`api/v1/applies/${encodeURIComponent(id)}.json`);
      if (!a && id.includes('-')) a = await get(`api/v1/applies/${encodeURIComponent(id.split('-')[0])}.json`);
      return a;
    }
    async function setPlace(id) {
      site.place = id; ap = id ? await applies(id) : null;
      site.code = ap ? (ap.ruleset_stack_label || ap.ruleset_stack) : undefined;
    }
    if (window.BCZoning) BCZoning.attach($('#pj-addr'), async hit => {
      const m = BCZoning.matchTown(hit, towns);
      site.address = hit.label; site.lat = +(+hit.lat).toFixed(5); site.lon = +(+hit.lon).toFixed(5);
      if (!m) { $('#pj-site').innerHTML = '<p class="fine">We could not place that address in a Canadian city or town. The parameters below leave the town out.</p>'; site.town = site.province = site.region = undefined; site.zoning = site.fire = null; await setPlace(null); return render(); }
      site.town = m.town.name; site.province = provName[m.town.prov] || m.town.prov; site.region = 'CA-' + m.town.prov;
      $('#pj-site').innerHTML = `<p class="ck-busy" role="status"><span class="ck-spin" aria-hidden="true"></span>Asking ${esc(m.town.name)}'s zoning map and finding the nearest fire station…</p>`;
      const [z, f] = await Promise.all([BCZoning.lookup(m.town.id, hit.lat, hit.lon), BCZoning.fire ? BCZoning.fire(hit.lat, hit.lon) : null, setPlace(m.town.id)]);
      site.zoning = z; site.fire = f;
      $('#pj-site').innerHTML = BCZoning.card(z, { address: hit.label, town: m.town, how: m.how, km: m.km }) + (f && BCZoning.fireCard ? BCZoning.fireCard(f, { address: hit.label }) : '');
      render();
    });
    // a zone typed on the zoning card (cities with no open zoning data, such as Montréal)
    document.addEventListener('bczoning', e => { site.zoning = e.detail; render(); });
    if (site.address) { $('#pj-addr').value = site.address; if (site.place) await setPlace(site.place); }

    const FROM = { typed: ['you answered', 'user'], address: ['from the address', 'ifc'], zoning: ['from the zoning map', 'ifc'], 'worked-out': ['worked out', 'derived'] };
    const dl = (name, text, type) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: type || 'text/plain' })); a.download = name; a.click(); };
    const slug = () => (site.address || 'project').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'project';
    let params = [];

    function render() {
      const hasC = ans.uses.includes('C');
      $('#pj-homes-row').hidden = !hasC;
      $('#pj-suite-row').hidden = !(hasC && ans.homes === 2);
      $('#pj-area-say').textContent = ans.area ? (ans.area_unit === 'ft2' ? `= ${Math.round(ans.area)} m²` : `= ${Math.round(ans.area / M2_PER_FT2).toLocaleString('en-CA')} ft²`) : '';
      $('#pj-fig').innerHTML = figure(ans);
      const c = classify(ans);
      params = build(ans, site);
      try { localStorage.setItem(KEY, JSON.stringify({ site, answers: ans, params, saved: new Date().toISOString() })); } catch (e) { /* private mode */ }
      const rs = ap && (ap.rulesets || []).find(r => r.id === 'clear-code/nbc2020-part9');
      let h = `<div class="box ck-verdict ${c.part === 9 ? 'ok' : c.part === 3 ? 'miss' : ''}">
        <p class="lbl">Which rules apply</p>
        <h2>${c.part === 9 ? 'Part 9: the <a href="code.html">rules for houses and small buildings</a>' : c.part === 3 ? 'Part 3: the rules for larger and higher-risk buildings' : 'Not decided yet'}</h2>
        <p>${esc(c.why.join('; '))}. ${c.part === 9 ? 'Part 9 is a set of ready-made answers: follow its sizes and spacings and no engineer has to prove fire safety or structure from scratch.' : c.part === 3 ? 'Part 3 needs an architect and engineers. The house checker on this site does not cover it yet.' : ''} <span class="ck-art">National code Division A 1.3.3.2. and 1.3.3.3.</span></p>
        ${c.notes.length ? `<ul class="pj-notes">${c.notes.map(n => `<li>${esc(n)}</li>`).join('')}</ul>` : ''}
        ${ap ? `<p><b>${esc(site.town || ap.place.name)}:</b> ${esc(ap.ruleset_stack_label || ap.ruleset_stack)}.${rs && rs.why ? ' ' + esc(rs.why) : ''} <a href="find.html">Official sources</a>.</p>` : '<p class="fine">Add the address to see which edition of the code is in force and what the town changes.</p>'}
      </div>`;
      h += `<h2>3. Your OpenBEP project parameters</h2>
        <p>These ${params.length} facts describe the whole project. A model that carries them can be checked without anyone typing them again. The names come from the <a href="openbep.html">OpenBEP register</a>.</p>
        <div class="table-wrap"><table class="pj-params"><thead><tr><th>Parameter</th><th>Value</th><th>Filled from</th><th>What it is</th></tr></thead><tbody>
        ${params.map(p => `<tr><td><code>${esc(p.name)}</code></td><td><b>${esc(p.value === true ? 'Yes' : p.value === false ? 'No' : p.value)}</b>${p.unit ? ' ' + esc(p.unit === 'm2' ? 'm²' : p.unit) : ''}</td><td><span class="ck-from ${FROM[p.from][1]}">${FROM[p.from][0]}</span></td><td>${esc(p.label)}</td></tr>`).join('')}
        </tbody></table></div>
        <h2>4. Put them in your model</h2>
        <div class="pj-out">
          <div class="box"><p class="lbl"><svg class="ic" aria-hidden="true" width="20" height="20"><use href="assets/icons.svg#i-model"/></svg>Revit</p><p>A short Python script that fills Project Information in the open model. Run it in pyRevit or RevitPythonShell, after loading OpenBEP's shared parameters.</p><p><button class="btn primary" id="pj-rvt">Download the Revit script</button></p><p class="fine">Not yet tested inside Revit. It changes only Project Information and lists any parameter it cannot find.</p></div>
          <div class="box"><p class="lbl"><svg class="ic" aria-hidden="true" width="20" height="20"><use href="assets/icons.svg#i-cube"/></svg>IFC model</p><p>Choose an IFC file and get it back with these parameters written on the building, in a property set named OpenBEP. Nothing is uploaded.</p><p><label class="btn primary" for="pj-ifc">Choose an IFC file</label><input type="file" id="pj-ifc" accept=".ifc" hidden></p><p class="fine" id="pj-ifc-say"></p></div>
          <div class="box"><p class="lbl"><svg class="ic" aria-hidden="true" width="20" height="20"><use href="assets/icons.svg#i-cube"/></svg>VIM model</p><p>A VIM file is exported from Revit, so there is nothing more to do: run the Revit script, export to VIM, and the parameters travel inside the file on Project Information. The <a href="check.html">checker</a> reads them from there.</p><p class="fine">Have a VIM file made before this? Open it in the checker on this browser and it uses this project's answers anyway.</p></div>
          <div class="box"><p class="lbl"><svg class="ic" aria-hidden="true" width="20" height="20"><use href="assets/icons.svg#i-grid"/></svg>Any other program</p><p>The same values as a table or as data, for a spreadsheet, Dynamo, Archicad or your own tool.</p><p><button class="btn ghost" id="pj-csv">Table (CSV)</button> <button class="btn ghost" id="pj-json">Data (JSON)</button></p></div>
        </div>
        <h2>5. Check the model</h2>
        <p>The <a href="check.html">house checker</a> on this browser now knows this project: it will use this place and what you declared here, and colour the model in 3D by rule passed or broken. <a class="btn primary" href="check.html">Check a model</a></p>`;
      $('#pj-out').innerHTML = h;
      $('#pj-rvt').addEventListener('click', () => dl(`openbep-project-${slug()}.py`, toRevitScript(params, site.address)));
      $('#pj-csv').addEventListener('click', () => dl(`openbep-project-${slug()}.csv`, toCsv(params), 'text/csv'));
      $('#pj-json').addEventListener('click', () => dl(`openbep-project-${slug()}.json`, JSON.stringify({ format: 'openbep-project/1', made_by: 'https://openbuildingcode.ca/project.html', site: { address: site.address, place: site.place }, parameters: params }, null, 1), 'application/json'));
      $('#pj-ifc').addEventListener('change', e => {
        const f = e.target.files[0]; if (!f) return;
        const fr = new FileReader();
        fr.onload = () => { try { dl(f.name.replace(/\.ifc$/i, '') + '-openbep.ifc', toIfc(fr.result, params)); $('#pj-ifc-say').textContent = `Wrote ${params.length} parameters into ${f.name}. The new file is in your downloads.`; } catch (err) { $('#pj-ifc-say').textContent = err.message; } };
        fr.readAsText(f);
      });
    }
    render();
  })();
})(typeof self !== 'undefined' ? self : this);
