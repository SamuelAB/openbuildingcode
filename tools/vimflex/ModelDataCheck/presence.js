/* OpenBEP parameter presence for the building code check.
   For each part of the design the checker reads (project, room, stair, guard, door, window, smoke alarm, separation),
   find the model elements in its Revit categories and count, for each parameter, how many elements have it filled,
   have it but empty, or do not have it at all. A parameter on the element's family type counts for the element.
   cols: the same columns as OBCVim.COLUMNS (assets/vim.js). groups: the checker groups of data/openbep-register.json.
   categories: element id -> Revit category text ("Walls / Floors"). statuses: parameter name -> register status. */
(function (root) {
  const ALT = { 'Actual Run Width / Width': ['Actual Run Width', 'Width'], 'Export to IFC As / IFC Predefined Type': ['Export to IFC As', 'IFC Predefined Type'] };
  const EXTRA = { project: ['Project Information', 'Informations sur le projet'] };

  function presence(cols, groups, categories, statuses = {}) {
    const g = k => cols[k] || [];
    const catName = g('catName'), elCat = g('elCat'), pEl = g('pEl'), pVal = g('pVal'), pDesc = g('pDesc'), dName = g('dName');
    const fiEl = g('fiEl'), fiType = g('fiType'), ftEl = g('ftEl');
    const params = new Map();
    for (let i = 0; i < pEl.length; i++) {
      const e = pEl[i]; if (e < 0) continue;
      const v = pVal[i] ?? '', k = String(v).indexOf('|');
      let m = params.get(e); if (!m) params.set(e, m = {});
      m[dName[pDesc[i]]] = (k >= 0 ? String(v).slice(0, k) : String(v)).trim();
    }
    const typeEl = new Map(); for (let i = 0; i < fiEl.length; i++) if (fiType[i] >= 0 && ftEl[fiType[i]] >= 0) typeEl.set(fiEl[i], ftEl[fiType[i]]);
    // element indices by category name, lower case; family types are left out (their values count through instances)
    const types = new Set(ftEl.filter(x => x >= 0));
    // In a category placed as family instances (doors, windows, smoke alarms), only the instances are design elements:
    // a Revit export also writes an element for the family itself, with no values, which is not counted.
    const inst = new Set(fiEl.filter(x => x >= 0)), instCats = new Set(); for (const e of inst) instCats.add(elCat[e]);
    const byCat = new Map();
    for (let i = 0; i < elCat.length; i++) {
      if (types.has(i)) continue;
      if (instCats.has(elCat[i]) && !inst.has(i)) continue;
      const c = String(catName[elCat[i]] || '').toLowerCase(); if (!c) continue;
      if (!byCat.has(c)) byCat.set(c, []); byCat.get(c).push(i);
    }
    const value = (e, nm) => {
      for (const n of ALT[nm] || [nm]) {
        const own = (params.get(e) || {})[n]; if (own !== undefined) return own;
        const t = typeEl.get(e); const ty = t !== undefined ? (params.get(t) || {})[n] : undefined; if (ty !== undefined) return ty;
      }
    };
    // Project parameters hold one value for the whole building. As in assets/vim.js, look on Project Information first,
    // else on any element, and count the parameter as filled when some element carries a value.
    const isProj = e => /project information|informations sur le projet/i.test(String(catName[elCat[e]] || ''));
    const projFirst = [...params.keys()].sort((a, b) => (isProj(b) ? 1 : 0) - (isProj(a) ? 1 : 0) || a - b);
    const project = gr => {
      const rows = gr.params.map(p => {
        let at, emptyAt;
        for (const e of projFirst) { const v = (params.get(e) || {})[p.name]; if (v === undefined) continue; if (v !== '') { at = e; break; } if (emptyAt === undefined) emptyAt = e; }
        const state = at !== undefined ? 'filled' : emptyAt !== undefined ? 'empty' : 'absent';
        return { name: p.name, use: p.use || '', reads: !!p.reads, status: statuses[p.name] || '', filled: state === 'filled' ? 1 : 0, empty: state === 'empty' ? 1 : 0, absent: state === 'absent' ? 1 : 0, state, missingAt: [], foundAt: at !== undefined ? [at] : emptyAt !== undefined ? [emptyAt] : [] };
      });
      const found = [...new Set(rows.flatMap(r => r.foundAt))].sort((a, b) => a - b);
      const info = [...new Set(EXTRA.project.flatMap(c => byCat.get(c.toLowerCase()) || []))].sort((a, b) => a - b);
      return { element: gr.element, categories: EXTRA.project, elements: found.length ? found : info, params: rows };
    };
    return groups.map(gr => {
      if (gr.element === 'project') return project(gr);
      const cats = [...(EXTRA[gr.element] || []), ...String(categories[gr.element] || '').split('/').map(s => s.trim()).filter(Boolean)];
      const els = [...new Set(cats.flatMap(c => byCat.get(c.toLowerCase()) || []))].sort((a, b) => a - b);
      const rows = gr.params.map(p => {
        let filled = 0, empty = 0, absent = 0; const missingAt = [];
        for (const e of els) { const v = value(e, p.name); if (v === undefined) { absent++; if (missingAt.length < 50) missingAt.push(e); } else if (v === '') { empty++; if (missingAt.length < 50) missingAt.push(e); } else filled++; }
        const state = !els.length ? 'no-elements' : filled === els.length ? 'filled' : filled ? 'partly' : empty ? 'empty' : 'absent';
        return { name: p.name, use: p.use || '', reads: !!p.reads, status: statuses[p.name] || '', filled, empty, absent, state, missingAt };
      });
      return { element: gr.element, categories: cats, elements: els, params: rows };
    });
  }
  const api = { presence };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.OBCPresence = api;
})(typeof window !== 'undefined' ? window : globalThis);
