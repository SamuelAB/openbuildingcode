#!/usr/bin/env node
// Lists every bug (data/issues.json) and fix (data/fixes.json) that has no drawing in assets/art.js.
// Run: node tools/check_art.js   Exits with code 1 when something is missing, so it can gate a merge.
const path = require('path'), root = path.join(__dirname, '..');
global.window = {}; global.document = { addEventListener() {}, querySelectorAll() { return []; } };
require(path.join(root, 'assets/art.js'));
const items = [...require(path.join(root, 'data/issues.json')).issues, ...require(path.join(root, 'data/fixes.json')).fixes];
const missing = items.filter(x => !window.BCArt.has(x.id));
if (!missing.length) { console.log(`All ${items.length} bugs and fixes have a drawing.`); process.exit(0); }
console.log(`${missing.length} of ${items.length} have no drawing in assets/art.js:`);
for (const m of missing) console.log(`  ${m.id}  ${m.title}`);
process.exit(1);
