/* The code map: every Article of the National Building Code 2020 as one box, sized by its length,
   grouped by Part and Section, coloured by status. Like the progress maps of software decompilation projects.
   Data: data/code/codemap.json (built by tools/build_codemap.py). */
(async function () {
  const M = await fetch('data/code/codemap.json').then(r => r.json());
  const $ = s => document.querySelector(s);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
  const fmt = n => n.toLocaleString('en-CA').replace(/,/g, ' ');
  const money = n => 'CA$' + fmt(Math.round(n));
  const VIEWS = {
    clear: {legend: [['auto', 'Rewritten and checked automatically on 3D models'], ['done', 'Rewritten in plain words'], ['bug', 'Rewritten, and we found a bug in the original'], ['todo', 'Not rewritten yet']]},
    paid: {legend: [['spaid', 'Needs at least one standard you have to buy'], ['sview', 'Free to read on screen only (no copy to keep)'], ['sfree', 'Only free standards'], ['snone', 'Cites no standard']]},
    place: {legend: [['changed', 'Changed by this place'], ['added', 'Added by this place (not in the national code)'], ['removed', 'Removed or revoked by this place'], ['edition', 'Different because it uses another national edition'], ['minor', 'Wording only'], ['same', 'Same as the national code'], ['out', 'Not compared']]}
  };
  const views = [{id: 'clear', name: 'Clear Code rewrite', group: 'Our rewrite'}, {id: 'paid', name: 'Paid standards', group: 'Mandatory standards'}, ...M.codes.map(c => ({id: c.code, name: c.name, group: c.kind === 'edition' ? 'National editions' : c.kind === 'city' ? 'Cities' : 'Provinces and territories', c}))];
  const vkind = id => id === 'clear' || id === 'paid' ? id : 'place';
  const ACCESS = {free: 'Free', view: 'Free to view', paid: 'Paid'};
  // the standards an Article makes mandatory, and the worst access among them
  const stdOf = k => (M.std[k] || []).map(n => M.standards[n]);
  const stdStatus = k => { const a = stdOf(k).map(s => s.a); return a.includes('paid') ? 'spaid' : a.includes('view') ? 'sview' : a.length ? 'sfree' : 'snone'; };
  let cur = new URLSearchParams(location.search).get('v') || 'clear';
  if (!views.some(v => v.id === cur)) cur = 'clear';
  let sel = '', added = {};  // the open Article ("B|9.8.4.1.") and the Articles the current place added

  // ---- squarified treemap
  function squarify(items, x, y, w, h) {
    const total = items.reduce((s, i) => s + i.v, 0), out = [];
    if (!total || w <= 0 || h <= 0) return out;
    const scale = w * h / total;
    let rest = items.map(i => ({...i, ar: i.v * scale}));
    while (rest.length) {
      const short = Math.min(w, h); let row = [rest[0]], best = worst(row, short);
      for (let k = 1; k < rest.length; k++) { const t = worst([...row, rest[k]], short); if (t > best) break; row.push(rest[k]); best = t; }
      const sum = row.reduce((s, r) => s + r.ar, 0), thick = sum / short;
      let off = 0;
      for (const r of row) { const len = r.ar / thick;
        out.push(w >= h ? {...r, x, y: y + off, w: thick, h: len} : {...r, x: x + off, y, w: len, h: thick}); off += len; }
      if (w >= h) { x += thick; w -= thick; } else { y += thick; h -= thick; }
      rest = rest.slice(row.length);
    }
    return out;
  }
  function worst(row, short) { const s = row.reduce((a, r) => a + r.ar, 0), mx = Math.max(...row.map(r => r.ar)), mn = Math.min(...row.map(r => r.ar));
    return Math.max(short * short * mx / (s * s), s * s / (short * short * mn)); }

  // ---- hierarchy: Part > Section > Article
  function tree(view) {
    const extra = view.c && view.c.added ? view.c.added.map(a => ({...a, w: 60, added: true, s: a.a.split('.').slice(0, 2).join('.')})) : [];
    const parts = {};
    for (const a of [...M.articles, ...extra]) {
      const pk = `${a.d}-${a.a.split('.')[0]}`; if (!M.parts[pk]) continue;
      const p = parts[pk] = parts[pk] || {k: pk, secs: {}}; const sk = `${a.d}|${a.s}`;
      (p.secs[sk] = p.secs[sk] || {k: sk, arts: []}).arts.push(a);
    }
    return Object.values(parts).map(p => ({...p, secs: Object.values(p.secs).map(s => ({...s, v: s.arts.reduce((t, a) => t + a.w, 0)})).sort((a, b) => b.v - a.v)}))
      .map(p => ({...p, v: p.secs.reduce((t, s) => t + s.v, 0)})).sort((a, b) => b.v - a.v);
  }
  function status(view, a) {
    const k = `${a.d}|${a.a}`;
    if (view.id === 'clear') return M.clear[k] ? M.clear[k].s : 'todo';
    if (view.id === 'paid') return a.added ? 'snone' : stdStatus(k);
    if (a.added) return 'added';
    if (view.c.scope && `${a.d}-${a.a.split('.')[0]}` !== view.c.scope) return 'out';
    return view.c.status[k] || 'same';
  }

  function render() {
    const view = views.find(v => v.id === cur), W = 1200, H = 760, HEAD = 15;
    $('#cm-views').innerHTML = [...new Set(views.map(v => v.group))].map(g => `<div class="cm-vgroup"><span>${g}</span>${views.filter(v => v.group === g).map(v => `<button type="button" data-v="${v.id}" aria-pressed="${v.id === cur}">${esc(v.name)}</button>`).join('')}</div>`).join('');
    const T = tree(view), counts = {}, wcount = {}; added = {};
    let svg = '';
    for (const p of squarify(T, 0, 0, W, H)) {
      svg += `<g class="cm-part"><rect class="cm-pbox" x="${p.x}" y="${p.y}" width="${p.w}" height="${p.h}"/>`;
      const showHead = p.h > HEAD * 2 && p.w > 40;
      for (const s of squarify(p.secs, p.x + 1, p.y + (showHead ? HEAD : 1), p.w - 2, p.h - (showHead ? HEAD + 1 : 2))) {
        const sh = s.h > 30 && s.w > 60 ? 11 : 0;
        svg += `<rect class="cm-sbox" x="${s.x}" y="${s.y}" width="${s.w}" height="${s.h}"/>`;
        for (const a of squarify(s.arts.map(a => ({...a, v: a.w})).sort((x, y) => artCmp(x.a, y.a)), s.x + 1, s.y + 1 + sh, s.w - 2, s.h - 2 - sh)) {
          const st = status(view, a); counts[st] = (counts[st] || 0) + 1; wcount[st] = (wcount[st] || 0) + a.w;
          const ak = `${a.d}|${a.a}`; if (a.added) added[ak] = a;
          svg += `<rect class="cm-a ${st}${ak === sel ? ' sel' : ''}" x="${(a.x + .4).toFixed(1)}" y="${(a.y + .4).toFixed(1)}" width="${Math.max(.3, a.w - .8).toFixed(1)}" height="${Math.max(.3, a.h - .8).toFixed(1)}" data-k="${a.d}|${a.a}" data-t="${esc(a.t)}" data-s="${st}"/>`;
        }
        if (sh) svg += `<text class="cm-st" x="${s.x + 3}" y="${s.y + 9}">${esc(clip(`${s.k.split('|')[1]} ${M.sections[s.k] || ''}`, s.w))}</text>`;
      }
      if (showHead) svg += `<text class="cm-pt" x="${p.x + 4}" y="${p.y + 11}">${esc(clip(`${p.k.startsWith('B-') ? 'Part ' + p.k.slice(2) : 'Division ' + p.k[0] + ', Part ' + p.k.slice(2)} · ${M.parts[p.k]} · ${pctOf(p, view)}`, p.w))}</text>`;
      svg += '</g>';
    }
    $('#cm-map').innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="application" tabindex="0" aria-label="Map of every Article of the national code, coloured by status. Use the arrow keys to move from one Article to the next; the details show below the map." aria-describedby="cm-help">${svg}</svg>`;
    const all = Object.values(counts).reduce((a, b) => a + b, 0);
    if (view.id === 'clear') {
      const done = (counts.auto || 0) + (counts.done || 0) + (counts.bug || 0), dw = (wcount.auto || 0) + (wcount.done || 0) + (wcount.bug || 0), tw = Object.values(wcount).reduce((a, b) => a + b, 0);
      $('#cm-head').innerHTML = `<b>${(100 * dw / tw).toFixed(1)}% of the national building code rewritten in plain words: ${fmt(done)} of ${fmt(all)} Articles</b><span>${fmt(counts.auto || 0)} checked automatically on 3D models · ${fmt(counts.bug || 0)} with a bug found in the original · ${fmt(counts.todo || 0)} still to rewrite. Part 9 (houses and small buildings) comes first.</span>`;
    } else if (view.id === 'paid') {
      const paid = new Set(), view_ = new Set(); let nPaid = 0, nView = 0, nFree = 0;
      for (const a of M.articles) { const k = `${a.d}|${a.a}`, st = stdStatus(k);
        if (st === 'spaid') nPaid++; else if (st === 'sview') nView++; else if (st === 'sfree') nFree++;
        for (const s of stdOf(k)) if (s.a === 'paid') paid.add(s); else if (s.a === 'view') view_.add(s); }
      const priced = [...paid].filter(s => s.cad != null), cost = priced.reduce((t, s) => t + s.cad, 0), nop = paid.size - priced.length;
      $('#cm-head').innerHTML = `<b>${fmt(nPaid)} of ${fmt(M.articles.length)} Articles make you follow a standard you have to buy</b><span>They point to ${fmt(paid.size)} different paid standards. Buying one copy of each costs about ${money(cost)}${nop ? `, plus ${fmt(nop)} with no published price` : ''}. ${fmt(nView)} more Articles only need standards you can read on screen for free, and ${fmt(nFree)} only free ones. Counts the rules of Division B; explanatory notes are not law. <a href="standards.html">All mandatory standards and prices</a>.</span>`;
    } else {
      const c = view.c, diff = (counts.changed || 0) + (counts.removed || 0), ed = counts.edition || 0;
      $('#cm-head').innerHTML = `<b>${esc(c.name)}: ${fmt(diff)} national Articles changed or removed, ${fmt(counts.added || 0)} added${ed ? `, ${fmt(ed)} different through another national edition` : ''}</b><span>${esc(c.label)}. ${c.how === 'diff' ? 'Compared Article by Article with the national code 2020.' : 'Read from the amendment list; a change to a whole Section counts every Article in it, a change to one Sentence counts its Article.'}${c.scope ? ' Only Part 9 was compared.' : ''} <a href="diff.html">Details in Compare codes</a>.</span>`;
    }
    $('#cm-legend').innerHTML = VIEWS[vkind(view.id)].legend.filter(([k]) => counts[k] || view.id === 'clear' || view.id === 'paid').map(([k, t]) => `<span><i class="cm-a ${k}"></i>${t} <b>${fmt(counts[k] || 0)}</b></span>`).join('');
  }
  const clip = (t, w) => t.length * 6 > w - 6 ? t.slice(0, Math.max(0, Math.floor((w - 6) / 6) - 1)) + (w > 30 ? '…' : '') : t;
  const artCmp = (a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < 4; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0); return 0; };
  function pctOf(p, view) {
    let n = 0, t = 0;
    for (const s of p.secs) for (const a of s.arts) { const st = status(view, a); t++; if (view.id === 'clear' ? st !== 'todo' : ['changed', 'removed', 'added', 'edition'].includes(st)) n++; }
    if (view.id === 'paid') { n = 0; for (const s of p.secs) for (const a of s.arts) if (status(view, a) === 'spaid') n++; return `${Math.round(100 * n / t)}% need a paid standard`; }
    return view.id === 'clear' ? `${Math.round(100 * n / t)}% rewritten` : st0(view, p) ? 'not compared' : `${Math.round(100 * n / t)}% different`;
  }
  const st0 = (view, p) => view.c && view.c.scope && view.c.scope !== p.k;

  // ---- interaction
  const tip = $('#cm-tip'), det = $('#cm-detail');
  const SNAME = Object.fromEntries([...VIEWS.clear.legend, ...VIEWS.paid.legend, ...VIEWS.place.legend]);
  const byKey = Object.fromEntries(M.articles.map(a => [`${a.d}|${a.a}`, a]));
  const inOrder = () => [...M.articles, ...Object.values(added)].sort((x, y) => x.d.localeCompare(y.d) || artCmp(x.a, y.a)).map(a => `${a.d}|${a.a}`);
  const artName = k => { const [d, a] = k.split('|'); return `${d === 'B' ? '' : 'Division ' + d + ', '}Article ${a}`; };
  let issues = null;  // bug titles, loaded the first time a box with bugs is opened
  const loadIssues = () => issues || (issues = fetch('data/issues.json').then(r => r.json()).then(d => Object.fromEntries(d.issues.map(i => [i.id, i.title]))).catch(() => ({})));

  $('#cm-map').addEventListener('mousemove', e => {
    const r = e.target.closest('.cm-a'); if (!r) { tip.hidden = true; return; }
    tip.innerHTML = `<b>${artName(r.dataset.k)}</b> ${esc(r.dataset.t)}<br><span>${SNAME[r.dataset.s]}</span><br><i>Click for details</i>`;
    tip.hidden = false; const box = $('#cm-map').getBoundingClientRect();
    tip.style.left = Math.min(e.clientX - box.left + 14, box.width - 260) + 'px'; tip.style.top = (e.clientY - box.top + 14) + 'px';
  });
  $('#cm-map').addEventListener('mouseleave', () => { tip.hidden = true; });
  $('#cm-map').addEventListener('click', e => { const r = e.target.closest('.cm-a'); if (r) open(r.dataset.k, true); });
  $('#cm-map').addEventListener('keydown', e => {
    const step = {ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1, PageDown: 10, PageUp: -10}[e.key];
    if (step) { e.preventDefault(); const o = inOrder(); let i = o.indexOf(sel); i = i < 0 ? (step > 0 ? 0 : o.length - 1) : Math.max(0, Math.min(o.length - 1, i + step)); open(o[i], false); }
    else if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); const o = inOrder(); open(o[e.key === 'Home' ? 0 : o.length - 1], false); }
    else if (e.key === 'Enter' && sel) { e.preventDefault(); det.querySelector('h2').focus(); }
    else if (e.key === 'Escape' && sel) close();
  });
  $('#cm-views').addEventListener('click', e => { const b = e.target.closest('button[data-v]'); if (!b) return; cur = b.dataset.v; history.replaceState(null, '', (cur === 'clear' ? location.pathname : '?v=' + cur) + location.hash); render(); if (sel) open(sel, false); });
  $('#cm-go').addEventListener('submit', e => {
    e.preventDefault(); const q = $('#cm-q').value.trim().replace(/^(article|art\.?)\s*/i, ''), m = q.match(/^(?:([ABC])[\s|,-]*)?(\d+\.\d+\.\d+\.\d+)\.?/i);
    const msg = $('#cm-go-msg');
    if (!m) { msg.textContent = 'Type an Article number with four parts, like 9.8.4.1.'; return; }
    const a = m[2] + '.', d = m[1] ? m[1].toUpperCase() : ['B', 'A', 'C'].find(x => byKey[`${x}|${a}`] || added[`${x}|${a}`]);
    if (!d || !(byKey[`${d}|${a}`] || added[`${d}|${a}`])) { msg.textContent = `There is no Article ${a} in this map.`; return; }
    msg.textContent = ''; open(`${d}|${a}`, true);
  });

  function open(k, focus) {
    const a = byKey[k] || added[k]; if (!a) return close();
    sel = k;
    document.querySelectorAll('.cm-a.sel').forEach(r => r.classList.remove('sel'));
    const rect = document.querySelector(`.cm-a[data-k="${CSS.escape(k)}"]`); if (rect) rect.classList.add('sel');
    const view = views.find(v => v.id === cur), st = status(view, a), [d, num] = k.split('|'), pk = `${d}-${num.split('.')[0]}`;
    const secNum = num.split('.').slice(0, 2).join('.'), subNum = num.split('.').slice(0, 3).join('.');
    const rules = M.rules[k] || (M.clear[k] ? [M.clear[k].id] : []), bugs = M.bugs[k] || [];
    const secBugs = [...new Set([...(M.bug_sections[`${d}|${secNum}`] || []), ...(M.bug_sections[`${d}|${subNum}`] || [])])].filter(b => !bugs.includes(b));
    const stds = a.added ? [] : stdOf(k).slice().sort((x, y) => ['paid', 'view', 'free'].indexOf(x.a) - ['paid', 'view', 'free'].indexOf(y.a) || x.n.localeCompare(y.n));
    const bugList = (ids, t) => ids.map(id => `<li><a href="bugs.html#${esc(id)}">${esc(id)}</a> <span data-bug="${esc(id)}">${esc(t[id] || '')}</span></li>`).join('');
    const where = view.c ? (view.c.kind === 'edition' ? 'diff.html' : `diff.html#${encodeURIComponent(view.c.code)}`) : '';
    det.innerHTML = `<button type="button" class="cm-x" aria-label="Close the details">×</button>
      <p class="cm-crumb">${esc(pk.startsWith('B-') ? 'Part ' + pk.slice(2) : 'Division ' + d + ', Part ' + pk.slice(2))} · ${esc(M.parts[pk] || '')} › Section ${esc(secNum)} ${esc(M.sections[`${d}|${secNum}`] || '')}</p>
      <h2 tabindex="-1">${artName(k)} <span>${esc(a.t)}</span></h2>
      <p class="cm-st-now"><i class="cm-a ${st}"></i><b>${esc(view.name)}:</b> ${esc(SNAME[st] || st)}${a.added ? '. This Article is not in the national code.' : ''}</p>
      <div class="cm-cols">
        <section><h3>Clear Code</h3>${rules.length ? `<ul>${rules.map(id => `<li><a href="book.html#r-${esc(id)}">Read rule <code>${esc(id)}</code></a></li>`).join('')}</ul>` : `<p class="muted">Not rewritten in plain words yet. ${pk === 'B-9' ? 'Part 9 is under way.' : 'We started with Part 9.'}</p>`}</section>
        <section><h3>Bugs</h3>${bugs.length || secBugs.length ? `${bugs.length ? `<ul>${bugList(bugs, {})}</ul>` : '<p class="muted">None logged on this Article.</p>'}${secBugs.length ? `<p class="cm-sub">About its whole Section or Subsection:</p><ul>${bugList(secBugs, {})}</ul>` : ''}` : '<p class="muted">None logged. <a href="report.html">Report one</a>.</p>'}</section>
        <section class="cm-wide"><h3>Standards it makes mandatory</h3>${stds.length ? `<ul class="cm-stds">${stds.map(s => `<li><span class="cm-acc ${s.a}">${ACCESS[s.a] || s.a}</span> <b>${esc(s.p)} ${esc(s.n)}</b> ${esc(s.t)}${s.a === 'paid' ? (s.cad != null ? ` <em>about ${money(s.cad)}</em>` : ' <em>price not published</em>') : s.a === 'view' ? ` <em>free to read on screen${s.cad != null ? `, about ${money(s.cad)} for a copy to keep` : ''}</em>` : ''}</li>`).join('')}</ul><p class="cm-sub"><a href="standards.html">How we checked access and prices</a></p>` : `<p class="muted">${a.added || d !== 'B' ? 'Not counted here: we only read the standards cited in Division B of the national code.' : 'Cites no outside standard.'}</p>`}</section>
        ${view.c ? `<section class="cm-wide"><h3>${esc(view.c.name)}</h3><p><a href="${where}">Compare ${esc(view.c.name)} with the national code</a>${view.c.how === 'amendments' ? ' (read from its amendment list)' : ''}.</p></section>` : ''}
      </div>`;
    det.hidden = false;
    if (bugs.length || secBugs.length) loadIssues().then(t => det.querySelectorAll('[data-bug]').forEach(s => { s.textContent = t[s.dataset.bug] || ''; }));
    const h = '#a=' + k; if (location.hash !== h) history.replaceState(null, '', location.pathname + location.search + h);
    $('#cm-live').textContent = `${artName(k)}, ${a.t}: ${SNAME[st] || st}`;
    if (focus) { det.querySelector('h2').focus({preventScroll: true}); const b = det.getBoundingClientRect(); if (b.top > innerHeight - 80 || b.bottom < 0) det.scrollIntoView({behavior: 'smooth', block: 'nearest'}); }
  }
  function close() {
    const back = sel; sel = ''; det.hidden = true; det.innerHTML = '';
    document.querySelectorAll('.cm-a.sel').forEach(r => r.classList.remove('sel'));
    history.replaceState(null, '', location.pathname + location.search);
    if (back) $('#cm-map svg').focus({preventScroll: true});
  }
  det.addEventListener('click', e => { if (e.target.closest('.cm-x')) close(); });
  det.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
  const fromHash = () => { const m = decodeURIComponent(location.hash).match(/^#a=([ABC]\|[\d.]+)$/); if (m && (byKey[m[1]] || added[m[1]])) open(m[1], false); else if (sel && !m) close(); };
  addEventListener('hashchange', fromHash);
  render();
  fromHash();
})();
