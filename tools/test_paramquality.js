// Tests for the OpenBEP parameter quality check (tools/vimflex/BuildingCodeCheck/paramquality.js).
// Synthetic descriptor and value columns, one seeded problem per kind, plus clean controls that must stay clean.
// Run: node tools/test_paramquality.js
const path = require('path');
const { quality, norm, lev } = require(path.join(__dirname, 'vimflex/BuildingCodeCheck/paramquality.js'));
const { OLD_NAMES } = require(path.join(__dirname, 'vimflex/BuildingCodeCheck/vim.js'));
const ref = require(path.join(__dirname, '../data/openbep/reference.json')).params;

let fails = 0, n = 0;
const ok = (c, m) => { n++; if (!c) { fails++; console.log('FAIL ' + m); } };
const FT = 304.8;
const G = name => ref[name].guid;

// descriptors: [name, type, guid, shared, instance]
const D = [
  ['OB_Stair_Headroom', 'Length', G('OB_Stair_Headroom'), true, true],            // 0 clean control
  ['OB_Code_MajorOccupancy', 'Text', G('OB_Code_MajorOccupancy'), true, true],  // 1 values: one good, one not allowed
  ['OB_Room_Sleeping', 'YesNo', G('OB_Room_Sleeping'), true, true],     // 2 clean, value 0 (No) is not a placeholder
  ['OB_Room_Use', 'Text', '', false, true],                            // 3 not-shared
  ['OB_Room_OccupantLoad', 'Number', '9f2c0e1a-0000-4000-8000-000000000001', true, true], // 4 wrong-guid
  ['Smoke Alarm Linked', 'YesNo', G('OB_SmokeAlarm_Interconnected'), true, true],   // 5 renamed (OpenBEP GUID under another name)
  ['OB_Head_room', 'Length', '1b2c0e1a-0000-4000-8000-000000000002', true, true],   // 6 near-miss of OB_Stair_Headroom
  ['OB_Window_OpeningClearArea', 'Text', G('OB_Window_OpeningClearArea'), true, false],          // 7 wrong-type (Text, should be area)
  ['OB_Guard_InfillOpeningMax', 'Length', G('OB_Guard_InfillOpeningMax'), true, true],         // 8 instance-type (OpenBEP: type)
  ['Fire Rating', 'Text', '', false, false],                          // 9 built-in, pattern
  ['Obstruction Height', 'Length', '', false, true],                  // 10 not OpenBEP, must be ignored
  ['Comments', 'Text', '', false, true]                               // 11 Revit's own, ignored
];
const cols = { dName: [], dType: [], dGuid: [], dShared: [], dInst: [], dStorage: [], pEl: [], pVal: [], pDesc: [] };
for (const [nm, t, g, s, i] of D) { cols.dName.push(nm); cols.dType.push(t); cols.dGuid.push(g); cols.dShared.push(String(s)); cols.dInst.push(String(i)); cols.dStorage.push(''); }
const val = (el, d, v) => { cols.pEl.push(el); cols.pDesc.push(d); cols.pVal.push(v); };
val(100, 0, (2100 / FT) + '|2100 mm');      // headroom fine
val(101, 0, '|');                            // empty
val(102, 0, '0|0 mm');                       // placeholder 0
val(103, 0, (-50 / FT) + '|-50 mm');         // out of range (min 0)
val(200, 1, 'C|C');                          // allowed
val(201, 1, 'Residential|Residential');      // not-allowed
val(202, 1, 'TBD|TBD');                      // placeholder
val(300, 2, '0|No');                         // YESNO 0 is a real No
val(301, 2, '1|Yes');
val(400, 3, 'Bedroom|Bedroom');              // allowed value on a not-shared parameter
val(900, 9, '1 h|1 h');                      // pattern ok
val(901, 9, '60 minutes|60 minutes');        // bad-pattern
val(1000, 10, '0|0 mm');                     // ignored parameter, no findings

const q = quality(cols, ref, OLD_NAMES);
const P = name => q.params.find(p => p.name === name) || { problems: [] };
const kinds = name => P(name).problems.map(p => p.kind).sort().join(',');
const prob = (name, kind) => P(name).problems.find(p => p.kind === kind);

