(async function () {
  const get = u => fetch(u).then(r => r.ok ? r.json() : null).catch(() => null);
  const [dir, jurDoc, issDoc, src, muni] = await Promise.all([
    get('data/codes-directory.json'), get('data/jurisdictions.json'), get('data/issues.json'), get('tools/sources.json'), get('data/municipalities.json')
  ]);
  const towns = muni?.places || [];
  const townById = Object.fromEntries(towns.map(t => [t.id, t]));
  const $ = s => document.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const places = dir.places;
  const byCode = Object.fromEntries(places.map(p => [p.code, p]));
  const jur = Object.fromEntries(jurDoc.jurisdictions.map(j => [j.code, j]));
  const status = Object.fromEntries((src?.jurisdictions || []).map(j => [j.code, j.status]));
  const bugs = code => issDoc.issues.filter(i => i.jurisdiction === code);
  const counts = {};
  await Promise.all(places.filter(p => p.kind !== 'city').map(async p => {
    if (status[p.code] === 'done') { const d = await get(`data/diffs/${p.code}.json`); if (d) counts[p.code] = `${d.totals.changed} national articles changed, ${d.totals.added} added, ${d.totals.removed} removed`; }
    else if (status[p.code] === 'done-amendments') { const d = await get(`data/amendments/${p.code}.json`); if (d) counts[p.code] = `${d.count} amendment${d.count === 1 ? '' : 's'} to the national code`; }
  }));

  // picker
  const groups = [['national', 'National'], ['province', 'Provinces'], ['territory', 'Territories'], ['city', 'Cities with their own rules']];
  $('#place').innerHTML = '<option value="">Choose a province, territory or city…</option>' + groups.map(([k, l]) =>
    `<optgroup label="${l}">${places.filter(p => p.kind === k).map(p => `<option value="${p.code}">${esc(p.name)}${p.parent ? ' (' + esc(byCode[p.parent].name) + ')' : ''}</option>`).join('')}</optgroup>`).join('');

  const links = arr => arr.map(l => `<li><a href="${esc(l.url)}" rel="noopener">${esc(l.label)}</a>${l.note ? ` <span class="muted">${esc(l.note)}</span>` : ''}</li>`).join('');
  const editions = code => {
    const j = jur[code]; if (!j) return '';
    return `<div class="stats eds">${[['Building', j.nbc], ['Fire', j.nfc], ['Plumbing', j.npc], ['Energy', j.necb]].map(([l, v]) => `<div class="stat"><span class="lbl">${l}</span>${esc(v)}</div>`).join('')}</div>`;
  };
  function card(p, also) {
    const b = bugs(p.code);
    const steps = [];
    if (p.read.length) steps.push(`<li><b>${p.kind === 'city' ? 'Read the local rules' : p.code === 'CA' ? 'Read the national codes' : 'Read the base code'}</b><ul>${links(p.read)}</ul></li>`);
    if (p.changes.length || counts[p.code]) steps.push(`<li><b>${p.code === 'CA' ? 'Check who adopted what' : 'Apply the local changes'}</b><ul>${links(p.changes)}${counts[p.code] ? `<li><a href="diff.html#${p.code}">See the ${esc(counts[p.code])}</a> <span class="muted">our comparison</span></li>` : ''}</ul></li>`);
    steps.push(`<li><b>Ask</b><ul>${links([p.ask])}</ul></li>`);
    // a homeowner's next step: the town issues the permit, and the house rules are here in plain words
    if (p.code !== 'CA') steps.push(`<li><b>Building a house?</b><ul><li>Your town's building department issues the permit. Ask it first what it needs from you.</li><li><a href="code.html">The rules for houses, in plain words</a> <span class="muted">our rewrite, not the law</span></li></ul></li>`);
    return `<article class="box ${also ? '' : 'info'} place" id="card-${p.code}">
      ${also ? `<p class="lbl">Also applies: ${esc(p.name)}</p>` : ''}
      <h2>${window.BCFlag ? BCFlag(p.parent || p.code, 1) : ''}${esc(p.name)}</h2>
      <p class="lede">${esc(p.plain)}</p>
      ${editions(p.code)}
      <ol class="steps">${steps.join('')}</ol>
      ${b.length ? `<p class="closes">Known problems with the code here: ${b.map(i => `<a href="bugs.html#${i.id}" title="${esc(i.title)}">${i.id}</a>`).join(' ')}</p>` : ''}
    </article>`;
  }
  const RULE = { 'provincial': ['Provincial code applies', 'good'], 'own-code': ['Own building code', 'bad'], 'bylaw': ['Code adopted by local by-law', 'warn'], 'adds-standard': ['Adds a local standard', 'warn'], 'partial': ['Local by-law for some buildings', 'warn'] };
  // Why a town cannot change the code: the law in each province or territory (towns with their own rules carry a note instead).
  const WHY = {
    ON: "Ontario's Building Code Act (section 35) puts the code above any municipal by-law on how buildings are built, so a town can run permits but not change the rules.",
    BC: "Since December 15, 2017, British Columbia's Building Act cancels local building rules on anything the BC code covers; towns may only ask for a higher Energy or Zero Carbon Step Code level. We have not found such a rule here; the permit office can confirm.",
    AB: "Alberta's Safety Codes Act makes the provincial code apply everywhere; a municipality can run permits and inspections but cannot change the technical rules.",
    SK: "Saskatchewan's Construction Codes Act makes the code apply everywhere; the local authority must enforce it and cannot change it.",
    MB: "Manitoba's code applies across the province; a municipality that issues permits enforces it without changes.",
    NB: "New Brunswick's Building Code Administration Act makes the code apply across the province; local governments and regional service commissions enforce it.",
    NS: "Nova Scotia's Building Code Act makes the code apply across the province; the municipality enforces it.",
    PE: "Prince Edward Island's Building Codes Act makes the code apply across the island; the province or the municipality enforces it.",
    NT: "The territory's code applies in every community; permits come from the community or the territory.",
    NU: "The territory's code applies in every community; permits come from the territory.",
    YT: "The territory's code applies in every community; permits come from the community or the territory.",
  };
  function townCard(t) {
    const prov = byCode[t.prov];
    let [label, tone] = RULE[t.rules] || [t.rules, 'good'];
    if (t.rules === 'provincial' && prov.kind === 'territory') label = 'Territorial code applies';
    const note = t.note || `${prov.name}'s ${prov.kind === 'territory' ? 'territorial' : 'provincial'} code applies here as is. ${WHY[t.prov] || ''}`;
    return `<article class="box info place town" id="card-town">
      <p class="lbl">${esc(prov.name)}${t.pop ? (t.pop_source === 'census2021' ? ` · ${t.pop.toLocaleString('en-CA')} people (2021 census)` : ` · about ${t.pop.toLocaleString('en-CA')} people`) : ''}</p>
      <h2>${window.BCFlag ? BCFlag(t.prov, 1) : ''}${esc(t.name)} <span class="pill ${tone === 'bad' ? 'high' : tone === 'warn' ? 'medium' : 'low'}">${esc(label)}</span></h2>
      <p class="lede">${esc(note)}</p>
      ${t.links && t.links.length ? `<ul class="fine">${links(t.links)}</ul>` : ''}
      <p class="fine">Confirm with the local permit office before you design. Below: the ${prov.kind === 'territory' ? 'territorial' : 'provincial'} code that applies.</p>
    </article>`;
  }
  // "For software": what applies here, as machine-readable data (api/v1/applies).
  const VALID = { 'yes': ['Valid here as written', 'low'], 'changed-here': ['Changed here', 'high'], 'unknown': ['Not compared yet', 'medium'] };
  async function softwareBox(id) {
    const a = await get(`api/v1/applies/${encodeURIComponent(id)}.json`);
    const slot = document.getElementById('for-software');
    if (!a || !slot) return;
    slot.innerHTML = `<article class="box place software">
      <p class="lbl">For software and building models</p>
      <h2>${esc(a.ruleset_stack_label || a.ruleset_stack)}</h2>
      <p class="fine">Layer id for software: <code>${esc(a.ruleset_stack)}</code></p>
      <p class="fine">The <a href="api/v1/applies/${esc(id)}.json">machine-readable version of this answer</a> tells a checker which code layers apply here. It's one of the free files behind our <a href="docs/COMPLIANCE-REPORT.html">open format for automatic code checks</a>.</p>
      <ul>${a.rulesets.map(r => { const [l, t] = VALID[r.valid_here] || [r.valid_here, 'medium']; return `<li><b>${esc(r.title)}</b> <span class="pill ${t}">${l}</span> <span class="muted">${esc(r.why)}</span></li>`; }).join('')}</ul>
    </article>`;
  }
  let noZoningLinks = false;
  function showTown(id) {
    const t = townById[id]; if (!t) return false;
    let html = townCard(t);
    if (t.dir && byCode[t.dir]) html += card(byCode[t.dir], true);
    html += card(byCode[t.prov], true);
    $('#result').innerHTML = html + '<div id="for-software"></div>';
    softwareBox(t.id);
    if (window.BCZoning && !noZoningLinks) BCZoning.links(t.id).then(cfg => {
      if (!cfg || document.getElementById('zoning-slot') || $('#town').value !== t.name) return;
      const live = (cfg.layers || []).length;
      const slot = document.createElement('div'); slot.id = 'zoning-slot';
      slot.innerHTML = `<article class="box place zn-card"><p class="lbl">Zoning in ${esc(t.name)}</p>
        <p>${live ? `Type an address above to get the zone, height limit and setbacks at a property, read live from ${esc(t.name)}'s zoning map.` : `${esc(t.name)}'s official zoning sources:`}</p>
        <ul class="zn-links">${cfg.map ? `<li><a href="${esc(cfg.map.url)}" rel="noopener">${esc(cfg.map.title)}</a> <span class="muted">official map</span></li>` : ''}${cfg.bylaw ? `<li><a href="${esc(cfg.bylaw.url)}" rel="noopener">${esc(cfg.bylaw.title)}</a> <span class="muted">official by-law</span></li>` : ''}</ul></article>`;
      $('#result').querySelector('#card-town').after(slot);
    });
    $('#place').value = t.dir || t.prov;
    $('#town').value = t.name;
    return true;
  }
  window.BCFind = { showTown, towns };

  // address -> town -> zoning at that point
  async function showAddress(hit, push) {
    const m = window.BCZoning && BCZoning.matchTown(hit, towns);
    if (!m) { $('#result').innerHTML = '<p class="fine">We could not place that address in a Canadian city or town.</p>'; return; }
    if (push) history.replaceState(null, '', `#at/${hit.lat},${hit.lon}/${encodeURIComponent(hit.label)}`);
    noZoningLinks = true; showTown(m.town.id); noZoningLinks = false;
    $('#addr').value = hit.label;
    const slot = document.createElement('div'); slot.id = 'zoning-slot';
    slot.innerHTML = `<article class="box info place zn-card"><p class="lbl">Zoning at ${esc(hit.label)}</p><p class="fine">Asking ${esc(m.town.name)}'s zoning map…</p></article>`;
    $('#result').prepend(slot);
    if (push) slot.scrollIntoView({ behavior: 'smooth', block: 'start' });
    const fslot = document.createElement('div'); fslot.id = 'fire-slot';
    fslot.innerHTML = `<article class="box place zn-card"><p class="lbl">Nearest fire station</p><p class="fine">Finding the nearest fire station and the drive time…</p></article>`;
    slot.after(fslot);
    BCZoning.fire(hit.lat, hit.lon).then(f => { fslot.innerHTML = BCZoning.fireCard(f, { address: hit.label }); });
    const z = await BCZoning.lookup(m.town.id, hit.lat, hit.lon);
    slot.innerHTML = BCZoning.card(z, { address: hit.label, town: m.town, how: m.how, km: m.km });
  }
  if ($('#addr') && window.BCZoning) BCZoning.attach($('#addr'), hit => showAddress(hit, true));
  const dl = $('#towns');
  if (dl) dl.innerHTML = towns.map(t => `<option value="${esc(t.name)}, ${t.prov}"></option>`).join('');
  const townInput = $('#town');
  if (townInput) townInput.addEventListener('change', e => {
    const v = e.target.value.trim().toLowerCase();
    const t = towns.find(t => `${t.name}, ${t.prov}`.toLowerCase() === v) || towns.find(t => t.name.toLowerCase() === v.replace(/,.*$/, ''));
    if (t) { history.replaceState(null, '', '#town/' + t.id); showTown(t.id); }
  });
  function show(code) {
    const p = byCode[code];
    if (!p) { $('#result').innerHTML = ''; return; }
    let html = card(p);
    if (p.parent) html += card(byCode[p.parent], true);
    else if (p.cities) html += `<p class="fine">Building in ${p.cities.map(c => `<a href="#${c}">${esc(byCode[c].name)}</a>`).join(', ')}? ${p.cities.length > 1 ? "Those cities add their" : "That city adds its"} own rules.</p>`;
    const appliesId = p.kind === 'city' ? (towns.find(t => t.dir === p.code) || {}).id : p.kind === 'national' ? null : p.code;
    $('#result').innerHTML = html + (appliesId ? '<div id="for-software"></div>' : '');
    if (appliesId) softwareBox(appliesId);
  }
  $('#place').addEventListener('change', e => { history.replaceState(null, '', e.target.value ? '#' + e.target.value : location.pathname); show(e.target.value); });
  const fromHash = () => { const c = decodeURIComponent(location.hash.slice(1)); const at = c.match(/^at\/(-?[\d.]+),(-?[\d.]+)\/(.*)$/); if (at) { showAddress({ lat: +at[1], lon: +at[2], label: at[3] }); return; } if (c.startsWith('town/')) { showTown(c.slice(5)); return; } if (byCode[c]) { $('#place').value = c; if ($('#town')) $('#town').value = ''; show(c); } };
  addEventListener('hashchange', fromHash); fromHash();
  // a place name in the big table changes the answer far above it: bring the answer into view
  $('#all-table').addEventListener('click', e => { if (e.target.closest('a[href^="#"]')) setTimeout(() => $('#result').scrollIntoView({ behavior: 'smooth', block: 'start' }), 60); });

  // full table
  $('#all-note').textContent = `Editions in force as of ${new Date(jurDoc.as_of + 'T12:00:00').toLocaleDateString('en-CA', { year: 'numeric', month: 'long', day: 'numeric' })}, from the national adoption tracker kept by the Canadian Board for Harmonized Construction Codes. ${towns.length.toLocaleString('en-CA')} cities, towns and communities are searchable above.`;
  const order = groups.flatMap(([k]) => places.filter(p => p.kind === k));
  $('#all-table tbody').innerHTML = order.map(p => `<tr>
      <td><span class="flagged">${window.BCFlag ? BCFlag(p.parent || p.code, 1) : ''}<a href="#${p.code}">${esc(p.name)}</a></span>${p.parent ? ` <span class="muted">${esc(byCode[p.parent].name)}</span>` : ''}</td>
      <td>${esc(jur[p.code]?.nbc || (p.kind === 'city' ? 'See the local rules' : ''))}</td>
      <td>${p.read.map(l => `<a href="${esc(l.url)}" rel="noopener">${esc(l.label)}</a>`).join('<br>')}</td>
      <td>${p.changes.map(l => `<a href="${esc(l.url)}" rel="noopener">${esc(l.label)}</a>`).join('<br>') || '<span class="muted">None</span>'}</td>
      <td><a href="${esc(p.ask.url)}" rel="noopener">${esc(p.ask.label)}</a></td></tr>`).join('');
})();
