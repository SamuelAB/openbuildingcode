(async function () {
  const [doc, factDoc, issDoc] = await Promise.all([
    fetch('data/code/nbc2020-9.8-stairs-guards.json').then(r => r.json()),
    fetch('data/code/facts.json').then(r => r.json()),
    fetch('data/issues.json').then(r => r.json())
  ]);
  const $ = s => document.querySelector(s);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const F = factDoc.facts;
  const rules = doc.rules;
  const byId = Object.fromEntries(rules.map(r => [r.id, r]));
  const issById = Object.fromEntries(issDoc.issues.map(i => [i.id, i]));
  const unit = k => F[k] && F[k].type === 'm2' ? ' m²' : (F[k] && F[k].type === 'mm' ? ' mm' : '');
  const fmt = n => typeof n === 'number' ? n.toLocaleString('en-CA').replace(/,/g, ' ') : n;

  // ---- stats
  const st = doc.stats;
  const bugIds = [...new Set(rules.flatMap(r => r.issues || []))].filter(id => issById[id]);
  const pct = Math.round(100 * (1 - st.clear_words / st.original_words));
  $('#code-stats').innerHTML = [
    ['NBC articles rewritten', st.articles],
    ['Plain-language rules', rules.length],
    ['Shorter than the original', pct + '%'],
    ['Bugs found in the original', bugIds.length]
  ].map(([l, n]) => `<div class="stat"><b>${n}</b>${l}</div>`).join('');
  $('#squeeze').style.setProperty('--w', (100 * st.clear_words / st.original_words).toFixed(1) + '%');
  $('#squeeze .orig span').textContent = `NBC 2020 text: ${fmt(st.original_words)} words`;
  $('#squeeze .clear span').textContent = `Clear Code: ${fmt(st.clear_words)} words`;

  // ---- logic: three-valued (true, false, null = not enough facts)
  function derive(f) {
    const g = {...f};
    if (g.service_only != null || g.serves_one_home != null)
      g.stair_class = g.service_only ? 'service' : g.serves_one_home ? 'private' : 'public';
    return g;
  }
  const and3 = xs => xs.some(x => x === false) ? false : xs.some(x => x === null) ? null : true;
  const or3 = xs => xs.some(x => x === true) ? true : xs.some(x => x === null) ? null : false;
  function cond(c, f) {
    if (c.any) return or3(c.any.map(x => cond(x, f)));
    if (c.all) return and3(c.all.map(x => cond(x, f)));
    const v = f[c.fact];
    if ('present' in c) return f.__plan ? null : (v != null) === c.present;  // a plan has no measurements yet
    if (v == null) return null;
    if ('is' in c) return Array.isArray(c.is) ? c.is.includes(v) : v === c.is;
    if ('gt' in c) return v > c.gt;
    if ('max' in c) return v <= c.max;
    if ('min' in c) return v >= c.min;
    return null;
  }
  const applies = (r, f) => and3((r.when || []).map(c => cond(c, f)));
  const bound = (b, f) => b == null ? null : typeof b === 'number' ? b : (f[b.fact] == null ? undefined : f[b.fact] + (b.plus || 0));
  function checkReq(q, f) {
    if (q.manual) return {s: 'manual', msg: q.manual};
    const v = f[q.fact], lo = bound(q.min, f), hi = bound(q.max, f), u = unit(q.fact), name = F[q.fact] ? F[q.fact].label : q.fact;
    if (q.present) return v != null ? {s: 'pass', msg: `${name}: provided`} : {s: 'fail', msg: `${name}: a guard is required here`};
    if (v == null || lo === undefined || hi === undefined) return {s: 'unknown', msg: `${name}: not entered`};
    const want = lo != null && hi != null ? `${fmt(lo)} to ${fmt(hi)}${u}` : lo != null ? `at least ${fmt(lo)}${u}` : `at most ${fmt(hi)}${u}`;
    const ok = (lo == null || v >= lo) && (hi == null || v <= hi);
    return {s: ok ? 'pass' : 'fail', msg: `${name}: ${fmt(v)}${u}, ${ok ? 'within' : 'needs'} ${want}`};
  }
  function evaluate(f) {
    f = derive(f);
    const out = [];
    for (const r of rules) {
      const a = applies(r, f);
      if (a === false) continue;
      const winner = (r.overridden_by || []).find(id => applies(byId[id], f) === true);
      if (winner) continue;
      const checks = r.require.map(q => checkReq(q, f));
      const s = a === null ? 'unknown' : checks.some(c => c.s === 'fail') ? 'fail' : checks.some(c => c.s === 'pass') ? 'pass' : checks.some(c => c.s === 'unknown') ? 'unknown' : 'manual';
      out.push({r, s, checks});
    }
    return out;
  }

  // ---- form
  const presets = [
    {name: 'Basement stair in a house', icon: 'M3 21h18M5 21V10l7-5 7 5v11M9 21v-4h3v-3h3', f: {stair: true, occupancy: 'residential', serves_one_home: true, within_home: true, service_only: false, exit_stair: false, exterior: false, sprinklered: false, stair_width: 860, headroom: 1900, flight_height: 2600, risers: 13, rise: 200, run: 255, tread_depth: 280, rise_diff_adjacent: 3, rise_diff_flight: 8, handrail_height: 900}},
    {name: 'Apartment exit stair', icon: 'M5 21V3h14v18M9 7h2M13 7h2M9 11h2M13 11h2M9 15h2M13 15h2M3 21h18', f: {stair: true, occupancy: 'residential', serves_one_home: false, within_home: false, service_only: false, exit_stair: true, exterior: false, sprinklered: true, stair_width: 1100, headroom: 2050, flight_height: 1440, risers: 8, rise: 180, run: 280, tread_depth: 300, rise_diff_adjacent: 2, rise_diff_flight: 6, handrail_height: 920, drop: 2700, guard_height: 1070, guard_gap: 95}},
    {name: 'Back deck of a house', icon: 'M3 12h18M5 12v9M19 12v9M3 8h18M7 8V4M11 8V4M15 8V4M19 8V4', f: {stair: true, occupancy: 'residential', serves_one_home: true, within_home: false, service_only: false, exit_stair: false, exterior: true, sprinklered: false, stair_width: 900, flight_height: 950, risers: 5, rise: 190, run: 240, tread_depth: 265, handrail_height: 900, drop: 1500, surface_above_ground: 1500, guard_height: 900, guard_gap: 110}},
    {name: 'Basement bedroom window', icon: 'M4 4h16v12H4zM12 4v12M4 10h16M2 20h20', f: {bedroom: true, occupancy: 'residential', serves_one_home: true, within_home: true, sprinklered: false, window_opening_area: 0.33, window_opening_min_side: 450, window_well_clearance: 760}}
  ];
  const keys = Object.keys(F).filter(k => F[k].type !== 'derived');
  $('#facts').innerHTML = keys.map(k => {
    const d = F[k], t = d.help ? ` title="${esc(d.help)}"` : '';
    if (d.type === 'bool') return `<label class="cb"${t}><input type="checkbox" name="${k}"> ${esc(d.label)}</label>`;
    if (d.type === 'enum') return `<label${t}>${esc(d.label)}<select name="${k}"><option value="">(not set)</option>${d.values.map(v => `<option>${v}</option>`).join('')}</select></label>`;
    return `<label${t}>${esc(d.label)}${unit(k) ? ` (${unit(k).trim()})` : ''}<input type="number" step="any" min="0" name="${k}"></label>`;
  }).join('');
  const form = $('#facts');
  function read() {
    const f = {};
    for (const k of keys) {
      const el = form.elements[k];
      if (F[k].type === 'bool') f[k] = el.checked;
      else if (el.value !== '') f[k] = F[k].type === 'enum' ? el.value : Number(el.value);
    }
    return f;
  }
  function load(p) {
    for (const k of keys) {
      const el = form.elements[k], v = p.f[k];
      if (F[k].type === 'bool') el.checked = !!v; else el.value = v == null ? '' : v;
    }
    run();
  }
  const ICON = {pass: '✓', fail: '✕', manual: '?', unknown: '·'};
  function run() {
    const res = evaluate(read());
    const n = s => res.filter(x => x.s === s).length;
    const order = {fail: 0, pass: 1, manual: 2, unknown: 3};
    res.sort((a, b) => order[a.s] - order[b.s]);
    $('#results').innerHTML = `<p class="sumline">${res.length} rules apply: <span style="color:var(--bad)">${n('fail')} fail</span>, <span style="color:var(--good)">${n('pass')} pass</span>, ${n('manual') + n('unknown')} to check by hand or need more facts.</p>
      <ul class="res">${res.map((x, i) => `<li class="${x.s}" style="animation-delay:${i * 30}ms"><span class="ic" aria-label="${x.s}">${ICON[x.s]}</span>
        <div><a href="#r-${x.r.id}">${esc(x.r.title)}</a> <span class="fine">NBC ${x.r.source.article}</span>
        <div class="why">${x.checks.map(c => esc(c.msg)).join(' · ')}</div></div></li>`).join('')}</ul>`;
  }
  $('#presets').innerHTML = presets.map((p, i) => `<button type="button" data-i="${i}" aria-pressed="${i === 0}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${p.icon}" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/></svg>${esc(p.name)}</button>`).join('');
  $('#presets').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    document.querySelectorAll('#presets button').forEach(x => x.setAttribute('aria-pressed', x === b));
    load(presets[+b.dataset.i]);
  });
  form.addEventListener('input', run);
  load(presets[0]);

  // ---- rule list
  const reqChip = q => {
    if (q.manual) return `<span class="chip man">${esc(q.manual)}</span>`;
    const name = F[q.fact] ? F[q.fact].label.toLowerCase() : q.fact, u = unit(q.fact);
    const b = x => typeof x === 'number' ? fmt(x) + u : x.plus ? `run + ${x.plus} mm` : x.fact;
    if (q.present) return `<span class="chip">guard required</span>`;
    const s = q.min != null && q.max != null ? `${b(q.min)} ≤ ${name} ≤ ${b(q.max)}` : q.min != null ? `${name} ≥ ${b(q.min)}` : `${name} ≤ ${b(q.max)}`;
    return `<span class="chip">${esc(s)}</span>`;
  };
  // questionnaire: turns three answers into facts, then hides rules whose conditions are false
  const quiz = {type: '', parts: new Set(['stairs', 'guards', 'escape']), spr: ''};
  const PARTGROUPS = {stairs: ['width', 'shape', 'steps', 'handrails'], guards: ['guards'], escape: ['escape']};
  function quizFacts() {
    const f = {__plan: true};
    const t = quiz.type;
    if (t === 'house' || t === 'suite') Object.assign(f, {occupancy: 'residential', serves_one_home: true, service_only: false});
    if (t === 'apartment') Object.assign(f, {occupancy: 'residential'});
    if (t === 'other') Object.assign(f, {occupancy: 'other', serves_one_home: false, within_home: false});
    if (t === 'industrial') Object.assign(f, {occupancy: 'industrial', serves_one_home: false, within_home: false});
    f.stair = quiz.parts.has('stairs');
    f.bedroom = quiz.parts.has('escape');
    if (quiz.spr) f.sprinklered = quiz.spr === 'yes';
    return derive(f);
  }
  const visible = (r, f) => {
    const groups = [...quiz.parts].flatMap(p => PARTGROUPS[p]);
    if (!groups.includes(r.group)) return false;
    if (applies(r, f) === false) return false;
    return !(r.overridden_by || []).some(id => applies(byId[id], f) === true);
  };
  document.querySelectorAll('#quiz .opts').forEach(box => box.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    const k = box.dataset.q;
    if (box.classList.contains('multi')) {
      quiz[k].has(b.dataset.v) ? quiz[k].delete(b.dataset.v) : quiz[k].add(b.dataset.v);
      b.setAttribute('aria-pressed', quiz[k].has(b.dataset.v));
    } else {
      quiz[k] = b.dataset.v;
      box.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b));
    }
    renderRules();
  }));
  function renderRules() {
    const q = $('#rq').value.toLowerCase();
    const qf = quizFacts();
    const shown = rules.filter(r => visible(r, qf));
    const words = shown.reduce((n, r) => n + r.plain.split(/\s+/).length, 0);
    $('#quiz-out').innerHTML = `<b>${shown.length} of ${rules.length} rules</b> apply to you: about <b>${fmt(words)} words</b> to read. The national code makes you read all ${fmt(st.original_words)} words of these articles to find them.` +
      (quiz.type === 'suite' ? ' Your house has a suite, so watch bug <a href="index.html#CA-023">CA-023</a>: one handrail exemption covers houses without a suite only.' : '');
    $('#rule-list').innerHTML = doc.groups.map(g => {
      const rs = shown.filter(r => r.group === g.id && (!q || JSON.stringify(r).toLowerCase().includes(q)));
      if (!rs.length) return '';
      return `<h3>${esc(g.title)}</h3>` + rs.map(r => `<article class="rule" id="r-${r.id}">
        <h4>${esc(r.title)}</h4><p>${esc(r.plain)}</p>
        <p>${r.require.map(reqChip).join(' ')}</p>
        <p class="src">Source: <a href="${doc.based_on.url}">NBC 2020</a> <code>${r.source.article}${r.source.sentences.join('')}</code>${r.source.table ? ` and Table <code>${r.source.table}</code>` : ''}
          <span>· id <code>${r.id}</code></span>${(r.overridden_by || []).map(id => ` · replaced by <a href="#r-${id}">${esc(byId[id].title.toLowerCase())}</a> where it applies`).join('')}
          ${(r.issues || []).filter(id => issById[id]).map(id => `<a class="chip bug" href="index.html#${id}" title="${esc(issById[id].title)}">bug ${id}</a>`).join('')}</p>
      </article>`).join('');
    }).join('') || '<p class="muted">No rule matches.</p>';
  }
  $('#rq').addEventListener('input', renderRules);
  renderRules();

  // ---- example record and bugs
  const ex = JSON.stringify(Object.fromEntries(Object.entries(byId['stair-width-exit-one-home']).filter(([k]) => k !== 'group')), null, 2)
    .replace(/\{\s+([^{}\[\]]*?)\s+\}/g, (m, x) => '{ ' + x.replace(/\s*\n\s*/g, ' ') + ' }')
    .replace(/\[\s+([^{}\[\]]*?)\s+\]/g, (m, x) => '[' + x.replace(/\s*\n\s*/g, ' ') + ']');
  $('#example').innerHTML = esc(ex)
    .replace(/(&quot;[^&]*?&quot;)(\s*:)/g, '<span class="k">$1</span>$2')
    .replace(/(:\s*|\[\s*|,\s*)(&quot;[^&]*?&quot;)/g, '$1<span class="s">$2</span>')
    .replace(/\b(\d+|true|false)\b(?![^<]*<\/span>)/g, '<span class="n">$1</span>');
  $('#code-bugs').innerHTML = bugIds.map(id => issById[id]).map(i => `<div class="issue ${i.severity}"><div class="meta"><span>${i.id}</span><span class="pill ${i.severity}">${i.severity}</span><span class="pill">${i.category}</span></div>
    <h3><a href="index.html#${i.id}">${esc(i.title)}</a></h3><p>${esc(i.summary)}</p><p class="fix"><b>Fix:</b> ${esc(i.proposed_fix)}</p></div>`).join('');
  if (location.hash) { const t = document.getElementById(location.hash.slice(1)); if (t) t.scrollIntoView(); }
})();
