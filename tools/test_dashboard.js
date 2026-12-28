#!/usr/bin/env node
// Checks what dashboard.html reads: the published histories hold no computer paths, and "fixed", "new" and "since" follow from the
// results. Also runs the sample house twice through the same path a person's own files take. Run: node tools/test_dashboard.js
const fs = require('fs'), path = require('path'), assert = require('assert');
const root = path.join(__dirname, '..'), wf = path.join(root, 'tools/vimflex/BuildingCodeCheck');
global.self = global; global.window = global;
require(path.join(root, 'assets/vendor/vim-format.js')); require(path.join(wf, 'data.js'));
const FloorPlan = require(path.join(root, 'assets/floorplan.js')), H = require(path.join(root, 'assets/history.js'));
const deps = { VimFormat: global.VimFormat, FloorPlan, data: global.OBC_DATA, OBCVim: require(path.join(wf, 'vim.js')), OBCEngine: require(path.join(wf, 'engine.js')), OBCPresence: require(path.join(wf, 'presence.js')), OBCFlex: require(path.join(wf, 'core.js')), OBCAdvice: require(path.join(wf, 'advice.js')) };
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
(async () => {
  for (const f of fs.readdirSync(path.join(root, 'data/dashboard'))) {
    const text = fs.readFileSync(path.join(root, 'data/dashboard', f), 'utf8'), h = H.index(JSON.parse(text));
    ok(h.format === H.FORMAT && h.versions.length === 5, f + ' holds five versions');
    ok(!/[A-Z]:\\\\|\\\\Users|\.rvt|autodesk/i.test(text), f + ' holds no path or account from the computer that made the models');
    ok(h.versions.every((v, i) => !i || v.date > h.versions[i - 1].date), f + ' is in date order');
    for (let i = 1; i < h.versions.length; i++) { const c = H.changes(h, i), a = h.versions[i - 1].sum.fail, b = h.versions[i].sum.fail; ok(b - a === c.broke.length + c.found.length - c.fixed.length - c.gone.length, f + ' version ' + (i + 1) + ': the changes add up'); }
    for (const v of h.versions) for (const x of v.results) if (!h.rules[x.r] || !h.elements[x.e]) ok(false, f + ': unknown ' + x.r + ' or ' + x.e);
  }
  const w = H.index(JSON.parse(fs.readFileSync(path.join(root, 'data/dashboard/walkup.json'), 'utf8'))), st = (r, i) => w.versions[i].results.filter(x => x.r === r && x.s === 'fail').length;
  ok([0, 1, 2, 3, 4].map(i => st('zoning-setbacks', i)).join() === '1,1,1,1,0', 'the rear yard falls short until the building is moved');
  ok([0, 1, 2, 3, 4].map(i => st('corridor-width', i)).join() === '0,0,1,1,0', 'the closet narrows the corridor on 21 May and is gone on 18 June');
  const k = w.versions[4].results.find(x => x.r === 'door-width' && x.s === 'fail'); ok(H.since(w, H.id(k), 4) === 2, 'the narrow door dates from the third version');
  ok(H.date('house_2027-04-23.vim') === '2027-04-23' && H.date('mtl_V1_20270507.vim') === '2027-05-07' && H.date('house v2.vim') === null, 'dates are read from file names');
  const b = fs.readFileSync(path.join(root, 'data/examples/sample-house-openbep.vim')), buf = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
  const one = await H.check(buf, { name: 'a_2026-01-01.vim', id: 'V1', date: '2026-01-01' }, deps), two = await H.check(buf, { name: 'a_2026-02-01.vim', id: 'V2', date: '2026-02-01' }, deps), h = H.index(H.join([two, one], { name: 'a' }, deps.data.subset.groups));
  ok(h.versions[0].id === 'V1' && one.results.length > 20 && one.floors.length > 0, 'the sample house is checked and has a plan');
  const c = H.changes(h, 1); ok(!c.fixed.length && !c.broke.length && !c.found.length && !c.gone.length, 'the same file twice shows no change');
  console.log('test_dashboard: ' + n + ' checks pass');
})().catch(e => { console.error(e.message || e); process.exit(1); });
