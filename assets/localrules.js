// Local rules database page: every town construction by-law, rule by rule, against the model by-law.
// Data: data/local-rules/subjects.json (the subjects), towns.json (what each by-law sets), compare.json (each rule against
// the model by-law, with a verdict), template.json (the model by-law). Built by tools/build_local_rules.py and build_template_compare.py.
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
  // the verdicts, in the order a reader should meet them
  const K = {
    bad: ['Bad idea', 'Bad ideas'], bug: ['Bug', 'Bugs'], good: ['Good idea', 'Good ideas'], option: ['On the model\'s menu', 'On the model\'s menu'],
    diff: ['Different number or detail', 'Different numbers or details'], copy: ['Repeats the code', 'Repeats the code'],
    same: ['In line with the model', 'In line with the model'], adds: ['Not in the model', 'Rules the model does not cover']
  };
  const FLAG = ['bad', 'bug', 'good'];
  const item = (k, f) => (f.s === 'other' ? T[k].other : T[k].rules[f.s])[f.i];
  // every verdict comes from a machine summary of the by-law; the chip says so on hover and each town name carries its by-law link
  const AUTO = 'From an automatic summary of the by-law. Nobody has checked it against the text yet.';
  const REREAD = 'From an automatic summary of the by-law, re-read against the text in a second reading.';
  const chip = (kind, txt, ck) => `<span class="vd vd-${kind}" title="${ck ? REREAD : AUTO}">${esc(txt || K[kind][0])}</span>`;
  const townLink = k => `<a href="#town=${encodeURIComponent(k)}">${esc(T[k].town)}</a>${T[k].url ? ` <a class="lr-src" href="${esc(T[k].url)}" rel="noopener" title="Read the by-law of ${esc(T[k].town)}" aria-label="By-law of ${esc(T[k].town)}">by-law</a>` : ''}`;
  const clauseLink = id => CL[id] ? `<a href="template.html#${id}" title="${esc(CL[id].title)}">${id}</a>` : '';

  // ---------- headline numbers ----------
  const tot = cmp.totals, judged = tot.same + tot.option + tot.good + tot.diff + tot.copy + tot.bad + tot.bug;
  const c = db.counts;
  $('#lr-sum').innerHTML = [
    [cmp.read, 'town by-laws compared', `${c.full} read in full and ${c.part} in part, out of ${nf(c.towns)} towns that write their own. ${c.not_yet ? `${nf(c.not_yet)} are still to read, and ` : ''}${nf(c.none)} could not be read: the text is a scan, the site blocks reading, the link we found is the wrong by-law, or the town publishes none online.`, ''],
    [Math.round(100 * (tot.same + tot.option + tot.good) / judged) + '%', 'of their rules fit the model', `${nf(tot.same + tot.option + tot.good)} of ${nf(judged)} rules on subjects the model covers say the same thing as a model clause or one of its options.`, ''],
    [cmp.towns_with.bad, 'towns with a bad idea', `${nf(tot.bad)} rules that ban what the code allows or go past it with no stated reason.`, 'bad'],
    [cmp.towns_with.bug, 'towns with a bug', `${nf(tot.bug)} rules that are out of date, overtaken by the code, or about looks.`, 'bug'],
    [cmp.towns_with.good, 'towns with a good idea', `${nf(tot.good)} local rules worth copying.`, 'good']]
    .map(([v, l, t, k]) => `<div class="stat${k ? ' vs-' + k : ''}"><b>${typeof v === 'number' ? nf(v) : v}</b><span>${l}</span><small>${t}</small></div>`).join('');
  const nClauses = Object.keys(CL).length, nMenu = tpl.parts.find(p => p.id === 'M').clauses.length;
  $('#lr-model').innerHTML = `The by-laws repeat the same chapters with different numbers. We wrote the text they could share: <b>${nClauses - nMenu} clauses</b> in plain words, each with its reason and one value, plus a menu of <b>${nMenu} local options</b>. Everything below measures each town against it.`;

  if ($('#lr-ckn') && cmp.checked) $('#lr-ckn').textContent = cmp.checked.towns.length;
  if ($('#lr-ckx') && cmp.checked) { $('#lr-ckx').textContent = cmp.checked.corrected; $('#lr-ckt').textContent = cmp.checked.corrected + cmp.checked.confirmed; }
  // ---------- one town ----------
  const pick = $('#lr-town');
  pick.innerHTML = '<option value="">Pick a town</option>' + keys.slice().sort((a, b) => T[a].town.localeCompare(T[b].town, 'fr')).map(k => `<option value="${esc(k)}">${esc(T[k].town)} (${esc(PROV[T[k].prov] || T[k].prov)})${C[k] ? '' : ': not read yet'}</option>`).join('');
  const counts = k => FLAG.filter(x => C[k].n[x]).map(x => chip(x, `${C[k].n[x]} ${K[x][C[k].n[x] > 1 ? 1 : 0].toLowerCase()}`)).join(' ');
  // the second reading: a flagged rule re-read against the by-law text, with a short quote from it
  const reread = ck => !ck ? '' : `<p class="lr-fw lr-ck"><b>${ck.r === 'corrected' ? 'Corrected' : 'Confirmed'} on a second reading</b>${ck.art ? ` of art. ${esc(ck.art)}` : ''}${ck.q ? `: <q lang="${/[éèàçù]|\bLes?\b|\bTout\b/.test(ck.q) ? 'fr' : 'en'}">${esc(ck.q)}${/[.!?]$/.test(ck.q) ? '' : '…'}</q>.` : '.'}${ck.note ? ` ${esc(ck.note)}` : ''}</p>`;
  const finding = (k, f, withSubject = true) => {
    const it = item(k, f), s = SUBJ[f.s];
    return `<li class="lr-f vd-${f.k}"><div class="lr-fh">${withSubject ? `<b>${esc(s ? s.name : 'Other rule')}</b> ` : ''}${f.tag ? chip(f.k, f.tag, f.ck) : ''}</div>
      <p class="lr-fv">${esc(it.v)}${it.art ? ` <span class="muted">(art. ${esc(it.art)})</span>` : ''}</p>
      ${f.why ? `<p class="lr-fw">${esc(f.why)}${f.c ? ` Model clause ${clauseLink(f.c)}.` : ''}</p>` : f.c && f.k !== 'same' ? `<p class="lr-fw">Model clause ${clauseLink(f.c)}: ${esc(CL[f.c].title)}.</p>` : ''}${reread(f.ck)}</li>`;
  };
  const townHtml = (k, short) => {
    const t = T[k]; if (!t) return '';
    const head = `<h3>${window.BCFlag ? `<span class="flagged">${BCFlag(t.prov, 1)}<span>${esc(t.town)}</span></span>` : esc(t.town)}</h3>
      <p class="fine">${esc(t.title)}${t.adopted ? `, ${esc(t.adopted)}` : ''}. <a href="${esc(t.url)}" rel="noopener">Read the by-law</a>.${C[k] && C[k].ck ? '' : ' The labels below come from an automatic summary of it that nobody has checked against the text yet.'}`;
    if (!C[k]) return `<div class="box info">${head} ${t.read === 'none' ? 'We could not read this by-law' + (t.reason ? ': ' + esc(t.reason) : '') + '.' : 'Not read yet.'}</p></div>`;
    const o = C[k], by = kind => o.f.filter(f => f.k === kind);
    const other = t.other.map((it, i) => ({ it, i })).filter(x => !o.f.some(f => f.s === 'other' && f.i === x.i));
    const flagged = FLAG.map(kind => by(kind).length ? `<h4 class="lr-kh vd-${kind}">${K[kind][1]} (${by(kind).length})</h4><ul class="lr-fl">${by(kind).map(f => finding(k, f)).join('')}</ul>` : '').join('');
    if (short) return `${head}</p><p>${counts(k) || 'Nothing flagged.'} <span class="muted">${o.n.same + o.n.option} rules in line with the model.</span></p>${flagged || ''}<p class="more"><a href="#town=${encodeURIComponent(k)}">All ${o.f.length + other.length} rules of ${esc(t.town)}</a></p>`;
    const quiet = ['option', 'diff', 'copy', 'same'].map(kind => by(kind).length ? `<details class="lr-more"${kind === 'option' || kind === 'diff' ? ' open' : ''}><summary>${K[kind][1]} (${by(kind).length})</summary><ul class="lr-fl">${by(kind).map(f => finding(k, f)).join('')}</ul></details>` : '').join('');
    const adds = by('adds').length + other.length ? `<details class="lr-more"><summary>${K.adds[1]} (${by('adds').length + other.length})</summary><ul class="lr-fl">${by('adds').map(f => finding(k, f)).join('')}${other.map(x => `<li class="lr-f vd-adds"><p class="lr-fv">${esc(x.it.v)}${x.it.art ? ` <span class="muted">(art. ${esc(x.it.art)})</span>` : ''}</p></li>`).join('')}</ul></details>` : '';
    const again = o.ck ? `<p class="fine">${o.ck.unread ? esc(o.ck.unread) : `Some of this town's rules were read a second time against the by-law text on ${esc(cmp.checked.as_of)} (${esc(o.ck.doc)}). Those rules say so below, with whether the text confirmed our summary or made us correct it. The other labels come from an automatic summary that nobody has checked against the text yet.`}</p>` : '';
    return `<div class="box info lr-town">${head} ${t.read === 'part' ? 'Read in part' + (t.reason ? ': ' + esc(t.reason) : '') + '.' : 'Read in full.'}</p>${again}
      <p>${counts(k) || 'Nothing flagged.'}</p>${flagged || '<p>No rule of this by-law stands out against the model.</p>'}${quiet}${adds}</div>`;
  };
  const showTown = (k, scroll) => { pick.value = T[k] ? k : ''; $('#lr-one').innerHTML = townHtml(k); if (scroll && T[k]) $('#one').scrollIntoView(); };

  // ---------- what stands out ----------
  $('#lr-issues').innerHTML = FLAG.map(kind => {
    const list = cmp.issues.filter(e => e.k === kind);
    return `<div class="lr-col vd-${kind}"><h3>${K[kind][1]}</h3>${list.map((e, i) => `<details class="lr-issue"><summary><b>${esc(e.tag)}</b><span class="lr-n">${e.towns.length} ${e.towns.length > 1 ? 'towns' : 'town'}${(e.checked || []).length ? `, ${e.checked.length === e.towns.length ? 'all' : e.checked.length} re-read` : ''}</span></summary>
      <p>${esc(e.why)}</p><p class="lr-tl">${e.towns.slice().sort((a, b) => T[a].town.localeCompare(T[b].town, 'fr')).map(k => townLink(k) + ((e.checked || []).includes(k) ? '<span class="muted" title="Re-read against the by-law text"> ✓</span>' : '')).join(', ')}</p></details>`).join('')}</div>`;
  }).join('');

  // ---------- every town, one row each ----------
  let sort = 'bad';
  const SORTS = [['bad', 'Most bad ideas'], ['bug', 'Most bugs'], ['good', 'Most good ideas'], ['fit', 'Closest to the model'], ['name', 'By name']];
  $('#lr-sort').innerHTML = SORTS.map(([v, l]) => `<button type="button" data-v="${v}" aria-pressed="${v === sort}">${l}</button>`).join('');
  const fit = k => { const n = C[k].n, d = n.same + n.option + n.good + n.diff + n.copy + n.bad + n.bug; return d ? (n.same + n.option + n.good) / d : 0; };
  const tags = (k, kind) => [...new Set(C[k].f.filter(f => f.k === kind).map(f => f.tag))];
  const drawTowns = () => {
    const rows = readK.slice().sort((a, b) => sort === 'name' ? 0 : sort === 'fit' ? fit(b) - fit(a) : C[b].n[sort] - C[a].n[sort] || C[b].n.bad + C[b].n.bug - C[a].n.bad - C[a].n.bug);
    $('#lr-towns').innerHTML = `<div class="table-wrap"><table class="lr-tt"><thead><tr><th>Town</th><th>Fits the model</th><th>Bad ideas</th><th>Bugs</th><th>Good ideas</th></tr></thead><tbody>${rows.map(k => {
      const cell = kind => { const t = tags(k, kind); return `<td class="lr-c vd-${kind}">${t.length ? `<b>${C[k].n[kind]}</b> <small>${t.map(esc).join('; ')}</small>` : '<span class="muted">none</span>'}</td>`; };
      const p = Math.round(100 * fit(k));
      return `<tr><td>${townLink(k)}${T[k].read === 'part' ? ' <small class="muted">(read in part)</small>' : ''}</td><td class="lr-share"><span class="lr-bar" title="${p}% of its rules fit the model"><i style="width:${p}%"></i></span> ${p}%</td>${cell('bad')}${cell('bug')}${cell('good')}</tr>`;
    }).join('')}</tbody></table></div>`;
  };
  $('#lr-sort').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; sort = b.dataset.v; $('#lr-sort').querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b)); drawTowns(); });
  drawTowns();

  // ---------- every subject ----------
  const UNIT = { count: '', h: 'hours', year: '' }, unit = u => UNIT[u] ?? u;
  const clauseOf = {}; tpl.parts.forEach(p => p.clauses.forEach(cl => (cl.subjects || []).forEach(s => { clauseOf[s] = clauseOf[s] || cl.id; })));
  readK.forEach(k => C[k].f.forEach(f => { if (f.c && !clauseOf[f.s]) clauseOf[f.s] = f.c; }));
  const stat = S.map(s => {
    const has = readK.filter(k => T[k].rules[s.id]);
    const silent = full.filter(k => !T[k].rules[s.id]);
    const vals = [...new Set(has.map(k => (T[k].rules[s.id].find(i => i.n != null) || {}).n).filter(n => n != null))].sort((a, b) => a - b);
    const kinds = {}; has.forEach(k => { const f = C[k].f.find(f => f.s === s.id); if (f) kinds[f.k] = (kinds[f.k] || 0) + 1; });
    return { s, has, silent, vals, kinds };
  });
  const BAR = ['same', 'good', 'option', 'diff', 'copy', 'adds', 'bug', 'bad'];
  const kbar = x => `<span class="lr-kbar" role="img" aria-label="${BAR.filter(k => x.kinds[k]).map(k => `${x.kinds[k]} ${K[k][0].toLowerCase()}`).join(', ')}">${BAR.filter(k => x.kinds[k]).map(k => `<i class="vd-${k}" style="flex:${x.kinds[k]}" title="${x.kinds[k]} ${K[k][0].toLowerCase()}"></i>`).join('')}</span>`;
  let grp = 'all', onlyClause = '';
  $('#lr-groups').innerHTML = [['all', 'All subjects'], ...Object.entries(G)].map(([v, l]) => `<button type="button" data-v="${v}" aria-pressed="${v === grp}">${esc(l)}</button>`).join('');
  const drawSubjects = () => {
    const rows = stat.filter(x => onlyClause ? clauseOf[x.s.id] === onlyClause : grp === 'all' || x.s.group === grp).sort((a, b) => b.has.length - a.has.length);
    $('#lr-subjects').innerHTML = (onlyClause ? `<p class="box info">Subjects under clause <b>${clauseLink(onlyClause)}</b> of the model by-law: ${esc(CL[onlyClause].title)}. <a href="#subjects" id="lr-allsub">Show every subject</a></p>` : '') +
      `<div class="table-wrap"><table class="lr-st"><thead><tr><th>Subject</th><th>Towns that set it</th><th>How they compare with the model</th><th>The model by-law says</th></tr></thead><tbody>${rows.map(x => {
        const cl = CL[clauseOf[x.s.id]];
        return `<tr><td><button type="button" class="lr-open" data-s="${x.s.id}" aria-expanded="false">${esc(x.s.name)}</button><br><small class="muted">${esc(x.s.aim)}</small></td>
      <td><b>${x.has.length}</b> <small class="muted">of ${readK.length}${x.silent.length ? `, ${x.silent.length} silent` : ''}</small>${x.vals.length >= 2 ? `<br><small>${x.vals.length} different values, ${fmt(x.vals[0])} to ${fmt(x.vals[x.vals.length - 1])} ${esc(unit(x.s.unit))}</small>` : ''}</td>
      <td>${x.has.length ? kbar(x) : ''}<small>${BAR.filter(k => x.kinds[k]).map(k => `<span class="tp-k vd-${k}"><b>${x.kinds[k]}</b> ${K[k][0].toLowerCase()}</span>`).join(' ')}</small></td>
      <td><small>${cl ? `<b>${clauseLink(cl.id)}</b> ${esc(cl.default)}` : 'Nothing: ' + esc(x.s.national.charAt(0).toLowerCase() + x.s.national.slice(1))}</small></td></tr>
      <tr class="lr-detail" id="lr-d-${x.s.id}" hidden><td colspan="4"></td></tr>`; }).join('')}</tbody></table></div>`;
  };
  const townList = x => {
    const rows = x.has.map(k => ({ k, f: C[k].f.find(f => f.s === x.s.id) })).filter(r => r.f).sort((a, b) => BAR.indexOf(b.f.k) - BAR.indexOf(a.f.k) || T[a.k].town.localeCompare(T[b.k].town, 'fr'));
    return `<p class="fine">What the national code does: ${esc(x.s.national)}.${x.silent.length ? ` Silent in ${x.silent.length}: ${x.silent.map(k => esc(T[k].town)).join(', ')}.` : ''}</p>
      <ul class="lr-vals">${rows.map(({ k, f }) => `<li class="vd-${f.k}">${townLink(k)} ${chip(f.k, f.tag || K[f.k][0])}<br>${T[k].rules[x.s.id].map(i => `${esc(i.v)}${i.art ? ` <span class="muted">(art. ${esc(i.art)})</span>` : ''}`).join(' ')}</li>`).join('')}</ul>`;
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
  const issue = tag => (cmp.issues.find(e => e.tag === tag) || { towns: [] }).towns.length;
  const top = stat.slice().sort((a, b) => b.has.length - a.has.length).slice(0, 5);
  $('#lr-analysis').innerHTML = `
    <p><b>One template, copied town by town.</b> Of the ${readK.length} by-laws read, ${top.map(x => `${x.has.length} have a rule on ${esc(x.s.name.toLowerCase())}`).join(', ')}. Rules this common are provincial rules written out again in every town. They make up Parts C and D of the <a href="template.html">model by-law</a>.</p>
    <p><b>Same subject, different numbers, no stated reason.</b> The fence around an open excavation takes ${st('excavation-fence').vals.length} heights, from ${fmt(st('excavation-fence').vals[0])} m to ${fmt(st('excavation-fence').vals.slice(-1)[0])} m. The size above which a shed or garage needs a real foundation takes ${st('accessory-foundation').vals.length} values, from ${fmt(st('accessory-foundation').vals[0])} m² to ${fmt(st('accessory-foundation').vals.slice(-1)[0])} m². Footings must be ${fmt(st('foundation-depth').vals[0])} m to ${fmt(st('foundation-depth').vals.slice(-1)[0])} m deep depending on the town. The model picks one value for each and says where it comes from.</p>
    <p><b>Rules the national code already has, written out again.</b> ${n('smoke-alarms')} by-laws restate smoke-alarm rules, ${n('bedroom-window')} the bedroom escape window, ${n('co-alarms')} carbon monoxide alarms and ${n('guards')} guard heights. Each copy can only agree with the code or contradict it, and when the code changes it goes stale.</p>
    <p><b>Most subjects are left open by most towns.</b> Of the ${stat.length} subjects we track, ${stat.filter(x => x.has.length * 2 < readK.length).length} are set by fewer than half of the ${readK.length} by-laws read. On those, a builder moving one town over can meet a rule that simply does not exist next door.</p>
    <p><b>Block foundation bans point to a national code bug.</b> ${(cmp.block_gap || []).length} towns ban concrete block or allow only poured concrete. The national code still lets plain, unreinforced block hold back shallow soil, and that is how block basements crack and leak, so the towns are answering a real problem. The fix belongs in the national code (<a href="bugs.html#CA-037">bug CA-037</a>): require reinforced block wherever it holds back soil, and the town bans are no longer needed.</p>
    <p><b>Stricter than the code, or banning what it allows.</b> ${issue('Bans foundations the code allows') + issue('Stricter than the code, no reason given')} towns ban other foundations the code accepts (screw piles, wood) or go past the code on fire walls, ceiling heights or exits. None of our summaries of these rules records a stated reason.</p>
    <p><b>Copies that went stale.</b> ${issue('Outdated edition')} by-laws still name a code edition older than 2015, ${issue('6-litre toilets, past the code')} allow toilets the plumbing code no longer does, and ${issue('Flood rules the province replaced')} write out flood rules Quebec replaced in March 2026.</p>
    <p><b>Looks written as construction rules.</b> ${issue('Taste as a building rule')} by-laws list banned cladding, cap how much foundation may show or ban buildings shaped like animals. Those are zoning matters.</p>
    <p><b>Real local choices are rare, and good.</b> Electric-car circuits (${n('ev-outlet')} towns), cool roofs, clean wood stoves, sprinklers beyond the reach of a fire truck (Saguenay), a radon trigger (Rigaud). They became the model's menu of options.</p>
    <p><b>How to fix it, safety first.</b></p>
    <ol>
      <li>Towns adopt the <a href="template.html">model by-law</a> in place of their own text, and pick from its menu only where they can name a local reason.</li>
      <li>The province extends its building code to houses and takes over the clauses every town repeats (backwater valves, damaged buildings, excavation fences), so the by-law shrinks to the menu.</li>
      <li>Rules about looks move to zoning, where the public is consulted.</li>
    </ol>
    <p>No rule with a safety case is dropped by any of these steps: each stays in the model, in its menu, or in the code.</p>`;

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
    let mode = 'bad', vb = VIEWS[0][2].slice(), sel = '';
    host.innerHTML = `<div class="bl-bar">
        <div class="seg-btns" id="lm-mode" role="group" aria-label="What the map colours">${FLAG.map(kind => `<button type="button" data-v="${kind}" aria-pressed="${kind === mode}">${K[kind][1]}</button>`).join('')}</div>
        <div class="seg-btns" id="lm-view" role="group" aria-label="Area shown">${VIEWS.map(([v, l], i) => `<button type="button" data-v="${v}" aria-pressed="${!i}">${l}</button>`).join('')}</div>
        <span class="bl-pm"><button type="button" id="lm-in" aria-label="Zoom in">+</button><button type="button" id="lm-out" aria-label="Zoom out">−</button></span>
      </div>
      <p class="lm-legend" id="lm-legend"></p>
      <div class="bl-body">
        <div class="bl-stage"><svg class="lm" viewBox="${vb.join(' ')}" role="img" aria-label="Map of the towns whose construction by-law we compared with the model by-law">
          <g class="bl-land">${map.regions.map(r => `<path d="${r.d}"/>`).join('')}</g>
          <g class="lm-areas" transform="scale(${1 / AS})">${pts.map((p, i) => areas[p.id] ? `<path data-i="${i}" d="${areas[p.id].d}"/>` : '').join('')}</g>
          <g class="lm-dots">${pts.map((p, i) => `<circle data-i="${i}" cx="${p.x.toFixed(2)}" cy="${p.y.toFixed(2)}" r="1"/>`).join('')}</g>
          <g class="bl-names"></g>
        </svg></div>
        <aside class="bl-panel" id="lm-panel" aria-live="polite"></aside>
      </div>
      <p class="fine">Each shape is a town that writes its own construction by-law. Scroll or pinch to zoom, drag to move, click a town for its verdicts. Boundaries: Statistics Canada, 2016 census subdivisions, via geoBoundaries.</p>`;
    const svg = host.querySelector('svg'), panel = $('#lm-panel'), shapes = [...host.querySelectorAll('.lm-areas path')], dots = [...host.querySelectorAll('.lm-dots circle')], namesG = host.querySelector('.bl-names');
    const size = p => { const a = areas[p.id]; return a ? Math.max(a.bb[2] - a.bb[0], a.bb[3] - a.bb[1]) : 0; };
    const upp = () => vb[2] / (svg.clientWidth || 760);
    const paint = () => {
      const max = Math.max(1, ...seen.map(p => C[p.k].n[mode]));
      [...shapes, ...dots].forEach(el => { const p = pts[+el.dataset.i], v = p.read ? C[p.k].n[mode] : -1;
        el.setAttribute('class', (v < 0 ? 'unread' : v === 0 ? 'zero' : 'vd-' + mode) + (p.k === sel ? ' on' : '')); el.style.setProperty('--o', v > 0 ? (.3 + .6 * v / max).toFixed(2) : ''); });
      const have = seen.filter(p => C[p.k].n[mode]).length;
      $('#lm-legend').innerHTML = `<span class="lm-key vd-${mode}"><i></i><b>${have}</b> towns on the map with at least one ${K[mode][0].toLowerCase()}; darker means more (up to ${max})</span><span class="lm-key zero"><i></i><b>${seen.length - have}</b> read, none found</span><span class="lm-key unread"><i></i><b>${pts.length - seen.length}</b> not read yet</span>`;
    };
    const names = () => { const u = upp(); if (vb[2] > 260) { namesG.innerHTML = ''; return; } const put = [];
      for (const p of seen.filter(p => p.x > vb[0] && p.x < vb[0] + vb[2] && p.y > vb[1] && p.y < vb[1] + vb[3]).sort((a, b) => C[b.k].n[mode] - C[a.k].n[mode])) { if (put.length >= 30) break; const w = T[p.k].town.length * 6.5 * u; if (!put.some(o => Math.abs(o.y - p.y) < 15 * u && Math.abs(o.x - p.x) < (o.w + w) / 2 + 6 * u)) put.push({ x: p.x, y: p.y, w, name: T[p.k].town }); }
      namesG.innerHTML = put.map(o => `<text class="own" x="${o.x.toFixed(3)}" y="${(o.y - 8 * u).toFixed(3)}" font-size="${11.5 * u}" stroke-width="${3 * u}">${esc(o.name)}</text>`).join(''); };
    let nt = 0;
    const apply = () => { svg.setAttribute('viewBox', vb.map(v => v.toFixed(3)).join(' ')); const u = upp(); svg.style.setProperty('--k', vb[2] / W);
      dots.forEach(el => { const p = pts[+el.dataset.i]; el.setAttribute('r', (p.read ? 5 : 3) * u); el.style.display = size(p) > 12 * u ? 'none' : ''; }); clearTimeout(nt); nt = setTimeout(names, 80); };
    const clamp = b => { b[2] = Math.min(W, Math.max(1, b[2])); b[3] = b[2] * H / W; b[0] = Math.min(W - b[2], Math.max(0, b[0])); b[1] = Math.min(H - b[3], Math.max(0, b[1])); return b; };
    const zoomBy = (f, cx, cy) => { cx = cx ?? vb[0] + vb[2] / 2; cy = cy ?? vb[1] + vb[3] / 2; const w = vb[2] * f; return clamp([cx - (cx - vb[0]) * f, cy - (cy - vb[1]) * f, w, w * H / W]); };
    const intro = () => { panel.innerHTML = `<h3>${seen.length} towns compared</h3><p>The map shows where the <b>${K[mode][1].toLowerCase()}</b> are. Click a town to see which of its rules were flagged and why.</p><p class="muted">Grey outlines are towns whose by-law we have not read yet.</p>`; };
    const select = k => { sel = k; paint(); panel.innerHTML = townHtml(k, true); };
    host.querySelector('#lm-mode').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; mode = b.dataset.v; host.querySelectorAll('#lm-mode button').forEach(x => x.setAttribute('aria-pressed', x === b)); paint(); names(); if (!sel) intro(); });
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
