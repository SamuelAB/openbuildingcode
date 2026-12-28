/* Parts shared by the building code dashboard (openbuildingcode.ca/dashboard) and the BIM execution plan dashboard
   (openbep.com/compliance/plan/): the strip of versions, a figure with its history, the floor plan, the grid of versions and
   the hover box. No data rules here: each page says what a colour means. assets/dash.js and dash.css are the originals;
   openbep/compliance/plan/ holds copies. */
(function (root) {
'use strict';
const esc = s => String(s === undefined || s === null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const MON = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const day = (d, short) => { const m = /^(\d{4})-(\d\d)-(\d\d)/.exec(d || ''); return m ? +m[3] + ' ' + (short ? MON[m[2] - 1].slice(0, 3) : MON[m[2] - 1]) + (short ? '' : ' ' + m[1]) : 'no date'; };
const dm = d => { const m = /^(\d{4})-(\d\d)-(\d\d)/.exec(d || ''); return m ? +m[3] + ' ' + MON[m[2] - 1] : 'no date'; };
const n = v => typeof v === 'number' ? String(Math.round(v * 100) / 100).replace(/\B(?=(\d{3})+(?!\d))(?<!\.\d*)/g, '\u202f') : v;
const plural = (k, one, many) => k + ' ' + (k === 1 ? one : many || one + 's');

/* the strip of versions: one button per date, spaced by time. items: [{ date, id, note }] */
function strip(el, items, at, pick) {
  el.className = 'ds-strip'; el.setAttribute('role', 'group'); el.setAttribute('aria-label', 'Version of the model');
  el.innerHTML = items.map((v, i) => `<button type="button" data-i="${i}" aria-pressed="${i === at}"><b>${esc(day(v.date, 1))}</b><span>${esc(v.id)}</span><small>${esc(v.note || '')}</small></button>`).join('');
  const on = el.children[at]; if (on && el.scrollWidth > el.clientWidth) el.scrollLeft = on.offsetLeft - (el.clientWidth - on.offsetWidth) / 2;
  el.onclick = e => { const b = e.target.closest('button'); if (b) pick(+b.dataset.i); };
  el.onkeydown = e => { const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (!d) return; const j = Math.max(0, Math.min(items.length - 1, at + d)); if (j !== at) { e.preventDefault(); pick(j); el.querySelector(`[data-i="${j}"]`).focus(); } };
}

/* one figure with its history as small columns on a zero baseline. o: { value, unit, label, series: [numbers], at, dates, tone, max, target, sub } */
function figure(o) {
  const W = 132, H = 44, g = 4, w = Math.min(22, (W - g * (o.series.length - 1)) / o.series.length), top = Math.max(o.max || 0, o.target || 0, ...o.series, 1);
  const x = i => i * (w + g), y = v => (H - 1) * (1 - v / top);
  const bars = o.series.map((v, i) => { const h = v ? Math.max(2, H - 1 - y(v)) : 0, r = Math.min(3, h);
    return `<g class="b${i === o.at ? ' on' : ''}" data-tip="${esc(`<b>${n(v)}${o.unit || ''}</b> ${esc(o.label)}<br>${esc(day(o.dates[i]))}`)}" data-go="${i}"><rect x="${x(i)}" y="0" width="${w + g}" height="${H}" fill="transparent"/>${h ? `<path d="M${x(i)} ${H - 1}v${-(h - r)}q0 ${-r} ${r} ${-r}h${w - 2 * r}q${r} 0 ${r} ${r}v${h - r}z"/>` : `<path d="M${x(i)} ${H - 1.5}h${w}v.5h${-w}z"/>`}</g>`; }).join('');
  const t = o.target ? `<line class="t" x1="0" x2="${x(o.series.length) - g}" y1="${y(o.target)}" y2="${y(o.target)}"/>` : '';
  return `<div class="ds-fig ${o.tone || ''}"><div><b>${n(o.value)}${o.unit ? `<i>${esc(o.unit)}</i>` : ''}</b><span>${esc(o.label)}</span><small>${o.sub || ''}</small></div><svg viewBox="0 0 ${x(o.series.length) - g} ${H}" width="${x(o.series.length) - g}" height="${H}" role="img" aria-label="${esc(o.label + ' by version: ' + o.series.map((v, i) => day(o.dates[i], 1) + ' ' + n(v)).join(', '))}">${bars}${t}<line class="ax" x1="0" x2="${x(o.series.length) - g}" y1="${H - .5}" y2="${H - .5}"/></svg></div>`;
}

/* the grid of versions. cols: [{ date, id }], groups: [{ title, rows: [{ id, head, sub, need, cells: [{ s, t, tip }], end, kids: [rows] }] }]
   s is a state class (c-bad, c-ask, c-ok, c-none or a page's own), t the words in the cell. */
function grid(el, o) {
  const row = (r, kid) => `<tr class="${kid ? 'kid' : r.kids && r.kids.length ? 'has' : ''}"${kid ? ` data-of="${esc(kid)}" hidden` : ''}${r.part !== undefined ? ` data-part="${esc(r.part)}"` : ''}><th scope="row">${r.kids && r.kids.length ? `<button type="button" class="ds-open" aria-expanded="false" data-row="${esc(r.id)}">${esc(r.head)}</button>` : `<span>${esc(r.head)}</span>`}${r.sub ? `<small>${r.sub}</small>` : ''}${o.need && r.need ? `<small class="ds-phone">${esc(o.need)} ${r.need}</small>` : ''}</th>${o.need ? `<td class="need">${r.need || ''}</td>` : ''}${r.cells.map((c, i) => `<td class="c ${c.s}${i === o.at ? ' on' : ''}"${c.tip ? ` data-tip="${esc(c.tip)}"` : ''}>${c.t === undefined ? '' : esc(c.t)}</td>`).join('')}${o.end ? `<td class="end">${r.end || ''}</td>` : ''}</tr>`;
  const open = new Set([...el.querySelectorAll('.ds-open[aria-expanded="true"]')].map(b => b.dataset.row));
  const wide = 1 + (o.need ? 1 : 0) + o.cols.length + (o.end ? 1 : 0);
  el.innerHTML = `<div class="table-wrap"><table class="ds-grid"><thead><tr><th scope="col">${esc(o.first)}</th>${o.need ? `<th scope="col">${esc(o.need)}</th>` : ''}${o.cols.map((c, i) => `<th scope="col" class="v${i === o.at ? ' on' : ''}"><button type="button" data-go="${i}">${esc(day(c.date, 1))}</button></th>`).join('')}${o.end ? `<th scope="col">${esc(o.end)}</th>` : ''}</tr></thead>${o.groups.map(g => `<tbody>${g.title ? `<tr class="gr"><th scope="colgroup" colspan="${wide}">${esc(g.title)}</th></tr>` : ''}${g.rows.map(r => row(r) + (r.kids || []).map(k => row(k, r.id)).join('')).join('')}</tbody>`).join('')}</table></div>`;
  const show = (id, on) => { for (const t of el.querySelectorAll('tr[data-of]')) if (t.dataset.of === id) t.hidden = !on; for (const b of el.querySelectorAll('.ds-open')) if (b.dataset.row === id) b.setAttribute('aria-expanded', on); };
  open.forEach(id => show(id, true));
  el.onclick = e => { const b = e.target.closest('.ds-open'); if (b) return show(b.dataset.row, b.getAttribute('aria-expanded') !== 'true'); const p = e.target.closest('tr[data-part]'); if (p && o.pick && !e.target.closest('a,button')) o.pick(p.dataset.part); };
}

/* a floor plan cut from the model. floor: { name, box, shapes: [{ k, c, t, d, dot, box }], rooms: [{ k, name, d, m2, box }] }
   marks: Map part id -> { s: state class, label } ; ghost: the same floor in the version before, drawn faintly */
function plan(el, o) {
  const f = o.floor; if (!f) { el.innerHTML = '<p class="fine">This model holds no geometry that a plan can be cut from.</p>'; return; }
  const [x, y, w, h] = f.box, pad = Math.max(w, h) * .045, L = Math.max(w, h), px = L / 640;
  const cls = s => 's-' + s.c.toLowerCase().replace(/[^a-z]+/g, '-') + ' t-' + s.t, m = o.marks, tip = (k, name) => ` data-part="${esc(k)}" data-tip="${esc(m.has(k) && m.get(k).tip || esc(name || ''))}"`;
  const name = o.names || (k => '');
  const ghost = (o.ghost ? o.ghost.shapes.filter(s => /^walls$/i.test(s.c)).map(s => `<path d="${s.d}"/>`).join('') : '');
  const rooms = f.rooms.map(r => `<path class="room${m.has(r.k) ? ' ' + m.get(r.k).s : ''}" d="${r.d}"${tip(r.k, r.name)}/>`).join('');
  const shapes = f.shapes.filter(s => !m.has(s.k)).map(s => `<path class="${cls(s)}" d="${s.d}"${tip(s.k, name(s.k) || s.c)}/>`).join('');
  const hot = f.shapes.filter(s => m.has(s.k)).map(s => `<path class="${cls(s)} hot ${m.get(s.k).s}" d="${s.d}"${tip(s.k)}/>`).join('');
  // room names: only where they fit
  const words = f.rooms.map(r => { const t = String(r.name || '').replace(/\s+\d+$/, ''), size = 9.2 * px, parts = t.length * size * .56 > r.box[2] * .94 && /\s/.test(t) ? t.split(/\s+(?=\S+$)/) : [t], fit = Math.max(...parts.map(p => p.length)) * size * .56 <= r.box[2] * .98 && parts.length * size * 1.1 <= r.box[3] * .9; if (!t || !fit) return '';
    const cx = r.box[0] + r.box[2] / 2, cy = r.box[1] + r.box[3] / 2; return `<text x="${cx}" y="${cy - (parts.length - 1) * size * .55 + size * .34}" font-size="${size}">${parts.map((p, i) => `<tspan x="${cx}" dy="${i ? size * 1.1 : 0}">${esc(p)}</tspan>`).join('')}</text>`; }).join('');
  // a numbered marker on each marked part, so that a small one is found and the list beside can name it
  const seen = new Set(), pins = [...f.rooms, ...f.shapes].filter(s => m.has(s.k) && m.get(s.k).pin && !seen.has(s.k) && seen.add(s.k)).map(s => { const r = 8.5 * px, cx = s.box[0] + s.box[2] / 2, cy = s.box[1] + s.box[3] * (s.name !== undefined ? .27 : .5), p = m.get(s.k); return `<g class="pin ${p.s}"${tip(s.k)}><circle cx="${cx}" cy="${cy}" r="${r}"/><text x="${cx}" y="${cy + 3.4 * px}" font-size="${9.6 * px}">${esc(p.pin)}</text></g>`; }).join('');
  const bar = L > 30 ? 5 : L > 12 ? 2 : 1, by = y + h + pad * .75;
  el.innerHTML = `<svg class="ds-plan" viewBox="${x - pad} ${y - pad} ${w + 2 * pad} ${h + 2.3 * pad}" role="img" aria-label="Floor plan, ${esc(f.name)}"><g class="ghost">${ghost}</g><g class="rooms">${rooms}</g><g class="lines">${shapes}${hot}</g><g class="words">${words}</g>${pins}<g class="scale"><path d="M${x} ${by}h${bar}M${x} ${by - 3 * px}v${6 * px}M${x + bar} ${by - 3 * px}v${6 * px}"/><text x="${x + bar + 5 * px}" y="${by + 3.4 * px}" font-size="${10 * px}">${bar} m</text></g></svg>`;
  el.onclick = e => { const p = e.target.closest('[data-part]'); if (p && o.pick) o.pick(p.dataset.part); };
}
function flash(el, k) { for (const p of el.querySelectorAll('.sel')) p.classList.remove('sel'); let got = null; for (const p of el.querySelectorAll('[data-part]')) if (p.dataset.part === String(k)) { p.classList.add('sel'); got = p; } return got; }

/* the hover box, for anything with data-tip (already-escaped HTML) */
function tips(scope) {
  const t = document.createElement('div'); t.className = 'ds-tip'; t.hidden = true; document.body.appendChild(t);
  const hide = () => { t.hidden = true; }, put = e => { const a = e.target.closest && e.target.closest('[data-tip]'); if (!a || !scope.contains(a) || !a.dataset.tip) return hide();
    t.innerHTML = a.dataset.tip; t.hidden = false; const b = t.getBoundingClientRect(), x = Math.min(innerWidth - b.width - 8, Math.max(8, e.clientX + 14)), y = e.clientY + 18 + b.height > innerHeight ? e.clientY - b.height - 12 : e.clientY + 18; t.style.left = x + 'px'; t.style.top = Math.max(8, y) + 'px'; };
  scope.addEventListener('pointermove', put); scope.addEventListener('pointerleave', hide); scope.addEventListener('pointerdown', put); addEventListener('scroll', hide, { passive: true });
}
root.Dash = { esc, day, dm, n, plural, strip, figure, grid, plan, flash, tips };
})(window);
