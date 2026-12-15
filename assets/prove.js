/* Prove it another way: the goals map and the ranked gaps.
   Reads data/code/objectives.json (goals, functional statements, and the articles the code attributes to each)
   and data/proof-tools.json (what software can prove each goal today). */
(function () {
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const STATUS = {
    solved: { label: 'Solved: software is already accepted', cls: 'st-solved' },
    tools: { label: 'Tools exist, with gaps in access or inputs', cls: 'st-tools' },
    partial: { label: 'The code has a method, no tool', cls: 'st-partial' },
    gap: { label: 'Gap: no way to prove it today', cls: 'st-gap' },
    na: { label: 'Proven by product tests, not software', cls: 'st-na' }
  };
  const PART = { 2: 'farm buildings', 3: 'large buildings: fire and escape', 4: 'structure', 5: 'walls and roofs against weather', 6: 'heating and ventilation', 7: 'plumbing', 8: 'construction sites', 9: 'houses and small buildings' };
  const dots = n => '<span class="gm-dots" aria-label="' + n + ' of 5">' + [1, 2, 3, 4, 5].map(i => `<i class="${i <= n ? 'on' : ''}"></i>`).join('') + '</span>';
  const kind = k => ({ open: 'open source', free: 'free', commercial: 'commercial', method: 'hand method', test: 'testing', mixed: 'several' }[k] || k);

  Promise.all([fetch('data/code/objectives.json').then(r => r.json()), fetch('data/proof-tools.json').then(r => r.json())]).then(([O, T]) => {
    const areaOf = {};
    T.areas.slice().sort((a, b) => a.rank - b.rank).forEach(a => a.objectives.forEach(o => { (areaOf[o] = areaOf[o] || []).push(a); }));
    const fsName = Object.fromEntries(O.functions.map(f => [f.id, f.does]));
    document.getElementById('gm-count').textContent = O.stats.articles_with_attributions.toLocaleString('en-CA');
    document.getElementById('gm-legend').innerHTML = Object.entries(STATUS).map(([k, v]) => `<span><i class="${v.cls}"></i>${esc(v.label)}</span>`).join('');

    // goals map: one band per group, one square per goal that has articles
    const leaf = O.objectives.filter(o => (o.level === 'sub' || o.risk) && o.articles > 0);
    const max = Math.max(...leaf.map(o => o.articles));
    const parents = Object.fromEntries(O.objectives.filter(o => o.level === 'objective').map(o => [o.id, o]));
    const map = document.getElementById('goal-map');
    map.innerHTML = O.groups.map(g => {
      const items = leaf.filter(o => o.group === g.id).sort((a, b) => b.articles - a.articles);
      if (!items.length) return '';
      return `<section class="gm-group"><h3>${esc(g.name)}</h3><p class="fine">${esc(g.goal)}</p><div class="gm-tiles">` + items.map(o => {
        const a = (areaOf[o.id] || [])[0], st = a ? a.status : 'na', s = Math.round(68 + 82 * Math.sqrt(o.articles / max));
        const par = parents[o.parent || o.id];
        return `<button type="button" class="gm-tile ${STATUS[st].cls}" style="width:${s}px;height:${s}px" data-id="${o.id}" aria-label="${esc((par ? par.name + ': ' : '') + o.risk)}, ${o.articles} articles, ${esc(STATUS[st].label)}"><b>${o.articles}</b><span>${esc(o.risk)}</span></button>`;
      }).join('') + '</div></section>';
    }).join('');

    const panel = document.getElementById('gm-panel');
    function show(id, scroll) {
      const o = O.objectives.find(x => x.id === id), par = parents[o.parent || o.id], areas = areaOf[id] || [];
      // functional statements most often paired with this goal
      const fc = {}; let arts = [];
      for (const [num, a] of Object.entries(O.articles)) if (a.o.includes(id)) { arts.push([num, a.t]); a.f.forEach(f => fc[f] = (fc[f] || 0) + 1); }
      const topF = Object.entries(fc).sort((a, b) => b[1] - a[1]).slice(0, 4);
      const parts = Object.entries(o.by_part || {}).map(([p, n]) => `${n} in Part ${p} (${PART[p] || ''})`).join(', ');
      const sample = arts.filter(a => a[0].startsWith('9.') || a[0].startsWith('3.')).slice(0, 8);
      panel.hidden = false;
      panel.innerHTML = `<p class="lbl">${esc(par ? par.name : '')} <span class="fine">code reference ${esc(id)}</span></p>
        <h3>Protects people from: ${esc(o.risk)}</h3>
        <p>${o.articles} articles serve this goal: ${esc(parts)}.</p>
        ${topF.length ? `<p class="fine">How the rules do it: ${topF.map(([f, n]) => `${esc(fsName[f])} <span class="fine">(${n})</span>`).join(' · ')}</p>` : ''}
        ${sample.length ? `<p class="fine">For example: ${sample.map(([n, t]) => `${esc(n)} ${esc(t)}`).join('; ')}.</p>` : ''}
        ${areas.map(a => `<div class="gm-area"><p><span class="gm-chip ${STATUS[a.status].cls}"></span><b>${esc(a.name)}</b>: ${esc(a.status_label)}</p>
          ${a.tools.length ? `<ul>${a.tools.map(t => `<li><b>${t.url ? `<a href="${esc(t.url)}">${esc(t.name)}</a>` : esc(t.name)}</b> <span class="fine">${esc(kind(t.kind))}${t.by && t.by !== t.kind ? ', ' + esc(t.by) : ''}</span><br>${esc(t.validation)}</li>`).join('')}</ul>` : ''}
          ${a.validation_standard ? `<p class="fine">Validation standard: ${a.validation_url ? `<a href="${esc(a.validation_url)}">${esc(a.validation_standard)}</a>` : esc(a.validation_standard)}</p>` : ''}
          <p><b>The gap:</b> ${esc(a.gap)}</p>
          ${a.next ? `<p><b>Next:</b> ${a.build ? `<a href="${esc(a.build)}">${esc(a.next)}</a>` : esc(a.next)}</p>` : ''}</div>`).join('')}`;
      map.querySelectorAll('.gm-tile').forEach(b => b.classList.toggle('sel', b.dataset.id === id));
      if (scroll) panel.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
    map.addEventListener('click', e => { const b = e.target.closest('.gm-tile'); if (b) show(b.dataset.id, true); });

    // ranked gaps
    const rows = T.areas.slice().sort((a, b) => a.rank - b.rank);
    document.getElementById('gap-table').innerHTML = `<div class="table-wrap"><table><thead><tr><th>Rank</th><th>Goal</th><th>Today</th><th>Value</th><th>Feasibility</th><th>What is missing, and next</th></tr></thead><tbody>` +
      rows.map(a => `<tr><td>${a.rank}</td><td><b>${esc(a.name)}</b><br><span class="fine">${a.objectives.length} goal${a.objectives.length > 1 ? 's' : ''}</span></td><td><span class="gm-chip ${STATUS[a.status].cls}"></span>${esc(a.status_label)}</td><td>${dots(a.value)}</td><td>${dots(a.feasibility)}</td><td>${esc(a.gap)}${a.next ? `<br><b>${a.build ? `<a href="${esc(a.build)}">${esc(a.next)}</a>` : esc(a.next)}</b>` : ''}</td></tr>`).join('') + '</tbody></table></div>';
    const first = leaf.find(o => o.id === 'OS1.5'); if (first) show(first.id, false);
  }).catch(e => { document.getElementById('goal-map').textContent = 'Could not load the data: ' + e.message; });
})();
