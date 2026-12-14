/* Interactive map for find.html.
   Shapes: data/map-canada.json (Natural Earth, built by tools/mkmap.py).
   Places: data/codes-directory.json (provinces, territories, cities with their own card) and, when present,
   data/municipalities.json ({places:[{id,name,prov,lat,lon,pop,rules,note,links,dir}]}).
   The map never renders the code cards itself: it sets the #place picker and fires "change", and find.js does the rest. */
(async function () {
  const box = document.querySelector('#map');
  if (!box) return;
  const get = u => fetch(u).then(r => r.ok ? r.json() : null).catch(() => null);
  const [map, dir, jurDoc, muniDoc] = await Promise.all([get('data/map-canada.json'), get('data/codes-directory.json'), get('data/jurisdictions.json'), get('data/municipalities.json')]);
  if (!map || !dir) return;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fold = s => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const W = map.width, H = map.height, pr = map.projection, rad = Math.PI / 180;
  function project(lon, lat) {
    const r = pr.F / Math.pow(Math.tan(Math.PI / 4 + lat * rad / 2), pr.n), t = pr.n * (lon - pr.origin[0]) * rad;
    return [r * Math.sin(t) * pr.k + pr.tx, -(pr.r0 - r * Math.cos(t)) * pr.k + pr.ty];
  }

  // ---------- data ----------
  const region = Object.fromEntries(map.regions.map(r => [r.code, r]));
  const place = Object.fromEntries(dir.places.map(p => [p.code, p]));
  const jur = Object.fromEntries((jurDoc?.jurisdictions || []).map(j => [j.code, j]));
  const year = c => (String(jur[c]?.nbc || '').match(/20\d\d/) || [''])[0];
  const RULES = {
    provincial: ['Provincial code applies', 'No local building code here. The provincial or territorial code applies as written.'],
    'own-code': ['Own building code', 'This city publishes its own building code in place of the provincial one.'],
    bylaw: ['Adopts the code by by-law', 'This municipality adopts the code through its own by-law, so check which edition the by-law names.'],
    'adds-standard': ['Adds a local standard', 'The provincial code applies, plus a local standard on top of it.'],
    partial: ['Covers what the province leaves out', 'The city regulates buildings that the provincial code does not cover.'],
    local: ['Has its own local rules', 'This city has rules of its own on top of, or in place of, the provincial code.']
  };
  const FALLBACK = { VAN: [49.26, -123.11], TOR: [43.65, -79.38], MTL: [45.5, -73.57], WHI: [60.72, -135.05], STJ: [47.56, -52.71] };
  const cities = dir.places.filter(p => p.kind === 'city');
  let munis = (muniDoc?.places || []).filter(m => region[m.prov] && isFinite(m.lat) && isFinite(m.lon)).map(m => ({ ...m, rules: RULES[m.rules] ? m.rules : 'provincial' }));
  for (const m of munis) { // link to an existing card in the directory
    const c = cities.find(c => c.code === m.dir) || cities.find(c => c.parent === m.prov && fold(c.name) === fold(m.name));
    if (c) m.dir = c.code; else delete m.dir;
  }
  for (const c of cities) { // cities that have a card but are not in the municipal file yet
    if (!munis.some(m => m.dir === c.code) && FALLBACK[c.code]) munis.push({ id: c.code, dir: c.code, name: c.name, prov: c.parent, lat: FALLBACK[c.code][0], lon: FALLBACK[c.code][1], pop: 1e6, rules: 'local' });
  }
  munis.forEach(m => { [m.x, m.y] = project(m.lon, m.lat); m.key = m.dir || 'm-' + m.id; });
  const muniByKey = Object.fromEntries(munis.map(m => [m.key, m]));
  const special = m => m.rules !== 'provincial';

  // ---------- markup ----------
  const LAB = { PE: [20, -16], NS: [26, 16], NB: [-8, 2], NL: [10, -6] };
  box.innerHTML = `
    <div class="map-stage">
      <button class="btn ghost" type="button" id="map-back" hidden>← All of Canada</button>
      <svg id="map-svg" viewBox="0 0 ${W} ${H}" role="group" aria-label="Map of Canada. Choose a province or territory to see which building code applies there.">
        <g id="map-regions">${map.regions.map((r, i) => `<path class="reg y${year(r.code) || 'x'}" data-code="${r.code}" d="${r.d}" tabindex="0" role="button" style="--i:${i}" aria-label="${esc(r.name)}${year(r.code) ? ': building code based on the ' + year(r.code) + ' national code' : ''}"/>`).join('')}</g>
        <g id="map-labels">${map.regions.map(r => { const o = LAB[r.code] || [0, 0]; return `<text class="rlab" data-code="${r.code}" x="${r.label[0] + o[0]}" y="${r.label[1] + o[1] + 5}">${r.code}</text>`; }).join('')}</g>
        <g id="map-pins"></g>
      </svg>
      <div id="map-tip" hidden></div>
    </div>
    <div class="map-side">
    <label class="map-q-lbl" for="map-q">Where are you building?</label>
    <div class="map-search"><input id="map-q" type="search" placeholder="Type a province, city or town…" autocomplete="off"><ul id="map-hits" hidden></ul></div>
    <div id="map-info" aria-live="polite"></div>
    <div class="map-chips" role="group" aria-label="Provinces and territories">${map.regions.map(r => `<button type="button" data-code="${r.code}" title="${esc(r.name)}">${r.code}</button>`).join('')}</div>
    <div class="map-legend" aria-hidden="true">
      <span><i class="sw y2025"></i>2025 code</span><span><i class="sw y2020"></i>2020 code</span><span><i class="sw y2015"></i>2015 code</span>
      <span><i class="dot special"></i>city with its own rules</span>${munis.some(m => !special(m)) ? '<span><i class="dot"></i>provincial code applies</span>' : ''}
    </div>
    </div>`;
  const $ = s => box.querySelector(s);
  const svg = $('#map-svg'), pins = $('#map-pins'), tip = $('#map-tip'), info = $('#map-info'), back = $('#map-back');
  const sel = document.querySelector('#place');

  // ---------- zoom ----------
  let vb = [0, 0, W, H], raf = 0, current = '', activeMuni = '';
  const setVB = v => { vb = v; svg.setAttribute('viewBox', v.map(n => n.toFixed(1)).join(' ')); const z = v[2] / (svg.clientWidth || W); pins.querySelectorAll('g.pin').forEach(g => g.setAttribute('transform', `translate(${g.dataset.x} ${g.dataset.y}) scale(${z})`)); };
  function zoomTo(target) {
    cancelAnimationFrame(raf);
    if (still) return setVB(target);
    const from = vb.slice(), t0 = performance.now(), dur = 650;
    const step = now => { const t = Math.min(1, (now - t0) / dur), e = t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; setVB(from.map((f, i) => f + (target[i] - f) * e)); if (t < 1) raf = requestAnimationFrame(step); };
    raf = requestAnimationFrame(step);
  }
  function fit(bb, pad = 0.12) { // keep the map's own proportions so nothing jumps
    let w = (bb[2] - bb[0]) * (1 + 2 * pad), h = (bb[3] - bb[1]) * (1 + 2 * pad);
    w = Math.max(w, 60); h = Math.max(h, 60 * H / W);
    if (w / h > W / H) h = w * H / W; else w = h * W / H;
    return [(bb[0] + bb[2]) / 2 - w / 2, (bb[1] + bb[3]) / 2 - h / 2, w, h];
  }

  // ---------- pins ----------
  function drawPins(code, target) {
    const list = code ? munis.filter(m => m.prov === code) : munis.filter(special);
    const zf = target[2] / (svg.clientWidth || W), named = new Map(); // label the most important places first, and skip a label that would sit on another
    for (const m of [...list].sort((a, b) => (b.key === activeMuni) - (a.key === activeMuni) || special(b) - special(a) || (b.pop || 0) - (a.pop || 0))) {
      if (named.size >= 30 || m.x < target[0] || m.x > target[0] + target[2] || m.y < target[1] || m.y > target[1] + target[3]) continue;
      const left = m.x > target[0] + target[2] * .8;
      if (![...named.keys()].some(o => Math.abs(o.y - m.y) < 15 * zf && Math.abs(o.x - m.x) < 110 * zf)) named.set(m, left);
    }
    pins.innerHTML = list.sort((a, b) => special(a) - special(b)).map((m, i) => {
      const s = special(m), r = s ? 6 : Math.max(2.5, Math.min(5, Math.log10((m.pop || 500) / 500) * 1.6 + 2.5));
      return `<g class="pin${s ? ' special' : ''}${m.key === activeMuni ? ' on' : ''}" data-key="${esc(m.key)}" data-x="${m.x.toFixed(1)}" data-y="${m.y.toFixed(1)}" tabindex="0" role="button" aria-label="${esc(m.name)}: ${esc(RULES[m.rules][0])}">
        <g class="pin-in" style="--i:${Math.min(i, 40)}">${s ? `<circle class="ring" r="${r}"/>` : ''}<circle class="pt" r="${r}"/>${named.has(m) ? `<text x="${named.get(m) ? -r - 4 : r + 4}" y="4"${named.get(m) ? ' text-anchor="end"' : ''}>${esc(m.name)}</text>` : ''}</g></g>`;
    }).join('');
    setVB(vb);
  }

  // ---------- info panel ----------
  function describe(code, m) {
    if (m) {
      const [label, text] = RULES[m.rules];
      info.innerHTML = `<div class="box ${special(m) ? 'key' : 'fix'} map-card"><p class="lbl">${esc(label)}</p><h3>${esc(m.name)}, ${esc(region[m.prov].name)}</h3>
        <p>${esc(m.note || text)}</p>${(m.links || []).length ? `<ul>${m.links.map(l => `<li><a href="${esc(l.url)}" rel="noopener">${esc(l.label)}</a></li>`).join('')}</ul>` : ''}
        <p class="fine">${m.dir ? 'The full steps for this city are just below.' : `The ${esc(region[m.prov].name)} code is shown just below.`}</p></div>`;
    } else if (code) {
      const here = munis.filter(x => x.prov === code), sp = here.filter(special);
      info.innerHTML = `<p class="map-sum"><b>${esc(region[code].name)}.</b> ${here.length > sp.length ? `${here.length} places on the map. ` : ''}${sp.length ? `${sp.length === 1 ? 'One has rules of its own' : sp.length + ' have rules of their own'}: ${sp.slice(0, 12).map(x => `<button type="button" class="linkish" data-key="${esc(x.key)}">${esc(x.name)}</button>`).join(', ')}${sp.length > 12 ? ' and more on the map' : ''}. Everywhere else, the ${region[code].name === 'Yukon' || code === 'NT' || code === 'NU' ? 'territorial' : 'provincial'} code applies.` : `The same code applies everywhere in ${esc(region[code].name)} as far as we know.`}</p>`;
    } else info.innerHTML = '<p class="map-sum">Click a province or territory, or type the name of your town.</p>';
  }

  // ---------- selection ----------
  function view(code, muniKey) { // update the picture only
    const m = muniByKey[muniKey]; code = m ? m.prov : (region[code] ? code : '');
    current = code; activeMuni = m ? m.key : '';
    box.classList.toggle('zoomed', !!code); back.hidden = !code;
    svg.querySelectorAll('.reg,.rlab').forEach(p => p.classList.toggle('on', p.dataset.code === code));
    box.querySelectorAll('.map-chips button').forEach(b => b.setAttribute('aria-pressed', b.dataset.code === code));
    let target = code ? fit(region[code].bbox) : [0, 0, W, H];
    if (m && target[2] > 110) target = fit([m.x - 55, m.y - 42, m.x + 55, m.y + 42], 0); // closer look around the chosen town
    drawPins(code, target); zoomTo(target); describe(code, m);
  }
  function pick(code, muniKey) { // update the picture and the code card below
    view(code, muniKey);
    const m = muniByKey[muniKey], val = m ? (m.dir || m.prov) : (region[code] ? code : '');
    const apply = () => { if (!sel || sel.value === val || ![...sel.options].some(o => o.value === val)) return !!sel && sel.value === val; sel.value = val; sel.dispatchEvent(new Event('change')); return true; };
    if (sel && !apply() && val) { let n = 0; const t = setInterval(() => { if (apply() || ++n > 40) clearInterval(t); }, 100); }
  }
  const fromPicker = () => { const v = sel ? sel.value : ''; if (muniByKey[v]) { if (activeMuni !== v) view('', v); } else if ((region[v] ? v : '') !== current || (activeMuni && muniByKey[activeMuni].dir)) view(v, ''); };
  if (sel) sel.addEventListener('change', fromPicker);
  addEventListener('hashchange', () => setTimeout(fromPicker, 0));

  // ---------- events ----------
  const act = el => { const p = el.closest('.pin,[data-key]'); if (p && p.dataset.key) return pick('', p.dataset.key); const r = el.closest('[data-code]'); if (r) pick(r.dataset.code === current && !activeMuni && el.closest('.map-chips') ? '' : r.dataset.code, ''); };
  box.addEventListener('click', e => { if (e.target.closest('.pin,[data-code],[data-key]') && !e.target.closest('#map-hits')) act(e.target); });
  box.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('.reg,.pin')) { e.preventDefault(); act(e.target); } if (e.key === 'Escape' && current) pick('', ''); });
  back.addEventListener('click', () => pick('', ''));
  svg.addEventListener('pointermove', e => {
    const p = e.target.closest('.pin'), r = e.target.closest('.reg');
    const html = p ? `<b>${esc(muniByKey[p.dataset.key].name)}</b>${esc(RULES[muniByKey[p.dataset.key].rules][0])}` : r ? `<b>${esc(region[r.dataset.code].name)}</b>${esc(jur[r.dataset.code]?.nbc ? 'Building code: ' + jur[r.dataset.code].nbc.split(';')[0] : '')}` : '';
    tip.hidden = !html; if (!html) return;
    tip.innerHTML = html; const b = svg.getBoundingClientRect();
    tip.style.left = Math.min(b.width - 190, Math.max(0, e.clientX - b.left + 14)) + 'px'; tip.style.top = (e.clientY - b.top + 14) + 'px';
  });
  svg.addEventListener('pointerleave', () => { tip.hidden = true; });

  // ---------- search ----------
  const q = $('#map-q'), hits = $('#map-hits');
  const index = [...map.regions.map(r => ({ t: fold(r.name), label: r.name, sub: place[r.code]?.kind === 'territory' ? 'Territory' : 'Province', code: r.code })),
    ...munis.map(m => ({ t: fold(m.name), label: m.name, sub: region[m.prov].name, key: m.key, pop: m.pop || 0, sp: special(m) }))];
  function search() {
    const s = fold(q.value.trim());
    const res = !s ? [] : index.filter(x => x.t.includes(s)).sort((a, b) => (b.t.startsWith(s) - a.t.startsWith(s)) || (!!b.code - !!a.code) || (b.pop || 0) - (a.pop || 0)).slice(0, 8);
    hits.hidden = !s;
    hits.innerHTML = res.map((x, i) => `<li><button type="button" ${x.code ? `data-rcode="${x.code}"` : `data-rkey="${esc(x.key)}"`}${i ? '' : ' class="first"'}><b>${esc(x.label)}</b> <span>${esc(x.sub)}${x.sp ? ' · own rules' : ''}</span></button></li>`).join('') ||
      (s ? `<li class="none">Not on the map yet. The provincial code most likely applies: pick your province. <a href="report.html">Tell us</a> if your town has its own rules.</li>` : '');
  }
  const choose = b => { if (!b) return; hits.hidden = true; q.value = b.querySelector('b').textContent; pick(b.dataset.rcode || '', b.dataset.rkey || ''); };
  q.addEventListener('input', search); q.addEventListener('focus', search);
  q.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); choose(hits.querySelector('button')); } if (e.key === 'Escape') hits.hidden = true; });
  hits.addEventListener('click', e => choose(e.target.closest('button')));
  document.addEventListener('click', e => { if (!e.target.closest('.map-search')) hits.hidden = true; });

  // ---------- start ----------
  const h = location.hash.slice(1);
  if (muniByKey[h]) view('', h); else view(region[h] ? h : '', '');
  box.classList.add('ready');
  addEventListener('resize', () => setVB(vb));
})();
