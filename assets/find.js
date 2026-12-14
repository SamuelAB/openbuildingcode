(async function () {
  const get = u => fetch(u).then(r => r.ok ? r.json() : null).catch(() => null);
  const [dir, jurDoc, issDoc, src] = await Promise.all([
    get('data/codes-directory.json'), get('data/jurisdictions.json'), get('data/issues.json'), get('tools/sources.json')
  ]);
  const $ = s => document.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const places = dir.places;
  const byCode = Object.fromEntries(places.map(p => [p.code, p]));
  const jur = Object.fromEntries(jurDoc.jurisdictions.map(j => [j.code, j]));
  const status = Object.fromEntries((src?.jurisdictions || []).map(j => [j.code, j.status]));
  const bugs = code => issDoc.issues.filter(i => i.jurisdiction === code);
  const counts = {};
  await Promise.all(places.filter(p => p.kind !== 'city').map(async p => {
    if (status[p.code] === 'done') { const d = await get(`data/diffs/${p.code}.json`); if (d) counts[p.code] = `${d.totals.changed} national articles changed, ${d.totals.added} added, ${d.totals.removed} removed`; }
    else if (status[p.code] === 'done-amendments') { const d = await get(`data/amendments/${p.code}.json`); if (d) counts[p.code] = `${d.count} amendment${d.count === 1 ? '' : 's'} to the national code`; }
  }));

  // picker
  const groups = [['national', 'National'], ['province', 'Provinces'], ['territory', 'Territories'], ['city', 'Cities with their own rules']];
  $('#place').innerHTML = '<option value="">Choose a province, territory or city…</option>' + groups.map(([k, l]) =>
    `<optgroup label="${l}">${places.filter(p => p.kind === k).map(p => `<option value="${p.code}">${esc(p.name)}${p.parent ? ' (' + esc(byCode[p.parent].name) + ')' : ''}</option>`).join('')}</optgroup>`).join('');

  const links = arr => arr.map(l => `<li><a href="${esc(l.url)}" rel="noopener">${esc(l.label)}</a>${l.note ? ` <span class="muted">${esc(l.note)}</span>` : ''}</li>`).join('');
  const editions = code => {
    const j = jur[code]; if (!j) return '';
    return `<div class="stats eds">${[['Building', j.nbc], ['Fire', j.nfc], ['Plumbing', j.npc], ['Energy', j.necb]].map(([l, v]) => `<div class="stat"><span class="lbl">${l}</span>${esc(v)}</div>`).join('')}</div>`;
  };
  function card(p, also) {
    const b = bugs(p.code);
    const steps = [];
    if (p.read.length) steps.push(`<li><b>${p.kind === 'city' ? 'Read the local rules' : p.code === 'CA' ? 'Read the national codes' : 'Read the base code'}</b><ul>${links(p.read)}</ul></li>`);
    if (p.changes.length || counts[p.code]) steps.push(`<li><b>${p.code === 'CA' ? 'Check who adopted what' : 'Apply the local changes'}</b><ul>${links(p.changes)}${counts[p.code] ? `<li><a href="diff.html#${p.code}">See the ${esc(counts[p.code])}</a> <span class="muted">our comparison</span></li>` : ''}</ul></li>`);
    steps.push(`<li><b>Ask</b><ul>${links([p.ask])}</ul></li>`);
    return `<article class="box ${also ? '' : 'info'} place" id="card-${p.code}">
      ${also ? `<p class="lbl">Also applies: ${esc(p.name)}</p>` : ''}
      <h2>${esc(p.name)}</h2>
      <p class="lede">${esc(p.plain)}</p>
      ${editions(p.code)}
      <ol class="steps">${steps.join('')}</ol>
      ${b.length ? `<p class="closes">Known bugs here ${b.map(i => `<a href="index.html#${i.id}" title="${esc(i.title)}">${i.id}</a>`).join('')}</p>` : ''}
    </article>`;
  }
  function show(code) {
    const p = byCode[code];
    if (!p) { $('#result').innerHTML = ''; return; }
    let html = card(p);
    if (p.parent) html += card(byCode[p.parent], true);
    else if (p.cities) html += `<p class="fine">Building in ${p.cities.map(c => `<a href="#${c}">${esc(byCode[c].name)}</a>`).join(', ')}? ${p.cities.length > 1 ? "Those cities add" : "That city adds"} ${p.cities.length > 1 ? "" : ""}</p>`;
    $('#result').innerHTML = html;
  }
  $('#place').addEventListener('change', e => { history.replaceState(null, '', e.target.value ? '#' + e.target.value : location.pathname); show(e.target.value); });
  const fromHash = () => { const c = location.hash.slice(1); if (byCode[c]) { $('#place').value = c; show(c); } };
  addEventListener('hashchange', fromHash); fromHash();

  // full table
  $('#all-note').textContent = `Editions in force as of ${jurDoc.as_of}, from the CBHCC adoption tracker.`;
  const order = groups.flatMap(([k]) => places.filter(p => p.kind === k));
  $('#all-table tbody').innerHTML = order.map(p => `<tr>
      <td><a href="#${p.code}">${esc(p.name)}</a>${p.parent ? ` <span class="muted">${esc(byCode[p.parent].name)}</span>` : ''}</td>
      <td>${esc(jur[p.code]?.nbc || (p.kind === 'city' ? 'See the local rules' : ''))}</td>
      <td>${p.read.map(l => `<a href="${esc(l.url)}" rel="noopener">${esc(l.label)}</a>`).join('<br>')}</td>
      <td>${p.changes.map(l => `<a href="${esc(l.url)}" rel="noopener">${esc(l.label)}</a>`).join('<br>') || '<span class="muted">None</span>'}</td>
      <td><a href="${esc(p.ask.url)}" rel="noopener">${esc(p.ask.label)}</a></td></tr>`).join('');
})();
