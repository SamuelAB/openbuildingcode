(async function () {
  const [fixDoc, issDoc] = await Promise.all([
    fetch('data/fixes.json').then(r => r.json()),
    fetch('data/issues.json').then(r => r.json())
  ]);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const byId = Object.fromEntries(issDoc.issues.map(i => [i.id, i]));
  const covered = new Set(fixDoc.fixes.flatMap(f => f.closes));
  const high = issDoc.issues.filter(i => i.severity === 'high');
  const levels = fixDoc.levels || [{ id: 'national', intro: '' }];
  const nClosed = [...covered].filter(id => byId[id]).length, nLeft = issDoc.issues.length - nClosed;
  const perLevel = levels.map(l => `${fixDoc.fixes.filter(f => f.level === l.id).length} for ${String(l.title || l.id).toLowerCase().replace(/^national$/, 'the national codes')}`);
  document.querySelector('#fix-stats').innerHTML = [
    [fixDoc.fixes.length, 'fixes proposed', perLevel.join(', ') + '.'],
    [`${nClosed} of ${issDoc.issues.length}`, 'bugs these fixes would close', `The other ${nLeft} are narrower; each has its own fix on the Bugs page.`],
    [`${high.filter(i => covered.has(i.id)).length} of ${high.length}`, 'high-severity bugs closed', 'High severity means it affects most projects or leaves the law unclear.']
  ].map(([n, l, s]) => `<div class="stat"><b>${n}</b><span>${l}</span><small>${s}</small></div>`).join('');
  let n = 0;
  const first = t => { const m = String(t).match(/^.*?[.!?](?=\s|$)/); return m ? m[0] : t; };
  for (const l of levels) {
    const intro = document.querySelector(`[data-level-intro="${l.id}"]`);
    if (intro) intro.textContent = l.intro || '';
    const box = document.querySelector(`#fix-${l.id}`);
    if (!box) continue;
    const NAMES = { CA: 'Canada-wide', AB: 'Alberta', BC: 'British Columbia', MB: 'Manitoba', NB: 'New Brunswick', NL: 'Newfoundland and Labrador', NS: 'Nova Scotia', NT: 'Northwest Territories', NU: 'Nunavut', ON: 'Ontario', PE: 'Prince Edward Island', QC: 'Quebec', SK: 'Saskatchewan', YT: 'Yukon' };
    const flagsFor = f => { // national fixes carry the Canadian flag; the others carry the flag of each place whose bugs they close
      let codes = (f.level || 'national') === 'national' ? ['CA'] : [...new Set((f.closes || []).map(c => c.split('-')[0]).filter(c => c !== 'CA'))];
      if (!codes.length) codes = ['CA'];
      const fl = c => window.BCFlag ? BCFlag(c, 1) : '';
      if (codes.length <= 3) return codes.map(c => `<span class="flagged">${fl(c)}${esc(NAMES[c] || c)}</span>`).join('');
      return codes.map(c => `<span title="${esc(NAMES[c] || c)}">${fl(c).replace('alt=""', `alt="${esc(NAMES[c] || c)}"`)}</span>`).join('') + `<span class="count">${codes.length} provinces and territories</span>`;
    };
    box.innerHTML = fixDoc.fixes.filter(f => (f.level || 'national') === l.id).map(f => `
    <article class="fixcard with-art" id="${f.id}">
      <div class="art-slot">${window.BCArt ? BCArt.svg(BCArt.has(f.id) ? f.id : 'fallback') : ''}</div>
      <div>
      <p class="where">${flagsFor(f)}</p>
      <h3>${++n}. ${esc(f.title)}</h3>
      <p class="gist">${esc(first(f.fix))}</p>
      <details class="fix-more"><summary>The problem, the full fix${f.safety ? ', the safety check' : ''} and the ${f.closes.filter(id => byId[id]).length} bugs it closes</summary>
      <div class="pair">
        <div class="box key"><p class="lbl">The problem</p><p>${esc(f.problem)}</p></div>
        <div class="box fix"><p class="lbl">The fix</p><p>${esc(f.fix)}</p></div>
      </div>
      ${f.safety ? `<div class="box safe ${esc(f.safety.level || '')}">
        <p class="lbl">Safety check: does it cost lives?</p>
        <p><b>${esc(f.safety.verdict)}</b></p>
        <ul>${(f.safety.findings || []).map(x => `<li>${esc(x)}</li>`).join('')}</ul>
        ${f.safety.conditions && f.safety.conditions.length ? `<p class="lbl sub">Only with these safeguards</p><ul class="conds">${f.safety.conditions.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
        ${f.safety.sources && f.safety.sources.length ? `<p class="src">Sources: ${f.safety.sources.map(x => `<a href="${esc(x.url)}" rel="noopener">${esc(x.label)}</a>`).join(' · ')}</p>` : ''}
      </div>` : ''}
      <div class="closes"><b>Bugs this closes:</b><ul>${f.closes.filter(id => byId[id]).map(id => `<li><a href="bugs.html#${id}">${esc(byId[id].title)}</a></li>`).join('')}</ul></div>
      </details>
      </div>
    </article>`).join('');
    if (window.BCArt) BCArt.watch(box);
  }
  // open the card a link points at, and one button to open or close them all
  const openHash = () => { const el = location.hash && document.getElementById(location.hash.slice(1)); const d = el && el.querySelector('details.fix-more'); if (d) { d.open = true; el.scrollIntoView(); } };
  openHash(); addEventListener('hashchange', openHash);
  const all = document.querySelector('#fix-all');
  if (all) all.onclick = () => { const ds = [...document.querySelectorAll('details.fix-more')], open = ds.some(d => !d.open); ds.forEach(d => d.open = open); all.textContent = open ? 'Close all details' : 'Open all details'; };
})();
