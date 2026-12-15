#!/usr/bin/env node
// Works out the escape result of every recorded fire, awake and asleep, with the same code the page uses
// (assets/smoke-escape.js), and writes summary.json beside the runs.
// Run: node tools/smoke/summarise.js data/smoke/sample-house
const fs = require('fs'), path = require('path');
const S = require(path.join(__dirname, '../../assets/smoke-escape.js'));
const dir = process.argv[2];
const plan = JSON.parse(fs.readFileSync(path.join(dir, 'plan.json'))), index = JSON.parse(fs.readFileSync(path.join(dir, 'index.json')));
const out = { about: 'Escape result of every fire in index.json, from assets/smoke-escape.js. Rebuild with tools/smoke/summarise.js.', assumptions: S.ASSUME, runs: {} };
for (const r of index.runs) {
  const run = JSON.parse(fs.readFileSync(path.join(dir, r.id + '.json')));
  out.runs[r.id] = {};
  for (const when of ['night', 'day']) {
    const s = S.simulate(plan, run, { when }).summary;
    for (const k of ['last_out', 'worst_dose', 'worst_view']) if (s[k] != null) s[k] = +s[k].toFixed(2);
    out.runs[r.id][when] = s;
  }
}
fs.writeFileSync(path.join(dir, 'summary.json'), JSON.stringify(out, null, 1));
const all = Object.values(out.runs).flatMap(r => Object.values(r));
console.log(`${index.runs.length} fires, ${all.length} cases: ${all.filter(s => s.result === 'harm').length} with someone harmed, ${all.filter(s => s.result === 'out').length} with everyone out.`);
