#!/usr/bin/env node
/* OpenBEP fill % of a test building's VIM, counted the way the VIM Flex dashboard counts it (presence.js):
   every element in a group times every parameter of that group is one slot, filled when it has a value.
   Usage: node tools/testbuildings/fill_vim.js <model.vim> [--list] */
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const root = path.join(__dirname, '..', '..'), wf = path.join(root, 'tools/vimflex/BuildingCodeCheck');
global.self = global; global.window = global; if (!global.crypto) global.crypto = crypto.webcrypto;
require(path.join(root, 'assets/vendor/vim-format.js'));
const OBCVim = require(path.join(wf, 'vim.js')), OBCPresence = require(path.join(wf, 'presence.js'));
require(path.join(wf, 'data.js')); const D = global.OBC_DATA;
(async () => {
  const file = process.argv[2], list = process.argv.includes('--list');
  const b = fs.readFileSync(file), V = global.VimFormat;
  const doc = await V.VimDocument.createFromBfast(new V.BFast({ buffer: b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) }));
  const cols = {};
  for (const [k, t, c] of OBCVim.COLUMNS) cols[k] = (doc[t] && doc[t]['getAll' + c]) ? Array.from((await doc[t]['getAll' + c]()) || []) : [];
  const groups = OBCPresence.presence(cols, D.groups, D.categories, D.statuses, OBCVim.OLD_NAMES);
  const t = { all: [0, 0], reads: [0, 0] }, pp = { all: [0, 0], reads: [0, 0] };
  for (const g of groups) {
    const n = g.element === 'project' ? 1 : g.elements.length; if (!n) continue;
    for (const p of g.params) {
      for (const k of p.reads ? ['all', 'reads'] : ['all']) { t[k][0] += p.filled; t[k][1] += n; pp[k][0] += p.state === 'filled' ? 1 : 0; pp[k][1]++; }
      if (list && (p.state !== 'filled' || process.argv.includes('--all'))) console.log(`  ${g.element}.${p.name}: ${p.filled}/${n}${p.reads ? ' (read by checks)' : ''}`);
    }
  }
  const pc = ([a, b]) => b ? (100 * a / b).toFixed(1) + '%' : '-';
  console.log(`${path.basename(file)}: all OpenBEP parameters ${pc(t.all)} of slots (${t.all[0]}/${t.all[1]}), ${pp.all[0]}/${pp.all[1]} parameters complete; parameters the checks read ${pc(t.reads)} (${t.reads[0]}/${t.reads[1]}), ${pp.reads[0]}/${pp.reads[1]} complete`);
})().catch(e => { console.error(e); process.exitCode = 2; });
