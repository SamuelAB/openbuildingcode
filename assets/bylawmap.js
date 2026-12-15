// Code tree: every local building by-law on a map of Canada, coloured by whether you can read it.
// Data: data/access-tree.json (groups[].checked), data/municipalities.json, data/map-canada.json.
(async function () {
  const host = document.getElementById('bylaw-map'); if (!host) return;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const [tree, muniDoc, map, jurDoc] = await Promise.all(['data/access-tree.json', 'data/municipalities.json', 'data/map-canada.json', 'data/jurisdictions.json'].map(u => fetch(u).then(r => r.json()).catch(() => null)));
  if (!tree || !muniDoc || !map) { host.textContent = 'The map could not be loaded.'; return; }
  const ST = tree.statuses, SYM = { free: '✓', strings: '!', paid: '$', missing: '?', unchecked: '…' }, KEYS = ['free', 'strings', 'missing', 'paid', 'unchecked'];
  const RANK = ['free', 'unchecked', 'strings', 'missing', 'paid'];
  const worst = docs => docs.map(d => d.status).sort((a, b) => RANK.indexOf(b) - RANK.indexOf(a))[0] || 'unchecked';
  const norm = s => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const pname = Object.fromEntries(((jurDoc && jurDoc.jurisdictions) || []).map(j => [j.code, j.name]));
  const pr = map.projection, rad = Math.PI / 180, W = map.width, H = map.height;
  const project = (lon, lat) => { const r = pr.F / Math.pow(Math.tan(Math.PI / 4 + lat * rad / 2), pr.n), t = pr.n * (lon - pr.origin[0]) * rad; return [r * Math.sin(t) * pr.k + pr.tx, -(pr.r0 - r * Math.cos(t)) * pr.k + pr.ty]; };

  // one record per municipality that has a building by-law of its own
  const checked = {};
  tree.groups.forEach(g => (g.checked || []).forEach(d => { checked[g.parent + '|' + norm(d.town || d.name)] = d; }));
  const city = {};
  tree.places.filter(p => p.parent).forEach(p => { city[p.parent + '|' + norm(p.name)] = p; });
  // a by-law record whose town name differs from the map's by a letter or two (spelling variants)
  const lev = (s, t) => { let p = Array.from({ length: t.length + 1 }, (_, i) => i); for (let i = 1; i <= s.length; i++) { const q = [i]; for (let j = 1; j <= t.length; j++) q[j] = Math.min(p[j] + 1, q[j - 1] + 1, p[j - 1] + (s[i - 1] !== t[j - 1])); p = q; } return p[t.length]; };
  const cnames = new Set(muniDoc.places.map(m => m.prov + '|' + norm(m.name)));
  const near = k => { const hit = Object.keys(checked).find(c => !cnames.has(c) && c.slice(0, 3) === k.slice(0, 3) && k.length > 12 && lev(c, k) <= 2); return hit && checked[hit]; };
  const pts = [], direct = [];
  muniDoc.places.forEach(m => {
    const [x, y] = project(m.lon, m.lat);
    if (m.rules === 'provincial') { direct.push([x, y]); return; }
    const k = m.prov + '|' + norm(m.name), c = city[k], d = checked[k] || near(k);
    const docs = c ? c.docs : d ? [d] : [];
    pts.push({ id: m.id, name: m.name, prov: m.prov, pop: m.pop || 0, x, y, docs, status: docs.length ? worst(docs) : 'unchecked' });
  });
  pts.sort((a, b) => b.pop - a.pop);
  const count = Object.fromEntries(KEYS.map(k => [k, pts.filter(p => p.status === k).length]));
  const provs = [...new Set(pts.map(p => p.prov))].map(c => ({ c, n: pts.filter(p => p.prov === c).length })).sort((a, b) => b.n - a.n);
  const box = list => { const xs = list.map(p => p.x), ys = list.map(p => p.y); let x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys); const pad = Math.max(18, (x1 - x0) * .08, (y1 - y0) * .08); x0 -= pad; x1 += pad; y0 -= pad; y1 += pad; const w = Math.max(x1 - x0, (y1 - y0) * W / H), h = w * H / W; return [(x0 + x1) / 2 - w / 2, (y0 + y1) / 2 - h / 2, w, h]; };
  const FULL = [0, 0, W, H];

  host.innerHTML = `<div class="bl-bar">
      <div class="seg-btns" id="bl-zoom"><button type="button" data-z="all" aria-pressed="true">All of Canada</button>${provs.filter(p => p.n > 1).map(p => `<button type="button" data-z="${p.c}" aria-pressed="false">${esc(pname[p.c] || p.c)} (${p.n})</button>`).join('')}</div>
      <span class="bl-pm"><button type="button" id="bl-in" aria-label="Zoom in">+</button><button type="button" id="bl-out" aria-label="Zoom out">−</button></span>
    </div>
    <div class="bl-legend" id="bl-legend">${KEYS.filter(k => count[k]).map(k => `<button type="button" class="bl-key st-${k}" data-k="${k}" aria-pressed="true"><i class="bl-dot st-${k}"></i><b>${count[k]}</b> ${esc(ST[k].label)}</button>`).join('')}<span class="bl-key bl-direct"><i class="bl-dot direct"></i><b>${direct.length}</b> apply the provincial or territorial code directly</span></div>
    <div class="bl-body">
      <div class="bl-stage"><svg viewBox="${FULL.join(' ')}" role="img" aria-label="Map of Canada with one dot for each of the ${pts.length} municipalities that have a building by-law of their own">
        <g class="bl-land">${map.regions.map(r => `<path d="${r.d}"/>`).join('')}</g>
        <g class="bl-direct-dots">${direct.map(([x, y]) => `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="1"/>`).join('')}</g>
        <g class="bl-dots">${pts.map((p, i) => `<circle class="st-${p.status}" data-i="${i}" cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="3" style="--d:${Math.min(i * 3, 1200)}ms"><title>${esc(p.name)}: ${esc(ST[p.status].label)}</title></circle>`).join('')}</g>
      </svg></div>
      <aside class="bl-panel" id="bl-panel" aria-live="polite"></aside>
    </div>
    <p class="bl-pick"><label for="bl-sel">Or pick a municipality: </label><select id="bl-sel"><option value="">${pts.length} municipalities with a by-law</option>${[...pts.keys()].sort((a, b) => pts[a].name.localeCompare(pts[b].name)).map(i => `<option value="${i}">${esc(pts[i].name)}, ${esc(pname[pts[i].prov] || pts[i].prov)}</option>`).join('')}</select></p>`;

  const svg = host.querySelector('svg'), panel = host.querySelector('#bl-panel'), dots = [...host.querySelectorAll('.bl-dots circle')], dd = [...host.querySelectorAll('.bl-direct-dots circle')];
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let vb = FULL.slice(), anim = 0;
  const apply = () => { svg.setAttribute('viewBox', vb.map(v => v.toFixed(2)).join(' ')); const k = vb[2] / W * Math.max(1, Math.min(2.2, 760 / (svg.clientWidth || 760))); dots.forEach(c => c.setAttribute('r', (c.classList.contains('on') ? 9 : 5.2) * k)); dd.forEach(c => c.setAttribute('r', 1.6 * k)); svg.style.setProperty('--k', k); };
  const clamp = b => { b[2] = Math.min(W, Math.max(12, b[2])); b[3] = b[2] * H / W; b[0] = Math.min(W - b[2], Math.max(0, b[0])); b[1] = Math.min(H - b[3], Math.max(0, b[1])); return b; };
  const go = (to, fast) => { to = clamp(to.slice()); cancelAnimationFrame(anim); if (still || fast) { vb = to; apply(); return; } const from = vb.slice(), t0 = performance.now(); const step = t => { const u = Math.min(1, (t - t0) / 600), e = u < .5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2; vb = from.map((v, i) => v + (to[i] - v) * e); apply(); if (u < 1) anim = requestAnimationFrame(step); }; anim = requestAnimationFrame(step); };
  const zoomBy = (f, cx, cy) => { cx = cx ?? vb[0] + vb[2] / 2; cy = cy ?? vb[1] + vb[3] / 2; const w = vb[2] * f; return [cx - (cx - vb[0]) * f, cy - (cy - vb[1]) * f, w, w * H / W]; };
  const pressed = z => host.querySelectorAll('#bl-zoom button').forEach(b => b.setAttribute('aria-pressed', b.dataset.z === z));

  const show = i => {
    const p = pts[i]; dots.forEach(c => c.classList.toggle('on', +c.dataset.i === i)); apply();
    const flag = window.BCFlag ? BCFlag(p.prov, 1) : '';
    panel.innerHTML = `<h3><span class="flagged">${flag}<span>${esc(p.name)}</span></span></h3><p class="muted">${esc(pname[p.prov] || p.prov)}${p.pop ? `, about ${p.pop.toLocaleString('en-CA')} people` : ''}</p>` +
      (p.docs.length ? `<ul class="docs">${p.docs.map(d => `<li class="tdoc st-${d.status}"><i class="sym" aria-hidden="true">${SYM[d.status]}</i><div><b>${d.url ? `<a href="${esc(d.url)}" rel="noopener">${esc(d.name)}</a>` : esc(d.name)}</b> <span class="st st-${d.status}"><i aria-hidden="true">${SYM[d.status]}</i>${esc(ST[d.status].label)}</span>${d.why ? `<br><small>${esc(d.why)}</small>` : ''}</div></li>`).join('')}</ul>`
        : `<p><span class="st st-unchecked"><i aria-hidden="true">…</i>${esc(ST.unchecked.label)}</span></p><p class="muted">This municipality has a building by-law of its own. We have not checked yet whether it is posted.</p>`) +
      `<p class="more"><a href="find.html#${esc(p.prov)}">The codes that apply in ${esc(pname[p.prov] || p.prov)}</a></p>`;
  };
  const intro = () => { panel.innerHTML = `<h3>${pts.length} local by-laws</h3><p>Each dot is a municipality with a building by-law of its own, on top of the provincial code. The colour says whether you can read it.</p><p class="muted">Click a dot to see its by-law. Zoom with the buttons, the mouse wheel or two fingers, and drag to move.</p>`; };
  intro();

  host.querySelector('#bl-zoom').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; pressed(b.dataset.z); go(b.dataset.z === 'all' ? FULL : box(pts.filter(p => p.prov === b.dataset.z))); });
  host.querySelector('#bl-in').addEventListener('click', () => { pressed(''); go(zoomBy(.55)); });
  host.querySelector('#bl-out').addEventListener('click', () => { pressed(''); go(zoomBy(1.8)); });
  host.querySelector('#bl-legend').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; const on = b.getAttribute('aria-pressed') !== 'true'; b.setAttribute('aria-pressed', on); dots.forEach(c => { if (pts[+c.dataset.i].status === b.dataset.k) c.style.display = on ? '' : 'none'; }); });
  host.querySelector('#bl-sel').addEventListener('change', e => { if (e.target.value === '') return; const i = +e.target.value, p = pts[i]; show(i); pressed(''); const w = Math.min(vb[2], 90); go([p.x - w / 2, p.y - w * H / W / 2, w, w * H / W]); });
  svg.addEventListener('click', e => { const c = e.target.closest('.bl-dots circle'); if (c && !moved) show(+c.dataset.i); });

  // drag to move, wheel or pinch to zoom
  const toMap = e => { const r = svg.getBoundingClientRect(); return [vb[0] + (e.clientX - r.left) / r.width * vb[2], vb[1] + (e.clientY - r.top) / r.height * vb[3]]; };
  const ptrs = new Map(); let moved = false, last = null, pinch = 0;
  svg.addEventListener('pointerdown', e => { ptrs.set(e.pointerId, e); moved = false; last = [e.clientX, e.clientY]; pinch = 0; });
  svg.addEventListener('pointermove', e => {
    if (!ptrs.has(e.pointerId)) return; ptrs.set(e.pointerId, e); const r = svg.getBoundingClientRect();
    if (ptrs.size === 2) { const [a, b] = [...ptrs.values()], d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY); if (pinch) { const m = toMap({ clientX: (a.clientX + b.clientX) / 2, clientY: (a.clientY + b.clientY) / 2 }); vb = clamp(zoomBy(pinch / d, m[0], m[1])); apply(); } pinch = d; moved = true; return; }
    const dx = e.clientX - last[0], dy = e.clientY - last[1]; if (Math.abs(dx) + Math.abs(dy) < 4 && !moved) return;
    if (vb[2] >= W - 1) return; moved = true; svg.setPointerCapture(e.pointerId); last = [e.clientX, e.clientY]; vb = clamp([vb[0] - dx / r.width * vb[2], vb[1] - dy / r.height * vb[3], vb[2], vb[3]]); apply(); pressed('');
  });
  ['pointerup', 'pointercancel', 'pointerleave'].forEach(t => svg.addEventListener(t, e => { ptrs.delete(e.pointerId); pinch = 0; }));
  svg.addEventListener('wheel', e => { if (!e.ctrlKey && vb[2] >= W - 1 && e.deltaY > 0) return; e.preventDefault(); const m = toMap(e); vb = clamp(zoomBy(e.deltaY > 0 ? 1.25 : .8, m[0], m[1])); apply(); pressed(''); }, { passive: false });
  // links like #bylaws-QC open the map zoomed on that province
  const fromHash = () => { const m = location.hash.match(/^#bylaws-([A-Z]{2})$/); if (!m) return; const list = pts.filter(p => p.prov === m[1]); if (!list.length) return; pressed(m[1]); go(box(list), true); document.getElementById('bylaws').scrollIntoView({ behavior: still ? 'auto' : 'smooth' }); };
  addEventListener('hashchange', fromHash);
  apply(); fromHash();
})();
