// Local by-laws page: every municipal building by-law in data/access-tree.json, filterable.
(async () => {
  const $ = s => document.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const [tree, jurDoc] = await Promise.all(['data/access-tree.json', 'data/jurisdictions.json'].map(u => fetch(u).then(r => r.json())));
  if (window.BCHouses) await BCHouses.load();
  const ST = tree.statuses, pname = Object.fromEntries(jurDoc.jurisdictions.map(j => [j.code, j.name]));
  const rows = [];
  tree.places.filter(p => p.parent).forEach(p => p.docs.forEach(d => rows.push({ town: p.name, prov: p.parent, ...d })));
  tree.groups.forEach(g => (g.checked || []).forEach(d => { if (!rows.some(r => r.prov === g.parent && r.town.normalize('NFD').replace(/[̀-ͯ]/g, '') === d.town.normalize('NFD').replace(/[̀-ͯ]/g, ''))) rows.push({ prov: g.parent, ...d }); }));
  rows.forEach(r => {
    const m = /Code named: ([^.]+)/.exec(r.why || '') || /names the (\d{4}) code/.exec(r.why || '');
    r.edition = m ? m[1] : '';
    r.year = (/(19|20)\d\d/.exec(r.edition) || [''])[0];
    r.label = r.name && r.name.startsWith(r.town + ':') ? r.name.slice(r.town.length + 1).trim() : (r.name !== r.town ? r.name : '');
  });
  rows.sort((a, b) => a.prov.localeCompare(b.prov) || a.town.localeCompare(b.town, 'fr'));
  const ORDER = ['free', 'strings', 'missing', 'paid', 'unchecked', 'none'];
  const n = k => rows.filter(r => r.status === k).length;
  const old = rows.filter(r => r.year && +r.year < 2015).length;
  $('#bl-sum').innerHTML = [
    [rows.length - n('unchecked'), 'local building by-laws checked', 'In every province and territory. In Quebec and Newfoundland and Labrador each town writes the rules for houses; elsewhere towns mostly set permits, fees and inspections, and some add energy or green rules.'],
    [n('free'), 'can be read online, free and in full', 'The town posts the official text.'],
    [n('strings'), 'are free but restricted', 'Only an unofficial copy is posted, or you must ask for it by email.'],
    [n('missing'), 'are not posted online', 'We searched the town\'s website and found no text.'],
    ...(n('unchecked') ? [[n('unchecked'), 'are on our list, not checked yet', 'We know the by-law exists but have not looked for it yet.']] : []),
    [old, 'name a code edition older than 2015', 'Builders there follow rules written before the 2015, 2020 and 2025 national editions.']]
    .map(([v, l, s]) => `<div class="stat"><b>${v}</b><span>${l}</span><small>${s}</small></div>`).join('');
  const provs = [...new Set(rows.map(r => r.prov))].sort((a, b) => rows.filter(r => r.prov === b).length - rows.filter(r => r.prov === a).length);
  let P = 'all', S = 'all';
  $('#bl-prov').innerHTML = [['all', `Everywhere (${rows.length})`], ...provs.map(c => [c, `${pname[c] || c} (${rows.filter(r => r.prov === c).length})`])].map(([v, l]) => `<button type="button" data-v="${v}" aria-pressed="${v === P}">${esc(l)}</button>`).join('');
  $('#bl-st').innerHTML = [['all', 'Any access'], ...ORDER.filter(k => n(k)).map(k => [k, `${ST[k].label} (${n(k)})`]), ['old', `Older than 2015 (${old})`]].map(([v, l]) => `<button type="button" data-v="${v}" aria-pressed="${v === S}">${esc(l)}</button>`).join('');
  $('#bl-note').textContent = (tree.note_checks || '') + ' "Code edition named" is filled in only where the by-law text names one; blank means we did not find an edition in it.';
  const draw = () => {
    const fold = t => String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); // "montreal" finds Montréal
    const q = fold($('#bl-q').value.trim());
    const f = rows.filter(r => (P === 'all' || r.prov === P) && (S === 'all' || (S === 'old' ? r.year && +r.year < 2015 : r.status === S)) &&
      (!q || fold([r.town, r.name, r.why, r.edition, pname[r.prov]].join(' ')).includes(q)));
    $('#bl-list').innerHTML = f.length ? `<div class="table-wrap"><table><thead><tr><th>Town</th><th>Province</th><th>By-law</th><th>Code edition named</th><th>Can you read it?</th><th>What we found</th><th>About houses</th></tr></thead><tbody>${f.map(r => `<tr data-r="${rows.indexOf(r)}">
      <td><b>${esc(r.town)}</b></td><td>${esc(pname[r.prov] || r.prov)}</td>
      <td>${r.url ? `<a href="${esc(r.url)}" rel="noopener">${esc(r.label || 'Link')}</a>` : esc(r.label)}</td>
      <td>${r.year ? `<b${+r.year < 2015 ? ' class="tb"' : ''}>${esc(r.year)}</b>` : ''}</td>
      <td><span class="tag st-${r.status}">${esc(ST[r.status].label)}</span></td>
      <td><small>${esc((r.why || '').replace(/\s*Code named: [^.]+\.?/, ''))}</small></td>
      <td>${window.BCHouses && BCHouses.get(r.prov, r.town) ? '<button type="button" class="hs-open" aria-expanded="false">Summary</button>' : ''}</td></tr>`).join('')}</tbody></table></div><p class="fine">${f.length} shown.</p>` : '<p class="muted">Nothing matches.</p>';
  };
  const seg = (id, set) => $(id).addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; set(b.dataset.v); $(id).querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b)); draw(); });
  seg('#bl-prov', v => { P = v; }); seg('#bl-st', v => { S = v; });
  $('#bl-list').addEventListener('click', e => { // open the house summary under its row
    const b = e.target.closest('.hs-open'); if (!b) return; const tr = b.closest('tr'), r = rows[+tr.dataset.r], open = b.getAttribute('aria-expanded') === 'true';
    b.setAttribute('aria-expanded', !open); b.textContent = open ? 'Summary' : 'Close';
    if (open) { tr.nextElementSibling.remove(); return; }
    tr.insertAdjacentHTML('afterend', `<tr class="hs-row"><td colspan="7">${BCHouses.html(r.prov, r.town, r)}</td></tr>`);
  });
  $('#bl-q').addEventListener('input', draw);
  const q0 = new URLSearchParams(location.search).get('q'); if (q0) $('#bl-q').value = q0;
  draw();
})();
