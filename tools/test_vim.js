#!/usr/bin/env node
// Checks the VIM reader (assets/vim.js): read() from a .vim file and build() from columns a host already has
// (the VIM Flex workflow gets them in SQL) give the same report, and OpenBEP project parameters are read.
// Run: node tools/test_vim.js
const fs = require('fs'), path = require('path'), assert = require('assert');
const root = path.join(__dirname, '..');
global.self = global; require(path.join(root, 'assets/vendor/vim-format.js'));
const OBCVim = require(path.join(root, 'assets/vim.js'));
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const strip = r => { const o = { ...r }; delete o.ms; return JSON.stringify(o); };

(async () => {
  // 1. the sample house: read() and build() on the same columns, passed as plain arrays the way SQL returns them
  const file = path.join(root, 'data/examples/sample-house-openbep.vim');
  const b = fs.readFileSync(file), buffer = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
  const fromFile = await OBCVim.read(buffer, 'sample.vim', {});
  const V = global.VimFormat, doc = await V.VimDocument.createFromBfast(new V.BFast({ buffer }));
  const cols = {};
  for (const [k, t, c] of OBCVim.COLUMNS) {
    const a = (doc[t] && doc[t]['getAll' + c]) ? (await doc[t]['getAll' + c]()) || [] : [];
    cols[k] = Array.from(a, v => v === null || v === undefined ? (typeof a[0] === 'string' ? '' : -1) : v);
  }
  const fromCols = OBCVim.build(cols, 'sample.vim', {});
  ok(strip(fromFile) === strip(fromCols), 'build() on plain-array columns gives the same report as read()');
  ok(fromFile.elements.length > 0 && fromFile.counts.stairs > 0, 'the sample house has elements and stairs');
  ok(fromFile.provenance[fromFile.elements[0].id] !== undefined, 'every report carries provenance');
  const g = Object.values(fromFile.provenance).map(p => p.group).find(Boolean);
  ok(g && g.from === 'obc' && [...OBCVim.OLD_NAMES.OB_Code_MajorOccupancy, 'OB_Code_MajorOccupancy'].some(x => g.note.includes(x)), 'the group comes from the major occupancy in the sample (which still carries the older name)');

  // 2. a model with only a Project Information element: OpenBEP project parameters set the building facts
  const P = [['OB_Code_MajorOccupancy', 'Group C', 'Text'], ['OB_Building_DwellingUnits', '2', 'Integer'], ['OB_Building_SecondarySuite', '1', 'YesNo'],
    ['OB_Building_StoreysAboveGrade', '2', 'Integer'], ['OB_Building_Area', '120', 'Number'], ['OB_Site_Municipality', 'Montréal', 'Text'], ['OB_Site_Region', 'QC', 'Text']];
  const syn = {
    catName: ['Project Information', 'Rooms'], elCat: [0, 1], elName: ['Project Information', 'Living'], elId: [1, 2], elLevel: [-1, -1], elRoom: [-1, -1], elUid: ['a', 'b'],
    pEl: [...P.map(() => 0), 1], pDesc: [...P.map((_, i) => i), P.length], pVal: [...P.map(p => p[1]), 'F2'],
    dName: [...P.map(p => p[0]), 'OB_Code_MajorOccupancy'], dType: [...P.map(p => p[2]), 'Text']
  };
  const r = OBCVim.build(syn, 'syn.vim', {});
  ok(r.project.municipality === 'Montréal' && r.project.province === 'QC', 'municipality and province come from the project');
  ok(r.project.address === undefined, 'facts the project does not give stay out');
  const pv = Object.assign({}, ...Object.values(r.provenance));
  ok(pv.group && /on the project/.test(pv.group.note), 'Project Information wins over a room that says F2: ' + JSON.stringify(pv.group));
  const home = r.elements.find(x => x.kind === 'home').facts;
  ok(home.group === 'C' && home.dwelling_units === 2 && home.secondary_suite === true && home.storeys === 2 && home.building_area === 120, 'project parameters set the building facts: ' + JSON.stringify(home));
  // 2a. a wall's fire rating: OpenBEP's minutes first, then Revit's Fire Rating, then the older text name
  const wall = p => { const k = Object.keys(p); const w = OBCVim.build({ catName: ['Walls'], elCat: [0], elName: ['W'], elId: [1], elLevel: [-1], elRoom: [-1], elUid: ['a'],
    pEl: [0, ...k.map(() => 0)], pDesc: [k.length, ...k.map((_, i) => i)], pVal: ['1|Yes', ...k.map(x => p[x])], dName: [...k, 'OB_Assembly_FireCompartmentBoundary'], dType: [...k.map(() => 'Text'), 'YesNo'] }, 'wall.vim', {});
    return w.elements.find(x => x.kind === 'separation').facts.fire_rating; };
  ok(wall({ OB_Element_FireResistanceRating_min: '60|60', 'Fire Rating': '2 h|2 h' }) === 60 && wall({ 'Fire Rating': '1 h|1 h' }) === 60 && wall({ ['OB_' + 'FireResistanceRating']: '45 min|45 min' }) === 45, 'a wall fire rating is read from the minutes, Revit\'s Fire Rating or the older name');
  // 2b. a model made before OpenBEP's subject-first names is still read, with a warning. The old names are written
  // in two pieces so that tools/openbep_rename.py leaves them alone.
  const O = n => 'OB_' + n;
  const PO = [[O('DwellingUnits'), '3', 'Integer'], [O('Municipality'), 'Laval', 'Text']];
  const old = OBCVim.build({ catName: ['Project Information', 'Rooms'], elCat: [0, 1], elName: ['Project Information', 'Den'], elId: [1, 2], elLevel: [-1, -1], elRoom: [-1, -1], elUid: ['a', 'b'],
    roomEl: [-1, 1], pEl: [0, 0, 1], pDesc: [0, 1, 2], pVal: ['3', 'Laval', '1'], dName: [...PO.map(p => p[0]), O('SleepingRoom')], dType: [...PO.map(p => p[2]), 'YesNo'] }, 'old.vim', {});
  ok(old.project.municipality === 'Laval' && old.elements.find(x => x.kind === 'home').facts.dwelling_units === 3, 'older names are still read');
  ok(old.warnings.some(w => /older OpenBEP names/.test(w) && w.includes(O('DwellingUnits') + ' to OB_Building_DwellingUnits') && w.includes(O('Municipality') + ' to OB_Site_Municipality')), 'the report names each old name and its new name: ' + JSON.stringify(old.warnings));
  ok(!r.warnings.some(w => /older OpenBEP names/.test(w)), 'a model with the new names gets no old-name warning');
  // 3. rooms: OB_Room_Sleeping and OB_Room_Use win over the room name; the name is only a fallback (with a warning)
  const rm = {
    catName: ['Rooms'], elCat: [0, 0, 0], elName: ['Den', 'Bedroom 2', 'Bedroom 3'], elId: [11, 12, 13], elLevel: [-1, -1, -1], elRoom: [-1, -1, -1], elUid: ['d', 'e', 'f'],
    roomEl: [0, 1, 2], pEl: [0, 1], pDesc: [0, 1], pVal: ['1', 'Office'], dName: ['OB_Room_Sleeping', 'OB_Room_Use'], dType: ['YesNo', 'Text']
  };
  const rr = OBCVim.build(rm, 'rooms.vim', {});
  const beds = rr.elements.filter(x => x.facts && x.facts.bedroom).map(x => x.label).sort();
  ok(JSON.stringify(beds) === '["Bedroom 3","Den"]', 'OB_Room_Sleeping makes the Den a bedroom, OB_Room_Use=Office overrides the name "Bedroom 2", and "Bedroom 3" falls back to its name: ' + JSON.stringify(beds));
  ok(rr.warnings.some(w => /1 of 3 rooms have no OB_Room_Use/.test(w)), 'a room read from its name is flagged: ' + JSON.stringify(rr.warnings));
  // 4. OpenBEP names win over the older fact names, and a Revit Length (feet) becomes mm
  const st = {
    catName: ['Stairs'], elCat: [0, 0], elName: ['Stair A', 'Stair B'], elId: [21, 22], elLevel: [-1, -1], elRoom: [-1, -1], elUid: ['s1', 's2'],
    pEl: [0, 0, 0, 1, 1], pDesc: [0, 1, 2, 0, 2], pVal: ['14', '6.5|6\' - 6"', '1900', '13', '1950'],
    dName: ['Actual Number of Risers', 'OB_Stair_Headroom', 'headroom'], dType: ['Integer', 'Length', 'Number']
  };
  const sr = OBCVim.build(st, 'stairs.vim', {});
  const hr = sr.elements.filter(x => x.kind === 'stair').map(x => x.facts.headroom);
  ok(JSON.stringify(hr) === '[1981.2,1950]', 'OB_Stair_Headroom (6.5 ft = 1981.2 mm) wins over headroom; the old name still works alone: ' + JSON.stringify(hr));
  const hp = Object.values(sr.provenance).map(x => x.headroom).filter(Boolean)[0];
  ok(hp && /OB_Stair_Headroom/.test(hp.note), 'the note names the OpenBEP parameter: ' + JSON.stringify(hp));
  // 5. a bedroom window (area on the type, in ft2), two interconnected alarms, and values that do not fit
  //    elements: 0 room, 1 window, 2 window type, 3-4 alarms, 5 alarm type, 6 stair
  const bw = {
    catName: ['Rooms', 'Windows', 'Fire Alarm Devices', 'Stairs'], elCat: [0, 1, 1, 2, 2, 2, 3], elName: ['Bedroom', 'W1', 'Casement', 'Smoke Alarm', 'Smoke Alarm', 'Smoke Alarm', 'Stair'],
    elId: [1, 2, 3, 4, 5, 6, 7], elLevel: [-1, -1, -1, -1, -1, -1, -1], elRoom: [-1, 0, -1, 0, -1, -1, -1], elUid: ['r', 'w', 'wt', 'a1', 'a2', 'at', 's'],
    roomEl: [0], fiEl: [1, 3, 4], fiType: [0, 1, 1], ftEl: [2, 5],
    pEl: [0, 2, 2, 3, 4, 6, 6], pDesc: [0, 1, 2, 3, 3, 4, 5], pVal: ['1', '4.0|0.37 m²', 'TBD', '1|Yes', 'Maybe', '14', 'TBD'],
    dName: ['OB_Room_Sleeping', 'OB_Window_OpeningClearArea', 'OB_Window_OpeningClearDimensionMin', 'OB_SmokeAlarm_Interconnected', 'Actual Number of Risers', 'OB_Stair_Headroom'],
    dType: ['YesNo', 'Area', 'Text', 'YesNo', 'Integer', 'Text']
  };
  const br = OBCVim.build(bw, 'bedroom.vim', {});
  const bed = br.elements.find(x => x.kind === 'bedroom' || (x.facts && x.facts.bedroom && x.facts.window_opening_area !== undefined));
  ok(bed && bed.facts.window_opening_area === 0.372, 'OB_Window_OpeningClearArea on the window type, 4 ft2, becomes 0.372 m2: ' + JSON.stringify(bed && bed.facts));
  ok(bed && bed.facts.window_opening_min_side === undefined, 'OB_Window_OpeningClearDimensionMin = "TBD" is left out, not passed on as text');
  const stf = br.elements.find(x => x.kind === 'stair');
  ok(stf && stf.facts.headroom === undefined, 'OB_Stair_Headroom = "TBD" is left out of the stair');
  ok(br.warnings.some(w => /OB_Window_OpeningClearDimensionMin = "TBD"/.test(w)) && br.warnings.some(w => /OB_Stair_Headroom = "TBD"/.test(w)), 'and each bad value is reported: ' + JSON.stringify(br.warnings));
  const hm = br.elements.find(x => x.kind === 'home').facts;
  ok(hm.alarms_interconnected === undefined, 'one alarm says Yes and one says "Maybe", so interconnection is not assumed: ' + hm.alarms_interconnected);
  bw.pVal[4] = '1|Yes';
  const hm2 = OBCVim.build(bw, 'bedroom.vim', {}).elements.find(x => x.kind === 'home').facts;
  ok(hm2.alarms_interconnected === true, 'with OB_SmokeAlarm_Interconnected = Yes on both alarms they are interconnected');
  // 6. a footprint typed as a Revit Area is stored in square feet, whatever the project shows
  const ar = OBCVim.build({ ...syn, pVal: syn.pVal.map((x, i) => i === 4 ? '1754.5|163 m²' : x), dType: syn.dType.map((x, i) => i === 4 ? 'Area' : x) }, 'area.vim', {});
  ok(ar.elements.find(x => x.kind === 'home').facts.building_area === 163, 'OB_Building_Area stored as 1754.5 square feet is 163 m2: ' + ar.elements.find(x => x.kind === 'home').facts.building_area);
  // 7. a corridor shared by several homes is not the hallway that serves a home's bedrooms
  const hallAlarm = use => { const names = ['Project Information', 'Level 1', 'Bedroom', 'Corridor', 'Smoke Alarm'];
    const b7 = OBCVim.build({ catName: ['Project Information', 'Levels', 'Rooms', 'Fire Alarm Devices'], elCat: [0, 1, 2, 2, 3], elName: names, elId: [1, 2, 3, 4, 5], elLevel: [-1, -1, 0, 0, 0], elRoom: [-1, -1, -1, -1, 0], elUid: ['a', 'b', 'c', 'd', 'e'],
      lvEl: [1], lvElev: [0], roomEl: [2, 3], fiEl: [4], fiType: [-1], pEl: [0, 2, 3], pDesc: [0, 1, 1], pVal: ['8', 'Bedroom', use], dName: ['OB_Building_DwellingUnits', 'OB_Room_Use'], dType: ['Integer', 'Text'] }, 'hall.vim', {});
    return b7.elements.find(x => x.kind === 'storey').facts.alarm_between_bedrooms; };
  ok(hallAlarm('Hallway') === false && hallAlarm('Public corridor') === undefined, 'no alarm in a home\'s own hallway counts against it, a public corridor does not: ' + hallAlarm('Hallway') + ', ' + hallAlarm('Public corridor'));
  // an empty model does not throw
  const e = OBCVim.build({}, 'empty.vim', {});
  ok(e.counts.entities === 0 && e.elements.every(x => x.kind === 'home'), 'an empty model gives only the building itself');
  console.log('test_vim: ' + n + ' checks pass');
})().catch(e => { console.error(e.message || e); process.exit(1); });
