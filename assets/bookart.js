/* Clear Code drawings, one per rule where a drawing explains the rule (book.html).
   Drafting conventions: plan, section or elevation; cut material shaded; thin red dimension lines with oblique
   ticks; capital labels that name only what is drawn; no abbreviations. Each drawing is 260 x 150.
   BKArt.rule(rule) returns an <svg> string, or '' when the rule has no drawing.
   To add one: add an entry to D below with the rule id as the key, using a template (corr, door, ht, sep, stack...)
   or free primitives (R rect, P path, C circle, T label, V value, dV / dH dimension, ld leader). */
(function () {
  const esc = s => String(s).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
  const R = (x, y, w, h, c) => `<rect class="${c}" x="${x}" y="${y}" width="${w}" height="${h}"/>`;
  const P = (d, c) => `<path class="${c}" d="${d}"/>`;
  const C = (x, y, r, c) => `<circle class="${c}" cx="${x}" cy="${y}" r="${r}"/>`;
  const T = (x, y, s, a = 'middle', c = 'lb') => (Array.isArray(s) ? s : [s]).map((l, i) => `<text class="${c}" x="${x}" y="${y + i * 12}" text-anchor="${a}">${l}</text>`).join('');
  const V = (x, y, s, a = 'middle') => T(x, y, s, a, 'v');
  const TV = (x, y, s) => `<text class="lb" transform="rotate(-90 ${x} ${y})" x="${x}" y="${y}" text-anchor="middle">${s}</text>`;
  const tk = (x, y) => `M${x - 3.5} ${y + 3.5}L${x + 3.5} ${y - 3.5}`;
  const dimL = (x1, y1, x2, y2) => `<g class="dim"><line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/><path class="tk" d="${tk(x1, y1)}${tk(x2, y2)}"/></g>`;
  // vertical dimension, text beside it; horizontal dimension, text above (dH) or below (dHb)
  const dV = (x, y1, y2, lb, v, side = 'start') => { const tx = side === 'end' ? x - 7 : x + 7, m = (y1 + y2) / 2;
    return dimL(x, y1, x, y2) + (lb ? T(tx, v ? m - 2 : m + 4, lb, side) : '') + (v ? V(tx, lb ? m + 11 : m + 4, v, side) : ''); };
  const dH = (x1, x2, y, lb, v) => dimL(x1, y, x2, y) + (lb ? T((x1 + x2) / 2, v ? y - 18 : y - 6, lb) : '') + (v ? V((x1 + x2) / 2, y - 6, v) : '');
  const dHb = (x1, x2, y, lb, v) => dimL(x1, y, x2, y) + (lb ? T((x1 + x2) / 2, y + 13, lb) : '') + (v ? V((x1 + x2) / 2, lb ? y + 25 : y + 13, v) : '');
  const ld = (x1, y1, x2, y2, t, a = 'start') => P(`M${x1} ${y1}L${x2} ${y2}`, 'leader') + C(x1, y1, 1.8, 'dot') + (t ? (a === 'middle' ? T(x2, y2 + (y2 < y1 ? -4 : 11), t) : T(x2 + (a === 'start' ? 4 : -4), y2 + 3, t, a)) : '');
  const ext = d => P(d, 'ext');
  const arrow = (d, hx, hy, dir) => P(d, 'flow') + P({r: `M${hx - 6} ${hy - 4}L${hx} ${hy}L${hx - 6} ${hy + 4}`, l: `M${hx + 6} ${hy - 4}L${hx} ${hy}L${hx + 6} ${hy + 4}`, u: `M${hx - 4} ${hy + 6}L${hx} ${hy}L${hx + 4} ${hy + 6}`, d: `M${hx - 4} ${hy - 6}L${hx} ${hy}L${hx + 4} ${hy - 6}`}[dir], 'flow');

  // ---------- templates
  // corridor or passage in plan: two cut walls and the clear width between them
  const corr = (v, name = 'CORRIDOR', lb = 'AT LEAST') => R(24, 26, 150, 8, 'poche') + R(24, 116, 150, 8, 'poche') + T(84, Array.isArray(name) ? 73 : 79, name) + dV(150, 34, 116, lb, v);
  // stair in plan: walls, risers, direction arrow, clear width
  const stw = (v, name = 'STAIR', lb = 'AT LEAST') => R(24, 26, 150, 8, 'poche') + R(24, 116, 150, 8, 'poche') + P([56, 72, 88, 104, 120, 136].map(x => `M${x} 34V116`).join(''), 'flr') + arrow('M30 100H146', 146, 100, 'r') + T(30, 92, 'UP', 'start') + T(99, 20, name) + dV(160, 34, 116, lb, v);
  // door in plan: cut wall, leaf, swing, clear opening
  const door = (v, name = 'EXIT DOOR', lb = 'CLEAR OPENING AT LEAST') => R(20, 56, 70, 8, 'poche') + R(150, 56, 90, 8, 'poche') + P('M90 64V124', 'leaf') + P('M90 124A60 60 0 0 0 150 64', 'door') + ext('M90 52V40M150 52V40') + dH(90, 150, 44, lb, v) + T(198, Array.isArray(name) ? 94 : 100, name);
  // room in section: floor, ceiling, clear height
  const ht = (v, name, lb = 'AT LEAST') => R(24, 20, 170, 8, 'poche') + R(24, 122, 170, 8, 'poche') + T(86, Array.isArray(name) ? 72 : 78, name) + dV(160, 28, 122, lb, v);
  // step in section with rise and run
  const step = o => P('M20 130H60V100H110V70H160V40H210V52H172L30 142H20Z', 'solid') +
    (o.rise ? ext('M92 70H108') + dV(98, 70, 100, o.riseL || 'RISE', o.rise, 'end') : '') +
    (o.run ? ext('M160 36V26M210 36V26') + dH(160, 210, 30, o.runL || 'RUN', o.run) : '') + (o.note ? T(226, 96, o.note) : '');
  // guard in elevation at the edge of a floor
  const guard = (v, name = 'GUARD', lb = 'AT LEAST', drop) => R(16, 104, 130, 9, 'poche') + P('M146 113V140H250', 'grade') + P('M26 104V44M140 104V44', 'post') + P('M26 44H140', 'rail') +
    P([39, 52, 65, 78, 91, 104, 117, 129].map(x => `M${x} 104V44`).join(''), 'bal') + T(83, 34, name) +
    (v ? ext('M146 44H178M150 104H178') + dV(172, 44, 104, lb, v) : '') + (drop ? T(200, 132, drop, 'middle', 'v') : '');
  // fire separation in plan between two spaces
  const sep = (rate, a, b, lbl = 'FIRE SEPARATION') => R(20, 14, 220, 92, 'wall') + P('M130 14V106', 'firewall') + T(75, Array.isArray(a) ? 58 : 64, a) + T(185, Array.isArray(b) ? 58 : 64, b) + P('M130 106V116', 'leader') + T(130, 128, lbl) + V(130, 141, rate);
  // fire-rated floor in section
  const sepF = (rate, above, below, lbl = 'FIRE-RATED FLOOR') => R(40, 10, 180, 100, 'wall') + P('M40 60H220', 'firewall') + T(100, 39, above) + T(100, 89, below) + P('M190 60V118', 'leader') + C(190, 60, 1.8, 'dot') + T(190, 130, lbl) + V(190, 143, rate);
  // clearance between something hot and something that burns (side by side, or one above the other)
  const clr = (v, hot, wood = 'WOOD', lb = 'AT LEAST') => R(24, 40, 70, 70, 'equip') + T(59, Array.isArray(hot) ? 72 : 78, hot) + R(190, 14, 22, 96, 'wood') + T(201, 126, wood) + dH(94, 190, 75, lb, v);
  const clrV = (v, below, above, lb = 'AT LEAST') => R(40, 112, 110, 16, 'equip') + T(158, 124, below, 'start') + R(40, 14, 110, 18, 'wood') + T(158, 27, above, 'start') + dV(95, 32, 112, lb, v);
  // wall and property line in plan
  const lot = (v, lb, name = 'HOUSE') => R(24, 36, 76, 80, 'poche') + T(62, 80, name) + P('M216 12V140', 'lot') + TV(232, 76, 'PROPERTY LINE') + dH(100, 216, 84, lb, v);
  // two things in plan with a distance between them
  const apart = (v, a, b, lb = 'AT LEAST') => R(24, 40, 46, 52, 'poche') + T(47, 108, a) + R(190, 40, 46, 52, 'poche') + T(213, 108, b) + dH(70, 190, 70, lb, v);
  // layers of an assembly, cut through; each row {n: label, c: class, h: height}
  const stack = (rows, top, bottom) => { let y = top ? 24 : 12, out = top ? T(62, 15, top) : '', ly = 0;
    for (const r of rows) { const m = y + r.h / 2, yy = Math.max(m + 3, ly + 13); ly = yy;
      out += (r.c === 'mem' ? P(`M24 ${m}H100`, 'mem') : R(24, y, 76, r.h, r.c)) + P(`M92 ${m}L112 ${yy - 3}`, 'leader') + C(92, m, 1.8, 'dot') + T(116, yy, r.n, 'start'); y += r.h; }
    return out + (bottom ? T(62, y + 13, bottom) : ''); };
  // footing in section under a wall
  const foot = o => P('M10 50H70M100 50H240', 'grade') + R(70, 8, 30, 76, 'poche') + R(48, 84, 74, 22, 'poche') + (o.w ? ext('M48 108V118M122 108V118') + dHb(48, 122, 114, o.wl || 'FOOTING WIDTH', o.w) : '') + (o.t ? ext('M124 84H142M124 106H142') + dV(138, 84, 106, o.tl || 'THICKNESS', o.t) : '') + T(60, 30, 'WALL', 'end') + T(200, 44, 'GROUND');
  // house in section with one fan
  const fan = (v, name, lb = 'AT LEAST') => P('M20 128V62L95 26L170 62V128Z', 'wall') + R(163, 84, 14, 14, 'equip') + arrow('M177 91H214', 214, 91, 'r') + T(92, Array.isArray(name) ? 86 : 92, name) + T(182, 112, lb, 'start') + V(182, 124, v, 'start');
  // opening in elevation with optional width, height, sill height and text inside
  const win = o => P('M20 140H240', 'grade') + R(70, 40, 70, 56, 'opening') + (o.a ? T(105, 72 - (o.a.length - 1) * 6, o.a) : '') +
    (o.w ? ext('M70 36V26M140 36V26') + dH(70, 140, 30, o.wl || '', o.w) : '') + (o.h ? ext('M144 40H158M144 96H158') + dV(154, 40, 96, o.hl || 'AT LEAST', o.h) : '') +
    (o.sill ? ext('M66 96H46') + dV(52, 96, 140, o.sl || 'SILL AT MOST', o.sill, o.h ? 'end' : 'start') : '') + (o.name ? T(200, Array.isArray(o.name) ? 112 : 132, o.name) : '');
  // light fitting in plan between two walls
  const light = (v, name) => R(24, 26, 212, 8, 'poche') + R(24, 116, 212, 8, 'poche') + C(130, 75, 9, 'lamp') + P('M124 69L136 81M136 69L124 81', 'leader') + T(130, 54, name) + V(130, 102, v);
  // walking path to an exit in plan
  const path = (v, lb) => R(24, 18, 180, 100, 'wall') + R(204, 56, 14, 24, 'exit') + T(240, 72, 'EXIT') + C(50, 96, 2.5, 'dot') + P('M50 96H150V68H196', 'arrow') + P('M190 63L198 68L190 73', 'arrowhead') + T(100, 88, lb) + V(100, 112, v);
  // share of an area, in plan or elevation
  const pct = (p, txt, name) => R(40, 16, 180, 90, 'wall') + R(40, 16, 180 * p, 90, 'tint') + T(p < .35 ? 40 + 180 * p + 90 * (1 - p) : 40 + 90 * p, 58, txt) + T(130, 124, name);
  // a ball that must not pass between bars
  const ball = (v, lb) => P('M40 22H220M40 118H220', 'rail') + P('M55 22V118M105 22V118M155 22V118M205 22V118', 'post') + C(130, 70, 29, 'ballc') + V(130, 74, v) + T(130, 136, lb);
  // fire separation in plan with something passing through it
  const thru = (what, lbl) => P('M130 10V112', 'firewall') + R(40, 52, 180, 16, 'pipe') + R(121, 47, 18, 26, 'collar') + T(70, 44, what) + ld(134, 73, 150, 128, lbl) ;
  // repeated fasteners or joints along a member
  const spacing = (v, item, base, lb = 'AT MOST') => R(20, 84, 220, 16, 'wood') + C(60, 92, 4, 'dot') + C(200, 92, 4, 'dot') + ext('M60 78V56M200 78V56') + dH(60, 200, 60, lb, v) + ld(60, 92, 44, 124, item) + T(196, 124, base);
  // a member resting on a support
  const bear = (v, member, support, lb = 'BEARING AT LEAST') => R(24, 50, 130, 26, 'wood') + T(86, 66, member) + R(110, 76, 44, 64, 'poche') + T(162, 112, support, 'start') + ext('M110 46V26M154 46V26') + dH(110, 154, 30, '', '') + T(162, 24, lb, 'start') + V(162, 36, v, 'start');
  // a wall rising out of the ground
  const upg = (v, name, lb = 'AT LEAST') => R(20, 100, 100, 44, 'soil') + P('M20 100H120', 'grade') + R(120, 20, 26, 124, 'poche') + ext('M148 60H186M148 100H186') + P('M120 60H146', 'flr') + dV(180, 60, 100, lb, v) + T(66, 92, 'GROUND') + ld(133, 40, 160, 30, name);
  // something that must stay clear of the ground: foundation below, the named material above
  const clearUp = (v, name, lb = 'AT LEAST') => R(20, 100, 100, 44, 'soil') + P('M20 100H120', 'grade') + R(120, 60, 26, 84, 'poche') + R(120, 14, 26, 46, 'wood') + ext('M148 60H186M148 100H186') + dV(180, 60, 100, lb, v) + T(66, 92, 'GROUND') + ld(133, 36, 160, 26, name) + T(196, 130, 'FOUNDATION');
  // stair in section with a line through the nosings; returns the drawing and leaves room on the left for a dimension
  const flight = P('M90 138H130V112H170V86H210V60H250V72H222L120 146H90Z', 'solid') + P('M100 131.5L236 43', 'nline');
  const house = P('M60 128V62L130 26L200 62V128Z', 'wall');

  // ---------- drawings by rule id
  // ceiling with a smoke alarm; lines sit below
  const alarm = (lines, v) => R(24, 20, 212, 8, 'poche') + R(118, 28, 24, 8, 'equip') + P('M106 44Q130 58 154 44M98 52Q130 72 162 52', 'flow') + T(130, 92, lines) + (v ? V(130, 92 + (Array.isArray(lines) ? lines.length : 1) * 12 + 2, v) : '');
  // door seen from the front, notes on the right
  const doorE = (lines, v, name = 'DOOR') => P('M20 134H240', 'grade') + R(40, 24, 62, 110, 'opening') + C(92, 82, 3, 'dot') + T(71, 146, name) + T(176, 62, lines) + (v ? V(176, 62 + (Array.isArray(lines) ? lines.length : 1) * 12 + 2, v) : '');
  // a room in plan with doors marked on its walls: ds = [[x, y, 'h'|'v'], ...]
  const room = (ds, name, lines) => R(40, 16, 150, 84, 'wall') + ds.map(d => d[2] === 'h' ? R(d[0], d[1] - 3, 22, 6, 'exit') : R(d[0] - 3, d[1], 6, 22, 'exit')).join('') + T(115, 62, name) + T(130, 122, lines);
  // wall with a framed pane in it (front view)
  const pane = (lines, v) => R(20, 14, 130, 112, 'wall') + R(50, 40, 70, 60, 'opening') + P('M50 55H120M50 70H120M50 85H120M67 40V100M85 40V100M103 40V100', 'flr') + T(200, 58, lines) + (v ? V(200, 58 + (Array.isArray(lines) ? lines.length : 1) * 12 + 2, v) : '');
  // two-level section: something above, something below, a note
  const over = (above, below, lines, cls = 'firewall') => R(40, 10, 130, 100, 'wall') + P('M40 60H170', cls) + T(105, 39, above) + T(105, 89, below) + T(214, 54, lines);
  // hidden cavity with a block across it
  const cavity = (lines, v) => R(60, 10, 8, 130, 'poche') + R(96, 10, 8, 130, 'poche') + R(68, 68, 28, 10, 'wood') + arrow('M82 132V86', 82, 86, 'u') + ld(92, 73, 130, 50, '') + T(134, 48, lines, 'start') + (v ? V(134, 48 + (Array.isArray(lines) ? lines.length : 1) * 12 + 2, v, 'start') : '');

  // text block helper: lines then an optional red value line
  const N = (x, y, lines, v, a = 'middle') => T(x, y, lines, a) + (v ? V(x, y + (Array.isArray(lines) ? lines.length : 1) * 12 + 2, v, a) : '');
  // water heater tank
  const tank = (lines, v, name = 'WATER HEATER') => P('M20 136H240', 'grade') + P('M50 36Q72 22 94 36V128H50Z', 'equip') + P('M62 30V12M82 30V12', 'pipeline') + T(72, 148, name) + N(176, 60, lines, v);
  // pipe run with notes above and below
  const pipeH = (above, below, v, cls = 'pipe') => R(30, 62, 200, 14, cls) + N(130, 40, above) + N(130, 100, below, v);
  // duct with air moving through it
  const ductH = (above, below, v) => R(30, 54, 200, 28, 'pipe') + arrow('M50 68H206', 206, 68, 'r') + N(130, 34, above) + N(130, 106, below, v);
  // house section with a note inside and beside
  const hs = (inside, lines, v) => P('M20 128V62L80 30L140 62V128Z', 'wall') + P('M10 128H250', 'grade') + T(80, Array.isArray(inside) ? 86 : 92, inside) + N(200, 60, lines, v);
  // equipment box with notes
  const eq = (name, lines, v) => P('M20 136H240', 'grade') + R(40, 56, 60, 80, 'equip') + T(70, Array.isArray(name) ? 94 : 100, name) + N(180, 66, lines, v);
  // ceiling light with notes
  const lampC = (lines, v) => R(24, 20, 212, 8, 'poche') + C(130, 40, 9, 'lamp') + P('M130 28V31', 'leader') + N(130, 80, lines, v);
  // two bars compared: reference and proposed
  const bars = (a, b, lines, v) => P('M30 120H130', 'grade') + R(44, 40, 30, 80, 'poche') + R(88, 40 + 80 * (1 - b), 30, 80 * b, 'tint') + T(59, 134, 'REFERENCE') + T(112, 146, 'PROPOSED') + N(196, 56, lines, v);
  // insulated assembly strip: outside, insulation, inside
  const ins = (lines, v, name = 'WALL') => R(40, 14, 10, 122, 'poche') + R(50, 14, 36, 122, 'insul') + R(86, 14, 6, 122, 'wood') + T(22, 80, 'OUT') + T(110, 80, 'IN') + T(66, 148, name) + N(190, 60, lines, v);

  // foundation in the ground: footing, wall, soil on the outside
  const fnd = (lines, v, extra = '') => R(10, 50, 70, 94, 'soil') + P('M10 50H80', 'grade') + R(80, 14, 22, 106, 'poche') + R(64, 120, 54, 18, 'poche') + extra + N(190, 56, lines, v);
  // dug pit
  const pit = (lines, v, extra = '') => P('M10 40H60L74 110H186L200 40H250', 'grade') + extra + N(130, 132, lines, v);
  // brick wall seen from the front
  const brick = (lines, v, extra = '') => R(20, 20, 110, 110, 'wall') + P([42, 64, 86, 108].map(y => `M20 ${y}H130`).join('') + [42, 86].map(y => `M57 ${y - 22}V${y}M94 ${y - 22}V${y}`).join('') + [64, 108].map(y => `M38 ${y - 22}V${y}M75 ${y - 22}V${y}M112 ${y - 22}V${y}`).join('') + 'M38 108V130M75 108V130M112 108V130', 'flr') + extra + N(194, 60, lines, v);
  // sloped roof
  const roofS = (lines, v, extra = '') => P('M14 120L84 50L154 120', 'wall') + P('M6 128L84 40L162 128', 'flr') + extra + N(204, 60, lines, v);
  // sheet or board across studs (plan)
  const sheet = (name, lines, v, sp) => [40, 110, 180].map(x => R(x, 70, 14, 34, 'wood')).join('') + R(30, 60, 174, 10, 'tint') + T(117, 52, name) + (sp ? ext('M47 108V122M117 108V122') + dHb(47, 117, 118, 'SUPPORTS UP TO', sp) : '') + (lines.length ? N(130, 18, lines, v) : '');
  // thermometer with a note
  const thermo = (lines, v) => R(56, 20, 12, 84, 'opening') + C(62, 114, 13, 'lamp') + R(59, 60, 6, 46, 'collar') + P('M72 40H82M72 60H82M72 80H82', 'leader') + N(170, 56, lines, v);
  // chimney on a roof
  const chim = (lines, v, extra = '') => P('M10 110L110 60', 'wall') + R(50, 20, 34, 76, 'poche') + R(60, 20, 14, 76, 'opening') + extra + N(184, 50, lines, v);
  // floor seen in section: joists under a deck
  const flo = (lines, v, top = 'tint') => R(20, 60, 180, 8, top) + [30, 86, 142].map(x => R(x, 68, 12, 46, 'wood')).join('') + N(110, 30, lines, v);

  const D = {
    // 1 site
    'spatial-face': () => lot('', 'LIMITING DISTANCE'),
    'spatial-openings': () => lot('UNDER 1.2 m', 'NO OPENINGS', 'BUILDING'),
    'house-windows': () => lot('UNDER 1.2 m', 'NO WINDOWS'),
    'house-close-walls': () => lot('UNDER 1.2 m', '45 MINUTE WALL'),
    // 2 building
    'part9-scope': () => P('M20 134H240', 'grade') + R(90, 44, 80, 90, 'poche') + P('M90 74H170M90 104H170', 'flr') + ext('M174 44H200M174 134H200') + dV(194, 44, 134, 'AT MOST', '3 STOREYS') + ext('M90 40V26M170 40V26') + dH(90, 170, 30, '', '') + T(130, 14, 'FOOTPRINT AT MOST 600 m²'),
    // 3 people
    'occupant-load-homes': () => R(40, 24, 180, 92, 'wall') + P('M130 24V116', 'wall') + T(85, 46, 'BEDROOM') + T(175, 46, 'BEDROOM') + [70, 100, 160, 190].map(x => C(x, 82, 8, 'person')).join('') + T(130, 136, '2 PEOPLE COUNTED FOR EACH BEDROOM'),
    // 4 exits
    'exits-two': () => path('30 TO 45 m', 'AT MOST'),
    'exit-width': () => corr('900 mm', 'EXIT'),
    'corridor-width': () => corr('1 100 mm', ['PUBLIC', 'CORRIDOR']),
    'door-width': () => door('800 mm'),
    'dead-end-corridor': () => P('M20 40H190V110H20', 'wall') + P('M20 20V40M20 110V130', 'wall') + T(105, 66, 'DEAD END') + dH(20, 190, 96, 'AT MOST', '6 m') + arrow('M226 75H200', 200, 75, 'l') + T(228, 60, 'NO WAY') + T(228, 100, 'OUT'),
    'exit-headroom': () => ht('2.1 m', ['EXIT OR', 'CORRIDOR']),
    'exits-apart': () => R(60, 30, 140, 90, 'wall') + R(46, 60, 14, 24, 'exit') + R(200, 60, 14, 24, 'exit') + T(28, 76, 'EXIT') + T(234, 76, 'EXIT') + P('M76 72H184', 'arrow') + P('M82 67L74 72L82 77M178 67L186 72L178 77', 'arrowhead') + T(130, 64, 'FAR APART') + T(130, 138, 'ONE FIRE CANNOT BLOCK BOTH'),
    'egress-posts-gates': () => apart('750 mm', 'POST', 'POST'),
    'door-height': () => P('M20 134H240', 'grade') + R(95, 30, 54, 104, 'wall') + C(141, 86, 2.2, 'dot') + ext('M152 30H178') + dV(172, 30, 134, 'CLEAR HEIGHT', '2 030 mm') + T(60, 86, 'EXIT DOOR'),
    'door-near-stair': () => apart('300 mm', ['SWINGING', 'DOOR'], ['NEAREST', 'RISER']),
    'door-swing-direction': () => R(20, 80, 70, 8, 'poche') + R(150, 80, 90, 8, 'poche') + P('M90 80V20', 'leaf') + P('M90 20A60 60 0 0 1 150 80', 'door') + arrow('M120 140V104', 120, 104, 'u') + T(170, 126, 'WAY OUT') + T(200, 50, 'OUTSIDE') + T(52, 116, 'INSIDE'),
    // fire separations and smoke alarms
    'floor-fire-rating': () => sepF('45 MINUTES', 'STOREY ABOVE', 'STOREY BELOW'),
    'separate-homes-from-other-uses': () => sep('1 HOUR', 'HOME', 'OTHER USE'),
    'separate-suites': () => sep('45 MINUTES', 'SUITE', 'SUITE'),
    'separate-residential-suites': () => sep('45 MINUTES', 'APARTMENT', ['NEXT ROOM', 'OR SUITE']),
    'separate-secondary-suite': () => sep('BOTH SIDES OF THE WALL', 'HOME', ['SECONDARY', 'SUITE'], '12.7 mm DRYWALL, SMOKE-TIGHT'),
    'garage-door': () => R(20, 14, 220, 92, 'wall') + P('M130 14V50M130 84V106', 'wall') + P('M130 50H164', 'leaf') + P('M164 50A34 34 0 0 1 130 84', 'door') + T(72, 64, 'GARAGE') + T(196, 64, 'HOME') + ld(134, 66, 100, 122, 'TIGHT, WEATHER-STRIPPED,', 'start') + T(104, 137, 'SELF-CLOSING DOOR', 'start'),
    'smoke-alarms-placement': () => P('M70 122V40L130 12L190 40V122Z', 'wall') + P('M70 66H190M70 94H190', 'flr') + [48, 76, 104].map(y => C(130, y, 5, 'alarm')).join('') + T(196, 56, 'STOREY', 'start') + T(196, 84, 'STOREY', 'start') + T(196, 112, 'BASEMENT', 'start') + T(130, 140, 'A SMOKE ALARM ON EVERY STOREY'),
    'smoke-alarms-bedrooms': () => R(30, 20, 200, 100, 'wall') + P('M130 20V80M30 80H230', 'wall') + T(80, 44, 'BEDROOM') + T(180, 44, 'BEDROOM') + T(130, 104, 'HALLWAY') + C(80, 60, 5, 'alarm') + C(180, 60, 5, 'alarm') + T(130, 138, 'A SMOKE ALARM IN EVERY BEDROOM'),
    'smoke-alarms-hallway': () => R(30, 20, 200, 100, 'wall') + P('M130 20V80M30 80H230', 'wall') + T(80, 54, 'BEDROOM') + T(180, 54, 'BEDROOM') + T(84, 104, 'HALLWAY') + C(130, 100, 5, 'alarm') + T(130, 138, 'A SMOKE ALARM IN THE HALLWAY'),
    'smoke-alarms-install': () => R(24, 26, 212, 8, 'poche') + C(130, 40, 6, 'alarm') + R(24, 122, 212, 8, 'poche') + T(50, 20, 'CEILING') + T(130, 68, 'SMOKE ALARM ON OR NEAR THE CEILING') + T(130, 112, 'ROOM'),
    'crawl-space-basement': () => ht('1.8 m', 'CRAWL SPACE', 'TALLER THAN'),
    'camps-sleeping-rooms': () => sep('30 MINUTES', ['SLEEPING', 'ROOM'], ['SLEEPING', 'ROOM']),
    'camps-spacing': () => apart('10 m', ['CAMP', 'BUILDING'], ['CAMP', 'BUILDING']),
    'camps-floors': () => sepF('30 MINUTES', 'SECOND STOREY', 'FIRST STOREY'),
    // protecting exits
    'exit-enclosure': () => sep('RATED LIKE THE FLOOR ABOVE', ['EXIT', 'STAIR'], ['FLOOR IT', 'SERVES']),
    'exit-glass': () => P('M20 134H240', 'grade') + R(70, 24, 60, 110, 'wall') + R(80, 36, 40, 50, 'opening') + R(136, 24, 26, 110, 'opening') + ld(100, 60, 176, 50, 'WIRED GLASS') + T(180, 65, 'AT MOST', 'start') + V(180, 77, '0.8 m² IN ALL', 'start') + T(42, 80, 'DOOR'),
    'exit-door-openings': () => apart('3 m', ['EXIT', 'DOOR'], ['WINDOW OF', 'NEXT SUITE'], 'WITHIN'),
    // keeping exits clear
    'corridor-projections': () => R(30, 10, 10, 130, 'poche') + P('M40 140H230', 'grade') + R(40, 55, 30, 22, 'equip') + ext('M70 51V36M44 30H166M74 100H166') + dH(40, 70, 40, '', '') + V(78, 43, 'AT MOST 100 mm', 'start') + dV(160, 30, 100, 'FROM 680 TO', '1 980 mm UP') + T(80, 132, 'FLOOR'),
    'corridor-use': () => corr('STAYS CLEAR', 'CORRIDOR', 'REQUIRED WIDTH'),
    // exit signs and lighting
    'exit-signs': () => P('M20 134H240', 'grade') + R(100, 44, 50, 90, 'wall') + R(104, 22, 42, 16, 'exit') + ld(146, 30, 168, 30, 'EXIT SIGN,') + T(172, 45, 'ALWAYS LIT', 'start') + T(64, 96, 'EXIT DOOR'),
    'floor-numbers': () => P('M20 134H240', 'grade') + R(40, 24, 54, 110, 'wall') + C(86, 84, 2.2, 'dot') + R(104, 44, 18, 18, 'opening') + T(113, 57, '2') + ext('M126 53H176') + dV(170, 53, 134, 'ABOVE FLOOR', '1 500 mm') + ld(113, 44, 130, 22, 'NUMBER, 60 mm HIGH') + T(67, 14, 'DOOR'),
    'exit-lighting': () => light('AVERAGE AT LEAST 50 LUX', 'EXIT OR PUBLIC CORRIDOR'),
    'emergency-lighting': () => light('10 LUX FOR 30 MINUTES', 'EMERGENCY LIGHT'),
    // fire basics
    'steep-roof-is-wall': () => P('M30 130H230', 'grade') + P('M70 130L120 44', 'wall') + P('M110 130A40 40 0 0 0 90 95.5', 'leader') + V(128, 112, '60° OR MORE', 'start') + ld(104, 72, 140, 50, 'ROOF THIS STEEP') + T(144, 65, 'COUNTS AS A WALL', 'start'),
    'mezzanine-not-storey': () => pct(.4, ['MEZZANINE', 'AT MOST 40%'], 'ROOM BELOW, LEFT OPEN ABOVE (PLAN)'),
    'small-uses-ignored': () => pct(.1, ['SIDE USE', '10% OR LESS', 'IS IGNORED'], 'FLOOR AREA OF ONE STOREY (PLAN)'),
    'stacked-uses': () => sepF('AS IF ALL ONE USE', 'ONE USE', 'ANOTHER USE', 'EACH PART RATED'),
    'protect-steel': () => R(100, 30, 60, 60, 'gyp') + P('M112 44H148M112 76H148M130 44V76', 'beam') + ld(130, 60, 176, 40, 'STEEL COLUMN') + ld(104, 84, 80, 118, 'PROTECTIVE COVER', 'middle'),
    // building fire separations
    'public-corridor-separation': () => sep('45 MINUTES', ['PUBLIC', 'CORRIDOR'], 'SUITE'),
    'party-wall-homes': () => sep('1 HOUR', 'HOME', 'HOME', 'WALL BETWEEN ROW HOUSES'),
    'party-wall-firewall': () => sep('FIREWALL', ['BUILDING', 'ON ONE LOT'], ['BUILDING ON', 'THE NEXT LOT'], 'WALL ON THE PROPERTY LINE'),
    'penetrations': () => thru('PIPE OR CABLE', 'TESTED FIRESTOP'),
    'skylights-near-walls': () => apart('5 m', ['WALL WITH', 'WINDOWS'], 'SKYLIGHT'),
    'inside-corners': () => P('M40 20V110H230', 'firewall') + P('M40 40V66', 'win') + P('M96 110H140', 'win') + dimL(48, 66, 96, 102) + T(52, 50, 'WINDOW', 'start') + T(150, 100, 'WINDOW', 'start') + V(86, 78, 'AT LEAST 1.2 m APART', 'start') + T(135, 130, 'INSIDE CORNER, TWO SUITES (PLAN)'),
    // garages, service and storage rooms
    'garage-separation': () => sep('1.5 HOURS', ['PARKING', 'GARAGE'], 'OTHER USE'),
    'repair-garage-separation': () => sep('2 HOURS', ['REPAIR', 'GARAGE'], 'OTHER USE'),
    'service-room-separation': () => sep('1 HOUR', ['SERVICE', 'ROOM'], ['REST OF THE', 'BUILDING']),
    'furnace-room': () => R(20, 14, 220, 92, 'wall') + P('M130 14V106', 'firewall') + R(50, 44, 34, 34, 'equip') + T(67, 94, 'FURNACE') + T(185, 58, ['REST OF THE', 'BUILDING']) + P('M130 106V116', 'leader') + T(130, 128, 'SERVICE ROOM WALL') + V(130, 141, '1 HOUR'),
    'incinerator': () => sep('2 HOURS', ['INCINERATOR', 'ROOM'], ['REST OF THE', 'BUILDING']),
    'garbage-room': () => sep('1 HOUR', ['GARBAGE', 'ROOM'], ['REST OF THE', 'BUILDING']),
    // fire doors
    'closure-ratings': () => R(20, 14, 220, 92, 'wall') + P('M130 14V44M130 78V106', 'firewall') + P('M130 44H164', 'leaf') + P('M164 44A34 34 0 0 1 130 78', 'door') + ld(150, 44, 176, 34, 'FIRE DOOR') + V(180, 49, '45 MINUTES', 'start') + P('M130 106V116', 'leader') + T(130, 128, 'WALL') + V(130, 141, '1 HOUR'),
    'opening-size': () => win({w: '3.7 m', wl: 'AT MOST', a: ['AT MOST', '11 m²'], name: ['OPENING IN A', 'FIRE SEPARATION']}),
    'fire-dampers': () => thru('DUCT', 'FIRE DAMPER'),
    'fire-door-closer': () => R(20, 56, 70, 8, 'poche') + R(150, 56, 90, 8, 'poche') + P('M90 64L132 106', 'leaf') + P('M90 124A60 60 0 0 0 150 64', 'door') + arrow('M128 118A60 60 0 0 0 146 86', 146, 86, 'u') + T(196, 100, ['FIRE DOOR', 'SHUTS ITSELF']),
    // fire blocks
    'fire-blocks-walls': () => R(104, 8, 6, 134, 'gyp') + R(150, 8, 6, 134, 'gyp') + R(110, 44, 40, 7, 'wood') + R(110, 100, 40, 7, 'wood') + P('M20 47H104M20 103H104', 'flr') + T(60, 40, 'FLOOR') + T(60, 96, 'FLOOR') + ld(130, 47, 172, 30, 'FIRE BLOCK') + T(176, 45, 'AT EACH FLOOR', 'start') + ld(130, 76, 98, 70, 'WALL CAVITY', 'end') + ext('M158 51H190M158 100H190') + dV(184, 51, 100, 'AT MOST', '3 m'),
    // finishes
    'flame-spread-exits': () => pct(.9, ['90% OF THE SURFACE', 'RATED 25 OR LESS'], 'EXIT WALL OR CEILING'),
    'flame-spread-exit-walls': () => pct(.9, ['90% OF THE SURFACE', 'RATED 25 OR LESS'], 'EXIT WALL (75% IN A LOBBY)'),
    'flame-spread-corridor-walls': () => pct(.9, ['90% OF THE WALL', 'RATED 75 OR LESS'], 'PUBLIC CORRIDOR WALL'),
    'foam-plastic': () => stack([{n: 'DRYWALL, 12.7 mm', c: 'gyp', h: 12}, {n: 'FOAM INSULATION', c: 'insul', h: 60}], 'ROOM SIDE'),
    'plastic-skylights-corridors': () => apart('1.2 m', ['SKYLIGHT', 'UP TO 1 m²'], 'SKYLIGHT'),
    // alarms and firefighter access
    'firefighter-windows': () => win({w: '550 mm', wl: 'AT LEAST', h: '1 100 mm', sill: '900 mm', name: 'FLOOR'}),
    'basement-access': () => win({w: '550 mm', wl: 'AT LEAST', h: '1 100 mm', sill: '900 mm', name: 'FLOOR'}),
    // 5 rooms
    'measure-rooms': () => R(30, 20, 8, 110, 'poche') + R(222, 20, 8, 110, 'poche') + R(38, 20, 5, 110, 'gyp') + R(217, 20, 5, 110, 'gyp') + dH(43, 217, 80, 'FINISHED WALL TO', 'FINISHED WALL') + ld(40, 110, 70, 122, 'WALL FINISH'),
    'combination-room': () => R(20, 20, 220, 90, 'wall') + P('M130 20V44M130 92V110', 'wall') + T(75, 68, 'ROOM') + T(190, 68, ['SMALLER', 'AREA']) + ext('M134 44H150M134 92H150') + dV(146, 44, 92, '', '') + T(130, 126, 'OPENING AT LEAST 3 m²') + T(130, 139, 'OR 40% OF THE SHARED WALL'),
    'ceiling-heights-homes': () => ht('2.1 m', ['LIVING', 'ROOM']),
    'ceiling-heights-suites': () => ht('1.95 m', ['SECONDARY', 'SUITE']),
    'mezzanine-height': () => R(24, 10, 190, 7, 'poche') + R(24, 132, 190, 7, 'poche') + R(24, 70, 110, 6, 'poche') + T(70, 64, 'MEZZANINE') + dV(100, 17, 70, 'AT LEAST', '2.1 m') + dV(100, 76, 132, 'AT LEAST', '2.1 m'),
    'garage-height': () => ht('2 m', ['PARKING', 'GARAGE']),
    'hallway-width': () => corr('860 mm', ['HALLWAY', 'IN A HOME']),
    'door-sizes-homes': () => door('810 mm', ['MAIN', 'ENTRANCE'], 'DOORWAY AT LEAST'),
    'door-public-washroom': () => door('810 mm', ['PUBLIC', 'WASHROOM'], 'DOORWAY AT LEAST'),
    'door-bathroom-wide': () => door('760 mm', 'BATHROOM', 'DOORWAY AT LEAST'),
    'barrier-free': () => P('M20 130H90L170 100H240', 'grade') + R(196, 30, 8, 70, 'poche') + P('M200 100V30', 'leaf') + T(130, 132, 'RAMP') + T(205, 118, 'LEVEL LANDING') + T(228, 60, 'DOOR') + T(52, 122, 'GROUND') + arrow('M40 96H150', 150, 96, 'r') + T(95, 88, 'PATH WITHOUT STEPS'),
    'cooktop-above': () => clrV('750 mm', 'COOKTOP', 'CABINET'),
    'cooktop-sides': () => clr('450 mm', 'COOKTOP', ['PROTECTED', 'WALL'], 'WITHIN'),
    'sound-required': () => sep('SOUND RATING 50 OR MORE', 'HOME', ['ANOTHER', 'SPACE'], 'WALL OR FLOOR BETWEEN'),
    // 6 parts: stairs
    'stair-width-residential': () => stw('900 mm', 'EXIT OR PUBLIC STAIR'),
    'stair-width-exit-one-home': () => stw('860 mm', 'EXIT STAIR OF ONE HOME'),
    'stair-width-non-residential': () => stw('900 mm', 'EXIT OR PUBLIC STAIR'),
    'stair-width-in-home': () => stw('860 mm', 'STAIR IN A HOME'),
    'headroom': () => flight + R(60, 8, 190, 7, 'poche') + dV(130, 15, 112, 'HEADROOM', '2 050 mm', 'end') + ld(200, 66.5, 214, 30, 'NOSING LINE', 'middle'),
    'headroom-one-home': () => flight + R(60, 8, 190, 7, 'poche') + dV(130, 15, 112, 'HEADROOM', '1 950 mm', 'end') + ld(200, 66.5, 214, 30, 'NOSING LINE', 'middle'),
    'max-flight-height': () => P('M30 134H60' + Array.from({length: 8}, () => 'v-12h15').join('') + 'H204', 'wall') + P('M30 134H230', 'grade') + ext('M184 38H222') + dV(216, 38, 134, 'AT MOST', '3.7 m', 'end') + T(200, 30, 'LANDING') + T(78, 70, 'ONE FLIGHT'),
    'min-risers': () => step({note: ['3 RISERS', 'OR MORE']}),
    'rise-private': () => step({rise: '125 TO 200 mm'}),
    'rise-public': () => step({rise: '125 TO 180 mm'}),
    'run-private': () => step({run: '255 TO 355 mm'}),
    'run-public': () => step({run: 'AT LEAST 280 mm'}),
    'riser-uniformity': () => step({rise: 'WITHIN 5 mm', riseL: 'NEXT RISER'}),
    'run-uniformity': () => step({run: 'WITHIN 5 mm', runL: 'NEXT TREAD'}),
    'tread-depth': () => P('M30 130H96V92H104V84H190V46H198V38H240', 'wall') + P('M96 92V130M190 46V84', 'flr') + ext('M96 78V60M104 80V60') + dH(96, 104, 64, '', '') + T(100, 46, 'NOSING') + V(100, 34, 'AT MOST 25 mm') + T(146, 104, 'TREAD') + T(70, 116, 'RISER', 'end'),
    'tapered-treads': () => P('M40 124L220 20M40 124L232 78M40 124L228 138', 'flr') + P('M40 124L60 112.5', 'wall') + P('M82 100L88 115', 'dimline') + ld(85, 107, 60, 60, 'NARROW END', 'middle') + V(60, 48, 'AT LEAST 150 mm') + T(190, 112, 'TAPERED TREAD (PLAN)'),
    'handrail-height': () => flight + P('M130 112V68M210 60V16', 'post') + P('M122 73L218 11', 'rail') + dV(130, 68, 112, 'HANDRAIL', '865 TO 1 070 mm', 'end'),
    'handrail-reach': () => R(24, 26, 150, 8, 'poche') + R(24, 116, 150, 8, 'poche') + P('M30 40H168', 'rail') + P('M30 78H168', 'nline') + T(92, 94, 'WALKING LINE') + dV(190, 40, 78, 'WITHIN', '750 mm') + ld(60, 40, 60, 16, 'HANDRAIL', 'middle'),
    // guards
    'guard-required': () => guard(null, 'GUARD', '', 'DROP OVER 600 mm'),
    'guard-height': () => guard('1 070 mm'),
    'guard-height-home': () => guard('900 mm', 'GUARD IN A HOME'),
    'guard-height-low-deck': () => guard('900 mm', 'DECK GUARD', 'AT LEAST', 'UP TO 1 800 mm'),
    'guard-openings': () => ball('100 mm', '100 mm BALL MUST NOT PASS'),
    'guard-not-climbable': () => R(16, 104, 130, 9, 'poche') + P('M146 113V140H250', 'grade') + R(26, 50, 114, 44, 'tint') + P('M26 104V30M140 104V30', 'post') + P('M26 30H140', 'rail') + T(83, 76, 'NO FOOTHOLDS') + ext('M146 50H178M146 94H178') + dV(172, 50, 94, 'FROM 140 TO', '900 mm UP') + V(200, 132, 'DROP OVER 4.2 m'),
    // escape windows
    'bedroom-escape-size': () => win({w: '380 mm', wl: 'NO SIDE UNDER', a: ['OPENS TO', '0.35 m²'], name: 'BEDROOM WINDOW'}),
    'bedroom-escape-well': () => R(96, 10, 12, 44, 'poche') + R(96, 100, 12, 40, 'poche') + R(98, 54, 8, 46, 'opening') + R(20, 70, 76, 70, 'soil') + P('M20 70H96', 'grade') + R(190, 60, 8, 60, 'poche') + P('M108 120H190', 'grade') + R(198, 60, 50, 80, 'soil') + P('M198 60H250', 'grade') + dH(108, 190, 92, 'AT LEAST', '760 mm') + ld(102, 60, 130, 30, 'ESCAPE WINDOW') + T(150, 136, 'WINDOW WELL') + T(54, 60, 'BEDROOM'),
    // glass and windows
    'safety-glass': () => P('M20 134H240', 'grade') + R(60, 24, 56, 110, 'wall') + R(122, 24, 48, 110, 'opening') + ext('M122 20V8M170 20V8') + dH(122, 170, 12, '', '') + T(178, 10, 'WIDER THAN', 'start') + V(178, 22, '500 mm', 'start') + ld(146, 80, 182, 70, 'SAFETY GLASS') + T(88, 84, 'DOOR') + T(214, 124, 'SIDELIGHT'),
    'window-forced-entry': () => win({sill: '2 m', sl: 'WITHIN', name: 'GROUND'}),
    'entrance-door': () => P('M20 134H240', 'grade') + R(70, 24, 56, 110, 'wall') + C(98, 62, 3, 'opening') + C(118, 84, 2.2, 'dot') + ld(98, 62, 140, 44, 'PEEPHOLE OR GLASS') + T(36, 84, ['MAIN', 'ENTRANCE']),
    // garages
    'carport-or-garage': () => R(60, 24, 140, 84, 'dashbox') + P('M60 108V24H200V108', 'firewall') + T(130, 62, 'PARKING SPACE') + T(130, 76, '(PLAN)') + T(130, 128, 'WALLS ON MORE THAN 60%') + T(130, 141, 'OF THE PERIMETER: A GARAGE'),
    'garage-floor': () => R(20, 100, 110, 10, 'poche') + R(130, 64, 110, 10, 'poche') + R(130, 74, 10, 36, 'poche') + T(70, 126, 'GARAGE FLOOR') + T(190, 56, 'HOUSE FLOOR') + ext('M126 64H96') + dV(102, 64, 100, 'AT LEAST', '50 mm', 'end'),
    'carport-piers': () => R(20, 100, 220, 44, 'soil') + P('M20 100H240', 'grade') + R(108, 70, 44, 60, 'poche') + R(120, 14, 20, 56, 'wood') + ext('M156 70H190') + dV(184, 70, 100, 'AT LEAST', '150 mm') + T(86, 44, 'COLUMN', 'end') + T(96, 92, 'PIER', 'end'),
    // 7 systems
    'required-fixtures': () => R(20, 14, 220, 106, 'wall') + P('M130 14V120', 'wall') + R(26, 20, 60, 26, 'equip') + T(56, 37, 'TUB') + P('M30 96a10 12 0 1 0 20 0a10 12 0 1 0 -20 0', 'equip') + R(32, 106, 16, 8, 'equip') + T(72, 104, 'TOILET') + C(110, 34, 9, 'equip') + T(104, 58, 'BASIN') + R(150, 20, 44, 22, 'equip') + R(156, 24, 14, 14, 'opening') + R(174, 24, 14, 14, 'opening') + T(172, 56, 'KITCHEN SINK') + T(75, 138, 'BATHROOM') + T(185, 138, 'KITCHEN'),
    'floor-drains': () => R(20, 96, 100, 10, 'poche') + R(140, 96, 100, 10, 'poche') + P('M120 96L130 104L140 96', 'wall') + P('M130 104V140H240', 'pipeline') + T(130, 84, 'FLOOR DRAIN') + T(60, 124, 'BASEMENT FLOOR') + T(200, 132, 'TO SEWER'),
    'principal-fan': () => fan('16 TO 45 L/s', ['MAIN FAN,', 'ALWAYS ON'], 'BY BEDROOMS'),
    'kitchen-bath-fans': () => fan('50 L/s', ['KITCHEN', 'FAN']),
    'dryer-vent': () => house + R(84, 98, 26, 30, 'equip') + T(97, 90, 'DRYER') + P('M110 110H200', 'duct') + arrow('M200 110H236', 236, 110, 'r') + T(206, 96, 'STRAIGHT', 'start') + T(206, 132, 'OUTDOORS', 'start'),
    'intakes-exhausts': () => upg('450 mm', 'FRESH-AIR INTAKE'),
    'co-alarms': () => R(20, 14, 220, 96, 'wall') + P('M110 14V60M110 84V110', 'wall') + T(64, 54, 'BEDROOM') + C(196, 72, 5, 'alarm') + P('M112 72H190', 'dimline') + V(152, 64, 'WITHIN 5 m') + T(170, 98, 'HALLWAY') + T(130, 126, 'CARBON MONOXIDE ALARM IN EACH BEDROOM') + T(130, 139, 'OR NEAR EACH BEDROOM DOOR'),
    'indoor-temps': () => P('M60 138V50L130 16L200 50V138Z', 'wall') + P('M60 96H200', 'flr') + T(130, 66, 'LIVING SPACE') + V(130, 80, '22°C') + T(130, 114, 'UNFINISHED BASEMENT') + V(130, 128, '18°C'),
    'radiator-temp': () => P('M20 134H240', 'grade') + [70, 84, 98, 112, 126].map(x => R(x, 60, 10, 64, 'equip')).join('') + T(103, 50, 'RADIATOR') + T(190, 86, 'SURFACE') + V(190, 99, 'AT MOST 70°C'),
    'grilles': () => ball('15 mm', '15 mm BALL MUST NOT PASS THE GRILLE'),
    'pipe-clearance': () => clr('15 TO 25 mm', ['HOT', 'PIPE']),
    'supply-outlets': () => R(196, 10, 10, 130, 'poche') + R(40, 130, 156, 8, 'poche') + R(150, 126, 30, 4, 'equip') + arrow('M165 122V60', 165, 60, 'u') + T(96, 112, 'WARM-AIR OUTLET') + ld(201, 30, 180, 22, 'OUTSIDE WALL', 'end') + T(90, 64, 'FINISHED ROOM'),
    'entrance-lights': () => R(20, 76, 70, 8, 'poche') + R(150, 76, 90, 8, 'poche') + P('M90 76V20', 'leaf') + P('M90 20A56 56 0 0 1 146 76', 'door') + C(196, 54, 8, 'lamp') + P('M190 48L202 60M202 48L190 60', 'leader') + T(196, 36, 'OUTDOOR LIGHT') + R(160, 90, 8, 8, 'equip') + ld(168, 96, 176, 116, 'SWITCH INSIDE') + T(52, 124, 'INSIDE') + T(52, 50, 'OUTSIDE'),
    'stair-lights': () => P('M40 130H80V108H120V86H160V64H230', 'wall') + R(48, 96, 8, 8, 'equip') + T(52, 88, 'SWITCH') + R(196, 36, 8, 8, 'equip') + T(200, 28, 'SWITCH') + C(120, 28, 8, 'lamp') + P('M114 22L126 34M126 22L114 34', 'leader') + T(120, 52, 'LIGHT'),
    'basement-lights': () => light('ONE LIGHT FOR EVERY 30 m²', 'UNFINISHED BASEMENT (PLAN)'),
    // 8 energy
    'energy-scope': () => house + arrow('M130 40V8', 130, 8, 'u') + arrow('M200 96H236', 236, 96, 'r') + arrow('M60 96H24', 24, 96, 'l') + R(57, 76, 6, 26, 'opening') + T(160, 14, 'ROOF', 'start') + T(238, 84, 'WALL', 'end') + T(22, 116, 'WINDOW', 'start') + T(130, 92, 'HEAT'),
    'effective-rsi': () => R(20, 40, 220, 8, 'sheath') + R(20, 92, 220, 6, 'gyp') + R(20, 48, 220, 44, 'insul') + [40, 120, 200].map(x => R(x, 48, 14, 44, 'wood')).join('') + arrow('M127 98V24', 127, 24, 'u') + T(130, 14, 'HEAT ALSO LEAVES THROUGH THE STUDS') + ld(80, 70, 60, 114, 'INSULATION', 'middle') + ld(207, 70, 196, 114, 'STUD', 'middle') + T(130, 144, 'WALL (PLAN)'),
    'insulation-above-ground': () => stack([{n: 'CLADDING', c: 'clad', h: 8}, {n: 'SHEATHING', c: 'sheath', h: 8}, {n: 'INSULATION AND STUDS', c: 'insul', h: 60}, {n: 'DRYWALL', c: 'gyp', h: 8}], 'OUTSIDE', 'INSIDE'),
    'airtightness': () => house + P('M66 124V65L130 33L194 65V124Z', 'vb') + ld(170, 53, 190, 40, '') + T(214, 20, ['CONTINUOUS', 'AIR BARRIER']) + T(130, 96, 'HEATED SPACE'),
    'hot-water-pipes': () => R(40, 50, 44, 84, 'equip') + T(62, 96, ['WATER', 'HEATER']) + P('M62 50V30H180', 'insulpipe') + P('M180 30H240', 'pipeline') + ext('M62 24V8M180 24V8') + dH(62, 180, 12, '', '') + V(138, 54, 'FIRST 2 m INSULATED') + T(226, 48, 'PIPE'),
    'thermostats': () => sep('ITS OWN THERMOSTAT', 'HOME', 'HOME', 'EACH HOME OR SUITE'),
    'model-words': () => P('M30 110V66L75 42L120 66V110Z', 'wall') + P('M140 110V66L185 42L230 66V110Z', 'dashbox') + T(75, 126, 'PROPOSED HOUSE') + T(185, 126, 'REFERENCE HOUSE') + T(75, 138, '(AS DESIGNED)') + T(185, 138, '(BUILT TO THE TABLES)'),
    'model-compliance': () => P('M30 110V66L75 42L120 66V110Z', 'wall') + P('M140 110V66L185 42L230 66V110Z', 'dashbox') + T(75, 86, ['ENERGY', 'USE']) + T(185, 86, ['ENERGY', 'USE']) + V(130, 30, 'NO MORE THAN') + T(75, 126, 'PROPOSED HOUSE') + T(185, 126, 'REFERENCE HOUSE'),
    'airtight-scope': () => house + R(118, 88, 24, 40, 'opening') + C(130, 110, 8, 'lamp') + P('M124 104L136 116M136 104L124 116', 'leader') + arrow('M130 128V146', 130, 146, 'd') + ld(138, 110, 200, 100, '') + T(228, 96, ['FAN IN A', 'DOORWAY']) + T(130, 70, 'HOUSE CLOSED UP'),
    // 9 build
    'backfill-debris': () => R(20, 30, 100, 114, 'soil') + P('M20 30H120', 'grade') + R(120, 14, 26, 130, 'poche') + R(66, 30, 54, 114, 'tint') + ext('M66 26V10') + dH(66, 120, 16, '', '') + T(60, 12, '600 mm', 'end', 'v') + T(93, 84, ['CLEAN', 'BACKFILL']) + T(196, 70, ['FOUNDATION', 'WALL']),
    'backfill-grading': () => R(120, 14, 26, 130, 'poche') + P('M120 50L20 76V144H120Z', 'soil') + P('M120 50L20 76', 'grade') + arrow('M104 42L44 58', 44, 58, 'l') + T(60, 36, 'WATER RUNS AWAY') + T(196, 70, ['FOUNDATION', 'WALL']),
    'foundation-depth': () => R(20, 40, 220, 104, 'soil') + P('M20 40H240', 'grade') + R(110, 20, 24, 100, 'poche') + R(96, 120, 52, 14, 'poche') + P('M170 96H236', 'nline') + T(204, 88, 'FROST LINE') + ext('M138 40H162M150 134H162') + dV(156, 40, 134, '', '') + T(60, 84, ['DEPTH BY', 'SOIL TYPE']),
    'dampproof-where': () => R(20, 40, 100, 104, 'soil') + P('M20 40H120', 'grade') + R(120, 14, 26, 116, 'poche') + R(104, 130, 58, 14, 'poche') + P('M118 40V130', 'damp') + R(146, 116, 94, 10, 'poche') + ld(118, 84, 100, 70, 'DAMPPROOFING', 'end') + T(196, 106, 'BASEMENT FLOOR') + T(66, 32, 'GROUND'),
    'slab-dampproofing': () => stack([{n: 'CONCRETE SLAB', c: 'poche', h: 26}, {n: 'POLYETHYLENE, 0.15 mm', c: 'mem', h: 6}, {n: 'GRAVEL', c: 'gravel', h: 30}, {n: 'SOIL', c: 'soil', h: 30}]),
    'waterproof-floor': () => stack([{n: 'CONCRETE, 75 mm', c: 'poche', h: 34}, {n: 'WATERPROOF MEMBRANE', c: 'mem', h: 6}, {n: 'CONCRETE, 75 mm', c: 'poche', h: 34}, {n: 'SOIL', c: 'soil', h: 26}]),
    'radon-rough-in': () => R(20, 60, 220, 14, 'poche') + R(20, 74, 220, 30, 'gravel') + R(20, 104, 220, 40, 'soil') + R(124, 30, 12, 60, 'pipe') + R(120, 24, 20, 6, 'equip') + ld(130, 27, 170, 20, 'AIRTIGHT CAP') + ld(136, 46, 170, 42, 'PIPE, 100 mm') + T(60, 54, 'SLAB') + T(60, 93, 'GRAVEL') + T(60, 128, 'SOIL'),
    'drain-pipe-size': () => R(20, 20, 220, 124, 'soil') + R(120, 14, 26, 96, 'poche') + R(104, 110, 58, 16, 'poche') + C(80, 116, 10, 'dtile') + ld(80, 116, 62, 66, '') + T(62, 46, 'DRAIN PIPE') + V(62, 58, 'AT LEAST 100 mm') + T(196, 60, ['FOUNDATION', 'WALL']) + T(200, 122, 'FOOTING'),
    'drain-pipe-install': () => R(20, 20, 220, 124, 'soil') + R(120, 14, 26, 96, 'poche') + R(104, 110, 58, 16, 'poche') + R(52, 84, 52, 44, 'gravel') + C(80, 116, 10, 'dtile') + ld(66, 92, 62, 64, '') + T(62, 44, 'CRUSHED STONE') + V(62, 56, '150 mm COVER') + T(200, 122, 'FOOTING') + T(62, 142, 'DRAIN PIPE'),
    'granular-install': () => R(20, 20, 220, 124, 'soil') + R(120, 14, 26, 60, 'poche') + R(104, 74, 58, 16, 'poche') + R(64, 90, 138, 22, 'gravel') + ext('M64 86V58M104 70V58') + dH(64, 104, 62, '', '') + V(62, 50, '300 mm BEYOND') + ext('M204 90H226M204 112H226') + dV(222, 90, 112, '', '') + T(250, 126, 'AT LEAST', 'end') + V(250, 138, '125 mm DEEP', 'end') + T(133, 105, 'GRAVEL') + T(196, 84, 'FOOTING'),
    'sump-pits': () => R(20, 40, 220, 104, 'soil') + R(20, 30, 80, 10, 'poche') + R(150, 30, 90, 10, 'poche') + R(100, 30, 50, 100, 'opening') + R(96, 26, 58, 5, 'equip') + ext('M154 30H190M154 130H190') + dV(184, 30, 130, 'AT LEAST', '750 mm DEEP') + ld(110, 28, 96, 14, 'AIRTIGHT COVER', 'end') + T(125, 84, ['SUMP', 'PIT']),
    'dry-wells': () => apart('5 m', 'FOUNDATION', 'DRY WELL'),
    'window-well-drain': () => R(96, 10, 12, 134, 'poche') + R(20, 10, 76, 134, 'tint') + R(108, 50, 80, 94, 'soil') + R(188, 50, 8, 60, 'poche') + R(196, 50, 54, 94, 'soil') + R(108, 50, 80, 50, 'opening') + P('M150 100V144', 'pipeline') + ld(150, 122, 176, 128, 'DRAIN TO THE') + T(180, 143, 'FOOTING DRAIN', 'start') + T(148, 78, 'WINDOW WELL') + T(58, 80, 'BASEMENT'),
    'footing-sizes': () => foot({w: '250 TO 450 mm', wl: 'WIDTH, OUTSIDE WALL'}),
    'footing-thickness': () => foot({t: 'AT LEAST 100 mm'}),
    'step-footings': () => R(20, 10, 220, 134, 'soil') + P('M20 50H120V100H240V114H106V64H20Z', 'poche') + ext('M124 50H150') + dV(144, 50, 100, 'RISE AT MOST', '600 mm') + ext('M120 118V128M240 118V128') + dHb(120, 240, 124, '', 'RUN AT LEAST 600 mm'),
    'foundation-above-grade': () => upg('150 mm', 'FOUNDATION WALL'),
    'crack-control': () => R(20, 60, 220, 14, 'poche') + P('M90 56V78M170 56V78', 'wall') + ext('M90 52V34M170 52V34') + dH(90, 170, 38, 'AT MOST', '15 m') + T(90, 96, 'CONTROL JOINT') + T(130, 124, 'FOUNDATION WALL (PLAN)'),
    'piers': () => apart('3.5 m', 'PIER', 'PIER', 'AT MOST'),
    'beam-bearing': () => bear('190 mm', 'BEAM', ['SOLID', 'MASONRY'], 'SOLID UNDER BEAM'),
    'slab-gravel': () => stack([{n: 'CONCRETE SLAB', c: 'poche', h: 26}, {n: 'GRAVEL, AT LEAST 100 mm', c: 'gravel', h: 34}, {n: 'SOIL', c: 'soil', h: 34}]),
    'slab-concrete': () => stack([{n: 'CONCRETE, AT LEAST 75 mm', c: 'poche', h: 30}, {n: 'GRAVEL', c: 'gravel', h: 30}, {n: 'SOIL', c: 'soil', h: 34}]),
    'column-footing': () => R(20, 104, 220, 40, 'soil') + R(80, 104, 100, 20, 'poche') + R(120, 20, 20, 84, 'wood') + P('M130 12V136', 'nline') + T(170, 60, 'COLUMN', 'start') + T(190, 118, 'FOOTING', 'start') + T(60, 50, ['ON THE', 'CENTRE LINE']),
    'crawl-access': () => win({w: '500 mm', wl: 'AT LEAST', h: '700 mm', name: 'HATCH'}),
    'crawl-ground-cover': () => stack([{n: 'CRAWL SPACE', c: 'opening', h: 40}, {n: 'GROUND COVER SHEET', c: 'mem', h: 6}, {n: 'SOIL', c: 'soil', h: 44}]),
    'attic-vent-area': () => P('M20 110L130 30L240 110', 'wall') + R(40, 110, 180, 14, 'insul') + C(46, 91, 4, 'opening') + C(118, 39, 4, 'opening') + ld(46, 91, 30, 62, 'LOW VENT', 'middle') + ld(118, 39, 96, 22, 'HIGH VENT', 'end') + T(130, 90, 'ATTIC') + T(130, 140, 'OPEN VENTS: 1/300 OF THE CEILING AREA'),
    'attic-clearance': () => stack([{n: 'ROOF SHEATHING', c: 'sheath', h: 8}, {n: 'AIR SPACE, 63 mm OR MORE', c: 'opening', h: 22}, {n: 'INSULATION', c: 'insul', h: 60}, {n: 'CEILING', c: 'gyp', h: 8}]),
    'attic-hatch': () => win({w: '550 mm', wl: 'AT LEAST', h: '900 mm', name: ['ATTIC', 'HATCH']}),
    'mortar-joints': () => [0, 1, 2].map(r => [0, 1, 2].map(i => R(46 + i * 46 - (r % 2) * 23, 30 + r * 30, 40, 24, 'poche')).join('')).join('') + ext('M182 54H204M182 60H204') + dV(200, 54, 60, '', '') + T(210, 54, 'JOINT', 'start') + V(210, 66, '10 mm', 'start') + T(110, 136, 'BRICK OR BLOCK COURSES (ELEVATION)'),
    'veneer-ties': () => R(60, 24, 28, 120, 'poche') + R(110, 24, 8, 120, 'sheath') + R(118, 24, 40, 120, 'insul') + P('M88 60H118M88 110H118', 'mem') + T(44, 88, 'BRICK', 'end') + ld(100, 60, 176, 46, 'TIE') + T(180, 88, 'WOOD-FRAME', 'start') + T(180, 100, 'WALL', 'start') + T(99, 16, 'AIR SPACE'),
    'corbelling': () => R(150, 100, 40, 40, 'poche') + R(144, 80, 46, 20, 'poche') + R(138, 60, 52, 20, 'poche') + R(132, 40, 58, 20, 'poche') + ld(147, 100, 112, 116, '') + T(106, 114, 'EACH STEP OUT', 'end') + V(106, 126, 'AT MOST 25 mm', 'end') + T(224, 70, ['SOLID', 'UNITS']),
    'chimney-height': () => P('M20 120L150 50L240 98', 'wall') + R(92, 24, 30, 58, 'poche') + ext('M124 24H160M124 65H160') + dV(154, 24, 65, 'AT LEAST', '900 mm') + T(64, 40, 'CHIMNEY', 'end') + T(200, 120, 'ROOF'),
    'chimney-clearance': () => clr('50 mm', 'CHIMNEY', ['WOOD', 'FRAMING']),
    'hearth': () => R(40, 10, 140, 36, 'poche') + R(76, 26, 68, 20, 'opening') + R(52, 46, 116, 50, 'tint') + T(110, 22, 'FIREPLACE') + T(110, 76, 'HEARTH') + ext('M172 46H202M172 96H202') + dV(196, 46, 96, 'IN FRONT', '400 mm') + ext('M52 100V118M76 100V118') + dHb(52, 76, 114, '', '') + V(64, 138, '200 mm EACH SIDE'),
    'fireplace-clearance': () => clr('150 mm', ['FIREPLACE', 'OPENING'], ['ANYTHING', 'THAT BURNS']),
    'notching': () => R(20, 50, 220, 44, 'wood') + C(130, 72, 5.5, 'opening') + ld(130, 72, 150, 104, '') + T(150, 118, 'HOLE: AT MOST A QUARTER') + T(150, 130, 'OF THE DEPTH') + ext('M130 46V30') + T(130, 24, 'AT LEAST 50 mm FROM EACH EDGE') + T(50, 76, 'JOIST'),
    'anchorage': () => spacing('2.4 m', 'ANCHOR BOLT', 'SILL PLATE (PLAN)'),
    'beams': () => bear('89 mm', 'BEAM', 'SUPPORT'),
    'floor-joists': () => bear('38 mm', 'FLOOR JOIST', 'SUPPORT'),
    'roof-framing': () => bear('38 mm', 'RAFTER OR ROOF JOIST', 'SUPPORT'),
    'sill-plates': () => R(60, 60, 40, 84, 'poche') + R(54, 48, 52, 12, 'wood') + P('M54 60H106', 'mem') + ld(80, 54, 124, 36, 'SILL PLATE, 38 × 89 mm') + ld(100, 60, 124, 76, 'SEALED TO THE') + T(128, 91, 'FOUNDATION', 'start') + T(170, 124, ['FOUNDATION', 'WALL']),
    'steel-stud-fire': () => R(60, 20, 140, 8, 'poche') + P('M96 46V28H164V46', 'wall') + R(102, 38, 56, 106, 'gyp') + ext('M168 28H196M162 38H196') + dV(190, 28, 38, '', '') + T(202, 30, 'GAP', 'start') + V(202, 42, '12 mm', 'start') + T(88, 42, 'TOP RUNNER', 'end') + T(92, 104, 'STUD', 'end') + T(130, 14, 'CEILING'),
    'envelope-layers': () => stack([{n: 'CLADDING', c: 'clad', h: 8}, {n: 'AIR BARRIER', c: 'mem', h: 6}, {n: 'INSULATION', c: 'insul', h: 52}, {n: 'VAPOUR BARRIER', c: 'mem', h: 6}, {n: 'DRYWALL', c: 'gyp', h: 8}], 'OUTSIDE', 'INSIDE (WARM SIDE)'),
    'vapour-barrier': () => stack([{n: 'INSULATION', c: 'insul', h: 60}, {n: 'VAPOUR BARRIER', c: 'mem', h: 6}, {n: 'DRYWALL', c: 'gyp', h: 8}], 'COLD SIDE', 'WARM SIDE'),
    'roof-slopes': () => P('M30 124L210 64', 'firewall') + P('M90 74H150V54', 'dimline') + P('M90 74L150 54', 'leader') + T(120, 88, '3') + T(156, 68, '1', 'start') + T(130, 142, 'ASPHALT SHINGLES: SLOPE AT LEAST 1 IN 3') + T(70, 40, 'ROOF'),
    'eave-protection': () => P('M10 128L240 36', 'firewall') + R(60, 108, 14, 36, 'poche') + P('M12 123L160 64', 'mem') + ld(120, 80, 150, 110, 'EAVE PROTECTION') + V(154, 124, 'AT LEAST 900 mm UP', 'start') + T(52, 140, 'WALL', 'end') + T(170, 44, 'ROOF', 'end'),
    'roof-drainage': () => R(60, 10, 14, 110, 'poche') + P('M20 120H240', 'grade') + P('M80 14V108H150', 'pipeline') + arrow('M150 108H190', 190, 108, 'r') + T(40, 60, 'WALL', 'end') + ld(80, 60, 110, 50, 'DOWNSPOUT') + T(150, 96, 'EXTENSION') + T(200, 136, 'WATER LED AWAY'),
    // cladding, stucco, finishes, flooring
    'capillary-break': () => stack([{n: 'CLADDING', c: 'clad', h: 10}, {n: 'AIR SPACE, 9.5 mm OR MORE', c: 'opening', h: 18}, {n: 'SHEATHING MEMBRANE', c: 'mem', h: 6}, {n: 'SHEATHING', c: 'sheath', h: 12}, {n: 'STUDS', c: 'insul', h: 40}], 'OUTSIDE', 'INSIDE'),
    'cladding-clearance': () => clearUp('200 mm', 'WOOD SIDING'),
    'stucco-site': () => clearUp('200 mm', 'STUCCO'),
    'stucco-coats': () => stack([{n: 'FINISH COAT', c: 'gyp', h: 8}, {n: 'SECOND BASE COAT', c: 'poche', h: 16}, {n: 'FIRST COAT, 6 mm OR MORE', c: 'poche', h: 16}, {n: 'LATH', c: 'mem', h: 6}, {n: 'SHEATHING', c: 'sheath', h: 12}], 'STUCCO, 15 mm IN ALL', 'WALL'),
    'stucco-lath-install': () => R(30, 40, 130, 30, 'dashbox') + R(110, 56, 130, 30, 'dashbox') + R(110, 56, 50, 14, 'tint') + ext('M110 36V20M160 36V20') + dH(110, 160, 24, 'LAP AT LEAST', '50 mm') + T(70, 100, 'SHEET OF LATH') + T(200, 104, 'NEXT SHEET'),
    'finish-waterproof': () => P('M20 134H240', 'grade') + R(50, 34, 90, 100, 'tint') + T(95, 80, ['WATERPROOF', 'FINISH']) + ext('M144 34H170') + dV(164, 34, 134, 'AT LEAST', '1.8 m') + T(95, 22, 'SHOWER STALL WALL') + T(210, 126, 'FLOOR'),
    'finish-gypsum-nail-spacing': () => spacing('200 mm', 'NAIL', 'DRYWALL ON A WALL', 'EVERY'),
    'finish-gypsum-screw-spacing': () => spacing('300 mm', 'SCREW', 'DRYWALL ON A CEILING', 'EVERY'),
    'floor-wet-areas': () => stack([{n: 'FLOORING', c: 'gyp', h: 10}, {n: 'MEMBRANE', c: 'mem', h: 6}, {n: 'SUBFLOOR', c: 'wood', h: 22}], 'BATHROOM OR KITCHEN'),
    'floor-underlay-required': () => stack([{n: 'FLOOR FINISH', c: 'gyp', h: 8}, {n: 'PANEL UNDERLAY, 6 mm', c: 'sheath', h: 12}, {n: 'LUMBER SUBFLOOR', c: 'wood', h: 22}]),
    'floor-sleepers': () => stack([{n: 'WOOD FLOORING', c: 'wood', h: 12}, {n: 'TREATED SLEEPER, 19 × 38', c: 'sheath', h: 16}, {n: 'CONCRETE ON THE GROUND', c: 'poche', h: 34}]),
    // materials and structure
    'material-termites-decay': () => clearUp('450 mm', 'STRUCTURAL WOOD'),
    'material-concrete-strength': () => R(20, 104, 220, 40, 'soil') + R(60, 30, 16, 74, 'poche') + R(46, 104, 44, 14, 'poche') + R(76, 90, 80, 10, 'poche') + R(156, 96, 80, 10, 'poche') + T(30, 60, 'WALL', 'middle') + V(30, 72, '15 MPa') + T(116, 76, 'HOUSE FLOOR') + V(116, 86, '20 MPa') + T(196, 80, 'GARAGE FLOOR') + V(196, 91, '32 MPa') + T(68, 132, 'FOOTING') + V(116, 132, '15 MPa'),
    'structure-snow-loads': () => P('M60 128V70L130 40L200 70V128Z', 'wall') + P('M56 66L130 34L204 66V52L130 20L56 52Z', 'tint') + ld(150, 36, 196, 22, 'SNOW') + T(130, 100, 'ROOF DESIGNED FOR') + V(130, 113, 'AT LEAST 1 kPa'),
    'structure-weak-layers': () => R(20, 40, 220, 104, 'soil') + R(20, 108, 220, 22, 'tint') + R(100, 40, 60, 14, 'poche') + R(120, 8, 20, 32, 'poche') + P('M100 54L69 108M160 54L191 108', 'nline') + T(130, 123, 'WEAKER LAYER') + T(130, 84, ['LOAD SPREADS', 'AT 60°']) + T(196, 50, 'FOOTING'),
    'structure-bearing-pressure': () => foot({w: 'SIZED BY SOIL', wl: 'FOOTING'}),
    // ramps, landings, building stairs
    'ramp-width-height': () => corr('1 100 mm', 'RAMP'),
    'ramp-slope': () => P('M30 124H230V104Z', 'solid') + T(130, 140, '10') + T(238, 118, '1', 'start') + T(130, 60, 'RAMP OUTDOORS OR IN A HOME') + V(130, 74, 'NO STEEPER THAN 1 IN 10'),
    'landing-where': () => P('M20 124H80V104H105V84H130V64H155V44H240', 'wall') + T(50, 116, 'LANDING') + T(200, 36, 'LANDING') + T(170, 110, ['A LANDING AT EACH', 'END OF A FLIGHT']),
    'landing-headroom': () => ht('2 050 mm', 'LANDING'),
    'stair-stringers': () => P('M30 140L50 110H85V85H120V60H155V35H190L215 45L60 148Z', 'wood') + dimL(120, 85, 142.6, 93.6) + ld(131, 89, 148, 112, '') + T(152, 120, 'UNDER EACH NOTCH', 'start') + V(152, 132, 'AT LEAST 90 mm', 'start') + T(40, 70, ['WOOD', 'STRINGER']),
    'stair-concrete-exterior': () => R(20, 110, 220, 34, 'soil') + P('M60 110V90H95V70H130V50H190V110', 'wall') + R(150, 50, 24, 80, 'poche') + T(100, 40, 'CONCRETE STEPS') + ld(162, 100, 200, 96, 'PIER OR') + T(204, 111, 'WALL', 'start'),
    // ---- second pass: rules that had no drawing yet
    'spatial-scope': () => [30, 96, 162].map(x => R(x, 40, 62, 60, 'poche') + T(x + 31, 74, 'HOME')).join('') + T(130, 124, 'HOMES SIDE BY SIDE, NONE STACKED:') + T(130, 137, 'THE HOUSE SPACING RULES APPLY'),
    'house-spatial-scope': () => R(40, 40, 86, 60, 'poche') + R(134, 40, 86, 60, 'poche') + T(83, 74, 'HOME') + T(177, 74, 'HOME') + T(130, 126, 'DETACHED, SEMI-DETACHED OR ROW HOUSES'),
    'spatial-slow-fire-dept': () => R(16, 44, 44, 40, 'equip') + P('M20 84V62H36V84M40 84V62H56V84', 'flr') + T(44, 36, 'FIRE STATION') + P('M60 74H132', 'nline') + arrow('M66 64H126', 126, 64, 'r') + T(88, 100, 'ARRIVES IN') + V(88, 113, 'OVER 10 min') + T(88, 126, 'ON 1 CALL IN 10') + R(134, 40, 50, 56, 'poche') + T(159, 72, 'BUILDING') + T(170, 113, 'NO', 'start') + T(170, 126, 'SPRINKLERS', 'start') + P('M236 12V140', 'lot') + TV(250, 76, 'PROPERTY LINE') + dimL(184, 68, 236, 68) + T(210, 50, 'COUNT') + V(210, 62, 'HALF'),
    'house-spatial-slow-fire-dept': () => R(16, 44, 44, 40, 'equip') + P('M20 84V62H36V84M40 84V62H56V84', 'flr') + T(44, 36, 'FIRE STATION') + P('M60 74H132', 'nline') + arrow('M66 64H126', 126, 64, 'r') + T(88, 100, 'ARRIVES IN') + V(88, 113, 'OVER 10 min') + T(88, 126, 'ON 1 CALL IN 10') + R(134, 40, 50, 56, 'poche') + T(159, 72, 'HOUSE') + T(170, 113, 'NO', 'start') + T(170, 126, 'SPRINKLERS', 'start') + P('M236 12V140', 'lot') + TV(250, 76, 'PROPERTY LINE') + dimL(184, 68, 236, 68) + T(210, 50, 'COUNT') + V(210, 62, 'HALF'),
    'spatial-walls': () => lot('SHARE OF OPENINGS', 'WALL RATED BY ITS', 'BUILDING'),
    'house-spatial-face': () => P('M24 20H90V76H130V132H24Z', 'poche') + T(60, 80, 'HOUSE') + P('M216 12V140', 'lot') + TV(232, 76, 'PROPERTY LINE') + dH(90, 216, 50, 'PORTION 1', '') + dH(130, 216, 108, 'PORTION 2', ''),
    'part3-scope': () => P('M20 134H240', 'grade') + R(90, 14, 80, 120, 'poche') + P('M90 44H170M90 74H170M90 104H170', 'flr') + ext('M174 14H200M174 134H200') + dV(194, 14, 134, 'MORE THAN', '3 STOREYS') + T(50, 70, ['LARGE-', 'BUILDING', 'RULES']),
    'part9-suite-size': () => pct(.44, ['SECONDARY SUITE', 'AT MOST 80 m²'], 'ONE HOUSE (PLAN)'),
    'occupant-load-other': () => R(40, 16, 180, 84, 'wall') + Array.from({length: 12}, (_, i) => C(64 + (i % 6) * 27, 44 + Math.floor(i / 6) * 30, 6, 'person')).join('') + T(130, 120, 'PEOPLE = FLOOR AREA ÷ AREA PER PERSON') + T(130, 134, 'SHOP OR OFFICE (PLAN)'),
    'sound-flanking': () => P('M130 14V100', 'firewall') + R(40, 100, 180, 8, 'poche') + P('M96 84Q130 132 164 84', 'flow') + P('M156 86L164 84L164 92', 'flow') + T(84, 50, 'HOME') + T(176, 50, 'HOME') + T(130, 132, 'SOUND GOING AROUND THE WALL') + T(130, 144, 'THROUGH THE FLOOR OR SIDE WALL'),
    'stair-winders': () => P('M30 130H150M30 130V10', 'wall') + P('M30 130L134 70M30 130L90 26', 'flr') + P('M150 130A120 120 0 0 0 30 10', 'flr') + T(120, 112, '30°') + T(92, 74, '30°') + T(52, 50, '30°') + T(200, 50, ['EACH TREAD', '30° OR 45°']) + T(200, 88, ['ONE SET TURNS', 'AT MOST 90°']) + T(200, 134, 'WINDERS (PLAN)'),
    'stair-spiral': () => C(80, 75, 58, 'wall') + C(80, 75, 8, 'poche') + P(Array.from({length: 12}, (_, i) => { const a = i * Math.PI / 6; return `M${(80 + 8 * Math.cos(a)).toFixed(1)} ${(75 + 8 * Math.sin(a)).toFixed(1)}L${(80 + 58 * Math.cos(a)).toFixed(1)} ${(75 + 58 * Math.sin(a)).toFixed(1)}`; }).join(''), 'flr') + T(150, 54, 'CLEAR BETWEEN', 'start') + T(150, 66, 'HANDRAILS', 'start') + V(150, 80, 'AT LEAST 660 mm', 'start') + T(196, 130, 'SPIRAL (PLAN)'),
    'stair-nosing-edge': () => P('M30 70H176L190 84V104H150', 'wall') + ext('M176 66V50M190 80V50') + dH(176, 190, 54, 'BEVEL OR ROUND', '6 TO 14 mm') + T(90, 92, 'TREAD') + T(214, 100, 'NOSING'),
    'stair-open-risers': () => step({note: ['CLOSED', 'RISERS']}),
    'handrail-sides': () => R(24, 26, 120, 8, 'poche') + R(24, 116, 120, 8, 'poche') + P('M30 40H138', 'rail') + P([50, 66, 82, 98, 114, 130].map(x => `M${x} 44V116`).join(''), 'flr') + ld(120, 40, 156, 60, '') + T(160, 62, 'ONE HANDRAIL', 'start') + T(160, 75, 'IF NARROWER', 'start') + V(160, 88, 'THAN 1 100 mm', 'start'),
    'handrail-exemptions': () => P('M30 130H90V105H150V80H230', 'wall') + T(130, 40, '2 RISERS OR FEWER INDOORS:') + T(130, 53, 'NO HANDRAIL NEEDED'),
    'handrail-continuous': () => flight + P('M130 112V68M210 60V16', 'post') + P('M122 73L218 11', 'rail') + T(70, 40, ['NO BREAK', 'FROM BOTTOM', 'TO TOP RISER']),
    'handrail-ends': () => P('M20 130H80V110H110V90H140V70H240', 'wall') + P('M80 74L140 34H190', 'rail') + P('M140 70V34', 'post') + dimL(140, 46, 190, 46) + T(196, 34, 'EXTENDS', 'start') + V(196, 46, '300 mm', 'start') + T(190, 86, 'LANDING'),
    'handrail-grip': () => R(60, 20, 12, 110, 'poche') + C(110, 75, 9, 'equip') + dimL(72, 75, 101, 75) + T(132, 68, 'CLEAR', 'start') + V(132, 80, 'AT LEAST 50 mm', 'start') + T(66, 14, 'WALL') + T(110, 104, 'HANDRAIL'),
    'handrail-projection': () => R(24, 26, 150, 8, 'poche') + R(24, 116, 150, 8, 'poche') + R(40, 34, 118, 8, 'tint') + ld(100, 38, 120, 66, '') + T(120, 80, 'HANDRAIL MAY TAKE UP') + V(120, 93, 'AT MOST 100 mm OF THE WIDTH'),
    'handrail-strength': () => P('M30 84H230', 'rail') + P('M50 84V130M210 84V130', 'post') + arrow('M130 34V76', 130, 76, 'd') + V(130, 26, '0.9 kN AT ANY POINT') + T(130, 112, 'HANDRAIL'),
    'guard-doors-windows': () => win({sill: '900 mm', sl: 'NO GUARD IF OVER', name: 'FLOOR'}),
    'guard-openings-industrial': () => P('M20 28H150M20 122H150', 'rail') + P('M30 28V134M140 28V134', 'post') + C(85, 75, 44, 'ballc') + V(85, 79, '535 mm') + T(206, 60, ['TOP RAIL AND', 'LOWER RAILS']) + T(206, 96, ['BALL MUST', 'NOT PASS']),
    'guard-openings-optional': () => ball('100 mm', 'GAPS UNDER 100 mm, OR 200 mm AND MORE'),
    'guard-loads': () => R(16, 104, 130, 9, 'poche') + P('M26 104V44M140 104V44', 'post') + P('M26 44H140', 'rail') + P([39, 52, 65, 78, 91, 104, 117, 129].map(x => `M${x} 104V44`).join(''), 'bal') + arrow('M230 44H152', 152, 44, 'l') + V(200, 34, '0.5 TO 0.75 kN/m') + T(200, 60, 'PUSH ON THE TOP'),
    'guard-garage-floor': () => guard('1 070 mm', 'GUARD AT THE EDGE', 'AT LEAST', 'CURB 140 mm HIGH'),
    'bedroom-escape': () => R(60, 34, 140, 86, 'wall') + P('M110 34H150', 'win') + arrow('M130 80V12', 130, 12, 'u') + T(130, 100, 'BEDROOM') + T(190, 22, 'OUTSIDE') + T(130, 138, 'A WINDOW OR DOOR THAT OPENS FROM INSIDE'),
    'glass-pane-size': () => win({a: ['4 mm GLASS', 'UP TO', '1.47 m²'], name: ['LOW-WIND', 'AREA']}),
    'garage-foundation': () => stack([{n: 'SMALL DETACHED GARAGE', c: 'opening', h: 40}, {n: 'CONCRETE SLAB, 100 mm', c: 'poche', h: 14}, {n: 'GROUND', c: 'soil', h: 30}]),
    'garage-columns': () => R(105, 60, 50, 50, 'wood') + ext('M105 56V40M155 56V40') + dH(105, 155, 44, 'WOOD POST', '89 × 89 mm') + T(130, 130, 'CARPORT COLUMN (PLAN)'),
    'garage-anchorage': () => R(40, 96, 180, 16, 'poche') + R(110, 20, 40, 76, 'wood') + P('M130 82V106', 'beam') + arrow('M196 80V36', 196, 36, 'u') + T(196, 94, 'WIND') + ld(130, 104, 70, 124, 'ANCHOR', 'middle') + T(84, 56, 'WALL', 'end') + T(200, 128, 'FOUNDATION'),
    'garage-soil-movement': () => R(20, 80, 100, 12, 'poche') + R(124, 80, 116, 12, 'poche') + R(20, 92, 220, 40, 'soil') + T(70, 72, 'HOUSE SLAB') + T(182, 72, 'GARAGE SLAB') + ld(122, 80, 122, 46, 'JOINT', 'middle'),
    'structure-decks-attics': () => R(40, 76, 180, 10, 'wood') + P('M60 86V136M200 86V136', 'post') + [80, 130, 180].map(x => arrow(`M${x} 40V70`, x, 70, 'd')).join('') + V(130, 28, 'SNOW LOAD, OR 1.9 kPa IF MORE') + T(130, 110, 'DECK OR BALCONY'),
    'structure-deflection': () => P('M30 56Q130 96 230 56', 'wall') + P('M30 56H230', 'nline') + P('M22 70L30 56L38 70ZM222 70L230 56L238 70Z', 'equip') + dimL(130, 56, 130, 76) + T(130, 104, 'SAG UNDER LOAD, FLOORS') + V(130, 118, 'AT MOST 1/360 OF THE SPAN'),
    'structure-retaining-walls': () => R(142, 20, 98, 124, 'soil') + R(120, 20, 22, 124, 'poche') + arrow('M210 60H150', 150, 60, 'l') + arrow('M210 104H150', 150, 104, 'l') + T(196, 40, 'SOIL') + T(64, 76, ['WALL HOLDS', 'THE PUSH']),
    'structure-light-frame-limits': () => spacing('600 mm', 'FRAMING MEMBER', 'LIGHT FRAME'),
    // ---- ways out
    'exits-one': () => room([[178, 46, 'v']], 'ONE STOREY', ['ONE EXIT IF NO MORE THAN 60 PEOPLE', 'AND THE FLOOR IS SMALL ENOUGH']),
    'suite-way-out': () => R(20, 60, 220, 26, 'wall') + T(130, 77, 'PUBLIC CORRIDOR') + [30, 100, 170].map(x => R(x, 14, 60, 46, 'wall') + R(x + 20, 57, 20, 6, 'exit') + T(x + 30, 40, 'SUITE')).join('') + T(130, 110, 'EVERY SUITE HAS A DOOR TO THE CORRIDOR,') + T(130, 123, 'AN OUTSIDE PASSAGE OR STRAIGHT OUTSIDE'),
    'home-travel-limit': () => R(40, 10, 110, 124, 'wall') + P('M40 52H150M40 94H150', 'flr') + R(147, 64, 6, 28, 'exit') + arrow('M96 30V72', 96, 72, 'd') + T(96, 122, 'HOME') + T(206, 60, ['AT MOST ONE', 'STOREY UP', 'OR DOWN', 'TO THE DOOR']),
    'apartment-two-ways': () => R(20, 60, 220, 26, 'wall') + R(100, 14, 60, 46, 'wall') + R(120, 57, 20, 6, 'exit') + T(130, 40, 'APARTMENT') + arrow('M124 73H36', 36, 73, 'l') + arrow('M136 73H224', 224, 73, 'r') + R(17, 62, 6, 22, 'exit') + R(237, 62, 6, 22, 'exit') + T(130, 110, 'TWO EXITS, IN OPPOSITE DIRECTIONS'),
    'apartment-second-exit': () => R(70, 14, 100, 70, 'wall') + R(167, 38, 6, 22, 'exit') + R(67, 38, 6, 22, 'exit') + T(120, 53, 'APARTMENT') + T(216, 46, ['DOOR TO A', 'SHARED STAIR']) + T(34, 40, ['OWN', 'SECOND', 'EXIT']) + T(130, 108, 'A DOOR ONTO A SHARED STAIR OR A ONE-EXIT') + T(130, 121, 'CORRIDOR NEEDS A SECOND WAY OUT'),
    'exit-types': () => R(16, 30, 56, 56, 'wall') + R(69, 46, 6, 22, 'exit') + T(44, 106, ['DOOR', 'OUTSIDE']) + P('M100 86H114V72H128V58H142V44H156', 'wall') + T(128, 106, ['STAIR', 'OR RAMP']) + P('M212 20V90', 'firewall') + R(208, 44, 8, 22, 'exit') + T(212, 106, ['DOOR THROUGH', 'A FIRE WALL']),
    'exit-only-for-exiting': () => R(24, 26, 212, 8, 'poche') + R(24, 116, 212, 8, 'poche') + arrow('M40 75H214', 214, 75, 'r') + T(130, 58, 'EXIT: NO STORAGE, NO OTHER USE') + T(130, 100, 'ONLY FOR GETTING OUT'),
    'no-elevator-exit': () => R(40, 14, 60, 110, 'wall') + R(54, 60, 32, 40, 'equip') + P('M70 14V60', 'leader') + T(70, 140, 'ELEVATOR') + T(176, 60, ['NEVER COUNTS', 'AS A REQUIRED', 'WAY OUT']),
    'principal-entrance': () => doorE(['MAIN ENTRANCE', 'DOOR MEETS THE', 'EXIT DOOR RULES'], '', 'ENTRANCE'),
    'roof-egress': () => R(40, 60, 180, 70, 'wall') + P('M30 60H230', 'rail') + [70, 100, 130, 160, 190].map(x => C(x, 48, 5, 'person')).join('') + R(37, 34, 6, 26, 'exit') + R(217, 34, 6, 26, 'exit') + T(130, 20, 'ROOF USED BY MORE THAN 60 PEOPLE') + T(130, 100, '2 WAYS OUT, FAR APART'),
    'second-door': () => room([[37, 26, 'v'], [187, 68, 'v']], 'LARGE ROOM', ['2 DOORS OUT, PLACED SO ONE FIRE', 'CANNOT BLOCK BOTH']),
    'independent-exit': () => R(20, 30, 100, 70, 'wall') + R(120, 30, 100, 70, 'wall') + T(70, 60, 'SUITE') + T(170, 60, ['ANOTHER', 'SUITE']) + arrow('M70 80V132', 70, 132, 'd') + R(59, 97, 22, 6, 'exit') + T(170, 120, ['WAY OUT NEVER PASSES', 'THROUGH ANOTHER SUITE']),
    'room-travel-distance': () => path('TO THE DOOR', 'FARTHEST POINT').replace('x="100" y="88"', 'x="100" y="40"').replace('x="100" y="112"', 'x="100" y="54"'),
    'travel-measure': () => path('ALONG THE REAL PATH', 'WALKING DISTANCE').replace('x="100" y="88"', 'x="100" y="40"').replace('x="100" y="112"', 'x="100" y="54"'),
    'exit-half-width': () => R(40, 16, 180, 84, 'wall') + R(37, 44, 6, 28, 'exit') + R(217, 44, 6, 28, 'exit') + T(130, 54, 'FLOOR WITH 2 EXITS') + T(130, 70, 'EACH COUNTS FOR') + V(130, 84, 'AT MOST HALF THE WIDTH') + T(130, 122, 'IF ONE IS BLOCKED, THE OTHER STILL WORKS'),
    'exit-lobby': () => P('M10 120H250', 'grade') + R(30, 60, 120, 60, 'wall') + T(110, 80, 'LOBBY') + R(147, 88, 6, 30, 'exit') + P('M50 60V20H80V60', 'wall') + T(65, 14, 'EXIT STAIR') + arrow('M65 54V104H140', 140, 104, 'r') + dHb(30, 150, 128, '', 'AT MOST 15 m TO OUTDOORS') + T(204, 60, ['ONLY ONE EXIT', 'MAY PASS', 'THROUGH']),
    'mezzanine-egress': () => R(30, 14, 150, 110, 'wall') + P('M30 64H110', 'flr') + T(70, 44, 'MEZZANINE') + T(80, 100, 'ROOM BELOW') + R(177, 96, 6, 26, 'exit') + arrow('M116 60V110H170', 170, 110, 'r') + T(220, 40, ['OPEN,', '60 PEOPLE', 'OR FEWER:', 'WAY OUT', 'THROUGH', 'THE ROOM']),
    'door-swing-type': () => door('', ['EXIT DOOR'], 'A HINGED DOOR'),
    'door-hardware': () => doorE(['OPENS FROM INSIDE', 'WITHOUT A KEY,', 'TOOL OR', 'SPECIAL KNOWLEDGE'], '', 'EXIT DOOR'),
    'door-force': () => doorE(['ONCE UNLATCHED,', 'A PUSH OF'], 'AT MOST 90 N', 'EXIT DOOR'),
    'door-obstruction': () => R(24, 20, 190, 8, 'poche') + R(24, 122, 190, 8, 'poche') + P('M80 34H140', 'leaf') + C(80, 31, 2, 'dot') + ext('M150 28H190M150 37H190') + ld(184, 32, 200, 50, '') + T(130, 66, 'A FULLY OPEN DOOR TAKES') + V(130, 80, 'AT MOST 100 mm OF THE WIDTH') + T(130, 106, 'CORRIDOR (PLAN)'),
    // ---- fire
    'floor-fire-rating-houses': () => over('HOME', 'SAME HOME', ['NO RATED', 'FLOOR', 'NEEDED'], 'flr'),
    'one-home-in-industrial': () => R(30, 20, 200, 90, 'wall') + R(170, 20, 60, 44, 'tint') + T(200, 46, 'HOME') + T(100, 70, ['MEDIUM-HAZARD', 'INDUSTRIAL']) + T(130, 130, 'ONE RESIDENTIAL SUITE AT MOST'),
    'smoke-alarms-where': () => alarm(['SMOKE ALARM', 'IN EVERY HOME AND EVERY', 'SLEEPING ROOM OUTSIDE HOMES']),
    'smoke-alarms-power': () => alarm(['WIRED TO A CIRCUIT WITH NO SWITCH', 'BATTERY BACKUP:'], '7 DAYS, THEN 4 MINUTES OF ALARM'),
    'smoke-alarms-power-off-grid': () => alarm(['NO ELECTRICAL POWER IN THE BUILDING:', 'BATTERY-ONLY ALARMS ALLOWED']),
    'smoke-alarms-linked': () => R(24, 20, 212, 8, 'poche') + [60, 130, 200].map(x => R(x - 12, 28, 24, 8, 'equip') + P(`M${x - 14} 44Q${x} 56 ${x + 14} 44`, 'flow')).join('') + P('M60 16H200', 'leader') + T(130, 84, 'ONE GOES OFF, ALL GO OFF') + T(130, 100, 'ALARMS IN A HOME ARE LINKED'),
    'smoke-alarm-sound': () => alarm(['3 BEEPS, PAUSE, 3 BEEPS', 'THE STANDARD FIRE PATTERN']),
    'smoke-alarm-hush': () => alarm(['HUSH BUTTON SILENCES FOR'], 'UP TO 10 MINUTES'),
    'smoke-alarm-instructions': () => alarm(['MAINTENANCE INSTRUCTIONS POSTED', 'WHERE OCCUPANTS CAN FIND THEM']),
    'home-warning-system': () => alarm(['MONITORED HOME FIRE WARNING SYSTEM', 'MAY REPLACE SMOKE ALARMS']),
    'sprinkler-roof-waiver': () => P('M20 40H240', 'wall') + [70, 130, 190].map(x => P(`M${x} 40V52`, 'leader') + C(x, 55, 3, 'dot') + P(`M${x - 12} 74L${x} 60L${x + 12} 74`, 'flow')).join('') + T(130, 26, 'ROOF') + T(130, 100, 'SUPERVISED SPRINKLERS THAT CALL') + T(130, 113, 'THE FIRE DEPARTMENT:') + V(130, 128, 'NO ROOF RATING NEEDED'),
    'supports-rating': () => R(30, 30, 200, 12, 'poche') + R(50, 42, 14, 90, 'poche') + R(196, 42, 14, 90, 'poche') + T(130, 22, 'RATED FLOOR OR ROOF') + T(130, 84, ['SUPPORTS NEED', 'AT LEAST THE', 'SAME RATING']),
    'noncombustible-support': () => R(30, 30, 200, 12, 'poche') + R(50, 42, 14, 90, 'poche') + R(196, 42, 14, 90, 'poche') + T(130, 22, 'NON-COMBUSTIBLE RATED ASSEMBLY') + T(130, 84, ['SITS ON', 'NON-COMBUSTIBLE', 'SUPPORTS']),
    'mezzanine-rating': () => R(20, 14, 140, 110, 'wall') + P('M20 64H110', 'firewall') + T(65, 44, 'MEZZANINE') + T(80, 100, 'ROOM BELOW') + T(208, 46, ['RATED LIKE', 'ANY FLOOR', 'IF IT COUNTS', 'AS A STOREY']),
    'roof-deck-rating': () => R(40, 60, 180, 70, 'wall') + P('M40 60H220', 'firewall') + P('M30 40H230', 'rail') + P('M40 40V60M220 40V60', 'post') + [100, 130, 160].map(x => C(x, 50, 5, 'person')).join('') + T(130, 26, 'ROOF DECK OR TERRACE') + T(130, 100, 'RATED LIKE A FLOOR'),
    'passage-floor-rating': () => sepF('45 MIN', 'OUTDOOR PASSAGE', 'BELOW', 'PASSAGE FLOOR'),
    'exit-stair-outdoor-openings': () => P('M20 136H240', 'grade') + R(20, 16, 90, 120, 'wall') + R(40, 70, 34, 30, 'opening') + P('M126 136H150V112H174V88H198V64H222', 'wall') + dH(74, 126, 60, '', '') + V(100, 52, '3 m') + T(186, 24, ['WINDOW WITHIN 3 m:', 'WIRED GLASS', 'OR GLASS BLOCK']) + T(57, 118, 'WINDOW'),
    'exit-wall-openings': () => P('M30 20V100H130', 'wall') + P('M130 100L200 30', 'wall') + P('M60 100H96', 'win') + P('M150 80L174 56', 'win') + T(84, 60, ['INSIDE ANGLE', 'UNDER 135°']) + T(130, 124, 'WINDOWS WITHIN 3 m: WIRED GLASS') + T(130, 137, 'OR GLASS BLOCK') + T(214, 70, ['EXIT', 'STAIR']),
    'exit-projections': () => corr('', ['EXIT', 'NOTHING STICKS', 'INTO THE WIDTH'], 'REQUIRED WIDTH'),
    'exit-mirrors': () => doorE(['NO MIRRORS OR', 'CURTAINS OVER', 'EXIT DOORS'], '', 'EXIT DOOR'),
    'exit-no-appliances': () => R(24, 26, 212, 8, 'poche') + R(24, 116, 212, 8, 'poche') + arrow('M40 96H214', 214, 96, 'r') + T(130, 56, 'NO FURNACE, WATER HEATER OR FIREPLACE') + T(130, 70, 'IN AN EXIT OR ITS CORRIDOR'),
    'exit-not-over-boilers': () => over('EXIT', ['HIGH-PRESSURE', 'BOILER ROOM'], ['EXIT NEVER', 'ABOVE OR', 'BELOW IT']),
    'exit-no-side-rooms': () => R(24, 60, 212, 30, 'wall') + T(130, 79, 'EXIT') + R(60, 14, 70, 46, 'wall') + T(95, 40, 'STORAGE') + T(190, 30, ['NO DOOR', 'STRAIGHT INTO', 'THE EXIT']) + T(130, 114, 'STORAGE, WASHROOMS AND SERVICE ROOMS') + T(130, 127, 'OPEN ELSEWHERE'),
    'exit-visible': () => doorE(['EXIT EASY TO SEE', 'OR CLEARLY MARKED'], '', 'EXIT DOOR'),
    'stair-past-exit': () => P('M20 60H100', 'grade') + P('M100 60H116V46H132V32H148V18H164', 'wall') + P('M100 60H116V74H132V88H148V102H164', 'wall') + R(94, 30, 6, 30, 'exit') + T(54, 50, 'WAY OUT') + T(206, 80, ['MARK THE', 'PART THAT', 'GOES ON DOWN']),
    'commercial-kitchen': () => R(60, 96, 80, 34, 'equip') + T(100, 117, 'COOKING') + P('M50 70H150L130 46H70Z', 'wall') + P('M100 46V14H200', 'wall') + arrow('M100 90V56', 100, 56, 'u') + T(204, 60, ['HOOD AND', 'EXHAUST FOR', 'GREASY VAPOUR']),
    'fire-from-which-side': () => R(40, 30, 180, 10, 'poche') + [80, 130, 180].map(x => arrow(`M${x} 100V50`, x, 50, 'u')).join('') + T(130, 20, 'FLOOR, ROOF OR CEILING') + T(130, 122, 'RATED FOR FIRE FROM BELOW'),
    'ceiling-tile-clips': () => P('M20 40H240', 'leader') + [50, 110, 170].map(x => R(x, 40, 56, 6, 'poche') + P(`M${x} 30V40`, 'leader')).join('') + T(130, 20, 'CEILING GRID') + arrow('M130 110V56', 130, 56, 'u') + T(130, 128, 'CLIP THE TILES SO FIRE CANNOT LIFT THEM'),
    'stacked-mezzanine': () => R(30, 14, 200, 120, 'wall') + P('M30 54H130M30 94H150', 'flr') + T(80, 38, '2ND MEZZANINE') + T(90, 78, '1ST MEZZANINE') + T(186, 60, ['EACH LEVEL', 'ABOVE THE', 'FIRST IS', 'A STOREY']),
    'basement-garage-separate': () => sepF('2 HOURS', 'BUILDING ABOVE', 'PARKING BASEMENT', 'FLOOR BETWEEN'),
    'rooftop-enclosures': () => P('M20 136H240', 'grade') + R(50, 60, 140, 76, 'wall') + P('M50 98H190', 'flr') + R(100, 34, 40, 26, 'equip') + T(204, 40, ['ROOFTOP ROOM:', 'NOT A STOREY'], 'start', 'lb') ,
    'membrane-openings': () => R(40, 40, 180, 12, 'poche') + R(110, 36, 30, 20, 'equip') + T(130, 26, 'RATED CEILING OR WALL') + T(130, 86, 'NO OPENINGS UNLESS TESTED WITH THEM') + T(130, 102, 'OR A PERMITTED ELECTRICAL BOX'),
    'heavy-timber': () => R(40, 30, 180, 30, 'wood') + R(60, 60, 30, 76, 'wood') + R(170, 60, 30, 76, 'wood') + T(130, 20, 'HEAVY TIMBER') + T(130, 96, 'COUNTS AS') + V(130, 110, '45 MINUTES'),
    'separation-continuous': () => sep('', 'ROOM', 'ROOM', 'CONTINUOUS: NO GAPS AROUND IT'),
    'separation-closures': () => R(20, 14, 220, 92, 'wall') + P('M130 14V46M130 74V106', 'firewall') + R(126, 46, 8, 28, 'exit') + T(75, 64, 'ROOM') + T(185, 64, 'ROOM') + T(130, 128, 'OPENINGS NEED A RATED DOOR OR DAMPER'),
    'floors-are-separations': () => sepF('', 'SUITE', 'SUITE', 'EVERY FLOOR'),
    'pipe-penetrations': () => thru('PLASTIC PIPE', 'TESTED FIRESTOP'),
    'outlet-boxes': () => R(70, 10, 12, 130, 'poche') + R(82, 60, 18, 26, 'equip') + ld(91, 73, 126, 50, '') + T(130, 48, ['ELECTRICAL BOX', 'IN A RATED WALL:', 'FIRESTOP, UNLESS A', 'SMALL METAL BOX'], 'start') + T(36, 76, ['RATED', 'WALL']),
    'collapse': () => R(120, 10, 20, 130, 'poche') + R(140, 60, 90, 12, 'wood') + T(70, 60, ['MASONRY', 'SEPARATION']) + T(190, 96, ['WOOD FRAMING', 'FALLS AWAY', 'WITHOUT', 'PULLING IT DOWN']),
    'beam-pockets': () => R(100, 10, 50, 130, 'poche') + R(124, 60, 110, 20, 'wood') + ext('M100 50V36M124 50V36') + dH(100, 124, 40, '', '') + T(50, 66, ['THICKNESS', 'LEFT BEHIND', 'THE POCKET', 'STILL ENOUGH']) + T(200, 100, 'BEAM'),
    'attic-above-separation': () => P('M30 60L130 14L230 60', 'wall') + R(30, 60, 200, 70, 'wall') + P('M130 14V130', 'firewall') + T(80, 100, 'SUITE') + T(180, 100, 'SUITE') + T(130, 146, 'SEPARATION CARRIES UP THROUGH THE ATTIC'),
    'floor-edges': () => R(40, 10, 150, 124, 'wall') + P('M40 70H140', 'firewall') + P('M140 10V134', 'firewall') + T(90, 44, 'FLOOR') + T(165, 76, 'SHAFT') + T(224, 60, ['FLOOR', 'ENDS AT', 'A RATED', 'WALL']),
    'soffits': () => R(30, 60, 150, 76, 'wall') + R(80, 84, 40, 34, 'opening') + P('M20 60H200', 'wall') + P('M180 60H240V50H20', 'wall') + ld(210, 60, 210, 90, '') + T(214, 104, ['SOFFIT:', 'NO VENTS,', 'LINED']) + T(100, 40, 'WITHIN 2.5 m ABOVE A WINDOW'),
    'shared-exhaust-duct': () => R(110, 30, 30, 106, 'pipe') + R(108, 18, 34, 12, 'equip') + arrow('M125 120V44', 125, 44, 'u') + T(150, 14, 'FAN AT THE OUTLET', 'start') + T(200, 80, ['SHARED DUCT', 'UNDER SUCTION']) + T(54, 80, ['SUITES', 'CONNECT']),
    'central-vacuum-one-suite': () => R(30, 30, 200, 80, 'wall') + R(50, 76, 24, 26, 'equip') + P('M74 88H200V50', 'pipeline') + T(130, 60, 'ONE SUITE') + T(130, 130, 'A CENTRAL VACUUM SERVES ONE SUITE ONLY'),
    'solid-wood-door': () => doorE(['SOLID-CORE', 'WOOD DOOR'], '45 mm THICK', '20 MINUTE DOOR'),
    'wood-door-frame': () => doorE(['WOOD FRAME'], 'AT LEAST 38 mm THICK', '20 MINUTE DOOR'),
    'fire-door-egress': () => doorE(['A FIRE DOOR ON', 'AN EXIT ALSO', 'MEETS THE EXIT', 'DOOR RULES'], '', 'FIRE DOOR'),
    'wired-glass-closure': () => pane(['WIRED GLASS', '6 mm THICK,', 'EACH PANE'], 'UP TO 0.8 m²'),
    'steel-door-frames': () => doorE(['STEEL FRAME AND', 'ANCHORS TO THE', 'FIRE DOOR FRAME', 'STANDARD'], '', 'FIRE DOOR'),
    'glass-block-closure': () => pane(['GLASS BLOCK', 'IN A WALL RATED'], '1 HOUR OR LESS'),
    'fire-door-latch': () => doorE(['EVERY SWINGING', 'FIRE DOOR', 'HAS A LATCH'], '', 'FIRE DOOR'),
    'hold-open': () => doorE(['HELD OPEN ONLY', 'BY A DEVICE THAT', 'LETS GO WHEN', 'SMOKE IS SENSED'], '', 'FIRE DOOR'),
    'door-stops': () => R(20, 20, 8, 110, 'poche') + P('M28 34H100', 'leaf') + C(104, 30, 4, 'dot') + ld(104, 30, 150, 60, 'DOOR STOP') + T(150, 100, ['KEEPS THE DOOR', 'OFF THE RATED WALL']),
    'ceiling-flaps': () => R(40, 40, 180, 10, 'poche') + R(110, 20, 40, 20, 'pipe') + P('M112 52H148', 'firewall') + T(130, 80, 'FIRE FLAP AT A DUCT OPENING') + T(130, 94, 'IN A RATED CEILING') + T(130, 14, 'DUCT'),
    'fire-blocks-where': () => cavity(['FIRE BLOCK WHERE', 'WALL CAVITY MEETS', 'FLOOR OR CEILING']),
    'fire-block-materials': () => cavity(['FIRE BLOCK STOPS', 'FLAMES FOR'], '15 MINUTES'),
    'fire-block-penetrations': () => cavity(['SEAL AROUND PIPES', 'AND CABLES THROUGH', 'A FIRE BLOCK']),
    'flame-spread-general': () => R(40, 20, 180, 80, 'wall') + R(40, 20, 180, 6, 'tint') + R(40, 20, 6, 80, 'tint') + T(130, 56, 'WALLS AND CEILINGS') + V(130, 72, 'FLAME SPREAD 150 OR LESS') + T(130, 122, 'ROOM (SECTION)'),
    'flame-spread-outdoor-passage': () => corr('25 OR LESS', ['OUTDOOR', 'PASSAGE'], 'FLAME SPREAD'),
    'bathroom-finishes': () => R(40, 20, 180, 80, 'wall') + R(40, 20, 180, 6, 'tint') + R(40, 20, 6, 80, 'tint') + T(130, 56, 'BATHROOM IN A HOME') + V(130, 72, 'FLAME SPREAD UP TO 200') + T(130, 122, 'ROOM (SECTION)'),
    'light-lenses': () => R(24, 26, 212, 8, 'poche') + R(100, 34, 60, 10, 'opening') + arrow('M130 50V88', 130, 88, 'd') + T(130, 108, 'PLASTIC LENS MUST FALL OUT') + T(130, 121, 'BEFORE IT BURNS'),
    'alarm-firewall-door': () => sep('', 'BUILDING', 'BUILDING', 'DOOR IN THE FIREWALL: ONE BUILDING FOR ALARMS'),
    'detectors-where': () => alarm(['SMOKE DETECTORS IN PUBLIC', 'CORRIDORS AND EVERY EXIT STAIR']),
    'duct-smoke-detectors': () => R(30, 50, 200, 24, 'pipe') + R(118, 40, 24, 10, 'equip') + arrow('M50 62H200', 200, 62, 'r') + T(130, 30, 'SMOKE DETECTOR IN THE DUCT') + T(130, 100, 'AIR SYSTEM SERVING MORE THAN') + T(130, 113, 'ONE SUITE OR STOREY'),
    'vacuum-shutdown': () => R(50, 60, 30, 40, 'equip') + P('M80 80H210', 'pipeline') + T(65, 116, 'VACUUM') + T(160, 50, ['SHUTS OFF WHEN', 'THE FIRE ALARM', 'SOUNDS']),
    'open-garage-no-alarm': () => P('M20 130H240', 'grade') + P('M40 130V50H220V130M40 90H220', 'wall') + T(130, 76, 'OPEN-AIR PARKING') + T(130, 116, 'NO FIRE ALARM NEEDED'),
    'extinguishers': () => R(60, 14, 10, 124, 'poche') + R(84, 60, 18, 46, 'equip') + P('M93 60V50H104', 'leader') + T(176, 66, ['PORTABLE FIRE', 'EXTINGUISHERS', 'IN ALL BUILDINGS,', 'NOT INSIDE HOMES']),
    'freeze-protect-fire': () => R(30, 60, 200, 12, 'insulpipe') + R(40, 63, 180, 6, 'pipe') + T(130, 40, 'SPRINKLER PIPE IN AN UNHEATED AREA') + T(130, 100, 'PROTECTED FROM FREEZING'),
    'camps-walkways': () => apart('45 MIN SEPARATION', 'CAMP', 'CAMP', 'WOOD WALKWAY:'),
    'camps-finishes': () => pct(.9, ['90% OF WALLS AND CEILINGS', 'FLAME SPREAD 25'], 'CAMP CORRIDOR'),
    'camps-detectors': () => alarm(['CAMP SLEEPING MORE THAN 10:', 'SMOKE DETECTORS IN CORRIDORS']),
    'camps-extinguishers': () => R(60, 14, 10, 124, 'poche') + R(84, 60, 18, 46, 'equip') + P('M93 60V50H104', 'leader') + T(176, 72, ['EXTINGUISHERS', 'IN EACH CAMP', 'BUILDING']),
    'camps-hoses': () => R(40, 30, 40, 60, 'equip') + C(60, 60, 14, 'wall') + P('M74 60Q130 110 220 70', 'pipeline') + T(160, 30, 'CAMP SLEEPING MORE THAN 30') + T(150, 124, 'HOSE STATIONS NEAR EXITS,') + V(150, 138, 'HOSE AT LEAST 19 mm'),
    // ---- stairs, glass, windows, garages
    'landing-size': () => R(24, 26, 150, 8, 'poche') + R(24, 116, 150, 8, 'poche') + P([34, 50, 66].map(x => `M${x} 34V116`).join(''), 'flr') + R(82, 34, 82, 82, 'tint') + T(123, 72, 'LANDING') + T(214, 60, ['AS WIDE', 'AND AS LONG', 'AS THE STAIR']),
    'stair-shapes': () => P([30, 42, 54, 66].map(x => `M${x} 40V90`).join(''), 'flr') + R(22, 40, 54, 50, 'wall') + T(49, 108, 'STRAIGHT') + P('M100 90A50 50 0 0 1 150 40', 'wall') + P('M120 90A30 30 0 0 1 150 60', 'wall') + P('M103 72L122 80M115 54L130 67M134 43L140 62', 'flr') + T(128, 108, 'CURVED') + C(210, 65, 26, 'wall') + C(210, 65, 4, 'poche') + P('M210 39V91M184 65H236M192 47L228 83M228 47L192 83', 'flr') + T(210, 108, 'SPIRAL') + T(130, 134, 'ALLOWED IN ANY BUILDING'),
    'stair-mixed-treads': () => P('M30 120H110M30 120V40', 'wall') + P('M30 120L99 80M30 120L70 51', 'flr') + P('M110 40V120M130 40V120M150 40V120', 'flr') + R(110, 40, 60, 80, 'wall') + T(206, 70, ['SAME RUN ON', 'EVERY TREAD,', 'MEASURED', '300 mm IN']),
    'handrail-tapered': () => P('M30 130H150M30 130V10', 'wall') + P('M30 130L134 70M30 130L90 26', 'flr') + P('M150 130A120 120 0 0 0 30 10', 'flr') + P('M44 124A14 14 0 0 0 36 116', 'rail') + T(204, 60, ['HANDRAIL', 'ALONG THE', 'NARROW END']) + T(204, 134, 'TAPERED TREADS'),
    'riser-sloped-ground': () => P('M20 136L240 118', 'grade') + P('M60 133V100H110V70H160V40H210', 'wall') + T(190, 84, ['BOTTOM RISER', 'MAY VARY BY']) + V(190, 110, '1 IN 12') + T(60, 60, 'DRIVEWAY'),
    'guard-glazing': () => win({sill: '1 070 mm', sl: 'GLASS LOWER THAN', name: ['LANDING', 'NEEDS A GUARD']}),
    'guard-glass-type': () => guard('', 'GUARD', '') + T(200, 60, ['GLASS IN A GUARD:', 'LAMINATED,', 'TEMPERED', 'OR WIRED']),
    'door-forced-entry': () => doorE(['SOLID WOOD', 'AT LEAST 45 mm,', 'WITH A DEADBOLT'], '', 'DOOR INTO A HOME'),
    'window-condensation': () => R(120, 14, 6, 120, 'opening') + T(60, 60, ['COLD', 'OUTSIDE']) + T(190, 54, ['INSIDE FACE', 'STAYS WARM:', 'LITTLE', 'CONDENSATION']),
    'window-standard': () => win({a: ['TESTED', 'AND', 'LABELLED'], name: ['FACTORY', 'WINDOW']}),
    'window-install': () => R(40, 20, 16, 110, 'wood') + R(56, 30, 70, 90, 'opening') + P('M56 30H126', 'vb') + ld(90, 30, 150, 40, '') + T(154, 38, ['FLASH AND SEAL', 'THE ROUGH', 'OPENING'], 'start') + T(91, 80, 'WINDOW'),
    'window-seal-flash': () => R(60, 60, 90, 70, 'opening') + P('M50 60H160L166 68', 'vb') + T(105, 100, 'WINDOW') + ld(140, 60, 180, 36, '') + T(184, 34, ['FLASHING', 'OVER THE', 'OPENING'], 'start'),
    'garage-drainage': () => P('M10 110L80 100H180L250 110', 'grade') + R(80, 50, 100, 50, 'wall') + T(130, 80, 'GARAGE') + arrow('M70 96L24 104', 24, 104, 'l') + arrow('M190 96L236 104', 236, 104, 'r') + T(130, 130, 'GROUND SLOPES AWAY: NO DRAIN NEEDED'),
    'garage-finish': () => R(40, 20, 12, 110, 'wood') + P('M52 20V130', 'leader') + T(140, 66, ['GARAGE WALL:', 'NO INTERIOR', 'FINISH NEEDED']),
    // ---- systems: plumbing
    'pipe-corrosion': () => R(20, 40, 220, 70, 'soil') + pipeH('CORROSIVE FILL', ['METAL PIPE COATED WITH', 'A THICK LAYER OF BITUMEN'], '', 'insulpipe') + R(30, 66, 200, 6, 'pipe'),
    'grab-bars': () => R(20, 14, 10, 122, 'poche') + P('M30 50H70V100H30', 'rail') + arrow('M120 75H78', 78, 75, 'l') + N(180, 56, ['GRAB BAR HOLDS', 'A PULL OF'], '1.3 kN ANY WAY'),
    'drinking-water': () => hs('HOME', ['EVERY HOME HAS', 'DRINKABLE WATER']),
    'water-connections': () => R(40, 60, 70, 30, 'equip') + P('M60 60V30H74M90 60V30H76', 'pipeline') + T(52, 24, 'HOT') + T(100, 24, 'COLD') + T(75, 108, 'SINK') + N(186, 50, ['HOT AND COLD WATER', 'TO EVERY SINK,', 'BASIN, TUB', 'AND SHOWER']),
    'hot-water-required': () => tank(['EVERY HOME WITH', 'PIPED WATER HAS', 'HOT WATER']),
    'building-sewer': () => P('M10 60H250', 'grade') + P('M40 60V20H110V60', 'wall') + T(75, 44, 'HOME') + P('M75 60V96L230 110', 'pipeline') + N(170, 80, 'BUILDING SEWER') + N(130, 132, 'TO THE PUBLIC SEWER OR A SEPTIC SYSTEM'),
    'sewage-discharge': () => P('M10 50H250', 'grade') + P('M30 50V16H90V50', 'wall') + T(60, 38, 'HOME') + P('M60 50V90H150', 'pipeline') + R(150, 74, 60, 32, 'equip') + T(180, 94, 'SEPTIC') + N(130, 130, 'NO PUBLIC SEWER: A PRIVATE SEPTIC SYSTEM'),
    'water-heater-supply': () => tank(['BIG ENOUGH', 'FOR THE HOME']),
    'water-heater-install': () => tank(['INSTALLED TO', 'PROVINCIAL RULES', 'OR THE MATCHING', 'CANADIAN CODE']),
    'water-heater-lining': () => tank(['STEEL TANK LINED', 'WITH ZINC, GLASS', 'OR CEMENT']),
    'water-heater-flue': () => tank(['FUEL-BURNING:', 'VENTS INTO A', 'CHIMNEY FLUE']),
    'heating-coils': () => eq('FURNACE', ['NO WATER-HEATING', 'COILS IN THE', 'FLUE OR FIRE BOX']),
    // ---- systems: ventilation
    'vent-required': () => hs(['HOME'], ['SUMMER: WINDOWS', 'OR FANS', 'WINTER: MECHANICAL', 'VENTILATION']),
    'summer-vent': () => win({a: ['OPENS'], name: ['SUMMER', 'AIR']}),
    'window-vent-area': () => win({a: ['OPENABLE', 'AREA'], name: ['0.28 m²', 'PER ROOM']}),
    'summer-fans': () => fan('5 TO 10 L/s', ['ROOM WITH', 'TOO LITTLE', 'WINDOW']),
    'winter-vent-route': () => hs('HOME', ['WINTER VENTILATION', 'BY THE VENTILATION', 'STANDARD OR THE', 'HOUSE RULES']),
    'vent-install': () => eq('FAN', ['MOUNTED ON RUBBER,', 'INSTALLED TO', 'THE MAKER’S', 'INSTRUCTIONS']),
    'vent-with-furnace': () => R(150, 70, 50, 60, 'equip') + T(175, 104, 'FURNACE') + R(30, 84, 120, 16, 'pipe') + T(90, 116, 'RETURN DUCT') + P('M60 84V30H20', 'wall') + arrow('M24 40H52V78', 52, 78, 'd') + T(44, 22, 'OUTDOOR AIR') + dH(60, 150, 70, 'AT LEAST', '3 m'),
    'vent-without-furnace': () => hs('HOME', ['SUPPLY FAN', 'MATCHED WITHIN'], '10% OF THE EXHAUST'),
    'exhaust-only': () => hs(['NO WOOD', 'STOVE'], ['EXHAUST-ONLY', 'FAN ALLOWED', 'ONLY WITH', 'SEALED BURNERS']),
    'makeup-air': () => P('M40 128V62L100 30L160 62V128Z', 'wall') + P('M10 128H250', 'grade') + arrow('M160 80H200', 200, 80, 'r') + arrow('M6 100H34', 34, 100, 'r') + T(100, 92, ['BIG', 'EXHAUST FAN']) + N(214, 100, ['MAKE-UP', 'AIR MUST', 'COME IN']),
    'fan-ratings': () => fan('FLOW, NOISE', ['TESTED', 'FAN'], 'RATED'),
    'vent-ducts': () => P('M20 128V62L80 30L140 62V128Z', 'wall') + P('M10 128H250', 'grade') + P('M80 110V46H160', 'pipeline') + arrow('M150 46H190', 190, 46, 'r') + N(204, 80, ['EXHAUST REACHES', 'OUTDOORS,', 'NEVER AN ATTIC']),
    'hrv': () => eq(['HEAT', 'RECOVERY'], ['ONE VENTILATOR', 'PER SUPPLY AND', 'EXHAUST DUCT']),
    // ---- systems: heating
    'heating-required': () => hs('HEATED', ['HOMES USED IN', 'WINTER NEED', 'HEATING']),
    'heating-control-units': () => R(30, 20, 90, 100, 'wall') + P('M30 70H120', 'flr') + C(100, 44, 6, 'equip') + C(100, 96, 6, 'equip') + T(62, 48, 'HOUSE') + T(62, 100, 'SUITE') + N(190, 56, ['EACH UNIT HAS', 'ITS OWN', 'TEMPERATURE', 'CONTROL']),
    'heating-access': () => eq('FURNACE', ['REACHABLE FOR', 'INSPECTION,', 'REPAIR AND', 'CLEANING']),
    'heating-freeze': () => pipeH('UNHEATED AREA', 'HEATING PARTS PROTECTED FROM FREEZING', '', 'insulpipe'),
    'heating-expansion': () => R(30, 62, 90, 14, 'pipe') + R(140, 62, 90, 14, 'pipe') + P('M120 69Q130 40 140 69', 'pipeline') + N(130, 28, 'ROOM TO EXPAND') + N(130, 106, ['FLUID CAN EXPAND AND CONTRACT']),
    'heating-movement': () => eq('FURNACE', ['IN EARTHQUAKE', 'ZONES, FASTENED', 'SO IT CANNOT', 'SLIDE OR TIP']),
    'no-asbestos': () => ductH('AIR DUCTS AND EQUIPMENT', 'NO ASBESTOS'),
    'garage-contaminants': () => R(20, 30, 100, 80, 'wall') + R(120, 30, 120, 80, 'wall') + T(70, 74, 'GARAGE') + T(180, 74, 'HOME') + P('M120 30V110', 'firewall') + N(130, 130, 'NO DUCT CARRIES GARAGE AIR INTO THE HOME'),
    'heating-size': () => hs('HEAT LOSS', ['HEATING SIZED', 'BY THE HEAT-LOSS', 'CALCULATION']),
    'heating-install-codes': () => eq('BOILER', ['INSTALLED TO', 'PROVINCIAL RULES', 'OR THE MATCHING', 'CANADIAN CODE']),
    'wood-stoves': () => eq(['WOOD', 'STOVE'], ['INSTALLED TO THE', 'SOLID-FUEL CODE,', 'WITH ITS OWN', 'COMBUSTION AIR']),
    'cooling-coil': () => R(40, 60, 50, 70, 'equip') + T(65, 100, 'FURNACE') + R(100, 60, 30, 70, 'tint') + T(115, 100, 'COIL') + N(194, 70, ['COOLING COIL', 'BESIDE, BEFORE', 'OR AFTER', 'THE FURNACE']),
    'venting-appliances': () => P('M20 136H240', 'grade') + R(40, 86, 50, 50, 'equip') + T(65, 116, 'STOVE') + P('M65 86V14', 'pipeline') + arrow('M80 60V22', 80, 22, 'u') + N(180, 60, ['VENTED AS ITS', 'INSTALLATION', 'CODE REQUIRES']),
    'factory-chimneys': () => P('M20 136H240', 'grade') + R(40, 86, 50, 50, 'equip') + T(65, 116, 'STOVE') + R(58, 14, 14, 72, 'pipe') + N(180, 56, ['FACTORY CHIMNEY', 'FOR WOOD: TESTED TO'], '650°C'),
    'heating-design': () => hs('HOME', ['HEATING DESIGNED', 'TO PROVINCIAL', 'RULES OR', 'GOOD PRACTICE']),
    'hydronic': () => R(40, 50, 90, 40, 'equip') + P('M40 100H130', 'pipeline') + P([52, 64, 76, 88, 100, 112].map(x => `M${x} 54V86`).join(''), 'flr') + T(85, 120, 'RADIATOR') + N(194, 60, ['HOT WATER', 'HEATING TO THE', 'HYDRONIC CODE']),
    // ---- systems: ducts
    'duct-materials': () => ductH('STEEL, ALUMINUM, COPPER OR CLAY', 'DUCTS OF NON-COMBUSTIBLE MATERIAL'),
    'duct-tape': () => R(30, 54, 200, 28, 'pipe') + R(120, 50, 16, 36, 'tint') + N(130, 34, 'DUCT TAPE') + N(130, 106, 'MUST PASS THE FABRIC FLAME TEST'),
    'duct-insulation': () => R(30, 48, 200, 40, 'insul') + R(30, 54, 200, 28, 'pipe') + N(130, 34, 'DUCT WRAP') + N(130, 108, ['NON-COMBUSTIBLE WHERE HOTTER THAN'], '120°C'),
    'duct-thickness': () => C(70, 68, 34, 'wall') + ext('M36 110V124M104 110V124') + dHb(36, 104, 118, '', 'UP TO 125 mm') + N(186, 52, ['ROUND STEEL DUCT', 'AT LEAST'], '0.254 mm THICK'),
    'duct-construction': () => R(20, 60, 220, 12, 'wood') + R(110, 20, 40, 100, 'pipe') + R(104, 58, 6, 16, 'collar') + R(150, 58, 6, 16, 'collar') + ld(153, 66, 180, 40, '') + T(184, 34, ['FIRESTOP', 'THE GAP'], 'start') + T(50, 52, 'FLOOR'),
    'duct-installation': () => R(20, 20, 220, 10, 'wood') + P('M70 30V64M190 30V64', 'leader') + R(40, 64, 180, 24, 'pipe') + T(130, 14, 'JOIST') + N(130, 112, ['SUPPORTED AGAINST SAGGING,', 'JOINTS SEALED IN UNHEATED SPACE']),
    'duct-clearances': () => clr('', ['FURNACE', 'PLENUM'], 'WOOD', 'KEEP CLEAR'),
    'duct-dampers': () => R(30, 54, 200, 28, 'pipe') + P('M120 56L140 80', 'firewall') + C(130, 68, 2.5, 'dot') + N(130, 34, 'ADJUSTABLE DAMPER') + N(130, 106, 'ON EACH BRANCH SUPPLY DUCT'),
    'return-inlets': () => R(30, 14, 110, 120, 'wall') + P('M30 74H140', 'flr') + R(34, 54, 18, 12, 'equip') + R(34, 114, 18, 12, 'equip') + N(190, 56, ['AT LEAST ONE', 'RETURN GRILLE', 'ON EACH FLOOR']),
    'return-system': () => R(170, 50, 50, 80, 'equip') + T(195, 94, 'FURNACE') + R(30, 96, 140, 18, 'pipe') + arrow('M40 105H160', 160, 105, 'r') + N(100, 50, ['RETURN DUCTS CARRY', 'ALL THE SUPPLY AIR BACK']),
    'filters': () => R(30, 54, 200, 28, 'pipe') + R(120, 50, 8, 36, 'tint') + arrow('M40 68H110', 110, 68, 'r') + N(130, 34, 'AIR FILTER') + N(130, 106, 'RATED CLASS 2'),
    'radiators': () => R(30, 14, 12, 122, 'wood') + R(42, 30, 6, 90, 'poche') + R(52, 50, 60, 50, 'equip') + P([62, 72, 82, 92, 102].map(x => `M${x} 54V96`).join(''), 'flr') + ld(45, 40, 130, 30, '') + T(134, 32, ['NON-COMBUSTIBLE', 'BACKING'], 'start') + N(190, 86, ['SURFACE'], 'AT MOST 70°C'),
    'heating-pipes': () => pipeH('RATED FOR THE TEMPERATURE AND PRESSURE', ['SUPPORTED, WITH ROOM TO EXPAND']),
    'pipe-insulation': () => R(30, 56, 200, 26, 'insul') + R(30, 62, 200, 14, 'pipe') + N(130, 38, 'PIPE INSULATION') + N(130, 106, ['SUITS THE TEMPERATURE,', 'RESISTS MOULD']),
    'pipe-sleeves': () => R(110, 10, 20, 130, 'wood') + R(40, 64, 180, 14, 'pipe') + R(106, 54, 28, 34, 'collar') + T(60, 50, 'HOT PIPE') + ld(120, 88, 150, 116, '') + T(154, 114, 'SLEEVE', 'start') + V(154, 128, '50 mm LARGER', 'start'),
    // ---- systems: electrical
    'panels-public': () => R(60, 14, 10, 122, 'poche') + R(74, 40, 40, 60, 'equip') + P('M94 40V100M74 60H114M74 80H114', 'flr') + N(184, 56, ['PANELS AND METERS', 'KEPT OUT OF', 'PUBLIC AREAS']),
    'pot-lights': () => R(24, 60, 212, 8, 'poche') + R(24, 30, 212, 30, 'insul') + P('M114 60V40H146V60', 'equip') + C(130, 62, 6, 'lamp') + N(130, 100, ['RECESSED LIGHT RATED FOR', 'CONTACT WITH INSULATION']),
    'cable-flame': () => R(40, 14, 14, 122, 'wood') + R(120, 14, 14, 122, 'wood') + P('M54 75H120', 'pipeline') + N(196, 56, ['CABLES IN WOOD', 'BUILDINGS PASS', 'THE FLAME TEST']),
    'room-lights': () => lampC(['EVERY ROOM IN A HOME', 'HAS A SWITCHED LIGHT']),
    'storage-lights': () => lampC(['STORAGE ROOMS NEED A LIGHT']),
    'garage-lights': () => lampC(['GARAGE OR CARPORT LIGHT,', 'SWITCHED BY THE DOOR']),
    'public-area-lights': () => lampC(['STORAGE ROOMS, GARAGES', 'AND SERVICE HALLS'], 'AT LEAST 50 LUX'),
    // ---- energy
    'energy-words': () => ins(['RSI: RESISTANCE,', 'HIGHER IS BETTER', 'U-VALUE: HEAT FLOW,', 'LOWER IS BETTER']),
    'energy-paths': () => [['TABLES', 30], ['MODEL', 104], ['TIERS', 178]].map(a => R(a[1], 40, 60, 44, 'wall') + T(a[1] + 30, 66, a[0])).join('') + N(130, 22, 'PICK ONE PATH') + N(130, 112, ['PRESCRIPTIVE TABLES, A COMPUTER MODEL', 'OR AN ENERGY TIER']),
    'envelope-scope': () => P('M40 128V62L110 26L180 62V128Z', 'insulpipe') + P('M40 128V62L110 26L180 62V128Z', 'wall') + T(110, 92, 'HEATED') + N(218, 60, ['EVERY WALL,', 'ROOF AND', 'FLOOR', 'AROUND IT']),
    'thermal-values': () => ins(['VALUES FROM', 'PRODUCT STANDARDS', 'OR LAB TESTS']),
    'envelope-areas': () => P('M40 128V62L110 26L180 62V128Z', 'wall') + R(80, 80, 30, 30, 'opening') + dHb(40, 180, 136, '', '') + N(222, 60, ['AREAS', 'MEASURED', 'ON THE', 'INSIDE']),
    'insulation-continuity': () => R(40, 14, 10, 122, 'poche') + R(50, 14, 36, 122, 'insul') + R(30, 66, 110, 16, 'poche') + R(96, 60, 44, 6, 'insul') + R(96, 82, 44, 6, 'insul') + N(196, 50, ['A BEAM OR FLOOR', 'CROSSING THE', 'INSULATION IS', 'INSULATED TOO']),
    'window-energy': () => win({a: ['U-VALUE', 'AT MOST', '1.84'], name: ['ZONES', '4 AND 5']}),
    'insulation-below-ground': () => R(20, 60, 80, 84, 'soil') + P('M20 60H100', 'grade') + R(100, 20, 20, 124, 'poche') + R(120, 20, 14, 124, 'insul') + N(196, 56, ['FOUNDATION WALL,', 'ZONE 4'], 'RSI 1.99'),
    'air-barrier-details': () => R(40, 14, 10, 122, 'poche') + P('M60 14V80', 'vb') + P('M64 60V136', 'vb') + ext('M70 60H96M70 80H96') + dV(90, 60, 80, 'LAP', '50 mm') + N(196, 110, ['SEALED AND', 'SUPPORTED']),
    'envelope-tradeoffs': () => R(30, 40, 80, 60, 'tint') + R(150, 40, 80, 60, 'insul') + T(70, 74, 'LESS HERE') + T(190, 74, 'MORE HERE') + N(130, 124, 'TOTAL HEAT LOSS NO WORSE'),
    'hvac-ducts-energy': () => R(30, 48, 200, 40, 'insul') + R(30, 54, 200, 28, 'pipe') + N(130, 30, 'DUCT OUTSIDE THE INSULATION') + N(130, 108, 'JOINTS SEALED, DUCT INSULATED'),
    'hvac-dampers': () => R(120, 10, 12, 130, 'poche') + R(132, 60, 90, 24, 'pipe') + P('M150 62L166 82', 'firewall') + arrow('M210 72H246', 246, 72, 'r') + N(60, 60, ['EVERY', 'EXHAUST HAS', 'A DAMPER']) + T(180, 104, 'OUTDOORS'),
    'hvac-piping-energy': () => R(30, 56, 200, 26, 'insul') + R(30, 62, 200, 14, 'pipe') + N(130, 38, 'HEATING PIPE OUTSIDE THE INSULATION') + N(130, 106, 'INSULATED LIKE THE OUTSIDE WALL'),
    'hvac-equipment-location': () => P('M40 128V62L110 26L180 62V128Z', 'insulpipe') + P('M40 128V62L110 26L180 62V128Z', 'wall') + R(90, 90, 40, 38, 'equip') + N(222, 60, ['EQUIPMENT', 'INSIDE THE', 'INSULATION']),
    'humidifier-control': () => eq(['HUMID-', 'IFIER'], ['AUTOMATIC', 'HUMIDITY', 'CONTROL']),
    'pool-heat-recovery': () => R(30, 80, 140, 40, 'tint') + R(30, 20, 140, 100, 'wall') + T(100, 104, 'POOL') + arrow('M170 40H216', 216, 40, 'r') + N(214, 70, ['EXHAUST', 'WITH HEAT', 'RECOVERY']),
    'hrv-efficiency': () => eq(['HEAT', 'RECOVERY'], ['RECOVERS', 'AT LEAST'], '60% AT 0°C'),
    'hvac-efficiency': () => eq('FURNACE', ['MEETS THE TABLE’S', 'MINIMUM', 'EFFICIENCY']),
    'solar-heating': () => P('M20 128V62L80 30L140 62V128Z', 'wall') + P('M10 128H250', 'grade') + P('M90 36L132 58', 'firewall') + C(200, 30, 12, 'lamp') + N(200, 80, ['SOLAR HEATING', 'TO THE MAKER’S', 'DESIGN']),
    'water-heater-efficiency': () => tank(['MEETS THE TABLE’S', 'MINIMUM', 'EFFICIENCY']),
    'solar-hot-water': () => tank(['SOLAR HOT WATER:', 'TANK INSIDE', 'HEATED SPACE'], '', 'STORAGE TANK'),
    'water-heater-controls': () => tank(['ADJUSTABLE', 'AUTOMATIC', 'TEMPERATURE', 'CONTROL']),
    'pool-controls': () => eq(['POOL', 'HEATER'], ['THERMOSTAT,', 'OFF SWITCH AND', 'TIME SWITCHES']),
    'model-method': () => bars(1, .8, ['COUNT HEATING,', 'VENTILATION,', 'HOT WATER', 'AND COOLING']),
    'model-climate': () => P('M30 110Q80 20 130 70T230 50', 'flow') + P('M30 120H230', 'grade') + T(130, 136, 'ONE YEAR, HOUR BY HOUR') + N(130, 20, 'WEATHER FROM THE NEAREST STATION'),
    'model-envelope': () => P('M40 128V62L110 26L180 62V128Z', 'wall') + arrow('M110 80V34', 110, 34, 'u') + arrow('M150 96H196', 196, 96, 'r') + arrow('M70 96H24', 24, 96, 'l') + N(222, 40, ['HEAT FLOW', 'THROUGH', 'EVERY PART']),
    'model-hvac': () => eq('FURNACE', ['MODELLED HOUR', 'BY HOUR AT', 'PART LOAD']),
    'model-hot-water': () => tank(['MODELLED AT TABLE', 'EFFICIENCY,', 'DELIVERED AT'], '55°C'),
    'model-proposed': () => bars(1, .8, ['THE PROPOSED', 'HOUSE MODEL', 'MATCHES', 'THE PLANS']),
    'model-proposed-envelope': () => P('M40 128V62L110 26L180 62V128Z', 'wall') + R(80, 80, 30, 30, 'opening') + N(222, 50, ['THE REAL', 'WALLS, ROOF', 'AND WINDOWS']),
    'model-proposed-hvac': () => eq(['HEAT', 'PUMP'], ['THE REAL SYSTEM,', 'IN ITS CONTROL', 'ORDER']),
    'model-proposed-hot-water': () => tank(['THE REAL', 'WATER HEATER']),
    'model-reference': () => bars(1, .8, ['SAME AREA, VOLUME', 'AND ROOMS,', 'BUILT TO', 'THE TABLES']),
    'model-reference-envelope': () => P('M40 128V62L110 26L180 62V128Z', 'wall') + R(80, 80, 30, 30, 'opening') + N(222, 50, ['SAME SHAPE,', 'TABLE', 'INSULATION']),
    'model-reference-hvac': () => eq('FURNACE', ['SAME FUEL,', 'NO HEAT RECOVERY', 'VENTILATOR']),
    'model-reference-hot-water': () => tank(['SAME FUEL,', 'TABLE EFFICIENCY']),
    'airtight-test': () => P('M40 128V62L110 26L180 62V128Z', 'wall') + R(98, 94, 24, 34, 'equip') + arrow('M110 110H40', 40, 110, 'l') + N(222, 50, ['FAN TEST', 'WITH THE', 'HOUSE AS', 'OPERATED']),
    'airtight-levels': () => [2.5, 2.0, 1.5, 1.0, 0.6].map((v, i) => R(40 + i * 38, 110 - v * 32, 26, v * 32, 'tint') + T(53 + i * 38, 124, String(v.toFixed(1)))).join('') + P('M30 110H236', 'grade') + T(130, 140, 'AIR CHANGES PER HOUR, LEVELS 1 TO 5') ,
    'tiers-targets': () => [1, 2, 3, 4, 5].map(i => R(i * 40 - 4, 116 - i * 18, 30, i * 18, 'tint') + T(11 + i * 40, 130, String(i))).join('') + P('M26 116H236', 'grade') + T(130, 144, 'ENERGY TIERS') + N(90, 22, ['TIER 1 IS THE MINIMUM']),
    'tiers-calc': () => bars(1, .7, ['PROPOSED HOUSE', 'COMPARED WITH', 'THE REFERENCE']),
    'points-compliance': () => pct(.5, ['10 POINTS', 'REACHES TIER 2'], 'POINTS FROM THE MENU'),
    'points-walls': () => ins(['WALLS BETTER', 'THAN THE TABLE', 'EARN POINTS']),
    'points-windows': () => win({a: ['U 1.61', 'OR', 'BETTER'], name: ['EARNS', 'POINTS']}),
    'points-foundations': () => R(20, 60, 80, 84, 'soil') + P('M20 60H100', 'grade') + R(100, 20, 20, 124, 'poche') + R(120, 20, 14, 124, 'insul') + N(196, 56, ['FOUNDATION WALL', 'FROM RSI 2.98', 'EARNS POINTS']),
    'points-airtightness': () => P('M40 128V62L110 26L180 62V128Z', 'wall') + R(98, 94, 24, 34, 'equip') + N(222, 50, ['A TESTED', 'TIGHT HOUSE', 'EARNS', 'POINTS']),
    'points-hrv': () => eq(['HEAT', 'RECOVERY'], ['REQUIRED ON THE', 'POINTS PATH;', 'HIGHER EFFICIENCY', 'EARNS POINTS']),
    'points-water-heater': () => tank(['EFFICIENT WATER', 'HEATERS EARN', 'POINTS']),
    'points-small-homes': () => P('M60 128V82L100 60L140 82V128Z', 'wall') + P('M20 128H240', 'grade') + N(200, 60, ['SMALL HOMES', 'EARN UP TO'], '10 POINTS'),
    // ---- construction: ground
    'strip-topsoil': () => pit(['TOPSOIL AND PLANTS STRIPPED', 'FROM UNDER THE BUILDING']),
    'no-standing-water': () => pit(['NO STANDING WATER IN THE EXCAVATION']),
    'no-frozen-bottom': () => pit(['BOTTOM KEPT FROM FREEZING', 'DURING CONSTRUCTION'], '', R(74, 100, 112, 10, 'insul')),
    'undisturbed-soil': () => pit(['DUG DOWN TO UNDISTURBED SOIL'], '', R(100, 92, 60, 18, 'poche')),
    'backfill-placement': () => fnd(['BACKFILL PLACED', 'WITHOUT DAMAGING', 'THE WALL, DRAIN', 'OR INSULATION']),
    'trench-under-footing': () => R(20, 60, 220, 80, 'soil') + R(70, 40, 120, 22, 'poche') + R(110, 62, 40, 60, 'equip') + C(130, 112, 7, 'wall') + T(130, 30, 'FOOTING') + N(206, 96, ['TAMPED FILL', 'OR CONCRETE']) + T(56, 110, 'TRENCH'),
    'dampproof-materials': () => fnd(['ASPHALT COATING,', 'POLYETHYLENE', 'OR A LISTED', 'MEMBRANE'], '', P('M79 50V120', 'vb')),
    'dampproof-prep': () => fnd(['BLOCK WALL', 'PARGED WITH'], '6 mm OF MORTAR', P('M79 50V120', 'vb')),
    'dampproof-apply': () => fnd(['FROM FINISHED', 'GROUND DOWN TO', 'THE FOOTING'], '', P('M79 50V120', 'vb')),
    'basement-finish-moisture': () => fnd(['MOISTURE BARRIER', 'BEHIND BASEMENT', 'FINISHES'], '', P('M104 50V120', 'vb') + R(108, 30, 6, 90, 'wood')),
    'waterproof-where': () => fnd(['WATERPROOF WHERE', 'GROUNDWATER', 'PRESSES ON THE', 'WALL OR FLOOR'], '', R(10, 80, 70, 64, 'tint') + P('M79 50V138', 'vb')),
    'waterproof-materials': () => fnd(['ONE OF THE', 'LISTED MEMBRANES', 'AND COATINGS'], '', P('M79 50V138', 'vb')),
    'waterproof-prep': () => fnd(['CLEAN, DRY,', 'FROST-FREE', 'SURFACE; HOLES', 'SEALED'], '', P('M79 50V138', 'vb')),
    'waterproof-apply': () => fnd(['CONTINUOUS', 'ACROSS JOINTS,', 'PROTECTED BEFORE', 'BACKFILLING'], '', P('M79 50V138', 'vb')),
    'radon-protection': () => R(20, 96, 220, 40, 'soil') + R(20, 84, 220, 12, 'poche') + P('M20 97H240', 'vb') + R(120, 30, 10, 60, 'pipe') + R(116, 24, 18, 8, 'collar') + T(60, 76, 'FLOOR') + N(190, 40, ['RADON ROUGH-IN', 'PIPE, CAPPED']) + T(60, 124, 'GRAVEL'),
    'foundation-drains': () => fnd(['PERFORATED DRAIN', 'PIPE OR GRAVEL', 'AT THE BOTTOM', 'OF THE WALL'], '', C(54, 128, 8, 'wall')),
    'drain-pipe-materials': () => fnd(['DRAIN PIPE TO', 'A LISTED', 'STANDARD'], '', C(54, 128, 8, 'wall')),
    'granular-drainage': () => R(20, 100, 180, 30, 'soil') + R(70, 76, 80, 24, 'poche') + T(110, 66, 'FOOTING') + ext('M204 100H226M204 130H226') + dimL(220, 100, 220, 130) + T(110, 119, 'CRUSHED STONE, 125 mm DEEP'),
    'granular-grading': () => P('M20 80L200 110', 'grade') + R(196, 104, 30, 30, 'equip') + T(211, 146, 'SUMP') + arrow('M60 76L150 91', 150, 91, 'r') + N(110, 40, ['GROUND UNDER THE GRAVEL', 'SLOPES TO A SUMP']),
    'granular-wet-site': () => R(20, 70, 180, 30, 'insul') + R(20, 100, 180, 30, 'soil') + ext('M204 70H226M204 100H226') + dimL(220, 70, 220, 100) + V(110, 89, 'TOP 125 mm') + N(110, 40, ['TOP OF THE GRAVEL KEPT CLEAN']) + T(110, 120, 'MUDDY GRAVEL'),
    'drain-disposal': () => fnd(['DRAINS EMPTY', 'TO A SEWER,', 'DITCH OR', 'DRY WELL'], '', C(54, 128, 8, 'wall')),
    'site-grading': () => P('M10 110L80 96H180L250 110', 'grade') + R(80, 40, 100, 56, 'wall') + T(130, 72, 'BUILDING') + arrow('M70 92L24 102', 24, 102, 'l') + arrow('M190 92L236 102', 236, 102, 'r') + T(130, 132, 'GROUND SLOPES AWAY FROM THE BUILDING'),
    'drain-away-wells': () => P('M10 90H250', 'grade') + R(190, 70, 20, 60, 'equip') + T(200, 144, 'WELL') + arrow('M170 84H110', 110, 84, 'l') + N(100, 40, ['SURFACE WATER LED AWAY', 'FROM WELLS AND SEPTIC BEDS']),
    'driveway-catch-basin': () => P('M10 40L150 100H240', 'grade') + R(150, 100, 20, 24, 'equip') + R(190, 50, 50, 50, 'wall') + T(215, 80, 'GARAGE') + arrow('M50 50L130 84', 130, 84, 'r') + T(160, 138, 'CATCH BASIN') + T(60, 100, ['DRIVEWAY', 'SLOPES DOWN']),
    // ---- construction: foundations
    'permafrost': () => fnd(['ON PERMAFROST,', 'DESIGNED BY', 'AN ENGINEER']),
    'foundation-block': () => brick(['CONCRETE BLOCK', 'STRENGTH'], 'AT LEAST 15 MPa'),
    'wood-foundations': () => R(10, 50, 70, 94, 'soil') + P('M10 50H80', 'grade') + R(80, 14, 22, 106, 'wood') + R(64, 120, 54, 12, 'wood') + N(190, 56, ['PERMANENT WOOD', 'FOUNDATION TO', 'ITS STANDARD']),
    'footings-required': () => R(20, 110, 220, 30, 'soil') + R(40, 20, 16, 76, 'poche') + R(28, 96, 40, 14, 'poche') + R(150, 20, 16, 76, 'poche') + R(138, 96, 40, 14, 'poche') + T(48, 14, 'WALL') + T(158, 14, 'COLUMN') + N(214, 60, ['FOOTING', 'UNDER', 'EACH']),
    'footing-support': () => R(20, 100, 220, 40, 'soil') + R(90, 76, 80, 24, 'poche') + T(130, 66, 'FOOTING') + T(130, 124, 'UNDISTURBED SOIL, ROCK OR COMPACTED GRAVEL'),
    'footing-outside-extra': () => foot({w: '+65 mm', wl: 'PER STOREY OF BRICK VENEER'}),
    'footing-inside-extra': () => foot({w: '+100 mm', wl: 'PER STOREY OF MASONRY'}),
    'column-pad-spacing': () => R(20, 110, 220, 30, 'soil') + R(50, 30, 12, 66, 'poche') + R(36, 96, 40, 14, 'poche') + R(180, 30, 12, 66, 'poche') + R(160, 96, 52, 14, 'poche') + N(124, 50, ['WIDER SPACING,', 'BIGGER PAD']),
    'icf-units': () => R(60, 14, 10, 122, 'insul') + R(70, 14, 30, 122, 'poche') + R(100, 14, 10, 122, 'insul') + N(190, 60, ['FLAT INSULATING', 'CONCRETE FORMS', 'TO THEIR STANDARD']),
    'braced-at-top': () => fnd(['WALL BRACED', 'AT THE TOP', 'BY THE FLOOR'], '', R(80, 4, 120, 10, 'wood')),
    'braced-at-bottom': () => fnd(['BRACED AT THE', 'BOTTOM: HOLDS BACK'], '1.2 m OF SOIL'),
    'icf-rebar': () => R(60, 14, 10, 122, 'insul') + R(70, 14, 30, 122, 'poche') + R(100, 14, 10, 122, 'insul') + C(90, 34, 3, 'dot') + C(90, 84, 3, 'dot') + ext('M112 34H140M112 84H140') + dV(134, 34, 84, 'BARS EVERY', '600 mm'),
    'foundation-notch': () => P('M60 136V20H80V60H100V136Z', 'poche') + R(80, 46, 80, 14, 'wood') + ext('M104 20H180M164 60H180') + dV(174, 20, 60, 'NOTCH UP TO', '350 mm') + T(180, 100, ['AT LEAST 90 mm', 'OF WALL LEFT']),
    'block-cap': () => brick(['SOLID TOP UNDER', 'JOISTS:'], '50 mm OF CONCRETE', R(20, 12, 110, 8, 'poche')),
    'pilasters': () => R(40, 50, 180, 20, 'poche') + R(110, 70, 40, 20, 'poche') + ext('M110 96V112M150 96V112') + dHb(110, 150, 106, 'PILASTER', '290 mm') + T(130, 40, 'BLOCK WALL (PLAN)'),
    'block-parging': () => fnd(['BLOCK WALL', 'PARGED BELOW', 'GROUND'], '', P('M79 50V120', 'vb')),
    'block-above-ground': () => brick(['ABOVE GROUND:', 'TOOLED JOINTS', 'OR PARGING']),
    'form-ties': () => R(100, 14, 30, 122, 'poche') + P('M100 60H130M100 100H130', 'leader') + N(194, 60, ['FORM TIES CUT', 'FLUSH WITH THE', 'CONCRETE']),
    'foundation-wall-thickness': () => fnd(['THICKNESS BY HOW', 'HIGH THE GROUND', 'STANDS AGAINST', 'THE WALL']),
    // ---- construction: slabs, columns, crawl spaces
    'slab-structural': () => R(20, 90, 220, 12, 'poche') + R(20, 102, 220, 34, 'soil') + [70, 130, 190].map(x => arrow(`M${x} 40V82`, x, 82, 'd')).join('') + N(130, 26, 'A SLAB CARRYING THE BUILDING IS ENGINEERED'),
    'slab-required': () => R(20, 90, 220, 12, 'poche') + R(20, 102, 220, 34, 'soil') + N(130, 50, ['EVERY USABLE SPACE ON THE', 'GROUND HAS A FLOOR']),
    'slab-fill': () => stack([{n: 'SLAB', c: 'poche', h: 14}, {n: 'FILL THAT WILL NOT SWELL', c: 'insul', h: 30}, {n: 'GROUND', c: 'soil', h: 30}]),
    'slab-water': () => R(20, 60, 220, 12, 'poche') + R(20, 72, 220, 20, 'insul') + R(20, 92, 220, 44, 'soil') + arrow('M130 88V120', 130, 120, 'd') + N(130, 36, ['WATER DRAINED AWAY FROM', 'UNDER THE FLOOR']),
    'column-bracing': () => R(40, 20, 180, 16, 'wood') + R(118, 36, 24, 90, 'poche') + R(100, 126, 60, 12, 'poche') + C(130, 40, 3, 'dot') + N(200, 76, ['FASTENED', 'TO THE', 'BEAM']),
    'steel-columns': () => R(40, 20, 180, 14, 'wood') + R(121, 40, 18, 86, 'pipe') + R(108, 34, 44, 6, 'poche') + R(108, 126, 44, 6, 'poche') + N(200, 70, ['STEEL PIPE', 'AT LEAST'], '73 mm ACROSS'),
    'wood-columns': () => R(40, 20, 180, 14, 'wood') + R(112, 34, 36, 98, 'wood') + N(206, 70, ['WOOD POST', 'AT LEAST'], '140 × 140 mm'),
    'masonry-columns': () => R(40, 20, 180, 14, 'wood') + R(106, 34, 48, 98, 'poche') + P('M106 58H154M106 82H154M106 106H154', 'flr') + N(206, 70, ['BLOCK COLUMN', 'AT LEAST'], '290 × 290 mm'),
    'crawl-heated': () => R(20, 40, 220, 10, 'wood') + R(20, 50, 12, 70, 'poche') + R(228, 50, 12, 70, 'poche') + R(20, 120, 220, 16, 'soil') + R(60, 56, 140, 14, 'pipe') + N(130, 90, ['HEATING DUCTS INSIDE:', 'COUNTS AS HEATED']) + T(130, 30, 'FLOOR'),
    'crawl-vents': () => R(20, 40, 220, 10, 'wood') + R(20, 50, 12, 70, 'poche') + R(228, 50, 12, 70, 'poche') + R(20, 120, 220, 16, 'soil') + R(18, 70, 16, 14, 'opening') + R(226, 70, 16, 14, 'opening') + arrow('M40 77H216', 216, 77, 'r') + N(130, 100, ['VENT:'], '0.1 m² PER 50 m² OF FLOOR') + T(130, 30, 'FLOOR'),
    'crawl-drainage': () => R(20, 40, 220, 10, 'wood') + R(20, 50, 12, 70, 'poche') + R(228, 50, 12, 70, 'poche') + P('M32 112L130 120L228 112', 'grade') + N(130, 76, ['GRADED OR DRAINED', 'TO KEEP WATER OUT']) + T(130, 30, 'FLOOR'),
    'crawl-plenum': () => R(20, 40, 220, 10, 'wood') + R(20, 50, 12, 70, 'poche') + R(228, 50, 12, 70, 'poche') + R(20, 120, 220, 16, 'soil') + arrow('M60 70H200', 200, 70, 'r') + N(130, 92, ['WARM AIR ONLY UNDER', 'A ONE-STOREY PART']) + T(130, 30, 'FLOOR'),
    'attic-venting': () => roofS(['AIR SPACE', 'ABOVE THE', 'INSULATION,', 'VENTED'], '', R(34, 112, 100, 8, 'insul')),
    'mansard-vent': () => P('M30 130L50 70L110 40L170 70L190 130', 'wall') + N(110, 100, ['STEEP PART:', 'NO VENT']) + N(222, 50, ['UPPER', 'PART', 'VENTED']),
    // ---- construction: masonry
    'masonry-scope': () => brick(['PLAIN MASONRY', 'UP TO'], '11 m HIGH'),
    'masonry-seismic': () => brick(['IN EARTHQUAKE', 'ZONES, WALLS ARE', 'REINFORCED'], '', P('M57 20V130M94 20V130', 'firewall')),
    'masonry-units': () => brick(['BRICK, TILE OR', 'BLOCK TO A', 'LISTED STANDARD']),
    'mortar': () => brick(['TYPE S MORTAR', 'FOR LOADBEARING', 'WALLS']),
    'masonry-support': () => R(60, 14, 40, 100, 'wall') + P('M60 38H100M60 62H100M60 86H100', 'flr') + R(46, 114, 68, 22, 'poche') + N(190, 60, ['MASONRY SITS', 'ON MASONRY,', 'CONCRETE', 'OR STEEL']),
    'lintels': () => brick(['STEEL, MASONRY', 'OR CONCRETE', 'LINTEL OVER', 'EACH OPENING'], '', R(50, 70, 50, 60, 'opening') + R(42, 64, 66, 6, 'poche')),
    'masonry-thickness': () => R(80, 14, 30, 122, 'wall') + P('M80 38H110M80 62H110M80 86H110M80 110H110', 'flr') + ext('M80 10V4M110 10V4') + dimL(80, 8, 110, 8) + N(190, 56, ['OUTSIDE WALL,', 'ONE STOREY'], 'AT LEAST 140 mm'),
    'chases': () => R(40, 50, 180, 36, 'poche') + R(100, 50, 60, 12, 'opening') + ext('M100 44V30M160 44V30') + dH(100, 160, 34, 'CHASE UP TO', '500 mm WIDE') + N(130, 110, 'AT MOST A THIRD OF THE WALL DEEP'),
    'masonry-bearing': () => brick(['HOLLOW WALL', 'CAPPED WITH'], '50 mm SOLID', R(20, 12, 110, 8, 'poche')),
    'masonry-ties': () => R(60, 14, 20, 122, 'wall') + R(96, 14, 20, 122, 'wall') + P('M80 40H96M80 90H96', 'firewall') + ext('M120 40H150M120 90H150') + dV(144, 40, 90, 'TIES EVERY', '460 mm'),
    'masonry-bracing': () => R(30, 60, 200, 14, 'wall') + R(30, 74, 14, 50, 'wall') + R(216, 74, 14, 50, 'wall') + ext('M37 56V40M223 56V40') + dH(37, 223, 44, 'CROSS WALLS AT MOST', '20 WALL THICKNESSES APART'),
    'masonry-anchors': () => R(60, 14, 30, 122, 'wall') + R(90, 14, 14, 122, 'wood') + P('M70 40H100M70 100H100', 'firewall') + ext('M108 40H136M108 100H136') + dV(130, 40, 100, 'ANCHORS EVERY', '900 mm'),
    'masonry-flashing': () => brick(['FLASHING OF', 'RUST-PROOF,', 'COMPATIBLE', 'METAL'], '', P('M14 86H136', 'vb')),
    'masonry-moisture': () => R(60, 14, 30, 122, 'wall') + P('M94 14V136', 'vb') + R(98, 14, 8, 122, 'wood') + N(190, 60, ['SOLID WALL', 'LINED BEHIND', 'THE FINISH']),
    'masonry-cold': () => thermo(['MORTAR AND MASONRY', 'KEPT AT'], '5 °C OR WARMER'),
    'galvanizing': () => R(60, 14, 20, 122, 'wall') + R(96, 14, 20, 122, 'wall') + P('M80 75H96', 'firewall') + N(190, 60, ['STEEL TIES', 'HOT-DIP', 'GALVANIZED']),
    'icf-above-grade': () => R(60, 14, 10, 122, 'insul') + R(70, 14, 30, 122, 'poche') + R(100, 14, 10, 122, 'insul') + ext('M70 10V4M100 10V4') + dimL(70, 8, 100, 8) + N(190, 56, ['CONCRETE CORE'], 'AT LEAST 140 mm'),
    'icf-framing': () => R(60, 14, 10, 122, 'insul') + R(70, 14, 30, 122, 'poche') + R(100, 14, 10, 122, 'insul') + R(110, 60, 10, 30, 'wood') + R(120, 60, 110, 30, 'wood') + P('M86 75H116', 'firewall') + N(180, 40, ['JOISTS HUNG ON', 'A BOLTED LEDGER']),
    // ---- construction: chimneys and fireplaces
    'chimney-scope': () => chim(['MASONRY CHIMNEY', 'UP TO'], '12 m TALL'),
    'flue-sharing': () => chim(['A FIREPLACE FLUE', 'SERVES NOTHING', 'ELSE']),
    'flue-size': () => chim(['FLUE AT LEAST', 'AS BIG AS THE', 'APPLIANCE OUTLET']),
    'chimney-liners': () => chim(['EVERY CHIMNEY', 'IS LINED: CLAY,', 'FIREBRICK', 'OR STEEL']),
    'chimney-build': () => chim(['WALLS OF SOLID', 'UNITS AT LEAST'], '75 mm THICK'),
    'chimney-bracing-cap': () => chim(['BRACED AGAINST', 'WIND IF IT', 'RISES OVER'], '3.6 m', R(46, 14, 42, 6, 'poche')),
    'fireplace-firebox': () => P('M20 136H240', 'grade') + R(40, 40, 100, 96, 'poche') + R(58, 66, 64, 70, 'opening') + P('M58 66V136M122 66V136M58 66H122', 'collar') + N(196, 60, ['FIREBOX LINED', 'WITH FIREBRICK'], '50 mm'),
    'damper-smoke-chamber': () => P('M20 136H240', 'grade') + P('M40 136V70L76 30H104L140 70V136Z', 'poche') + P('M62 70H118', 'firewall') + N(200, 56, ['METAL DAMPER', 'OVER THE THROAT;', 'SIDES SLOPE'], 'AT MOST 45°'),
    'factory-fireplaces': () => P('M20 136H240', 'grade') + R(50, 60, 80, 76, 'equip') + R(62, 78, 56, 46, 'opening') + N(196, 70, ['FACTORY-BUILT', 'FIREPLACE TO', 'ITS STANDARD']),
    // ---- construction: wood framing
    'framing-scope': () => spacing('600 mm', 'STUD OR JOIST', 'LIGHT WOOD FRAME'),
    'framing-general': () => R(40, 20, 10, 110, 'wood') + R(120, 20, 10, 110, 'wood') + R(40, 20, 90, 10, 'wood') + R(40, 120, 90, 10, 'wood') + P('M50 120L120 30', 'leader') + N(200, 60, ['FRAMED, FASTENED', 'AND BRACED', 'TO BE STIFF']),
    'nailing': () => R(40, 60, 180, 20, 'wood') + R(120, 80, 20, 56, 'wood') + P('M126 50V96M134 50V96', 'firewall') + N(130, 30, 'NAILS TO THE NAILING TABLE'),
    'sheathing-fasteners': () => sheet('PANEL', ['FASTENERS AT PANEL EDGES'], 'EVERY 150 mm'),
    'spans': () => R(30, 60, 200, 16, 'wood') + P('M22 90L30 76L38 90ZM222 90L230 76L238 90Z', 'equip') + ext('M30 96V116M230 96V116') + dHb(30, 230, 110, 'SPAN FROM THE SPAN TABLES', '') + T(130, 46, 'JOIST OR RAFTER'),
    'floor-openings': () => R(30, 30, 200, 8, 'wood') + R(30, 112, 200, 8, 'wood') + R(90, 38, 8, 74, 'wood') + R(98, 38, 8, 74, 'wood') + R(162, 38, 8, 74, 'wood') + R(170, 38, 8, 74, 'wood') + T(134, 78, 'OPENING') + N(60, 70, ['DOUBLE', 'HEADERS']) + T(130, 138, 'OVER 1.2 m WIDE'),
    'studs': () => [40, 100, 160].map(x => R(x, 20, 12, 110, 'wood')).join('') + R(30, 10, 152, 10, 'wood') + R(30, 130, 152, 10, 'wood') + N(220, 60, ['SIZE AND', 'SPACING', 'FROM THE', 'STUD TABLE']),
    'plates': () => [40, 100, 160].map(x => R(x, 20, 12, 110, 'wood')).join('') + R(30, 10, 152, 10, 'tint') + R(30, 130, 152, 10, 'tint') + N(220, 60, ['PLATES'], '38 mm THICK'),
    'lintels-wood': () => [40, 160].map(x => R(x, 20, 12, 116, 'wood')).join('') + R(40, 30, 132, 20, 'tint') + R(52, 50, 108, 86, 'opening') + N(220, 60, ['LINTEL', 'OVER EACH', 'OPENING']),
    'bracing-low': () => R(40, 20, 120, 110, 'wall') + P('M40 130L160 20', 'firewall') + N(212, 60, ['BRACED BY', 'SHEATHING', 'OR PANEL', 'CLADDING']),
    'bracing-high': () => R(40, 20, 120, 110, 'wall') + R(40, 20, 40, 110, 'tint') + R(120, 20, 40, 110, 'tint') + N(212, 60, ['BRACED', 'WALL PANELS', 'WHERE WIND', 'IS STRONG']),
    'braced-wall-bands': () => R(40, 30, 150, 90, 'wall') + R(40, 30, 150, 12, 'tint') + R(40, 108, 150, 12, 'tint') + R(40, 30, 12, 90, 'tint') + R(178, 30, 12, 90, 'tint') + T(115, 80, 'HOUSE (PLAN)') + N(226, 60, ['BANDS UP', 'TO 1.2 m', 'WIDE']),
    'roof-support': () => roofS(['COLLAR TIES', 'SUPPORT THE', 'RAFTERS'], '', P('M54 80H114', 'firewall')),
    'trusses': () => P('M14 120L100 40L186 120Z', 'wall') + P('M57 80L57 120M143 80V120M57 120L100 40L143 120', 'flr') + N(222, 50, ['TRUSSES', 'ARE', 'ENGINEERED']),
    'subfloor': () => flo(['SUBFLOOR UNDER THE FLOORING']),
    'roof-sheathing': () => roofS(['SHEATHING', 'UNDER THE', 'ROOFING']),
    'wall-sheathing': () => sheet('SHEATHING', ['WALL SHEATHING BEHIND THE CLADDING']),
    'steel-stud-size': () => [40, 110, 180].map(x => P(`M${x} 70H${x + 12}V110H${x}`, 'wall')).join('') + R(30, 60, 174, 10, 'tint') + N(130, 18, ['STEEL STUDS: SIZE AND', 'SPACING FROM THE TABLE']) + T(117, 54, 'GYPSUM BOARD'),
    'steel-stud-install': () => [60, 130, 200].map(x => R(x, 30, 8, 90, 'pipe')).join('') + R(30, 22, 200, 8, 'poche') + R(30, 120, 200, 8, 'poche') + N(130, 14, 'RUNNERS TOP AND BOTTOM'),
    // ---- construction: insulation and air barrier
    'insulation-required': () => ins(['ENOUGH TO KEEP', 'THE ROOM SIDE', 'FREE OF', 'CONDENSATION']),
    'insulation-materials': () => ins(['INSULATION TO', 'A LISTED', 'STANDARD']),
    'insulation-install': () => ins(['FILLS THE WHOLE', 'CAVITY, NO GAPS']),
    'loose-fill': () => R(20, 96, 220, 8, 'poche') + P('M20 96V70Q130 56 240 70V96Z', 'insul') + N(130, 30, 'LOOSE FILL ON FLAT OR GENTLE SLOPES') + N(130, 124, 'CEILING'),
    'air-barrier': () => R(40, 14, 10, 122, 'poche') + R(50, 14, 36, 122, 'insul') + P('M90 14V136', 'vb') + T(22, 80, 'OUT') + T(110, 80, 'IN') + N(194, 60, ['CONTINUOUS', 'AIR BARRIER']),
    'air-barrier-continuity': () => R(40, 14, 10, 122, 'poche') + P('M60 14V84', 'vb') + P('M64 50V136', 'vb') + ext('M70 50H96M70 84H96') + dV(90, 50, 84, 'LAP', '100 mm') + N(196, 116, ['OVER FRAMING']),
    'air-barrier-ground': () => R(20, 96, 220, 40, 'soil') + R(20, 84, 220, 12, 'poche') + P('M20 97H240', 'vb') + N(130, 50, ['SOIL AIR KEPT OUT AT THE FLOOR']),
    'low-perm-layers': () => R(40, 14, 10, 122, 'poche') + R(50, 14, 36, 122, 'insul') + P('M90 14V136', 'vb') + T(22, 80, 'COLD') + T(112, 80, 'WARM') + N(196, 60, ['AIRTIGHT,', 'VAPOUR-TIGHT', 'SHEET ON THE', 'WARM SIDE']),
    // ---- construction: roofing
    'roofing-goal': () => roofS(['ROOFING AND', 'FLASHING', 'SHED WATER'], '', arrow('M100 44L150 94', 150, 94, 'r')),
    'roofing-materials': () => roofS(['PRODUCTS TO', 'THEIR LISTED', 'STANDARDS']),
    'roof-flashing': () => P('M20 110L150 60', 'wall') + R(150, 14, 16, 122, 'poche') + P('M110 75L150 60V30', 'vb') + N(214, 60, ['FLASHING', 'WHERE ROOF', 'MEETS WALL']),
    'chimney-saddle': () => chim(['SADDLE BEHIND', 'A CHIMNEY', 'WIDER THAN'], '750 mm', P('M84 73L104 56L104 63', 'vb')),
    'underlay': () => roofS(['UNDERLAY LAID', 'ALONG THE', 'EAVES, LAPPED']),
    'asphalt-shingles': () => roofS(['STARTER STRIP', 'PAST THE EAVES'], '12 mm'),
    'wood-shingles': () => roofS(['CEDAR SHINGLES'], '400 mm LONG'),
    'built-up-roofs': () => stack([{n: 'FLOOD COAT', c: 'poche', h: 8}, {n: '3 MOPPED LAYERS OF FELT', c: 'insul', h: 18}, {n: 'ROOF DECK', c: 'wood', h: 16}]),
    'other-roofing': () => roofS(['SHEET METAL', 'ROOFING'], 'AT LEAST 0.33 mm'),
    // ---- construction: cladding and stucco
    'rain-control': () => R(100, 14, 16, 122, 'poche') + [30, 56, 82].map(y => arrow(`M30 ${y}L84 ${y + 30}`, 84, y + 30, 'r')).join('') + N(196, 60, ['WALL KEEPS', 'RAIN OUT OF', 'THE ROOMS']),
    'sheathing-membrane': () => R(60, 14, 8, 122, 'wood') + P('M72 14V136', 'vb') + R(76, 14, 14, 122, 'wood') + T(40, 80, 'OUT') + N(190, 60, ['BREATHER', 'MEMBRANE', 'BEHIND THE', 'CLADDING']),
    'wall-flashing': () => R(60, 14, 16, 60, 'wood') + R(60, 80, 16, 56, 'wood') + P('M44 82L60 74H80', 'vb') + N(190, 60, ['FLASHING AT', 'EVERY', 'HORIZONTAL', 'JOINT']),
    'sealants': () => R(40, 30, 80, 90, 'opening') + P('M40 30H120V120H40Z', 'vb') + T(80, 80, 'WINDOW') + N(196, 60, ['SEALANT WHERE', 'CLADDING MEETS', 'THE FRAME']),
    'cladding-fastening': () => spacing('600 mm', 'STUD OR FURRING', 'CLADDING'),
    'wood-siding': () => P('M80 20L96 20L100 50L84 50ZM84 50L100 50L104 80L88 80ZM88 80L104 80L108 110L92 110Z', 'wood') + R(70, 14, 10, 110, 'poche') + N(190, 56, ['BOARDS'], '14.3 mm THICK'),
    'wall-shingles': () => P('M80 20L96 20L100 50L84 50ZM84 50L100 50L104 80L88 80ZM88 80L104 80L108 110L92 110Z', 'wood') + R(70, 14, 10, 110, 'poche') + N(190, 56, ['CEDAR SHINGLES', 'OR SHAKES', 'TO THEIR GRADE']),
    'panel-siding': () => sheet('PLYWOOD', ['OVER SHEATHING, AT LEAST'], '6 mm'),
    'metal-vinyl-siding': () => sheet('STEEL SIDING', ['AT LEAST'], '0.33 mm'),
    'eifs': () => R(50, 14, 10, 122, 'poche') + R(60, 14, 30, 122, 'insul') + R(94, 14, 14, 122, 'wood') + N(190, 56, ['DRAINAGE CAVITY'], 'AT LEAST 10 mm'),
    'stucco-backing': () => sheet('STUCCO ON LATH', ['SHEATHING BEHIND STUCCO']),
    'stucco-materials': () => pct(.3, ['PORTLAND CEMENT', 'AND CLEAN SAND'], 'STUCCO'),
    'stucco-fasteners': () => R(40, 70, 180, 20, 'wood') + P('M130 50V84', 'firewall') + P('M122 50H138', 'firewall') + N(130, 24, ['LATH NAIL SHANK'], 'AT LEAST 3.2 mm'),
    'stucco-lath': () => R(40, 30, 130, 90, 'wall') + P([50, 70, 90, 110].map(y => `M40 ${y}H170`).join('') + [66, 92, 118, 144].map(x => `M${x} 30V120`).join(''), 'flr') + N(216, 60, ['LATH IS', 'GALVANIZED']),
    'stucco-mix': () => pct(.5, ['1 CEMENT TO', '0.25 TO 1', 'LIME'], 'STUCCO MIX, BY VOLUME'),
    'stucco-cold': () => thermo(['STUCCO KEPT AT'], '10 °C OR WARMER'),
    // ---- construction: finishes and flooring
    'finish-furring': () => spacing('600 mm', 'FURRING 19 × 38', 'SUPPORT'),
    'finish-gypsum-supports': () => sheet('GYPSUM BOARD', ['SUPPORT SPACING FROM THE TABLE']),
    'finish-gypsum-cold': () => thermo(['BEFORE AND AFTER', 'TAPING, KEEP AT'], '10 °C FOR 48 h'),
    'finish-plywood': () => sheet('PLYWOOD 4.7 mm', [], '', '400 mm APART'),
    'finish-plywood-nails': () => sheet('PLYWOOD', ['NAILS AT EDGES'], 'EVERY 150 mm'),
    'finish-hardboard': () => sheet('HARDBOARD 6 mm', [], '', '400 mm APART'),
    'finish-fibreboard': () => sheet('FIBREBOARD 11.1 mm', [], '', '400 mm APART'),
    'finish-osb-nails': () => sheet('PANEL', ['NAILS AT EDGES'], 'EVERY 150 mm'),
    'finish-tile': () => stack([{n: 'TILE', c: 'opening', h: 10}, {n: 'MORTAR OR ADHESIVE', c: 'insul', h: 10}, {n: 'SMOOTH BASE', c: 'poche', h: 24}]),
    'finish-tile-mortar': () => pct(.25, ['3 TO 5 PARTS', 'AGGREGATE'], 'TILE MORTAR, BY VOLUME'),
    'floor-required': () => flo(['FINISHED FLOORING,', 'SMOOTH AND EVEN']),
    'floor-underlay-material': () => flo(['PANEL UNDERLAY'], 'AT LEAST 6 mm'),
    'floor-underlay-fastening': () => flo(['UNDERLAY FASTENED ALONG EDGES'], 'EVERY 150 mm'),
    'floor-underlay-defects': () => flo(['HOLES PATCHED UNDER', 'RESILIENT FLOORING']),
    'floor-wood-strip': () => flo(['HARDWOOD STRIP OVER A SUBFLOOR'], 'AT LEAST 7.9 mm', 'wood'),
    'floor-wood-nailing': () => flo(['AT LEAST ONE NAIL PER STRIP'], '', 'wood'),
    'floor-parquet': () => flo(['PARQUET GLUED WITH', 'A WOOD ADHESIVE'], '', 'wood'),
    'floor-resilient-slab': () => stack([{n: 'RESILIENT FLOORING', c: 'opening', h: 8}, {n: 'CONCRETE SLAB', c: 'poche', h: 16}, {n: 'GROUND', c: 'soil', h: 30}]),
    'floor-ceramic-tile': () => stack([{n: 'CERAMIC TILE', c: 'opening', h: 10}, {n: 'MORTAR BED OR GLUE', c: 'insul', h: 10}, {n: 'SOUND, SMOOTH BASE', c: 'wood', h: 20}]),
    // ---- construction: materials and stairs
    'material-site-mix': () => pct(.7, ['WATER TO CEMENT', 'AT MOST 0.70'], 'CONCRETE FOR WALLS AND FOOTINGS'),
    'material-cold-weather-concrete': () => thermo(['AIR BELOW 5 °C:', 'CONCRETE KEPT'], '10 TO 25 °C'),
    'material-sulphate-soil': () => fnd(['SULPHATE SOIL:', 'RESISTANT', 'CONCRETE']),
    'material-lumber-grades': () => R(30, 56, 200, 34, 'wood') + R(100, 62, 60, 22, 'opening') + T(130, 77, 'GRADE') + N(130, 30, 'STRUCTURAL LUMBER') + N(130, 116, 'CARRIES A GRADE STAMP'),
    'material-panel-marking': () => R(40, 30, 180, 80, 'wood') + R(150, 80, 60, 22, 'opening') + T(180, 95, 'MARK') + N(110, 60, ['SHEATHING PANEL']) + T(130, 130, 'MARKED ON THE PANEL'),
    'material-lumber-moisture-size': () => R(30, 56, 200, 34, 'wood') + N(130, 30, 'LUMBER WHEN INSTALLED') + N(130, 112, ['MOISTURE'], 'AT MOST 19%'),
    'material-undersized-lumber': () => R(30, 56, 200, 34, 'wood') + R(30, 86, 200, 4, 'tint') + N(130, 30, 'JOIST UP TO 5% SMALLER') + N(130, 116, 'SPAN REDUCED TO MATCH'),
    'material-sheet-metal': () => R(30, 66, 200, 6, 'poche') + ext('M236 66H250M236 72H250') + N(130, 40, 'SHEET METAL') + N(130, 104, ['THICKNESS MEANS THE', 'BASE METAL, AT MINIMUM']),
    'stair-design-loads': () => flight + [150, 190, 230].map(x => arrow(`M${x} ${(310 - x) / 2 - 62}V${(310 - x) / 2 - 22}`, x, (310 - x) / 2 - 22, 'd')).join('') + N(60, 40, ['STAIR IN', 'A HOME:'], '1.9 kPa'),
    'stair-cantilever-steps': () => R(20, 20, 30, 116, 'poche') + R(50, 50, 80, 12, 'poche') + R(50, 90, 80, 12, 'poche') + N(196, 60, ['CONCRETE STEPS', 'ANCHORED INTO', 'A CONCRETE', 'FOUNDATION']),
    'stair-wood-ground': () => P('M10 110H250', 'grade') + P('M40 110V86H80V62H120V38H160', 'wall') + N(196, 60, ['WOOD ON THE', 'GROUND MUST', 'BE TREATED']),
    'stair-treads-wood': () => step({note: ['WOOD', 'TREAD', '25 mm']}),
    'stair-tread-finish': () => step({note: ['HARDWOOD', 'OR', 'RESILIENT']}),
    // ==== Part 3 (large buildings): stairs, ramps, handrails, guards, exit widths, doors
    'p3-stair-ramp-slip-resistant': () => step({note: ['SLIP-', 'RESISTANT', 'FINISH']}),
    'p3-stair-ramp-edge-marking': () => P('M20 130H60V100H110V70H160V40H210', 'wall') + P('M48 100H60M98 70H110M148 40H160', 'firewall') + N(196, 96, ['TREAD EDGES', 'STAND OUT', 'BY CONTRAST']),
    'p3-exterior-exit-stair-snow': () => flight + N(60, 40, ['OUTDOOR EXIT STAIR', 'OVER 10 m HIGH:', 'NO ICE BUILD-UP']),
    'p3-stair-min-risers': () => P('M30 130H80V106H130V82H180V58H230', 'wall') + N(100, 36, ['INDOOR FLIGHT'], 'AT LEAST 3 RISERS'),
    'p3-flight-max-rise': () => flight + ext('M84 138H60M244 60H60') + dV(66, 60, 138, 'ONE FLIGHT', '3.7 m', 'end'),
    'p3-flight-max-rise-b2': () => flight + ext('M84 138H60M244 60H60') + dV(66, 60, 138, 'TREATMENT', '2.4 m', 'end'),
    'p3-landings-required': () => P('M20 130H70V106H96V82H122V58H180', 'wall') + R(20, 130, 50, 5, 'tint') + R(122, 58, 58, 5, 'tint') + N(196, 100, ['LANDING AT', 'TOP AND', 'BOTTOM']),
    'p3-landing-size': () => R(24, 26, 150, 8, 'poche') + R(24, 116, 150, 8, 'poche') + P([34, 50, 66].map(x => `M${x} 34V116`).join(''), 'flr') + R(82, 34, 82, 82, 'tint') + T(123, 72, 'LANDING') + T(214, 60, ['AS WIDE', 'AND AS LONG', 'AS THE STAIR', 'IS WIDE']),
    'p3-ramp-side-entry': () => R(20, 40, 220, 8, 'poche') + R(20, 100, 220, 8, 'poche') + R(110, 36, 40, 12, 'exit') + R(80, 48, 100, 52, 'tint') + ext('M150 30V20M180 30V20') + dH(150, 180, 24, '', '300 mm') + T(130, 78, 'LEVEL AREA') + T(130, 130, 'RAMP (PLAN)'),
    'p3-ramp-end-entry': () => R(20, 40, 200, 8, 'poche') + R(20, 100, 200, 8, 'poche') + R(212, 48, 8, 52, 'poche') + R(212, 62, 8, 24, 'exit') + R(130, 48, 82, 52, 'tint') + ext('M130 112V126M212 112V126') + dHb(130, 212, 122, '', 'AT LEAST 900 mm') + T(170, 78, 'LEVEL'),
    'p3-ramp-slope': () => P('M20 120H240', 'grade') + P('M30 120L230 96V120Z', 'solid') + N(130, 60, ['RAMP NO STEEPER THAN'], '1 IN 12'),
    'p3-ramp-slope-industrial-interior': () => P('M20 120H240', 'grade') + P('M30 120L230 84V120Z', 'solid') + N(130, 50, ['INDUSTRIAL, INDOORS'], '1 IN 6 AT MOST'),
    'p3-ramp-slope-industrial-exterior': () => P('M20 120H240', 'grade') + P('M30 120L230 96V120Z', 'solid') + N(130, 56, ['INDUSTRIAL, OUTDOORS'], '1 IN 10 AT MOST'),
    'p3-stair-run': () => step({run: '280 mm', runL: 'RUN AT LEAST'}),
    'p3-stair-rise': () => step({rise: '125 TO 180', riseL: 'RISE, mm'}),
    'p3-stair-no-open-risers': () => step({note: ['CLOSED', 'RISERS']}),
    'p3-stair-riser-uniform': () => step({note: ['RISERS', 'WITHIN', '5 mm']}),
    'p3-stair-run-uniform': () => step({note: ['RUNS', 'WITHIN', '5 mm']}),
    'p3-tread-slope': () => P('M30 80L230 84', 'wall') + P('M30 80H230', 'nline') + N(130, 46, ['TREADS AND LANDINGS SLOPE']) + V(130, 116, 'NO MORE THAN 1 IN 50'),
    'p3-nosing-edge': () => P('M30 70H176L190 84V104H150', 'wall') + ext('M176 66V50M190 80V50') + dH(176, 190, 54, 'BEVEL OR ROUND', '6 TO 13 mm') + T(90, 92, 'TREAD') + T(214, 100, 'NOSING'),
    'p3-nosing-edge-resilient': () => P('M30 70H180L186 76V104H150', 'wall') + R(30, 66, 150, 4, 'tint') + N(110, 40, ['RESILIENT COVERING:'], 'EDGE FROM 3 mm'),
    'p3-tread-edge-square': () => R(24, 26, 150, 8, 'poche') + R(24, 116, 150, 8, 'poche') + P([56, 72, 88, 104, 120, 136].map(x => `M${x} 34V116`).join(''), 'flr') + arrow('M30 75H146', 146, 75, 'r') + N(214, 60, ['TREAD EDGES', 'SQUARE TO', 'THE WAY', 'YOU WALK']),
    'p3-exit-stair-straight-or-curved': () => P([30, 42, 54, 66].map(x => `M${x} 40V90`).join(''), 'flr') + R(22, 40, 54, 50, 'wall') + T(49, 108, 'STRAIGHT') + P('M130 90A50 50 0 0 1 180 40', 'wall') + P('M150 90A30 30 0 0 1 180 60', 'wall') + P('M133 72L152 80M145 54L160 67M164 43L170 62', 'flr') + T(158, 108, 'CURVED') + T(130, 134, 'EXIT STAIR FLIGHTS'),
    'p3-curved-exit-flight': () => P('M40 130A100 100 0 0 1 140 30', 'wall') + P('M80 130A60 60 0 0 1 140 70', 'wall') + P('M46 96L85 110M66 62L96 86M100 40L116 74', 'flr') + N(196, 90, ['CURVED EXIT', 'FLIGHT: RUN'], 'AT LEAST 240 mm'),
    'p3-tapered-treads': () => P('M30 130H150M30 130V10', 'wall') + P('M30 130L134 70M30 130L90 26', 'flr') + P('M150 130A120 120 0 0 0 30 10', 'flr') + N(204, 60, ['SAME ANGLE,', 'SAME TURN,', 'MEASURED', '300 mm IN']),
    'p3-handrail-narrow-stair': () => R(24, 26, 120, 8, 'poche') + R(24, 116, 120, 8, 'poche') + P('M30 40H138', 'rail') + P([50, 66, 82, 98, 114, 130].map(x => `M${x} 44V116`).join(''), 'flr') + T(160, 62, 'ONE HANDRAIL', 'start') + T(160, 75, 'IF NARROWER', 'start') + V(160, 88, 'THAN 1 100 mm', 'start'),
    'p3-handrail-both-sides': () => R(24, 26, 120, 8, 'poche') + R(24, 116, 120, 8, 'poche') + P('M30 40H138M30 110H138', 'rail') + P([50, 66, 82, 98, 114, 130].map(x => `M${x} 44V106`).join(''), 'flr') + T(160, 62, 'BOTH SIDES', 'start') + T(160, 75, 'FROM', 'start') + V(160, 88, '1 100 mm WIDE', 'start'),
    'p3-handrail-intermediate': () => R(24, 20, 150, 8, 'poche') + R(24, 122, 150, 8, 'poche') + P('M30 34H168M30 75H168M30 116H168', 'rail') + N(214, 56, ['EVERY PART', 'WITHIN'], '750 mm') + T(214, 100, ['OF A', 'HANDRAIL']),
    'p3-handrail-shape': () => C(70, 70, 22, 'equip') + ext('M48 100V116M92 100V116') + dHb(48, 92, 112, '', '30 TO 50 mm') + N(180, 60, ['ROUND HANDRAIL,', 'EASY TO GRASP']),
    'p3-handrail-height': () => flight + P('M130 112V68M210 60V16', 'post') + P('M122 73L218 11', 'rail') + ext('M124 112H96M124 68H96') + dV(102, 68, 112, 'HEIGHT', '865 TO 1 070', 'end'),
    'p3-handrail-continuous': () => flight + P('M130 112V68M210 60V16', 'post') + P('M122 73L218 11', 'rail') + T(70, 40, ['NO BREAK', 'FROM BOTTOM', 'TO TOP RISER']),
    'p3-handrail-extension': () => P('M20 130H80V110H110V90H140V70H240', 'wall') + P('M80 74L140 34H190', 'rail') + P('M140 70V34', 'post') + dimL(140, 46, 190, 46) + T(196, 34, 'EXTENDS', 'start') + V(196, 46, '300 mm', 'start') + T(190, 86, 'LANDING'),
    'p3-handrail-wall-clearance': () => R(60, 20, 12, 110, 'poche') + C(110, 75, 9, 'equip') + dimL(72, 75, 101, 75) + T(132, 68, 'CLEAR', 'start') + V(132, 80, 'AT LEAST 50 mm', 'start') + T(66, 14, 'WALL') + T(110, 104, 'HANDRAIL'),
    'p3-exit-guard-required': () => guard('', 'GUARD', '', 'DROP OVER 600 mm'),
    'p3-exit-guard-height': () => guard('1 070 mm', 'EXIT GUARD'),
    'p3-exit-guard-high-exterior': () => guard('1 500 mm', 'OVER 10 m UP'),
    'p3-exit-guard-openings': () => ball('100 mm', 'A 100 mm BALL MUST NOT PASS'),
    'p3-stair-window-guard': () => win({sill: '900 mm', sl: 'GUARD IF BELOW', name: ['STAIR', 'WINDOW']}),
    'p3-exit-guard-not-climbable': () => R(16, 124, 130, 9, 'poche') + P('M26 124V30M140 124V30', 'post') + P('M26 30H140', 'rail') + R(26, 44, 114, 66, 'tint') + T(83, 80, 'NO FOOTHOLDS') + ext('M146 110H176M146 44H176') + dV(170, 44, 110, 'BETWEEN', '140 AND 900 mm'),
    'p3-exit-width-adds-up': () => R(20, 30, 90, 20, 'wall') + R(20, 100, 90, 20, 'wall') + P('M110 30L150 56V94L110 120', 'wall') + R(150, 56, 90, 38, 'wall') + arrow('M30 40H100', 100, 40, 'r') + arrow('M30 110H100', 100, 110, 'r') + arrow('M160 75H230', 230, 75, 'r') + T(194, 46, 'WIDTHS ADD UP'),
    'p3-exit-width-per-person': () => door('6.1 mm PER PERSON', 'EXIT DOOR', 'WIDTH'),
    'p3-exit-width-care': () => door('18.4 mm PER PERSON', 'CARE FLOOR', 'EXIT WIDTH'),
    'p3-exit-width-half-each': () => R(40, 16, 180, 84, 'wall') + R(37, 44, 6, 28, 'exit') + R(217, 44, 6, 28, 'exit') + T(130, 54, 'FLOOR WITH 2 EXITS') + T(130, 70, 'EACH COUNTS FOR') + V(130, 84, 'AT MOST HALF THE WIDTH'),
    'p3-exit-min-widths': () => corr('1 100 mm', ['EXIT', 'CORRIDOR']),
    'p3-exit-stair-min-width': () => stw('900 mm', 'EXIT STAIR'),
    'p3-exit-stair-min-width-tall': () => stw('1 100 mm', 'TALL BUILDING'),
    'p3-exit-min-widths-b2': () => corr('1 100 mm', ['TREATMENT:', 'EXIT CORRIDOR']),
    'p3-exit-min-widths-b3': () => corr('1 100 mm', ['CARE HOME:', 'EXIT CORRIDOR']),
    'p3-exit-width-clear': () => corr('', ['EXIT', 'NOTHING FIXED', 'IN THE WIDTH'], 'REQUIRED WIDTH'),
    'p3-exit-width-door-swing': () => R(24, 20, 190, 8, 'poche') + R(24, 122, 190, 8, 'poche') + P('M90 28V84', 'leaf') + P('M90 84A56 56 0 0 0 146 28', 'door') + ext('M96 84H190M96 122H190') + dV(184, 84, 122, 'LEFT CLEAR', '750 mm'),
    'p3-exit-width-open-doors': () => R(24, 20, 190, 8, 'poche') + R(24, 122, 190, 8, 'poche') + P('M80 30H140', 'leaf') + C(80, 30, 2, 'dot') + N(130, 70, ['AN OPEN DOOR DOES NOT', 'NARROW THE EXIT']),
    'p3-exit-width-handrail-projection': () => R(24, 26, 150, 8, 'poche') + R(24, 116, 150, 8, 'poche') + R(40, 34, 118, 8, 'tint') + T(120, 74, 'HANDRAIL MAY TAKE UP') + V(120, 88, 'AT MOST 100 mm'),
    'p3-exit-headroom': () => ht('2 050 mm', 'EXIT', 'CLEAR HEIGHT'),
    'p3-door-headroom': () => ht('2 030 mm', ['EXIT', 'DOORWAY'], 'HEADROOM'),
    'p3-straight-or-curved-flights': () => P([30, 42, 54, 66].map(x => `M${x} 40V90`).join(''), 'flr') + R(22, 40, 54, 50, 'wall') + T(49, 108, 'STRAIGHT') + P('M130 90A50 50 0 0 1 180 40', 'wall') + P('M150 90A30 30 0 0 1 180 60', 'wall') + P('M133 72L152 80M145 54L160 67M164 43L170 62', 'flr') + T(158, 108, 'CURVED') + T(130, 134, 'NO OTHER FLIGHT SHAPE'),
    'p3-curved-flight-treads': () => P('M40 130A100 100 0 0 1 140 30', 'wall') + P('M80 130A60 60 0 0 1 140 70', 'wall') + P('M46 96L85 110M66 62L96 86M100 40L116 74', 'flr') + N(196, 90, ['TAPERED TREAD', 'RUN'], 'AT LEAST 150 mm'),
    'p3-tapered-treads-uniform': () => P('M30 130H150M30 130V10', 'wall') + P('M30 130L134 70M30 130L90 26', 'flr') + P('M150 130A120 120 0 0 0 30 10', 'flr') + N(204, 60, ['SAME ANGLE,', 'RUN AND RISE']),
    'p3-guard-required': () => guard('1 070 mm', 'GUARD'),
    'p3-guard-openings': () => ball('100 mm', 'A 100 mm BALL MUST NOT PASS'),
    'p3-guard-non-climbable': () => R(16, 124, 130, 9, 'poche') + P('M26 124V30M140 124V30', 'post') + P('M26 30H140', 'rail') + R(26, 44, 114, 66, 'tint') + T(83, 80, 'NO FOOTHOLDS') + ext('M146 110H176M146 44H176') + dV(170, 44, 110, 'BETWEEN', '140 AND 900 mm'),
    'p3-tactile-indicators': () => P('M20 60H110V84H140V108H170V132H230', 'wall') + R(70, 54, 36, 6, 'tint') + P([76, 84, 92, 100].map(x => `M${x} 57h.1`).join(''), 'dot') + ld(88, 54, 150, 30, '') + T(154, 28, ['TACTILE STRIP AT', 'THE TOP OF AN', 'OPEN STAIR'], 'start'),
    'p3-no-appliance-in-egress-corridor': () => R(24, 26, 212, 8, 'poche') + R(24, 116, 212, 8, 'poche') + arrow('M40 96H214', 214, 96, 'r') + T(130, 56, 'NO FUEL-FIRED APPLIANCE') + T(130, 70, 'IN A CORRIDOR TO AN EXIT'),
    'p3-corridor-width': () => corr('1 100 mm', ['PUBLIC', 'CORRIDOR']),
    'p3-corridor-occupancy-width': () => R(24, 26, 150, 8, 'poche') + R(24, 116, 150, 8, 'poche') + R(50, 34, 40, 20, 'equip') + T(70, 48, 'KIOSK') + ext('M96 54H146') + dV(150, 54, 116, 'STILL THE', 'REQUIRED WIDTH'),
    'p3-wide-corridor-occupancy': () => R(24, 20, 150, 8, 'poche') + R(24, 122, 150, 8, 'poche') + R(50, 60, 60, 30, 'equip') + T(80, 79, 'KIOSK') + ext('M116 28H146M116 60H146') + dV(150, 28, 60, 'CLEAR WALKWAY', '3 m'),
    'p3-dead-end-corridor': () => R(20, 50, 200, 8, 'poche') + R(20, 92, 200, 8, 'poche') + R(212, 58, 8, 34, 'poche') + R(30, 58, 22, 34, 'exit') + ext('M52 104V122M212 104V122') + dHb(52, 212, 118, '', 'DEAD END AT MOST 6 m') + T(130, 79, 'CORRIDOR'),
    'p3-access-to-exit-capacity': () => corr('6.1 mm EACH', ['WAY TO', 'AN EXIT'], 'PER PERSON'),
    'p3-access-to-exit-capacity-care': () => corr('18.4 mm EACH', ['HOSPITAL', 'CORRIDOR'], 'PER PERSON'),
    'p3-dance-hall-main-entrance': () => R(40, 16, 150, 84, 'wall') + R(100, 97, 40, 6, 'exit') + T(115, 56, 'DANCE HALL') + N(130, 122, ['MAIN ENTRANCE CARRIES'], 'HALF THE EXIT WIDTH'),
    'p3-obstructions': () => corr('750 mm', ['WAY OUT'], 'NEVER UNDER'),
    'p3-assembly-corridor-separation': () => sep('1 HOUR', ['PUBLIC', 'CORRIDOR'], ['ASSEMBLY', 'FLOOR']),
    'p3-assembly-corridor-45min': () => sep('AS LOW AS 45 MIN', ['PUBLIC', 'CORRIDOR'], ['ASSEMBLY', 'FLOOR']),
    'p3-protruding-objects': () => R(20, 14, 10, 122, 'poche') + R(30, 50, 24, 20, 'equip') + ext('M30 76V92M54 76V92') + dHb(30, 54, 88, '', '') + N(150, 50, ['WITHIN 1 980 mm OF THE FLOOR,', 'NOTHING STICKS OUT MORE THAN'], '100 mm'),
    'p3-door-swing-vertical-axis': () => door('', ['SUITE DOOR'], 'SWINGS ON HINGES'),
    'p3-door-swing-direction-large-rooms': () => R(20, 86, 70, 8, 'poche') + R(150, 86, 90, 8, 'poche') + P('M90 86V26', 'leaf') + P('M90 26A60 60 0 0 1 150 86', 'door') + arrow('M120 138V60', 120, 60, 'u') + T(52, 124, ['ROOM FOR OVER', '60 PEOPLE']) + T(200, 40, ['DOOR SWINGS', 'THE WAY OUT']),
    'p3-corridor-dividing-doors': () => R(24, 26, 150, 8, 'poche') + R(24, 116, 150, 8, 'poche') + P('M100 34L64 56', 'leaf') + P('M64 56A42 42 0 0 0 100 76', 'door') + P('M100 116L136 94', 'leaf') + P('M136 94A42 42 0 0 0 100 76', 'door') + T(216, 66, ['PAIR SWINGS', 'OPPOSITE', 'WAYS']),
    'p3-sliding-door-breakaway': () => doorE(['SLIDING DOOR', 'SWINGS OPEN', 'WHEN PUSHED'], '', 'SLIDING DOOR'),
    'p3-corridor-door-width-threshold': () => door('850 mm', 'CORRIDOR DOOR'),
    'p3-threshold-exceptions': () => P('M20 110H110V96H130V110H240', 'wall') + R(130, 104, 60, 6, 'tint') + N(180, 50, ['HIGHER THRESHOLD', 'ALLOWED TO HOLD', 'BACK SPILLS']),
    'p3-door-opens-without-keys': () => doorE(['OPENS TOWARD THE', 'EXIT WITHOUT KEYS', 'OR SPECIAL', 'KNOWLEDGE']),
    'p3-door-one-release': () => doorE(['ONE ACTION', 'RELEASES', 'THE DOOR']),
    'p3-suite-door-extra-locks': () => doorE(['A HOME’S DOOR', 'MAY HAVE A', 'SECOND LOCK'], '', 'SUITE DOOR'),
    'p3-door-hardware-height': () => P('M20 134H240', 'grade') + R(40, 24, 62, 110, 'opening') + C(92, 82, 3, 'dot') + ext('M106 82H140') + dV(134, 82, 134, 'HANDLE HEIGHT', '900 TO 1 100 mm'),
    'p3-door-locks-contained-use': () => doorE(['LOCKED DOOR', 'RELEASED ON THE', 'SPOT OR BY', 'SECURITY STAFF'], '', 'DETENTION'),
    'p3-door-electromagnetic-lock': () => doorE(['ELECTROMAGNETIC', 'LOCK ALLOWED', 'UNDER ITS RULES']) + R(58, 18, 26, 6, 'equip'),
    'p3-assembly-panic-hardware': () => P('M20 134H240', 'grade') + R(40, 24, 62, 110, 'opening') + R(46, 78, 50, 6, 'equip') + N(176, 62, ['OVER 100 PEOPLE:', 'PANIC BAR']),
  };

  const svg = (body, title) => `<svg class="bk-fig bk-det" viewBox="0 0 260 150" role="img"><title>${esc(title)}</title>${body}</svg>`;
  window.BKArt = {
    has: id => !!D[id],
    rule: r => D[r.id] ? svg(D[r.id](), 'Drawing: ' + r.title) : '',
    ids: () => Object.keys(D)
  };
})();
