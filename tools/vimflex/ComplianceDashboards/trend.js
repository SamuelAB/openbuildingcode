/* Compliance over versions. VIM Flex opens one version at a time, so each checked version leaves a small record
   (record()); the records of one plan, in date order, make the trend (trend()): OpenBEP fill per milestone, code and
   zoning results, answer key, and, for every failure and every OpenBEP value problem, the version that introduced it
   and the version that fixed it. A failure is matched between versions by rule and design part label (element ids
   are kept from version to version, labels are what a person reads, and both survive when the model is changed, not rebuilt).
   Versions come from the file name, as tools/testbuildings/plans/versions.json names them: mtl_<b>_V<n>_<date>.vim.
   More results becoming checkable (missing-info turning into pass or fail) is reported per version, so a rise in
   failures that comes with it is not read as lost progress. */
(function (root) {
  function parseName(name) {
    const m = /^(.*?)_V(\d+)(?:_(\d{4}-\d{2}-\d{2}))?(?:[-_.].*)?\.vim$/i.exec(String(name || '').trim()) || /^(.*?)_V(\d+)(?:_(\d{4}-\d{2}-\d{2}))?/i.exec(String(name || ''));
    return m ? { base: m[1], version: 'V' + m[2], n: +m[2], date: m[3] || null } : null;
  }

  // one checked version. d: the dashboards' state ({ openbepByMilestone: { mid: evaluate() }, code: { summary, key, zoning } })
  function record(meta, d) {
    const s = d.code.summary.summary;
    const fails = [], qual = [];
    for (const g of d.code.summary.rules) for (const r of g.results) if (r.status === 'fail') fails.push({ key: g.rule + '@' + r.where, rule: g.rule, title: g.title, where: r.where });
    for (const p of (d.quality && d.quality.params) || []) for (const x of p.problems || []) qual.push({ key: p.name + ':' + x.kind + (x.values && x.values.length ? '=' + x.values.map(v => v.value).sort().join('|') : ''), param: p.name, kind: x.kind, values: (x.values || []).map(v => v.value) });
    const fill = {};
    for (const [mid, r] of Object.entries(d.openbepByMilestone || {})) fill[mid] = { percent: r.overall.percent, real: r.overall.real, required: r.overall.required, wrong: r.overall.wrong, empty: r.overall.empty, typesPass: r.overall.typesPass, typesTotal: r.overall.typesTotal };
    return {
      version: meta.version, n: meta.n, date: meta.date, file: meta.file, route: meta.route, checked: meta.checked || null,
      fill, code: { fail: s.fail || 0, missingInfo: s['missing-info'] || 0, pass: s.pass || 0, decided: (s.fail || 0) + (s.pass || 0), outcome: d.code.summary.decision.outcome },
      zoning: (d.code.zoning || []).map(z => ({ rule: z.rule, check: z.check, result: z.result })),
      key: d.code.key ? { found: d.code.key.found, total: d.code.key.total } : null,
      fails, quality: qual
    };
  }

  // records: any order, possibly several per version (the latest check wins). plannedVersions: versions.json entries.
  function trend(records, plannedVersions) {
    const by = new Map();
    for (const r of records || []) { const o = by.get(r.version); if (!o || String(r.checked || '') >= String(o.checked || '')) by.set(r.version, r); }
    const planned = new Map((plannedVersions || []).map(v => [v.id, v]));
    // the milestone in force at each version: the last one versions.json names at or before it
    let inForce = null; const msAt = new Map();
    for (const v of [...(plannedVersions || [])].sort((a, b) => String(a.date).localeCompare(String(b.date)))) { if (v.milestone) inForce = v.milestone; msAt.set(v.id, inForce); }
    const ids = [...new Set([...planned.keys(), ...by.keys()])];
    const date = id => (by.get(id) || {}).date || (planned.get(id) || {}).date || '';
    ids.sort((a, b) => date(a).localeCompare(date(b)) || (parseInt(a.slice(1)) - parseInt(b.slice(1))));
    const versions = ids.map(id => ({ id, date: date(id), planned: planned.get(id) || null, milestone: msAt.get(id) || null, rec: by.get(id) || null }));
    const checked = versions.filter(v => v.rec);
    // life of each failure and each OpenBEP value problem over the checked versions
    const life = pick => {
      const m = new Map();
      checked.forEach((v, i) => { for (const x of pick(v.rec)) { let e = m.get(x.key); if (!e) m.set(x.key, e = { ...x, seen: [] }); e.seen.push(i); } });
      return [...m.values()].map(e => {
        const first = e.seen[0], last = e.seen[e.seen.length - 1];
        return { ...e, introduced: checked[first].id, fixed: last < checked.length - 1 ? checked[last + 1].id : null, open: last === checked.length - 1, versions: e.seen.map(i => checked[i].id), seen: undefined };
      }).sort((a, b) => Number(b.open) - Number(a.open) || ids.indexOf(a.introduced) - ids.indexOf(b.introduced) || a.key.localeCompare(b.key));
    };
    const fails = life(r => r.fails), quality = life(r => r.quality);
    // what changed from one checked version to the next
    checked.forEach((v, i) => {
      const p = i ? checked[i - 1].rec : null, r = v.rec;
      v.change = !p ? null : {
        newFails: fails.filter(f => f.introduced === v.id).length, fixedFails: fails.filter(f => f.fixed === v.id).length,
        newQuality: quality.filter(f => f.introduced === v.id).length, fixedQuality: quality.filter(f => f.fixed === v.id).length,
        moreCheckable: r.code.decided - p.code.decided
      };
      v.note = v.change && v.change.newFails > v.change.fixedFails && v.change.moreCheckable > 0 ? `More of the design is checkable (${v.change.moreCheckable} more results decided), so new failures show: not lost progress.` : null;
    });
    return { versions, fails, quality, checked: checked.length };
  }

  const api = { parseName, record, trend };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.OBCTrend = api;
})(typeof window !== 'undefined' ? window : globalThis);
