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
      return `<div class="row" data-sel="r${i}"><span class="dot s-${g.worst}"></span><span>${esc(g.title)}</span><span class="muted">${esc(g.article)}</span>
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
    const zon = (Z || []).map(z => `<div class="row"><span class="dot s-${z.result}"></span><span>${esc(z.check)}</span><span class="badge ${z.expected ? (z.matches ? 'ok' : 'no') : ''}">${esc(STATUS[z.result] || z.result)}${z.expected ? (z.matches ? ' · as expected' : ' · expected ' + esc(z.expected.result)) : ''}</span><span class="sub">${esc(z.why)}</span></div>`).join('');
    const rs = (project || {}).ruleset;
    return `
      <div class="decision ${esc(dec.outcome)}"><b>${esc(DECISION[dec.outcome] || dec.outcome)}</b>${esc(dec.reason)}</div>
      <div class="tiles">
        <div class="tile"><b>${s.fail || 0}</b><span>results fail</span></div>
        <div class="tile"><b>${s['missing-info'] || 0}</b><span>missing a fact</span></div>
        <div class="tile"><b>${s.pass || 0}</b><span>pass</span></div>
        <div class="tile"><b>${pc(S.decidedShare === null ? null : S.decidedShare * 100)}</b><span>of checkable results decided</span></div>
      </div>
      ${rs ? `<div class="note"><b>${esc(rs.ruleset_stack_label || rs.ruleset_stack)}</b><br>${esc(rs.gap || '')}</div>` : ''}
      ${K ? `<h3>Answer key: ${K.found} of ${K.total} expected results found${v.route ? ' (' + esc(v.route) + ' route)' : ''}</h3>
        <div class="wide">${bar(K.total ? 100 * K.found / K.total : 0, K.found === K.total ? 'pass' : 'fail', { label: 'Answer key found' })}</div>
        ${K.code.map((x, i) => item(x, i, 'k')).join('')}${K.params.map((x, i) => item(x, i, 'q')).join('')}
        ${K.offRoute ? `<div class="muted">${K.offRoute} expected item(s) can only show on the other export route.</div>` : ''}
        ${unexpected ? `<h3>Failures the answer key does not list (${K.unexpected.length})</h3>${unexpected}` : ''}` : ''}
      ${zon ? `<h3>Zoning (provisional: no ruleset encodes zoning yet)</h3>${zon}` : ''}
      <h3>Rules, worst first</h3>${rules || '<div class="muted">No rule could be checked.</div>'}
      ${facts ? `<h3>Facts that block a decision</h3><div class="muted">Fill these to turn "missing a fact" into pass or fail. Number = results waiting on it.</div>${facts}` : ''}
      ${K && K.probes.length ? `<h3>Probes: read these by hand</h3>${K.probes.map(p => `<div class="row"><span class="dot s-not-automated"></span><span>${esc(p.check)}</span><span></span><span class="sub">${esc(p.why)}</span></div>`).join('')}` : ''}
      ${K && K.cannotSee.length ? `<div class="muted">${K.cannotSee.map(c => esc((c.check || c.param || '') + ': ' + c.why)).join('<br>')}</div>` : ''}`;
  }

  const api = { openbep, code, bar, esc };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.OBCViews = api;
})(typeof window !== 'undefined' ? window : globalThis);
