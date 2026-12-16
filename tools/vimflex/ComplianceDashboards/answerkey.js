/* Building code compliance, and the checker scored against a project's answer key.
   summarize(report, parsed): the code check report grouped by rule, worst first, with the facts that block undecided rules.
   score(key, report, parsed, quality, route): the same matching as tools/testbuildings/check_vim.js. Each expected code
   result and each expected OpenBEP problem is "found" or "missed"; failures the key does not list are "unexpected"
   (a new finding, or a checker bug: a person decides). key: { code: [...], quality: [...], probes, cannot_see, routes }
   as in a test building's "expected", or an Open Building Code project file holding the same lists. */
(function (root) {
  const ORDER = { fail: 0, 'missing-info': 1, 'not-automated': 2, pass: 3, 'not-applicable': 4 };

  function summarize(report, parsed, ruleById) {
    const label = new Map(parsed.elements.map(e => [e.id, e.label]));
    const byRule = new Map();
    for (const r of report.results) {
      if (r.status === 'not-applicable') continue;
      let g = byRule.get(r.rule); if (!g) byRule.set(r.rule, g = { rule: r.rule, title: r.title || (ruleById[r.rule] || {}).title || r.rule, article: (r.source || {}).provision || (r.source || {}).article || '', counts: {}, results: [] });
      g.counts[r.status] = (g.counts[r.status] || 0) + 1;
      if (r.source && r.source.amended_here) g.amended = true;
      g.results.push({ element: r.element, where: label.get(r.element) || r.element, status: r.status, missing: r.missing || [], checks: (r.checks || []).filter(c => c.ok === false).map(c => ({ fact: c.fact, required: c.required, actual: c.actual, unit: c.unit })) });
    }
    const rules = [...byRule.values()].map(g => ({ ...g, worst: Object.keys(g.counts).sort((a, b) => ORDER[a] - ORDER[b])[0] }))
      .sort((a, b) => ORDER[a.worst] - ORDER[b.worst] || (b.counts.fail || 0) - (a.counts.fail || 0) || a.rule.localeCompare(b.rule));
    // which missing facts block the most results: the parameters to fill next
    const facts = new Map();
    for (const r of report.results) if (r.status === 'missing-info') for (const f of r.missing || []) { let x = facts.get(f); if (!x) facts.set(f, x = { fact: f, results: 0, rules: new Set() }); x.results++; x.rules.add(r.rule); }
    const s = report.summary, decided = (s.pass || 0) + (s.fail || 0);
    return { decision: report.decision, summary: s, passRate: decided ? (s.pass || 0) / decided : null, decidedShare: (decided + (s['missing-info'] || 0)) ? decided / (decided + (s['missing-info'] || 0)) : null,
      rules, blockingFacts: [...facts.values()].map(x => ({ ...x, rules: [...x.rules] })).sort((a, b) => b.results - a.results) };
  }

  function score(key, report, parsed, quality, route) {
    const k = key || {};
    const here = e => !e.routes || !route || e.routes.includes(route);
    const label = new Map(parsed.elements.map(e => [e.id, e.label]));
    const results = report.results.map(r => ({ rule: r.rule, status: r.status, element: r.element, where: label.get(r.element) || r.element }));
    const problems = [];
    for (const p of (quality && quality.params) || []) for (const x of p.problems || []) problems.push({ param: p.name, kind: x.kind, values: (x.values || []).map(v => String(v.value)), elements: x.elements });
    const code = [], params = [], used = new Set();
    for (const e of (k.code || []).filter(here)) {
      const want = String(e.result || 'fail').split(' or ');
      const hits = results.filter(r => r.rule === e.rule && (!e.where || r.where === e.where) && (!e.where_has || String(r.where).includes(e.where_has)));
      const ok = hits.some(r => want.includes(r.status));
      hits.filter(r => want.includes(r.status)).forEach(r => used.add(r.rule + '@' + r.element));
      code.push({ ...e, found: ok, got: [...new Set(hits.map(r => r.status))], elements: hits.map(r => r.element) });
    }
    for (const e of (k.quality || []).filter(here)) {
      const hits = problems.filter(p => p.param === e.param && p.kind === e.kind && (!e.value || p.values.includes(String(e.value))));
      params.push({ ...e, found: hits.length > 0, elements: hits.flatMap(h => h.elements || []) });
    }
    const unexpected = results.filter(r => r.status === 'fail' && !used.has(r.rule + '@' + r.element) && !(k.code || []).some(e => e.rule === r.rule && String(e.result || '').includes('fail')));
    const offRoute = [...(k.code || []), ...(k.quality || [])].filter(e => !here(e)).length;
    const all = [...code, ...params];
    return { code, params, unexpected, offRoute, probes: k.probes || [], cannotSee: k.cannot_see || [], found: all.filter(x => x.found).length, total: all.length };
  }

  // Zoning, from the project file's zone limits and the facts the reader found for the whole building. No ruleset
  // encodes zoning yet (plans/GAPS.md, Open Building Code #4), so these are the dashboard's own provisional checks.
  // Returns [{ rule, check, result: pass|fail|missing-info, why, expected }].
  // When the report already holds zoning results (the clear-code/zoning ruleset, data/code/zoning.json), those are used
  // and the provisional checks are only a fallback for rules the ruleset does not have.
  function zoning(project, parsed, report) {
    const exp0 = (((project || {}).expected || {}).zoning || []);
    const fromEngine = [];
    for (const r of (report && report.results) || []) if (/^zoning-/.test(r.rule) && r.status !== 'not-applicable') {
      const checks = (r.checks || []).map(c => `${c.fact} ${c.actual ?? '?'}${c.unit ? ' ' + c.unit : ''} (${c.test} ${c.required})`).join('; ');
      fromEngine.push({ rule: r.rule, check: r.title || r.rule, result: r.status, why: checks || (r.missing && r.missing.length ? 'Needs ' + r.missing.join(', ') : r.plain || ''), engine: true, element: r.element, expected: exp0.find(e => e.rule === r.rule) });
    }
    const z = ((project || {}).site || {}).zoning;
    if (!z) { for (const o of fromEngine) if (o.expected) o.matches = String(o.expected.result).split(' or ').includes(o.result); return fromEngine; }
    const home = parsed.elements.find(e => e.kind === 'home' || e.kind === 'building') || parsed.elements[0] || { facts: {} };
    const f = { ...(home.facts || {}) }, exp = ((project.expected || {}).zoning || []);
    // a fact the reader only assumed (one home, when nothing says how many) is not evidence
    const prov = ((parsed.provenance || {})[home.id]) || {};
    for (const k of ['dwelling_units', 'storeys', 'building_area']) if (prov[k] && prov[k].from === 'assumed') delete f[k];
    const want = id => exp.find(e => e.rule === id);
    const out = [];
    // Montréal's dwelling categories (by-law 01-277): H.1 one dwelling, H.2 two, H.3 three, H.4 4 to 8, H.5 8 to 12,
    // H.6 12 to 36, H.7 36 or more. "H.2-4" is categories H.2 to H.4, so 2 to 8 dwellings.
    const HCAT = { 1: [1, 1], 2: [2, 2], 3: [3, 3], 4: [4, 8], 5: [8, 12], 6: [12, 36], 7: [36, Infinity] };
    const m = /H\.(\d)(?:-(\d))?/.exec(z.uses || '');
    if (m && HCAT[m[1]] && HCAT[m[2] || m[1]]) {
      const lo = HCAT[m[1]][0], hi = HCAT[m[2] || m[1]][1], n = f.dwelling_units;
      out.push({ rule: 'zoning-uses', check: 'dwellings allowed', expected: want('zoning-uses'),
        ...(typeof n !== 'number' ? { result: 'missing-info', why: `The model does not say how many dwellings it has (OB_DwellingUnits). Zone ${z.zone} allows ${z.uses}.` }
          : { result: n >= lo && n <= hi ? 'pass' : 'fail', why: `${n} dwelling${n === 1 ? '' : 's'}; zone ${z.zone} allows ${z.uses} (${lo === hi ? lo : hi === Infinity ? lo + ' or more' : lo + ' to ' + hi} dwellings).` }) });
    }
    if (z.storeys_min != null || z.storeys_max != null) {
      const s = f.storeys;
      out.push({ rule: 'zoning-storeys', check: 'storeys', expected: want('zoning-storeys'),
        ...(typeof s !== 'number' ? { result: 'missing-info', why: 'The model does not say how many storeys it has.' }
          : { result: (z.storeys_min == null || s >= z.storeys_min) && (z.storeys_max == null || s <= z.storeys_max) ? 'pass' : 'fail', why: `${s} storeys; zone ${z.zone} ${z.storeys_min != null && z.storeys_min === z.storeys_max ? 'requires exactly ' + z.storeys_min : 'allows ' + (z.storeys_min ?? 0) + ' to ' + (z.storeys_max ?? 'any')}.` }) });
    }
    if (z.coverage_max_pct != null) {
      const ls = project.site.lot_size_m, a = f.building_area, lot = Array.isArray(ls) && ls.length === 2 ? ls[0] * ls[1] : ls && ls.area_m2;
      out.push({ rule: 'zoning-coverage', check: 'lot coverage', expected: want('zoning-coverage'),
        ...(typeof a !== 'number' || !lot ? { result: 'missing-info', why: `Needs the building area (OB_BuildingArea) and the lot area; the zone allows ${z.coverage_min_pct != null ? z.coverage_min_pct + ' to ' : 'up to '}${z.coverage_max_pct} %.` }
          : (() => { const pc = Math.round(100 * a / lot); return { result: pc <= z.coverage_max_pct && (z.coverage_min_pct == null || pc >= z.coverage_min_pct) ? 'pass' : 'fail', why: `${pc} % of the lot; the zone allows ${z.coverage_min_pct ?? 0} to ${z.coverage_max_pct} %.` }; })()) });
    }
    for (let i = out.length - 1; i >= 0; i--) if (fromEngine.some(o => o.rule === out[i].rule)) out.splice(i, 1);
    out.unshift(...fromEngine);
    for (const e of exp) if (!out.some(o => o.rule === e.rule)) out.push({ rule: e.rule, check: e.check, result: 'not-automated', why: 'No check for this yet.', expected: e });
    for (const o of out) if (o.expected) o.matches = String(o.expected.result).split(' or ').includes(o.result);
    return out;
  }

  // The project file's values (parameters[]: name, value, type text|number|integer|yesno, unit m|m2|%|degrees) against
  // the model's project information. Model values are VIM's raw|shown text: lengths in feet and areas in square feet
  // for a VIM from Revit, in the IFC file's unit (mm) for one from IFC. Returns [{ name, plan, model, state: match|differs|missing, note }].
  function projectValues(cols, project) {
    const c = k => cols[k] || [];
    const catName = c('catName'), elCat = c('elCat'), pEl = c('pEl'), pVal = c('pVal'), pDesc = c('pDesc'), dName = c('dName'), dType = c('dType');
    const fromIfc = catName.some(x => /^Ifc/.test(x || ''));
    // As the code check does (vim.js, presence.js): Project Information first, else any element that carries the value
    // (a Revit 2027 export does not always give Project Information its category).
    const isProj = e => /^(project information|informations sur le projet|ifcproject|ifcbuilding|ifcsite)$/i.test(catName[elCat[e]] || '');
    const wanted = new Set(((project && project.parameters) || []).map(p => p.name));
    const got = new Map();
    for (let i = 0; i < pEl.length; i++) {
      const nm = dName[pDesc[i]]; if (!nm || !wanted.has(nm)) continue;
      const v = String(pVal[i] ?? ''), k = v.indexOf('|'), raw = (k >= 0 ? v.slice(0, k) : v).trim(), shown = (k >= 0 ? v.slice(k + 1) : v).trim();
      const rank = (isProj(pEl[i]) ? 2 : 0) + (raw || shown ? 1 : 0), o = got.get(nm);
      if (!o || rank > o.rank) got.set(nm, { raw, shown, type: String(dType[pDesc[i]] || ''), rank, element: pEl[i] });
    }
    const T = x => String(x ?? '').normalize('NFC').trim().toLowerCase();
    const out = [];
    for (const p of (project && project.parameters) || []) {
      const m = got.get(p.name), row = { name: p.name, plan: p.value, unit: p.unit || null, from: p.from || null };
      if (!m || (m.raw === '' && m.shown === '')) { out.push({ ...row, model: null, state: 'missing', note: m ? 'empty in the model' : 'not in the model' }); continue; }
      row.model = m.shown || m.raw;
      if (p.type === 'yesno') {
        const yes = /^(1|true|yes|oui)$/i.test(m.raw) || /^(yes|oui|true)$/i.test(m.shown), no = /^(0|false|no|non)$/i.test(m.raw) || /^(no|non|false)$/i.test(m.shown);
        out.push({ ...row, state: (yes || no) && yes === !!p.value ? 'match' : 'differs', note: yes || no ? '' : 'not a yes or no' }); continue;
      }
      if (p.type === 'number' || p.type === 'integer') {
        let x = parseFloat(m.raw); if (!isFinite(x)) x = parseFloat(m.shown);
        if (!isFinite(x)) { out.push({ ...row, state: 'differs', note: 'not a number' }); continue; }
        if (/length|distance/i.test(m.type) || (!m.type && p.unit === 'm' && fromIfc)) x = fromIfc ? x / 1000 : x * 0.3048;
        else if (/area/i.test(m.type)) x = fromIfc ? x : x * 0.09290304;
        const tol = Math.max(Math.abs(+p.value) * 0.005, p.type === 'integer' ? 0 : 0.01);
        out.push({ ...row, modelValue: Math.round(x * 1000) / 1000, state: Math.abs(x - +p.value) <= tol + 1e-9 ? 'match' : 'differs', note: '' }); continue;
      }
      out.push({ ...row, state: T(m.shown || m.raw) === T(p.value) || T(m.raw) === T(p.value) ? 'match' : 'differs', note: '' });
    }
    return out;
  }

  const api = { summarize, score, zoning, projectValues, ORDER };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.OBCKey = api;
})(typeof window !== 'undefined' ? window : globalThis);
