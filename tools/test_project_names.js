#!/usr/bin/env node
// Every parameter the project page (assets/project.js) writes must be one the OpenBEP register knows, with the same
// name and data type, so a model filled from project.html passes the OpenBEP check and the checks find their facts.
// Built-ins (Project Address, the site location) must be listed in the register as built-ins.
// Run: node tools/test_project_names.js
const path = require('path'), assert = require('assert');
const root = path.join(__dirname, '..');
const P = require(path.join(root, 'assets/project.js'));
const reg = require(path.join(root, 'data/openbep-register.json'));
const ref = require(path.join(root, 'data/openbep/reference.json')).params;
const known = new Map(reg.params.map(p => [p.name, p]));
const z = v => ({ value: v });
const site = {
  address: '4365 rue Fabre, Montréal', town: 'Montréal', province: 'Quebec', lat: 45.53097, lon: -73.57391, code: 'NBC 2020 as changed by Quebec',
  zoning: { status: 'found', bylaw: { title: '01-277' }, facts: { zone: z('0390'), uses: z('H.2-4'), units_min: z(2), units_max: z(8), height_max_m: z(12.5), storeys_min: z(3), storeys_max: z(3), front_setback_min_m: z(0), side_setback_min_m: z(1.5), rear_setback_min_m: z(3), coverage_min_pct: z(30), coverage_max_pct: z(70) } },
  fire: { status: 'found', nearest: { minutes: 3.2 } }
};
const params = P.build({ use: 'C', homes: 8, storeys: 3, area: 163, bedrooms: 16, lot: 420, sprinklered: false, combustible: true }, site);
const TYPES = { text: ['TEXT'], integer: ['INTEGER'], number: ['NUMBER', 'LENGTH', 'AREA'], yesno: ['YESNO'] };
let n = 0;
for (const p of params) {
  if (p.builtin) { assert.ok(known.has(p.builtin) && /builtin/.test(known.get(p.builtin).status), `${p.name} fills the built-in "${p.builtin}", which the register must list`); n++; continue; }
  const r = known.get(p.name);
  assert.ok(r, `${p.name} is written by project.js but is not in the OpenBEP register`);
  assert.ok(ref[p.name], `${p.name} is not in data/openbep/reference.json (run node tools/openbep_reference.js --proposed-only)`);
  const t = ref[p.name].type || r.type;
  assert.ok(!t || TYPES[p.type].includes(t), `${p.name}: project.js writes a ${p.type}, the register says ${t}`);
  n++;
}
for (const nm of ['OB_Zoning_HeightMax', 'OB_Zoning_StoreysMax', 'OB_Zoning_StoreysMin', 'OB_Zoning_SetbackSide', 'OB_Zoning_SetbackRear', 'OB_Zoning_LotCoverageMax', 'OB_Zoning_DwellingUnitsMax', 'OB_Zoning_Uses'])
  assert.ok(params.some(p => p.name === nm), `project.js writes ${nm}`);
console.log(`test_project_names: ${n} parameters, all in the OpenBEP register`);
