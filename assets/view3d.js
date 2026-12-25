/* 3D view of a checked model, coloured by result.
   OBC3D.show(host, { kind: 'ifc'|'vim', data, parts, results, base, onPick }) -> Promise<{ filter(mode), counts, dispose() }>
   onPick(element ids): called when someone clicks or taps the model, with the checked parts it belongs to (none: an empty list).
   parts: { elementId: [object ids] } from ifc.js (IFC entity numbers) or vim.js (VIM element indices).
   results: report.results. Each object takes the worst status of the checks on the parts it belongs to:
   fail, else unclear (a fact missing from the model, or nothing a computer can check), else pass.
   Libraries are loaded on first use from the URLs in base: { vim, ifc, wasm }. */
(function (root) {
  'use strict';
  const COLORS = { fail: 0xc0392b, unclear: 0xe0a100, pass: 0x2e8b57 };
  const RANK = { pass: 1, unclear: 2, fail: 3 };
  const loaded = {};
  const script = src => loaded[src] || (loaded[src] = new Promise((ok, no) => {
    const s = document.createElement('script'); s.src = src; s.onload = ok;
    s.onerror = () => { delete loaded[src]; no(new Error('Could not load the 3D viewer.')); };
    document.head.appendChild(s);
  }));

  // element id -> worst bucket, then object id -> worst bucket
  function objectStatus(parts, results) {
    // a part fails if any check fails; is unclear if a fact is missing or no check could be made;
    // otherwise it passes every check this checker runs (rules that need a person are listed apart)
    const seen = {};
    for (const r of results) { const x = seen[r.element] || (seen[r.element] = {}); x[r.status] = true; }
    const byEl = {};
    for (const [el, x] of Object.entries(seen)) {
      const b = x.fail ? 'fail' : x['missing-info'] ? 'unclear' : x.pass ? 'pass' : x['not-automated'] ? 'unclear' : null;
      if (b) byEl[el] = b;
    }
    const byObj = new Map();
    for (const [el, ids] of Object.entries(parts || {})) {
      const b = byEl[el]; if (!b) continue;
      for (const id of ids) if (!byObj.has(id) || RANK[b] > RANK[byObj.get(id)]) byObj.set(id, b);
    }
    const counts = { fail: 0, unclear: 0, pass: 0 };
    for (const [el, b] of Object.entries(byEl)) if ((parts || {})[el] && parts[el].length) counts[b]++;
    // the checked parts one object belongs to, the worst result first
    const elsOf = id => Object.keys(byEl).filter(el => ((parts || {})[el] || []).includes(id)).sort((a, b) => RANK[byEl[b]] - RANK[byEl[a]]);
    return { byObj, byEl, counts, elsOf };
  }

  // a click or a tap, not the end of a drag or a pinch: calls back with the place in the view, 0 to 1 from the top left
  function onTap(host, cb) {
    let at = null, fingers = 0;
    const down = e => { fingers++; at = fingers === 1 ? [e.clientX, e.clientY, Date.now()] : null; };
    const up = e => {
      fingers = Math.max(0, fingers - 1);
      if (e.type === 'pointerup' && e.button === 0 && at && Math.hypot(e.clientX - at[0], e.clientY - at[1]) < 8 && Date.now() - at[2] < 600) { const r = host.getBoundingClientRect(); cb((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height); }
      at = null;
    };
    host.addEventListener('pointerdown', down, true);
    for (const t of ['pointerup', 'pointercancel']) root.addEventListener(t, up, true);
    return () => { host.removeEventListener('pointerdown', down, true); for (const t of ['pointerup', 'pointercancel']) root.removeEventListener(t, up, true); };
  }

  async function showIfc(host, opts, st) {
    await script(opts.base.ifc);
    const { THREE, OrbitControls, IfcAPI, IFCSPACE } = root.IfcView;
    const api = new IfcAPI();
    api.SetWasmPath(opts.base.wasm, true);
    await api.Init(undefined, true);
    const bytes = typeof opts.data === 'string' ? new TextEncoder().encode(opts.data) : new Uint8Array(opts.data);
    const mid = api.OpenModel(bytes);
    const scene = new THREE.Scene();
    const group = new THREE.Group(); scene.add(group);
    const mats = {
      base: new THREE.MeshLambertMaterial({ color: 0xb8bcc2, transparent: true, opacity: 0.18, depthWrite: false, side: THREE.DoubleSide }),
      room: new THREE.MeshLambertMaterial({ color: 0xb8bcc2, transparent: true, opacity: 0.0, depthWrite: false, side: THREE.DoubleSide })
    };
    for (const k of Object.keys(COLORS)) {
      mats[k] = new THREE.MeshLambertMaterial({ color: COLORS[k], side: THREE.DoubleSide });
      mats[k + 'Room'] = new THREE.MeshLambertMaterial({ color: COLORS[k], transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide });
    }
    mats.picked = new THREE.MeshLambertMaterial({ color: 0x1f5fd6, side: THREE.DoubleSide });
    const meshes = [];
    const addMesh = (fm, isRoom) => {
      const b = st.byObj.get(fm.expressID) || null;
      if (isRoom && !b) return;
      const gs = fm.geometries;
      for (let i = 0; i < gs.size(); i++) {
        const pg = gs.get(i);
        const g = api.GetGeometry(mid, pg.geometryExpressID);
        const v = api.GetVertexArray(g.GetVertexData(), g.GetVertexDataSize());
        const ix = api.GetIndexArray(g.GetIndexData(), g.GetIndexDataSize());
        const pos = new Float32Array(v.length / 2), nor = new Float32Array(v.length / 2);
        for (let k = 0, j = 0; k < v.length; k += 6, j += 3) { pos[j] = v[k]; pos[j + 1] = v[k + 1]; pos[j + 2] = v[k + 2]; nor[j] = v[k + 3]; nor[j + 1] = v[k + 4]; nor[j + 2] = v[k + 5]; }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
        geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
        geo.setIndex(new THREE.BufferAttribute(ix, 1));
        const m = new THREE.Mesh(geo, mats.base);
        m.matrixAutoUpdate = false; m.matrix.fromArray(pg.flatTransformation);
        m.userData = { b, room: isRoom, id: fm.expressID };
        group.add(m); meshes.push(m);
        g.delete();
      }
    };
    api.StreamAllMeshes(mid, fm => addMesh(fm, false));
    if ([...st.byObj.keys()].length) api.StreamAllMeshesWithTypes(mid, [IFCSPACE], fm => addMesh(fm, true));
    api.CloseModel(mid);

    scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8f98, 1.6));
    const sun = new THREE.DirectionalLight(0xffffff, 1.4); sun.position.set(1, 2, 1.5); scene.add(sun);
    const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    renderer.setPixelRatio(Math.min(2, root.devicePixelRatio || 1));
    renderer.setClearColor(0x000000, 0);
    host.appendChild(renderer.domElement);
    const cam = new THREE.PerspectiveCamera(40, 1, 0.05, 5000);
    const controls = new OrbitControls(cam, renderer.domElement);
    controls.enableDamping = true;
    const box = new THREE.Box3();
    group.updateMatrixWorld(true);
    for (const m of meshes) { m.geometry.computeBoundingBox(); box.union(m.geometry.boundingBox.clone().applyMatrix4(m.matrixWorld)); }
    const c = box.getCenter(new THREE.Vector3()), r = box.getSize(new THREE.Vector3()).length() / 2 || 10;
    cam.position.set(c.x + r * 1.5, c.y + r * 1.2, c.z + r * 1.9); controls.target.copy(c); cam.near = r / 200; cam.far = r * 20; cam.updateProjectionMatrix();
    let raf = 0, alive = true;
    const size = () => { const w = host.clientWidth || 600, h = host.clientHeight || 400; renderer.setSize(w, h, false); renderer.domElement.style.width = '100%'; renderer.domElement.style.height = '100%'; renderer.domElement.style.display = 'block'; renderer.domElement.style.touchAction = 'none'; cam.aspect = w / h; cam.updateProjectionMatrix(); };
    const ro = root.ResizeObserver ? new ResizeObserver(size) : null; if (ro) ro.observe(host); size();
    const loop = () => { if (!alive) return; controls.update(); renderer.render(scene, cam); raf = requestAnimationFrame(loop); };
    loop();
    let mode = 'all', picked = null;
    const isOn = m => m.userData.b && (mode === 'all' || mode === m.userData.b);
    const paint = () => {
      for (const m of meshes) {
        const on = isOn(m);
        m.material = on && m.userData.id === picked ? mats.picked : on ? mats[m.userData.b + (m.userData.room ? 'Room' : '')] : (m.userData.room ? mats.room : mats.base);
        m.renderOrder = on ? 1 : 0;
      }
    };
    const filter = k => { mode = k; picked = null; paint(); };
    filter('all');
    // the nearest coloured part under the finger; a room only when nothing solid is there
    const ray = new THREE.Raycaster();
    const untap = onTap(renderer.domElement, (x, y) => {
      ray.setFromCamera(new THREE.Vector2(x * 2 - 1, 1 - y * 2), cam);
      const hits = ray.intersectObjects(meshes.filter(isOn), false), hit = hits.find(h => !h.object.userData.room) || hits[0];
      picked = hit ? hit.object.userData.id : null; paint();
      if (opts.onPick) opts.onPick(hit ? st.elsOf(picked) : []);
    });
    return { filter, objects: meshes.length, dispose() { alive = false; untap(); cancelAnimationFrame(raf); if (ro) ro.disconnect(); controls.dispose(); renderer.dispose(); renderer.domElement.remove(); } };
  }

  async function showVim(host, opts, st) {
    await script(opts.base.vim);
    const { Core, THREE } = root.VimWeb;
    const viewer = Core.Webgl.createViewer();
    const wrap = document.createElement('div'); wrap.style.cssText = 'position:absolute;inset:0;overflow:hidden';
    host.appendChild(wrap);
    viewer.viewport.reparent(wrap);
    const fit = () => { const c = viewer.viewport.canvas; c.style.width = '100%'; c.style.height = '100%'; c.style.backgroundColor = 'transparent'; viewer.viewport.resizeToParent(); };
    fit(); const ro = root.ResizeObserver ? new ResizeObserver(fit) : null; if (ro) ro.observe(wrap);
    viewer.renderer.background = new THREE.Color(0xf4f5f2);
    const buf = opts.data.slice ? opts.data.slice(0) : opts.data;
    const vim = await viewer.load({ buffer: buf }).getVim();
    await vim.load();
    const col = {}; for (const k of Object.keys(COLORS)) col[k] = new THREE.Color(COLORS[k]);
    const all = vim.getAllElements();
    const tagged = [];
    for (const [i, b] of st.byObj) { const e = vim.getElementFromIndex(i); if (e) tagged.push([e, b]); }
    // everything not coloured is drawn as a faint ghost, so stairs inside the house show through the walls
    const M = viewer.materials;
    viewer.renderer.modelMaterial = new Core.Webgl.MaterialSet(M.modelOpaqueMaterial, M.modelTransparentMaterial, M.ghostMaterial);
    M.ghostOpacity = 0.12;
    const filter = mode => {
      for (const e of all) { e.color = undefined; e.visible = false; }
      for (const [e, b] of tagged) { const on = mode === 'all' || mode === b; e.visible = on; e.color = on ? col[b] : undefined; }
      viewer.renderer.requestRender();
    };
    filter('all');
    await viewer.camera.snap().frame('all');
    fit();
    let picked = null;
    const untap = onTap(wrap, async (x, y) => {
      const hit = await viewer.raycaster.raycastFromScreen(new THREE.Vector2(x, y)), o = hit && hit.object;
      const ids = o && o.element !== undefined ? st.elsOf(o.element) : [];
      if (picked) picked.outline = false;
      picked = ids.length ? o : null; if (picked) picked.outline = true;
      viewer.renderer.requestRender();
      if (opts.onPick) opts.onPick(ids);
    });
    return { filter, objects: all.length, dispose() { untap(); if (ro) ro.disconnect(); viewer.dispose(); wrap.remove(); } };
  }

  async function show(host, opts) {
    const st = objectStatus(opts.parts, opts.results);
    const v = await (opts.kind === 'vim' ? showVim : showIfc)(host, opts, st);
    v.counts = st.counts;
    return v;
  }
  root.OBC3D = { show, objectStatus };
})(typeof self !== 'undefined' ? self : this);
