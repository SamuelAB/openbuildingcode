/* Escape and smoke calculator: an open, published-method estimate of how long it takes to get everyone out
   of a building and how long a room stays clear of smoke, compared with a reference design that meets the
   code's prescriptive rules. Works in the browser (window.BCEscape) and in Node (require).

   Methods (all published, all hand-checkable):
   - Movement: the hydraulic flow model in the Society of Fire Protection Engineers Handbook of Fire
     Protection Engineering (Nelson and Mowrer; later Gwynne and Rosenbaum, "Employing the Hydraulic Model
     in Assessing Emergency Movement"). Speed S = k(1 - a D), a = 0.266; flow is greatest at D = 1/(2a)
     = 1.88 persons/m2, where specific flow = k/(4a). Effective width = clear width minus a boundary layer
     on each side (stair walls 0.15 m, doors 0.15 m, corridor walls 0.20 m).
   - Smoke: the NFPA 92 (Standard for Smoke Control Systems) filling equation for a t-squared fire,
     z/H = 0.91 [t tg^-0.4 H^-0.8 (A/H^2)^-0.6]^-1.45, valid for 1 <= A/H^2 <= 23 and z/H >= 0.2
     (NIST IR 5516). It gives the first sign of smoke at height z, which is conservative.
   - Benchmark: Clause 1.2.1.1.(1)(b) of Division A says an alternative solution must perform "as well as"
     the acceptable solutions of Division B. The reference design is the same building with the fewest
     exits, narrowest stairs and doors and longest travel distance the code allows (Articles 3.4.2.1.,
     3.4.2.5., 3.4.3.2., 9.8.2.1., 9.9.3.2., 9.9.6.3., 9.9.7.4. and 9.9.8.2. of the National Building
     Code 2020).
   Nothing here is an approval. Only the authority having jurisdiction can accept an alternative solution. */
