/* Zoning from an address (find.html, check.html).
   BCZoning.attach(input, onPick): address box with suggestions from Canada's free government address finder (via /api/geocode).
   BCZoning.matchTown(hit, towns): the city or town an address is in.
   BCZoning.lookup(placeId, lat, lon): zoning at the point, from the city's own map (via /api/zoning).
   BCZoning.card(result, opts): the answer as HTML: each value with its source and date, and plainly what is missing. */
(function () {
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const get = u => fetch(u).then(r => r.ok ? r.json() : null).catch(() => null);
  const FACTS = [
    ['zone', 'Zone'],
    ['uses', 'Buildings and uses allowed'],
    ['height_max_m', 'Maximum height', 'm'],
    ['storeys_min', 'Minimum storeys'],
    ['storeys_max', 'Maximum storeys'],
    ['front_setback_min_m', 'Front setback, at least', 'm'],
    ['side_setback_min_m', 'Side setback, at least', 'm'],
    ['flanking_setback_min_m', 'Street-side setback on a corner lot, at least', 'm'],
    ['rear_setback_min_m', 'Rear setback, at least', 'm'],
    ['coverage_min_pct', 'Share of the lot a building must cover, at least', '%'],
    ['coverage_max_pct', 'Share of the lot a building may cover, at most', '%'],
    ['far_max', 'Floor area allowed, as a multiple of the lot area'],
    ['units_min', 'Homes in the building, at least'],
    ['units_max', 'Homes allowed on the lot, at most'],
    ['units_per_ha_max', 'Homes per hectare, at most'],
    ['lot_width_min_m', 'Lot width, at least', 'm'],
    ['lot_area_min_m2', 'Lot area, at least', 'm²'],
  ];
  // the facts a person designing a house needs first; the others show only when a source has them
  const CORE = ['zone', 'uses', 'height_max_m', 'front_setback_min_m', 'side_setback_min_m', 'rear_setback_min_m', 'coverage_max_pct'];
  const PROV = { 'alberta': 'AB', 'british columbia': 'BC', 'colombie-britannique': 'BC', 'manitoba': 'MB', 'new brunswick': 'NB', 'nouveau-brunswick': 'NB', 'newfoundland and labrador': 'NL', 'terre-neuve-et-labrador': 'NL', 'nova scotia': 'NS', 'nouvelle-ecosse': 'NS', 'ontario': 'ON', 'prince edward island': 'PE', 'ile-du-prince-edouard': 'PE', 'quebec': 'QC', 'saskatchewan': 'SK', 'northwest territories': 'NT', 'territoires du nord-ouest': 'NT', 'nunavut': 'NU', 'yukon': 'YT', 'ab': 'AB', 'bc': 'BC', 'mb': 'MB', 'nb': 'NB', 'nl': 'NL', 'ns': 'NS', 'on': 'ON', 'pe': 'PE', 'qc': 'QC', 'sk': 'SK', 'nt': 'NT', 'nu': 'NU', 'yt': 'YT' };
  const plain = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[’']/g, "'").replace(/\./g, '').replace(/\s+/g, ' ').trim();
  const PREFIX = /^(the )?(city|town|village|municipality|township|district|county|regional municipality|resort municipality|rural municipality|municipal district|united townships|ville|cite|municipalite|canton|paroisse|village nordique|town and village|hamlet|charter community|specialized municipality|summer village|first nation|indian reserve)( of| de| d'| du| des)? /;
  const bare = s => plain(s).replace(PREFIX, '').replace(/^(la|le|les) /, m => m).trim();

  let sourcesP = null;
  const sources = () => sourcesP || (sourcesP = get('data/zoning/sources.json'));

  function matchTown(hit, towns) {
    const parts = String(hit.label || '').split(',').map(s => s.trim()).filter(Boolean);
    const prov = PROV[plain(parts[parts.length - 1])] || null;
    const pool = prov ? towns.filter(t => t.prov === prov) : towns;
    for (let i = parts.length - 2; i >= 0; i--) {
      const want = bare(parts[i]);
      const t = pool.find(t => bare(t.name) === want);
      if (t) return { town: t, how: 'name' };
    }
    // no name match: the nearest listed place in the same province, flagged as a guess
    let best = null, bd = Infinity;
    for (const t of pool) {
      if (t.lat == null) continue;
      const dx = (t.lon - hit.lon) * Math.cos(hit.lat * Math.PI / 180), dy = t.lat - hit.lat, d = dx * dx + dy * dy;
      if (d < bd) { bd = d; best = t; }
    }
    return best ? { town: best, how: 'nearest', km: Math.round(Math.sqrt(bd) * 111) } : null;
  }

  // an address box with a list of suggestions under it (keyboard: arrows, Enter, Escape)
  function attach(input, onPick) {
    const wrap = document.createElement('div'); wrap.className = 'zn-suggest';
    input.parentNode.insertBefore(wrap, input); wrap.appendChild(input);
    const list = document.createElement('ul'); list.className = 'zn-list'; list.id = input.id + '-list'; list.setAttribute('role', 'listbox'); list.hidden = true;
    wrap.appendChild(list);
    input.setAttribute('role', 'combobox'); input.setAttribute('aria-autocomplete', 'list'); input.setAttribute('aria-controls', list.id); input.setAttribute('aria-expanded', 'false'); input.autocomplete = 'off';
    let items = [], active = -1, timer = null, seq = 0;
    const close = () => { list.hidden = true; input.setAttribute('aria-expanded', 'false'); active = -1; };
    const draw = () => {
      list.innerHTML = items.length ? items.map((r, i) => `<li role="option" id="${list.id}-${i}" aria-selected="${i === active}" data-i="${i}">${esc(r.label)}${r.kind !== 'address' ? ` <span class="muted">${r.kind === 'intersection' ? 'corner' : r.kind === 'postal-code' ? 'postal area' : 'place'}</span>` : ''}</li>`).join('') : '<li class="muted zn-none">No match. Try the street number, street name and town.</li>';
      list.hidden = false; input.setAttribute('aria-expanded', 'true');
      input.setAttribute('aria-activedescendant', active >= 0 ? `${list.id}-${active}` : '');
    };
    const choose = i => { const r = items[i]; if (!r) return; input.value = r.label; close(); onPick(r); };
    input.addEventListener('input', () => {
      clearTimeout(timer);
      const q = input.value.trim();
      if (q.length < 4) { items = []; close(); return; }
      timer = setTimeout(async () => {
        const my = ++seq;
        const d = await get(`/api/geocode?q=${encodeURIComponent(q)}${document.documentElement.lang === 'fr' ? '&lang=fr' : ''}`);
        if (my !== seq) return;
        items = (d && d.results) || []; active = -1;
        if (!d || d.error) { list.innerHTML = '<li class="muted zn-none">The address finder is not answering right now. Pick the town below instead.</li>'; list.hidden = false; return; }
        draw();
      }, 250);
    });
    input.addEventListener('keydown', e => {
      if (list.hidden || !items.length) { if (e.key === 'Enter') e.preventDefault(); return; }
      if (e.key === 'ArrowDown') { active = (active + 1) % items.length; draw(); e.preventDefault(); }
      else if (e.key === 'ArrowUp') { active = (active - 1 + items.length) % items.length; draw(); e.preventDefault(); }
      else if (e.key === 'Enter') { choose(active >= 0 ? active : 0); e.preventDefault(); }
      else if (e.key === 'Escape') close();
    });
    list.addEventListener('mousedown', e => { const li = e.target.closest('li[data-i]'); if (li) { e.preventDefault(); choose(+li.dataset.i); } });
    input.addEventListener('blur', () => setTimeout(close, 150));
  }

  // pick: { borough, zone } for a city with no open zoning data (Montréal), where the person types the zone
  async function lookup(placeId, lat, lon, pick) {
    const extra = pick && pick.borough ? `&borough=${encodeURIComponent(pick.borough)}&zone=${encodeURIComponent(pick.zone || '')}` : '';
    const [z, s] = await Promise.all([get(`/api/zoning?place=${encodeURIComponent(placeId)}&lat=${(+lat).toFixed(6)}&lon=${(+lon).toFixed(6)}${extra}`), sources()]);
    const cfg = (s && s.places && s.places[placeId]) || null;
    return z || { place: placeId, lat, lon, status: 'unreachable', facts: {}, missing: FACTS.map(f => f[0]), layers: [], bylaw: cfg && cfg.bylaw, map: cfg && cfg.map };
  }
  // links for a town even before (or without) a lookup
  async function links(placeId) { const s = await sources(); return (s && s.places && s.places[placeId]) || null; }

  const date = d => d ? new Date(d.length === 10 ? d + 'T12:00:00' : d).toLocaleDateString('en-CA', { year: 'numeric', month: 'long', day: 'numeric' }) : '';
  const num = v => typeof v === 'number' ? v.toLocaleString('en-CA', { maximumFractionDigits: 2 }) : esc(v);
  function value(k, f, unit) {
    if (k === 'uses') return `<ul class="zn-uses">${[].concat(f.value).map(u => `<li>${esc(u)}</li>`).join('')}</ul>`;
    if (k === 'zone') return `<b>${esc(f.value)}</b>${f.name ? ` <span class="muted">${esc(f.name)}</span>` : ''}`;
    return `<b>${num(f.value)}${unit ? (unit === '%' ? '%' : ' ' + unit) : ''}</b>${f.note ? ` <span class="muted">${esc(f.note)}</span>` : ''}${f.also ? ` <span class="muted">${esc(f.also)}</span>` : ''}`;
  }
  function source(f) {
    const s = f.from || {};
    if (s.kind === 'typed') return `You typed it${s.url ? `, from <a href="${esc(s.url)}" rel="noopener">${esc(s.title || 'the city map')}</a>` : ''}`;
    if (s.kind === 'city-map') return `<a href="${esc(s.url)}" rel="noopener">${esc(s.publisher || s.title)} zoning map</a>${s.data_date ? `, data dated ${date(s.data_date)}` : ''}; read live ${date(s.read_at)}`;
    return `<a href="${esc(s.url)}" rel="noopener">${esc(s.title)}${s.section ? ', subsection ' + esc(s.section) : ''}</a>${s.read_on ? `; we read it ${date(s.read_on)}` : ''}`;
  }

  // opts: { address, town, how, km }
  let lastOpts = {};
  function card(z, opts = {}) {
    if (z && z.pick) lastOpts = opts;
    const t = opts.town;
    const where = esc(opts.address || (t && t.name) || '');
    const facts = z.facts || {};
    const have = FACTS.filter(([k]) => facts[k]);
    const missing = FACTS.filter(([k]) => !facts[k] && CORE.includes(k));
    const bylaw = z.bylaw, map = z.map, rules = z.rules;
    const linkList = [
      rules && rules.url ? `<li><a href="${esc(rules.url)}" rel="noopener">Read the rules for ${facts.zone ? 'zone ' + esc(facts.zone.code || facts.zone.value) : 'this zone'}</a>${rules.read ? ` <span class="muted">read ${date(rules.read)}</span>` : ''}</li>` : '',
      map ? `<li><a href="${esc(map.url)}" rel="noopener">${esc(map.title)}</a> <span class="muted">official map</span></li>` : '',
      bylaw ? `<li><a href="${esc(bylaw.url)}" rel="noopener">${esc(bylaw.title)}</a> <span class="muted">official by-law</span></li>` : ''
    ].join('');
    const town = t ? esc(t.name) : 'this town';
    let head, lede;
    if (z.status === 'found') { head = `Zone ${esc(facts.zone.value)}`; lede = facts.zone.name ? esc(facts.zone.name) + '.' : ''; }
    else if (z.status === 'pick-zone') { head = `Type the zone for ${town}`; lede = `${town} doesn't publish its zoning as open data. Find the zone number on the City's map, then pick the borough and type it here. We fill in the rules we have read for that zone and link its zone sheet.`; }
    else if (z.status === 'outside') { head = 'No zone found at this point'; lede = `The point the address finder gave falls outside every zone on ${town}'s map, often a street or a park edge. Try the full civic address, or check the official map.`; }
    else if (z.status === 'error' || z.status === 'unreachable') { head = 'The city\'s zoning map did not answer'; lede = `${town}'s map service did not reply just now. Try again in a minute, or use the official map below.`; }
    else { head = `No open zoning data for ${town} yet`; lede = linkList ? `${town} doesn't publish its zoning in a form a computer can read, or we haven't connected it yet. Its official zoning sources are below.` : `We haven't found where ${town} publishes its zoning map yet.`; }
    const rows = have.map(([k, label, unit]) => `<tr><th scope="row">${esc(label)}</th><td>${value(k, facts[k], unit)}</td><td class="fine">${source(facts[k])}</td></tr>`).join('');
    const notes = (rules && rules.notes && rules.notes.length) ? `<p class="fine">${rules.notes.map(esc).join(' ')}</p>` : '';
    return `<article class="box info place zn-card" id="zoning">
      <p class="lbl">Zoning${where ? ' at ' + where : ''}</p>
      <h2>${head}</h2>
      ${lede ? `<p class="lede">${lede}</p>` : ''}
      ${opts.how === 'nearest' && t ? `<p class="fine">We couldn't tell the town from the address, so we used the nearest one we list, ${esc(t.name)}, about ${opts.km} km away. If that's wrong, pick the town below.</p>` : ''}
      ${rows ? `<div class="table-wrap"><table class="zn-table"><thead><tr><th>What</th><th>Rule here</th><th>Source</th></tr></thead><tbody>${rows}</tbody></table></div>` : ''}
      ${notes}
      ${missing.length && z.status === 'found' ? `<p class="zn-missing"><b>Not in open data yet:</b> ${missing.map(([, l]) => esc(l.replace(/, at (least|most)$/, '').toLowerCase())).join(', ')}. Read ${rules && rules.url ? 'the rules for this zone' : 'the by-law'} for these.</p>` : ''}
      ${z.pick ? pickForm(z) : ''}
      ${linkList ? `<ul class="zn-links">${linkList}</ul>` : ''}
      ${z.status === 'found' ? `<p class="fine">The zone comes straight from the city's own map at this point. Exceptions, overlays and amendments for a single property can change these numbers, and the by-law text governs. For software: <a href="/api/zoning?place=${esc(z.place)}&amp;lat=${z.lat}&amp;lon=${z.lon}">this answer as data</a>.</p>` : ''}
    </article>`;
  }

  // Montréal and other cities with no open zoning data: borough + zone number, typed by the person
  function pickForm(z) {
    const p = z.pick, cur = z.borough || '', zone = z.facts && z.facts.zone ? z.facts.zone.value : '';
    const rows = p.boroughs.map(b => `<tr><td>${esc(b.name)}</td><td>${b.bylaw ? (b.bylaw.url ? `<a href="${esc(b.bylaw.url)}" rel="noopener">${esc(b.bylaw.title)}</a>` : esc(b.bylaw.title)) : ''}</td><td>${b.zone_sheet ? 'one sheet per zone' : b.zone_grid ? `<a href="${esc(b.zone_grid.url)}" rel="noopener">${esc(b.zone_grid.title)}</a>` : b.zone_map ? `<a href="${esc(b.zone_map)}" rel="noopener">borough map</a>` : 'in the by-law'}</td></tr>`).join('');
    return `<form class="zn-pick" data-place="${esc(z.place)}" data-lat="${esc(z.lat)}" data-lon="${esc(z.lon)}">
        <label>Borough <select name="borough" required><option value="">Choose…</option>${p.boroughs.map(b => `<option value="${esc(b.id)}"${b.id === cur ? ' selected' : ''}>${esc(b.name)}</option>`).join('')}</select></label>
        <label>Zone number <input name="zone" value="${esc(zone)}" placeholder="0390" size="8" required pattern="[A-Za-z0-9.\\-]{1,12}"></label>
        <button class="btn ghost" type="submit">${zone ? 'Change zone' : 'Use this zone'}</button>
        ${p.find_zone ? `<a href="${esc(p.find_zone.url)}" rel="noopener">${esc(p.find_zone.title)}</a>` : ''}
      </form>
      <details class="fine"><summary>Each borough's zoning by-law</summary><div class="table-wrap"><table class="zn-table"><thead><tr><th>Borough</th><th>By-law</th><th>Zone rules</th></tr></thead><tbody>${rows}</tbody></table></div></details>`;
  }
  // a typed zone replaces the card in place, and tells the page (event "bczoning", detail = the new result)
  document.addEventListener('submit', async e => {
    const f = e.target.closest && e.target.closest('form.zn-pick'); if (!f) return;
    e.preventDefault();
    const d = new FormData(f), z = await lookup(f.dataset.place, +f.dataset.lat, +f.dataset.lon, { borough: d.get('borough'), zone: String(d.get('zone') || '').trim() });
    const art = f.closest('article');
    if (art) { const box = document.createElement('div'); box.innerHTML = card(z, lastOpts); art.replaceWith(box.firstElementChild); }
    document.dispatchEvent(new CustomEvent('bczoning', { detail: z }));
  });

  // ---------- nearest fire station (via /api/fire: OpenStreetMap stations, OSRM road times) ----------
  async function fire(lat, lon) {
    try { const r = await fetch(`/api/fire?lat=${(+lat).toFixed(5)}&lon=${(+lon).toFixed(5)}`); return await r.json(); }
    catch (e) { return { status: 'error', error: String(e) }; }
  }
  const VERDICT = {
    slow: ['Slow response: the rule applies', 'Driving alone takes more than 10 minutes, so the fire department cannot arrive within 10 minutes. Unless the building is sprinklered, count only half the distance to the property line when sizing windows and walls facing it.'],
    'likely-slow': ['Probably slow', 'Driving takes under 10 minutes, but adding the time to take the call and get the crew rolling brings it past 10. The rule very likely applies unless the department’s own records show 9 in 10 calls here are reached within 10 minutes.'],
    'depends-on-crew': ['Depends on the crew', 'A full-time crew should get here within 10 minutes. A volunteer crew, who first drive to the station, often won’t. The department’s response records for this area decide it.'],
    unsure: ['Not sure yet', 'The nearest station on our backup list is more than 10 minutes away, but that list misses some stations. The live OpenStreetMap servers did not answer; try again later for a firm answer.'],
    'likely-fast': ['Probably within 10 minutes', 'The station is close. The full distance to the property line counts, unless the department’s records show otherwise.']
  };
  function fireCard(f, opts = {}) {
    const where = esc(opts.address || '');
    if (!f || f.status !== 'found') return `<article class="box place zn-card" id="fire"><p class="lbl">Nearest fire station${where ? ' to ' + where : ''}</p>
      <p class="fine">${f && f.status === 'none' ? 'No fire station is mapped within 200 km in OpenStreetMap. Every limiting distance here should be counted at half unless the building is sprinklered.' : 'The open map of fire stations did not answer just now. Try again in a minute.'}</p></article>`;
    const n = f.nearest, v = VERDICT[f.verdict];
    const others = f.stations.slice(1, 4).map(s => `<li>${esc(s.name)}: ${s.minutes != null ? `${s.minutes} min, ${s.km_road} km by road` : `${s.km_straight} km in a straight line`}</li>`).join('');
    return `<article class="box info place zn-card" id="fire">
      <p class="lbl">Nearest fire station${where ? ' to ' + where : ''}</p>
      <h2>${n.minutes != null ? `${n.minutes} min drive, ${n.km_road} km` : `${n.km_straight} km away`}</h2>
      <p class="lede">${n.osm ? `<a href="${esc(n.osm)}" rel="noopener">${esc(n.name)}</a>` : esc(n.name)}${n.crew ? `, ${n.crew} crew on the map` : ''}.</p>
      ${v ? `<p class="zn-missing"><b>${v[0]}.</b> ${v[1]}</p>` : ''}
      ${f.estimate ? `<p class="fine">Call to arrival with a full-time crew: about ${f.estimate.full_time_crew_minutes} min (1.1 min to take the call, 1.3 min to get rolling, ${n.minutes} min driving).</p>` : ''}
      <p class="fine">Rules this decides: <a href="book.html#r-house-spatial-slow-fire-dept">houses far from a fire station</a> (9.10.15.3), <a href="book.html#r-spatial-slow-fire-dept">other small buildings</a> (9.10.14.3) and the same rule for large buildings (3.2.3.1). The test is whether the department arrives within 10 minutes on at least 9 calls in 10.</p>
      ${others ? `<details><summary class="fine">Next closest stations</summary><ul class="fine">${others}</ul></details>` : ''}
      ${f.routed === false ? `<p class="zn-missing"><b>No driving time.</b> The road routing service did not answer, so this is the distance in a straight line and it cannot tell whether the department arrives within 10 minutes. Try again in a minute.</p>` : ''}
      ${f.stations_from === 'overture' ? `<p class="fine">The OpenStreetMap servers did not answer, so this uses our copy of Overture Maps fire stations, which misses some stations. A closer station may exist.</p>` : ''}
      <p class="fine">Stations: ${f.stations_from === 'overture' ? 'Overture Maps Foundation, Community Data License Agreement Permissive 2.0' : 'OpenStreetMap contributors, Open Database Licence'}. Road times: OSRM on OpenStreetMap roads at road speeds, without traffic or sirens. Worked out ${date(f.read_at)}. For software: <a href="/api/fire?lat=${f.lat}&amp;lon=${f.lon}">this answer as data</a>.</p>
    </article>`;
  }

  window.BCZoning = { attach, matchTown, lookup, links, card, fire, fireCard, FACTS };
})();
