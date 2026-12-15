/* Clear Code, read as a book: every rewritten rule in design order, chapter by chapter.
   Clear Code numbers (chapter.section.rule) come first; national code references are behind the switch in the frozen bar.
   Drawings: one per chapter (FIGS below) and one per rule where it helps (assets/bookart.js).
   Tables: data/code/clear-tables.json by rule id, or a rule's own "table".
   Data: data/code/nbc2020-part9.json (rules, groups, story steps), data/code/coverage.json, data/issues.json, data/code/codemap.json. */
(async function () {
  const PART = new URLSearchParams(location.search).get('part') === '3' ? 3 : 9;
  const [doc, cov9, issDoc, tabDoc] = await Promise.all([
    fetch(`data/code/nbc2020-part${PART}.json`).then(r => r.json()),
    PART === 9 ? fetch('data/code/coverage.json').then(r => r.json()) : null,
    fetch('data/issues.json').then(r => r.json()),
    fetch('data/code/clear-tables.json').then(r => r.json()).catch(() => ({tables: {}}))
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
    <p><b>${fmt(cov.rewritten)} of ${fmt(cov.articles)}</b> Part ${PART} Articles rewritten (${pct}%) as <b>${fmt(doc.rules.length)}</b> rules. Those Articles take ${fmt(st.original_words)} words in the national code and ${fmt(st.clear_words)} here.</p>`;
  $('#bk-cover').innerHTML = PART === 3 ? FIGS.building3() : FIGS.parts();
  if (PART === 3) {
    FIGS.building = FIGS.building3; delete FIGS.site; delete FIGS.build; delete FIGS.rooms;
    document.title = 'Clear Code, Part 3: large buildings · Open Building Code';
    $('#bk-tag').textContent = 'Draft · Part 3, large and complex buildings';
    $('#bk-lede').textContent = 'The national building code rules for fire protection, occupant safety and accessibility in large buildings, rewritten in plain words and in the order you design: building, people, fire and exits, rooms, parts, systems.';
  }
  document.querySelectorAll('a[href="code.html"].btn').forEach(a => { if (PART === 3) a.hidden = true; });
  document.querySelectorAll('.bk-part a').forEach(a => a.classList.toggle('on', a.dataset.part === String(PART)));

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
  let nFig = 0, nTab = 0;
  const rule = (r, num) => {
    const art = window.BKArt ? BKArt.rule(r) : '', tabs = tablesOf(r);
    if (art) nFig++; if (tabs.length) nTab++;
    const chips = (r.issues || []).filter(id => issById[id]).map(id => `<a class="chip bug" href="bugs.html#${id}" title="${esc(issById[id].title)}">bug ${id}</a>`).join(' ') + (r.applies_to ? ' <a class="chip ok" href="check.html" title="The house checker tests this rule on a 3D model">checked automatically</a>' : '');
    return `<article class="bk-rule${art ? ' has-fig' : ''}" id="r-${r.id}" data-q="${esc((num + ' ' + r.title + ' ' + r.plain + ' ' + r.source.article).toLowerCase())}">
      <div class="bk-rt"><h4><a class="num" href="#r-${r.id}" title="Link to rule ${num}">${num}</a> ${esc(r.title)}</h4><p>${esc(r.plain)}</p>
      ${tabs.map(tableHtml).join('')}
      <p class="src">${chips}<span class="ncr"><a href="${doc.based_on.url}" title="National Building Code of Canada 2020, free from the National Research Council">National code ${cite(r)}</a></span></p></div>
      ${art ? `<figure class="bk-rf">${art}</figure>` : ''}
    </article>`;
  };
  $('#bk-body').innerHTML = chapters.map(c => `<section class="bk-ch" id="ch-${c.id}" data-here="${c.n} ${esc(c.title)}">
      <p class="bk-kicker">Chapter ${c.n}</p><h2>${esc(c.title)}</h2><p class="bk-q">${esc(c.q)}</p><p class="bk-intro">${esc(c.text)}</p>
      ${FIGS[c.id] ? `<figure class="bk-chfig">${FIGS[c.id]()}</figure>` : ''}
      ${c.secs.map((s, j) => `<section class="bk-sec" id="s-${s.id}" data-here="${c.n}.${j + 1} ${esc(s.title)}"><h3><span class="num">${c.n}.${j + 1}</span> ${esc(s.title)} <span class="cnt">${s.rules.length} rule${s.rules.length > 1 ? 's' : ''}</span></h3>
        ${s.rules.map((r, k) => rule(r, `${c.n}.${j + 1}.${k + 1}`)).join('')}</section>`).join('')}
    </section>`).join('') +
    `<section class="bk-ch" id="to-do" data-here="${cov.rewritten === cov.articles ? 'Coverage map' : 'Still to rewrite'}"><p class="bk-kicker">Coverage</p><h2>${cov.rewritten === cov.articles ? 'Coverage map' : 'Still to rewrite'}</h2>
      <p class="bk-intro">Every box is one article of ${PART === 3 ? "the national code's large-building part" : "the national code's housing part"}, sized by its length. Green is rewritten here; grey is still to come. Click a green box to read its rule.</p>
      <div class="cm-panel"><div class="cm-head" id="bk-cm-head"></div><div class="cm-legend" id="bk-cm-legend"></div><div id="cm-map"><p>Loading the map…</p></div><div class="cm-tip" id="bk-cm-tip" hidden></div></div>
      <p class="fine"><a href="codemap.html">The whole national code on one map</a>, with the changes each province makes.</p></section>`;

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

  // ---- search
  $('#bk-q').addEventListener('input', e => {
    const q = e.target.value.trim().toLowerCase(); let n = 0;
    document.querySelectorAll('.bk-rule').forEach(a => { a.hidden = !!q && !a.dataset.q.includes(q); if (q && !a.hidden) n++; });
    document.querySelectorAll('.bk-sec').forEach(s => { s.hidden = !!q && !s.querySelector('.bk-rule:not([hidden])'); });
    document.querySelectorAll('.bk-ch').forEach(c => { if (c.id !== 'to-do') c.classList.toggle('dim', !!q && !c.querySelector('.bk-sec:not([hidden])')); });
    count.textContent = q ? `${n} rule${n === 1 ? '' : 's'}` : '';
    if (q) { const first = document.querySelector('.bk-ch:not(.dim)'); if (first && first.id !== 'to-do') window.scrollTo({top: first.getBoundingClientRect().top + scrollY - bar.offsetHeight - 8}); }
    spy();
  });
  $('#bk-stats').textContent = `${fmt(nFig)} rules have their own drawing and ${nTab} have a table.`;
  if (location.hash) { const t = document.getElementById(location.hash.slice(1)); if (t) t.scrollIntoView(); }
  spy();

  // ---- still to rewrite: the code map graphic, housing part only
  const M = await fetch('data/code/codemap.json').then(r => r.json());
  const LEG = [['auto', 'Rewritten and checked automatically on 3D models'], ['done', 'Rewritten in plain words'], ['bug', 'Rewritten, and we found a bug in the original'], ['todo', 'Not rewritten yet']];
  const secs = {};
  for (const a of M.articles) if (a.d === 'B' && a.a.startsWith(PART + '.')) (secs[a.s] = secs[a.s] || {k: a.s, arts: []}).arts.push({...a, v: a.w});
  const list = Object.values(secs).map(s => ({...s, v: s.arts.reduce((t, a) => t + a.w, 0)})).sort((a, b) => b.v - a.v);
  const W = 1200, H = 640, counts = {}, words = {}; let svg = '';
  const clip = (t, w) => t.length * 6 > w - 6 ? t.slice(0, Math.max(0, Math.floor((w - 6) / 6) - 1)) + (w > 30 ? '…' : '') : t;
  for (const s of BCTreemap.squarify(list, 0, 0, W, H)) {
    const sh = s.h > 30 && s.w > 60 ? 12 : 0, done = s.arts.filter(a => M.clear[`B|${a.a}`]).length;
    svg += `<rect class="cm-sbox" x="${s.x}" y="${s.y}" width="${s.w}" height="${s.h}"/>`;
    for (const a of BCTreemap.squarify(s.arts.sort((x, y) => cmp(x.a, y.a)), s.x + 1, s.y + 1 + sh, s.w - 2, s.h - 2 - sh)) {
      const c = M.clear[`B|${a.a}`], stt = c ? c.s : 'todo'; counts[stt] = (counts[stt] || 0) + 1; words[stt] = (words[stt] || 0) + a.v;
      svg += `<rect class="cm-a ${stt}" x="${(a.x + .4).toFixed(1)}" y="${(a.y + .4).toFixed(1)}" width="${Math.max(.3, a.w - .8).toFixed(1)}" height="${Math.max(.3, a.h - .8).toFixed(1)}" data-a="${a.a}" data-t="${esc(a.t)}" data-s="${stt}"${c && numOf[c.id] ? ` data-r="${c.id}"` : ''}/>`;
    }
    if (sh) svg += `<text class="cm-st" x="${s.x + 3}" y="${s.y + 10}">${esc(clip(`${M.sections['B|' + s.k] || ''} · ${done} of ${s.arts.length}`, s.w))}</text>`;
  }
  $('#cm-map').innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Map of every article of the national code's housing part, coloured by whether Clear Code has rewritten it">${svg}</svg>`;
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
