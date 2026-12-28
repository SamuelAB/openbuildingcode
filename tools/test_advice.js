#!/usr/bin/env node
// Checks the advice of the VIM Flex workflow (tools/vimflex/BuildingCodeCheck/advice.js) against the reader it talks about:
// 1. every fact that a rule needs and the reader can set has its own advice, and every other fact is said to be checked by hand;
// 2. filling in the parameter that the advice names, where it says, makes the fact known (on the sample house, emptied first);
// 3. each failed or undecided result has advice, and the others have none.
// Run: node tools/test_advice.js
const fs = require('fs'), path = require('path'), assert = require('assert'), crypto = require('crypto');
const root = path.join(__dirname, '..'), wf = path.join(__dirname, 'vimflex/BuildingCodeCheck');
global.self = global; global.window = global;
if (!global.crypto) global.crypto = crypto.webcrypto;
require(path.join(root, 'assets/vendor/vim-format.js'));
const [OBCVim, OBCEngine, OBCPresence, OBCFlex, OBCAdvice] = ['vim', 'engine', 'presence', 'core', 'advice'].map(f => require(path.join(wf, f + '.js')));
require(path.join(wf, 'data.js')); const D = global.OBC_DATA;
const labels = Object.fromEntries(Object.entries(JSON.parse(fs.readFileSync(path.join(root, 'data/code/facts.json'))).facts).map(([k, f]) => [k, f.label]));
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };

