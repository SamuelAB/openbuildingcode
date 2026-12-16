/* Model data check (OpenBEP): the overview grid and the parameter detail, as HTML from datacheck.js data.
   Clickable things carry data-cell="<type>|<key>", data-bucket="<i>", data-row="<element>", data-back, data-sort="<col>". */
(function (root) {
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const pc = x => x === null || x === undefined ? '–' : Math.round(100 * x) + ' %';
  const cls = (share, target) => share === null ? 'na' : share >= target ? 'ok' : share >= target / 2 ? 'part' : 'low';

  function meter(share, target, label) {
    const v = share === null ? 0 : Math.round(100 * share);
    return `<div class="meter" role="img" aria-label="${esc(label)} ${v} %"><span class="fill c-${cls(share, target / 100)}" style="width:${v}%"></span><span class="tick" style="left:${target}%" title="Target ${target} %"></span></div>`;
  }

  function overview(o, ui = {}) {
    const t = o.milestone.targetPercent, T = t / 100;
    const rows = o.types.map(ty => {
      const cells = ty.cells.map((c, i) => `${c.export && (i === 0 || !ty.cells[i - 1].export) ? '<span class="sep" title="Export settings"></span>' : ''}<button class="cell c-${c.inModel || c.share ? cls(c.share, T) : 'absent'}" data-cell="${esc(ty.id + '|' + c.key)}" title="${esc(c.label)} · ${pc(c.share)}${c.field ? ' · Revit: ' + esc(c.field) : ''}${!c.inModel ? ' · not in the model' : ''}"></button>`).join('');
      return `<div class="trow"><div class="tname"><b>${esc(ty.name)}</b> <span class="muted">${ty.n}</span></div><div class="tval">${pc(ty.design.share)}</div><div class="cells">${cells}</div></div>`;
    }).join('');
    return `
      <div class="headline"><b>${pc(o.design.share)}</b> of the design data the OpenBEP plan requires is filled for <b>${esc(o.milestone.name)}</b>. Target ${t} %.</div>
      <div class="meters">
        <div><span>Design data</span><b>${pc(o.design.share)}</b>${meter(o.design.share, t, 'Design data')}<span class="muted">${o.design.real} of ${o.design.n} values</span></div>
        <div><span>Export settings</span><b>${pc(o.exportSettings.share)}</b>${meter(o.exportSettings.share, t, 'Export settings')}<span class="muted">IFC category, phase, cost code, type mark</span></div>
      </div>
      <div class="legend"><span><i class="c-ok"></i>${t} % or more</span><span><i class="c-part"></i>partly filled</span><span><i class="c-low"></i>mostly empty</span><span><i class="c-absent"></i>not in the model</span></div>
      <div class="muted">One square per value the plan asks for; the squares after the bar are export settings. Click a square to see its values.</div>
      <div class="grid">${rows || '<div class="muted">No element of this model is of a type the plan names.</div>'}</div>
      ${o.missingFromModel.length ? `<div class="muted">The plan also names ${esc(o.missingFromModel.map(x => x.name).join(', '))}; this model has none.</div>` : ''}`;
  }

  function detail(d, ui = {}) {
    const f = String(ui.filter || '').toLowerCase(), sort = ui.sort || 'state';
    const ST = { real: 'filled', wrong: 'not allowed', empty: 'empty', none: 'not needed' };
    const order = { wrong: 0, empty: 1, real: 2, none: 3 };
    let rows = d.rows.filter(r => !f || [r.name, r.mark, r.level, r.value, r.id].some(x => String(x ?? '').toLowerCase().includes(f)));
    rows = rows.slice().sort((a, b) => sort === 'state' ? order[a.state] - order[b.state] || String(a.value).localeCompare(String(b.value)) : String(a[sort] ?? '').localeCompare(String(b[sort] ?? ''), undefined, { numeric: true }));
    const buckets = d.buckets.map((b, i) => `<button class="bucket" data-bucket="${i}"><span class="dot c-${b.state === 'real' ? 'ok' : b.state === 'wrong' ? 'low' : b.state === 'empty' ? 'part' : 'na'}"></span><span>${b.state === 'empty' ? '<i>empty</i>' : b.state === 'none' ? '<i>not needed</i>' : esc(b.value) + (b.state === 'wrong' ? ' <span class="tag bad">not allowed</span>' : '')}</span><span class="num">${b.elements.length}</span></button>`).join('');
    const th = (k, l) => `<th data-sort="${k}"${sort === k ? ' class="on"' : ''}>${l}</th>`;
    return `
      <button class="back" data-back>‹ All element types</button>
      <div class="dhead"><div class="muted">${esc(d.type.name)}${d.export ? ' · export setting' : ''}</div><h2>${esc(d.label)}</h2>
        <div class="muted">${d.field ? 'Revit: ' + esc(d.field) : ''}${!d.inModel ? ` · <b>not in the model</b>${d.notCheckable ? ' (' + esc(d.notCheckable) + ')' : ''}` : ''}</div></div>
      <div class="kv"><b>${pc(d.share)}</b> filled · ${d.real} of ${d.n}${d.empty ? ` · ${d.empty} empty` : ''}${d.wrong ? ` · ${d.wrong} not allowed` : ''}</div>
      <h3>Values in the model</h3><div class="buckets">${buckets}</div>
      <h3>Elements (${rows.length})</h3>
      <input class="filter" data-filter placeholder="Filter by name, mark, level or value" value="${esc(ui.filter || '')}">
      <table class="et"><thead><tr>${th('name', 'Type')}${th('mark', 'Mark')}${th('level', 'Level')}${th('value', 'Value')}${th('state', 'State')}</tr></thead><tbody>
      ${rows.slice(0, 400).map(r => `<tr data-row="${r.element}" class="s-${r.state}"><td>${esc(r.name)}</td><td>${esc(r.mark)}</td><td>${esc(r.level)}</td><td>${r.state === 'empty' ? '<i class="muted">empty</i>' : esc(r.value)}</td><td>${ST[r.state]}</td></tr>`).join('')}
      </tbody></table>${rows.length > 400 ? `<div class="muted">First 400 of ${rows.length}; filter to narrow.</div>` : ''}`;
  }

  function tabs(ui) {
    const t = ui.tab || 'results';
    return `<div class="tabs" role="tablist"><button role="tab" data-tab="results" aria-selected="${t === 'results'}">Results</button><button role="tab" data-tab="plan" aria-selected="${t === 'plan'}">The OpenBEP plan</button></div>`;
  }

  function plan(s) {
    const band = s.band ? `${Math.round(s.band[0] * 100)} to ${Math.round(s.band[1] * 100)} %` : null;
    return `
      <div class="muted">The plan</div><h2>${esc(s.name)}</h2>
      <p class="plain">An OpenBEP plan says which information the model must hold, for which elements, by which stage of the project. This dashboard checks the model against it.</p>
      <div class="kv">${band ? `Project target: <b>${band}</b> of the required values filled at <b>${esc((s.milestones.find(m => m.id === s.projectMilestone) || {}).name || s.projectMilestone)}</b>. ` : ''}Made with the OpenBEP BEP Builder${s.builderVersion ? ' ' + esc(s.builderVersion) : ''}; requirement file ${esc(s.file)}.</div>
      <h3>Stages</h3>
      ${s.milestones.map(m => `<div class="line"><span class="dot ${m.current ? 'c-ok' : 'c-na'}"></span><span>${m.current ? '<b>' + esc(m.name) + '</b> (shown)' : esc(m.name)}</span><span class="muted">${m.target} % filled</span></div>`).join('')}
      <h3>What it asks for at ${esc(s.milestone.name)} <span class="muted">${s.requirements} values on ${s.types.length} element types</span></h3>
      ${s.types.map(t => `<div class="ptype"><div><b>${esc(t.name)}</b> <span class="muted">${t.inModel ? t.inModel + ' in the model' : 'none in the model'}</span></div>
        <div class="plain">${t.design.map(q => esc(q.label)).join(' · ') || '<i class="muted">no design data</i>'}</div>
        ${t.exportSettings.length ? `<div class="muted">Export settings: ${t.exportSettings.map(q => esc(q.label)).join(' · ')}</div>` : ''}</div>`).join('')}`;
  }

  const api = { overview, detail, plan, tabs, esc };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.OBCDataViews = api;
})(typeof window !== 'undefined' ? window : globalThis);
