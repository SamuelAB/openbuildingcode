#!/usr/bin/env node
// Checks the compliance dashboards workflow (tools/vimflex/ComplianceDashboards) without VIM Flex:
// 1. its files, manifest and bundled plans are in place, and its copies of the shared checker files are current;
// 2. the OpenBEP tab scores the sample house, read through Flex-style SQL, exactly as OpenBEP's own evaluator does
//    (per element type, the BEP Builder's percentages), with the cut-down requirement file giving the same answer as the full one;
// 3. a placeholder written into a required value is counted as wrong, and a blanked one as empty;
// 4. the answer key scoring finds what is there and misses what is not; the zoning checks read the project file;
// 5. the version trend: which version introduced and fixed each failure, and more checkable is not lost progress;
// 6. all three dashboards render to HTML with no undefined or NaN in them.
// Run: node tools/test_compliance_dashboards.js
const fs = require('fs'), path = require('path'), assert = require('assert'), crypto = require('crypto');
const root = path.join(__dirname, '..'), wf = path.join(__dirname, 'vimflex/ComplianceDashboards'), bcc = path.join(__dirname, 'vimflex/BuildingCodeCheck');
global.self = global; global.window = global;
if (!global.crypto) global.crypto = crypto.webcrypto;
require(path.join(root, 'assets/vendor/vim-format.js'));
const OBCVim = require(path.join(wf, 'vim.js')), OBCEngine = require(path.join(wf, 'engine.js')), OBCPresence = require(path.join(wf, 'presence.js')), OBCFlex = require(path.join(wf, 'core.js')), OBCQuality = require(path.join(wf, 'paramquality.js'));
const OpenBEPEval = global.OpenBEPEval = require(path.join(wf, 'openbep-eval.js'));
const TR = require(path.join(wf, 'trend.js')), PC = require(path.join(wf, 'openbepcheck.js')), KEY = require(path.join(wf, 'answerkey.js')), VIEWS = require(path.join(wf, 'views.js'));
require(path.join(wf, 'data.js')); require(path.join(wf, 'plans.js'));
const D = global.OBC_DATA, PLANS = global.OBC_PLANS;
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const clean = html => !/\bundefined\b|\bNaN\b/.test(html.replace(/<[^>]+>/g, ' '));

