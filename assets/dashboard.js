/* The building code dashboard: one building at one address, every dated version of its model.
   Reads data/dashboard/{project}.json (built by tools/build_dashboard.js) or checks a person's own .vim files in the browser. */
(function () {
'use strict';
const D = window.Dash, H = window.OBCHistory, { esc, day, dm, n, plural } = D, $ = id => document.getElementById(id);
const PROJECTS = [['walkup', 'Eight homes, rue Fabre'], ['triplex', 'Three homes, rue Marquette']];
const S = { h: null, at: 0, level: 0, sel: null, filter: 'fail', ghost: true, which: 'walkup' };
let FACTS = {};
const get = u => fetch(u).then(r => { if (!r.ok) throw new Error(u + ': ' + r.status); return r.json(); });
const UNIT = { mm: 'mm', m: 'm', m2: 'm²', min: 'minutes', '%': '%', homes: 'homes', storeys: 'storeys', '': '' };
const OWN_LABEL = { setback_front: 'Front yard', setback_side: 'Side yard', setback_rear: 'Rear yard', lot_coverage: 'Share of the lot covered', building_height: 'Building height', fire_rating: 'Fire rating', rise: 'Step rise', run: 'Step run', door_width: 'Door leaf', door_clear_width: 'Clear opening', alarm_in_room: 'Smoke alarm in the room', alarm_on_storey: 'Smoke alarm on the storey', alarm_between_bedrooms: 'Smoke alarm in the hallway', alarms_interconnected: 'Alarms sound together', alarm_count: 'Smoke alarms' };
const label = f => OWN_LABEL[f] || (FACTS[f] && FACTS[f].label) || f.replace(/_/g, ' ');
const unitOf = c => c[4] && c[4] !== 'mm' ? c[4] : (FACTS[c[0]] && FACTS[c[0]].type !== 'mm' && FACTS[c[0]].type !== undefined && /^(count|m2|min|ratio)$/.test(FACTS[c[0]].type) ? ({ m2: 'm2', min: 'min' }[FACTS[c[0]].type] || '') : c[4]);
const val = (v, u) => v === true ? 'Yes' : v === false ? 'No' : Array.isArray(v) ? v.map(x => val(x)).join(' or ') : v && typeof v === 'object' ? Object.entries(v).map(([k, x]) => `${label(k)}: ${val(x, FACTS[k] && FACTS[k].type === 'mm' ? 'mm' : '')}`).join(', ') : typeof v === 'number' ? n(v) + (u ? (u === '%' ? '\u00a0%' : '\u00a0' + (v === 1 && /s$/.test(UNIT[u] || u) ? (UNIT[u] || u).slice(0, -1) : UNIT[u] || u)) : '') : String(v === undefined ? '' : v).replace(/_/g, ' ');
const need = c => c[1] === 'min' ? 'at least ' + val(c[2], unitOf(c)) : c[1] === 'max' ? 'at most ' + val(c[2], unitOf(c)) : c[1] === 'present' ? (c[2] ? 'given' : 'none') : c[1] === 'condition' ? c[2] : val(c[2]);
const v = () => S.h.versions[S.at], prev = () => S.h.versions[S.at - 1];
const failing = x => (x.c || []).filter(c => !c[5]);
const rule = r => S.h.rules[r], twice = l => Object.values(S.h.elements).filter(q => q.label === l).length > 1;
const part = e => named(S.h.elements[e] || { label: String(e) }), named = q => (q.label + (q.level && twice(q.label) && !q.label.includes(q.level) ? ', ' + q.level : '')).replace(/^(\d{4} x \d{4})mm: /, 'Door $1 mm, ').replace(/ \/ /g, ' to ').replace(/(Bedroom \d|Living|Kitchen|Bath|Corridor \d|Exit stair \d|Hall) \d+\b/g, '$1');
const article = r => { const q = rule(r); return q.zoning ? 'Zoning by-law' : 'Article ' + esc((q.provision || '').split(',')[0].replace(/\.?(\(.*)?$/, '')); };
const levelAt = e => { const l = (S.h.elements[e] || {}).level; const i = v().floors.findIndex(f => f.name === l); return i; };

/* ---------- top */
function top() {
  const h = S.h, p = h.project, s = v().sum;
  $('bd-title').innerHTML = `<div><h2 id="bd-name">${esc(p.address || p.name)}</h2><p>${esc(p.address ? p.name : '')}${p.fiction ? ` <span class="fine">${esc(p.fiction)}</span>` : ''}</p></div>`;
  D.strip($('bd-strip'), h.versions.map((x, i) => ({ id: x.id, date: x.date, note: x.sum.fail ? x.sum.fail + ' fall short' : 'none fall short' })), S.at, go);
  const ser = k => h.versions.map(x => x.sum[k]), dates = h.versions.map(x => x.date), ch = H.changes(h, S.at);
  const diff = k => { if (!prev()) return 'first version'; const d = s[k] - prev().sum[k]; return d ? `${d > 0 ? '+' : '\u2212'}${Math.abs(d)} since ${dm(prev().date)}` : `same as ${dm(prev().date)}`; };
  const F = (k, words, tone) => D.figure({ value: s[k], label: words, series: ser(k), at: S.at, dates, tone, sub: diff(k) });
  $('bd-figs').innerHTML = F('fail', 'checks fall short', 'bad') + F('missing-info', 'cannot be decided yet: the model lacks a value', 'ask') + F('not-automated', 'need a person to judge', '') + F('pass', 'checks meet the requirement', 'ok');
}

/* ---------- plan and list */
function groups(list) { const m = new Map(); for (const x of list) { if (!m.has(x.r)) m.set(x.r, []); m.get(x.r).push(x); } return [...m]; }
function now() {
  const x = v(), bad = x.results.filter(r => r.s === 'fail'), marks = new Map(), pins = new Map(); let k = 0;
  const gs = groups(bad).sort((a, b) => a[1].length - b[1].length);
  for (const [r, l] of gs) for (const q of l) if (levelAt(q.e) >= 0 && S.h.elements[q.e].kind !== 'storey') { if (!pins.has(String(q.e))) pins.set(String(q.e), ++k); const m = marks.get(+q.e) || { s: 'c-bad', pin: pins.get(String(q.e)), tip: `<b>${esc(part(q.e))}</b>` }; m.tip += `<br>${failing(q).map(c => `${esc(label(c[0]))}: ${esc(val(c[3], unitOf(c)))}, needed ${esc(need(c))}`).join('<br>')}`; marks.set(+q.e, m); }
  S.pins = pins;
  const per = x.floors.map(f => new Set([...marks.keys()].filter(e => S.h.elements[e].level === f.name)).size);
  $('bd-levels').innerHTML = x.floors.map((f, i) => `<button type="button" data-l="${i}" aria-pressed="${i === S.level}">${esc(f.name)}${per[i] ? `<b>${per[i]}</b>` : ''}</button>`).join('');
  const floor = x.floors[S.level], before = S.ghost && prev() && prev().floors.find(f => floor && f.name === floor.name), moved = before && floor && JSON.stringify(before.shapes.filter(s => s.c === 'Walls').map(s => s.d)) !== JSON.stringify(floor.shapes.filter(s => s.c === 'Walls').map(s => s.d));
  D.plan($('bd-plan'), { floor, marks, ghost: moved ? before : null, names: e => S.h.elements[e] && part(e), pick: e => { S.sel = e; mark(); } });
  $('bd-key').innerHTML = `<span><i class="c-bad"></i>Falls short; the number matches the list</span>${moved ? `<span><i class="line"></i>Walls on ${dm(prev().date)}</span>` : ''}`;
  const ch = H.changes(S.h, S.at), news = [...ch.broke, ...ch.found], one = l => groups(l).map(([r, q]) => `<li>${esc(rule(r).title)}: ${q.length > 3 ? plural(q.length, 'part') : q.map(z => esc(part(z.e)) + (failing(z)[0] ? ` (${esc(val(failing(z)[0][3], unitOf(failing(z)[0])))})` : z.c && z.c[0] && typeof z.c[0][3] === 'number' ? ` (now ${esc(val(z.c[0][3], unitOf(z.c[0])))})` : '')).join(', ')}</li>`).join('');
  $('bd-change').innerHTML = !prev() ? '' : (ch.fixed.length || ch.gone.length ? `<div class="ds-done"><b>Fixed since ${dm(prev().date)}</b><ul>${one([...ch.fixed, ...ch.gone])}</ul></div>` : '') + (news.length ? `<div class="ds-done new"><b>New since ${dm(prev().date)}</b><ul>${one(news)}</ul></div>` : '') + (!news.length && !ch.fixed.length && !ch.gone.length ? `<p class="fine">Nothing changed since ${dm(prev().date)}.</p>` : '');
  $('bd-list').innerHTML = gs.map(([r, l]) => {
    const sets = new Map(); for (const q of l) for (const c of failing(q)) { const key = c[0] + '|' + need(c); if (!sets.has(key)) sets.set(key, { c, got: [] }); sets.get(key).got.push(c[3]); }
    let was = ''; const meas = [...sets.values()].map(({ c, got }) => `${need(c) === was ? '' : `<div>Needed<b>${esc(was = need(c))}</b></div>`}<div class="f">${esc(label(c[0]))}<b>${esc(range(got, unitOf(c)))}</b></div>`).join('');
    const starts = l.map(q => H.since(S.h, H.id(q), S.at)), a = Math.min(...starts), b = Math.max(...starts);
    return `<li><h3>${esc(rule(r).title)}</h3><div class="ds-meas">${meas}</div><p>${esc(rule(r).plain)}</p>${[...new Set(l.flatMap(failing).map(c => c[0]))].filter(k => l[0].e === 'vim-home' && (x.from[k] || {}).from === 'assumed').map(k => `<p class="bd-as">${esc(label(k))}: the model does not say, so the checker assumed ${esc(val(x.facts[k]))}.</p>`).join('')}<p class="ds-when">${article(r)}${rule(r).layer && rule(r).layer.how !== 'same' ? ', at the value Quebec sets' : ''}. ${a === b ? `Falls short since ${dm(S.h.versions[a].date)}.` : `First seen ${dm(S.h.versions[a].date)}, latest ${dm(S.h.versions[b].date)}.`}</p><div class="ds-parts">${l.slice(0, 24).map(q => `<button type="button" data-e="${esc(q.e)}">${pins.has(String(q.e)) ? `<i>${pins.get(String(q.e))}</i>` : ''}${esc(part(q.e))}</button>`).join('')}</div></li>`; }).join('') || '<li><p>No check falls short in this version.</p></li>';
  $('bd-h-now').textContent = `What falls short on ${dm(x.date)}`;
  mark();
}
const range = (a, u) => { const x = [...new Set(a.map(q => JSON.stringify(q)))].map(q => JSON.parse(q)); if (x.length > 1 && x.every(q => typeof q === 'number')) return `${n(Math.min(...x))} to ${val(Math.max(...x), u)}`; return x.map(q => val(q, u)).join(', '); };
function mark() { D.flash($('bd-plan'), S.sel); for (const b of $('bd-list').querySelectorAll('[data-e]')) b.classList.toggle('sel', b.dataset.e === String(S.sel)); }
function show(e, scroll) { S.sel = e; const l = levelAt(e); if (l >= 0 && l !== S.level) { S.level = l; now(); } else mark(); if (scroll) $('now').scrollIntoView({ behavior: 'smooth' }); }

/* ---------- every requirement, version by version */
function cell(xs) {                                          // the results of one rule in one version
  if (!xs.length) return { s: 'c-none', t: '\u2013', tip: 'Not in this version of the model, or the rule does not apply' };
  const bad = xs.filter(x => x.s === 'fail');
  if (bad.length) { const cs = bad.flatMap(failing), w = cs.filter(c => typeof c[3] === 'number'); const c = w[0] && w.filter(q => q[0] === w[0][0]).sort((a, b) => w[0][1] === 'max' ? b[3] - a[3] : a[3] - b[3])[0];
    const num = c ? val(c[3], unitOf(c)) : ''; return { s: 'c-bad', t: xs.length === 1 ? num || val(cs[0][3]) : num ? num : `${bad.length} of ${xs.length}`, tip: `<b>${bad.length} of ${plural(xs.length, 'part')} short</b><br>${cs.slice(0, 3).map(q => `${esc(label(q[0]))}: ${esc(val(q[3], unitOf(q)))}, needed ${esc(need(q))}`).filter((q, i, a) => a.indexOf(q) === i).join('<br>')}` }; }
  const ask = xs.filter(x => x.s === 'missing-info'); if (ask.length) return { s: 'c-ask', t: 'value missing', tip: `<b>${ask.length} of ${xs.length} not decided</b><br>Missing: ${esc([...new Set(ask.flatMap(x => x.m))].map(label).join(', '))}` };
  const man = xs.filter(x => x.s === 'not-automated'); if (man.length) return { s: 'c-ask', t: 'a person decides', tip: esc((man[0].h || []).join(' ')) };
  const c = xs.flatMap(x => x.c || []).filter(q => typeof q[3] === 'number'), f = c.filter(q => q[0] === (c[0] || [])[0]);
  return { s: 'c-ok', t: f.length ? val((f[0][1] === 'max' ? Math.max : Math.min)(...f.map(q => q[3])), unitOf(f[0])) : 'met', tip: `<b>Met by ${plural(xs.length, 'part')}</b>${f.length ? '<br>' + esc(label(f[0][0])) + ': ' + esc(range(f.map(q => q[3]), unitOf(f[0]))) : xs[0].w ? '<br>' + esc(xs[0].w[0]) : ''}` };
}
function time() {
  const h = S.h, rows = new Map(); h.versions.forEach((x, i) => { for (const r of x.results) { if (!rows.has(r.r)) rows.set(r.r, h.versions.map(() => [])); rows.get(r.r)[i].push(r); } });
  const stat = (key, i) => (h.versions[i].by.get(key) || {}).s, last = h.versions.length - 1;
  const story = keys => { const ever = h.versions.map((x, i) => keys.some(k => stat(k, i) === 'fail')), a = ever.indexOf(true); if (a < 0) return ''; if (ever[last]) { let s = last; while (s && ever[s - 1]) s--; return `<b>Open</b> since ${dm(h.versions[s].date)}`; } const z = ever.lastIndexOf(true), ask = keys.some(k => /missing|automated/.test(stat(k, z + 1))); return `${ask ? 'Not decided since' : 'Fixed'} ${dm(h.versions[z + 1].date)}, first seen ${dm(h.versions[a].date)}`; };
  const out = [];
  for (const [r, per] of rows) {
    const cells = per.map(cell), keys = [...new Set(per.flat().map(H.id))], ever = per.some(l => l.some(x => x.s === 'fail')), ask = per[last].some(x => x.s === 'missing-info' || x.s === 'not-automated'), moved = new Set(cells.map(c => c.s + c.t)).size > 1;
    if (S.filter === 'fail' && !ever || S.filter === 'moved' && !moved || S.filter === 'ask' && !ask) continue;
    const kids = keys.length < 2 ? [] : keys.map(k => { const p2 = h.versions.map(x => x.by.get(k)).map(x => x ? [x] : []), e = k.slice(r.length + 1); return { id: k, part: e, head: part(e), cells: p2.map(cell), end: story([k]), bad: p2.some(l => l.some(x => x.s === 'fail')) }; }).filter(k => S.filter !== 'fail' || k.bad);
    const ref = [...per].reverse().flat().find(x => x.s === 'fail') || [...per].reverse().flat().find(x => x.c), c0 = ref && ((failing(ref)[0]) || ref.c[0]), q = rule(r);
    out.push({ g: q.group, id: r, head: q.title, sub: article(r) + (keys.length > 1 ? `, ${plural(keys.length, 'part')}` : ''), need: c0 ? esc(need(c0)) : '', cells, end: story(keys) || (ask ? 'Not decided' : 'Met throughout'), kids });
  }
  const gt = [{ id: 'zoning', title: 'Zoning of the lot' }, ...(h.groups || [])];
  D.grid($('bd-grid'), { first: 'Requirement', need: 'Needed', end: 'Over time', at: S.at, cols: h.versions, groups: gt.map(g => ({ title: g.title, rows: out.filter(r => r.g === g.id) })).filter(g => g.rows.length), pick: e => show(e, true) });
  if (!out.length) $('bd-grid').innerHTML = '<p>Nothing matches this choice.</p>';
  for (const b of $('bd-filter').children) b.setAttribute('aria-pressed', b.dataset.f === S.filter);
}

/* ---------- code summary */
function sitePlan() {
  const p = S.h.project, lot = p.lot, x = v(), f = x.foot; if (!lot || lot.front === undefined || !f) return '';
  const z = p.zoning, L = { x: lot.x, y: lot.front - lot.depth, w: lot.width, h: lot.depth }, W = L.w + 13, y1 = lot.front + 6, vb = [L.x - 6.2, L.y - 2.4, W, y1 - L.y + 2.4], front = lot.front - (f.y + f.d), rear = f.y - L.y;
  const g = x.floors.find(q => /^level/i.test(q.name)) || x.floors[0], walls = g.shapes.filter(s => s.c === 'Walls').map(s => `<path class="w" d="${s.d}"/>`).join('');
  const dim = (X, a, b, t, cls) => `<g class="dm ${cls || ''}"><path d="M${X} ${a}V${b}M${X - .3} ${a + .3}l.6 -.6M${X - .3} ${b + .3}l.6 -.6"/><text x="${X + .45}" y="${(a + b) / 2 + .22}">${t}</text></g>`, X = L.x + L.w + 1;
  const old = prev() && prev().foot && (prev().foot.y !== f.y || prev().foot.d !== f.d) ? prev().foot : null, minR = z.rear_setback_min_m, short = rear < minR;
  return `<svg class="bd-site" viewBox="${vb.join(' ')}" role="img" aria-label="Site plan: lot ${n(L.w)} by ${n(L.h)} metres, front yard ${n(front)} metres, rear yard ${n(rear)} metres">
  <rect class="lot" x="${L.x}" y="${L.y}" width="${L.w}" height="${L.h}"/>${minR ? `<rect class="yard" x="${L.x}" y="${L.y}" width="${L.w}" height="${minR}"/><text class="t" x="${L.x + .4}" y="${L.y + .95}">Rear yard the zone keeps open: ${n(minR)} m</text>` : ''}
  <rect class="bl${short ? ' over' : ''}" x="${f.x}" y="${f.y}" width="${f.w}" height="${f.d}"/>${walls}${old ? `<rect class="old" x="${old.x}" y="${old.y}" width="${old.w}" height="${old.d}"/>` : ''}
  <path class="ext" d="M${L.x + L.w} ${L.y}h1.5M${f.x + f.w} ${f.y}H${X + .5}M${f.x + f.w} ${f.y + f.d}H${X + .5}M${L.x + L.w} ${lot.front}h1.5"/>
  ${dim(X, L.y, f.y, n(rear) + ' m', short ? 'bad' : '')}${dim(X, f.y, f.y + f.d, n(f.d) + ' m')}${dim(X, f.y + f.d, lot.front, n(front) + ' m')}
  <g class="dm"><path d="M${L.x - 1.6} ${L.y}V${lot.front}M${L.x - 1.9} ${L.y + .3}l.6 -.6M${L.x - 1.9} ${lot.front + .3}l.6 -.6"/><text transform="translate(${L.x - 2} ${(L.y + lot.front) / 2}) rotate(-90)" text-anchor="middle">Lot ${n(L.h)} m</text></g>
  <path class="walk" d="M${vb[0]} ${lot.front + .02}H${vb[0] + W}M${vb[0]} ${lot.front + 1.9}H${vb[0] + W}"/><text class="st" x="${L.x + L.w / 2}" y="${lot.front + 4.2}" text-anchor="middle">${esc(p.street)}</text></svg>`;
}
function found(r, fact) { const c = v().results.filter(x => x.r === r).flatMap(x => (x.c || []).filter(q => q[0] === fact)); return c; }
function summary() {
  const p = S.h.project, x = v(), f = x.facts, fr = x.from || {}, z = p.zoning, src = k => { const s = fr[k]; if (!s) return ''; return s.from === 'typed' ? 'Project sheet' : s.from === 'assumed' ? '<b class="bd-as">Assumed</b>: not in the model' : s.from === 'obc' ? 'Model: ' + esc(s.note.replace(/ in the model$/, '')) : esc(s.note); };
  const has = k => f[k] !== undefined, row = (a, b, c, d) => `<tr><th scope="row">${a}</th><td>${b || ''}</td><td>${c === undefined || c === '' ? '<span class="fine">not in the model</span>' : c}</td><td class="fine">${d || ''}</td></tr>`, sec = t => `<tr class="gr"><th scope="colgroup" colspan="4">${t}</th></tr>`;
  const lim = (ok, t) => ok === false ? `<b class="bd-no">${t}</b>` : t, yn = b => b ? 'Yes' : 'No';
  const occ = { C: 'Homes (group C, residential)', A2: 'Assembly (group A, division 2)', D: 'Offices and services (group D)', E: 'Shops (group E)', F3: 'Low-hazard industrial (group F, division 3)' }[f.group] || (f.group ? 'Group ' + f.group : undefined);
  const lay = (p.code && p.code.layers) || [], prov = lay.find(l => l.level === 'provincial'), loc = lay.find(l => l.level === 'local');
  let t = sec('Size and use') + row('Main use', 'Part 9 covers homes, offices, shops and light industry', occ, src('group')) + row('Storeys above ground', 'at most 3 for Part 9' + (z ? `; the zone asks for ${z.storeys_min === z.storeys_max ? 'exactly ' + z.storeys_max : z.storeys_min + ' to ' + z.storeys_max}` : ''), has('storeys') ? lim(f.storeys <= 3 && (!z || f.storeys >= z.storeys_min && f.storeys <= z.storeys_max), n(f.storeys)) : undefined, src('storeys'))
    + row('Footprint', 'at most 600 m² for Part 9', has('building_area') ? lim(f.building_area <= 600, n(f.building_area) + ' m²') : undefined, src('building_area')) + row('Homes', has('zone_dwellings_max') ? `${f.zone_dwellings_min} to ${f.zone_dwellings_max} in this zone${z ? ` (${esc(z.uses)})` : ''}` : '', has('dwelling_units') ? n(f.dwelling_units) : undefined, src('dwelling_units')) + row('Sprinklers', '', has('sprinklered') ? yn(f.sprinklered) : undefined, src('sprinklered'));
  if (z || has('zone_code')) {
    const ok = (a, b) => a === undefined || b === undefined ? undefined : a >= b;
    t += sec(`Zoning${z ? `: zone ${esc(z.zone)}, ${esc(p.zoning.borough || '')}` : ` zone ${esc(f.zone_code)}`}`)
      + row('Rear yard', has('zone_setback_rear_min') ? 'at least ' + n(f.zone_setback_rear_min) + ' m' : '', has('setback_rear') ? lim(ok(f.setback_rear, f.zone_setback_rear_min), n(f.setback_rear) + ' m') : undefined, has('setback_rear') ? 'Measured on the model against the lot on the project sheet' : 'The lot lines are not in the model: confirm on the certificate of location')
      + row('Front yard', 'no limit entered for this zone', has('setback_front') ? n(f.setback_front) + ' m' : undefined, has('setback_front') ? 'Measured the same way' : '')
      + row('Side yards', has('zone_setback_side_min') ? n(f.zone_setback_side_min) + ' m, only where the building does not touch its neighbour' : '', z ? 'Built against both neighbours' : undefined, z ? 'Project sheet' : '')
      + row('Share of the lot covered', has('zone_coverage_max') ? `${n(f.zone_coverage_min)} to ${n(f.zone_coverage_max)} %` : '', has('lot_coverage') ? lim(f.lot_coverage <= f.zone_coverage_max && f.lot_coverage >= f.zone_coverage_min, n(f.lot_coverage) + ' %') : undefined, has('lot_coverage') ? 'Footprint and lot size on the project sheet' : '')
      + row('Height', has('zone_height_max') ? 'at most ' + n(f.zone_height_max) + ' m' : '', undefined, 'Needs OB_Building_Height, measured as the by-law says');
  }
  // what the code asks of each part, with what the model has: one line per measured thing
  const lines = new Map(); for (const r of x.results) { if (rule(r.r).zoning || r.r === 'part9-scope') continue; for (const c of r.c || []) { if (c[1] === 'present') continue; const k = r.r + '|' + c[0]; if (!lines.has(k)) lines.set(k, { r: r.r, c, needs: new Set(), got: new Map(), short: new Set() }); const l = lines.get(k); if (typeof c[3] !== 'object') l.got.set(r.e, c[3]); if (!c[5]) l.short.add(r.e); }
    for (const l of lines.values()) { if (l.r !== r.r) continue; const own = (r.c || []).filter(c => c[0] === l.c[0]), a = own.find(c => c[1] === 'min'), b = own.find(c => c[1] === 'max'); if (own.length) l.needs.add(a && b ? `${n(a[2])} to ${val(b[2], unitOf(b))}` : own.map(need).join(', ')); } }
  for (const l of lines.values()) { l.got = [...l.got.values()]; l.bad = l.short.size; }
  for (const g of S.h.groups || []) { const ls = [...lines.values()].filter(l => rule(l.r).group === g.id && l.got.length); if (!ls.length) continue; t += sec(esc(g.title)); for (const l of ls) t += row(`${esc(label(l.c[0]))}<small>${esc(rule(l.r).title)}</small>`, l.needs.size > 2 ? 'depends on the part' : esc([...l.needs].join('; ')), lim(l.bad ? false : undefined, l.bad && l.got.length > 1 && typeof l.got[0] === 'boolean' ? esc(val(l.got.find(g => g !== l.c[2]))) : esc(range(l.got, unitOf(l.c)))) + (l.bad && l.got.length > 1 ? ` <span class="fine">${l.bad} of ${l.got.length} short</span>` : l.got.length > 1 ? ` <span class="fine">${l.got.length} parts</span>` : ''), article(l.r) + (rule(l.r).layer && rule(l.r).layer.how !== 'same' ? ', Quebec value' : '')); }
  $('bd-table').innerHTML = `<div class="table-wrap"><table class="bd-sheet"><thead><tr><th scope="col">Item</th><th scope="col">Required or allowed</th><th scope="col">This building, ${esc(dm(x.date))}</th><th scope="col">Source</th></tr></thead><tbody>${t}</tbody></table></div>`;
  // the address card
  const kv = (a, b) => b ? `<dt>${a}</dt><dd>${b}</dd>` : '', pr = x.project || {}, a = [];
  a.push(kv('Address', esc(p.address || (pr.address || '').replace(/, lot.*$/, '')) || 'not in the model'), kv('Lot', p.cadastre_lot ? `${esc(p.cadastre_lot)}, ${n(p.lot.width)} × ${n(p.lot.depth)} m <span class="fine">(size assumed, not surveyed)</span>` : ''), kv('Town', esc(pr.municipality && !/^tbd$/i.test(pr.municipality) ? pr.municipality : (p.typed && p.typed.OB_Site_Municipality || {}).value || '') + (pr.municipality && /^tbd$/i.test(pr.municipality) ? ' <span class="fine">(the model still says “TBD”)</span>' : '')));
  if (p.code) { a.push(kv('Code in force', `${esc(p.code.label)}${prov ? `<span class="fine">In Quebec since ${/\(([^)]+)\)/.exec(prov.building_code_in_force) ? esc(longDate(/\(([^)]+)\)/.exec(prov.building_code_in_force)[1])) : ''}. ${/older rules still usable/.test(prov.building_code_in_force || '') ? 'The older edition can still be used: the switch to the new one alone was suspended on December 11, 2026.' : ''}</span>` : ''}`));
    if (pr.code) a.push(kv('Code the model names', `${esc(pr.code)}${/2015/.test(pr.code) && /2020/.test(p.code.label) ? '<span class="fine">That is the older edition. The checks here use the 2020 one. Choose one edition for the whole permit.</span>' : ''}`)); }
  if (loc) a.push(kv('Town by-laws', `${(loc.read || []).map(l => `<a href="${esc(l.url)}">${esc(l.label.replace(/ \(PDF.*$/, ''))}</a>`).join(', ')}${loc.ask ? `. <a href="${esc(loc.ask.url)}">Permit office</a>` : ''}`));
  if (z) a.push(kv('Zoning by-law', `${esc(z.bylaw_title)}, zone ${esc(z.zone)}, <a href="${esc(z.sheet)}">zone sheet</a>`));
  if (p.fire) a.push(kv('Fire station', `<a href="${esc(p.fire.source_url)}">${esc(p.fire.name)}</a>, ${n(p.fire.km)} km by road, about ${n(p.fire.minutes)} minutes of driving`));
  if (p.climate) a.push(kv('Climate for design', `January low ${String(p.climate.jan25).replace('-', '\u2212')} °C, ${n(p.climate.hdd)} heating degree-days <span class="fine">(${esc(p.climate.name)})</span>`));
  $('bd-card').innerHTML = `<dl class="bd-kv">${a.join('')}</dl>`;
  const s = sitePlan(); $('bd-siteplan').hidden = !s; $('bd-siteplan').innerHTML = s && `${s}<p class="fine">Drawn from the model of ${dm(x.date)}, on an assumed lot. Yards are measured to the centre line of the outside walls.</p>`;
  const o = p.code && p.code.overlay; $('bd-prov').hidden = !o; if (o) $('bd-prov').innerHTML = `<summary>What Quebec changes in these rules (${o.rules.length})</summary><ul>${o.rules.map(q => `<li><b>${esc(q.title || q.id)}.</b> ${esc(q.why)}</li>`).join('')}</ul><p class="fine"><a href="${esc(o.url)}">${esc(o.title)}</a>, read ${esc(day(o.read))}.</p>`;
}
const longDate = s => s.replace(/^Jan\b|^Feb\b|^Mar\b|^Apr\b|^Jun\b|^Jul\b|^Aug\b|^Sep\b|^Oct\b|^Nov\b|^Dec\b/, m => ({ Jan: 'January', Feb: 'February', Mar: 'March', Apr: 'April', Jun: 'June', Jul: 'July', Aug: 'August', Sep: 'September', Oct: 'October', Nov: 'November', Dec: 'December' }[m]));

/* ---------- missing values */
function missing() {
  const m = new Map(); for (const r of v().results) if (r.s === 'missing-info') for (const f of r.m) { if (!m.has(f)) m.set(f, { all: 0, alone: 0, rules: new Set() }); const o = m.get(f); o.all++; if (r.m.length === 1) o.alone++; o.rules.add(r.r); }
  const adv = Object.fromEntries((v().advice || []).map(a => [a.fact, a])), rows = [...m].sort((a, b) => b[1].alone - a[1].alone || b[1].all - a[1].all), top = Math.max(1, ...rows.map(r => r[1].all));
  const line = ([f, o]) => `<tr><th scope="row">${esc(label(f))}<small>${[...o.rules].map(r => esc(rule(r).title)).join('; ')}</small></th><td class="bd-n"><span class="bd-w" style="--w:${100 * o.all / top}%;--a:${100 * o.alone / o.all}%"></span>${o.all}</td><td class="num">${o.alone || ''}</td><td>${adv[f] && !/^The check does not read this/.test(adv[f].text) ? esc(adv[f].text) : ''}</td></tr>`;
  const fill = rows.filter(([f]) => !(adv[f] && adv[f].hand)), hand = rows.filter(([f]) => adv[f] && adv[f].hand), head = '<thead><tr><th scope="col">Missing value</th><th scope="col">Checks waiting</th><th scope="col">Decided by this alone</th><th scope="col">What to do</th></tr></thead>';
  $('bd-miss').innerHTML = `<div class="table-wrap"><table class="bd-missing">${head}<tbody>${fill.length ? '<tr class="gr"><th scope="colgroup" colspan="4">Fill in the model</th></tr>' + fill.map(line).join('') : ''}${hand.length ? '<tr class="gr"><th scope="colgroup" colspan="4">Check by hand: the checker cannot read these from a .vim file yet</th></tr>' + hand.map(line).join('') : ''}</tbody></table></div>`;
}

/* ---------- running */
function draw() { S.level = Math.min(S.level, Math.max(0, v().floors.length - 1)); top(); now(); time(); summary(); missing(); $('bd-story').textContent = v().story ? `${dm(v().date)}: ${v().story}` : ''; history.replaceState(null, '', S.which ? `#${S.which}/${v().date}` : '#'); }
function go(i) { S.at = i; S.sel = null; best(); draw(); }
function best() { const c = {}; for (const r of v().results) if (r.s === 'fail') { const l = levelAt(r.e); if (l >= 0) c[l] = (c[l] || 0) + 1; } if (!c[S.level]) S.level = +(Object.entries(c).sort((a, b) => b[1] - a[1])[0] || [Math.min(1, v().floors.length - 1)])[0]; }
function open(h, which, date) { S.h = H.index(h); S.which = which; const i = h.versions.findIndex(x => x.date === date); S.at = i >= 0 ? i : h.versions.length - 1; S.sel = null; S.level = 0; best(); const c = {}; $('bd-body').hidden = false; $('bd-msg').textContent = ''; for (const b of $('bd-projects').querySelectorAll('[data-p]')) b.setAttribute('aria-pressed', b.dataset.p === which); draw(); }
async function load(which, date) { try { open(await get(`data/dashboard/${which}.json`), which, date); } catch (e) { $('bd-msg').textContent = 'The results could not be loaded. Reload the page to try again.'; console.error(e); } }

const LIBS = ['vim-lib', 'l-vim', 'l-engine', 'l-presence', 'l-advice', 'l-core', 'l-data', 'l-floor']; let libs;
const needLibs = () => libs || (libs = LIBS.reduce((p, id) => p.then(() => new Promise((ok, no) => { const s = document.createElement('script'); s.src = $(id).getAttribute('href'); s.onload = ok; s.onerror = () => no(new Error('A part of the checker could not be loaded.')); document.head.appendChild(s); })), Promise.resolve()).catch(e => { libs = null; throw e; }));
async function own(files) {
  const list = [...files].filter(f => /\.vim$/i.test(f.name)); if (!list.length) { $('bd-msg').textContent = 'Choose .vim files, one for each date. In Revit, the VIM add-in exports them.'; return; }
  try {
    $('bd-msg').textContent = 'Loading the checker…'; await needLibs();
    const deps = { VimFormat: window.VimFormat, OBCVim: window.OBCVim, OBCEngine: window.OBCEngine, OBCPresence: window.OBCPresence, OBCFlex: window.OBCFlex, OBCAdvice: window.OBCAdvice, FloorPlan: window.FloorPlan, data: window.OBC_DATA }, out = [], failed = [];
    const dated = list.map(f => ({ f, date: H.date(f.name) || new Date(f.lastModified).toISOString().slice(0, 10) })).sort((a, b) => a.date.localeCompare(b.date));
    for (const [i, { f, date }] of dated.entries()) { $('bd-msg').textContent = `Checking ${f.name} (${i + 1} of ${dated.length})…`; await new Promise(r => setTimeout(r, 30)); try { out.push(await H.check(await f.arrayBuffer(), { name: f.name, id: (/(?:^|[_\- ])(v\d+)/i.exec(f.name) || [0, 'Version ' + (i + 1)])[1], date }, deps)); } catch (e) { console.error(e); failed.push(f.name); } }
    if (!out.length) throw new Error('None of these files could be read as a .vim model.');
    const pr = out[out.length - 1].project || {}, pt = out[out.length - 1].place, project = { name: H.base(dated[0].f.name), address: (pr.address || '').trim() || undefined };
    if (/^[A-Z]{2}$/.test(pt)) { const a = await get(`api/v1/applies/${pt}.json`).catch(() => null); if (a) project.code = { label: a.ruleset_stack_label, layers: pt === 'QC' ? a.layers : [] }; }
    open(H.join(out, project, window.OBC_DATA.subset.groups), null); if (failed.length) $('bd-msg').textContent = 'Could not read: ' + failed.join(', ') + '.';
  } catch (e) { console.error(e); $('bd-msg').textContent = e.message; }
}

$('bd-projects').insertAdjacentHTML('afterbegin', PROJECTS.map(([id, t]) => `<button type="button" data-p="${id}">${esc(t)}</button>`).join(''));
$('bd-projects').addEventListener('click', e => { const b = e.target.closest('[data-p]'); if (b) load(b.dataset.p); });
$('bd-files').addEventListener('change', e => { own(e.target.files); e.target.value = ''; });
document.addEventListener('dragover', e => { if ([...(e.dataTransfer && e.dataTransfer.types || [])].includes('Files')) e.preventDefault(); });
document.addEventListener('drop', e => { if (e.dataTransfer && e.dataTransfer.files.length) { e.preventDefault(); own(e.dataTransfer.files); } });
$('bd-levels').addEventListener('click', e => { const b = e.target.closest('[data-l]'); if (b) { S.level = +b.dataset.l; now(); } });
$('bd-list').addEventListener('click', e => { const b = e.target.closest('[data-e]'); if (b) show(b.dataset.e); });
$('bd-filter').addEventListener('click', e => { const b = e.target.closest('[data-f]'); if (b) { S.filter = b.dataset.f; time(); } });
for (const id of ['bd-figs', 'bd-grid']) $(id).addEventListener('click', e => { const g = e.target.closest('[data-go]'); if (g) go(+g.dataset.go); });
D.tips(document.getElementById('main'));
const [w, d] = location.hash.slice(1).split('/');
get('data/code/facts.json').then(f => { FACTS = f.facts; }).catch(() => {}).then(() => load(PROJECTS.some(p => p[0] === w) ? w : 'walkup', d));
})();
