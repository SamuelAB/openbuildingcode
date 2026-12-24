/* Drawings of a check on check.html: what was measured, how big it is, and how big the rule wants it.
   A hallway, stair, ramp, landing or door is drawn on the floor plan around it, at the place that was measured.
   Heights, steps, slopes and openings are drawn as a section. Any other size is drawn as two bars to the same scale.
   OBCFig.draw(parsed, element, check) → { svg, note } or null, where check is one entry of a report's `checks`. */
(function (root, make) {
  if (typeof module !== 'undefined' && module.exports) module.exports = make(); else root.OBCFig = make();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const n1 = v => Number(v.toFixed(1)), mmTxt = v => `${Number(v).toLocaleString('en-CA', { maximumFractionDigits: v < 50 || v % 1 ? 1 : 0 })} mm`;
  const box = pts => { const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]); return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; };
  const inPoly = (p, q) => { let c = false; for (let i = 0, j = q.length - 1; i < q.length; j = i++) if ((q[i][1] > p[1]) !== (q[j][1] > p[1]) && p[0] < (q[j][0] - q[i][0]) * (p[1] - q[i][1]) / (q[j][1] - q[i][1]) + q[i][0]) c = !c; return c; };
  let uid = 0;

  // a measurement: a line with a tick at each end and its size beside it
  function dim(a, b, text, cls) {
    const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1, t = [4 * (dx - dy) / L / 1.4, 4 * (dy + dx) / L / 1.4], up = Math.abs(dy) > Math.abs(dx);
    const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], tick = p => `M${n1(p[0] - t[0])} ${n1(p[1] - t[1])}L${n1(p[0] + t[0])} ${n1(p[1] + t[1])}`;
    return `<g class="cf-dim ${cls}"><path d="M${n1(a[0])} ${n1(a[1])}L${n1(b[0])} ${n1(b[1])}${tick(a)}${tick(b)}"/><text x="${n1(up ? m[0] + 7 : m[0])}" y="${n1(up ? m[1] + 4 : m[1] - 6)}" text-anchor="${up ? 'start' : 'middle'}">${esc(text)}</text></g>`;
  }
  const svg = (w, h, label, body) => `<svg class="cf" viewBox="0 0 ${Math.round(w)} ${Math.round(h)}" width="${Math.round(w)}" role="img" aria-label="${esc(label)}">${body}</svg>`;

  // ---------- on the plan ----------
  // The part of a floor around `focus` (points in mm). Returns the page transform and the drawn rooms, doors and stairs.
  function floorAround(st, focus, main) {
    const PAD = 700, [x0, y0, x1, y1] = box(focus).map((v, i) => v + (i < 2 ? -PAD : PAD)), k = Math.min(440 / (x1 - x0), 340 / (y1 - y0), 0.14);
    const P = p => [(p[0] - x0) * k, (y1 - p[1]) * k], W = (x1 - x0) * k, H = (y1 - y0) * k, wall = 240 * k, id = 'cf' + (++uid);
    const at = pts => pts.map(p => P(p).map(n1).join(',')).join(' ');
    const seen = st.rooms.filter(r => { const b = box(r.pts); return b[2] > x0 - 300 && b[0] < x1 + 300 && b[3] > y0 - 300 && b[1] < y1 + 300; });
    let s = `<defs><clipPath id="${id}"><rect width="${n1(W)}" height="${n1(H)}"/></clipPath><pattern id="${id}h" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path class="cf-hatch" d="M0 0V6"/></pattern></defs><g clip-path="url(#${id})">`;
    s += seen.map(r => `<polygon class="cf-wall" stroke-width="${n1(wall)}" points="${at(r.pts)}"/>`).join('');
    s += seen.map(r => `<polygon class="cf-room${r.id === main ? ' main' : ''}" points="${at(r.pts)}"/>`).join('');
    let doors = '';
    for (const d of st.doors || []) {
      const [cx, cy] = P(d.pt); if (cx < -40 || cy < -40 || cx > W + 40 || cy > H + 40) continue;
      const w = d.w * k, a = -Math.atan2(d.dir[1], d.dir[0]) * 180 / Math.PI;
      doors += `<g transform="translate(${n1(cx)} ${n1(cy)}) rotate(${n1(a)})"><title>Door, ${mmTxt(d.w)}</title><rect class="cf-door" x="${n1(-w / 2)}" y="${n1(-wall * 0.6)}" width="${n1(w)}" height="${n1(wall * 1.2)}"/><path class="cf-leaf" d="M${n1(-w / 2)} 0H${n1(w / 2)}"/></g>`;
    }
    for (const i of st.items) if (i.kind === 'stair' || i.kind === 'ramp' || i.kind === 'landing') s += `<polygon class="cf-stair" points="${at(i.pts)}"><title>${esc(i.label)}</title></polygon>`;
    for (const r of seen) {
      if (r.id === main) continue;
      // the name goes in the middle of the part of the room that shows
      const b = box(r.pts), c = P([(Math.max(b[0], x0) + Math.min(b[2], x1)) / 2, (Math.max(b[1], y0) + Math.min(b[3], y1)) / 2]), room = (Math.min(b[2], x1) - Math.max(b[0], x0)) * k;
      if (room > r.label.length * 5.4 && c[1] > 8 && c[1] < H - 4) s += `<text class="cf-name" x="${n1(c[0])}" y="${n1(c[1] + 3)}" text-anchor="middle">${esc(r.label)}</text>`;
    }
    return { P, k, W, H, at, doors, open: s, close: '</g>', hatch: `url(#${id}h)` };
  }

  // Which of a hallway's measured stretches to draw: narrowest first, leaving out the ones that lie over one already drawn
  // (the long way across a stretch), and anything left out of the count that is wide enough anyway.
  function stretches(room, limit) {
    const kept = [];
    for (const s of room.widths || []) {
      if (!s.counted && (s.why === 'nook' || s.w >= limit)) continue;
      const [p, q, , r] = s.rect; let n = 0;
      for (let i = 0; i < 100; i++) { const u = (i % 10 + 0.5) / 10, v = (Math.floor(i / 10) + 0.5) / 10, z = [p[0] + (q[0] - p[0]) * u + (r[0] - p[0]) * v, p[1] + (q[1] - p[1]) * u + (r[1] - p[1]) * v]; if (kept.some(k => inPoly(z, k.rect))) n++; }
      if (n < 40) kept.push(s);
    }
    return kept;
  }
  function hallway(st, room, limit) {
    const list = stretches(room, limit); if (!list.some(s => s.counted)) return null;
    const f = floorAround(st, room.pts, room.id), bad = s => Math.round(s.w) < limit, cls = s => !s.counted ? 'na' : bad(s) ? 'no' : 'ok';
    let b = f.open;
    b += list.map(s => `<polygon class="cf-zone ${cls(s)}" points="${f.at(s.rect)}"${s.counted ? '' : ` style="fill:${f.hatch}"`}/>`).join('');
    // a stretch measured the long way is coloured but not labelled, unless it is the narrowest there is
    const first = list.find(s => s.counted);
    b += f.doors + list.filter(s => s === first || !s.counted || bad(s) || s.w <= s.run).map(s => dim(f.P(s.line[0]), f.P(s.line[1]), mmTxt(Math.round(s.w)), cls(s))).join('') + f.close;
    const has = c => list.some(s => cls(s) === c), key = [];
    if (has('no')) key.push(['no', `Too narrow: under ${mmTxt(limit)}`]);
    if (has('ok')) key.push(['ok', `Wide enough: ${mmTxt(limit)} or more`]);
    if (list.some(s => s.why === 'dead-end')) key.push(['na', 'A niche with no door or stair in it. Nobody walks through it, so it does not count']);
    if (list.some(s => s.why === 'short')) key.push(['na', 'A pinch less than 900 mm long, such as a door recess or a column. It does not count']);
    return { svg: svg(f.W, f.H, `${room.label}: ${list.map(s => `${mmTxt(Math.round(s.w))} ${{ no: 'too narrow', ok: 'wide enough', na: 'not counted' }[cls(s)]}`).join(', ')}`, b), key };
  }

  // the size of a stair, ramp or landing across its outline, with the size the rule asks for dashed beside it
  function across(st, item, v, need, ok) {
    let best = null;
    item.pts.forEach((p, i) => { const q = item.pts[(i + 1) % item.pts.length], L = Math.hypot(q[0] - p[0], q[1] - p[1]), e = Math.abs(L - v); if (!best || e < best.e) best = { e, p, q, L }; });
    const area = Math.abs(item.pts.reduce((s, p, i) => { const q = item.pts[(i + 1) % item.pts.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2;
    if (!best || best.e > v * 0.05 || area < v * 500) return null; // the measured side can't be told from the outline
    const c = item.pts.reduce((s, p) => [s[0] + p[0] / item.pts.length, s[1] + p[1] / item.pts.length], [0, 0]), m = [(best.p[0] + best.q[0]) / 2, (best.p[1] + best.q[1]) / 2], go = [c[0] - m[0], c[1] - m[1]];
    const a = [best.p[0] + go[0], best.p[1] + go[1]], b = [best.q[0] + go[0], best.q[1] + go[1]], u = [(b[0] - a[0]) / best.L, (b[1] - a[1]) / best.L];
    const f = floorAround(st, item.pts, null), end = [a[0] + u[0] * need, a[1] + u[1] * need], g = Math.hypot(...go) || 1, w = [go[0] / g * 350, go[1] / g * 350];
    const line = (p, q) => `M${f.P(p).map(n1).join(' ')}L${f.P(q).map(n1).join(' ')}`;
    return svg(f.W, f.H, `${item.label}: ${mmTxt(v)}, needs ${mmTxt(need)}`, `${f.open}<polygon class="cf-zone ${ok ? 'ok' : 'no'}" points="${f.at(item.pts)}"/>${f.doors}${need > v ? `<path class="cf-need" d="${line([end[0] - w[0], end[1] - w[1]], [end[0] + w[0], end[1] + w[1]])}"/>` : ''}${dim(f.P(a), f.P(b), mmTxt(v), ok ? 'ok' : 'no')}${f.close}`);
  }
  function door(st, d, v, need, ok) {
    const u = d.dir, h = v / 2, a = [d.pt[0] - u[0] * h, d.pt[1] - u[1] * h], b = [d.pt[0] + u[0] * h, d.pt[1] + u[1] * h], R = 700;
    const f = floorAround(st, [[d.pt[0] - R, d.pt[1] - R], [d.pt[0] + R, d.pt[1] + R]], null);
    return svg(f.W, f.H, `Door: ${mmTxt(v)}, needs ${mmTxt(need)}`, `${f.open}${f.doors}${dim(f.P(a), f.P(b), mmTxt(v), ok ? 'ok' : 'no')}${f.close}`);
  }

  // ---------- in section ----------
  const c2 = ok => ok ? 'ok' : 'no';
  // a height above a surface: guards, handrails, ceilings, foundations
  function height(v, need, ok, base, top, max) {
    const H = 170, k = 130 / Math.max(v, need), y = z => H - 20 - z * k, W = 300;
    return svg(W, H, `${top}: ${mmTxt(v)} above the ${base}, ${max ? 'at most' : 'at least'} ${mmTxt(need)}`, `<path class="cf-ground" d="M20 ${y(0)}H${W - 20}"/><text class="cf-name" x="20" y="${y(0) + 13}">${esc(base)}</text>
      <path class="cf-thick ${c2(ok)}" d="M40 ${n1(y(v))}H150"/><text class="cf-name" x="40" y="${n1(y(v) + (v < need ? 12 : -5))}">${esc(top)}</text>${dim([110, y(0)], [110, y(v)], mmTxt(v), c2(ok))}
      <path class="cf-need" d="M190 ${n1(y(need))}H${W - 20}"/>${dim([205, y(0)], [205, y(need)], mmTxt(need), 'need')}`);
  }
  // three steps with their real proportions
  function steps(e, fact, v, need, ok) {
    const rise = e.facts.rise || 190, run = e.facts.run || 260, k = 210 / (3 * run), W = 300, H = 3 * rise * k + 60, x = i => 25 + i * run * k, y = i => H - 30 - i * rise * k;
    let d = `M${x(0)} ${n1(y(0))}`; for (let i = 0; i < 3; i++) d += `V${n1(y(i + 1))}H${n1(x(i + 1))}`;
    const D = fact === 'run' ? dim([x(1), y(2) - 8], [x(2), y(2) - 8], mmTxt(v), c2(ok)) : dim([x(2) + 10, y(2)], [x(2) + 10, y(3)], mmTxt(v), c2(ok)).replace(/x="[\d.]+"/, `x="${n1(x(2) - 60)}"`);
    return svg(W, H, `Steps with a ${fact} of ${mmTxt(v)}, needs ${mmTxt(need)}`, `<path class="cf-ground" d="${d}V${n1(y(0))}H${x(0)}"/>${D}`);
  }
  function slope(v, need, ok) {
    const W = 300, L = 240, H = Math.max(v, need) * L + 50, y = H - 25, one = s => `1 in ${Number((1 / s).toFixed(1))}`;
    return svg(W, H, `Slope ${one(v)}, needs ${one(need)}`, `<path class="cf-ground" d="M20 ${n1(y)}H${20 + L}"/><path class="cf-need" d="M20 ${n1(y)}L${20 + L} ${n1(y - need * L)}"/><path class="cf-thick ${c2(ok)}" d="M20 ${n1(y)}L${20 + L} ${n1(y - v * L)}"/><text class="cf-t ${c2(ok)}" x="20" y="${n1(y - 14)}">${one(v)}</text>`);
  }
  function squares(v, need, ok) {
    const k = 90 / Math.sqrt(Math.max(v, need)), a = Math.sqrt(v) * k, b = Math.sqrt(need) * k, t = z => `${Number(z.toFixed(2))} m²`;
    return svg(300, 135, `Opening ${t(v)}, needs ${t(need)}`, `<rect class="cf-zone ${c2(ok)}" x="30" y="${n1(105 - a)}" width="${n1(a)}" height="${n1(a)}"/><text class="cf-t ${c2(ok)}" x="30" y="122">${t(v)}</text><rect class="cf-need" x="170" y="${n1(105 - b)}" width="${n1(b)}" height="${n1(b)}"/><text class="cf-t need" x="170" y="122">${t(need)} needed</text>`);
  }
  // two bars to the same scale
  function bars(v, need, ok, max) {
    const k = 200 / Math.max(v, need);
    return svg(330, 78, `${mmTxt(v)}, ${max ? 'at most' : 'at least'} ${mmTxt(need)}`, `<rect class="cf-zone ${c2(ok)}" x="5" y="8" width="${n1(v * k)}" height="22"/><text class="cf-t ${c2(ok)}" x="${n1(v * k + 13)}" y="24">${mmTxt(v)}</text><rect class="cf-need" x="5" y="44" width="${n1(need * k)}" height="22"/><text class="cf-t need" x="${n1(need * k + 13)}" y="60">${max ? 'at most' : 'at least'} ${mmTxt(need)}</text>`);
  }

  const HEIGHTS = { guard_height: ['floor', 'top of the guard'], handrail_height: ['edge of the step', 'top of the handrail'], ceiling_height: ['floor', 'ceiling'], stair_headroom: ['edge of the step', 'ceiling'], foundation_above_ground: ['ground', 'top of the foundation'] };
  const ACROSS = ['stair_width', 'ramp_width', 'landing_size'];

  function draw(parsed, e, c, unit) {
    if (!e || !c || typeof c.actual !== 'number' || typeof c.required !== 'number' || (c.test !== 'min' && c.test !== 'max')) return null;
    const v = c.actual, need = c.required, ok = !!c.ok, max = c.test === 'max', plan = (parsed && parsed.plan) || [];
    const size = /_slope$/.test(c.fact) ? `1 in ${Number((1 / need).toFixed(1))}` : unit === 'm2' ? `${need} m²` : mmTxt(need), dash = ['need', `Dashed: ${max ? 'the most' : 'the least'} the rule allows, ${size}`], asks = [[null, `The rule asks for ${max ? 'at most' : 'at least'} ${size}`]], out = (s, key) => s && { svg: s, key: key || [dash] };
    if (c.fact === 'hallway_width') {
      for (const st of plan) { const r = st.rooms.find(x => x.id === e.id); if (r && r.widths) return hallway(st, r, need); }
    } else if (ACROSS.includes(c.fact)) {
      for (const st of plan) { const i = st.items.find(x => x.id === e.id), s = i && across(st, i, v, need, ok); if (s) return out(s); }
    } else if (c.fact === 'door_width') {
      for (const st of plan) { const d = (st.doors || []).find(x => x.id === e.id); if (d) return out(door(st, d, v, need, ok), asks); }
    }
    if (HEIGHTS[c.fact]) return out(height(v, need, ok, ...HEIGHTS[c.fact], max));
    if (c.fact === 'rise' || c.fact === 'run') return out(steps(e, c.fact, v, need, ok), asks);
    if (/_slope$/.test(c.fact)) return out(slope(v, need, ok));
    if (unit === 'm2') return out(squares(v, need, ok));
    return unit === 'mm' ? out(bars(v, need, ok, max)) : null;
  }
  return { draw, stretches };
});
