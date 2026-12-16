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
  const HL = { label: 'Check the mark', listing: 'Pick a listed product', report: 'Hire a certified specialist', read: 'Must be read' };
  const HW = { label: 'A product with the stamp or certification mark', listing: 'A product or assembly already tested and listed', report: 'A certified specialist\u2019s report or certificate', read: 'Someone on the project reads it and applies it' };
  const RL = { builder: 'Builder', designer: 'Designer or engineer', trade: 'Installing trade', owner: 'Owner or operator' };
  const roles = r => r.read_by.map(x => RL[x]).join(', ');
  const howTag = r => `<span class="tag st ${r.how === 'read' ? 'st-strings' : 'st-free'}">${HL[r.how]}</span>`;
  const who = () => {
    if (!meta.by_how) return '';
    const B = meta.by_how, R = meta.by_reader, nobody = B.label.all + B.listing.all + B.report.all, nobodyPaid = B.label.paid + B.listing.paid + B.report.paid;
    const sold = b => `${b.paid}${b.view ? `<br><small>+ ${b.view} read online only</small>` : ''}`;
    return `<h2 id="who-reads">Who actually has to read them</h2>
    <p>A standard named in the code is not always something you have to read. When the code says plywood must meet CSA O121, the builder only buys plywood with the stamp on it; the mill and the certifier read the standard. When it says gas piping must be installed to CSA B149.1, the gas fitter has to know that standard. For each of the ${c.mandatory} mandatory standards we worked out which case it is.</p>
    <div class="stats"><div class="stat"><b>${nobody}</b><span>nobody on the project has to read</span><small>You buy a marked or tested product, or hire a certified specialist. ${nobodyPaid} of them are sold, but the price falls on the maker or the lab, not on you.</small></div><div class="stat"><b>${B.read.all}</b><span>someone on the project must read and apply</span><small>${B.read.paid} of them are sold and ${B.read.view} can only be read on screen. These are the ones that make paying for the law a real problem.</small></div><div class="stat"><b>${R.builder.all}</b><span>must be read by the builder</span><small>${R.trade.all} by an installing trade, ${R.designer.all} by a designer or engineer, ${R.owner.all} by the owner once the building is in use.</small></div></div>
    <div class="table-wrap"><table><thead><tr><th>How you meet it</th><th>What you need</th><th>Mandatory</th><th>Sold</th><th>Cost of the ones we priced</th></tr></thead><tbody>${['label', 'listing', 'report', 'read'].map(h => { const b = B[h]; return `<tr><td>${howTag({ how: h })}</td><td><b>${HW[h]}</b><br><small>${esc(meta.how[h])}</small></td><td>${b.all}</td><td>${sold(b)}</td><td>${b.priced ? `${k$(b.total_cad)}<br><small>${b.priced} of ${b.paid} priced</small>` : b.paid ? '<small>no price shown</small>' : '\u2014'}</td></tr>`; }).join('')}</tbody></table></div>
    <h3>When it must be read, by whom</h3>
    <div class="table-wrap"><table><thead><tr><th>Who must read it</th><th>Mandatory standards</th><th>Sold</th><th>Cost of the ones we priced</th></tr></thead><tbody>${Object.keys(RL).map(x => { const b = R[x]; return `<tr><td><b>${esc(meta.readers[x])}</b></td><td><a href="#std-list" data-r="${x}">${b.all}</a></td><td>${sold(b)}</td><td>${b.priced ? `${k$(b.total_cad)}<br><small>${b.priced} of ${b.paid} priced</small>` : b.paid ? '<small>no price shown</small>' : '\u2014'}</td></tr>`; }).join('')}</tbody></table></div>
    <p class="fine">Some standards must be read by more than one group, so the rows add up to more than ${B.read.all}. ${esc(meta.how_note)}</p>`;
  };
  if (meta.cost) {
    const C = meta.cost, miss = standards.filter(s => s.mandatory && s.access === 'paid' && s.price_cad == null);
    $('#std-cost').innerHTML = `<div class="stats"><div class="stat"><b>${k$(C.total_cad)}</b><span>to buy one copy of each of the ${C.priced} paid standards we could price</span></div><div class="stat"><b>${C.paid - C.priced}</b><span>more are sold, but no store shows a price without an account, a quote or a request</span></div></div>
    <p class="fine">${esc(C.basis)} ${esc(C.rate)}. Prices in US dollars or Swiss francs were converted at that rate. The real cost is higher: the ${C.paid - C.priced} unpriced ones are not counted, and many standards are sold only as yearly subscriptions to a whole collection.</p>
    ${who()}
    ${C.ulc ? `<p><b>Underwriters Laboratories of Canada:</b> ${esc(C.ulc.note)} Buying a PDF of each of the ${C.ulc.priced} priced ones would cost ${k$(C.ulc.buy_total_cad)}.</p>` : ''}
    <details><summary>The ${miss.length} paid standards with no price shown, and why</summary><ul class="cols">${miss.map(s => `<li><b>${esc(s.publisher)} ${esc(s.number)}</b>, ${esc(s.title)}${s.price_note ? `: <small>${esc(s.price_note)}</small>` : ''}</li>`).join('')}</ul></details>`;
  }
  $('#std-legend').innerHTML = Object.entries(meta.access).map(([k, v]) => `<li><b>${LBL[k]}:</b> ${esc(v)}</li>`).join('');
  $('#std-rule').textContent = meta.mandatory_rule + ' ' + meta.provinces + ' ' + (meta.plain_note || '');
  const KINDS = [['all', `All mandatory (${c.mandatory})`], ['paid', `Mandatory and paid (${c.mandatory_paid})`], ['view', `Read online only (${c.mandatory_view})`], ['free', `Mandatory and free (${c.mandatory_free})`], ['notes', `Only in explanatory notes (${c.all - c.mandatory})`]];
  let k = 'paid', rd = 'any';
  const RK = [['any', 'Any'], ['read', 'Must be read'], ...Object.entries(RL), ['nobody', 'Nobody has to read it']];
  const rOk = r => rd === 'any' || (rd === 'read' ? r.how === 'read' : rd === 'nobody' ? r.how !== 'read' : r.read_by.includes(rd));
  const setR = v => { rd = v; $('#std-r').querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x.dataset.r === v)); };
  $('#std-r').innerHTML = RK.map(([v, l]) => `<button data-r="${v}" aria-pressed="${v === rd}">${l}</button>`).join('');
  $('#std-k').innerHTML = KINDS.map(([v, l]) => `<button data-k="${v}" aria-pressed="${v === k}">${l}</button>`).join('');
  const refs = r => { const law = r.referenced_in.filter(x => !/^(Table )?A-/.test(x)), notes = r.referenced_in.length - law.length; return esc((law.length ? law : r.referenced_in).join(', ')) + (law.length && notes ? `<br><small>plus ${notes} explanatory note${notes > 1 ? 's' : ''}</small>` : ''); };
  const draw = () => {
    const q = $('#std-q').value.trim().toLowerCase();
    const f = standards.filter(r => (q ? true : (k === 'notes' ? !r.mandatory : (k === 'all' ? r.mandatory : r.mandatory && r.access === k)) && rOk(r)) &&
      (!q || [r.publisher, r.publisher_name, r.number, r.title, r.about, r.used_by, KL[r.kind], HL[r.how], roles(r), ...r.referenced_in].join(' ').toLowerCase().includes(q)));
    $('#std-list').innerHTML = f.length ? `<div class="table-wrap"><table><thead><tr><th>Standard and what it covers</th><th>Do you have to read it?</th><th>Publisher and edition</th><th>Code articles that require it</th><th>Access and price</th></tr></thead><tbody>${f.map(r => `<tr>
      <td><b>${esc(r.title)}</b>${r.kind ? ` <span class="tag">${KL[r.kind]}</span>` : ''}${r.about ? `<br>${esc(r.about)}` : ''}</td>
      <td>${r.how ? `${howTag(r)}${r.how === 'read' ? `<br><small><b>${r.mandatory ? 'Read by' : 'Would be read by'}:</b> ${esc(roles(r))}</small>` : ''}<br>` : ''}${r.used_by ? `<small><b>Used by:</b> ${esc(r.used_by)}</small>` : ''}${r.applies_to && r.applies_to.length ? `<br><small><b>Applies to:</b> ${esc(r.applies_to.join('; '))}</small>` : ''}</td>
      <td>${esc(r.publisher_name)}<br><small>${esc(r.number)}</small>${r.current_edition ? `<br><small>Sold today: ${esc(r.current_edition)}</small>` : ''}</td>
      <td><small>${refs(r)}</small>${r.mandatory ? '' : '<br><small>Explanatory note only</small>'}</td>
      <td><span class="tag st-${r.access}">${LBL[r.access]}</span>${r.price ? `<br>${r.store_url ? `<a href="${esc(r.store_url)}" rel="noopener">${esc(r.price)}</a>` : esc(r.price)}` : r.access === 'paid' ? `<br><small>Sold by ${esc(r.publisher)}; no price shown${r.store_url ? `, <a href="${esc(r.store_url)}" rel="noopener">store page</a>` : ''}</small>` : ''}${(r.price_cad ?? r.buy_cad) != null && r.price_currency !== 'CAD' ? `<br><small>about ${k$(r.price_cad ?? r.buy_cad)}</small>` : ''}${r.access === 'view' && r.access_note ? `<br><small>${esc(r.access_note)}</small>` : ''}${r.cited_status && /withdrawn|superseded|archived|no longer/i.test(r.cited_status) ? `<br><small>Edition the code names: ${esc(r.cited_status)}</small>` : ''}</td></tr>`).join('')}</tbody></table></div><p class="fine">${f.length} shown.</p>` : '<p class="muted">Nothing matches.</p>';
  };
  $('#std-k').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; k = b.dataset.k; $('#std-q').value = ''; $('#std-k').querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b)); draw(); });
  $('#std-r').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; setR(b.dataset.r); draw(); });
  $('#std-cost').addEventListener('click', e => { const a = e.target.closest('a[data-r]'); if (!a) return; e.preventDefault(); setR(a.dataset.r); k = 'all'; $('#std-q').value = ''; $('#std-k').querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x.dataset.k === 'all')); draw(); $('#std-k').scrollIntoView({ block: 'start' }); });
  $('#std-q').addEventListener('input', draw);
  const P = new URLSearchParams(location.search), q0 = P.get('q'); if (q0) $('#std-q').value = q0;
  if (RK.some(([v]) => v === P.get('r'))) { setR(P.get('r')); k = 'all'; $('#std-k').querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x.dataset.k === 'all')); }
  draw();
  if (q0) { const t = $('#std-list tbody tr'); if (t) { t.classList.add('hit'); setTimeout(() => t.scrollIntoView({ block: 'center' }), 50); } }
})();
