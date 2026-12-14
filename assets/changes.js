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
  document.querySelector('#fix-stats').innerHTML = [
    ['Fixes proposed', fixDoc.fixes.length],
    ...levels.map(l => [`${l.title || l.id}`, fixDoc.fixes.filter(f => f.level === l.id).length]),
    ['Bugs they would close', `${[...covered].filter(id => byId[id]).length} of ${issDoc.issues.length}`],
    ['High-severity bugs closed', `${high.filter(i => covered.has(i.id)).length} of ${high.length}`]
  ].map(([l, n]) => `<div class="stat"><b>${n}</b>${l}</div>`).join('');
  let n = 0;
  for (const l of levels) {
    const intro = document.querySelector(`[data-level-intro="${l.id}"]`);
    if (intro) intro.textContent = l.intro || '';
    const box = document.querySelector(`#fix-${l.id}`);
    if (!box) continue;
    box.innerHTML = fixDoc.fixes.filter(f => (f.level || 'national') === l.id).map(f => `
    <article class="fixcard with-art" id="${f.id}">
      <div class="art-slot">${window.BCArt ? BCArt.svg(f.id) : ''}</div>
      <div>
      <h3>${++n}. ${esc(f.title)}</h3>
      <div class="pair">
        <div class="box key"><p class="lbl">The problem</p><p>${esc(f.problem)}</p></div>
        <div class="box fix"><p class="lbl">The fix</p><p>${esc(f.fix)}</p></div>
      </div>
      <p class="closes">Closes ${f.closes.filter(id => byId[id]).map(id => `<a href="index.html#${id}" title="${esc(byId[id].title)}">${id}</a>`).join('')}</p>
      </div>
    </article>`).join('');
    if (window.BCArt) BCArt.watch(box);
  }
})();
