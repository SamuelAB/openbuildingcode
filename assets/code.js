(async function () {
  const [doc, factDoc, issDoc] = await Promise.all([
    fetch('data/code/nbc2020-part9.json').then(r => r.json()),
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
  const CHECKGROUPS = ['width', 'shape', 'steps', 'handrails', 'guards', 'escape']; // what the stair checker tests
  const PARTGROUPS = (doc.story.find(s => s.id === 'parts') || {groups: []}).groups;

  // ---- stats
  const st = doc.stats;
  const bugIds = [...new Set(rules.flatMap(r => r.issues || []))].filter(id => issById[id]);
  // like with like: the national code's titles and sentences against our sentences; tables are counted apart
  const origText = st.original_text_words || st.original_words, pct = Math.round(100 * (1 - st.clear_words / origText));
  $('#code-stats').innerHTML = [
    [fmt(Object.keys(st.original_words_by_article).concat(Object.keys(st.not_compared || {})).filter(a => a.startsWith('9.')).length), 'articles of the rules for houses and small buildings (Part 9) on this page', 'An article is one numbered rule of the code, such as 9.8.4.1 on stair dimensions. All four national codes are rewritten in <a href="book.html">Clear Code</a>.'],
    [fmt(rules.length), 'plain-language rules', 'Articles that say one thing together become one rule here.'],
    [pct + '%', 'shorter than the original', `Sentences against sentences, for the same articles, counted in words.${st.original_tables ? ` Tables are apart: those articles hold ${fmt(st.original_tables)} tables (${fmt(st.original_table_words)} words); Clear Code has ${fmt(st.clear_tables)} of its own (${fmt(st.clear_table_words)} words) and otherwise points to the national table.` : ''} The lookup table of objectives is left out.`],
    [bugIds.length, 'bugs tied to the rules on this page', 'Places where the national text is unclear or contradicts itself. All the wording errors we found are on the <a href="bugs.html?kind=wording">Bugs page</a>.']
  ].map(([n, l, s]) => `<div class="stat"><b>${n}</b><span>${l}</span><small>${s}</small></div>`).join('');
  $('#squeeze').style.setProperty('--w', (100 * st.clear_words / origText).toFixed(1) + '%');
  $('#squeeze .orig span').textContent = `National code 2020, titles and sentences: ${fmt(origText)} words`;
  $('#squeeze .clear span').textContent = `Clear Code, sentences: ${fmt(st.clear_words)} words`;

  // ---- logic: three-valued (true, false, null = not enough facts yet)
  function derive(f) {
    const g = {...f};
    if (g.group && !g.occupancy) g.occupancy = g.group === 'C' ? 'residential' : g.group.startsWith('F') ? 'industrial' : 'other';
    if (g.service_only != null || g.serves_one_home != null)
      g.stair_class = g.service_only ? 'service' : g.serves_one_home ? 'private' : (g.serves_one_home === false ? 'public' : undefined);
    return g;
  }
  const and3 = xs => xs.some(x => x === false) ? false : xs.some(x => x === null) ? null : true;
  const or3 = xs => xs.some(x => x === true) ? true : xs.some(x => x === null) ? null : false;
  function cond(c, f) {
    if (c.any) return or3(c.any.map(x => cond(x, f)));
    if (c.all) return and3(c.all.map(x => cond(x, f)));
    if (c.not) { const x = cond(c.not, f); return x === null ? null : !x; }
    const v = f[c.fact];
    if ('present' in c) return f.__plan ? null : (v != null) === c.present;  // a plan has no measurements yet
    if (v == null) return null;
    if ('is' in c) return Array.isArray(c.is) ? c.is.includes(v) : v === c.is;
    if ('gt' in c) return v > c.gt;
    if ('lt' in c) return v < c.lt;
    if ('max' in c) return v <= c.max;
    if ('min' in c) return v >= c.min;
    return null;
  }
  const applies = (r, f) => and3((r.when || []).map(c => cond(c, f)));
  const visible = (r, f) => applies(r, f) !== false && !(r.overridden_by || []).some(id => applies(byId[id], f) === true);
  const bound = (b, f) => b == null ? null : typeof b === 'number' ? b : (f[b.fact] == null ? undefined : f[b.fact] + (b.plus || 0));
  const yn = x => x === true ? 'yes' : x === false ? 'no' : x;
  function checkReq(q, f) {
    if (q.manual) return {s: 'manual', msg: q.manual};
    if (q.test) { const t = cond(q.test, f); return t === null ? {s: 'unknown', msg: `${q.say || 'Condition'}: not entered`} : {s: t ? 'pass' : 'fail', msg: `${q.say || 'Condition'}: ${t ? 'yes' : 'no'}`}; }
    const v = f[q.fact], lo = bound(q.min, f), hi = bound(q.max, f), u = unit(q.fact), name = F[q.fact] ? F[q.fact].label : q.fact;
    if (q.present) return v != null ? {s: 'pass', msg: `${name}: provided`} : {s: 'fail', msg: `${name}: a guard is required here`};
    if (q.fact === 'has_guard' && 'is' in q) return f[q.fact] == null ? {s: 'unknown', msg: 'Guard: not entered'} : f[q.fact] ? {s: 'pass', msg: 'Guard: provided'} : {s: 'fail', msg: 'A guard is required here'};
    if ('is' in q) return v == null ? {s: 'unknown', msg: `${name}: not entered`} : (ok => ({s: ok ? 'pass' : 'fail', msg: `${name}: ${yn(v)}${ok ? '' : `, must be ${[].concat(q.is).map(yn).join(' or ')}`}`}))(Array.isArray(q.is) ? q.is.includes(v) : v === q.is);
    if (v == null || lo === undefined || hi === undefined) return {s: 'unknown', msg: `${name}: not entered`};
    const want = lo != null && hi != null ? `${fmt(lo)} to ${fmt(hi)}${u}` : lo != null ? `at least ${fmt(lo)}${u}` : `at most ${fmt(hi)}${u}`;
    const ok = (lo == null || v >= lo) && (hi == null || v <= hi);
    return {s: ok ? 'pass' : 'fail', msg: ok ? `${name}: ${fmt(v)}${u}. Meets the rule (${want})` : `${name}: ${fmt(v)}${u}, needs ${want}`};
  }

  // ---- compact rule card: the sentence first, the data folded away
  const reqChip = q => {
    if (q.manual) return `<span class="chip man">${esc(q.manual)}</span>`;
    if (q.site) return `<span class="chip">on site: ${esc(q.site)}</span>`;
    if (q.test) return `<span class="chip">${esc(q.say || 'a condition on several facts')}</span>`;
    if (q.present || q.fact === 'has_guard') return `<span class="chip">guard required</span>`;
    if ('is' in q) return `<span class="chip">${esc((F[q.fact] ? F[q.fact].label : q.fact) + ': ' + [].concat(q.is).map(yn).join(' or '))}</span>`;
    const name = F[q.fact] ? F[q.fact].label.toLowerCase() : q.fact, u = unit(q.fact);
    const b = x => typeof x === 'number' ? fmt(x) + u : x.plus ? `run + ${x.plus} mm` : x.fact;
    const s = q.min != null && q.max != null ? `${b(q.min)} ≤ ${name} ≤ ${b(q.max)}` : q.min != null ? `${name} ≥ ${b(q.min)}` : `${name} ≤ ${b(q.max)}`;
    return `<span class="chip">${esc(s)}</span>`;
  };
  const cite = r => `National code ${r.source.division === 'A' ? 'Div. A ' : ''}${r.source.article}${r.source.sentences.join('')}`;
  const card = r => `<article class="rule" id="r-${r.id}">
      <h4>${esc(r.title)}</h4><p>${esc(r.plain)}</p>
      <div class="src"><a href="${doc.based_on.url}" title="Open the National Building Code 2020 (free PDF from the National Research Council)">${cite(r)}${r.source.table ? `, Table ${r.source.table}` : ''}</a>
        ${(r.issues || []).filter(id => issById[id]).map(id => `<a class="chip bug" href="bugs.html#${id}" title="${esc(issById[id].title)}">bug ${id}</a>`).join('')}
        <details><summary>For software: this rule as data</summary><p>${r.require.map(reqChip).join(' ')}</p><p>Rule name in the data: <code>${r.id}</code>${(r.overridden_by || []).map(id => ` · replaced by <a href="#r-${id}">${esc(byId[id].title.toLowerCase())}</a> where it applies`).join('')}</p></details></div>
    </article>`;

  // ---- the storyline
  const USES = {
    house: {label: 'House', group: 'C', house: true},
    suite: {label: 'House with a secondary suite', group: 'C', house: true},
    apartment: {label: 'Apartment or condo building', group: 'C', house: false},
    office: {label: 'Offices', group: 'D', app: 9.3, appLabel: 'offices'},
    services: {label: 'Clinic, salon or other personal services', group: 'D', app: 4.6, appLabel: 'personal services shops'},
    shop: {label: 'Shop or store', group: 'E', app: 3.7, appLabel: 'shops on a basement or first storey'},
    factory: {label: 'Workshop or factory', group: 'F2', app: 4.6, appLabel: 'manufacturing or process rooms'},
    warehouse: {label: 'Warehouse for non-combustible goods', group: 'F3', app: 28, appLabel: 'warehouse storage'},
    restaurant: {label: 'Restaurant or bar', group: 'A2'},
    school: {label: 'School', group: 'A2'},
    care: {label: 'Hospital or care home', group: 'B2'}
  };
  const GROUPNAME = {A2: 'Group A, Division 2: assembly', B2: 'Group B: care or treatment', C: 'Group C: residential', D: 'Group D: business and personal services', E: 'Group E: mercantile (shops)', F2: 'Group F, Division 2: medium-hazard industrial', F3: 'Group F, Division 3: low-hazard industrial'};
  const S = {use: '', storeys: null, area: null, spr: null, bedrooms: null, floor: null, parts: new Set(PARTGROUPS)};
  const PARTS = [['Stairs', ['width', 'shape', 'steps']], ['Handrails', ['handrails']], ['Guards', ['guards']], ['Bedroom windows', ['escape']]];

  function occupantLoad() {
    const u = USES[S.use]; if (!u) return null;
    if (u.group === 'C') return S.bedrooms != null ? 2 * S.bedrooms : null;
    if (u.app && S.floor != null) return Math.ceil(S.floor / u.app);
    return null;
  }
  function storyFacts() {
    const u = USES[S.use], f = {__plan: true};
    if (u) {
      f.group = u.group;
      if (u.group === 'C') { f.is_house = u.house; f.secondary_suite = S.use === 'suite'; if (u.house) { f.serves_one_home = true; f.service_only = false; } }
      else { f.is_house = false; f.secondary_suite = false; f.serves_one_home = false; f.within_home = false; }
    }
    if (S.storeys != null) f.storeys = S.storeys;
    if (S.area != null) f.building_area = S.area;
    if (S.spr != null) f.sprinklered = S.spr;
    const load = occupantLoad();
    if (load != null) f.occupant_load = load;
    f.stair = ['width', 'shape', 'steps', 'handrails'].some(g => S.parts.has(g));
    f.bedroom = S.parts.has('escape');
    return derive(f);
  }
  function part() {
    const u = USES[S.use]; if (!u) return null;
    if (!['B4', 'C', 'D', 'E', 'F2', 'F3'].includes(u.group)) return 3;
    if ((S.storeys != null && S.storeys > 3) || (S.area != null && S.area > 600)) return 3;
    if (S.storeys != null && S.area != null) return 9;
    return null;
  }
  const WHOLE = ['storeys', 'bedrooms'];
  const btns = (key, opts) => `<div class="opts" data-k="${key}">${opts.map(([v, l]) => `<button type="button" data-v="${v}" aria-pressed="${String(S[key]) === String(v)}">${esc(l)}</button>`).join('')}</div>`;
  const num = (key, label, u) => `<label class="field">${esc(label)} <span class="inp"><input type="number" min="${WHOLE.includes(key) ? 1 : 0}" step="${WHOLE.includes(key) ? 1 : 'any'}" data-k="${key}" value="${S[key] ?? ''}">${u ? ` ${u}` : ''}</span></label>`;
  const out = (cls, html) => `<div class="outcome ${cls}">${html}</div>`;
  const rulesIn = (groups, f) => {
    const rs = rules.filter(r => groups.includes(r.group) && visible(r, f));
    return rs.length ? `<details class="step-rules"><summary>${rs.length} rule${rs.length > 1 ? 's' : ''} behind this step</summary>${rs.map(card).join('')}</details>` : '';
  };

  const groupsIn = (groups, f) => doc.groups.filter(g => groups.includes(g.id)).map(g => {
    const rs = rules.filter(r => r.group === g.id && visible(r, f));
    return rs.length ? `<details class="step-rules"><summary>${esc(g.title)} <span class="cnt">${rs.length}</span></summary>${rs.map(card).join('')}</details>` : '';
  }).join('');

  function stepBody(step, f) {
    const u = USES[S.use], p = part(), load = occupantLoad();
    const p3 = p === 3 ? out('warn', 'This building follows <b>Part 3</b>, which Clear Code has not rewritten yet. The steps below show Part 9 only.') : '';
    switch (step.id) {
      case 'site':
        return `<p class="links"><a class="btn ghost sm" href="find.html">Find the code for your province or city</a> <a class="btn ghost sm" href="diff.html">See what your province changed</a></p>${groupsIn(step.groups, f)}`;
      case 'building': {
        let r = '';
        if (u) r = out(p === 9 ? 'good' : p === 3 ? 'bad' : '', `Major occupancy: <b>${GROUPNAME[u.group]}</b>. ` +
          (p === 9 ? 'This is a <b>Part 9</b> building (houses and small buildings).' : p === 3 ? 'This is a <b>Part 3</b> building (large or complex buildings). Clear Code does not cover Part 3 yet.' : 'Enter storeys and footprint to see which Part applies.'));
        return `<fieldset><legend>Use</legend>${btns('use', Object.entries(USES).map(([k, v]) => [k, v.label]))}</fieldset>
          <div class="row">${num('storeys', 'Storeys above ground', '')}${num('area', 'Footprint (building area)', 'm²')}</div>
          <fieldset><legend>Sprinklers</legend>${btns('spr', [[true, 'Yes'], [false, 'No'], ['null', 'Not decided']])}</fieldset>${r}${rulesIn(step.groups, f)}`;
      }
      case 'people': {
        if (!u) return out('', 'Pick a use in step 2 first.');
        const input = u.group === 'C' ? num('bedrooms', u.house ? 'Bedrooms in the house' : 'Bedrooms on the floor', '')
          : u.app ? num('floor', 'Floor area of one storey', 'm²') : '';
        const r = load != null ? out('good', `Occupant load: <b>${load} people</b>` + (u.group === 'C' ? ' (2 per bedroom).' : ` (${fmt(S.floor)} m² ÷ ${u.app} m² per person for ${u.appLabel}, rounded up).`)) : '';
        return p3 + `<div class="row">${input}</div>${r}${rulesIn(step.groups, f)}`;
      }
      case 'exits': {
        if (!u) return out('', 'Pick a use in step 2 first.');
        if (u.house) return p3 + out('', 'A house has no exit-count or corridor rules here. Its ways out are its doors and, when the house is not sprinklered, a bedroom escape window (step 5). A stair that serves only the house must be at least 860 mm wide. It needs linked, hard-wired smoke alarms on every storey and in every bedroom' + (S.use === 'suite' ? ', and gypsum board or fire separations between the two homes.' : '.')) + rulesIn(step.groups, f);
        const travel = S.spr === true ? 45 : u.group === 'D' ? 40 : 30;
        const one = load != null && load <= 60 && S.storeys != null && S.storeys <= 2;
        const stairW = u.group === 'C' ? 900 : Math.max(900, load != null ? 8 * load : 900);
        const items = [
          [one ? '1 exit per storey may be enough' : '2 exits from every floor', one ? 'if the floor is within the size and distance limits in the rules below' : 'unless the building is 1 or 2 storeys and the floor holds 60 people or fewer'],
          [`${travel} m`, 'longest walk to the nearest exit' + (S.spr == null ? ' (45 m if sprinklered)' : '')],
          [`${fmt(stairW)} mm`, 'minimum width of exit stairs' + (u.group !== 'C' && load != null && 8 * load > 900 ? ` (8 mm × ${load} people)` : '')],
          ['1 100 mm', 'minimum width of public and exit corridors'],
          ['800 mm', 'minimum clear opening of exit doors'],
          ...(u.group === 'C' ? [['45 min', 'fire separation around each apartment (1 h if it has 2 storeys)'], ['Linked', 'hard-wired smoke alarms on every storey and in every bedroom']] :
            u.group === 'D' ? [['45 min', 'fire-resistance rating of floors']] : [['45 min', 'fire separation between suites'], ['45 min', 'fire-resistance rating of floors']])
        ];
        return p3 + `<ul class="decides">${items.map(([a, b]) => `<li><b>${a}</b><span>${b}</span></li>`).join('')}</ul>${rulesIn(step.groups, f)}`;
      }
      case 'parts': {
        const list = doc.groups.filter(g => PARTGROUPS.includes(g.id) && S.parts.has(g.id)).map(g => {
          const rs = rules.filter(r => r.group === g.id && visible(r, f));
          return rs.length ? `<details class="step-rules"><summary>${esc(g.title)} <span class="cnt">${rs.length}</span></summary>${rs.map(card).join('')}</details>` : '';
        }).join('');
        return p3 + `<fieldset><legend>Show rules for</legend><div class="opts multi" data-k="parts">${PARTS.map(([l, gs]) => `<button type="button" data-v="${gs.join(',')}" aria-pressed="${gs.every(g => S.parts.has(g))}">${l}</button>`).join('')}</div></fieldset>${list}`;
      }
      default: return groupsIn(step.groups, f);
    }
    return '';
  }
  function renderStory() {
    const f = storyFacts();
    const shown = rules.filter(r => visible(r, f)).length;
    $('#story-steps').innerHTML = doc.story.map(s => `<li class="step" id="step-${s.id}">
      <div class="num" aria-hidden="true">${s.n}</div>
      <div class="body"><h3>${esc(s.title)}</h3><p class="q">${esc(s.q)}</p><p>${esc(s.text)}</p>${stepBody(s, f)}</div></li>`).join('') +
      `<li class="step end"><div class="num" aria-hidden="true">✓</div><div class="body"><p><b>${shown} of ${rules.length} rules</b> apply to what you have told us so far.</p></div></li>`;
  }
  $('#story-steps').addEventListener('click', e => {
    const b = e.target.closest('.opts button'); if (!b) return;
    const k = b.parentElement.dataset.k, v = b.dataset.v;
    if (k === 'parts') { const gs = v.split(','); const on = gs.every(g => S.parts.has(g)); gs.forEach(g => on ? S.parts.delete(g) : S.parts.add(g)); }
    else if (k === 'spr') S.spr = v === 'null' ? null : v === 'true';
    else S[k] = S[k] === v ? '' : v;
    const y = b.getBoundingClientRect().top;
    renderStory();
    const nb = document.querySelector(`.opts[data-k="${k}"] button[data-v="${CSS.escape(v)}"]`);
    if (nb) window.scrollBy(0, nb.getBoundingClientRect().top - y);
  });
  $('#story-steps').addEventListener('change', e => {
    const i = e.target.closest('input[data-k]'); if (!i) return;
    let v = i.value === '' ? null : Number(i.value);
    if (v != null && !(v > 0)) v = null;                       // zero or negative is not a building
    if (v != null && WHOLE.includes(i.dataset.k)) v = Math.max(1, Math.round(v)); // storeys and bedrooms are whole numbers
    S[i.dataset.k] = v;
    renderStory();
  });
  renderStory();

  // ---- stair checker
  function evaluate(f) {
    f = {lands_on_slope: false, glazing_beside_stair: false, ...derive(f)};
    const res = [];
    for (const r of rules.filter(r => CHECKGROUPS.includes(r.group))) {
      const a = applies(r, f);
      if (a === false) continue;
      if ((r.overridden_by || []).find(id => applies(byId[id], f) === true)) continue;
      // points confirmed on site don't count here; a requirement with only_if counts only when its conditions hold
      const checks = r.require.filter(q => !q.site && !(q.only_if && and3(q.only_if.map(c => cond(c, f))) === false)).map(q => checkReq(q, f));
      const s = a === null ? 'unknown' : !checks.length ? 'pass' : checks.some(c => c.s === 'fail') ? 'fail' : checks.some(c => c.s === 'pass') ? 'pass' : checks.some(c => c.s === 'unknown') ? 'unknown' : 'manual';
      res.push({r, s, checks});
    }
    return res;
  }
  const presets = [
    {name: 'Basement stair in a house', icon: 'M3 21h18M5 21V10l7-5 7 5v11M9 21v-4h3v-3h3', f: {stair: true, occupancy: 'residential', serves_one_home: true, within_home: true, service_only: false, exit_stair: false, exterior: false, sprinklered: false, stair_width: 860, headroom: 1900, flight_height: 2600, risers: 13, rise: 200, run: 255, tread_depth: 280, rise_diff_adjacent: 3, rise_diff_flight: 8, handrail_height: 900}},
    {name: 'Apartment exit stair', icon: 'M5 21V3h14v18M9 7h2M13 7h2M9 11h2M13 11h2M9 15h2M13 15h2M3 21h18', f: {stair: true, occupancy: 'residential', serves_one_home: false, within_home: false, service_only: false, exit_stair: true, exterior: false, sprinklered: true, stair_width: 1100, headroom: 2050, flight_height: 1440, risers: 8, rise: 180, run: 280, tread_depth: 300, rise_diff_adjacent: 2, rise_diff_flight: 6, handrail_height: 920, drop: 2700, has_guard: true, guard_height: 1070, guard_gap: 95}},
    {name: 'Back deck of a house', icon: 'M3 12h18M5 12v9M19 12v9M3 8h18M7 8V4M11 8V4M15 8V4M19 8V4', f: {stair: true, occupancy: 'residential', serves_one_home: true, within_home: false, service_only: false, exit_stair: false, exterior: true, sprinklered: false, stair_width: 900, flight_height: 950, risers: 5, rise: 190, run: 240, tread_depth: 265, handrail_height: 900, drop: 1500, surface_above_ground: 1500, has_guard: true, guard_height: 900, guard_gap: 110}},
    {name: 'Basement bedroom window', icon: 'M4 4h16v12H4zM12 4v12M4 10h16M2 20h20', f: {bedroom: true, occupancy: 'residential', serves_one_home: true, within_home: true, sprinklered: false, window_opening_area: 0.33, window_opening_min_side: 450, window_well_clearance: 760}}
  ];
  const STORY_ONLY = ['group', 'is_house', 'storeys', 'building_area', 'occupant_load'];
  const keys = Object.keys(F).filter(k => F[k].type !== 'derived' && !STORY_ONLY.includes(k));
  $('#facts').innerHTML = keys.map(k => {
    const d = F[k], t = d.help ? ` title="${esc(d.help)}"` : '';
    if (d.type === 'bool') return `<label class="cb"${t}><input type="checkbox" name="${k}"> ${esc(d.label)}</label>`;
    if (d.type === 'enum') return `<label${t}>${esc(d.label)}<select name="${k}"><option value="">(not set)</option>${(d.values || []).map(v => `<option>${esc(v)}</option>`).join('')}</select></label>`;
    return `<label${t}>${esc(d.label)}${unit(k) ? ` (${unit(k).trim()})` : ''}<input type="number" step="any" min="0" name="${k}"></label>`;
  }).join('');
  const form = $('#facts');
  form.addEventListener('submit', e => e.preventDefault()); // Enter in a field must not reload the page
  function read() {
    const f = {};
    for (const k of keys) {
      const el = form.elements[k];
      if (F[k].type === 'bool') f[k] = el.checked;
      else if (F[k].type === 'enum') { if (el.value !== '') f[k] = el.value; }
      else { const bad = el.value !== '' && !(Number(el.value) >= 0); el.setAttribute('aria-invalid', bad); el.title = bad ? 'Enter a number of 0 or more' : (F[k].help || ''); if (el.value !== '' && !bad) f[k] = Number(el.value); }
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
        <div><a href="#r-${x.r.id}">${esc(x.r.title)}</a> <span class="fine">${cite(x.r)}</span>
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
  const openTo = t => { let d = t.closest('details'); while (d) { d.open = true; d = d.parentElement.closest('details'); } };
  document.addEventListener('click', e => {  // a link to a rule unfolds the list that holds it
    const a = e.target.closest('a[href^="#r-"]'); if (!a) return;
    const id = a.getAttribute('href').slice(1); let t = document.getElementById(id);
    if (!t) { // the project steps hide this rule: switch its part back on, or show the rule right here
      const r = byId[id.slice(2)]; if (!r) return;
      e.preventDefault();
      const part = PARTS.find(([, gs]) => gs.includes(r.group));
      if (part && !part[1].every(g => S.parts.has(g))) { part[1].forEach(g => S.parts.add(g)); renderStory(); t = document.getElementById(id); }
      if (!t) {
        const li = a.closest('li') || a.parentElement, old = li.querySelector('.rule-here');
        if (old) old.remove(); else li.insertAdjacentHTML('beforeend', `<div class="rule-here"><p class="fine">The answers in "Your project" hide this rule from the steps above. Here it is:</p>${card(r).replace(` id="r-${r.id}"`, '')}</div>`);
        return;
      }
      openTo(t); t.scrollIntoView({ behavior: 'smooth', block: 'start' }); history.replaceState(null, '', '#' + id); return;
    }
    openTo(t);
  });

  // ---- coverage of Part 9, Section by Section
  fetch('data/code/coverage.json').then(r => r.json()).then(cov => {
    $('#cov-total').textContent = fmt(cov.articles);
    $('#cov').innerHTML = `<p class="cov-sum"><b>${cov.rewritten} of ${fmt(cov.articles)}</b> Articles rewritten (${(100 * cov.rewritten / cov.articles).toFixed(1)}%)</p>` +
      cov.sections.map(s => `<div class="cov-row${s.rewritten ? ' on' : ''}"><span class="cov-n">${s.section}</span><span class="cov-t">${esc(s.title)}</span>
        <span class="cov-bar" title="${s.rewritten} of ${s.articles} Articles"><i style="--p:${(100 * s.rewritten / s.articles).toFixed(1)}%"></i></span><span class="cov-c">${s.rewritten}/${s.articles}</span></div>`).join('');
  });

  // ---- example record and bugs
  const ex = JSON.stringify(Object.fromEntries(Object.entries(byId['stair-width-exit-one-home']).filter(([k]) => k !== 'group')), null, 2)
    .replace(/\{\s+([^{}\[\]]*?)\s+\}/g, (m, x) => '{ ' + x.replace(/\s*\n\s*/g, ' ') + ' }')
    .replace(/\[\s+([^{}\[\]]*?)\s+\]/g, (m, x) => '[' + x.replace(/\s*\n\s*/g, ' ') + ']');
  $('#example').innerHTML = esc(ex)
    .replace(/(&quot;[^&]*?&quot;)(\s*:)/g, '<span class="k">$1</span>$2')
    .replace(/(:\s*|\[\s*|,\s*)(&quot;[^&]*?&quot;)/g, '$1<span class="s">$2</span>')
    .replace(/\b(\d+|true|false)\b(?![^<]*<\/span>)/g, '<span class="n">$1</span>');
  $('#code-bugs').innerHTML = bugIds.map(id => issById[id]).map(i => `<div class="issue ${i.severity}"><div class="meta"><span>${i.id}</span><span class="pill ${i.severity}">${i.severity}</span><span class="pill">${i.category}</span></div>
    <h3><a href="bugs.html#${i.id}">${esc(i.title)}</a></h3><p>${esc(i.summary)}</p><p class="fix"><b>Fix:</b> ${esc(i.proposed_fix)}</p></div>`).join('');
  if (location.hash) { const t = document.getElementById(location.hash.slice(1)); if (t) { openTo(t); t.scrollIntoView(); } }
})();
