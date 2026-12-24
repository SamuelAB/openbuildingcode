/* fire.html: open a VIM or IFC model, place a property line, run assets/spatial.js and assets/firerating.js, draw the results. */
(function () {
  'use strict';
  // a library error about its own internals tells a visitor nothing: say what the file must be
  const whyNot = e => /Cannot read|undefined|null|C\/C\+\+|Bfast|is not a function|out of memory|Aborted/i.test(e.message) ? 'It is not an IFC file in text (STEP) format or a VIM file, or it is damaged. Export the model again as .ifc or .vim.' : e.message;
  const $ = s => document.querySelector(s);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const f1 = x => (Math.round(x * 10) / 10).toLocaleString('en-CA');
  const f2 = x => (Math.round(x * 100) / 100).toLocaleString('en-CA');
  const loaded = {};
  const script = src => loaded[src] || (loaded[src] = new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => no(new Error('Could not load ' + src)); document.head.appendChild(s); }));
  const vendor = name => `assets/vendor/${name}.js`;
  const status = t => { $('#fc-status').textContent = t; };
  let model = null, ratings = [], modelName = '', side = 'S', line = null, drawPts = [], last = null, box = null, planT = null;

  // ---------- gallery ----------
  let auto = false; // true only while the page opens its first model by itself
  async function gallery() {
    let g; try { g = await (await fetch('data/examples/gallery.json')).json(); } catch (e) { return; }
    const items = g.items.filter(i => i.url && (i.kind === 'ifc' || i.kind === 'vim'));
    $('#fc-gallery').innerHTML = items.map(i => `<button type="button" class="walk-pick" data-id="${esc(i.id)}">${i.thumb ? `<img src="${esc(i.thumb)}" alt="" loading="lazy">` : ''}<b>${esc(i.title)}</b><span>${esc(i.kind.toUpperCase())} · ${esc(i.by)}</span></button>`).join('');
    $('#fc-gallery').querySelectorAll('button').forEach(b => b.addEventListener('click', async () => {
      const wasAuto = auto; auto = false;
      const it = items.find(i => i.id === b.dataset.id);
      document.querySelectorAll('#fc-gallery .walk-pick').forEach(x => x.classList.toggle('on', x === b));
      try { status(`Downloading ${it.title}…`); const r = await fetch(it.url); if (!r.ok) throw new Error('HTTP ' + r.status); open(await r.arrayBuffer(), it.kind, it.title); }
      catch (e) {
        // the first model shown comes from someone else's server: if it is down, open our own sample house instead
        const own = wasAuto && /^https?:/.test(it.url) && $('#fc-gallery button[data-id="sample"]');
        if (own) own.click(); else status(`Could not download this model (${e.message}).`);
      }
    }));
    const q = new URLSearchParams(location.search).get('model');
    const first = $(`#fc-gallery button[data-id="${CSS.escape(q || 'wolford')}"]`) || $('#fc-gallery button');
    if (first) { auto = true; first.click(); }
  }
  $('#fc-file').addEventListener('change', async e => {
    const f = e.target.files[0]; if (!f) return;
    document.querySelectorAll('#fc-gallery .walk-pick').forEach(x => x.classList.remove('on'));
    open(await f.arrayBuffer(), /\.vim$/i.test(f.name) ? 'vim' : 'ifc', f.name);
  });

  async function open(buf, kind, name) {
    modelName = name; $('#fc-out').hidden = true; line = null; drawPts = [];
    try {
      status('Loading the model reader…');
      await script(vendor('ifc-view'));
      if (kind === 'vim') {
        await script(vendor('vim-format'));
        status('Reading the model…');
        model = await BCWalk3D.fromVim(buf, window.VimFormat);
        ratings = await BCFireRating.fromVim(buf, window.VimFormat);
      } else {
        const api = new IfcView.IfcAPI(); api.SetWasmPath(new URL('assets/vendor/', location.href).href, true); await api.Init(undefined, true);
        status('Reading the model…');
        model = BCWalk3D.fromIfc(new Uint8Array(buf), IfcView.IfcAPI, api);
        ratings = BCFireRating.fromIfc(new TextDecoder().decode(new Uint8Array(buf)));
      }
      bounds();
      $('#fc-out').hidden = false;
      setSide(new URLSearchParams(location.search).get('side') || 'S');
      renderRatings();
    } catch (e) { console.error(e); status(`This file could not be read. ${whyNot(e)}`); }
  }

  // plan bounds of the walls, windows and doors
  function bounds() {
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const e of model.elements) {
      if (!/wall|window|door|curtain/i.test(e.type || '') && e.kind !== 'door') continue;
      const t = e.tris; for (let i = 0; i < t.length; i += 3) { if (t[i] < x0) x0 = t[i]; if (t[i] > x1) x1 = t[i]; if (t[i + 1] < y0) y0 = t[i + 1]; if (t[i + 1] > y1) y1 = t[i + 1]; }
    }
    box = { x0, x1, y0, y1 };
  }

  // a line parallel to one side of the plan, then moved so the closest wall is exactly the gap away
  function sideLine(s, gap) {
    const { x0, x1, y0, y1 } = box, m = 6000;
    const L = s === 'N' ? { a: [x0 - m, y1 + 1], b: [x1 + m, y1 + 1] } : s === 'S' ? { a: [x0 - m, y0 - 1], b: [x1 + m, y0 - 1] } : s === 'E' ? { a: [x1 + 1, y0 - m], b: [x1 + 1, y1 + m] } : { a: [x0 - 1, y0 - m], b: [x0 - 1, y1 + m] };
    const probe = BCSpatial.exposure(model, L);
    const minLd = Math.min(...probe.face.portions.map(p => p.ld)) * 1000;
    const n = probe.line.n, shift = minLd - gap * 1000; // move toward the building by shift
    return { a: [L.a[0] + n[0] * shift, L.a[1] + n[1] * shift], b: [L.b[0] + n[0] * shift, L.b[1] + n[1] * shift] };
  }
  function setSide(s) {
    side = s;
    document.querySelectorAll('.fc-sides button').forEach(b => b.classList.toggle('on', b.dataset.side === s));
    if (s === 'draw') { drawPts = []; status('Click two points on the plan to draw the property line.'); drawPlan(); return; }
    try { { const g = $('#fc-gap'), v = Math.min(40, Math.max(0, +g.value || 0)); if (String(v) !== g.value) g.value = v; line = sideLine(s, v); } run(); } catch (e) { console.error(e); status(e.message); }
  }
  document.querySelectorAll('.fc-sides button').forEach(b => b.addEventListener('click', () => setSide(b.dataset.side)));
  $('#fc-gap').addEventListener('change', () => { if (side !== 'draw') setSide(side); });
  ['#fc-spr', '#fc-slow', '#fc-interp', '#fc-group'].forEach(id => $(id).addEventListener('change', () => line && run()));

  // ---------- run ----------
  function run() {
    const t0 = performance.now();
    status('Looking at the building from the property line…');
    const opts = { sprinklered: $('#fc-spr').checked, slowFireResponse: $('#fc-slow').checked, interpolate: $('#fc-interp').checked, grouping: $('#fc-group').value };
    const exp = BCSpatial.exposure(model, line);
    if (exp.crossesLine) { status('Part of the building is on the other side of this line. Move the line away from the building.'); }
    const check = BCSpatial.checkFace(exp.face, opts);
    const rad = BCSpatial.radiation(exp, check);
    last = { exp, check, rad, opts };
    drawPlan(); drawElev(); renderSep();
    if (!exp.crossesLine) status(`${modelName}: checked in ${((performance.now() - t0) / 1000).toFixed(1)} s.`);
  }

  // ---------- plan ----------
  function drawPlan() {
    const c = $('#fc-plan'), g = c.getContext('2d'), W = c.width, H = c.height, dark = matchMedia('(prefers-color-scheme: dark)').matches;
    const pad = 8000, bx0 = box.x0 - pad, by0 = box.y0 - pad, sx = (box.x1 - box.x0 + 2 * pad), sy = (box.y1 - box.y0 + 2 * pad);
    const k = Math.min(W / sx, H / sy), ox = (W - sx * k) / 2, oy = (H - sy * k) / 2;
    const X = x => ox + (x - bx0) * k, Y = y => H - (oy + (y - by0) * k);
    planT = { k, ox, oy, bx0, by0, H };
    g.clearRect(0, 0, W, H);
    const col = { wall: dark ? '#d6d3ca' : '#3a3a3a', window: '#1C55C9', door: '#9A6A00' };
    for (const e of model.elements) {
      const kind = /^(IFCWINDOW|Windows|Curtain Panels|IFCPLATE)/i.test(e.type || '') ? 'window' : e.kind === 'door' ? 'door' : /wall|curtain|column/i.test(e.type || '') ? 'wall' : null;
      if (!kind) continue;
      g.fillStyle = col[kind]; g.beginPath();
      const t = e.tris;
      for (let i = 0; i < t.length; i += 9) {
        // same winding for every triangle, so the top and bottom faces of a wall don't cancel out when filled
        const ax = X(t[i]), ay = Y(t[i + 1]), bx = X(t[i + 3]), by = Y(t[i + 4]), cx = X(t[i + 6]), cy = Y(t[i + 7]);
        const cw = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax) > 0;
        g.moveTo(ax, ay); if (cw) { g.lineTo(bx, by); g.lineTo(cx, cy); } else { g.lineTo(cx, cy); g.lineTo(bx, by); } g.closePath();
      }
      g.fill();
    }
    if (line) {
      g.strokeStyle = '#d0021b'; g.lineWidth = 2.5; g.setLineDash([10, 5]); g.beginPath(); g.moveTo(X(line.a[0]), Y(line.a[1])); g.lineTo(X(line.b[0]), Y(line.b[1])); g.stroke(); g.setLineDash([]);
      if (last) {
        const n = last.exp.line.n, mx = (line.a[0] + line.b[0]) / 2, my = (line.a[1] + line.b[1]) / 2;
        g.beginPath(); g.moveTo(X(mx), Y(my)); g.lineTo(X(mx + n[0] * 2500), Y(my + n[1] * 2500)); g.stroke();
        g.fillStyle = '#d0021b'; g.font = '13px system-ui, sans-serif'; g.fillText('property line', X(mx) + 6, Y(my) - 6);
      }
    }
    for (const p of drawPts) { g.fillStyle = '#d0021b'; g.beginPath(); g.arc(X(p[0]), Y(p[1]), 5, 0, 7); g.fill(); }
    // scale bar: 5 m
    g.fillStyle = dark ? '#ddd' : '#333'; g.fillRect(12, H - 16, 5000 * k, 3); g.font = '12px system-ui, sans-serif'; g.fillText('5 m', 12, H - 22);
  }
  $('#fc-plan').addEventListener('click', ev => {
    if (side !== 'draw' || !planT) return;
    const c = ev.currentTarget, r = c.getBoundingClientRect(), px = (ev.clientX - r.left) * c.width / r.width, py = (ev.clientY - r.top) * c.height / r.height;
    const x = (px - planT.ox) / planT.k + planT.bx0, y = (planT.H - py - planT.oy) / planT.k + planT.by0;
    drawPts.push([x, y]);
    if (drawPts.length === 2) { line = { a: drawPts[0], b: drawPts[1] }; drawPts = []; try { run(); } catch (e) { status(e.message); } }
    else drawPlan();
  });

  // ---------- elevation: the face seen from the line, coloured by result ----------
  function drawElev() {
    const { exp, check } = last, c = $('#fc-elev'), g = c.getContext('2d');
    const W = exp.W, H = exp.H;
    c.width = Math.min(1200, Math.max(320, W * 3)); c.height = Math.round(c.width * H / W) || 200;
    const sx = c.width / W, sy = c.height / H;
    g.clearRect(0, 0, c.width, c.height);
    const bandOf = new Map(), badOpen = new Set();
    for (const p of check.portions) for (const m of p.members) bandOf.set(String(m), p);
    for (const f of check.findings) if (f.opening != null) badOpen.add(String(f.opening));
    const openIds = new Set(exp.openings.map(o => String(o.id)));
    const hostBand = new Map(); for (const p of exp.face.portions) for (const o of p.openings) hostBand.set(String(o.id), bandOf.get(String(p.id)));
    for (let j = 0; j < H; j++) for (let k = 0; k < W; k++) {
      const i = exp.who[j * W + k]; if (i < 0) continue;
      const part = exp.parts[i], id = String(part.id);
      let col;
      if (openIds.has(id)) { const b = hostBand.get(id); col = badOpen.has(id) || (b && !b.ok && !check.ok_area) ? '#E8590C' : '#1C55C9'; }
      else { const b = bandOf.get(id); col = !b ? '#999' : (!b.ok && !check.ok_area) ? '#B8400E' : b.construction ? '#9A6A00' : '#2C7A4B'; }
      g.fillStyle = col; g.fillRect(k * sx, c.height - (j + 1) * sy, Math.ceil(sx), Math.ceil(sy));
    }
  }

  // ---------- results ----------
  function renderSep() {
    const { exp, check, rad } = last;
    const verdict = check.ok ? '<span class="fc-ok">Within the code\'s limits</span>' : '<span class="fc-bad">Over the code\'s limits</span>';
    const rows = check.portions.map(p => `<tr><td>${esc(p.name)}<br><span class="fine">${p.members.length} wall${p.members.length > 1 ? 's' : ''} in the model</span></td><td>${f2(p.ld)} m${p.ld_used !== p.ld ? ` (used ${f2(p.ld_used)} m)` : ''}</td><td>${f1(p.area)} m²</td><td>${f1(p.percent)} %</td><td>${f2(p.allowed)} m²</td><td class="${p.ok ? 'fc-ok' : 'fc-bad'}">${f2(p.glazed)} m²</td><td>${p.construction ? '45 min, noncombustible or tested cladding' : '—'}</td></tr>`).join('');
    const find = check.findings.filter(f => f.status !== 'pass').map(f => `<li><span class="${f.status === 'fail' ? 'fc-bad' : 'fc-warn'}">${f.status === 'fail' ? 'Fails' : f.status === 'requirement' ? 'Requires' : 'Check by hand'}</span> ${esc(f.text)} <span class="fine">(${esc(f.rule)})</span></li>`).join('');
    const pass = check.findings.filter(f => f.status === 'pass').map(f => `<li><span class="fc-ok">Passes</span> ${esc(f.text)} <span class="fine">(${esc(f.rule)})</span></li>`).join('');
    const radTxt = rad.actual.q <= rad.benchmark.q
      ? `The windows as drawn send at most <b>${f1(rad.actual.q)} kW/m²</b> to the neighbour, no more than the <b>${f1(rad.benchmark.q)} kW/m²</b> of the same wall with the most glazing the table allows. ${check.ok ? '' : 'This is the evidence a designer can use for an alternative solution: it performs as well as the code\'s own design.'}`
      : `The windows as drawn send up to <b>${f1(rad.actual.q)} kW/m²</b> to the neighbour, more than the <b>${f1(rad.benchmark.q)} kW/m²</b> of the same wall with the most glazing the table allows (wood siding can catch fire at 12.5 kW/m²). Large windows close together concentrate the heat.`;
    $('#fc-sep').innerHTML = `
      <p><b>${verdict}.</b> Exposing building face: ${f1(check.total_area)} m² (table row "${esc(check.table_row)}"), glazed openings ${f2(check.glazed)} m², allowed ${f2(check.allowed_by_table)} m² by the table${check.allowed_by_ld_squared ? ` or ${f2(check.allowed_by_ld_squared)} m² by the distance squared` : ''}.</p>
      <div class="table-wrap"><table><thead><tr><th>Part of the face</th><th>Distance to the line</th><th>Area</th><th>Glazing allowed</th><th>Allowed area</th><th>Glazing drawn</th><th>Wall construction</th></tr></thead><tbody>${rows}</tbody></table></div>
      <h3>Heat on the house next door</h3><p>${radTxt}</p>
      <ul class="fc-find">${find}${pass}</ul>
      <p class="fine">Read from the model: ${exp.openings.length} windows and glazed doors face this line. ${exp.guessed.length ? 'Taken from the storeys, not the model: ' + exp.guessed.join('; ') + ` (ground at ${f2(exp.groundZ / 1000)} m, ceiling at ${f2(exp.ceilingZ / 1000)} m).` : ''}${exp.face.soffitDistance != null ? ` Nearest roof edge: ${f2(exp.face.soffitDistance)} m from the line.` : ''}</p>`;
  }

  function renderRatings() {
    const seen = new Map();
    for (const r of ratings) { const k = r.kind + '|' + r.name; const s = seen.get(k); if (s) s.n++; else seen.set(k, { r, n: 1, res: BCFireRating.rate(r.assembly) }); }
    const list = [...seen.values()].sort((a, b) => (a.r.kind > b.r.kind ? 1 : a.r.kind < b.r.kind ? -1 : 0) || a.r.name.localeCompare(b.r.name));
    if (!list.length) { $('#fc-frr').innerHTML = '<p>This model has no layered wall, floor or roof types (no material layers), so nothing can be rated from it.</p>'; return; }
    const KIND = { wall: 'Wall', floor: 'Floor', roof: 'Roof' };
    const nRated = list.filter(x => x.res.rating != null).length;
    const decl = list.filter(x => x.res.declared && x.res.declared.min && !x.res.declared.supported);
    $('#fc-frr').innerHTML = `<p>${list.length} types read; ${nRated} can be rated by Appendix D.${decl.length ? ` <span class="fc-bad">${decl.length} type${decl.length > 1 ? 's say' : ' says'} it has a fire rating that its layers do not support.</span>` : ''}</p>
      <div class="table-wrap"><table><thead><tr><th>Type</th><th>Layers as read</th><th>Rating</th><th>Why</th></tr></thead><tbody>${list.map(({ r, n, res }) => {
        const why = res.rating != null ? res.sides.map(s => `${esc(s.label)}: ${s.parts.map(p => `${esc(p.what)} ${p.min} min`).join(' + ')}`).join('<br>') : esc(res.gaps[0] || '');
        const note = [...(res.rating != null ? res.notes : []), ...(res.rating != null ? res.gaps : [])].map(x => `<br><span class="fine">${esc(x)}</span>`).join('');
        const d = res.declared && res.declared.min ? `<br><span class="${res.declared.supported ? 'fc-ok' : 'fc-bad'}">Model says ${esc(res.declared.text)}</span>` : '';
        return `<tr><td><b>${esc(r.name)}</b><br><span class="fine">${KIND[r.kind]}${r.assembly.exterior ? ', exterior' : ''}${r.assembly.loadbearing === true ? ', loadbearing' : r.assembly.loadbearing === false ? ', non-loadbearing' : ''} · ${n} in the model</span></td><td class="fine">${res.layers.map(l => `${esc(l.name)} ${f1(l.thickness)} mm <i>(${esc(l.reads_as)})</i>`).join('<br>')}</td><td>${res.rating != null ? `<b>${res.rating} min</b>${res.status === 'unclear' ? ' <span class="fc-warn">unclear</span>' : ''}` : '<span class="fc-warn">not rated</span>'}${d}</td><td>${why}${note}</td></tr>`;
      }).join('')}</tbody></table></div>`;
  }

  $('#fc-dl').addEventListener('click', () => {
    if (!last) return;
    const { exp, check, rad, opts } = last;
    const out = { format: 'openbuildingcode-fire-checks/1', model: modelName, created: new Date().toISOString(), engines: { spatial: BCSpatial.VERSION, firerating: BCFireRating.VERSION },
      property_line_mm: { a: line.a, b: line.b }, options: opts, spatial_separation: check, radiation: rad, assumptions: exp.guessed,
      fire_resistance: ratings.map(r => ({ element: r.id, kind: r.kind, name: r.name, result: BCFireRating.rate(r.assembly) })) };
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(out, null, 1)], { type: 'application/json' })); a.download = (modelName || 'model').replace(/\.[a-z]+$/i, '') + '-fire-checks.json'; a.click();
  });

  gallery();
})();