ok(kinds('OB_Stair_Headroom') === 'empty,near-miss,out-of-range,placeholder', 'OB_Stair_Headroom kinds: ' + kinds('OB_Stair_Headroom'));
ok(prob('OB_Stair_Headroom', 'empty').elements.join() === '101', 'empty element 101');
ok(prob('OB_Stair_Headroom', 'placeholder').elements.join() === '102', 'placeholder element 102');
ok(prob('OB_Stair_Headroom', 'out-of-range').elements.join() === '103', 'out-of-range element 103');
ok(prob('OB_Stair_Headroom', 'near-miss').values[0].value === 'OB_Head_room', 'near-miss names OB_Head_room');
ok(kinds('OB_Code_MajorOccupancy') === 'not-allowed,placeholder', 'occupancy kinds: ' + kinds('OB_Code_MajorOccupancy'));
ok(prob('OB_Code_MajorOccupancy', 'not-allowed').elements.join() === '201', 'not-allowed element 201 only');
ok(kinds('OB_Room_Sleeping') === '', 'sleeping room clean: ' + kinds('OB_Room_Sleeping'));
ok(kinds('OB_Room_Use') === 'not-shared', 'room use not-shared: ' + kinds('OB_Room_Use'));
ok(kinds('OB_Room_OccupantLoad') === 'wrong-guid', 'occupant load wrong-guid: ' + kinds('OB_Room_OccupantLoad'));
ok(kinds('OB_SmokeAlarm_Interconnected') === 'renamed', 'renamed: ' + kinds('OB_SmokeAlarm_Interconnected'));
ok(kinds('OB_Window_OpeningClearArea') === 'wrong-type', 'wrong-type: ' + kinds('OB_Window_OpeningClearArea'));
ok(kinds('OB_Guard_InfillOpeningMax') === 'instance-type', 'instance-type: ' + kinds('OB_Guard_InfillOpeningMax'));
ok(kinds('Fire Rating') === 'bad-pattern', 'fire rating: ' + kinds('Fire Rating'));
ok(prob('Fire Rating', 'bad-pattern').elements.join() === '901', 'bad-pattern element 901');
ok(!q.params.some(p => /Obstruction|Comments/.test(p.name)), 'non-OpenBEP names ignored');
ok(q.limits.length === 0, 'no limits when GUIDs and types are present');
ok(q.summary.setup === 6 && q.summary.values === 6, 'summary ' + JSON.stringify(q.summary));

// A model made before OpenBEP's subject-first names is told the new name (written in two pieces so openbep_rename.py leaves it).
const oldName = 'OB_' + 'Headroom';
const qo = quality({ dName: [oldName], dType: ['Length'], dGuid: ['1b2c0e1a-0000-4000-8000-000000000003'], dShared: ['true'], dInst: ['true'], dStorage: [''], pEl: [1], pVal: ['1|1'], pDesc: [0] }, ref, OLD_NAMES);
ok(qo.params.length === 1 && qo.params[0].name === 'OB_Stair_Headroom' && /older OpenBEP name/.test(qo.params[0].problems[0].text), 'a retired name points to the new one: ' + JSON.stringify(qo.params));
ok(ref.OB_Site_Region.pattern && new RegExp(ref.OB_Site_Region.pattern).test('CA-QC'), 'OB_Site_Region takes the ISO 3166-2 code');

// A file with no GUIDs and one data type (like the IFC-built sample house): say so, do not flag sharing or types.
const flat = { dName: ['OB_Stair_Headroom', 'OB_Code_MajorOccupancy'], dType: ['Text', 'Text'], dGuid: ['', ''], dShared: ['false', 'false'], dInst: ['true', 'true'], dStorage: ['', ''], pEl: [1], pVal: ['2100|2100'], pDesc: [0] };
const qf = quality(flat, ref);
ok(qf.limits.length === 3, 'three limits for a flat file: ' + qf.limits.join(' | '));
ok(!qf.params.some(p => p.problems.some(x => /shared|guid|type/.test(x.kind))), 'no sharing, type or instance-type findings in a flat file');

// An IFC conversion through VIM's converter: types mostly blank, storage all 0, everything marked "type".
const ifc = { dName: ['OB_Stair_Headroom', 'OB_Code_MajorOccupancy', 'OB_Room_Sleeping', 'Area', 'Name'], dType: ['', '', '', 'Double', 'String'], dGuid: ['', '', '', '', ''], dShared: ['false', 'false', 'false', 'false', 'false'], dInst: ['false', 'false', 'false', 'false', 'false'], dStorage: [0, 0, 0, 0, 0], pEl: [1], pVal: ['2100|2100'], pDesc: [0] };
const qi = quality(ifc, ref);
ok(qi.limits.length === 3 && /no data type/.test(qi.limits.join()), 'IFC file: three limits, types mostly blank: ' + qi.limits.join(' | '));
ok(!qi.params.some(p => p.problems.some(x => /shared|guid|type/.test(x.kind))), 'IFC file: no storage-type or instance-type findings');

// helpers
ok(norm('OB_Head_room') === 'headroom' && norm('Obstruction') === 'obstruction', 'norm strips only an OB_ prefix');
ok(lev('headroom', 'headrom', 2) === 1 && lev('abc', 'xyzxyz', 2) === 3, 'lev');

console.log(`${n - fails}/${n} paramquality checks passed`);
process.exit(fails ? 1 : 0);
