/* Walk-through page: open an IFC or VIM model, run assets/walk3d.js on it, show the result on a plan and in 3D. */
(function () {
  'use strict';
  // a library error about its own internals tells a visitor nothing: say what the file must be
  const whyNot = e => /Cannot read|undefined|null|C\/C\+\+|Bfast|is not a function|out of memory|Aborted/i.test(e.message) ? 'It is not an IFC file in text (STEP) format or a VIM file, or it is damaged. Export the model again as .ifc or .vim.' : e.message;
  const $ = s => document.querySelector(s);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const m = mm => (mm / 1000).toFixed(1).replace(/\.0$/, '') + ' m';
  const loaded = {};
  const script = src => loaded[src] || (loaded[src] = new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => no(new Error('Could not load ' + src)); document.head.appendChild(s); }));
  const href = name => { const el = [...document.scripts].find(x => x.src.includes('walk-ui.js')); const v = el ? (el.src.split('?v=')[1] || '') : ''; return `assets/vendor/${name}.js` + (v ? '?v=' + v : ''); };
  let res = null, level = 0, shown = -1, shownFire = -1, three = null, modelName = '', tr = null, colour = 'access';
  const topt = { use: 'dwelling', sprinklered: false, stairsAreExits: false };
  // travel distance to the way out (assets/travel.js), coloured on the plan from green (near) to red (at or past the limit)
  function runTravel() { tr = window.BCTravel ? BCTravel.travel(res, topt, BCWalk3D) : null; }
  // when the smoke alarms sound (assets/smokealarm.js)
  let sa = null; const sopt = { growth: 'fast' };
  function runAlarms() { sa = window.BCSmokeAlarm ? BCSmokeAlarm.analyse(res, sopt, BCWalk3D) : null; }
  const secs = t => !isFinite(t) ? 'never' : t < 90 ? Math.round(t) + ' s' : (t / 60).toFixed(1).replace(/\.0$/, '') + ' min';
  const heat = (d, lim) => { const t = Math.min(1, d / lim); return t < .5 ? [60 + 380 * t, 170, 90] : [250, 170 - 260 * (t - .5), 90 - 120 * (t - .5)].map(Math.round); };
  const status = t => { $('#walk-status').textContent = t; };

  // ---------- gallery ----------
  let auto = false; // true only while the page opens its first model by itself
  async function gallery() {
    let g; try { g = await (await fetch('data/examples/gallery.json')).json(); } catch (e) { return; }
    const items = g.items.filter(i => i.url && (i.kind === 'ifc' || i.kind === 'vim'));
    $('#walk-gallery').innerHTML = items.map(i => `<button type="button" class="walk-pick" data-id="${esc(i.id)}">${i.thumb ? `<img src="${esc(i.thumb)}" alt="" loading="lazy">` : ''}<b>${esc(i.title)}</b><span>${esc(i.kind.toUpperCase())} · ${esc(i.by)}</span></button>`).join('');
    $('#walk-gallery').querySelectorAll('button').forEach(b => b.addEventListener('click', async () => {
      const wasAuto = auto; auto = false;
      const it = items.find(i => i.id === b.dataset.id);
      document.querySelectorAll('.walk-pick').forEach(x => x.classList.toggle('on', x === b));
      try { status(`Downloading ${it.title}…`); const r = await fetch(it.url); if (!r.ok) throw new Error('HTTP ' + r.status); open(await r.arrayBuffer(), it.kind, it.title); }
      catch (e) {
        // the first model shown comes from someone else's server: if it is down, open our own sample house instead
        const own = wasAuto && /^https?:/.test(it.url) && $('#walk-gallery button[data-id="sample"]');
        if (own) own.click(); else status(`Could not download this model (${e.message}).`);
      }
    }));
    const q = new URLSearchParams(location.search).get('model');
    const first = $(`#walk-gallery button[data-id="${CSS.escape(q || 'duplex')}"]`) || $('#walk-gallery button');
    if (first) { auto = true; first.click(); }
  }
  $('#walk-file').addEventListener('change', async e => {
    const f = e.target.files[0]; if (!f) return;
    document.querySelectorAll('.walk-pick').forEach(x => x.classList.remove('on'));
    open(await f.arrayBuffer(), /\.vim$/i.test(f.name) ? 'vim' : 'ifc', f.name);
  });

  // ---------- load and run ----------
  async function open(buf, kind, name) {
    modelName = name; res = null; shown = -1;
    $('#walk-out').hidden = true;
    try {
      status('Loading the 3D model reader…');
      await script(href('ifc-view'));
      let model;
      if (kind === 'vim') { await script(href('vim-format')); status('Reading the model…'); model = await BCWalk3D.fromVim(buf, window.VimFormat); }
      else {
        const api = new IfcView.IfcAPI(); api.SetWasmPath(new URL('assets/vendor/', location.href).href, true); await api.Init(undefined, true);
        status('Reading the model…'); model = BCWalk3D.fromIfc(new Uint8Array(buf), IfcView.IfcAPI, api);
      }
      status('Walking every route through the building…');
      await new Promise(r => setTimeout(r, 30));
      res = BCWalk3D.run(model);
      res.model = model;
      runTravel();
      runAlarms();
      level = Math.max(0, res.levels.findIndex(l => Math.abs(l.z - res.groundZ) < 600));
      status(`${name}: ${res.rooms.length} rooms on ${res.levels.length} levels, walked in ${(res.ms / 1000).toFixed(1)} s.`);
      $('#walk-out').hidden = false;
      render();
      draw3d();
    } catch (e) { console.error(e); status(`This file could not be read. ${whyNot(e)}`); }
  }

  // ---------- where the wheelchair user is stopped, grouped by place ----------
  const KIND_TITLE = { stair: 'Stairs with no ramp or lift', door: 'Door too narrow', step: 'Step or threshold too high', slope: 'Slope too steep', narrow: 'Passage too narrow' };
  function stops() {
    const G = res.G, out = [];
    res.rooms.forEach(r => {
      if (r.blockAt == null || !r.blocker) return;
      const x = G.cx(r.blockAt), y = G.cy(r.blockAt), z = G.z[r.blockAt];
      let g = out.find(o => o.kind === r.blocker.kind && Math.hypot(o.x - x, o.y - y) < 2500 && Math.abs(o.z - z) < 900);
      if (!g) out.push(g = { kind: r.blocker.kind, x, y, z, text: r.blocker.text, rooms: [] });
      g.rooms.push(r);
    });
    out.forEach((g, k) => { g.n = k + 1; g.rooms.forEach(r => { r.stop = g.n; }); g.level = levelOf(g.z); });
    return out;
  }
  const levelOf = z => res.levels.reduce((b, l, k) => Math.abs(l.z - z) < Math.abs(res.levels[b].z - z) ? k : b, 0);

  // ---------- 2D plan of one level, drawn like an architect's floor plan cut 1.2 m above the floor ----------
  function nodeAt(G, cell, z) { const a = G.byCell.get(cell); if (!a) return -1; let b = -1, d = 1e9; for (const i of a) { const dz = Math.abs(G.z[i] - z); if (dz < d) { d = dz; b = i; } } return d < 900 ? b : -1; }
  function plan() {
    const G = res.G, L = res.levels[level], z = L ? L.z : 0, cut = z + 1200, dark = matchMedia('(prefers-color-scheme: dark)').matches;
    const PAL = dark ? { wc: [44, 72, 112], wk: [104, 70, 34], no: [70, 70, 70], wall: [232, 228, 218], furn: [120, 120, 116], st: 30 } : { wc: [205, 223, 245], wk: [250, 222, 188], no: [226, 226, 226], wall: [34, 34, 34], furn: [190, 190, 186], st: -40 };
    // the floor the wheelchair covers: its centre's reach plus half its width
    const cover = new Uint8Array(G.W * G.H), R = Math.round(400 / G.C);
    for (let i = 0; i < G.N; i++) { if (!isFinite(res.wc.dist[i]) || Math.abs(G.z[i] - z) > 900 || G.kind(i) === 'ground') continue; const c0 = G.cell[i], x = c0 % G.W, y = (c0 / G.W) | 0;
      for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) if (dx * dx + dy * dy <= R * R) { const X = x + dx, Y = y + dy; if (X >= 0 && Y >= 0 && X < G.W && Y < G.H) cover[Y * G.W + X] = 1; } }
    const cls = new Uint8Array(G.W * G.H); // 0 nothing, 1 wheel, 2 walk, 3 nobody, 4 stair wheel?, 5 wall, 6 furniture, 7 outside path
    const stairCell = new Uint8Array(G.W * G.H), nodeOf = new Int32Array(G.W * G.H).fill(-1);
    let k0 = G.W, k1 = -1, j0 = G.H, j1 = -1;
    for (let j = 0; j < G.H; j++) for (let k = 0; k < G.W; k++) {
      const cell = j * G.W + k, i = nodeAt(G, cell, z); let c = 0;
      const ob = G.obst.get(cell) || [];
      if (ob.some(([p, q]) => p <= cut && q >= cut && q - p > 150)) c = 5;
      else if (i >= 0 && G.kind(i) !== 'ground') { nodeOf[cell] = i; c = isFinite(res.wc.dist[i]) || (cover[cell] && isFinite(res.walk.dist[i])) ? 1 : isFinite(res.walk.dist[i]) ? 2 : 3; if (G.kind(i) === 'stair') stairCell[cell] = 1; }
      else if (ob.some(([p, q]) => q > z + 25 && p < cut)) c = 6;
      else if (i >= 0 && isFinite(res.walk.dist[i]) && res.walk.dist[i] < 3000) c = 7;
      cls[cell] = c;
      if (c && c !== 7 && c !== 6) { if (k < k0) k0 = k; if (k > k1) k1 = k; if (j < j0) j0 = j; if (j > j1) j1 = j; }
    }
    if (k1 < 0) return '<p class="fine">Nothing to draw on this level.</p>';
    const pad = Math.ceil(1500 / G.C); k0 = Math.max(0, k0 - pad); k1 = Math.min(G.W - 1, k1 + pad); j0 = Math.max(0, j0 - pad); j1 = Math.min(G.H - 1, j1 + pad);
    const cw = k1 - k0 + 1, ch = j1 - j0 + 1, c = document.createElement('canvas'); c.width = cw; c.height = ch;
    const g = c.getContext('2d'), im = g.createImageData(cw, ch);
    for (let j = j0; j <= j1; j++) for (let k = k0; k <= k1; k++) {
      const cell = j * G.W + k, t = cls[cell]; if (!t) continue;
      let col = t === 1 ? PAL.wc : t === 2 ? PAL.wk : t === 3 ? PAL.no : t === 5 ? PAL.wall : t === 6 ? PAL.furn : PAL.no, a = t === 7 ? 90 : 255;
      const ni = nodeOf[cell];
      if (ni >= 0 && colour === 'alarm' && sa && sa.alarms.length) { const tt = BCSmokeAlarm.timeAt(sa, ni); col = isFinite(tt) ? heat(tt, 120) : PAL.no; }
      if (ni >= 0 && colour === 'distance' && tr) col = isFinite(tr.dist[ni]) ? heat(tr.dist[ni] / 1000, tr.limit || 30) : PAL.no;
      if (stairCell[cell] && (k + j) % 7 === 0) col = col.map(v => Math.max(0, Math.min(255, v + PAL.st)));
      const o = ((j1 - j) * cw + (k - k0)) * 4; im.data[o] = col[0]; im.data[o + 1] = col[1]; im.data[o + 2] = col[2]; im.data[o + 3] = a;
    }
    g.putImageData(im, 0, 0);
    const C = G.C, ox = G.x0 + k0 * C, oy = G.y0 + j0 * C, W = cw * C, H = ch * C, fs = Math.max(220, Math.max(W, H) / 62);
    const X = x => x - ox, Y = y => H - (y - oy), on = zz => Math.abs(zz - z) < 900;
    let s = `<svg class="walk-plan" viewBox="0 0 ${W} ${H}" role="img" aria-label="Floor plan of ${esc(L ? L.name : '')}"><image href="${c.toDataURL()}" x="0" y="0" width="${W}" height="${H}" style="image-rendering:pixelated"/>`;
    const stopsHere = res.stops.filter(g2 => on(g2.z)).map(g2 => [X(g2.x), Y(g2.y)]);
    // doors: opening, leaf and swing
    res.doors.forEach(d => {
      if (!on(d.z)) return;
      const k = d.wheelOk === false ? 'bad' : d.codeOk === false ? 'warn' : 'ok';
      s += `<g class="walk-door ${k}">`;
      d.leaves.forEach(l => { const [hx, hy] = l.hinge, [cx, cy] = l.closed, [px, py] = l.open, cross = (cx - hx) * (py - hy) - (cy - hy) * (px - hx);
        s += `<line x1="${X(hx)}" y1="${Y(hy)}" x2="${X(px)}" y2="${Y(py)}" class="leaf" stroke-width="${fs / 6}"/><path d="M${X(cx)} ${Y(cy)}A${l.r} ${l.r} 0 0 ${cross > 0 ? 0 : 1} ${X(px)} ${Y(py)}" class="swing" stroke-width="${fs / 14}"/>`; });
      if (!d.leaves.length) s += `<line x1="${X(d.jambs[0][0])}" y1="${Y(d.jambs[0][1])}" x2="${X(d.jambs[1][0])}" y2="${Y(d.jambs[1][1])}" class="leaf" stroke-width="${fs / 6}"/>`;
      if (k !== 'ok' && d.used) { const mx = (d.jambs[0][0] + d.jambs[1][0]) / 2, my = (d.jambs[0][1] + d.jambs[1][1]) / 2; let ty = Y(my) - fs * .5; const hit = stopsHere.find(([sx, sy]) => Math.abs(sx - X(mx)) < 2.5 * fs && Math.abs(sy - ty) < 1.6 * fs); if (hit) ty = hit[1] - 1.5 * fs; s += `<text x="${X(mx)}" y="${ty}" font-size="${fs * .8}" text-anchor="middle" class="walk-dlbl ${k}">${d.clear} mm</text>`; }
      s += '</g>';
    });
    const onLevel = on;
    if (colour === 'distance' && tr) { const T = tr.levels.find(t => Math.abs(t.z - z) < 1); if (T && T.at >= 0) { const pts = BCWalk3D.path(tr.prev, T.at).filter(n => onLevel(G.z[n])).map(n => `${X(G.cx(n))},${Y(G.cy(n))}`).join(' '); s += `<polyline points="${pts}" class="walk-route far" stroke-width="${fs / 3}"/><circle cx="${X(G.cx(T.at))}" cy="${Y(G.cy(T.at))}" r="${fs * .7}" class="walk-far"/>`; } }
    if (sa) sa.alarms.forEach(a => { if (a.node < 0 || !onLevel(G.z[a.node])) return; s += `<g class="walk-alarm"><title>${esc(a.name)}</title><circle cx="${X(a.x)}" cy="${Y(a.y)}" r="${fs * .75}"/><text x="${X(a.x)}" y="${Y(a.y) + fs * .35}" font-size="${fs}" text-anchor="middle">S</text></g>`; });
    if (colour === 'alarm' && sa && shownFire >= 0) { const f = sa.fires[shownFire]; if (f && f.alarm && onLevel(G.z[f.at])) { const pts = BCWalk3D.path(sa.near.prev, f.at).reverse().filter(n => onLevel(G.z[n])).map(n => `${X(G.cx(n))},${Y(G.cy(n))}`).join(' '); s += `<polyline points="${pts}" class="walk-route smoke" stroke-width="${fs / 3}"/><g class="walk-fire"><circle cx="${X(G.cx(f.at))}" cy="${Y(G.cy(f.at))}" r="${fs * .8}"/><text x="${X(G.cx(f.at))}" y="${Y(G.cy(f.at)) + fs * .35}" font-size="${fs}" text-anchor="middle">F</text></g>`; } }
    if (shown >= 0) {
      const r = res.rooms[shown], pts = (P, i) => BCWalk3D.path(P.prev, i).filter(n => on(G.z[n])).map(n => `${X(G.cx(n))},${Y(G.cy(n))}`).join(' ');
      if (r.iw >= 0) s += `<polyline points="${pts(res.walk, r.iw)}" class="walk-route walker" stroke-width="${fs / 4}" stroke-dasharray="${fs} ${fs * .7}"/>`;
      if (r.iwc >= 0) s += `<polyline points="${pts(res.wc, r.iwc)}" class="walk-route wheel" stroke-width="${fs / 4}"/>`;
    }
    // room names and what happened there
    res.rooms.forEach(r => {
      if (!on(r.z) || r.outside || r.area < 2.5) return;
      // the colour already says the wheelchair gets in; words only where it does not, and names only where they fit
      const st = r.reached ? null : r.walkReached ? ['bad', r.stop ? `Stopped at ${r.stop}` : 'Wheelchair: no'] : ['no', 'No route found'];
      const fits = Math.sqrt(r.area * 1e6) > 0.6 * fs * Math.max(r.name.length, st ? st[1].length * .8 : 0);
      if (!fits && !(st && st[0] === 'bad')) return;
      let ly = Y(r.cy); const hit = stopsHere.find(([sx, sy]) => Math.abs(sx - X(r.cx)) < 3 * fs && Math.abs(sy - ly) < 1.8 * fs); if (hit) ly = hit[1] + 2.3 * fs;
      s += `<text x="${X(r.cx)}" y="${ly}" font-size="${fs}" text-anchor="middle" class="walk-lbl">${fits ? esc(r.name) : ''}${st ? `<tspan x="${X(r.cx)}" dy="${fits ? fs * 1.15 : 0}" font-size="${fs * .8}" class="ws ${st[0]}">${esc(st[1])}</tspan>` : ''}</text>`;
    });
    // where the wheelchair user is stopped
    res.stops.forEach(g2 => { if (!on(g2.z)) return; const x = X(g2.x), y = Y(g2.y);
      s += `<g class="walk-stop"><circle cx="${x}" cy="${y}" r="${fs * 1.1}"/><text x="${x}" y="${y + fs * .38}" font-size="${fs * 1.15}" text-anchor="middle">${g2.n}</text></g>`; });
    res.hazards.forEach((h, n) => { if (!on(h.z)) return; const x = X(h.x), y = Y(h.y), r = fs * 1.05;
      s += `<g class="walk-haz"><path d="M${x} ${y - r}L${x + r} ${y + r * .75}L${x - r} ${y + r * .75}Z"/><text x="${x}" y="${y + r * .55}" font-size="${fs * .85}" text-anchor="middle">${n + 1}</text></g>`; });
    // scale bar
    const sb = W > 16000 ? 5000 : 2000, sx = fs, sy = H - fs * 1.2;
    s += `<g class="walk-scale"><rect x="${sx}" y="${sy - fs * .3}" width="${sb / 2}" height="${fs * .3}"/><rect x="${sx + sb / 2}" y="${sy - fs * .3}" width="${sb / 2}" height="${fs * .3}" class="w"/><text x="${sx}" y="${sy - fs * .55}" font-size="${fs * .75}">0</text><text x="${sx + sb}" y="${sy - fs * .55}" font-size="${fs * .75}" text-anchor="middle">${sb / 1000} m</text></g>`;
    return s + '</svg>';
  }

  function render() {
    const R = res, inside = R.rooms.filter(r => !r.outside), walkIn = inside.filter(r => r.walkReached), wcIn = walkIn.filter(r => r.reached);
    const noWay = inside.filter(r => !r.walkReached);
    R.stops = stops();
    const det = wcIn.map(r => r.wheel - r.walk), maxDet = det.length ? Math.max(0, ...det) : 0;
    const roomBtn = r => `<button type="button" class="linkish" data-room="${R.rooms.indexOf(r)}">${esc(r.name)}</button>`;
    let h = '';
    if (!walkIn.length) h += `<div class="box warn walk-verdict"><p class="lbl">No result</p><p>The walkers could not get into any room from outside. The model may have no outside door, or its doors may not sit in openings.</p></div>`;
    else if (wcIn.length === walkIn.length) h += `<div class="box good walk-verdict"><p class="lbl">Passes</p><p>A wheelchair user can get into all ${walkIn.length} rooms that people can walk to from outside.</p></div>`;
    else h += `<div class="box bad walk-verdict"><p class="lbl">Fails</p><p><b>A wheelchair user cannot get into ${walkIn.length - wcIn.length} of the ${walkIn.length} rooms</b> that people can walk to from outside. ${R.stops.length === 1 ? 'There is one place that stops them:' : `There are ${R.stops.length} places that stop them:`}</p>
      <ol class="walk-stops">${R.stops.map(g => `<li><button type="button" class="linkish" data-stop="${g.n}"><b>${esc(KIND_TITLE[g.kind] || 'Stopped')}</b></button> <span class="fine">(${esc(R.levels[g.level] ? R.levels[g.level].name : '')})</span>: ${esc(g.text.charAt(0).toUpperCase() + g.text.slice(1))}. Behind it: ${g.rooms.map(roomBtn).join(', ')}.</li>`).join('')}</ol></div>`;
    h += `<div class="stats">
      <div class="stat"><b>${wcIn.length} of ${walkIn.length}</b><small>rooms a wheelchair user can get into</small></div>
      <div class="stat"><b>${m(maxDet)}</b><small>the longest extra distance a wheelchair user travels, compared with someone walking</small></div>
      <div class="stat"><b>${R.hazards.length}</b><small>places where people could trip, fall or hit their head</small></div>
      ${noWay.length ? `<div class="stat"><b>${noWay.length}</b><small>rooms no one could reach: the model may be missing a door, or has a stair the walkers could not climb</small></div>` : ''}</div>`;
    if (R.startNote) h += `<p class="box warn">${esc(R.startNote)}</p>`;
    h += `<label class="walk-colour">Colour the plan by <select id="walk-colour"><option value="access">who can get there</option><option value="distance">distance to an exit</option><option value="alarm">when the smoke alarms sound</option></select></label>`;
    h += `<div class="walk-levels" role="group" aria-label="Floor">${R.levels.map((l, i) => `<button type="button" data-l="${i}" class="${i === level ? 'on' : ''}">${esc(l.name)}${R.levels.filter(o => o.name === l.name).length > 1 ? ` <span class="fine">${(l.z / 1000).toFixed(1)} m</span>` : ''}</button>`).join('')}</div>
      <div class="walk-legend"><span><span class="k wc"></span>A wheelchair user gets here</span><span><span class="k wk"></span>Only people who walk get here</span><span><span class="k no"></span>No one gets here</span><span><span class="k wall"></span>Walls, cut 1.2 m above the floor</span><span><span class="k furn"></span>Furniture and fixtures</span>
      <span><span class="k stop">1</span>Where the wheelchair user is stopped</span><span><span class="k hz"></span>Trip, fall or head hazard</span><span><span class="k dr"></span>Door too narrow for a wheelchair (clear width shown)</span></div>
      <div class="walk-views"><div class="walk-draw">${plan()}</div>
      <div class="walk-3d"><div id="walk-3d-host"></div><p class="fine">The same floor in the 3D model, cut 1.2 m above the floor like the plan. Floors below are faded. Drag to turn, scroll to zoom.</p></div></div>`;
    h += travelHtml();
    h += alarmHtml();
    h += `<h3>Every room</h3><p class="fine">Pick a room to see both routes from outside: walking (dashed) and by wheelchair (solid).</p><div class="table-wrap"><table class="walk-rooms"><thead><tr><th>Room</th><th>Floor</th><th>Wheelchair</th><th>Walking from outside</th><th>By wheelchair</th><th>Room to turn a wheelchair</th></tr></thead><tbody>`;
    inside.forEach(r => { const i = R.rooms.indexOf(r);
      h += `<tr data-room="${i}" class="${i === shown ? 'on' : ''}"><td><button type="button" class="linkish">${esc(r.name)}</button></td><td>${esc(r.level)}</td><td>${r.reached ? '<b class="good">gets in</b>' : r.walkReached ? `<b class="bad">stopped${r.stop ? ' at ' + r.stop : ''}</b>` : '<span class="fine">no route found</span>'}</td><td>${r.walkReached ? m(r.walk) : ''}</td><td>${r.reached ? m(r.wheel) + (r.wheel - r.walk >= 500 ? ` <span class="fine">(${m(r.wheel - r.walk)} more)</span>` : '') : ''}</td><td>${!r.reached ? '' : r.turn ? 'yes' : '<b class="bad">no clear circle 1.7 m across</b>'}</td></tr>`; });
    h += `</tbody></table></div>`;
    h += `<h3>Where people could trip, fall or hit their head</h3>` + (R.hazards.length ? `<ol class="walk-hz">${R.hazards.map(z => `<li><b>${{ fall: 'Fall', trip: 'Trip', slip: 'Slip', head: 'Head' }[z.kind]}</b> <span class="fine">(${esc(z.level)})</span>: ${esc(z.what)}. ${esc(z.why)} <span class="fine">${z.routes ? `On ${z.routes} of the ${R.trips} trips between rooms that the walkers made.` : 'Away from the routes the walkers used.'}</span></li>`).join('')}</ol>` : '<p>None found.</p>');
    if (R.items.length) h += `<h3>Switches and controls</h3><div class="table-wrap"><table><thead><tr><th>Item</th><th>Height above the floor</th><th>Can a wheelchair user reach it?</th></tr></thead><tbody>${R.items.map(i => `<tr><td>${esc(i.name)}</td><td>${i.height == null ? '?' : Math.round(i.height) + ' mm'}</td><td>${i.ok ? 'yes' : `<b class="bad">no</b>: ${!i.approach ? 'the wheelchair cannot get within 600 mm of it' : 'it must be 400 to 1 200 mm above the floor'}`}</td></tr>`).join('')}</tbody></table></div>`;
    $('#walk-out').innerHTML = h;
    $('#walk-out').querySelectorAll('.walk-levels button').forEach(b => b.addEventListener('click', () => setLevel(+b.dataset.l)));
    $('#walk-out').querySelectorAll('[data-room]').forEach(el => el.addEventListener('click', e => { e.stopPropagation(); pick(+el.dataset.room); }));
    $('#walk-out').querySelectorAll('[data-stop]').forEach(el => el.addEventListener('click', () => { const g = R.stops[+el.dataset.stop - 1]; setLevel(g.level); $('.walk-levels').scrollIntoView({ behavior: 'smooth', block: 'start' }); }));
    wireTravel();
    wireAlarms();
    if (three) { $('#walk-3d-host').appendChild(three.canvas); three.resize(); }
  }
  function travelHtml() {
    if (!tr) return '';
    const lim = tr.limit || 30, st = { pass: 'ok', fail: 'bad', requirement: 'warn', warn: 'warn' };
    let h = `<section class="walk-travel" id="travel"><h3>Distance to the way out</h3>
      <p class="fine">Every place on each floor, measured along the route a person walks to the nearest exit (Article 9.9.8.1.). Pick what the building is used for.</p>
      <div class="walk-topts"><label>Used as <select id="tr-use"><option value="dwelling">a home (dwelling unit)</option><option value="business">offices or services</option><option value="other">another use (shops, assembly, care…)</option></select></label>
      <label><input type="checkbox" id="tr-spr"> Sprinklered</label><label><input type="checkbox" id="tr-stair"> Stairs are enclosed exit stairs</label>
</div>
      <div class="table-wrap"><table><thead><tr><th>Floor</th><th>Farthest point from an exit</th><th>From which room</th><th>Storeys to a door outside</th></tr></thead><tbody>`;
    tr.levels.forEach(l => { h += `<tr><td>${esc(l.name)}</td><td>${l.at < 0 ? '<span class="fine">no route found</span>' : (tr.limit && !l.ok ? `<b class="bad">${l.max.toFixed(1)} m</b>` : l.max.toFixed(1) + ' m')}</td><td>${esc(l.worst_room || '')}</td><td>${l.storeys_to_exit == null ? '?' : l.storeys_to_exit}</td></tr>`; });
    h += `</tbody></table></div><ul class="walk-find">${tr.findings.map(f => `<li class="${st[f.status]}"><b>${{ pass: 'Meets', fail: 'Too far', requirement: 'Needs a window, balcony or exit', warn: 'Check the model' }[f.status]}</b> ${esc(f.text)} <span class="fine">${esc(f.rule)}</span></li>`).join('')}</ul>
      <p class="fine">${tr.use === 'dwelling' ? 'Inside a home the code does not limit the walking distance; it limits how many storeys you must climb or descend to reach a door to the outside (Article 9.9.9.1.).' : `Limit here: ${lim} m (Sentence 9.9.8.2.(1): 30 m, 40 m for offices and personal services, 45 m with sprinklers).`} Colours on the plan: green is close to an exit, red is at the ${lim} m mark or beyond.</p></section>`;
    return h;
  }
  function wireTravel() {
    const u = $('#tr-use'); if (!u) return;
    u.value = topt.use; $('#tr-spr').checked = topt.sprinklered; $('#tr-stair').checked = topt.stairsAreExits;
    const go = () => { topt.use = u.value; topt.sprinklered = $('#tr-spr').checked; topt.stairsAreExits = $('#tr-stair').checked; runTravel(); rerender(); };
    ['#tr-use', '#tr-spr', '#tr-stair'].forEach(k => $(k).addEventListener('change', go));
  }
  const rerender = () => { const y = scrollY; render(); scrollTo(0, y); };
  function alarmHtml() {
    if (!sa) return '';
    const st = { pass: 'ok', fail: 'bad', missing: 'warn', person: 'warn', assumed: 'warn' };
    let h = `<section class="walk-travel" id="alarms"><h3>When the smoke alarms sound</h3>
      <p class="fine">A fire starts in each room, at the place in the room farthest from every alarm, and grows. Hot smoke spreads under the ceiling; the first alarm it reaches sounds, and interconnected alarms all sound with it.</p>
      <div class="walk-topts"><label>Fire growth <select id="sa-growth"><option value="slow">slow (wood furniture, paper)</option><option value="medium">medium (mattress, cotton)</option><option value="fast">fast (foam sofa, plastics)</option><option value="ultrafast">ultra-fast (pooled fuel, a Christmas tree)</option></select></label></div>`;
    if (sa.alarms.length) {
      h += `<div class="table-wrap"><table class="walk-fires"><thead><tr><th>Fire in</th><th>Floor</th><th>First alarm to sound</th><th>Smoke travels</th><th>Alarm sounds after</th><th>Fire size then</th></tr></thead><tbody>`;
      sa.fires.slice().sort((a, b) => (b.t || 1e9) - (a.t || 1e9)).forEach(f => { const k = sa.fires.indexOf(f);
        h += `<tr data-fire="${k}" class="${k === shownFire ? 'on' : ''}"><td><button type="button" class="linkish">${esc(f.name)}</button></td><td>${esc(f.level)}</td><td>${f.alarm ? esc(f.alarm) + (f.same_room ? '' : ' <span class="fine">(another room: early estimate)</span>') : f.reached === false ? '<span class="fine">no door into it in the model</span>' : '<b class="bad">none reached</b>'}</td><td>${f.r == null ? '' : f.r.toFixed(1) + ' m'}</td><td>${f.t == null ? '' : secs(f.t)}</td><td>${f.Q == null ? '' : Math.round(f.Q) + ' kW'}</td></tr>`; });
      h += `</tbody></table></div>`;
    }
    h += `<ul class="walk-find">${sa.findings.map(f => `<li class="${st[f.status]}"><b>${{ pass: 'Meets', fail: 'Missing an alarm', missing: 'Not in the model', person: 'A person checks', assumed: 'Assumed' }[f.status]}</b> ${esc(f.text)} <span class="fine">${esc(f.rule)}</span></li>`).join('')}</ul>
      <p class="fine">Method: the ceiling-jet correlations for growing fires that NIST's DETACT program uses (Evans and Stroup, 1985), with a smoke alarm treated as sounding when the gas under the ceiling is 13 °C warmer than the room. Our engine reproduces NIST's worked example to 0.1 s. It is an early-warning estimate for flaming fires; smouldering fires and door heads that hold smoke back are what the smoke simulation (being built) adds. Colours on the plan when coloured by alarms: green, the alarms sound within seconds of a fire starting there; red, two minutes or more. Click a room to see the smoke's route to the first alarm.</p></section>`;
    return h;
  }
  function wireAlarms() {
    const g = $('#sa-growth'); if (g) { g.value = sopt.growth; g.addEventListener('change', () => { sopt.growth = g.value; runAlarms(); rerender(); }); }
    const c = $('#walk-colour'); if (c) { c.value = colour; c.addEventListener('change', () => { colour = c.value; refreshPlan(); }); }
    $('#walk-out').querySelectorAll('[data-fire]').forEach(tr => tr.addEventListener('click', () => { shownFire = +tr.dataset.fire; colour = 'alarm'; const f = sa.fires[shownFire];
      level = res.levels.reduce((b, l, k) => Math.abs(l.z - res.G.z[f.at]) < Math.abs(res.levels[b].z - res.G.z[f.at]) ? k : b, 0);
      $('#walk-colour').value = 'alarm'; refreshPlan(); document.querySelectorAll('.walk-fires tr[data-fire]').forEach(x => x.classList.toggle('on', +x.dataset.fire === shownFire)); $('.walk-views').scrollIntoView({ behavior: 'smooth', block: 'start' }); }));
  }
  function refreshPlan() { setLevel(level); }
  function setLevel(l) { level = l; $('.walk-draw').innerHTML = plan(); document.querySelectorAll('.walk-levels button').forEach(b => b.classList.toggle('on', +b.dataset.l === level)); if (three) three.level(level); }
  function pick(i) {
    shown = i; const r = res.rooms[i];
    document.querySelectorAll('.walk-rooms tr[data-room]').forEach(tr => tr.classList.toggle('on', +tr.dataset.room === i));
    setLevel(levelOf(r.z));
    if (three) three.route(r);
    $('.walk-levels').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  // ---------- 3D ----------
  function draw3d() {
    if (three) { three.dispose(); three = null; }
    const { THREE, OrbitControls } = window.IfcView, G = res.G, P = (x, y, z) => [x / 1000, z / 1000, -y / 1000];
    const scene = new THREE.Scene(), clip = new THREE.Plane(new THREE.Vector3(0, -1, 0), 0);
    const ghost = new THREE.MeshLambertMaterial({ color: 0xb8bcc2, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide, clippingPlanes: [clip] });
    let n = 0; for (const e of res.model.elements) if (e.kind !== 'skip' && e.kind !== 'door') n += e.tris.length;
    const pos = new Float32Array(n); let o = 0;
    for (const e of res.model.elements) { if (e.kind === 'skip' || e.kind === 'door') continue; const t = e.tris; for (let i = 0; i < t.length; i += 3) { pos[o++] = t[i] / 1000; pos[o++] = t[i + 2] / 1000; pos[o++] = -t[i + 1] / 1000; } }
    const bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); bg.computeVertexNormals();
    scene.add(new THREE.Mesh(bg, ghost));
    // doors, solid so they read as doors
    let dn = 0; for (const e of res.model.elements) if (e.kind === 'door') dn += e.tris.length;
    const dpos = new Float32Array(dn); o = 0;
    for (const e of res.model.elements) { if (e.kind !== 'door') continue; const t = e.tris; for (let i = 0; i < t.length; i += 3) { dpos[o++] = t[i] / 1000; dpos[o++] = t[i + 2] / 1000; dpos[o++] = -t[i + 1] / 1000; } }
    const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.BufferAttribute(dpos, 3)); dg.computeVertexNormals();
    scene.add(new THREE.Mesh(dg, new THREE.MeshLambertMaterial({ color: 0x8a6a4a, transparent: true, opacity: 0.55, side: THREE.DoubleSide, clippingPlanes: [clip] })));
    // the floor the simulated people reached, as coloured squares
    const ids = [], pp = [];
    for (let i = 0; i < G.N; i++) { if (G.kind(i) === 'ground' && !(res.walk.dist[i] <= 4000)) continue; ids.push(i); pp.push(...P(G.cx(i), G.cy(i), G.z[i] + 30)); }
    const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.Float32BufferAttribute(pp, 3)); const cols = new Float32Array(ids.length * 3); pg.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    scene.add(new THREE.Points(pg, new THREE.PointsMaterial({ size: G.C / 1000, vertexColors: true, sizeAttenuation: true, clippingPlanes: [clip] })));
    const label = (txt, color, shape) => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); g.fillStyle = color; g.strokeStyle = '#fff'; g.lineWidth = 4; g.beginPath(); if (shape === 'tri') { g.moveTo(32, 4); g.lineTo(60, 56); g.lineTo(4, 56); g.closePath(); } else g.arc(32, 32, 28, 0, 7); g.fill(); g.stroke(); g.fillStyle = '#fff'; g.font = 'bold 30px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(txt, 32, shape === 'tri' ? 40 : 34); const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false })); s.scale.set(0.55, 0.55, 1); return s; };
    const marks = [];
    res.stops.forEach(g => { const s = label(String(g.n), '#c62828'); s.position.set(...P(g.x, g.y, g.z + 900)); s.userData.z = g.z; scene.add(s); marks.push(s); });
    res.hazards.forEach((h, k) => { const s = label(String(k + 1), '#b26a00', 'tri'); s.position.set(...P(h.x, h.y, h.z + 900)); s.userData.z = h.z; scene.add(s); marks.push(s); });
    scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8f98, 1.6)); const sun = new THREE.DirectionalLight(0xffffff, 1.2); sun.position.set(1, 2, 1.5); scene.add(sun);
    const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); renderer.localClippingEnabled = true; renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1)); renderer.setClearColor(0x000000, 0);
    const cam = new THREE.PerspectiveCamera(40, 1, 0.05, 5000), controls = new OrbitControls(cam, renderer.domElement); controls.enableDamping = true;
    const box = new THREE.Box3().setFromBufferAttribute(pg.attributes.position), ctr = box.getCenter(new THREE.Vector3()), rad = box.getSize(new THREE.Vector3()).length() / 2 || 10;
    cam.position.set(ctr.x + rad * 0.8, ctr.y + rad * 1.3, ctr.z + rad * 1.1); controls.target.copy(ctr); cam.near = rad / 200; cam.far = rad * 30; cam.updateProjectionMatrix();
    const setLevel3 = l => {
      const z = res.levels[l] ? res.levels[l].z : 0; clip.constant = (z + 1200) / 1000;
      ids.forEach((i, k) => { let c = isFinite(res.wc.dist[i]) ? [0.47, 0.67, 0.86] : isFinite(res.walk.dist[i]) ? [0.94, 0.67, 0.35] : [0.75, 0.75, 0.75];
        if (G.z[i] < z - 900) c = c.map(v => v * 0.25 + 0.7); cols.set(c, k * 3); });
      pg.attributes.color.needsUpdate = true;
      marks.forEach(s => { s.visible = Math.abs(s.userData.z - z) < 900; });
    };
    setLevel3(level);
    let routes = null, alive = true, raf = 0;
    const host = () => document.getElementById('walk-3d-host');
    const resize = () => { const h = host(); if (!h) return; const w = h.clientWidth || 600, hh = h.clientHeight || 420; renderer.setSize(w, hh, false); renderer.domElement.style.width = '100%'; renderer.domElement.style.height = '100%'; cam.aspect = w / hh; cam.updateProjectionMatrix(); };
    const loop = () => { if (!alive) return; controls.update(); renderer.render(scene, cam); raf = requestAnimationFrame(loop); };
    host().appendChild(renderer.domElement); resize(); loop();
    const ro = window.ResizeObserver ? new ResizeObserver(resize) : null; if (ro) ro.observe(host());
    three = {
      canvas: renderer.domElement, resize, level: setLevel3,
      route(r) {
        if (routes) scene.remove(routes); routes = new THREE.Group();
        const line = (P0, i, color, dashed) => { if (i < 0) return; const pts = BCWalk3D.path(P0.prev, i).map(k => new THREE.Vector3(...P(G.cx(k), G.cy(k), G.z[k] + (dashed ? 250 : 150)))); const g = new THREE.BufferGeometry().setFromPoints(pts); const l = new THREE.Line(g, dashed ? new THREE.LineDashedMaterial({ color, dashSize: 0.3, gapSize: 0.2 }) : new THREE.LineBasicMaterial({ color })); if (dashed) l.computeLineDistances(); routes.add(l); };
        line(res.walk, r.iw, 0xb8400e, true); line(res.wc, r.iwc, 0x1c55c9, false); scene.add(routes);
      },
      dispose() { alive = false; cancelAnimationFrame(raf); if (ro) ro.disconnect(); controls.dispose(); renderer.dispose(); renderer.domElement.remove(); }
    };
  }

  gallery();
})();
