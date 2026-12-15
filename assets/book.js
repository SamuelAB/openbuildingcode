/* Clear Code, read as a book: every rewritten rule in design order, chapter by chapter, with a drawing per chapter.
   Data: data/code/nbc2020-part9.json (rules, groups, story steps), data/code/coverage.json, data/issues.json. */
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
      lede: 'Plumbing (mostly through the National Plumbing Code) and keeping the public safe around construction and demolition sites.'}
  };
  const qp = new URLSearchParams(location.search).get('part');
  const PKEY = VOLS[qp] ? qp : '9', VOL = VOLS[PKEY], PART = /^\d$/.test(PKEY) ? +PKEY : PKEY;
  const [doc, cov9, issDoc] = await Promise.all([
    fetch(`data/code/nbc2020-${VOL.file}.json`).then(r => r.json()),
    PART === 9 ? fetch('data/code/coverage.json').then(r => r.json()) : null,
    fetch('data/issues.json').then(r => r.json())
  ]);
  const cov = PART === 9 ? cov9 : doc.coverage;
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
  $('#bk-progress').innerHTML = `<div class="bk-bar" role="progressbar" aria-valuemin="0" aria-valuemax="${cov.articles}" aria-valuenow="${cov.rewritten}"><span style="width:${pct}%"></span></div>
    <p><b>${fmt(cov.rewritten)} of ${fmt(cov.articles)}</b> ${VOL.name} Articles rewritten (${pct}%) as <b>${fmt(doc.rules.length)}</b> rules. Those Articles take ${fmt(st.original_words)} words in the national code and ${fmt(st.clear_words)} here.</p>`;
  $('#bk-cover').innerHTML = PART === 3 ? FIGS.building3() : FIGS.parts();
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
  document.querySelectorAll('.bk-part a').forEach(a => a.classList.toggle('on', a.dataset.part === PKEY));

  // ---- chapters
  const groups = Object.fromEntries(doc.groups.map(g => [g.id, g]));
  const byGroup = {};
  for (const r of doc.rules) (byGroup[r.group] = byGroup[r.group] || []).push(r);
  for (const k in byGroup) byGroup[k].sort((a, b) => cmp(a.source.article, b.source.article));
  const cite = r => `${r.source.division === 'A' ? 'Division A, ' : ''}${r.source.article}${(r.source.sentences || []).join('')}${r.source.table ? `, Table ${r.source.table}` : ''}${(r.source.also || []).length ? `, also ${r.source.also.join(', ')}` : ''}`;
  const chapters = doc.story.map(s => ({...s, secs: s.groups.filter(g => byGroup[g]).map(g => ({...groups[g], rules: byGroup[g]}))})).filter(c => c.secs.length);
  $('#bk-toc').innerHTML = chapters.map(c => `<li><a href="#ch-${c.id}"><b>${c.n}</b> ${esc(c.title)}</a><ol>${c.secs.map((s, j) => `<li><a href="#s-${s.id}">${c.n}.${j + 1} ${esc(s.title)}</a></li>`).join('')}</ol></li>`).join('') +
    `<li><a href="#to-do"><b>·</b> ${cov.rewritten === cov.articles ? `Coverage by ${PART === 3 ? 'Subsection' : 'Section'}` : 'Still to rewrite'}</a></li>`;
  const rule = (r, num) => `<article class="bk-rule" id="r-${r.id}" data-q="${esc((r.title + ' ' + r.plain + ' ' + r.source.article).toLowerCase())}">
      <h4><span class="num">${num}</span> ${esc(r.title)}</h4><p>${esc(r.plain)}</p>
      <p class="src"><a href="${doc.based_on.url}" title="National Building Code of Canada 2020, free PDF from the National Research Council">National code ${cite(r)}</a>${(r.issues || []).filter(id => issById[id]).map(id => ` <a class="chip bug" href="bugs.html#${id}" title="${esc(issById[id].title)}">bug ${id}</a>`).join('')}${r.applies_to ? ' <a class="chip ok" href="check.html" title="The house checker tests this rule on a 3D model">checked automatically</a>' : ''}</p>
    </article>`;
  $('#bk-body').innerHTML = chapters.map(c => `<section class="bk-ch" id="ch-${c.id}">
      <p class="bk-kicker">Chapter ${c.n}</p><h2>${esc(c.title)}</h2><p class="bk-q">${esc(c.q)}</p><p>${esc(c.text)}</p>
      ${FIGS[c.id] ? `<figure>${FIGS[c.id]()}</figure>` : ''}
      ${c.secs.map((s, j) => `<section class="bk-sec" id="s-${s.id}"><h3>${c.n}.${j + 1} ${esc(s.title)} <span class="cnt">${s.rules.length} rule${s.rules.length > 1 ? 's' : ''}</span></h3>
        ${s.rules.map((r, k) => rule(r, `${c.n}.${j + 1}.${k + 1}`)).join('')}</section>`).join('')}
    </section>`).join('') +
    `<section class="bk-ch" id="to-do"><p class="bk-kicker">Coverage</p><h2>${cov.rewritten === cov.articles ? `Coverage by ${PART === 3 ? 'Subsection' : 'Section'}` : 'Still to rewrite'}</h2>
      <p>${VOL.name} ${PART === 'general' || PART === '7-8' ? 'have' : 'has'} ${fmt(cov.articles)} Articles in ${cov.sections.length} ${PART === 3 ? 'Subsections' : 'Sections'}. ${cov.rewritten === cov.articles ? 'Every one of them is rewritten in plain words.' : 'Bars show how many of each Section\'s Articles are rewritten.'}</p>
      <div class="table-wrap"><table class="bk-cov"><thead><tr><th>${PART === 3 ? 'Subsection' : 'Section'}</th><th>Title</th><th>Rewritten</th><th></th></tr></thead><tbody>
      ${cov.sections.map(s => `<tr class="${s.rewritten === s.articles ? 'done' : s.rewritten ? 'part' : 'none'}"><td>${s.section}</td><td>${esc(s.title)}</td><td>${s.rewritten} of ${s.articles}</td><td><span class="mini"><span style="width:${Math.round(100 * s.rewritten / s.articles)}%"></span></span></td></tr>`).join('')}
      </tbody></table></div></section>`;

  // ---- search
  $('#bk-q').addEventListener('input', e => {
    const q = e.target.value.trim().toLowerCase();
    document.querySelectorAll('.bk-rule').forEach(a => { a.hidden = q && !a.dataset.q.includes(q); });
    document.querySelectorAll('.bk-sec').forEach(s => { s.hidden = q && !s.querySelector('.bk-rule:not([hidden])'); });
    document.querySelectorAll('.bk-ch').forEach(c => { if (c.id !== 'to-do') c.classList.toggle('dim', !!q && !c.querySelector('.bk-sec:not([hidden])')); });
  });
  if (location.hash) { const t = document.getElementById(location.hash.slice(1)); if (t) t.scrollIntoView(); }
})();
