/* The code map: every Article of the National Building Code 2020 as one box, sized by its length,
   grouped by Part and Section, coloured by status. Like the progress maps of software decompilation projects.
   Data: data/code/codemap.json (built by tools/build_codemap.py). */
(async function () {
  const M = await fetch('data/code/codemap.json').then(r => r.json());
  const $ = s => document.querySelector(s);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
  const fmt = n => n.toLocaleString('en-CA').replace(/,/g, ' ');
  const VIEWS = {
    clear: {legend: [['auto', 'Rewritten and checked automatically on 3D models'], ['done', 'Rewritten in plain words'], ['bug', 'Rewritten, and we found a bug in the original'], ['todo', 'Not rewritten yet']]},
    place: {legend: [['changed', 'Changed by this place'], ['added', 'Added by this place (not in the national code)'], ['removed', 'Removed or revoked by this place'], ['edition', 'Different because it uses another national edition'], ['minor', 'Wording only'], ['same', 'Same as the national code'], ['out', 'Not compared']]}
  };
  const views = [{id: 'clear', name: 'Clear Code rewrite', group: 'Our rewrite'}, ...M.codes.map(c => ({id: c.code, name: c.name, group: c.kind === 'edition' ? 'National editions' : c.kind === 'city' ? 'Cities' : 'Provinces and territories', c}))];
  let cur = new URLSearchParams(location.search).get('v') || 'clear';
  if (!views.some(v => v.id === cur)) cur = 'clear';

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
    const extra = view.c ? view.c.added.map(a => ({...a, w: 60, added: true, s: a.a.split('.').slice(0, 2).join('.')})) : [];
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
    if (a.added) return 'added';
    if (view.c.scope && `${a.d}-${a.a.split('.')[0]}` !== view.c.scope) return 'out';
    return view.c.status[k] || 'same';
  }

  function render() {
    const view = views.find(v => v.id === cur), W = 1200, H = 760, HEAD = 15;
    $('#cm-views').innerHTML = [...new Set(views.map(v => v.group))].map(g => `<div class="cm-vgroup"><span>${g}</span>${views.filter(v => v.group === g).map(v => `<button type="button" data-v="${v.id}" aria-pressed="${v.id === cur}">${esc(v.name)}</button>`).join('')}</div>`).join('');
    const T = tree(view), counts = {}, wcount = {};
    let svg = '';
    for (const p of squarify(T, 0, 0, W, H)) {
      svg += `<g class="cm-part"><rect class="cm-pbox" x="${p.x}" y="${p.y}" width="${p.w}" height="${p.h}"/>`;
      const showHead = p.h > HEAD * 2 && p.w > 40;
      for (const s of squarify(p.secs, p.x + 1, p.y + (showHead ? HEAD : 1), p.w - 2, p.h - (showHead ? HEAD + 1 : 2))) {
        const sh = s.h > 30 && s.w > 60 ? 11 : 0;
        svg += `<rect class="cm-sbox" x="${s.x}" y="${s.y}" width="${s.w}" height="${s.h}"/>`;
        for (const a of squarify(s.arts.map(a => ({...a, v: a.w})).sort((x, y) => artCmp(x.a, y.a)), s.x + 1, s.y + 1 + sh, s.w - 2, s.h - 2 - sh)) {
          const st = status(view, a); counts[st] = (counts[st] || 0) + 1; wcount[st] = (wcount[st] || 0) + a.w;
          const rid = view.id === 'clear' && M.clear[`${a.d}|${a.a}`] ? M.clear[`${a.d}|${a.a}`].id : '';
          svg += `<rect class="cm-a ${st}" x="${(a.x + .4).toFixed(1)}" y="${(a.y + .4).toFixed(1)}" width="${Math.max(.3, a.w - .8).toFixed(1)}" height="${Math.max(.3, a.h - .8).toFixed(1)}" data-k="${a.d}|${a.a}" data-t="${esc(a.t)}" data-s="${st}"${rid ? ` data-r="${rid}"` : ''}/>`;
        }
        if (sh) svg += `<text class="cm-st" x="${s.x + 3}" y="${s.y + 9}">${esc(clip(`${s.k.split('|')[1]} ${M.sections[s.k] || ''}`, s.w))}</text>`;
      }
      if (showHead) svg += `<text class="cm-pt" x="${p.x + 4}" y="${p.y + 11}">${esc(clip(`${p.k.startsWith('B-') ? 'Part ' + p.k.slice(2) : 'Division ' + p.k[0] + ', Part ' + p.k.slice(2)} · ${M.parts[p.k]} · ${pctOf(p, view)}`, p.w))}</text>`;
      svg += '</g>';
    }
    $('#cm-map').innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Map of every Article of the national code, coloured by status">${svg}</svg>`;
    const all = Object.values(counts).reduce((a, b) => a + b, 0);
    if (view.id === 'clear') {
      const done = (counts.auto || 0) + (counts.done || 0) + (counts.bug || 0), dw = (wcount.auto || 0) + (wcount.done || 0) + (wcount.bug || 0), tw = Object.values(wcount).reduce((a, b) => a + b, 0);
      $('#cm-head').innerHTML = `<b>${(100 * dw / tw).toFixed(1)}% of the national building code rewritten in plain words: ${fmt(done)} of ${fmt(all)} Articles</b><span>${fmt(counts.auto || 0)} checked automatically on 3D models · ${fmt(counts.bug || 0)} with a bug found in the original · ${fmt(counts.todo || 0)} still to rewrite. Part 3 (large buildings) is done; Part 9 (houses and small buildings) is nearly done.</span>`;
    } else {
      const c = view.c, diff = (counts.changed || 0) + (counts.removed || 0), ed = counts.edition || 0;
      $('#cm-head').innerHTML = `<b>${esc(c.name)}: ${fmt(diff)} national Articles changed or removed, ${fmt(counts.added || 0)} added${ed ? `, ${fmt(ed)} different through another national edition` : ''}</b><span>${esc(c.label)}. ${c.how === 'diff' ? 'Compared Article by Article with the national code 2020.' : 'Read from the amendment list; a change to a whole Section counts every Article in it, a change to one Sentence counts its Article.'}${c.scope ? ' Only Part 9 was compared.' : ''} <a href="diff.html">Details in Compare codes</a>.</span>`;
    }
    $('#cm-legend').innerHTML = VIEWS[view.id === 'clear' ? 'clear' : 'place'].legend.filter(([k]) => counts[k] || view.id === 'clear').map(([k, t]) => `<span><i class="cm-a ${k}"></i>${t} <b>${fmt(counts[k] || 0)}</b></span>`).join('');
  }
  const clip = (t, w) => t.length * 6 > w - 6 ? t.slice(0, Math.max(0, Math.floor((w - 6) / 6) - 1)) + (w > 30 ? '…' : '') : t;
  const artCmp = (a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < 4; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0); return 0; };
  function pctOf(p, view) {
    let n = 0, t = 0;
    for (const s of p.secs) for (const a of s.arts) { const st = status(view, a); t++; if (view.id === 'clear' ? st !== 'todo' : ['changed', 'removed', 'added', 'edition'].includes(st)) n++; }
    return view.id === 'clear' ? `${Math.round(100 * n / t)}% rewritten` : st0(view, p) ? 'not compared' : `${Math.round(100 * n / t)}% different`;
  }
  const st0 = (view, p) => view.c && view.c.scope && view.c.scope !== p.k;

  // ---- interaction
  const tip = $('#cm-tip');
  const SNAME = Object.fromEntries([...VIEWS.clear.legend, ...VIEWS.place.legend]);
  $('#cm-map').addEventListener('mousemove', e => {
    const r = e.target.closest('.cm-a'); if (!r) { tip.hidden = true; return; }
    const [d, a] = r.dataset.k.split('|');
    tip.innerHTML = `<b>${d === 'B' ? '' : 'Division ' + d + ', '}Article ${a}</b> ${esc(r.dataset.t)}<br><span>${SNAME[r.dataset.s]}</span>${r.dataset.r ? '<br><i>Click to read it in Clear Code</i>' : ''}`;
    tip.hidden = false; const box = $('#cm-map').getBoundingClientRect();
    tip.style.left = Math.min(e.clientX - box.left + 14, box.width - 260) + 'px'; tip.style.top = (e.clientY - box.top + 14) + 'px';
  });
  $('#cm-map').addEventListener('mouseleave', () => { tip.hidden = true; });
  $('#cm-map').addEventListener('click', e => { const r = e.target.closest('.cm-a[data-r]'); if (r) location.href = 'book.html' + (r.dataset.r.startsWith('p3-') ? '?part=3' : '') + '#r-' + r.dataset.r; });
  $('#cm-views').addEventListener('click', e => { const b = e.target.closest('button[data-v]'); if (!b) return; cur = b.dataset.v; history.replaceState(null, '', cur === 'clear' ? location.pathname : '?v=' + cur); render(); });
  render();
})();
