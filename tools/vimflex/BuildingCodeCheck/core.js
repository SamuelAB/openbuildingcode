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

  function rulesetFor(data) {
    return { id: 'clear-code/nbc2020-part9', title: 'Clear Code: Part 9 houses and small buildings (pilot), rules with a named part of the design', code: 'NBC 2020', based_on: 'National Building Code of Canada 2020, Part 9 (pilot)', url: 'https://openbuildingcode.ca/data/code/nbc2020-part9.json', valid_here: 'unknown', amended_articles: [], doc: data.subset };
  }

  // cols -> { parsed, report, presence }. Same engine call as assets/check.js, with no place lookup yet (NBC 2020).
  async function run(cols, fileName, deps) {
    const { OBCVim, OBCEngine, OBCPresence, data } = deps;
    const parsed = OBCVim.build(cols, fileName);
    const report = await OBCEngine.check({
      place: { id: 'canada', name: 'Canada (National Building Code 2020, no local changes applied)', ruleset_stack: 'NBC2020' },
      rulesets: [rulesetFor(data)],
      elements: parsed.elements,
      created: deps.created
    });
    const presence = OBCPresence.presence(cols, data.groups, data.categories, data.statuses);
    const quality = deps.OBCQuality && data.reference ? deps.OBCQuality.quality(cols, data.reference) : null;
    return { parsed, report, presence, quality };
  }

  const api = { SQL, readColumns, run, rulesetFor };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.OBCFlex = api;
})(typeof window !== 'undefined' ? window : globalThis);
