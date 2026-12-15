// Home page: headline numbers and the three most severe bugs. The full list is on bugs.html.
(async function () {
  // old links pointed at the bug list when it lived on this page
  const old = () => { const m = /^#([A-Z]{2}-\d{3}|issues|jur-\w+)$/.test(location.hash); if (m) location.replace('bugs.html' + (location.hash === '#issues' ? '' : location.hash)); return m; };
  addEventListener('hashchange', old);
  if (old()) return;
  const $ = s => document.querySelector(s);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const [issuesDoc, jurDoc] = await Promise.all(['data/issues.json', 'data/jurisdictions.json'].map(u => fetch(u).then(r => r.json())));
  const issues = issuesDoc.issues, name = Object.fromEntries(jurDoc.jurisdictions.map(j => [j.code, j.name]));
  const count = f => issues.filter(f).length;
  $('#stats').innerHTML = [['Bugs logged', issues.length], ['High severity', count(i => i.severity === 'high')], ['Provinces and territories with bugs', new Set(issues.map(i => i.jurisdiction).filter(c => c !== 'CA')).size], ['Verified', count(i => i.status === 'verified')]]
    .map(([l, n]) => `<div class="stat"><b>${n}</b>${l}</div>`).join('');
  const short = s => s.length > 170 ? s.slice(0, s.lastIndexOf(' ', 170)) + '…' : s;
  const top = issues.filter(i => i.severity === 'high' && i.status === 'verified').slice(0, 3);
  $('#top').innerHTML = top.map(i => `<a class="top-bug" href="bugs.html#${i.id}">
      <div class="art-slot">${window.BCArt ? BCArt.svg(BCArt.has(i.id) ? i.id : 'fallback') : ''}</div>
      <p class="where">${window.BCFlag ? BCFlag(i.jurisdiction, 1) : ''}${esc(name[i.jurisdiction] || i.jurisdiction)}</p>
      <h3>${esc(i.title)}</h3><p>${esc(short(i.summary))}</p></a>`).join('');
  $('#all-bugs').textContent = `See all ${issues.length} bugs`;
  if (window.BCArt) BCArt.watch($('#top'));
})();
