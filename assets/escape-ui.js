/* Escape and smoke calculator page: form, results, timeline drawing and the printable report.
   The calculation itself is in assets/escape.js (BCEscape). */
(function () {
  const E = window.BCEscape, $ = id => document.getElementById(id);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const sec = t => !isFinite(t) ? 'never' : t < 90 ? `${Math.round(t)} s` : `${Math.floor(t / 60)} min ${String(Math.round(t % 60)).padStart(2, '0')} s`;
  const PRESETS = {
    single: { use: 'apartments', storeys: 4, floorArea: 450, bedroomsPerFloor: 12, storeyHeight: 3, sprinklered: 1, exits: 1, stairWidth: 1100, doorWidth: 900, step: '178/279', travel: 25, detection: 60, premove: 300, roomPremove: 30, roomArea: 30, ceiling: 2.6, clearHeight: 1.8, growth: 'fast', roomDoor: 850 },
    two: { use: 'apartments', storeys: 4, floorArea: 450, bedroomsPerFloor: 12, storeyHeight: 3, sprinklered: 1, exits: 2, stairWidth: 1100, doorWidth: 900, step: '178/279', travel: 25, detection: 60, premove: 300, roomPremove: 30, roomArea: 30, ceiling: 2.6, clearHeight: 1.8, growth: 'fast', roomDoor: 850 },
    office: { use: 'offices', storeys: 6, floorArea: 1200, bedroomsPerFloor: 0, storeyHeight: 3.6, sprinklered: 1, exits: 2, stairWidth: 1100, doorWidth: 900, step: '178/279', travel: 45, detection: 60, premove: 120, roomPremove: 30, roomArea: 150, ceiling: 2.8, clearHeight: 1.8, growth: 'medium', roomDoor: 900 },
    shop: { use: 'shop1', storeys: 1, floorArea: 140, bedroomsPerFloor: 0, storeyHeight: 4, sprinklered: 0, exits: 1, stairWidth: 1100, doorWidth: 900, step: '178/279', travel: 15, detection: 60, premove: 90, roomPremove: 30, roomArea: 140, ceiling: 3.5, clearHeight: 2, growth: 'fast', roomDoor: 900 }
  };
  const FIELDS = Object.keys(PRESETS.single);
  $('use').innerHTML = Object.entries(E.USES).map(([k, u]) => `<option value="${k}">${esc(u.label)}</option>`).join('');
  $('step').innerHTML = Object.entries(E.STEPS).map(([k, s]) => `<option value="${k}"${k === '178/279' ? ' selected' : ''}>${esc(s.label)}</option>`).join('');
  let OBJ = null; fetch('data/code/objectives.json').then(r => r.json()).then(d => { OBJ = d; update(); }).catch(() => {});

  function read() {
    const o = {};
    for (const f of FIELDS) { const el = $(f); o[f] = el.type === 'number' ? Number(el.value) : el.value; }
    o.sprinklered = o.sprinklered === '1' || o.sprinklered === 1;
    return o;
  }
  function set(p) { for (const f of FIELDS) $(f).value = p[f]; update(); }
  document.querySelector('.esc-presets').addEventListener('click', e => { const b = e.target.closest('button[data-preset]'); if (b) set(PRESETS[b.dataset.preset]); });
  $('esc-form').addEventListener('input', update);

  function goals(article) {
    const a = OBJ && OBJ.articles[article]; if (!a) return '';
    const o = Object.fromEntries(OBJ.objectives.map(x => [x.id, x])), f = Object.fromEntries(OBJ.functions.map(x => [x.id, x.does]));
    const low = t => t ? t.charAt(0).toLowerCase() + t.slice(1).replace(/\.$/, '') : '';
    return `What could go wrong without this rule: ${[...new Set(a.o.map(id => o[id] && o[id].risk).filter(Boolean))].map(t => esc(t)).join('; ')}. What the rule does about it: ${[...new Set(a.f.map(id => f[id]).filter(Boolean))].map(t => esc(low(t))).join('; ')}.`;
  }

  // timeline: one bar per case, split into detection, waiting, movement
  function timeline(r) {
    const rows = [['Your design', r.design], ['Code benchmark', r.bench], ['Your design, one exit blocked', r.designBlocked], ['Benchmark, one exit blocked', r.benchBlocked]].filter(x => x[1] !== null || x[0].startsWith('Your design, one'));
    const max = Math.max(...rows.map(x => x[1] ? x[1].rset : 0)) * 1.08 || 1, W = 640, x0 = 200, sc = (W - x0 - 90) / max, h = 22, gap = 14;
    let s = `<svg class="esc-time" viewBox="0 0 ${W} ${rows.length * (h + gap) + 44}" role="img" aria-label="Time to get everyone out, design compared with benchmark">`;
    rows.forEach(([n, t], i) => {
      const y = 10 + i * (h + gap);
      s += `<text x="${x0 - 8}" y="${y + 15}" text-anchor="end">${esc(n)}</text>`;
      if (!t) { s += `<text x="${x0}" y="${y + 15}" class="tb">no way out by the stairs</text>`; return; }
      const a = t.detection * sc, b = t.premove * sc, c = isFinite(t.total) ? t.total * sc : W - x0 - a - b;
      s += `<rect class="d1" x="${x0}" y="${y}" width="${a}" height="${h}"/><rect class="d2" x="${x0 + a}" y="${y}" width="${b}" height="${h}"/><rect class="d3" x="${x0 + a + b}" y="${y}" width="${c}" height="${h}"/>`;
      s += `<text x="${x0 + a + b + c + 6}" y="${y + 15}">${sec(t.rset)}</text>`;
    });
    const yb = rows.length * (h + gap) + 14;
    s += `<line class="ax" x1="${x0}" y1="${yb - 6}" x2="${W - 20}" y2="${yb - 6}"/>`;
    s += `<rect class="d1" x="${x0}" y="${yb}" width="10" height="10"/><text x="${x0 + 14}" y="${yb + 9}" class="tm">alarm</text><rect class="d2" x="${x0 + 70}" y="${yb}" width="10" height="10"/><text x="${x0 + 84}" y="${yb + 9}" class="tm">before moving</text><rect class="d3" x="${x0 + 190}" y="${yb}" width="10" height="10"/><text x="${x0 + 204}" y="${yb + 9}" class="tm">walking and queueing</text>`;
    return s + '</svg>';
  }
  // smoke layer height over time in the room on fire, with the time everyone in it is out
  function smokeChart(r, inp) {
    const sm = r.smoke; if (!sm.ok) return '';
    const W = 640, Hp = 170, x0 = 50, y0 = 140, tmax = Math.max(sm.curve[sm.curve.length - 1][0], r.room.t * 1.2), sx = (W - x0 - 20) / tmax, sy = 120 / inp.ceiling;
    const pts = sm.curve.map(([t, z]) => `${(x0 + t * sx).toFixed(1)},${(y0 - z * sy).toFixed(1)}`).join(' ');
    const zc = y0 - inp.clearHeight * sy, xa = x0 + sm.aset * sx, xr = x0 + r.room.t * sx;
    return `<svg class="esc-time" viewBox="0 0 ${W} ${Hp}" role="img" aria-label="Height of the smoke layer over time in the room where the fire starts">
      <line class="ax" x1="${x0}" y1="${y0}" x2="${W - 20}" y2="${y0}"/><line class="ax" x1="${x0}" y1="${y0}" x2="${x0}" y2="${y0 - inp.ceiling * sy}"/>
      <text x="${x0 - 6}" y="${y0 - inp.ceiling * sy + 4}" text-anchor="end" class="tm">${inp.ceiling} m</text><text x="${x0 - 6}" y="${y0 + 4}" text-anchor="end" class="tm">floor</text>
      <line class="zl" x1="${x0}" y1="${zc}" x2="${W - 20}" y2="${zc}"/><text x="${x0 + 6}" y="${zc - 5}" class="tm">head height ${inp.clearHeight} m</text>
      <polyline class="sm" points="${pts}"/><text x="${xa + 6}" y="${y0 - inp.ceiling * sy + 14}" class="tb">smoke at head height: ${sec(sm.aset)}</text>
      <line class="lim" x1="${xa}" y1="${y0}" x2="${xa}" y2="${y0 - inp.ceiling * sy}"/>
      <line x1="${xr}" y1="${y0 + 4}" x2="${xr}" y2="${y0 - 12}" stroke="var(--good)" stroke-width="2.5"/><text x="${xr}" y="${y0 + 18}" text-anchor="middle" class="tm">everyone out of the room: ${sec(r.room.t)}</text>
    </svg>`;
  }

  let last = null;
  function update() {
    const inp = read();
    $('bedrooms-row').hidden = inp.use !== 'apartments';
    // every number must sit inside its box's own limits: a negative width or a million storeys has no answer
    const bad = FIELDS.filter(f => { const el = $(f); if (el.type !== 'number') return false; const v = el.value === '' ? NaN : Number(el.value); return !isFinite(v) || v < +el.min || (el.max !== '' && v > +el.max); });
    if (bad.length) {
      const el = $(bad[0]), name = el.closest('label').firstChild.textContent.trim();
      $('esc-out').innerHTML = `<p class="fine">${el.value === '' ? 'Fill every number to see the result.' : `"${esc(name)}" must be between ${el.min} and ${el.max}.`}</p>`; return; }
    const keep = meta();
    const r = E.run(inp); last = r;
    const ref = r.reference;
    let h = `<h2>Result</h2><p class="fine">Part ${r.part} of the code applies (${r.part === 9 ? 'houses and small buildings: 3 storeys or less and 600 m² or less' : 'larger buildings'}). ${r.design.people} people in the building (${ref.peoplePerFloor} on each storey). Benchmark: ${ref.exits} exit stair${ref.exits > 1 ? 's' : ''}, ${ref.stairWidth} mm stairs, ${ref.doorWidth} mm doors, ${ref.travel} m walk.</p>`;
    h += `<div class="esc-checks">` + r.checks.map(c => `<div class="esc-check ${c.ok ? 'ok' : 'no'}"><b class="v">${c.ok ? 'As good or better' : 'Worse'}</b><b>${esc(c.label)}</b><br>${c.id === 'smoke' ? `Out of the room in ${sec(c.design)}; smoke reaches head height at ${sec(c.bench)}.` : `Your design ${c.design == null ? 'has no way out' : sec(c.design)}; benchmark ${sec(c.bench)}.`}${c.note ? `<br><span class="fine">${esc(c.note)}</span>` : ''}</div>`).join('') + `</div>`;
    h += timeline(r);
    h += r.smoke.ok ? `<h3>Smoke in the room where the fire starts</h3>${smokeChart(r, inp)}${r.smoke.notes.map(n => `<p class="fine">${esc(n)}</p>`).join('')}` : `<p class="fine">Smoke: ${esc(r.smoke.note)}</p>`;
    h += `<h3>Where this design departs from the rules</h3>` + (r.departures.length ? `<ul>${r.departures.map(d => `<li><b>${esc(d.what)}</b> (Article ${esc(d.article)}).<br><span class="fine">${goals(d.article)}</span></li>`).join('')}</ul><p class="fine">These are the alternative solution items. The report lists each with the goals the code ties to it, as Division C, Sentence 2.3.1.1.(3) requires.</p>` : `<p>None found among exits, widths and walking distance. The design may simply follow the rules; check the rest of the code.</p>`);
    h += `<h3>How sure is this?</h3><p>The time before people start to move is the least certain input. Halving it gives ${sec(r.sensitivity[0].design)} for your design and ${sec(r.sensitivity[0].bench)} for the benchmark; doubling it gives ${sec(r.sensitivity[1].design)} and ${sec(r.sensitivity[1].bench)}. ${r.sensitivity.every(s => s.design <= s.bench + 0.5) === r.checks[0].ok ? 'The comparison does not change.' : '<b>The comparison changes, so the answer depends on this input.</b>'}</p>`;
    h += `<h3>Report for professional review</h3><div class="esc-meta">
      <label class="wide">Project and address<input id="m-proj" placeholder="Example: 4-storey apartment, 123 Main Street"></label>
      <label class="wide">Prepared by, and professional order and licence number<input id="m-who" placeholder="Name, Ordre des ingénieurs du Québec no. ..."></label>
      <label class="wide">Upkeep the design depends on (Division C, Clause 2.3.1.1.(2)(b))<input id="m-upkeep" placeholder="Example: sprinklers inspected yearly; stair doors kept closed"></label></div>
      <div class="esc-actions"><button type="button" class="primary" id="b-print">Print the report</button><button type="button" id="b-json">Download the report data</button></div>`;
    $('esc-out').innerHTML = h;
    $('m-proj').value = keep.project; $('m-who').value = keep.preparedBy; $('m-upkeep').value = keep.upkeep;
    $('b-print').onclick = printReport; $('b-json').onclick = download;
  }

  async function reportId(obj) {
    const txt = JSON.stringify(obj);
    if (window.crypto && crypto.subtle) { const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(txt)); return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('').slice(0, 16); }
    return 'no-id';
  }
  function meta() { return { project: ($('m-proj') || {}).value || '', preparedBy: ($('m-who') || {}).value || '', upkeep: ($('m-upkeep') || {}).value || '' }; }
  async function download() {
    const r = last, body = { format: 'escape-smoke-report', version: E.VERSION, created: new Date().toISOString().slice(0, 10), meta: meta(), input: r.input, reference: r.reference, checks: r.checks, departures: r.departures, sensitivity: r.sensitivity, notApproval: 'Not an approval. Only the authority having jurisdiction can accept an alternative solution.' };
    body.id = await reportId({ v: E.VERSION, input: r.input });
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(body, null, 1)], { type: 'application/json' })); a.download = `escape-report-${body.id}.json`; a.click();
  }
  async function printReport() {
    const r = last, inp = r.input, m = meta(), id = await reportId({ v: E.VERSION, input: inp }), u = E.USES[inp.use];
    const row = (k, v) => `<tr><td>${esc(k)}</td><td>${v}</td></tr>`;
    $('esc-report').innerHTML = `<h1>Escape and smoke analysis: draft for professional review</h1>
      <p><b>Not an approval.</b> Prepared with the open calculator at openbuildingcode.ca/escape.html, version ${E.VERSION}, report ${id}, ${new Date().toISOString().slice(0, 10)}. The same inputs always give the same report number.</p>
      <div class="table-wrap"><table>${row('Project', esc(m.project) || '&nbsp;')}${row('Prepared by', esc(m.preparedBy) || '&nbsp;')}${row('Code', 'National Building Code of Canada 2020 (check the edition and provincial changes in force)')}${row('Code part', 'Part ' + r.part)}</table></div>
      <h2>1. Alternative solution items and the goals they serve</h2>
      ${r.departures.length ? `<div class="table-wrap"><table><tr><th>Departure</th><th>Article</th><th>Goals and functions attributed by the code</th></tr>${r.departures.map(d => `<tr><td>${esc(d.what)}</td><td>${esc(d.article)}</td><td>${goals(d.article)}</td></tr>`).join('')}</table></div>` : '<p>No departure found among exits, widths and walking distance.</p>'}
      <h2>2. Results compared with the benchmark design</h2>
      <div class="table-wrap"><table><tr><th>Check</th><th>Design</th><th>Benchmark or limit</th><th>Result</th></tr>${r.checks.map(c => `<tr><td>${esc(c.label)}${c.note ? `<br><small>${esc(c.note)}</small>` : ''}</td><td>${c.design == null ? 'no way out' : sec(c.design)}</td><td>${sec(c.bench)}</td><td>${c.ok ? 'as good or better' : 'worse'}</td></tr>`).join('')}</table></div>
      <p>Sensitivity to the time before people move: at half, design ${sec(r.sensitivity[0].design)} and benchmark ${sec(r.sensitivity[0].bench)}; at double, ${sec(r.sensitivity[1].design)} and ${sec(r.sensitivity[1].bench)}.</p>
      <h2>3. Inputs and assumptions</h2>
      <div class="table-wrap"><table>${row('Use', esc(u.label) + ` (Group ${u.group}; occupant load from Table 3.1.17.1.)`)}${row('Storeys / floor area', `${inp.storeys} / ${inp.floorArea} m² each`)}${u.perBedroom ? row('Bedrooms per storey', inp.bedroomsPerFloor) : ''}${row('Sprinklered throughout', inp.sprinklered ? 'yes' : 'no')}
      ${row('Exits as designed', `${inp.exits} stair(s), ${inp.stairWidth} mm; doors ${inp.doorWidth} mm; ${esc(E.STEPS[inp.step].label)}; longest walk ${inp.travel} m`)}${row('Benchmark design', `${r.reference.exits} stair(s), ${r.reference.stairWidth} mm; doors ${r.reference.doorWidth} mm; standard steps; walk ${r.reference.travel} m`)}
      ${row('Time to alarm / before moving / in room on fire', `${inp.detection} s / ${inp.premove} s / ${inp.roomPremove} s`)}${row('Room on fire', `${inp.roomArea} m², ceiling ${inp.ceiling} m, smoke limit ${inp.clearHeight} m, ${esc(inp.growth)} fire, door ${inp.roomDoor} mm`)}</table></div>
      <p>Assumptions: every storey has the same plan and population; everyone can walk unaided; people above the ground floor leave only by the exit stairs; movement time is the walk to the stair, the descent at crowded speed and the queue at the narrowest of stair or door; ground floor occupants leave through the exit doors. Sprinklers are not credited in the smoke calculation.</p>
      <h2>4. Methods, sources and validation</h2>
      <p>Movement: hydraulic flow model, Society of Fire Protection Engineers Handbook of Fire Protection Engineering (speed = k(1 − 0.266 D); greatest flow k/(4 × 0.266) persons per second per metre of effective width; boundary layer 0.15 m each side of stairs and doors). Smoke: NFPA 92 filling equation for a fire growing with the square of time, valid for 1 ≤ area / height² ≤ 23 and smoke height ≥ 0.2 × ceiling height (NIST IR 5516). Benchmark: National Building Code 2020, Division A, Clause 1.2.1.1.(1)(b) and its note: an alternative solution must perform as well as the acceptable solutions. Validation of full simulation tools: ISO 20414 (evacuation) and ISO 16730-1 (fire).</p>
      <p>Not covered: fire separations, smoke movement into stairs and corridors, smoke control, firefighter access, people who need help to evacuate, and the time to detect a fire, which must come from a detector or fire model.</p>
      <h2>5. Upkeep and operation the design depends on</h2><p>${esc(m.upkeep) || '&nbsp;'}</p>
      <h2>6. Qualifications of the person responsible (Division C, Sentence 2.3.1.1.(4))</h2><p>&nbsp;</p>
      <div class="sig"><div>Signature and seal of the professional responsible</div><div>Date</div><div>Building official: accepted / not accepted / more information needed</div><div>Date and file number</div></div>`;
    document.body.classList.add('printing');
    const done = () => { document.body.classList.remove('printing'); window.removeEventListener('afterprint', done); };
    window.addEventListener('afterprint', done);
    window.print();
    setTimeout(done, 2000);
  }
  set(PRESETS.single);
})();
