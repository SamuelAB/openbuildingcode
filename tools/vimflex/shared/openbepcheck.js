/* OpenBEP plan compliance for a model open in VIM Flex.
   1. snapshot(): the model as an OpenBEP model snapshot (openbep-model-snapshot 0.1, OpenBEP compliance/SNAPSHOT.md),
      written from VIM's tables the way the OpenBepSync Revit add-in writes it from Revit: one entry per element of a
      category the plan names, with its family, type, level and the values its requirements read (instance first, then type).
   2. evaluate(): OpenBEP's own evaluator (openbep-eval.js, vendored from OpenBEP) on that snapshot, at one milestone of
      the plan's requirement file. Each required value of each element is real, wrong (a placeholder or a value outside
      the rule), empty (or the model has no such parameter) or none (paired values all blank where the plan allows it).
      Per element type: the Builder's score, the mean of each requirement's real-value percentage, passing at the
      milestone's targetPercent. Over the model: the share of required values that are real.
   Only element types switched on in the plan are used (requirement files list the others too).
   cols: the reader's columns (vim.js COLUMNS) plus elFamily (Elements.familyName) when the host has it. */
(function (root) {
  const E = () => root.OpenBEPEval || (typeof require === 'function' ? require('./openbep-eval.js') : null);
  const STATES = ['real', 'wrong', 'empty', 'none'];

  function onlyOn(F) { return { ...F, elementTypes: F.elementTypes.filter(t => t.on !== false) }; }

  // Normalized parameter names any switched-on requirement may read (its own names, its look-alike columns), plus what
  // placing walls and the structural-wall group needs.
  function wantedNames(F) {
    const { norm, namesFor } = E(), w = new Set(['function', 'structuralusage', 'structural', 'structuralmaterialclass', 'typename', 'mark', 'typemark']);
    const add = q => { for (const n of namesFor(q)) w.add(norm(n)); for (const c of q.columnNames || []) w.add(c); };
    for (const t of F.elementTypes) for (const q of t.requirements) add(q);
    for (const g of F.requirementGroups || []) for (const q of g.requirements) add(q);
    return w;
  }

  function snapshot(cols, F, meta = {}) {
    const { norm } = E(), c = k => cols[k] || [];
    const catName = c('catName'), elCat = c('elCat'), elName = c('elName'), elId = c('elId'), elUid = c('elUid'), elLevel = c('elLevel'), elFamily = c('elFamily');
    const lvEl = c('lvEl'), fiEl = c('fiEl'), fiType = c('fiType'), ftEl = c('ftEl'), pEl = c('pEl'), pVal = c('pVal'), pDesc = c('pDesc'), dName = c('dName');
    const typeOf = new Map(); for (let i = 0; i < fiEl.length; i++) if (fiType[i] >= 0 && ftEl[fiType[i]] >= 0) typeOf.set(fiEl[i], ftEl[fiType[i]]);
    const typeEls = new Set(ftEl.filter(x => x >= 0));
    const want = wantedNames(F);
    const vals = new Map(), catParam = new Map();
    for (let i = 0; i < pEl.length; i++) {
      const nm = dName[pDesc[i]]; if (!nm) continue;
      const v = String(pVal[i] ?? ''), k = v.indexOf('|'), shown = (k >= 0 ? v.slice(k + 1) : v);
      const raw = k >= 0 ? v.slice(0, k) : v;
      if (nm === 'Category') { if (shown || raw) catParam.set(pEl[i], shown || raw); continue; }
      if (!want.has(norm(nm))) continue;
      let m = vals.get(pEl[i]); if (!m) vals.set(pEl[i], m = {});
      if (!(nm in m) || (m[nm] === '' && (shown || raw))) m[nm] = shown !== '' ? shown : raw;
    }
    // the categories the plan names, by normalized name (the requirement file's categoryNames, and each revitCategory name)
    const planCats = new Set();
    for (const t of F.elementTypes) { for (const n of t.categoryNames || []) planCats.add(n); for (const r of t.revitCategories || []) planCats.add(norm(r.name.replace(/\s+-\s+.*$/, ''))); }
    const fromIfc = catName.some(x => /^Ifc/.test(x || ''));
    const cat = e => { const x = catName[elCat[e]] || ''; return fromIfc && /^Ifc/.test(x) && catParam.has(e) ? catParam.get(e) : x; };
    // in a category placed as family instances, the family's own element (no values) is not a design element
    const inst = new Set(fiEl.filter(x => x >= 0)), instCats = new Set(); for (const x of inst) instCats.add(elCat[x]);
    const elements = [], seenUid = new Map();
    for (let e = 0; e < elCat.length; e++) {
      if (typeEls.has(e)) continue;
      if (instCats.has(elCat[e]) && !inst.has(e)) continue;
      const category = cat(e); if (!category || !planCats.has(norm(category))) continue;
      // Revit 2027's own VIM export writes each room twice with one UniqueId: an element is counted once
      // (the values of the second copy fill what the first lacks)
      if (elUid[e]) { const k = norm(category) + '|' + elUid[e], kept = seenUid.get(k);
        if (kept) { for (const [n, v] of Object.entries(vals.get(e) || {})) if (!(n in kept.values) || (kept.values[n] === '' && v !== '')) kept.values[n] = v; continue; } }
      const t = typeOf.get(e), own = vals.get(e) || {}, ty = t !== undefined ? vals.get(t) || {} : {};
      const values = { ...ty };
      for (const [k, v] of Object.entries(own)) if (v !== '' || !(k in values)) values[k] = v;
      const type = t !== undefined ? elName[t] || '' : '';
      if (type && !Object.keys(values).some(k => norm(k) === 'typename')) values['Type Name'] = type;
      const lv = elLevel[e] >= 0 ? elName[lvEl[elLevel[e]]] : undefined;
      // The plan tells basic from curtain walls by family name. When the host gives no family name, a wall whose type
      // has a Function is a basic (or stacked) wall: curtain walls and in-place walls have none.
      let family = elFamily[e] || '';
      if (!family && norm(category) === 'walls') { const fn = Object.keys(values).find(k => norm(k) === 'function'); family = /curtain/i.test(type) ? 'Curtain Wall' : /stacked/i.test(type) ? 'Stacked Wall' : fn ? 'Basic Wall' : ''; }
      const item = { id: elId[e] == null ? e : Number(elId[e]), uniqueId: elUid[e] || undefined, category, family, type, ...(lv !== undefined ? { level: lv || '' } : {}), values, _ix: e };
      elements.push(item); if (elUid[e]) seenUid.set(norm(category) + '|' + elUid[e], item);
    }
    return { format: 'openbep-model-snapshot', formatVersion: '0.1', document: { title: meta.title || 'model', role: meta.role || 'ARCH', workshared: meta.workshared ?? null, revitVersion: meta.revitVersion ?? null },
      plan: { name: (F.plan || {}).name || null, fingerprint: (F.plan || {}).fingerprint || null }, exported: meta.exported || null, trigger: 'manual', addin: { name: 'openbuildingcode VIM Flex compliance dashboards', version: '0.1.0' },
      model: {}, elements };
  }

  const pct = (a, b) => b ? Math.round(100 * a / b) : null;

  function evaluate(Fin, snap, mid) {
    const X = E(), F = onlyOn(Fin);
    const ms = F.milestones.find(m => m.id === mid) || F.milestones[0];
    const types = new Map(), elements = new Map(), uncovered = {};
    const tables = X.snapshotTables(F, [snap]);
    for (const { T, who } of tables) {
      const S = X.elementStates(F, T, ms.id);
      for (const [k, v] of Object.entries(S.why || {})) uncovered[k] = (uncovered[k] || 0) + v;
      for (const t of S.types) {
        const def = F.elementTypes.find(x => x.id === t.id);
        let ty = types.get(t.id); if (!ty) types.set(t.id, ty = { id: t.id, name: def.name, lod: t.lod, elements: [], rows: new Map() });
        for (const i of t.idx) ty.elements.push(who[i].e._ix);
        for (const row of t.rows) {
          const key = row.id + '|' + (row.grp || '');
          const q = (row.grp ? ((F.requirementGroups || []).find(g => g.id === row.grp) || { requirements: [] }).requirements : def.requirements).find(x => x.id === row.id) || {};
          let r = ty.rows.get(key); if (!r) ty.rows.set(key, r = { id: row.id, label: row.label, grp: row.grp, kind: q.kind || null, param: q.revitParameter || (q.revitParameters || []).join(' + ') || null, notCheckable: q.notCheckable || null, scope: q.scope, hasCol: false, real: 0, wrong: 0, empty: 0, none: 0, failing: { wrong: [], empty: [] }, values: new Map(), col: null, cells: [] });
          r.hasCol = r.hasCol || row.hasCol;
          const ci = row.hasCol ? T.head.findIndex(h => (q.columnNames || []).includes(X.norm(h))) : -1;
          if (ci >= 0 && !r.col) r.col = T.head[ci];
          for (const [i, st] of row.states) {
            r[st]++;
            const ix = who[i].e._ix;
            r.cells.push({ element: ix, state: st, value: ci >= 0 ? T.rows[i][ci] : '' });
            let el = elements.get(ix); if (!el) elements.set(ix, el = { element: ix, id: who[i].e.id, name: who[i].e.type || who[i].e.category, type: t.id, real: 0, required: 0, failing: [] });
            if (st !== 'none') { el.required++; if (st === 'real') el.real++; }
            if (st === 'wrong' || st === 'empty') {
              r.failing[st].push(ix); el.failing.push({ requirement: row.id, label: row.label, state: st });
              if (st === 'wrong' && ci >= 0) { const v = T.rows[i][ci]; r.values.set(v, (r.values.get(v) || 0) + 1); }
            }
          }
        }
      }
    }
    const out = [...types.values()].map(ty => {
      const rows = [...ty.rows.values()].map(r => { const n = r.real + r.wrong + r.empty; return { ...r, n, ok: pct(r.real, n), values: [...r.values].map(([value, count]) => ({ value, count })).sort((a, b) => b.count - a.count) }; });
      const sc = rows.filter(r => r.ok !== null), fill = sc.length ? Math.round(sc.reduce((s, r) => s + r.ok, 0) / sc.length) : 100;
      const real = rows.reduce((s, r) => s + r.real, 0), req = rows.reduce((s, r) => s + r.n, 0);
      return { id: ty.id, name: ty.name, lod: ty.lod, n: ty.elements.length, elements: ty.elements, fill, pass: fill >= ms.targetPercent, real, required: req, rows: rows.sort((a, b) => (a.ok ?? 101) - (b.ok ?? 101) || a.label.localeCompare(b.label)) };
    }).sort((a, b) => a.fill - b.fill || b.n - a.n);
    const real = out.reduce((s, t) => s + t.real, 0), required = out.reduce((s, t) => s + t.required, 0);
    const count = st => out.reduce((s, t) => s + t.rows.reduce((a, r) => a + r[st], 0), 0);
    const gaps = out.flatMap(t => t.rows.filter(r => r.ok !== null && r.ok < 100).map(r => ({ type: t.id, typeName: t.name, ...r, failingCount: r.wrong + r.empty })))
      .sort((a, b) => b.failingCount - a.failingCount || a.ok - b.ok);
    const present = new Set(out.map(t => t.id));
    return {
      milestone: { id: ms.id, name: ms.name, targetPercent: ms.targetPercent },
      overall: { required, real, wrong: count('wrong'), empty: count('empty'), none: count('none'), percent: required ? real / required : null,
        meanFill: out.length ? Math.round(out.reduce((s, t) => s + t.fill, 0) / out.length) : null, typesPass: out.filter(t => t.pass).length, typesTotal: out.length },
      types: out, gaps, elements: [...elements.values()],
      missingFromModel: F.elementTypes.filter(t => !present.has(t.id) && (t.requiredAt[ms.id] || []).length).map(t => ({ id: t.id, name: t.name, categories: (t.revitCategories || []).map(c => c.name) })),
      notCheckable: out.flatMap(t => t.rows.filter(r => r.notCheckable).map(r => ({ type: t.id, id: r.id, label: r.label, why: r.notCheckable }))),
      uncovered, snapshotElements: snap.elements.length
    };
  }

  // the code check's OpenBEP parameters (presence.js groups) that the plan does not require at this milestone: gap #1
  function codeParamsNotInPlan(Fin, mid, presence) {
    const F = onlyOn(Fin), asked = new Set();
    for (const t of F.elementTypes) { const qs = new Map(t.requirements.map(q => [q.id, q])); for (const id of t.requiredAt[mid] || []) { const q = qs.get(id); if (q) for (const n of [q.revitParameter, ...(q.revitParameters || [])]) if (n) asked.add(n); } }
    const out = [];
    for (const g of presence || []) for (const p of g.params) if (p.reads && /^OB_/.test(p.name) && !asked.has(p.name)) out.push({ part: g.element, param: p.name, use: p.use, inModel: g.elements.length, filled: p.filled, state: p.state });
    return out;
  }

  // The OpenBEP parameters the code check reads (presence.js groups), counted as tools/testbuildings/fill_vim.js counts
  // them: every element of a group times every parameter of the group is one slot. A different measure from the plan's.
  function presenceFill(presence) {
    const t = { all: [0, 0], reads: [0, 0] };
    for (const g of presence || []) { const n = g.element === 'project' ? 1 : g.elements.length; if (!n) continue;
      for (const p of g.params) for (const k of p.reads ? ['all', 'reads'] : ['all']) { t[k][0] += p.filled; t[k][1] += n; } }
    return { all: { filled: t.all[0], slots: t.all[1] }, reads: { filled: t.reads[0], slots: t.reads[1] } };
  }

  const api = { snapshot, evaluate, codeParamsNotInPlan, presenceFill, onlyOn, STATES };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.OBCPlanCheck = api;
})(typeof window !== 'undefined' ? window : globalThis);
