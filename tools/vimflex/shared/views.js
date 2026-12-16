/* The two dashboards as HTML, from plain data, so tools/test_compliance_dashboards.js can render them in Node.
   openbep(v): v = { plan, project, result (openbepcheck evaluate), notInPlan (codeParamsNotInPlan) }
   code(v):    v = { project, summary (answerkey summarize), key (answerkey score), zoning, route, ruleset }
   Every clickable row carries data-sel="<list key>" and the page keeps the element lists in v.sel.
   Status is always shown as a word and a dot, never by colour alone. */
(function (root) {
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const pc = x => x === null || x === undefined ? '–' : Math.round(x) + ' %';
  const STATUS = { fail: 'Fails', 'missing-info': 'Missing a fact', pass: 'Passes', 'not-automated': 'Not automated', 'not-applicable': 'Not applicable' };
  const DECISION = { approve: 'Complies', refer: "Needs a person's review", incomplete: 'Missing information', reject: 'Does not comply' };

  // a 0-100 bar with an optional target tick and band; s = status class
  function bar(value, s, opts = {}) {
    const v = Math.max(0, Math.min(100, value ?? 0));
    const band = opts.band ? `<span class="band" style="left:${opts.band[0]}%;width:${opts.band[1] - opts.band[0]}%"></span>` : '';
    const tick = opts.target != null ? `<span class="tick" style="left:${opts.target}%" title="Target ${opts.target} %"></span>` : '';
    return `<span class="bar" role="img" aria-label="${esc(opts.label || '')} ${Math.round(v)} %">${band}<span class="fill f-${s}" style="width:${v}%"></span>${tick}</span>`;
  }

  function openbep(v) {
    const { plan, project, result: r, notInPlan } = v, sel = v.sel = {};
    const o = r.overall, t = r.milestone.targetPercent;
    const band = ((project || {}).targets || {}).openbep_parameters_filled;
    const lo = band ? band[0] * 100 : t, hi = band ? band[1] * 100 : t;
    const p = o.percent === null ? null : o.percent * 100;
    const state = p === null ? 'none' : p > hi + 0.5 ? 'above' : p >= lo - 0.5 ? 'in' : 'below';
    const stateText = { none: 'Nothing to check', above: `Above the ${lo}–${hi} % target`, in: `Within the ${lo}–${hi} % target`, below: `Below the ${lo} % target` }[state];
    const sClass = state === 'below' ? 'fail' : state === 'none' ? 'missing-info' : 'pass';
    const types = r.types.map((ty, i) => {
      sel['t' + i] = ty.elements;
      const s = ty.pass ? 'pass' : ty.fill >= t - 10 ? 'missing-info' : 'fail';
      return `<div class="row" data-sel="t${i}" title="${esc(ty.name)}: ${ty.fill} % (Builder score), ${ty.real} of ${ty.required} required values real">
        <span class="dot s-${s}"></span><span>${esc(ty.name)} <span class="muted">${ty.n}</span></span><span class="num">${ty.fill} %</span>
        <span class="wide">${bar(ty.fill, s, { target: t, label: ty.name })}</span></div>`;
    }).join('');
    const gaps = r.gaps.slice(0, 60).map((g, i) => {
      sel['g' + i] = [...g.failing.wrong, ...g.failing.empty];
      const what = !g.hasCol ? (g.notCheckable ? 'not checkable: ' + g.notCheckable : 'no such parameter in the model') : [g.empty ? g.empty + ' empty' : '', g.wrong ? g.wrong + ' wrong' : ''].filter(Boolean).join(' · ');
      const vals = g.values.length ? ' · found: ' + g.values.slice(0, 4).map(x => x.value + (x.count > 1 ? ' ×' + x.count : '')).join(', ') : '';
      return `<div class="row" data-sel="g${i}"><span class="dot s-${g.hasCol ? (g.ok >= t ? 'missing-info' : 'fail') : 'absent'}"></span>
        <span>${esc(g.label)}${g.grp ? ' <span class="tag">' + esc(g.grp) + '</span>' : ''}</span><span class="num">${g.ok} %</span>
        <span class="sub">${esc(g.typeName)} · ${esc(g.param || g.col || '')} · ${esc(what)}${esc(vals)}</span></div>`;
    }).join('');
    const nip = (notInPlan || []).map(x => `<div class="row"><span class="dot s-${x.state === 'filled' ? 'pass' : x.state === 'absent' ? 'absent' : 'missing-info'}"></span><span>${esc(x.param)}</span><span class="muted">${esc(x.part)}</span><span class="sub">${esc(x.use || '')}${x.inModel ? ` · filled on ${x.filled} of ${x.inModel}` : ''}</span></div>`).join('');
    const missing = r.missingFromModel.length ? `<div class="muted">Element types the plan requires that this model has none of: ${esc(r.missingFromModel.map(x => x.name).join(', '))}.</div>` : '';
    const unc = Object.entries(r.uncovered || {}).map(([k, n]) => `${n} × ${k}`).join('; ');
    return `
      <div class="hero s-${state}">
        <div class="big">${pc(p)}</div>
        <div><b>${esc(stateText)}</b><div class="muted">${o.real} of ${o.required} required values are real at ${esc(r.milestone.name)}${o.none ? ` (${o.none} allowed blank)` : ''}.</div></div>
        <div class="wide">${bar(p, sClass, { target: t, band: band ? [lo, hi] : null, label: 'Required values real' })}</div>
      </div>
      <div class="tiles">
        <div class="tile"><b>${o.typesPass}/${o.typesTotal}</b><span>element types at ${t} % or more</span></div>
        <div class="tile"><b>${o.empty}</b><span>values empty or missing</span></div>
        <div class="tile"><b>${o.wrong}</b><span>values wrong</span></div>
        <div class="tile"><b>${r.snapshotElements}</b><span>elements checked</span></div>
      </div>
      ${v.codeFill && v.codeFill.all.slots ? `<div class="note"><b>Code-check parameters: ${pc(100 * v.codeFill.all.filled / v.codeFill.all.slots)} filled</b> (${v.codeFill.all.filled} of ${v.codeFill.all.slots} slots${v.codeFill.reads.slots ? `; ${pc(100 * v.codeFill.reads.filled / v.codeFill.reads.slots)} of those the rules read` : ''}). This counts only the OpenBEP parameters the building code check uses. The score above counts everything the OpenBEP plan requires, built-in Revit values included (type mark, description, assembly code, IFC class, phase).</div>` : ''}
      <div class="muted">Plan: ${esc(plan.title)} · OpenBEP requirement file, milestone ${esc(r.milestone.id)} (target ${t} % per element type). Scored with OpenBEP's own evaluator, as the BEP Builder does.</div>
      <h3>By element type</h3>${types || '<div class="muted">No element of this model is in a category the plan names.</div>'}
      ${missing}
      <h3>Gaps: required values that are not real (${r.gaps.length})</h3>${gaps || '<div class="muted">Every required value is real.</div>'}
      ${r.gaps.length > 60 ? `<div class="muted">${r.gaps.length - 60} more; ask the obc_openbep_compliance tool for all of them.</div>` : ''}
      ${nip ? `<h3>Read by the code check, not required by the plan</h3><div class="muted">The building code check needs these OpenBEP parameters, but the plan does not ask for them at this milestone, so the score above cannot see them.</div>${nip}` : ''}
      ${unc ? `<div class="muted">Not covered by any element type of the plan: ${esc(unc)}.</div>` : ''}`;
  }

  function code(v) {
    const { summary: S, key: K, zoning: Z, project } = v, sel = v.sel = {};
    const dec = S.decision, s = S.summary;
    const rules = S.rules.map((g, i) => {
      const bad = g.results.filter(x => x.status !== 'pass'); sel['r' + i] = (bad.length ? bad : g.results).map(x => x.element);
      const detail = g.results.filter(x => x.status === 'fail').slice(0, 6).map(x => `${esc(x.where)}${x.checks.length ? ': ' + x.checks.map(c => `${esc(c.fact)} ${esc(c.actual)}${c.unit ? ' ' + esc(c.unit) : ''}, needs ${esc(c.required)}`).join('; ') : ''}`).join('<br>');
      const needs = [...new Set(g.results.flatMap(x => x.missing))];
      return `<div class="row" data-sel="r${i}"><span class="dot s-${g.worst}"></span><span>${esc(g.title)}${g.amended ? '<span class="tag">changed here: refer</span>' : ''}</span><span class="muted">${esc(g.article)}</span>
        <span class="sub">${['fail', 'missing-info', 'pass'].filter(k => g.counts[k]).map(k => g.counts[k] + ' ' + STATUS[k].toLowerCase()).join(' · ')}${needs.length ? ' · needs ' + esc(needs.join(', ')) : ''}${detail ? '<br>' + detail : ''}</span></div>`;
    }).join('');
    const facts = S.blockingFacts.slice(0, 12).map(f => `<div class="row"><span class="dot s-missing-info"></span><span>${esc(f.fact)}</span><span class="num">${f.results}</span><span class="sub">${esc(f.rules.join(', '))}</span></div>`).join('');
    const item = (x, i, kind) => {
      sel[kind + i] = x.elements || [];
      const label = kind === 'k' ? `${esc(x.check || x.rule)}${x.where ? ' · ' + esc(x.where) : x.where_has ? ' · ' + esc(x.where_has) : ''}` : `${esc(x.param)} ${esc(x.kind)}${x.value ? ' "' + esc(x.value) + '"' : ''}`;
      const got = kind === 'k' ? ` · expected ${esc(x.result)}, got ${esc(x.got.join(', ') || 'no result')}` : '';
      return `<div class="row" data-sel="${kind}${i}"><span class="dot s-${x.found ? 'pass' : 'fail'}"></span><span>${label}</span><span class="badge ${x.found ? 'ok' : 'no'}">${x.found ? 'found' : 'missed'}</span><span class="sub">${esc(x.why || '')}${got}</span></div>`;
    };
    const unexpected = K ? K.unexpected.slice(0, 20).map((x, i) => { sel['u' + i] = [x.element]; return `<div class="row" data-sel="u${i}"><span class="dot s-fail"></span><span>${esc(x.rule)}</span><span class="muted">${esc(x.where)}</span><span class="sub">Fails, and the answer key does not list it: a new finding or a checker bug.</span></div>`; }).join('') : '';
    const zon = (Z || []).map(z => `<div class="row"><span class="dot s-${z.result}"></span><span>${esc(z.check)}${z.engine ? '' : '<span class="tag">provisional</span>'}</span><span class="badge ${z.expected ? (z.matches ? 'ok' : 'no') : ''}">${esc(STATUS[z.result] || z.result)}${z.expected ? (z.matches ? ' · as expected' : ' · expected ' + esc(z.expected.result)) : ''}</span><span class="sub">${esc(z.why)}</span></div>`).join('');
    const rs = (project || {}).ruleset;
    return `
      <div class="decision ${esc(dec.outcome)}"><b>${esc(DECISION[dec.outcome] || dec.outcome)}</b>${esc(dec.reason)}</div>
      ${(s.fail || 0) ? `<div class="controls"><button class="tour" data-tour="1">Tour the failures (${s.fail})</button><span class="muted" id="tour-caption"></span></div>` : ''}
      <div class="tiles">
        <div class="tile"><b>${s.fail || 0}</b><span>results fail</span></div>
        <div class="tile"><b>${s['missing-info'] || 0}</b><span>missing a fact</span></div>
        <div class="tile"><b>${s.pass || 0}</b><span>pass</span></div>
        <div class="tile"><b>${pc(S.decidedShare === null ? null : S.decidedShare * 100)}</b><span>of checkable results decided</span></div>
      </div>
      ${(v.notes || []).length ? `<div class="note">${v.notes.map(esc).join('<br>')}</div>` : ''}
      ${rs ? `<div class="note"><b>${esc(rs.ruleset_stack_label || rs.ruleset_stack)}</b><br>${esc(rs.gap || '')}</div>` : ''}
      ${K ? `<h3>Answer key${v.keyFor ? ' for ' + esc(v.keyFor) : ''}: ${K.found} of ${K.total} expected results found${v.route ? ' (' + esc(v.route) + ' route)' : ''}</h3>
        <div class="wide">${bar(K.total ? 100 * K.found / K.total : 0, K.found === K.total ? 'pass' : 'fail', { label: 'Answer key found' })}</div>
        ${K.code.map((x, i) => item(x, i, 'k')).join('')}${K.params.map((x, i) => item(x, i, 'q')).join('')}
        ${K.offRoute ? `<div class="muted">${K.offRoute} expected item(s) can only show on the other export route.</div>` : ''}
        ${unexpected ? `<h3>Failures the answer key does not list (${K.unexpected.length})</h3>${unexpected}` : ''}` : ''}
      ${zon ? `<h3>Zoning</h3>${(Z || []).some(z => !z.engine) ? '<div class="muted">Rows marked provisional are the dashboard\'s own checks from the project file\'s zone limits; the others come from the zoning ruleset.</div>' : ''}${zon}` : ''}
      ${(v.values || []).length ? (() => { const pv = v.values, n = st => pv.filter(x => x.state === st).length; return `<h3>Project values: plan vs model (${n('match')} match · ${n('differs')} differ · ${n('missing')} missing)</h3>${pv.filter(x => x.state !== 'match').concat(pv.filter(x => x.state === 'match')).map(x => `<div class="row"><span class="dot s-${x.state === 'match' ? 'pass' : x.state === 'differs' ? 'fail' : 'missing-info'}"></span><span>${esc(x.name)}</span><span class="badge ${x.state === 'match' ? 'ok' : 'no'}">${esc(x.state)}</span><span class="sub">plan ${esc(x.plan)}${x.unit ? ' ' + esc(x.unit) : ''} · model ${x.model === null ? '–' : esc(x.modelValue !== undefined ? x.modelValue : x.model)}${x.modelValue !== undefined && x.unit ? ' ' + esc(x.unit) : ''}${x.note ? ' · ' + esc(x.note) : ''}</span></div>`).join('')}`; })() : ''}
      <h3>Rules, worst first</h3>${rules || '<div class="muted">No rule could be checked.</div>'}
      ${facts ? `<h3>Facts that block a decision</h3><div class="muted">Fill these to turn "missing a fact" into pass or fail. Number = results waiting on it.</div>${facts}` : ''}
      ${K && K.probes.length ? `<h3>Probes: read these by hand</h3>${K.probes.map(p => `<div class="row"><span class="dot s-not-automated"></span><span>${esc(p.check)}</span><span></span><span class="sub">${esc(p.why)}</span></div>`).join('')}` : ''}
      ${K && K.cannotSee.length ? `<div class="muted">${K.cannotSee.map(c => esc((c.check || c.param || '') + ': ' + c.why)).join('<br>')}</div>` : ''}`;
  }


  // small line chart, 0-100, one point per version; planned values as hollow markers. pts: [{ x label, y|null, plan|null, tip }]
  function line(pts, opts = {}) {
    const W = 300, H = 120, L = 30, R = 8, T = 8, B = 22, n = Math.max(pts.length, 1);
    const X = i => L + (n === 1 ? (W - L - R) / 2 : i * (W - L - R) / (n - 1)), Y = y => T + (100 - y) * (H - T - B) / 100;
    const grid = [0, 50, 100].map(g => `<line class="grid" x1="${L}" x2="${W - R}" y1="${Y(g)}" y2="${Y(g)}"/><text class="ax" x="${L - 4}" y="${Y(g) + 3}" text-anchor="end">${g}</text>`).join('');
    const band = opts.band ? `<rect class="bandr" x="${L}" width="${W - L - R}" y="${Y(opts.band[1])}" height="${Y(opts.band[0]) - Y(opts.band[1])}"><title>Target ${opts.band[0]}–${opts.band[1]} %</title></rect>` : '';
    const seg = []; let cur = [];
    pts.forEach((p, i) => { if (p.y == null) { if (cur.length) seg.push(cur); cur = []; } else cur.push(`${X(i)},${Y(p.y)}`); }); if (cur.length) seg.push(cur);
    const lines = seg.map(s => `<polyline class="ln" points="${s.join(' ')}"/>`).join('');
    const plan = pts.map((p, i) => p.plan == null ? '' : `<circle class="plan" cx="${X(i)}" cy="${Y(p.plan)}" r="4"><title>${esc(p.x)}: planned ${Math.round(p.plan)} %</title></circle>`).join('');
    const dots = pts.map((p, i) => p.y == null ? '' : `<circle class="pt" cx="${X(i)}" cy="${Y(p.y)}" r="4"><title>${esc(p.tip || p.x + ': ' + Math.round(p.y) + ' %')}</title></circle><text class="lab" x="${X(i)}" y="${Y(p.y) - 7}" text-anchor="middle">${Math.round(p.y)}</text>`).join('');
    const xs = pts.map((p, i) => `<text class="ax" x="${X(i)}" y="${H - 6}" text-anchor="middle">${esc(p.x)}</text>`).join('');
    return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(opts.label || '')}">${band}${grid}${lines}${plan}${dots}${xs}</svg>`;
  }

  // bars per version (counts). pts: [{ x, y|null, tip }]
  function bars(pts, opts = {}) {
    const W = 300, H = 110, L = 30, R = 8, T = 12, B = 22, n = Math.max(pts.length, 1), max = Math.max(1, ...pts.map(p => p.y || 0));
    const bw = Math.min(28, (W - L - R) / n - 6), X = i => L + (i + 0.5) * (W - L - R) / n, Y = y => T + (max - y) * (H - T - B) / max;
    const out = pts.map((p, i) => p.y == null ? `<text class="ax" x="${X(i)}" y="${H - B - 4}" text-anchor="middle">–</text>` : `<rect class="br f-${opts.cls || 'fail'}" x="${X(i) - bw / 2}" y="${Y(p.y)}" width="${bw}" height="${Math.max(0, H - B - Y(p.y))}" rx="3"><title>${esc(p.tip || p.x + ': ' + p.y)}</title></rect><text class="lab" x="${X(i)}" y="${Y(p.y) - 3}" text-anchor="middle">${p.y}</text>`).join('');
    const xs = pts.map((p, i) => `<text class="ax" x="${X(i)}" y="${H - 6}" text-anchor="middle">${esc(p.x)}</text>`).join('');
    return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(opts.label || '')}"><line class="grid" x1="${L}" x2="${W - R}" y1="${H - B}" y2="${H - B}"/>${out}${xs}</svg>`;
  }

  // v = { trend (trend.js), milestone, band: [lo, hi] in %, current: version id }
  function versions(v) {
    const { trend: t, milestone: mid } = v, sel = v.sel = {};
    if (!t.versions.length) return '<div class="muted">No versions yet. Open a version named like mtl_triplex_V1_2027-04-23.vim; each version you open is kept here.</div>';
    const fillPts = t.versions.map(x => { const f = x.rec && x.rec.fill[mid]; return { x: x.id, y: f && f.percent != null ? f.percent * 100 : null, plan: x.planned && x.planned.openbep_fill != null ? x.planned.openbep_fill * 100 : null, tip: f ? `${x.id} ${x.date}: ${Math.round(f.percent * 100)} % (${f.real}/${f.required}), ${f.wrong} wrong, ${f.empty} empty` : null }; });
    const failPts = t.versions.map(x => ({ x: x.id, y: x.rec ? x.rec.code.fail : null, tip: x.rec ? `${x.id}: ${x.rec.code.fail} fail, ${x.rec.code.missingInfo} missing a fact, ${x.rec.code.decided} decided` : null }));
    const decPts = t.versions.map(x => ({ x: x.id, y: x.rec ? x.rec.code.decided : null }));
    const zrules = [...new Set(t.versions.flatMap(x => x.rec ? x.rec.zoning.map(z => z.rule) : []))];
    const zcheck = r => { for (const x of t.versions) { const z = x.rec && x.rec.zoning.find(z => z.rule === r); if (z) return z.check; } return r; };
    const zgrid = zrules.length ? `<table class="grid-t"><tr><th></th>${t.versions.map(x => `<th>${esc(x.id)}</th>`).join('')}</tr>${zrules.map(r => `<tr><td>${esc(zcheck(r))}</td>${t.versions.map(x => { const z = x.rec && x.rec.zoning.find(z => z.rule === r); return `<td>${z ? `<span class="dot s-${z.result}" title="${esc(z.result)}"></span>` : '–'}</td>`; }).join('')}</tr>`).join('')}</table>` : '';
    const rows = t.versions.map(x => {
      const r = x.rec, f = r && r.fill[mid], c = x.change;
      return `<tr${x.id === v.current ? ' class="cur"' : ''}><td><b>${esc(x.id)}</b><div class="muted">${esc(x.date)}${x.milestone ? ' · ' + esc(x.milestone) : ''}</div></td>
        <td class="num">${f ? Math.round(f.percent * 100) + ' %' : '–'}${x.planned && x.planned.openbep_fill != null ? `<div class="muted">plan ${Math.round(x.planned.openbep_fill * 100)} %</div>` : ''}</td>
        <td class="num">${r ? r.code.fail : '–'}${c ? `<div class="muted">+${c.newFails} / −${c.fixedFails}</div>` : ''}</td>
        <td class="num">${r && r.key ? r.key.found + '/' + r.key.total : '–'}</td>
        <td>${r ? '' : '<span class="muted">not checked yet</span>'}${x.note ? `<div class="muted">${esc(x.note)}</div>` : ''}${x.planned && x.planned.story ? `<div class="muted">${esc(x.planned.story)}</div>` : ''}</td></tr>`;
    }).join('');
    const life = (list, kind) => list.slice(0, 40).map((e, i) => `<div class="row"><span class="dot s-${e.open ? 'fail' : 'pass'}"></span>
      <span>${kind === 'f' ? esc(e.title) + ' <span class="muted">' + esc(e.where) + '</span>' : esc(e.param) + ' <span class="muted">' + esc(e.kind) + (e.values.length ? ' "' + esc(e.values.slice(0, 3).join('", "')) + '"' : '') + '</span>'}</span>
      <span class="badge ${e.open ? 'no' : 'ok'}">${e.open ? 'open' : 'fixed in ' + esc(e.fixed)}</span>
      <span class="sub">introduced in ${esc(e.introduced)} · present in ${esc(e.versions.join(', '))}</span></div>`).join('');
    return `
      <div class="muted">${t.checked} of ${t.versions.length} versions checked · OpenBEP fill at ${esc(mid)}. Each version you open in VIM Flex is added here.</div>
      <h3>OpenBEP fill per version</h3>${line(fillPts, { band: v.band, label: 'OpenBEP fill per version' })}
      <div class="legend"><span><i class="lg-pt"></i>measured</span><span><i class="lg-plan"></i>planned (versions.json)</span>${v.band ? '<span><i class="lg-band"></i>target</span>' : ''}</div>
      <h3>Code results that fail, per version</h3>${bars(failPts, { label: 'Failing code results per version' })}
      <h3>Code results decided (pass or fail), per version</h3>${bars(decPts, { cls: 'pass', label: 'Decided code results per version' })}
      ${zgrid ? `<h3>Zoning per version</h3>${zgrid}` : ''}
      <h3>Versions</h3><table class="vt"><tr><th>Version</th><th>Fill</th><th>Fails</th><th>Key</th><th></th></tr>${rows}</table>
      <h3>Code failures: introduced and fixed (${t.fails.length})</h3>${life(t.fails, 'f') || '<div class="muted">None.</div>'}
      <h3>OpenBEP value problems: introduced and fixed (${t.quality.length})</h3>${life(t.quality, 'q') || '<div class="muted">None.</div>'}`;
  }

  const api = { openbep, code, versions, bar, line, bars, esc };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.OBCViews = api;
})(typeof window !== 'undefined' ? window : globalThis);
