/* The Building code review as plain data, from the engine's report and the reader's parsed design.
   issues(): one issue per failing result, grouped by topic (the rule's group: Exits, Fire separations and smoke alarms,
   Stairs, Guards...), each with a plain sentence ("Corridor 3: Public corridor width is 1000 mm, needs at least 1100 mm"),
   the article, what was required against what was found, and the facts the check read with where each came from.
   undecided(): results that could not be decided, grouped by the missing fact, with how many checks each one blocks.
   facts: data/code/facts.json's facts ({ name: { label, help, unit? } }). */
(function (root) {
  const TEST = { min: 'at least', max: 'at most', equals: '', 'not-equals': 'not', 'one-of': 'one of' };
  const human = s => String(s || '').replace(/_/g, ' ').replace(/^\w/, c => c.toUpperCase());
  const val = (v, unit) => v === true ? 'yes' : v === false ? 'no' : v === null || v === undefined ? 'not given' : Array.isArray(v) ? v.join(', ')
    : typeof v === 'object' ? Object.entries(v).map(([k, x]) => human(k) + ' ' + val(x)).join(', ') : String(v) + (unit ? ' ' + unit : '');

  function factLabel(facts, f) { const x = facts && facts[f]; return (x && x.label) || human(f); }

  function sentence(r, where, facts) {
    const bad = (r.checks || []).filter(c => c.ok === false);
    if (!bad.length) return `${where}: ${r.title}`;
    const c = bad[0], unit = c.unit || '';
    if (c.test === 'condition') return `${where}: ${c.required || r.title}`;
    if (c.test === 'present') return `${where}: ${factLabel(facts, c.fact)} ${c.required ? 'is required' : 'must not be there'}`;
    if (typeof c.required === 'boolean') return `${where}: ${factLabel(facts, c.fact)} must be ${val(c.required)}, the model says ${val(c.actual)}`;
    return `${where}: ${factLabel(facts, c.fact)} is ${val(c.actual, unit)}, needs ${TEST[c.test] !== undefined ? TEST[c.test] + ' ' : ''}${val(c.required, unit)}`.replace(/\s+/g, ' ');
  }

  function issues(report, parsed, rules, groups, facts) {
    const label = new Map(parsed.elements.map(e => [e.id, e.label]));
    const prov = parsed.provenance || {};
    const ruleOf = new Map(rules.map(r => [r.id, r])), groupTitle = new Map((groups || []).map(g => [g.id, g.title]));
    const out = [];
    for (const r of report.results) {
      if (r.status !== 'fail') continue;
      const rule = ruleOf.get(r.rule) || {}, where = label.get(r.element) || r.element;
      const read = (r.checks || []).map(c => ({ fact: c.fact, label: factLabel(facts, c.fact), required: c.required, actual: c.actual, unit: c.unit || '', test: c.test, ok: c.ok,
        from: (prov[r.element] || {})[c.fact] ? `${prov[r.element][c.fact].from}${prov[r.element][c.fact].note ? ': ' + prov[r.element][c.fact].note : ''}` : '' }));
      out.push({ id: r.rule + '@' + r.element, rule: r.rule, element: r.element, where, title: r.title || rule.title || r.rule, plain: r.plain || rule.plain || '',
        article: (r.source || {}).provision || (r.source || {}).article || (rule.group === 'zoning' ? 'zoning by-law' : ''), code: (r.source || {}).code || '',
        topic: rule.group || (/^zoning-/.test(r.rule) ? 'zoning' : 'other'), topicTitle: groupTitle.get(rule.group) || (/^zoning-/.test(r.rule) ? 'Zoning' : 'Other'),
        changedHere: !!(r.source && r.source.amended_here), sentence: sentence(r, where, facts), read });
    }
    const topics = new Map();
    for (const i of out) { let t = topics.get(i.topic); if (!t) topics.set(i.topic, t = { id: i.topic, title: i.topicTitle, issues: [] }); t.issues.push(i); }
    const order = (groups || []).map(g => g.id);
    return [...topics.values()].sort((a, b) => (order.indexOf(a.id) + 1 || 99) - (order.indexOf(b.id) + 1 || 99));
  }

  function undecided(report, parsed, facts) {
    const label = new Map(parsed.elements.map(e => [e.id, e.label]));
    const by = new Map();
    for (const r of report.results) if (r.status === 'missing-info') for (const f of r.missing || []) {
      let x = by.get(f); if (!x) by.set(f, x = { fact: f, label: factLabel(facts, f), help: (facts && facts[f] && facts[f].help) || '', checks: 0, rules: new Set(), where: new Set(), elements: new Set() });
      x.checks++; x.rules.add(r.title || r.rule); x.where.add(label.get(r.element) || r.element); x.elements.add(r.element);
    }
    return [...by.values()].map(x => ({ ...x, rules: [...x.rules], where: [...x.where], elements: [...x.elements] })).sort((a, b) => b.checks - a.checks || a.label.localeCompare(b.label));
  }

  /* The whole review as one view model: verdict, scope, issues by topic, undecided facts, passing rules, zoning, project values.
     zoning: answerkey.js zoning() rows; values: answerkey.js projectValues() (or null). */
  function review(report, parsed, rules, groups, facts, zoning, values) {
    const topics = issues(report, parsed, rules, groups, facts).filter(t => t.id !== 'zoning');
    const ruleOf = new Map(rules.map(r => [r.id, r]));
    const pass = new Map();
    for (const r of report.results) if (r.status === 'pass') { const x = pass.get(r.rule) || { rule: r.rule, title: r.title || r.rule, article: (r.source || {}).provision || '', n: 0, group: (ruleOf.get(r.rule) || {}).group }; x.n++; pass.set(r.rule, x); }
    const kinds = {}; for (const e of parsed.elements) kinds[e.kind] = (kinds[e.kind] || 0) + 1;
    const K = { storey: ['storey', 'storeys'], home: ['home', 'homes'], hallway: ['hallway', 'hallways'], stair: ['stair', 'stairs'] };
    const say = (k, n) => { const w = K[k] || [human(k).toLowerCase(), human(k).toLowerCase().replace(/y$/, 'ie') + 's']; return `${n} ${w[n === 1 ? 0 : 1]}`; };
    const scope = 'Checked ' + Object.entries(kinds).filter(([k]) => k !== 'building').sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k, n]) => say(k, n)).join(', ') + ` against ${report.results.filter(r => r.status !== 'not-applicable').length} applicable checks.`;
    const missingVals = values ? (values.rows || values).filter(v => v.state === 'missing') : [];
    return { decision: report.decision, summary: report.summary, scope, topics, undecided: undecided(report, parsed, facts),
      passing: [...pass.values()].sort((a, b) => String(a.article).localeCompare(String(b.article), undefined, { numeric: true })),
      zoning: (zoning || []).map(z => ({ check: z.check || z.title || z.label, result: z.result || z.status, why: z.why || z.note || '' })),
      projectMissing: missingVals.length, projectMissingNames: missingVals.map(v => v.label || v.name) };
  }

  const api = { issues, undecided, review, sentence, factLabel };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.OBCIssues = api;
})(typeof window !== 'undefined' ? window : globalThis);
