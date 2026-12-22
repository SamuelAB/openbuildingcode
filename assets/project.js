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
  const USES = [
    ['C', 'Homes', 'houses, suites, apartments, rooming houses'],
    ['D', 'Offices and services', 'offices, clinics without overnight stay, salons, banks'],
    ['E', 'Shops', 'stores, markets, showrooms'],
    ['F3', 'Low hazard industry', 'storage, workshops, parking garages'],
    ['F2', 'Medium hazard industry', 'repair garages, factories, warehouses'],
    ['A2', 'Assembly', 'restaurants, schools, churches, halls, daycares'],
    ['B3', 'Care', 'care homes, group homes with care'],
    ['F1', 'High hazard industry', 'spray painting, flammable liquids, grain']
  ];
  const PART9_USES = ['C', 'D', 'E', 'F2', 'F3'];
  function classify(a) {
    const why = [];
    if (!a.use) return { part: null, why: ['Choose what the building is used for.'] };
    if (!PART9_USES.includes(a.use)) why.push(`${(USES.find(u => u[0] === a.use) || [])[1] || a.use} is not a use Part 9 covers`);
    if (a.storeys > 3) why.push(`${a.storeys} storeys is more than 3`);
    if (a.area > 600) why.push(`a footprint of ${a.area} m² is more than 600 m²`);
    const missing = [a.storeys ? '' : 'the number of storeys', a.area ? '' : 'the footprint'].filter(Boolean);
    if (why.length) return { part: 3, why };
    if (missing.length) return { part: null, why: [`Add ${missing.join(' and ')} to decide.`] };
    return { part: 9, why: [`${a.storeys} storey${a.storeys > 1 ? 's' : ''}, ${a.area} m², and a use Part 9 covers`] };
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
    add('OB_Code_MajorOccupancy', a.use, 'text', 'typed', 'Major occupancy group');
    add('OB_Building_Area', a.area, 'number', 'typed', 'Footprint (building area)', 'm2');
    add('OB_Site_Area', a.lot, 'number', 'typed', 'Lot area', 'm2');
    add('OB_Building_StoreysAboveGrade', a.storeys, 'integer', 'typed', 'Storeys above ground');
    if (a.use === 'C') {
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

  const api = { USES, classify, build, toIfc, toRevitScript, toCsv, KEY };
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; return; }
  root.OBCProject = api;
  if (!document.getElementById('pj')) return; // other pages only use the functions above

  // ---------- the page ----------
  (async function () {
    const $ = s => document.querySelector(s);
    const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const get = u => fetch(u).then(r => r.ok ? r.json() : null).catch(() => null);
    const [dir, muni] = await Promise.all([get('data/codes-directory.json'), get('data/municipalities.json')]);
    const provs = (dir?.places || []).filter(p => p.kind === 'province' || p.kind === 'territory');
    const provName = Object.fromEntries(provs.map(p => [p.code, p.name]));
    const towns = (muni?.places || []).filter(t => t.id);
    let saved = {}; try { saved = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) { saved = {}; }
    const site = saved.site || {};
    const ans = Object.assign({ use: 'C', homes: 1, suite: false, storeys: 2, area: undefined, bedrooms: undefined, lot: undefined, sprinklered: false, combustible: true }, saved.answers || {});
    let ap = null;

    $('#pj-use').innerHTML = USES.map(([k, n, eg]) => `<option value="${k}">${esc(n)}: ${esc(eg)}</option>`).join('');
    const F = { use: $('#pj-use'), homes: $('#pj-homes'), suite: $('#pj-suite'), storeys: $('#pj-storeys'), area: $('#pj-area'), bedrooms: $('#pj-bedrooms'), lot: $('#pj-lot'), sprinklered: $('#pj-spr'), combustible: $('#pj-comb') };
    const show = () => { for (const k in F) { if (F[k].type === 'checkbox') F[k].checked = !!ans[k]; else F[k].value = ans[k] ?? ''; } };
    show();
    for (const k in F) F[k].addEventListener('change', () => {
      ans[k] = F[k].type === 'checkbox' ? F[k].checked : F[k].tagName === 'SELECT' ? F[k].value : (F[k].value === '' ? undefined : Number(F[k].value));
      render();
    });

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
      $('#pj-homes-row').hidden = ans.use !== 'C';
      $('#pj-suite-row').hidden = !(ans.use === 'C' && ans.homes === 2);
      const c = classify(ans);
      params = build(ans, site);
      try { localStorage.setItem(KEY, JSON.stringify({ site, answers: ans, params, saved: new Date().toISOString() })); } catch (e) { /* private mode */ }
      const rs = ap && (ap.rulesets || []).find(r => r.id === 'clear-code/nbc2020-part9');
      let h = `<div class="box ck-verdict ${c.part === 9 ? 'ok' : c.part === 3 ? 'miss' : ''}">
        <p class="lbl">Which rules apply</p>
        <h2>${c.part === 9 ? 'Part 9: the rules for houses and small buildings' : c.part === 3 ? 'Part 3: the rules for larger and higher-risk buildings' : 'Not decided yet'}</h2>
        <p>${esc(c.why.join('; '))}${c.part ? '.' : ''} ${c.part === 9 ? 'Part 9 is a set of ready-made answers: follow its sizes and spacings and no engineer has to prove fire safety or structure from scratch.' : c.part === 3 ? 'Part 3 needs an architect and engineers. The house checker on this site does not cover it yet.' : ''} <span class="ck-art">National code Division A 1.3.3.2. and 1.3.3.3.</span></p>
        ${ap ? `<p><b>${esc(site.town || ap.place.name)}:</b> ${esc(ap.ruleset_stack_label || ap.ruleset_stack)}.${rs && rs.why ? ' ' + esc(rs.why) : ''} <a href="find.html">Official sources</a>.</p>` : '<p class="fine">Add the address to see which edition of the code is in force and what the town changes.</p>'}
      </div>`;
      h += `<h2>3. Your OpenBEP project parameters</h2>
        <p>These ${params.length} facts describe the whole project. A model that carries them can be checked without anyone typing them again. The names come from the <a href="openbep.html">OpenBEP register</a>.</p>
        <div class="table-wrap"><table class="pj-params"><thead><tr><th>Parameter</th><th>Value</th><th>Filled from</th><th>What it is</th></tr></thead><tbody>
        ${params.map(p => `<tr><td><code>${esc(p.name)}</code></td><td><b>${esc(p.value === true ? 'Yes' : p.value === false ? 'No' : p.value)}</b>${p.unit ? ' ' + esc(p.unit === 'm2' ? 'm²' : p.unit) : ''}</td><td><span class="ck-from ${FROM[p.from][1]}">${FROM[p.from][0]}</span></td><td>${esc(p.label)}</td></tr>`).join('')}
        </tbody></table></div>
        <h2>4. Put them in your model</h2>
        <div class="pj-out">
          <div class="box"><p class="lbl">Revit</p><p>A short Python script that fills Project Information in the open model. Run it in pyRevit or RevitPythonShell, after loading OpenBEP's shared parameters.</p><p><button class="btn primary" id="pj-rvt">Download the Revit script</button></p><p class="fine">Not yet tested inside Revit. It changes only Project Information and lists any parameter it cannot find.</p></div>
          <div class="box"><p class="lbl">IFC model</p><p>Choose an IFC file and get it back with these parameters written on the building, in a property set named OpenBEP. Nothing is uploaded.</p><p><label class="btn primary" for="pj-ifc">Choose an IFC file</label><input type="file" id="pj-ifc" accept=".ifc" hidden></p><p class="fine" id="pj-ifc-say"></p></div>
          <div class="box"><p class="lbl">Any other program</p><p>The same values as a table or as data, for a spreadsheet, Dynamo, Archicad or your own tool.</p><p><button class="btn ghost" id="pj-csv">Table (CSV)</button> <button class="btn ghost" id="pj-json">Data (JSON)</button></p></div>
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
