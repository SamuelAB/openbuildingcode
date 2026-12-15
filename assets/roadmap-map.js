/* The Code map on the Roadmap: every Article of the national Building Code as one box, coloured by how far Clear Code has got,
   with a bar for each of the other national codes. Reads the same data as codemap.html (data/code/codemap.json) and uses assets/treemap.js.
   Markup: <div id="rm-map" data-up="../"></div> */
(async function () {
  const el = document.getElementById('rm-map'); if (!el || !window.BCTreemap) return;
  const up = el.dataset.up || '', sq = BCTreemap.squarify;
  const fmt = n => n.toLocaleString('en-CA').replace(/,/g, ' ');
  const esc = s => String(s).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
  const css = document.createElement('style');
  css.textContent = `.rm-map{background:#15181c;border-radius:12px;padding:12px;color:#e8ebef;margin:16px 0}
.rm-map b.rm-h{display:block;font-size:1.05rem;color:#fff}.rm-map .rm-s{font-size:.85rem;color:#b9c0c8}
.rm-map a{color:#9cc0ff}.rm-map svg{display:block;width:100%;height:auto;margin:8px 0}
.rm-map .p{fill:#0c0e10}.rm-map .s{fill:#1b1f24;stroke:#0c0e10}.rm-map .t{fill:#fff;font:700 11px sans-serif}
.rm-map .todo{fill:#4a525c}.rm-map .done{fill:#3fa34d}.rm-map .auto{fill:#8be07f}.rm-map .bug{fill:#e5533d}
.rm-leg{display:flex;flex-wrap:wrap;gap:4px 14px;font-size:.8rem;color:#cfd5db}.rm-leg i{display:inline-block;width:11px;height:11px;border-radius:2px;margin-right:5px;vertical-align:-1px}
.rm-bars{display:grid;grid-template-columns:auto 1fr auto;gap:4px 10px;align-items:center;font-size:.85rem;margin-top:10px}
.rm-bar{height:10px;background:#4a525c;border-radius:5px;overflow:hidden}.rm-bar span{display:block;height:100%;background:#3fa34d}`;
  document.head.appendChild(css);
  const M = await fetch(up + 'data/code/codemap.json').then(r => r.json()).catch(() => null);
  if (!M) { el.innerHTML = `<p><a href="${up}codemap.html">Open the Code map</a></p>`; return; }
  const st = a => (M.clear[`${a.d}|${a.a}`] || {}).s || 'todo';
  // Part > Section > Article, sized by words
  const parts = {};
  for (const a of M.articles) { const pk = `${a.d}-${a.a.split('.')[0]}`; if (!M.parts[pk]) continue;
    const p = parts[pk] = parts[pk] || {k: pk, secs: {}}; (p.secs[a.s] = p.secs[a.s] || {arts: []}).arts.push(a); }
  const T = Object.values(parts).map(p => { const secs = Object.values(p.secs).map(s => ({...s, v: s.arts.reduce((t, a) => t + a.w, 0)})).sort((a, b) => b.v - a.v);
    return {...p, secs, v: secs.reduce((t, s) => t + s.v, 0)}; }).sort((a, b) => b.v - a.v);
  const W = 1000, H = 420; let svg = '', n = {}, words = 0, wdone = 0;
  for (const p of sq(T, 0, 0, W, H)) {
    svg += `<rect class="p" x="${p.x}" y="${p.y}" width="${p.w}" height="${p.h}"/>`;
    const head = p.h > 34 && p.w > 50 ? 14 : 1;
    let pd = 0, pn = 0;
    for (const s of sq(p.secs, p.x + 1, p.y + head, p.w - 2, p.h - head - 1)) {
      svg += `<rect class="s" x="${s.x}" y="${s.y}" width="${s.w}" height="${s.h}"/>`;
      for (const a of sq(s.arts.map(a => ({...a, v: a.w})), s.x + .5, s.y + .5, s.w - 1, s.h - 1)) {
        const k = st(a); n[k] = (n[k] || 0) + 1; words += a.w; pn++; if (k !== 'todo') { wdone += a.w; pd++; }
        svg += `<rect class="${k}" x="${(a.x + .3).toFixed(1)}" y="${(a.y + .3).toFixed(1)}" width="${Math.max(.2, a.w - .6).toFixed(1)}" height="${Math.max(.2, a.h - .6).toFixed(1)}"><title>Article ${esc(a.a)} ${esc(a.t)}</title></rect>`;
      }
    }
    if (head > 1) { const lab = `Part ${p.k.slice(2)}${p.k[0] !== 'B' ? ' (Division ' + p.k[0] + ')' : ''} · ${Math.round(100 * pd / pn)}%`;
      svg += `<text class="t" x="${p.x + 4}" y="${p.y + 11}">${esc(lab.length * 6.5 > p.w ? lab.slice(0, Math.max(0, Math.floor(p.w / 6.5) - 1)) + '…' : lab)}</text>`; }
  }
  const all = M.articles.length, done = all - (n.todo || 0);
  // the other national codes: Articles rewritten so far (none yet unless their rule files exist)
  const others = await Promise.all([['NFC', 'Fire Code'], ['NPC', 'Plumbing Code'], ['NECB', 'Energy Code']].map(([c, nm]) =>
    fetch(`${up}data/code/codemap-${c}.json`).then(r => r.json()).then(d => ({c, nm, n: d.articles.length, d: Object.keys(d.clear || {}).length})).catch(() => null)));
  const bars = [{c: 'NBC', nm: 'Building Code', n: all, d: done}, ...others.filter(Boolean)];
  el.className = 'rm-map';
  el.innerHTML = `<b class="rm-h">Where we are: ${(100 * wdone / words).toFixed(0)}% of the national Building Code rewritten in plain words (${fmt(done)} of ${fmt(all)} Articles)</b>
    <span class="rm-s">Each box is one Article, as big as its text is long, grouped by Part. Green is rewritten, grey is still to do. Like the progress map of a software decompilation project, it fills in as we go. <a href="${up}codemap.html">Open the full Code map</a> to click any box, or see the Fire, Plumbing and Energy codes, provinces and towns.</span>
    <a href="${up}codemap.html" aria-label="Open the full Code map"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Map of the ${fmt(all)} Articles of the national Building Code; ${fmt(done)} rewritten">${svg}</svg></a>
    <div class="rm-leg"><span><i class="done" style="background:#3fa34d"></i>Rewritten ${fmt(n.done || 0)}</span><span><i style="background:#8be07f"></i>Rewritten and checked on 3D models ${fmt(n.auto || 0)}</span><span><i style="background:#e5533d"></i>Rewritten, bug found in the original ${fmt(n.bug || 0)}</span><span><i style="background:#4a525c"></i>Still to rewrite ${fmt(n.todo || 0)}</span></div>
    <div class="rm-bars">${bars.map(b => `<span>${b.nm}</span><span class="rm-bar"><span style="width:${(100 * b.d / b.n).toFixed(1)}%"></span></span><span>${fmt(b.d)} of ${fmt(b.n)} Articles</span>`).join('')}</div>`;
})();
