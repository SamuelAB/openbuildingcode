/* Check a house in a second (check.html).
   Reads an IFC model in the browser (assets/ifc.js), checks it with the open engine (assets/engine.js) against the
   Clear Code rules (data/code/nbc2020-part9.json) and the code layers in force at the chosen place
   (api/v1/applies/{place}.json), then shows the result, a floor plan of every storey and the full report. */
(async function () {
  const $ = s => document.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const get = u => fetch(u).then(r => r.ok ? r.json() : null).catch(() => null);
  const [doc, factsDoc, dir, muni] = await Promise.all([get('data/code/nbc2020-part9.json'), get('data/code/facts.json'), get('data/codes-directory.json'), get('data/municipalities.json')]);
  const FACTS = factsDoc.facts;
  const ruleById = Object.fromEntries(doc.rules.map(r => [r.id, r]));
  // the rules this demo runs: those that say which part of a design they apply to
  const subset = { ...doc, edition: doc.edition + ': rules that name the part of the design they apply to', rules: doc.rules.filter(r => Array.isArray(r.applies_to)) };

  // ---------- place picker ----------
  const provs = (dir?.places || []).filter(p => p.kind === 'province' || p.kind === 'territory');
  const provName = Object.fromEntries(provs.map(p => [p.code, p.name]));
  const towns = (muni?.places || []).filter(t => t.id);
  $('#place').innerHTML = `<optgroup label="Provinces and territories">${provs.map(p => `<option value="${p.code}">${esc(p.name)}</option>`).join('')}</optgroup>`;
  $('#towns').innerHTML = towns.map(t => `<option value="${esc(t.name)}, ${esc(provName[t.prov] || t.prov)}"></option>`).join('');
  let placeId = new URLSearchParams(location.search).get('place') || 'NB-fredericton';
  const townByLabel = Object.fromEntries(towns.map(t => [`${t.name}, ${provName[t.prov] || t.prov}`.toLowerCase(), t]));
  function showPlace() {
    const t = towns.find(x => x.id === placeId);
    $('#place').value = t ? t.prov : placeId;
    $('#town').value = t ? `${t.name}, ${provName[t.prov] || t.prov}` : '';
  }
  showPlace();
  $('#place').addEventListener('change', e => { placeId = e.target.value; $('#town').value = ''; run(); });
  $('#town').addEventListener('change', e => { const t = townByLabel[e.target.value.trim().toLowerCase()]; if (t) { placeId = t.id; $('#place').value = t.prov; run(); } });

  // ---------- site address: zoning at the site (assets/zoning.js) ----------
  let site = null; // { hit, town, z }
  if (window.BCZoning && $('#addr')) BCZoning.attach($('#addr'), async hit => {
    const m = BCZoning.matchTown(hit, towns);
    if (!m) { $('#site').innerHTML = '<p class="fine">We could not place that address in a Canadian city or town.</p>'; return; }
    placeId = m.town.id; showPlace();
    $('#site').innerHTML = `<p class="fine">Asking ${esc(m.town.name)}'s zoning map and finding the nearest fire station…</p>`;
    const [z, f] = await Promise.all([BCZoning.lookup(m.town.id, hit.lat, hit.lon), BCZoning.fire(hit.lat, hit.lon)]);
    site = { hit, m, z, f };
    $('#site').innerHTML = BCZoning.card(z, { address: hit.label, town: m.town, how: m.how, km: m.km }) + BCZoning.fireCard(f, { address: hit.label });
    run();
  });
  // the zoning facts a model can be compared with today
  function siteChecks(parsed) {
    if (!site) return '';
    const f = site.z.status === 'found' ? site.z.facts : {}, home = (parsed.elements || []).find(e => e.kind === 'home') || {}, hf = home.facts || {};
    const rows = [], fs = site.f;
    if (fs && fs.status === 'found' && fs.nearest.minutes != null) {
      const spr = hf.sprinklered === true, slow = fs.verdict === 'slow' || fs.verdict === 'likely-slow';
      rows.push([spr || !slow ? 'ok' : 'miss', `Fire department: nearest station ${esc(fs.nearest.name)}, ${fs.nearest.minutes} min drive. ${spr ? 'The model is sprinklered, so the full limiting distance counts.' : slow ? 'Probably over 10 minutes from the call, so count half the distance to the property line when sizing windows and walls facing it (9.10.15.3), or sprinkler the house.' : 'Probably within 10 minutes, so the full distance to the property line counts.'}`]);
    }
    if (f.storeys_max) rows.push(hf.storeys != null ? [hf.storeys <= f.storeys_max.value ? 'ok' : 'no', `Storeys: ${hf.storeys} in the model; at most ${f.storeys_max.value} in zone ${esc(f.zone.value)}`] : ['miss', `Storeys: not in the model; at most ${f.storeys_max.value} in zone ${esc(f.zone.value)}`]);
    if (f.height_max_m) rows.push(['miss', `Height: at most ${f.height_max_m.value} m in zone ${esc(f.zone.value)}. The checker doesn't measure building height yet, so check it on the elevations.`]);
    const sb = ['front_setback_min_m', 'side_setback_min_m', 'rear_setback_min_m'].filter(k => f[k]);
    if (sb.length) rows.push(['miss', `Setbacks: ${sb.map(k => `${k.split('_')[0]} ${f[k].value} m`).join(', ')}. The model has no lot lines, so setbacks can't be measured from it.`]);
    if (f.coverage_max_pct) rows.push(['miss', `Lot coverage: at most ${f.coverage_max_pct.value}%${hf.building_area ? `; the footprint is ${Math.round(hf.building_area)} m², so the lot must be at least ${Math.ceil(hf.building_area / (f.coverage_max_pct.value / 100))} m²` : ''}.`]);
    if (!rows.length) return '';
    return `<div class="box info ck-applies"><p class="lbl">Site facts at ${esc(site.hit.label)}</p>
      <ul class="zn-checks">${rows.map(([s, t]) => `<li class="ck-${s}"><b>${s === 'ok' ? 'Pass' : s === 'no' ? 'Fail' : 'To check'}</b> ${t}</li>`).join('')}</ul>
      <p class="fine">Zoning comes from the city's own map and by-law; the fire station and drive time come from OpenStreetMap.</p></div>`;
  }

  async function applies(id) {
    let a = await get(`api/v1/applies/${encodeURIComponent(id)}.json`);
    if (!a && id.includes('-')) a = await get(`api/v1/applies/${encodeURIComponent(id.split('-')[0])}.json`); // a town with no file of its own: its province
    if (!a) return null;
    const rs = (a.rulesets || []).find(r => r.id === 'clear-code/nbc2020-part9');
    let changed = rs && rs.changed_articles;
    if (rs && !changed && rs.valid_here !== 'yes') {
      const prov = (a.layers || []).find(l => l.level === 'provincial' || l.level === 'territorial');
      const pa = prov && await get(`api/v1/applies/${encodeURIComponent(prov.code)}.json`);
      const prs = pa && (pa.rulesets || []).find(r => r.id === 'clear-code/nbc2020-part9');
      changed = prs && prs.changed_articles;
    }
    return { a, rs, changed: changed || [] };
  }

  // ---------- model input ----------
  let model = null; // { text, name } for IFC, { buf, name } for VIM
  let overrides = {};
  const isVim = name => /\.vim$/i.test(name);
  let vimLib = null; // the VIM reader library is only fetched when a .vim file arrives
  const needVim = () => vimLib || (vimLib = new Promise((ok, no) => {
    const s = document.createElement('script'); s.src = document.getElementById('vim-lib').getAttribute('href');
    s.onload = ok; s.onerror = () => { vimLib = null; no(new Error('Could not load the VIM reader.')); }; document.head.appendChild(s);
  }));
  async function load(data, name, ov, to3d) { model = isVim(name) ? { buf: data, name } : { text: data, name }; overrides = { ...(ov || {}) }; await run(); (to3d ? box3d : $('#out')).scrollIntoView({ behavior: 'smooth', block: 'start' }); }
  document.querySelectorAll('[data-sample]').forEach(b => b.addEventListener('click', async () => {
    b.disabled = true;
    const r = await fetch(b.dataset.sample); const t = await r.text();
    b.disabled = false;
    load(t, b.dataset.sample.split('/').pop());
  }));
  // ---------- gallery of tested buildings ----------
  (async () => {
    let g; try { g = await (await fetch('data/examples/gallery.json')).json(); } catch (e) { return; }
    const lic = l => l.url ? `<a href="${esc(l.url)}">${esc(l.name)}</a>` : esc(l.name);
    for (const box of document.querySelectorAll('.ck-cards')) {
      box.innerHTML = g.items.filter(it => it.group === box.dataset.group).map(it => `<article class="ck-card">
        ${it.thumb ? `<img src="${esc(it.thumb)}" alt="${esc(it.title)} in 3D, coloured by result" loading="lazy" width="660" height="412">` : ''}
        <h4>${esc(it.title)} <span class="tag">${it.kind.toUpperCase()}</span></h4>
        <p>${esc(it.about)}</p>
        <p class="fine">${esc(it.by)}${it.home ? ` (<a href="${esc(it.home)}">source</a>)` : ''}. Licence: ${lic(it.licence)}.${it.size_mb ? ` ${it.size_mb} MB.` : ''}</p>
        <p class="ck-card-go">${it.url ? `<button class="btn primary" data-gal="${esc(it.id)}">See it in 3D</button> <a class="fine" href="?model=${esc(it.id)}#3d">Link</a> · <a class="fine" href="${esc(it.url)}" download>Download</a>` : `<a class="btn ghost" href="${esc(it.link)}">Get it from the catalogue</a>`}</p>
      </article>`).join('');
    }
    document.querySelectorAll('[data-gal]').forEach(b => b.addEventListener('click', async () => {
      const it = g.items.find(x => x.id === b.dataset.gal);
      const was = b.textContent; b.disabled = true; b.textContent = 'Loading…';
      try {
        const r = await fetch(it.url); if (!r.ok) throw new Error('HTTP ' + r.status);
        const name = decodeURIComponent(it.url.split('/').pop());
        history.replaceState(null, '', `?model=${encodeURIComponent(it.id)}#3d`);
        await load(it.kind === 'vim' ? await r.arrayBuffer() : await r.text(), name, it.overrides, true);
      } catch (e) { $('#out').innerHTML = `<div class="box key"><p class="lbl">Could not load ${esc(it.title)}</p><p>${esc(e.message)}</p></div>`; }
      b.disabled = false; b.textContent = was;
    }));
    const want = new URLSearchParams(location.search).get('model');
    if (want) document.querySelector(`[data-gal="${CSS.escape(want)}"]`)?.click();
  })();

  const file = $('#file'), drop = $('#drop');
  const readFile = f => {
    if (!f) return;
    if (!/\.(ifc|vim)$/i.test(f.name)) { $('#out').innerHTML = `<div class="box key"><p class="lbl">Not a model file</p><p>${esc(f.name)} is not an .ifc or .vim file. Export one from your design program first.</p></div>`; return; }
    const fr = new FileReader(); fr.onload = () => load(fr.result, f.name);
    isVim(f.name) ? fr.readAsArrayBuffer(f) : fr.readAsText(f);
  };
  file.addEventListener('change', () => readFile(file.files[0]));
  drop.addEventListener('click', e => { if (e.target.tagName !== 'LABEL' && e.target.tagName !== 'A') file.click(); });
  drop.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); file.click(); } });
  drop.addEventListener('dragover', e => { e.preventDefault(); drop.classList.add('over'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('over'));
  drop.addEventListener('drop', e => { e.preventDefault(); drop.classList.remove('over'); readFile(e.dataTransfer.files[0]); });

  // a model's own name, unless it is a template placeholder; else the file name without version suffixes
  const modelName = (b, file) => b && !/^(project|building|bâtiment|default|untitled|sans titre|unnamed)?\s*(name|number|#|nom)?\s*$/i.test(b.trim()) ? b : file.replace(/\.(ifc|vim)$/i, '').replace(/\.r20\d\d.*$/i, '').replace(/[_]+/g, ' ');

  // ---------- formatting ----------
  const unitOf = k => (FACTS[k] || {}).type;
  function fmt(k, v) {
    if (v === true) return 'yes'; if (v === false) return 'no'; if (v === null || v === undefined) return 'not given';
    const t = unitOf(k);
    if (t === 'mm') return `${Number(v).toLocaleString('en-CA')} mm`;
    if (t === 'm2') return `${Number(v).toLocaleString('en-CA', { maximumFractionDigits: 2 })} m²`;
    if (k === 'stair_class') return { private: 'private (serves one home)', public: 'public', service: 'service' }[v] || v;
    if (k === 'group') return { C: 'residential (Group C)' }[v] || 'Group ' + v;
    return String(v);
  }
  const label = k => (FACTS[k] || {}).label || k.replace(/_/g, ' ');
  function says(c) {
    if (c.test === 'equals') return `${label(c.fact)}: ${fmt(c.fact, c.actual)}${c.ok ? '' : `, must be ${fmt(c.fact, c.required)}`}`;
    if (c.test === 'present') return `${label(c.fact)}: ${c.actual ? 'present' : 'none'}${c.ok ? '' : `, ${c.required ? 'required' : 'not allowed'}`}`;
    const req = fmt(c.fact, c.required);
    return `${label(c.fact)}: ${fmt(c.fact, c.actual)}; ${c.test === 'min' ? 'at least' : 'at most'} ${req}${c.required_from ? ` (${label(c.required_from.fact)}${c.required_from.plus ? ' + ' + c.required_from.plus + ' mm' : ''})` : ''}`;
  }
  const STATUS = { pass: ['Pass', 'ok'], fail: ['Fail', 'no'], 'missing-info': ['Missing from the model', 'miss'], 'not-automated': ['Needs a person', 'person'] };
  const FROM = { ifc: 'from the model', obc: 'from an OpenBuildingCode property', derived: 'worked out', assumed: 'assumed', user: 'set by you' };
  const prov = (code) => provName[code] || code;

  // ---------- run ----------
  let last = null;
  async function run() {
    if (!model) return;
    const out = $('#out');
    let parsed;
    const t0 = performance.now();
    try {
      if (model.buf) { out.innerHTML = '<p class="fine">Reading the VIM file…</p>'; await needVim(); parsed = await OBCVim.read(model.buf, model.name, { overrides }); }
      else parsed = OBCIfc.read(model.text, model.name, { overrides });
    }
    catch (e) { out.innerHTML = `<div class="box key"><p class="lbl">Could not read the file</p><p>${esc(e.message)}</p></div>`; return; }
    const t1 = performance.now();
    const ap = await applies(placeId);
    const placeName = ap ? ap.a.place.name + (ap.a.place.kind === 'municipality' ? ', ' + prov(ap.a.place.province) : '') : placeId;
    const t2 = performance.now();
    const report = await OBCEngine.check({
      place: { id: placeId, name: placeName, ruleset_stack: ap ? ap.a.ruleset_stack : 'NBC2020', ...(ap ? { applies_url: `https://openbuildingcode.ca/api/v1/applies/${placeId}.json`, as_of: ap.a.as_of } : {}) },
      rulesets: [{ id: 'clear-code/nbc2020-part9', title: 'Clear Code: Part 9 houses and small buildings (pilot), rules with a named part of the design', code: 'NBC 2020', based_on: 'National Building Code of Canada 2020, Part 9 (pilot)', url: 'https://openbuildingcode.ca/data/code/nbc2020-part9.json', valid_here: ap && ap.rs ? ap.rs.valid_here : 'unknown', amended_articles: ap ? ap.changed : [], doc: subset }],
      elements: parsed.elements
    });
    const t3 = performance.now();
    last = { parsed, report, ap, ms: { read: t1 - t0, check: t3 - t2 } };
    render(last);
  }

  // ---------- render ----------
  function render({ parsed, report, ap, ms }) {
    const res = report.results.filter(r => r.status !== 'not-applicable');
    const by = s => res.filter(r => r.status === s);
    const n = { pass: by('pass').length, fail: by('fail').length, miss: by('missing-info').length, person: by('not-automated').length };
    const personRules = [...new Set(by('not-automated').map(r => r.rule))];
    const amended = res.filter(r => r.source.amended_here);
    const placeShort = report.place.name;
    const D = report.decision.outcome;
    const head = {
      reject: [`Would be refused: ${n.fail} problem${n.fail > 1 ? 's' : ''} to fix`, 'no'],
      incomplete: [`Can't decide yet: ${n.miss} check${n.miss > 1 ? 's need' : ' needs'} a fact the model doesn't hold`, 'miss'],
      refer: [amended.length ? 'Passes every national check a computer can make' : 'Passes every check a computer can make', 'ok'],
      approve: ['Approved by arithmetic alone', 'ok']
    }[D];
    const sub = D === 'refer'
      ? `${personRules.length} rule${personRules.length > 1 ? 's' : ''} still need a person, because the code words ${personRules.length > 1 ? 'them' : 'it'} in a way a computer can't decide${amended.length ? `, and ${amended.length} result${amended.length > 1 ? 's' : ''} rest on articles ${esc(prov(ap.a.place.province || ap.a.place.id))} changes` : ''}. Today, a person would review the whole house.`
      : D === 'reject' ? 'Each failure below names the rule, the article it comes from and the number that broke it.' : D === 'incomplete' ? 'Add the missing facts to the model (see below) or fill them in under About the building.' : '';
    const time = ms.read + ms.check;
    const kinds = [['home', 'The whole house'], ['storey', 'Storeys'], ['stair', 'Stairs'], ['guard', 'Guards'], ['bedroom', 'Bedrooms']];
    const elStatus = id => { const rs = res.filter(r => r.element === id); return rs.some(r => r.status === 'fail') ? 'no' : rs.some(r => r.status === 'missing-info') ? 'miss' : rs.length ? 'ok' : 'na'; };

    let h = `<section class="ck-result">
      <div class="box ck-verdict ${head[1]}">
        <p class="lbl">Result for ${esc(modelName(parsed.building.name, model.name))} in ${esc(placeShort)} <span class="tag">demonstration, not a permit</span></p>
        <h2>${esc(head[0])}</h2>
        <p>${sub}</p>
        <div class="ck-tiles">
          <div class="ck-tile ok"><b>${n.pass}</b>checks passed</div>
          <div class="ck-tile no"><b>${n.fail}</b>failed</div>
          <div class="ck-tile miss"><b>${n.miss}</b>missing from the model</div>
          <div class="ck-tile person"><b>${n.person}</b>need a person</div>
        </div>
        <p class="fine">Read the model and made ${res.length} check${res.length > 1 ? 's' : ''} on ${report.elements.length} parts of the house in <b>${time < 1000 ? Math.max(1, Math.round(time)) + ' milliseconds' : (time / 1000).toFixed(1) + ' seconds'}</b>, in your browser. Report id <code title="${esc(report.id)}">${esc(report.id.slice(7, 19))}</code>: the same model and the same rules always give this id and these results.
        <button class="linklike" id="dl">Download the report (open format, JSON)</button></p>
      </div>`;

    h += siteChecks(parsed);
    // what applies here
    if (ap) {
      const a = ap.a, rs = ap.rs || {};
      h += `<div class="box info ck-applies"><p class="lbl">What applies in ${esc(placeShort)}</p>
        <p><b>${esc(a.ruleset_stack_label || a.ruleset_stack)}</b>.</p>
        <ol class="ck-layers">${(a.layers || []).map(l => `<li><span class="ck-lv">${esc(l.level)}</span> ${esc(l.name || (l.code === 'CA' ? 'National Building Code of Canada' : l.code))}${l.edition && !String(l.name || '').includes(l.edition) ? ' ' + esc(l.edition) : ''}${l.building_code_in_force ? `: building code ${esc(l.building_code_in_force)}` : ''}${l.meaning ? `. ${esc(l.meaning)}` : ''}</li>`).join('')}</ol>
        <p>${rs.valid_here === 'yes' ? `The rules checked here match the code in force: ${esc((rs.why || 'no local change to the articles they encode').replace(/\.+$/, ''))}.` : `${esc(rs.why || '')} ${amended.length ? `${amended.length} of the results below rest on a changed article and are marked <span class="ck-amend">changed here</span>: read the local text for those.` : 'None of the results below rest on a changed article.'}`}</p>
        <p class="fine"><a href="find.html">Find your code</a> for the official sources. For software: <a href="api/v1/applies/${esc(placeId)}.json">api/v1/applies/${esc(placeId)}.json</a>.</p></div>`;
    }

    // about the building
    const home = report.elements.find(e => e.kind === 'home') || report.elements[0];
    const hp = (parsed.provenance[home.id] || {});
    const f = home ? home.facts : {};
    h += `<details class="box ck-about"${parsed.elements.length && (f.building_area === undefined || n.miss) ? ' open' : ''}><summary><b>About the building</b> <span class="fine">${esc(fmt('is_house', f.is_house) === 'yes' ? 'a house' : 'not a house')}, ${f.storeys ?? '?'} storey${f.storeys === 1 ? '' : 's'}, ${f.building_area != null ? f.building_area + ' m² footprint' : 'footprint not given'}${f.secondary_suite ? ', with a secondary suite' : ''}${f.sprinklered ? ', sprinklered' : ''}</span></summary>
      <div class="ck-form">
        <label><input type="checkbox" data-ov="is_house" ${f.is_house ? 'checked' : ''}> A house</label>
        <label><input type="checkbox" data-ov="secondary_suite" ${f.secondary_suite ? 'checked' : ''}> With a secondary suite</label>
        <label><input type="checkbox" data-ov="sprinklered" ${f.sprinklered ? 'checked' : ''}> Sprinklered</label>
        <label>Storeys above ground <input type="number" min="1" max="20" data-ov="storeys" value="${f.storeys ?? ''}"></label>
        <label>Footprint (m²) <input type="number" min="1" step="1" data-ov="building_area" value="${f.building_area ?? ''}"></label>
      </div>
      <p class="fine">${['is_house', 'secondary_suite', 'sprinklered', 'storeys', 'building_area'].map(k => hp[k] ? `${esc(label(k))}: ${esc(FROM[hp[k].from])}${hp[k].note ? ' (' + esc(hp[k].note) + ')' : ''}` : '').filter(Boolean).join('. ')}.</p></details>`;

    // drawing
    h += plans(parsed, res, elStatus);

    // results by part of the house
    h += `<h2>Every check, by part of the house</h2>`;
    for (const [k, title] of kinds) {
      const els = report.elements.filter(e => e.kind === k);
      if (!els.length) continue;
      h += `<h3>${title}</h3>`;
      for (const e of els) {
        const rs = res.filter(r => r.element === e.id).sort((a, b) => ['fail', 'missing-info', 'not-automated', 'pass'].indexOf(a.status) - ['fail', 'missing-info', 'not-automated', 'pass'].indexOf(b.status));
        const st = elStatus(e.id);
        const pv = parsed.provenance[e.id] || {};
        const shown = Object.keys(e.facts).filter(k2 => !['stair', 'bedroom', 'storey', 'home', 'group', 'occupancy', 'is_house', 'secondary_suite', 'serves_one_home', 'homes_served', 'sprinklered', 'service_only', 'storeys', 'building_area', 'off_grid'].includes(k2));
        h += `<article class="ck-el ${st}" id="el-${esc(e.id)}">
          <header><span class="ck-dot ${st}"></span><b>${esc(e.label)}</b> <span class="fine">${rs.filter(r => r.status === 'pass').length} passed${rs.some(r => r.status === 'fail') ? `, <span class="ck-no">${rs.filter(r => r.status === 'fail').length} failed</span>` : ''}${rs.some(r => r.status === 'missing-info') ? `, ${rs.filter(r => r.status === 'missing-info').length} missing` : ''}${rs.some(r => r.status === 'not-automated') ? `, ${rs.filter(r => r.status === 'not-automated').length} need a person` : ''}</span></header>
          <ul class="ck-rows">${rs.map(r => row(r)).join('')}</ul>
          ${shown.length ? `<details class="ck-facts"><summary>${shown.length} facts read for this ${esc(k === 'home' ? 'house' : k)}</summary><ul>${shown.map(k2 => `<li><span>${esc(label(k2))}</span> <b>${esc(fmt(k2, e.facts[k2]))}</b> <span class="fine">${pv[k2] ? esc(FROM[pv[k2].from]) + ': ' + esc(pv[k2].note) : ''}</span></li>`).join('')}</ul></details>` : ''}
        </article>`;
      }
    }
    if (!report.elements.some(e => e.kind === 'stair')) h += `<p class="box key">No stair found. Stairs are read from IfcStair and IfcStairFlight.</p>`;

    // needs a person
    if (personRules.length) {
      h += `<h2>What a computer can't decide yet</h2><p>These ${personRules.length} rules are worded so that a person must judge them. Each one is a candidate for a clearer rule: a number, a yes or no, or a free standard.</p><ul class="ck-person">${personRules.map(id => { const r = ruleById[id]; const man = (r.require || []).filter(q => q.manual).map(q => q.manual); const at = by('not-automated').filter(x => x.rule === id).length;
        return `<li><b><a href="code.html#r-${esc(id)}">${esc(r.title)}</a></b> <span class="fine">${esc(provision(r))}, on ${at} part${at > 1 ? 's' : ''}</span><br>${esc(man.join(' '))}${(r.issues || []).length ? ` <span class="closes">${r.issues.map(i => `<a href="bugs.html#${esc(i)}">${esc(i)}</a>`).join('')}</span>` : ''}</li>`; }).join('')}</ul>`;
    }
    if (parsed.warnings.length) h += `<div class="box key"><p class="lbl">Notes on the model</p><ul>${parsed.warnings.map(w => `<li>${esc(w)}</li>`).join('')}</ul></div>`;
    h += `<p class="fine">Read ${parsed.counts.entities.toLocaleString('en-CA')} ${parsed.schema === 'VIM' ? 'Revit elements from the VIM file' : `IFC objects (${esc(parsed.schema)})`}: ${parsed.counts.storeys} storeys, ${parsed.counts.spaces} rooms, ${parsed.counts.stairs} stairs, ${parsed.counts.railings} railings, ${parsed.counts.alarms} smoke alarms, ${parsed.counts.windows} windows. Engine ${esc(report.engine.version)}, reader ${esc(parsed.reader.version)}.</p></section>`;
    $('#out').innerHTML = h;
    show3d(parsed, report);

    $('#dl').addEventListener('click', () => {
      const blob = new Blob([JSON.stringify(report, null, 1)], { type: 'application/json' });
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = (model.name.replace(/\.(ifc|vim)$/i, '') || 'house') + '-report.json'; a.click();
    });
    $('#out').querySelectorAll('[data-ov]').forEach(inp => inp.addEventListener('change', () => {
      const k = inp.dataset.ov; overrides[k] = inp.type === 'checkbox' ? inp.checked : (inp.value === '' ? undefined : Number(inp.value)); run();
    }));
    $('#out').querySelectorAll('[data-go]').forEach(g => g.addEventListener('click', () => { const t = document.getElementById('el-' + g.dataset.go); if (t) { t.scrollIntoView({ behavior: 'smooth', block: 'center' }); t.classList.add('flash'); setTimeout(() => t.classList.remove('flash'), 1600); } }));
  }

  // ---------- 3D view, coloured by result ----------
  let v3d = null, v3dRun = 0;
  const box3d = document.createElement('section'); box3d.className = 'box ck-3d'; box3d.id = '3d';
  const href = id => document.getElementById(id).getAttribute('href');
  async function show3d(parsed, report) {
    const run = ++v3dRun;
    const verdict = $('#out .ck-verdict'); verdict.after(box3d);
    if (v3d) { v3d.dispose(); v3d = null; }
    const BTN = [['fail', 'no', 'Not compliant'], ['pass', 'ok', 'Compliant'], ['unclear', 'miss', 'Unclear'], ['all', 'all', 'Show all']];
    box3d.innerHTML = `<div class="ck-3d-head"><p class="lbl">The model in 3D</p><div class="ck-3d-btns" role="group" aria-label="Show parts by result">${BTN.map(([m, c, t]) => `<button class="b3 ${c}${m === 'all' ? ' on' : ''}" data-m="${m}" aria-pressed="${m === 'all'}">${t}<b data-n="${m}"></b></button>`).join('')}</div></div>
      <div class="ck-3d-view"><p class="fine ck-3d-wait">Loading the 3D viewer…</p></div>
      <p class="fine">Drag to turn, right-drag to move, scroll to zoom. Coloured: the stairs, guards, bedrooms, windows and smoke alarms the rules checked. Red: at least one check fails. Green: passes every check a computer can make (some rules still need a person, listed below). Amber: unclear, because a fact is missing from the model or no rule could be checked by computer. Rules about the whole house aren't drawn. ${model.buf ? 'Viewer: <a href="https://github.com/vimaec/vim-web">vim-web</a>, open source.' : 'Viewer: <a href="https://threejs.org/">three.js</a> with the open source <a href="https://github.com/ThatOpen/engine_web-ifc">web-ifc</a> reader.'}</p>`;
    const view = box3d.querySelector('.ck-3d-view');
    try {
      const v = await OBC3D.show(view, { kind: model.buf ? 'vim' : 'ifc', data: model.buf || model.text, parts: parsed.parts, results: report.results, base: { vim: href('vim-web'), ifc: href('ifc-view'), wasm: new URL('assets/vendor/', location.href).href } });
      if (run !== v3dRun) { v.dispose(); return; }
      v3d = v;
      view.querySelector('.ck-3d-wait')?.remove();
      for (const k of ['fail', 'pass', 'unclear']) box3d.querySelector(`[data-n="${k}"]`).textContent = v.counts[k];
      box3d.querySelectorAll('.b3').forEach(b => b.addEventListener('click', () => {
        box3d.querySelectorAll('.b3').forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', x === b); });
        v.filter(b.dataset.m);
      }));
    } catch (e) {
      if (run === v3dRun) view.innerHTML = `<p class="fine">The 3D view could not open: ${esc(e.message || String(e))}. The results below don't depend on it.</p>`;
    }
  }

  function provision(r) { const s = r.source || {}; return (s.division === 'A' ? 'Division A, ' : '') + (s.sentences || []).map(x => s.article + x).join(', ') || s.article; }
  function row(r) {
    const [t, c] = STATUS[r.status];
    const fails = (r.checks || []).filter(x => !x.ok), oks = (r.checks || []).filter(x => x.ok);
    let what = '';
    if (r.status === 'fail') what = fails.map(says).join('. ');
    else if (r.status === 'pass') what = oks.map(says).join('. ') || 'Applies, nothing more to check';
    else if (r.status === 'missing-info') what = `Not in the model: ${r.missing.map(m => `${label(m)} (add <code>OpenBuildingCode.${esc(m)}</code>)`).join(', ')}`;
    else what = (r.not_automated || []).join(' ') + (oks.length ? ` The numbers pass: ${oks.map(says).join('. ')}.` : '');
    return `<li class="ck-row ${c}"><span class="ck-chip ${c}">${t}</span><span class="ck-rule"><a href="code.html#r-${esc(r.rule)}">${esc(r.title)}</a> <span class="ck-art">${esc(r.source.provision)}</span>${r.source.amended_here ? ' <span class="ck-amend">changed here</span>' : ''}<br><span class="ck-what">${r.status === 'missing-info' ? what : esc(what)}</span></span></li>`;
  }

  // Floor plans of every storey, side by side, at one scale. Rooms in thin line, stairs and guards coloured by result,
  // smoke alarms as the drafting symbol (a circle marked S), and a dashed red circle where an alarm is required but missing.
  function plans(parsed, res, elStatus) {
    const P = parsed.plan.filter(p => p.rooms.length || p.items.length);
    if (!P.length) return '';
    const pts = P.flatMap(p => [...p.rooms.flatMap(r => r.pts), ...p.items.flatMap(i => i.pts), ...p.alarms.map(a => a.pt)]);
    const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    const W = 300, k = W / Math.max(1, x1 - x0), H = (y1 - y0) * k;
    const X = x => (x - x0) * k + 20, Y = y => (y1 - y) * k + 30;
    const poly = (p, cls, extra = '') => `<polygon class="${cls}" points="${p.map(q => X(q[0]).toFixed(1) + ',' + Y(q[1]).toFixed(1)).join(' ')}" ${extra}/>`;
    const cen = p => [p.reduce((s, q) => s + q[0], 0) / p.length, p.reduce((s, q) => s + q[1], 0) / p.length];
    const bedFail = new Set(res.filter(r => r.rule === 'smoke-alarms-bedrooms' && r.status === 'fail').map(r => r.element));
    const storeyFail = new Map(res.filter(r => (r.rule === 'smoke-alarms-placement' || r.rule === 'smoke-alarms-hallway') && r.status === 'fail').map(r => [r.element + '|' + r.rule, true]));
    const svgs = P.map(p => {
      let s = '';
      for (const r of p.rooms) {
        const st = r.bedroom ? elStatus(r.id) : 'na';
        s += poly(r.pts, 'pl-room' + (r.bedroom ? ' bed ' + st : ''), r.bedroom ? `data-go="${esc(r.id)}"` : '');
      }
      for (const i of p.items) {
        const st = elStatus(i.id);
        if (i.kind === 'stair') {
          const xsI = i.pts.map(q => X(q[0])), ysI = i.pts.map(q => Y(q[1]));
          const ax = Math.min(...xsI), bx = Math.max(...xsI), ay = Math.min(...ysI), by = Math.max(...ysI);
          const horiz = bx - ax >= by - ay; let tr = '';
          const nT = Math.max(3, Math.round((horiz ? bx - ax : by - ay) / 6));
          for (let j = 1; j < nT; j++) tr += horiz ? `<line x1="${(ax + (bx - ax) * j / nT).toFixed(1)}" y1="${ay}" x2="${(ax + (bx - ax) * j / nT).toFixed(1)}" y2="${by}"/>` : `<line x1="${ax}" y1="${(ay + (by - ay) * j / nT).toFixed(1)}" x2="${bx}" y2="${(ay + (by - ay) * j / nT).toFixed(1)}"/>`;
          s += `<g class="pl-stair ${st}" data-go="${esc(i.id)}"><title>${esc(i.label)}</title>${poly(i.pts, 'pl-st')}<g class="pl-tr">${tr}</g>${horiz ? `<path class="pl-up" d="M${ax + 4} ${(ay + by) / 2}H${bx - 6}m-4 -3l4 3l-4 3"/>` : `<path class="pl-up" d="M${(ax + bx) / 2} ${by - 4}V${ay + 6}m-3 4l3 -4l3 4"/>`}</g>`;
        } else s += `<g class="pl-guard ${st}" data-go="${esc(i.id)}"><title>${esc(i.label)}</title>${poly(i.pts, 'pl-gd')}</g>`;
      }
      for (const r of p.rooms) {
        const [cx, cy] = cen(r.pts); const w = Math.max(...r.pts.map(q => X(q[0]))) - Math.min(...r.pts.map(q => X(q[0])));
        if (w > 34) s += `<text class="pl-lbl" x="${X(cx).toFixed(1)}" y="${(Y(cy) + 10).toFixed(1)}" text-anchor="middle">${esc(r.label.length > w / 4.6 ? r.label.slice(0, Math.floor(w / 4.6) - 1) + '…' : r.label)}</text>`;
        if (r.bedroom && bedFail.has(r.id)) s += `<g class="pl-missing"><title>No smoke alarm in ${esc(r.label)}</title><circle cx="${X(cx).toFixed(1)}" cy="${(Y(cy) - 6).toFixed(1)}" r="6"/><text x="${X(cx).toFixed(1)}" y="${(Y(cy) - 3).toFixed(1)}" text-anchor="middle">!</text></g>`;
      }
      for (const a of p.alarms) s += `<g class="pl-alarm"><title>${esc(a.name || 'Smoke alarm')}</title><circle cx="${X(a.pt[0]).toFixed(1)}" cy="${Y(a.pt[1]).toFixed(1)}" r="5"/><text x="${X(a.pt[0]).toFixed(1)}" y="${(Y(a.pt[1]) + 2.6).toFixed(1)}" text-anchor="middle">S</text></g>`;
      const noAlarm = storeyFail.has(p.guid + '|smoke-alarms-placement');
      const noHall = storeyFail.has(p.guid + '|smoke-alarms-hallway');
      const lvl = p.elev === 0 ? '±0' : (p.elev > 0 ? '+' : '−') + Math.abs(p.elev).toLocaleString('en-CA');
      // level marker: datum line and triangle at the left, title and elevation under the plan
      s += `<text class="pl-title" x="${20 + W / 2}" y="${H + 52}" text-anchor="middle">${esc(p.name.toUpperCase())} PLAN</text>`;
      s += `<text class="pl-sub" x="${20 + W / 2}" y="${H + 66}" text-anchor="middle">level ${lvl} mm${noAlarm ? ' · no smoke alarm on this storey' : noHall ? ' · no alarm outside the bedrooms' : ''}</text>`;
      return `<figure class="pl ${noAlarm || noHall ? 'no' : ''}" data-go="${esc(p.guid)}"><svg viewBox="0 0 ${W + 40} ${H + 76}" role="img" aria-label="${esc(p.name)} plan">${s}</svg></figure>`;
    });
    // scale bar: 0 to 2 m
    const bar = 2000 * k;
    return `<div class="box ck-plans"><p class="lbl">Floor plans read from the model</p><div class="pl-row">${svgs.join('')}</div>
      <p class="fine pl-key"><svg viewBox="0 0 ${bar + 40} 22" width="${bar + 40}" height="22" aria-hidden="true"><path class="pl-scale" d="M4 14h${bar}M4 9v10M${4 + bar / 2} 11v6M${4 + bar} 9v10"/><text class="pl-sub" x="${bar + 10}" y="18">2 m</text></svg>
      <span><i class="k ok"></i>passes</span> <span><i class="k no"></i>fails</span> <span><i class="k miss"></i>missing facts</span> <span><b class="ks">S</b> smoke alarm</span> <span><b class="ks km">!</b> alarm required, none found</span> <span>Click a stair, guard or bedroom for its checks.</span></p></div>`;
  }

  if (new URLSearchParams(location.search).get('sample')) document.querySelector(`[data-sample$="${new URLSearchParams(location.search).get('sample') === 'mistakes' ? 'mistakes.ifc' : 'sample-house.ifc'}"]`)?.click();
})();
