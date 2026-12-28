/* What to do about each check that failed or could not be decided, in the terms of someone working in Revit.
   Plain data, no page and no VIM Flex call, so any screen can show it. core.js runs it when it is given OBCAdvice.

   advise(report, parsed, cols, labels) -> { items, of }
     items: [{ fact, text, param, hand }]   each distinct piece of advice once.
              param: the parameter to fill in, or ''.
              hand: true when the reader (assets/vim.js) does not read the fact from a .vim file, so no parameter will decide it.
              own: true on a hand item whose text says more than "check it by hand", so a screen should show the text itself.
     of:    one entry per report.results, in the same order: the indexes of its items ([] when there is nothing to do).
   labels: fact -> its words (data/code/facts.json).

   FILL must follow assets/vim.js: tools/test_advice.js fills in what it says on a real model and checks that the fact is then
   known, and fails when a rule reads a fact that the reader sets but FILL does not explain. */
(function (root) {
  const PROJECT = 'Project Information';
  const ALARM = 'a smoke alarm (a device whose family or type name says "smoke")';
  const onProject = (param, what) => ({ param, on: 'project', text: `Fill in ${param} in ${PROJECT}${what ? ': ' + what : ''}.` });
  const onAlarms = (param, what) => ({ param, on: 'alarm', text: `Set the Yes/No parameter ${param} to Yes on every smoke alarm, or on its type, once ${what}.` });
  const onWindow = (param, what) => ({ param, on: 'window', text: `Fill in ${param} on the bedroom window or its type: ${what}.` });

  /* A fact the model does not give -> how to give it. on: what carries the parameter. */
  const FILL = {
    building_area: onProject('OB_Building_Area', 'the footprint of the building'),
    storeys: onProject('OB_Building_StoreysAboveGrade', 'the number of storeys above ground'),
    home_storeys: { param: 'OB_Room_Suite', on: 'room', text: 'Give every room the number of its home in OB_Room_Suite. The check then counts the floors each home has rooms on.' },
    hallway_width: { param: 'OB_Room_WidthClear', on: 'room', text: 'Fill in OB_Room_WidthClear on the room: the narrowest clear width of the hallway or corridor.' },
    storey_has_bedrooms: { param: 'OB_Room_Use', text: 'Place Revit rooms on this level, and set OB_Room_Use on each one (Bedroom, Hallway, Kitchen).' },
    alarm_between_bedrooms: { param: 'OB_Room_Use', text: 'Set OB_Room_Use to Hallway on the room that leads to the bedrooms. The check then looks for a smoke alarm in it. If no hallway leads to them, check by hand that an alarm stands between the bedrooms and the rest of the level.' },
    alarms_listed: { param: 'Description', on: 'alarm', text: 'Write CAN/ULC-S531 in the Description of every smoke alarm type, once the product is listed to it.' },
    alarms_on_ceiling: onAlarms('on_ceiling', 'it is on the ceiling or near it'),
    alarms_hardwired: onAlarms('hardwired', 'it is wired to a circuit with no switch'),
    alarms_battery_backup: onAlarms('battery_backup', 'it has a 7-day battery backup'),
    alarms_interconnected: { param: 'OB_SmokeAlarm_Interconnected', on: 'alarm', text: 'Set OB_SmokeAlarm_Interconnected to Yes on every smoke alarm, once they all sound together. Putting them all in one Revit system also works.' },
    window_opening_area: onWindow('OB_Window_OpeningClearArea', 'the clear area when it is fully open'),
    window_opening_min_side: onWindow('OB_Window_OpeningClearDimensionMin', 'the smaller side of the clear opening'),
    window_well_clearance: onWindow('window_well_clearance', 'a Length, the clear space in front of it inside the window well'),
    window_in_well: { param: 'window_well_clearance', on: 'window', text: 'If the window opens into a window well, add a Length parameter named window_well_clearance to it: the clear space in front of it. If there is no well, there is nothing to fill in: check it by hand.' },
    rise: { param: 'rise', on: 'stair', text: 'Revit gives no Actual Riser Height for this stair. Add a Length parameter named rise to it.' },
    run: { param: 'run', on: 'stair', text: 'Revit gives no Actual Tread Depth for this stair. Add a Length parameter named run to it.' },
    stair_width: { param: 'stair_width', on: 'stair', text: 'Add a Length parameter named stair_width to the stair: the clear width. Revit keeps Actual Run Width on the run, where the check does not look.' },
    headroom: { param: 'OB_Stair_Headroom', on: 'stair', text: 'Fill in OB_Stair_Headroom on the stair: the smallest clear height, straight up from the nosings.' },
    tread_depth: { param: 'tread_depth', on: 'stair', text: 'Add a Length parameter named tread_depth to the stair: the tread from front to back, with its nosing.' },
    handrail_height: { param: 'Railing Height', text: 'Host a handrail on the stair: a railing whose type name says handrail. The check reads its Railing Height.' },
    guard_height: { param: 'guard_height', on: 'guard', text: 'Fill in Railing Height in the railing type, or add a Length parameter named guard_height to the railing.' },
    guard_gap: { param: 'OB_Guard_InfillOpeningMax', on: 'guard', text: 'Fill in OB_Guard_InfillOpeningMax on the railing or its type: the largest ball that passes through it.' },
    drop: { param: 'drop', on: { guard: 'guard', stair: 'stair' }, text: { stair: 'Add a Length parameter named drop to the stair: the fall beside it, or 0 with a wall on both sides. A guard hosted on the stair also works: the full height of the stair is then used.', '': 'Add a Length parameter named drop to the railing: how far a person would fall on its open side.' } },
    fire_rating: { param: 'OB_Element_FireResistanceRating_min', on: 'separation', text: 'Fill in OB_Element_FireResistanceRating_min on the wall or floor type, in minutes.' },
    door_width: { param: 'Width', on: 'door', text: 'Give the door type a Width.' },
    door_height: { param: 'Height', on: 'door', text: 'Give the door type a Height.' },
    door_clear_width: { param: 'OB_Door_WidthClear', on: 'door', text: 'Fill in OB_Door_WidthClear on the door: the clear width when it is open.' },
    building_height: onProject('OB_Building_Height'),
    lot_coverage: { param: 'OB_Site_Area and OB_Building_Area', text: `Fill in OB_Site_Area and OB_Building_Area in ${PROJECT}. The check works out the lot coverage from them.` },
  };
  for (const [fact, param] of [['zone_code', 'Zone'], ['zone_dwellings_min', 'DwellingUnitsMin'], ['zone_dwellings_max', 'DwellingUnitsMax'], ['zone_storeys_min', 'StoreysMin'], ['zone_storeys_max', 'StoreysMax'],
    ['zone_height_max', 'HeightMax'], ['zone_coverage_min', 'LotCoverageMin'], ['zone_coverage_max', 'LotCoverageMax'], ['zone_setback_front_min', 'SetbackFront'], ['zone_setback_side_min', 'SetbackSide'], ['zone_setback_rear_min', 'SetbackRear']])
    FILL[fact] = onProject('OB_Zoning_' + param, 'from the zoning by-law');
  // the reader works these out once it knows the rise
  Object.assign(FILL, { flight_height: FILL.rise, rise_diff_adjacent: FILL.rise, rise_diff_flight: FILL.rise, run_diff_adjacent: FILL.rise, run_diff_flight: FILL.rise });

  const NO_WINDOW = 'The check found no window in this bedroom. Place the window in one of its walls, and check that the room reaches that wall: Revit then gives the window this room as From Room or To Room.';
  const BY_HAND = 'The check does not read this from a .vim file yet, so no parameter will decide it. Check it by hand.';

  // Quebec accepts a bedroom window that falls short when the floor has its own way out
  const wayOut = (rule, sized) => (sized ? (rule === 'bedroom-escape-size' ? 'The window opening is too small' : 'The window does not meet this rule') + '. It is accepted only if this floor has an exit, or another way out that leads directly outside.'
    : 'If this floor has an exit, or another way out that leads directly outside, this rule is met whatever the window.') + ' The check cannot read that from the model, so look at the plan.' + (sized ? ' If there is no such way out, change the window.' : '');

  /* A failed check -> what to change. min: the value is too small; max: too large. */
  const CHANGE = {
    alarm_count: `Place ${ALARM} in the home. If one is there, its type name may not say "smoke".`,
    alarm_on_storey: `Place ${ALARM} on this level. If one is there, check its Level, and that its type name says "smoke".`,
    alarm_in_room: `Place ${ALARM} in this bedroom. If one is there, check that it sits inside the Revit room, and that its type name says "smoke".`,
    alarm_between_bedrooms: `Place ${ALARM} in the hallway that leads to the bedrooms. If one is there, check that it sits inside the Revit room of the hallway.`,
    alarms_interconnected: 'Link the smoke alarms so that they all sound together, then set OB_SmokeAlarm_Interconnected to Yes on each one.',
    alarms_hardwired: 'Wire every smoke alarm to a circuit with no switch, then set hardwired to Yes on each one.',
    alarms_battery_backup: 'Choose smoke alarms with a 7-day battery backup, then set battery_backup to Yes on each one.',
    alarms_on_ceiling: 'Move every smoke alarm to the ceiling or near it, then set on_ceiling to Yes on each one.',
    has_guard: { stair: 'Add a guard on the open side: a railing hosted on the stair.', '': 'Add a guard on the open side.' },
    rise: { max: 'Add risers, so that each one is lower.', min: 'Use fewer risers, so that each one is higher.' },
    run: { min: 'Make the treads deeper.', max: 'Make the treads less deep.' },
    tread_depth: { min: 'Make the treads or their nosing deeper.', max: 'Make the treads or their nosing less deep.' },
    risers: { min: 'Use more risers, or a ramp.' },
    flight_height: { max: 'Add a landing part way up. If the stair already has one, this may not be a real failure: the check only knows the height of the whole stair, so measure each flight by hand.' },
    stair_width: { min: 'Make the stair wider.' },
    headroom: { min: 'Raise or cut back what is above the stair.' },
    handrail_height: { min: 'Raise the handrail.', max: 'Lower the handrail.' },
    guard_height: { min: 'Raise the guard: Railing Height in the railing type.' },
    guard_gap: { max: 'Put the pickets closer together, or use panels.' },
    window_opening_area: { min: 'Choose a window with a larger opening.' }, window_opening_min_side: { min: 'Choose a window that opens wider or higher.' },
    window_well_clearance: { min: 'Make the window well deeper, from the window outward.' },
    hallway_width: { min: 'Move a wall to widen the hallway.' },
    door_width: { min: 'Use a wider door.' }, door_clear_width: { min: 'Use a wider door.' }, door_height: { min: 'Use a higher door.' },
    fire_rating: { min: 'Use a wall or floor type with a higher fire-resistance rating.' },
  };

  // Not something to change in the design: the building is outside this part of the code.
  const SCOPE = { storeys: 'has more than', building_area: 'has a footprint of more than' };

  const pick = (x, k) => x == null || typeof x === 'string' ? x : x[k] !== undefined ? x[k] : x[''];
  const human = s => String(s || '').replace(/_/g, ' ').replace(/^\w/, c => c.toUpperCase());
  const say = (v, u) => v === true ? 'yes' : v === false ? 'no' : Array.isArray(v) ? v.join(' or ') : (typeof v === 'number' ? v.toLocaleString('en-CA') : String(v)) + (u && typeof v === 'number' ? ' ' + u : '');

  function forMissing(fact, kind, noWindow, r) {
    const f = FILL[fact];
    if (fact === 'floor_has_direct_exit') return { fact, text: wayOut(r.rule, !r.missing.some(m => m !== fact)), param: '', hand: true, own: true };
    if (!f) return { fact, text: BY_HAND, param: '', hand: true };
    if (noWindow && /^window_/.test(fact)) return { fact, text: `${NO_WINDOW} Then fill in ${f.param} on the window.`, param: f.param, hand: false };
    return { fact, text: pick(f.text, kind), param: f.param, hand: false };
  }

  function forFailed(c, kind, from, label, rule) {
    const limit = c.test === 'min' || c.test === 'max', known = CHANGE[c.fact];
    // the texts about something absent only fit when it is absent
    let text = limit ? pick(known, c.test) : c.test !== 'condition' && c.actual === false ? pick(known, kind) : undefined;
    if (rule === 'part9-scope' && SCOPE[c.fact]) text = `Part 3 of the code applies to this building instead of Part 9, because it ${SCOPE[c.fact]} ${say(c.required, c.unit)}.`;
    if (!text) text = c.test === 'condition' ? `Change the design so that this holds: ${c.required || label}.`
      : limit ? `Change the design: ${label}, ${c.test === 'min' ? 'at least' : 'at most'} ${say(c.required, c.unit)}.` : `Change the design. ${label}: it must be ${say(c.required, c.unit)}.`;
    text = text.replace(/\.\.$/, '.');
    if (limit && from) text += ` The value checked comes from: ${from.replace(/\.$/, '')}. If it is wrong, correct it there.`;
    return { fact: c.fact, text, param: '', hand: false };
  }

  function advise(report, parsed, cols, labels = {}) {
    const items = [], at = new Map(), kind = new Map(report.elements.map(e => [e.id, e.kind])), prov = parsed.provenance || {};
    const cat = i => String(((cols || {}).catName || [])[((cols || {}).elCat || [])[i]] || '');
    const add = x => { const k = [x.fact, x.text].join('|'); if (!at.has(k)) { at.set(k, items.length); items.push(x); } return at.get(k); };
    const of = report.results.map(r => {
      const k = kind.get(r.element);
      if (r.status === 'missing-info') { const none = k === 'bedroom' && !((parsed.parts || {})[r.element] || []).some(i => /window/i.test(cat(i))); return [...new Set((r.missing || []).map(f => add(forMissing(f, k, none, r))))]; }
      if (r.status === 'fail') return [...new Set((r.checks || []).filter(c => c.ok === false).map(c => add(forFailed(c, k, ((prov[r.element] || {})[c.fact] || {}).note, labels[c.fact] || human(c.fact), r.rule))))];
      return [];
    });
    return { items, of };
  }

  const api = { advise, FILL, CHANGE };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.OBCAdvice = api;
})(typeof window !== 'undefined' ? window : globalThis);
