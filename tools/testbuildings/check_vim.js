#!/usr/bin/env node
/* Runs the building code check and the OpenBEP parameter check on a test building's VIM, the same way the VIM Flex
   workflow does, and compares what it finds with the building's answer key (expected in <building>.json).
   Usage: node tools/testbuildings/check_vim.js <building>.json <model.vim> --route native|ifc [--all]
   Items in the key with "routes" are only expected from those export routes (see expected.routes). Exit code 1 when something expected was not found. --all also lists every result, not just the comparison. */
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const root = path.join(__dirname, '..', '..'), wf = path.join(root, 'tools/vimflex/BuildingCodeCheck');
global.self = global; global.window = global; if (!global.crypto) global.crypto = crypto.webcrypto;
require(path.join(root, 'assets/vendor/vim-format.js'));
const OBCVim = require(path.join(wf, 'vim.js')), OBCEngine = require(path.join(wf, 'engine.js')), OBCPresence = require(path.join(wf, 'presence.js')), OBCFlex = require(path.join(wf, 'core.js')), OBCQuality = require(path.join(wf, 'paramquality.js'));
require(path.join(wf, 'data.js')); const D = global.OBC_DATA;

async function columns(file) {
  const b = fs.readFileSync(file), V = global.VimFormat;
  const doc = await V.VimDocument.createFromBfast(new V.BFast({ buffer: b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) }));
  const cols = {};
  for (const [k, t, c] of OBCVim.COLUMNS) cols[k] = (doc[t] && doc[t]['getAll' + c]) ? Array.from((await doc[t]['getAll' + c]()) || []) : [];
  return cols;
}

(async () => {
  const args = process.argv.slice(2), all = args.includes('--all'), ri = args.indexOf('--route'), route = ri >= 0 ? args[ri + 1] : null;
  const [keyFile, vimFile] = args.filter((a, i) => !a.startsWith('--') && i !== ri + 1 || ri < 0 && !a.startsWith('--'));
  if (!keyFile || !vimFile) { console.log('Usage: node tools/testbuildings/check_vim.js <building>.json <model.vim> [--all]'); process.exit(2); }
  const key = JSON.parse(fs.readFileSync(keyFile, 'utf8')), exp = key.expected || {};
  const routes = Object.keys(exp.routes || {});
  if (routes.length && !routes.includes(route)) { console.log(`Say which export route made this VIM: --route ${routes.join('|')}`); process.exit(2); }
  const here = e => !e.routes || e.routes.includes(route);
  const out = await OBCFlex.run(await columns(vimFile), path.basename(vimFile), { OBCVim, OBCEngine, OBCPresence, OBCQuality, data: D });
  const label = new Map(out.parsed.elements.map(e => [e.id, e.label]));
  const results = out.report.results.map(r => ({ rule: r.rule, status: r.status, where: label.get(r.element) || r.element, missing: r.missing }));
  const problems = [];
  for (const p of (out.quality && out.quality.params) || []) for (const k of p.problems || []) problems.push({ param: p.name, kind: k.kind, text: k.text, values: (k.values || []).map(v => String(v.value)) });
  let missed = 0, mt;
  const modelText = () => mt || (mt = JSON.stringify(out.parsed));
  const line = (ok, s) => { if (!ok) missed++; console.log(`${ok ? 'found  ' : 'MISSED '} ${s}`); };

  const skipped = [...(exp.code || []), ...(exp.quality || [])].filter(e => !here(e)).length;
  console.log(`${key.name}: ${path.basename(vimFile)} (${route || 'no route'} route${skipped ? ', ' + skipped + ' item(s) only another route can show' : ''})\n\nCode checks`);
  for (const e of (exp.code || []).filter(here)) {
    const want = e.result.split(' or ');
    const hits = results.filter(r => r.rule === e.rule && (!e.where || r.where === e.where) && (!e.where_has || String(r.where).includes(e.where_has)));
    // a rule that does not apply to a room gives no result at all (the reader keeps only the rooms some rule needs);
    // that counts as not-applicable as long as the room is named somewhere in the model
    const absentOk = !hits.length && want.includes('not-applicable') && e.where && modelText().includes(e.where);
    line(absentOk || hits.some(r => want.includes(r.status)), `${e.rule}${e.where ? ' in ' + e.where : ''}${e.where_has ? ' in ' + e.where_has : ''}: expected ${e.result}, got ${hits.map(r => r.status).join(', ') || 'no result'}`);
  }
  console.log('\nOpenBEP parameters');
  for (const e of (exp.quality || []).filter(here)) {
    const hits = problems.filter(p => p.param === e.param && p.kind === e.kind && (!e.value || p.values.includes(String(e.value))));
    line(hits.length > 0, `${e.param} ${e.kind}${e.value ? ' "' + e.value + '"' : ''}${e.room ? ' in ' + e.room : ''}`);
  }
  for (const e of exp.not_built || []) console.log(`skipped  ${e.kind}: ${e.why}`);
  for (const e of exp.cannot_see || []) console.log(`skipped  ${[e.param, e.kind, e.check].filter(Boolean).join(' ')}: ${e.why}`);
  if (out.parsed.warnings.length) console.log('\nReader warnings\n  ' + out.parsed.warnings.join('\n  '));
  if (all) {
    console.log('\nAll results that are not pass or not-applicable');
    for (const r of results) if (!['pass', 'not-applicable'].includes(r.status)) console.log(`  ${r.status.padEnd(13)} ${r.rule} (${r.where})${r.missing ? ' needs ' + r.missing.join(', ') : ''}`);
    console.log('\nAll parameter problems');
    for (const p of problems) console.log(`  ${p.param} ${p.kind}: ${p.text}${p.values.length ? " (" + [...new Set(p.values)].slice(0, 6).join(", ") + ")" : ""}`);
  }
  console.log(`\n${missed ? missed + ' expected item(s) not found' : 'everything expected was found'}`);
  process.exitCode = missed ? 1 : 0;
})().catch(e => { console.error(e); process.exitCode = 2; });
