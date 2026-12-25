// Local rules database page: every town construction by-law, rule by rule: what it requires, the numbers, the article.
// Data: data/local-rules/subjects.json (the subjects), towns.json (what each by-law sets), compare.json (which rules were
// re-read against the by-law text, and the model clause on the same subject), template.json (the model by-law).
// compare.json also holds a good/bad/bug verdict per rule. The page does not show verdicts (Sam, Dec 24 2026: labels are
// reductive); the data stays so they can be brought back. Built by tools/build_local_rules.py and build_template_compare.py.
(async () => {
  const $ = s => document.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const get = u => fetch(u).then(r => r.json());
  const [sub, db, cmp, tpl] = await Promise.all(['subjects', 'towns', 'compare', 'template'].map(n => get(`data/local-rules/${n}.json`)));
  const S = sub.subjects, G = sub.groups, T = db.towns, C = cmp.towns, keys = Object.keys(T);
  const SUBJ = Object.fromEntries(S.map(s => [s.id, s]));
  const CL = Object.fromEntries(tpl.parts.flatMap(p => p.clauses).map(c => [c.id, c]));
  const readK = keys.filter(k => C[k]).sort((a, b) => T[a].town.localeCompare(T[b].town, 'fr'));
  const full = keys.filter(k => T[k].read === 'full');
  const PROV = { QC: 'Quebec', NL: 'Newfoundland and Labrador' };
  const fmt = n => n == null ? '' : (Math.round(n * 100) / 100).toLocaleString('en-CA');
  const nf = n => n.toLocaleString('en-CA');

  const townLink = k => `<a href="#town=${encodeURIComponent(k)}">${esc(T[k].town)}</a>${T[k].url ? ` <a class="lr-src" href="${esc(T[k].url)}" rel="noopener" title="Read the by-law of ${esc(T[k].town)}" aria-label="By-law of ${esc(T[k].town)}">by-law</a>` : ''}`;
  const clauseLink = id => CL[id] ? `<a href="template.html#${id}" title="${esc(CL[id].title)}">${id}</a>` : '';
  const clauseOf = {}; tpl.parts.forEach(p => p.clauses.forEach(cl => (cl.subjects || []).forEach(s => { clauseOf[s] = clauseOf[s] || cl.id; })));
  readK.forEach(k => C[k].f.forEach(f => { if (f.c && !clauseOf[f.s]) clauseOf[f.s] = f.c; }));
  // which rules were read a second time against the by-law text: key "subject|index" per town
  const CK = {}; readK.forEach(k => { CK[k] = {}; C[k].f.forEach(f => { if (f.ck) CK[k][f.s + '|' + f.i] = f.ck; }); });
  const nRules = k => Object.values(T[k].rules).reduce((n, a) => n + a.length, 0) + T[k].other.length;
  const RR = k => T[k] && T[k].reread;   // the whole by-law was re-read from its full text
  const nCk = k => RR(k) ? nRules(k) : Object.keys(CK[k] || {}).length;
  const ckOf = (k, sid, i, it) => RR(k) ? { r: 'full', q: it.q } : CK[k][sid + '|' + i];
  const art = it => it.art ? ` <span class="muted">(${/^\d/.test(it.art) ? 'art. ' : ''}${esc(it.art)})</span>` : '';

  // ---------- headline numbers ----------
  const c = db.counts, ck = cmp.checked || { towns: [], confirmed: 0, corrected: 0 };
  $('#lr-sum').innerHTML = [
    [cmp.read, 'town by-laws read', `${c.full} read in full and ${c.part} in part, out of ${nf(c.towns)} towns that write their own. ${nf(c.none)} could not be read: the text is a scan, the site blocks reading, the link we found is the wrong by-law, or the town publishes none online.`],
    [c.rules + c.other, 'rules recorded', `Each with the article it comes from, filed under ${S.length} subjects. ${nf(c.other)} more fit no subject and are listed under each town.`],
    [ck.confirmed + ck.corrected + (c.reread_rules || 0), 'rules re-read against the text', `${c.reread || 0} ${c.reread === 1 ? 'by-law' : 'by-laws'} re-read whole, every rule with a quote (${nf(c.reread_rules || 0)} rules). In ${ck.towns.length} more towns single rules were re-read: ${nf(ck.confirmed)} confirmed, ${nf(ck.corrected)} corrected. Every other rule comes from one automatic reading.`]]
    .map(([v, l, t]) => `<div class="stat"><b>${nf(v)}</b><span>${l}</span><small>${t}</small></div>`).join('');
  const nClauses = Object.keys(CL).length, nMenu = tpl.parts.find(p => p.id === 'M').clauses.length;
  $('#lr-model').innerHTML = `The by-laws repeat the same chapters with different numbers. We wrote the text they could share: <b>${nClauses - nMenu} clauses</b> in plain words, each with its reason and one value, plus a menu of <b>${nMenu} local options</b>. Beside each town rule below you can see what the model says on the same subject.`;
  if ($('#lr-ckn')) $('#lr-ckn').textContent = ck.towns.length;
  if ($('#lr-rrn')) { $('#lr-rrn').textContent = c.reread || 0; $('#lr-rrr').textContent = nf(c.reread_rules || 0); }
  if ($('#lr-ckx')) { $('#lr-ckx').textContent = ck.corrected; $('#lr-ckt').textContent = ck.corrected + ck.confirmed; }

  // ---------- one town ----------
  const pick = $('#lr-town');
  pick.innerHTML = '<option value="">Pick a town</option>' + keys.slice().sort((a, b) => T[a].town.localeCompare(T[b].town, 'fr')).map(k => `<option value="${esc(k)}">${esc(T[k].town)} (${esc(PROV[T[k].prov] || T[k].prov)})${C[k] ? '' : ': not read yet'}</option>`).join('');
  // the second reading: a rule re-read against the by-law text, with a short quote from it. Sentences about labels are left out.
  const plain = note => String(note || '').split(/(?<=\.)\s+/).filter(x => !/\blabel/i.test(x)).join(' ');
  const reread = k2 => !k2 ? '' : `<p class="lr-fw lr-ck"><b>${k2.r === 'full' ? 'The by-law says' : (k2.r === 'corrected' ? 'Corrected' : 'Confirmed') + ' on a second reading of the by-law'}</b>${k2.q ? `: <q lang="${/[éèàçù]|\bLes?\b|\bTout\b/.test(k2.q) ? 'fr' : 'en'}">${esc(k2.q)}${/[.!?]$/.test(k2.q) ? '' : '…'}</q>.` : '.'}${plain(k2.note) ? ` ${esc(plain(k2.note))}` : ''}</p>`;
  const model = sid => { const cl = CL[clauseOf[sid]]; return cl ? `<p class="lr-fw">Model by-law, clause ${clauseLink(cl.id)}: ${esc(cl.default)}</p>` : ''; };
  const rule = (k, sid, it, i, withModel) => `<li class="lr-f ${ckOf(k, sid, i, it) ? 'vd-same' : 'vd-adds'}"><div class="lr-fh"><b>${esc(SUBJ[sid] ? SUBJ[sid].name : 'Other rule')}</b></div>
      <p class="lr-fv">${esc(it.v)}${art(it)}</p>${reread(ckOf(k, sid, i, it))}${withModel && i === 0 ? model(sid) : ''}</li>`;
  const townHtml = (k, short) => {
    const t = T[k]; if (!t) return '';
    const head = `<h3>${window.BCFlag ? `<span class="flagged">${BCFlag(t.prov, 1)}<span>${esc(t.town)}</span></span>` : esc(t.town)}</h3>
      <p class="fine">${esc(t.title)}${t.adopted ? `, ${esc(t.adopted)}` : ''}. <a href="${esc(t.url)}" rel="noopener">Read the by-law</a>.`;
    if (!C[k]) return `<div class="box info">${head} ${t.read === 'none' ? 'We could not read this by-law' + (t.reason ? ': ' + esc(t.reason) : '') + '.' : 'Not read yet.'}</p></div>`;
    const o = C[k], n = nRules(k), nc = nCk(k);
    const how = RR(k) ? `All ${n} rules below were read from the full text of the by-law on ${esc(t.reread.on)}, article by article, and each carries a quote from it${t.first ? ` (the first automatic reading had recorded ${t.first})` : ''}. The reading was done by an AI model, not a person.${t.reread.notes ? ' ' + esc(t.reread.notes) : ''}` : o.ck && o.ck.unread ? esc(o.ck.unread) : nc ? `${nc} of its ${n} rules ${nc > 1 ? 'were' : 'was'} read a second time against the by-law text on ${esc(ck.as_of)}${o.ck ? ` (${esc(o.ck.doc)})` : ''}; ${nc > 1 ? 'they carry' : 'it carries'} a quote. The rest come from one automatic reading that nobody has checked yet.` : 'These summaries come from one automatic reading of the by-law that nobody has checked against the text yet.';
    const groups = Object.entries(G).map(([g, name]) => { const ss = S.filter(x => x.group === g && t.rules[x.id]); return ss.length ? `<h4 class="lr-kh vd-same">${esc(name)}</h4><ul class="lr-fl">${ss.map(x => t.rules[x.id].map((it, i) => rule(k, x.id, it, i, !short)).join('')).join('')}</ul>` : ''; }).join('');
    const other = t.other.length ? `<details class="lr-more"${short ? '' : ' open'}><summary>Other rules (${t.other.length})</summary><ul class="lr-fl">${t.other.map((it, i) => `<li class="lr-f ${ckOf(k, 'other', i, it) ? 'vd-same' : 'vd-adds'}"><p class="lr-fv">${esc(it.v)}${art(it)}</p>${reread(ckOf(k, 'other', i, it))}</li>`).join('')}</ul></details>` : '';
    if (short) return `${head}</p><p><b>${n}</b> rules recorded${nc ? `, <b>${nc}</b> re-read against the text` : ''}.</p>${groups}<p class="more"><a href="#town=${encodeURIComponent(k)}">${esc(t.town)} in full, with the model by-law beside each rule</a></p>`;
    return `<div class="box info lr-town">${head} ${t.read === 'part' ? 'Read in part' + (t.reason ? ': ' + esc(t.reason) : '') + '.' : 'Read in full.'}</p><p class="fine lr-auto">${how}</p>
      ${groups || '<p>We recorded no rule on our subjects in this by-law.</p>'}${other}</div>`;
  };
  const showTown = (k, scroll) => { pick.value = T[k] ? k : ''; $('#lr-one').innerHTML = townHtml(k); if (scroll && T[k]) $('#one').scrollIntoView(); };

  // ---------- every town, one row each ----------
  let sort = 'name';
  const SORTS = [['name', 'By name'], ['rules', 'Most rules'], ['ck', 'Re-read first']];
  $('#lr-sort').innerHTML = SORTS.map(([v, l]) => `<button type="button" data-v="${v}" aria-pressed="${v === sort}">${l}</button>`).join('');
  const groupsOf = k => Object.entries(G).map(([g, name]) => [name, S.filter(x => x.group === g && T[k].rules[x.id]).length]).filter(x => x[1]);
  const drawTowns = () => {
    const rows = readK.slice().sort((a, b) => sort === 'name' ? 0 : sort === 'rules' ? nRules(b) - nRules(a) : nCk(b) - nCk(a) || nRules(b) - nRules(a));
    $('#lr-towns').innerHTML = `<div class="table-wrap"><table class="lr-tt"><thead><tr><th>Town</th><th>By-law</th><th>Rules recorded</th><th>What they cover</th><th>Re-read against the text</th></tr></thead><tbody>${rows.map(k => `<tr><td>${townLink(k)}${T[k].read === 'part' ? ' <small class="muted">(read in part)</small>' : ''}</td><td><small>${esc(T[k].title)}${T[k].adopted ? `, ${esc(T[k].adopted)}` : ''}</small></td><td><b>${nRules(k)}</b></td><td><small>${groupsOf(k).map(([g, n]) => `${esc(g)} (${n})`).join(', ')}</small></td><td>${RR(k) ? '<b>whole by-law</b>' : nCk(k) ? `<b>${nCk(k)}</b> <small class="muted">${nCk(k) > 1 ? 'rules' : 'rule'}</small>` : '<span class="muted">not yet</span>'}</td></tr>`).join('')}</tbody></table></div>`;
  };
  $('#lr-sort').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; sort = b.dataset.v; $('#lr-sort').querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b)); drawTowns(); });
  drawTowns();

  // ---------- every subject ----------
  const UNIT = { count: '', h: 'hours', year: '' }, unit = u => UNIT[u] ?? u;
  const stat = S.map(s => {
    const has = readK.filter(k => T[k].rules[s.id]);
    const silent = full.filter(k => !T[k].rules[s.id]);
    const num = k => (T[k].rules[s.id].find(i => i.n != null) || {}).n;
    const vals = [...new Set(has.map(num).filter(n => n != null))].sort((a, b) => a - b);
    return { s, has, silent, vals, num };
  });
  let grp = 'all', onlyClause = '';
  $('#lr-groups').innerHTML = [['all', 'All subjects'], ...Object.entries(G)].map(([v, l]) => `<button type="button" data-v="${v}" aria-pressed="${v === grp}">${esc(l)}</button>`).join('');
  const drawSubjects = () => {
    const rows = stat.filter(x => onlyClause ? clauseOf[x.s.id] === onlyClause : grp === 'all' || x.s.group === grp).sort((a, b) => b.has.length - a.has.length);
    $('#lr-subjects').innerHTML = (onlyClause ? `<p class="box info">Subjects under clause <b>${clauseLink(onlyClause)}</b> of the model by-law: ${esc(CL[onlyClause].title)}. <a href="#subjects" id="lr-allsub">Show every subject</a></p>` : '') +
      `<div class="table-wrap"><table class="lr-st"><thead><tr><th>Subject</th><th>Towns that set it</th><th>The values they use</th><th>The model by-law says</th></tr></thead><tbody>${rows.map(x => {
        const cl = CL[clauseOf[x.s.id]];
        return `<tr><td><button type="button" class="lr-open" data-s="${x.s.id}" aria-expanded="false">${esc(x.s.name)}</button><br><small class="muted">${esc(x.s.aim)}</small></td>
      <td><b>${x.has.length}</b> <small class="muted">of ${readK.length}${x.silent.length ? `, ${x.silent.length} silent` : ''}</small></td>
      <td><small>${x.vals.length >= 2 ? `${x.vals.length} different values, ${fmt(x.vals[0])} to ${fmt(x.vals[x.vals.length - 1])} ${esc(unit(x.s.unit))}` : x.vals.length === 1 ? `${fmt(x.vals[0])} ${esc(unit(x.s.unit))}` : 'In words; open to read them'}</small></td>
      <td><small>${cl ? `<b>${clauseLink(cl.id)}</b> ${esc(cl.default)}` : 'Nothing: ' + esc(x.s.national.charAt(0).toLowerCase() + x.s.national.slice(1))}</small></td></tr>
      <tr class="lr-detail" id="lr-d-${x.s.id}" hidden><td colspan="4"></td></tr>`; }).join('')}</tbody></table></div>`;
  };
  const townList = x => {
    const rows = x.has.slice().sort((a, b) => (x.num(a) ?? Infinity) - (x.num(b) ?? Infinity) || T[a].town.localeCompare(T[b].town, 'fr'));
    return `<p class="fine">What the national code does: ${esc(x.s.national)}.${x.silent.length ? ` Silent in ${x.silent.length}: ${x.silent.map(k => esc(T[k].town)).join(', ')}.` : ''}</p>
      <ul class="lr-vals">${rows.map(k => `<li class="${(RR(k) || CK[k][x.s.id + '|0']) ? 'vd-same' : 'vd-adds'}">${townLink(k)}${(RR(k) || CK[k][x.s.id + '|0']) ? ' <span class="muted" title="Re-read against the by-law text">✓ re-read</span>' : ''}<br>${T[k].rules[x.s.id].map(i => `${esc(i.v)}${art(i)}`).join(' ')}</li>`).join('')}</ul>`;
  };
  const openSubject = id => { const b = document.querySelector(`.lr-open[data-s="${id}"]`), row = $('#lr-d-' + id); if (!b || !row) return; if (!row.dataset.done) { row.firstElementChild.innerHTML = townList(stat.find(x => x.s.id === id)); row.dataset.done = 1; } row.hidden = false; b.setAttribute('aria-expanded', 'true'); };
  $('#lr-subjects').addEventListener('click', e => {
    if (e.target.id === 'lr-allsub') { onlyClause = ''; drawSubjects(); return; }
    const b = e.target.closest('.lr-open'); if (!b) return;
    if (b.getAttribute('aria-expanded') === 'true') { $('#lr-d-' + b.dataset.s).hidden = true; b.setAttribute('aria-expanded', 'false'); } else openSubject(b.dataset.s);
  });
  $('#lr-groups').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; grp = b.dataset.v; onlyClause = ''; $('#lr-groups').querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b)); drawSubjects(); });
  drawSubjects();

  // ---------- why the rules differ ----------
  const st = id => stat.find(x => x.s.id === id), n = id => st(id).has.length;
  const top = stat.slice().sort((a, b) => b.has.length - a.has.length).slice(0, 5);
  $('#lr-analysis').innerHTML = `
    <p><b>One template, copied town by town.</b> Of the ${readK.length} by-laws read, ${top.map(x => `${x.has.length} have a rule on ${esc(x.s.name.toLowerCase())}`).join(', ')}. Rules this common are provincial rules written out again in every town. They make up Parts C and D of the <a href="template.html">model by-law</a>.</p>
    <p><b>Same subject, different numbers.</b> The fence around an open excavation takes ${st('excavation-fence').vals.length} heights, from ${fmt(st('excavation-fence').vals[0])} m to ${fmt(st('excavation-fence').vals.slice(-1)[0])} m. The size above which a shed or garage needs a real foundation takes ${st('accessory-foundation').vals.length} values, from ${fmt(st('accessory-foundation').vals[0])} m² to ${fmt(st('accessory-foundation').vals.slice(-1)[0])} m². Footings must be ${fmt(st('foundation-depth').vals[0])} m to ${fmt(st('foundation-depth').vals.slice(-1)[0])} m deep depending on the town. The model picks one value for each and says where it comes from.</p>
    <p><b>Rules the national code already has, written out again.</b> ${n('smoke-alarms')} by-laws restate smoke-alarm rules, ${n('bedroom-window')} the bedroom escape window, ${n('co-alarms')} carbon monoxide alarms and ${n('guards')} guard heights. Each copy can only agree with the code or contradict it, and when the code changes it goes stale.</p>
    <p><b>Most subjects are left open by most towns.</b> Of the ${stat.length} subjects we track, ${stat.filter(x => x.has.length * 2 < readK.length).length} are set by fewer than half of the ${readK.length} by-laws read. On those, a builder moving one town over can meet a rule that simply does not exist next door.</p>
    <p><b>Block foundation bans point to a national code bug.</b> ${(cmp.block_gap || []).length} towns rule out concrete block or allow only poured concrete. The national code still lets plain, unreinforced block hold back shallow soil, and that is how block basements crack and leak, so the towns are answering a real problem. The fix belongs in the national code (<a href="bugs.html#CA-037">bug CA-037</a>): require reinforced block wherever it holds back soil, and the town rules are no longer needed.</p>
    <p><b>Summaries are not the by-law.</b> When we read ${ck.towns.length} towns a second time, ${ck.corrected} of the ${ck.corrected + ck.confirmed} rules we checked needed a correction: a rule for industrial buildings filed as a rule for houses, a rule that applies only in some zones, an exception left out. Read a town's own text before relying on a line here.</p>`;

  // ---------- the map ----------
  const host = $('#lr-map');
  const drawMap = async () => {
    const [map, bnd, muni] = await Promise.all(['data/map-canada.json', 'data/boundaries.json', 'data/municipalities.json'].map(u => get(u).catch(() => null)));
    if (!map || !muni) { host.innerHTML = '<p class="muted">The map could not be loaded. The table below has every town.</p>'; return; }
    const areas = (bnd && bnd.places) || {}, AS = (bnd && bnd.scale) || 1000;
    const norm = s => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const pr = map.projection, rad = Math.PI / 180, W = map.width, H = map.height;
    const project = (lon, lat) => { const r = pr.F / Math.pow(Math.tan(Math.PI / 4 + lat * rad / 2), pr.n), t = pr.n * (lon - pr.origin[0]) * rad; return [r * Math.sin(t) * pr.k + pr.tx, -(pr.r0 - r * Math.cos(t)) * pr.k + pr.ty]; };
    const pts = [];
    muni.places.forEach(m => { const k = m.prov + '|' + norm(m.name); if (!T[k]) return; const [x, y] = project(m.lon, m.lat); pts.push({ k, id: m.id, x, y, read: !!C[k] }); });
    const seen = pts.filter(p => p.read);
    const box = list => { const xs = list.map(p => p.x), ys = list.map(p => p.y); let x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys); const pad = Math.max(10, (x1 - x0) * .07); x0 -= pad; x1 += pad; y0 -= pad; y1 += pad; const w = Math.max(x1 - x0, (y1 - y0) * W / H), h = w * H / W; return [(x0 + x1) / 2 - w / 2, (y0 + y1) / 2 - h / 2, w, h]; };
    const south = seen.filter(p => p.k.startsWith('QC') && p.y > 560);
    const VIEWS = [['qc', 'Southern Quebec', box(south.length > 5 ? south : seen)], ['all', 'Quebec and Newfoundland and Labrador', box(pts)], ['nl', 'Newfoundland and Labrador', box(pts.filter(p => p.k.startsWith('NL')))]];
    let vb = VIEWS[0][2].slice(), sel = '';
    host.innerHTML = `<div class="bl-bar">
        <div class="seg-btns" id="lm-view" role="group" aria-label="Area shown">${VIEWS.map(([v, l], i) => `<button type="button" data-v="${v}" aria-pressed="${!i}">${l}</button>`).join('')}</div>
        <span class="bl-pm"><button type="button" id="lm-in" aria-label="Zoom in">+</button><button type="button" id="lm-out" aria-label="Zoom out">−</button></span>
      </div>
      <p class="lm-legend" id="lm-legend"></p>
      <div class="bl-body">
        <div class="bl-stage"><svg class="lm" viewBox="${vb.join(' ')}" role="img" aria-label="Map of the towns whose construction by-law we read">
          <g class="bl-land">${map.regions.map(r => `<path d="${r.d}"/>`).join('')}</g>
          <g class="lm-areas" transform="scale(${1 / AS})">${pts.map((p, i) => areas[p.id] ? `<path data-i="${i}" d="${areas[p.id].d}"/>` : '').join('')}</g>
          <g class="lm-dots">${pts.map((p, i) => `<circle data-i="${i}" cx="${p.x.toFixed(2)}" cy="${p.y.toFixed(2)}" r="1"/>`).join('')}</g>
          <g class="bl-names"></g>
        </svg></div>
        <aside class="bl-panel" id="lm-panel" aria-live="polite"></aside>
      </div>
      <p class="fine">Each shape is a town that writes its own construction by-law. Scroll or pinch to zoom, drag to move, click a town for its rules. Boundaries: Statistics Canada, 2016 census subdivisions, via geoBoundaries.</p>`;
    const svg = host.querySelector('svg'), panel = $('#lm-panel'), shapes = [...host.querySelectorAll('.lm-areas path')], dots = [...host.querySelectorAll('.lm-dots circle')], namesG = host.querySelector('.bl-names');
    const size = p => { const a = areas[p.id]; return a ? Math.max(a.bb[2] - a.bb[0], a.bb[3] - a.bb[1]) : 0; };
    const upp = () => vb[2] / (svg.clientWidth || 760);
    const paint = () => {
      [...shapes, ...dots].forEach(el => { const p = pts[+el.dataset.i], v = !p.read ? -1 : nCk(p.k) ? 1 : 0;
        el.setAttribute('class', (v < 0 ? 'unread' : v === 0 ? 'zero' : 'vd-same') + (p.k === sel ? ' on' : '')); el.style.setProperty('--o', v > 0 ? '.6' : ''); });
      const have = seen.filter(p => nCk(p.k)).length;
      $('#lm-legend').innerHTML = `<span class="lm-key vd-same"><i></i><b>${have}</b> towns read, with rules re-read against the text</span><span class="lm-key zero"><i></i><b>${seen.length - have}</b> read once, automatically</span><span class="lm-key unread"><i></i><b>${pts.length - seen.length}</b> not read yet</span>`;
    };
    const names = () => { const u = upp(); if (vb[2] > 260) { namesG.innerHTML = ''; return; } const put = [];
      for (const p of seen.filter(p => p.x > vb[0] && p.x < vb[0] + vb[2] && p.y > vb[1] && p.y < vb[1] + vb[3]).sort((a, b) => nRules(b.k) - nRules(a.k))) { if (put.length >= 30) break; const w = T[p.k].town.length * 6.5 * u; if (!put.some(o => Math.abs(o.y - p.y) < 15 * u && Math.abs(o.x - p.x) < (o.w + w) / 2 + 6 * u)) put.push({ x: p.x, y: p.y, w, name: T[p.k].town }); }
      namesG.innerHTML = put.map(o => `<text class="own" x="${o.x.toFixed(3)}" y="${(o.y - 8 * u).toFixed(3)}" font-size="${11.5 * u}" stroke-width="${3 * u}">${esc(o.name)}</text>`).join(''); };
    let nt = 0;
    const apply = () => { svg.setAttribute('viewBox', vb.map(v => v.toFixed(3)).join(' ')); const u = upp(); svg.style.setProperty('--k', vb[2] / W);
      dots.forEach(el => { const p = pts[+el.dataset.i]; el.setAttribute('r', (p.read ? 5 : 3) * u); el.style.display = size(p) > 12 * u ? 'none' : ''; }); clearTimeout(nt); nt = setTimeout(names, 80); };
    const clamp = b => { b[2] = Math.min(W, Math.max(1, b[2])); b[3] = b[2] * H / W; b[0] = Math.min(W - b[2], Math.max(0, b[0])); b[1] = Math.min(H - b[3], Math.max(0, b[1])); return b; };
    const zoomBy = (f, cx, cy) => { cx = cx ?? vb[0] + vb[2] / 2; cy = cy ?? vb[1] + vb[3] / 2; const w = vb[2] * f; return clamp([cx - (cx - vb[0]) * f, cy - (cy - vb[1]) * f, w, w * H / W]); };
    const intro = () => { panel.innerHTML = `<h3>${seen.length} towns read</h3><p>Click a town to see what its by-law requires, rule by rule, with the article each rule comes from.</p><p class="muted">Grey outlines are towns whose by-law we have not read yet.</p>`; };
    const select = k => { sel = k; paint(); panel.innerHTML = townHtml(k, true); };
    host.querySelector('#lm-view').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; host.querySelectorAll('#lm-view button').forEach(x => x.setAttribute('aria-pressed', x === b)); vb = clamp(VIEWS.find(v => v[0] === b.dataset.v)[2].slice()); apply(); });
    $('#lm-in').addEventListener('click', () => { vb = zoomBy(.6); apply(); });
    $('#lm-out').addEventListener('click', () => { vb = zoomBy(1.7); apply(); });
    const toMap = e => { const r = svg.getBoundingClientRect(); return [vb[0] + (e.clientX - r.left) / r.width * vb[2], vb[1] + (e.clientY - r.top) / r.height * vb[3]]; };
    const ptrs = new Map(); let moved = false, last = null, pinch = 0;
    svg.addEventListener('click', e => { if (moved) return; const el = e.target.closest('[data-i]'); if (el) select(pts[+el.dataset.i].k); });
    svg.addEventListener('pointerdown', e => { ptrs.set(e.pointerId, e); moved = false; last = [e.clientX, e.clientY]; pinch = 0; });
    svg.addEventListener('pointermove', e => { if (!ptrs.has(e.pointerId)) return; ptrs.set(e.pointerId, e); const r = svg.getBoundingClientRect();
      if (ptrs.size === 2) { const [a, b] = [...ptrs.values()], d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY); if (pinch) { const m = toMap({ clientX: (a.clientX + b.clientX) / 2, clientY: (a.clientY + b.clientY) / 2 }); vb = zoomBy(pinch / d, m[0], m[1]); apply(); } pinch = d; moved = true; return; }
      const dx = e.clientX - last[0], dy = e.clientY - last[1]; if (Math.abs(dx) + Math.abs(dy) < 4 && !moved) return; moved = true; svg.setPointerCapture(e.pointerId); last = [e.clientX, e.clientY]; vb = clamp([vb[0] - dx / r.width * vb[2], vb[1] - dy / r.height * vb[3], vb[2], vb[3]]); apply(); });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach(t => svg.addEventListener(t, e => { ptrs.delete(e.pointerId); pinch = 0; }));
    svg.addEventListener('wheel', e => { e.preventDefault(); const m = toMap(e); vb = zoomBy(Math.exp(Math.max(-.6, Math.min(.6, e.deltaY / 300))), m[0], m[1]); apply(); }, { passive: false });
    vb = clamp(vb); paint(); apply(); intro();
  };
  drawMap();

  // ---------- links: #town=KEY opens a town, #clause=ID lists the subjects under a model clause ----------
  pick.addEventListener('change', () => { location.hash = pick.value ? 'town=' + encodeURIComponent(pick.value) : ''; if (!pick.value) $('#lr-one').innerHTML = ''; });
  const fromHash = () => {
    let m = /town=([^&]+)/.exec(location.hash); if (m) return showTown(decodeURIComponent(m[1]), true);
    m = /clause=([A-Z]\d+)/.exec(location.hash); if (m && CL[m[1]]) { onlyClause = m[1]; drawSubjects(); stat.filter(x => clauseOf[x.s.id] === onlyClause).forEach(x => openSubject(x.s.id)); $('#subjects').scrollIntoView(); }
  };
  window.addEventListener('hashchange', fromHash); fromHash();
})();
