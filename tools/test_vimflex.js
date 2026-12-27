#!/usr/bin/env node
// Checks the VIM Flex workflow (tools/vimflex/BuildingCodeCheck) without Flex:
// 1. its generated copies of engine.js, vim.js and the rules are up to date;
// 2. reading the sample house through Flex-style SQL tables (rows shuffled, NULLs for missing references, bigint ids)
//    gives the same report as the web checker's path, OBCVim.read() then OBCEngine.check();
// 3. the OpenBEP presence count finds the sample's parameters.
// Run: node tools/test_vimflex.js
const fs = require('fs'), path = require('path'), assert = require('assert'), crypto = require('crypto');
const root = path.join(__dirname, '..'), wf = path.join(__dirname, 'vimflex/BuildingCodeCheck');
global.self = global; global.window = global;
if (!global.crypto) global.crypto = crypto.webcrypto;
require(path.join(root, 'assets/vendor/vim-format.js'));
const OBCVim = require(path.join(wf, 'vim.js')), OBCEngine = require(path.join(wf, 'engine.js')), OBCPresence = require(path.join(wf, 'presence.js')), OBCFlex = require(path.join(wf, 'core.js')), OBCQuality = require(path.join(wf, 'paramquality.js'));
require(path.join(wf, 'data.js')); const D = global.OBC_DATA;
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };

