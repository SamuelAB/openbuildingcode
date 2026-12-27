/* moisture.html: open a VIM or IFC model, read each exterior wall's layers (assets/firerating.js readers) and run
   assets/moisture.js on them for the chosen place's climate (Table C-2). Draws each wall type as a section with its
   temperature and dew point on the coldest day. */
(function () {
  'use strict';
  // a library error about its own internals tells a visitor nothing: say what the file must be
  const whyNot = e => /Cannot read|undefined|null|C\/C\+\+|Bfast|is not a function|out of memory|Aborted/i.test(e.message) ? 'It is not an IFC file in text (STEP) format or a VIM file, or it is damaged. Export the model again as .ifc or .vim.' : e.message;
  const $ = s => document.querySelector(s);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const f2 = x => (Math.round(x * 100) / 100).toLocaleString('en-CA');
  const loaded = {};
  const script = src => loaded[src] || (loaded[src] = new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => no(new Error('Could not load ' + src)); document.head.appendChild(s); }));
  const status = t => { $('#mo-status').textContent = t; };
  let items = [], modelName = '', places = [], place = null;

  // ---------- climate ----------
  async function climate() {
    const c = await (await fetch('data/climate-c2.json')).json();
    places = c.places.map(([name, province, jan25, hdd]) => ({ name, province, jan25, hdd, label: `${name}, ${province}` }));
    $('#mo-places').innerHTML = places.map(p => `<option value="${esc(p.label)}">`).join('');
    const q = new URLSearchParams(location.search).get('place');
    setPlace(places.find(p => p.label === q || p.name === q) || places.find(p => p.name === 'Ottawa (City Hall)') || places[0]);
    $('#mo-place').addEventListener('change', () => { const p = places.find(x => x.label === $('#mo-place').value); if (p) { setPlace(p); render(); } });
    $('#mo-rh').addEventListener('change', render);
  }
  function setPlace(p) { place = p; $('#mo-place').value = p.label; $('#mo-clim').textContent = `${p.hdd.toLocaleString('en-CA')} heating degree-days; coldest design day ${p.jan25} °C (Table C-2). Table 9.25.5.2. asks for a ratio of at least ${BCMoisture.minRatio(p.hdd).toFixed(2)} here.`; }

  // ---------- gallery ----------
  let auto = false; // true only while the page opens its first model by itself
  async function gallery() {
    let g; try { g = await (await fetch('data/examples/gallery.json')).json(); } catch (e) { return; }
    const list = g.items.filter(i => i.url && (i.kind === 'ifc' || i.kind === 'vim'));
    $('#mo-gallery').innerHTML = list.map(i => `<button type="button" class="walk-pick" data-id="${esc(i.id)}">${i.thumb ? `<img src="${esc(i.thumb)}" alt="" loading="lazy">` : ''}<b>${esc(i.title)}</b><span>${esc(i.kind.toUpperCase())} · ${esc(i.by)}</span></button>`).join('');
    $('#mo-gallery').querySelectorAll('button').forEach(b => b.addEventListener('click', async () => {
      const wasAuto = auto; auto = false;
      const it = list.find(i => i.id === b.dataset.id);
      document.querySelectorAll('#mo-gallery .walk-pick').forEach(x => x.classList.toggle('on', x === b));
      try { status(`Downloading ${it.title}…`); const r = await fetch(it.url); if (!r.ok) throw new Error('HTTP ' + r.status); open(await r.arrayBuffer(), it.kind, it.title); }
      catch (e) {
        // the first model shown comes from someone else's server: if it is down, open our own sample house instead
        const own = wasAuto && /^https?:/.test(it.url) && $('#mo-gallery button[data-id="sample"]');
        if (own) own.click(); else status(`Could not download this model (${e.message}).`);
      }
    }));
    const q = new URLSearchParams(location.search).get('model');
    const first = $(`#mo-gallery button[data-id="${CSS.escape(q || 'duplex')}"]`) || $('#mo-gallery button');
    if (first) { auto = true; first.click(); }
  }
  $('#mo-file').addEventListener('change', async e => {
    const f = e.target.files[0]; if (!f) return;
    document.querySelectorAll('#mo-gallery .walk-pick').forEach(x => x.classList.remove('on'));
    open(await f.arrayBuffer(), /\.vim$/i.test(f.name) ? 'vim' : 'ifc', f.name);
  });
  async function open(buf, kind, name) {
    modelName = name; $('#mo-out').hidden = true;
    try {
      status('Reading the wall layers…');
      if (kind === 'vim') { await script('assets/vendor/vim-format.js'); items = await BCFireRating.fromVim(buf, window.VimFormat); }
      else items = BCFireRating.fromIfc(new TextDecoder().decode(new Uint8Array(buf)));
      render();
    } catch (e) { console.error(e); status(`This file could not be read. ${whyNot(e)}`); }
  }

  // ---------- a wall drawn as a section: layers outside (left) to inside (right), temperature and dew point ----------
  const COL = { 'air-space': '#ffffff', poly: '#7a2bb5', 'foil-gyp': '#c9c9c9', 'gyp-sheathing': '#e9e2cf', gypsum: '#ecebe6', 'polyiso-foil': '#f2d16b', polyiso: '#f2d16b', xps: '#9cc7ef', eps: '#e7eef6', 'spf-cc': '#f0e0a0', 'spf-oc': '#f6ecc8', rigid: '#9cc7ef', 'mw-board': '#d9c39a', batt: '#f4c3b0', plywood: '#d8b27c', osb: '#cfa56a', fibreboard: '#bca37f', 'board-sheathing': '#c99d64', 'membrane-sa': '#333333', wrb: '#cfe3d6', stucco: '#d6d0c4', brick: '#b5583a', cmu: '#a9a9a9', concrete: '#9e9e9e', siding: '#8aa1b1', 'wood-stud': '#f4c3b0', wood: '#c99d64', unknown: '#eeeeee' };
  function section(r) {
    const L = r.layers, W = 640, H = 230, top = 24, bot = 180, x0 = 40, x1 = W - 40;
    const w = L.map(c => Math.max(10, Math.sqrt(Math.max(c.thickness, 0.5)) * 6)), tw = w.reduce((a, b) => a + b, 0), k = (x1 - x0) / tw;
    let s = `<svg class="mo-sec" viewBox="0 0 ${W} ${H}" role="img" aria-label="Section through the wall, outside on the left">`;
    s += `<text x="${x0 - 4}" y="${top - 8}" text-anchor="start" class="mo-lbl">outside ${place.jan25} °C</text><text x="${x1 + 4}" y="${top - 8}" text-anchor="end" class="mo-lbl">inside 21 °C</text>`;
    const xs = [x0]; L.forEach((c, i) => xs.push(xs[i] + w[i] * k));
    const low = new Map(r.materials.map(m => [m.index, m]));
    L.forEach((c, i) => {
      const m = low.get(i), stroke = m ? (m.status === 'fail' ? '#c62828' : '#2e7d32') : '#666';
      s += `<rect x="${xs[i]}" y="${top}" width="${xs[i + 1] - xs[i]}" height="${bot - top}" fill="${COL[c.id] || '#eee'}" stroke="${stroke}" stroke-width="${m ? 3 : 0.6}"${c.assumed ? ' stroke-dasharray="5 3" fill-opacity="0.55"' : ''}><title>${esc(c.name)}: ${esc(c.label)}, ${c.thickness} mm, RSI ${f2(c.rsi || 0)}${isFinite(c.perm) ? `, ${Math.round(c.perm)} ng/(Pa·s·m²)` : ''}${c.assumed ? ' (assumed)' : ''}</title></rect>`;
      if (c.id === 'wood-stud') s += `<rect x="${xs[i] + 2}" y="${top + 30}" width="${xs[i + 1] - xs[i] - 4}" height="16" fill="#c99d64" opacity=".8"/>`;
      if (m) s += `<text x="${(xs[i] + xs[i + 1]) / 2}" y="${bot + 16}" text-anchor="middle" class="mo-badge ${m.status}">${m.status === 'exempt' ? 'exempt' : f2(m.ratio)}</text>`;
    });
    const P = r.profile; if (P) {
      const tmin = Math.min(place.jan25, ...P.points.map(q => dew(q.p))) - 2, tmax = 23, Y = t => bot - (t - tmin) / (tmax - tmin) * (bot - top);
      // interface x for each profile point: 0 = outside air, 1 = after outside film (= x0), ..., last = inside air
      const X = j => j === 0 ? x0 - 18 : j === P.points.length - 1 ? x1 + 18 : xs[j - 1];
      const line = f => P.points.map((q, j) => `${X(j).toFixed(1)},${Y(f(q)).toFixed(1)}`).join(' ');
      s += `<polyline points="${line(q => q.T)}" class="mo-temp"/><polyline points="${line(q => dew(q.p))}" class="mo-dew"/>`;
      P.condensation.forEach(c => { s += `<circle cx="${X(c.at)}" cy="${Y(c.T)}" r="7" class="mo-wet"><title>Dew point reached here on the coldest day</title></circle>`; });
    }
    return s + `<text x="${x0}" y="${H - 6}" class="mo-lbl">Red line: temperature. Blue dashes: dew point. Where blue rises above red, water condenses.</text></svg>`;
  }
  // dew point (°C) from vapour pressure (Pa), inverse of BCMoisture.psat
  function dew(p) { p = Math.max(p, 1); const a = Math.log(p / 610.5); return p >= 610.5 ? 237.3 * a / (17.269 - a) : 265.5 * a / (21.875 - a); }

  function render() {
    if (!place || !items.length && !modelName) return;
    const rh = Math.min(0.7, Math.max(0.15, (+$('#mo-rh').value || 35) / 100));
    const walls = BCMoisture.checkModel(items, { hdd: place.hdd, tOut: place.jan25, rhIn: rh });
    const nWalls = walls.reduce((a, t) => a + t.count, 0), fails = walls.filter(t => t.result.status === 'fail'), wet = walls.filter(t => t.result.profile && t.result.profile.condensation.length);
    status(`${modelName}: ${walls.length} exterior wall type${walls.length === 1 ? '' : 's'} (${nWalls} walls) with layers, checked for ${place.label}.`);
    let h = `<div class="stats"><div class="stat"><b>${walls.length - fails.length} of ${walls.length}</b><small>exterior wall types place every foam board and other vapour-tight layer where the code allows</small></div>
      <div class="stat"><b>${wet.length}</b><small>wall types where the dew point falls inside the wall on the coldest day (a warning: the code's own test uses the season's averages)</small></div></div>`;
    if (!walls.length) h += `<p class="box warn">This model has no exterior wall with layers. Walls drawn as one generic layer can't be checked.</p>`;
    walls.forEach((t, n) => {
      const r = t.result, st = r.status === 'fail' ? 'bad' : r.status === 'pass' ? 'ok' : '';
      h += `<section class="mo-wall ${st}"><h3>${esc(t.name)} <span class="fine">${t.count} wall${t.count === 1 ? '' : 's'} · RSI ${f2(r.total)} including air films</span></h3>${section(r)}`;
      if (r.materials.length) h += `<ul class="walk-find">${r.materials.map(m => `<li class="${m.status === 'fail' ? 'bad' : 'ok'}"><b>${esc(m.label)}</b> (${m.thickness} mm, ${Math.round(m.perm)} ng/(Pa·s·m²)): ${esc(m.why)} <span class="fine">${esc(m.rule)}${m.status !== 'exempt' && m.rule === '9.25.5.2.(1)(b)' ? ` · allowed ${m.maxHdd === Infinity ? 'anywhere in Canada' : m.maxHdd ? `below ${m.maxHdd.toLocaleString('en-CA')} degree-days` : 'nowhere'}` : ''}</span>${m.guess ? ' <span class="fine">The model doesn\'t say which foam; read as the least permeable kind.</span>' : ''}${m.person ? ' <span class="fine">A person confirms the air space is vented.</span>' : ''}</li>`).join('')}</ul>`;
      else h += `<p class="fine">No layer stops both air and vapour, so Article 9.25.5.2. doesn't apply to this wall.</p>`;
      const P = r.profile; if (P && P.condensation.length) h += `<p class="box warn">On a ${place.jan25} °C day with ${Math.round(rh * 100)} % humidity inside, the dew point falls inside this wall (marked in blue). ${r.materials.some(m => m.status === 'fail') ? '' : 'The wall still meets the code: its test uses the season\'s average conditions, not the coldest day.'}</p>`;
      if (r.notes.length) h += `<p class="fine">${r.notes.map(esc).join(' ')}</p>`;
      h += `<details><summary>Layers</summary><div class="table-wrap"><table><thead><tr><th>Layer (outside to inside)</th><th>Read as</th><th>mm</th><th>RSI</th><th>Vapour permeance, ng/(Pa·s·m²)</th></tr></thead><tbody>${r.layers.map(c => `<tr><td>${esc(c.name)}${c.assumed ? ' <span class="fine">(assumed)</span>' : ''}</td><td>${esc(c.label)}</td><td>${c.thickness}</td><td>${f2(c.rsi || 0)}</td><td>${isFinite(c.perm) ? Math.round(c.perm).toLocaleString('en-CA') : 'open'}</td></tr>`).join('')}</tbody></table></div></details></section>`;
    });
    $('#mo-walls').innerHTML = h; $('#mo-out').hidden = false;
  }

  climate().then(gallery);
})();
