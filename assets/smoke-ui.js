/* Smoke and escape page: plays back recorded smoke simulations of a model on a plan, a section and in 3D.
   Data: data/smoke/<model>/index.json (list of fires), <fire>.json (one CFAST run), plan.json (rooms read from the IFC),
   summary.json (the escape result of every fire), data/smoke/fire-starts.json (where home fires start).
   The escape of each person is worked out here, by assets/smoke-escape.js. */
(function () {
  'use strict';
  const S = window.OBCSmoke, host = document.getElementById('smoke-app');
  if (!host || !S) return;
  const BASE = host.dataset.base;
  const NS = 'http://www.w3.org/2000/svg';
  const $ = (tag, attrs, kids) => {
    const svg = /^(svg|g|rect|line|circle|path|text|polyline|polygon|title|tspan|defs|pattern)$/.test(tag);
    const e = svg ? document.createElementNS(NS, tag) : document.createElement(tag);
    for (const k in attrs || {}) { if (attrs[k] == null) continue; if (k === 'text') e.textContent = attrs[k]; else if (k === 'html') e.innerHTML = attrs[k]; else e.setAttribute(k, attrs[k]); }
    for (const c of kids || []) if (c) e.appendChild(c);
    return e;
  };
  const clock = s => s == null ? 'never' : Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const get = url => fetch(url).then(r => { if (!r.ok) throw new Error('Could not load ' + url); return r.json(); });

  const st = { plan: null, index: null, summary: null, starts: null, room: null, doors: 'open', when: 'night', t: 0, playing: false, speed: 20, cut: null, run: null, sim: null, runs: {}, three: null };
  let ui = {};

  // darkness of smoke from how far you can see through it: 0 clear, 1 black
  const dark = soot => { const v = S.view(soot); return v >= 30 ? 0 : Math.min(0.92, 1 - Math.pow(v / 30, 0.45)); };

  // ---------- load ----------
  Promise.all([get(BASE + 'plan.json'), get(BASE + 'index.json'), get(BASE + 'summary.json'), get(host.dataset.starts)]).then(([plan, index, summary, starts]) => {
    Object.assign(st, { plan, index, summary, starts });
    const q = new URLSearchParams(location.search);
    const kitchen = plan.rooms.find(r => r.use === 'KITCHEN') || plan.rooms[0];
    st.room = plan.rooms.some(r => r.id === q.get('fire')) ? q.get('fire') : kitchen.id;
    if (q.get('doors') === 'shut') st.doors = 'shut';
    if (q.get('when') === 'day') st.when = 'day';
    const ys = plan.stairs.length ? plan.stairs[plan.stairs.length - 1] : null;
    st.cut = ys ? +(ys.y + ys.dy / 2).toFixed(2) : plan.rooms[0].y + plan.rooms[0].dy / 2;
    build(); select();
  }).catch(e => { host.textContent = e.message; });

  function select() {
    const id = st.room + '-' + st.doors;
    st.playing = false;
    const ready = run => {
      st.run = run; st.sim = S.simulate(st.plan, run, { when: st.when }); st.t = 0;
      ui.slider.max = run.time[run.time.length - 1]; headline(); people(); matrixMark(); draw();
      const u = new URL(location.href); u.searchParams.set('fire', st.room); u.searchParams.set('doors', st.doors); u.searchParams.set('when', st.when); history.replaceState(null, '', u);
    };
    ui.fire.value = st.room;
    for (const b of ui.doorBtns) b.setAttribute('aria-pressed', b.dataset.v === st.doors);
    for (const b of ui.whenBtns) b.setAttribute('aria-pressed', b.dataset.v === st.when);
    if (st.runs[id]) ready(st.runs[id]); else get(BASE + id + '.json').then(r => { st.runs[id] = r; ready(r); }).catch(e => { ui.head.textContent = e.message; });
  }

  // ---------- page skeleton ----------
  function build() {
    const plan = st.plan;
    host.textContent = '';
    const seg = (label, opts, key) => {
      const btns = opts.map(o => $('button', { type: 'button', 'data-v': o[0], text: o[1], 'aria-pressed': 'false' }));
      btns.forEach(b => b.addEventListener('click', () => { st[key] = b.dataset.v; select(); }));
      return { el: $('div', { class: 'sm-seg', role: 'group', 'aria-label': label }, [$('span', { class: 'sm-seg-l', text: label })].concat(btns)), btns };
    };
    ui.fire = $('select', { id: 'sm-fire' }, plan.storeys.map((s, k) => $('optgroup', { label: s.name }, plan.rooms.filter(r => r.storey === k).map(r => $('option', { value: r.id, text: r.name })))));
    ui.fire.addEventListener('change', () => { st.room = ui.fire.value; select(); });
    const d = seg('Bedroom doors', [['open', 'Open'], ['shut', 'Shut']], 'doors'), w = seg('People are', [['night', 'Asleep (night)'], ['day', 'Awake (day)']], 'when');
    ui.doorBtns = d.btns; ui.whenBtns = w.btns;
    ui.play = $('button', { type: 'button', class: 'btn primary sm-play', text: 'Play' });
    ui.play.addEventListener('click', () => { if (st.t >= +ui.slider.max) st.t = 0; st.playing = !st.playing; last = 0; tick(); draw(); });
    ui.slider = $('input', { type: 'range', min: 0, max: 600, step: 1, value: 0, 'aria-label': 'Time since the fire started' });
    ui.slider.addEventListener('input', () => { st.t = +ui.slider.value; st.playing = false; draw(); });
    ui.clock = $('output', { class: 'sm-clock', text: '0:00' });
    ui.head = $('p', { class: 'sm-head', role: 'status' });
    ui.plans = $('div', { class: 'sm-plans' });
    ui.section = $('div', { class: 'sm-section' });
    ui.cut = $('input', { type: 'range', step: 0.05, 'aria-label': 'Where the section cuts through the house' });
    ui.cut.addEventListener('input', () => { st.cut = +ui.cut.value; buildSection(); draw(); });
    ui.three = $('div', { class: 'sm-three' });
    ui.people = $('div', { class: 'sm-people' });
    ui.matrix = $('div', { class: 'sm-matrix' });
    ui.events = $('ol', { class: 'sm-events' });

    host.appendChild($('div', { class: 'sm-controls' }, [
      $('label', { class: 'sm-pick', for: 'sm-fire' }, [$('span', { text: 'Fire starts in' }), ui.fire]), d.el, w.el]));
    host.appendChild(ui.head);
    host.appendChild($('div', { class: 'sm-time' }, [ui.play, ui.slider, ui.clock]));
    host.appendChild($('div', { class: 'sm-key', html:
      '<span><i class="k-smoke1"></i>Thin smoke</span><span><i class="k-smoke2"></i>Thick smoke (cannot see an arm\'s length)</span>' +
      '<span><i class="k-hot"></i>Air hotter than 60 °C at head height</span><span><i class="k-fire"></i>Fire</span>' +
      '<span><i class="k-alarm"></i>Smoke alarm sounding</span><span><i class="k-p ok"></i>Person</span><span><i class="k-p warn"></i>Over the dose limit</span><span><i class="k-p bad"></i>Overcome</span>' }));
    host.appendChild($('div', { class: 'sm-views' }, [
      $('section', { class: 'sm-view' }, [$('h3', { text: 'Plans: smoke at head height' }), ui.plans]),
      $('section', { class: 'sm-view' }, [$('h3', { text: 'Section: the smoke layer under each ceiling' }),
        $('label', { class: 'sm-cut' }, [$('span', { text: 'Move the cut (line A–A on the plans)' }), ui.cut]), ui.section]),
      $('section', { class: 'sm-view' }, [$('h3', { text: '3D: the model with its smoke' }), ui.three])
    ]));
    host.appendChild($('h3', { text: 'What happens, in order' })); host.appendChild(ui.events);
    host.appendChild($('h3', { text: 'Each person' })); host.appendChild(ui.people);
    buildPlans(); buildSection(); buildMatrix(); buildInputs();
    if (window.OBCSmoke3D) window.OBCSmoke3D.mount(ui.three, st.plan, { ifc: host.dataset.ifc, lib: host.dataset.lib, wasm: host.dataset.wasm }).then(v => { st.three = v; draw(); });
  }

  // ---------- plans ----------
  const K = 100;   // drawing units per metre
  function bounds() {
    const r = st.plan.rooms;
    return { x0: Math.min.apply(null, r.map(a => a.x)) - 0.3, y0: Math.min.apply(null, r.map(a => a.y)) - 0.3,
      x1: Math.max.apply(null, r.map(a => a.x + a.dx)) + 0.3, y1: Math.max.apply(null, r.map(a => a.y + a.dy)) + 0.3 };
  }
  function buildPlans() {
    const plan = st.plan, b = bounds(), pad = 1.9;
    ui.plans.textContent = ''; ui.p = { smoke: {}, hot: {}, lbl: {}, name: {}, alarm: {}, win: {}, door: {}, people: [], fire: [], cut: [] };
    const X = x => (x - b.x0 + pad) * K, Y = y => (b.y1 - y + pad) * K;      // north up: y grows up the page
    const W = (b.x1 - b.x0 + 2 * pad) * K, H = (b.y1 - b.y0 + 2 * pad) * K;
    ui.cut.min = b.y0 + 0.4; ui.cut.max = b.y1 - 0.4; ui.cut.value = st.cut;
    plan.storeys.forEach((s, k) => {
      const g = $('svg', { viewBox: '0 0 ' + W + ' ' + H, class: 'sm-plan', role: 'group', 'aria-label': 'Plan of the ' + s.name.toLowerCase() });
      const rooms = plan.rooms.filter(r => r.storey === k);
      if (!rooms.length) return;
      const rb = { x0: Math.min.apply(null, rooms.map(a => a.x)) - 0.2, y0: Math.min.apply(null, rooms.map(a => a.y)) - 0.2, x1: Math.max.apply(null, rooms.map(a => a.x + a.dx)) + 0.2, y1: Math.max.apply(null, rooms.map(a => a.y + a.dy)) + 0.2 };
      g.appendChild($('rect', { x: X(rb.x0), y: Y(rb.y1), width: (rb.x1 - rb.x0) * K, height: (rb.y1 - rb.y0) * K, class: 'sm-wall' }));
      for (const r of rooms) {
        const a = { x: X(r.x), y: Y(r.y + r.dy), width: r.dx * K, height: r.dy * K };
        const base = $('rect', Object.assign({ class: 'sm-room', tabindex: 0, role: 'button' }, a), [$('title', { text: 'Start the fire in the ' + r.name.toLowerCase() })]);
        const pick = () => { st.room = r.id; select(); };
        base.addEventListener('click', pick); base.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } });
        g.appendChild(base);
        g.appendChild(ui.p.smoke[r.id] = $('rect', Object.assign({ class: 'sm-smoke' }, a)));
        g.appendChild(ui.p.hot[r.id] = $('rect', Object.assign({ class: 'sm-hot' }, a)));
      }
      // openings between rooms, doors, windows
      const gap = (o, w, cls) => { const t = 34; return o.along === 'x' ? $('rect', { x: X(o.x - w / 2), y: Y(o.y) - t / 2, width: w * K, height: t, class: cls }) : $('rect', { x: X(o.x) - t / 2, y: Y(o.y + w / 2), width: t, height: w * K, class: cls }); };
      for (const o of (plan.openings || []).filter(o => o.storey === k)) g.appendChild(gap(o, o.width, 'sm-gap'));
      for (const d of plan.doors.filter(d => d.storey === k)) { g.appendChild(gap(d, d.width, 'sm-gap')); g.appendChild(ui.p.door[d.id] = gap(d, d.width, 'sm-leaf')); }
      for (const w of plan.windows.filter(w => w.storey === k)) {
        const x = w.x, y = w.y, h = w.width / 2;
        g.appendChild(ui.p.win[w.id] = w.along === 'x' ? $('line', { x1: X(x - h), y1: Y(y), x2: X(x + h), y2: Y(y), class: 'sm-win' }) : $('line', { x1: X(x), y1: Y(y - h), x2: X(x), y2: Y(y + h), class: 'sm-win' }));
      }
      for (const s2 of plan.stairs.filter(x => x.from === k || x.to === k)) {
        const n = 12, gs = $('g', { class: 'sm-stair' + (s2.to === k ? ' above' : '') });
        gs.appendChild($('rect', { x: X(s2.x), y: Y(s2.y + s2.dy), width: s2.dx * K, height: s2.dy * K }));
        for (let i = 1; i < n; i++) gs.appendChild(s2.along === 'x' ? $('line', { x1: X(s2.x + s2.dx * i / n), y1: Y(s2.y), x2: X(s2.x + s2.dx * i / n), y2: Y(s2.y + s2.dy) }) : $('line', { x1: X(s2.x), y1: Y(s2.y + s2.dy * i / n), x2: X(s2.x + s2.dx), y2: Y(s2.y + s2.dy * i / n) }));
        const up = s2.from === k ? 'UP' : 'DN';
        gs.appendChild($('text', { x: X(s2.x + s2.dx / 2), y: Y(s2.y + s2.dy / 2) + 14, class: 'sm-stair-t', text: up }));
        g.appendChild(gs);
      }
      for (const r of rooms) {
        const t = $('text', { x: X(r.x + r.dx / 2), y: Y(r.y + r.dy / 2) - 8, class: 'sm-lbl' }, [$('tspan', { x: X(r.x + r.dx / 2), text: r.name })]);
        const sub = $('text', { x: X(r.x + r.dx / 2), y: Y(r.y + r.dy / 2) + 36, class: 'sm-sub', text: '' }); ui.p.lbl[r.id] = sub; ui.p.name[r.id] = t; g.appendChild(t); g.appendChild(sub);
      }
      for (const a of plan.alarms.filter(a => a.storey === k)) g.appendChild(ui.p.alarm[a.id] = $('g', { class: 'sm-alarm', transform: 'translate(' + X(a.x) + ' ' + Y(a.y) + ')' }, [$('circle', { r: 34, class: 'ring' }), $('circle', { r: 13 }), $('title', { text: 'Smoke alarm ' + (a.mark || '') })]));
      // section line A-A, drafting style: long dash, dot, arrows showing the viewing direction
      const cg = $('g', { class: 'sm-cutline' }, [$('line', { x1: 20, x2: W - 20 }), $('text', { x: 24, text: 'A' }), $('text', { x: W - 24, 'text-anchor': 'end', text: 'A' }),
        $('path', { d: 'M40 0 v-70 m-16 22 l16 -22 l16 22' }), $('path', { d: 'M' + (W - 40) + ' 0 v-70 m-16 22 l16 -22 l16 22' })]);
      cg.Y = Y; ui.p.cut.push(cg); g.appendChild(cg);
      const fl = $('g', { class: 'sm-fire', display: 'none' }, [$('path', { d: 'M0 -62 C 34 -22 46 -4 46 22 A46 46 0 0 1 -46 22 C -46 -2 -22 -12 -24 -40 C -8 -32 -4 -44 0 -62 Z' }), $('path', { class: 'in', d: 'M0 -14 C 16 6 22 14 22 28 A22 22 0 0 1 -22 28 C -22 14 -8 8 0 -14 Z' })]);
      fl.k = k; fl.X = X; fl.Y = Y; ui.p.fire.push(fl); g.appendChild(fl);
      const pg = $('g', {}); pg.k = k; pg.X = X; pg.Y = Y; ui.p.people.push(pg); g.appendChild(pg);
      ui.plans.appendChild($('figure', { class: 'sm-fig' }, [g, $('figcaption', { text: s.name })]));
    });
  }

  // ---------- section ----------
  function buildSection() {
    const plan = st.plan, b = bounds(), pad = 0.8;
    const z0 = plan.storeys[0].elev, top = plan.storeys[plan.storeys.length - 1], z1 = top.elev + top.height;
    const X = x => (x - b.x0 + pad) * K, Z = z => (z1 - z + pad) * K;
    const W = (b.x1 - b.x0 + 2 * pad) * K, H = (z1 - z0 + 2 * pad) * K;
    const g = $('svg', { viewBox: '0 0 ' + W + ' ' + H, class: 'sm-sec', role: 'img', 'aria-label': 'Section A–A through the house' });
    ui.s = { up: {}, lo: {}, txt: {}, X, Z, people: null, rooms: [] };
    g.appendChild($('rect', { x: 0, y: Z(0), width: W, height: H - Z(0), class: 'sm-ground' }));
    g.appendChild($('line', { x1: 0, x2: W, y1: Z(0), y2: Z(0), class: 'sm-grade' }));
    const cutRooms = plan.rooms.filter(r => r.y <= st.cut && st.cut <= r.y + r.dy);
    ui.s.rooms = cutRooms;
    plan.storeys.forEach((s, k) => {
      const rs = cutRooms.filter(r => r.storey === k); if (!rs.length) return;
      const x0 = Math.min.apply(null, plan.rooms.filter(r => r.storey === k).map(r => r.x)) - 0.2, x1 = Math.max.apply(null, plan.rooms.filter(r => r.storey === k).map(r => r.x + r.dx)) + 0.2;
      g.appendChild($('rect', { x: X(x0), y: Z(s.elev + s.height), width: (x1 - x0) * K, height: (s.height + 0.12) * K, class: 'sm-wall' }));
    });
    for (const r of cutRooms) {
      const s = plan.storeys[r.storey], clear = s.height - 0.25;
      g.appendChild($('rect', { x: X(r.x), y: Z(s.elev + clear), width: r.dx * K, height: clear * K, class: 'sm-room flat' }));
      g.appendChild(ui.s.lo[r.id] = $('rect', { x: X(r.x), width: r.dx * K, class: 'sm-smoke' }));
      g.appendChild(ui.s.up[r.id] = $('rect', { x: X(r.x), width: r.dx * K, class: 'sm-smoke' }));
      const t = $('text', { x: X(r.x + r.dx / 2), y: Z(s.elev) - 16, class: 'sm-lbl small' }, [$('tspan', { text: r.name })]);
      g.appendChild(t);
      g.appendChild(ui.s.txt[r.id] = $('text', { x: X(r.x + r.dx / 2), class: 'sm-sub on' }));
    }
    for (const s2 of plan.stairs) {
      if (!(s2.y <= st.cut && st.cut <= s2.y + s2.dy) || s2.along !== 'x') continue;
      const lo = s2.up > 0 ? s2.x : s2.x + s2.dx, hi = s2.up > 0 ? s2.x + s2.dx : s2.x, a = plan.storeys[s2.from].elev, c = plan.storeys[s2.to].elev, n = 13;
      let d = 'M' + X(lo) + ' ' + Z(a);
      for (let i = 1; i <= n; i++) d += ' V' + Z(a + (c - a) * i / n) + ' H' + X(lo + (hi - lo) * i / n);
      g.appendChild($('path', { d, class: 'sm-stairsec' }));
    }
    // a 2 m mark: the height at which smoke counts as "on you"
    for (const k of new Set(cutRooms.map(r => r.storey))) {
      const s = plan.storeys[k], rs = cutRooms.filter(r => r.storey === k), x = Math.max.apply(null, rs.map(r => r.x + r.dx));
      g.appendChild($('line', { x1: X(x) + 8, x2: X(x) + 50, y1: Z(s.elev + 2), y2: Z(s.elev + 2), class: 'sm-mark' }));
      g.appendChild($('text', { x: X(x) + 56, y: Z(s.elev + 2) + 10, class: 'sm-marktxt', text: '2 m' }));
    }
    ui.s.people = $('g', {}); g.appendChild(ui.s.people);
    ui.section.textContent = ''; ui.section.appendChild(g);
    if (!cutRooms.length) ui.section.appendChild($('p', { class: 'note', text: 'The cut does not cross a room here.' }));
  }

  // ---------- drawing one moment ----------
  let last = 0;
  function tick(now) {
    if (!st.playing) return;
    if (last && now) st.t = Math.min(+ui.slider.max, st.t + (now - last) / 1000 * st.speed);
    last = now || 0;
    if (st.t >= +ui.slider.max) st.playing = false;
    draw();
    if (st.playing) requestAnimationFrame(tick);
  }
  function personState(p, t) {
    const i = Math.max(0, Math.min(p.track.length - 1, Math.round(t))), a = p.track[i];
    const dose = Math.max(a[3], a[4]);
    const out = p.out != null && t >= p.out, over = p.overcome != null && t >= p.overcome;
    return { x: a[0], y: a[1], z: a[2], dose, out, over, cls: over ? 'bad' : dose >= S.ASSUME.dose_limit ? 'warn' : 'ok' };
  }
  function draw() {
    const run = st.run, plan = st.plan; if (!run) return;
    const t = st.t, P = ui.p;
    ui.slider.value = t; ui.clock.textContent = clock(t); ui.play.textContent = st.playing ? 'Pause' : (t >= +ui.slider.max ? 'Play again' : 'Play');
    const fireRoom = plan.rooms.find(r => r.id === run.room);
    for (const r of plan.rooms) {
      const s = S.at(run, r.id, t); if (!s) continue;
      const x = S.exposure(s), H = plan.storeys[r.storey].height;
      P.smoke[r.id].style.opacity = dark(x.soot);
      P.hot[r.id].style.opacity = x.T >= 60 ? Math.min(0.55, 0.2 + (x.T - 60) / 400) : 0;
      const deep = H - s.h;
      P.lbl[r.id].textContent = deep < 0.08 || s.su < 3 ? '' : x.inSmoke ? (x.view < 1 ? 'cannot see' : 'see ' + x.view.toFixed(0) + ' m') + (x.T >= 60 ? ', ' + Math.round(x.T) + ' °C' : '') : 'smoke overhead';
      const on = x.inSmoke && dark(x.soot) > 0.45 ? ' on' : '';
      P.lbl[r.id].setAttribute('class', 'sm-sub' + on); P.name[r.id].setAttribute('class', 'sm-lbl' + on);
      if (ui.s.up[r.id]) {
        const el = plan.storeys[r.storey].elev, clear = H - 0.25, h = Math.max(0, Math.min(clear, s.h - S.ASSUME.rise_floor_m + 0.05));
        ui.s.up[r.id].setAttribute('y', ui.s.Z(el + clear)); ui.s.up[r.id].setAttribute('height', (clear - h) * K); ui.s.up[r.id].style.opacity = dark(s.su);
        ui.s.lo[r.id].setAttribute('y', ui.s.Z(el + h)); ui.s.lo[r.id].setAttribute('height', h * K); ui.s.lo[r.id].style.opacity = dark(s.sl);
        const tx = ui.s.txt[r.id]; tx.setAttribute('y', ui.s.Z(el + clear) + 34);
        tx.textContent = clear - h > 0.3 && s.su >= 3 ? Math.round(s.tu) + ' °C' : '';
      }
    }
    for (const a of plan.alarms) P.alarm[a.id].setAttribute('class', 'sm-alarm' + (st.sim.alarms[a.id] != null && t >= st.sim.alarms[a.id] ? ' on' : ''));
    for (const w of plan.windows) P.win[w.id].setAttribute('class', 'sm-win' + (run.glass_out[w.id] != null && t >= run.glass_out[w.id] ? ' out' : ''));
    for (const d of plan.doors) P.door[d.id].setAttribute('class', 'sm-leaf' + (run.shut_doors.includes(d.id) ? ' shut' : ''));
    for (const c of P.cut) c.setAttribute('transform', 'translate(0 ' + c.Y(st.cut) + ')');
    const grow = Math.min(1, 0.45 + t / 240);
    for (const f of P.fire) {
      if (fireRoom.storey !== f.k) { f.setAttribute('display', 'none'); continue; }
      f.removeAttribute('display'); f.setAttribute('transform', 'translate(' + f.X(fireRoom.x + fireRoom.dx / 2 - Math.min(0.8, fireRoom.dx / 4)) + ' ' + f.Y(fireRoom.y + fireRoom.dy / 2 - Math.min(0.6, fireRoom.dy / 4)) + ') scale(' + grow.toFixed(2) + ')');
    }
    const stor = z => { let k = 0; plan.storeys.forEach((s, i) => { if (z >= s.elev - 0.05) k = i; }); return k; };
    for (const pg of P.people) pg.textContent = '';
    ui.s.people.textContent = '';
    st.sim.people.forEach((p, i) => {
      const q = personState(p, t), k = stor(q.z + 0.01);
      const pg = P.people.find(g => g.k === k);
      if (pg) pg.appendChild($('g', { class: 'sm-p ' + q.cls + (q.out ? ' out' : ''), transform: 'translate(' + pg.X(q.x) + ' ' + pg.Y(q.y) + ')' }, [$('circle', { r: 26 }), $('text', { y: 11, text: i + 1 }), $('title', { text: 'Person ' + (i + 1) + (q.out ? ': outside' : q.over ? ': overcome' : '') })]));
      // in the section: a standing figure 1.7 m tall, lying down once overcome
      const near = q.out || (Math.abs(q.y - st.cut) < 2.2 && (ui.s.rooms.some(r => r.storey === k && q.x >= r.x - 0.3 && q.x <= r.x + r.dx + 0.3)));
      if (near) {
        const X = ui.s.X(q.x), Z = ui.s.Z(q.z);
        ui.s.people.appendChild($('g', { class: 'sm-fig-p ' + q.cls, transform: 'translate(' + X + ' ' + Z + ')' + (q.over ? ' rotate(-90)' : '') }, [
          $('path', { d: 'M0 -138 V-62 M0 -62 L-20 0 M0 -62 L20 0 M-24 -104 H24' }), $('circle', { cy: -154, r: 16 }), $('text', { y: -182, text: i + 1 })]));
      }
    });
    events();
    if (st.three) st.three.update(run, st.sim, t, personState);
  }

  // ---------- words ----------
  function headline() {
    const s = st.sim.summary, r = st.plan.rooms.find(x => x.id === st.run.room);
    const harmed = Math.max(s.over_limit, s.overcome + s.not_out);
    let end;
    if (!s.people) end = 'Nobody is in the house in this case.';
    else if (s.result === 'out') end = 'All ' + s.people + ' people are outside by ' + clock(s.last_out) + ', none over the dose limit.';
    else end = (s.overcome ? s.overcome + ' of ' + s.people + ' are overcome by heat or gas before they get out' : s.not_out ? s.not_out + ' of ' + s.people + ' are still inside when the simulation ends' : harmed + ' of ' + s.people + ' get out but take more heat or gas than the limit') + '.';
    ui.head.className = 'sm-head ' + (s.result === 'out' ? 'good' : s.result === 'harm' ? 'bad' : '');
    ui.head.innerHTML = '<b>Fire in the ' + esc(r.name.toLowerCase()) + ', ' + (st.when === 'night' ? 'everyone asleep' : 'everyone awake') + ', bedroom doors ' + st.doors + '.</b> ' +
      (s.first_alarm == null ? 'No smoke alarm sounds. ' : 'The first smoke alarm sounds at ' + clock(s.first_alarm) + '. ') + end +
      // a house that meets the code can still lose everyone here: say which assumption does it, beside the result
      (st.when === 'night' && s.people && s.result !== 'out' ? ' <span class="note">Why this can happen in a house that meets the code: the code asks for smoke alarms and a way out, not for a time to get out. Here a sleeping person outside the room on fire is assumed to wait 5 minutes after the alarm before moving, a cautious figure from New Zealand\'s fire design method. Switch to "Awake" to see the same fire with a 1 minute wait.</span>' : '') +
      (st.run.complete ? '' : ' <span class="note">The smoke simulation stopped at ' + clock(st.run.reached) + ' and shows nothing after that.</span>') +
      (st.run.oxygen_limit != null && st.run.oxygen_limit < 0.1 ? ' <span class="note">In this fire the flames were allowed to burn down to ' + Math.round(st.run.oxygen_limit * 100) + '% oxygen instead of 10%.</span>' : '');
  }
  function events() {
    const run = st.run, plan = st.plan, sim = st.sim, list = [];
    const name = id => { const r = plan.rooms.find(x => x.id === id); return r ? r.name.toLowerCase() : ''; };
    list.push([0, 'A fire starts in the ' + name(run.room) + '.']);
    const al = Object.entries(sim.alarms).filter(e => e[1] != null).sort((a, b) => a[1] - b[1]);
    if (al.length) list.push([al[0][1], 'The smoke alarm in the ' + name(plan.alarms.find(a => a.id === al[0][0]).room) + ' sounds' + (plan.alarms.every(a => a.interconnected) ? ', and with it every alarm in the house (they are wired together).' : '.')]);
    for (const r of plan.rooms) {
      const d = run.rooms[r.id]; if (!d) continue;
      const i = d.h.findIndex((h, j) => h - S.ASSUME.rise_floor_m < S.ASSUME.head_m && S.view(d.su[j]) < 10);
      if (i >= 0 && (r.id === run.room || r.use === 'CIRCULATION' || r.people)) list.push([run.time[i], 'Smoke is down to head height in the ' + r.name.toLowerCase() + '; you can see less than 10 m.']);
    }
    for (const [id, t] of Object.entries(run.glass_out)) if (t != null) { const w = plan.windows.find(x => x.id === id); list.push([t, 'A window in the ' + name(w.room) + ' breaks from the heat.']); }
    sim.people.forEach((p, i) => {
      if (p.starts != null) list.push([p.starts, 'Person ' + (i + 1) + ' (' + p.room_name.toLowerCase() + ') starts to move.']);
      if (p.out != null) list.push([p.out, 'Person ' + (i + 1) + ' is outside.']);
      if (p.overcome != null) list.push([p.overcome, 'Person ' + (i + 1) + ' is overcome.', 'bad']);
    });
    list.sort((a, b) => a[0] - b[0]);
    const key = list.length + ':' + run.id + st.when;
    if (ui.events.dataset.key !== key) {
      ui.events.dataset.key = key; ui.events.textContent = '';
      for (const e of list) { const li = $('li', { class: e[2] || '' }, [$('button', { type: 'button', class: 'sm-jump', text: clock(e[0]) }), $('span', { text: ' ' + e[1] })]); li.t = e[0]; li.firstChild.addEventListener('click', () => { st.t = e[0]; st.playing = false; draw(); }); ui.events.appendChild(li); }
    }
    for (const li of ui.events.children) li.classList.toggle('past', li.t <= st.t);
  }
  function people() {
    const sim = st.sim, L = S.ASSUME.dose_limit;
    if (!sim.people.length) { ui.people.textContent = 'Nobody is in the house in this case.'; return; }
    const bar = v => '<span class="sm-dose"><i style="width:' + Math.min(100, v / 1.2 * 100).toFixed(0) + '%" class="' + (v >= 1 ? 'bad' : v >= L ? 'warn' : 'ok') + '"></i><b style="left:' + (L / 1.2 * 100) + '%"></b></span> ' + v.toFixed(2);
    ui.people.innerHTML = '<div class="table-wrap"><table><thead><tr><th>Person</th><th>Starts in</th><th>Alerted</th><th>Starts to move</th><th>Outside</th><th>Gas dose</th><th>Heat dose</th><th>Worst view</th></tr></thead><tbody>' +
      sim.people.map((p, i) => '<tr><td>' + (i + 1) + '</td><td>' + esc(p.room_name) + '</td><td>' + (p.alerted == null ? 'never' : clock(p.alerted) + ' by ' + (p.alerted_by === 'alarm' ? 'the alarm' : 'seeing smoke')) + '</td><td>' + clock(p.starts) + '</td><td>' +
        (p.out != null ? clock(p.out) : p.overcome != null ? '<b class="bad-t">overcome at ' + clock(p.overcome) + '</b>' : '<b class="bad-t">still inside</b>') + '</td><td>' + bar(p.gas) + '</td><td>' + bar(p.heat) + '</td><td>' + (p.worst_view >= 30 ? 'clear' : p.worst_view < 1 ? 'under 1 m' : p.worst_view.toFixed(0) + ' m') + '</td></tr>').join('') +
      '</tbody></table></div><p class="note">A dose of 1 is where an average person can no longer move; ' + L + ' is the limit used in design, to protect the most sensitive. The mark on each bar is ' + L + '.</p>';
  }

  // ---------- every fire, weighed ----------
  const CASES = [['night', 'open', 'Asleep, doors open'], ['night', 'shut', 'Asleep, doors shut'], ['day', 'open', 'Awake, doors open'], ['day', 'shut', 'Awake, doors shut']];
  function cell(s, run) {
    if (!s) return ['', 'none', 'no result'];
    if (!s.people) return ['nobody home', 'none', ''];
    const tail = run && !run.complete ? ' *' : '';
    if (s.result === 'out') return ['all out ' + clock(s.last_out) + tail, 'good', ''];
    const n = Math.max(s.over_limit, s.overcome + s.not_out);
    return [(s.overcome ? s.overcome + ' overcome' : s.not_out ? s.not_out + ' still inside' : n + ' over the limit') + tail, 'bad', ''];
  }
  function buildMatrix() {
    const plan = st.plan, sum = st.summary.runs, by = st.starts.by_use, m = document.getElementById('smoke-matrix'); if (!m) return;
    const nUse = {}; for (const r of plan.rooms) nUse[r.use] = (nUse[r.use] || 0) + 1;
    const runOf = {}; for (const r of st.index.runs) runOf[r.id] = r;
    let h = '<div class="table-wrap"><table class="sm-mx"><thead><tr><th>Fire starts in</th><th>Of 100 home fires in Canada, start in this kind of room</th>' + CASES.map(c => '<th>' + c[2] + '</th>').join('') + '</tr></thead><tbody>';
    plan.storeys.forEach((s, k) => {
      h += '<tr class="grp"><th colspan="6">' + esc(s.name) + '</th></tr>';
      for (const r of plan.rooms.filter(x => x.storey === k)) {
        const f = by[r.use];
        h += '<tr><th>' + esc(r.name) + '</th><td>' + (f ? '<span class="sm-share"><i style="width:' + f.fires_pct * 4 + 'px"></i></span> ' + f.fires_pct + (nUse[r.use] > 1 ? ' <span class="note">(shared by ' + nUse[r.use] + ' such rooms here)</span>' : '') : '<span class="note">no figure</span>') + '</td>';
        for (const c of CASES) { const id = r.id + '-' + c[1], x = cell((sum[id] || {})[c[0]], runOf[id]); h += '<td><button type="button" class="sm-cell ' + x[1] + '" data-room="' + r.id + '" data-doors="' + c[1] + '" data-when="' + c[0] + '">' + x[0] + '</button></td>'; }
        h += '</tr>';
      }
    });
    h += '</tbody></table></div>';
    // weighted: of the fires we have a frequency for, the share that ends with someone harmed
    const w = CASES.map(c => { let all = 0, bad = 0; for (const r of plan.rooms) { const f = by[r.use]; if (!f) continue; const s = (sum[r.id + '-' + c[1]] || {})[c[0]]; if (!s) continue; const part = f.fires_pct / nUse[r.use]; all += part; if (s.result === 'harm') bad += part; } return { all, bad }; });
    const uses = [...new Set(plan.rooms.filter(r => by[r.use]).map(r => by[r.use].label.toLowerCase()))];
    h += '<p><b>Weighed by where fires start.</b> ' + Math.round(w[0].all) + ' of every 100 home fires in Canada start in a ' + uses.join(', ').replace(/, ([^,]*)$/, ' or $1') + '. In this house, of those fires, someone is harmed in:</p><ul class="sm-weigh">' +
      CASES.map((c, i) => '<li><span class="sm-wbar"><i style="width:' + (w[i].all ? w[i].bad / w[i].all * 100 : 0).toFixed(0) + '%"></i></span> <b>' + (w[i].all ? Math.round(w[i].bad / w[i].all * 100) : 0) + ' in 100</b> ' + c[2].toLowerCase() + '</li>').join('') + '</ul>' +
      '<p>Asleep, a person who is not in the room on fire waits ' + S.ASSUME.wait_s.night.elsewhere / 60 + ' minutes after the alarm before moving; awake, ' + S.ASSUME.wait_s.day.elsewhere / 60 + ' minute. That wait is the design figure from New Zealand\'s verification method, and it decides most of the difference between the night and day columns.</p>' +
      '<p class="note">How often a fire starts in each kind of room comes from the statistics (<a href="' + esc(st.starts.source.url) + '">' + esc(st.starts.source.title) + '</a>). What happens next comes from the simulation. The same source counts 12 of 100 home fire deaths from kitchen fires, 20 from bedroom fires and 33 from living room fires. Halls, bathrooms, dining rooms, storage and mechanical rooms have no figure in that source, so their fires are shown above but left out of the weighing.' +
      (st.index.runs.some(r => !r.complete) ? ' * The smoke simulation of this fire stopped early; the result covers only the time it reached.' : '') + '</p>';
    m.innerHTML = h;
    m.addEventListener('click', e => { const b = e.target.closest('.sm-cell'); if (!b) return; st.room = b.dataset.room; st.doors = b.dataset.doors; st.when = b.dataset.when; select(); host.scrollIntoView({ behavior: 'smooth' }); });
  }
  function matrixMark() {
    for (const b of document.querySelectorAll('.sm-cell')) b.classList.toggle('cur', b.dataset.room === st.room && b.dataset.doors === st.doors && b.dataset.when === st.when);
  }

  // ---------- what the model said, what was assumed ----------
  function buildInputs() {
    const plan = st.plan, m = document.getElementById('smoke-inputs'); if (!m) return;
    const people = plan.rooms.filter(r => r.people).map(r => r.name + ' ' + r.people).join(', ');
    const rows = [
      ['Rooms, their size and storey', plan.rooms.length + ' rooms on ' + plan.storeys.length + ' storeys', 'IfcSpace'],
      ['What each room is used for', [...new Set(plan.rooms.map(r => r.use.toLowerCase()))].join(', '), 'OB_Room_Use'],
      ['Where people sleep, and how many', people, 'OB_Room_Sleeping, OB_Room_OccupantLoad'],
      ['Doors and the rooms they join', plan.doors.length + ' doors', 'From Room, To Room'],
      ['Clear width of each door', Math.min.apply(null, plan.doors.map(d => d.clear * 1000)) + ' to ' + Math.max.apply(null, plan.doors.map(d => d.clear * 1000)) + ' mm', 'OB_Door_WidthClear'],
      ['Doors normally left open', plan.doors.filter(d => d.normally_open).length + ' of ' + plan.doors.length, 'OB_Door_SelfClosing'],
      ['Rooms open to each other with no door', (plan.openings || []).length + ' (found from the walls)', 'geometry'],
      ['Windows and their sill heights', plan.windows.length + ' windows', 'IfcWindow'],
      ['Stairs and which way they climb', plan.stairs.map(s => s.name).join(', '), 'IfcStair'],
      ['Smoke alarms and whether they are wired together', plan.alarms.length + ' alarms, ' + (plan.alarms.every(a => a.interconnected) ? 'all wired together' : 'not all wired together'), 'IfcSensor'],
      ['Sprinklers', plan.sprinklered ? 'yes' : 'none', 'OB_Code_Sprinklered']
    ];
    m.innerHTML = '<div class="table-wrap"><table><thead><tr><th>Read from the model</th><th>Value in this house</th><th>Where it is in the model</th></tr></thead><tbody>' +
      rows.map(r => '<tr><td>' + esc(r[0]) + '</td><td>' + esc(r[1]) + '</td><td><code>' + esc(r[2]) + '</code></td></tr>').join('') + '</tbody></table></div>' +
      (plan.assumed.length ? '<p><b>Missing from the model, filled with a default:</b></p><ul>' + plan.assumed.map(a => '<li>' + esc(a) + '</li>').join('') + '</ul>' : '<p class="note">Nothing the reader looks for was missing from this model.</p>');
  }
  // ---------- measured against predicted ----------
  (function () {
    const m = document.getElementById('smoke-valid'); if (!m) return;
    get(m.dataset.src).then(v => {
      const W = 340, H = 190, L = 38, B = 26, T = 8, R = 8;
      const charts = v.temperatures.map(c => {
        const top = Math.max(60, Math.ceil(Math.max.apply(null, c.measured.concat(c.cfast).map(p => p[1])) / 20) * 20);
        const X = t => L + t / v.seconds * (W - L - R), Y = y => T + (1 - (y - 20) / (top - 20)) * (H - T - B);
        const line = pts => pts.map((p, i) => (i ? 'L' : 'M') + X(p[0]).toFixed(1) + ' ' + Y(Math.max(20, p[1])).toFixed(1)).join(' ');
        let g = '';
        for (let y = 20; y <= top; y += (top - 20) / 4) g += '<line class="grid" x1="' + L + '" x2="' + (W - R) + '" y1="' + Y(y) + '" y2="' + Y(y) + '"/><text x="' + (L - 5) + '" y="' + (Y(y) + 4) + '" text-anchor="end">' + Math.round(y) + '</text>';
        for (let t = 0; t <= v.seconds; t += 60) g += '<text x="' + X(t) + '" y="' + (H - 8) + '" text-anchor="' + (t >= v.seconds ? 'end' : 'middle') + '">' + clock(t) + '</text>';
        return '<figure><figcaption>' + esc(c.room) + ': CFAST ' + (c.difference_pct > 0 ? c.difference_pct + '% higher' : -c.difference_pct + '% lower') + '</figcaption><svg class="sm-chart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Ceiling temperature in the ' + esc(c.room.toLowerCase()) + ', measured and predicted">' + g +
          '<line class="ax" x1="' + L + '" x2="' + (W - R) + '" y1="' + Y(20) + '" y2="' + Y(20) + '"/><path class="meas" d="' + line(c.measured) + '"/><path class="pred" d="' + line(c.cfast) + '"/></svg></figure>';
      }).join('');
      const AW = 720, AL = 110, rowH = 30, AX = t => AL + t / 200 * (AW - AL - 16);
      let a = '';
      for (let t = 0; t <= 200; t += 20) a += '<line class="grid" x1="' + AX(t) + '" x2="' + AX(t) + '" y1="6" y2="' + (v.alarms.length * rowH + 6) + '"/><text x="' + AX(t) + '" y="' + (v.alarms.length * rowH + 22) + '" text-anchor="middle">' + clock(t) + '</text>';
      v.alarms.forEach((r, i) => {
        const y = 6 + rowH * i + rowH / 2;
        a += '<text x="' + (AL - 8) + '" y="' + (y + 4) + '" text-anchor="end">' + esc(r.room) + '</text>' + r.measured_s.map(t => '<circle cx="' + AX(t) + '" cy="' + y + '" r="5" fill="var(--ink)"/>').join('') +
          (r.cfast_s != null ? '<path d="M' + AX(r.cfast_s) + ' ' + (y - 9) + ' l8 9 l-8 9 l-8 -9 Z" fill="none" stroke="var(--bad)" stroke-width="2.5"/>' : '');
      });
      const early = v.alarms.filter(r => r.cfast_s != null && r.cfast_s < Math.min.apply(null, r.measured_s)).length;
      const far = v.temperatures.filter(c => !/fire/.test(c.room)), lo = Math.min.apply(null, far.map(c => -c.difference_pct)), hi = Math.max.apply(null, far.map(c => -c.difference_pct)), fr = v.temperatures.find(c => /fire/.test(c.room));
      m.innerHTML = '<p>One real test, run here with the same CFAST build: ' + esc(v.test) + '. Black is what the instruments measured; red dashes are what CFAST predicts.</p>' +
        '<h3>Air temperature at the ceiling, °C, first ' + v.seconds / 60 + ' minutes</h3><div class="sm-charts">' + charts + '</div>' +
        '<h3>When the smoke alarms sounded</h3><svg class="sm-chart" viewBox="0 0 ' + AW + ' ' + (v.alarms.length * rowH + 30) + '" role="img" aria-label="Alarm times, measured and predicted">' + a + '</svg>' +
        '<p class="note">Dots: the real alarms in that room (several makes side by side). Diamond: CFAST\'s alarm.</p>' +
        '<p><b>What this one test shows.</b> In the room on fire CFAST is within ' + Math.abs(fr.difference_pct) + '% of the measured temperature rise. In the other rooms it predicts ' + lo + ' to ' + hi + '% less heat than was measured. Its smoke alarm sounds before every real alarm in ' + early + ' of ' + v.alarms.length + ' rooms, which is why the house simulations above use a slower alarm rule than CFAST\'s own. One test is not a validation: NIST\'s validation guide for CFAST (Technical Note 1889v3) sets it against many more.</p>' +
        '<p class="note">Sources: ' + v.sources.map(x => x.url ? '<a href="' + esc(x.url) + '">' + esc(x.title) + '</a>' : esc(x.title)).join('; ') + '. The escape model (walking speeds, waiting times, doses) has not been compared with measurements here.</p>';
    }).catch(() => { m.textContent = 'The comparison could not be loaded.'; });
  })();
})();
