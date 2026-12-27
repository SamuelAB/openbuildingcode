/* Scoreboard of the federal Housing Design Catalogue (scoreboard.html).
   The numbers come from data/examples/cmhc-scoreboard.json, written by tools/score_catalogue.js. */
(async function () {
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const $ = id => document.getElementById(id), n = x => x.toLocaleString('en-CA');
  const d = await fetch('data/examples/cmhc-scoreboard.json').then(r => r.ok ? r.json() : null).catch(() => null);
  if (!d) { $('sb-lead').textContent = 'The results could not be loaded. Reload the page to try again.'; return; }
  const t = d.totals, pct = (a, b) => Math.round(100 * a / b), checks = m => m.pass + m.fail + m.missing + m.person;
  const plural = (k, w) => `${n(k)} ${w}${k === 1 ? '' : 's'}`;
  const name = m => `${m.title}${m.option ? `, model ${m.option}` : ''}`;
  const run = m => `check.html?cmhc=${encodeURIComponent(m.id)}${m.file ? `&file=${m.file}` : ''}`;
  const byId = id => d.models.find(m => m.id === id), full = m => `${m.region_name}, ${m.title}`;

  $('sb-lead').innerHTML = `The models answer about half of what we ask them. Of the ${n(t.fail)} checks that failed, ${n(t.verdicts.model || 0)} are places where the model doesn't match its own drawings.`;
  $('sb-stats').innerHTML = [
    ['', n(t.checks), `checks on ${t.models} models`, `${t.rules_reached} of the ${t.rules_automated} rules the checker can test on a model came up. One design has two models.`],
    ['vs-good', `${pct(t.pass, t.checks)}%`, 'pass', `${n(t.pass)} checks`],
    ['vs-bug', `${pct(t.missing, t.checks)}%`, 'wait for a fact the model lacks', `${n(t.missing)} checks`],
    ['vs-bad', n(t.fail), 'fail', `in ${t.designs_with_fail} of the ${t.designs} designs`]
  ].map(([c, b, s, f]) => `<div class="stat ${c}"><b>${b}</b><span>${s}</span><small>${f}</small></div>`).join('');

  // the failures, grouped by what the drawings show; the same finding in several designs is written once
  const HEAD = { model: 'The model differs from its drawings, and the drawings meet the rule', drawings: 'The drawings show the same thing as the model', person: 'A designer has to say' };
  $('sb-fail-lead').textContent = `We compared all ${n(t.fail)} with the designers' drawings. A checker that only reads the model can't see these differences, so every failure needs a person to look before anyone acts on it.`;
  $('sb-fails').innerHTML = Object.keys(HEAD).map(k => {
    const notes = new Map();
    for (const m of d.models) for (const f of m.fails) if (f.verdict === k) { const x = notes.get(f.note) || { f, models: [], checks: 0 }; x.models.push(m); x.checks += f.checks; notes.set(f.note, x); }
    if (!notes.size) return '';
    return `<div class="box sb-group"><h3>${HEAD[k]}: ${plural(t.verdicts[k], 'check')}</h3><ul>${[...notes.values()].map(x => `<li><b>${esc(x.f.title)}</b> (${esc(x.f.provision)}), ${plural(x.checks, 'check')}. ${esc(x.f.note)}${x.f.amended_here ? ' The province has changed this article and we have not read its text yet, so check it.' : x.f.tested_at ? ` Tested at the value in force there (${esc(x.f.tested_at)}).` : ''}<br><span class="fine">${x.models.map(m => `<a href="${run(m)}">${esc(full(m))}</a>`).join(' · ')}</span></li>`).join('')}</ul></div>`;
  }).join('');

  $('sb-miss-lead').textContent = `${t.designs_with_alarms ? `Only ${t.designs_with_alarms} of the ${t.designs} designs have` : 'No design has'} a smoke alarm in its model, and ${t.designs_without_rooms} have no rooms, so nothing about bedrooms or hallways can be checked there. The drawings may well show these things. The model is what software can read.`;
  $('sb-missing').innerHTML = `<div class="table-wrap"><table><thead><tr><th scope="col">Missing fact</th><th scope="col">Designs without it</th><th scope="col">Share</th></tr></thead><tbody>${d.missing.map(x => `<tr><td>${esc(x.label)}</td><td>${x.designs} of ${t.designs}</td><td><span class="sb-meter"><i style="width:${pct(x.designs, t.designs)}%"></i></span></td></tr>`).join('')}</tbody></table></div>
    <p class="fine">A design is counted when at least one check on it waits for that fact. <a href="openbep.html">What a model must say</a> lists the parameters that would carry them.</p>`;

  const region = $('sb-region'), sort = $('sb-sort');
  region.insertAdjacentHTML('beforeend', [...new Map(d.models.map(m => [m.region, m.region_name]))].map(([k, v]) => `<option value="${esc(k)}">${esc(v)}</option>`).join(''));
  const share = m => (m.pass + m.fail) / checks(m);
  function table() {
    let list = d.models.filter(m => !region.value || m.region === region.value);
    if (sort.value === 'share') list = [...list].sort((a, b) => share(b) - share(a));
    if (sort.value === 'fail') list = [...list].sort((a, b) => b.fail - a.fail);
    $('sb-table').innerHTML = `<div class="table-wrap"><table><thead><tr><th scope="col">Design</th><th scope="col">Checks</th><th scope="col">Pass</th><th scope="col">Fail</th><th scope="col">Model doesn't say</th><th scope="col">Rules answered</th></tr></thead><tbody>${list.map(m => {
      const c = checks(m), bar = [['ok', m.pass], ['no', m.fail], ['miss', m.missing], ['person', m.person]].filter(x => x[1]).map(([k, v]) => `<i class="${k}" style="flex:${v}"></i>`).join('');
      return `<tr><td><a href="${run(m)}"><b>${esc(name(m))}</b></a><br><span class="fine">${esc(m.region_name)} · <a href="${esc(m.page)}">CMHC's page</a></span></td>
        <td><span class="sb-bar" role="img" aria-label="${m.pass} pass, ${m.fail} fail, ${m.missing} wait for a fact, ${m.person} left to a person">${bar}</span></td>
        <td>${m.pass}</td><td${m.fail ? ' class="sb-no"' : ''}>${m.fail}</td><td>${m.missing}</td><td>${m.rules_answered} of ${m.rules}</td></tr>`;
    }).join('')}</tbody></table></div>`;
  }
  region.addEventListener('change', table); sort.addEventListener('change', table); table();

  const A = t.agree, off = k => d.models.filter(m => !m.file && m.sheet[k] !== null && m.read[k] !== m.sheet[k]).map(full).join('; ') || 'None';
  $('sb-agree').innerHTML = `<div class="table-wrap"><table><thead><tr><th scope="col">Fact</th><th scope="col">Same as the sheet</th><th scope="col">Where it differs</th></tr></thead><tbody>
    <tr><td>Number of homes</td><td>${A.dwelling_units.same} of ${A.dwelling_units.compared}</td><td>${esc(off('dwelling_units'))}</td></tr>
    <tr><td>Storeys</td><td>${A.storeys.same} of ${A.storeys.compared}</td><td>${esc(off('storeys'))}</td></tr>
    <tr><td>Sprinklers</td><td>${A.sprinklered.same} of ${A.sprinklered.compared}</td><td>${esc(off('sprinklered'))}. The models don't mention sprinklers, so the checker assumes there are none.</td></tr>
    <tr><td>Building area, within 10%</td><td>${A.building_area.same} of ${A.building_area.compared}</td><td>The checker takes the rectangle around the outside walls, so it reads high on any building that isn't a plain box.</td></tr></tbody></table></div>
    <p class="fine">A design is left out of a row when its sheet is blank, gives two answers, or describes only part of what is modelled.</p>`;

  const fixedChecks = d.fixed.reduce((s, f) => s + f.checks, 0);
  $('sb-fixed-lead').textContent = `The first run reported ${d.first_run.failed} failed checks in ${d.first_run.designs} designs. ${fixedChecks} of them were our mistakes, found by reading the drawings. They are fixed for every model, not only these. The checker then learned ${d.later_rules.rules} more rules, which found ${plural(d.later_rules.failed, 'more failed check')}.`;
  $('sb-fixed').innerHTML = d.fixed.map(f => `<li>${esc(f.what)} <span class="fine">${f.checks ? plural(f.checks, 'false failure') + ' in ' : ''}${f.designs.map(id => esc(full(byId(id)))).join(', ')}.</span></li>`).join('');
  $('sb-source').innerHTML = `Source of the designs: ${esc(d.owner)}, <a href="${esc(d.source)}">Housing Design Catalogue</a>, 2025. CMHC has not reviewed or endorsed this test. We host none of its files. Run on ${esc(d.run_on)} with reader ${esc(d.reader)} and engine ${esc(d.engine)}, against the 2020 national code, noting where a province has changed an article.`;
})();