(function (root) {
  const VERSION = '1.0.0';
  const A_SPEED = 0.266;
  // step geometry: rise/run in mm -> speed constant k, travel along the stair per metre of height
  const STEPS = {
    '191/254': { k: 1.00, slope: 1.66, label: 'steep: 191 mm rise, 254 mm run' },
    '178/279': { k: 1.08, slope: 1.85, label: 'standard: 178 mm rise, 279 mm run' },
    '165/305': { k: 1.16, slope: 2.08, label: 'easy: 165 mm rise, 305 mm run' },
    '165/330': { k: 1.23, slope: 2.22, label: 'very easy: 165 mm rise, 330 mm run' }
  };
  const K_LEVEL = 1.40;           // corridors, aisles, ramps, doorways
  const BL = { stair: 0.15, door: 0.15 };
  const FSM = k => k / (4 * A_SPEED);               // persons per second per metre of effective width
  const FREE = k => k * (1 - A_SPEED * 0.54);       // speed when density is 0.54 persons/m2 or less
  const CROWD = k => k / 2;                         // speed at the density of greatest flow
  // occupant load (Table 3.1.17.1.), group, and the Part 3 / Part 9 travel distance case
  const USES = {
    apartments: { label: 'Apartments', group: 'C', perBedroom: 2, td: 'other' },
    offices: { label: 'Offices', group: 'D', m2: 9.30, td: 'business' },
    services: { label: 'Personal services (salon, clinic)', group: 'D', m2: 4.60, td: 'business' },
    shop1: { label: 'Shop, ground floor or basement', group: 'E', m2: 3.70, td: 'other' },
    shop2: { label: 'Shop, upper floors', group: 'E', m2: 5.60, td: 'other' },
    restaurant: { label: 'Restaurant or bar (dining space)', group: 'A2', m2: 1.20, td: 'other' },
    classrooms: { label: 'Classrooms', group: 'A2', m2: 1.85, td: 'other' },
    workshop: { label: 'Workshop or manufacturing', group: 'F2', m2: 4.60, td: 'other' }
  };
  const GROWTH = { slow: 600, medium: 300, fast: 150, ultrafast: 75 }; // seconds to reach 1 055 kW
  // one-exit limits: [floor area m2, travel distance m] (Tables 3.4.2.1.-A, 3.4.2.1.-B, 9.9.7.4.)
  const ONE_EXIT_UNSPR = { A2: [150, 15], C: [100, 15], D: [200, 25], E: [150, 15], F2: [150, 10] };
  const ONE_EXIT_SPR = { A2: 200, C: 150, D: 300, E: 200, F2: 200 };
  const PART9_GROUPS = ['C', 'D', 'E', 'F2', 'F3'];

  const r1 = x => Math.round(x * 10) / 10;
  const people = (inp, area) => {
    const u = USES[inp.use];
    if (u.perBedroom) return Math.ceil((inp.bedroomsPerFloor || 0) * u.perBedroom);
    return Math.ceil(area / u.m2);
  };

  // which part of the code applies (Article 1.3.3.3. of Division A)
  function codePart(inp) {
    const g = USES[inp.use].group;
    return inp.storeys <= 3 && inp.floorArea <= 600 && PART9_GROUPS.includes(g) ? 9 : 3;
  }

  // the reference design: what the prescriptive rules require for this building
  function benchmark(inp) {
    const part = codePart(inp), u = USES[inp.use], g = u.group, P = people(inp, inp.floorArea);
    const maxTD = inp.sprinklered ? 45 : u.td === 'business' ? 40 : 30; // 3.4.2.5.(1), 9.9.8.2.(1)
    let oneExit = false, why = [];
    // Group C upper floors: Sentence 3.4.2.1.(3) needs the single exit to be an exterior door near the ground, so the benchmark keeps 2 exits
    if (inp.storeys <= 2 && P <= 60 && !(g === 'C' && inp.storeys > 1)) {
      if (inp.sprinklered && part === 3) { const lim = ONE_EXIT_SPR[g]; oneExit = !!lim && inp.floorArea <= lim && inp.travel <= 25; }
      else { const lim = ONE_EXIT_UNSPR[g]; oneExit = !!lim && inp.floorArea <= lim[0] && inp.travel <= lim[1]; }
    }
    const exits = oneExit ? 1 : 2;
    const refTravel = oneExit ? Math.min(inp.travel, inp.sprinklered && part === 3 ? 25 : (ONE_EXIT_UNSPR[g] || [0, 0])[1]) : maxTD;
    // stair width: aggregate = occupant load x 8 mm (3.4.3.2.(1)(b), 9.8.2.1.(3)); each exit counts for at most half (3.4.3.2.(7), 9.9.8.3.)
    const minStair = part === 9 ? 900 : inp.storeys - 1 > 2 ? 1100 : 900;
    const share = exits > 1 ? 0.5 : 1;
    const perPersonStair = part === 9 && g === 'C' ? 0 : 8;
    const stairW = Math.max(minStair, Math.ceil(P * perPersonStair * share));
    const minDoor = part === 9 ? 800 : 850;
    const doorW = Math.max(minDoor, part === 9 ? 0 : Math.ceil(P * 6.1 * share));
    return { part, exits, stairWidth: stairW, doorWidth: doorW, travel: refTravel, maxTravel: maxTD, step: '178/279', oneExitAllowed: oneExit, peoplePerFloor: P };
  }

  // time for everyone above the exit level to reach the outside, hydraulic model
  function movement(inp, d) {
    const st = STEPS[d.step], P = people(inp, inp.floorArea), upper = Math.max(0, inp.storeys - 1);
    const flows = [], speeds = {};
    for (let i = 0; i < d.exits; i++) {
      const stairEff = Math.max(0, d.stairWidth / 1000 - 2 * BL.stair), doorEff = Math.max(0, d.doorWidth / 1000 - 2 * BL.door);
      flows.push(Math.min(FSM(st.k) * stairEff, FSM(K_LEVEL) * doorEff));
    }
    const flow = flows.reduce((a, b) => a + b, 0);
    speeds.level = FREE(K_LEVEL); speeds.stair = CROWD(st.k);
    const walk = d.travel / speeds.level;
    const stairLen = upper * (inp.storeyHeight * st.slope + 2 * d.stairWidth / 1000); // along the slope plus two landings per storey
    const descend = stairLen / speeds.stair;
    const nUp = P * upper;
    const queue = flow > 0 ? nUp / flow : Infinity;
    // ground floor: its own people leave through the same number of exit doors
    const gFlow = d.exits * FSM(K_LEVEL) * Math.max(0, d.doorWidth / 1000 - 2 * BL.door);
    const ground = walk + (gFlow > 0 ? P / gFlow : Infinity);
    const upperT = upper ? walk + descend + queue : 0;
    return { total: Math.max(ground, upperT), walk, descend, queue, ground, flow, people: P * inp.storeys, peopleAbove: nUp };
  }

  function escapeTime(inp, d, preMult = 1) {
    const m = movement(inp, d);
    return { ...m, detection: inp.detection, premove: inp.premove * preMult, rset: inp.detection + inp.premove * preMult + m.total };
  }

  // remove the widest exit (one exit blocked by fire), as in the code's two-exit logic (9.9.7.4.(2)) and BS 9999
  function blocked(inp, d) {
    if (d.exits <= 1) return null;
    return escapeTime(inp, { ...d, exits: d.exits - 1 });
  }

  // smoke filling of the room where the fire starts
  function smoke(inp) {
    const H = inp.ceiling, A = inp.roomArea, z = inp.clearHeight, tg = GROWTH[inp.growth];
    const notes = [];
    let ratio = A / (H * H), Aeff = A;
    if (ratio > 23) { Aeff = 23 * H * H; notes.push(`The room is wider than the equation's tested range (area / height squared = ${r1(ratio)}, limit 23). The calculation uses ${Math.round(Aeff)} m2 instead, which fills faster, so the answer is on the safe side.`); }
    if (ratio < 1) return { ok: false, note: 'The room is narrower and taller than the equation was tested for (area / height squared below 1). Use a fire model instead.' };
    if (z / H < 0.2) return { ok: false, note: 'The clear height asked for is below 20% of the ceiling height, outside the equation\'s tested range.' };
    if (z >= H) return { ok: false, note: 'The clear height must be lower than the ceiling.' };
    const X = Math.pow(z / (0.91 * H), -1 / 1.45);
    const t = X * Math.pow(tg, 0.4) * Math.pow(H, 0.8) * Math.pow(Aeff / (H * H), 0.6);
    const curve = [];
    for (let s = 0; s <= Math.max(t * 1.6, 60); s += Math.max(2, Math.round(t / 40))) {
      const v = s <= 0 ? H : Math.min(H, H * 0.91 * Math.pow(s * Math.pow(tg, -0.4) * Math.pow(H, -0.8) * Math.pow(Aeff / (H * H), -0.6), -1.45));
      curve.push([s, Math.max(0, v)]);
    }
    return { ok: true, aset: t, tg, notes, curve };
  }

  // people in the room where the fire starts: they see it, so no detection delay
  function roomEscape(inp) {
    const u = USES[inp.use], area = inp.roomArea;
    const P = u.perBedroom ? 2 : Math.ceil(area / u.m2);
    const travel = Math.sqrt(2 * area);
    const doorEff = Math.max(0, inp.roomDoor / 1000 - 2 * BL.door), flow = FSM(K_LEVEL) * doorEff;
    const t = inp.roomPremove + travel / FREE(K_LEVEL) + (flow > 0 ? P / flow : Infinity);
    return { people: P, travel, t };
  }

  // where the design departs from the prescriptive rules (these are the alternative solution items)
  function departures(inp, ref) {
    const part = ref.part, out = [];
    const art = { exits: part === 9 ? '9.9.8.2.' : '3.4.2.1.', travel: part === 9 ? '9.9.8.2.' : '3.4.2.5.', stair: part === 9 ? '9.8.2.1.' : '3.4.3.2.', door: part === 9 ? '9.9.6.3.' : '3.4.3.2.' };
    if (inp.exits < ref.exits) out.push({ what: `${inp.exits} exit stair${inp.exits === 1 ? '' : 's'} where the code requires ${ref.exits}`, article: art.exits });
    if (inp.travel > ref.maxTravel || (ref.oneExitAllowed && inp.exits === 1 && inp.travel > ref.travel)) out.push({ what: `travel distance ${inp.travel} m where the code allows ${ref.exits === 1 && inp.exits === 1 ? ref.travel : ref.maxTravel} m`, article: art.travel });
    if (inp.stairWidth < ref.stairWidth) out.push({ what: `stairs ${inp.stairWidth} mm wide where the code requires ${ref.stairWidth} mm`, article: art.stair });
    if (inp.doorWidth < ref.doorWidth) out.push({ what: `exit doors ${inp.doorWidth} mm wide where the code requires ${ref.doorWidth} mm`, article: art.door });
    if (inp.step === '191/254') out.push({ what: 'steps steeper than 180 mm rise and 280 mm run', article: part === 9 ? '9.8.4.1.' : '3.4.3.2.' });
    return out;
  }

  function run(inp) {
    const ref = benchmark(inp);
    const design = { exits: inp.exits, stairWidth: inp.stairWidth, doorWidth: inp.doorWidth, travel: inp.travel, step: inp.step };
    const d = escapeTime(inp, design), b = escapeTime(inp, ref);
    const dB = blocked(inp, design), bB = blocked(inp, ref);
    const sm = smoke(inp), room = roomEscape(inp);
    const sens = [0.5, 2].map(m => ({ mult: m, design: escapeTime(inp, design, m).rset, bench: escapeTime(inp, ref, m).rset }));
    const dep = departures(inp, ref);
    const checks = [];
    checks.push({ id: 'time', label: 'Escape time, all exits open', ok: d.rset <= b.rset + 0.5, design: d.rset, bench: b.rset });
    if (bB) checks.push({ id: 'blocked', label: 'Escape time, one exit blocked by fire', ok: dB ? dB.rset <= bB.rset + 0.5 : false, design: dB ? dB.rset : null, bench: bB.rset,
      note: dB ? '' : 'The design has only one way out. When fire blocks it, no one above the ground floor can leave by the stairs. Escape time alone cannot show this is as safe as the code\'s two-exit benchmark; other measures (sprinklers throughout, a stair protected from smoke, balconies firefighters can reach) need their own analysis, which this calculator does not do.' });
    if (sm.ok) checks.push({ id: 'smoke', label: 'Room where the fire starts: everyone out before smoke reaches head height', ok: room.t < sm.aset, design: room.t, bench: sm.aset });
    const allOk = checks.every(c => c.ok);
    return { version: VERSION, input: inp, part: ref.part, reference: ref, design: d, bench: b, designBlocked: dB, benchBlocked: bB, smoke: sm, room, sensitivity: sens, departures: dep, checks, allOk };
  }

  const api = { run, benchmark, smoke, movement, USES, STEPS, GROWTH, VERSION, FSM, FREE, K_LEVEL };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.BCEscape = api;
})(typeof window !== 'undefined' ? window : globalThis);
