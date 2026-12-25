(async function () {
  const $ = s => document.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const get = u => fetch(u).then(r => r.ok ? r.json() : null).catch(() => null);
  const [ov, map] = await Promise.all([get('data/diffs/overview.json'), get('data/map-canada.json')]);
  const rows = ov.rows;                               // provinces, territories and cities: the bars and tiles
  const all = rows.concat(ov.editions || []);         // plus national editions compared with each other
  const shape = Object.fromEntries((map?.regions || []).map(r => [r.code, r]));
  const PART = {'A-1':'Division A, Part 1: Compliance','A-2':'Division A, Part 2: Objectives','A-3':'Division A, Part 3: Functional statements','B-1':'Division B, Part 1: General','B-2':'Division B, Part 2: Farm buildings','B-3':'Division B, Part 3: Fire protection, occupant safety and accessibility','B-4':'Division B, Part 4: Structural design','B-5':'Division B, Part 5: Environmental separation','B-6':'Division B, Part 6: Heating, ventilating and air-conditioning','B-7':'Division B, Part 7: Plumbing','B-8':'Division B, Part 8: Safety during construction','B-9':'Division B, Part 9: Houses and small buildings','B-10':'Division B, Part 10 (provincial)','B-11':'Division B, Part 11 (provincial)','C-1':'Division C, Part 1: General','C-2':'Division C, Part 2: Administration','C-3':'Division C, Part 3 (provincial)'};
  const ACTION = {replaced: 'replaced', repealed: 'removed', revoked: 'removed', added: 'added', modified: 'changed', amended: 'changed', 'tier selected': 'tier chosen'};
  const max = Math.max(...rows.map(r => r.pct || 0));
  const tone = p => p == null ? 'none' : p >= 15 ? 'far' : p >= 1 ? 'mid' : 'near';
  const pctText = r => r.pct == null ? 'not measured yet' : r.touched === 0 ? 'no text changes' : r.pct < 0.5 ? `${r.touched} provision${r.touched === 1 ? '' : 's'} changed` : `${r.minimum ? 'at least ' : ''}${r.pct}%`;

  function silhouette(code) {
    const s = shape[code === 'VAN' ? 'BC' : code];
    if (!s) return '<svg class="sil" viewBox="0 0 10 10"></svg>';
    const [x0, y0, x1, y1] = s.bbox, w = x1 - x0, h = y1 - y0, pad = Math.max(w, h) * 0.06;
    const dot = code === 'VAN' ? `<circle cx="${x0 + w * 0.32}" cy="${y1 - h * 0.08}" r="${Math.max(w, h) * 0.05}" class="dot"/>` : '';
    return `<svg class="sil" viewBox="${x0 - pad} ${y0 - pad} ${w + 2 * pad} ${h + 2 * pad}" aria-hidden="true"><path d="${s.d}"/>${dot}</svg>`;
  }

  // macro: ranked bars
  $('#macro-note').textContent = ov.note;
  $('#bars').innerHTML = rows.map(r => `
    <button class="bar ${tone(r.pct)}" data-code="${r.code}">
      <span class="bar-name">${window.BCFlag ? BCFlag(r.code, 1) : ''}${esc(r.name)}</span>
      <span class="bar-track"><span class="bar-fill" style="--w:${r.pct == null ? 0 : Math.max(0.6, 100 * r.pct / max)}%"></span></span>
      <span class="bar-val">${pctText(r)}</span>
    </button>`).join('');

  // tiles
  $('#tiles').innerHTML = rows.map(r => `
    <button class="tile ${tone(r.pct)}" role="tab" data-code="${r.code}" aria-selected="false">
      ${silhouette(r.code)}
      <span class="tile-name">${window.BCFlag ? BCFlag(r.code, 1) : ''}${esc(r.name)}</span>
      <span class="tile-val">${pctText(r)}</span>
      <span class="tile-model">${esc(ov.models[r.model])}</span>
    </button>`).join('');
  if ((ov.editions || []).length) $('#tiles').insertAdjacentHTML('afterend', `<p class="ed-links">${ov.editions.map(e => `<button class="btn" data-code="${esc(e.code)}">${esc(e.name)}: what changed from 2020</button> <span class="muted">${esc(e.blurb || '')}</span>`).join('')}</p>`);
  document.querySelectorAll('[data-code]').forEach(b => b.addEventListener('click', () => { select(b.dataset.code); $('#micro').scrollIntoView({ behavior: 'smooth' }); }));

  // micro
  const cache = {};
  const load = async (kind, code) => cache[kind + code] ??= await get(`data/${kind}/${code}.json`);
  async function select(code) {
    const r = all.find(x => x.code === code) || rows[0];
    history.replaceState(null, '', '#' + r.code);
    document.querySelectorAll('.tile').forEach(t => t.setAttribute('aria-selected', String(t.dataset.code === r.code)));
    $('#micro-h').innerHTML = `${window.BCFlag && !r.edition ? BCFlag(r.code, 1) : ''}${esc(r.name)}: ${esc(r.label)}`;
    if (r.detail === 'diff') return renderDiff(await load('diffs', r.code));
    if (r.detail === 'amendments') return renderAmend(r, await load('amendments', r.code));
    $('#src').textContent = '';
    $('#stats').innerHTML = '';
    $('#detail').innerHTML = `<div class="box info"><p>We have not compared this code yet: ${esc(r.todo || "")}.</p><p>In force: ${esc(r.in_force || 'see Find your code')}. <a href="find.html#${r.code}">Where to read it</a>.</p></div>`;
  }
  const stat = list => list.map(([l, n, t]) => `<div class="stat"><b>${n}</b><span>${l}</span>${t ? `<small>${t}</small>` : ''}</div>`).join('');

  function renderDiff(d) {
    const ed = (ov.editions || []).some(e => e.code === d.code); // a newer national edition against 2020, not a province
    $('#src').innerHTML = `Comparing <a href="${esc(d.other_url)}">${esc(d.other)}</a> against <a href="${esc(d.base_url)}">${esc(d.base)}</a>. Automated comparison of the official PDFs; verify before citing.${d.totals.explained ? ` We read ${d.totals.explained} of the changes side by side with the national text, ${ed ? 'the largest ones first' : 'every Article of the rules (Division B) that differs by more than 15 words'}, and explained each in plain words: ${d.totals.real} are real differences in the rule and ${d.totals.reading_errors} turned out to be errors in our reading of the PDF, not real changes.` : ''}${d.scope ? ' <b>Scope:</b> ' + esc(d.scope) : ''}`;
    const t = d.totals;
    $('#stats').innerHTML = stat([
      ['articles word for word the same', t.identical, 'An article is one numbered rule of the code.'],
      ['articles with different wording', t.changed, `Of these, ${t.substantive} differ by more than 15 words, which usually means the rule itself changed.${t.unpaired ? ` ${t.unpaired} more share less than a fifth of their words with the Article of the same number in the ${esc(d.base)}: they may be a different rule under that number, and nobody has read them side by side yet.` : ''}${t.tables ? ` ${t.tables} are attribution tables, not rules.` : ''}${t.unreadable ? ` ${t.unreadable} could not be read reliably from the PDF and are set aside.` : ''}${t.renumbered ? ` ${t.renumbered} moved to another number and are compared with the text at their new number.` : ''} The rest are small edits to wording or numbering.`],
      ['articles added', t.added, ed ? 'Rules the newer edition has that 2020 did not.' : `Rules ${d.name} has that the national code does not.`],
      ['articles removed', t.removed, `${ed ? 'Rules of 2020 that the newer edition dropped.' : `National rules ${d.name} left out.`}${t.reused ? ` For ${t.reused} of them the number now holds a different rule.` : ''}`]].concat(t.explained ? [['changes explained in plain words', t.explained, `Read side by side with the national text. ${t.real} are real differences; the rest are our reading errors or wording only. Open the list below.`]] : []));
    const maxp = Math.max(...Object.values(d.parts).map(v => v.changed + v.added + v.removed));
    $('#detail').innerHTML = `
      <h3>By Part</h3>
      <div class="parts">${Object.entries(d.parts).map(([p, v]) => `
        <button class="part" data-part="${p}"><span class="part-name">${esc(PART[p] || p)}</span>
          <span class="part-bar"><span class="seg ch" style="--w:${100 * v.changed / maxp}%"></span><span class="seg ad" style="--w:${100 * v.added / maxp}%"></span><span class="seg rm" style="--w:${100 * v.removed / maxp}%"></span></span>
          <span class="part-val">${v.changed} changed · ${v.added} added · ${v.removed} removed</span></button>`).join('')}</div>
      <p class="legend"><span class="seg ch"></span> changed <span class="seg ad"></span> added <span class="seg rm"></span> removed</p>
      <h3 id="list-h">Articles</h3>
      <div class="filters">
        <div class="seg-btns" id="k">${[...(d.totals.explained ? [['explained', 'Explained']] : []), ['substantive', 'Substantive changes'], ...(d.totals.unpaired ? [['unpaired', 'Not checked yet']] : []), ...(d.changed.some(c => c.class === 'unreadable') ? [['unreadable', 'Could not be read']] : []), ['all', 'All changes'], ['added', 'Added'], ['removed', 'Removed']].map(([v, l], i) => `<button data-k="${v}" aria-pressed="${i === 0}">${l}</button>`).join('')}</div>
        <select id="p" aria-label="Part"><option value="">All Parts</option>${Object.keys(d.parts).map(p => `<option value="${p}">${esc(PART[p] || p)}</option>`).join('')}</select>
        <input id="q" type="search" placeholder="Search article titles…" aria-label="Search the changed provisions">
      </div>
      <div id="list"></div>`;
    let kind = d.totals.explained ? 'explained' : 'substantive';
    const CLASS = {'reading-error': 'not a real change', unreadable: 'could not be read reliably from the PDF', unpaired: 'little shared text, not checked yet', table: 'attribution table, not a rule'};
    const NOTE = {rule: 'Real difference', renumbered: 'Different rule, same number', 'reading-error': 'Our reading error', wording: 'Wording only, same rule'};
    const list = () => {
      const part = $('#p').value, q = $('#q').value.toLowerCase();
      const inPart = a => !part || `${a.div}-${a.art.split('.')[0]}` === part;
      const match = a => !q || (a.art + ' ' + a.title).toLowerCase().includes(q);
      if (kind === 'added' || kind === 'removed') {
        const items = d[kind].filter(inPart).filter(match);
        $('#list-h').textContent = `Articles ${kind} (${items.length})`;
        $('#list').innerHTML = items.length ? `<div class="table-wrap"><table><thead><tr><th>Article</th><th>Title</th>${kind === 'removed' && items.some(a => a.reused_for) ? '<th>What that number holds now</th>' : ''}</tr></thead><tbody>${items.map(a => `<tr><td>Division ${a.div}, ${a.art}</td><td>${esc(a.title)}${a.plain ? `<br><span class="muted">${esc(a.plain)}</span>` : ''}</td>${kind === 'removed' && items.some(x => x.reused_for) ? `<td>${esc(a.reused_for || '')}</td>` : ''}</tr>`).join('')}</tbody></table></div>` : '<p class="muted">Nothing matches.</p>';
        return;
      }
      const items = d.changed.filter(c => kind === 'all' || (kind === 'explained' ? !!c.plain : c.class === kind)).filter(inPart).filter(match).sort((a, b) => b.changed_words - a.changed_words);
      $('#list-h').textContent = `Changed articles (${items.length}), largest first`;
      $('#list').innerHTML = items.map(c => `
        <article class="issue ${c.class === 'substantive' ? 'medium' : 'low'}">
          <div class="meta"><span>Division ${c.div}, ${c.art}</span><span class="pill">${CLASS[c.class] || c.class}</span>${c.note ? `<span class="pill">${NOTE[c.note] || ''}</span>` : ''}${c.new_art ? `<span class="pill">now Article ${esc(c.new_art)}</span>` : ''}<span class="pill">${c.changed_words} words differ</span><span class="pill">${Math.round(c.similarity * 100)}% similar</span></div>
          <h3>${esc(c.title)}</h3>${c.plain ? `
          <p class="note ${c.note === 'reading-error' ? 'err' : 'inf'}">${esc(c.plain)}</p>` : ''}
          <p class="muted">Read Article ${esc(c.art)} side by side in the official texts: <a href="${esc(d.base_url)}" rel="noopener">${esc(d.base)}</a> and <a href="${esc(d.other_url)}" rel="noopener">${esc(d.other)}</a>.</p>
        </article>`).join('') + (kind !== 'explained' ? '' : [['added', ed ? 'new in this edition' : 'added'], ['removed', 'removed']].flatMap(([k, lab]) => d[k].filter(a => a.plain).filter(inPart).filter(match).map(a => `
        <article class="issue medium">
          <div class="meta"><span>Division ${a.div}, ${a.art}</span><span class="pill">${lab}</span></div>
          <h3>${esc(a.title)}</h3>
          <p class="note ${a.note === 'reading-error' ? 'err' : 'inf'}">${esc(a.plain)}</p>
        </article>`)).join('')) || '<p class="muted">Nothing matches.</p>';
    };
    document.querySelectorAll('#k button').forEach(b => b.addEventListener('click', () => { kind = b.dataset.k; document.querySelectorAll('#k button').forEach(x => x.setAttribute('aria-pressed', String(x === b))); list(); }));
    document.querySelectorAll('.part').forEach(b => b.addEventListener('click', () => { $('#p').value = b.dataset.part; list(); $('#list-h').scrollIntoView({ behavior: 'smooth' }); }));
    $('#p').addEventListener('change', list); $('#q').addEventListener('input', list);
    list();
  }

  function renderAmend(r, a) {
    $('#src').innerHTML = `Source: <a href="${esc(a.source_url)}">${esc(a.regulation)}</a>. ${esc((a.method || '').replace(/^amendment (instructions|list) (extracted|read) from/, 'We read the list of changes in').replace(/^adoption rules read from/, 'We read the adoption rules in').replace(/^./, c => c.toUpperCase()))}.`;
    $('#stats').innerHTML = stat([
      ['changes listed by the province', a.count, 'Each is one numbered instruction, such as "replace Article 9.8.4.1" or "add Sentence (3)".'],
      ['national code rules they touch', r.touched, 'Articles, Sentences and Sections named in the changes. One instruction can rewrite a whole Section.'],
      ['of the national code changed', pctText(r), 'Share of the national code\'s 2,046 articles.']]);
    const items = Array.isArray(a.items) ? a.items : [];
    const partOf = i => { const m = i.ref.match(/(\d+)\./); return m ? `${i.div}-${m[1]}` : `${i.div}-?`; };
    const byPart = {};
    items.forEach(i => { const p = partOf(i); byPart[p] = (byPart[p] || 0) + 1; });
    const maxp = Math.max(1, ...Object.values(byPart));
    const notes = Array.isArray(a.notes) ? a.notes : [];
    $('#detail').innerHTML = `
      ${notes.length ? `<div class="box info"><p class="lbl">Highlights</p><ul>${notes.map(n => `<li>${esc(n)}</li>`).join('')}</ul></div>` : ''}
      ${r.code === 'ON' ? `<p class="fine">Ontario's Amendment Document is supplied for non-commercial use, so we list provision numbers only. <a href="changes.html#ontario">Why it should be public</a>.</p>` : ''}
      ${items.length ? `<h3>By Part</h3><div class="parts">${Object.entries(byPart).sort().map(([p, n]) => `
        <button class="part" data-part="${p}"><span class="part-name">${esc(PART[p] || p)}</span><span class="part-bar"><span class="seg ch" style="--w:${100 * n / maxp}%"></span></span><span class="part-val">${n} amendment${n === 1 ? '' : 's'}</span></button>`).join('')}</div>
      <h3 id="list-h">Amendments</h3>
      <div class="filters"><select id="p" aria-label="Part"><option value="">All Parts</option>${Object.keys(byPart).sort().map(p => `<option value="${p}">${esc(PART[p] || p)}</option>`).join('')}</select><input id="q" type="search" placeholder="Search provisions…" aria-label="Search the changed provisions"></div>
      <div id="list"></div>` : '<p class="muted">This jurisdiction adopts the national code without changes to its text.</p>'}`;
    if (!items.length) return;
    const list = () => {
      const p = $('#p').value, q = $('#q').value.toLowerCase();
      const f = items.filter(i => (!p || partOf(i) === p) && (!q || (i.ref + ' ' + i.title).toLowerCase().includes(q)));
      $('#list-h').textContent = `Amendments (${f.length})`;
      $('#list').innerHTML = `<div class="table-wrap"><table><thead><tr><th>Division</th><th>Provision</th><th>Subject</th><th>What happens</th></tr></thead><tbody>${f.map(i => `<tr><td>${esc(i.div)}</td><td>${esc(i.ref)}</td><td>${esc(i.title)}</td><td>${esc(ACTION[i.action] || i.action)}</td></tr>`).join('')}</tbody></table></div>`;
    };
    document.querySelectorAll('.part').forEach(b => b.addEventListener('click', () => { $('#p').value = b.dataset.part; list(); $('#list-h').scrollIntoView({ behavior: 'smooth' }); }));
    $('#p').addEventListener('change', list); $('#q').addEventListener('input', list);
    list();
  }

  const fromHash = () => { const c = location.hash.slice(1); select(all.some(r => r.code === c) ? c : 'ON'); };
  addEventListener('hashchange', fromHash);
  fromHash();
  if (window.BCArt && BCArt.watch) BCArt.watch(document.querySelector('#tiles'));
})();
