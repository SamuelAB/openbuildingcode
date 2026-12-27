/* Clear Code, read as a book: every rewritten rule in design order, chapter by chapter.
   Clear Code numbers (chapter.section.rule) come first; national code references are behind the switch in the frozen bar.
   Drawings: one per chapter (FIGS below) and one per rule where it helps (assets/bookart.js).
   Tables: data/code/clear-tables.json by rule id, or a rule's own "table".
   Data: data/code/nbc2020-part9.json (rules, groups, story steps), data/code/coverage.json, data/issues.json, data/code/codemap.json. */
(async function () {
  // volumes of the rewrite: ?part=<key> picks one; each is a data/code/nbc2020-<file>.json
  const VOLS = {
    '9': {file: 'part9', name: 'Part 9', label: 'Part 9: houses and small buildings'},
    '3': {file: 'part3', name: 'Part 3', label: 'Part 3: large buildings'},
    'a': {file: 'div-a', name: 'Division A', label: 'Division A: what the code covers and why',
      lede: 'What the code applies to, which Part governs your building, how to comply, what its key words mean, and the objectives every rule serves.'},
    'general': {file: 'general', name: 'Division B Part 1 and Division C', label: 'General rules and paperwork',
      lede: 'The climate and seismic data you design with, the referenced standards, and the paperwork: drawings, professional design and review, alternative solutions.'},
    '2': {file: 'part2', name: 'Part 2', label: 'Part 2: farm buildings',
      lede: 'Barns, greenhouses and other farm buildings: how big, how protected from fire, how people get out, and farm hazards like manure gases.'},
    '4': {file: 'part4', name: 'Part 4', label: 'Part 4: structural design',
      lede: 'The structural design method for buildings outside Part 9: loads from use, snow, wind and earthquakes, then foundations and materials.'},
    '5': {file: 'part5', name: 'Part 5', label: 'Part 5: walls, roofs and floors that separate inside from outside',
      lede: 'How walls, roofs and floors must control heat, air, vapour, rain, ground water and sound in buildings outside Part 9.'},
    '6': {file: 'part6', name: 'Part 6', label: 'Part 6: heating, ventilating and air-conditioning',
      lede: 'Heating, ventilation, ducts, piping and cooling in buildings outside Part 9.'},
    '7-8': {file: 'part7-8', name: 'Parts 7 and 8', label: 'Parts 7 and 8: plumbing and construction sites',
      lede: 'Plumbing (mostly through the National Plumbing Code) and keeping the public safe around construction and demolition sites.'},
    // the other national model codes, one volume each (data/code/<key>2020.json, built by tools/build_code_volume.py)
    'nfc': {path: 'nfc2020', other: 'NFC', name: 'Fire Code', label: 'National Fire Code',
      lede: 'Keeping a building safe once it is in use: housekeeping, fire safety plans, storage of flammable liquids and dangerous goods, hazardous processes, construction sites, and testing fire protection equipment.'},
    'npc': {path: 'npc2020', other: 'NPC', name: 'Plumbing Code', label: 'National Plumbing Code',
      lede: 'Pipes, fittings, traps, drains, vents and water supply: what plumbing must be made of, how it is sized and installed, and how it is tested.'},
    'necb': {path: 'necb2020', other: 'NECB', name: 'Energy Code', label: 'National Energy Code for Buildings',
      lede: 'How much energy a building outside Part 9 may use: insulation and airtightness, lighting, heating, ventilating and cooling, hot water, electrical power, and the energy-model path.'}
  };
  const qp = new URLSearchParams(location.search).get('part');
  const PKEY = VOLS[qp] ? qp : '9', VOL = VOLS[PKEY], PART = /^\d$/.test(PKEY) ? +PKEY : PKEY;
  const [doc, cov9, issDoc, tabDoc] = await Promise.all([
    fetch(`data/code/${VOL.path || 'nbc2020-' + VOL.file}.json`).then(r => r.json()),
    PART === 9 ? fetch('data/code/coverage.json').then(r => r.json()) : null,
    fetch('data/issues.json').then(r => r.json()),
    fetch('data/code/clear-tables.json').then(r => r.json()).catch(() => ({tables: {}}))
  ]);
  const cov = PART === 9 ? cov9 : doc.coverage;
  // which Articles of the code map belong to this volume
  const inVol = a => VOL.other ? true : PKEY === 'a' ? a.d === 'A' : PKEY === 'general' ? a.d === 'C' || (a.d === 'B' && a.a.startsWith('1.')) : PKEY === '7-8' ? a.d === 'B' && /^[78]\./.test(a.a) : a.d === 'B' && a.a.startsWith(PKEY + '.');
  const MAPVOL = !!window.BCTreemap;
  const $ = s => document.querySelector(s);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
  const fmt = n => n.toLocaleString('en-CA').replace(/,/g, ' ');
  const issById = Object.fromEntries(issDoc.issues.map(i => [i.id, i]));
  const artKey = a => a.replace(/\.$/, '').split('.').map(Number);
  const cmp = (a, b) => { const x = artKey(a), y = artKey(b); for (let i = 0; i < Math.max(x.length, y.length); i++) { const d = (x[i] || 0) - (y[i] || 0); if (d) return d; } return 0; };

  // ---- drawings: one per chapter, architectural drafting conventions (section or plan, thin dimension lines
  // with oblique ticks, capital labels, poché for cut material). Labels name only what is drawn.
  const tk = (x, y) => `M${x - 3.5} ${y + 3.5}L${x + 3.5} ${y - 3.5}`;
  const dimV = (x, y1, y2, lb, v, side = 'end') => { const tx = side === 'end' ? x - 6 : x + 6, m = (y1 + y2) / 2;
    return `<g class="dim"><line x1="${x}" y1="${y1}" x2="${x}" y2="${y2}"/><path class="tk" d="${tk(x, y1)}${tk(x, y2)}"/></g><text class="lb" x="${tx}" y="${m - 2}" text-anchor="${side}">${lb}</text>${v ? `<text class="v" x="${tx}" y="${m + 11}" text-anchor="${side}">${v}</text>` : ''}`; };
  const dimH = (x1, x2, y, lb, v) => `<g class="dim"><line x1="${x1}" y1="${y}" x2="${x2}" y2="${y}"/><path class="tk" d="${tk(x1, y)}${tk(x2, y)}"/></g><text class="lb" x="${(x1 + x2) / 2}" y="${y - 6}" text-anchor="middle">${lb}${v ? ` <tspan class="v">${v}</tspan>` : ''}</text>`;
  const lead = (x1, y1, x2, y2, t, anchor = 'start') => `<path class="leader" d="M${x1} ${y1}L${x2} ${y2}"/><circle class="dot" cx="${x1}" cy="${y1}" r="2"/><text class="lb" x="${x2 + (anchor === 'start' ? 4 : -4)}" y="${y2 + 3}" text-anchor="${anchor}">${t}</text>`;
  const fig = (title, body, note) => `<svg class="bk-fig" viewBox="0 0 640 274" role="img"><title>${esc(title)}</title>${body}<text class="note" x="16" y="268">${note}</text></svg>`;
  const ground = y => `<path class="grade" d="M10 ${y}H630"/>`;
  // ---- one cover drawing per volume (key = ?part= value)
  const arr = (x1, y1, x2, y2) => { const a = Math.atan2(y2 - y1, x2 - x1), h = 7;
    return `<path class="ld" d="M${x1} ${y1}L${x2} ${y2}"/><path class="ldh" d="M${x2} ${y2}L${(x2 - h * Math.cos(a - .4)).toFixed(1)} ${(y2 - h * Math.sin(a - .4)).toFixed(1)}L${(x2 - h * Math.cos(a + .4)).toFixed(1)} ${(y2 - h * Math.sin(a + .4)).toFixed(1)}Z"/>`; };
  const COVERS = {
    a: () => fig('Elevations of a small and a large building. Part 9 covers houses and small buildings of up to 3 storeys and 600 square metres for most uses; bigger buildings, and assembly, care and high-hazard uses, follow Parts 3 to 6.',
      `${ground(236)}<rect class="poche" x="90" y="146" width="150" height="90"/>${[176, 206].map(y => `<path class="flr" d="M90 ${y}H240"/>`).join('')}
       <path class="ext" d="M90 142V120M240 142V120"/>${dimH(90, 240, 126, 'UP TO 600 m²')}<path class="ext" d="M242 146H270M242 236H270"/>${dimV(264, 146, 236, '3 STOREYS', 'OR LESS', 'start')}
       <text class="lb" x="165" y="256" text-anchor="middle">PART 9</text>
       <rect class="poche" x="400" y="46" width="160" height="190"/>${[76, 106, 136, 166, 196].map(y => `<path class="flr" d="M400 ${y}H560"/>`).join('')}
       <text class="lb" x="480" y="256" text-anchor="middle">PARTS 3 TO 6</text><text class="lb" x="392" y="120" text-anchor="end">BIGGER, OR</text><text class="lb" x="392" y="134" text-anchor="end">ASSEMBLY, CARE,</text><text class="lb" x="392" y="148" text-anchor="end">HIGH HAZARD</text>`,
      'Elevations. Division A sorts every building into the Parts that govern it.'),
    general: () => fig('A drawing sheet with its title block: the professional seal, the drawing list a permit needs, and the field review that follows on site.',
      `<rect class="wall" x="80" y="24" width="480" height="222"/><rect class="wall" x="420" y="24" width="140" height="222"/>
       <path class="flr" d="M420 90H560M420 150H560M420 200H560"/>
       <circle class="fan" cx="490" cy="57" r="24"/><text class="lb" x="490" y="60" text-anchor="middle">SEAL</text>
       <text class="lb" x="430" y="112">DESIGNER</text><text class="lb" x="430" y="126">OF RECORD</text>
       <text class="lb" x="430" y="172">FIELD REVIEW</text><text class="lb" x="430" y="186">ON SITE</text>
       <text class="lb" x="430" y="222">CLIMATE DATA</text><text class="lb" x="430" y="236">APPENDIX C</text>
       ${['SITE PLAN', 'FLOOR PLANS', 'STRUCTURE', 'FOUNDATIONS', 'ENVELOPE (PART 5)', 'HEATING AND VENTILATION (PART 6)', 'FIRE PROTECTION'].map((t, i) => `<path class="flr" d="M100 ${52 + i * 26}H112"/><text class="lb" x="120" y="${55 + i * 26}">${t}</text>`).join('')}`,
      'Drawing sheet. What a permit application shows and who stands behind it.'),
    2: () => fig('Section through a livestock barn over a liquid manure pit: the pit must be vented to the outdoors, and the barn ventilated, because manure gases can kill.',
      `<rect class="soil" x="10" y="186" width="620" height="70"/>${ground(186)}
       <path class="wall" d="M160 186V90L320 40L480 90V186"/><path class="flr" d="M160 186H480"/>
       <rect class="solid" x="190" y="190" width="260" height="46"/><text class="lb" x="320" y="217" text-anchor="middle">LIQUID MANURE PIT</text>
       <rect class="equip" x="466" y="110" width="14" height="30"/>${arr(482, 125, 540, 125)}<text class="lb" x="546" y="128">EXHAUST FAN</text>
       ${arr(320, 222, 320, 200)}${lead(200, 200, 90, 150, 'GASES RISE', 'end')}
       <text class="lb" x="320" y="150" text-anchor="middle">GROUP G (FARM USE)</text>`,
      'Section. Farm buildings are sorted by hazard and by whether people work in them.'),
    4: () => fig('Section through a building showing the loads it must carry: snow on the roof, piled deeper where it drifts against a higher wall, wind on the walls, earthquake shaking at the base, all taken down to footings in the ground.',
      `<rect class="soil" x="10" y="210" width="620" height="46"/>${ground(210)}
       <path class="wall" d="M180 210V60H420V210"/><path class="wall" d="M420 210V120H540V210"/>
       <rect class="solid" x="170" y="210" width="30" height="16"/><rect class="solid" x="400" y="210" width="40" height="16"/><rect class="solid" x="520" y="210" width="30" height="16"/>
       ${[200, 240, 280, 320, 360, 400].map(x => arr(x, 30, x, 56)).join('')}<text class="lb" x="300" y="22" text-anchor="middle">SNOW AND RAIN</text>
       <path class="ld" d="M424 104L500 116"/>${[440, 470, 500, 530].map((x, i) => arr(x, 84 - (3 - i) * 4 + i * 3, x, 116)).join('')}<text class="lb" x="560" y="96">DRIFT</text>
       ${[90, 130, 170].map(y => arr(110, y, 176, y)).join('')}<text class="lb" x="104" y="76" text-anchor="end">WIND</text>
       ${arr(240, 240, 330, 240)}${arr(330, 248, 240, 248)}<text class="lb" x="340" y="248">EARTHQUAKE</text>
       ${lead(420, 222, 470, 244, 'FOOTINGS')}`,
      'Section. Part 4 works out every load, combines them, and checks the structure and its foundations.'),
    5: () => fig('Section through an outside wall: cladding with a drained space behind it, sheathing membrane, insulation, an air barrier and a vapour barrier on the warm side, with rain, air leaks and vapour each controlled by a layer.',
      `<rect class="clad" x="200" y="30" width="14" height="210"/><rect class="sheath" x="232" y="30" width="10" height="210"/>
       <rect class="insul" x="242" y="30" width="80" height="210"/><path class="vb" d="M326 30V240"/><rect class="gyp" x="330" y="30" width="10" height="210"/>
       ${lead(207, 60, 120, 40, 'CLADDING', 'end')}${lead(223, 100, 120, 90, 'DRAINED SPACE', 'end')}${lead(237, 140, 120, 140, 'SHEATHING MEMBRANE', 'end')}
       ${lead(282, 90, 420, 60, 'INSULATION (HEAT)')}${lead(326, 140, 420, 120, 'AIR AND VAPOUR BARRIER')}${lead(335, 190, 420, 180, 'INTERIOR FINISH')}
       ${arr(140, 210, 196, 210)}<text class="lb" x="134" y="214" text-anchor="end">RAIN</text><text class="lb" x="130" y="258">OUTSIDE</text><text class="lb" x="380" y="258">INSIDE</text>`,
      'Wall section. Each layer controls one thing: rain, air, heat or vapour.'),
    6: () => fig('Section through a floor with a fan unit: outdoor air comes in through an intake kept away from exhaust outlets, is ducted to the rooms, and stale air is exhausted outside.',
      `${ground(236)}<path class="wall" d="M120 236V40H520V236"/><path class="flr" d="M120 140H520"/>
       <rect class="equip" x="150" y="60" width="70" height="44"/><text class="lb" x="185" y="86" text-anchor="middle">FAN UNIT</text>
       <path class="duct" d="M220 80H480V110"/><path class="duct" d="M300 80V110"/><path class="duct" d="M400 80V110"/>
       ${arr(60, 80, 146, 80)}<text class="lb" x="30" y="70">OUTDOOR AIR</text>
       <path class="duct" d="M300 170V180H520"/><rect class="equip" x="280" y="160" width="40" height="12"/>${arr(524, 180, 590, 180)}<text class="lb" x="596" y="172">EXHAUST</text>
       ${lead(400, 110, 430, 128, 'SUPPLY TO ROOMS')}`,
      'Section. Part 6 sizes ventilation, ducts, heating and cooling, and keeps them safe in a fire.'),
    '7-8': () => fig('Site plan of a building under construction next to a sidewalk: a covered way protects people walking past, a fence closes the site, and traffic is kept clear.',
      `<path class="lot" d="M80 30H560"/><rect class="poche" x="180" y="50" width="280" height="110"/><text class="lb inv" x="320" y="110" text-anchor="middle">BUILDING UNDER CONSTRUCTION</text>
       <path class="wall" d="M100 40V176H540V40"/><text class="lb" x="550" y="110">SITE FENCE</text>
       <rect class="solid" x="100" y="180" width="440" height="22"/><text class="lb" x="320" y="195" text-anchor="middle">COVERED WAY OVER SIDEWALK</text>
       <path class="grade" d="M40 214H600"/><text class="lb" x="320" y="240" text-anchor="middle">STREET</text>
       ${arr(140, 230, 230, 230)}${arr(500, 250, 410, 250)}`,
      'Site plan. Part 8 protects the public around construction and demolition.')
  };
  const FIGS = {
    building3: () => fig('Elevation of a large building: its height in storeys, its footprint (building area), sprinklers on every floor and the streets it faces, which together set how it must be built.',
      `${ground(236)}<rect class="poche" x="250" y="56" width="150" height="180"/>${[86, 116, 146, 176, 206].map(y => `<path class="flr" d="M250 ${y}H400"/>`).join('')}
       ${[0, 1, 2, 3, 4, 5].map(i => `<text class="lb inv" x="325" y="${226 - i * 30}" text-anchor="middle">${i + 1}</text>`).join('')}
       <path class="ext" d="M402 56H436M402 236H436"/>${dimV(430, 56, 236, 'BUILDING HEIGHT', 'IN STOREYS', 'start')}
       <path class="ext" d="M250 52V30M400 52V30"/>${dimH(250, 400, 36, 'BUILDING AREA (FOOTPRINT)')}
       <text class="lb" x="236" y="140" text-anchor="end">SPRINKLERED</text><text class="lb" x="236" y="154" text-anchor="end">THROUGHOUT?</text>
       <text class="lb" x="130" y="228" text-anchor="middle">STREET (1 TO 3 FACED)</text>`, 'Elevation. Use, height, area, sprinklers and streets faced pick the construction type and fire ratings.'),
    site: () => fig('Site plan. A house on its lot, with the lot lines, the limiting distance from the house wall to the lot line, and the windows in that wall.',
      `<rect class="lot" x="60" y="20" width="520" height="210"/><text class="lb" x="320" y="16" text-anchor="middle">LOT LINE</text>
       <rect class="poche" x="200" y="70" width="240" height="110"/><text class="lb inv" x="320" y="130" text-anchor="middle">HOUSE</text>
       <path class="win" d="M440 92V112M440 140V160"/>
       ${dimH(440, 580, 200, 'LIMITING DISTANCE')}
       <path class="ext" d="M440 184V206M580 206V196"/>
       ${lead(441, 102, 430, 50, 'WINDOWS (UNPROTECTED OPENINGS)', 'end')}`, 'Site plan. Zoning sets what the lot allows; the code sets how close walls and windows may be to the lot line.'),
    building: () => fig('Elevation of a 3-storey building, the most Part 9 allows, on a footprint of at most 600 square metres.',
      `${ground(220)}<rect class="poche" x="230" y="70" width="180" height="150"/><path class="flr" d="M230 120H410M230 170H410"/>
       <text class="lb inv" x="320" y="100" text-anchor="middle">3</text><text class="lb inv" x="320" y="150" text-anchor="middle">2</text><text class="lb inv" x="320" y="200" text-anchor="middle">1</text>
       <path class="ext" d="M412 70H446M412 220H446"/>${dimV(440, 70, 220, 'AT MOST', '3 STOREYS', 'start')}
       ${dimH(230, 410, 50, 'BUILDING AREA', 'AT MOST 600 m²')}<path class="ext" d="M230 66V44M410 66V44"/>
       <text class="lb" x="200" y="150" text-anchor="end">PART 9</text><text class="lb" x="200" y="164" text-anchor="end">(SMALL BUILDINGS)</text>`, 'Elevation. Bigger, or used for care, detention or high-hazard work: Part 3 of the code applies instead.'),
    people: () => fig('Floor plan of a shop. Its floor area divided by the floor area the code assumes per person gives the occupant load.',
      `<rect class="wall" x="120" y="30" width="400" height="190"/>
       ${Array.from({length: 24}, (_, i) => `<circle class="person" cx="${160 + (i % 8) * 46}" cy="${70 + Math.floor(i / 8) * 55}" r="7"/>`).join('')}
       ${dimH(120, 520, 22, 'FLOOR AREA')}
       <text class="lb" x="540" y="120">OCCUPANT LOAD =</text><text class="lb" x="540" y="134">FLOOR AREA ÷</text><text class="lb" x="540" y="148">AREA PER PERSON</text>`, 'Floor plan. The number of people decides exit sizes, alarms and plumbing fixtures.'),
    exits: () => fig('Floor plan of a corridor serving several suites, with a fire separation around it and an exit at each end.',
      `<rect class="wall" x="40" y="40" width="560" height="170"/>
       <path class="firewall" d="M40 105H600M40 145H600"/>
       ${[120, 260, 400, 540].map(x => `<path class="wall" d="M${x} 40V105M${x} 145V210"/>`).join('')}
       ${['SUITE', 'SUITE', 'SUITE', 'SUITE'].map((t, i) => `<text class="lb" x="${80 + i * 140}" y="78" text-anchor="middle">${t}</text>`).join('')}
       <path class="arrow" d="M280 125H70M360 125H570"/><path class="arrowhead" d="M76 120L66 125L76 130M564 120L574 125L564 130"/>
       <text class="lb" x="320" y="129" text-anchor="middle">CORRIDOR</text>
       <rect class="exit" x="16" y="112" width="24" height="26"/><rect class="exit" x="600" y="112" width="24" height="26"/>
       <text class="lb" x="28" y="160" text-anchor="middle">EXIT</text><text class="lb" x="612" y="160" text-anchor="middle">EXIT</text>
       ${lead(200, 145, 230, 235, 'FIRE SEPARATION (HEAVY LINE)')}`, 'Floor plan. Exits first, then the fire separations that keep smoke out of them.'),
    rooms: () => fig('Floor plan of a bedroom with its door, a window to the outside and a smoke alarm on the ceiling.',
      `<rect class="wall" x="180" y="40" width="280" height="180"/>
       <path class="gap" d="M180 170V200"/><path class="door" d="M180 170A30 30 0 0 1 210 200M180 170H210"/>
       <path class="win" d="M290 40H350"/><path class="winline" d="M290 36H350M290 44H350"/>
       <circle class="alarm" cx="320" cy="130" r="8"/>
       <text class="lb" x="320" y="110" text-anchor="middle">BEDROOM</text>
       ${lead(350, 40, 480, 26, 'WINDOW')}${lead(326, 136, 480, 160, 'SMOKE ALARM')}${lead(196, 186, 120, 210, 'DOOR', 'end')}`, 'Floor plan. Room rules: light, air, size, doors, and the alarms that wake you.'),
    parts: () => fig('Section through a stair with a handrail, a guard at the landing, and a bedroom window that opens wide enough to escape.',
      `${ground(220)}<path class="solid" d="M90 220V202H117V184H144V166H171V148H198V130H225V112H330V124H232L100 220Z"/>
       <path class="post" d="M95 202V136M222 112V48"/><path class="rail" d="M95 136L222 48"/>
       <path class="post" d="M240 112V58M330 112V58"/><path class="rail" d="M240 58H330"/><path class="bal" d="${[255, 270, 285, 300, 315].map(x => `M${x} 112V58`).join('')}"/>
       ${lead(150, 98, 150, 26, 'HANDRAIL')}${lead(300, 58, 300, 26, 'GUARD')}
       <rect class="wall" x="430" y="40" width="160" height="180"/><rect class="opening" x="470" y="80" width="80" height="70"/>
       ${dimH(470, 550, 72, 'CLEAR OPENING')}${lead(550, 120, 610, 30, 'ESCAPE WINDOW', 'end')}`, 'Section (left) and elevation (right). Stairs, handrails, guards, glass and windows.'),
    systems: () => fig('Section through a house showing the furnace, a supply duct, a kitchen exhaust fan, a smoke alarm and a carbon monoxide alarm.',
      `${ground(220)}<path class="wall" d="M120 220V60L320 10L520 60V220Z"/><path class="flr" d="M120 140H520"/>
       <rect class="equip" x="160" y="180" width="40" height="40"/><text class="lb" x="180" y="174" text-anchor="middle">FURNACE</text>
       <path class="duct" d="M200 195H300V140"/>
       <circle class="alarm" cx="380" cy="70" r="7"/><circle class="alarm" cx="380" cy="146" r="7"/>
       <rect class="equip" x="490" y="92" width="22" height="18"/><path class="fan" d="M490 92l22 18M512 92l-22 18M512 101H545"/><text class="lb" x="484" y="104" text-anchor="end">EXHAUST FAN</text>
       ${lead(387, 70, 470, 40, 'SMOKE ALARM')}${lead(387, 146, 466, 170, 'CARBON MONOXIDE ALARM')}${lead(260, 195, 300, 238, 'SUPPLY DUCT')}`, 'Section. Plumbing, fresh air, heating, alarms and wiring.'),
    energy: () => fig('Section through an insulated wood-frame wall, from outside to inside: cladding, sheathing, insulation between studs, polyethylene air and vapour barrier on the warm side, drywall.',
      `<rect class="clad" x="200" y="30" width="14" height="200"/><rect class="sheath" x="214" y="30" width="12" height="200"/>
       <rect class="insul" x="226" y="30" width="140" height="200"/><path class="vb" d="M368 30V230"/><rect class="gyp" x="370" y="30" width="12" height="200"/>
       <text class="lb" x="160" y="134" text-anchor="end">OUTSIDE</text><text class="lb" x="420" y="134">INSIDE (WARM SIDE)</text>
       ${lead(207, 60, 120, 40, 'CLADDING', 'end')}${lead(220, 90, 120, 80, 'SHEATHING', 'end')}${lead(296, 180, 470, 200, 'INSULATION')}${lead(368, 60, 470, 50, 'AIR AND VAPOUR BARRIER')}${lead(376, 100, 470, 90, 'DRYWALL')}`, 'Wall section, plan view. Energy rules set how much insulation and how airtight.'),
    build: () => fig('Section through a basement wall: footing on undisturbed soil, foundation wall rising at least 150 millimetres above the finished ground, dampproofing, drainage tile beside the footing, and a concrete floor slab on at least 100 millimetres of gravel.',
      `<path class="soil" d="M10 70H250V246H10Z"/><path class="grade" d="M10 70H250"/>
       <rect class="poche" x="250" y="40" width="30" height="176"/><rect class="poche" x="220" y="216" width="90" height="26"/>
       <path class="damp" d="M248 70V214"/><circle class="dtile" cx="205" cy="230" r="9"/>
       <rect class="gravel" x="310" y="214" width="300" height="12"/><rect class="poche" x="280" y="200" width="330" height="14"/>
       <path class="ext" d="M282 40H300M252 70H300"/>${dimV(296, 40, 70, 'AT LEAST', '150 mm', 'start')}
       ${lead(265, 150, 370, 120, 'FOUNDATION WALL')}${lead(248, 110, 150, 40, 'DAMPPROOFING', 'end')}${lead(205, 230, 120, 190, 'DRAINAGE TILE', 'end')}${lead(300, 236, 360, 246, 'FOOTING')}${lead(480, 207, 460, 165, 'SLAB')}${lead(540, 220, 510, 185, 'GRAVEL, 100 mm')}`, 'Wall section. Digging, dampproofing, radon, drainage and foundations.')
  };

  // ---- progress
  const pct = Math.round(100 * cov.rewritten / cov.articles), st = doc.stats;
  $('#bk-progress').innerHTML = `<div class="bk-bar" role="progressbar" aria-label="Articles rewritten" aria-valuemin="0" aria-valuemax="${cov.articles}" aria-valuenow="${cov.rewritten}"><span style="width:${pct}%"></span></div>
    <p><b>${fmt(cov.rewritten)} of ${fmt(cov.articles)}</b> ${VOL.name} Articles rewritten (${pct}%) as <b>${fmt(doc.rules.length)}</b> rules. ${st.original_text_words ? `Their titles and sentences take ${fmt(st.original_text_words)} words in the national code and ${fmt(st.clear_words)} here, tables left out on both sides.` : `Those Articles, tables included, take ${fmt(st.original_words)} words in the national code; the plain sentences here take ${fmt(st.clear_words)}.`}</p>`;
  $('#bk-cover').innerHTML = PART === 3 ? FIGS.building3() : COVERS[PKEY] ? COVERS[PKEY]() : VOL.other ? '' : FIGS.parts();
  if (PART === 3) {
    FIGS.building = FIGS.building3; delete FIGS.site; delete FIGS.build; delete FIGS.rooms;
    document.title = 'Clear Code, Part 3: large buildings · Open Building Code';
    $('#bk-tag').textContent = 'Draft · Part 3, large and complex buildings';
    $('#bk-lede').textContent = 'The national building code rules for fire protection, occupant safety and accessibility in large buildings, rewritten in plain words and in the order you design: building, people, fire and exits, rooms, parts, systems.';
  } else if (PART !== 9) {
    document.title = `Clear Code, ${VOL.label} · Open Building Code`;
    $('#bk-tag').textContent = `Draft · ${VOL.label}`;
    $('#bk-lede').textContent = VOL.lede;
    for (const k of Object.keys(FIGS)) if (!['parts', 'building3'].includes(k)) delete FIGS[k];
  }
  document.querySelectorAll('a[href="code.html"].btn').forEach(a => { if (PART !== 9) a.hidden = true; });
  if (VOL.other) document.querySelectorAll('a[href="codemap.html"].btn').forEach(a => { a.href = 'codemap.html?code=' + VOL.other; });
  document.querySelectorAll('.bk-part a').forEach(a => a.classList.toggle('on', a.dataset.part === PKEY));

  // ---- chapters
  const groups = Object.fromEntries(doc.groups.map(g => [g.id, g]));
  const byGroup = {};
  for (const r of doc.rules) (byGroup[r.group] = byGroup[r.group] || []).push(r);
  for (const k in byGroup) byGroup[k].sort((a, b) => cmp(a.source.article, b.source.article));
  const cite = r => `${r.source.division === 'A' ? 'Division A, ' : ''}${r.source.article}${(r.source.sentences || []).join('')}${r.source.table ? `, Table ${r.source.table}` : ''}${(r.source.also || []).length ? `, also ${r.source.also.join(', ')}` : ''}`;
  const chapters = doc.story.map(s => ({...s, secs: s.groups.filter(g => byGroup[g]).map(g => ({...groups[g], rules: byGroup[g]}))})).filter(c => c.secs.length);
  const numOf = {};
  chapters.forEach(c => c.secs.forEach((s, j) => s.rules.forEach((r, k) => { numOf[r.id] = `${c.n}.${j + 1}.${k + 1}`; })));
  $('#bk-toc').innerHTML = chapters.map(c => `<li data-ch="${c.id}"><a href="#ch-${c.id}"><b>${c.n}</b> ${esc(c.title)}</a><ol>${c.secs.map((s, j) => `<li><a href="#s-${s.id}" data-s="${s.id}"><span>${c.n}.${j + 1}</span> ${esc(s.title)}</a></li>`).join('')}</ol></li>`).join('') +
    `<li><a href="#to-do"><b>·</b> ${cov.rewritten === cov.articles ? 'Coverage map' : 'Still to rewrite'}</a></li>`;

  const tableHtml = t => `<figure class="bk-tab">${t.caption ? `<figcaption>${esc(t.caption)}</figcaption>` : ''}<div class="table-wrap"><table><thead><tr>${t.cols.map(c => `<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>${t.rows.map(row => `<tr>${row.map((c, i) => i ? `<td>${esc(c)}</td>` : `<th scope="row">${esc(c)}</th>`).join('')}</tr>`).join('')}</tbody></table></div>${t.note ? `<p class="bk-tnote">${esc(t.note)}</p>` : ''}</figure>`;
  const tablesOf = r => [].concat(r.table || [], tabDoc.tables[r.id] || []);
  const rule = (r, num) => {
    const art = window.BKArt ? BKArt.rule(r) : '', tabs = tablesOf(r);

    const chips = (r.issues || []).filter(id => issById[id]).map(id => `<a class="chip bug" href="bugs.html#${id}" title="${esc(issById[id].title)}">bug ${id}</a>`).join(' ') + (r.applies_to ? ' <a class="chip ok" href="check.html" title="The house checker tests this rule on a 3D model">checked automatically</a>' : '');
    return `<article class="bk-rule${art ? ' has-fig' : ''}" id="r-${r.id}">
      <div class="bk-rt"><h4><a class="num" href="#r-${r.id}" title="Link to rule ${num}">${num}</a> ${esc(r.title)}</h4><p>${esc(r.plain)}</p>
      ${tabs.map(tableHtml).join('')}
      <p class="src">${chips}<span class="ncr"><a href="${doc.based_on.url}" title="${esc(doc.based_on.code)}, free from the National Research Council">${VOL.other ? esc(VOL.name) : 'National code'} ${cite(r)}</a></span></p></div>
      ${art ? `<figure class="bk-rf">${art}</figure>` : ''}
    </article>`;
  };
  // ---- a section's rules are drawn when the reader comes near it (the whole book at once is about 18,000 elements).
  // Until then the section is its heading over an empty box of about the right height.
  // secOf: rule id -> its section; qOf: rule id -> the text the search box looks in; curQ: the search in force.
  const EST = 150, secOf = {}, qOf = {}, secById = {};
  let curQ = '';
  chapters.forEach(c => c.secs.forEach((s, j) => { secById[s.id] = {c, s, j};
    s.rules.forEach((r, k) => { secOf[r.id] = s.id; qOf[r.id] = `${c.n}.${j + 1}.${k + 1} ${r.title} ${r.plain} ${r.source.article}`.toLowerCase(); }); }));
  const hit = r => !curQ || qOf[r.id].includes(curQ);
  const anchors = !!(window.CSS && CSS.supports && CSS.supports('overflow-anchor', 'auto'));
  const fill = sid => {
    const el = document.getElementById('s-' + sid), box = el && el.querySelector('.bk-rules');
    if (!box || box.dataset.full) return;
    const {c, s, j} = secById[sid], before = el.getBoundingClientRect();
    box.innerHTML = s.rules.map((r, k) => rule(r, `${c.n}.${j + 1}.${k + 1}`)).join('');
    box.dataset.full = '1'; box.style.minHeight = '';
    if (curQ) s.rules.forEach(r => { if (!hit(r)) document.getElementById('r-' + r.id).hidden = true; });
    // a section above the window that changes height must not move what the reader is looking at
    if (!anchors && before.bottom < 0) scrollBy(0, el.getBoundingClientRect().height - before.height);
  };
  const fillAll = () => { for (const sid in secById) fill(sid); };
  const near = 'IntersectionObserver' in window ? new IntersectionObserver(es => { for (const e of es) if (e.isIntersecting) { near.unobserve(e.target); fill(e.target.id.slice(2)); } }, {rootMargin: '1200px 0px'}) : null;
  // go to what the address names: a rule (drawn first if it is not there yet), a section or a chapter
  const goHash = () => {
    const id = decodeURIComponent(location.hash.slice(1)); if (!id) return;
    if (id.startsWith('r-') && secOf[id.slice(2)]) {
      if (curQ && !qOf[id.slice(2)].includes(curQ)) { $('#bk-q').value = ''; search(''); }
      fill(secOf[id.slice(2)]);
    }
    const t = document.getElementById(id); if (!t) return;
    document.querySelectorAll('.bk-target').forEach(x => x.classList.remove('bk-target'));
    if (t.classList.contains('bk-rule')) t.classList.add('bk-target');
    t.scrollIntoView();
    // sections drawn around it can shift the page once; land on it again when they have
    let n = 0; const again = () => { if (Math.abs(t.getBoundingClientRect().top - 64) > 40 && n++ < 6) { t.scrollIntoView(); setTimeout(again, 120); } };
    setTimeout(again, 120);
  };
  $('#bk-body').innerHTML = chapters.map(c => `<section class="bk-ch" id="ch-${c.id}" data-here="${c.n} ${esc(c.title)}">
      <p class="bk-kicker">Chapter ${c.n}</p><h2>${esc(c.title)}</h2><p class="bk-q">${esc(c.q)}</p><p class="bk-intro">${esc(c.text)}</p>
      ${FIGS[c.id] ? `<figure class="bk-chfig">${FIGS[c.id]()}</figure>` : ''}
      ${c.secs.map((s, j) => `<section class="bk-sec" id="s-${s.id}" data-here="${c.n}.${j + 1} ${esc(s.title)}"><h3><span class="num">${c.n}.${j + 1}</span> ${esc(s.title)} <span class="cnt">${s.rules.length} rule${s.rules.length > 1 ? 's' : ''}</span></h3>
        <div class="bk-rules" style="min-height:${s.rules.length * EST}px"></div></section>`).join('')}
    </section>`).join('') +
    (MAPVOL ?
    `<section class="bk-ch" id="to-do" data-here="${cov.rewritten === cov.articles ? 'Coverage map' : 'Still to rewrite'}"><p class="bk-kicker">Coverage</p><h2>${cov.rewritten === cov.articles ? 'Coverage map' : 'Still to rewrite'}</h2>
      <p class="bk-intro">Every box is one article of ${VOL.other ? 'the ' + esc(VOL.label) : esc(VOL.name) + ' of the national code'}, sized by its length. Green is rewritten here; grey is still to come. Click a green box to read its rule.</p>
      <div class="cm-panel"><div class="cm-head" id="bk-cm-head"></div><div class="cm-legend" id="bk-cm-legend"></div><div id="cm-map"><p>Loading the map…</p></div><div class="cm-tip" id="bk-cm-tip" hidden></div></div>
      <p class="fine"><a href="codemap.html">The whole national code on one map</a>, with the changes each province makes.</p></section>` :
    `<section class="bk-ch" id="to-do"><p class="bk-kicker">Coverage</p><h2>${cov.rewritten === cov.articles ? `Coverage by ${PART === 3 ? 'Subsection' : 'Section'}` : 'Still to rewrite'}</h2>
      <p>${VOL.name} ${PART === 'general' || PART === '7-8' ? 'have' : 'has'} ${fmt(cov.articles)} Articles in ${cov.sections.length} ${PART === 3 ? 'Subsections' : 'Sections'}. ${cov.rewritten === cov.articles ? 'Every one of them is rewritten in plain words.' : 'Bars show how many of each Section\'s Articles are rewritten.'}</p>
      <div class="table-wrap"><table class="bk-cov"><thead><tr><th>${PART === 3 ? 'Subsection' : 'Section'}</th><th>Title</th><th>Rewritten</th><th></th></tr></thead><tbody>
      ${cov.sections.map(s => `<tr class="${s.rewritten === s.articles ? 'done' : s.rewritten ? 'part' : 'none'}"><td>${s.section}</td><td>${esc(s.title)}</td><td>${s.rewritten} of ${s.articles}</td><td><span class="mini"><span style="width:${Math.round(100 * s.rewritten / s.articles)}%"></span></span></td></tr>`).join('')}
      </tbody></table></div></section>`);

  // ---- frozen bar: where you are, search, national code switch
  const bar = $('#bk-tools'), here = $('#bk-here'), ncr = $('#bk-ncr'), count = $('#bk-count');
  let saved = null; try { saved = localStorage.getItem('bk-ncr'); } catch (e) {}
  ncr.checked = saved === '1';
  const applyNcr = () => { document.body.classList.toggle('show-ncr', ncr.checked); try { localStorage.setItem('bk-ncr', ncr.checked ? '1' : '0'); } catch (e) {} };
  ncr.addEventListener('change', applyNcr); applyNcr();
  const marks = [...document.querySelectorAll('.bk-ch, .bk-sec')];
  let ticking = false;
  const spy = () => { ticking = false;
    const line = bar.getBoundingClientRect().bottom + 24; let cur = null;
    for (const m of marks) { if (m.hidden || m.classList.contains('dim')) continue; if (m.getBoundingClientRect().top <= line) cur = m; else if (cur) break; }
    bar.classList.toggle('stuck', bar.getBoundingClientRect().top <= 0.5);
    here.textContent = cur ? cur.dataset.here : 'Contents';
    const ch = cur ? (cur.closest('.bk-ch') || cur).id.replace(/^ch-/, '') : '', sid = cur && cur.classList.contains('bk-sec') ? cur.id.slice(2) : '';
    document.querySelectorAll('#bk-toc > li').forEach(li => li.classList.toggle('open', li.dataset.ch === ch));
    document.querySelectorAll('#bk-toc a[data-s]').forEach(a => a.classList.toggle('cur', a.dataset.s === sid));
  };
  addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(spy); } }, {passive: true});

  // ---- search: looks in the rule text itself, so it also finds rules that are not drawn yet
  function search(raw) {
    const q = raw.trim().toLowerCase(); let n = 0; curQ = q;
    for (const sid in secById) {
      const {s} = secById[sid], el = document.getElementById('s-' + sid), box = el.querySelector('.bk-rules');
      const m = q ? s.rules.filter(hit).length : s.rules.length; if (q) n += m;
      el.hidden = !m;
      if (box.dataset.full) s.rules.forEach(r => { document.getElementById('r-' + r.id).hidden = !hit(r); });
      else box.style.minHeight = m * EST + 'px';
    }
    document.querySelectorAll('.bk-ch').forEach(c => { if (c.id !== 'to-do') c.classList.toggle('dim', !!q && !c.querySelector('.bk-sec:not([hidden])')); });
    count.textContent = q ? `${n} rule${n === 1 ? '' : 's'}` : '';
    if (q) { const first = document.querySelector('.bk-ch:not(.dim)'); if (first && first.id !== 'to-do') window.scrollTo({top: first.getBoundingClientRect().top + scrollY - bar.offsetHeight - 8}); }
    spy();
  }
  $('#bk-q').addEventListener('input', e => search(e.target.value));
  if (near) document.querySelectorAll('.bk-sec').forEach(el => near.observe(el)); else fillAll();
  addEventListener('beforeprint', fillAll);
  addEventListener('hashchange', goHash);
  goHash();
  spy();

  // ---- still to rewrite: the code map graphic, housing part only
  const M = await fetch(`data/code/${VOL.other ? 'codemap-' + VOL.other : 'codemap'}.json`).then(r => r.json());
  const LEG = [['auto', 'Rewritten and checked automatically on 3D models'], ['done', 'Rewritten in plain words'], ['bug', 'Rewritten, and we found a bug in the original'], ['todo', 'Not rewritten yet']];
  const secs = {};
  for (const a of M.articles) if (inVol(a)) (secs[a.d + '|' + a.s] = secs[a.d + '|' + a.s] || {k: a.d + '|' + a.s, arts: []}).arts.push({...a, v: a.w});
  const list = Object.values(secs).map(s => ({...s, v: s.arts.reduce((t, a) => t + a.w, 0)})).sort((a, b) => b.v - a.v);
  const W = 1200, H = 640, counts = {}, words = {}; let svg = '';
  const clip = (t, w) => t.length * 6 > w - 6 ? t.slice(0, Math.max(0, Math.floor((w - 6) / 6) - 1)) + (w > 30 ? '…' : '') : t;
  for (const s of BCTreemap.squarify(list, 0, 0, W, H)) {
    const sh = s.h > 30 && s.w > 60 ? 12 : 0, done = s.arts.filter(a => M.clear[`${a.d}|${a.a}`]).length;
    svg += `<rect class="cm-sbox" x="${s.x}" y="${s.y}" width="${s.w}" height="${s.h}"/>`;
    for (const a of BCTreemap.squarify(s.arts.sort((x, y) => cmp(x.a, y.a)), s.x + 1, s.y + 1 + sh, s.w - 2, s.h - 2 - sh)) {
      const c = M.clear[`${a.d}|${a.a}`], stt = c ? c.s : 'todo'; counts[stt] = (counts[stt] || 0) + 1; words[stt] = (words[stt] || 0) + a.v;
      svg += `<rect class="cm-a ${stt}" x="${(a.x + .4).toFixed(1)}" y="${(a.y + .4).toFixed(1)}" width="${Math.max(.3, a.w - .8).toFixed(1)}" height="${Math.max(.3, a.h - .8).toFixed(1)}" data-a="${a.a}" data-t="${esc(a.t)}" data-s="${stt}"${c && numOf[c.id] ? ` data-r="${c.id}"` : ''}/>`;
    }
    if (sh) svg += `<text class="cm-st" x="${s.x + 3}" y="${s.y + 10}">${esc(clip(`${M.sections[s.k] || ''} · ${done} of ${s.arts.length}`, s.w))}</text>`;
  }
  $('#cm-map').innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Map of every article of this part of the national code, coloured by whether Clear Code has rewritten it">${svg}</svg>`;
  const all = Object.values(counts).reduce((a, b) => a + b, 0), tw = Object.values(words).reduce((a, b) => a + b, 0), left = counts.todo || 0;
  $('#bk-cm-head').innerHTML = `<b>${left ? `${fmt(left)} of ${fmt(all)} articles still to rewrite` : `All ${fmt(all)} articles are rewritten`}</b><span>${(100 * (tw - (words.todo || 0)) / tw).toFixed(0)}% of the original words are done. ${fmt(counts.auto || 0)} rules are checked automatically on 3D models, and ${fmt(counts.bug || 0)} turned up a bug in the original.</span>`;
  $('#bk-cm-legend').innerHTML = LEG.map(([k, t]) => `<span><i class="cm-a ${k}"></i>${t} <b>${fmt(counts[k] || 0)}</b></span>`).join('');
  const tip = $('#bk-cm-tip'), map = $('#cm-map'), SN = Object.fromEntries(LEG);
  map.addEventListener('mousemove', e => {
    const r = e.target.closest('.cm-a'); if (!r) { tip.hidden = true; return; }
    tip.innerHTML = `<b>${r.dataset.r ? 'Clear Code ' + numOf[r.dataset.r] : 'National code ' + r.dataset.a}</b> ${esc(r.dataset.t)}<br><span>${SN[r.dataset.s]}${r.dataset.r ? ' · national code ' + r.dataset.a : ''}</span>${r.dataset.r ? '<br><i>Click to read the rule</i>' : ''}`;
    tip.hidden = false; const box = map.getBoundingClientRect();
    tip.style.left = Math.min(e.clientX - box.left + 14, box.width - 260) + 'px'; tip.style.top = (e.clientY - box.top + 60) + 'px';
  });
  map.addEventListener('mouseleave', () => { tip.hidden = true; });
  map.addEventListener('click', e => { const r = e.target.closest('.cm-a[data-r]'); if (!r) return; location.hash = 'r-' + r.dataset.r; });
  if (location.hash === '#to-do') $('#to-do').scrollIntoView();
})();
