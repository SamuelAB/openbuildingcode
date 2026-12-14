(async function () {
  const $ = s => document.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const sources = await fetch('tools/sources.json').then(r => r.json());
  const done = sources.jurisdictions.filter(j => j.status === 'done');
  const amend = sources.jurisdictions.filter(j => j.status === 'done-amendments');
  const cache = {};
  const PART_NAMES = {'A-1':'Div A Part 1 Compliance','A-2':'Div A Part 2 Objectives','A-3':'Div A Part 3 Functional statements','B-1':'Div B Part 1 General','B-2':'Div B Part 2 Farm buildings','B-3':'Div B Part 3 Fire protection, occupant safety, accessibility','B-4':'Div B Part 4 Structural design','B-5':'Div B Part 5 Environmental separation','B-6':'Div B Part 6 HVAC','B-7':'Div B Part 7 Plumbing','B-8':'Div B Part 8 Construction site safety','B-9':'Div B Part 9 Housing and small buildings','B-10':'Div B Part 10 (provincial)','B-11':'Div B Part 11 (provincial)','C-1':'Div C Part 1 General','C-2':'Div C Part 2 Administrative'};

  for (const j of done) $('#j').insertAdjacentHTML('beforeend', `<option value="${j.code}">${esc(j.label)}</option>`);
  $('#todo').innerHTML = sources.jurisdictions.filter(j => !j.status.startsWith('done')).map(j => `<li><b>${j.code}</b> ${esc(j.label)}: <span class="muted">${esc(j.status)}</span></li>`).join('');

  async function load(code) {
    if (!cache[code]) cache[code] = await fetch(`data/diffs/${code}.json`).then(r => r.json());
    return cache[code];
  }
  const fromHash = () => { const m = location.hash.match(/^#(\w+)/); if (m && done.some(j => j.code === m[1])) $('#j').value = m[1]; };
  fromHash();

  async function render(resetPart) {
    const d = await load($('#j').value);
    location.hash = d.code;
    $('#src').innerHTML = `Comparing <a href="${esc(d.other_url)}">${esc(d.other)}</a> against <a href="${esc(d.base_url)}">${esc(d.base)}</a>. Method: ${esc(d.method)}.`;
    const t = d.totals;
    $('#stats').innerHTML = [['Identical articles', t.identical], ['Changed', t.changed], ['Substantive changes', t.substantive], ['Added', t.added], ['Removed', t.removed]]
      .map(([l, n]) => `<div class="stat"><b>${n}</b>${l}</div>`).join('');
    $('#parts tbody').innerHTML = Object.entries(d.parts).map(([p, v]) =>
      `<tr><td>${esc(PART_NAMES[p] || p)}</td><td>${v.changed}</td><td>${v.substantive}</td><td>${v.added}</td><td>${v.removed}</td></tr>`).join('');
    if (resetPart) {
      $('#p').innerHTML = '<option value="">All</option>' + Object.keys(d.parts).map(p => `<option value="${p}">${esc(PART_NAMES[p] || p)}</option>`).join('');
    }
    const kind = $('#k').value, part = $('#p').value, q = $('#q').value.toLowerCase();
    const inPart = a => !part || `${a.div}-${a.art.split('.')[0]}` === part;
    const match = a => !q || (a.art + ' ' + a.title).toLowerCase().includes(q);
    let html = '';
    if (kind === 'added' || kind === 'removed') {
      const items = d[kind].filter(inPart).filter(match);
      html = `<div class="table-wrap"><table><thead><tr><th>Article</th><th>Title</th></tr></thead><tbody>` +
        items.map(a => `<tr><td>${a.div} ${a.art}</td><td>${esc(a.title)}</td></tr>`).join('') + '</tbody></table></div>';
      $('#list-h').textContent = `Articles ${kind} (${items.length})`;
    } else {
      const items = d.changed.filter(c => kind === 'all' || c.class === 'substantive').filter(inPart).filter(match)
        .sort((a, b) => b.changed_words - a.changed_words);
      $('#list-h').textContent = `Changed articles (${items.length}), largest first`;
      html = items.map(c => `
        <article class="issue ${c.class === 'substantive' ? 'medium' : 'low'}">
          <div class="meta"><span>Div ${c.div} ${c.art}</span><span class="pill">${c.class}</span><span class="pill">${c.changed_words} words differ</span><span class="pill">${Math.round(c.similarity * 100)}% similar</span></div>
          <h3>${esc(c.title)}</h3>
          <ul>${c.ops.map(o => `<li><span class="muted">${o.op}</span> ${o.from ? `<del>${esc(o.from)}</del>` : ''} ${o.to ? `<ins>${esc(o.to)}</ins>` : ''}</li>`).join('')}</ul>
        </article>`).join('');
    }
    $('#list').innerHTML = html || '<p class="muted">Nothing matches.</p>';
  }
  $('#j').addEventListener('change', () => render(true));
  ['#k', '#p'].forEach(s => $(s).addEventListener('change', () => render(false)));
  $('#q').addEventListener('input', () => render(false));
  render(true);

  const am = await Promise.all(amend.map(a => fetch(`data/amendments/${a.code}.json`).then(r => r.json())));
  am.sort((a, b) => a.count - b.count);
  $('#amend tbody').innerHTML = am.map(a => `<tr><td><a href="#amend-${a.code}" data-code="${a.code}" class="am">${window.BCFlag ? BCFlag(a.code, 1) : ''}${esc(a.name)}</a></td><td><a href="${esc(a.source_url)}">${esc(a.regulation)}</a></td><td>${a.count}</td><td>${a.notes.map(esc).join('<br>')}</td></tr>`).join('');
  document.querySelectorAll('a.am').forEach(el => el.addEventListener('click', e => {
    const a = am.find(x => x.code === el.dataset.code);
    $('#amend-detail').innerHTML = `<h3>${esc(a.name)}: ${a.count} amendments</h3><div class="table-wrap"><table><thead><tr><th>Code</th><th>Div</th><th>Provision</th><th>Title</th><th>Action</th></tr></thead><tbody>` +
      a.items.map(i => `<tr><td>${esc(i.code)}</td><td>${esc(i.div)}</td><td>${esc(i.ref)}</td><td>${esc(i.title)}</td><td>${esc(i.action)}</td></tr>`).join('') + '</tbody></table></div>';
  }));
})();
