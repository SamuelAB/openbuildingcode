// What a local by-law says about houses and small buildings.
// Data: data/bylaw-houses.json, one record per town we have read, keyed "PROVINCE|townname" (letters and digits only).
// Used by the by-law map, the Find your code map and the Local by-laws table.
(function () {
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const norm = s => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
  // why the town's by-law matters for a house, by province
  const GAP = {
    QC: 'Quebec\'s provincial building code leaves out houses and small apartment buildings (up to 2 storeys and 8 homes). For those, this town\'s by-law is the only building rule.',
    NL: 'The province\'s rules say nothing about one- and two-family houses. The town\'s own by-law is what makes a building code apply to them.'
  };
  let doc = null, wait = null, verdicts = {};
  const j = u => fetch(u).then(r => r.ok ? r.json() : null).catch(() => null);
  const load = () => wait || (wait = Promise.all([j('data/bylaw-houses.json'), j('data/local-rules/compare-lite.json')]).then(([d, v]) => { doc = d || { towns: {} }; verdicts = (v && v.towns) || {}; return doc; }));
  // how the by-law stands against the model by-law (template.html): its good ideas, bad ideas and bugs
  const VD = [['bad', 'Bad idea'], ['bug', 'Bug'], ['good', 'Good idea']];
  function verdict(prov, town) {
    const key = prov + '|' + norm(town), v = verdicts[key]; if (!v) return '';
    const chips = VD.map(([k, l]) => (v[k] || []).map(t => `<span class="vd vd-${k}" title="${l}">${l}: ${esc(t)}</span>`).join('')).join('');
    return `<p class="hs-lbl">Against the <a href="template.html">model by-law</a></p><p class="hs-vd">${chips || '<span class="muted">Nothing flagged.</span>'}</p><p class="fine"><a href="local-rules.html#town=${encodeURIComponent(key)}">Every rule of this by-law, compared</a></p>`;
  }
  const get = (prov, town) => (doc && doc.towns[prov + '|' + norm(town)]) || null;
  const named = why => { const m = /Code named: ([^.]+(?:\.[^.]*edition\))?)/.exec(why || ''); return m ? m[1].trim() : ''; };

  // prov: two-letter code, town: name, d: the by-law record from access-tree.json (may be undefined), opt.short: no heading
  function html(prov, town, d, opt) {
    const h = get(prov, town), o = opt || {}, st = d && d.status;
    let out = o.short ? '' : '<h4 class="hs-h">What it says about houses</h4>';
    const gap = (doc && doc.gap && doc.gap[prov]) || GAP[prov];
    if (gap && !o.short) out += `<p class="hs-gap"><b>What the province lets towns change:</b> ${esc(gap)}</p>`;
    const code = (h && h.code) || named(d && d.why);
    if (h) {
      out += verdict(prov, town) + '<dl class="hs-dl">' +
        (code ? `<dt>Building code it names</dt><dd>${esc(code)}</dd>` : '<dt>Building code it names</dt><dd>None that we could find in the text.</dd>') +
        (h.applies_to ? `<dt>What it covers</dt><dd>${esc(h.applies_to)}</dd>` : '') + '</dl>' +
        (h.rules && h.rules.length ? `<p class="hs-lbl">Local rules that touch a house</p><ul class="hs-rules">${h.rules.map(r => `<li>${esc(r)}</li>`).join('')}</ul>` : '<p class="muted">We found no rule of its own for houses beyond the code it names.</p>') +
        `<p class="fine">${h.adopted ? `Adopted in ${esc(h.adopted)}${h.amended && h.amended !== h.adopted ? `, last change we saw: ${esc(h.amended)}` : ''}. ` : ''}${h.read === 'part' ? 'We could read only part of the text. ' : ''}Our own summary, made by a machine reading of the by-law${doc.as_of ? ' on ' + esc(doc.as_of) : ''} and not yet checked by a person. The by-law itself is the law.</p>`;
    } else if (verdict(prov, town)) {
      out += verdict(prov, town);
    } else if (st === 'missing') {
      out += '<p>We searched the town site, council minutes, the regional site and web archives and could not find the text of this by-law online, so what it asks of a house is not public.</p>';
    } else if (d) {
      out += (code ? `<dl class="hs-dl"><dt>Building code it names</dt><dd>${esc(code)}</dd></dl>` : '') +
        `<p class="muted">We have not summarised the house rules in this by-law yet.${d.url ? ' You can read it at the link above.' : ''}</p>`;
    } else out += '<p class="muted">We have not read this by-law yet.</p>';
    return `<div class="hs">${out}</div>`;
  }
  window.BCHouses = { load, get, html, verdict, norm, GAP };
})();
