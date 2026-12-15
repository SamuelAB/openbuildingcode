// Compare codes: the national code as one book, and each province's or territory's copy with the changed share marked.
// Each page has 100 squares, so one coloured square is one percent of the national articles. Data: data/diffs/overview.json.
(async function () {
  const host = document.getElementById('diff-books'); if (!host) return;
  const ov = await fetch('data/diffs/overview.json').then(r => r.json()).catch(() => null);
  if (!ov) { host.remove(); return; }
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const flag = c => window.BCFlag ? BCFlag(c, 1) : '';
  const rows = ov.rows.filter(r => r.model !== 'city').sort((a, b) => (b.pct || 0) - (a.pct || 0));
  const page = (n, dot, seed) => {
    // spread the marked squares over the page in a fixed, repeatable order
    const order = Array.from({ length: 100 }, (_, i) => i).sort((a, b) => ((a * 37 + seed * 11) % 101) - ((b * 37 + seed * 11) % 101));
    const on = new Set(order.slice(0, n)), half = dot ? order[0] : -1;
    let s = '<svg viewBox="0 0 64 80" aria-hidden="true"><path class="pg" d="M3 2h46l12 12v64H3z"/><path class="fold" d="M49 2v12h12z"/>';
    for (let i = 0; i < 100; i++) { const x = 8 + (i % 10) * 4.9, y = 20 + Math.floor(i / 10) * 5.4;
      s += i === half ? `<rect class="c0" x="${x}" y="${y}" width="3.7" height="4.1" rx=".6"/><rect class="c1" x="${x + .9}" y="${y + 1.1}" width="1.9" height="1.9" rx=".4" style="--d:300ms"/>`
        : `<rect class="${on.has(i) ? 'c1' : 'c0'}" x="${x}" y="${y}" width="3.7" height="4.1" rx=".6"${on.has(i) ? ` style="--d:${200 + order.indexOf(i) * 18}ms"` : ''}/>`; }
    return s + '</svg>';
  };
  const text = r => r.pct == null ? 'not measured' : r.touched === 0 ? 'no changes' : r.pct < 0.5 ? `${r.touched} ${r.touched === 1 ? 'rule' : 'rules'}` : `${r.minimum ? 'at least ' : ''}${Math.round(r.pct * 10) / 10}%`;
  host.innerHTML = `<div class="books-row">
      <div class="book base">${page(0, false, 0)}<span><span class="flagged">${flag('CA')}<b>National model</b></span><br><small>${esc(ov.base)}</small></span></div>
      <div class="books-arrow">adopted ${rows.length} times, each copy with its own changes<svg viewBox="0 0 46 16" aria-hidden="true"><path d="M2 8h40M36 3l6 5l-6 5"/></svg></div>
      ${rows.map((r, i) => { const n = Math.round(r.pct || 0), dot = !n && r.touched > 0;
        return `<button type="button" class="book${r.pct >= 15 ? ' far' : ''}" data-code="${r.code}" title="See what ${esc(r.name)} changes">${page(n, dot, i + 1)}${flag(r.code)}<b>${esc(r.name)}</b><small>${esc(text(r))}</small></button>`; }).join('')}
    </div>
    <div class="books-key"><span><i style="background:var(--line)"></i>same as the national model</span><span><i style="background:var(--warn)"></i>changed, added or removed</span><span><i style="background:var(--bad)"></i>the same, where 15% or more is changed</span><span>One square is 1% of the national articles. A small dot is less than half a percent.</span></div>
    <figcaption class="fine">The same national book, and how much of it each province and territory rewrites. Click a copy to see its changes.</figcaption>`;
  host.addEventListener('click', e => { const b = e.target.closest('button.book'); if (!b) return; const t = document.querySelector(`.bar[data-code="${b.dataset.code}"], .tile[data-code="${b.dataset.code}"]`); if (t) { t.click(); t.scrollIntoView({ behavior: 'smooth', block: 'center' }); } });
})();
