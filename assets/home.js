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
  const isWord = i => i.kind ? i.kind === 'wording' : /^CA-[3-9]\d\d$/.test(i.id);
  // wording errors rest on our own reading, so only problems with the system count as "checked"
  const nVer = count(i => i.status === 'verified' && !isWord(i));
  // errors in the wording of the national codes (ids CA-300 and up) are counted apart from problems with the system
  const nWord = count(i => i.kind ? i.kind === 'wording' : /^CA-[3-9]\d\d$/.test(i.id)), nSys = issues.length - nWord;
  $('#stats').innerHTML = [
    [nSys, 'problems with the system', `How the codes are published, adopted, priced and enforced, each with its source and a fix. We also list ${nWord} errors in the wording of the codes.`],
    [count(i => i.severity === 'high'), 'of them are high severity', 'They affect most projects, or leave people unsure what the law says.'],
    [new Set(issues.map(i => i.jurisdiction).filter(c => c !== 'CA')).size, 'of 13 provinces and territories have a bug of their own', 'The national bugs reach all 13.'],
    [nVer, `of the ${nSys} problems with the system are checked against an official source`, `The other ${nSys - nVer} were reported by others or still need a source. The ${nWord} wording errors are our own reading of the code's text.`]]
    .map(([n, l, s]) => `<div class="stat"><b>${n}</b><span>${l}</span><small>${s}</small></div>`).join('');
  const short = s => s.length > 170 ? s.slice(0, s.lastIndexOf(' ', 170)) + '…' : s;
  const top = issues.filter(i => i.severity === 'high' && i.status === 'verified').slice(0, 3);
  $('#top').innerHTML = top.map(i => `<a class="top-bug" href="bugs.html#${i.id}">
      <div class="art-slot">${window.BCArt ? BCArt.svg(BCArt.has(i.id) ? i.id : 'fallback') : ''}</div>
      <p class="where">${window.BCFlag ? BCFlag(i.jurisdiction, 1) : ''}${esc(name[i.jurisdiction] || i.jurisdiction)}</p>
      <h3>${esc(i.title)}</h3><p>${esc(short(i.summary))}</p></a>`).join('');
  $('#all-bugs').textContent = `See all ${issues.length} bugs`;
  if (window.BCArt) BCArt.watch($('#top'));
})();