(async () => {
  // 1. coverage. The parts of the design that the .vim reader makes:
  const KINDS = ['home', 'storey', 'bedroom', 'stair', 'guard', 'hallway', 'door', 'separation'];
  // always set by the reader, or only ever set by hand on the web checker, so never what a result waits on
  const ALWAYS = new Set('group occupancy is_house serves_one_home homes_served sprinklered secondary_suite dwelling_units service_only public_corridor hallway_narrow_ok suite_exit door_role separation stair bedroom within_home exterior exit_stair stair_class tapered_treads risers has_guard alarm_count alarm_on_storey alarm_in_room off_grid'.split(' '));
  const src = fs.readFileSync(path.join(root, 'assets/vim.js'), 'utf8').split('LEGACY-NAMES-BEGIN')[0], needed = new Set();
  const walk = c => { if (!c || typeof c !== 'object') return; if (c.fact) needed.add(c.fact); Object.values(c).forEach(walk); };
  for (const r of [...D.subset.rules, ...D.zoning.rules]) if (r.applies_to.some(k => KINDS.includes(k))) walk(r);
  for (const f of needed) { if (ALWAYS.has(f)) continue;
    const read = new RegExp(`['.]${f}\\b`).test(src);
    ok(read === !!OBCAdvice.FILL[f], read ? `${f} is read from the model: say how to fill it in (FILL in advice.js)` : `${f} is not read from a .vim file: advice.js must not tell people to fill it in`); }

  // 2. the sample house, with every value the advice is about emptied
  const b = fs.readFileSync(path.join(root, 'data/examples/sample-house-openbep.vim')), V = global.VimFormat;
  const doc = await V.VimDocument.createFromBfast(new V.BFast({ buffer: b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) })), cols = {};
  for (const [k, t, c] of OBCVim.COLUMNS) cols[k] = (doc[t] && doc[t]['getAll' + c]) ? Array.from((await doc[t]['getAll' + c]()) || []) : [];
  const keep = new Set(['OB_Room_Use', 'OB_Room_Sleeping'].flatMap(x => [x, ...(OBCVim.OLD_NAMES[x] || [])])), EMPTY = /^(OB_|Fire Rating$|Nosing ?Length$|Actual (Run Width|Riser Height|Tread Depth)$|Railing Height$|Width$|Height$|Rough (Width|Height)$|Description$|OBC |[a-z]+(_[a-z]+)*$)/;
  const catOf = i => String(cols.catName[cols.elCat[i]] || '');
  const run = c => OBCFlex.run(c, 'sample.vim', { OBCVim, OBCEngine, OBCPresence, OBCAdvice, data: D, labels, created: '2026-01-01T00:00:00.000Z' });
  const with_ = (extra, base = cols) => { const c = { ...base, pEl: [...base.pEl], pVal: base.pVal.map((v, i) => { const nm = base.dName[base.pDesc[i]]; return EMPTY.test(nm) && !keep.has(nm) ? '' : v; }), pDesc: [...base.pDesc], dName: [...base.dName], dType: [...base.dType] };
    for (const [e, name, type, raw] of extra) { c.dName.push(name); c.dType.push(type); c.pEl.push(e); c.pDesc.push(c.dName.length - 1); c.pVal.push(raw + '|' + raw); } return c; };
  const each = re => cols.elCat.map((_, i) => i).filter(i => re.test(catOf(i)) && (cols.fiEl.includes(i) || cols.roomEl.includes(i) || /project info/i.test(catOf(i))));
  const ON = { project: cols.elCat.map((_, i) => i).filter(i => /^project information$/i.test(catOf(i))).slice(0, 1), room: cols.roomEl.filter(e => e >= 0), window: each(/^windows$/i), door: each(/^doors$/i), guard: each(/^railings$/i), stair: cols.elCat.map((_, i) => i).filter(i => /^stairs$/i.test(catOf(i))),
    alarm: cols.fiEl.filter(i => /smoke/i.test(cols.elName[i])), separation: cols.elCat.map((_, i) => i).filter(i => /^walls$/i.test(catOf(i))).slice(0, 3) };
  for (const [k, l] of Object.entries(ON)) ok(l.length, `the sample house has something to carry a ${k} parameter`);
  const value = (fact, p) => fact === 'zone_code' ? ['Text', 'H-101'] : p === 'OB_Room_Suite' ? ['Text', '201'] : p === 'Description' ? ['Text', 'CAN/ULC-S531'] : /YesNo|^(on_ceiling|hardwired|battery_backup)$|Interconnected/.test(p) ? ['YesNo', '1'] : /Area$/.test(p) ? ['Area', '10'] : /Dwelling|Storeys|Coverage|_min$/.test(p) ? ['Integer', '45'] : ['Length', '3.5'];
  const say = (at, l) => l.map(e => at.elements.find(x => x.id === e) || { facts: {} });
  let filled = 0;
  for (const [fact, f] of Object.entries(OBCAdvice.FILL)) { if (!f.on) continue;
    for (const on of typeof f.on === 'string' ? [f.on] : Object.values(f.on)) {
      // walls count only once they are fire separations, and a tread depth only where the run is known (the rule asks for both)
      const base = fact === 'tread_depth' ? ON.stair.map(e => [e, 'run', 'Length', '0.9']) : on === 'separation' ? ON.separation.map(e => [e, 'OB_Assembly_FireCompartmentBoundary', 'YesNo', '1']) : [];
      const [type, raw] = value(fact, f.param), before = (await run(with_(base))).parsed, after = (await run(with_([...base, ...ON[on].map(e => [e, f.param, type, raw])]))).parsed;
      const kinds = { project: 'home', room: fact === 'home_storeys' ? 'home' : 'hallway', window: 'bedroom', alarm: 'home', guard: 'guard stair' }[on] || on; // a hosted railing gives its values to its stair
      const lack = before.elements.filter(e => kinds.split(' ').includes(e.kind) && e.facts[fact] === undefined).map(e => e.id);
      // a storey count and a building height can be worked out without the parameter, and a guard gives its stair a drop
      if (lack.length) { const got = say(after, lack).filter(e => e.facts[fact] !== undefined).length; ok(got > 0, `${fact}: filling in ${f.param} on the ${on} must make it known`); filled++; }
      else ok(['storeys', 'building_height', 'zone_code', 'window_in_well'].includes(fact) , `${fact}: the emptied model should lack it on a ${kinds}`);
      if (fact === 'window_in_well') ok(after.elements.some(e => e.kind === 'bedroom' && e.facts.window_in_well === true), 'a well clearance says the window is in a well'); // no bedroom of the house is below ground
      if (fact === 'storeys') ok(after.elements[0].facts.storeys === +raw, 'the storeys come from the parameter');
    } }
  ok(filled > 25, 'most of the advice was tried: ' + filled);

  // 3. on the sample house as it is, and emptied
  for (const c of [cols, with_([]), with_(ON.stair.flatMap(e => [[e, 'rise', 'Number', '250'], [e, 'headroom', 'Number', '1800']]))]) {
    const { report, advice } = await run(c);
    ok(advice.of.length === report.results.length, 'one entry per result');
    report.results.forEach((r, i) => { const l = advice.of[i].map(x => advice.items[x]);
      if (r.status === 'missing-info') ok(l.length === r.missing.length, 'one piece of advice per missing fact');
      else if (r.status === 'fail') ok(l.length >= 1 && l.every(x => !x.hand), 'a failed check says what to change');
      else ok(!l.length, 'nothing to do for the others');
      for (const x of l) ok(x.text && !/undefined|\[object|\.\.|NaN/.test(x.text), 'clean text: ' + x.text); });
  }
  const bad = await run(with_(ON.stair.map(e => [e, 'rise', 'Number', '250']))), i = bad.report.results.findIndex(r => r.rule === 'rise-private' && r.status === 'fail');
  assert.strictEqual(bad.advice.items[bad.advice.of[i][0]].text, 'Add risers, so that each one is lower. The value checked comes from: Revit: Actual Riser Height. If it is wrong, correct it there.'); n++;
  console.log(`test_advice: ${n} checks pass, ${filled} parameters filled in as the advice says`);
})().catch(e => { console.error(e); process.exit(1); });
