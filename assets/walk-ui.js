/* Walk-through page: runs assets/walk.js on a plan and draws the result. */
(function () {
  const W = window.BCWalk, $ = s => document.querySelector(s);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const m = mm => (mm / 1000).toFixed(1).replace('.0', '') + ' m';
  let plan = null, res = null, shown = -1;

  async function load(url) { plan = await (await fetch(url)).json(); go(); }
  function go() {
    $('#walk-out').innerHTML = '<p class="fine">Walking every route…</p>';
    setTimeout(() => { try { res = W.run(plan); shown = -1; render(); } catch (e) { $('#walk-out').innerHTML = `<p class="box warn">This plan could not be read: ${esc(e.message)}</p>`; } }, 20);
  }

  function image() {
    const G = res.G, c = document.createElement('canvas'); c.width = G.W; c.height = G.H;
    const g = c.getContext('2d'), im = g.createImageData(G.W, G.H);
    const dark = matchMedia('(prefers-color-scheme: dark)').matches;
    for (let i = 0; i < G.N; i++) {
      let col = null;
      if (G.wall[i]) col = dark ? [230, 226, 218] : [34, 34, 34];
      else if (G.free[i]) col = isFinite(res.wc.dist[i]) ? [120, 170, 220] : isFinite(res.walk.dist[i]) ? [240, 170, 90] : [190, 190, 190];
      if (!col) continue;
      const k = i * 4; im.data[k] = col[0]; im.data[k + 1] = col[1]; im.data[k + 2] = col[2]; im.data[k + 3] = G.wall[i] ? 255 : 150;
    }
    g.putImageData(im, 0, 0); return c.toDataURL();
  }

  function drawing() {
    const G = res.G, x0 = G.x0, y0 = G.y0, w = G.W * W.CELL, h = G.H * W.CELL, fs = Math.max(220, w / 60);
    let s = `<svg class="walk-plan" viewBox="${x0} ${y0} ${w} ${h}" role="img" aria-label="Floor plan coloured by who can get where"><image href="${image()}" x="${x0}" y="${y0}" width="${w}" height="${h}" style="image-rendering:pixelated"/>`;
    plan.rooms.forEach((r, i) => {
      if (r.stair) return;
      const xs = r.pts.map(p => p[0]), ys = r.pts.map(p => p[1]), cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
      if (Math.max(...xs) - Math.min(...xs) < fs * 4) return;
      s += `<text x="${cx}" y="${cy}" font-size="${fs}" text-anchor="middle" class="walk-lbl">${esc(r.name)}</text>`;
    });
    if (shown >= 0) {
      const rm = res.rooms[shown], pts = (P, i) => W.path(P.prev, i).map(c => `${G.cx(c)},${G.cy(c)}`).join(' ');
      if (rm.cellW >= 0) s += `<polyline points="${pts(res.walk, rm.cellW)}" class="walk-route walker" stroke-width="${fs / 3}"/>`;
      if (rm.cellWc >= 0) s += `<polyline points="${pts(res.wc, rm.cellWc)}" class="walk-route wheel" stroke-width="${fs / 3}"/>`;
    }
    res.rooms.forEach((rm, i) => { if (rm.blockAt && !rm.outside && !plan.rooms[i].stair) s += `<g class="walk-block"><circle cx="${rm.blockAt[0]}" cy="${rm.blockAt[1]}" r="${fs * .9}"/><path d="M${rm.blockAt[0] - fs * .45} ${rm.blockAt[1] - fs * .45}l${fs * .9} ${fs * .9}m0 ${-fs * .9}l${-fs * .9} ${fs * .9}" stroke-width="${fs / 5}"/></g>`; });
    res.hazards.forEach((z, n) => { s += `<g class="walk-haz ${z.kind}"><circle cx="${z.at[0]}" cy="${z.at[1]}" r="${fs * .9}"/><text x="${z.at[0]}" y="${z.at[1] + fs * .35}" font-size="${fs}" text-anchor="middle">${n + 1}</text></g>`; });
    const e = plan.entrance; s += `<g class="walk-start"><circle cx="${e[0]}" cy="${e[1]}" r="${fs * .7}"/><text x="${e[0] + fs}" y="${e[1] + fs * .35}" font-size="${fs}">Start, on the street</text></g>`;
    return s + '</svg>';
  }

  function render() {
    const inside = res.rooms.map((r, i) => [r, i]).filter(([r, i]) => !r.outside && !plan.rooms[i].stair);
    const walkIn = inside.filter(([r]) => r.walkReached), wcIn = walkIn.filter(([r]) => r.reached), out = walkIn.filter(([r]) => !r.reached);
    const det = wcIn.filter(([r]) => r.detour).map(([r]) => r.wheel - r.walk), maxDet = det.length ? Math.max(...det) : 0;
    const noTurn = wcIn.filter(([r]) => !r.turn), badItems = res.items.filter(i => !i.ok);
    let h = `<div class="stats">
      <div class="stat"><b>${wcIn.length} of ${walkIn.length}</b><small>rooms a wheelchair user can get into, of the rooms a walking person can get into</small></div>
      <div class="stat"><b>${m(maxDet)}</b><small>the longest extra distance a wheelchair user travels to reach a room, compared with someone walking</small></div>
      <div class="stat"><b>${res.hazards.length}</b><small>places where people could trip, slip or fall on the routes they use</small></div>
      <div class="stat"><b>${badItems.length} of ${res.items.length}</b><small>switches and dispensers out of reach from a wheelchair</small></div></div>`;
    h += `<div class="walk-legend"><span class="k wc"></span>A wheelchair user gets here <span class="k wk"></span>Only people who can walk get here <span class="k no"></span>No one gets here <span class="k bl"></span>Where the wheelchair user is stopped <span class="k hz"></span>Trip, slip or fall hazard (numbered below)</div>`;
    h += `<div class="walk-draw">${drawing()}</div><p class="fine">Pick a room in the table to see both routes from the street: walking (dashed) and by wheelchair (solid).</p>`;
    if (out.length) h += `<h3>Rooms a wheelchair user cannot get into</h3><ul>${out.map(([r]) => `<li><b>${esc(r.name)}</b>: ${esc(r.blocker ? r.blocker.text : 'no way in')}.</li>`).join('')}</ul>`;
    h += `<h3>Every room</h3><div class="table-wrap"><table class="walk-rooms"><thead><tr><th>Room</th><th>Walking from the street</th><th>By wheelchair</th><th>Extra distance</th><th>Room to turn a wheelchair around</th></tr></thead><tbody>`;
    inside.forEach(([r, i]) => {
      const extra = r.reached && r.walkReached ? r.wheel - r.walk : null;
      h += `<tr data-room="${i}" class="${i === shown ? 'on' : ''}"><td><button type="button" class="linkish">${esc(r.name)}</button></td><td>${r.walkReached ? m(r.walk) : 'cannot get in'}</td><td>${r.reached ? m(r.wheel) : '<b class="bad">cannot get in</b>'}</td><td>${extra == null ? '' : extra < 500 ? 'none' : m(extra) + (extra / r.walk > .5 ? ' <b class="bad">(more than half again as far)</b>' : '')}</td><td>${!r.reached ? '' : r.turn ? 'yes' : '<b class="bad">no: no clear circle 1.7 m across</b>'}</td></tr>`;
    });
    h += `</tbody></table></div>`;
    h += `<h3>Where people could trip, slip or fall</h3>`;
    h += res.hazards.length ? `<ol class="walk-hz">${res.hazards.map(z => `<li><b>${z.kind === 'fall' ? 'Fall' : z.kind === 'slip' ? 'Slip' : 'Trip'}:</b> ${esc(z.what)}. ${esc(z.why)} <span class="fine">${z.routes ? `People pass here on ${z.routes} of the ${res.routes} trips between rooms that the walkers made.` : 'None of the walkers passed here.'}</span></li>`).join('')}</ol>` : '<p>None found.</p>';
    h += `<h3>Things people need to reach</h3><div class="table-wrap"><table><thead><tr><th>Item</th><th>Height</th><th>Can a wheelchair user reach it?</th></tr></thead><tbody>${res.items.map(i => `<tr><td>${esc(i.name)}</td><td>${i.height} mm</td><td>${i.ok ? 'yes' : `<b class="bad">no</b>: ${!i.approach ? 'the wheelchair cannot get next to it' : `it must be between ${W.CODE.reachLo} and ${W.CODE.reachHi} mm above the floor`}`}</td></tr>`).join('')}</tbody></table></div>`;
    $('#walk-out').innerHTML = h;
    document.querySelectorAll('.walk-rooms tr[data-room]').forEach(tr => tr.addEventListener('click', () => { shown = +tr.dataset.room; render(); document.querySelector('.walk-draw').scrollIntoView({ behavior: 'smooth', block: 'center' }); }));
  }

  $('#walk-sample').addEventListener('change', e => load(e.target.value));
  $('#walk-file').addEventListener('change', async e => { const f = e.target.files[0]; if (!f) return; try { plan = JSON.parse(await f.text()); go(); } catch (err) { $('#walk-out').innerHTML = `<p class="box warn">That file is not a plan in the format below: ${esc(err.message)}</p>`; } });
  load($('#walk-sample').value);
})();
