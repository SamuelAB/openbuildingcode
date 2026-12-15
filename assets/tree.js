// The code tree: every layer of code and whether its documents are free to read. Data: data/access-tree.json.
(async function () {
  const $ = s => document.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const [tree, jurDoc, muniDoc, stdDoc] = await Promise.all(['data/access-tree.json', 'data/jurisdictions.json', 'data/municipalities.json', 'data/standards.json'].map(u => fetch(u).then(r => r.json()).catch(() => null)));
  if (!tree || !jurDoc) { $('#tree-sum').textContent = 'The tree could not be loaded.'; return; }
  const ST = tree.statuses, SYM = { free: '✓', strings: '!', paid: '$', missing: '?', unchecked: '…' };
  const RANK = ['free', 'unchecked', 'strings', 'missing', 'paid'];
  const worst = docs => docs.map(d => d.status).sort((a, b) => RANK.indexOf(b) - RANK.indexOf(a))[0] || 'free';
  const ORDER = ['BC', 'AB', 'SK', 'MB', 'ON', 'QC', 'NB', 'NS', 'PE', 'NL', 'YT', 'NT', 'NU'];
  const jur = Object.fromEntries(jurDoc.jurisdictions.map(j => [j.code, j]));
  const place = Object.fromEntries(tree.places.map(p => [p.code, p]));
  const name = c => c === 'CA' ? 'Canada' : (jur[c] && jur[c].name) || place[c].name || c;
  const kids = c => tree.places.filter(p => p.parent === c);
  const munis = (muniDoc && muniDoc.places) || [];
  const groups = c => tree.groups.filter(g => g.parent === c).map(g => ({ ...g, n: munis.filter(m => m.prov === c && m.rules === g.rules).length })).filter(g => g.n);
  const norm = s => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
  // what we found for each group of local by-laws: [[status, how many], ...], unchecked last
  const tallyOf = g => { const seen = new Map(); (g.checked || []).forEach(d => seen.set(norm(d.town || d.name), d.status)); const v = [...seen.values()];
    const out = ['free', 'strings', 'missing', 'paid'].map(k => [k, v.filter(s => s === k).length]).filter(([, n]) => n); const rest = Math.max(0, g.n - v.length); if (rest) out.push(['unchecked', rest]); return out; };
  const gworst = g => { const ty = tallyOf(g).map(([k]) => k); return ty.length ? ty.sort((a, b) => RANK.indexOf(b) - RANK.indexOf(a))[0] : g.status; };
  const direct = c => munis.filter(m => m.prov === c && m.rules === 'provincial').length;
  const flag = c => window.BCFlag ? BCFlag(c, 1) : '';
  const sh = s => (ST[s] && ST[s].short) || { free: 'free', strings: 'restricted', paid: 'paid', missing: 'not found', unchecked: 'not checked' }[s] || s;
  const badge = s => `<span class="st st-${s}"><i aria-hidden="true">${SYM[s]}</i>${esc(ST[s].label)}</span>`;

  // ---- summary and legend
  const all = [...tree.places.flatMap(p => p.docs), ...tree.standards.docs, ...tree.groups];
  const own = ORDER.filter(c => worst([...place[c].docs, ...kids(c).flatMap(k => k.docs)]) !== 'free' || groups(c).length);
  $('#tree-sum').innerHTML = `<p class="big"><b>0 of 13</b> provinces and territories have a building code you can read in full for free.</p>
    <p>Every one of them inherits standards that are sold, not published. ${own.length} also have a document of their own, or of one of their cities, that is sold, restricted or could not be found: ${own.map(c => `<a href="#t-${c}">${esc(name(c))}</a>`).join(', ')}.</p>`;
  const used = new Set([...tree.places.flatMap(p => p.docs), ...tree.standards.docs].map(d => d.status).concat( tree.groups.flatMap(g => (g.checked || []).map(d => d.status))));
  $('#tree-legend').innerHTML = Object.keys(ST).filter(s => used.has(s)).map(s => `<span class="lg">${badge(s)}<small>${esc(ST[s].plain)}</small></span>`).join('');

  const std = ((stdDoc && stdDoc.standards) || []).filter(d => d.mandatory), paid = std.filter(d => d.access === 'paid');
  // the paid standards, sorted into plain subjects by the words in their titles (our own grouping, first match wins)
  const ic = d => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
  const SUBJ = [
    ['fire', 'Fire safety', /fire|flame|smoke|sprinkler|alarm|firestop|combusti|burning characteristics|standpipe|extinguish|carbon monoxide|emergency|lightning|exit sign/, ic('<path d="M12 3c1 4 5 5.5 5 10a5 5 0 0 1-10 0c0-2 1-3 2-4c.5 1.5 1.5 2 2 2c0-3-1-5 1-8z"/>')],
    ['heat', 'Heating, ventilation and gas', /furnace|boiler|heating|hydronic|\bgas\b|propane|oil-|oil burning|fuel|chimney|flue|\bvent|refrigerat|air condition|heat pump|fans|ventilat|duct|stove|fireplace|water heater|earth energy|cooling|dehumidif|airflow|hrai|ashrae|energy analysis/, ic('<path d="M4 8c3-3 5 3 8 0s5 3 8 0M4 13c3-3 5 3 8 0s5 3 8 0M4 18c3-3 5 3 8 0s5 3 8 0"/>')],
    ['plumb', 'Plumbing and water', /plumb|drain|sewer|pipe(?! piles)|water closet|faucet|backflow|fixture|septic|potable|pressure vessel|legionell/, ic('<path d="M5 3v6M5 6h7a4 4 0 0 1 4 4v2M14 12h4v3h-4zM16 18v1M16 21v1"/>')],
    ['elec', 'Electrical', /electric|\bwire|cable|lighting|luminaire|photovolt/, ic('<path d="M13 3L6 13h5l-1 8l7-10h-5z"/>')],
    ['window', 'Windows, doors and glass', /window|door|fenestration|glass|glazing|skylight/, ic('<rect x="5" y="3" width="14" height="18" rx="1"/><path d="M12 3v18M5 12h14"/>')],
    ['roof', 'Roofing and waterproofing', /roof|shingle|asphalt|bitumen|waterproof|membrane|dampproof|flashing|siding|soffit/, ic('<path d="M3 12l9-7l9 7M6 10v9h12v-9"/>')],
    ['insul', 'Insulation and air sealing', /insulat|vapour|vapor|air barrier|sheathing|thermal resistance|thermal transmi|sealant|caulk|cellular|polystyrene|mineral fib|urethane|foam/, ic('<path d="M4 5h16M4 19h16M5 9c2 0 2 2 4 2s2-2 4-2s2 2 4 2s2-2 2-2M5 14c2 0 2 2 4 2s2-2 4-2s2 2 4 2s2-2 2-2"/>')],
    ['wood', 'Wood', /wood|lumber|timber|plywood|osb|strandboard|particleboard|fibreboard|hardboard|truss|preserv|glulam|waferboard|\blog\b|processing and treatment/, ic('<rect x="3" y="8" width="18" height="8" rx="1"/><path d="M7 8c1 3 1 5 0 8M13 8c1.5 3 1.5 5 0 8"/>')],
    ['concrete', 'Concrete, masonry and plaster', /concrete|cement|masonry|brick|mortar|grout|aggregate|stucco|plaster|gypsum|lath|lime|\btile|formwork/, ic('<path d="M3 6h18v12H3zM3 12h18M9 6v6M15 12v6"/>')],
    ['steel', 'Steel and structure', /steel|alumin|metal|weld|zinc|galvan|nail|fasten|screw|bolt|anchor|stainless|structur|loads|seismic|foundation|geotech|\bwind\b|snow|design of|guard|parking|bridge/, ic('<path d="M5 4h14M5 20h14M12 4v16M8 4v2M16 4v2M8 18v2M16 18v2"/>')],
    ['access', 'Accessibility and lifts', /accessib|barrier-free|elevator|\blift|escalator/, ic('<circle cx="12" cy="5" r="2"/><path d="M12 8v6h5l2 5M12 11h5M11 14a5 5 0 1 0 5 6"/>')],
    ['other', 'Sound, signs and other', /./, ic('<circle cx="6" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="18" cy="12" r="1.5"/>')]];
  paid.forEach(d => { d.subj = SUBJ.find(s => s[2].test(d.title.toLowerCase()))[0]; });
  const groupsS = SUBJ.map(([k, label, , icon]) => ({ k, label, icon, list: paid.filter(d => d.subj === k).sort((a, b) => a.title.localeCompare(b.title)) })).filter(g => g.list.length).sort((a, b) => (a.k === 'other') - (b.k === 'other') || b.list.length - a.list.length);
  const low = d => typeof d.price_cad === 'number' ? d.price_cad : null; // store price converted to Canadian dollars (rate in standards.json meta.cost)
  const priced = paid.filter(d => low(d) != null), sum = priced.reduce((m, d) => m + low(d), 0), nPub = new Set(paid.map(d => d.publisher_name || d.publisher)).size;
  const paidList = paid.length ? `<div class="paid-all">
    <div class="stats"><div class="stat"><b>${paid.length}</b><span>standards you must buy</span></div><div class="stat"><b>${nPub}</b><span>different sellers</span></div>${priced.length ? `<div class="stat"><b>CA$${sum.toLocaleString('en-CA')}</b><span>to buy one copy of each of the ${priced.length} we could price; ${paid.length - priced.length} more show no price</span></div>` : ''}<div class="stat"><b>${std.length - paid.length}</b><span>other mandatory standards are free or readable on screen</span></div></div>
    <p class="muted">Pick a subject to see the standards behind it. The bigger the block, the more standards you have to buy.</p>
    <div class="subj" role="group" aria-label="Paid standards by subject">${groupsS.map(g => `<button type="button" class="subj-b" data-k="${g.k}" aria-expanded="false" style="flex-grow:${g.list.length};flex-basis:${Math.round(96 + g.list.length * 3.2)}px;max-width:${Math.round((96 + g.list.length * 3.2) * 1.8)}px">${g.icon}<b>${g.list.length}</b><span>${esc(g.label)}</span></button>`).join('')}</div>
    <div id="subj-list" class="subj-list" aria-live="polite"></div>
    <p class="fine">Subjects are our own grouping, from each standard's title. Names, sellers, editions and prices for all of them are on the <a href="standards.html">Mandatory standards</a> page.</p></div>` : '';
  const showSubj = k => { const g = groupsS.find(x => x.k === k), box = $('#subj-list'); document.querySelectorAll('.subj-b').forEach(b => b.setAttribute('aria-expanded', b.dataset.k === k));
    box.innerHTML = g ? `<h3>${g.icon}${esc(g.label)}: ${g.list.length} paid standards</h3><ul>${g.list.map(d => `<li><a href="standards.html?q=${encodeURIComponent(d.number)}">${esc(d.title)}</a><small>${esc(d.number)} · ${esc(d.publisher_name || d.publisher)}${d.price ? ` · ${esc(d.price)}` : ''}</small></li>`).join('')}</ul>` : ''; };
  // ---- the diagram
  const W = 1200, X = i => 168 + i * 82, BUS = 138, PAY = 116, FY = 176;
  const wrap = (t, n) => t.split(' ').reduce((a, w) => { const l = a[a.length - 1]; (l && (l + ' ' + w).length <= n) ? a[a.length - 1] = l + ' ' + w : a.push(w); return a; }, []);
  const lines = (t, x, y, n, cls) => `<text class="${cls || ''}" x="${x}" y="${y}">${wrap(t, n).map((l, i) => `<tspan x="${x}" dy="${i ? 11.5 : 0}">${esc(l)}</tspan>`).join('')}</text>`;
  const pill = (x, y, s, short) => { const t = short || sh(s), w = t.length * 5.1 + 22; return `<g class="pl st-${s}"><rect x="${x - w / 2}" y="${y - 9}" width="${w}" height="14" rx="7"/><text x="${x - w / 2 + 9}" y="${y + 1.5}" class="sy">${SYM[s]}</text><text x="${x + 5}" y="${y + 1.5}">${esc(t)}</text></g>`; };
  let s = `<svg viewBox="0 0 ${W} 480" role="img" aria-labelledby="treeT"><title id="treeT">Tree of building codes in Canada. The national codes are free. The standards they make mandatory are paid, and that paywall reaches every province and territory. Details are in the list below.</title>`;
  // trunk and paywall lines first, so nodes sit on top
  s += `<path class="ln draw" d="M430 86V${BUS}M${X(0)} ${BUS}H${X(12)}${ORDER.map((c, i) => `M${X(i)} ${BUS}V${FY - 14}`).join('')}"/>`;
  s += `<path class="ln" d="M590 52H800"/><text class="cap" x="695" y="45">make mandatory</text>`;
  s += `<path class="pay" d="M965 86V${PAY}M${X(12) + 20} ${PAY}H${X(0) + 20}${ORDER.map((c, i) => `M${X(i) + 20} ${PAY}V${FY - 19}`).join('')}"/>`;
  s += `<text class="pay-t" x="975" y="${PAY - 12}">the paywall is inherited</text>`;
  // root and standards
  s += `<g class="nd"><rect class="bx st-free" x="270" y="18" width="320" height="68" rx="10"/><image href="assets/flags/ca.png" x="284" y="30" width="40" height="20"/><text class="h" x="334" y="46">Canada</text><text class="sm" x="284" y="68">National building, fire, plumbing and energy codes</text>${pill(540, 40, 'free')}</g>`;
  s += `<g class="nd"><rect class="bx st-paid" x="800" y="18" width="330" height="68" rx="10"/><text class="h" x="816" y="46">Mandatory standards</text><text class="sm" x="816" y="68">${paid.length ? `${paid.length} of ${std.length} are sold, not published` : 'Wiring, sprinklers, fire alarms, materials, testing'}</text>${pill(1085, 40, 'paid')}</g>`;
  ORDER.forEach((c, i) => {
    const x = X(i), p = place[c], w = worst(p.docs), ks = kids(c), gs = groups(c);
    s += `<a href="#t-${c}" class="nd pv"><rect class="ring st-${w}" x="${x - 25}" y="${FY - 14}" width="50" height="28" rx="5"/><image href="assets/flags/${c.toLowerCase()}.png" x="${x - 21}" y="${FY - 10.5}" width="42" height="21" preserveAspectRatio="xMidYMid slice"/>
      <circle class="dollar" cx="${x + 20}" cy="${FY - 19}" r="7"/><text class="dollar-t" x="${x + 20}" y="${FY - 15.5}">$</text>
      ${lines(name(c), x, FY + 30, 13, 'nm')}${pill(x, FY + 30 + wrap(name(c), 13).length * 11.5 + 4, w)}</a>`;
    let y = FY + 30 + wrap(name(c), 13).length * 11.5 + 12;
    [...ks.map(k => ({ t: k.name, st: worst(k.docs) })), ...gs.map(g => ({ t: `${g.n} local by-laws`, st: gworst(g), g }))].forEach((k, n) => {
      const ky = 306 + n * 66;
      if (k.g) { const ty = tallyOf(k.g), tot = ty.reduce((m, [, v]) => m + v, 0); let bx = x - 32;
        s += `<path class="ln thin" d="M${x} ${y}V${ky - 8}"/><a href="#bylaws-${c}" class="nd"><title>See all ${k.g.n} on the map</title>${ty.map(([st, v]) => { const w = 64 * v / tot, r = `<rect class="bseg st-${st}" x="${bx.toFixed(1)}" y="${ky - 6}" width="${w.toFixed(1)}" height="11"/>`; bx += w; return r; }).join('')}<rect class="segbox" x="${x - 32}" y="${ky - 6}" width="64" height="11" rx="2"/>${lines(k.t, x, ky + 20, 14, 'nm sm2')}${ty.map(([st, v], i) => `<text class="cnt st-${st}" x="${x}" y="${ky + 20 + wrap(k.t, 14).length * 11.5 + 1 + i * 11}">${v} ${esc(sh(st))}</text>`).join('')}<text class="cnt onmap" x="${x}" y="${ky + 20 + wrap(k.t, 14).length * 11.5 + 3 + ty.length * 11}">see them on the map</text></a>`;
        y = ky + 60; return; }
      s += `<path class="ln thin" d="M${x} ${y}V${ky - 8}"/><a href="#t-${c}" class="nd"><circle class="city st-${k.st}" cx="${x}" cy="${ky}" r="7"/>${lines(k.t, x, ky + 20, 14, 'nm sm2')}${pill(x, ky + 20 + wrap(k.t, 14).length * 11.5 + 2, k.st)}</a>`;
      y = ky + 20 + wrap(k.t, 14).length * 11.5 + 10;
    });
  });
  s += `<text class="lvl" x="8" y="48">National</text><text class="lvl" x="8" y="${FY - 2}"><tspan x="8">Provinces and</tspan><tspan x="8" dy="12">territories</tspan></text><text class="lvl" x="8" y="304"><tspan x="8">Cities and</tspan><tspan x="8" dy="12">regions</tspan></text></svg>`;
  $('#tree-svg').innerHTML = s;

  // ---- the same tree drawn top to bottom, for narrow screens
  const vp = st => `<span class="vp st-${st}"><i aria-hidden="true">${SYM[st]}</i>${esc(sh(st))}</span>`;
  $('#tree-v').innerHTML = `<a class="vroot st-free" href="#t-CA"><span class="flagged">${flag('CA')}<b>Canada</b></span>${vp('free')}<small>National building, fire, plumbing and energy codes</small></a>
    <a class="vroot st-paid" href="#t-standards"><b>Mandatory standards</b>${vp('paid')}<small>The national codes make these law. They are sold, and every province and territory inherits the paywall.</small></a>
    <ul class="vlist">${ORDER.map(c => {
      const sub = [...kids(c).map(k => ({ t: k.name, st: worst(k.docs) })), ...groups(c).map(g => ({ t: `${g.n} local by-laws`, g }))];
      return `<li><a href="#t-${c}" class="vrow"><span class="flagged">${flag(c)}<b>${esc(name(c))}</b></span>${vp(worst(place[c].docs))}<span class="vp st-paid inh" title="Inherits the paid standards"><i aria-hidden="true">$</i>standards</span></a>
        ${sub.length ? `<ul>${sub.map(k => k.g ? `<li><a href="#bylaws-${c}" class="vrow"><span>${esc(k.t)}</span>${tallyOf(k.g).map(([st, v]) => `<span class="vp st-${st}"><i aria-hidden="true">${SYM[st]}</i>${v} ${esc(sh(st))}</span>`).join('')}<span class="onmap">see them on the map</span></a></li>` : `<li><a href="#t-${c}" class="vrow"><span>${esc(k.t)}</span>${vp(k.st)}</a></li>`).join('')}</ul>` : ''}</li>`; }).join('')}</ul>`;

  // ---- the cards
  const bug = d => d.bug ? ` <a class="pill" href="bugs.html#${d.bug}">${d.bug}</a>` : '';
  const row = d => `<li class="tdoc st-${d.status}"><i class="sym" aria-hidden="true">${SYM[d.status]}</i><div><b>${d.url ? `<a href="${esc(d.url)}" rel="noopener">${esc(d.name)}</a>` : esc(d.name)}</b> ${badge(d.status)}${bug(d)}${d.why ? `<br><small>${esc(d.why)}</small>` : ''}</div></li>`;
  const inherited = `<li class="tdoc st-paid inh"><i class="sym" aria-hidden="true">$</i><div><b><a href="#t-standards">Mandatory standards</a></b> ${badge('paid')}<br><small>Inherited from the national codes.</small></div></li>`;
  $('#tree-top').innerHTML = `<article class="tcard st-free" id="t-CA"><h3><span class="flagged">${flag('CA')}Canada</span></h3><p class="muted">The national codes are models. They become law when a province or territory adopts them.</p><ul class="docs">${place.CA.docs.map(row).join('')}</ul></article>
    <article class="tcard st-paid" id="t-standards"><h3>${esc(tree.standards.name)}</h3><p class="muted">${esc(tree.standards.plain)}</p><ul class="docs">${tree.standards.docs.map(row).join('')}</ul>${paid.length ? `<p class="more"><a href="#paid-standards">See all ${paid.length} paid standards, by name</a></p>` : ''}</article>`;
  if ($('#paid-host')) { $('#paid-host').innerHTML = paidList;
    $('#paid-host').addEventListener('click', e => { const b = e.target.closest('.subj-b'); if (!b) return; const open = b.getAttribute('aria-expanded') === 'true'; showSubj(open ? '' : b.dataset.k); if (!open) $('#subj-list').scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }); }
  $('#tree-cards').innerHTML = ORDER.map(c => {
    const p = place[c], ks = kids(c), gs = groups(c), n = direct(c), j = jur[c] || {};
    const sub = [...ks.map(k => `<li><b>${esc(k.name)}</b><ul class="docs">${k.docs.map(row).join('')}</ul></li>`),
      ...gs.map(g => { const seen = new Set(), ch = (g.checked || []).filter(d => { const k = norm(d.town || d.name); return seen.has(k) ? false : seen.add(k); });
        return `<li><p class="grp"><b>${g.n} ${esc(g.label)}</b></p><p class="grp-n">${tallyOf(g).map(([k, v]) => `<span class="st st-${k}"><i aria-hidden="true">${SYM[k]}</i>${v} ${esc(sh(k))}</span>`).join(' ')}</p><p class="more"><a href="#bylaws-${c}">See all ${g.n} on the map</a></p>${ch.length ? `<details class="checked"><summary>List the ${ch.length} by-laws</summary><ul class="docs">${ch.map(row).join('')}</ul></details>` : ''}</li>`; }),
      ...(n ? [`<li class="muted">${n} ${n === 1 ? 'municipality applies' : 'municipalities apply'} the ${c === 'YT' || c === 'NT' || c === 'NU' ? 'territorial' : 'provincial'} code directly.</li>`] : [])];
    return `<article class="tcard st-${worst(p.docs)}" id="t-${c}"><h3><span class="flagged">${flag(c)}${esc(name(c))}</span></h3>
      ${j.nbc ? `<p class="muted">Building code in force: ${esc(j.nbc)}</p>` : ''}<ul class="docs">${p.docs.map(row).join('')}${inherited}</ul>
      ${sub.length ? `<p class="lbl">Cities and regions</p><ul class="branch">${sub.join('')}</ul>` : ''}
      <p class="more"><a href="find.html#${c}">How to find and read this code</a></p></article>`;
  }).join('');
  if (location.hash) { const el = document.getElementById(location.hash.slice(1)); if (el) el.scrollIntoView(); }
})();
