/* Walk-through page: open an IFC or VIM model, run assets/walk3d.js on it, show the result on a plan and in 3D. */
(function () {
  'use strict';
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
  async function gallery() {
    let g; try { g = await (await fetch('data/examples/gallery.json')).json(); } catch (e) { return; }
    const items = g.items.filter(i => i.url && (i.kind === 'ifc' || i.kind === 'vim'));
    $('#walk-gallery').innerHTML = items.map(i => `<button type="button" class="walk-pick" data-id="${esc(i.id)}">${i.thumb ? `<img src="${esc(i.thumb)}" alt="" loading="lazy">` : ''}<b>${esc(i.title)}</b><span>${esc(i.kind.toUpperCase())} · ${esc(i.by)}</span></button>`).join('');
    $('#walk-gallery').querySelectorAll('button').forEach(b => b.addEventListener('click', async () => {
      const it = items.find(i => i.id === b.dataset.id);
      document.querySelectorAll('.walk-pick').forEach(x => x.classList.toggle('on', x === b));
      try { status(`Downloading ${it.title}…`); const r = await fetch(it.url); if (!r.ok) throw new Error('HTTP ' + r.status); open(await r.arrayBuffer(), it.kind, it.title); }
      catch (e) { status(`Could not download this model (${e.message}).`); }
    }));
    const q = new URLSearchParams(location.search).get('model');
    const first = $(`#walk-gallery button[data-id="${q || 'duplex'}"]`) || $('#walk-gallery button');
    if (first) first.click();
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
    } catch (e) { console.error(e); status(`This model could not be walked: ${e.message}`); }
  }

  // ---------- 2D plan of one level ----------
  function nodeAt(G, cell, z) { const a = G.byCell.get(cell); if (!a) return -1; let b = -1, d = 1e9; for (const i of a) { const dz = Math.abs(G.z[i] - z); if (dz < d) { d = dz; b = i; } } return d < 900 ? b : -1; }
  function plan() {
    const G = res.G, L = res.levels[level], z = L ? L.z : 0, c = document.createElement('canvas'); c.width = G.W; c.height = G.H;
    const g = c.getContext('2d'), im = g.createImageData(G.W, G.H), dark = matchMedia('(prefers-color-scheme: dark)').matches;
    for (let j = 0; j < G.H; j++) for (let k = 0; k < G.W; k++) {
      const cell = j * G.W + k, i = nodeAt(G, cell, z), o = ((G.H - 1 - j) * G.W + k) * 4; let col = null, a = 255;
      if (i >= 0) {
        const ground = G.kind(i) === 'ground';
        col = isFinite(res.wc.dist[i]) ? [120, 170, 220] : isFinite(res.walk.dist[i]) ? [240, 170, 90] : [200, 200, 200];
        if (ground) { col = [col[0], col[1], col[2]]; a = 70; }
        if (G.kind(i) === 'stair') col = isFinite(res.walk.dist[i]) ? [214, 140, 60] : [170, 170, 170];
        if (colour === 'alarm' && sa && !ground && sa.alarms.length) { const t = BCSmokeAlarm.timeAt(sa, i); col = isFinite(t) ? heat(t, 120) : [200, 200, 200]; }
        if (colour === 'distance' && tr && !ground) col = isFinite(tr.dist[i]) ? heat(tr.dist[i] / 1000, tr.limit || 30) : [200, 200, 200];
      } else if ((G.obst.get(cell) || []).some(([p, q]) => q > z + 100 && p < z + 1800)) { col = dark ? [225, 222, 214] : [40, 40, 40]; }
      if (!col) continue;
      im.data[o] = col[0]; im.data[o + 1] = col[1]; im.data[o + 2] = col[2]; im.data[o + 3] = a;
    }
    g.putImageData(im, 0, 0);
    const W = G.W * G.C, H = G.H * G.C, fs = Math.max(300, W / 45), X = x => x - G.x0, Y = y => H - (y - G.y0);
    let s = `<svg class="walk-plan" viewBox="0 0 ${W} ${H}" role="img" aria-label="Plan of ${esc(L ? L.name : '')}"><image href="${c.toDataURL()}" x="0" y="0" width="${W}" height="${H}" style="image-rendering:pixelated"/>`;
    const onLevel = zz => Math.abs(zz - z) < 900;
    res.rooms.forEach(r => { if (!onLevel(r.z) || r.outside || r.area < 4) return; s += `<text x="${X(r.cx)}" y="${Y(r.cy)}" font-size="${fs}" text-anchor="middle" class="walk-lbl">${esc(r.name)}</text>`; });
    if (colour === 'distance' && tr) { const T = tr.levels.find(t => Math.abs(t.z - z) < 1); if (T && T.at >= 0) { const pts = BCWalk3D.path(tr.prev, T.at).filter(n => onLevel(G.z[n])).map(n => `${X(G.cx(n))},${Y(G.cy(n))}`).join(' '); s += `<polyline points="${pts}" class="walk-route far" stroke-width="${fs / 3}"/><circle cx="${X(G.cx(T.at))}" cy="${Y(G.cy(T.at))}" r="${fs * .7}" class="walk-far"/>`; } }
    if (shown >= 0) {
      const r = res.rooms[shown], pts = (P, i) => BCWalk3D.path(P.prev, i).filter(n => onLevel(G.z[n])).map(n => `${X(G.cx(n))},${Y(G.cy(n))}`).join(' ');
      if (r.iw >= 0) s += `<polyline points="${pts(res.walk, r.iw)}" class="walk-route walker" stroke-width="${fs / 3}"/>`;
      if (r.iwc >= 0) s += `<polyline points="${pts(res.wc, r.iwc)}" class="walk-route wheel" stroke-width="${fs / 3}"/>`;
    }
    res.rooms.forEach(r => { if (r.blockAt == null || !onLevel(G.z[r.blockAt])) return; const x = X(G.cx(r.blockAt)), y = Y(G.cy(r.blockAt)); s += `<g class="walk-block"><circle cx="${x}" cy="${y}" r="${fs * .8}"/><path d="M${x - fs * .4} ${y - fs * .4}l${fs * .8} ${fs * .8}m0 ${-fs * .8}l${-fs * .8} ${fs * .8}" stroke-width="${fs / 5}"/></g>`; });
    if (sa) sa.alarms.forEach(a => { if (a.node < 0 || !onLevel(G.z[a.node])) return; s += `<g class="walk-alarm"><title>${esc(a.name)}</title><circle cx="${X(a.x)}" cy="${Y(a.y)}" r="${fs * .75}"/><text x="${X(a.x)}" y="${Y(a.y) + fs * .35}" font-size="${fs}" text-anchor="middle">S</text></g>`; });
    if (colour === 'alarm' && sa && shownFire >= 0) { const f = sa.fires[shownFire]; if (f && f.alarm && onLevel(G.z[f.at])) { const pts = BCWalk3D.path(sa.near.prev, f.at).reverse().filter(n => onLevel(G.z[n])).map(n => `${X(G.cx(n))},${Y(G.cy(n))}`).join(' '); s += `<polyline points="${pts}" class="walk-route smoke" stroke-width="${fs / 3}"/><g class="walk-fire"><circle cx="${X(G.cx(f.at))}" cy="${Y(G.cy(f.at))}" r="${fs * .8}"/><text x="${X(G.cx(f.at))}" y="${Y(G.cy(f.at)) + fs * .35}" font-size="${fs}" text-anchor="middle">F</text></g>`; } }
    res.hazards.forEach((h, n) => { if (!onLevel(h.z)) return; s += `<g class="walk-haz"><circle cx="${X(h.x)}" cy="${Y(h.y)}" r="${fs * .85}"/><text x="${X(h.x)}" y="${Y(h.y) + fs * .35}" font-size="${fs}" text-anchor="middle">${n + 1}</text></g>`; });
    return s + '</svg>';
  }

  function render() {
    const R = res, inside = R.rooms.filter(r => !r.outside), walkIn = inside.filter(r => r.walkReached), wcIn = walkIn.filter(r => r.reached);
    const noWay = inside.filter(r => !r.walkReached), out = walkIn.filter(r => !r.reached);
    const det = wcIn.map(r => r.wheel - r.walk), maxDet = det.length ? Math.max(0, ...det) : 0, badItems = R.items.filter(i => !i.ok);
    let h = `<div class="stats">
      <div class="stat"><b>${wcIn.length} of ${walkIn.length}</b><small>rooms a wheelchair user can get into, of the rooms a walking person can get into from outside</small></div>
      <div class="stat"><b>${m(maxDet)}</b><small>the longest extra distance a wheelchair user travels to reach a room, compared with someone walking</small></div>
      <div class="stat"><b>${R.hazards.length}</b><small>places where people could trip, fall or hit their head on the routes they use</small></div>
      ${noWay.length ? `<div class="stat"><b>${noWay.length}</b><small>rooms no one could reach at all: the model may be missing a door, or a stair the walkers could not climb</small></div>` : ''}</div>`;
    if (R.startNote) h += `<p class="box warn">${esc(R.startNote)}</p>`;
    h += `<div class="walk-views"><div class="walk-2d"><label class="walk-colour">Colour the plan by <select id="walk-colour"><option value="access">who can get there</option><option value="distance">distance to an exit</option><option value="alarm">when the smoke alarms sound</option></select></label><div class="walk-levels">${R.levels.map((l, i) => `<button type="button" data-l="${i}" class="${i === level ? 'on' : ''}">${esc(l.name)}</button>`).join('')}</div><div class="walk-draw">${plan()}</div></div>
      <div class="walk-3d"><div id="walk-3d-host"></div><p class="fine">Drag to turn, scroll to zoom. Blue floor: a wheelchair user gets there. Orange: only people who walk. Grey: no one.</p></div></div>`;
    h += `<div class="walk-legend"><span class="k wc"></span>A wheelchair user gets here <span class="k wk"></span>Only people who walk get here <span class="k no"></span>No one gets here <span class="k bl"></span>Where the wheelchair user is stopped <span class="k hz"></span>Hazard (numbered below)</div>`;
    h += travelHtml();
    h += alarmHtml();
    if (out.length) h += `<h3>Rooms a wheelchair user cannot get into</h3><ul>${out.map(r => `<li><button type="button" class="linkish" data-room="${R.rooms.indexOf(r)}">${esc(r.name)}</button> <span class="fine">(${esc(r.level)})</span>: ${esc(r.blocker ? r.blocker.text : 'no way in')}.</li>`).join('')}</ul>`;
    h += `<h3>Every room</h3><p class="fine">Pick a room to see both routes from outside: walking (dashed) and by wheelchair (solid).</p><div class="table-wrap"><table class="walk-rooms"><thead><tr><th>Room</th><th>Level</th><th>Walking from outside</th><th>By wheelchair</th><th>Extra distance</th><th>Room to turn a wheelchair</th></tr></thead><tbody>`;
    inside.forEach(r => { const i = R.rooms.indexOf(r), extra = r.reached ? r.wheel - r.walk : null;
      h += `<tr data-room="${i}" class="${i === shown ? 'on' : ''}"><td><button type="button" class="linkish">${esc(r.name)}</button></td><td>${esc(r.level)}</td><td>${r.walkReached ? m(r.walk) : '<b class="bad">no route found</b>'}</td><td>${r.reached ? m(r.wheel) : r.walkReached ? '<b class="bad">cannot get in</b>' : ''}</td><td>${extra == null ? '' : extra < 500 ? 'none' : m(extra)}</td><td>${!r.reached ? '' : r.turn ? 'yes' : '<b class="bad">no clear circle 1.7 m across</b>'}</td></tr>`; });
    h += `</tbody></table></div>`;
    h += `<h3>Where people could trip, fall or hit their head</h3>` + (R.hazards.length ? `<ol class="walk-hz">${R.hazards.map(z => `<li><b>${{ fall: 'Fall', trip: 'Trip', slip: 'Slip', head: 'Head' }[z.kind]}</b> <span class="fine">(${esc(z.level)})</span>: ${esc(z.what)}. ${esc(z.why)} <span class="fine">${z.routes ? `On ${z.routes} of the ${R.trips} trips between rooms that the walkers made.` : 'Away from the routes the walkers used.'}</span></li>`).join('')}</ol>` : '<p>None found.</p>');
    if (R.items.length) h += `<h3>Switches and controls</h3><div class="table-wrap"><table><thead><tr><th>Item</th><th>Height above the floor</th><th>Can a wheelchair user reach it?</th></tr></thead><tbody>${R.items.map(i => `<tr><td>${esc(i.name)}</td><td>${i.height == null ? '?' : Math.round(i.height) + ' mm'}</td><td>${i.ok ? 'yes' : `<b class="bad">no</b>: ${!i.approach ? 'the wheelchair cannot get within 600 mm of it' : 'it must be 400 to 1 200 mm above the floor'}`}</td></tr>`).join('')}</tbody></table></div>`;
    $('#walk-out').innerHTML = h;
    $('#walk-out').querySelectorAll('.walk-levels button').forEach(b => b.addEventListener('click', () => { level = +b.dataset.l; refreshPlan(); }));
    $('#walk-out').querySelectorAll('[data-room]').forEach(el => el.addEventListener('click', () => pick(+el.dataset.room)));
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
  function refreshPlan() { $('.walk-draw').innerHTML = plan(); document.querySelectorAll('.walk-levels button').forEach(b => b.classList.toggle('on', +b.dataset.l === level)); }
  function pick(i) {
    shown = i; const r = res.rooms[i];
    const li = res.levels.reduce((b, l, k) => Math.abs(l.z - r.z) < Math.abs(res.levels[b].z - r.z) ? k : b, 0); level = li;
    refreshPlan(); document.querySelectorAll('.walk-rooms tr[data-room]').forEach(tr => tr.classList.toggle('on', +tr.dataset.room === i));
    if (three) three.route(r);
    $('.walk-views').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  // ---------- 3D ----------
  function draw3d() {
    if (three) { three.dispose(); three = null; }
    const { THREE, OrbitControls } = window.IfcView, G = res.G, P = (x, y, z) => [x / 1000, z / 1000, -y / 1000];
    const scene = new THREE.Scene();
    const ghost = new THREE.MeshLambertMaterial({ color: 0xb8bcc2, transparent: true, opacity: 0.14, depthWrite: false, side: THREE.DoubleSide });
    // the building, faint
    let n = 0; for (const e of res.model.elements) if (e.kind !== 'skip' && e.kind !== 'door') n += e.tris.length;
    const pos = new Float32Array(n); let o = 0;
    for (const e of res.model.elements) { if (e.kind === 'skip' || e.kind === 'door') continue; const t = e.tris; for (let i = 0; i < t.length; i += 3) { pos[o++] = t[i] / 1000; pos[o++] = t[i + 2] / 1000; pos[o++] = -t[i + 1] / 1000; } }
    const bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); bg.computeVertexNormals();
    scene.add(new THREE.Mesh(bg, ghost));
    // the floor the simulated people reached, as coloured squares
    const N = G.N, pp = [], cc = [];
    for (let i = 0; i < N; i++) { if (G.kind(i) === 'ground' && !isFinite(res.walk.dist[i])) continue; if (G.kind(i) === 'ground' && res.walk.dist[i] > 4000) continue;
      const p = P(G.cx(i), G.cy(i), G.z[i] + 30); pp.push(...p); const col = isFinite(res.wc.dist[i]) ? [0.47, 0.67, 0.86] : isFinite(res.walk.dist[i]) ? [0.94, 0.67, 0.35] : [0.75, 0.75, 0.75]; cc.push(...col); }
    const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.Float32BufferAttribute(pp, 3)); pg.setAttribute('color', new THREE.Float32BufferAttribute(cc, 3));
    scene.add(new THREE.Points(pg, new THREE.PointsMaterial({ size: G.C / 1000, vertexColors: true, sizeAttenuation: true })));
    // hazards and blocked spots
    const sph = new THREE.SphereGeometry(0.22, 16, 12), red = new THREE.MeshLambertMaterial({ color: 0xc62828 }), purple = new THREE.MeshLambertMaterial({ color: 0x7a2bb5 });
    const label = (txt, color) => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); g.fillStyle = color; g.beginPath(); g.arc(32, 32, 30, 0, 7); g.fill(); g.fillStyle = '#fff'; g.font = 'bold 34px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(txt, 32, 34); const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false })); s.scale.set(0.5, 0.5, 1); return s; };
    res.hazards.forEach((h, k) => { const s = label(String(k + 1), '#c62828'); s.position.set(...P(h.x, h.y, h.z + 1200)); scene.add(s); const b = new THREE.Mesh(sph, red); b.scale.setScalar(0.4); b.position.set(...P(h.x, h.y, h.z + 100)); scene.add(b); });
    res.rooms.forEach(r => { if (r.blockAt == null) return; const s = label('×', '#7a2bb5'); s.position.set(...P(G.cx(r.blockAt), G.cy(r.blockAt), G.z[r.blockAt] + 1200)); scene.add(s); });
    scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8f98, 1.6)); const sun = new THREE.DirectionalLight(0xffffff, 1.2); sun.position.set(1, 2, 1.5); scene.add(sun);
    const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1)); renderer.setClearColor(0x000000, 0);
    const cam = new THREE.PerspectiveCamera(40, 1, 0.05, 5000), controls = new OrbitControls(cam, renderer.domElement); controls.enableDamping = true;
    const box = new THREE.Box3().setFromBufferAttribute(pg.attributes.position), ctr = box.getCenter(new THREE.Vector3()), rad = box.getSize(new THREE.Vector3()).length() / 2 || 10;
    cam.position.set(ctr.x + rad * 0.9, ctr.y + rad * 1.1, ctr.z + rad * 1.2); controls.target.copy(ctr); cam.near = rad / 200; cam.far = rad * 30; cam.updateProjectionMatrix();
    let routes = null, alive = true, raf = 0;
    const host = () => document.getElementById('walk-3d-host');
    const resize = () => { const h = host(); if (!h) return; const w = h.clientWidth || 600, hh = h.clientHeight || 420; renderer.setSize(w, hh, false); renderer.domElement.style.width = '100%'; renderer.domElement.style.height = '100%'; cam.aspect = w / hh; cam.updateProjectionMatrix(); };
    const loop = () => { if (!alive) return; controls.update(); renderer.render(scene, cam); raf = requestAnimationFrame(loop); };
    host().appendChild(renderer.domElement); resize(); loop();
    const ro = window.ResizeObserver ? new ResizeObserver(resize) : null; if (ro) ro.observe(host());
    three = {
      canvas: renderer.domElement, resize,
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
