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

  /* What to do about a failing or missing fact, in the modeller's terms. Smoke alarms, bedrooms and hallways are found
     by the reader (assets/vim.js): alarms are devices (Fire Alarm Devices, Electrical Fixtures, Generic Models...) whose
     name or type name says smoke alarm / smoke detector / détecteur de fumée; bedrooms and hallways are rooms with
     OB_RoomUse or OB_SleepingRoom, else guessed from the room name. */
  const ALARM = 'a smoke alarm (a device in Fire Alarm Devices or Electrical Fixtures whose family or type name says "smoke alarm" or "smoke detector")';
  const ALARM_PARAM = p => `Set ${p} to Yes on every smoke alarm, once the design does so (a type parameter is enough).`;
  const FIX = {
    alarm_count: () => `Place ${ALARM} in each home. If alarms are there but not counted, rename their type so it says smoke alarm.`,
    alarm_on_storey: w => `Place ${ALARM} on ${w}. If one is there but not found, check its level and that its name says smoke alarm.`,
    alarm_in_room: w => `Place ${ALARM} inside ${w}. If one is there, check it sits inside the room's boundary and its name says smoke alarm.`,
    alarm_between_bedrooms: w => `Place ${ALARM} in the hallway that serves the bedrooms on ${w}. The reader takes a room as a hallway from OB_RoomUse = Hallway (or a name such as Hall, Corridor, Couloir).`,
    storey_has_bedrooms: w => `Mark the bedrooms on ${w}: OB_RoomUse = Bedroom, or OB_SleepingRoom = Yes.`,
    alarms_interconnected: () => ALARM_PARAM('OB_Interconnected') + ' Or put all the alarms in one electrical system.',
    alarms_hardwired: () => ALARM_PARAM('OB_Hardwired'), alarms_battery_backup: () => ALARM_PARAM('OB_BatteryBackup'), alarms_on_ceiling: () => ALARM_PARAM('OB_OnCeiling'),
    alarms_listed: () => 'Write CAN/ULC-S531 in the alarms\' Description (or OB_ListedStandard).',
    window_opening_area: w => `Give the bedroom window in ${w} its clear opening area in OB_ClearOpeningArea (a type parameter is enough).`,
    window_opening_min_side: w => `Give the bedroom window in ${w} its smallest clear opening side in OB_ClearOpeningMinDimension.`,
  };
  const FROM = { obc: 'a parameter', ifc: 'the elements found', derived: 'worked out from the model', assumed: 'assumed, not in the model', revit: 'a Revit value', project: 'Project Information' };
  function advise(fact, where, check, provNote, facts) {
    if (FIX[fact]) return FIX[fact](where);
    const l = factLabel(facts, fact);
    if (!check) return `The model does not give ${l.toLowerCase()} for ${where}. ${provNote ? provNote + '. ' : ''}Add it (see the OpenBEP parameter for it) or the check stays undecided.`;
    if (check.test === 'min' || check.test === 'max') return `Make ${l.toLowerCase()} of ${where} ${check.test === 'min' ? 'at least' : 'at most'} ${val(check.required, check.unit)} in the design${provNote ? `, then update where the model reads it: ${provNote}` : ''}. If the design already meets it, the model value is wrong: correct it.`;
    return `Change the design so that ${l.toLowerCase()} holds for ${where}, or correct the model if it already does${provNote ? ` (the model reads: ${provNote})` : ''}.`;
  }

  function factLabel(facts, f) { const x = facts && facts[f]; return (x && x.label) || human(f); }

  function sentence(r, where, facts) {
    const bad = (r.checks || []).filter(c => c.ok === false);
    if (!bad.length) return `${where}: ${r.title}`;
    const c = bad[0], unit = c.unit || '';
    if (c.test === 'condition') return `${where}: ${c.required || r.title}`;
    if (c.test === 'present') return `${where}: ${factLabel(facts, c.fact)} ${c.required ? 'is required' : 'must not be there'}`;
    const lc = t => t.charAt(0).toLowerCase() + t.slice(1);
    if (c.required === true && c.actual === false) return `${where}: needs ${lc(factLabel(facts, c.fact))}`;
    if (c.required === false && c.actual === true) return `${where}: must not have ${lc(factLabel(facts, c.fact))}`;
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
        changedHere: !!(r.source && r.source.amended_here), sentence: sentence(r, where, facts), read,
        fix: [...new Set((r.checks || []).filter(c => c.ok === false).map(c => advise(c.fact, where, c, ((prov[r.element] || {})[c.fact] || {}).note, facts)))] });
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
      if (!x.note) x.note = (((parsed.provenance || {})[r.element] || {})[f] || {}).note || '';
    }
    return [...by.values()].map(x => ({ ...x, rules: [...x.rules], where: [...x.where], elements: [...x.elements], fix: advise(x.fact, [...x.where].slice(0, 3).join(', ') + (x.where.size > 3 ? ' and the others' : ''), null, x.note, facts) })).sort((a, b) => b.checks - a.checks || a.label.localeCompare(b.label));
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

  /* What the building code analysis is: which code and edition, how far it is from the code enforced at the site, what
     each topic covers and how this model fared on it, what is not checked yet, the zoning by-law, and how the verdict is reached.
     doc: the rules file (data.js subset: edition, status, based_on, scope, groups, rules); project: the project file or null. */
  function analysis(report, parsed, doc, project) {
    const rules = doc.rules || [], groups = doc.groups || [];
    const byGroup = new Map(groups.map(g => [g.id, { id: g.id, title: g.title, rules: 0, fail: 0, undecided: 0, pass: 0, applicable: 0 }]));
    const groupOf = new Map(rules.map(r => [r.id, r.group]));
    for (const r of rules) { const g = byGroup.get(r.group); if (g) g.rules++; }
    for (const r of report.results) {
      const g = byGroup.get(groupOf.get(r.rule)); if (!g || r.status === 'not-applicable') continue;
      g.applicable++; if (r.status === 'fail') g.fail++; else if (r.status === 'missing-info') g.undecided++; else if (r.status === 'pass') g.pass++;
    }
    const all = [...byGroup.values()];
    const rs = (project || {}).ruleset || {}, z = (((project || {}).site) || {}).zoning || null;
    const kinds = {}; for (const e of parsed.elements) kinds[e.kind] = (kinds[e.kind] || 0) + 1;
    const amended = report.results.filter(r => r.source && r.source.amended_here).length;
    const b = doc.based_on || {};
    return {
      code: b.code || 'National Building Code of Canada 2020', short: b.short || 'NBC 2020', volume: b.volume || '', url: b.url || '',
      edition: doc.edition || '', status: doc.status || '', scopeText: typeof doc.scope === 'string' ? doc.scope : '',
      place: rs.ruleset_stack_label || null, gap: rs.gap || null, amended,
      checked: all.filter(g => g.applicable), notInModel: all.filter(g => g.rules && !g.applicable), notYet: all.filter(g => !g.rules),
      rules: rules.length, applicable: report.results.filter(r => r.status !== 'not-applicable').length, kinds,
      zoning: z ? { bylaw: z.bylaw, zone: z.zone, uses: z.uses, sheet: z.sheet } : null,
      verdict: 'Does not comply when any check fails. Missing information when a check needs a fact the model does not give. Needs a person when an article cannot be decided by arithmetic or the province changes it. Complies only when every applicable check passes.'
    };
  }

  const api = { issues, undecided, review, analysis, sentence, factLabel };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.OBCIssues = api;
})(typeof window !== 'undefined' ? window : globalThis);
