/* The Model data check (OpenBEP) as plain data, from openbepcheck.js evaluate() and the snapshot.
   overview(): per element type, the share of required values filled, split into design data and export settings
   (IFC class, phase, cost code, type mark: housekeeping for exports, shown apart so they do not hide the design data).
   detail(): one requirement of one element type: each value found with its count, the empty and wrong buckets, and
   the element table (name, mark, level, value, state). Labels are in plain words, with the Revit field underneath. */
(function (root) {
  const PLAIN = {
    ifc_export_class: 'Export category (IFC)', status: 'Phase (new, existing, demolished)', uniformat_code: 'Cost code (UniFormat)',
    type_mark: 'Type mark', type_name: 'Type name', description: 'Description', mark: 'Mark (instance number)'
  };
  const EXPORT_KINDS = new Set(['ifcClass', 'classification']), EXPORT_IDS = new Set(['status', 'type_mark', 'type_name', 'uniformat_code', 'ifc_export_class']);
  const isExport = r => EXPORT_KINDS.has(r.kind) || EXPORT_IDS.has(r.id);
  // a Revit field written for people: "Export to IFC As / IFC Predefined Type (names vary...)" -> "Export to IFC As"
  const field = r => r.col || (r.param ? String(r.param).replace(/\s*\(.*$/, '').split(/\s*\/\s*/)[0] : '');
  const label = r => PLAIN[r.id] || r.label;
  const pct = (a, b) => b ? a / b : null;

  function overview(result) {
    const sum = rows => rows.reduce((a, r) => ({ real: a.real + r.real, n: a.n + r.n }), { real: 0, n: 0 });
    const types = result.types.map(t => {
      const rows = t.rows.filter(r => r.n > 0 || r.notCheckable);
      const design = rows.filter(r => !isExport(r)), exp = rows.filter(isExport), d = sum(design), x = sum(exp);
      return { id: t.id, name: t.name, n: t.n, elements: t.elements, fill: t.fill, pass: t.pass,
        design: { ...d, share: pct(d.real, d.n) }, exportSettings: { ...x, share: pct(x.real, x.n) },
        cells: [...design, ...exp].map(r => ({ key: r.id + '|' + (r.grp || ''), id: r.id, label: label(r), field: field(r), export: isExport(r), share: r.n ? r.real / r.n : null, n: r.n, real: r.real, wrong: r.wrong, empty: r.empty, notCheckable: r.notCheckable, inModel: r.hasCol })) };
    });
    const all = types.reduce((a, t) => ({ dr: a.dr + t.design.real, dn: a.dn + t.design.n, xr: a.xr + t.exportSettings.real, xn: a.xn + t.exportSettings.n }), { dr: 0, dn: 0, xr: 0, xn: 0 });
    return { milestone: result.milestone, overall: result.overall, design: { real: all.dr, n: all.dn, share: pct(all.dr, all.dn) }, exportSettings: { real: all.xr, n: all.xn, share: pct(all.xr, all.xn) },
      types: types.sort((a, b) => (a.design.share ?? 1) - (b.design.share ?? 1) || b.n - a.n), missingFromModel: result.missingFromModel };
  }

  // snap: the snapshot (its elements carry _ix, type, level, values)
  function detail(result, snap, typeId, key) {
    const t = result.types.find(x => x.id === typeId); if (!t) return null;
    const r = t.rows.find(x => x.id + '|' + (x.grp || '') === key); if (!r) return null;
    const byIx = new Map(snap.elements.map(e => [e._ix, e]));
    const mark = e => { const k = Object.keys(e.values || {}).find(k => /^mark$/i.test(k)); return k ? e.values[k] : ''; };
    const rows = r.cells.map(c => { const e = byIx.get(c.element) || {}; return { element: c.element, id: e.id, name: e.type || e.category || '', mark: mark(e), level: e.level || '', value: c.value, state: c.state }; });
    const buckets = new Map();
    for (const x of rows) {
      const k = x.state === 'real' ? 'v:' + x.value : x.state === 'wrong' ? 'w:' + x.value : x.state;
      let b = buckets.get(k); if (!b) buckets.set(k, b = { key: k, state: x.state, value: x.state === 'empty' ? null : x.state === 'none' ? null : x.value, elements: [] });
      b.elements.push(x.element);
    }
    const order = { wrong: 0, empty: 1, real: 2, none: 3 };
    return { type: { id: t.id, name: t.name }, id: r.id, label: label(r), field: field(r), export: isExport(r), notCheckable: r.notCheckable, inModel: r.hasCol,
      share: r.n ? r.real / r.n : null, real: r.real, wrong: r.wrong, empty: r.empty, n: r.n,
      buckets: [...buckets.values()].sort((a, b) => order[a.state] - order[b.state] || b.elements.length - a.elements.length || String(a.value).localeCompare(String(b.value))), rows };
  }

  const api = { overview, detail, isExport, label, field, PLAIN };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.OBCDataCheck = api;
})(typeof window !== 'undefined' ? window : globalThis);
