/* Moisture in walls: where may foam and other low-permeance layers go? From the layers of each wall in a model.
   Works in the browser (window.BCMoisture), in Node (require) and in .NET through Jint.

   The code (NBC 2020, Division B):
   - Article 9.25.5.1.: a sheet or panel material that stops air (under 0.1 L/(s·m²) at 75 Pa) and vapour (under
     60 ng/(Pa·s·m²)) must be placed as Article 9.25.5.2. says, except wood-based sheathing up to 12.5 mm (Sentence (3)),
     and a material of at least 30 ng/(Pa·s·m²) and RSI 0.7 where the heating degree-days are under 6 000 (Sentence (4)).
   - Article 9.25.5.2.: such a material goes (a) on the warm face, (b) where the thermal resistance outboard of its inner
     surface divided by the resistance inboard of it is at least the ratio of Table 9.25.5.2. for the place's
     heating degree-days, or (c) outboard of an air space vented to the outdoors.
   - Values of the layers: Table A-9.36.2.4.(1)-D (thermal resistance), Table A-9.25.5.1.(1) (air and vapour permeance);
     air films 0.03 outside and 0.12 inside a wall, as in Figure A-9.25.5.2.; heating degree-days from Table C-2.
   Also drawn, for information: the temperature and dew point through the wall at the January design temperature
   (the steady-state "Glaser" method of ISO 13788). The code's table rests on monthly averages over the heating season
   (Note A-9.25.5.2.), so a dew point inside the wall on the coldest day is a warning, not a failure.

   layers: from outside to inside, [{ name, thickness (mm), function }] (as BCFireRating.fromVim / fromIfc give them). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BCMoisture = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const VERSION = '1.0.0';
  const FILM_OUT = 0.03, FILM_IN = 0.12; // Table A-9.36.2.4.(1)-D: exterior 6.7 m/s winter; interior wall, heat flow horizontal
  const RATIO = [[5000, 0.20], [6000, 0.30], [7000, 0.35], [8000, 0.40], [9000, 0.50], [10000, 0.55], [11000, 0.60], [12000, 0.65], [Infinity, 0.75]];
  const minRatio = hdd => RATIO.find(([lim]) => hdd < lim)[1];

  // Material library. rsi: per mm (pm) or for the listed thickness (at t0); perm: ng/(Pa·s·m²) measured at thickness t0
  // (permeance falls in proportion to thickness, Note A-9.25.5.1.(1)); air: true when it stops air (under 0.1 L/(s·m²)).
  // sheet: a sheet or panel material that Article 9.25.5.1. covers. Sources in comments: D = Table A-9.36.2.4.(1)-D,
  // P = Table A-9.25.5.1.(1).
  const LIB = [
    { id: 'air-space', re: /air ?(space|gap|cavity|layer)|rain ?screen|strapping|furring|drainage (gap|plane|mat)|vented/i, label: 'air space', air: false, sheet: false, space: true }, // D: walls 20-90 mm 0.18
    { id: 'poly', re: /poly(ethylene|thene)|\bpoly\b|vapou?r (barrier|retarder)|\bvb\b|6 ?mil/i, label: 'polyethylene vapour barrier', rsi0: 0, perm: 3.7, t0: 0.15, air: true, sheet: true }, // P: 1.6-5.8
    { id: 'foil-gyp', re: /foil.*(gypsum|gwb|drywall)|(gypsum|gwb|drywall).*foil/i, label: 'foil-backed gypsum board', pm: 0.0061, perm: 1, t0: 12.7, air: true, sheet: true }, // P: negligible
    { id: 'gyp-sheathing', re: /(gypsum|glass.?mat|densglass).*sheathing|sheathing.*gypsum|exterior gypsum/i, label: 'gypsum sheathing', pm: 0.0063, perm: 1373, t0: 12.7, air: true, sheet: true }, // D, P
    { id: 'gypsum', re: /gypsum|gwb|drywall|plaster ?board|sheetrock|wallboard/i, label: 'gypsum board', pm: 0.0061, perm: 2600, t0: 12.7, air: true, sheet: true }, // D interior finish, P
    { id: 'polyiso-foil', re: /(polyiso|isocyanurate|\bpir\b).*(foil|imperm)|(foil|imperm).*(polyiso|isocyanurate)/i, label: 'foil-faced polyisocyanurate', pm: 0.03937, perm: 4.3, t0: 27, air: true, sheet: true }, // D impermeably faced, P
    { id: 'polyiso', re: /polyiso|isocyanurate|\bpir\b/i, label: 'paper-faced polyisocyanurate', pm: 0.03818, perm: 61.1, t0: 27, air: true, sheet: true }, // D permeably faced, P
    { id: 'xps', re: /xps|extruded|styrofoam|foamular/i, label: 'extruded polystyrene', pm: 0.035, perm: 23, t0: 25, air: true, sheet: true }, // D; P 23-92, lowest used
    { id: 'eps', re: /\beps\b|expanded poly|bead ?board/i, label: 'expanded polystyrene (Type 2)', pm: 0.028, perm: 86, t0: 25, air: true, sheet: true }, // D; P 86-160, lowest used
    { id: 'spf-cc', re: /(closed.?cell|medium.?density|2 ?lb).*(spray|foam|spf)|spf.*(closed|medium)|spray(ed)? (poly)?urethane foam/i, label: 'medium-density spray foam', pm: 0.036, perm: 96, t0: 25, air: true, sheet: true }, // D, P
    { id: 'spf-oc', re: /(open.?cell|light.?density|0\.5 ?lb).*(spray|foam|spf)|spf.*(open|light)/i, label: 'light-density spray foam', pm: 0.026, perm: 894, t0: 25, air: true, sheet: false }, // D, P
    { id: 'rigid', re: /rigid|foam (board|insulation)|insulating sheathing|continuous insulation/i, label: 'rigid foam board (type not in the model: read as extruded polystyrene)', pm: 0.035, perm: 23, t0: 25, air: true, sheet: true, guess: true },
    { id: 'mw-board', re: /(mineral|rock|stone) ?wool.*(board|rigid|semi)|comfortboard|(semi.?rigid).*(glass|rock|mineral)/i, label: 'semi-rigid mineral wool board', pm: 0.0277, perm: 2000, t0: 25, air: false, sheet: false }, // D; P fibrous: very high
    { id: 'batt', re: /batt|fib(re|er) ?glass|glass ?fib|mineral (fib|wool)|rock ?wool|stone ?wool|cellulose|blown|loose.?fill|insulation/i, label: 'batt or fibre insulation', batt: true, perm: 5000, t0: 25, air: false, sheet: false }, // D blanket and batt
    { id: 'wood-stud', re: /(wood|lumber|timber|metal|steel).*(stud|frame|framing)|stud layer|\bstuds?\b|framing/i, label: 'stud layer', stud: true, perm: 5000, t0: 25, air: false, sheet: false },
    { id: 'plywood', re: /plywood|\bply\b|cdx/i, label: 'plywood', pm: 0.0087, perm: 40, t0: 12.5, air: true, sheet: true, wood: true }, // D generic softwood; P 40-57
    { id: 'osb', re: /\bosb\b|oriented|wafer ?board/i, label: 'oriented strandboard', pm: 0.0098, perm: 44, t0: 11, air: true, sheet: true, wood: true }, // D, P
    { id: 'fibreboard', re: /fib(re|er) ?board|celotex|homasote|insulating board/i, label: 'fibreboard sheathing', pm: 0.016, perm: 100, t0: 12.7, air: false, sheet: true }, // D; P 100-2900
    { id: 'board-sheathing', re: /board sheathing|(wood|lumber|plank) sheathing|shiplap/i, label: 'wood board sheathing', pm: 0.0085, perm: 982, t0: 17, air: false, sheet: true }, // P 17 mm: 982, air high
    { id: 'membrane-sa', re: /self.?adher|peel.?and.?stick|bitum|ice (and|&) water|modified/i, label: 'self-adhered membrane', rsi0: 0, perm: 5, t0: 1, air: true, sheet: true, guess: true },
    { id: 'wrb', re: /house ?wrap|tyvek|typar|spun.?bond|building paper|sheathing (paper|membrane)|felt|weather.?(resistive|barrier)|\bwrb\b|air barrier|membrane/i, label: 'sheathing membrane', rsi0: 0, perm: 370, t0: 1, air: false, sheet: true }, // P: paper 370-1800, spun-bonded 3646
    { id: 'stucco', re: /stucco|plaster|render|lath|parge/i, label: 'stucco or plaster', pm: 0.0009, perm: 75, t0: 20, air: true, sheet: false }, // D cement/lime; P 75-240
    { id: 'brick', re: /brick|stone veneer|masonry veneer|cultured stone/i, label: 'brick or stone veneer', pm: 0.0007, perm: 102, t0: 90, air: true, sheet: false }, // D, P 102-602
    { id: 'cmu', re: /cmu|concrete (masonry|block)|\bblock\b/i, label: 'concrete block', cmu: true, perm: 23, t0: 50, air: true, sheet: false },
    { id: 'concrete', re: /concrete|icf|cast.?in.?place|precast/i, label: 'concrete', pm: 0.0004, perm: 23, t0: 50, air: true, sheet: false }, // D normal density, P 50 mm: 23
    { id: 'siding', re: /siding|clapboard|cladding|shingle|shake|panel ?(metal|vinyl|fib)|hardie|fib(re|er).?cement|vinyl|aluminum|steel|metal|copper|zinc/i, label: 'siding or cladding', rsi0: 0.11, perm: 1e5, t0: 1, air: false, sheet: false, cladding: true }, // D: hollow-backed siding 0.11; with its own drained space
    { id: 'wood', re: /wood|lumber|timber|cedar|pine|spruce|fir|hardwood|softwood/i, label: 'solid wood', pm: 0.0085, perm: 500, t0: 20, air: false, sheet: false } // D SPF framing
  ];

  function classify(layer) {
    const n = `${layer.name || ''} ${layer.function === 'Insulation' || layer.function === 'Thermal/Air Layer' ? 'insulation' : ''}`.trim(), t = +layer.thickness || 0;
    const m = LIB.find(x => x.re.test(n)) || null;
    const out = { name: layer.name, thickness: t, id: m ? m.id : 'unknown', label: m ? m.label : 'not recognised', guess: !!(m && m.guess), notes: [] };
    if (!m) { Object.assign(out, { rsi: 0, perm: Infinity, air: false, sheet: false }); out.notes.push('Material not recognised: counted as no resistance to heat or vapour.'); return out; }
    let rsi;
    if (m.space) rsi = t < 9 ? 0 : t < 20 ? (t < 13 ? 0.15 : 0.16) : 0.18;
    else if (m.batt) rsi = t >= 135 && t <= 155 ? 3.52 : t >= 86 && t <= 95 ? 2.11 : 0.0237 * t; // R12 at 89/92 mm; 140 mm with RSI 3.52 as in Note A-9.25.5.2.
    else if (m.cmu) rsi = t >= 280 ? 0.41 : t >= 230 ? 0.33 : t >= 180 ? 0.32 : t >= 130 ? 0.30 : 0.24; // D: light-weight units, no insulation in cores
    else if (m.stud) rsi = null; // filled or empty: decided by the caller
    else rsi = m.pm != null ? m.pm * t : m.rsi0;
    Object.assign(out, { rsi, perm: m.perm * (m.t0 || 1) / Math.max(t, 0.01), air: m.air, sheet: m.sheet, wood: !!m.wood, cladding: !!m.cladding, space: !!m.space, stud: !!m.stud });
    if (m.space) out.perm = Infinity;
    return out;
  }

  // Saturation vapour pressure over water/ice (Pa), Magnus form as in ISO 13788 Annex E
  const psat = T => T >= 0 ? 610.5 * Math.exp(17.269 * T / (237.3 + T)) : 610.5 * Math.exp(21.875 * T / (265.5 + T));

  /* check(layers, opts) layers from outside to inside.
     opts = { hdd, tOut (°C, January 2.5 %), tIn (21), rhIn (0.35), rhOut (0.8), fillStuds: true, mild: false }
     -> { rows: per layer, total RSI, materials: [each low-permeance sheet material with its ratio and verdict], status, profile } */
  function check(layers, opts = {}) {
    const hdd = opts.hdd == null ? 4500 : opts.hdd, need = minRatio(hdd), notes = [];
    const L = layers.map(classify);
    // a stud layer with nothing drawn in it: the model doesn't say; assume a full batt unless told otherwise
    const hasFill = L.some(c => c.id === 'batt' || c.id === 'spf-cc' || c.id === 'spf-oc');
    L.forEach(c => { if (c.stud) { if (!hasFill && opts.fillStuds !== false) { c.rsi = c.thickness >= 135 && c.thickness <= 155 ? 3.52 : c.thickness >= 86 && c.thickness <= 95 ? 2.11 : 0.0237 * c.thickness; c.assumed = true; c.label = 'stud layer (cavity assumed filled with batts)'; notes.push('The model draws the studs but no insulation, so the cavity is taken to be full of batts.'); } else { c.rsi = 0; c.perm = Infinity; } } });
    // no vapour barrier drawn: the code requires one on the warm side of the insulation (Article 9.25.4.1.); assume it there
    const insul = L.map((c, i) => (c.rsi || 0) >= 0.5 && !c.space ? i : -1).filter(i => i >= 0);
    if (insul.length && !L.some(c => c.id === 'poly' || c.id === 'foil-gyp') && !(L[Math.max(...insul)].sheet && L[Math.max(...insul)].air && L[Math.max(...insul)].perm < 60) && opts.assumeVapourBarrier !== false) {
      const at = Math.max(...insul) + 1, vb = classify({ name: 'Polyethylene vapour barrier', thickness: 0.15 }); vb.assumed = true; vb.label = 'polyethylene vapour barrier (not drawn: assumed, as Article 9.25.4.1. requires one)';
      L.splice(at, 0, vb); notes.push('The model draws no vapour barrier, so one is assumed on the warm side of the insulation, as the code requires.');
    }
    // anything outboard of a drained, vented air space doesn't count outboard (Clause 9.25.5.2.(1)(c)); find the innermost one
    let vent = -1; L.forEach((c, i) => { if (c.space && c.thickness >= 9) vent = i; });
    const R = L.map(c => c.rsi || 0), total = FILM_OUT + FILM_IN + R.reduce((a, b) => a + b, 0);
    const materials = [];
    L.forEach((c, i) => {
      if (!c.sheet || !c.air || !(c.perm < 60) || c.assumed) return;
      const out = { index: i, name: c.name, label: c.label, thickness: c.thickness, perm: c.perm, rsi: c.rsi, guess: c.guess };
      const inboardR = FILM_IN + R.slice(i + 1).reduce((a, b) => a + b, 0), outboardR = FILM_OUT + R.slice(0, i + 1).reduce((a, b) => a + b, 0);
      out.ratio = outboardR / inboardR; out.need = need; out.outboard = outboardR; out.inboard = inboardR;
      const insulInboard = L.slice(i + 1).some(x => (x.rsi || 0) >= 0.3);
      if (c.wood && c.thickness <= 12.75) { out.status = 'exempt'; out.rule = '9.25.5.1.(3)'; out.why = `Wood-based sheathing no more than 12.5 mm thick is exempt${c.thickness > 12.5 ? ` (the model says ${c.thickness} mm: imperial 1/2 inch; Canadian 1/2-inch panels are 12.5 mm)` : ''}.`; }
      else if (c.perm >= 30 && (c.rsi || 0) >= 0.7 && hdd < 6000) { out.status = 'exempt'; out.rule = '9.25.5.1.(4)'; out.why = `At least 30 ng/(Pa·s·m²) and RSI 0.7, where heating degree-days are under 6 000.`; }
      else if (!insulInboard) { out.status = 'pass'; out.rule = '9.25.5.2.(1)(a)'; out.why = 'On the warm face of the assembly.'; }
      else if (vent >= 0 && i < vent) { out.status = 'pass'; out.rule = '9.25.5.2.(1)(c)'; out.why = 'Outboard of an air space; the air space must be vented to the outdoors (Clause 9.27.2.2.(1)(a)).'; out.person = true; }
      else if (out.ratio + 1e-9 >= need) { out.status = 'pass'; out.rule = '9.25.5.2.(1)(b)'; out.why = `Outboard to inboard thermal resistance ${out.ratio.toFixed(2)}, at least the ${need.toFixed(2)} Table 9.25.5.2. asks for at ${hdd} degree-days.`; }
      else { out.status = 'fail'; out.rule = '9.25.5.2.(1)(b)'; out.why = `Outboard to inboard thermal resistance ${out.ratio.toFixed(2)}, under the ${need.toFixed(2)} Table 9.25.5.2. asks for at ${hdd} degree-days. Moisture from inside can condense on its inner face.`; }
      out.maxHdd = (RATIO.filter(([, r]) => r <= out.ratio + 1e-9).pop() || [null])[0];
      materials.push(out);
    });
    const status = materials.some(m => m.status === 'fail') ? 'fail' : materials.length ? 'pass' : 'none';
    return { version: VERSION, hdd, need, layers: L, total, materials, status, notes, profile: opts.tOut == null ? null : profile(L, opts, vent) };
  }

  // temperature, vapour pressure and dew point at each interface, outside -> inside (Glaser, steady state)
  function profile(L, o, vent = -1) {
    const tIn = o.tIn == null ? 21 : o.tIn, tOut = o.tOut, rhIn = o.rhIn == null ? 0.35 : o.rhIn, rhOut = o.rhOut == null ? 0.8 : o.rhOut;
    const pIn = rhIn * psat(tIn), pOut = rhOut * psat(tOut);
    const R = [FILM_OUT, ...L.map(c => c.rsi || 0), FILM_IN], Rt = R.reduce((a, b) => a + b, 0);
    // vapour resistance of each layer = 1 / permeance; air spaces and films ~ none; outboard of a vented air space the air is outdoor air
    const Z = [0, ...L.map((c, i) => i <= vent ? 0 : isFinite(c.perm) && c.perm > 0 ? 1 / c.perm : 0), 0] , Zt = Z.reduce((a, b) => a + b, 0) || 1;
    const pts = []; let r = 0, z = 0;
    for (let i = 0; i <= R.length; i++) {
      const T = tOut + (tIn - tOut) * r / Rt; let p = pOut + (pIn - pOut) * z / Zt;
      pts.push({ i, T, p, ps: psat(T) });
      if (i < R.length) { r += R[i]; z += Z[i]; }
    }
    // where the straight vapour-pressure line rises above saturation, water condenses (Glaser)
    const wet = pts.filter(q => q.p > q.ps + 1e-6);
    return { tIn, tOut, rhIn, pIn, pOut, points: pts, condensation: wet.map(q => ({ at: q.i, T: q.T, p: q.p, ps: q.ps })) };
  }

  // all exterior walls of a model (from BCFireRating.fromVim / fromIfc), grouped by type
  function checkModel(items, opts) {
    const types = new Map();
    for (const it of items) {
      if (it.kind !== 'wall' || !it.assembly || !it.assembly.layers || !it.assembly.layers.length) continue;
      const a = it.assembly, key = String(a.name || it.name).replace(/:\d+$/, '').replace(/^Basic Wall:/, '');
      let t = types.get(key); if (!t) types.set(key, t = { name: key, exterior: a.exterior, count: 0, layers: a.layers, ids: [] });
      t.count++; t.ids.push(it.id); if (a.exterior) t.exterior = true;
    }
    const isExt = t => t.exterior === true || (t.exterior == null && /exterior|ext\b|outside|facade|façade|cladding|brick|siding|stucco/i.test(t.name) && !/interior|partition|party/i.test(t.name));
    return [...types.values()].filter(isExt).map(t => Object.assign(t, { result: check(t.layers, opts) }));
  }

  return { VERSION, RATIO, minRatio, FILM_OUT, FILM_IN, LIB, classify, check, checkModel, psat };
});
