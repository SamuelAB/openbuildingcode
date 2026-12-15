// Builds data/examples/compliance-report-example.json: a house in Winnipeg checked against the Clear Code stair rules.
// Run: node tools/make_example_report.js
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const engine = require(path.join(ROOT, 'assets/engine.js'));
const rulesPath = process.argv[2] || path.join(ROOT, 'data/code/nbc2020-part9.json');
const doc = JSON.parse(fs.readFileSync(rulesPath, 'utf8'));
const applies = JSON.parse(fs.readFileSync(path.join(ROOT, 'api/v1/applies/MB-winnipeg.json'), 'utf8'));
const rs = applies.rulesets.find(r => r.id === 'clear-code/nbc2020-part9');
const house = { group: 'C', is_house: true, storeys: 2, building_area: 120, occupant_load: 4, occupancy: 'residential', serves_one_home: true, within_home: true, exit_stair: false, service_only: false, exterior: false, sprinklered: false };
const elements = [
  { id: '2Hk$9xQ1v0wPZ3b6mT1aAq', kind: 'stair', label: 'Basement stair', source: { kind: 'ifc', file: 'house-a.ifc', ifc_guid: '2Hk$9xQ1v0wPZ3b6mT1aAq' },
    facts: { ...house, stair: true, bedroom: false, stair_class: 'private', tapered_treads: false, stair_width: 900, headroom: 1980, flight_height: 2700, risers: 13, rise: 208, run: 255, tread_depth: 280,
             rise_diff_adjacent: 3, rise_diff_flight: 5, run_diff_adjacent: 2, run_diff_flight: 4, handrail_height: 900, drop: 2700, has_guard: true, guard_height: 900, guard_gap: 95 } },
  { id: '0mF7c2Lr95Ae$Y4nQb8kZs', kind: 'bedroom', label: 'Basement bedroom window', source: { kind: 'ifc', file: 'house-a.ifc', ifc_guid: '0mF7c2Lr95Ae$Y4nQb8kZs' },
    facts: { ...house, stair: false, bedroom: true, drop: 0, window_opening_area: 0.42, window_opening_min_side: 420, window_in_well: true, window_well_clearance: 800 } }
];
engine.check({
  created: '2026-12-14T00:00:00Z',
  place: { id: applies.place.id, name: `${applies.place.name}, Manitoba`, ruleset_stack: applies.ruleset_stack, applies_url: `https://openbuildingcode.ca/api/v1/applies/${applies.place.id}.json`, as_of: applies.as_of },
  rulesets: [{ id: rs.id, title: rs.title, code: 'NBC 2020', based_on: 'National Building Code of Canada 2020, Part 9 (pilot)', url: rs.url, valid_here: rs.valid_here, doc }],
  elements
}).then(r => {
  fs.writeFileSync(path.join(ROOT, 'data/examples/compliance-report-example.json'), JSON.stringify(r, null, 1) + '\n');
  console.log(r.decision, r.summary);
  for (const x of r.results.filter(x => x.status !== 'not-applicable')) console.log(x.element.slice(0, 4), x.status.padEnd(14), x.rule, x.source.provision, (x.checks || []).filter(c => !c.ok).map(c => `${c.fact} ${c.actual} vs ${c.test} ${c.required}`).join('; '), (x.missing || []).join(','));
});
