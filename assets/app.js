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
  $('#stats').innerHTML = [
    ['Bugs logged', issues.length],
    ['High severity', count(i => i.severity === 'high')],
    ['Jurisdictions', new Set(issues.map(i => i.jurisdiction)).size],
    ['Verified', count(i => i.status === 'verified')]
  ].map(([l, n]) => `<div class="stat"><b>${n}</b>${l}</div>`).join('');

  // filters
  for (const j of jurs) $('#f-jur').insertAdjacentHTML('beforeend', `<option value="${j.code}">${esc(j.name)}</option>`);
  for (const [k, v] of Object.entries(issuesDoc.categories)) $('#f-cat').insertAdjacentHTML('beforeend', `<option value="${k}" title="${esc(v)}">${k}</option>`);

  let limit = 10;
  const needed = id => { const k = [...issues].sort((a, b) => ({high: 0, medium: 1, low: 2})[a.severity] - ({high: 0, medium: 1, low: 2})[b.severity] || a.id.localeCompare(b.id)).findIndex(i => i.id === id); if (k >= limit) limit = k + 1; };
  function render() {
    const fj = $('#f-jur').value, fc = $('#f-cat').value, fs = $('#f-sev').value, fst = $('#f-status').value, q = $('#f-q').value.toLowerCase();
    const sevRank = {high: 0, medium: 1, low: 2};
    const list = issues
      .filter(i => (!fj || i.jurisdiction === fj) && (!fc || i.category === fc) && (!fs || i.severity === fs) && (!fst || i.status === fst))
      .filter(i => !q || (i.title + ' ' + i.summary + ' ' + i.proposed_fix).toLowerCase().includes(q))
      .sort((a, b) => sevRank[a.severity] - sevRank[b.severity] || a.id.localeCompare(b.id));
    const total = list.length, shown = list.slice(0, limit);
    $('#list').innerHTML = shown.map(i => `
      <article class="issue with-art ${i.severity}" id="${i.id}">
        <div class="art-slot">${window.BCArt ? BCArt.svg(BCArt.has(i.id) ? i.id : 'fallback') : ''}</div>
        <div>
        <div class="meta"><span>${i.id}</span><span class="pill place">${window.BCFlag ? BCFlag(i.jurisdiction, 1) : ''}${esc(jurName[i.jurisdiction] || i.jurisdiction)}</span><span class="pill">${i.category}</span><span class="pill ${i.severity}">${i.severity}</span><span class="pill">${i.status}</span></div>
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

  // table
  $('#map-note').innerHTML = `As of ${esc(jurDoc.as_of)}. Source: <a href="${esc(jurDoc.source)}">Canadian Board for Harmonized Construction Codes adoption tracker</a>.`;
  $('#jur-table tbody').innerHTML = jurs.map(j => {
    const n = issues.filter(i => i.jurisdiction === j.code).length;
    return `<tr><td><span class="flagged">${window.BCFlag ? BCFlag(j.code, 1) : ''}<a href="${esc(j.link)}" rel="noopener">${esc(j.name)}</a></span></td><td>${esc(j.model)}</td><td>${esc(j.nbc)}</td><td>${esc(j.nfc)}</td><td>${esc(j.npc)}</td><td>${esc(j.necb)}</td>
      <td><a href="#jur-${j.code}" onclick="document.querySelector('#f-jur').value='${j.code}';document.querySelector('#f-jur').dispatchEvent(new Event('change'));document.querySelector('#issues').scrollIntoView()">${n}</a></td></tr>`;
  }).join('');
})();
