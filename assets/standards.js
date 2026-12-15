(async () => {
  const $ = s => document.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const { meta, standards } = await (await fetch('data/standards.json')).json();
  const LBL = { paid: 'Paid', view: 'Read online only', free: 'Free' };
  const c = meta.counts;
  $('#std-sum').innerHTML = [
    [c.mandatory, 'standards made mandatory by the national code', 'A standard is a document written by an outside body, such as CSA Group. Once the code names it, following it is the law.'],
    [c.mandatory_paid, 'of them are sold', 'You must buy a copy, usually a PDF for one person, from the publisher.'],
    [c.mandatory_view, 'can be read online only, after signing up', 'Free to view on screen with an account; no download, no printing.'],
    [c.mandatory_free, 'are free', 'Posted openly by the publisher or a government.']]
    .map(([n, l, t]) => `<div class="stat"><b>${n}</b><span>${l}</span><small>${t}</small></div>`).join('');
  const k$ = n => 'CA$' + Math.round(n).toLocaleString('en-CA');
  const KL = { design: 'Design or installation rule', product: 'Product specification', test: 'Test method' };
  if (meta.cost) {
    const C = meta.cost, miss = standards.filter(s => s.mandatory && s.access === 'paid' && s.price_cad == null);
    $('#std-cost').innerHTML = `<div class="stats"><div class="stat"><b>${k$(C.total_cad)}</b><span>to buy one copy of each of the ${C.priced} paid standards we could price</span></div><div class="stat"><b>${C.paid - C.priced}</b><span>more are sold, but no store shows a price without an account, a quote or a request</span></div></div>
    <p class="fine">${esc(C.basis)} ${esc(C.rate)}. Prices in US dollars or Swiss francs were converted at that rate. The real cost is higher: the ${C.paid - C.priced} unpriced ones are not counted, and many standards are sold only as yearly subscriptions to a whole collection.</p>
    <h2>Who actually buys them</h2><div class="table-wrap"><table><thead><tr><th>What the standard is</th><th>Who really uses it</th><th>Paid</th><th>Cost of the ones we priced</th></tr></thead><tbody>${['design', 'product', 'test'].map(x => { const b = C.by_kind[x]; return `<tr><td><b>${KL[x]}</b></td><td><small>${esc(meta.kinds[x])}</small></td><td>${b.paid}</td><td>${k$(b.total_cad)}<br><small>${b.priced} of ${b.paid} priced</small></td></tr>`; }).join('')}</tbody></table></div>
    ${C.ulc ? `<p><b>Underwriters Laboratories of Canada:</b> ${esc(C.ulc.note)} Buying a PDF of each of the ${C.ulc.priced} priced ones would cost ${k$(C.ulc.buy_total_cad)}.</p>` : ''}
    <details><summary>The ${miss.length} paid standards with no price shown, and why</summary><ul class="cols">${miss.map(s => `<li><b>${esc(s.publisher)} ${esc(s.number)}</b>, ${esc(s.title)}${s.price_note ? `: <small>${esc(s.price_note)}</small>` : ''}</li>`).join('')}</ul></details>`;
  }
  $('#std-legend').innerHTML = Object.entries(meta.access).map(([k, v]) => `<li><b>${LBL[k]}:</b> ${esc(v)}</li>`).join('');
  $('#std-rule').textContent = meta.mandatory_rule + ' ' + meta.provinces + ' ' + (meta.plain_note || '');
  const KINDS = [['paid', `Mandatory and paid (${c.mandatory_paid})`], ['view', `Read online only (${c.mandatory_view})`], ['free', `Mandatory and free (${c.mandatory_free})`], ['notes', `Only in explanatory notes (${c.all - c.mandatory})`]];
  let k = 'paid';
  $('#std-k').innerHTML = KINDS.map(([v, l]) => `<button data-k="${v}" aria-pressed="${v === k}">${l}</button>`).join('');
  const refs = r => { const law = r.referenced_in.filter(x => !/^(Table )?A-/.test(x)), notes = r.referenced_in.length - law.length; return esc((law.length ? law : r.referenced_in).join(', ')) + (law.length && notes ? `<br><small>plus ${notes} explanatory note${notes > 1 ? 's' : ''}</small>` : ''); };
  const draw = () => {
    const q = $('#std-q').value.trim().toLowerCase();
    const f = standards.filter(r => (q ? true : (k === 'notes' ? !r.mandatory : r.mandatory && r.access === k)) &&
      (!q || [r.publisher, r.publisher_name, r.number, r.title, r.about, r.used_by, KL[r.kind], ...r.referenced_in].join(' ').toLowerCase().includes(q)));
    $('#std-list').innerHTML = f.length ? `<div class="table-wrap"><table><thead><tr><th>Standard and what it covers</th><th>Who uses it</th><th>Publisher and edition</th><th>Code articles that require it</th><th>Access and price</th></tr></thead><tbody>${f.map(r => `<tr>
      <td><b>${esc(r.title)}</b>${r.kind ? ` <span class="tag">${KL[r.kind]}</span>` : ''}${r.about ? `<br>${esc(r.about)}` : ''}</td>
      <td>${r.used_by ? `<small><b>Used by:</b> ${esc(r.used_by)}</small>` : ''}${r.applies_to && r.applies_to.length ? `<br><small><b>Applies to:</b> ${esc(r.applies_to.join('; '))}</small>` : ''}</td>
      <td>${esc(r.publisher_name)}<br><small>${esc(r.number)}</small>${r.current_edition ? `<br><small>Sold today: ${esc(r.current_edition)}</small>` : ''}</td>
      <td><small>${refs(r)}</small>${r.mandatory ? '' : '<br><small>Explanatory note only</small>'}</td>
      <td><span class="tag st-${r.access}">${LBL[r.access]}</span>${r.price ? `<br>${r.store_url ? `<a href="${esc(r.store_url)}" rel="noopener">${esc(r.price)}</a>` : esc(r.price)}` : r.access === 'paid' ? `<br><small>Sold by ${esc(r.publisher)}; no price shown${r.store_url ? `, <a href="${esc(r.store_url)}" rel="noopener">store page</a>` : ''}</small>` : ''}${(r.price_cad ?? r.buy_cad) != null && r.price_currency !== 'CAD' ? `<br><small>about ${k$(r.price_cad ?? r.buy_cad)}</small>` : ''}${r.access === 'view' && r.access_note ? `<br><small>${esc(r.access_note)}</small>` : ''}${r.cited_status && /withdrawn|superseded|archived|no longer/i.test(r.cited_status) ? `<br><small>Edition the code names: ${esc(r.cited_status)}</small>` : ''}</td></tr>`).join('')}</tbody></table></div><p class="fine">${f.length} shown.</p>` : '<p class="muted">Nothing matches.</p>';
  };
  $('#std-k').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; k = b.dataset.k; $('#std-q').value = ''; $('#std-k').querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b)); draw(); });
  $('#std-q').addEventListener('input', draw);
  const q0 = new URLSearchParams(location.search).get('q'); if (q0) $('#std-q').value = q0;
  draw();
  if (q0) { const t = $('#std-list tbody tr'); if (t) { t.classList.add('hit'); setTimeout(() => t.scrollIntoView({ block: 'center' }), 50); } }
})();
