/* Building code review: the issue list, the undecided list and the issue detail, as HTML from issues.js data.
   The issue detail has an empty <div id="slot-2d"> for a 2D plan or section view (see BuildingCodeReview/README.md).
   Clickable things carry data-filter="fail|undecided|pass", data-issue="<i>", data-fact="<i>", data-back, data-prev, data-next, data-play. */
(function (root) {
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const DECISION = { approve: 'Complies', refer: "Needs a person's review", incomplete: 'Missing information', reject: 'Does not comply' };
  const v = (x, u) => x === true ? 'yes' : x === false ? 'no' : x === null || x === undefined ? '–' : Array.isArray(x) ? x.join(', ') : String(x) + (u ? ' ' + u : '');

  function header(m, ui) {
    const s = m.summary, f = ui.filter || 'fail';
    const chip = (k, n, l) => `<button class="chip f-${k}${f === k ? ' on' : ''}" data-filter="${k}"><b>${n}</b> ${l}</button>`;
    return `<div class="verdict ${esc(m.decision.outcome)}"><b>${esc(DECISION[m.decision.outcome] || m.decision.outcome)}</b><span>${esc(m.decision.reason)}</span></div>
      <div class="chips">${chip('fail', s.fail || 0, 'fail')}${chip('undecided', s['missing-info'] || 0, "can't be decided")}${chip('pass', s.pass || 0, 'pass')}</div>
      <div class="muted">${esc(m.scope)}</div>`;
  }

  function list(m, ui = {}) {
    const f = ui.filter || 'fail';
    let body = '';
    if (f === 'fail') {
      let i = 0;
      body = m.topics.map(t => `<h3>${esc(t.title)} <span class="muted">${t.issues.length}</span></h3>${t.issues.map(x => `<button class="issue" data-issue="${i++}"><span class="dot c-low"></span><span>${esc(x.sentence)}${x.changedHere ? ' <span class="tag">changed in Quebec</span>' : ''}</span><span class="muted">${esc(x.article)}</span></button>`).join('')}`).join('') || '<div class="muted">No check fails.</div>';
      if (m.zoning.length) body += `<h3>Zoning</h3>${m.zoning.map(z => `<div class="line"><span class="dot c-${z.result === 'pass' ? 'ok' : z.result === 'fail' ? 'low' : 'part'}"></span><span>${esc(z.check)}: ${esc(z.why)}</span></div>`).join('')}`;
    } else if (f === 'undecided') {
      body = `<div class="muted">Each line is a fact the model does not give. Filling it lets these checks decide.</div>` + m.undecided.map((x, i) => `<button class="issue" data-fact="${i}"><span class="dot c-part"></span><span><b>${esc(x.label)}</b> · blocks ${x.checks} check${x.checks > 1 ? 's' : ''}<br><span class="muted">${esc(x.where.slice(0, 4).join(', '))}${x.where.length > 4 ? ' and ' + (x.where.length - 4) + ' more' : ''}</span></span><span></span></button>`).join('')
        + (m.projectMissing ? `<div class="muted">${m.projectMissing} project fact${m.projectMissing > 1 ? 's' : ''} from the project file ${m.projectMissing > 1 ? 'are' : 'is'} not in the model: ${esc(m.projectMissingNames.join(', '))}.</div>` : '');
    } else {
      body = m.passing.map(p => `<div class="line"><span class="dot c-ok"></span><span>${esc(p.title)} <span class="muted">${p.n}</span></span><span class="muted">${esc(p.article)}</span></div>`).join('') || '<div class="muted">Nothing passes yet.</div>';
    }
    return header(m, ui) + body;
  }

  function detail(m, i, ui = {}) {
    const all = m.topics.flatMap(t => t.issues), x = all[i]; if (!x) return list(m, ui);
    return `<div class="nav"><button class="back" data-back>‹ All issues</button><span class="muted">${i + 1} of ${all.length}</span><button data-prev ${i ? '' : 'disabled'}>Previous</button><button data-next ${i < all.length - 1 ? '' : 'disabled'}>Next</button><button data-play>${ui.playing ? 'Stop' : 'Play all'}</button></div>
      <div class="muted">${esc(x.topicTitle)}</div><h2>${esc(x.sentence)}</h2>
      <div class="slot-2d" id="slot-2d" data-element="${esc(x.element)}"></div>
      <div class="kv">${esc(x.title)} · ${esc(x.code)} ${esc(x.article)}${x.changedHere ? ' · <b>Quebec changes this article</b>: a person must confirm' : ''}</div>
      ${x.read.length ? `<table class="et"><thead><tr><th>What was checked</th><th>Found</th><th>Required</th></tr></thead><tbody>${x.read.map(r => `<tr class="${r.ok === false ? 's-wrong' : ''}"><td>${esc(r.label)}${r.from ? `<div class="muted">${esc(r.from)}</div>` : ''}</td><td>${esc(v(r.actual, r.unit))}</td><td>${esc((r.test === 'min' ? 'at least ' : r.test === 'max' ? 'at most ' : '') + v(r.required, r.unit))}</td></tr>`).join('')}</tbody></table>` : ''}
      ${x.plain ? `<h3>The rule</h3><p class="plain">${esc(x.plain)}</p>` : ''}`;
  }

  function factDetail(m, i, ui = {}) {
    const x = m.undecided[i]; if (!x) return list(m, ui);
    return `<button class="back" data-back>‹ Can't be decided</button><h2>${esc(x.label)}</h2>${x.help ? `<p class="plain">${esc(x.help)}</p>` : ''}
      <div class="kv">Blocks ${x.checks} check${x.checks > 1 ? 's' : ''}: ${esc(x.rules.join(', '))}</div>
      <h3>Where</h3>${x.where.map(w => `<div class="line"><span class="dot c-part"></span><span>${esc(w)}</span></div>`).join('')}`;
  }

  const api = { list, detail, factDetail, esc };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.OBCReviewViews = api;
})(typeof window !== 'undefined' ? window : globalThis);
