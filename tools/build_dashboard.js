#!/usr/bin/env node
// Checks every dated version of the test buildings and writes what dashboard.html reads: data/dashboard/{project}.json.
// The models are not in the repository (each .vim holds the path and user name of the computer that exported it), so give their folder:
//   node tools/build_dashboard.js FOLDER      with mtl_walkup_V1_2027-04-23.vim and so on, named as in tools/testbuildings/plans/versions.json
// Rerun it after the rules, the .vim reader (assets/vim.js) or the overlays change.
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'), wf = path.join(root, 'tools/vimflex/BuildingCodeCheck'), dir = process.argv[2];
if (!dir) { console.error('Usage: node tools/build_dashboard.js FOLDER_OF_VIM_FILES'); process.exit(1); }
global.self = global; global.window = global;
require(path.join(root, 'assets/vendor/vim-format.js')); require(path.join(root, 'assets/floorplan.js')); require(path.join(wf, 'data.js'));
const H = require(path.join(root, 'assets/history.js'));
const deps = { VimFormat: global.VimFormat, FloorPlan: global.FloorPlan || require(path.join(root, 'assets/floorplan.js')), data: global.OBC_DATA, OBCVim: require(path.join(wf, 'vim.js')), OBCEngine: require(path.join(wf, 'engine.js')), OBCPresence: require(path.join(wf, 'presence.js')), OBCFlex: require(path.join(wf, 'core.js')), OBCAdvice: require(path.join(wf, 'advice.js')) };
const J = p => JSON.parse(fs.readFileSync(path.join(root, p), 'utf8'));
const applies = J('api/v1/applies/QC-montreal.json'), overlay = J('data/code/overlays/QC.json'), zones = J('data/zoning/zones/QC-montreal.json'), climate = J('data/climate-c2.json').places.find(p => p[0] === 'Montréal (City Hall)');

(async () => {
  for (const p of J('tools/dashboard/projects.json').projects) {
    const obc = J(`tools/testbuildings/plans/${p.model}.obc-project.json`), s = obc.site, z = s.zoning;
    const typed = Object.fromEntries(obc.parameters.map(q => [q.name, { value: q.value, from: q.from }]));
    const lot = { width: s.lot_size_m[0], depth: s.lot_size_m[1], building_area: typed.OB_Building_Area && typed.OB_Building_Area.value, note: s.lot_size_note, ...p.lot };
    const files = fs.readdirSync(dir).filter(f => f.startsWith(p.model + '_V') && f.endsWith('.vim')).sort();
    if (!files.length) { console.error('no files for ' + p.model); process.exitCode = 1; continue; }
    const vs = [];
    for (const f of files) {
      const b = fs.readFileSync(path.join(dir, f)), v = /_(V\d+)_/.exec(f)[1];
      vs.push(await H.check(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), { name: f, id: v, date: H.date(f), story: (p.changes || {})[v], lot }, deps));
    }
    const h = H.join(vs, {
      id: p.id, name: p.name, address: s.address, lat: typed.Latitude.value, lon: typed.Longitude.value, fiction: obc.fiction, lot, cadastre_lot: s.cadastre_lot, street: p.street,
      zoning: { ...z, bylaw_title: typed.OB_Zoning_Bylaw.value, borough: p.borough }, typed, fire: p.fire,
      climate: { name: climate[0], jan25: climate[2], hdd: climate[3], source: 'National Building Code of Canada 2020, Division B, Appendix C, Table C-2' },
      code: { label: applies.ruleset_stack_label, layers: applies.layers, as_of: applies.as_of, overlay: { title: overlay.title, url: overlay.source_url, read: overlay.read, rules: overlay.rules.map(o => ({ op: o.op, id: o.id || o.rule.id, title: o.rule && o.rule.title || (global.OBC_DATA.subset.rules.find(r => r.id === o.id) || {}).title, why: o.why })) } },
      find_zone: zones.find_zone
    }, global.OBC_DATA.subset.groups);
    const out = path.join(root, 'data/dashboard', p.id + '.json'), text = JSON.stringify(h);
    if (/[A-Za-z]:\\\\|\\\\Users/.test(text)) throw new Error('a computer path is in ' + out);
    fs.writeFileSync(out, text + '\n'); H.index(h);
    console.log(p.id, Math.round(text.length / 1024) + ' KB', h.versions.map(v => `${v.id} ${JSON.stringify(v.sum)}`).join('\n   '));
  }
})().catch(e => { console.error(e); process.exit(1); });
