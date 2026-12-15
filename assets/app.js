(async function () {
  const [issuesDoc, jurDoc] = await Promise.all([
    fetch('data/issues.json').then(r => r.json()),
    fetch('data/jurisdictions.json').then(r => r.json())
  ]);
  const issues = issuesDoc.issues;
  const jurs = jurDoc.jurisdictions;
  const jurName = Object.fromEntries(jurs.map(j => [j.code, j.name]));
  const $ = s => document.querySelector(s);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

  // stats
  const count = f => issues.filter(f).length;
  const nVer = count(i => i.status === 'verified'), nPlaces = new Set(issues.map(i => i.jurisdiction).filter(c => c !== 'CA')).size;
  $('#stats').innerHTML = [
    [issues.length, 'bugs logged', 'Problems in how the codes are written, published or adopted. Each one has its source and a proposed fix.'],
    [count(i => i.severity === 'high'), 'are high severity', 'They affect most projects, or leave people unsure what the law says, across Canada.'],
    [`${nPlaces} of 13`, 'provinces and territories have a bug of their own', `The other ${count(i => i.jurisdiction === 'CA')} bugs are in the national codes, so they reach every province.`],
    [nVer, 'are checked against an official source', `The other ${issues.length - nVer} were reported by people in the industry, or still need their source added.`]
  ].map(([n, l, s]) => `<div class="stat"><b>${n}</b><span>${l}</span><small>${s}</small></div>`).join('');
  const CAT = k => (issuesDoc.categories[k] || k).split(':')[0];
  const SEV = {high: 'High severity', medium: 'Medium severity', low: 'Low severity'};
  const STATUS = {verified: 'Checked against an official source', reported: 'Reported, not yet checked by us', 'needs-verification': 'Source still to add'};

  // filters
  for (const j of jurs) $('#f-jur').insertAdjacentHTML('beforeend', `<option value="${j.code}">${esc(j.name)}</option>`);
  for (const [k, v] of Object.entries(issuesDoc.categories)) $('#f-cat').insertAdjacentHTML('beforeend', `<option value="${k}" title="${esc(v)}">${esc(v.split(':')[0])}</option>`);

  const fold = t => String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  // the filters live in the address (bugs.html?jur=ON&sev=high), so a filtered list can be shared
  const FIELDS = { jur: '#f-jur', cat: '#f-cat', sev: '#f-sev', status: '#f-status', q: '#f-q' };
  const remember = () => {
    const u = new URLSearchParams(); let any = false;
    for (const [k, sel] of Object.entries(FIELDS)) { const v = $(sel).value.trim(); if (v) { u.set(k, v); any = true; } }
    $('#f-reset').hidden = !any;
    const qs = u.toString(); history.replaceState(null, '', location.pathname + (qs ? '?' + qs : '') + location.hash);
  };
  const p0 = new URLSearchParams(location.search);
  for (const [k, sel] of Object.entries(FIELDS)) { const v = p0.get(k); if (v && (k === 'q' || [...$(sel).options].some(o => o.value === v))) $(sel).value = v; }
  $('#f-reset').addEventListener('click', () => { for (const sel of Object.values(FIELDS)) $(sel).value = ''; limit = 10; render(); $('#f-jur').focus(); });
  let limit = 10;
  const needed = id => { const k = [...issues].sort((a, b) => ({high: 0, medium: 1, low: 2})[a.severity] - ({high: 0, medium: 1, low: 2})[b.severity] || a.id.localeCompare(b.id)).findIndex(i => i.id === id); if (k >= limit) limit = k + 1; };
  function render() {
    const fj = $('#f-jur').value, fc = $('#f-cat').value, fs = $('#f-sev').value, fst = $('#f-status').value, q = fold($('#f-q').value.trim());
    remember();
    const sevRank = {high: 0, medium: 1, low: 2};
    const list = issues
      .filter(i => (!fj || i.jurisdiction === fj) && (!fc || i.category === fc) && (!fs || i.severity === fs) && (!fst || i.status === fst))
      .filter(i => !q || fold(i.id + ' ' + i.title + ' ' + i.summary + ' ' + i.proposed_fix).includes(q))
      .sort((a, b) => sevRank[a.severity] - sevRank[b.severity] || a.id.localeCompare(b.id));
    const total = list.length, shown = list.slice(0, limit);
    $('#list').innerHTML = shown.map(i => `
      <article class="issue with-art ${i.severity}" id="${i.id}">
        <div class="art-slot">${window.BCArt ? BCArt.svg(BCArt.has(i.id) ? i.id : 'fallback') : ''}</div>
        <div>
        <div class="meta"><span>${i.id}</span><span class="pill place">${window.BCFlag ? BCFlag(i.jurisdiction, 1) : ''}${esc(jurName[i.jurisdiction] || i.jurisdiction)}</span><span class="pill" title="${esc(issuesDoc.categories[i.category] || '')}">${esc(CAT(i.category))}</span><span class="pill ${i.severity}" title="${esc(issuesDoc.severity_scale[i.severity] || '')}">${SEV[i.severity] || i.severity}</span><span class="pill" title="${esc(issuesDoc.status_scale[i.status] || '')}">${STATUS[i.status] || i.status}</span></div>
        <h3>${esc(i.title)}</h3>
        <p>${esc(i.summary)}</p>
        <ul>${i.evidence.map(e => `<li><a href="${esc(e.url)}" rel="noopener">${esc(e.label)}</a></li>`).join('')}</ul>
        <div class="fix"><b>Proposed fix:</b> ${esc(i.proposed_fix)}</div>
        </div>
      </article>`).join('') + (total > limit ? `<p class="more-row"><span class="muted">Showing ${limit} of ${total} bugs, most severe first.</span> <button type="button" class="btn" id="more">Show 10 more</button> <button type="button" class="btn" id="all">Show all ${total}</button></p>` : '') || '<p class="muted">No bugs match these filters.</p>';
    const m = $('#more'), al = $('#all');
    if (m) m.onclick = () => { limit += 10; render(); };
    if (al) al.onclick = () => { limit = 1e9; render(); };
    if (window.BCArt) BCArt.watch($('#list'));
  }
  ['#f-jur', '#f-cat', '#f-sev', '#f-status'].forEach(s => $(s).addEventListener('change', () => { limit = 10; render(); }));
  $('#f-q').addEventListener('input', () => { limit = 10; render(); });
  const hashJur = location.hash.match(/^#jur-(\w+)/);
  if (hashJur) $('#f-jur').value = hashJur[1];
  const toBug = () => { const h = location.hash.match(/^#([A-Z]{2}-\d{3})$/); if (!h) return; needed(h[1]); render(); const el = document.getElementById(h[1]); if (el) el.scrollIntoView(); };
  render();
  toBug();
  addEventListener('hashchange', toBug);
})();
