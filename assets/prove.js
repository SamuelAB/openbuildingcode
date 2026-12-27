/* Prove it another way: what the code tries to prevent, and how a simulation of the building model can prove each goal.
   Reads data/code/objectives.json (the code's goals, with plain wording and an example each, and the articles the code
   ties to each goal) and data/proof-tools.json (one card per group of goals). */
(function () {
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const STATUS = {
    built: { label: 'Simulation on this site, runs on 3D models', cls: 'st-solved' },
    calculator: { label: 'Only a typed calculator here; simulation being built', cls: 'st-calc' },
    part: { label: 'Part of it runs on 3D models; full simulation being built', cls: 'st-partial' },
    solved: { label: 'Already proven with accepted software', cls: 'st-tools' },
    tools: { label: 'Software exists; open version to build', cls: 'st-partial' },
    planned: { label: 'Simulation designed, to build', cls: 'st-gap' }
  };
  const dots = n => '<span class="gm-dots" role="img" aria-label="' + n + ' of 5">' + [1, 2, 3, 4, 5].map(i => `<i class="${i <= n ? 'on' : ''}"></i>`).join('') + '</span>';
  const kind = k => ({ open: 'open source', free: 'free', commercial: 'commercial', method: 'published method', test: 'product testing', mixed: 'several' }[k] || k);
  const NEW = ' (new parameter to add)';
  const input = s => s.endsWith(NEW) ? `${esc(s.slice(0, -NEW.length))} <span class="tag new">new parameter to add</span>` : esc(s);

  // OpenBEP parameters each goal needs, from the register (openbep.html); the page still works without it
  const obReg = fetch('data/openbep-register.json').then(r => r.json()).catch(() => null);
  const obSt = { new: 'new, to add to OpenBEP', extend: 'in OpenBEP, to extend to more elements', builtin_to_add: 'Revit built-in, to list in OpenBEP', exists: 'in OpenBEP', builtin: 'Revit built-in, in OpenBEP' };
  const obChips = (R, id) => {
    const names = R && R.goals[id];
    if (!names || !names.length) return '';
    const P = Object.fromEntries(R.params.map(p => [p.name, p]));
    const nNew = names.filter(n => P[n] && P[n].status === 'new').length;
    return `<p class="ob-goal"><b>Exact OpenBEP parameters</b> <span class="fine">(${names.length}, ${nNew ? nNew + ' still to add' : 'all in OpenBEP or proposed as extensions'}; <a href="openbep.html#add">full list</a>)</span><br>` +
      names.map(n => { const p = P[n] || { status: 'exists', label: n }; return `<a class="ob-p ${p.status}" href="openbep.html#p-${n.replace(/[^A-Za-z0-9_]+/g, '-')}" title="${esc(p.label + ': ' + obSt[p.status])}">${esc(n)}</a>`; }).join('') + '</p>';
  };

  Promise.all([fetch('data/code/objectives.json').then(r => r.json()), fetch('data/proof-tools.json').then(r => r.json()), obReg]).then(([O, T, R]) => {
    const areas = T.areas.slice().sort((a, b) => a.rank - b.rank);
    const areaOf = {};
    areas.forEach(a => a.objectives.forEach(o => { if (!areaOf[o]) areaOf[o] = a; }));
    const obj = Object.fromEntries(O.objectives.map(o => [o.id, o]));
    const fs = Object.fromEntries(O.functions.map(f => [f.id, f.does]));
    const artsOf = id => Object.entries(O.articles).filter(([, a]) => a.o.includes(id)).map(([n, a]) => [n, a.t]);
    document.getElementById('gm-legend').innerHTML = Object.values(STATUS).map(v => `<span><i class="${v.cls}"></i>${esc(v.label)}</span>`).join('');

    // map: one square per harm, sized by how many articles protect against it, no numbers shown
    const leaf = O.objectives.filter(o => o.harm && o.articles > 0);
    const max = Math.max(...leaf.map(o => o.articles));
    document.getElementById('goal-map').innerHTML = O.groups.map(g => {
      const items = leaf.filter(o => o.group === g.id).sort((a, b) => b.articles - a.articles);
      if (!items.length) return '';
      return `<section class="gm-group"><h3>${esc(g.name)}</h3><p class="fine">${esc(g.goal)}</p><div class="gm-tiles">` + items.map(o => {
        const a = areaOf[o.id], s = Math.round(70 + 70 * Math.sqrt(o.articles / max));
        return `<a class="gm-tile ${STATUS[a.status].cls}" style="width:${s}px;height:${s}px" href="#area-${a.id}" title="${esc(o.harm)}"><span>${esc(o.short || o.harm)}</span></a>`;
      }).join('') + '</div></section>';
    }).join('');

    const firstSentence = t => { const m = String(t).match(/^.*?[.!?](\s|$)/); return m ? m[0].trim() : t; };
    // one card per group of goals
    document.getElementById('gap-cards').innerHTML = areas.map(a => {
      const st = STATUS[a.status], sim = a.simulation;
      const goals = a.objectives.map(id => obj[id]).filter(Boolean);
      return `<article class="box area-card" id="area-${a.id}">
        <p class="lbl"><span class="gm-chip ${st.cls}"></span>${esc(st.label)}</p>
        <h3>${esc(a.name)}</h3>
        <div class="area-top"><div class="area-art" data-art="pv-${esc(a.id)}"></div>
          <div><p class="harm">${esc(a.harm)}</p><p><b>How a simulation proves it:</b> ${esc(firstSentence(sim.how))}</p></div></div>
        <details><summary>Example, what the code asks, and what the model must say</summary>
          <p><b>For example.</b> ${esc(a.example)}</p>
          <p><b>What the code asks for today.</b> ${esc(a.code_asks)}</p>
          <p><b>The simulation.</b> ${esc(sim.how)}</p>
          <p><b>What it measures.</b> ${esc(sim.measure)} <b>The design passes</b> if it does at least as well as ${esc(sim.benchmark.charAt(0).toLowerCase() + sim.benchmark.slice(1))}</p>
          <p><b>What the building model must say:</b></p><ul class="inputs">${sim.inputs.map(i => `<li>${input(i)}</li>`).join('')}</ul>${obChips(R, a.id)}
        </details>
        ${a.next ? `<p><b>Where we are.</b> ${esc(a.next)}${a.build ? ` <a href="${esc(a.build)}">${esc(a.build_label || 'Open it')}</a>.` : ''}${(a.links || []).map(l => ` <a href="${esc(l.href)}">${esc(l.label)}</a>.`).join('')}</p>` : ''}
        <details><summary>The goals in the code behind this card</summary>
          <ul class="goals">${goals.map(o => `<li><b>${esc(o.harm)}</b><br>${o.example ? `For example: ${esc(o.example)}` : ''}
            <details class="arts"><summary>See the articles</summary><p class="fine">${artsOf(o.id).map(([n, t]) => `${esc(n)} ${esc(t)}`).join(' · ')}</p></details></li>`).join('')}</ul>
          <p class="fine">How the rules go about it: ${a.functions.filter(f => fs[f]).map(f => esc(fs[f]).replace(/\.$/, '')).join('; ')}.</p>
        </details>
        ${a.tools.length ? `<details><summary>Software that exists today</summary><ul>${a.tools.map(t => `<li><b>${t.url ? `<a href="${esc(t.url)}">${esc(t.name)}</a>` : esc(t.name)}</b> <span class="fine">${esc(kind(t.kind))}${t.by ? ', ' + esc(t.by) : ''}</span><br>${esc(t.validation)}</li>`).join('')}</ul>
          ${a.validation_standard ? `<p class="fine">How such software is tested: ${a.validation_url ? `<a href="${esc(a.validation_url)}">${esc(a.validation_standard)}</a>` : esc(a.validation_standard)}</p>` : ''}</details>` : ''}
      </article>`;
    }).join('');

    if (window.BCArt) BCArt.fill(document.getElementById('gap-cards'));
    document.getElementById('gap-table').innerHTML = `<div class="table-wrap"><table><thead><tr><th>Order</th><th>Goal</th><th>Where we are</th><th>Value</th><th>Ease</th></tr></thead><tbody>` +
      areas.map(a => `<tr><td>${a.rank}</td><td><a href="#area-${a.id}"><b>${esc(a.name)}</b></a><br><span class="fine">${esc(a.harm)}</span></td><td><span class="gm-chip ${STATUS[a.status].cls}"></span>${a.build ? `<a href="${esc(a.build)}">${esc(STATUS[a.status].label)}</a>` : esc(STATUS[a.status].label)}</td><td>${dots(a.value)}</td><td>${dots(a.feasibility)}</td></tr>`).join('') + '</tbody></table></div>';
    if (location.hash) { const t = document.getElementById(location.hash.slice(1)); if (t) t.scrollIntoView(); }
  }).catch(e => { document.getElementById('goal-map').textContent = 'Could not load the data: ' + e.message; });
})();
