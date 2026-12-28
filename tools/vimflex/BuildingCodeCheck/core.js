/* The building code check, without the page: read the model's columns out of VIM Flex's SQL tables, then run the same
   reader (vim.js), engine (engine.js) and rules (data.js) as the web checker, plus the OpenBEP presence count (presence.js).
   Kept apart from app.js so tools/test_vimflex.js can run exactly this path in Node. */
(function (root) {
  // COLUMNS key -> [SQL table, SQL column]; tables with an "index" column are filled by index, the others in row order
  const SQL = {
    catName: ['Categories', 'name'],
    elCat: ['Elements', 'categoryIndex'], elName: ['Elements', 'name'], elId: ['Elements', 'id'], elLevel: ['Elements', 'levelIndex'], elRoom: ['Elements', 'roomIndex'], elUid: ['Elements', 'uniqueId'],
    lvEl: ['Levels', 'elementIndex'], lvElev: ['Levels', 'elevation'], roomEl: ['Rooms', 'elementIndex'],
    fiEl: ['FamilyInstances', 'elementIndex'], fiType: ['FamilyInstances', 'familyTypeIndex'], fiFrom: ['FamilyInstances', 'fromRoomIndex'], fiTo: ['FamilyInstances', 'toRoomIndex'], ftEl: ['FamilyTypes', 'elementIndex'],
    pEl: ['Parameters', 'elementIndex'], pVal: ['Parameters', 'value'], pDesc: ['Parameters', 'parameterDescriptorIndex'],
    dName: ['ParameterDescriptors', 'name'], dType: ['ParameterDescriptors', 'parameterType'],
    dGuid: ['ParameterDescriptors', 'guid'], dShared: ['ParameterDescriptors', 'isShared'], dInst: ['ParameterDescriptors', 'isInstance'], dStorage: ['ParameterDescriptors', 'storageType'],
    sysEl: ['Systems', 'elementIndex'], esSys: ['ElementsInSystem', 'systemIndex'], esEl: ['ElementsInSystem', 'elementIndex']
  };
  const NO_INDEX = new Set(['FamilyInstances', 'Parameters', 'ElementsInSystem']);
  // read as text so a missing value stays '' (unknown) rather than -1
  const TEXT = new Set(['catName', 'elName', 'elUid', 'pVal', 'dName', 'dType', 'dGuid', 'dShared', 'dInst', 'dStorage']);

  // query(sql) -> Promise of a VIM Flex table ({ rowCount, column(name) -> { get(r) } }). Returns { cols, sql }.
  async function readColumns(query) {
    const byTable = {};
    for (const [k, [t, c]] of Object.entries(SQL)) (byTable[t] = byTable[t] || []).push([k, c]);
    const cols = {}, sql = [];
    for (const [t, list] of Object.entries(byTable)) {
      const keyed = !NO_INDEX.has(t);
      const q = `SELECT ${keyed ? '"index", ' : ''}${list.map(([, c]) => `"${c}"`).join(', ')} FROM ${t}${keyed ? ' ORDER BY "index"' : ''}`;
      sql.push(q);
      for (const [k] of list) cols[k] = [];
      // one query per table; if a column this Flex version lacks breaks it, ask for each column on its own
      let parts;
      try { parts = [[await query(q), list]]; } catch (e) {
        parts = [];
        for (const one of list) { const q1 = `SELECT ${keyed ? '"index", ' : ''}"${one[1]}" FROM ${t}${keyed ? ' ORDER BY "index"' : ''}`; try { parts.push([await query(q1), [one]]); } catch (_) { sql.push('-- not available: ' + t + '.' + one[1]); } }
      }
      for (const [tab, got] of parts) {
      if (!tab) continue;
      const ix = keyed ? tab.column('index') : null;
      for (const [k, c] of got) {
        const col = tab.column(c), out = cols[k], text = TEXT.has(k);
        if (!col) continue;
        for (let r = 0; r < tab.rowCount; r++) {
          let v = col.get(r);
          if (v === null || v === undefined) v = text ? '' : -1;
          else if (typeof v === 'bigint') v = Number(v);
          else if (text) v = String(v);
          out[ix ? Number(ix.get(r)) : r] = v;
        }
      }
      }
    }
    return { cols, sql };
  }

  function rulesetFor(data, place, engine) {
    // the national rules as they read in the model's province or territory, where its own values have been read (place.overlays)
    const doc = engine && engine.localize && place && (place.overlays || []).length ? engine.localize(data.subset, place.overlays).doc : data.subset;
    return { id: 'clear-code/nbc2020-part9', title: 'Clear Code: Part 9 houses and small buildings (pilot), rules with a named part of the design', code: 'NBC 2020', based_on: 'National Building Code of Canada 2020, Part 9 (pilot)', url: 'https://openbuildingcode.ca/data/code/nbc2020-part9.json', valid_here: place && place.valid_here || 'unknown', amended_articles: place ? place.changed : [], doc };
  }
  function zoningRuleset(data) {
    return data.zoning && { id: 'clear-code/zoning', title: 'Clear Code: zoning limits read from the model', code: 'Zoning', based_on: "The zone's by-law, as carried by the model's OpenBEP parameters", url: 'https://openbuildingcode.ca/data/code/zoning.json', valid_here: 'yes', doc: data.zoning };
  }

  // The province or territory a model names (OB_Site_Region: the ISO 3166-2 code CA-QC; older models say QC or Québec).
  const plain = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z]/g, '');
  function placeFor(project, places) {
    const p = plain(String(project && project.province || '').replace(/^\s*CA-/i, ''));
    if (!p || !places) return null;
    return Object.values(places).find(x => plain(x.id) === p || plain(x.name) === p || (x.id === 'QC' && p === 'quebec')) || null;
  }

  // cols -> { parsed, report, presence, quality, notes, advice }. advice (advice.js, with deps.OBCAdvice and the words in deps.labels): what to do about each failed or undecided check.
  // notes: what the place and the zoning mean for this check. Same engine call as assets/check.js: the place comes from the model's
  // OB_Site_Region and OB_Site_Municipality, and the articles that province changes are referred to a person.
  async function run(cols, fileName, deps) {
    const { OBCVim, OBCEngine, OBCPresence, data } = deps;
    const parsed = OBCVim.build(cols, fileName);
    // facts the model cannot hold but the project sheet does (the lot, so the yards): given by the caller, on the whole building
    const whole = parsed.elements.find(e => e.kind === 'home');
    if (deps.facts && whole) for (const [k, v] of Object.entries(deps.facts)) if (whole.facts[k] === undefined) { whole.facts[k] = v.value; (parsed.provenance[whole.id] = parsed.provenance[whole.id] || {})[k] = { from: 'typed', note: v.note }; }
    const pl = placeFor(parsed.project, data.places);
    const town = parsed.project && parsed.project.municipality && !/^(tbd|n\/a|default)$/i.test(parsed.project.municipality) ? parsed.project.municipality : '';
    const place = pl
      ? { id: pl.id, name: (town ? town + ', ' : '') + pl.name + ` (${pl.label}; the national rules are checked, and the articles ${pl.name} changes are referred to a person)`, ruleset_stack: pl.ruleset_stack, applies_url: `https://openbuildingcode.ca/api/v1/applies/${pl.id}.json`, as_of: pl.as_of }
      : { id: 'canada', name: 'Canada (National Building Code 2020, no local changes applied)', ruleset_stack: 'NBC2020' };
    const notes = [];
    if (pl && pl.valid_here !== 'yes') notes.push(`No ${pl.name} ruleset is encoded yet: the checker runs the national Part 9 rules. ${pl.why} Results that rest on those articles are marked "changed here" and the decision is "refer" until a person checks them against the ${pl.name} code.`);
    else if (!pl) notes.push('The model does not name its province or territory (OB_Site_Region), so it was checked against the national code with no local changes.');
    const rulesets = [rulesetFor(data, pl, OBCEngine)];
    const z = zoningRuleset(data);
    if (z) rulesets.push(z);
    if (z && !parsed.elements.some(e => e.kind === 'home' && e.facts.zone_code !== undefined)) notes.push('The model does not name its zone (OB_Zoning_Zone), so the zoning rules were not checked. Start a project (openbuildingcode.ca/project.html) fills the zone and its limits.');
    const report = await OBCEngine.check({ place, rulesets, elements: parsed.elements, created: deps.created });
    const presence = OBCPresence.presence(cols, data.groups, data.categories, data.statuses, OBCVim.OLD_NAMES);
    const quality = deps.OBCQuality && data.reference ? deps.OBCQuality.quality(cols, data.reference, OBCVim.OLD_NAMES) : null;
    const advice = deps.OBCAdvice ? deps.OBCAdvice.advise(report, parsed, cols, deps.labels) : null;
    return { parsed, report, presence, quality, notes, advice };
  }

  const api = { SQL, readColumns, run, rulesetFor, zoningRuleset, placeFor };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.OBCFlex = api;
})(typeof window !== 'undefined' ? window : globalThis);