(async () => {
  // 1. files
  for (const f of ['engine.js', 'vim.js', 'data.js', 'presence.js', 'paramquality.js', 'core.js'])
    ok(fs.readFileSync(path.join(wf, f), 'utf8') === fs.readFileSync(path.join(bcc, f), 'utf8'), `${f} matches the Building code check workflow (run node tools/build_vimflex.js)`);
  const man = JSON.parse(fs.readFileSync(path.join(wf, 'compliance-dashboards.vxwf'), 'utf8'));
  ok(man.entry === 'index.html' && man.mcpTools.map(t => t.name).join() === 'obc_dashboard_plan,obc_openbep_compliance,obc_code_compliance,obc_dashboard_versions,obc_openbep_snapshot', 'the manifest names the page and its five tools');
  const html = fs.readFileSync(path.join(wf, 'index.html'), 'utf8'), app = fs.readFileSync(path.join(wf, 'app.js'), 'utf8');
  ok(['data.js', 'plans.js', 'engine.js', 'vim.js', 'presence.js', 'paramquality.js', 'core.js', 'openbep-eval.js', 'openbepcheck.js', 'answerkey.js', 'trend.js', 'views.js', 'app.js'].every(s => html.includes(`src="${s}"`)), 'the page loads every script');
  ok(man.mcpTools.every(t => app.includes(`name: "${t.name}"`)), 'app.js registers every tool the manifest names');
  const planFiles = fs.readdirSync(path.join(__dirname, 'testbuildings/plans')).filter(f => f.endsWith('.obc-project.json'));
  ok(PLANS.length === planFiles.length && PLANS.length >= 2, `plans.js bundles every project file (${PLANS.map(p => p.id).join(', ')})`);
  for (const p of PLANS) {
    ok(p.requirements.elementTypes.length && p.requirements.elementTypes.every(t => t.on !== false), `${p.id}: only switched-on element types are bundled (${p.requirements.elementTypes.length})`);
    ok(p.requirements.milestones.some(m => m.id === p.project.targets.milestone), `${p.id}: the project's milestone ${p.project.targets.milestone} is in its requirement file`);
  }

  // 2. a fake Flex answering the workflow's SQL from the sample house's VIM tables (as tools/test_vimflex.js), plus Elements.familyName
  const b = fs.readFileSync(path.join(root, 'data/examples/sample-house-openbep.vim')), buffer = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
  const V = global.VimFormat, vdoc = await V.VimDocument.createFromBfast(new V.BFast({ buffer }));
  OBCFlex.SQL.elFamily = ['Elements', 'familyName'];
  const vimCol = {};
  for (const [k, t, c] of OBCVim.COLUMNS) vimCol[OBCFlex.SQL[k].join('.')] = (vdoc[t] && vdoc[t]['getAll' + c]) ? Array.from((await vdoc[t]['getAll' + c]()) || []) : [];
  vimCol['Elements.familyName'] = Array.from((await vdoc.element.getAllFamilyName()) || []);
  const query = async sql => {
    const m = /^SELECT (.+) FROM (\w+)/.exec(sql), names = m[1].split(', ').map(s => s.replace(/"/g, '')), T = m[2];
    const data = Object.fromEntries(names.filter(c => c !== 'index').map(c => [c, vimCol[T + '.' + c] || []]));
    const len = Math.max(0, ...Object.values(data).map(a => a.length));
    const val = (c, i) => { if (c === 'index') return BigInt(i); const v = data[c][i]; if (v === undefined || v === -1 || v === null) return null; return typeof v === 'number' && Number.isInteger(v) && !/elevation/i.test(c) ? BigInt(v) : v; };
    return { rowCount: len, column: c => names.includes(c) ? { get: r => val(c, r) } : null };
  };
  const { cols } = await OBCFlex.readColumns(query);
  ok(cols.elFamily.some(Boolean), 'the family name column is read');
  const base = await OBCFlex.run(cols, 'sample.vim', { OBCVim, OBCEngine, OBCPresence, OBCQuality, data: D, created: '2026-01-01T00:00:00.000Z' });

  for (const p of PLANS) {
    const F = p.requirements, mid = p.project.targets.milestone;
    const snap = PC.snapshot(cols, F, { title: 'sample' });
    ok(snap.format === 'openbep-model-snapshot' && snap.elements.length > 0 && snap.elements.every(e => e.category && typeof e.id === 'number'), `${p.id}: the model becomes an OpenBEP snapshot (${snap.elements.length} elements)`);
    const r = PC.evaluate(F, snap, mid);
    // OpenBEP's own percentages, straight from its evaluator, table by table
    const ref = new Map();
    for (const { T } of OpenBEPEval.snapshotTables(F, [snap])) for (const t of OpenBEPEval.percentages(F, OpenBEPEval.elementStates(F, T, mid), mid)) (ref.get(t.id) || ref.set(t.id, []).get(t.id)).push(t);
    let same = 0;
    for (const t of r.types) { const x = ref.get(t.id); if (x && x.length === 1) { assert.strictEqual(t.fill, x[0].fill, `${p.id} ${t.id}: fill ${t.fill} vs OpenBEP ${x[0].fill}`); assert.strictEqual(t.pass, x[0].pass); same++; } }
    ok(same > 0 && same === [...ref.values()].filter(x => x.length === 1).length, `${p.id}: per element type, the dashboard's score equals OpenBEP's evaluator (${same} types)`);
    ok(r.overall.required === r.overall.real + r.overall.wrong + r.overall.empty && r.overall.percent >= 0 && r.overall.percent <= 1, `${p.id}: overall ${Math.round(r.overall.percent * 100)} % (${r.overall.real}/${r.overall.required})`);
    const full = JSON.parse(fs.readFileSync(path.join(__dirname, 'testbuildings/plans', p.requirementFile), 'utf8'));
    const rf = PC.evaluate(full, PC.snapshot(cols, full, { title: 'sample' }), mid);
    ok(JSON.stringify(rf.overall) === JSON.stringify(r.overall) && JSON.stringify(rf.types.map(t => [t.id, t.fill])) === JSON.stringify(r.types.map(t => [t.id, t.fill])), `${p.id}: the cut-down requirement file scores the same as the full one`);
    ok(r.gaps.every(g => g.failingCount === g.failing.wrong.length + g.failing.empty.length), `${p.id}: every gap lists its failing elements`);
    const nip = PC.codeParamsNotInPlan(F, mid, base.presence);
    ok(nip.some(x => x.param === 'OB_RoomUse'), `${p.id}: OB_RoomUse is read by the code check but not required by the plan (plans/GAPS.md OpenBEP #1)`);

    // 3. seed a placeholder and a blank into a required value the model has, and see the score move
    const g = r.types.flatMap(t => t.rows.filter(x => x.hasCol && x.real > 0 && x.col && !x.grp).map(x => ({ t, x })))[0];
    if (g) {
      const victim = snap.elements.find(e => e._ix === g.t.elements.find(ix => !g.x.failing.wrong.includes(ix) && !g.x.failing.empty.includes(ix)));
      // every key that reads as this column (an IFC conversion can carry "Type Name" and "TypeName")
      const keys = Object.keys(victim.values).filter(k => OpenBEPEval.norm(k) === OpenBEPEval.norm(g.x.col));
      const put = v => ({ ...victim.values, ...Object.fromEntries(keys.map(k => [k, v])) });
      const seeded = { ...snap, elements: snap.elements.map(e => e === victim ? { ...e, values: put('TBC') } : e) };
      const r2 = PC.evaluate(F, seeded, mid);
      ok(r2.overall.wrong === r.overall.wrong + 1 && r2.overall.real === r.overall.real - 1, `${p.id}: "TBC" in ${g.x.label} counts as wrong`);
      const blank = { ...snap, elements: snap.elements.map(e => e === victim ? { ...e, values: put('') } : e) };
      ok(PC.evaluate(F, blank, mid).overall.empty === r.overall.empty + 1, `${p.id}: a blank ${g.x.label} counts as empty`);
    }

    // 5. render
    const ov = { plan: p, project: p.project, result: r, notInPlan: nip }, oh = VIEWS.openbep(ov);
    ok(oh.includes('By element type') && clean(oh) && Object.keys(ov.sel).length > 0, `${p.id}: the OpenBEP dashboard renders`);
  }

  // 4. answer key and zoning
  const ruleById = Object.fromEntries(D.subset.rules.map(r => [r.id, r]));
  const S = KEY.summarize(base.report, base.parsed, ruleById);
  ok(S.rules.length > 0 && S.rules.every((g, i) => i === 0 || KEY.ORDER[S.rules[i - 1].worst] <= KEY.ORDER[g.worst]), 'code results are grouped by rule, worst first');
  ok(S.blockingFacts.length > 0 && S.blockingFacts[0].results >= S.blockingFacts[S.blockingFacts.length - 1].results, 'the facts blocking decisions are ranked');
  const label = new Map(base.parsed.elements.map(e => [e.id, e.label]));
  const real = base.report.results.find(r => r.status === 'pass');
  const key = { code: [{ check: 'present', rule: real.rule, where: label.get(real.element), result: 'pass' }, { check: 'absent', rule: 'guard-openings', where: 'Nowhere', result: 'fail' }, { check: 'other route', rule: real.rule, result: 'pass', routes: ['ifc'] }], quality: [{ param: 'OB_NotAParameter', kind: 'empty' }] };
  const K = KEY.score(key, base.report, base.parsed, base.quality, 'native');
  ok(K.total === 3 && K.found === 1 && K.code[0].found && !K.code[1].found && !K.params[0].found && K.offRoute === 1, 'the answer key finds what is there, misses what is not, and skips the other route');
  // a fixed zone, so the test does not move when the walk-up's real zone limits are corrected
  const proj = { ...JSON.parse(JSON.stringify(PLANS.find(p => p.id === 'mtl_walkup').project)) };
  proj.site = { ...proj.site, zoning: { zone: '9999', uses: 'H.2-3', storeys_min: 3, storeys_max: 3, coverage_min_pct: 30, coverage_max_pct: 70 } };
  proj.expected = { ...proj.expected, zoning: [{ rule: 'zoning-uses', result: 'fail' }, { rule: 'zoning-storeys', result: 'pass' }] };
  const parsed = { ...base.parsed, elements: base.parsed.elements.map((e, i) => i === 0 ? { ...e, facts: { ...e.facts, dwelling_units: 8, storeys: 3 } } : e), provenance: {} };
  const Z = KEY.zoning(proj, parsed);
  const zu = Z.find(z => z.rule === 'zoning-uses'), zs = Z.find(z => z.rule === 'zoning-storeys');
  ok(zu && zu.result === 'fail' && zu.matches && zs && zs.result === 'pass' && zs.matches, 'zoning: 8 dwellings in H.2-4 fails and 3 storeys passes, as a zone allowing 2 to 3 homes (H.2-3) expects');
  const assumed = KEY.zoning(proj, { ...base.parsed, provenance: { [base.parsed.elements[0].id]: { dwelling_units: { from: 'assumed' } } } });
  ok(assumed.find(z => z.rule === 'zoning-uses').result === 'missing-info', 'zoning: a dwelling count the reader only assumed is not used');
  const wide = KEY.zoning({ ...proj, site: { ...proj.site, zoning: { ...proj.site.zoning, uses: 'H.2-4' } } }, parsed).find(z => z.rule === 'zoning-uses');
  ok(wide.result === 'pass' && /2 to 8/.test(wide.why), 'zoning: H.2-4 is categories H.2 to H.4, 2 to 8 dwellings, so 8 pass (by-law 01-277)');
  const rep2 = { ...base.report, results: [...base.report.results, { rule: 'zoning-uses', element: base.parsed.elements[0].id, status: 'pass', title: 'Homes allowed in the zone', checks: [{ fact: 'dwelling_units', test: 'max', required: 8, actual: 8, unit: 'homes' }] }] };
  const Z2 = KEY.zoning(proj, parsed, rep2);
  ok(Z2.filter(z => z.rule === 'zoning-uses').length === 1 && Z2.find(z => z.rule === 'zoning-uses').engine && Z2.find(z => z.rule === 'zoning-storeys').engine === undefined, 'zoning: a result from the zoning ruleset replaces the provisional check for that rule only');
  // project values: a tiny model whose project information holds four of the plan's values, one wrong and one in feet
  const pcols = { catName: ['Project Information'], elCat: [0], pEl: [0, 0, 0, 0], dName: ['OB_Municipality', 'OB_DwellingUnits', 'OB_HeightMax', 'OB_Sprinklered'], dType: ['Text', 'Integer', 'Length', 'YesNo'],
    pDesc: [0, 1, 2, 3], pVal: ['Montréal|Montréal', '7|7', String(12.5 / 0.3048) + '|12.50 m', '0|No'] };
  const PV = KEY.projectValues(pcols, { parameters: [{ name: 'OB_Municipality', value: 'Montréal', type: 'text' }, { name: 'OB_DwellingUnits', value: 8, type: 'integer' }, { name: 'OB_HeightMax', value: 12.5, type: 'number', unit: 'm' }, { name: 'OB_Sprinklered', value: false, type: 'yesno' }, { name: 'OB_ZoneCode', value: '0390', type: 'text' }] });
  ok(PV.map(x => x.state).join() === 'match,differs,match,match,missing', 'project values: plan vs model gives match, differs and missing, with feet read as metres');
  const cv = { project: proj, summary: S, key: K, zoning: Z, route: 'native', values: PV }, ch = VIEWS.code(cv);
  ok(ch.includes('1 differ') && ch.includes('Answer key: 1 of 3') && ch.includes('Zoning') && clean(ch), 'the building code dashboard renders');

  // Revit 2027 writes each room twice (one UniqueId); windows point at the second copy
  const dcols = { catName: ['Rooms', 'Windows'], elCat: [0, 0, 1], elName: ['Bedroom 1', 'Bedroom 1', 'W1'], elId: [1, 2, 3], elUid: ['u1', 'u1', 'w'], elLevel: [-1, -1, -1], elRoom: [-1, -1, 1], roomEl: [0, 1], fiEl: [2], fiType: [-1], fiFrom: [-1], fiTo: [1], ftEl: [] };
  const dd = OBCVim.dedupeRooms(dcols);
  ok(dd.dup === 1 && dd.cols.roomEl.join() === '0,-1' && dd.cols.fiTo.join() === '0' && dd.cols.elRoom[2] === 0 && dcols.fiTo[0] === 1, 'rooms written twice are read once, and their windows point at the room kept');
  ok(OBCVim.build(dcols, 't.vim').warnings.some(w => /written twice/.test(w)), 'the reader says when it merged rooms written twice');
  const dsnap = PC.snapshot(dcols, PLANS[0].requirements, {});
  ok(dsnap.elements.filter(e => e.category === 'Rooms').length === 1, 'a room written twice is one element in the OpenBEP snapshot');

  // the dropped copy of a room may be the one with the values
  const vcols = { ...dcols, elName: ['Room 7', 'Room 7', 'W1'], pEl: [1, 1], pDesc: [0, 1], pVal: ['Bedroom|Bedroom', '163|163 m²'], dName: ['OB_RoomUse', 'OB_BuildingArea'], dType: ['Text', 'autodesk.spec.aec:area-2.0.0'] };
  const vb = OBCVim.build(vcols, 't.vim');
  ok(vb.elements.some(e => e.kind === 'bedroom' && e.label === 'Room 7'), 'a room written twice keeps the values of the copy that is dropped (OB_RoomUse Bedroom on the second copy)');
  const bcols = { ...vcols, roomEl: [0], elUid: ['u1', 'u2', 'w'], pVal: ['Public corridor|Public corridor', '1754.5|163 m²'] };
  const bb = OBCVim.build(bcols, 't.vim'), barea = bb.elements[0].facts.building_area;
  ok(Math.abs(barea - 163) < 0.5, `OB_BuildingArea stored by Revit in square feet reads as m² (${barea})`);
  const dsnap2 = PC.snapshot(vcols, PLANS[0].requirements, {});
  ok(dsnap2.elements.filter(e => e.category === 'Rooms').length === 1, 'a room written twice is one element in the snapshot');
  const PVany = KEY.projectValues({ catName: ['Walls'], elCat: [0], pEl: [0], dName: ['OB_ZoneCode'], dType: ['Text'], pDesc: [0], pVal: ['0390|0390'] }, { parameters: [{ name: 'OB_ZoneCode', value: '0390', type: 'text' }] });
  ok(PVany[0].state === 'match', 'project values are found on any element when the model has no Project Information category');
  const pf = PC.presenceFill(base.presence);
  ok(pf.all.slots > 0 && pf.all.filled <= pf.all.slots && pf.reads.slots <= pf.all.slots, `code-check parameter fill is counted as fill_vim.js does (${pf.all.filled}/${pf.all.slots})`);

  // Revit 2027 stores data types as Forge spec ids: text and integer parameters must not read as the wrong type
  const R = D.reference, tn = Object.keys(R).find(k => R[k].type === 'TEXT' && /^OB_/.test(k)), inn = Object.keys(R).find(k => R[k].type === 'INTEGER' && /^OB_/.test(k)), ln = Object.keys(R).find(k => R[k].type === 'LENGTH' && /^OB_/.test(k));
  const qcols = { catName: ['Doors'], elCat: [0], dName: [tn, inn, ln], dType: ['autodesk.spec:spec.string-2.0.0', 'autodesk.spec:spec.int64-2.0.0', 'autodesk.spec:spec.string-2.0.0'], dGuid: [R[tn].guid, R[inn].guid, R[ln].guid], dShared: ['True', 'True', 'True'], dInst: [], dStorage: [], pEl: [], pVal: [], pDesc: [] };
  const qq = OBCQuality.quality(qcols, R), wt = n => (qq.params.find(p => p.name === n) || { problems: [] }).problems.some(x => x.kind === 'wrong-type');
  ok(!wt(tn) && !wt(inn) && wt(ln), `Revit 2027 spec ids: ${tn} as spec.string and ${inn} as spec.int64 are the right type; ${ln} as spec.string is not`);

  const nn = Object.keys(R).find(k => R[k].type === 'NUMBER' && /^OB_/.test(k));
  const ncols = { ...qcols, dName: [nn, nn + '_x'], dType: ['autodesk.spec.aec:slope-2.0.0', 'autodesk.spec:spec.string-2.0.0'], dGuid: [R[nn].guid, ''], dShared: ['True', 'False'] };
  const nq = OBCQuality.quality({ ...ncols, dName: [nn, tn], dGuid: [R[nn].guid, R[tn].guid] }, R);
  const nwt = (nq.params.find(p => p.name === nn) || { problems: [] }).problems.some(x => x.kind === 'wrong-type');
  const nq2 = OBCQuality.quality({ ...ncols, dName: [nn, tn], dType: ['autodesk.spec:spec.int64-2.0.0', 'autodesk.spec:spec.string-2.0.0'], dGuid: [R[nn].guid, R[tn].guid] }, R);
  ok(!nwt && !(nq2.params.find(p => p.name === nn) || { problems: [] }).problems.some(x => x.kind === 'wrong-type'), `a NUMBER parameter (${nn}) stored as a Revit slope or int64 spec is the right type`);

  // VIM Flex's workflow view has no crypto.subtle: the engine must still check, with the same digests
  const realCrypto = Object.getOwnPropertyDescriptor(globalThis, 'crypto');
  Object.defineProperty(globalThis, 'crypto', { value: {}, configurable: true, writable: true });
  let noSubtle;
  try { noSubtle = await OBCFlex.run(cols, 'sample.vim', { OBCVim, OBCEngine, OBCPresence, OBCQuality, data: D, created: '2026-01-01T00:00:00.000Z' }); }
  finally { Object.defineProperty(globalThis, 'crypto', realCrypto); }
  ok(noSubtle.report.id === base.report.id && noSubtle.report.rulesets.every((r, i) => r.digest === base.report.rulesets[i].digest), 'with no crypto.subtle (VIM Flex), the check runs and gives the same report id and ruleset digests');

  // 5. versions
  ok(JSON.stringify(TR.parseName('mtl_walkup_V3_2027-05-21.vim')) === JSON.stringify({ base: 'mtl_walkup', version: 'V3', n: 3, date: '2027-05-21' }) && TR.parseName('mtl_triplex.vim') === null, 'version names are read from mtl_<b>_V<n>_<date>.vim');
  const tp = PLANS.find(p => p.id === 'mtl_triplex');
  ok(PLANS.every(p => p.versions.every(v => p.versionKeys[v.id] && Array.isArray(p.versionKeys[v.id].code))), 'every planned version carries its own answer key (specs/<id>_V<n>.json)');
  ok(tp.versions.length === 5 && tp.versions[0].id === 'V1', 'the triplex plan carries its five planned versions');
  const F = tp.requirements, byMs = Object.fromEntries(F.milestones.map(m => [m.id, PC.evaluate(F, PC.snapshot(cols, F, {}), m.id)]));
  const real1 = TR.record({ version: 'V1', n: 1, date: '2027-04-23', checked: 'a' }, { openbepByMilestone: byMs, code: { summary: S, key: K, zoning: Z }, quality: base.quality });
  ok(Object.keys(real1.fill).length === F.milestones.length && real1.code.decided === (base.report.summary.fail || 0) + (base.report.summary.pass || 0), 'a version record holds fill at every milestone and the code counts');
  const mk = (v, date, fails, decided, q = []) => ({ version: v, n: +v.slice(1), date, checked: date, fill: { final90: { percent: 0.5 + 0.1 * +v.slice(1), real: 1, required: 2, wrong: 0, empty: 1 } }, code: { fail: fails.length, missingInfo: 0, pass: decided - fails.length, decided, outcome: 'reject' }, zoning: [{ rule: 'zoning-uses', check: 'dwellings', result: 'fail' }], key: { found: 1, total: 2 },
    fails: fails.map(f => ({ key: f, rule: f.split('@')[0], title: f.split('@')[0], where: f.split('@')[1] })), quality: q.map(k => ({ key: k, param: k.split(':')[0], kind: 'not-allowed', values: [] })) });
  const recs = [mk('V3', '2027-05-21', ['rise@Stair', 'alarm@F2'], 20, ['OB_RoomUse:not-allowed=Chambre']), mk('V1', '2027-04-23', ['window@F3'], 5), mk('V2', '2027-05-07', ['window@F3', 'rise@Stair', 'alarm@F2'], 20), { ...mk('V1', '2027-04-23', ['window@F3'], 5), checked: '2027-04-22' }];
  const tr = TR.trend(recs, tp.versions);
  const life = k => tr.fails.find(f => f.key === k);
  ok(tr.checked === 3 && tr.versions.length === 5 && tr.versions.map(v => v.id).join() === 'V1,V2,V3,V4,V5', 'versions are ordered by date, with the planned ones not yet checked');
  ok(life('window@F3').introduced === 'V1' && life('window@F3').fixed === 'V3' && life('rise@Stair').introduced === 'V2' && life('rise@Stair').open, 'each failure knows the version that introduced it and the one that fixed it');
  ok(tr.quality[0].introduced === 'V3' && tr.quality[0].open, 'OpenBEP value problems are followed across versions too');
  ok(tr.versions[1].note && /not lost progress/.test(tr.versions[1].note) && tr.versions[1].milestone === 'prelim100' && tr.versions[3].milestone === 'final50', 'V2: more failures with more decided results is reported as more checkable; milestones carry forward');
  const vv = { trend: tr, milestone: 'final90', band: [90, 95], current: 'V3' }, vh = VIEWS.versions(vv);
  ok(vh.includes('<svg') && vh.includes('fixed in V3') && vh.includes('not checked yet') && clean(vh), 'the versions dashboard renders');
  ok(clean(VIEWS.versions({ trend: TR.trend([], []), milestone: 'final90' })), 'the versions dashboard renders with no versions');


  // 7. the two user-facing workflows: Model data check (OpenBEP) and Building code review
  const DC = require(path.join(wf, 'datacheck.js')), DV = require(path.join(wf, 'dataviews.js')), IS = require(path.join(wf, 'issues.js')), RV = require(path.join(wf, 'reviewviews.js'));
  require(path.join(wf, 'facts.js'));
  for (const w of ['ModelDataCheck', 'BuildingCodeReview']) {
    const dir = path.join(__dirname, 'vimflex', w), man = JSON.parse(fs.readFileSync(path.join(dir, fs.readdirSync(dir).find(f => f.endsWith('.vxwf'))), 'utf8'));
    const page = fs.readFileSync(path.join(dir, 'index.html'), 'utf8'), js = fs.readFileSync(path.join(dir, 'app.js'), 'utf8');
    const srcs = [...page.matchAll(/src="([^"]+)"/g)].map(m => m[1]);
    ok(srcs.every(f => fs.existsSync(path.join(dir, f))) && fs.existsSync(path.join(dir, 'ui.css')), `${w}: every script the page loads is in its folder`);
    ok(man.entry === 'index.html' && man.mcpTools.every(t => js.includes(`name: "${t.name}"`)), `${w}: app.js registers every tool its manifest names`);
    for (const f of fs.readdirSync(path.join(__dirname, 'vimflex/shared'))) ok(fs.readFileSync(path.join(dir, f), 'utf8').endsWith(fs.readFileSync(path.join(__dirname, 'vimflex/shared', f), 'utf8')), `${w}/${f} is current (run node tools/build_vimflex.js)`);
  }
  {
    const p = PLANS.find(x => x.id === 'mtl_walkup') || PLANS[0], F = p.requirements, mid = p.project.targets.milestone;
    const snap = PC.snapshot(cols, F, { title: 'sample' }), res = PC.evaluate(F, snap, mid), o = DC.overview(res);
    ok(o.types.length && o.design.n > 0 && o.design.real <= o.design.n, `data check: ${o.types.length} element types, design data ${o.design.real}/${o.design.n}`);
    const dn = o.types.reduce((a, t) => a + t.design.n + t.exportSettings.n, 0), all = res.types.reduce((a, t) => a + t.rows.reduce((b, r) => b + r.n, 0), 0);
    ok(dn === all, 'design data and export settings together are every required value');
    ok(o.types.every(t => t.cells.every(c => !c.export || DC.isExport(c))) && o.types.some(t => t.cells.some(c => c.export)), 'export settings (IFC category, phase, cost code, type mark) are kept apart');
    ok(!/IFC classification/i.test(JSON.stringify(o.types.map(t => t.cells.map(c => c.label)))), 'no label says "IFC classification"');
    const html = DV.overview(o); ok(clean(html) && /data-cell=/.test(html), 'the overview renders, every square clickable');
    const t = o.types.find(x => x.cells.some(c => c.n && c.share < 1)) || o.types[0], c = t.cells.find(x => x.n && x.share < 1) || t.cells.find(x => x.n);
    const d = DC.detail(res, snap, t.id, c.key);
    ok(d && d.rows.length === c.n && d.buckets.reduce((a, b) => a + b.elements.length, 0) === c.n, `detail ${t.name} / ${d.label}: ${d.buckets.length} values over ${c.n} elements`);
    ok(d.buckets.filter(b => b.state === 'real').reduce((a, b) => a + b.elements.length, 0) === c.real, 'filled buckets add up to the filled count');
    for (const ui of [{}, { sort: 'name' }, { filter: 'zzz-nothing' }]) ok(clean(DV.detail(d, ui)), 'the detail renders ' + JSON.stringify(ui));
    ok(DV.detail(d, { filter: 'zzz-nothing' }).includes('Elements (0)'), 'the element filter filters');
    const ps = DC.planSummary(p, res), ph = DV.plan(ps);
    ok(ps.requirements === F.elementTypes.reduce((a, t) => a + ((t.requiredAt || {})[mid] || []).filter(id => t.requirements.some(q => q.id === id)).length, 0) && ps.milestones.some(m => m.current), `the plan tab: ${ps.requirements} values on ${ps.types.length} element types at ${mid}`);
    ok(clean(ph) && ph.includes(ps.name) && /Stages/.test(ph) && /90 to 95 %/.test(ph), 'the plan tab names the plan, its stages and the project target');
  }
  {
    const m = IS.review(base.report, base.parsed, D.subset.rules, D.subset.groups, global.OBC_FACTS, KEY.zoning(null, base.parsed, base.report), null);
    const fails = base.report.results.filter(r => r.status === 'fail').length, nIss = m.topics.reduce((a, t) => a + t.issues.length, 0);
    ok(nIss === fails, `review: every failure is one issue (${fails})`);
    ok(m.topics.every(t => t.title && t.title !== 'Other') || !nIss, 'issues are grouped under the rule groups\' titles');
    ok(m.topics.flatMap(t => t.issues).every(i => i.sentence && !/undefined|NaN|\[object/.test(i.sentence)), 'each issue reads as a sentence');
    const mis = new Set(base.report.results.filter(r => r.status === 'missing-info').flatMap(r => r.missing || []));
    ok(m.undecided.length === mis.size && m.undecided.every(u => u.label && u.checks > 0), `undecided: one line per missing fact (${mis.size})`);
    for (const f of ['fail', 'undecided', 'pass']) ok(clean(RV.list(m, { filter: f })), 'the review list renders: ' + f);
    if (nIss) { const h = RV.detail(m, 0, {}); ok(clean(h) && h.includes('id="slot-2d"') && /data-next/.test(h), 'the issue detail renders with the 2D slot and Next'); }
    if (m.undecided.length) ok(clean(RV.factDetail(m, 0, {})), 'a missing fact\'s detail renders');
    const wp = PLANS.find(x => x.id === 'mtl_walkup'), an = IS.analysis(base.report, base.parsed, D.subset, wp.project), ah = RV.about(an);
    ok(an.checked.length && an.checked.reduce((a, g) => a + g.applicable, 0) <= an.applicable && an.checked.every(g => g.rules), `what was checked: ${an.checked.length} topics on this model, ${an.notInModel.length} with nothing to apply to, ${an.notYet.length} not checked yet`);
    ok(clean(ah) && /NBC|National Building Code/.test(ah) && /Quebec/.test(ah) && /01-277/.test(ah) && /How the verdict/.test(ah), 'the analysis tab names the code, the Quebec gap, the zoning by-law and how the verdict is reached');
    const fake = { results: [{ rule: 'x', element: 'e1', status: 'fail', title: 'T', source: { provision: '9.1.1.1.(1)', code: 'NBC' }, checks: [{ fact: 'width', test: 'min', required: 1100, actual: 1000, unit: 'mm', ok: false }] }], summary: { fail: 1 }, decision: { outcome: 'reject', reason: '1 failed.' } };
    const fm = IS.review(fake, { elements: [{ id: 'e1', kind: 'corridor', label: 'Corridor 3' }], provenance: {} }, [{ id: 'x', group: 'exits' }], D.subset.groups, { width: { label: 'Clear width' } }, [], null);
    ok(fm.topics[0].issues[0].sentence === 'Corridor 3: Clear width is 1000 mm, needs at least 1100 mm', 'a failure reads: ' + fm.topics[0].issues[0].sentence);
    ok(/at least 1100 mm/.test(fm.topics[0].issues[0].fix[0]), 'a failure says what to do: ' + fm.topics[0].issues[0].fix[0]);
    const sa = { results: [{ rule: 'smoke-alarms-hallway', element: 'L1', status: 'fail', title: 'A smoke alarm between the bedrooms and the rest of the storey', source: { provision: '9.10.19.3.(2)' }, checks: [{ fact: 'alarm_between_bedrooms', test: 'is', required: true, actual: false, ok: false }] },
      { rule: 'smoke-alarms-linked', element: 'H', status: 'missing-info', missing: ['alarms_interconnected'] }], summary: { fail: 1, 'missing-info': 1 }, decision: { outcome: 'reject', reason: '' } };
    const sm = IS.review(sa, { elements: [{ id: 'L1', kind: 'storey', label: 'Level 1' }, { id: 'H', kind: 'home', label: 'The whole house' }], provenance: { L1: { alarm_between_bedrooms: { from: 'derived', note: 'No alarm in the hallway (Hall 1)' } } } }, D.subset.rules, D.subset.groups, global.OBC_FACTS, [], null);
    const si = sm.topics[0].issues[0];
    ok(/hallway that serves the bedrooms on Level 1/.test(si.fix[0]) && si.read[0].from.includes('Hall 1'), 'the hallway smoke alarm says where, what the model has and what to place');
    ok(/OB_Interconnected/.test(sm.undecided[0].fix), 'an undecided fact says which parameter to fill');
    ok(clean(RV.detail(sm, 0, {})) && RV.detail(sm, 0, {}).includes('What to do') && RV.factDetail(sm, 0, {}).includes('What to do'), 'the issue and fact details show What to do');
    global.SMOKE_PREVIEW = sm;
  }

  console.log(`test_compliance_dashboards: ${n} checks pass`);
})().catch(e => { console.error(e); process.exitCode = 1; });
