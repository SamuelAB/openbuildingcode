// Local rules database page: every subject a town construction by-law can regulate, against every town.
// Data: data/local-rules/subjects.json (the subjects), towns.json (what each by-law sets), built by tools/build_local_rules.py
(async () => {
  const $ = s => document.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const [sub, db] = await Promise.all(['data/local-rules/subjects.json', 'data/local-rules/towns.json'].map(u => fetch(u).then(r => r.json())));
  const S = sub.subjects, G = sub.groups, T = db.towns, keys = Object.keys(T);
  const readK = keys.filter(k => T[k].read === 'full' || T[k].read === 'part');
  const full = keys.filter(k => T[k].read === 'full');
  const PROV = { QC: 'Quebec', NL: 'Newfoundland and Labrador' };
  const fmt = n => n == null ? '' : (Math.round(n * 100) / 100).toLocaleString('en-CA');
  const pct = (a, b) => b ? Math.round(100 * a / b) : 0;
  const c = db.counts;
  $('#lr-sum').innerHTML = [
    [c.full, 'town by-laws read in full', `Out of the ${c.towns.toLocaleString('en-CA')} towns on our list that write their own construction by-law.`],
    [c.part, 'read in part', 'Only part of the text was online or readable.'],
    [S.length, 'subjects compared', 'Topics such as foundation depth or backwater valves, so the towns can be lined up side by side.'],
    [c.rules, 'rules recorded', 'Each is one requirement a by-law sets, with its value and article number.'],
    [c.not_yet + c.none, 'by-laws not read yet', `${c.none} have no text we could find online; ${c.not_yet} are still waiting for us to read them.`]]
    .map(([v, l, t]) => `<div class="stat"><b>${v.toLocaleString('en-CA')}</b><span>${l}</span><small>${t}</small></div>`).join('');
  const UNIT = { count: '', h: 'hours', year: '' };
  const unit = u => UNIT[u] ?? u;
  const ask = x => x.s.ask ? x.s.ask.charAt(0).toLowerCase() + x.s.ask.slice(1).replace(/, in metres$/, '') : '';

  // per subject: towns that set it (with the first number found), towns read in full that are silent
  const stat = S.map(s => {
    const has = readK.filter(k => T[k].rules[s.id]);
    const silent = full.filter(k => !T[k].rules[s.id]);
    const nums = has.map(k => (T[k].rules[s.id].find(i => i.n != null) || {}).n).filter(n => n != null);
    const vals = [...new Set(nums)].sort((a, b) => a - b);
    return { s, has, silent, nums, vals, share: pct(has.length, has.length + silent.length) };
  });

  // headline findings, computed from the data
  const by = (f) => [...stat].sort(f);
  const top = by((a, b) => b.has.length - a.has.length).slice(0, 5);
  const spread = by((a, b) => b.vals.length - a.vals.length).filter(x => x.vals.length >= 3).slice(0, 5);
  const rare = stat.filter(x => x.has.length && x.has.length <= 3);
  $('#lr-find').innerHTML = `
    <li><b>The same few subjects everywhere.</b> Of the ${readK.length} by-laws we have read, the most common subjects are ${top.map(x => `${esc(x.s.name.toLowerCase())} (${x.has.length} towns)`).join(', ')}.</li>
    <li><b>Same subject, different numbers.</b> Where towns set a number for the same thing, they rarely agree:</li>
    ${spread.map(x => `<li class="sub">${esc(x.s.name)} (${esc(ask(x))}): ${x.has.length} towns set it, using ${x.vals.length} different values, from ${fmt(x.vals[0])} to ${fmt(x.vals[x.vals.length - 1])} ${esc(unit(x.s.unit))}.</li>`).join('')}
    <li><b>Rare local choices</b>, set by 3 towns or fewer, which builders from elsewhere will not expect: ${rare.map(x => `${esc(x.s.name.toLowerCase())} (${x.has.map(k => esc(T[k].town)).join(', ')})`).join('; ') || 'none yet'}.</li>
    <li><b>Rules that fit none of these subjects:</b> ${c.other.toLocaleString('en-CA')} more, listed under each town below.</li>`;

  // the subject table
  let grp = 'all';
  $('#lr-groups').innerHTML = [['all', 'All subjects'], ...Object.entries(G)].map(([v, l]) => `<button type="button" data-v="${v}" aria-pressed="${v === grp}">${esc(l)}</button>`).join('');
  const bar = x => `<span class="lr-bar" title="${x.has.length} set it, ${x.silent.length} silent"><i style="width:${x.share}%"></i></span>`;
  const drawSubjects = () => {
    const rows = stat.filter(x => grp === 'all' || x.s.group === grp).sort((a, b) => b.has.length - a.has.length);
    $('#lr-subjects').innerHTML = `<div class="table-wrap"><table><thead><tr><th>Subject</th><th>What it is for</th><th>Towns that set it</th><th title="Among the by-laws we read in full">Towns that say nothing about it</th><th title="Towns that set it, out of all towns we read in full or in part that set it or say nothing">Share of towns that set it</th><th>Values the towns chose</th><th>What the national code does</th></tr></thead><tbody>${rows.map(x => `
      <tr><td><button type="button" class="lr-open" data-s="${x.s.id}" aria-expanded="false">${esc(x.s.name)}</button></td><td><small>${esc(x.s.aim)}</small></td>
      <td><b>${x.has.length}</b></td><td>${x.silent.length}</td><td class="lr-share">${bar(x)} ${x.share}%</td>
      <td>${x.vals.length >= 2 ? `${x.vals.length} different values, from ${fmt(x.vals[0])} to ${fmt(x.vals[x.vals.length - 1])} ${esc(unit(x.s.unit))}` : x.vals.length ? `${fmt(x.vals[0])} ${esc(unit(x.s.unit))}` : ''}</td>
      <td><small>${esc(x.s.national)}</small></td></tr>
      <tr class="lr-detail" id="lr-d-${x.s.id}" hidden><td colspan="7"></td></tr>`).join('')}</tbody></table></div>`;
  };
  const townList = x => {
    const rows = x.has.map(k => ({ k, t: T[k], r: T[k].rules[x.s.id] })).sort((a, b) => ((a.r.find(i => i.n != null) || {}).n ?? 1e9) - ((b.r.find(i => i.n != null) || {}).n ?? 1e9) || a.t.town.localeCompare(b.t.town, 'fr'));
    return `<p class="fine">${x.has.length} towns set it${x.silent.length ? `; silent in ${x.silent.length}: ${x.silent.map(k => esc(T[k].town)).join(', ')}` : ''}.</p>
      <ul class="lr-vals">${rows.map(({ t, r }) => `<li><b>${esc(t.town)}</b>: ${r.map(i => `${esc(i.v)}${i.art ? ` <span class="muted">(art. ${esc(i.art)})</span>` : ''}`).join(' ')} <a href="${esc(t.url)}" rel="noopener">by-law</a></li>`).join('')}</ul>`;
  };
  $('#lr-subjects').addEventListener('click', e => {
    const b = e.target.closest('.lr-open'); if (!b) return;
    const row = $('#lr-d-' + b.dataset.s), open = b.getAttribute('aria-expanded') !== 'true';
    if (open && !row.dataset.done) { row.firstElementChild.innerHTML = townList(stat.find(x => x.s.id === b.dataset.s)); row.dataset.done = 1; }
    row.hidden = !open; b.setAttribute('aria-expanded', open);
  });
  $('#lr-groups').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; grp = b.dataset.v; $('#lr-groups').querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b)); drawSubjects(); });
  drawSubjects();

  // the grid: one row per town read, one column per subject
  const cols = S.filter(s => stat.find(x => x.s === s).has.length);
  const sorted = readK.sort((a, b) => Object.keys(T[b].rules).length - Object.keys(T[a].rules).length);
  $('#lr-grid').innerHTML = `<div class="table-wrap"><table class="lr-grid"><thead><tr><th>Town</th><th>Read</th><th>Subjects set</th>${cols.map(s => `<th title="${esc(s.name)}"><span>${esc(s.name)}</span></th>`).join('')}</tr></thead><tbody>${sorted.map(k => {
    const t = T[k];
    return `<tr><td><a href="#town=${encodeURIComponent(k)}">${esc(t.town)}</a></td><td>${t.read === 'full' ? 'full' : 'part'}</td><td>${Object.keys(t.rules).length}</td>${cols.map(s => t.rules[s.id] ? `<td class="on" title="${esc(t.town)}: ${esc(t.rules[s.id][0].v)}">●</td>` : `<td class="${t.read === 'full' ? 'off' : 'unk'}" title="${t.read === 'full' ? 'silent' : 'not in the part read'}">${t.read === 'full' ? '·' : '?'}</td>`).join('')}</tr>`;
  }).join('')}</tbody></table></div><p class="fine">● sets a rule · silent (read in full) · ? not in the part we could read. Hover a dot for the rule.</p>`;

  // one town
  const pick = $('#lr-town');
  pick.innerHTML = '<option value="">Pick a town</option>' + keys.sort((a, b) => T[a].town.localeCompare(T[b].town, 'fr')).map(k => `<option value="${esc(k)}">${esc(T[k].town)} (${esc(PROV[T[k].prov] || T[k].prov)})${T[k].read === 'full' || T[k].read === 'part' ? '' : ': not read yet'}</option>`).join('');
  const showTown = k => {
    const t = T[k]; if (!t) { $('#lr-one').innerHTML = ''; return; }
    const set = S.filter(s => t.rules[s.id]);
    const why = { none: 'We could not read this by-law', 'not yet': 'Not read yet' }[t.read];
    $('#lr-one').innerHTML = `<div class="box info"><h3>${esc(t.town)}</h3><p class="fine">${esc(t.title)}${t.adopted ? `, ${esc(t.adopted)}` : ''}. <a href="${esc(t.url)}" rel="noopener">Read the by-law</a>. ${why ? esc(why) + (t.reason ? ': ' + esc(t.reason) : '') + '.' : t.read === 'part' ? 'Read in part' + (t.reason ? ': ' + esc(t.reason) : '') + '.' : `Read in full: sets ${set.length} of ${S.length} subjects.`}</p>
      ${set.length ? `<div class="table-wrap"><table><thead><tr><th>Subject</th><th>What the by-law sets</th><th>Article</th><th>How many other towns set it</th></tr></thead><tbody>${set.map(s => `<tr><td>${esc(s.name)}</td><td>${t.rules[s.id].map(i => esc(i.v)).join('<br>')}</td><td>${t.rules[s.id].map(i => esc(i.art)).join('<br>')}</td><td>${stat.find(x => x.s === s).has.length - 1}</td></tr>`).join('')}</tbody></table></div>` : ''}
      ${t.other.length ? `<p class="lbl">Other rules</p><ul>${t.other.map(i => `<li>${esc(i.v)}${i.art ? ` <span class="muted">(art. ${esc(i.art)})</span>` : ''}</li>`).join('')}</ul>` : ''}</div>`;
  };
  pick.addEventListener('change', () => { location.hash = pick.value ? 'town=' + encodeURIComponent(pick.value) : ''; });
  const fromHash = () => { const m = /town=([^&]+)/.exec(location.hash); if (m) { const k = decodeURIComponent(m[1]); pick.value = k; showTown(k); $('#one').scrollIntoView(); } };
  window.addEventListener('hashchange', fromHash); fromHash();
})();
