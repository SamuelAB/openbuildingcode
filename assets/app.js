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

  // Two kinds of bug: problems with the system (paywalls, old editions, town-by-town rules) and errors in the wording
  // of the national codes, found while rewriting them (ids CA-300 and up). The page opens on the first kind.
  const KINDS = issuesDoc.kinds || {};
  const kindOf = i => i.kind || (/^CA-[3-9]\d\d$/.test(i.id) ? 'wording' : 'system');
  const count = f => issues.filter(f).length;
  const sys = issues.filter(i => kindOf(i) === 'system'), nWord = issues.length - sys.length;
  // an error in the wording rests on our own reading of the code's text, so it is never shown as "checked"
  const statusOf = i => kindOf(i) === 'wording' && i.status === 'verified' ? 'our-reading' : i.status;
  const nVer = sys.filter(i => i.status === 'verified').length, nPlaces = new Set(issues.map(i => i.jurisdiction).filter(c => c !== 'CA')).size;
  $('#stats').innerHTML = [
    [sys.length, 'problems with the system', 'How the codes are published, adopted, priced and enforced. Each one has its source and a proposed fix.'],
    [count(i => i.severity === 'high'), 'of them are high severity', 'They affect most projects, or leave people unsure what the law says, across Canada.'],
    [nWord, 'errors in the wording of the national codes, as we read them', 'Wrong cross-references, undefined terms and sentences that give two answers, found while rewriting the codes. Most are small. Each is our own reading of the text; the publisher of the codes has not confirmed them.'],
    [`${nPlaces} of 13`, 'provinces and territories have a bug of their own', 'The bugs in the national codes reach every province that adopts them.'],
    [nVer, `of the ${sys.length} problems with the system are checked against an official source`, `The other ${sys.length - nVer} were reported by people in the industry, or still need their source added.`]
  ].map(([n, l, s]) => `<div class="stat"><b>${n}</b><span>${l}</span><small>${s}</small></div>`).join('');
  const CAT = k => (issuesDoc.categories[k] || k).split(':')[0];
  const SEV = {high: 'High severity', medium: 'Medium severity', low: 'Low severity'};
  const STATUS = {'our-reading': 'Our reading of the code\'s text, not confirmed by its publisher', verified: 'Checked against an official source', reported: 'Reported, not yet checked by us', 'needs-verification': 'Source still to add'};

  // filters
  for (const j of jurs) $('#f-jur').insertAdjacentHTML('beforeend', `<option value="${j.code}">${esc(j.name)}</option>`);
  for (const [k, v] of Object.entries(issuesDoc.categories)) $('#f-cat').insertAdjacentHTML('beforeend', `<option value="${k}" title="${esc(v)}">${esc(v.split(':')[0])}</option>`);

  const fold = t => String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  // the filters live in the address (bugs.html?jur=ON&sev=high), so a filtered list can be shared
  const FIELDS = { kind: '#f-kind', jur: '#f-jur', cat: '#f-cat', sev: '#f-sev', status: '#f-status', q: '#f-q' };
  const remember = () => {
    const u = new URLSearchParams(); let any = false;
    for (const [k, sel] of Object.entries(FIELDS)) { const v = $(sel).value.trim(); if (v && !(k === 'kind' && v === 'system')) { u.set(k, v); any = true; } }
    $('#f-reset').hidden = !any;
    const qs = u.toString(); history.replaceState(null, '', location.pathname + (qs ? '?' + qs : '') + location.hash);
  };
  const p0 = new URLSearchParams(location.search);
  for (const [k, sel] of Object.entries(FIELDS)) { const v = p0.get(k); if (v && (k === 'q' || [...$(sel).options].some(o => o.value === v))) $(sel).value = v; }
  $('#f-reset').addEventListener('click', () => { for (const sel of Object.values(FIELDS)) $(sel).value = ''; $('#f-kind').value = 'system'; limit = 10; render(); $('#f-jur').focus(); });
  // every error in the wording was read a second time against the official text; the ones that failed are kept, with the reason
  const day = d => new Date(d + 'T12:00:00').toLocaleDateString('en-CA', {year: 'numeric', month: 'long', day: 'numeric'});
  const gone = issuesDoc.withdrawn || [];
  const goneBox = document.createElement('details'); goneBox.id = 'withdrawn'; goneBox.className = 'withdrawn'; goneBox.hidden = true;
  goneBox.innerHTML = `<summary>${gone.length} bugs we withdrew, and why</summary>
    <p class="muted">${esc((issuesDoc.recheck || {}).about || '')} A withdrawn bug is kept here so that anyone can check the reason and ask for it to be put back.</p>` +
    gone.map(i => `<article class="issue gone" id="${i.id}"><div class="meta"><span>${i.id}</span><span class="pill">Withdrawn ${day(i.withdrawn.date)}</span></div>
      <h3>${esc(i.title)}</h3><p><b>What we said:</b> ${esc(i.summary)}</p><p><b>Why it was withdrawn:</b> ${esc(i.withdrawn.reason)}</p>
      ${(i.withdrawn.checked || []).length ? `<p class="fine">Read again: ${esc(i.withdrawn.checked.join(', '))}.</p>` : ''}</article>`).join('');
  if (gone.length) $('#list').after(goneBox);
  let limit = 10;
  const sevRank = {high: 0, medium: 1, low: 2};
  const inKind = i => { const k = $('#f-kind').value; return k === 'all' || kindOf(i) === k; };
  // a link to one bug (bugs.html#CA-301) switches to the list that bug is in and shows enough rows to reach it
  const needed = id => {
    if (gone.some(i => i.id === id)) { if ($('#f-kind').value === 'system') $('#f-kind').value = 'wording'; goneBox.open = true; return; }
    const bug = issues.find(i => i.id === id); if (!bug) return;
    if (!inKind(bug)) $('#f-kind').value = kindOf(bug);
    const k = issues.filter(inKind).sort((a, b) => sevRank[a.severity] - sevRank[b.severity] || a.id.localeCompare(b.id)).findIndex(i => i.id === id);
    if (k >= limit) limit = k + 1;
  };
  function render() {
    const fj = $('#f-jur').value, fc = $('#f-cat').value, fs = $('#f-sev').value, fst = $('#f-status').value, q = fold($('#f-q').value.trim());
    remember();
    const list = issues
      .filter(i => inKind(i) && (!fj || i.jurisdiction === fj) && (!fc || i.category === fc) && (!fs || i.severity === fs) && (!fst || statusOf(i) === fst))
      .filter(i => !q || fold(i.id + ' ' + i.title + ' ' + i.summary + ' ' + i.proposed_fix).includes(q))
      .sort((a, b) => sevRank[a.severity] - sevRank[b.severity] || a.id.localeCompare(b.id));
    const total = list.length, shown = list.slice(0, limit);
    const kk = $('#f-kind').value; $('#kind-note').textContent = kk === 'all' ? '' : (KINDS[kk] || {}).about || '';
    $('#list').innerHTML = shown.map(i => `
      <article class="issue with-art ${i.severity}" id="${i.id}">
        <div class="art-slot">${window.BCArt ? BCArt.svg(BCArt.has(i.id) ? i.id : 'fallback') : ''}</div>
        <div>
        <div class="meta"><span>${i.id}</span><span class="pill place">${window.BCFlag ? BCFlag(i.jurisdiction, 1) : ''}${esc(jurName[i.jurisdiction] || i.jurisdiction)}</span><span class="pill" title="${esc(issuesDoc.categories[i.category] || '')}">${esc(CAT(i.category))}</span><span class="pill ${i.severity}" title="${esc(issuesDoc.severity_scale[i.severity] || '')}">${SEV[i.severity] || i.severity}</span><span class="pill" title="${esc(statusOf(i) === 'our-reading' ? 'The evidence is the code article itself. Nobody outside this project has confirmed the reading.' : issuesDoc.status_scale[i.status] || '')}">${STATUS[statusOf(i)] || i.status}</span></div>
        <h3>${esc(i.title)}</h3>
        <p>${esc(i.summary)}</p>
        <ul>${i.evidence.map(e => `<li><a href="${esc(e.url)}" rel="noopener">${esc(e.label)}</a></li>`).join('')}</ul>
        <div class="fix"><b>Proposed fix:</b> ${esc(i.proposed_fix)}</div>
        ${i.recheck ? `<p class="recheck"><b>Second reading, ${day(i.recheck.date)}:</b> ${esc(i.recheck.result)}. ${esc(i.recheck.note)}${i.recheck.fixed_in_2025 ? ` <b>The 2025 edition fixes this.</b> ${esc(i.recheck.fixed_in_2025)}` : ''}</p>` : ''}
        </div>
      </article>`).join('') + (total > limit ? `<p class="more-row"><span class="muted">Showing ${limit} of ${total} bugs, most severe first.</span> <button type="button" class="btn" id="more">Show 10 more</button> <button type="button" class="btn" id="all">Show all ${total}</button></p>` : '') || '<p class="muted">No bugs match these filters.</p>';
    goneBox.hidden = kk === 'system' || !!(fj && fj !== 'CA') || !!fc || !!fs || !!fst || !!q;
    const m = $('#more'), al = $('#all');
    if (m) m.onclick = () => { limit += 10; render(); };
    if (al) al.onclick = () => { limit = 1e9; render(); };
    if (window.BCArt) BCArt.watch($('#list'));
  }
  ['#f-kind', '#f-jur', '#f-cat', '#f-sev', '#f-status'].forEach(s => $(s).addEventListener('change', () => { limit = 10; render(); }));
  $('#f-q').addEventListener('input', () => { limit = 10; render(); });
  const hashJur = location.hash.match(/^#jur-(\w+)/);
  if (hashJur) $('#f-jur').value = hashJur[1];
  const toBug = () => { const h = location.hash.match(/^#([A-Z]{2}-\d{3})$/); if (!h) return; needed(h[1]); render(); const el = document.getElementById(h[1]); if (el) el.scrollIntoView(); };
  render();
  toBug();
  addEventListener('hashchange', toBug);
})();
