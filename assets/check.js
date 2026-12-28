/* Check a house in a second (check.html).
   Reads an IFC model in the browser (assets/ifc.js), checks it with the open engine (assets/engine.js) against the
   Clear Code rules (data/code/nbc2020-part9.json) as they read at the chosen place: api/v1/applies/{place}.json names the
   layers in force, data/code/overlays/{PLACE}.json holds a province's, territory's or city's own values, and
   api/v1/local/{place}.json holds a town's construction by-law. Then it shows the result, a floor plan of every storey
   and the full report. */
(async function () {
  const $ = s => document.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const get = u => fetch(u).then(r => r.ok ? r.json() : null).catch(() => null);
  const [doc, factsDoc, dir, muni] = await Promise.all([get('data/code/nbc2020-part9.json'), get('data/code/facts.json'), get('data/codes-directory.json'), get('data/municipalities.json')]);
  const FACTS = factsDoc.facts;
  let ruleById = Object.fromEntries(doc.rules.map(r => [r.id, r])); // rebuilt on every run from the rules as they read at the place
  // the rules this demo runs: those that say which part of a design they apply to
  const subset = { ...doc, edition: doc.edition + ': rules that name the part of the design they apply to', rules: doc.rules.filter(r => Array.isArray(r.applies_to)) };

  // how far each layer goes today (api/v1/applies/layers.json), said once under the page title
  get('api/v1/applies/layers.json').then(l => {
    const el = $('#ck-cover'); if (!l || !el) return;
    const list = a => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1];
    // a place counts as read only when every changed Article that carries a check has been read
    const all = l.own_values || [], lb = l.local_bylaws || {}, part = all.filter(o => !o.read).map(o => o.name);
    el.textContent = [part.length ? `Provincial and territorial values are read from the official text everywhere except ${list(part)}, where we know which Articles changed but have not read all of them. Those results are marked.` : 'Provincial and territorial values are read from the official text for every province and territory.',
      lb.towns ? `Local by-laws: ${lb.towns} towns in ${list(Object.keys(lb.by_province || {}).map(c => provName[c] || c))}.` : ''].filter(Boolean).join(' ');
  });

  // ---------- place picker ----------
  const provs = (dir?.places || []).filter(p => p.kind === 'province' || p.kind === 'territory');
  const provName = Object.fromEntries(provs.map(p => [p.code, p.name]));
  const towns = (muni?.places || []).filter(t => t.id);
  $('#place').innerHTML = `<option value="">Not picked: national code</option><optgroup label="Provinces and territories">${provs.map(p => `<option value="${p.code}">${esc(p.name)}</option>`).join('')}</optgroup>`;
  $('#towns').innerHTML = towns.map(t => `<option value="${esc(t.name)}, ${esc(provName[t.prov] || t.prov)}"></option>`).join('');
  // '' = not picked yet: the national code. pickedPlace: the visitor chose it, so a model does not change it.
  let placeId = new URLSearchParams(location.search).get('place') || '', pickedPlace = !!placeId;
  const townByLabel = Object.fromEntries(towns.map(t => [`${t.name}, ${provName[t.prov] || t.prov}`.toLowerCase(), t]));
  function showPlace() {
    const t = towns.find(x => x.id === placeId);
    $('#place').value = t ? t.prov : placeId;
    $('#town').value = t ? `${t.name}, ${provName[t.prov] || t.prov}` : '';
  }
  showPlace();
  $('#place').addEventListener('change', e => { placeId = e.target.value; pickedPlace = !!placeId; $('#town').value = ''; run(); });
  $('#town').addEventListener('change', e => { const t = townByLabel[e.target.value.trim().toLowerCase()]; if (t) { placeId = t.id; pickedPlace = true; $('#place').value = t.prov; run(); } });

  // ---------- site address: zoning at the site (assets/zoning.js) ----------
  let site = null; // { hit, town, z }
  if (window.BCZoning && $('#addr')) BCZoning.attach($('#addr'), async hit => {
    const m = BCZoning.matchTown(hit, towns);
    if (!m) { $('#site').innerHTML = '<p class="fine">We could not place that address in a Canadian city or town.</p>'; return; }
    placeId = m.town.id; pickedPlace = true; showPlace();
    $('#site').innerHTML = `<p class="fine">Asking ${esc(m.town.name)}'s zoning map and finding the nearest fire station…</p>`;
    const [z, f] = await Promise.all([BCZoning.lookup(m.town.id, hit.lat, hit.lon), BCZoning.fire(hit.lat, hit.lon)]);
    site = { hit, m, z, f };
    $('#site').innerHTML = BCZoning.card(z, { address: hit.label, town: m.town, how: m.how, km: m.km }) + BCZoning.fireCard(f, { address: hit.label });
    run();
  });
  // a zone typed on the zoning card (cities with no open zoning data, such as Montréal)
  document.addEventListener('bczoning', e => { if (site) { site.z = e.detail; run(); } });
  // the zoning facts a model can be compared with today
  function siteChecks(parsed) {
    if (!site) return '';
    const f = site.z.status === 'found' ? site.z.facts : {}, home = (parsed.elements || []).find(e => e.kind === 'home') || {}, hf = home.facts || {};
    const rows = [], fs = site.f;
    if (fs && fs.status === 'found' && fs.nearest.minutes != null) {
      const spr = hf.sprinklered === true, slow = fs.verdict === 'slow' || fs.verdict === 'likely-slow' || fs.verdict === 'unsure';
      rows.push([spr || !slow ? 'ok' : 'miss', `Fire department: nearest station ${esc(fs.nearest.name)}, ${fs.nearest.minutes} min drive. ${spr ? 'The model is sprinklered, so the full limiting distance counts.' : fs.verdict === 'unsure' ? 'Not sure whether the department arrives within 10 minutes: the live station map did not answer and our backup list misses stations.' : slow ? 'Probably over 10 minutes from the call, so count half the distance to the property line when sizing windows and walls facing it (9.10.15.3), or sprinkler the house.' : 'Probably within 10 minutes, so the full distance to the property line counts.'}${fs.stations_from === 'overture' && fs.verdict !== 'unsure' ? ' The live station map did not answer, so this comes from our backup list of stations.' : ''}`]);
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
    if (!id) return null;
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
    // the layers under the national text: overlays (an edition, a province or territory, a city with its own code) and a town's by-law
    const own = u => String(u || '').replace(/^https?:\/\/openbuildingcode\.ca\//, '');
    const [overlays, local] = await Promise.all([
      Promise.all(((rs && rs.overlays) || []).map(o => get(own(o.url)))).then(l => l.filter(o => o && o.place)),
      a.local ? get(own(a.local.url)) : null
    ]);
    return { a, rs, changed: changed || [], overlays, local: local && local.ruleset ? local : null };
  }
  const applyCache = {};
  const appliesOnce = id => applyCache[id] || (applyCache[id] = applies(id));

  // ---------- model input ----------
  let model = null; // { text, name } for IFC, { buf, name } for VIM; credit = where a catalogue model came from
  let overrides = {};
  let fills = {}; // facts the person filled in for every part that lacked them
  const Q = new URLSearchParams(location.search);
  const isVim = name => /\.vim$/i.test(name);
  let vimLib = null; // the VIM reader library is only fetched when a .vim file arrives
  const needVim = () => vimLib || (vimLib = new Promise((ok, no) => {
    const s = document.createElement('script'); s.src = document.getElementById('vim-lib').getAttribute('href');
    s.onload = ok; s.onerror = () => { vimLib = null; no(new Error('Could not load the VIM reader.')); }; document.head.appendChild(s);
  }));
  async function load(data, name, opt) {
    const o = opt || {};
    model = isVim(name) ? { buf: data, name } : { text: data, name };
    model.title = o.title; model.credit = o.credit;
    overrides = { ...(o.overrides || {}) }; fills = {};
    if (!pickedPlace) { placeId = o.place || ''; showPlace(); }
    await run();
    (o.to3d ? box3d : $('#out')).scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  const problem = (title, text) => { $('#out').innerHTML = `<div class="box key"><p class="lbl">${esc(title)}</p><p>${esc(text)}</p></div>`; };
  const busy = t => { $('#out').innerHTML = `<p class="ck-busy" role="status"><span class="ck-spin" aria-hidden="true"></span>${esc(t)}</p>`; };
  document.querySelectorAll('[data-sample]').forEach(b => b.addEventListener('click', async () => {
    b.disabled = true;
    const r = await fetch(b.dataset.sample); const t = await r.text();
    b.disabled = false;
    history.replaceState(null, '', '?sample=' + (/mistakes/.test(b.dataset.sample) ? 'mistakes' : 'house'));
    load(t, b.dataset.sample.split('/').pop());
  }));

  // ---------- a tested building from the 3D examples page (models.html) ----------
  async function loadGallery(id) {
    const g = await get('data/examples/gallery.json');
    const it = g && g.items.find(x => x.id === id && x.url);
    if (!it) return problem('Model not found', `There is no example named ${id}. See the 3D examples page.`);
    busy(`Loading ${it.title}…`);
    try {
      const r = await fetch(it.url); if (!r.ok) throw new Error('HTTP ' + r.status);
      const name = decodeURIComponent(it.url.split('/').pop());
      await load(it.kind === 'vim' ? await r.arrayBuffer() : await r.text(), name, { overrides: it.overrides, to3d: location.hash === '#3d', title: it.title, credit: `${esc(it.by)}${it.home ? ` (<a href="${esc(it.home)}">source</a>)` : ''}. Licence: ${it.licence.url ? `<a href="${esc(it.licence.url)}">${esc(it.licence.name)}</a>` : esc(it.licence.name)}.` });
    } catch (e) { problem(`Could not load ${it.title}`, e.message); }
  }

  // ---------- a design from the federal Housing Design Catalogue, fetched from CMHC's own server ----------
  const TERMS_KEY = 'obc-cmhc-terms';
  const cat = await get('data/examples/cmhc-catalogue.json');
  const catOk = $('#cat-ok'), catGo = $('#cat-go'), catRegion = $('#cat-region'), catDesign = $('#cat-design'), catSay = $('#cat-say');
  const accepted = () => { try { return localStorage.getItem(TERMS_KEY) === 'yes'; } catch (e) { return false; } };
  if (cat && catGo) {
    const regions = [...new Map(cat.items.map(i => [i.region, i.region_name])).entries()];
    catRegion.innerHTML = regions.map(([k, n]) => `<option value="${esc(k)}">${esc(n)}</option>`).join('');
    const fillDesigns = () => {
      catDesign.innerHTML = cat.items.filter(i => i.region === catRegion.value).flatMap(i => i.ifc.map((f, n) => `<option value="${esc(i.id)}|${n}">${esc(i.title)}${i.ifc.length > 1 ? ` (${esc(f.name.replace(/\.ifc$/i, '').replace(/^.*?(option[ _]?\d+)$/i, '$1').replace(/_/g, ' ').toLowerCase())})` : ''} · ${f.mb} MB</option>`)).join('');
    };
    catRegion.addEventListener('change', fillDesigns); fillDesigns();
    catOk.checked = accepted();
    catOk.addEventListener('change', () => { try { catOk.checked ? localStorage.setItem(TERMS_KEY, 'yes') : localStorage.removeItem(TERMS_KEY); } catch (e) { /* private mode: the tick lasts for this visit */ } catSay.textContent = ''; });
    catGo.addEventListener('click', () => { const [id, n] = catDesign.value.split('|'); loadCmhc(id, Number(n)); });
  }
  async function loadCmhc(id, n) {
    const it = cat && cat.items.find(x => x.id === id);
    if (!it) return problem('Design not found', `The catalogue has no design named ${id}.`);
    const f = it.ifc[n] || it.ifc[0];
    catRegion.value = it.region; catRegion.dispatchEvent(new Event('change')); catDesign.value = `${it.id}|${it.ifc.indexOf(f)}`;
    if (!catOk.checked) {
      catSay.textContent = 'Tick the box to accept CMHC\'s terms first, then press the button.'; catSay.className = 'ck-cat-say no';
      $('#cat').scrollIntoView({ behavior: 'smooth', block: 'center' }); catOk.focus(); return;
    }
    catGo.disabled = true; catSay.className = 'ck-cat-say';
    try {
      const got = await OBCCmhc.load(it.package, { file: f.name, progress: t => { catSay.textContent = t; busy(t); } });
      catSay.textContent = `Loaded ${got.name} from CMHC (${(got.bytes / 1048576).toFixed(1)} MB fetched).`;
      history.replaceState(null, '', `?cmhc=${encodeURIComponent(it.id)}${it.ifc.length > 1 ? '&file=' + it.ifc.indexOf(f) : ''}`);
      await load(got.text, got.name, { place: it.place, title: `${it.title}, ${it.region_name}`, credit: `Source: Canada Mortgage and Housing Corporation (CMHC), <a href="${esc(it.page)}">Housing Design Catalogue: ${esc(it.title)}, ${esc(it.region_name)}</a>, 2025. Fetched from CMHC's server by your browser just now and not stored on this site. CMHC has not reviewed or endorsed these results. Under CMHC's terms a catalogue design cannot be used for a permit until qualified local professionals have completed it.` });
    } catch (e) {
      catSay.textContent = ''; $('#out').innerHTML = `<div class="box key"><p class="lbl">Could not load the design from CMHC</p><p>${esc(e.message)} You can still <a href="${esc(it.page)}">download its technical package</a>, unzip it and drop the .ifc file from its BIM folder above.</p></div>`;
    }
    catGo.disabled = false;
  }

  const file = $('#file'), drop = $('#drop');
  const readFile = f => {
    if (!f) return;
    if (/\.zip$/i.test(f.name)) { // a catalogue package dropped whole: take the model out of it
      const fr = new FileReader(); fr.onload = async () => { try { const got = await OBCCmhc.fromBuffer(fr.result); history.replaceState(null, '', location.pathname); load(got.text, got.name); } catch (e) { problem('Could not read the zip file', e.message); } };
      return fr.readAsArrayBuffer(f);
    }
    if (!/\.(ifc|vim)$/i.test(f.name)) return problem('Not a model file', `${f.name} is not an .ifc or .vim file. Export one from your design program first (in Revit: File, Export, IFC).`);
    const fr = new FileReader(); fr.onload = () => { history.replaceState(null, '', location.pathname); load(fr.result, f.name); };
    isVim(f.name) ? fr.readAsArrayBuffer(f) : fr.readAsText(f);
  };
  file.addEventListener('change', () => readFile(file.files[0]));
  drop.addEventListener('click', e => { if (e.target.tagName !== 'A') file.click(); });
  drop.addEventListener('dragover', e => { e.preventDefault(); drop.classList.add('over'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('over'));
  drop.addEventListener('drop', e => { e.preventDefault(); drop.classList.remove('over'); readFile(e.dataTransfer.files[0]); });

  // a model's own name, unless it is a template placeholder; else the file name without version suffixes
  const modelName = (b, file) => b && !/^(project|building|bâtiment|default|untitled|sans titre|unnamed)?\s*(name|number|#|nom)?\s*$/i.test(b.trim()) ? b : file.replace(/\.(ifc|vim)$/i, '').replace(/\.r20\d\d.*$/i, '').replace(/[_]+/g, ' ');

  // ---------- formatting ----------
  const unitOf = k => (FACTS[k] || {}).type;
  const num = (v, d) => Number(v).toLocaleString('en-CA', { maximumFractionDigits: d === undefined ? 2 : d });
  function fmt(k, v) {
    if (v === true) return 'yes'; if (v === false) return 'no'; if (v === null || v === undefined) return 'not given';
    const t = unitOf(k);
    if (t === 'mm') return `${num(v, v < 50 ? 1 : 0)} mm`;
    if (t === 'm2') return `${num(v)} m²`;
    if (t === 'minutes') return `${num(v, 0)} min`;
    if (k === 'stair_class') return { private: 'private (serves one home)', public: 'shared by several homes', service: 'service' }[v] || v;
    if (k === 'group') return { C: 'residential (Group C)' }[v] || 'Group ' + v;
    if (k === 'door_role') return { room: 'room door', outside: 'door to the outside', bathroom: 'bathroom door', garage: 'door to the garage', closet: 'closet door' }[v] || v;
    if (/_slope$/.test(k) && v > 0 && v < 1) return `1 in ${num(1 / v, 1)}`;
    if (unitOf(k) === 'enum') return String(v).replace(/-/g, ' ');
    return typeof v === 'number' ? num(v) : String(v);
  }
  const label = k => (FACTS[k] || {}).label || k.replace(/_/g, ' ');
  function says(c) {
    if (c.test === 'condition') return `${String(c.required || label(c.fact)).replace(/^./, x => x.toUpperCase())} (${Object.entries(c.actual || {}).map(([k, v]) => `${label(k).replace(/^./, x => x.toLowerCase())}: ${fmt(k, v)}`).join('; ')})`;
    if (c.test === 'equals') return `${label(c.fact)}: ${fmt(c.fact, c.actual)}${c.ok ? '' : `, must be ${fmt(c.fact, c.required)}`}`;
    if (c.test === 'present') return `${label(c.fact)}: ${c.actual ? 'present' : 'none'}${c.ok ? '' : `, ${c.required ? 'required' : 'not allowed'}`}`;
    const req = fmt(c.fact, c.required);
    return `${label(c.fact)}: ${fmt(c.fact, c.actual)}; ${c.test === 'min' ? 'at least' : 'at most'} ${req}${c.required_from ? ` (${label(c.required_from.fact)}${c.required_from.plus ? ' + ' + c.required_from.plus + ' mm' : ''})` : ''}`;
  }
  // a failed check in two halves: what the rule asks for, and what the model has
  function asks(c) {
    const low = label(c.fact).replace(/^[A-Z](?![A-Z])/, x => x.toLowerCase());
    if (c.test === 'condition') return { need: 'Required: ' + (c.required || low), found: Object.entries(c.actual || {}).map(([k, v]) => `${label(k).replace(/^[A-Z](?![A-Z])/, x => x.toLowerCase())}: ${fmt(k, v)}`).join(', ') };
    if (c.test === 'min' || c.test === 'max') {
      const lim = c.test === 'min' ? 'at least' : 'at most';
      return unitOf(c.fact) === 'count' ? { need: `Required: ${lim} ${fmt(c.fact, c.required)} (${low})`, found: fmt(c.fact, c.actual) } : { need: `${label(c.fact)} must be ${lim} ${fmt(c.fact, c.required)}`, found: fmt(c.fact, c.actual) };
    }
    if (typeof c.required === 'boolean') return { need: `${c.required || c.test === 'present' ? 'Required' : 'Not allowed'}: ${low}`, found: '' };
    return { need: `${label(c.fact)} must be ${fmt(c.fact, c.required)}`, found: fmt(c.fact, c.actual) };
  }
  const STATUS = { pass: ['Pass', 'ok'], fail: ['Fail', 'no'], 'missing-info': ['Not in the model', 'miss'], 'not-automated': ['Unclear rule', 'person'] };
  const FROM = { ifc: 'read from the model', obc: 'read from the model', derived: 'worked out', assumed: 'assumed', user: 'you set this' };
  const chip = p => p ? `<span class="ck-from ${p.from === 'obc' ? 'ifc' : p.from}">${FROM[p.from]}</span>` : '';
  const prov = (code) => provName[code] || code;
  // ---------- layers: who set the value a result was tested at ----------
  let layerInfo = { names: {}, urls: {}, bylaw: null, nat: new Set() }; // filled on every run
  const layerName = l => l.level === 'local' ? `${layerInfo.town || 'Local'} by-law` : layerInfo.names[l.place] || prov(l.place);
  function layerTag(r) {
    const l = r.layer;
    if (!l) return r.source.amended_here ? ' <span class="ck-amend">changed here</span>' : '';
    if (l.level === 'local') return ` <span class="ck-lt local">${esc(layerName(l))}</span>`;
    if (l.how === 'same') return ` <span class="ck-lt same"${l.why ? ` title="${esc(l.why)}"` : ''}>same in ${esc(layerName(l))}</span>`;
    return ` <span class="ck-lt own"${l.why ? ` title="${esc(l.why)}"` : ''}>${esc(layerName(l))} value</span>`;
  }
  // the sentence under a result that says what the place changed, or how far to trust a local rule
  function layerWhy(r) {
    const l = r.layer; if (!l) return '';
    const by = layerInfo.bylaw;
    if (l.level === 'local') return `<br><span class="ck-why">${r.advisory ? 'From a summary of the by-law that no person has confirmed yet. ' : ''}${by && by.url ? `<a href="${esc(by.url)}" rel="noopener">Open the by-law</a>${r.source.provision ? `, ${esc(r.source.provision)}` : ''}.` : ''}</span>`;
    return l.why && l.how !== 'same' ? `<br><span class="ck-why">${esc(l.why)}</span>` : '';
  }
  // a rule's title, linked to its plain text: the Clear Code page for national rules, the source for rules only a place has
  function ruleLink(r) {
    const l = r.layer;
    if (l && l.level === 'local') return layerInfo.bylaw && layerInfo.bylaw.url ? `<a href="${esc(layerInfo.bylaw.url)}" rel="noopener">${esc(r.title)}</a>` : esc(r.title);
    if (!layerInfo.nat.has(r.rule)) return l && layerInfo.urls[l.place] ? `<a href="${esc(layerInfo.urls[l.place])}" rel="noopener">${esc(r.title)}</a>` : esc(r.title);
    return `<a href="code.html#r-${esc(r.rule)}">${esc(r.title)}</a>`;
  }
  const plural = (n, one, many) => `${n} ${n === 1 ? one : (many || one + 's')}`;
  const KINDS = [['home', 'The whole building', 'building'], ['storey', 'Floors', 'floor'], ['room', 'Rooms', 'room'], ['bedroom', 'Bedrooms', 'bedroom'], ['hallway', 'Hallways and corridors', 'hallway'], ['door', 'Doors', 'door'], ['separation', 'Walls and floors between homes', 'part'], ['stair', 'Stairs', 'stair'], ['landing', 'Landings', 'landing'], ['ramp', 'Ramps', 'ramp'], ['guard', 'Guards', 'guard'], ['garage', 'Garages', 'garage'], ['wall-type', 'Wall make-up', 'wall type'], ['floor-type', 'Floor make-up', 'floor type'], ['roof-type', 'Roof make-up', 'roof type'], ['foundation-wall', 'Foundation walls', 'foundation wall'], ['footing', 'Footings', 'footing'], ['slab', 'Slabs on the ground', 'slab'], ['column', 'Columns', 'column']];

  // ---------- run ----------
  let last = null;
  async function run() {
    if (!model) return;
    const out = $('#out');
    let parsed;
    const t0 = performance.now();
    try {
      if (model.buf) { busy('Reading the VIM file…'); await needVim(); parsed = await OBCVim.read(model.buf, model.name, { overrides }); }
      else parsed = OBCIfc.read(model.text, model.name, { overrides });
    }
    catch (e) { return problem('Could not read the file', /Bfast|Cannot read|undefined/.test(e.message) ? 'This is not a VIM file, or it is damaged. Export the model again.' : e.message); }
    // a file with no building in it must not come back as "no failures found"
    { const c = parsed.counts || {}; if (!(c.spaces || c.doors || c.stairs || c.railings || c.windows || c.alarms)) return problem('Nothing to check', 'This file holds no rooms, doors, stairs, railings, windows or smoke alarms, so there is nothing to test. Export the whole building, with its rooms.'); }
    // a model that names its town (OpenBEP project parameters) sets the place, once
    if (!model.placed) {
      model.placed = true;
      const pr = parsed.project || {};
      // a project started on project.html: its place and what the person declared there, unless the model says otherwise
      let pj = null; try { pj = JSON.parse(localStorage.getItem('obc-project') || 'null'); } catch (e) { pj = null; }
      if (pj && pj.site && pj.site.address && !Q.get('place') && !Q.get('cmhc') && !Q.get('model') && !Q.get('sample') && !pr.municipality) {
        const val = n => (pj.params || []).find(x => x.name === n);
        if (pj.site.place) { placeId = pj.site.place; showPlace(); }
        let again = false;
        for (const [n, k] of [['OB_Building_DwellingUnits', 'dwelling_units'], ['OB_Building_SecondarySuite', 'secondary_suite'], ['OB_Code_Sprinklered', 'sprinklered']]) if (val(n) && overrides[k] === undefined && !(parsed.provenance[(parsed.elements[0] || {}).id] || {})[k]?.from?.match(/^(ifc|obc)$/)) { overrides[k] = val(n).value; again = true; }
        model.project = pj;
        if (again) { model.placed = true; return run(); }
      }
      if (pr.municipality || pr.province) {
        const pc = pr.province && (Object.keys(provName).find(c => c.toLowerCase() === pr.province.trim().toLowerCase().replace(/^ca-/, '') || provName[c].toLowerCase() === pr.province.trim().toLowerCase()));
        const t = pr.municipality && towns.find(x => x.name.toLowerCase() === pr.municipality.trim().toLowerCase() && (!pc || x.prov === pc));
        if (t || pc) { placeId = t ? t.id : pc; showPlace(); model.placedBy = true; }
      }
    }
    const t1 = performance.now();
    const ap = await appliesOnce(placeId);
    // the national rules as they read here, then the town's own rules as a second rule set
    const here = OBCEngine.localize(subset, ap ? ap.overlays : []);
    const localRs = ap && ap.local && (ap.local.ruleset.rules || []).length ? ap.local.ruleset : null;
    ruleById = Object.fromEntries([...here.doc.rules, ...(localRs ? localRs.rules : [])].map(r => [r.id, r]));
    layerInfo = { names: Object.fromEntries((ap ? ap.overlays : []).map(o => [o.place, o.level === 'edition' ? (o.code || o.title) : provName[o.place] || o.name || o.code || o.place])),
      urls: Object.fromEntries((ap ? ap.overlays : []).map(o => [o.place, o.source_url])), bylaw: ap && ap.local ? ap.local.bylaw : null,
      town: ap && ap.a.place.kind === 'municipality' ? ap.a.place.name : '', nat: new Set(subset.rules.map(r => r.id)) };
    const placeName = ap ? ap.a.place.name + (ap.a.place.kind === 'municipality' ? ', ' + prov(ap.a.place.province) : '') : placeId || 'Canada, national code';
    const t2 = performance.now();
    const check = () => OBCEngine.check({
      place: { id: placeId || 'CA', name: placeName, ruleset_stack: ap ? ap.a.ruleset_stack : 'NBC2020', ...(ap ? { applies_url: `https://openbuildingcode.ca/api/v1/applies/${placeId}.json`, as_of: ap.a.as_of } : {}) },
      rulesets: [{ id: 'clear-code/nbc2020-part9', title: 'Clear Code: Part 9 houses and small buildings (pilot), rules with a named part of the design', code: 'NBC 2020', based_on: 'National Building Code of Canada 2020, Part 9 (pilot)', url: 'https://openbuildingcode.ca/data/code/nbc2020-part9.json', valid_here: ap && ap.rs ? ap.rs.valid_here : 'unknown', amended_articles: ap ? ap.changed : [], doc: here.doc,
        ...(ap && ap.overlays.length ? { overlays: ap.overlays.map(o => ({ place: o.place, level: o.level || 'provincial', code: o.code || o.place, url: `https://openbuildingcode.ca/data/code/overlays/${o.place}.json` })) } : {}) },
      ...(localRs ? [{ id: localRs.id, title: localRs.title, code: localRs.code, level: 'local', based_on: (ap.local.bylaw || {}).title || localRs.title, url: `https://openbuildingcode.ca/api/v1/local/${placeId}.json`, valid_here: 'yes', version: (ap.local.bylaw || {}).adopted || 'as read', doc: { rules: localRs.rules } }] : [])],
      elements: parsed.elements
    });
    let report = await check();
    // facts the person filled in once, for every part that lacks them
    const byId = Object.fromEntries(parsed.elements.map(e => [e.id, e]));
    for (let pass = 0; pass < 4 && Object.keys(fills).length; pass++) {
      let changed = false;
      for (const r of report.results) for (const m of (r.missing || [])) {
        const e = byId[r.element];
        if (e && fills[m] !== undefined && e.facts[m] === undefined) { e.facts[m] = fills[m]; (parsed.provenance[e.id] = parsed.provenance[e.id] || {})[m] = { from: 'user', note: 'You filled this in for every part that lacked it' }; changed = true; }
      }
      if (!changed) break;
      report = await check();
    }
    const t3 = performance.now();
    last = { parsed, report, ap, removed: here.removed, ms: { read: t1 - t0, check: t3 - t2 } };
    render(last);
  }

  // ---------- drawings of what was measured (assets/checkfig.js) ----------
  // one per failed size; for a hallway also when it passes, so the widths can be checked by eye
  function figure(parsed, e, checks, caption) {
    const c = (checks || []).find(x => !x.ok && x.test !== 'condition') || (checks || []).find(x => x.fact === 'hallway_width');
    const d = c && e && OBCFig.draw(parsed, { id: e.id, facts: e.facts }, c, unitOf(c.fact));
    return d ? `<figure class="cf-fig">${d.svg}<figcaption>${caption ? `<b>${caption}</b>` : ''}${d.key.map(([k, t]) => `<span>${k ? `<i class="cf-k ${k}"></i>` : ''}${esc(t)}</span>`).join('')}</figcaption></figure>` : '';
  }

  // ---------- render ----------
  function render({ parsed, report, ap, removed, ms }) {
    const res = report.results.filter(r => r.status !== 'not-applicable');
    // a local rule known only from a summary no person has confirmed: falling short of it is a warning, not a failure
    const softFail = r => r.status === 'fail' && !!r.advisory;
    const soft = res.filter(softFail);
    const softRules = [...new Set(soft.map(r => r.rule))];
    const by = s => res.filter(r => r.status === s && !softFail(r));
    const n = { pass: by('pass').length, fail: by('fail').length, miss: by('missing-info').length, person: by('not-automated').length, soft: soft.length };
    // the three layers of law: national text, the province's or territory's (or a city's) own values, the town's by-law
    const local = ap && ap.local, town = ap && ap.a.place.kind === 'municipality' ? ap.a.place.name : '';
    const provCode = ap ? (ap.a.place.province || ap.a.place.id) : '';
    const L = { nat: 0, own: 0, same: 0, open: 0, local: 0 };
    for (const r of res) {
      if (r.layer && r.layer.level === 'local') L.local++;
      else if (r.layer && r.layer.how === 'same') L.same++;
      else if (r.layer) L.own++;
      else if (r.source.amended_here) L.open++;
      else L.nat++;
    }
    const elOf = Object.fromEntries(report.elements.map(e => [e.id, e]));
    const personRules = [...new Set(by('not-automated').map(r => r.rule))];
    const failRules = [...new Set(by('fail').map(r => r.rule))];
    const amended = res.filter(r => r.source.amended_here);
    const hereName = ap ? prov(provCode) : '';
    const layers = !ap ? '' : `<ul class="ck-lay" aria-label="The three layers of rules checked">
        <li><span class="ck-lv">National</span><span><b>${plural(L.nat, 'check')}</b> at the national value.</span></li>
        <li><span class="ck-lv">${ap.a.layers && ap.a.layers.some(l => l.level === 'territorial') ? 'Territorial' : 'Provincial'}</span><span>${esc(hereName)}: ${
          (ap.rs || {}).valid_here === 'unknown' && !L.own && !L.same ? 'not compared with the national code yet, so every check uses the national value.'
          : !L.own && !L.same && !L.open ? 'no changes to the rules checked here.'
          : [L.own ? `<b>${plural(L.own, 'check uses', 'checks use')}</b> ${ap.overlays.length === 1 && ap.overlays[0].place === provCode ? `${esc(hereName)}'s own values` : `the values in force here (${ap.overlays.map(o => esc(layerInfo.names[o.place])).join(', then ')})`}` : '', L.same ? `${plural(L.same, 'check')} on a changed Article, read and confirmed the same` : '', L.open ? `<b>${plural(L.open, 'check')}</b> on Articles ${esc(hereName)} changes that we have not read yet, tested at the national value and marked <span class="ck-amend">changed here</span>` : ''].filter(Boolean).join('; ') + '.'}${(removed || []).length ? ` Not a rule in ${esc(removed[0].layer.place === provCode ? hereName : layerName(removed[0].layer))}: ${removed.map(x => `${esc(x.title)} (${esc((x.source || {}).article || '')})`).join(', ')}.` : ''}</span></li>
        <li><span class="ck-lv">Local</span><span>${local ? `${esc(town)} by-law: ${L.local ? `<b>${plural(L.local, 'check')}</b>` : 'no rule a model can show'}${(local.paper || []).length ? `, and <a href="#ck-paper">${plural(local.paper.length, 'more rule')} listed below</a> that a model cannot show` : ''}.` : town ? `${esc(town)}: no local construction by-law on file. <a href="bylaws.html">Local by-laws</a>` : `<button class="linklike" id="say-place">Pick a town</button> to add its local rules.`}</span></li>
      </ul>${local && local.code && local.code.v ? `<p class="ck-localcode"><b>Which code ${esc(town)}'s by-law names:</b> ${esc(local.code.v)}${local.code.art ? ` <span class="ck-art">(art. ${esc(local.code.art)})</span>` : ''}${provCode === 'QC' ? ' <span class="fine">In Quebec the provincial code leaves out most small houses, so the town\'s by-law decides which code a house follows.</span>' : ''}</p>` : ''}`;
    const placeShort = report.place.name;
    const D = report.decision.outcome;
    // missing facts, most-wanted first
    const missing = {};
    for (const r of by('missing-info')) for (const m of r.missing) { const x = missing[m] = missing[m] || { checks: 0, els: new Set(), rules: new Set() }; x.checks++; x.els.add(r.element); x.rules.add(r.rule); }
    // smoke alarms left out of the drawing are one question (under About the building), not five
    const noAlarms = parsed.alarms_drawn === false;
    const alarmWait = noAlarms ? by('missing-info').filter(r => r.missing.every(m => /^alarm/.test(m))).length : 0;
    const missKeys = Object.keys(missing).filter(k => !(noAlarms && /^alarm/.test(k))).sort((a, b) => missing[b].checks - missing[a].checks);
    const head = {
      reject: [`${plural(failRules.length, 'rule is', 'rules are')} broken`, 'no'],
      incomplete: [missKeys.length ? `No failures found, but ${plural(missKeys.length + (alarmWait ? 1 : 0), 'fact is', 'facts are')} missing` : 'No failures found, but the smoke alarms are not drawn', 'miss'],
      refer: soft.length ? [`No rule is broken, but ${plural(softRules.length, 'local rule looks', 'local rules look')} unmet`, 'miss'] : [amended.length ? 'Passes every check this checker runs, some at the national value only' : 'Passes every check this checker runs', 'ok'],
      approve: ['Passes every check', 'ok']
    }[D];
    const failParts = new Set(by('fail').map(r => r.element)).size;
    const sub = D === 'refer' && soft.length ? `${plural(soft.length, 'check falls', 'checks fall')} short of a local rule we only know from a summary of ${esc(town || 'the town')}'s by-law that no person has confirmed. Open the by-law before you change the design.${personRules.length ? ` ${plural(personRules.length, 'rule')} can't be decided by a computer.` : ''}`
      : D === 'refer' && !personRules.length && !ap ? 'No rule failed and no fact is missing.'
      : D === 'refer' && !personRules.length ? `No rule failed and no fact is missing. ${amended.length ? `${plural(amended.length, 'result rests', 'results rest')} on Articles ${esc(hereName)} changes that we have not read yet, so read the local text for those.` : (ap.rs || {}).valid_here === 'unknown' ? 'These rules have not yet been compared with the code in force here, so confirm the local changes.' : ''}`
      : D === 'refer'
      ? `${plural(personRules.length, 'rule')} can't be decided by a computer because of how the code words ${personRules.length > 1 ? 'them' : 'it'}${amended.length ? `, and ${plural(amended.length, 'result rests', 'results rest')} on Articles ${esc(hereName)} changes that we have not read yet` : ''}. They are listed at the bottom.`
      : D === 'reject' ? `${failRules.length > 1 ? 'They fail' : 'It fails'} ${plural(n.fail, 'check')} on ${plural(failParts, 'part')} of the building, because one rule can apply to several parts. What to fix is listed below, with what was measured and what the rule asks for.`
      : D === 'incomplete' ? `The model doesn't say, so ${plural(n.miss, 'check')} can't be made. Answer once below and every check that waits on it runs.`
      : 'Every rule that applies was decided by arithmetic.';
    const time = ms.read + ms.check;
    const elStatus = id => { const rs = res.filter(r => r.element === id); return rs.some(r => r.status === 'fail' && !r.advisory) ? 'no' : rs.some(r => r.status === 'missing-info' || softFail(r)) ? 'miss' : rs.length ? 'ok' : 'na'; };
    const home = report.elements.find(e => e.kind === 'home') || report.elements[0];
    const f = home ? home.facts : {};
    const hp = (home && parsed.provenance[home.id]) || {};
    const units = f.dwelling_units || (f.is_house ? (f.secondary_suite ? 2 : 1) : undefined);
    const what = f.is_house ? (f.secondary_suite ? 'A house with a secondary suite' : 'A house') : units ? `A building with ${units} homes` : 'A building with several homes';
    const name = model.title || modelName(parsed.building.name, model.name);
    const go = (id, t) => `<button class="linklike" data-go="${esc(id)}">${esc(t)}</button>`;

    let h = `<section class="ck-result">
      <div class="box ck-verdict ${head[1]}">
        <p class="lbl">${esc(name)}${ap ? ` in ${esc(placeShort)}` : ', against the national code'} <span class="tag">demonstration, not a permit</span></p>
        <h2>${esc(head[0])}</h2>
        <p>${sub}</p>
        ${ap ? layers : '<p>No place picked yet, so only the national layer is checked. <button class="linklike" id="say-place">Say where it is built</button> to add the province\'s or territory\'s own values and the town\'s by-law.</p>'}
        <div class="ck-tiles">
          <div class="ck-tile ok"><b>${n.pass}</b>checks passed</div>
          <div class="ck-tile no"><b>${n.fail}</b>${n.fail === 1 ? 'check' : 'checks'} failed</div>
          ${n.soft ? `<div class="ck-tile miss"><b>${n.soft}</b>short of a local rule known only from a summary</div>` : ''}
          ${n.miss ? `<div class="ck-tile miss"><b>${n.miss}</b>can't be made: ${plural(missKeys.length + (alarmWait ? 1 : 0), 'fact is', 'facts are')} missing from the model</div>` : ''}
          ${n.person ? `<div class="ck-tile person"><b>${n.person}</b>need a person: ${plural(personRules.length, 'rule is', 'rules are')} unclear</div>` : ''}
        </div>
        <p class="fine">${esc(what)}, ${f.storeys ? plural(f.storeys, 'storey') : 'storeys not known'}${parsed.counts.spaces ? ', ' + plural(parsed.counts.spaces, 'room') : ''}. Read the model and made ${plural(res.length, 'check')} on ${plural(report.elements.length, 'part')} of it in <b>${time < 1000 ? Math.max(1, Math.round(time)) + ' milliseconds' : (time / 1000).toFixed(1) + ' seconds'}</b>, in your browser.
        <button class="linklike" id="dl">Download the report (open format, JSON)</button></p>
        ${model.credit ? `<p class="fine ck-credit">${model.credit}</p>` : ''}
      </div>`;

    h += siteChecks(parsed);

    // 1. what to fix
    if (n.fail) {
      h += `<div class="box ck-sum no"><p class="lbl">What to fix</p><ul class="ck-list">${failRules.map(id => {
        const rs = by('fail').filter(r => r.rule === id), r0 = rs[0];
        const asked = new Map();
        for (const r of rs) for (const c of (r.checks || []).filter(x => !x.ok)) { const a = asks(c); if (!asked.has(a.need)) asked.set(a.need, []); asked.get(a.need).push([r.element, a.found]); }
        const found = l => { const t = l.map(([id, v]) => go(id, elOf[id]?.label || 'part') + (v ? ': ' + esc(v) : '')); return `${l[0][1] ? 'In the model:' : 'Fails on'} ${t.slice(0, 6).join('; ')}${t.length > 6 ? `; and ${t.length - 6} more` : ''}.`; };
        // the first four that look different; every other one is drawn beside its own check further down
        const drawn = new Map();
        for (const r of rs) { const e = elOf[r.element], fig = figure(parsed, e, r.checks), key = fig.replace(/cf\d+/g, ''); if (fig && !drawn.has(key)) drawn.set(key, figure(parsed, e, r.checks, esc(e.label))); }
        const figs = drawn.size ? `<div class="cf-row">${[...drawn.values()].slice(0, 4).join('')}</div>` : '';
        return `<li><b>${ruleLink(r0)}</b> <span class="ck-art">${esc(r0.source.provision)}</span>${layerTag(r0)}${[...asked].map(([need, l]) => `<br>${esc(need)}. ${found(l)}`).join('')}${layerWhy(r0)}${figs}</li>`;
      }).join('')}</ul></div>`;
    }
    // 1b. short of a local rule we only know from an unconfirmed summary: a warning, never a failure
    if (soft.length) {
      h += `<div class="box ck-sum miss"><p class="lbl">Short of a local rule: check the by-law</p>
        <p>These come from a summary of ${esc(town || 'the town')}'s by-law that no person has confirmed yet. About one summary in three had an error when a sample was read again, so read the by-law before you change the design.</p>
        <ul class="ck-list">${softRules.map(id => {
        const rs = soft.filter(r => r.rule === id), r0 = rs[0];
        const asked = new Map();
        for (const r of rs) for (const c of (r.checks || []).filter(x => !x.ok)) { const a = asks(c); if (!asked.has(a.need)) asked.set(a.need, []); asked.get(a.need).push([r.element, a.found]); }
        const found = l => { const t = l.map(([id, v]) => go(id, elOf[id]?.label || 'part') + (v ? ': ' + esc(v) : '')); return `${l[0][1] ? 'In the model:' : 'On'} ${t.slice(0, 6).join('; ')}${t.length > 6 ? `; and ${t.length - 6} more` : ''}.`; };
        return `<li><b>${ruleLink(r0)}</b> <span class="ck-art">${esc(r0.source.provision)}</span>${layerTag(r0)}${r0.plain ? `<br>${esc(r0.plain)}` : ''}${[...asked].map(([need, l]) => `<br>${esc(need)}. ${found(l)}`).join('')}${layerWhy(r0)}</li>`;
      }).join('')}</ul></div>`;
    }

    // 2. what the model doesn't say: one answer fills every part
    const filled = Object.keys(fills);
    if (missKeys.length || filled.length || alarmWait) {
      const input = k => {
        const t = unitOf(k), v = fills[k];
        if (t === 'bool') return `<select data-fill="${esc(k)}"><option value="">choose…</option><option value="true"${v === true ? ' selected' : ''}>yes</option><option value="false"${v === false ? ' selected' : ''}>no</option></select>`;
        if (t === 'mm' || t === 'm2' || t === 'count' || t === 'minutes' || t === 'number') return `<input type="number" step="any" data-fill="${esc(k)}" value="${v ?? ''}" aria-label="${esc(label(k))}"> <span class="fine">${{ mm: 'mm', m2: 'm²', minutes: 'minutes' }[t] || ''}</span>`;
        return `<input type="text" data-fill="${esc(k)}" value="${esc(v ?? '')}" aria-label="${esc(label(k))}">`;
      };
      h += `<div class="box ck-sum miss"><p class="lbl">What the model doesn't say</p>
        <p>These facts are not in the file. If one value is true for every part, type it once here. Otherwise add it to the model as a property named <code>OpenBuildingCode.<i>name</i></code> on each part.</p>
        <div class="table-wrap"><table class="ck-fill"><tbody>${[...missKeys, ...filled.filter(k => !missing[k])].map(k => {
          const m = missing[k]; const els = m ? [...m.els] : [];
          return `<tr><th scope="row">${esc(label(k))}${(FACTS[k] || {}).help ? `<br><span class="fine">${esc(FACTS[k].help)}</span>` : ''}<br><code>${esc(k)}</code></th>
            <td>${input(k)}${fills[k] !== undefined ? ` <button class="linklike" data-unfill="${esc(k)}">clear</button>` : ''}</td>
            <td class="fine">${m ? `${plural(m.checks, 'check waits', 'checks wait')} on it, on ${els.length <= 3 ? els.map(id => go(id, elOf[id]?.label || 'part')).join(', ') : plural(els.length, 'part') + ` (${els.slice(0, 2).map(id => go(id, elOf[id]?.label || 'part')).join(', ')}…)`}` : 'Filled in by you for every part that lacked it'}</td></tr>`;
        }).join('')}</tbody></table></div>${alarmWait ? `<p><b>Smoke alarms are not drawn in this model</b>, so ${plural(alarmWait, 'alarm check waits', 'alarm checks wait')}. They are usually on the electrical drawings. If the model is meant to be complete, say so under About the building and the alarm checks will fail instead.</p>` : ''}</div>`;
    }

    // 3. about the building: every fact, where it came from, and a way to change it
    const row = (k, text, control, extra) => {
      const p = hp[k];
      return `<tr><th scope="row">${text}</th><td>${control}</td><td>${chip(p)} <span class="fine">${p && p.from !== 'user' ? esc(p.note || '') : p && p.was ? `The model gave ${esc(fmt(k, p.was.v))} (${esc(FROM[p.was.from])}).` : ''}${extra || ''}</span>${p && p.from === 'user' ? ` <button class="linklike" data-reset="${esc(k)}">undo</button>` : ''}</td></tr>`;
    };
    const cb = (k, v) => `<select data-ov="${k}" data-type="bool" aria-label="${esc(label(k))}"><option value="true"${v ? ' selected' : ''}>yes</option><option value="false"${v ? '' : ' selected'}>no</option></select>`;
    const nb = (k, v, min, unit) => `<input type="number" min="${min}" step="1" data-ov="${k}" value="${v ?? ''}" aria-label="${esc(label(k))}">${unit ? ` <span class="fine">${unit}</span>` : ''}`;
    const stairs = report.elements.filter(e => e.kind === 'stair');
    const sharedN = stairs.filter(e => e.facts.serves_one_home === false).length;
    const assumedN = ['dwelling_units', 'secondary_suite', 'sprinklered', 'storeys', 'building_area', 'group'].filter(k => hp[k] && hp[k].from === 'assumed').length;
    h += `<details class="box ck-about" open><summary><b>About the building</b> <span class="fine">${esc(what.toLowerCase())}, ${f.storeys ? plural(f.storeys, 'storey') : 'storeys not known'}, ${f.building_area != null ? 'footprint ' + num(f.building_area, 0) + ' m²' : 'footprint not known'}${assumedN ? `, ${plural(assumedN, 'assumption')}` : ''}</span></summary>
      <p class="fine">The rules that apply depend on these facts. Each one says where it came from. Change any that is wrong and the checks run again.</p>
      <div class="table-wrap"><table class="ck-facts-t"><tbody>
        ${parsed.project && (parsed.project.address || parsed.project.municipality || parsed.project.zone) ? `<tr><th scope="row">Site</th><td colspan="2">${esc([parsed.project.address, parsed.project.municipality, parsed.project.province].filter(Boolean).join(', '))}${parsed.project.zone ? ` · zone ${esc(parsed.project.zone)}` : ''} <span class="ck-from ifc">read from the model</span>${model.placedBy ? ' <span class="fine">The place above was set from it.</span>' : ''}</td></tr>` : ''}
        ${model.project ? `<tr><th scope="row">Your project</th><td colspan="2">${esc(model.project.site.address)} <span class="ck-from user">from Start a project</span> <span class="fine">The place, and the homes, suite and sprinklers you declared there, are used here. <a href="project.html">Change the project</a></span></td></tr>` : ''}
        ${row('dwelling_units', 'Homes in the building', nb('dwelling_units', units, 1))}
        ${row('secondary_suite', 'One of them is a secondary suite<br><span class="fine">a second, smaller home inside a house</span>', cb('secondary_suite', f.secondary_suite))}
        ${units > 1 && stairs.length ? `<tr><th scope="row">Stairs shared by several homes</th><td><select data-ov="stairs_shared" data-type="tri"><option value="">worked out for each stair</option><option value="true"${overrides.stairs_shared === true ? ' selected' : ''}>all shared</option><option value="false"${overrides.stairs_shared === false ? ' selected' : ''}>each inside one home</option></select></td><td>${overrides.stairs_shared === undefined ? '<span class="ck-from derived">worked out</span>' : '<span class="ck-from user">you set this</span>'} <span class="fine">${sharedN} of ${plural(stairs.length, 'stair')} treated as shared. A shared stair has tighter limits on steps and width.</span></td></tr>` : ''}
        ${row('storeys', 'Storeys above ground', nb('storeys', f.storeys, 1))}
        ${row('building_area', 'Footprint', nb('building_area', f.building_area, 1, 'm²'), f.building_area > 600 ? ' Over 600 m²: Part 9 does not apply.' : '')}
        ${row('sprinklered', 'Sprinklers throughout', cb('sprinklered', f.sprinklered))}
        ${parsed.alarms_drawn === false || overrides.alarms_drawn !== undefined ? `<tr><th scope="row">Smoke alarms</th><td><select data-ov="alarms_drawn" data-type="tri"><option value="">not drawn in this model</option><option value="true"${overrides.alarms_drawn === true ? ' selected' : ''}>the model is complete: there are none</option></select></td><td>${overrides.alarms_drawn === true ? '<span class="ck-from user">you set this</span>' : '<span class="ck-from assumed">assumed</span>'} <span class="fine">The model holds no smoke alarm. They are usually on the electrical drawings, so the alarm checks wait instead of failing.</span></td></tr>` : ''}
      </tbody></table></div></details>`;

    // what applies here
    if (ap) {
      const a = ap.a, rs = ap.rs || {};
      h += `<details class="box info ck-applies"><summary><b>What applies in ${esc(placeShort)}</b> <span class="fine">${esc(a.ruleset_stack_label || a.ruleset_stack)}${amended.length ? `, ${plural(amended.length, 'result')} on changed Articles not read yet` : ''}</span></summary>
        <ol class="ck-layers">${(a.layers || []).map(l => `<li><span class="ck-lv">${esc(l.level)}</span> ${esc(l.name || (l.code === 'CA' ? 'National Building Code of Canada' : l.code))}${l.edition && !String(l.name || '').includes(l.edition) ? ' ' + esc(l.edition) : ''}${l.building_code_in_force ? `: building code ${esc(l.building_code_in_force)}` : ''}${l.meaning ? `. ${esc(l.meaning)}` : ''}</li>`).join('')}</ol>
        <p>${esc(rs.why || '')}</p>
        ${ap.overlays.length ? `<p class="fine">Values in force here come from: ${ap.overlays.map(o => `${o.source_url ? `<a href="${esc(o.source_url)}" rel="noopener">${esc(o.title || o.code || o.place)}</a>` : esc(o.title || o.code || o.place)}${o.read ? `, read ${esc(o.read)}` : ''}`).join('; ')}. A result tagged <span class="ck-lt own">${esc(hereName)} value</span> was tested at that text, not the national one.</p>` : amended.length ? `<p class="fine">We know which Articles ${esc(hereName)} changes, by number, but have not read the new values into the checker yet. Own values are in for some provinces only; <a href="docs/COMPLIANCE-REPORT.html">how the layers work</a>.</p>` : ''}
        ${(removed || []).length ? `<p class="fine">Left out here: ${removed.map(x => `${esc(x.title)} (${esc((x.source || {}).article || '')})${x.layer.why ? ': ' + esc(x.layer.why) : ''}`).join(' ')}</p>` : ''}
        <p class="fine"><a href="find.html">Find your code</a> for the official sources. For software: <a href="api/v1/applies/${esc(placeId)}.json">api/v1/applies/${esc(placeId)}.json</a>${local ? `, <a href="api/v1/local/${esc(placeId)}.json">api/v1/local/${esc(placeId)}.json</a>` : ''}.</p></details>`;
    }

    // the rest of the town's by-law: rules about the site, the paperwork or the work, which a model cannot show
    if (local && (local.paper || []).length) {
      const by = local.bylaw || {};
      h += `<details class="box ck-paper" id="ck-paper"><summary><b>Also in ${esc(town)}'s by-law</b> <span class="fine">${plural(local.paper.length, 'rule')} a model cannot show</span></summary>
        <p class="fine">${by.url ? `From <a href="${esc(by.url)}" rel="noopener">${esc(by.title || 'the by-law')}</a>` : esc(by.title || 'From the by-law')}${by.adopted ? `, adopted ${esc(by.adopted)}` : ''}${by.read === 'part' ? '. Only part of it could be read' : ''}. These are summaries written by a computer reading the by-law, so read the Article itself before you rely on one. <a href="local-rules.html#town=${encodeURIComponent(local.key || '')}">How this by-law compares with other towns</a></p>
        <ul class="ck-paper-l">${local.paper.map(x => `<li><b>${esc(x.name || x.subject)}</b>${x.art ? ` <span class="ck-art">${esc(x.art)}</span>` : ''}<br>${esc(x.v)}</li>`).join('')}</ul></details>`;
    }

    // drawing
    h += plans(parsed, res, elStatus);

    // rooms as the checker understood them
    if ((parsed.rooms || []).length) {
      const R = parsed.rooms;
      const types = {}; for (const r of R) types[r.type_label] = (types[r.type_label] || 0) + 1;
      const multi = new Set(R.map(r => r.unit).filter(Boolean)).size > 1;
      h += `<details class="box ck-rooms"><summary><b>How the rooms were read</b> <span class="fine">${Object.entries(types).sort((a, b) => b[1] - a[1]).map(([t, c]) => `${c} ${esc(t.toLowerCase())}`).join(', ')}</span></summary>
        <p class="fine">The checker sorts rooms by their names, in English or French. Which rules a room gets depends on its kind: bedrooms need a smoke alarm and a way out, hallways a width, every room a ceiling height. ${f.occupant_load ? `Occupant load: <b>${f.occupant_load} people</b> (${esc((hp.occupant_load || {}).note || 'two per bedroom')}).` : ''} A room read wrongly? Rename it in the model.</p>
        <div class="table-wrap"><table><thead><tr><th>Room</th><th>Read as</th><th>Floor</th>${multi ? '<th>Home</th>' : ''}<th>Area</th><th>Ceiling</th></tr></thead><tbody>${R.map(r => `<tr><td>${elOf[r.id] ? go(r.id, r.label) : esc(r.label)}</td><td>${esc(r.type_label)}</td><td>${esc(r.storey || '')}</td>${multi ? `<td>${esc(r.unit ? 'Unit ' + r.unit : '')}</td>` : ''}<td>${r.area ? num(r.area, 1) + ' m²' : ''}</td><td>${r.height ? num(r.height, 0) + ' mm' : '<span class="fine">not in the model</span>'}</td></tr>`).join('')}</tbody></table></div></details>`;
    }

    // every check, by part of the building
    h += `<h2>Every check, by part of the building</h2><p class="fine">Parts with a failure or a missing fact are open. Parts that pass are folded: click one to see its checks and the facts read for it.</p>`;
    for (const [k, title, one] of KINDS) {
      const els = report.elements.filter(e => e.kind === k);
      if (!els.length) continue;
      const sts = els.map(e => elStatus(e.id));
      const cnt = c => sts.filter(s => s === c).length;
      h += `<h3>${k === 'home' && f.is_house ? 'The whole house' : title} <span class="fine">${k === 'home' ? '' : `${els.length}: `}${[cnt('no') ? `<span class="ck-no">${cnt('no')} with a failure</span>` : '', cnt('miss') ? `${cnt('miss')} with a missing fact` : '', cnt('ok') ? `${cnt('ok')} pass` : ''].filter(Boolean).join(', ')}</span></h3>`;
      for (const e of els) {
        const rank = r => softFail(r) ? 0.5 : ['fail', 'missing-info', 'not-automated', 'pass'].indexOf(r.status);
        const rs = res.filter(r => r.element === e.id).sort((a, b) => rank(a) - rank(b));
        const st = elStatus(e.id);
        const pv = parsed.provenance[e.id] || {};
        const shown = Object.keys(e.facts).filter(k2 => k === 'home' ? !['home'].includes(k2) : !(k2 in f && f[k2] === e.facts[k2]) && !['stair', 'bedroom', 'storey', 'room', 'hallway', 'door', 'separation', 'guard', 'wall_type', 'floor_type', 'roof_type', 'slab_on_ground', 'foundation_wall', 'footing', 'column', 'garage', 'ramp', 'landing'].includes(k2));
        const c = s => rs.filter(r => r.status === s && !softFail(r)).length, sf = rs.filter(softFail).length;
        h += `<details class="ck-el ${st}" id="el-${esc(e.id)}"${st === 'no' || st === 'miss' ? ' open' : ''}>
          <summary><span class="ck-dot ${st}"></span><b>${esc(e.label)}</b> <span class="fine">${[c('fail') ? `<span class="ck-no">${c('fail')} failed</span>` : '', sf ? `${sf} short of a local rule` : '', c('missing-info') ? `${c('missing-info')} waiting on a fact` : '', c('not-automated') ? `${c('not-automated')} unclear` : '', `${c('pass')} passed`].filter(Boolean).join(', ')}</span></summary>
          <ul class="ck-rows">${rs.map(r => line(r, r.status === 'fail' || k === 'hallway' ? figure(parsed, e, r.checks) : '')).join('')}</ul>
          ${shown.length ? `<details class="ck-facts"><summary>${plural(shown.length, 'fact')} read for this ${one}</summary><ul>${shown.map(k2 => `<li><span>${esc(label(k2))}</span> <b>${esc(fmt(k2, e.facts[k2]))}</b> ${chip(pv[k2])} <span class="fine">${pv[k2] ? esc(pv[k2].note || '') : ''}</span></li>`).join('')}</ul></details>` : ''}
        </details>`;
      }
    }
    if (!report.elements.some(e => e.kind === 'stair')) h += `<p class="fine">No stair in this model.</p>`;

    // checked on site
    const site = {};
    for (const r of res) for (const s of (r.site_checks || [])) (site[s] = site[s] || { n: 0, r }).n++;
    if (Object.keys(site).length) {
      h += `<details class="box ck-site"><summary><b>Left for the site inspection</b> <span class="fine">${plural(Object.keys(site).length, 'point')} a drawing can't show</span></summary>
        <p class="fine">These are about how the thing is built or installed, not how it is drawn. They don't hold up the result: an inspector confirms them on site, as today.</p>
        <ul>${Object.entries(site).map(([s, x]) => `<li>${esc(s)} <span class="fine">${ruleLink(x.r)}, ${esc(x.r.source.provision)}, on ${plural(x.n, 'part')}</span></li>`).join('')}</ul></details>`;
    }

    // unclear rules
    if (personRules.length) {
      h += `<div class="box ck-sum person"><p class="lbl">Rules a computer can't decide</p><p>${plural(personRules.length, 'rule is', 'rules are')} worded so that two people can read ${personRules.length > 1 ? 'them' : 'it'} differently. We log each as a bug in the code, with a clearer wording to fix it.</p><ul class="ck-list">${personRules.map(id => { const r = ruleById[id]; const man = (r.require || []).filter(q => q.manual).map(q => q.manual); const at = by('not-automated').filter(x => x.rule === id).length;
        return `<li><b>${ruleLink(by('not-automated').find(x => x.rule === id))}</b> <span class="ck-art">${esc(provision(r))}</span> <span class="fine">on ${plural(at, 'part')}</span><br>${esc(man.join(' '))}${(r.issues || []).length ? ` <span class="closes">${r.issues.map(i => `<a href="bugs.html#${esc(i)}">${esc(i)}</a>`).join('')}</span>` : ''}</li>`; }).join('')}</ul></div>`;
    }

    // assumptions the result rests on
    const asm = {};
    for (const e of report.elements) for (const [k, p] of Object.entries(parsed.provenance[e.id] || {})) if (p.from === 'assumed' && e.facts[k] !== undefined) { const key = k + '|' + p.note; (asm[key] = asm[key] || { k, note: p.note, v: e.facts[k], n: 0 }).n++; }
    const asmList = Object.values(asm);
    if (asmList.length) h += `<details class="box ck-asm"><summary><b>What the checker assumed</b> <span class="fine">${plural(asmList.length, 'assumption')} the result rests on</span></summary><p class="fine">Where the model is silent and one answer is by far the usual one, the checker takes it and says so. Change the ones under About the building, or add the fact to the model.</p><ul>${asmList.map(a => `<li>${esc(label(a.k))}: <b>${esc(fmt(a.k, a.v))}</b>. <span class="fine">${esc(a.note || '')}${a.n > 1 ? `, on ${a.n} parts` : ''}</span></li>`).join('')}</ul></details>`;

    if (parsed.warnings.length) h += `<details class="box key ck-notes"><summary><b>Notes on the model</b> <span class="fine">${plural(parsed.warnings.length, 'thing')} the reader skipped or could not tell</span></summary><ul>${parsed.warnings.map(w => `<li>${esc(w)}</li>`).join('')}</ul></details>`;
    h += `<p class="fine">Read ${parsed.counts.entities.toLocaleString('en-CA')} ${parsed.schema === 'VIM' ? 'Revit elements from the VIM file' : `IFC objects (${esc(parsed.schema)})`}: ${parsed.counts.storeys} storeys, ${parsed.counts.spaces} rooms, ${parsed.counts.doors ?? 0} doors, ${parsed.counts.stairs} stairs, ${parsed.counts.railings} railings, ${parsed.counts.alarms} smoke alarms, ${parsed.counts.windows} windows. Engine ${esc(report.engine.version)}, reader ${esc((model.buf ? OBCVim : OBCIfc).VERSION)}. This report's fingerprint is <code title="${esc(report.id)}">${esc(report.id.slice(7, 19))}</code>: the same model and the same rules always give the same one.</p></section>`;
    $('#out').innerHTML = h;
    show3d(parsed, report);

    const out = $('#out');
    $('#dl').addEventListener('click', () => {
      const blob = new Blob([JSON.stringify(report, null, 1)], { type: 'application/json' });
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = (model.name.replace(/\.(ifc|vim)$/i, '') || 'house') + '-report.json'; a.click();
    });
    out.querySelectorAll('[data-ov]').forEach(inp => inp.addEventListener('change', () => {
      const k = inp.dataset.ov, v = inp.value;
      overrides[k] = inp.dataset.type === 'bool' ? v === 'true' : inp.dataset.type === 'tri' ? (v === '' ? undefined : v === 'true') : (v === '' ? undefined : Number(v));
      if (k === 'dwelling_units' && overrides[k] === 1) overrides.secondary_suite = false;
      run();
    }));
    out.querySelectorAll('[data-reset]').forEach(b => b.addEventListener('click', () => { delete overrides[b.dataset.reset]; run(); }));
    out.querySelectorAll('[data-fill]').forEach(inp => inp.addEventListener('change', () => {
      const k = inp.dataset.fill, v = inp.value, t = unitOf(k);
      if (v === '') delete fills[k]; else fills[k] = t === 'bool' ? v === 'true' : inp.type === 'number' ? Number(v) : v;
      run();
    }));
    out.querySelectorAll('[data-unfill]').forEach(b => b.addEventListener('click', () => { delete fills[b.dataset.unfill]; run(); }));
    out.querySelectorAll('[data-go]').forEach(g => g.addEventListener('click', ev => goTo(g.dataset.go, ev)));
    const sp = $('#say-place'); if (sp) sp.addEventListener('click', () => { $('#town').scrollIntoView({ block: 'center' }); $('#town').focus({ preventScroll: true }); });
  }

  // open one part's checks and go there
  function goTo(id, ev) {
    const t = document.getElementById('el-' + id); if (!t) return;
    if (ev) ev.preventDefault();
    t.open = true; t.scrollIntoView({ behavior: 'smooth', block: t.offsetHeight > innerHeight * 0.8 ? 'start' : 'center' }); t.classList.add('flash'); setTimeout(() => t.classList.remove('flash'), 1600);
  }

  // ---------- 3D view, coloured by result ----------
  let v3d = null, v3dRun = 0;
  const box3d = document.createElement('section'); box3d.className = 'box ck-3d'; box3d.id = '3d';
  const href = id => document.getElementById(id).getAttribute('href');
  async function show3d(parsed, report) {
    const run = ++v3dRun;
    $('#out .ck-verdict').after(box3d);
    if (v3d) { v3d.dispose(); v3d = null; }
    const touch = matchMedia('(pointer: coarse)').matches;
    const failing = report.elements.filter(e => report.results.some(r => r.element === e.id && r.status === 'fail' && !r.advisory)), unseen = failing.filter(e => !((parsed.parts || {})[e.id] || []).length);
    const BTN = [['fail', 'no', 'Parts that fail'], ['pass', 'ok', 'Parts that pass'], ['unclear', 'miss', 'Unclear'], ['all', 'all', 'All parts']];
    box3d.innerHTML = `<div class="ck-3d-head"><p class="lbl">The model in 3D</p><div class="ck-3d-btns" role="group" aria-label="Show parts by result">${BTN.map(([m, c, t]) => `<button class="b3 ${c}${m === 'all' ? ' on' : ''}" data-m="${m}" aria-pressed="${m === 'all'}">${t}<b data-n="${m}"></b></button>`).join('')}</div></div>
      <div class="ck-3d-view"><p class="fine ck-3d-wait">Loading the 3D viewer…</p></div>
      <div class="ck-pick" role="status"><p class="fine">${touch ? 'Tap' : 'Click'} a coloured part to see its checks.</p></div>
      <p class="fine">${touch ? 'Drag with one finger to turn, with two to move, and pinch to zoom.' : 'Drag to turn, right-drag to move, scroll to zoom.'} Red: at least one check fails. Green: passes every check this checker runs. Amber: unclear, because the model lacks a fact or the rule needs a person.${unseen.length ? ` ${plural(failing.length, 'part fails', 'parts fail')} a check and ${failing.length - unseen.length} of them can be coloured here. The other ${unseen.length > 1 ? unseen.length : 'one'} (${unseen.slice(0, 4).map(e => esc(e.label)).join(', ')}${unseen.length > 4 ? '…' : ''}) ${unseen.length > 1 ? 'have' : 'has'} no single shape in the model.` : ''} ${model.buf ? 'Viewer: <a href="https://github.com/vimaec/vim-web">vim-web</a>, open source.' : 'Viewer: <a href="https://threejs.org/">three.js</a> with the open source <a href="https://github.com/ThatOpen/engine_web-ifc">web-ifc</a> reader.'}</p>`;
    const view = box3d.querySelector('.ck-3d-view');
    try {
      const v = await OBC3D.show(view, { kind: model.buf ? 'vim' : 'ifc', data: model.buf || model.text, parts: parsed.parts, results: report.results.map(r => r.status === 'fail' && r.advisory ? { ...r, status: 'missing-info' } : r), onPick: ids => showPick(ids, report), base: { vim: href('vim-web'), ifc: href('ifc-view'), wasm: new URL('assets/vendor/', location.href).href } });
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


  // the part someone tapped in the 3D view: what fails on it, and a way to all its checks
  function showPick(ids, report) {
    const p = box3d.querySelector('.ck-pick'); if (!p) return;
    const els = ids.map(id => report.elements.find(e => e.id === id)).filter(Boolean);
    p.innerHTML = !els.length ? '<p class="fine">No checked part there. Try one that is red, green or amber.</p>' : els.slice(0, 3).map(e => {
      const rs = report.results.filter(r => r.element === e.id), fails = rs.filter(r => r.status === 'fail' && !r.advisory), miss = rs.filter(r => r.status === 'missing-info' || (r.status === 'fail' && r.advisory)).length, pass = rs.filter(r => r.status === 'pass').length;
      return `<div class="ck-picked ${fails.length ? 'no' : miss ? 'miss' : 'ok'}"><b>${esc(e.label)}</b> <span class="fine">${[fails.length ? `<span class="ck-no">${fails.length} failed</span>` : '', miss ? `${miss} waiting on a fact` : '', `${pass} passed`].filter(Boolean).join(', ')}</span>
        ${fails.length ? `<ul>${fails.slice(0, 5).map(r => `<li><b>${esc(r.title)}.</b> ${(r.checks || []).filter(c => !c.ok).map(c => { const a = asks(c); return esc(a.need) + '.' + (a.found ? ` In the model: ${esc(a.found)}.` : ''); }).join(' ')}</li>`).join('')}</ul>` : ''}
        <button class="linklike" data-pick="${esc(e.id)}">See all its checks</button></div>`;
    }).join('');
    p.querySelectorAll('[data-pick]').forEach(b => b.addEventListener('click', ev => goTo(b.dataset.pick, ev)));
  }

  function provision(r) { const s = r.source || {}; return (s.division === 'A' ? 'Division A, ' : '') + (s.sentences || []).map(x => s.article + x).join(', ') || s.article; }
  function line(r, fig) {
    const [t, c] = r.status === 'fail' && r.advisory ? ['Check the by-law', 'miss'] : STATUS[r.status];
    const fails = (r.checks || []).filter(x => !x.ok), oks = (r.checks || []).filter(x => x.ok);
    let what = '';
    if (r.status === 'fail') what = esc(fails.map(says).join('. '));
    else if (r.status === 'pass') what = esc(oks.map(says).join('. ') || 'Applies, and nothing in it can fail on a drawing');
    else if (r.status === 'missing-info') what = `Waiting on: ${r.missing.map(m => esc(label(m))).join(', ')}`;
    else what = esc((r.not_automated || []).join(' ') + (oks.length ? ` The numbers pass: ${oks.map(says).join('. ')}.` : ''));
    if ((r.site_checks || []).length) what += ` <span class="ck-onsite">On site: ${esc(r.site_checks.join(' '))}</span>`;
    return `<li class="ck-row ${c}"><span class="ck-chip ${c}">${t}</span><span class="ck-rule">${ruleLink(r)} <span class="ck-art">${esc(r.source.provision)}</span>${layerTag(r)}<br><span class="ck-what">${what}</span>${layerWhy(r)}${fig || ''}</span></li>`;
  }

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
    const widthFail = new Map(res.filter(r => r.status === 'fail').flatMap(r => (r.checks || []).filter(c => !c.ok && c.fact === 'hallway_width').map(c => [r.element, c.required])));
    const svgs = P.map(p => {
      let s = '', late = ''; const names = [];
      for (const r of p.rooms) {
        const st = elStatus(r.id);
        // a hallway that is only too narrow in places: colour those places, not all of it
        const narrow = r.widths && widthFail.get(r.id), only = narrow && res.filter(x => x.element === r.id && x.status === 'fail').length === 1;
        s += poly(r.pts, 'pl-room' + (st !== 'na' ? ' bed ' + (only ? 'ok' : st) : ''), st !== 'na' ? `data-go="${esc(r.id)}"` : '');
        if (narrow) for (const w of OBCFig.stretches(r, narrow)) if (w.counted && Math.round(w.w) < narrow) s += `<g data-go="${esc(r.id)}"><title>${Math.round(w.w)} mm wide, needs ${narrow} mm</title>${poly(w.rect, 'pl-narrow')}</g>`;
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
        } else if (i.kind === 'ramp' || i.kind === 'landing') {
          s += `<g class="pl-stair ${st}" data-go="${esc(i.id)}"><title>${esc(i.label)}</title>${poly(i.pts, 'pl-st')}</g>`;
        } else if (i.kind === 'guard') s += `<g class="pl-guard ${st}" data-go="${esc(i.id)}"><title>${esc(i.label)}</title>${poly(i.pts, 'pl-gd')}</g>`;
        // a name beside the ones that fail; the others say theirs when pointed at
        if (st === 'no' && i.kind !== 'garage') { const b = i.pts.map(q => [X(q[0]), Y(q[1])]), top = Math.min(...b.map(q => q[1])), mid = (Math.min(...b.map(q => q[0])) + Math.max(...b.map(q => q[0]))) / 2; names.push([mid, top - 3]); late += `<text class="pl-lbl no" x="${mid.toFixed(1)}" y="${(top - 3).toFixed(1)}" text-anchor="middle">${esc(i.kind[0].toUpperCase() + i.kind.slice(1))}</text>`; }
      }
      for (const r of p.rooms) {
        const [cx, cy] = cen(r.pts); const w = Math.max(...r.pts.map(q => X(q[0]))) - Math.min(...r.pts.map(q => X(q[0])));
        // in a thin room, such as a hallway, the name sits in the middle and to the left of an alarm drawn there
        const thin = Math.max(...r.pts.map(q => Y(q[1]))) - Math.min(...r.pts.map(q => Y(q[1]))) < 26, by = thin && p.alarms.some(a => Math.abs(X(a.pt[0]) - X(cx)) < 26 && Math.abs(Y(a.pt[1]) - Y(cy)) < 12) ? -32 : 0;
        // move a room's name off the name of a failing part
        const dy = thin ? 2.6 : [10, -4, 20].find(d => !names.some(([x, y]) => Math.abs(x - X(cx)) < 34 && Math.abs(y - Y(cy) - d) < 9)) ?? 10;
        if (w > 34) s += `<text class="pl-lbl" x="${(X(cx) + by).toFixed(1)}" y="${(Y(cy) + dy).toFixed(1)}" text-anchor="middle">${esc(r.label.length > w / 4.6 ? r.label.slice(0, Math.floor(w / 4.6) - 1) + '…' : r.label)}</text>`;
        if (r.bedroom && bedFail.has(r.id)) s += `<g class="pl-missing"><title>No smoke alarm in ${esc(r.label)}</title><circle cx="${X(cx).toFixed(1)}" cy="${(Y(cy) - 6).toFixed(1)}" r="6"/><text x="${X(cx).toFixed(1)}" y="${(Y(cy) - 3).toFixed(1)}" text-anchor="middle">!</text></g>`;
      }
      for (const a of p.alarms) s += `<g class="pl-alarm"><title>${esc(a.name || 'Smoke alarm')}</title><circle cx="${X(a.pt[0]).toFixed(1)}" cy="${Y(a.pt[1]).toFixed(1)}" r="5"/><text x="${X(a.pt[0]).toFixed(1)}" y="${(Y(a.pt[1]) + 2.6).toFixed(1)}" text-anchor="middle">S</text></g>`;
      s += late;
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
      <span><i class="k ok"></i>passes</span> <span><i class="k no"></i>fails</span> <span><i class="k miss"></i>missing facts</span> <span><b class="ks">S</b> smoke alarm</span> <span><b class="ks km">!</b> alarm required, none found</span> ${P.some(p => p.items.some(i => i.kind === 'guard')) ? '<span><i class="k bar"></i>guard</span>' : ''} <span>Red on part of a hallway: the stretch that is too narrow.</span> <span>Pick a room, stair, ramp, landing or guard for its checks.</span></p></div>`;
  }

  // ---------- what the address asks for ----------
  if (Q.get('cmhc')) loadCmhc(Q.get('cmhc'), Number(Q.get('file') || 0));
  else if (Q.get('model')) loadGallery(Q.get('model'));
  else if (Q.get('sample')) document.querySelector(`[data-sample$="${Q.get('sample') === 'mistakes' ? 'mistakes.ifc' : 'sample-house.ifc'}"]`)?.click();
})();
