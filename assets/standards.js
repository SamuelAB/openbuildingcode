(async () => {
  const $ = s => document.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const { meta, standards } = await (await fetch('data/standards.json')).json();
  const LBL = { paid: 'Paid', view: 'Read online only', free: 'Free' };
  const c = meta.counts;
  $('#std-sum').innerHTML = [[c.mandatory, 'standards made mandatory by the national code'], [c.mandatory_paid, 'of them are sold'], [c.mandatory_view, 'can be read online only, after signing up'], [c.mandatory_free, 'are free']]
    .map(([n, l]) => `<div class="stat"><b>${n}</b><span>${l}</span></div>`).join('');
  $('#std-legend').innerHTML = Object.entries(meta.access).map(([k, v]) => `<li><b>${LBL[k]}:</b> ${esc(v)}</li>`).join('');
  $('#std-rule').textContent = meta.mandatory_rule + ' ' + meta.provinces;
  const KINDS = [['paid', `Mandatory and paid (${c.mandatory_paid})`], ['view', `Read online only (${c.mandatory_view})`], ['free', `Mandatory and free (${c.mandatory_free})`], ['notes', `Only in explanatory notes (${c.all - c.mandatory})`]];
  let k = 'paid';
  $('#std-k').innerHTML = KINDS.map(([v, l]) => `<button data-k="${v}" aria-pressed="${v === k}">${l}</button>`).join('');
  const refs = r => { const a = r.referenced_in; return esc(a.slice(0, 6).join(', ') + (a.length > 6 ? ` and ${a.length - 6} more` : '')); };
  const draw = () => {
    const q = $('#std-q').value.trim().toLowerCase();
    const f = standards.filter(r => (q ? true : (k === 'notes' ? !r.mandatory : r.mandatory && r.access === k)) &&
      (!q || [r.publisher, r.publisher_name, r.number, r.title, ...r.referenced_in].join(' ').toLowerCase().includes(q)));
    $('#std-list').innerHTML = f.length ? `<div class="table-wrap"><table><thead><tr><th>Standard</th><th>Publisher</th><th>Edition the code names</th><th>Where the code uses it</th><th>Access and price</th></tr></thead><tbody>${f.map(r => `<tr>
      <td><b>${esc(r.title)}</b></td>
      <td>${esc(r.publisher_name)}</td>
      <td>${esc(r.number)}${r.current_edition ? `<br><small>Sold today: ${esc(r.current_edition)}</small>` : ''}</td>
      <td><small>${refs(r)}</small>${r.mandatory ? '' : '<br><small>Explanatory note only</small>'}</td>
      <td><span class="tag st-${r.access}">${LBL[r.access]}</span>${r.price ? `<br>${r.store_url ? `<a href="${esc(r.store_url)}" rel="noopener">${esc(r.price)}</a>` : esc(r.price)}` : r.access === 'paid' ? `<br><small>Sold by ${esc(r.publisher)}</small>` : ''}</td></tr>`).join('')}</tbody></table></div><p class="fine">${f.length} shown.</p>` : '<p class="muted">Nothing matches.</p>';
  };
  $('#std-k').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; k = b.dataset.k; $('#std-q').value = ''; $('#std-k').querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b)); draw(); });
  $('#std-q').addEventListener('input', draw);
  const q0 = new URLSearchParams(location.search).get('q'); if (q0) $('#std-q').value = q0;
  draw();
})();
