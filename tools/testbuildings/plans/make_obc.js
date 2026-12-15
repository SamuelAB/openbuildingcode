// Writes the Open Building Code project files for the Montreal test buildings, the way project.html does: the zone's
// rules come from data/zoning/zones/QC-montreal.json (what the zoning card returns once the borough and zone are typed).
// Run from anywhere: node tools/testbuildings/plans/make_obc.js
const path = require('path'), fs = require('fs');
const root = path.join(__dirname, '..', '..', '..');
const P = require(path.join(root, 'assets/project.js'));
const applies = JSON.parse(fs.readFileSync(path.join(root, 'api/v1/applies/QC-montreal.json'), 'utf8'));
const MTL = JSON.parse(fs.readFileSync(path.join(root, 'data/zoning/zones/QC-montreal.json'), 'utf8'));
const tb = path.join(root, 'tools/testbuildings') + '/';
const SITES = {
  triplex: { address: '4389-4391, rue Marquette, Montréal (Québec)', lot: '2 316 860', existing: 'Duplex, 2 dwellings (demolished in this fictional project)', zone: '0443',
    zoneSheet: 'http://www1.ville.montreal.qc.ca/CartesInteractives/plateau/zonage/RU_Zone_0443.pdf', uses: 'H.2-4', storeys_min: 2, storeys_max: 3,
    answers: { use: 'C', homes: 3, storeys: 3, area: 100, bedrooms: 9, lot: 205.2, sprinklered: false, combustible: true }, lot_m: [7.6, 27], lat: 45.53170, lon: -73.57358 },
  walkup: { address: '4365-4375, rue Fabre, Montréal (Québec)', lot: '1 884 836', existing: 'Multiplex, 6 dwellings (demolished in this fictional project)', zone: '0390',
    zoneSheet: 'http://www1.ville.montreal.qc.ca/CartesInteractives/plateau/zonage/RU_Zone_0390.pdf', uses: 'H.2-4', storeys_min: 3, storeys_max: 3,
    answers: { use: 'C', homes: 8, storeys: 3, area: 163, bedrooms: 16, sprinklered: false, combustible: true }, lot_m: null, lat: 45.53097, lon: -73.57391 } };
for (const [slug, s] of Object.entries(SITES)) {
  const z = MTL.zones['plateau:' + s.zone], b = MTL.boroughs.plateau;
  const facts = { zone: { value: s.zone }, ...Object.fromEntries(Object.entries(z.facts).map(([k, v]) => [k, { value: v.value }])) };
  const site = { address: s.address, town: 'Montréal', province: 'QC', lat: s.lat, lon: s.lon, code: applies.ruleset_stack_label, place: 'QC-montreal',
    zoning: { status: 'found', bylaw: { name: "Règlement d'urbanisme de l'arrondissement du Plateau-Mont-Royal (01-277)" }, facts } };
  site.zoning.facts.units_min && (s.units = [site.zoning.facts.units_min.value, site.zoning.facts.units_max.value]);
  const params = P.build(s.answers, site);
  const spec = JSON.parse(fs.readFileSync(tb + `mtl_${slug}.json`, 'utf8'));
  const out = {
    format: 'openbep-project/1', made_by: 'https://openbuildingcode.ca/project.html (OBCProject.build, run from Node for this test)',
    fiction: 'Real lot, fictional project: the existing building is demolished and the test building is built in its place. Not a real application.',
    site: { address: s.address, place: 'QC-montreal', cadastre_lot: s.lot, existing_building: s.existing, lot_size_m: s.lot_m, lot_size_note: 'Estimated from the City map; confirm on Infolot.',
      zoning: { bylaw: b.bylaw.number, zone: s.zone, sheet: b.zone_sheet.replace('{zone}', s.zone), sheet_updated: '2025-11-28', uses: s.uses, units_min: s.units[0], units_max: s.units[1], storeys_min: s.storeys_min, storeys_max: s.storeys_max, height_max_m: 12.5,
        side_setback_min_m: 1.5, side_setback_note: 'Applies only where the building is not built against the neighbour (contiguous rows: 0).', rear_setback_min_m: 3.0, coverage_min_pct: 30, coverage_max_pct: 70 } },
    ruleset: { applies: 'https://openbuildingcode.ca/api/v1/applies/QC-montreal.json', ruleset_stack: applies.ruleset_stack, ruleset_stack_label: applies.ruleset_stack_label,
      encoded: 'clear-code/nbc2020-part9 (data/code/nbc2020-part9.json)', valid_here: ((applies.rulesets || []).find(r => r.id === 'clear-code/nbc2020-part9') || {}).valid_here || 'unknown',
      gap: 'No Quebec ruleset is encoded: the checker runs NBC 2020 Part 9 as written, while Montréal enforces the Quebec Construction Code, Chapter I. Until there is one, results on the articles Quebec changes are marked changed here and the decision is refer.' },
    targets: { openbep_parameters_filled: [0.90, 0.95], openbep_requirement_file: `OpenBEP-requirements-mtl_${slug}.json`, openbep_plan: `mtl_${slug}.openbep.json`, milestone: 'final90' },
    parameters: params,
    expected: { code: spec.expected.code.filter(e => !/^zoning-/.test(e.rule)), quality: spec.expected.quality,
      // zoning on these parameters (tools/test_zoning.js checks them); the model's own answer key is in mtl_<b>.json
      zoning: slug === 'walkup'
        ? [{ check: 'dwellings allowed', rule: 'zoning-uses', result: 'pass', why: 'Zone 0390 allows H.2-4: H.2 to H.4, 2 to 8 homes (H.4 is 4 to 8). The walk-up has 8. The first key read H.2-4 as 2 to 4 homes and said fail.' }, { check: 'storeys', rule: 'zoning-storeys', result: 'pass', why: '3 storeys; the zone requires exactly 3.' }]
        : [{ check: 'dwellings allowed', rule: 'zoning-uses', result: 'pass', why: '3 dwellings in H.2-4 (2 to 8)' }, { check: 'storeys', rule: 'zoning-storeys', result: 'pass', why: '3 storeys, 2 to 3 allowed' }, { check: 'lot coverage', rule: 'zoning-coverage', result: 'pass', why: '100 m2 on 205.2 m2 (7.6 x 27 m): 48.7 %, between 30 and 70 %' }],
      probes: spec.expected.probes }
  };
  fs.writeFileSync(tb + `plans/mtl_${slug}.obc-project.json`, JSON.stringify(out, null, 1));
  console.log(slug, params.length, 'params:', params.map(p => p.name).join(', '));
}