(async () => {
  // 1. generated files match their sources
  for (const f of ['engine.js', 'vim.js']) ok(fs.readFileSync(path.join(wf, f), 'utf8').endsWith(fs.readFileSync(path.join(root, 'assets', f), 'utf8')), `${f} in the workflow is up to date (run node tools/build_vimflex.js)`);
  const doc = JSON.parse(fs.readFileSync(path.join(root, 'data/code/nbc2020-part9.json'), 'utf8'));
  ok(JSON.stringify(D.subset.rules) === JSON.stringify(doc.rules.filter(r => Array.isArray(r.applies_to))), 'the workflow runs the same rules as the web checker (run node tools/build_vimflex.js)');
  for (const f of ['building-code-check.vxwf', 'index.html', 'app.js']) ok(fs.existsSync(path.join(wf, f)), f + ' exists');
  const man = JSON.parse(fs.readFileSync(path.join(wf, 'building-code-check.vxwf'), 'utf8'));
  ok(man.entry === 'index.html' && man.mcpTools.map(t => t.name).join() === 'obc_check,obc_presence,obc_param_quality', 'the manifest names the page and its three tools');
  const html = fs.readFileSync(path.join(wf, 'index.html'), 'utf8');
  ok(['data.js', 'engine.js', 'vim.js', 'presence.js', 'paramquality.js', 'core.js', 'app.js'].every(s => html.includes(`src="${s}"`)), 'the page loads every script');

  // 2. a fake Flex: answer the workflow's SQL from the sample house's VIM tables
  const file = path.join(root, 'data/examples/sample-house-openbep.vim');
  const b = fs.readFileSync(file), buffer = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
  const V = global.VimFormat, vdoc = await V.VimDocument.createFromBfast(new V.BFast({ buffer }));
  const vimCol = {};
  for (const [k, t, c] of OBCVim.COLUMNS) vimCol[OBCFlex.SQL[k].join('.')] = (vdoc[t] && vdoc[t]['getAll' + c]) ? Array.from((await vdoc[t]['getAll' + c]()) || []) : [];
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const queries = [];
  const query = async sql => {
    queries.push(sql);
    const m = /^SELECT (.+) FROM (\w+)/.exec(sql); const names = m[1].split(', ').map(s => s.replace(/"/g, '')), T = m[2];
    const data = Object.fromEntries(names.filter(c => c !== 'index').map(c => [c, vimCol[T + '.' + c] || []]));
    const len = Math.max(0, ...Object.values(data).map(a => a.length));
    const rows = [...Array(len).keys()]; if (!sql.includes('ORDER BY')) { /* row order */ } else rows.sort(() => rnd() - .5); // keyed tables: any order, filled by "index"
    const val = (c, i) => { if (c === 'index') return BigInt(i); const v = data[c][i]; if (v === undefined || v === -1 || v === null) return null; return typeof v === 'number' && Number.isInteger(v) && !/elevation/i.test(c) ? BigInt(v) : v; };
    return { rowCount: len, column: c => names.includes(c) ? { get: r => val(c, rows[r]) } : null };
  };
  const { cols } = await OBCFlex.readColumns(query);
  ok(queries.length === 10, 'one query per Flex table');
  const created = '2026-01-01T00:00:00.000Z';
  const flex = await OBCFlex.run(cols, 'sample.vim', { OBCVim, OBCEngine, OBCPresence, OBCQuality, data: D, created });
  const web = await OBCVim.read(buffer, 'sample.vim', {});
  // the web path, with the place and rules the workflow picks (the sample house names no province: national code)
  const pl = OBCFlex.placeFor(web.project, D.places);
  const webReport = await OBCEngine.check({ place: flex.report.place, rulesets: [OBCFlex.rulesetFor(D, pl, OBCEngine), OBCFlex.zoningRuleset(D)], elements: web.elements, created });
  const strip = r => { const o = { ...r }; delete o.ms; return JSON.stringify(o); };
  ok(strip(flex.parsed) === strip(web), 'Flex columns give the same parts of the design as reading the .vim file');
  ok(JSON.stringify(flex.report) === JSON.stringify(webReport), 'and the same building code report, digest included');
  ok(flex.report.results.length > 0 && flex.report.summary.pass > 0, 'the sample house has results, some passing');
  // 2a. the place: a model that names Quebec is checked on the national rules with Quebec's changes referred
  const qc = OBCFlex.placeFor({ province: 'Québec' }, D.places);
  ok(qc && qc.id === 'QC' && qc.changed.length > 100 && OBCFlex.placeFor({ province: 'QC' }, D.places) === qc, 'OB_Site_Region "Québec" or "QC" finds Quebec and the articles it changes');
  ok(!OBCFlex.placeFor({ province: 'TBD' }, D.places) && !OBCFlex.placeFor({}, D.places), 'no province, no place');
  const qcReport = await OBCEngine.check({ place: { id: 'QC', name: 'Quebec', ruleset_stack: qc.ruleset_stack }, rulesets: [OBCFlex.rulesetFor(D, qc)], elements: web.elements, created });
  const hit = qcReport.results.filter(r => r.source.amended_here && r.status !== 'not-applicable');
  ok(hit.length > 0 && qcReport.decision.outcome !== 'approve' && (qcReport.decision.outcome !== 'refer' || /articles this place changes/.test(qcReport.decision.reason)), `the same house in Quebec: ${hit.length} results rest on changed articles, decision ${qcReport.decision.outcome}`);
  ok(D.zoning && D.zoning.rules.length >= 5 && flex.report.rulesets.some(r => r.id === 'clear-code/zoning'), 'the zoning rules run in the workflow');

  // 2b. a Flex without one of the descriptor columns: the rest of that table is still read
  const strict = async sql => { if (/ParameterDescriptors/.test(sql) && /"guid"/.test(sql)) throw new Error('Binder Error: column "guid" not found'); return query(sql); };
  const r2 = await OBCFlex.readColumns(strict);
  ok(r2.cols.dName.length === cols.dName.length && r2.cols.dName.length > 0 && r2.cols.dGuid.length === 0, 'a missing column blanks only itself, not its table');
  ok(r2.sql.some(q => /not available: ParameterDescriptors.guid/.test(q)), 'and the missing column is reported');

  // 2c. parameter quality on the sample house: built from IFC, so no GUIDs and one data type
  const qy = flex.quality;
  ok(qy && Array.isArray(qy.params) && qy.summary.found > 0, 'the quality check finds OpenBEP parameters in the sample house');
  ok(qy.limits.length >= 2 && /GUID/.test(qy.limits.join()) && /data type/.test(qy.limits.join()), 'and says it cannot check sharing or data types in this file: ' + qy.limits.join(' | '));
  ok(!qy.params.some(p => p.problems.some(x => ['not-shared', 'wrong-guid', 'wrong-type', 'instance-type'].includes(x.kind))), 'so it flags no sharing or type problems');
  ok(D.reference && D.reference.OB_Stair_Headroom && D.referenceVersion, 'the OpenBEP reference is built into data.js');

  // 3. presence
  const pr = flex.presence, by = Object.fromEntries(pr.map(g => [g.element, g]));
  ok(pr.length === D.groups.length, 'one presence row per checker group');
  ok(by.project.elements.length >= 1, 'project parameters are found on some element');
  const occ = by.project.params.find(p => p.name === 'OB_Code_MajorOccupancy');
  ok(occ && occ.state === 'filled', 'OB_Code_MajorOccupancy is filled on the project, as the sample sets it');
  ok(by.stair.elements.length > 0, 'the sample has stairs');
  ok(pr.every(g => g.element === 'project' || g.params.every(p => p.filled + p.empty + p.absent === g.elements.length)), 'every element counts once per parameter');
  ok(by.project.params.every(p => p.filled + p.empty + p.absent === 1), 'a project parameter is filled, empty or absent once for the building');
  console.log(pr.map(g => `  ${g.element}: ${g.elements.length} el, ${g.params.filter(p => p.state === 'filled').length}/${g.params.length} filled`).join('\n'));
  console.log(`  report: ${JSON.stringify(flex.report.summary)} -> ${flex.report.decision.outcome}`);
  console.log(`test_vimflex: ${n} checks pass`);
})().catch(e => { console.error(e); process.exit(1); });
