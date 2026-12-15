/* 3D view for the smoke and escape page: the IFC model drawn faint, with the smoke layer of every room as a
   grey block that thickens and deepens, the fire, the alarms and the people.
   OBCSmoke3D.mount(host, plan, { ifc, lib, wasm }) -> Promise<{ update(run, sim, t, personState), dispose() }>
   The 3D library (three.js and web-ifc, in assets/vendor) is loaded only when the view scrolls near the screen. */
(function (root) {
  'use strict';
  let lib = null;
  const script = src => lib || (lib = new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => no(new Error('Could not load the 3D viewer.')); document.head.appendChild(s); }));
  const near = el => new Promise(ok => {
    if (!('IntersectionObserver' in root)) return ok();
    const io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { io.disconnect(); ok(); } }, { rootMargin: '600px' });
    io.observe(el);
  });

  async function mount(host, plan, opts) {
    host.textContent = '';
    const note = document.createElement('p'); note.className = 'note'; note.textContent = 'Loading the 3D model…'; host.appendChild(note);
    await near(host);
    try { await script(opts.lib); } catch (e) { note.textContent = e.message; return null; }
    const { THREE, OrbitControls, IfcAPI } = root.IfcView, S = root.OBCSmoke;
    const scene = new THREE.Scene(), model = new THREE.Group(); scene.add(model);
    // plan coordinates (x east, y north, z up, metres) -> three.js (x, y up, z towards the viewer)
    const V = (x, y, z) => new THREE.Vector3(x, z, -y);
    const dark = matchMedia('(prefers-color-scheme: dark)').matches;

    // the building itself, straight from the IFC file
    try {
      const api = new IfcAPI(); api.SetWasmPath(opts.wasm, true); await api.Init(undefined, true);
      const bytes = new Uint8Array(await (await fetch(opts.ifc)).arrayBuffer()), mid = api.OpenModel(bytes);
      const ghost = new THREE.MeshLambertMaterial({ color: dark ? 0x9aa6a2 : 0x8b948f, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide });
      const edge = new THREE.LineBasicMaterial({ color: dark ? 0xb8c4bf : 0x4a5551, transparent: true, opacity: 0.35 });
      api.StreamAllMeshes(mid, fm => {
        const gs = fm.geometries;
        for (let i = 0; i < gs.size(); i++) {
          const pg = gs.get(i), g = api.GetGeometry(mid, pg.geometryExpressID);
          const v = api.GetVertexArray(g.GetVertexData(), g.GetVertexDataSize()), ix = api.GetIndexArray(g.GetIndexData(), g.GetIndexDataSize());
          const pos = new Float32Array(v.length / 2), nor = new Float32Array(v.length / 2);
          for (let k = 0, j = 0; k < v.length; k += 6, j += 3) { pos[j] = v[k]; pos[j + 1] = v[k + 1]; pos[j + 2] = v[k + 2]; nor[j] = v[k + 3]; nor[j + 1] = v[k + 4]; nor[j + 2] = v[k + 5]; }
          const geo = new THREE.BufferGeometry();
          geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); geo.setIndex(new THREE.BufferAttribute(ix, 1));
          const m = new THREE.Mesh(geo, ghost); m.matrixAutoUpdate = false; m.matrix.fromArray(pg.flatTransformation); model.add(m);
          const l = new THREE.LineSegments(new THREE.EdgesGeometry(geo, 30), edge); l.matrixAutoUpdate = false; l.matrix.fromArray(pg.flatTransformation); model.add(l);
          g.delete();
        }
      });
      api.CloseModel(mid);
    } catch (e) { /* without the model the rooms below still show */ }

    // one smoke block per room and layer
    const rooms = {};
    const block = () => { const m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: dark ? 0x0a0c0b : 0x1c1f1e, transparent: true, opacity: 0, depthWrite: false })); m.renderOrder = 2; scene.add(m); return m; };
    for (const r of plan.rooms) rooms[r.id] = { r, up: block(), lo: block() };
    const alarms = {};
    for (const a of plan.alarms) {
      const s = plan.storeys[a.storey], m = new THREE.Mesh(new THREE.SphereGeometry(0.09, 12, 8), new THREE.MeshBasicMaterial({ color: 0x8b948f }));
      m.position.copy(V(a.x, a.y, s.elev + s.height - 0.3)); scene.add(m); alarms[a.id] = m;
    }
    const fire = new THREE.Mesh(new THREE.ConeGeometry(0.35, 1, 12), new THREE.MeshBasicMaterial({ color: 0xff6a1a, depthTest: false, transparent: true })); fire.renderOrder = 4; scene.add(fire);
    const glow = new THREE.PointLight(0xff7a2a, 0, 12); scene.add(glow);
    const people = [];
    const COL = { ok: 0x2c7a4b, warn: 0xd39a00, bad: 0xc0392b };

    scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8f98, 1.7));
    const sun = new THREE.DirectionalLight(0xffffff, 1.2); sun.position.set(1, 2, 1.5); scene.add(sun);
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    renderer.setPixelRatio(Math.min(2, root.devicePixelRatio || 1)); renderer.setClearColor(0x000000, 0);
    host.textContent = ''; host.appendChild(renderer.domElement);
    const hint = document.createElement('p'); hint.className = 'note'; hint.textContent = 'Drag to turn, scroll or pinch to zoom.'; host.appendChild(hint);
    const cam = new THREE.PerspectiveCamera(38, 1, 0.1, 500), controls = new OrbitControls(cam, renderer.domElement);
    controls.enableDamping = true;
    const xs = plan.rooms.map(r => [r.x, r.x + r.dx]).flat(), ys = plan.rooms.map(r => [r.y, r.y + r.dy]).flat();
    const z0 = plan.storeys[0].elev, top = plan.storeys[plan.storeys.length - 1], z1 = top.elev + top.height;
    const c = V((Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2, (z0 + z1) / 2);
    const rad = Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys), z1 - z0) / 2;
    cam.position.set(c.x + rad * 1.5, c.y + rad * 1.25, c.z + rad * 1.9); controls.target.copy(c);
    let alive = true, dirty = true;
    const size = () => { const w = host.clientWidth || 600, h = Math.max(320, Math.min(560, w * 0.7)); renderer.setSize(w, h); cam.aspect = w / h; cam.updateProjectionMatrix(); dirty = true; };
    size(); root.addEventListener('resize', size);
    controls.addEventListener('change', () => { dirty = true; });
    (function loop() { if (!alive) return; requestAnimationFrame(loop); controls.update(); if (dirty) { renderer.render(scene, cam); dirty = false; } })();

    function update(run, sim, t, personState) {
      for (const id in rooms) {
        const { r, up, lo } = rooms[id], s = S.at(run, id, t); if (!s) continue;
        const st = plan.storeys[r.storey], clear = st.height - 0.25, h = Math.max(0.02, Math.min(clear - 0.02, s.h - S.ASSUME.rise_floor_m + 0.05));
        const op = soot => { const v = S.view(soot); return v >= 30 ? 0 : Math.min(0.62, 0.7 * (1 - Math.pow(v / 30, 0.45))); };
        up.scale.set(r.dx, clear - h, r.dy); up.position.copy(V(r.x + r.dx / 2, r.y + r.dy / 2, st.elev + (clear + h) / 2)); up.material.opacity = op(s.su); up.visible = up.material.opacity > 0.01;
        lo.scale.set(r.dx, h, r.dy); lo.position.copy(V(r.x + r.dx / 2, r.y + r.dy / 2, st.elev + h / 2)); lo.material.opacity = op(s.sl) * 0.8; lo.visible = lo.material.opacity > 0.01;
      }
      for (const id in alarms) alarms[id].material.color.setHex(sim.alarms[id] != null && t >= sim.alarms[id] ? 0xff2a2a : 0x8b948f);
      const fr = plan.rooms.find(r => r.id === run.room), fs = plan.storeys[fr.storey], k = Math.min(1, 0.3 + t / 240);
      fire.scale.set(k * 1.4, k * 1.6, k * 1.4);
      fire.position.copy(V(fr.x + fr.dx / 2 - Math.min(0.8, fr.dx / 4), fr.y + fr.dy / 2 - Math.min(0.6, fr.dy / 4), fs.elev + k * 0.8));
      glow.position.copy(fire.position); glow.intensity = 6 * k;
      sim.people.forEach((p, i) => {
        if (!people[i]) {
          const g = new THREE.Group(), mat = new THREE.MeshBasicMaterial({ color: COL.ok, depthTest: false, transparent: true });
          const body = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 1.3, 12), mat); body.position.y = 0.65;
          const head = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 10), mat); head.position.y = 1.5;
          body.renderOrder = head.renderOrder = 5; g.add(body); g.add(head); g.userData.mat = mat; scene.add(g); people[i] = g;
        }
        const q = personState(p, t), g = people[i];
        g.visible = true; g.position.copy(V(q.x, q.y, q.z)); g.rotation.z = q.over ? Math.PI / 2 : 0; g.userData.mat.color.setHex(COL[q.cls]);
      });
      for (let i = sim.people.length; i < people.length; i++) people[i].visible = false;
      dirty = true;
    }
    return { update, dispose() { alive = false; root.removeEventListener('resize', size); renderer.dispose(); } };
  }
  root.OBCSmoke3D = { mount };
})(window);
