// Model local building by-law page.
// Data: data/local-rules/template.json (the clauses), compare.json (how each town we read stands against each clause).
(async () => {
  const $ = s => document.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const [tpl, cmp] = await Promise.all(['data/local-rules/template.json', 'data/local-rules/compare.json'].map(u => fetch(u).then(r => r.json())));
  const clauses = tpl.parts.flatMap(p => p.clauses);
  const words = clauses.reduce((n, c) => n + c.text.split(/\s+/).length, 0);
  const menu = tpl.parts.find(p => p.id === 'M').clauses.length;
  $('#tp-ver').textContent = `${tpl.version}, ${tpl.as_of}`;
  $('#tp-sum').innerHTML = [
    [clauses.length - menu, 'clauses', 'Everything a town needs beyond the building code itself.'],
    [words.toLocaleString('en-CA'), 'words of rules', 'About three pages of text.'],
    [menu, 'local options', 'A fixed menu for real local conditions, each with one value.'],
    [cmp.read, 'town by-laws compared with it', 'Quebec and Newfoundland and Labrador so far.']]
    .map(([v, l, t]) => `<div class="stat"><b>${v}</b><span>${l}</span><small>${t}</small></div>`).join('');
  $('#tp-principles').innerHTML = tpl.principles.map(([h, t], i) => `<div class="tp-pr"><b><i>${i + 1}</i>${esc(h)}</b><p>${esc(t)}</p></div>`).join('');
  $('#tp-toc').innerHTML = tpl.parts.map(p => `<a href="#part-${p.id}"><b>${p.id}</b> ${esc(p.title)}</a>`).join('');

  // how the towns we read stand against one clause
  const LAB = { same: 'in line', option: 'use a menu option', good: 'good idea', diff: 'different number or detail', copy: 'repeat the code', bad: 'bad idea', bug: 'bug', adds: 'other' };
  const ORDER = ['same', 'good', 'option', 'diff', 'copy', 'bug', 'bad'];
  const today = c => {
    const s = cmp.clauses[c.id]; if (!s) return '';
    const tot = ORDER.reduce((n, k) => n + (s[k] || 0), 0); if (!tot) return '';
    const segs = ORDER.filter(k => s[k]).map(k => `<i class="vd-${k}" style="flex:${s[k]}" title="${s[k]} ${LAB[k]}"></i>`).join('');
    const txt = ORDER.filter(k => s[k]).map(k => `<span class="tp-k vd-${k}"><b>${s[k]}</b> ${LAB[k]}</span>`).join(' ');
    return `<div class="tp-today"><p class="lbl">Town rules on this today</p><div class="tp-bar" role="img" aria-label="${ORDER.filter(k => s[k]).map(k => `${s[k]} ${LAB[k]}`).join(', ')}">${segs}</div><p class="tp-keys">${txt} <a href="local-rules.html#clause=${c.id}">See the towns</a></p></div>`;
  };
  $('#tp-body').innerHTML = tpl.parts.map(p => `
    <div class="tp-part" id="part-${p.id}">
      <h3><span class="tp-pid">Part ${p.id}</span> ${esc(p.title)}</h3>
      ${p.intro ? `<p class="tp-intro">${esc(p.intro)}</p>` : ''}
      ${p.clauses.map(c => `
      <article class="tp-clause${p.id === 'M' ? ' opt' : p.id === 'G' ? ' out' : ''}" id="${c.id}">
        <h4><a class="tp-num" href="#${c.id}">${c.id}</a> ${esc(c.title)}</h4>
        <p class="tp-text">${esc(c.text)}</p>
        <dl class="tp-dl">
          <dt>Why</dt><dd>${esc(c.why)}</dd>
          <dt>Value</dt><dd><b>${esc(c.default)}</b> ${esc(c.basis)}</dd>
          ${(c.options || []).length ? `<dt>Option</dt><dd>${c.options.map(o => `<b>${esc(o[0])}</b> ${esc(o[1])}`).join('<br>')}</dd>` : ''}
          ${c.when ? `<dt>For</dt><dd>${esc(c.when)}</dd>` : ''}
        </dl>
        ${today(c)}
      </article>`).join('')}
    </div>`).join('');
  if (location.hash) { const t = document.getElementById(location.hash.slice(1)); if (t) t.scrollIntoView(); }
})();
