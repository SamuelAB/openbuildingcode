/* Buildings checked in 3D (models.html): cards for every tested model, and the federal catalogue's designs.
   Each card opens the house checker (check.html) with that model loaded. */
(async function () {
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const get = u => fetch(u).then(r => r.ok ? r.json() : null).catch(() => null);
  const [g, cat] = await Promise.all([get('data/examples/gallery.json'), get('data/examples/cmhc-catalogue.json')]);
  const lic = l => l.url ? `<a href="${esc(l.url)}">${esc(l.name)}</a>` : esc(l.name);
  if (g) for (const box of document.querySelectorAll('.ck-cards')) {
    box.innerHTML = g.items.filter(it => it.group === box.dataset.group && it.url).map(it => `<article class="ck-card">
      ${it.thumb ? `<a href="check.html?model=${esc(it.id)}#3d"><img src="${esc(it.thumb)}" alt="${esc(it.title)} in 3D, coloured by result" loading="lazy" width="660" height="412"></a>` : ''}
      <h4>${esc(it.title)} <span class="tag">${it.kind.toUpperCase()}</span></h4>
      <p>${esc(it.about)}</p>
      <p class="fine">${esc(it.by)}${it.home ? ` (<a href="${esc(it.home)}">source</a>)` : ''}. Licence: ${lic(it.licence)}.${it.size_mb ? ` ${it.size_mb} MB.` : ''}</p>
      <p class="ck-card-go"><a class="btn primary" href="check.html?model=${esc(it.id)}#3d">See it in 3D</a> <a class="fine" href="${esc(it.url)}" download>Download</a></p>
    </article>`).join('');
  }
  const list = document.getElementById('cmhc-list');
  if (cat && list) {
    const regions = [...new Map(cat.items.map(i => [i.region, i.region_name])).entries()];
    list.innerHTML = `<div class="ck-regions">${regions.map(([k, n]) => `<section><h3>${esc(n)}</h3><ul>${cat.items.filter(i => i.region === k).map(i => `<li><a href="check.html?cmhc=${esc(i.id)}"><b>${esc(i.title)}</b></a> <span class="fine">${i.ifc.reduce((s, f) => s + f.mb, 0).toFixed(1)} MB model · <a href="${esc(i.page)}">CMHC's page</a></span></li>`).join('')}</ul></section>`).join('')}</div>
      <p class="fine">Source: Canada Mortgage and Housing Corporation (CMHC), <a href="${esc(cat.source)}">Housing Design Catalogue</a>, 2025. CMHC has not reviewed or endorsed this site.</p>`;
  }
})();
