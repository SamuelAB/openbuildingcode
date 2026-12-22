const P = require('/home/user/openbuildingcode/assets/project.js');
const fs = require('fs');
const applies = JSON.parse(fs.readFileSync('/home/user/openbuildingcode/api/v1/applies/QC-montreal.json', 'utf8'));
const tb = '/home/user/openbuildingcode/tools/testbuildings/';
const SITES = {
  triplex: { address: '4389-4391, rue Marquette, Montréal (Québec)', lot: '2 316 860', existing: 'Duplex, 2 dwellings (demolished in this fictional project)', zone: '0443',
    zoneSheet: 'http://www1.ville.montreal.qc.ca/CartesInteractives/plateau/zonage/RU_Zone_0443.pdf', uses: 'H.2-4', storeys_min: 2, storeys_max: 3,
    answers: { use: 'C', homes: 3, storeys: 3, area: 100, bedrooms: 9, sprinklered: false, combustible: true }, lot_m: [7.6, 27], lat: 45.53170, lon: -73.57358 },
  walkup: { address: '4365-4375, rue Fabre, Montréal (Québec)', lot: '1 884 836', existing: 'Multiplex, 6 dwellings (demolished in this fictional project)', zone: '0390',
    zoneSheet: 'http://www1.ville.montreal.qc.ca/CartesInteractives/plateau/zonage/RU_Zone_0390.pdf', uses: 'H.2-4', storeys_min: 3, storeys_max: 3,
    answers: { use: 'C', homes: 8, storeys: 3, area: 163, bedrooms: 16, sprinklered: false, combustible: true }, lot_m: [13.7, 17.5], lot_note: 'Assumed for this test (not surveyed): 13.7 x 17.5 m. Building 13.4 x 12.2 m set 2.6 m back from the street, so the rear yard is 2.7 m. Confirm the real lot on Infolot.', lat: 45.53097, lon: -73.57391 } };
for (const [slug, s] of Object.entries(SITES)) {
  const facts = { zone: { value: s.zone }, height_max_m: { value: 12.5 }, storeys_max: { value: s.storeys_max }, side_setback_min_m: { value: 1.5 }, rear_setback_min_m: { value: 3.0 }, coverage_max_pct: { value: 70 },
    uses: { value: s.uses }, units_min: { value: 2 }, units_max: { value: 8 }, storeys_min: { value: s.storeys_min }, coverage_min_pct: { value: 30 } };
  const site = { address: s.address, town: 'Montréal', province: 'QC', lat: s.lat, lon: s.lon, code: applies.ruleset_stack_label, place: 'QC-montreal',
    zoning: { status: 'found', bylaw: { name: "Règlement d'urbanisme de l'arrondissement du Plateau-Mont-Royal (01-277)" }, facts } };
  // lot area (m2) from the lot size, so Start a project writes OB_Site_Area and lot coverage can be checked
  const params = P.build({ ...s.answers, lot: Math.round(s.lot_m[0] * s.lot_m[1] * 10) / 10 }, site);
  const spec = JSON.parse(fs.readFileSync(tb + `mtl_${slug}.json`, 'utf8'));
  const out = {
    format: 'openbep-project/1', made_by: 'https://openbuildingcode.ca/project.html (OBCProject.build, run from Node for this test)',
    fiction: 'Real lot, fictional project: the existing building is demolished and the test building is built in its place. Not a real application.',
    site: { address: s.address, place: 'QC-montreal', cadastre_lot: s.lot, existing_building: s.existing, lot_size_m: s.lot_m, lot_size_note: s.lot_note || 'Estimated from the City map; confirm on Infolot.',
      zoning: { bylaw: '01-277', zone: s.zone, sheet: s.zoneSheet, sheet_updated: '2025-11-28', uses: s.uses, storeys_min: s.storeys_min, storeys_max: s.storeys_max, height_max_m: 12.5,
        side_setback_min_m: 1.5, side_setback_note: 'Applies only where the building is not built against the neighbour (contiguous rows: 0).', rear_setback_min_m: 3.0, coverage_min_pct: 30, coverage_max_pct: 70 } },
    ruleset: { applies: 'https://openbuildingcode.ca/api/v1/applies/QC-montreal.json', ruleset_stack: applies.ruleset_stack, ruleset_stack_label: applies.ruleset_stack_label,
      encoded: 'clear-code/nbc2020-part9 (data/code/nbc2020-part9.json)', valid_here: ((applies.rulesets || []).find(r => r.id === 'clear-code/nbc2020-part9') || {}).valid_here || 'unknown',
      gap: 'No Quebec ruleset is encoded: the checker runs NBC 2020 Part 9 as written, while Montréal enforces the Quebec Construction Code, Chapter I.' },
    targets: { openbep_parameters_filled: [0.90, 0.95], openbep_requirement_file: `OpenBEP-requirements-mtl_${slug}.json`, openbep_plan: `mtl_${slug}.openbep.json`, milestone: 'final90' },
    parameters: params,
    expected: { code: spec.expected.code, quality: spec.expected.quality, zoning: slug === 'walkup' ? [{ check: 'dwellings allowed', rule: 'zoning-uses', result: 'pass', why: 'Zone 0390 allows H.2-4: categories H.2 (2 dwellings), H.3 (3) and H.4 (4 to 8), 01-277 a. 137-139. The walk-up has 8.' }, { check: 'storeys', rule: 'zoning-storeys', result: 'pass', why: '3 storeys; the zone requires exactly 3.' }, { check: 'rear setback', rule: 'zoning-rear-setback', result: 'fail', why: 'Rear yard 2.7 m on the assumed 17.5 m lot; 3.0 m required up to 12.5 m high.' }, { check: 'lot coverage', rule: 'zoning-coverage', result: 'pass', why: '163 m2 on 240 m2 (assumed), 68 %, under 70 %' }] :
      [{ check: 'dwellings allowed', rule: 'zoning-uses', result: 'pass', why: '3 dwellings in H.2-4' }, { check: 'storeys', rule: 'zoning-storeys', result: 'pass', why: '3 storeys, 2 to 3 allowed' }, { check: 'lot coverage', rule: 'zoning-coverage', result: 'pass', why: 'About 100 m2 on about 205 m2, 49 %, under 70 %' }],
      probes: spec.expected.probes }
  };
  fs.writeFileSync(`plans/mtl_${slug}.obc-project.json`, JSON.stringify(out, null, 1));
  console.log(slug, params.length, 'params:', params.map(p => p.name).join(', '));
}
