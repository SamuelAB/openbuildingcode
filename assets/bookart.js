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
  };

  const svg = (body, title) => `<svg class="bk-fig bk-det" viewBox="0 0 260 150" role="img"><title>${esc(title)}</title>${body}</svg>`;
  window.BKArt = {
    has: id => !!D[id],
    rule: r => D[r.id] ? svg(D[r.id](), 'Drawing: ' + r.title) : '',
    ids: () => Object.keys(D)
  };
})();
