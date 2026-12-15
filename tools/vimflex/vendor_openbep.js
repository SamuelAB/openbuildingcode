#!/usr/bin/env node
// Copies OpenBEP's own requirement evaluator into the compliance dashboards workflow, so the dashboards score a model
// with exactly the rules of the BEP Builder (compliance/tools/reqeval.js, proven equal to the Builder) and build the
// model table the way OpenBEP's snapshot path does (snapshotTables in compliance/tools/snapshots_to_series.js).
// Usage: node tools/vimflex/vendor_openbep.js <path to an openbep clone>
// Writes tools/vimflex/ComplianceDashboards/openbep-eval.js (window.OpenBEPEval in the page, module.exports in Node).
const fs = require('fs'), path = require('path'), cp = require('child_process');
const src = process.argv[2];
if (!src) { console.log('Usage: node tools/vimflex/vendor_openbep.js <openbep clone>'); process.exit(2); }
const rd = p => fs.readFileSync(path.join(src, p), 'utf8');
let commit = ''; try { commit = cp.execSync('git rev-parse --short HEAD', { cwd: src }).toString().trim(); } catch (_) { /* not a git checkout */ }
const req = rd('compliance/tools/reqeval.js').replace(/'use strict';\n/, '').replace(/\nmodule\.exports = [^\n]*\n?/, '\n');
const s2s = rd('compliance/tools/snapshots_to_series.js');
const a = s2s.indexOf('// ---- Tables'), b = s2s.indexOf('// Every required value of every element of one version');
if (a < 0 || b < 0) throw new Error('snapshots_to_series.js changed: snapshotTables not found');
const out = `/* Vendored from OpenBEP (github.com/SamuelAB/openbep${commit ? ' @ ' + commit : ''}, Apache-2.0) by tools/vimflex/vendor_openbep.js. Do not edit here.
   compliance/tools/reqeval.js, whole, and snapshotTables() from compliance/tools/snapshots_to_series.js. */
(function (root) {
'use strict';
${req}
${s2s.slice(a, b)}
const api = { norm, holds, stateOf, place, elementStates, percentages, namesFor, catName, snapshotTables };
if (typeof module === 'object' && module.exports) module.exports = api; else root.OpenBEPEval = api;
})(typeof window !== 'undefined' ? window : globalThis);
`;
const dest = path.join(__dirname, 'ComplianceDashboards/openbep-eval.js');
fs.writeFileSync(dest, out);
console.log('vendor_openbep: wrote', path.relative(process.cwd(), dest), Math.round(out.length / 1024) + ' KB', commit ? '(openbep ' + commit + ')' : '');
