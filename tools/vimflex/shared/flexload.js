/* Shared by the VIM Flex workflows: read the open model through VimFlex.data.query, find its file name, run the
   Open Building Code reader and engine on it. Needs core.js (OBCFlex), vim.js, engine.js, presence.js, paramquality.js, data.js. */
(function (root) {
  // The model's file name tells the plan and the version (mtl_walkup_V5_2027-06-18.vim). VIM Flex does not always give it
  // as the viewport's name, so look in every place it may be, and keep what was seen for obc_dashboard_plan.
  async function modelName(vp, q) {
    const seen = [];
    const add = (where, v) => { if (typeof v === "string" && v.trim()) seen.push({ where, value: v.trim() }); };
    for (const k of ["fileName", "filename", "file", "path", "url", "uri", "source", "name", "title", "label"]) { add("viewport." + k, vp[k]); if (vp[k] && typeof vp[k] === "object") for (const j of ["name", "fileName", "path", "url", "uri"]) add(`viewport.${k}.${j}`, vp[k][j]); }
    for (const k of ["model", "vim", "document"]) if (vp[k] && typeof vp[k] === "object") for (const j of ["name", "fileName", "path", "url", "uri", "title"]) add(`viewport.${k}.${j}`, vp[k][j]);
    try {
      const t = await q("SELECT * FROM Vims");
      const names = (t.schema && t.schema.fields ? t.schema.fields.map(f => f.name) : []).concat(["name", "fileName", "filename", "path", "url", "uri", "source", "title"]);
      for (const c of [...new Set(names)]) { const col = t.column(c); if (!col) continue; for (let r = 0; r < Math.min(t.rowCount, 4); r++) { const v = col.get(r); if (typeof v === "string") add("Vims." + c, v); } }
    } catch { /* no Vims table */ }
    const base = v => v.split(/[\\/]/).pop().split("?")[0];
    const pick = seen.find(x => /_V\d+/i.test(base(x.value))) || seen.find(x => /\.vim$/i.test(base(x.value))) || seen.find(x => /^mtl_/i.test(base(x.value))) || seen[0];
    let name = pick ? base(pick.value) : "model";
    if (!/\.vim$/i.test(name)) name += ".vim";
    return { name, seen };
  }
  
  async function analyse(vp, deps) {
    deps = deps || { OBCVim: window.OBCVim, OBCEngine: window.OBCEngine, OBCPresence: window.OBCPresence, OBCQuality: window.OBCQuality, data: window.OBC_DATA };
    const t0 = performance.now();
    const q = sql => VimFlex.data.query(sql, { viewportId: vp.id });
    const { cols } = await OBCFlex.readColumns(q);
    const { name, seen: nameSeen } = await modelName(vp, q);
    const out = await OBCFlex.run(cols, name, deps);
    const route = (cols.catName || []).some(c => /^Ifc/.test(c || "")) ? "ifc" : "native";
    return { viewportId: vp.id, cols, name, nameSeen, route, ...out, ms: Math.round(performance.now() - t0) };
  }

  const api = { modelName, analyse };
  root.OBCLoad = api;
})(window);
