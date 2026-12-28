/* Small animated drawings for the Open Building Code.
   One per bug (data/issues.json id), one per fix (data/fixes.json id), one per page.
   Usage: BCArt.svg('CA-001') returns an SVG string; any <div data-art="KEY"> is filled on load.
   Colours and motion live in assets/style.css (.art ...). Motion stops under prefers-reduced-motion,
   so every drawing must also read correctly as a still picture. */
(function () {
  // ---------- helpers ----------
  const st = o => o ? ` style="${Object.entries(o).map(([k, v]) => `--${k}:${typeof v === 'number' && (k === 'd' || k === 't') ? v + 's' : typeof v === 'number' ? v + 'px' : v}`).join(';')}"` : '';
  const G = (cls, inner, o) => `<g class="${cls}"${st(o)}>${inner}</g>`;
  const T = (x, y, txt, cls = '', anchor = 'middle') => `<text class="${cls}" x="${x}" y="${y}" text-anchor="${anchor}">${txt}</text>`;
  const L = (x1, y1, x2, y2, cls = 's') => `<line class="${cls}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`;
  const R = (x, y, w, h, cls = 'f', rx = 2) => `<rect class="${cls}" x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}"/>`;
  const C = (x, y, r, cls = 'f') => `<circle class="${cls}" cx="${x}" cy="${y}" r="${r}"/>`;
  const P = (d, cls = 's', extra = '') => `<path class="${cls}" d="${d}" ${extra}/>`;

  // page with folded corner, optional label and text lines
  function doc(x, y, label = '', w = 30, h = 38, cls = 'f') {
    let s = P(`M${x} ${y}h${w - 7}l7 7v${h - 7}h${-w}z`, cls) + P(`M${x + w - 7} ${y}v7h7`, 's');
    const top = label ? y + 17 : y + 9;
    if (label) s += T(x + w / 2 - 2, y + 11, label, w < 26 ? 'sm' : '');
    for (let ly = top; ly < y + h - 3; ly += 6) s += L(x + 5, ly, x + w - 5, ly, 'ml');
    return s;
  }
  function tag(x, y, txt, cls = 'bf', tcls = 'tw') {
    const w = txt.length * 4.7 + 10;
    return R(x - w / 2, y - 7, w, 13, cls, 6.5) + T(x, y + 2.8, txt, tcls);
  }
  const lock = (x, y, c = 'b') => P(`M${x - 3.5} ${y - 2}v-3.5a3.5 3.5 0 0 1 7 0v3.5`, c) + R(x - 6, y - 2, 12, 9, c + 'f', 2);
  const check = (x, y, r = 6.5) => C(x, y, r, 'gf') + P(`M${x - r * .45} ${y}l${r * .3} ${r * .35}l${r * .55} ${-r * .65}`, 's', 'style="stroke:var(--surface);stroke-width:1.8"');
  const cross = (x, y, r = 6.5) => C(x, y, r, 'bf') + P(`M${x - r * .38} ${y - r * .38}l${r * .76} ${r * .76}M${x + r * .38} ${y - r * .38}l${-r * .76} ${r * .76}`, 's', 'style="stroke:var(--surface);stroke-width:1.8"');
  function arrow(x1, y1, x2, y2, cls = 'm') {
    const a = Math.atan2(y2 - y1, x2 - x1), h = 4.5;
    const p = d => `${(x2 - h * Math.cos(a + d)).toFixed(1)} ${(y2 - h * Math.sin(a + d)).toFixed(1)}`;
    return L(x1, y1, x2, y2, cls) + P(`M${p(.5)}L${x2} ${y2}L${p(-.5)}`, cls);
  }
  // house: x,y = bottom-left
  const house = (x, y, w = 28, cls = 'f') => P(`M${x} ${y}v${-w * .5}l${w / 2} ${-w * .42}l${w / 2} ${w * .42}v${w * .5}z`, cls) + R(x + w * .4, y - w * .3, w * .2, w * .3, 's', 0);
  // multi-storey building: x,y = top-left
  function bldg(x, y, w, h, floors = 3, cls = 'f') {
    let s = R(x, y, w, h, cls, 0);
    for (let i = 1; i < floors; i++) s += L(x, y + h * i / floors, x + w, y + h * i / floors, 'm');
    return s;
  }
  // town hall: x,y = top-left of a 28 x 30 box
  const civic = (x, y) => P(`M${x} ${y + 10}L${x + 14} ${y}L${x + 28} ${y + 10}z`, 'f') + R(x + 1, y + 26, 26, 4, 'f', 0) +
    [5, 11, 17, 23].map(c => L(x + c, y + 12, x + c, y + 26)).join('');
  const person = (x, y, c = 'f') => C(x, y, 4, c) + P(`M${x - 7} ${y + 15}a7 9 0 0 1 14 0z`, c);
  const bubble = (x, y, txt, c = 'as') => P(`M${x - 8} ${y - 7}h16v12h-9l-4 4v-4h-3z`, c) + T(x, y + 2, txt);
  const flame = (x, y) => P(`M${x} ${y - 9}c5 5 6 8 6 11a6 6 0 0 1-12 0c0-3 2-5 3-7c1 2 2 2 3-4z`, 'bf');
  const bolt = (x, y, c = 'wf') => P(`M${x + 2} ${y - 9}l-7 10h5l-2 8l7-10h-5z`, c);
  const win = (x, y, w, h, title = '') => R(x, y, w, h, 'f', 3) + L(x, y + 9, x + w, y + 9, 'm') + C(x + 5, y + 4.5, 1.2, 'mf') + C(x + 9, y + 4.5, 1.2, 'mf') + (title ? T(x + w / 2 + 4, y + 7, title, 'sm tm') : '');
  const cal = (x, y, txt, c = 'bf') => R(x, y, 28, 26, 'f', 3) + P(`M${x} ${y + 8}v-5a3 3 0 0 1 3-3h22a3 3 0 0 1 3 3v5z`, c) + T(x + 14, y + 20.5, txt);
  const barn = (x, y) => P(`M${x} ${y}v-14l5-8l9-5l9 5l5 8v14z`, 'f') + P(`M${x + 9} ${y}v-11h10v11M${x + 9} ${y - 11}l10 11M${x + 19} ${y - 11}l-10 11`, 's');
  const env = (x, y) => R(x, y, 20, 13, 'f', 1.5) + P(`M${x} ${y + 1}l10 7l10-7`, 's');
  const stairs = (x, y, s = 14) => R(x, y, s, s, 'ws', 0) + [1, 2, 3].map(i => L(x + s * i / 4, y, x + s * i / 4, y + s, 'w')).join('');
  const pause = (x, y, r = 12) => C(x, y, r, 'bf') + R(x - r * .42, y - r * .45, r * .28, r * .9, 'tk', 1) + R(x + r * .14, y - r * .45, r * .28, r * .9, 'tk', 1);
  const mag = (x, y, r = 9) => C(x, y, r, 'a') + L(x + r * .7, y + r * .7, x + r * 1.7, y + r * 1.7, 'a');
  const bugi = (x, y, s = 1) => `<g transform="translate(${x} ${y}) scale(${s})">` + P('M-6-4l-3-2M6-4l3-2M-7 1h-4M7 1h4M-6 5l-3 3M6 5l3 3', 'b') + `<ellipse class="bf" cx="0" cy="1" rx="6" ry="7"/>` + C(0, -7, 3.2, 'bf') + '</g>';
  const coin = (x, y) => C(x, y, 6, 'ws') + T(x, y + 2.8, '$', 'tw2');
  const braces = (x, y, cls = 'big') => T(x, y, '{ }', cls);
  const ground = (y = 98, x1 = 8, x2 = 152) => L(x1, y, x2, y, 's');
  const tiles = (x, y, cols, rows, red, tw = 18, th = 12, gap = 4) => {
    let s = '';
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const i = r * cols + c, hot = red.includes(i);
      const t = R(x + c * (tw + gap), y + r * (th + gap), tw, th, hot ? 'bs' : 'ns') + L(x + c * (tw + gap) + 4, y + r * (th + gap) + th / 2, x + c * (tw + gap) + tw - 4, y + r * (th + gap) + th / 2, hot ? 'b' : 'ml');
      s += hot ? G('pulse', t, { d: i * .15 }) : t;
    }
    return s;
  };

  // ---------- bugs (viewBox 160 x 110) ----------
  const S = {};

  S['CA-001'] = ['The national code is free, but the standards it points to are locked behind a price.',
    doc(12, 30, 'Code', 32, 42) + tag(28, 84, 'free', 'gf') +
    [16, 46, 76].map((y, i) => arrow(48, 51, 92, y + 9, 'm dash') + doc(96, y, '', 18, 22) + G('pulse', lock(114, y + 18), { d: i * .4 }) +
      T(120, y + 10, ['Wiring', 'Alarms', 'Sprinklers'][i], 'sm', 'start') + G('blink', T(120, y + 19, '$', 'tb', 'start'), { d: i * .4 })).join('')];

  S['CA-002'] = ['The Canadian Electrical Code is law everywhere, yet it is a product you must buy.',
    doc(40, 22, '', 44, 58) + R(48, 26, 26, 11, 'af', 2) + T(61, 34.5, 'LAW', 'tw') + bolt(62, 58) + T(62, 76, 'wiring', 'sm tm') +
    G('shake', L(84, 30, 104, 44, 'm') + P('M98 42l10-6l16 10l-10 16l-16-10z', 'bs') + C(105, 44, 1.6, 'bf') + T(112, 54, '$', 'tb big'), { t: 2.6 }) +
    T(80, 98, 'sold by a private body', 'tm')];

  S['CA-003'] = ['The free code is a PDF. There is no structured, machine-readable edition.',
    doc(16, 28, 'PDF', 36, 48) + L(60, 52, 96, 52, 'm dash') + G('blink', cross(78, 52, 7)) +
    G('blink', braces(124, 58, 'huge tm'), { t: 3 }) + T(124, 76, 'no data', 'tm') + T(124, 86, 'no links', 'tm')];

  S['CA-004'] = ['Thirteen jurisdictions enforce three editions of the building code at once.',
    (() => {
      const j = [['BC', 'as'], ['AB', 'as'], ['SK', 'as'], ['MB', 'as'], ['ON', 'as'], ['QC', 'as'], ['NB', 'as'], ['NS', 'as'], ['PE', 'as'], ['NL', 'gs'], ['YT', 'as'], ['NT', 'as'], ['NU', 'bs']];
      return j.map(([n, c], i) => {
        const x = 12 + (i % 5) * 28 + (i >= 10 ? 28 : 0), y = 10 + Math.floor(i / 5) * 22;
        const t = R(x, y, 24, 17, c, 3);
        return c === 'as' ? t : G('pulse', t, { d: i * .1 });
      }).join('') +
        [['2015', 'bs'], ['2020', 'as'], ['2025', 'gs']].map(([n, c], i) => R(26 + i * 40, 86, 8, 8, c, 2) + T(37 + i * 40, 93, n, 'tm', 'start')).join('');
    })()];

  S['CA-005'] = ['A code published every five years takes close to ten years to reach the job site.',
    L(14, 72, 148, 72, 's') + [[22, '2020'], [70, '2025'], [118, '2030']].map(([x, t]) => L(x, 68, x, 76) + T(x, 87, t, 'tm')).join('') +
    doc(13, 22, '', 18, 22) + T(22, 16, 'published') + house(104, 66, 22) + T(115, 36, 'job site') +
    G('go', C(22, 60, 4, 'af'), { x: 78, t: 6 }) + T(70, 104, 'about 9 years', 'tb')];

  S['CA-006'] = ['Code changes are decided behind closed doors, with no published cost or reason.',
    G('go', doc(8, 40, '', 18, 22), { x: 34, t: 4 }) + R(52, 28, 50, 46, 'kf', 4) + T(77, 60, '?', 'huge tk') + T(77, 88, 'in camera', 'tm') +
    arrow(104, 51, 120, 51) + doc(124, 38, '', 22, 26) + G('blink', tag(136, 78, '$ ?')) + T(136, 30, 'rule', 'tm')];

  S['CA-007'] = ['The same alternative solution is accepted in one city and refused in the next.',
    doc(66, 30, '', 28, 34) + arrow(64, 46, 46, 46) + arrow(96, 46, 114, 46) + civic(14, 34) + civic(118, 34) +
    T(28, 78, 'City A', 'tm') + T(132, 78, 'City B', 'tm') + G('pulse', check(28, 22)) + G('pulse', cross(132, 22), { d: 1.2 }) +
    T(80, 98, 'no shared precedent', 'tm')];

  S['CA-008'] = ['Energy tiers turn one national code into many: each province picks its own step.',
    P('M14 96h26v-14h26v-14h26v-14h26v-14h26v56z', 'f') + [1, 2, 3, 4, 5].map(i => T(1 + i * 26, 106 - i * 14 + (i ? 0 : 0), i, 'tm')).join('') +
    G('bob', C(27, 72, 6, 'af')) + G('bob', C(79, 44, 6, 'wf'), { d: .5 }) + G('bob', C(105, 30, 6, 'gf'), { d: 1 }) + T(112, 18, 'differs in 3 provinces', 'tm sm') + T(40, 20, 'Tier', 'tm')];

  S['CA-009'] = ['An archived official page still shows old adoption dates, next to the current tracker.',
    win(10, 26, 58, 50, 'archived') + T(39, 62, '2015', 'big') + win(92, 26, 58, 50, 'current') + T(121, 62, '2020', 'big') +
    G('blink', T(80, 60, '≠', 'huge tb')) + T(80, 94, 'the old page is still online', 'tm')];

  S['CA-010'] = ['Nobody measured whether the 2025 harmonization target was met.',
    C(62, 54, 30, 'bs') + C(62, 54, 20, 'f') + C(62, 54, 10, 'bf') + T(62, 100, 'target: 2025', 'tm') +
    G('shake', P('M110 60L138 24', 's') + P('M110 60l1-9M110 60l9-2', 's') + P('M138 24l-7 1M138 24l-1 7M134 29l-7 1M134 29l-1 7', 'm'), { t: 1.4 }) +
    G('blink', T(132, 76, 'hit or miss?', 'tb'))];

  S['ON-001'] = ['Ontario wrote its own full code until the end of 2024, then switched to the national code plus amendments.',
    L(14, 36, 148, 36, 'a') + T(14, 28, 'National code', 'ta', 'start') + P('M14 80H84C104 80 100 36 122 36', 'b draw', 'pathLength="100"') +
    T(14, 94, 'Ontario\'s own code', 'tb', 'start') + G('pulse', C(122, 36, 5, 'bf')) + T(124, 54, '2025', '')];

  S['ON-002'] = ['Ontario mixes editions: a 2020 building code with a 2015 energy code.',
    R(30, 16, 100, 20, 'as', 3) + T(80, 29.5, 'Building 2020') + G('blink', R(30, 42, 100, 20, 'bs', 3) + T(80, 55.5, 'Energy 2015', 'tb'), { t: 3 }) +
    R(30, 68, 100, 20, 'ws', 3) + T(80, 81.5, 'Fire 2015 + 2020', 'tw2') + T(80, 103, 'three editions at once', 'tm')];

  S['ON-003'] = ['Bill 17 removes municipal standards that sit above the Ontario code, including green standards.',
    bldg(52, 44, 56, 54, 3) + T(80, 76, 'Ontario code') + ground() +
    G('go', R(52, 30, 56, 12, 'gs', 2) + T(80, 39, 'local standard', 'tg sm'), { y: -22, t: 4.5 }) + T(134, 60, 'Bill 17', 'tm')];

  S['ON-004'] = ['Part of Ontario\'s building code is not online. You get it by emailing the ministry.',
    civic(10, 44) + T(24, 86, 'Ministry', 'tm') + G('go', env(44, 56), { x: 56, t: 4 }) + person(134, 54) + T(134, 86, 'you', 'tm') +
    win(54, 8, 52, 30, 'e-Laws') + G('blink', cross(80, 26, 6)) + T(80, 102, 'by email only', 'tb')];

  S['QC-001'] = ['Two building codes are legally usable in Quebec, with no end date.',
    doc(14, 26, 'old', 32, 42) + doc(56, 26, 'new', 32, 42) + check(42, 30, 5.5) + check(84, 30, 5.5) + T(51, 82, 'both valid', 'tm') +
    cal(112, 30, '') + G('blink', T(126, 52, '?', 'big tb')) + T(126, 70, 'until when?', 'tb')];

  S['QC-002'] = ['Small residential buildings fall outside Quebec\'s provincial code and under each town\'s by-law.',
    P('M10 52a36 30 0 0 1 72 0z', 'as') + L(46, 52, 46, 98, 's') + bldg(26, 58, 40, 40, 3) + T(46, 40, 'Provincial') + ground() +
    house(96, 98, 22) + house(126, 98, 22) + G('pulse', tag(107, 66, 'A', 'wf'), { d: 0 }) + G('pulse', tag(137, 66, 'B', 'bf'), { d: .8 }) + T(122, 52, 'by-laws', 'tm')];

  S['QC-003'] = ['Quebec adopts the 2020 fire code, and each town can add a fire by-law that names its own edition.',
    [[12, '2010', 'bf'], [66, '2015', 'wf'], [120, '2020', 'af']].map(([x, y, c], i) => civic(x, 40) + G('pulse', flame(x + 14, 28), { d: i * .5 }) + tag(x + 14, 86, y, c)).join('')];

  S['QC-004'] = ['Quebec suspended its whole new code over a number of contested provisions.',
    doc(50, 14, '', 60, 80) + L(56, 35, 92, 35, 'b') + L(56, 59, 84, 59, 'b') + L(56, 77, 96, 77, 'b') +
    G('pulse', pause(80, 54, 15), { t: 2 }) + T(134, 40, 'a few', 'tb') + T(134, 50, 'articles', 'tb') + T(80, 106, 'whole code paused', 'tm')];

  S['QC-005'] = ['Granby was told to install sprinklers over an indoor swimming pool.',
    L(10, 14, 150, 14, 's') + [30, 62, 98, 130].map((x, i) => L(x, 14, x, 22) + P(`M${x - 5} 22h10`, 'b') +
      [0, 1, 2].map(k => G('go', C(x - 4 + k * 4, 26, 1.4, 'af'), { y: 42, x: (k - 1) * 4, t: 1.6, d: i * .25 + k * .35 })).join('')).join('') +
    R(14, 72, 132, 26, 'as', 3) + G('move', P('M22 80q6-5 12 0t12 0t12 0t12 0t12 0t12 0t12 0t12 0t12 0', 'a'), { x: 8, t: 1.8 }) + T(80, 94, 'indoor pool', 'ta')];

  S['QC-006'] = ['Quebec changes about one in five articles of the national code.',
    tiles(26, 12, 5, 4, [2, 6, 13, 19]) + G('move', L(24, 8, 24, 78, 'a'), { x: 112, t: 3 }) + T(80, 96, '1 article in 5 changed', 'tb')];

  S['BC-001'] = ['Vancouver publishes its own building by-law instead of using the BC code.',
    doc(20, 22, '', 46, 60) + T(43, 96, 'Provincial code', 'tm') + G('blink', T(86, 58, '≠', 'big tb')) +
    G('bob', doc(102, 34, '', 32, 40, 'ws')) + T(118, 90, 'Vancouver', 'tw2') + T(118, 100, 'own by-law', 'tw2 sm')];

  S['BC-002'] = ['The energy step required for the same house changes from one BC town to the next.',
    ground(92) + [[14, 'Step 3', 'af'], [64, 'Step 4', 'wf'], [114, 'Step 5', 'gf']].map(([x, t, c], i) => house(x, 92, 30) + G('bob', tag(x + 15, 44, t, c), { d: i * .5 })).join('') +
    T(80, 105, 'same house, three towns', 'tm')];

  S['AB-001'] = ['Alberta builders ask the province to pause the 2025 code, citing added cost per house.',
    doc(16, 24, '2025', 36, 46) + G('pulse', pause(52, 26, 9)) + house(102, 92, 32) + ground(92, 84, 152) +
    G('go', coin(118, 58), { y: -22, t: 3 }) + G('go', coin(132, 62), { y: -22, t: 3, d: 1 }) + T(118, 20, '+$17k to $40k', 'tb') + T(118, 30, '(reported)', 'tm sm') + T(34, 84, 'pause?', 'tm')];

  S['AB-002'] = ['Alberta changes about one in six national articles and drops the farm building rules.',
    tiles(12, 18, 3, 2, [4]) + T(54, 62, '1 in 6 changed', 'tb') + barn(110, 60) + G('blink', P('M104 26l40 38M144 26l-40 38', 'b')) + T(124, 76, 'farm rules', 'tm') + T(124, 86, 'removed', 'tb')];

  S['NS-001'] = ['Nova Scotia phases in energy tiers on four different dates through 2029.',
    P('M12 98h30v-16h30v-16h30v-16h30v-16h18', 's') + ['2026', '2027', '2027', '2029'].map((t, i) => T(57 + i * 30, 94 - i * 16, t, 'tm sm')).join('') +
    G('move', C(27, 92, 5, 'af'), { x: 104, y: -60, t: 5 }) + G('blink', doc(126, 4, '2030', 26, 24, 'ws'), { t: 3 }) + T(40, 30, '4 steps', '') + T(40, 40, 'one code', 'tm')];

  S['NL-001'] = ['Newfoundland and Labrador is first on the 2025 code but has no province-wide plumbing or energy code.',
    R(14, 62, 40, 36, 'gs', 2) + T(34, 86, '1', 'big tg') + G('bob', tag(34, 48, '2025 code', 'gf')) +
    G('blink', R(72, 30, 74, 22, 'b dash', 3), { t: 3 }) + T(109, 44, 'Plumbing: by town', 'tb sm') +
    G('blink', R(72, 62, 74, 22, 'b dash', 3), { t: 3, d: 1.5 }) + T(109, 76, 'Energy: none', 'tb sm')];

  S['NU-001'] = ['Nunavut still enforces the 2015 codes.',
    cal(24, 38, '') + T(38, 59, '2015', '') + P('M24 64l5 8l4-6l4 9l5-8l4 7l3-5', 'a') + T(38, 86, 'frozen', 'ta') +
    G('go', doc(66, 20, '2020', 28, 26), { x: 62, t: 4 }) + G('go', doc(66, 62, '2025', 28, 26), { x: 62, t: 4, d: 2 })];

  S['NT-001'] = ['The Northwest Territories adopted the building and fire codes, but no plumbing or energy code.',
    R(26, 14, 50, 34, 'gs', 3) + T(51, 30, 'Building') + check(68, 40, 5) + R(84, 14, 50, 34, 'gs', 3) + T(109, 30, 'Fire') + check(126, 40, 5) +
    G('blink', R(26, 56, 50, 34, 'b dash', 3) + T(51, 76, 'Plumbing', 'tb'), { t: 3 }) + G('blink', R(84, 56, 50, 34, 'b dash', 3) + T(109, 76, 'Energy', 'tb'), { t: 3, d: 1.5 }) + T(80, 104, '2 of 4 codes', 'tm')];

  S['YT-001'] = ['Yukon has no energy code in regulation.',
    house(14, 92, 50) + ground(92) + G('blink', C(39, 74, 9, 'b dash') + bolt(39, 74, 'bf'), { t: 2.6 }) +
    ['Building', 'Fire', 'Plumbing'].map((t, i) => check(90, 22 + i * 18, 5.5) + T(100, 25 + i * 18, t, '', 'start')).join('') +
    G('blink', cross(90, 76, 5.5), { t: 2.6 }) + T(100, 79, 'Energy', 'tb', 'start')];

  S['CA-011'] = ['Small apartment buildings need two exit stairs in Canada. Most peer countries allow one.',
    R(8, 30, 74, 40, 'f', 0) + G('pulse', stairs(11, 43), { t: 3 }) + G('pulse', stairs(65, 43), { t: 3 }) + R(28, 34, 16, 32, 'as', 0) + R(46, 34, 16, 32, 'as', 0) +
    T(45, 22, 'Canada') + T(45, 84, '2 stairs', 'tb') +
    R(100, 30, 52, 40, 'f', 0) + stairs(119, 43) + R(103, 34, 14, 32, 'as', 0) + R(135, 34, 14, 32, 'as', 0) + T(126, 22, 'Peers') + T(126, 84, '1 stair', 'tg') + T(80, 102, 'same homes, smaller lot', 'tm')];

  S['CA-012'] = ['Mid-rise elevators cost about three times more in North America than in Europe.',
    R(26, 14, 22, 62, 'f', 0) + G('move', R(29, 52, 16, 20, 'as', 1), { y: -34, t: 3 }) + T(37, 87, 'Europe') + T(37, 104, '1x', 'tg big') +
    R(92, 14, 38, 62, 'f', 0) + G('move', R(96, 44, 30, 28, 'bs', 1), { y: -26, t: 3 }) + T(111, 87, 'Canada') + T(111, 104, '3x', 'tb big') +
    [0, 1, 2].map(i => G('pulse', coin(142, 28 + i * 16), { d: i * .3 })).join('')];

  S['CA-013'] = ['Each code cycle adds cost to a home, and nothing caps the total.',
    house(52, 98, 44) + ground() + [0, 1, 2, 3].map(i => G('pop', R(62, 46 - i * 13, 24, 11, 'ws', 2) + T(74, 54.5 - i * 13, '+$', 'tw2'), { d: i * .7, t: 5 })).join('') +
    G('blink', L(18, 22, 142, 22, 'b dash')) + T(122, 16, 'cap?', 'tb') + T(126, 70, 'per cycle', 'tm')];

  S['CA-014'] = ['The simplified wind and earthquake method has so many limits that ordinary houses need an engineer.',
    house(40, 92, 40) + ground(92, 8, 100) + [40, 56, 72].map((y, i) => G('go', arrow(6, y, 22, y, 'a'), { x: 12, t: 1.8, d: i * .3 })).join('') +
    [0, 1, 2, 3, 4].map(i => L(104, 20 + i * 9, 128, 20 + i * 9, 'ml') + T(136, 23 + i * 9, '×', 'tb')).join('') + T(120, 12, '10 limits', 'tm') +
    G('pop', C(124, 82, 15, 'b') + T(124, 85, 'engineer', 'tb sm'), { t: 4 })];

  S['CA-015'] = ['No national interpretation service: every official reads the same clause differently.',
    R(64, 36, 32, 34, 'f', 3) + T(80, 62, '§', 'huge') + person(22, 60) + person(138, 60) + person(80, 88) +
    G('pop', bubble(34, 38, 'A', 'as'), { t: 4 }) + G('pop', bubble(126, 38, 'B', 'bs'), { t: 4, d: .6 }) + G('pop', bubble(102, 84, 'C', 'ws'), { t: 4, d: 1.2 }) + T(80, 18, 'one clause, three answers', 'tm')];

  S['CA-016'] = ['Machine-readable codes are being studied, but slowly and out of public view.',
    braces(80, 34, 'huge') + R(24, 52, 112, 12, 'f', 6) + G('growx', R(24, 52, 30, 12, 'af', 6), { t: 7 }) + T(80, 80, 'slow progress', 'tm') +
    R(86, 44, 56, 28, 'kf', 3) + T(114, 61, 'not public', 'tk')];

  S['CA-017'] = ['Every province wrote its own rules for renovating existing buildings.',
    bldg(58, 34, 44, 64, 4) + ground() + P('M52 98V40M108 98V40M52 56h56M52 78h56', 'w') +
    G('pop', tag(26, 30, 'Quebec', 'af'), { t: 5 }) + G('pop', tag(134, 50, 'Manitoba', 'wf'), { t: 5, d: .6 }) + G('pop', tag(124, 80, 'Nova Scotia', 'bf'), { t: 5, d: 1.2 }) + T(80, 18, 'renovation rules', 'tm')];

  S['CA-018'] = ['The national farm building rules are dropped by some provinces and amended by others.',
    barn(66, 86) + ground(86) + G('pop', tag(46, 26, 'Alberta: removed'), { t: 5 }) + G('pop', tag(104, 44, 'Nova Scotia: removed'), { t: 5, d: .6 }) + G('pop', tag(52, 100, 'Manitoba: amended', 'wf'), { t: 5, d: 1.2 }) + T(134, 82, 'same barn', 'tm')];

  S['PE-001'] = ['PEI\'s amendment still points at the 2015 national code, which is no longer in force.',
    doc(14, 20, '2020', 34, 44) + T(31, 76, 'in force', 'tg') + R(30, 84, 40, 14, 'ws', 3) + T(50, 94, 'amendment', 'tw2 sm') +
    P('M112 20h27l7 7v37h-34z', 'm dash') + T(129, 44, '2015', 'tm') + T(129, 76, 'replaced', 'tm') + G('blink', arrow(72, 90, 112, 62, 'b dash')) + T(100, 96, 'points here', 'tb sm')];

  S['YT-002'] = ['Yukon modifies the 2020 code with a regulation written in 2014.',
    doc(50, 12, '2020', 60, 78) + G('shake', R(62, 46, 60, 22, 'ws', 3) + T(92, 60.5, '2014 patch', 'tw2') + C(67, 51, 1.5, 'wf') + C(117, 63, 1.5, 'wf'), { t: 3 }) + T(80, 104, 'older than the code it changes', 'tm sm')];

  S['SK-002'] = ['Saskatchewan treats the whole province as a single energy climate zone.',
    P('M56 8h44v90h-48z', 'f') + P('M56 8h44v30h-45.3z', 'as') + P('M52.7 68h47.3v30h-48z', 'ws') +
    G('spin', P('M78 16v14M71 19.5l14 7M85 19.5l-14 7', 'a')) + G('pulse', C(78, 83, 6, 'wf')) + T(34, 26, 'cold', 'ta') + T(32, 86, 'mild', 'tw2') +
    P('M106 10h6v86h-6', 's') + G('blink', T(134, 50, 'one', 'tb') + T(134, 60, 'zone', 'tb'), { t: 3 })];

  S['ON-005'] = ['Ontario\'s amendments to the national code run to about 820 pages and 586 instructions.',
    doc(14, 44, 'Code', 30, 40) + T(64, 68, '+', 'huge tm') +
    [0, 1, 2, 3, 4, 5, 6, 7].map(i => G('pop', R(84, 78 - i * 7, 52, 8, i % 2 ? 'ws' : 'bs', 1.5), { d: i * .3, t: 6 })).join('') +
    T(110, 18, '586 amendments', 'tb') + T(110, 100, 'about 820 pages', 'tm')];

  // ---------- ambiguity found in appeal decisions (Dec 2026) ----------
  S['CA-024'] = ['How much window is allowed near the property line takes three linked articles to work out.',
    L(112, 10, 112, 98, 'b dash') + T(126, 20, 'lot line', 'tb sm') + house(30, 98, 60) + ground() +
    G('pulse', R(70, 70, 10, 12, 'as', 1), { t: 3 }) + G('blink', R(80, 58, 8, 8, 'bs', 1), { t: 3 }) +
    arrow(92, 88, 110, 88, 'm') + arrow(110, 88, 92, 88, 'm') + T(101, 84, '1.5 m', 'sm tm') + G('pop', T(140, 60, '?', 'huge tb'), { t: 4 })];

  S['CA-025'] = ['A driveway cut into a slope: does it count when measuring how many storeys the house has?',
    P('M8 60L60 60L60 98L84 98L84 60L152 40', 's') + bldg(48, 20, 48, 78, 3) + R(62, 80, 20, 18, 'ws', 0) +
    G('blink', L(8, 60, 152, 60, 'a dash'), { t: 3 }) + G('blink', L(8, 98, 152, 98, 'b dash'), { t: 3, d: 1.5 }) +
    T(130, 56, 'grade?', 'ta sm') + T(130, 94, 'or here?', 'tb sm')];

  S['CA-026'] = ['The same seven-bedroom house is one suite or seven, depending on the leases.',
    R(30, 24, 100, 64, 'f', 0) + [0, 1, 2, 3].map(i => L(30 + i * 25, 24, 30 + i * 25, 88, 'm')).join('') + L(30, 56, 130, 56, 'm') +
    G('pop', doc(4, 30, '', 20, 26), { t: 5 }) + T(14, 70, '1 lease', 'tm sm') +
    G('pop', [0, 1, 2].map(i => doc(136, 14 + i * 26, '', 16, 20)).join(''), { t: 5, d: 1 }) + T(144, 100, '7 leases', 'tm sm') + T(80, 104, 'one plan, two answers', 'tb sm')];

  S['CA-027'] = ['A gym in an apartment building: a minor use, or a second class of building? No number decides.',
    bldg(40, 16, 80, 82, 4) + ground() + G('pulse', R(44, 78, 30, 18, 'ws', 0), { t: 3 }) + T(59, 90, 'gym', 'tw2 sm') +
    G('pop', tag(80, 8, 'minor or major?', 'bf'), { t: 4 })];

  S['CA-028'] = ['Appeal decisions settle one project each, and the same question comes back the next year.',
    [0, 1, 2].map(i => G('pop', doc(14 + i * 22, 22 + i * 6, '', 22, 30), { d: i * .5, t: 6 })).join('') + T(46, 82, 'decisions', 'tm sm') +
    doc(112, 22, 'Code', 32, 44) + G('blink', arrow(84, 44, 108, 44, 'b dash'), { t: 2.5 }) + cross(96, 60, 6) + T(128, 82, 'unchanged', 'tb sm')];

  S['CA-036'] = ['One door on a plan. Called a walk-in closet it needs 610 mm, called a room 760 mm, called a utility room 810 mm, and the code defines none of the names.',
    R(14, 20, 64, 70, 'f', 2) + R(40, 86, 16, 6, 'bs', 1) + G('blink', T(46, 60, '?', 'tb'), { t: 2 }) +
    [['closet', '610'], ['room', '760'], ['utility', '810']].map(([t, w], i) => G('pop', T(92, 36 + i * 22, t, 'sm', 'start') + T(146, 36 + i * 22, w + ' mm', 'tb sm', 'end'), { d: .4 + i * .5, t: 6 })).join('')];

  S['CA-037'] = ['Plain hollow block cracks and leaks when soil pushes on it; block with steel, grout, a bond beam and a drain holds. The code allows the plain kind for shallow soil, and about 100 Quebec towns ban both.',
    T(40, 12, 'plain block', 'tb sm') + R(8, 30, 20, 58, 'ws', 0) + [0, 1, 2, 3, 4, 5, 6, 7].map(i => R(28, 24 + i * 8, 14, 8, 'f', 0)).join('') +
    G('move', arrow(12, 52, 24, 52, 'b'), { x: 2 }) + G('blink', P('M28 49l5 1l4-1l5 1', 'b'), { t: 2 }) +
    [0, 1, 2].map(i => G('pop', C(48 + i * 4, 58 + i * 6, 1.6, 'bf'), { d: i * .5, t: 4 })).join('') + L(42, 88, 66, 88, 's') +
    T(120, 12, 'reinforced block', 'tg sm') + R(88, 30, 20, 58, 'ws', 0) + [0, 1, 2, 3, 4, 5, 6, 7].map(i => R(108, 24 + i * 8, 14, 8, i ? 'f' : 'as', 0)).join('') +
    L(115, 24, 115, 92, 'a') + C(102, 86, 3, 'gs') + L(122, 88, 146, 88, 's') + G('pop', check(138, 52, 6), { t: 5 }) +
    T(80, 104, 'fix the code rule, drop the town bans', 'tm sm')];

  S['CA-030'] = ['A lobbying return lists meetings and subjects, but the line for money spent on lobbying is blank.',
    R(30, 8, 100, 92, 'f', 4) + T(80, 22, 'Lobbying return') + [['Subject', 'g'], ['Meetings', 'g'], ['Public funding', 'g']].map(([t], i) => T(40, 40 + i * 14, t, 'sm', 'start') + check(118, 37 + i * 14, 4.5)).join('') +
    T(40, 84, 'Spent on lobbying', 'sm', 'start') + G('blink', R(104, 77, 20, 10, 'bs', 2) + T(114, 85, '?', 'tb sm'), { t: 2 })];
  S['CA-029'] = ['Greenhouse gas levels added to the code without a published benefit.',
    house(20, 98, 44) + ground() + ['A', 'B', 'C', 'D', 'E', 'F'].map((t, i) => G('pop', R(80 + i * 12, 70 - i * 8, 10, 28 + i * 8, i > 3 ? 'bs' : 'ws', 1), { d: i * .3, t: 6 }) + T(85 + i * 12, 104, t, 'sm tm')).join('') +
    T(112, 18, 'benefit: ?', 'tb')];

  S['ON-006'] = ['Ontario\'s list of code dispute rulings says the data is not available.',
    win(24, 18, 112, 70, 'Open data') + T(80, 52, 'not available', 'tb') + T(80, 70, 'since 2017', 'tm sm') + G('blink', C(80, 38, 4, 'bf'), { t: 2 })];

  S['BC-003'] = ['Small buildings were asked to follow the large-building rules to get a faster permit.',
    bldg(14, 50, 40, 48, 2) + ground() + T(34, 42, 'small', 'tm') + arrow(60, 74, 96, 74, 'b dash') + T(78, 66, 'faster?', 'tb sm') +
    doc(104, 30, 'Large', 40, 50, 'bs') + G('pop', cross(140, 32, 6), { t: 4 })];

  S['BC-004'] = ['The earthquake rules were adopted first and costed ten months later.',
    L(10, 70, 150, 70, 's') + L(36, 64, 36, 76) + T(36, 88, 'adopted', 'tm sm') + L(120, 64, 120, 76) + T(120, 88, 'cost study', 'tb sm') +
    G('go', C(36, 70, 4, 'af'), { x: 84, t: 3 }) + G('shake', bldg(62, 20, 34, 38, 3), { t: 2 }) + T(78, 104, '10 months', 'tm')];

  S['BC-005'] = ['In a walk-up with no elevator, which homes must be adaptable is unclear.',
    bldg(40, 22, 80, 76, 3) + ground() + stairs(46, 76) + [0, 1, 2].map(i => G('pop', T(104, 40 + i * 25, '?', 'big tb'), { d: i * .5, t: 5 })).join('') + T(80, 14, 'which units?', 'tm sm')];

  S['AB-003'] = ['Two and a half years to decide whether storage racks are part of the building.',
    R(20, 30, 120, 68, 'f', 0) + ground() + [0, 1, 2].map(i => R(34 + i * 34, 44, 24, 54, 's', 0) + L(34 + i * 34, 62, 58 + i * 34, 62) + L(34 + i * 34, 80, 58 + i * 34, 80)).join('') +
    G('shake', C(46, 54, 5, 'ws'), { t: 2 }) + G('pop', tag(80, 18, '2.5 years', 'bf'), { t: 4 })];

  // ---------- home page: the two routes ----------
  // ---- bugs added after the first set of drawings
  S['CA-019'] = ['A guard is needed over 600 mm in the rule, but at 600 mm or more in the note that explains it.',
    T(40, 11, 'the rule', 'tm sm') + tag(40, 23, 'over 600', 'af') + T(118, 11, 'its note', 'tm sm') + tag(118, 23, '600 or more', 'wf') +
    ground(92) + R(16, 60, 56, 32, 'f', 0) + G('blink', P('M70 60v-18M56 60v-18M56 46h14', 'b dash') + T(84, 52, '?', 'tb big')) +
    L(100, 60, 100, 92, 'm') + L(96, 60, 104, 60, 'm') + L(96, 92, 104, 92, 'm') + T(128, 79, 'exactly 600', 'tm') + T(80, 104, 'guard or no guard?', 'tb sm')];

  S['CA-020'] = ['Private and public stairs get different step sizes, but the two words are defined only in table footnotes.',
    T(39, 16, 'Definitions', 'tm') + doc(12, 22, '', 54, 50) + G('pop', cross(72, 48), { t: 5 }) +
    R(90, 22, 58, 36, 'f', 2) + L(90, 31, 148, 31, 'm') + L(90, 40, 148, 40, 'm') + L(90, 49, 148, 49, 'm') + L(119, 22, 119, 58, 'm') +
    G('pulse', R(90, 62, 58, 13, 'ws', 2)) + T(119, 71, 'footnote', 'sm tw2') + T(80, 96, '"private" or "public" stair?', 'tm')];

  S['CA-021'] = ['A bedroom escape window has a minimum size but no maximum height above the floor.',
    T(60, 13, 'escape window', 'tm') + ground(92) + R(104, 18, 8, 74, 'f', 0) + R(104, 24, 8, 16, 'as', 0) +
    G('bob', person(66, 77)) + P('M78 66l18-22', 'm dash') +
    L(126, 40, 126, 92, 'b') + L(122, 40, 130, 40, 'b') + L(122, 92, 130, 92, 'b') + T(143, 64, 'no', 'tb sm') + T(143, 72, 'limit', 'tb sm') + T(60, 104, 'allowed, but out of reach', 'tb sm')];

  S['CA-022'] = ['The part of the code written for small buildings sends you to a table in the part for large ones.',
    doc(16, 28, 'Part 9', 42, 52) + T(37, 92, 'small buildings', 'tm sm') + doc(102, 28, 'Part 3', 42, 52, 'ws') + T(123, 92, 'large buildings', 'tm sm') +
    T(80, 46, 'stair width', 'tb sm') + G('move', P('M62 54H96M91 50l5 4l-5 4', 'b'), { x: 3 }) + T(80, 104, 'meant to stand alone', 'tm')];

  S['CA-023'] = ['Two handrail exemptions that sit side by side describe the homes they cover in two different ways.',
    R(12, 18, 136, 22, 'f', 3) + T(20, 32, '(3)  "a single dwelling unit"', 'sm', 'start') +
    T(80, 54, '≠', 'big tb') +
    R(12, 60, 136, 22, 'ws', 3) + T(20, 74, '(4)  "one unit, or a house with a suite"', 'sm', 'start') + T(80, 100, 'same stair, two scopes', 'tm')];

  S['NU-002'] = ['Nunavut deletes the energy-efficiency section of the code for houses.',
    doc(18, 18, '', 48, 66) + R(24, 50, 36, 16, 'bs', 1) + T(42, 60.5, 'energy', 'sm tb') + G('pop', cross(72, 58), { t: 5 }) +
    ground(88, 88, 150) + house(100, 88, 36) + T(118, 36, 'no energy rules', 'tb sm') + T(118, 100, 'new houses', 'tm')];

  S['NL-002'] = ['Outside towns with their own by-law, no building code applies to a new house.',
    ground(86) + house(18, 86, 36) + G('pulse', cross(36, 36)) + T(36, 24, 'no code', 'tb') +
    R(98, 38, 38, 48, 'f', 0) + [0, 1, 2].map(r => [0, 1].map(c => R(104 + c * 15, 44 + r * 13, 9, 8, 'as', 0)).join('')).join('') + check(117, 28) + T(117, 16, 'code applies', 'tg sm') +
    T(80, 101, 'houses are left out', 'tm')];

  S['NL-003'] = ['Buildings must meet the national code and a United States life-safety code that has to be bought.',
    T(31, 26, 'National') + doc(10, 32, '', 42, 44) + tag(31, 90, 'free', 'gf') + T(129, 26, 'US code') + doc(108, 32, '', 42, 44, 'ws') + tag(129, 90, 'paid', 'bf') +
    R(68, 44, 24, 34, 'f', 0) + R(76, 66, 8, 12, 's', 0) + G('move', P('M54 58h10M60 54l4 4l-4 4', 's'), { x: 2 }) + G('move', P('M106 58h-10M100 54l-4 4l4 4', 'b'), { x: -2 }) +
    T(80, 12, 'one building, two codes', 'tm')];

  S['NL-004'] = ['New editions of the codes take effect automatically, and no notice says which edition is in force.',
    doc(18, 24, '2020', 34, 42) + doc(108, 24, '2025', 34, 42, 'as') + T(80, 36, '6 months', 'tm sm') + G('move', P('M58 46h44M97 42l5 4l-5 4', 's'), { x: 3 }) +
    R(40, 78, 80, 15, 'ns', 3) + T(80, 88, 'no notice in law', 'sm tm') + G('blink', T(134, 90, '?', 'tb big'))];

  S['QC-007'] = ['City by-laws in Quebec still name code editions from 1985 to 2015 for small buildings.',
    T(80, 13, 'the province is on 2020', 'tm') + ground(82) + house(14, 82, 26) + house(67, 82, 26) + house(120, 82, 26) +
    G('pop', tag(27, 36, '1995', 'bf'), { t: 6 }) + G('pop', tag(80, 36, '2005', 'wf'), { d: .5, t: 6 }) + G('pop', tag(133, 36, '2015', 'wf'), { d: 1, t: 6 }) +
    T(80, 98, 'three towns, three old editions', 'tm sm')];

  S['QC-008'] = ['Many cities post only a consolidated copy of their by-law that says it has no legal value.',
    doc(20, 18, '', 44, 56) + T(42, 12, 'what you can read', 'tm sm') + G('bob', tag(42, 88, 'no legal value', 'bf')) + T(80, 50, '≠', 'big tb') +
    T(120, 12, 'the law', 'tm sm') + doc(98, 20, '', 30, 38) + doc(106, 28, '', 30, 38) + doc(114, 36, '', 30, 38) + T(120, 90, 'original + every change', 'tm sm')];

  S['NL-005'] = ['Of 59 town by-laws found in Newfoundland and Labrador, about 46 do not say which edition of the code applies.',
    T(80, 14, '59 town by-laws found', 'tm') +
    Array.from({ length: 59 }, (_, i) => C(22 + (i % 13) * 9.7, 28 + Math.floor(i / 13) * 12, 3.4, i < 46 ? 'bs' : 'gf')).join('') +
    T(80, 98, '46 name no edition', 'tb')];

  // ---- drafting errors found while rewriting the code (houses, large buildings, structure)
  // a value printed large; shrinks to fit its box
  const val = (x, y, v, c) => `<text x="${x}" y="${y}" text-anchor="middle" class="${c}" style="font:700 ${v.length > 8 ? 9.5 : v.length > 5 ? 12 : 15}px var(--f-display)">${v}</text>`;
  // two answers for one case
  const both = (subject, a, la, b, lb, verdict, mid = 'both apply') => T(80, 14, subject, 'tm sm') +
    R(10, 22, 64, 42, 'as', 3) + val(42, 44, a, 'ta') + T(42, 57, la, 'tm sm') + R(86, 22, 64, 42, 'ws', 3) + val(118, 44, b, 'tw2') + T(118, 57, lb, 'tm sm') +
    G('blink', T(80, 48, '?', 'tb big')) + T(80, 80, mid, 'tm') + T(80, 100, verdict, 'tb');
  // a rule that sends the reader to another rule which does not answer
  const xref = (from, to, about, verdict) => T(39, 15, from, 'tm sm') + doc(16, 20, '', 46, 46) + T(121, 15, to, 'tm sm') + doc(98, 20, '', 46, 46, 'ws') +
    G('move', P('M66 43H92M87 39l5 4l-5 4', 'b'), { x: 3 }) + G('pop', cross(121, 43), { t: 5 }) + T(80, 82, about, 'tm sm') + T(80, 100, verdict, 'tb');
  // a word the code uses but never defines, and two readings of it
  const undef = (term, a, b, verdict) => R(14, 16, 132, 22, 'ws', 3) + T(80, 30, term, term.length > 26 ? 'sm' : '') + P('M56 38L42 52M104 38L118 52', 'm dash') +
    tag(42, 60, a, 'af') + tag(118, 60, b, 'mf') + G('blink', T(80, 65, '?', 'tb big')) + T(80, 100, verdict, 'tb');
  // a table with rows that are missing
  const gapTable = (head, rows, verdict) => T(80, 14, head, 'tm sm') + rows.map(([label, ok], i) => { const y = 22 + i * 15;
    return (ok ? R(12, y, 136, 15, 'f', 0) : G('pulse', R(12, y, 136, 15, 'bs', 0), { d: i * .2 })) + T(18, y + 10, label, 'sm', 'start') + (ok ? check(139, y + 7.5, 4.5) : T(139, y + 11, '?', 'tb')); }).join('') + T(80, 100, verdict, 'tb');
  const toilet = (x, y, c = 'f') => R(x, y, 4, 12, c, 1) + P(`M${x + 4} ${y + 7}h9a1.5 1.5 0 0 1 0 3c-1 2.5-3 3.5-5 3.5v3h-4z`, c);

  S['CA-031'] = ['A storm door for a sliding door must leak at least 5 cubic metres of air, so a door that seals too well fails the rule.',
    T(80, 16, 'air leaking through a storm door', 'tm sm') + T(42, 40, 'too tight', 'tb sm') + T(85, 40, 'allowed', 'tg sm') + T(123, 40, 'too leaky', 'tb sm') +
    G('pulse', R(20, 46, 45, 10, 'bs', 0)) + R(65, 46, 40, 10, 'gs', 0) + R(105, 46, 35, 10, 'bs', 0) + T(65, 68, '5') + T(105, 68, '8.35') + T(85, 80, 'm³ per hour per metre', 'tm sm') +
    T(80, 100, 'a better seal fails the rule', 'tb')];

  S['CA-032'] = ['One value in the energy points table reads 12.11 where its neighbour reads 12.1 and every other row matches.',
    R(30, 14, 100, 68, 'f', 2) + L(30, 28, 130, 28, 'm') + L(80, 14, 80, 82, 'm') + T(55, 24, 'zone 7B', 'tm sm') + T(105, 24, 'zone 8', 'tm sm') +
    [['6.1', '6.1'], ['12.1', '12.11'], ['18.0', '18.0'], ['22.7', '22.7']].map(([a, b], i) => T(55, 40 + i * 13, a) + (i === 1 ? G('pulse', R(84, 43, 42, 13, 'bs', 2)) + T(105, 53, b, 'tb') : T(105, 40 + i * 13, b))).join('') +
    T(80, 100, 'a typing error, printed as a rule', 'tb')];

  S['CA-033'] = ['The roof slope table sends gravel roofs to an exception written for metal roofing.',
    xref('gravel roof slope', 'Sentence (3)', 'it is about profiled metal roofing', 'note points to the wrong rule')];

  S['CA-034'] = ['Nail and staple lengths are given for thin floor underlay but not for the thickest ones the code requires.',
    gapTable('fastener length, by underlay thickness', [['6 mm underlay', true], ['7.9 mm underlay', true], ['9.5 mm underlay', false], ['11 mm underlay, under tile', false]], 'no length for thick underlay')];

  S['CA-035'] = ['The handrail load is waived for a single home but not for the same house with a secondary suite.',
    T(80, 14, 'handrail load: waived?', 'tm') + ground(80, 14, 146) + house(22, 80, 36) + check(62, 40) + T(40, 92, 'one home', 'tm sm') +
    house(92, 80, 36) + R(96, 66, 6, 14, 'as', 0) + G('pop', cross(132, 40), { t: 5 }) + T(110, 92, 'house with a suite', 'tm sm') + T(80, 104, 'same stair, same handrail', 'tb sm')];

  S['CA-301'] = ['Home-type care is a class of building, but the large-building tables list only the other three care classes.',
    gapTable('care buildings in the large-building tables', [['Division 1: detention', true], ['Division 2: treatment', true], ['Division 3: care', true], ['Division 4: home-type care', false]], 'home-type care is not listed')];

  S['CA-302'] = ['Walk-in coolers are allowed where wood construction is "required", and no rule ever requires it.',
    R(14, 30, 40, 40, 'as', 2) + T(34, 48, 'walk-in', 'sm') + T(34, 57, 'cooler', 'sm') + arrow(56, 50, 73, 50, 'm') + R(76, 26, 74, 26, 'ws', 3) + T(113, 37, 'allowed where wood', 'sm') + T(113, 46, 'is "required"', 'sm tb') +
    G('pop', cross(113, 66), { t: 5 }) + T(80, 86, 'the code only permits wood, never requires it', 'tm sm') + T(80, 100, 'the permission never applies', 'tb')];

  S['CA-303'] = ['A cable rule opens with an exception that, when you follow it, exempts cables from a different Sentence.',
    xref('Sentence (3)', 'Sentence (4)', 'it exempts cables from Sentence (2) only', 'the exception does not match')];

  S['CA-304'] = ['The same glass-mat gypsum board is accepted over one kind of insulation and left out for the other.',
    T(80, 14, 'same glass-mat gypsum board', 'tm') + R(24, 26, 20, 44, 'as', 0) + R(44, 26, 6, 44, 'f', 0) + check(62, 48) + T(42, 82, 'combustible insulation', 'tm sm') +
    R(98, 26, 20, 44, 'ws', 0) + R(118, 26, 6, 44, 'f', 0) + G('pop', cross(136, 48), { t: 5 }) + T(118, 82, 'foamed plastic', 'tm sm') + T(80, 100, 'accepted here, left out there', 'tb')];

  S['CA-305'] = ['Two Sentences about outlet boxes allow the same thing, so the purpose of the second is unclear.',
    R(12, 16, 136, 22, 'f', 3) + T(20, 30, '(1)  any outlet box, with a firestop', 'sm', 'start') + T(80, 53, '=', 'big tb') +
    R(12, 58, 136, 22, 'ws', 3) + T(20, 72, '(2)  a combustible box, with a firestop', 'sm', 'start') + T(80, 100, 'what does (2) add?', 'tb')];

  S['CA-306'] = ['A 1.5 hour door in a firewall must stay cool for 30 minutes, the same door at an exit for 1 hour, and the table gives no reason.',
    both('1.5 hour fire door: how long it must stay cool', '30 min', 'in a firewall', '1 hour', 'at an exit', 'the table does not say why', 'same door rating')];

  S['CA-307'] = ['A nailing rule opens with "except as permitted by" two provisions that do not limit it.',
    xref('wood nailing rule', 'its two exceptions', 'they grant other allowances', 'the exception limits nothing')];

  S['CA-308'] = ['A balcony may stand in for smoke-tight doors if it is "sized" for the people in the home, but no size is given.',
    R(18, 22, 46, 66, 'f', 0) + L(64, 62, 112, 62, 's') + P('M112 62v-14M64 48h48', 's') + person(80, 44) + person(98, 44) + ground(88) +
    L(64, 72, 112, 72, 'b') + L(64, 68, 64, 76, 'b') + L(112, 68, 112, 76, 'b') + G('blink', T(88, 84, '? m² each', 'tb')) + T(41, 58, 'home', 'tm sm') + T(80, 102, 'no area per person given', 'tb')];

  S['CA-309'] = ['The upper portion of a 4 hour firewall may drop to 2 hours, but nothing says where the upper portion starts.',
    ground(90) + R(18, 34, 52, 56, 'f', 0) + L(18, 62, 70, 62, 'm') + R(90, 22, 52, 68, 'f', 0) + L(90, 45, 142, 45, 'm') + L(90, 68, 142, 68, 'm') + R(76, 14, 8, 76, 'bs', 0) +
    G('blink', L(62, 50, 98, 50, 'b dash')) + T(116, 37, '2 hours', 'sm') + T(116, 82, '4 hours', 'sm') + G('blink', T(44, 54, '?', 'tb big')) + T(80, 103, 'where does the upper part start?', 'tb')];

  S['CA-310'] = ['Fire blocks in a wall are waived when the cavity is filled with insulation, with no limit on whether that insulation burns.',
    T(80, 14, 'fire blocks not needed if the wall is…', 'tm sm') + R(30, 22, 10, 58, 'f', 0) + R(104, 22, 10, 58, 'f', 0) + R(40, 22, 64, 58, 'ws', 0) + T(72, 48, 'filled with') + T(72, 59, 'insulation') +
    G('pulse', flame(134, 60)) + T(134, 78, 'any kind', 'tb sm') + T(80, 100, 'even insulation that burns?', 'tb')];

  S['CA-311'] = ['Finish limits apply to "occupancies in the corridor", which could mean uses inside it or rooms that open onto it.',
    R(10, 46, 140, 24, 'f', 0) + T(34, 61, 'corridor', 'tm sm') + [22, 64, 106].map(x => R(x, 20, 32, 26, 'f', 0) + L(x + 11, 46, x + 21, 46, 'ml')).join('') + G('blink', T(80, 38, 'rooms?', 'tb sm')) +
    R(84, 52, 8, 8, 'as', 1) + R(96, 52, 8, 8, 'as', 1) + R(108, 52, 8, 8, 'as', 1) + G('blink', T(132, 61, 'seats?', 'tb sm'), { d: 1.2 }) + T(80, 86, '"occupancies in the corridor"', 'tm') + T(80, 101, 'inside it, or opening onto it?', 'tb')];

  S['CA-312'] = ['For openings in a garage wall the list reads sprinklers, or a projection, or a recess, so sprinklers alone seem enough.',
    T(80, 13, 'openings in the garage wall need', 'tm sm') + tag(80, 26, '(a) sprinklers', 'af') + G('blink', T(80, 44, 'and?', 'tb')) + tag(44, 60, '(b) projection', 'mf') + T(86, 63, 'or', 'tm sm') + tag(120, 60, '(c) recess', 'mf') +
    T(80, 82, 'the list has no "and" after (a)', 'tm sm') + T(80, 100, 'are sprinklers alone enough?', 'tb')];

  S['CA-313'] = ['Every sprinklered-building rule allows an exception under a Sentence that, in fact, adds sprinklers.',
    xref('"sprinklered, except…"', '3.2.2.18.(2)', 'it requires more sprinklers, not fewer', 'the exception permits nothing')];

  S['CA-314'] = ['The 10% limit for a small occupancy is measured against "the storey it is on", which fails when it is on several.',
    ground(88, 20, 140) + R(34, 22, 76, 66, 'f', 0) + L(34, 44, 110, 44, 'm') + L(34, 66, 110, 66, 'm') + R(34, 44, 22, 22, 'ws', 0) + R(34, 66, 32, 22, 'ws', 0) +
    P('M116 46c5 0 5 20 10 20c-5 0-5 20-10 20', 'b') + G('blink', T(140, 62, '10%', 'tb')) + T(140, 72, 'of?', 'tb') + T(80, 102, '10% of which storey?', 'tb')];

  S['CA-315'] = ['A building with a locked-door zone is sent to "the appropriate" size rules, without saying which of 73 Articles that is.',
    R(14, 30, 40, 52, 'f', 0) + L(14, 56, 54, 56, 'm') + lock(34, 44, 'b') + arrow(58, 56, 76, 56, 'm') + T(108, 22, '73 size rules', 'tm sm') + tiles(78, 28, 3, 3, []) + G('blink', T(151, 54, '?', 'tb big')) +
    T(80, 100, 'which one is "appropriate"?', 'tb')];

  S['CA-316'] = ['Two area limits for a one-storey hall: only the first line says "with no basement", so both lines fit a hall without one.',
    both('one-storey assembly hall: largest area allowed', '2 400 m²', '"no basement"', '1 200 m²', '"1 storey"', 'both lines fit the same hall')];

  S['CA-317'] = ['A high-hazard industrial building taller than 4 storeys or over the area limit has no rule that covers it.',
    gapTable('high-hazard industrial building: its size rule', [['up to 4 storeys, within limits', true], ['taller, or larger', false]], 'no rule says what applies')];

  S['CA-318'] = ['A one-storey plant may be any size if it holds only "low fire load occupancies", a term the code never defines.',
    undef('"low fire load occupancy"', 'power plant', 'warehouse?', 'examples only, no definition')];

  S['CA-319'] = ['The opening tables list fixed distances, and nothing says what to do with a distance that falls between two columns.',
    T(80, 14, 'distance to the property line', 'tm sm') + [['1.2 m', 30], ['1.5 m', 64], ['2.0 m', 98]].map(([t, x]) => R(x, 20, 34, 14, 'f', 0) + T(x + 17, 30, t, 'sm') + R(x, 34, 34, 26, 'f', 0) + L(x + 7, 47, x + 27, 47, 'ml')).join('') +
    G('blink', L(89, 36, 89, 64, 'b dash')) + tag(89, 72, '1.7 m', 'bf') + T(80, 100, 'round up, round down, or between?', 'tb sm')];

  S['CA-320'] = ['The Sentence applies the halved distance to two tables only; its explanatory Note applies it everywhere.',
    both('where the halved distance must be used', 'two tables', 'says the Sentence', 'everywhere', 'says its Note', 'rule and note disagree', 'which one?')];

  S['CA-321'] = ['The opening tables for buildings without sprinklers cover every use except care and detention.',
    gapTable('opening tables without sprinklers, by use', [['homes, offices, assembly halls', true], ['shops, higher-hazard industry', true], ['care and detention', false]], 'no table for care buildings')];

  S['CA-322'] = ['A door or shutter in an exit wall must conform to an Article that is about wall distances and sets nothing for closures.',
    xref('exit wall closure', 'Article 3.2.3.14.', 'it is about distance between walls', 'nothing there to conform to')];

  S['CA-323'] = ['The rule says where walkway smoke detectors go, but never says that they must be installed.',
    T(80, 14, 'smoke detector at a walkway', 'tm') + R(10, 24, 30, 50, 'f', 0) + R(120, 24, 30, 50, 'f', 0) + R(40, 40, 80, 22, 'f', 0) + G('pulse', C(80, 44, 3, 'bs')) + G('blink', T(80, 58, '?', 'tb')) +
    check(22, 88, 5) + T(30, 91, 'where it goes', 'sm', 'start') + cross(90, 88, 5) + T(98, 91, 'if it is required', 'sm', 'start') + T(80, 105, 'location stated, duty missing', 'tb sm')];

  S['CA-324'] = ['The standpipe area table leaves out care, shops and high-hazard industry, so they never need one on area grounds.',
    gapTable('standpipe needed above this floor area', [['assembly, homes, offices', true], ['lower-hazard industry', true], ['care, shops, high-hazard uses', false]], 'three uses have no limit')];

  S['CA-325'] = ['A fire truck route must be 6 m wide "unless a lesser width is satisfactory", with no test for what is satisfactory.',
    L(12, 24, 148, 24, 's') + L(12, 68, 148, 68, 's') + R(26, 38, 36, 16, 'bs', 2) + C(34, 54, 3, 'kf') + C(54, 54, 3, 'kf') + L(128, 24, 128, 68, 'm') + L(124, 24, 132, 24, 'm') + L(124, 68, 132, 68, 'm') + T(141, 49, '6 m', 'sm') +
    G('blink', L(12, 32, 112, 32, 'b dash') + L(12, 60, 112, 60, 'b dash')) + T(92, 49, '? m', 'tb') + T(80, 84, 'fire truck route, seen from above', 'tm sm') + T(80, 100, 'how narrow is "satisfactory"?', 'tb')];

  S['CA-326'] = ['A small care building with no annunciator panel fits two backup-power durations for its fire alarm.',
    both('fire alarm backup power, small care building', '1 hour', 'care buildings', '5 min', 'no annunciator', 'neither is said to govern')];

  S['CA-327'] = ['A curved stair that is not an exit gets two different minimum tread depths from two rules.',
    both('curved stair that is not an exit: tread depth', '240 mm', 'by one rule', '150 mm', 'by another', 'two minimums for one stair')];

  S['CA-328'] = ['A required guard may let a 100 mm ball through; an optional guard must stop it.',
    both('ball of exactly 100 mm at a guard opening', 'passes', 'required guard', 'stopped', 'optional guard', 'the optional guard is stricter', 'worded two ways')];

  S['CA-329'] = ['A small care home whose corridors carry no beds falls under two corridor widths.',
    both('corridor width, care home of 10 residents', '1 650 mm', 'beds not moved', '1 100 mm', '10 or fewer', 'the code does not pick one')];

  S['CA-330'] = ['Compartment rules start above "a total of 10" patients, without saying whether that is a floor, a building or a facility.',
    P('M10 16h140v66h-140z', 'm dash') + T(124, 27, 'facility', 'tm sm') + R(20, 30, 84, 46, 'f', 2) + T(84, 41, 'building', 'tm sm') + R(28, 46, 44, 24, 'as', 2) + T(50, 61, 'floor area', 'sm') +
    G('blink', T(127, 58, '10', 'tb big')) + T(127, 70, 'of what?', 'tb sm') + T(80, 100, 'a total of 10, counted where?', 'tb')];

  S['CA-331'] = ['A dash in the shaft table for dumbwaiters is not explained.',
    R(12, 20, 66, 60, 'f', 2) + L(12, 35, 78, 35, 'm') + L(12, 50, 78, 50, 'm') + L(12, 65, 78, 65, 'm') + L(58, 20, 58, 80, 'm') + L(18, 28, 50, 28, 'ml') + L(18, 43, 50, 43, 'ml') + L(18, 73, 50, 73, 'ml') +
    L(63, 28, 73, 28, 'ml') + L(63, 43, 73, 43, 'ml') + L(63, 73, 73, 73, 'ml') + G('pulse', R(58, 50, 20, 15, 'bs', 0)) + T(16, 60, 'dumbwaiter', 'sm', 'start') + T(68, 61, '—', 'tb') +
    T(118, 34, 'no rating?', 'tm') + T(118, 50, 'no separation?', 'tm') + T(118, 66, 'not applicable?', 'tm') + T(80, 100, 'the dash is not explained', 'tb')];

  S['CA-332'] = ['A storage exemption applies inside a "single-family dwelling unit", a term the code does not define.',
    undef('"single-family dwelling unit"', 'a house', 'duplex unit?', 'the term is not defined')];

  S['CA-333'] = ['The width of a balcony exit stair is sent to a Sentence that only covers interconnected floor spaces.',
    xref('balcony stair width', 'Sentence (6)', 'it covers interconnected floor spaces', 'a balcony is not one of them')];

  S['CA-334'] = ['A sprinklered office floor fits two travel distance limits, 40 m and 45 m.',
    both('distance to an exit, sprinklered office floor', '40 m', 'offices', '45 m', 'sprinklered floors', 'neither is said to govern')];

  S['CA-335'] = ['The door locking rule points to two Articles that, in the 2020 edition, are about something else.',
    xref('door locking rule', 'Article 3.2.4.9.', 'it is about wiring supervision', 'the panel is in another Article')];

  S['CA-336'] = ['The fire separation around a service room is dropped for a "limited quantity" of equipment, with no measure of how much.',
    T(80, 14, '"limited quantity" of equipment', 'tm') + [[14, 1], [61, 3], [108, 6]].map(([x, n], i) => R(x, 24, 38, 40, 'f', 0) + Array.from({ length: n }, (_, k) => R(x + 5 + (k % 3) * 10, 48 - Math.floor(k / 3) * 12, 8, 10, i ? 'ws' : 'as', 1)).join('')).join('') +
    check(33, 76, 5) + G('blink', T(80, 80, '?', 'tb big')) + G('blink', T(127, 80, '?', 'tb big'), { d: .6 }) + T(80, 101, 'no size or number given', 'tb')];

  S['CA-337'] = ['A service space that passes through a fire wall must be separated "as in Sentence (2)", which gives no such rule.',
    xref('service space rule', 'Sentence (2)', 'an option for spaces above a ceiling', 'no separation rule exists')];

  S['CA-338'] = ['Toilet counts come out as fractions, and no rule says how to round them.',
    T(80, 18, 'toilets needed: 3.4', '') + toilet(32, 40) + toilet(56, 40) + toilet(80, 40) + G('blink', toilet(104, 40, 'bs')) + T(37, 68, '1', 'tm sm') + T(61, 68, '2', 'tm sm') + T(85, 68, '3', 'tm sm') + T(110, 68, '4?', 'tb sm') +
    T(80, 84, 'same question for "two thirds" of them', 'tm sm') + T(80, 100, 'round up or down? not stated', 'tb')];

  S['CA-339'] = ['The toilet rule for care and residential buildings cites an exception written for primary schools and daycares.',
    xref('care and homes rule', 'Sentence (5)', 'it covers primary schools and daycares', 'which care home does it catch?')];

  S['CA-340'] = ['Public toilets are required when "floor area" passes 600 m², which could mean one storey or all of them together.',
    ground(86, 14, 146) + R(22, 24, 62, 62, 'f', 0) + L(22, 44.7, 84, 44.7, 'm') + L(22, 65.3, 84, 65.3, 'm') + T(53, 38, '250 m²', 'sm') + T(53, 58, '250 m²', 'sm') + T(53, 79, '250 m²', 'sm') +
    P('M90 25c6 0 6 30 12 30c-6 0-6 30-12 30', 'b') + G('blink', T(126, 50, '750 m²', 'tb')) + T(126, 63, 'or 250 m²?', 'tm') + T(80, 101, 'over 600 m², or under?', 'tb')];

  S['CA-341'] = ['Self-storage buildings must sit 9 m from the next "group", and the code never says what makes a group.',
    T(80, 14, 'self-storage buildings, seen from above', 'tm sm') + [16, 36, 56, 106, 126].map(x => R(x, 32, 14, 30, 'f', 0)).join('') + G('blink', P('M11 26h64v42h-64zM101 26h44v42h-44z', 'b dash')) +
    L(75, 47, 101, 47, 'm') + L(75, 43, 75, 51, 'm') + L(101, 43, 101, 51, 'm') + T(88, 41, '9 m', 'sm') + T(43, 80, 'a group?', 'tb') + T(123, 80, 'a group?', 'tb') + T(80, 100, 'the word is never defined', 'tb')];

  S['CA-342'] = ['"One accessible stall for every 10" does not say what a washroom with 4 stalls, or with 15, needs.',
    T(80, 15, 'accessible stalls: "one for every 10"', 'tm sm') + [['4 stalls', '0 or 1?', 'tb'], ['10 stalls', '1', 'tg'], ['15 stalls', '1 or 2?', 'tb']].map(([a, b, c], i) => { const y = 34 + i * 18;
      return T(22, y, a, '', 'start') + L(66, y - 3, 100, y - 3, 'ml') + (c === 'tb' ? G('blink', T(138, y, b, c, 'end'), { d: i * .4 }) : T(138, y, b, c, 'end')); }).join('') + T(80, 100, 'rounding is not stated', 'tb')];

  S['CA-343'] = ['A hand-held shower head must work "at 1 200 mm and 2 030 mm": two fixed points, or anywhere between them?',
    ground(88, 14, 146) + L(40, 16, 40, 88, 's') + C(40, 27, 2.6, 'af') + C(40, 52, 2.6, 'af') + T(46, 30, '2 030 mm', 'sm', 'start') + T(46, 55, '1 200 mm', 'sm', 'start') +
    L(116, 16, 116, 88, 's') + R(114, 27, 4, 25, 'as', 2) + G('move', C(116, 30, 3.6, 'af'), { y: 19, t: 2.5 }) + G('blink', T(92, 46, 'or', 'tb')) +
    T(44, 99, 'two fixed points', 'tm sm') + T(116, 99, 'a sliding range', 'tm sm')];

  S['CA-401'] = ['A small home-type care building is sent to the large-building rules by one Article and to the small-building rules by another.',
    both('small home-type care building: which rules?', 'Part 3', 'care buildings', 'Part 9', 'small buildings', 'no rule says which wins', 'both claim it')];

  S['CA-402'] = ['Interior doors and windows are exempt from the water test in every case, but from the air test only in some.',
    both('interior doors and windows: exempt?', 'some', 'air leakage test', 'all', 'water test', 'no reason for the difference', 'otherwise the same list')];

  S['CA-403'] = ['The fire rating of an incinerator room is set for three kinds of neighbour and missing for the others.',
    gapTable('incinerator room: rating, by neighbour', [['farm uses, Divisions 1 to 3', true], ['farm uses, Division 4', false], ['a non-farm use', false]], 'no rating for two neighbours')];

  S['CA-404'] = ['Pesticide storage must keep a "limiting distance" of 6 m from other buildings, but that term measures to a property line.',
    ground(84, 8, 152) + R(14, 48, 32, 36, 'f', 0) + T(30, 70, 'store', 'sm') + L(82, 26, 82, 92, 'm dash') + T(82, 20, 'property line', 'tm sm') + R(114, 42, 32, 42, 'f', 0) +
    arrow(46, 58, 80, 58, 'a') + T(63, 54, 'defined', 'ta sm') + G('blink', arrow(46, 74, 112, 74, 'b')) + T(98, 70, '6 m?', 'tb sm') + T(80, 103, 'the term stops at the line', 'tb')];

  S['CA-405'] = ['An exhaust rule sizes the fan against a "plenum" when the rest of the clause speaks only of a shaft.',
    R(66, 22, 28, 62, 'f', 0) + C(80, 15, 6, 'as') + G('spin', L(75, 15, 85, 15, 'a') + L(80, 10, 80, 20, 'a'), { t: 3 }) + T(80, 56, 'shaft', 'sm') + arrow(28, 38, 64, 38, 'm') + arrow(28, 66, 64, 66, 'm') + arrow(132, 52, 96, 52, 'm') +
    G('pop', tag(126, 28, '"plenum"?', 'bf'), { t: 5 }) + T(80, 100, 'is the shaft meant?', 'tb')];

  S['CA-406'] = ['The weight of snow is given "for drifts", yet other snow rules send the reader to the same value.',
    R(46, 34, 68, 28, 'ws', 3) + T(80, 46, 'weight of snow') + T(80, 56, '"for drifts"', 'tb sm') + tag(34, 18, 'low roofs', 'mf') + tag(126, 18, 'exposure', 'mf') + tag(80, 80, 'solar panels', 'mf') +
    G('blink', arrow(40, 26, 54, 33, 'b') + arrow(120, 26, 106, 33, 'b') + arrow(80, 72, 80, 64, 'b')) + T(80, 101, 'used well beyond drifts', 'tb')];

  S['CA-407'] = ['A weak storey in a High Importance building is allowed by one Sentence and banned by another.',
    both('weak storey in a High Importance building', 'allowed', 'Sentence (1)', 'banned', 'Clause (3)(b)', 'the two conflict', 'same building')];

  S['CA-408'] = ['Soil exactly at the boundary value is stiff soil in the clause and soft soil in the table.',
    both('soil measured exactly at the boundary value', 'stiff', 'in the clause', 'soft', 'in the table', 'the bounds do not match', 'same soil')];

  S['CA-409'] = ['A covered way over the sidewalk is waived where the site needs more than 2 m of distance, which reads backwards.',
    ground(88) + P('M14 88v-62h40v62', 's dash') + L(14, 46, 54, 46, 'm') + L(14, 66, 54, 66, 'm') + L(60, 36, 98, 36, 'm') + L(60, 32, 60, 40, 'm') + L(98, 32, 98, 40, 'm') + T(79, 30, 'over 2 m', 'tm sm') +
    person(118, 69) + G('blink', P('M100 56h38M104 56v32M134 56v32', 'b dash')) + T(120, 50, 'no cover?', 'tb sm') + T(80, 103, 'riskier site, less protection', 'tb')];

  S['CA-410'] = ['A table with rows 50 m² and 100 m². A wall of 52.8 m² points at the 50 m² row in the code\'s example, though it is bigger than 50 m².',
    R(14, 22, 92, 18, 'ns', 0) + T(34, 35, '50 m²', 'sm') + T(80, 35, '10 % · 57 %', 'sm') + R(14, 44, 92, 18, 'ns', 0) + T(34, 57, '100 m²', 'sm') + T(80, 57, '9 % · 34 %', 'sm') +
    R(118, 30, 36, 26, 's', 2) + T(136, 47, '52.8', 'sm') + G('blink', P('M116 38H108', 'b')) + P('M116 50H108', 's dash') + T(80, 84, 'example reads 50, table says 100', 'tb sm') + T(80, 103, 'two answers for one wall', 'tb')];
  S['CA-411'] = ['A wood stud wall with 15.9 mm Type X board: 40 min if it carries load, no value at all if it does not.',
    R(20, 20, 6, 60, 'f', 0) + R(26, 20, 18, 60, 'ns', 0) + R(44, 20, 6, 60, 'f', 0) + T(35, 92, 'loadbearing', 'sm') + T(35, 14, '40 min', 'sm') +
    R(110, 20, 6, 60, 'f', 0) + R(116, 20, 18, 60, 'ns', 0) + R(134, 20, 6, 60, 'f', 0) + T(125, 92, 'not loadbearing', 'sm') + G('blink', T(125, 14, 'no value?', 'tb sm')) + T(80, 108, 'the easier case gets nothing', 'tb')];

  S['CA-501'] = ['An Article headed "Organizations" holds only a pointer, and the list is found only after following three references.',
    T(8, 20, 'headed "Organizations"', 'tm sm', 'start') + T(152, 20, 'the list', 'tg sm', 'end') +
    [['Div. A', '1.5.2.1.'], ['Div. A', '1.4.2.1.'], ['Div. B', '1.2.2.1.'], ['Div. B', '1.3.2.1.']].map(([d, n], i) => { const x = 8 + i * 38;
      return doc(x, 28, '', 26, 36, i === 3 ? 'gs' : 'f') + T(x + 13, 76, d, 'tm sm') + T(x + 13, 85, n, 'sm') + (i < 3 ? G('blink', arrow(x + 29, 46, x + 36, 46, 'b'), { d: i * .5 }) : ''); }).join('') +
    T(80, 103, 'three hops to reach one list', 'tb')];

  S['CA-502'] = ['A timeline frozen at 15 July 2019: amendments to the standards after that date do not count.',
    cal(26, 18, '2019', 'as') + T(40, 53, '15 July 2019', 'sm') + L(12, 66, 148, 66, 's') + G('pulse', lock(40, 66, 'a')) +
    T(104, 26, 'later amendments', 'tm sm') + [68, 92, 116, 140].map((x, i) => G('blink', doc(x - 8, 34, '', 16, 20, 'bs'), { d: i * .4 }) + L(x, 62, x, 70, 'm') + T(x, 80, String(2020 + i), 'tm sm')).join('') +
    T(104, 91, 'not applied', 'tb sm') + T(80, 104, 'designers held to old versions', 'tb')];

  S['CA-503'] = ['The fixture and faucet rules sit in the B45 and B125 standards, which must be bought.',
    doc(8, 24, 'Code', 30, 40) + T(23, 76, 'see the', 'tm sm') + T(23, 84, 'standards', 'tm sm') + arrow(42, 44, 62, 56, 'm dash') +
    P('M66 56h68v4a34 18 0 0 1-68 0z', 'f') + P('M100 56v-12h12v5', 's') + L(96, 44, 104, 44, 's') +
    G('pulse', tag(108, 28, 'B125 fittings', 'bf')) + coin(152, 28) + G('pulse', tag(100, 87, 'B45 fixtures', 'bf'), { d: .6 }) + coin(142, 87) +
    T(80, 105, 'the full rule must be bought', 'tb')];

  S['CA-504'] = ['A sanitary drain is exempt "where supplying" a non-potable reuse system, though a drain does not normally supply anything.',
    T(80, 11, 'drainage exempt "where supplying', 'tm sm') + T(80, 19, 'systems covered in Section 2.7."', 'tm sm') +
    bldg(12, 32, 40, 46, 2) + ground(78) + P('M40 78v12h108', 'a') + T(80, 87, 'sanitary drain', 'tm sm') +
    R(108, 40, 32, 38, 'ws', 3) + T(124, 56, 'reuse', 'sm') + T(124, 65, 'tank', 'sm') + G('blink', P('M124 90v-12', 'b dash')) +
    G('blink', T(80, 62, '?', 'tb big')) + T(80, 104, 'a drain supplies nothing?', 'tb')];

  S['CA-505'] = ['A main house and a second building share one water service, but "ancillary building" is never defined.',
    T(80, 13, 'one shared service connection', 'tm sm') + ground(80) + house(14, 80, 40) + house(100, 80, 30) +
    P('M8 92H34v-12', 'a') + G('blink', P('M34 92H115v-12', 'a dash')) +
    G('blink', T(115, 32, 'second home?', 'tb sm')) + G('blink', T(115, 42, 'a shop?', 'tb sm'), { d: .8 }) +
    T(34, 102, 'main building', 'tm sm') + T(115, 102, '"ancillary"?', 'tb sm')];

  S['CA-506'] = ['Stainless steel tube is sent to ASME B16.9, a standard for buttwelding fittings, not for tube.',
    tag(80, 18, 'ASME B16.9', 'af') + R(14, 42, 60, 12, 'ns', 1) + G('pop', cross(44, 48), { t: 5 }) + T(44, 68, 'stainless tube', 'sm') + T(44, 77, '2.2.6.14.', 'tm sm') +
    P('M96 42h12a6 6 0 0 0 6-6v-6h12v6a18 18 0 0 1-18 18h-12z', 'ns') + check(142, 48, 5) + T(114, 68, 'buttweld fitting', 'sm') + T(114, 77, '2.2.6.11.', 'tm sm') +
    arrow(68, 25, 54, 38, 'b dash') + arrow(92, 25, 102, 36, 'g') + T(80, 101, 'a fittings standard for tube', 'tb')];

  S['CA-507'] = ['The shower head rule points to Sentence (1), which covers fitting standards; shower heads are in Sentence (2).',
    L(26, 10, 26, 24, 's') + P('M18 24h16l4 8h-24z', 'f') + [18, 24, 30, 36].map((x, i) => G('go', L(x, 36, x - 1, 40, 'a'), { y: 30, d: i * .3, t: 1.6 })).join('') + T(26, 84, 'shower head', 'sm') +
    R(56, 18, 98, 26, 'f', 3) + T(62, 34, '(1) fitting standards', 'sm', 'start') + G('pop', cross(142, 31, 5.5), { t: 5 }) +
    R(56, 54, 98, 26, 'gs', 3) + T(62, 70, '(2) shower head flow', 'sm', 'start') + check(142, 67, 5.5) +
    arrow(40, 28, 54, 30, 'b') + arrow(40, 34, 54, 62, 'g dash') + T(80, 102, '"addressed in Sentence (1)"?', 'tb')];

  S['CA-508'] = ['A 4 storey stack with 5 m storeys gets 5 supports if 7.5 m is a cap, 3 if it replaces the alternate-storey rule.',
    T(80, 13, 'storeys 5 m apart, 7.5 m spacing', 'tm sm') + R(46, 24, 68, 64, 'f', 0) + [40, 56, 72].map(y => L(46, y, 114, y, 'm')).join('') + ground(88) +
    L(64, 24, 64, 88, 'a') + L(96, 24, 96, 88, 'a') + [88, 56, 24].map(y => L(58, y, 70, y, 's')).join('') + [64, 32].map((y, i) => G('blink', L(58, y, 70, y, 'b'), { d: i * .4 })).join('') +
    [88, 64, 40].map(y => L(90, y, 102, y, 's')).join('') +
    T(23, 50, 'adds a cap', 'sm') + T(23, 60, '5 supports', 'tb sm') + T(137, 50, 'replaces it', 'sm') + T(137, 60, '3 supports', 'tb sm') +
    T(80, 103, 'two readings, two counts', 'tb')];

  S['CA-509'] = ['Final, ball and pressure tests are needed "when requested", and the code never says who may ask.',
    T(80, 13, 'final test, ball test, pressure test', 'tm sm') + R(12, 22, 136, 10, 'ns', 3) + G('move', C(20, 27, 3.4, 'af'), { x: 118, t: 3 }) +
    T(80, 46, 'needed "when requested"') +
    [['inspector?', 36], ['owner?', 80], ['installer?', 124]].map(([t, x], i) => person(x, 60) + G('blink', T(x, 86, t, 'tb sm'), { d: i * .5 })).join('') +
    T(80, 103, 'requested by whom?', 'tb')];

  S['CA-510'] = ['The air test must hold 700 kPa for 2 hours; the water test has a pressure but no time at all.',
    T(80, 12, 'potable water system tests', 'tm sm') +
    [[40, 'water test', 'at service pressure', '? h', 'tb'], [120, 'air test', '700 kPa', '2 h', 'tg']].map(([x, a, b, c, cl], i) =>
      C(x, 38, 16, 'f') + P(`M${x - 11} ${x === 40 ? 49 : 49}a16 16 0 0 1 22 0`, 'ml') + L(x, 38, x + 9, 29, 'b') + C(x, 38, 2, 'kf') +
      T(x, 66, a, 'sm') + T(x, 75, b, 'tm sm') + (i ? T(x, 92, c, cl + ' big') : G('blink', T(x, 92, c, cl + ' big')))).join('') +
    T(80, 106, 'a short water test passes', 'tb')];

  S['CA-511'] = ['Overflowing traps are banned in a crawl space or "any other unfrequented area", leaving attics, shafts and locked rooms unclear.',
    T(80, 11, '"any other unfrequented area"', 'tm sm') + P('M30 70V44L80 20L130 44V70', 'f') + L(30, 44, 130, 44, 'm') + G('blink', T(80, 38, 'attic?', 'tb sm')) +
    R(38, 44, 10, 26, 'ws', 0) + G('blink', T(62, 60, 'shaft?', 'tb sm'), { d: .5 }) + R(94, 46, 30, 24, 'f', 0) + lock(109, 52, 'm') + G('blink', T(109, 66, 'locked?', 'tb sm'), { d: 1 }) +
    L(16, 70, 144, 70, 's') + R(30, 70, 100, 18, 'ns', 0) + T(70, 82, 'crawl space', 'sm') + check(116, 79, 4.5) + T(80, 103, 'which spaces count?', 'tb')];

  S['CA-512'] = ['An oil or sand interceptor must have "sufficient capacity", with no method or minimum size.',
    T(80, 11, '"sufficient capacity"', 'tm') + L(40, 26, 120, 26, 'm') + L(40, 22, 40, 30, 'm') + L(120, 22, 120, 30, 'm') + G('blink', T(80, 23, '? L', 'tb sm')) +
    R(40, 32, 80, 48, 'f', 2) + R(42, 40, 76, 8, 'ws', 0) + T(60, 46, 'oil', 'sm') + R(42, 70, 76, 8, 'ns', 0) + T(60, 76, 'sand', 'sm') + L(84, 34, 84, 64, 's') +
    L(12, 44, 40, 44, 'a') + L(120, 60, 148, 60, 'a') + G('go', C(16, 44, 2, 'af'), { x: 20 }) + G('go', C(124, 60, 2, 'af'), { x: 20, d: 1 }) +
    T(80, 101, 'no method or minimum size', 'tb')];

  S['CA-513'] = ['Pump discharge piping must be sized for "optimum" flow velocity, a dial with no numbers on it.',
    R(14, 62, 30, 24, 'f', 3) + T(29, 77, 'pump', 'sm') + ground(86) + P('M29 62V32H146', 'a') + G('go', C(36, 32, 2, 'af'), { x: 100 }) + T(88, 26, 'discharge piping', 'tm sm') +
    P('M78 66a18 18 0 0 1 36 0z', 'f') + G('shake', L(96, 66, 96, 52, 'b')) + C(96, 66, 2, 'kf') + G('blink', T(130, 64, '? m/s', 'tb')) +
    T(96, 78, '"optimum flow velocities"', 'sm') + T(80, 102, 'no value to check against', 'tb')];

  S['CA-514'] = ['A normally open backwater valve is acceptable only as defined in four paid CSA standards.',
    T(80, 14, '"normally open" valve in a building drain', 'tm sm') + R(10, 50, 140, 12, 'ns', 0) + R(64, 40, 32, 28, 'f', 3) + G('shake', L(80, 44, 85, 60, 'b')) +
    T(80, 34, 'backwater valve', 'sm') + G('go', arrow(14, 56, 28, 56, 'a'), { x: 30 }) +
    [['B70', 22], ['B181.1', 58], ['B181.2', 100], ['B182.1', 140]].map(([t, x], i) => G('pulse', tag(x, 82, t, 'bf'), { d: i * .3 })).join('') +
    T(80, 103, 'set out only in paid standards', 'tb')];

  S['CA-515'] = ['A mobile home sewer must follow "good engineering practice", so one inspector passes it and another does not.',
    tag(80, 14, '"good engineering practice"', 'mf') + R(12, 38, 56, 26, 'f', 2) + R(18, 44, 10, 8, 'as', 0) + R(34, 44, 10, 8, 'as', 0) + R(50, 44, 10, 18, 's', 0) +
    C(24, 68, 4, 'f') + C(56, 68, 4, 'f') + ground(74) + P('M40 64v22h108', 'a') +
    person(104, 42) + check(116, 38, 4.5) + person(136, 42) + G('pop', cross(148, 38, 4.5), { t: 5 }) + T(120, 68, 'two inspectors', 'tm sm') +
    T(80, 102, 'no criteria to check against', 'tb')];

  S['CA-516'] = ['A steady 1 L/s flow counts as 900 L of storm load, without saying over what time or how it adds to the 15 minute rain load.',
    P('M12 28h26v6', 'a') + [0, 1].map(i => G('go', C(38, 38, 1.6, 'af'), { y: 12, d: i * .7, t: 1.4 })).join('') + T(24, 22, '1 L/s', 'sm') +
    arrow(48, 42, 62, 42, 'm') + R(66, 24, 32, 34, 'as', 2) + T(82, 45, '900 L') +
    C(124, 40, 13, 'f') + L(124, 40, 124, 31, 's') + G('spin', L(124, 40, 131, 40, 'b'), { t: 4 }) + T(124, 66, 'over what time?', 'tb sm') +
    P('M20 86a6 6 0 0 1 3-11a8 8 0 0 1 15-2a6 6 0 0 1 5 13z', 'ns') + [24, 31, 38].map((x, i) => G('go', L(x, 89, x - 1, 92, 'a'), { y: 4, d: i * .3, t: 1.2 })).join('') +
    T(52, 80, 'with the 15 min rainfall', 'sm', 'start') + T(52, 89, 'load: added how?', 'tb sm', 'start') + T(80, 106, 'the basis of 900 L is unclear', 'tb')];

  S['CA-517'] = ['Roof scuppers must handle up to 200% of the 15 minute rain, alone or with the drains, and the parapet rule may reach ordinary roofs.',
    T(62, 12, '"up to 200%" of 15 min rain', 'tm sm') + T(62, 22, 'scuppers alone, or with drains?', 'tb sm') + T(128, 36, 'parapet > 150 mm', 'sm') +
    R(10, 62, 114, 8, 'as', 0) + L(10, 70, 124, 70, 's') + R(124, 42, 8, 16, 'f', 0) + R(124, 64, 8, 24, 'f', 0) +
    P('M132 61q8 0 10 12', 'a') + G('go', C(140, 66, 1.6, 'af'), { y: 14, t: 1.4 }) + T(121, 58, 'scupper', 'sm', 'end') +
    P('M48 70v16', 'a') + R(44, 70, 8, 4, 'f', 0) + T(56, 82, 'roof drain', 'sm', 'start') +
    T(80, 102, 'any roof, or flow-control roofs only?', 'tb sm')];

  S['CA-518'] = ['Storm sewers may follow good engineering practice, except for Article 2.4.10.9., which is the sizing table itself.',
    xref('storm sewer design', 'Article 2.4.10.9.', 'that Article is the sizing table itself', 'what freedom is left?')];

  S['CA-519'] = ['Among the conditions a wet vent must meet is "the length is not limited", a permission written as a condition.',
    R(14, 16, 132, 64, 'f', 3) + T(80, 27, 'a wet vent must meet each condition', 'tm sm') +
    [40, 52].map((y, i) => T(22, y, ['(i)', '(j)'][i], 'sm', 'start') + L(38, y - 2, 120, y - 2, 'ml') + check(134, y - 2.5, 4)).join('') +
    G('pulse', R(18, 59, 124, 14, 'bs', 2)) + T(22, 69, '(k)  "the length is not limited"', 'sm', 'start') + T(134, 69, '?', 'tb') +
    T(80, 91, 'read literally, no real vent qualifies', 'tm sm') + T(80, 104, 'a permission as a condition', 'tb')];

  S['CA-520'] = ['An oil interceptor vent may be one size smaller but not below NPS 1¼, or sized by the manufacturer, perhaps smaller still.',
    T(80, 13, 'oil interceptor vent size', 'tm sm') +
    C(24, 46, 16, 'ns') + C(62, 46, 12, 'ns') + C(98, 46, 10, 'gs') + G('blink', C(136, 46, 7, 'bs')) + T(117, 49, 'or', 'tm sm') +
    T(24, 76, 'drain', 'sm') + T(24, 85, 'NPS 2', 'tm sm') + T(62, 76, 'one size', 'sm') + T(62, 85, 'smaller', 'tm sm') + T(98, 76, 'floor', 'sm') + T(98, 85, 'NPS 1¼', 'tg sm') + T(138, 76, 'by maker:', 'sm') + T(138, 85, 'smaller?', 'tb sm') +
    T(80, 103, 'does the 1¼ floor still apply?', 'tb')];

  S['CA-521'] = ['Vent pipes must be vertical "where it is practical", with no test of when a horizontal run is acceptable.',
    T(80, 12, 'vents nominally vertical "where practical"', 'tm sm') + R(14, 30, 132, 60, 'f', 0) + ground(90) +
    L(40, 90, 40, 22, 'a') + check(40, 46, 5) + P('M98 90V62H130V22', 'a') + G('blink', L(98, 62, 130, 62, 'b')) + G('blink', T(126, 56, 'horizontal?', 'tb sm', 'end')) +
    T(80, 103, 'no test of what is practical', 'tb')];

  S['CA-522'] = ['An outside vent must end above the roof on buildings up to 4 storeys; for taller ones the code does not say where.',
    T(80, 12, 'over 4 storeys: where does the vent end?', 'tb sm') + ground(90) +
    bldg(14, 46, 40, 44, 4) + L(44, 46, 44, 32, 'a') + check(44, 26, 5) + T(34, 101, '4 storeys', 'tm sm') +
    bldg(92, 32, 44, 58, 6) + G('blink', L(126, 32, 126, 20, 'b dash')) + T(118, 24, '?', 'tb', 'end') +
    G('blink', L(136, 80, 150, 80, 'b dash'), { d: .6 }) + T(146, 74, '?', 'tb') + T(114, 101, '6 storeys', 'tm sm')];

  S['CA-523'] = ['Half of an NPS 5 stack is NPS 2½, a size the table does not list, and the code does not say to round up.',
    T(80, 13, 'vent stack: half the stack size', 'tm sm') + C(28, 46, 20, 'ns') + T(28, 49, 'NPS 5', 'sm') + T(28, 76, 'stack', 'tm sm') +
    arrow(52, 46, 66, 46, 'm') + T(59, 40, '÷ 2', 'tm sm') + G('pulse', C(80, 46, 10, 'bs')) + T(80, 66, 'NPS 2½', 'tb sm') +
    R(108, 24, 42, 46, 'f', 2) + T(129, 36, 'NPS 2', 'sm') + L(108, 40, 150, 40, 'm') + G('blink', T(129, 51, '2½ ?', 'tb sm')) + L(108, 55, 150, 55, 'm') + T(129, 66, 'NPS 3', 'sm') + T(129, 80, 'the table', 'tm sm') +
    T(80, 92, 'NPS 15 gives 7½, also not listed', 'tm sm') + T(80, 105, 'round up? not stated', 'tb')];

  S['CA-524'] = ['Air admittance valves are limited to 4 cases, but case (d), "may not be practical", takes in almost every building.',
    T(80, 12, 'air admittance valves allowed in', 'tm sm') +
    ['(a)', '(b)', '(c)'].map((t, i) => R(12, 22 + i * 18, 28, 13, 'as', 2) + T(26, 31 + i * 18, t, 'sm')).join('') +
    G('pulse', R(50, 20, 102, 66, 'bs', 4), { t: 3.5 }) + T(101, 31, '(d) "may not be practical"', 'tb sm') +
    house(60, 78, 22) + house(88, 78, 22) + bldg(118, 44, 24, 34, 3) + T(80, 102, '(d) covers almost anything', 'tb')];

  S['CA-525'] = ['A water heater thermostat must be "set at 60°C", without saying whether higher or lower is allowed.',
    T(80, 12, '"set at 60°C"', 'tm') + R(58, 22, 36, 66, 'f', 8) + T(76, 38, '60°C', '') + C(76, 58, 8, 'ws') + L(76, 58, 76, 51, 's') + ground(88, 40, 120) +
    G('bob', arrow(30, 50, 30, 30, 'b')) + T(30, 60, '65°C?', 'tb') + T(30, 69, 'dishwashers', 'tm sm') + G('blink', T(30, 82, '55°C?', 'tb')) +
    P('M88 22v-6h38v22', 'a') + P('M120 38h12v6', 's') + G('go', L(132, 48, 132, 51, 'a'), { y: 8, t: 1.2 }) + T(130, 70, 'scald limits', 'sm') + T(130, 79, 'at fixtures', 'sm') +
    T(80, 103, 'exact setting or a minimum?', 'tb')];

  S['CA-526'] = ['A reduced pressure backflow preventer is required on one pipe "at a fire service connection", without saying which pipe or what triggers it.',
    R(14, 18, 132, 32, 'f', 0) + T(80, 31, 'RP valve required on which pipe?', 'tb sm') + T(80, 43, 'and what triggers it?', 'tb sm') +
    L(8, 90, 152, 90, 'a') + T(152, 100, 'main', 'tm sm', 'end') + L(40, 90, 40, 50, 'a') + L(120, 90, 120, 50, 'w') +
    T(46, 59, 'water', 'sm', 'start') + T(46, 67, 'service', 'sm', 'start') + T(114, 59, 'fire', 'sm', 'end') + T(114, 67, 'service', 'sm', 'end') +
    G('blink', R(34, 70, 12, 10, 'bs', 2)) + G('blink', R(114, 70, 12, 10, 'bs', 2), { d: .6 }) + T(52, 79, '?', 'tb', 'start') + T(108, 79, '?', 'tb', 'end') +
    T(80, 104, 'and it overrides the class table', 'tb sm')];

  S['CA-527'] = ['The fixture unit table does not apply to "certain assembly occupancies", without saying which ones or what to use instead.',
    gapTable('fixture unit values, Table 2.6.3.2.-A', [['homes', true], ['offices and shops', true], ['"certain assembly occupancies"', false]], 'which halls? what values?')];

  S['CA-528'] = ['Sentence (3) says "or else Sentence (4)", and Sentence (4) says "except as in Sentence (3)": each is the other one\'s exception.',
    T(80, 13, 'rainwater treatment', 'tm sm') + doc(12, 24, '(3)', 34, 46) + doc(114, 24, '(4)', 34, 46, 'ws') +
    G('move', arrow(52, 40, 108, 40, 'b'), { x: 3 }) + T(80, 34, '"or else (4)"', 'sm') + G('move', arrow(108, 60, 52, 60, 'b'), { x: -3 }) + T(80, 72, '"except (3)"', 'sm') +
    G('blink', T(80, 54, '?', 'tb')) + T(80, 100, 'which one is the default?', 'tb')];

  S['CA-529'] = ['Where no local rules exist, the 2020 plumbing code falls back on an administrative document from 1985.',
    doc(20, 24, '2020', 36, 48) + T(38, 84, 'plumbing code', 'tm sm') + arrow(60, 48, 100, 48, 'm dash') + T(80, 42, 'no local rules', 'sm') +
    doc(104, 24, '1985', 36, 48, 'ws') + P('M104 72l10-10M104 62q5 5 10 10M104 66l4 0M108 72v-4', 'm') + G('blink', T(122, 84, 'hard to obtain', 'tb sm')) +
    T(80, 103, 'a fallback from 1985', 'tb')];

  S['CA-601'] = ['A balance between an energy rule and a fire-safety rule: "greatest performance level" does not say performance of what.',
    T(80, 13, '"greatest performance level" governs', 'tm sm') + L(80, 34, 80, 88, 's') + L(64, 88, 96, 88, 's') + C(80, 34, 2.5, 'kf') +
    G('shake', L(34, 34, 126, 34, 's') + L(36, 34, 26, 60, 'm') + L(36, 34, 46, 60, 'm') + L(124, 34, 114, 60, 'm') + L(124, 34, 134, 60, 'm') +
      P('M22 60h28a14 6 0 0 1-28 0z', 'f') + P('M110 60h28a14 6 0 0 1-28 0z', 'f') + bolt(36, 50) + flame(124, 54), { t: 3 }) +
    T(36, 80, 'energy', 'sm') + T(124, 80, 'fire safety', 'sm') + G('blink', T(80, 26, '?', 'tb')) + T(80, 103, 'performance of what?', 'tb')];

  S['CA-602'] = ['The objectives rule points to Subsection 1.1.2., which is about compliance paths; the attributions are in 1.1.3.',
    xref('attributed objectives', 'Subsection 1.1.2.', 'it is about compliance paths', 'they are in Subsection 1.1.3.')];

  S['CA-603'] = ['Two definitions hide requirements: determine U where heat flow is uneven, and zones "not significantly different", with no test for either.',
    T(80, 13, 'requirements inside two definitions', 'tm sm') +
    R(32, 24, 14, 50, 'ns', 0) + R(32, 44, 14, 10, 'f', 0) + [[32, 'w'], [49, 'b'], [66, 'w']].map(([y, c], i) => G('go', arrow(14, y, 62, y, c), { x: 6, d: i * .4 })).join('') +
    T(40, 84, 'uneven heat flow', 'sm') + T(40, 93, '"determine U": how?', 'tb sm') +
    R(94, 28, 26, 40, 'as', 0) + R(120, 28, 26, 40, 'ws', 0) + G('blink', P('M90 24h60v48h-60z', 'b dash')) + T(120, 52, '≈', 'big') +
    T(120, 84, '"not significantly', 'sm') + T(120, 93, 'different": ± ?', 'tb sm') + T(80, 106, 'no measurable test', 'tb')];

  S['CA-604'] = ['Calculations may use any "recognized" procedure, including ISO 13790 of 2008, which ISO has withdrawn and replaced.',
    T(80, 12, '"procedures recognized … not limited to"', 'tm sm') +
    doc(18, 22, '', 36, 46) + T(36, 78, 'ISO 13790', 'sm') + T(36, 87, '2008', 'tm sm') + G('pop', tag(36, 46, 'withdrawn', 'bf'), { t: 5 }) +
    arrow(60, 45, 98, 45, 'm dash') + T(79, 40, 'replaced by', 'tm sm') +
    doc(104, 22, '', 36, 46, 'gs') + T(122, 78, 'ISO 52016-1', 'sm') + T(122, 87, '2017', 'tm sm') + T(80, 104, 'recognized by whom?', 'tb')];

  S['CA-605'] = ['Heat pumps are rated to newer test procedures, while the code still names AHRI 210/240 of 2008.',
    T(80, 13, 'AHRI 210/240: which edition?', 'tm sm') +
    R(14, 26, 50, 46, 'f', 3) + C(39, 49, 16, 'ns') + G('spin', L(27, 49, 51, 49, 's') + L(39, 37, 39, 61, 's'), { t: 2 }) + C(39, 49, 2.5, 'kf') +
    T(39, 84, 'rated to a newer', 'sm') + T(39, 93, 'test procedure', 'sm') + G('blink', T(80, 54, '≠', 'big tb')) +
    doc(100, 24, '', 36, 48) + T(118, 84, 'code: 2008', 'sm') + T(118, 93, '(340/360: 2007)', 'tm sm') + T(80, 106, 'the ratings may not match', 'tb')];

  S['CA-606'] = ['A building with only space for a future system has 0 W/m² installed, so the 10 W/m² test for Part 3 cannot be checked.',
    T(80, 12, 'provision for a future system', 'tm sm') + R(42, 20, 32, 12, 'm dash', 1) + T(58, 29, 'future', 'tm sm') +
    bldg(26, 32, 64, 58, 3) + ground(90, 14, 100) +
    T(128, 40, 'installed', 'sm') + G('blink', T(128, 54, '0 W/m²', 'tb')) + T(128, 70, 'Part 3 needs', 'sm') + T(128, 82, '≥ 10 W/m²', '') +
    T(80, 104, 'does Part 3 apply?', 'tb')];

  S['CA-607'] = ['Window and wall U-values must be found with NFRC, CSA, ASTM and ISO methods that are all sold separately.',
    R(14, 20, 50, 64, 'f', 2) + R(19, 25, 40, 54, 'as', 0) + L(39, 25, 39, 79, 's') + G('blink', tag(39, 52, 'U = ?', 'bf')) +
    [['NFRC 100', 20], ['CSA A440.2', 38], ['ASTM C1363', 56], ['ISO 14683', 74]].map(([t, y], i) => G('pulse', tag(108, y, t, 'mf'), { d: i * .3 }) + coin(148, y)).join('') +
    T(80, 103, 'test conditions must be bought', 'tb')];

  S['CA-608'] = ['A floor between a 20°C room and a 10°C basement room: the base U-value is defined only for above-ground walls at 18°C, so the floor and the below-grade wall have none.',
    L(8, 46, 30, 46, 's') + L(90, 46, 152, 46, 's') + R(30, 18, 60, 68, 'f', 0) + T(60, 38, '20°C') + G('blink', R(30, 50, 60, 4, 'bs', 0)) + T(60, 66, 'U = ?', 'tb sm') + T(60, 80, '10°C') +
    R(88, 18, 4, 28, 'as', 0) + G('pulse', R(88, 46, 4, 40, 'bs', 0)) + T(98, 28, 'above ground', 'ta sm', 'start') + T(98, 37, 'base U given', 'sm', 'start') +
    T(98, 62, 'below grade', 'tb sm', 'start') + T(98, 71, 'which U?', 'tb sm', 'start') + T(80, 102, 'base U is only for above-ground', 'tb')];

  S['CA-609'] = ['A graph of window ratio against degree-days: 0.40 up to 4000, a slope up to 7000, 0.20 above 7000, and an open dot at exactly 7000 that no case covers.',
    T(80, 14, 'window ratio by heating degree-days', 'tm sm') + L(14, 76, 146, 76, 'm') + L(50, 73, 50, 79, 'm') + L(110, 73, 110, 79, 'm') +
    L(14, 34, 50, 34, 'a') + C(50, 34, 2.4, 'af') + L(50, 34, 110, 60, 'w') + L(110, 60, 146, 60, 'a') + T(30, 28, '0.40', 'ta') + T(130, 54, '0.20', 'ta') + T(66, 62, 'formula', 'tw2 sm') +
    G('pulse', C(110, 60, 3.4, 'bs')) + T(50, 87, '4 000', 'tm sm') + T(110, 87, '7 000', 'tb sm') + T(80, 102, 'exactly 7 000 HDD fits no case', 'tb')];

  S['CA-610'] = ['A slab beside a wall on a footing less than 0.6 m deep, with 1.2 m of perimeter insulation, and three provisions that each set its insulation.',
    T(96, 14, 'floor-on-ground, shallow footing', 'tm sm') + L(8, 40, 30, 40, 's') + R(30, 22, 8, 46, 'f', 0) + R(22, 68, 24, 8, 'f', 0) + R(38, 40, 112, 6, 'f', 0) + G('pulse', R(38, 46, 44, 4, 'ws', 0)) +
    L(38, 32, 82, 32, 'm') + L(38, 29, 38, 35, 'm') + L(82, 29, 82, 35, 'm') + T(60, 29, '1.2 m', 'sm') + L(14, 40, 14, 68, 'm') + L(11, 68, 17, 68, 'm') + T(8, 86, '< 0.6 m', 'sm', 'start') +
    T(112, 60, '3.2.3.3.(1): a U-value', 'sm') + T(112, 70, '(3), (5): "if required"', 'sm') + T(112, 80, '3.2.3.1.(5): 1.2 m', 'sm') + T(96, 92, 'table: "0.757 for 1.2 m"', 'tm sm') + T(80, 104, 'three rules for one slab', 'tb')];

  S['CA-611'] = ['A building with a blower fan in its door passes the whole-building air test, while dock seals and fireplace dampers, which the test does not measure, lose their rules.',
    T(38, 24, 'whole-building test', 'ta sm') + bldg(12, 34, 48, 52, 3) + ground(86, 8, 66) + C(36, 76, 7, 'as') + G('spin', L(31, 76, 41, 76, 'a') + L(36, 71, 36, 81, 'a'), { t: 2 }) + arrow(64, 50, 76, 50) +
    [['windows', 0], ['doors', 0], ['dock seals', 1], ['fireplace', 1]].map(([t, bad], i) => { const y = 22 + i * 15;
      return R(80, y, 70, 12, bad ? 'bs' : 'ns', 2) + T(86, y + 8.5, t, 'sm', 'start') + (bad ? G('pop', cross(142, y + 6, 4.5), { d: i * .4 }) : ''); }).join('') +
    T(115, 92, 'not measured by the test', 'tb sm') + T(80, 105, 'yet their rules drop out', 'tb')];

  S['CA-612'] = ['Airtightness limits for a building, checked against seven standards, each one sold for a price.',
    T(34, 17, 'airtight?', 'tm sm') + bldg(14, 40, 40, 48, 3) + ground(88, 8, 62) + G('pulse', lock(34, 32)) +
    ['ASTM E3158', 'ASTM E283', 'CAN/ULC-S741', 'CAN/ULC-S742', 'AAMA 501.5', 'AAMA/WDMA/CSA 101', 'ANSI/DASMA 105'].map((t, i) =>
      G('blink', coin(76, 14 + i * 12), { d: i * .3 }) + T(85, 16.5 + i * 12, t, 'sm', 'start')).join('') + T(80, 105, 'seven paid standards', 'tb')];

  S['CA-613'] = ['A level balance with the proposed and reference sums equal: the words "not more than" let it pass, the "<" in the equation fails it.',
    L(80, 30, 80, 76, 's') + L(64, 76, 96, 76, 's') + L(36, 30, 124, 30, 's') + L(40, 30, 28, 48, 'm') + L(40, 30, 52, 48, 'm') + L(120, 30, 108, 48, 'm') + L(120, 30, 132, 48, 'm') +
    P('M26 48a14 7 0 0 0 28 0z', 'as') + P('M106 48a14 7 0 0 0 28 0z', 'as') + T(40, 22, 'proposed', 'sm') + T(120, 22, 'reference', 'sm') + G('blink', T(80, 24, '=', 'tb big')) +
    T(40, 66, 'Σ area × U', 'tm sm') + T(120, 66, 'Σ area × U', 'tm sm') +
    check(22, 86, 5) + T(30, 89, 'words "not more than": passes', 'sm', 'start') + cross(22, 100, 5) + T(30, 103, 'equation "<": fails', 'sm', 'start')];

  S['CA-614'] = ['A row of ceiling lamps switching off under an "impractical" tag, with no criteria, decider or limit on the exemption.',
    L(8, 22, 152, 22, 's') + [30, 62, 94, 126].map((x, i) => L(x, 22, x, 30, 's') + G('blink', P(`M${x - 9} 38a9 8 0 0 1 18 0z`, 'ws') + P(`M${x - 8} 40l-5 12M${x + 8} 40l5 12`, 'w dash'), { d: i * .5, t: 3 })).join('') +
    tag(80, 64, '"impractical"', 'bf') + T(80, 82, 'no criteria, no decider, no limit', 'tm sm') + T(80, 100, 'all of Part 4 can be set aside', 'tb')];

  S['CA-615'] = ['A lighting track with three ways to count its wattage, joined by "or", giving three different totals.',
    R(14, 18, 132, 5, 'kf', 1) + [40, 80, 120].map(x => L(x, 23, x, 28, 's') + P(`M${x - 6} 36l3-8h6l3 8z`, 'f')).join('') +
    [['98 W/m minimum', 66], ['breaker limit', 42], ['current limiter', 22]].map(([t, w], i) => { const y = 50 + i * 13;
      return T(12, y + 3, t, 'sm', 'start') + G('growx', R(72, y - 5, w, 9, 'ws', 1), { d: i * .3 }); }).join('') + T(80, 100, 'joined by "or": who chooses?', 'tb')];

  S['CA-616'] = ['Lamps add up into the installed lighting power, but one is lifted out because counting it "would adversely affect" the space.',
    [20, 44, 68, 92].map(x => C(x, 28, 6, 'ws') + R(x - 3, 34, 6, 4, 'f', 1) + arrow(x, 40, x, 52, 'm')).join('') + R(12, 54, 92, 20, 'f', 2) + T(58, 67, 'installed power') +
    G('move', C(132, 28, 6, 'bs') + R(129, 34, 6, 4, 'f', 1), { y: -4 }) + P('M104 34L124 30', 'b dash') + T(132, 50, 'left out', 'tb sm') +
    T(80, 88, '"would adversely affect" the space', 'tm sm') + T(80, 102, 'no test, and it can undo the cap', 'tb')];

  S['CA-617'] = ['A stack of table pages full of X, A, B and dash codes in nine control columns, which twenty Sentences depend on.',
    R(30, 12, 70, 70, 'f', 0) + R(24, 16, 70, 70, 'f', 0) + R(18, 20, 70, 70, 'f', 0) + L(18, 28, 88, 28, 'm') +
    Array.from({ length: 54 }, (_, i) => { const c = i % 9, r = Math.floor(i / 9), x = 22 + c * 7.6, y = 37 + r * 9, t = 'XAB—AXBX—'[(i * 5 + r) % 9];
      return i === 22 ? G('pulse', T(x + 1, y, t, 'sm tb')) : T(x + 1, y, t, 'sm tm'); }).join('') +
    T(124, 34, '9 control', 'sm') + T(124, 42, 'columns', 'sm') + T(124, 58, 'X / A / B / —', 'sm') + T(124, 74, 'Sentences', 'sm') + T(124, 82, '(2) to (20)', 'sm') +
    T(80, 104, 'many pages; notes change meanings', 'tb sm')];

  S['CA-618'] = ['Two overlapping circles, Table -C applications and those "not listed in -D", and an allowance formula with no density or area named.',
    T(80, 12, '"other" exterior lighting', 'tm sm') + C(64, 42, 20, 'a') + C(94, 42, 20, 'w') + T(26, 45, 'Table -C', 'ta sm') + T(134, 45, 'not in -D', 'tw2 sm') + G('blink', T(79, 47, '?', 'tb big')) + T(79, 72, 'both cover it', 'tb sm') +
    T(80, 86, 'allowance = % × interior W/m² × ? m²', 'sm') + T(80, 100, 'which density? which area?', 'tb')];

  S['CA-619'] = ['A lit building facade: the 30% reduction is replaced by an automatic shut-off, and the clock beside it has no time set.',
    T(8, 20, '30 % reduction', 'sm tm', 'start') + L(8, 17, 60, 17, 'b') + bldg(50, 30, 60, 58, 3) + ground(88) + R(30, 82, 10, 6, 'kf', 1) + R(120, 82, 10, 6, 'kf', 1) +
    G('blink', P('M38 82L52 44M120 82L108 44', 'w dash'), { t: 3 }) + C(136, 22, 10, 'f') + L(136, 22, 136, 15, 's') + G('spin', L(136, 22, 142, 22, 'b'), { t: 4 }) +
    T(136, 44, 'when?', 'tb sm') + T(80, 104, 'shut off, but at what time?', 'tb')];

  S['CA-620'] = ['Proposed and reference lighting can each use the NECB method or CSA C873.4, but only a matching pair is accepted, so a mixed choice leads nowhere.',
    T(39, 18, 'proposed: (1)', 'tm sm') + T(121, 18, 'reference: (2)', 'tm sm') +
    R(14, 26, 50, 16, 'as', 3) + T(39, 37, 'NECB', 'sm') + R(14, 50, 50, 16, 'ws', 3) + T(39, 61, 'CSA C873.4', 'sm') + R(96, 26, 50, 16, 'as', 3) + T(121, 37, 'NECB', 'sm') + R(96, 50, 50, 16, 'ws', 3) + T(121, 61, 'CSA C873.4', 'sm') +
    L(64, 31, 96, 31, 'g') + L(64, 61, 96, 61, 'g') + G('blink', L(64, 37, 96, 55, 'b dash')) + G('pop', cross(80, 46, 4.5), { t: 5 }) +
    T(80, 84, '(3) accepts only a matching pair', 'tm sm') + T(80, 102, 'a mixed choice leads nowhere', 'tb')];

  S['CA-621'] = ['The CSA reference rule cites Sentence 4.3.3.7.(3), the toplighting supply factor, where (5), the daylight control factor, seems meant.',
    xref('4.3.1.3.(5)(b)', '4.3.3.7.(3)', 'it is the toplighting supply factor', '(4) and (5) were likely meant')];

  S['CA-622'] = ['The NECB replaces Tables 8, 9 and 16 and five Clauses of CSA C873.4, a standard that must be bought to read.',
    doc(10, 22, 'NECB', 40, 46) + doc(106, 22, 'C873.4', 44, 46, 'ws') + G('pulse', lock(128, 58)) + G('move', arrow(54, 45, 100, 45, 'm dash'), { x: 3 }) + T(77, 40, 'replaces', 'tm sm') +
    T(80, 80, 'Tables 8, 9 and 16', 'sm') + T(80, 89, 'Clauses 5.3, 5.5.2, 5.5.3, 5.8.1, 5.8.2', 'sm') + T(80, 104, 'unreadable without buying it', 'tb')];

  S['CA-623'] = ['A room lit by a side window and a skylight: only one may be used, and the rule does not say which is primary.',
    T(96, 14, 'one space, two daylight sources', 'tm sm') + C(16, 18, 6, 'wf') + ground(90) + R(30, 40, 100, 50, 'f', 0) + R(28, 52, 4, 22, 'as', 0) + R(90, 38, 24, 4, 'as', 0) +
    G('blink', P('M32 56l20 22M32 70l14 16', 'w dash'), { t: 3 }) + G('blink', P('M94 42l-6 30M110 42l6 30', 'w dash'), { t: 3, d: 1.2 }) +
    T(58, 52, 'side', 'ta sm') + T(102, 82, 'top', 'ta sm') + G('blink', T(70, 66, 'primary?', 'tb sm')) + T(80, 104, 'only a Note says how to choose', 'tb')];

  S['CA-624'] = ['A rooftop HVAC unit gets an "impractical" exemption and the whole of Part 5 lifts away, with no criteria or decider.',
    tag(52, 22, '"impractical"', 'bf') + doc(114, 12, 'Part 5', 34, 34) + bldg(30, 50, 100, 40, 2) + ground(90) + R(56, 36, 40, 14, 'f', 2) + C(68, 43, 5, 'as') +
    G('spin', L(64, 43, 72, 43, 'a') + L(68, 39, 68, 47, 'a'), { t: 2 }) + L(78, 40, 92, 40, 'ml') + L(78, 45, 92, 45, 'ml') + G('move', arrow(102, 44, 112, 36, 'b'), { x: 2, y: -2 }) +
    T(80, 64, 'who decides? on what proof?', 'tm sm') + T(80, 104, 'some or all of Part 5, no limit', 'tb')];

  S['CA-625'] = ['A duct whose seals and a unit whose efficiency rating can only be judged with SMACNA, CSA, AHRI and ANSI standards that are sold.',
    R(12, 30, 90, 16, 'f', 0) + G('blink', L(42, 28, 42, 48, 'b') + L(72, 28, 72, 48, 'b')) + T(57, 22, 'duct seal class', 'sm') + arrow(104, 38, 112, 38) +
    doc(114, 18, '', 26, 30, 'ws') + lock(127, 38) + T(127, 58, 'SMACNA 006', 'sm') +
    R(12, 66, 36, 26, 'f', 2) + R(18, 72, 24, 10, 'ws', 1) + T(30, 79.5, 'rating', 'sm') + arrow(52, 79, 60, 79) +
    T(104, 76, 'CSA, AHRI, ANSI test ratings', 'sm') + T(104, 86, 'Tables 5.2.12.1.-A to -P', 'sm tm') + T(80, 104, 'rules you must buy to apply', 'tb')];

  S['CA-626'] = ['The pumping rule for 7.5 kW and up sends its exception to Article 5.2.6.3., which holds a power limit and no exception.',
    xref('7.5 kW pump rule', 'Article 5.2.6.3.', 'it is a power limit, not an exception', 'does it reach pumps under 7.5 kW?')];

  S['CA-627'] = ['Air is cooled, then reheated, and the meter showing whether energy use went up has no baseline to compare with.',
    R(10, 40, 140, 20, 'f', 0) + R(48, 40, 10, 20, 'as', 0) + R(88, 40, 10, 20, 'bs', 0) + flame(93, 30) + T(53, 70, 'cool', 'ta sm') + T(93, 70, 'reheat', 'tb sm') +
    G('move', arrow(14, 50, 40, 50) + arrow(64, 50, 82, 50) + arrow(104, 50, 140, 50), { x: 3 }) +
    T(60, 86, '"no increase in energy use"', 'tm sm') + C(136, 84, 9, 'f') + G('shake', L(136, 84, 136, 77, 'b')) + T(136, 101, '+?', 'tb sm') + T(64, 104, 'compared with what?', 'tb')];

  S['CA-628'] = ['A heat recovery core with the table values 65% at 0°C and 55% or 45% colder, and a separate 50% for multi-unit homes at no stated temperature.',
    R(14, 26, 54, 50, 'f', 2) + P('M41 32l20 19l-20 19l-20-19z', 'as') + G('move', arrow(4, 40, 22, 46, 'b') + arrow(60, 56, 76, 62, 'a'), { x: 2 }) + T(41, 88, 'heat recovery', 'sm tm') +
    T(80, 32, 'Table: 65 % at 0°C', 'sm', 'start') + T(80, 44, '55 % or 45 % colder', 'sm', 'start') +
    G('pulse', R(78, 52, 74, 24, 'bs', 2)) + T(115, 62, 'multi-unit: 50 %', 'sm tb') + T(115, 71, 'at what test point?', 'sm tb') + T(80, 104, 'does (5) replace (2)?', 'tb')];

  S['CA-629'] = ['One floor zoned into airflow control areas beside two separate systems of up to 2 500 m², with no test for when zoning is "impractical".',
    T(80, 14, 'airflow control areas', 'tm sm') + R(12, 24, 64, 50, 'f', 0) + P('M44 24v50M12 49h64', 'm dash') + C(28, 36, 3, 'af') + C(60, 36, 3, 'af') + C(28, 62, 3, 'af') + C(60, 62, 3, 'af') +
    R(94, 24, 26, 50, 'f', 0) + R(124, 24, 26, 50, 'f', 0) + C(107, 49, 4, 'ws') + C(137, 49, 4, 'ws') + G('blink', T(85, 52, 'or', 'tb')) +
    T(44, 84, 'one system, zoned', 'sm') + T(122, 84, '≤ 2 500 m² each', 'sm') + T(80, 102, '"impractical" has no test', 'tb')];

  S['CA-630'] = ['Equipment outside any efficiency act must meet "the applicable performance standard", a document the code never names.',
    R(12, 30, 34, 46, 'f', 3) + R(18, 36, 22, 8, 'ws', 1) + flame(29, 64) + T(29, 88, 'equipment', 'sm') + arrow(50, 52, 66, 52) +
    doc(70, 30, '', 30, 40, 'ws') + G('blink', T(85, 58, '?', 'tb big')) + T(85, 80, '"applicable', 'sm') + T(85, 88, 'standard"', 'sm') +
    T(130, 40, 'a named one?', 'sm tm') + T(130, 54, 'or', 'tm sm') + T(130, 68, 'the 5.2./6.2.', 'sm tm') + T(130, 76, 'tables?', 'sm tm') + T(80, 104, 'the standard is never named', 'tb')];

  S['CA-631'] = ['A water heater listed in the table, an unfired storage tank and an oversized heater: it is unclear whether the last two must meet 0.45 W/(m²·K).',
    R(18, 26, 22, 42, 'f', 8) + flame(29, 78) + check(29, 16, 5) + R(69, 26, 22, 50, 'ns', 8) + G('blink', T(80, 20, '?', 'tb big')) +
    R(112, 22, 32, 46, 'f', 8) + flame(128, 78) + G('blink', T(128, 16, '?', 'tb big'), { d: .6 }) +
    T(29, 94, 'in the table', 'tg sm') + T(80, 94, 'unfired tank', 'sm') + T(128, 94, 'outside sizes', 'sm') + T(80, 106, 'must they meet 0.45 W/(m²·K)?', 'tb')];

  S['CA-632'] = ['A washbasin tap allowed 5.7 L/min for private use and 1.9 L/min for public use, with neither word defined.',
    P('M30 64h68l-6 18h-56z', 'f') + R(54, 42, 8, 22, 'f', 1) + R(54, 38, 26, 6, 'f', 2) + G('bob', L(77, 46, 77, 58, 'a dash') + C(77, 61, 1.6, 'af')) +
    T(128, 32, 'private', 'ta') + T(128, 42, '5.7 L/min', 'sm') + T(128, 60, 'public', 'ta') + T(128, 70, '1.9 L/min', 'sm') + G('blink', T(100, 56, '?', 'tb big')) +
    T(80, 94, 'staff washroom? hotel room?', 'tm sm') + T(80, 106, 'neither word is defined', 'tb')];

  S['CA-633'] = ['An electrical panel over 250 kVA feeding HVAC, interior and exterior lighting, with empty dashed meter places and no list of what the design must include.',
    T(34, 18, 'over 250 kVA', 'tm sm') + R(14, 24, 40, 60, 'f', 2) + [34, 42, 50, 58, 66, 74].map(y => L(20, y, 48, y, 'ml')).join('') +
    [['HVAC', 38], ['interior lighting', 54], ['exterior lighting', 70]].map(([t, y], i) => L(54, y, 72, y, 's') + G('blink', C(78, y, 6, 'm dash') + T(78, y + 2.5, '?', 'tb sm'), { d: i * .4 }) + L(84, y, 150, y, 's') + T(118, y - 3, t, 'sm')).join('') +
    T(80, 102, '"designed to facilitate": what?', 'tb')];

  S['CA-634'] = ['Each unit has its own meter and the building a total meter; a shared system may be left out of the unit meters only, or out of the total too.',
    bldg(20, 18, 72, 66, 3) + R(64, 18, 28, 66, 'ws', 0) + T(78, 54, 'shared', 'sm tw2') + [29, 51, 73].map(y => T(34, y + 2, 'unit', 'sm tm') + C(52, y, 4, 'as')).join('') + ground(84, 8, 152) +
    arrow(94, 52, 108, 52) + C(120, 52, 9, 'f') + T(120, 55, 'Σ', '') + T(120, 72, 'total', 'sm') + G('blink', T(120, 34, 'shared in?', 'tb sm')) + T(80, 102, '"excluding" from which meter?', 'tb')];

  S['CA-635'] = ['A transformer and a motor whose minimum efficiencies are not in the code but in paid CSA standards C802.1 to C802.3 and C390.',
    T(80, 16, 'minimum efficiency: not in the code', 'tm sm') + C(30, 52, 11, 's') + C(44, 52, 11, 's') + G('pulse', lock(58, 32)) + T(37, 76, 'transformer', 'sm') + T(37, 86, 'C802.1, .2, .3', 'sm tm') +
    C(112, 52, 14, 'f') + T(112, 57, 'M', 'big') + L(126, 52, 142, 52, 's') + G('pulse', lock(132, 32), { d: .6 }) + T(112, 76, 'motor', 'sm') + T(112, 86, 'C390', 'sm tm') + T(80, 104, 'the numbers are in paid standards', 'tb')];

  S['CA-636'] = ['The reference building has zero unmet cooling hours, so a band of plus or minus 10% is zero and a single unmet hour in the proposed model fails.',
    T(80, 14, 'unmet cooling hours, one block', 'tm sm') + L(20, 76, 140, 76, 'm') + R(36, 74, 28, 2, 'as', 0) + T(50, 66, '0 h', 'ta') + G('blink', T(50, 54, '± 10 % = 0 h', 'tb sm')) +
    R(96, 62, 28, 14, 'ws', 0) + T(110, 57, '1 h', 'tw2') + G('pop', cross(110, 40), { t: 5 }) + T(50, 88, 'reference', 'sm') + T(110, 88, 'proposed', 'sm') +
    T(80, 104, 'one hour fails; and fewer hours?', 'tb')];

  S['CA-637'] = ['The reference building takes its occupancy and personal control factors from the proposed-building Article 4.3.2.10. instead of 4.3.3.10.',
    T(80, 30, 'Focc, Fpers', 'tm sm') + doc(18, 12, '', 28, 32) + T(32, 52, '4.3.2.10.', 'sm') + T(32, 60, 'proposed', 'sm tm') + doc(114, 12, '', 28, 32, 'ws') + T(128, 52, '4.3.3.10.', 'sm') + T(128, 60, 'reference', 'sm tm') +
    bldg(66, 66, 28, 24, 2) + G('blink', arrow(46, 64, 62, 76, 'b')) + arrow(114, 64, 98, 76, 'm dash') + T(36, 80, 'cited', 'tb sm') + T(124, 80, 'expected', 'tm sm') + ground(90, 50, 110) +
    T(80, 104, 'reference gets personal-control credit?', 'tb sm')];

  S['CA-638'] = ['The residential reference uses "through-the-wall systems", which have no fan, heating, cooling or efficiency data, unlike Systems 1 to 6.',
    gapTable('reference system for residential spaces', [['Systems 1 to 6: fully described', true], ['"through-the-wall": fan', false], ['"through-the-wall": heating, cooling', false], ['"through-the-wall": efficiency', false]], 'the system is never defined')];

  S['CA-639'] = ['Water-loop heat pumps fall under both Sentence (1) and Sentence (2), and the auxiliary heat type is set only above 33%, with nothing below.',
    R(8, 18, 64, 26, 'as', 3) + T(40, 29, 'Sentence (1)', 'sm') + T(40, 38, 'water loop HPs', 'sm tm') + R(88, 18, 64, 26, 'ws', 3) + T(120, 29, 'Sentence (2)', 'sm') + T(120, 38, 'water-source HPs', 'sm tm') +
    G('blink', T(80, 36, '?', 'tb big')) + G('pulse', R(20, 60, 40, 8, 'bs', 0)) + R(60, 60, 80, 8, 'gs', 0) + L(60, 56, 60, 72, 's') + T(60, 54, '33 %', 'sm') +
    T(40, 80, '≤ 33 %: ?', 'tb sm') + T(100, 80, '> 33 %: type set', 'tg sm') + T(80, 92, 'auxiliary heat, Clause (2)(g)', 'tm sm') + T(80, 105, '(1) may never apply; no fallback', 'tb sm')];

  S['CA-640'] = ['Three reference fans: the smallest rides its curve, the middle gets airfoil with vanes, and the largest gets the less efficient forward-curved fan.',
    T(80, 16, 'reference variable-air-volume fans', 'tm sm') +
    [[28, 8, 'f', '< 7.5 kW', 'rides curve'], [72, 13, 'f', '7.5 to 25 kW', 'airfoil, vanes'], [126, 18, 'bs', '≥ 25 kW', 'forward curved']].map(([x, r, c, a, b], i) =>
      C(x, 50, r, c) + G('spin', L(x - r + 2, 50, x + r - 2, 50, 'm') + L(x, 52 - r, x, 48 + r, 'm'), { t: 3 }) + T(x, 82, a, 'sm') + T(x, 91, b, i === 2 ? 'sm tb' : 'sm tm')).join('') +
    T(80, 105, 'bigger fan, worse curve; VSD unused', 'tb sm')];

  S['CA-641'] = ['A printed chiller coefficient of -0.0882156 gives a negative energy input ratio of -2.49 at rating conditions; -0.00882156 gives 1.000.',
    T(80, 12, 'chiller curve at rating conditions', 'tm sm') + T(12, 26, 'printed', 'tm sm', 'start') + G('pulse', T(12, 37, 'b = –0.0882156', 'tb', 'start')) + arrow(84, 34, 96, 34) + T(100, 37, 'EIR = –2.49', 'sm', 'start') + cross(150, 34, 4.5) +
    T(12, 52, 'likely meant', 'tm sm', 'start') + T(12, 63, 'b = –0.00882156', 'tg', 'start') + arrow(84, 60, 96, 60) + T(100, 63, 'EIR = 1.000', 'sm', 'start') + check(150, 60, 4.5) +
    T(80, 84, 'also scroll d, absorption d = –0.29', 'tm sm') + T(80, 102, 'a negative energy input ratio', 'tb')];

  S['CA-642'] = ['A building made of known and unknown parts: without a test of "sufficient information", it is unclear whether all of it or only the unknown parts go back to the prescriptive path.',
    T(96, 16, 'all, or only the ? parts?', 'tb sm') + Array.from({ length: 9 }, (_, i) => { const x = 16 + (i % 3) * 21, y = 26 + Math.floor(i / 3) * 18, bad = i === 4 || i === 7;
      return bad ? G('pulse', R(x, y, 19, 16, 'bs', 1), { d: i * .2 }) + T(x + 9.5, y + 11, '?', 'tb') : R(x, y, 19, 16, 'gs', 1); }).join('') +
    arrow(84, 50, 104, 50) + doc(110, 28, '', 30, 40) + T(47, 90, 'Part 10 inputs', 'sm tm') + T(125, 80, 'prescriptive', 'sm') + T(80, 104, '"sufficient information": no test', 'tb')];

  S['CA-643'] = ['Where no local rule exists, the 2020 energy code falls back on dusty 1985 administrative requirements that are hard to find.',
    doc(12, 30, 'NECB', 38, 42) + T(31, 84, '2020', 'sm') + G('move', arrow(54, 51, 98, 51, 'm dash'), { x: 3 }) + T(76, 44, 'no local rule', 'sm tm') +
    doc(104, 26, '1985', 40, 50, 'ws') + P('M144 76h-14M144 76l-12-8M144 76l-6-12M144 76v-14M134 76a10 10 0 0 1 10-10M138 76a6 6 0 0 1 6-6', 'm') +
    T(124, 88, 'admin requirements', 'sm') + T(80, 104, 'decades old and hard to find', 'tb')];

  S['CA-644'] = ['A building roof above the ground is clear, but a roof below the ground, which the energy documents also ask about, is not explained.',
    T(80, 13, 'U-value of roofs "above and below grade"', 'tm sm') + ground(56, 8, 152) + R(18, 26, 44, 30, 'f', 0) + L(14, 26, 66, 26, 'a') + T(40, 44, 'above grade', 'sm') +
    [86, 96, 106, 116, 126, 136].map((x, i) => C(x, 60 + (i % 2) * 2, 0.9, 'mf')).join('') + R(80, 66, 62, 22, 'f', 0) + G('blink', L(78, 66, 144, 66, 'b')) +
    T(111, 75, 'a roof', 'sm tb') + T(111, 83, 'below grade?', 'sm tb') + T(80, 100, 'which assemblies are meant?', 'tb')];

  S['CA-645'] = ['A balance weighs the proposed and reference buildings by "energy usage", a term the rest of the energy code does not use.',
    T(80, 15, '"energy usage" compared', 'tb') + L(80, 30, 80, 72, 's') + R(66, 72, 28, 4, 'f', 1) +
    G('shake', L(26, 30, 134, 30, 's') + L(30, 30, 18, 44, 'm') + L(30, 30, 42, 44, 'm') + P('M14 44h32a16 7 0 0 1-32 0z', 'as') +
      L(130, 30, 118, 44, 'm') + L(130, 30, 142, 44, 'm') + P('M114 44h32a16 7 0 0 1-32 0z', 'ws'), { t: 3 }) +
    T(30, 64, 'proposed', 'sm tm') + T(130, 64, 'reference', 'sm tm') +
    T(80, 86, 'elsewhere: "annual energy consumption",', 'tm sm') + T(80, 94, '"building energy target"', 'tm sm') + T(80, 106, 'which quantity is meant?', 'tb')];

  S['CA-701'] = ['Four documents in a row: one Article points on to another, and two more point back and forth, before an abbreviation is explained.',
    [['A 1.5.2.1.', 9], ['B 1.3.2.1.', 47], ['A 1.4.2.1.', 85], ['B 1.2.2.1.', 123]].map(([t, x]) => T(x + 13, 18, t, 'sm tm') + doc(x, 24, '', 26, 32)).join('') +
    G('move', arrow(37, 40, 45, 40, 'b'), { x: 2 }) + arrow(113, 35, 121, 35, 'b') + arrow(121, 45, 113, 45, 'b') +
    T(41, 68, 'points on', 'tm sm') + T(117, 68, 'back and forth', 'tm sm') + T(80, 84, 'abbreviations: symbols and organizations', 'tm sm') +
    T(80, 100, 'hops to learn one abbreviation', 'tb')];

  S['CA-702'] = ['A calendar stopped at 15 July 2019; later amendments to the referenced standards, safety fixes included, are crossed out.',
    T(28, 24, 'July 2019', 'sm tm') + cal(14, 30, '15', 'af') + L(46, 76, 150, 76, 'm') + L(30, 72, 30, 80, 'a') + L(30, 58, 30, 72, 'a dash') +
    doc(70, 36, '', 20, 26, 'ws') + G('pop', cross(88, 38, 5), { t: 5 }) + T(80, 72, 'amendment', 'sm tm') +
    doc(112, 36, '', 20, 26, 'ws') + G('pop', cross(130, 38, 5), { t: 5, d: .6 }) + T(122, 72, 'safety fix', 'sm tm') +
    T(80, 88, 'standards frozen at this date', 'tm sm') + T(80, 102, 'later fixes do not count', 'tb')];

  S['CA-703'] = ['The fire code is free, but the maintenance rules of Section 2.1 rest on nine NFPA standards and several CAN/ULC ones that must be bought.',
    T(26, 22, 'Section 2.1.', 'sm tm') + doc(10, 28, 'Code', 32, 42) + tag(26, 82, 'free', 'gf') + arrow(44, 49, 52, 49, 'm') +
    ['10', '11', '12', '15', '16', '17', '18', '80', '705'].map((n, i) => {
      const x = 56 + (i % 3) * 33, y = 22 + Math.floor(i / 3) * 18;
      return G('pulse', R(x, y, 30, 14, 'bs', 2), { d: i * .15 }) + T(x + 15, y + 9.8, 'NFPA ' + n, 'sm');
    }).join('') +
    T(105, 84, '+ several CAN/ULC standards', 'sm tm') + T(80, 102, 'duties you must buy to read', 'tb')];

  S['CA-704'] = ['A protected sprinkler pipe must be kept up to whichever building code edition applied when it was installed, but nobody knows which.',
    L(8, 22, 152, 22, 's') + R(12, 26, 136, 14, 'ns', 0) + R(12, 30, 136, 6, 'ws', 3) + P('M50 40v6M46 46h8M110 40v6M106 46h8', 's') +
    T(80, 58, 'kept to the NBC edition used when installed', 'tm sm') +
    ['1985', '1990', '1995', '2005', '2010'].map((y, i) => R(14 + i * 24, 64, 22, 24, 'f', 1) + T(25 + i * 24, 79, y, 'sm')).join('') +
    G('blink', T(140, 82, '?', 'tb big')) + T(80, 102, 'which edition applied?', 'tb')];

  S['CA-705'] = ['A halon cylinder between the requirement, which lists the halon standards for new systems, and its Note, which says new halon is banned.',
    T(30, 17, 'the requirement', 'tm sm') + R(5, 22, 50, 50, 'f', 3) + T(30, 36, 'new systems:', 'sm') + T(30, 46, 'NFPA 12A', 'sm') + T(30, 55, 'NFPA 12B', 'sm') + check(30, 64, 5) +
    R(74, 30, 12, 42, 'bs', 5) + R(77, 24, 6, 6, 'f', 1) + T(80, 82, 'halon', 'sm tm') +
    T(130, 17, 'its Note', 'tm sm') + R(105, 22, 50, 50, 'ws', 3) + T(130, 36, 'new halon', 'sm') + T(130, 46, 'systems are', 'sm') + T(130, 55, 'prohibited', 'sm') + G('pop', cross(130, 64, 5), { t: 5 }) +
    T(80, 93, 'Notes are not requirements', 'tm sm') + T(80, 105, 'new halon still reads as allowed', 'tb')];

  S['CA-706'] = ['A fire door with a closer must be kept working, but the calendar for checking it is blank and no method is given.',
    T(80, 13, '"maintained to work as designed"', 'tm sm') + ground(84, 10, 60) + R(18, 24, 32, 60, 'f', 0) + C(44, 56, 1.6, 'mf') + R(20, 27, 12, 4, 'mf', 1) + L(32, 29, 42, 25, 'm') +
    T(34, 94, 'other device', 'tm sm') + G('blink', cal(68, 34, '?')) + T(104, 46, 'how often?', 'tb sm', 'start') + T(104, 58, 'what method?', 'tb sm', 'start') +
    T(80, 104, 'no interval, no method', 'tb')];

  S['CA-707'] = ['A floor plan whose rooms, corridor and shaft walls flash as maybe needing fire separations "where practicable".',
    R(12, 18, 136, 58, 'f', 0) + L(46, 18, 46, 42) + L(80, 18, 80, 42) + L(60, 54, 60, 76) + L(100, 54, 100, 76) +
    G('blink', L(12, 42, 148, 42, 'b dash') + L(12, 54, 148, 54, 'b dash')) + R(120, 60, 14, 12, 'ns', 0) + P('M120 60l14 12M134 60l-14 12', 'm') +
    T(29, 33, 'room', 'sm tm') + T(63, 33, 'room', 'sm tm') + T(80, 50.5, 'corridor', 'sm tm') + T(36, 68, 'room', 'sm tm') + T(127, 82.5, 'shaft', 'sm tm') +
    tag(80, 92, '"where practicable"', 'wf') + T(80, 107, 'retrofit duty, or no duty?', 'tb')];

  S['CA-708'] = ['A care home with a bed on each floor and three readings of "suites in a building of care occupancy".',
    T(30, 17, 'care home', 'tm sm') + bldg(10, 22, 40, 60, 3) +
    [22, 42, 62].map(y => R(17, y + 10, 24, 5, 'ws', 2) + L(17, y + 7, 17, y + 17)).join('') +
    [['1', "residents' own suites", 34], ['2', 'any suite in the building', 52], ['3', 'care suites only', 70]].map(([n, t, y], i) =>
      G('pulse', C(62, y - 2.5, 4.5, 'as'), { d: i * .5 }) + T(62, y, n, 'sm') + T(70, y, t, 'sm', 'start')).join('') +
    T(80, 92, 'exempt from textile and mattress rules?', 'tm sm') + T(80, 105, 'three readings of one phrase', 'tb')];

  S['CA-709'] = ['An open-air fire beside a gauge whose needle swings between ok and "undue", with no mark for where undue begins.',
    T(80, 14, '"undue" fire hazard', 'tm') + ground(82, 14, 68) + P('M28 82l24-6M28 76l24 6', 's') + G('pulse', flame(40, 66)) +
    P('M86 64a26 26 0 0 1 52 0', 'm') + G('shake', L(112, 64, 124, 44, 'b'), { t: 2.6 }) + C(112, 64, 2.5, 'kf') +
    T(88, 74, 'ok', 'tg sm') + T(136, 74, 'undue?', 'tb sm') + T(48, 94, '"appropriate measures"?', 'tb sm') +
    T(80, 106, 'same site, different answers', 'tb')];

  S['CA-710'] = ['A waste receptacle 1 m from boxes, with an exception that points to a Sentence that only says how receptacles are built.',
    T(80, 14, 'except as permitted in Sentence (4)', 'tm sm') + ground(82, 10, 150) + T(35, 34, 'receptacle', 'sm tm') + R(22, 40, 26, 5, 'f', 1) + P('M24 45h22l-3 37h-16z', 'f') +
    R(104, 58, 22, 24, 'ws', 0) + R(126, 66, 18, 16, 'ws', 0) +
    G('blink', L(50, 50, 102, 50, 'a') + L(50, 46, 50, 54, 'a') + L(102, 46, 102, 54, 'a') + T(76, 46, '1 m', 'ta')) +
    T(80, 93, '(4) only says how they are built', 'tm sm') + T(80, 105, 'is 1 m waived for every one?', 'tb')];

  S['CA-711'] = ['A restaurant stove and exhaust hood, whose cleaning and inspection rules are in NFPA 96, a standard behind a lock.',
    R(28, 10, 12, 18, 'f', 0) + P('M10 28h48l-8 14h-32z', 'f') + G('pulse', flame(34, 60)) + R(14, 66, 40, 20, 'f', 1) + ground(86, 8, 60) +
    arrow(62, 40, 80, 40, 'm') + doc(80, 20, 'NFPA 96', 48, 44) + G('pulse', lock(126, 62)) +
    T(110, 82, 'cleaning interval?', 'tb sm') + T(80, 102, 'must buy NFPA 96 to know', 'tb')];

  S['CA-712'] = ['A high building and its fire safety plan, which must list the tests unless the plan itself says otherwise.',
    bldg(10, 18, 26, 68, 6) + ground(86, 6, 42) + T(79, 16, 'fire safety plan', 'tm sm') + R(52, 22, 54, 58, 'f', 3) +
    T(79, 34, 'tests 7.3.2.', 'sm') + T(79, 43, 'to 7.3.15.', 'sm') + T(79, 52, 'and 7.1., 7.2.', 'sm') + T(79, 66, 'unless the plan', 'sm tb') + T(79, 74, 'says otherwise', 'sm tb') +
    G('pulse', P('M108 70c28 0 28-40 0-40', 'b') + P('M113 26l-5 4l5 4', 'b')) + T(80, 100, 'the plan can override itself', 'tb')];

  S['CA-713'] = ['A tent designed for 1 500 people but holding 800 needs a fire alarm but no fire watch, since the two rules count people differently.',
    T(80, 13, 'tent: two different 1 000-person tests', 'tm sm') + ground(84) + P('M10 84L38 28L66 84z', 'f') + P('M32 84l6-16l6 16', 's') +
    [[24, 76], [52, 76], [30, 64], [46, 64]].map(([x, y], i) => G('bob', C(x, y, 2.6, 'af'), { d: i * .3 })).join('') +
    T(74, 32, 'designed for 1 500', 'sm', 'start') + T(74, 42, 'fire alarm needed', 'sm tm', 'start') + check(146, 37, 5) +
    T(74, 60, 'holding 800', 'sm', 'start') + T(74, 70, 'no fire watch', 'sm tm', 'start') + G('pop', cross(146, 65, 5), { t: 5 }) +
    T(80, 100, 'the reverse case is unclear', 'tb')];

  S['CA-714'] = ['One daycare rule gives exact staff ratios; the next asks only for "sufficient staff" and uses an outdated term for children.',
    (() => {
      const kid = (x, y) => C(x, y, 2.8, 'af') + P(`M${x - 5} ${y + 10}a5 6 0 0 1 10 0z`, 'af');
      return T(40, 14, 'Sentence (1)', 'tm sm') + person(24, 26) + kid(40, 34) + kid(54, 34) + T(40, 56, 'exact ratios', 'sm') + check(40, 68, 5) + L(80, 18, 80, 76, 'ml') +
        T(120, 14, 'Sentence (2)', 'tm sm') + person(104, 26) + kid(120, 34) + kid(134, 34) + kid(148, 34) + T(120, 56, '"sufficient staff"', 'sm') + G('blink', T(120, 72, '? : ?', 'tb'));
    })() + tag(80, 88, '"handicapped children"', 'wf') + T(80, 106, 'outdated term, no ratio', 'tb')];

  S['CA-715'] = ['Kiosks stand in the 9 m mall width between two rows of stores, allowed with "alternative protection" of no stated level.',
    T(80, 12, 'merchandise in the 9 m mall width', 'tm sm') + R(12, 18, 136, 20, 'f', 0) + R(12, 70, 136, 20, 'f', 0) +
    [46, 80, 114].map(x => L(x, 18, x, 38) + L(x, 70, x, 90)).join('') +
    L(20, 41, 20, 67, 'a') + L(16, 41, 24, 41, 'a') + L(16, 67, 24, 67, 'a') + T(26, 57, '9 m', 'ta sm', 'start') +
    G('pulse', R(56, 48, 14, 12, 'ws', 1) + R(86, 48, 14, 12, 'ws', 1)) + T(128, 57, 'merchandise', 'sm tw2') +
    T(80, 102, '"alternative protection"?', 'tb')];

  S['CA-716'] = ['A barn over a manure pit with its fan stopped: the ventilation may be waived, but nobody is named to decide.',
    ground(62) + P('M14 62V36l26-14l26 14v26z', 'f') + C(54, 46, 6, 'as') + G('spin', L(49, 46, 59, 46, 'a') + L(54, 41, 54, 51, 'a'), { t: 6 }) +
    R(18, 64, 44, 18, 'ws', 0) + T(40, 76, 'manure pit', 'sm') +
    T(112, 18, 'ventilation "waived"', 'sm') + G('blink', T(112, 29, 'by whom?', 'tb sm')) + person(112, 43) + arrow(102, 54, 74, 54, 'm dash') +
    T(112, 76, 'needed before re-entry?', 'tb sm') + T(80, 100, 'nobody named to decide', 'tb')];

  S['CA-717'] = ['A forklift and three places to keep it: a detached building, a 1 h separated area, or any area that is not a "fire hazard".',
    T(80, 13, 'where fuel-fired trucks are kept', 'tm sm') + ground(84, 8, 62) + R(14, 58, 28, 18, 'ws', 2) + P('M20 58v-14h14l4 14', 's') +
    L(46, 34, 46, 80, 's') + L(50, 34, 50, 80, 's') + L(46, 78, 60, 78, 's') + C(20, 80, 4, 'kf') + C(38, 80, 4, 'kf') + G('bob', C(10, 52, 2, 'mf')) +
    T(68, 34, 'detached building', 'sm', 'start') + check(148, 32, 5) +
    T(68, 52, '1 h separated area', 'sm', 'start') + check(148, 50, 5) +
    T(68, 70, '"no fire hazard" area', 'sm tb', 'start') + G('blink', T(148, 73, '?', 'tb big')) +
    T(80, 102, 'the third has no criteria', 'tb')];

  S['CA-718'] = ['Storage racks of Class and Group boxes and an aerosol can whose classes are defined only in NFPA 13 and NFPA 30B, both locked.',
    T(44, 14, 'NFPA 13', 'sm tm') + lock(70, 14) + L(12, 24, 12, 86) + L(84, 24, 84, 86) + L(12, 44, 84, 44) + L(12, 66, 84, 66) + ground(86, 8, 88) +
    R(15, 30, 32, 14, 'ws', 1) + T(31, 40, 'Class ?', 'sm') + R(49, 30, 32, 14, 'ws', 1) + T(65, 40, 'Class ?', 'sm') +
    R(15, 52, 32, 14, 'bs', 1) + T(31, 62, 'Group ?', 'sm') + R(49, 52, 32, 14, 'bs', 1) + T(65, 62, 'Group ?', 'sm') +
    T(116, 14, 'NFPA 30B', 'sm tm') + lock(140, 14) + R(108, 36, 16, 40, 'as', 3) + R(113, 30, 6, 6, 'f', 1) + G('blink', T(116, 86, 'Level ?', 'sm tb')) +
    T(80, 102, 'limits hinge on paid definitions', 'tb')];

  S['CA-719'] = ['A firefighter walks the aisles of a storage area that must have "adequate" access, with no width given for most aisles.',
    T(80, 13, '"adequate" firefighting access', 'tm sm') + [12, 48, 84, 120].map(x => R(x, 22, 20, 58, 'ns', 0) + L(x + 4, 41, x + 16, 41, 'ml') + L(x + 4, 61, x + 16, 61, 'ml')).join('') +
    G('move', C(40, 30, 4, 'af'), { y: 40, t: 4 }) +
    G('blink', L(69, 50, 83, 50, 'b') + L(69, 46, 69, 54, 'b') + L(83, 46, 83, 54, 'b') + T(76, 44, '?', 'tb')) +
    T(80, 92, 'widths only for main aisles over 100 m²', 'tm sm') + T(80, 105, 'what is "adequate"?', 'tb')];

  S['CA-720'] = ['A tire storage floor split into 500 m² parts with one extinguisher each, and a leftover part that may or may not need one.',
    T(80, 14, 'one extinguisher in every 500 m²', 'tm sm') + R(12, 24, 136, 42, 'f', 0) + L(62, 24, 62, 66, 'm dash') + L(112, 24, 112, 66, 'm dash') +
    [37, 87].map(x => R(x - 3, 34, 6, 13, 'bf', 2) + L(x, 34, x + 4, 30, 'b')).join('') +
    T(37, 60, '500 m²', 'sm tm') + T(87, 60, '500 m²', 'sm tm') + T(130, 60, 'the rest', 'sm tm') + G('blink', T(130, 46, '?', 'tb big')) +
    T(80, 82, 'tire storage, or the whole building?', 'tb sm') + T(80, 100, 'does the rest need one?', 'tb')];

  S['CA-721'] = ['A two-by-two grid: the exempt amount counted per class or for all classes, per fire compartment or per building, gives four thresholds.',
    T(80, 12, 'exempt amount (Column C): counted how?', 'tm sm') + T(77, 26, 'per compartment', 'sm tm') + T(127, 26, 'per building', 'sm tm') +
    T(48, 45, 'each class', 'sm tm', 'end') + T(48, 67, 'all classes', 'sm tm', 'end') +
    [[52, 30, 2], [102, 30, 4], [52, 52, 1], [102, 52, 2]].map(([x, y, n], i) => R(x, y, 50, 22, 'f', 0) +
      G('pulse', Array.from({ length: n }, (_, k) => R(x + 25 - n * 5 + k * 10 + 1, y + 6, 8, 11, 'ws', 1)).join(''), { d: i * .3 })).join('') +
    T(80, 92, 'goods per class, or all together?', 'tm sm') + T(80, 105, 'four readings, four thresholds', 'tb')];

  S['CA-722'] = ['The radioactive materials row of the table sends the reader to the Article on reactive materials.',
    xref('radioactive row', 'Article 3.1.2.6.', 'it covers reactive materials', 'it should point to 3.1.1.2.')];

  S['CA-723'] = ['A table column of old WHMIS 1988 letter classes beside a current hazard pictogram, with no way to go from one to the other.',
    R(8, 20, 66, 56, 'ws', 3) + T(41, 31, 'Column B', 'sm') + L(14, 35, 68, 35, 'm') + T(41, 46, 'B1 to B6, C', 'sm') + T(41, 56, 'D1A to D3, E, F', 'sm') + T(41, 68, 'WHMIS 1988', 'sm tm') +
    G('blink', arrow(78, 48, 96, 48, 'b') + T(87, 42, '?', 'tb')) + P('M122 26l22 22l-22 22l-22-22z', 'bs') + flame(122, 50) + T(122, 82, 'SOR/2015-17', 'sm tm') +
    T(80, 94, 'the current system has no letter classes', 'tm sm') + T(80, 106, 'which Column B class?', 'tb')];

  S['CA-724'] = ['Two outdoor piles with a berm between: the clearance can shrink and the pile can grow, with no limit on either.',
    ground(80, 6, 154) + P('M10 80l22-28l22 28z', 'ws') + P('M58 80c6-56 26-56 32 0z', 'ns') + G('growy', P('M100 80l26-40l26 40z', 'ws'), { t: 4 }) +
    T(32, 74, 'pile h', 'sm') + T(74, 30, '1.5 h berm', 'sm') + T(126, 30, 'size: no limit', 'tb sm') +
    L(54, 88, 100, 88, 'b') + L(54, 84, 54, 92, 'b') + L(100, 84, 100, 92, 'b') + G('blink', T(77, 98, 'clearance ?', 'tb sm')) + T(80, 108, 'no lower or upper limit', 'tb')];

  S['CA-725'] = ['A clause says "controlled products", a 1988 term, while citing the 2015 regulations that say "hazardous products".',
    R(14, 14, 132, 22, 'ws', 3) + T(80, 28, 'clause: "controlled products"', 'sm') + T(38, 48, 'a 1988 term', 'tm sm') +
    arrow(80, 40, 80, 60, 'm') + T(86, 52, 'cites', 'tm sm', 'start') +
    R(14, 62, 132, 22, 'gs', 3) + T(80, 76, 'SOR/2015-17: "hazardous products"', 'sm') + T(80, 102, 'the cited rules use another term', 'tb')];

  S['CA-726'] = ['An intermodal container whose segregation rules sit in the 2012 IMDG Code, a paid and superseded document.',
    R(12, 40, 70, 36, 'ws', 1) + [22, 32, 42, 52, 62, 72].map(x => L(x, 43, x, 73, 'w')).join('') + P('M47 48l10 10l-10 10l-10-10z', 'bs') +
    T(47, 88, 'intermodal container', 'sm tm') + arrow(86, 58, 102, 58, 'm') + T(127, 22, 'IMO 2012', 'sm tm') + doc(104, 28, 'IMDG', 44, 44) +
    G('pulse', lock(142, 70)) + T(124, 88, 'superseded', 'tb sm') + T(80, 104, 'no rule of its own', 'tb')];

  S['CA-727'] = ['A concentration bar: Sentences (2) to (6) cover 20% and up, and the weaker mixtures below 20% are left out.',
    T(80, 28, 'methanol or ethanol in water', 'tm sm') + R(14, 36, 132, 18, 'ns', 2) + R(40, 36, 106, 18, 'gs', 0) +
    G('pulse', R(14, 36, 26, 18, 'bs', 0)) + T(27, 49, '?', 'tb') + T(93, 48, 'Sentences (2) to (6)', 'sm') +
    T(14, 64, '0%', 'sm tm') + T(40, 64, '20%', 'sm tm') + T(144, 64, '100%', 'sm tm') +
    T(80, 82, 'only a Note says weaker is not flammable', 'tm sm') + T(80, 100, 'below 20%: in Part 4 or not?', 'tb')];

  S['CA-728'] = ['A closed flash point cup with a thermometer and test flame, beside the four ASTM test standards, each locked.',
    R(34, 20, 4, 40, 'f', 2) + C(36, 60, 3, 'bf') + R(20, 52, 34, 26, 'f', 2) + R(22, 64, 30, 12, 'as', 0) + L(18, 52, 56, 52, 's') +
    G('blink', flame(48, 46)) + ground(84, 10, 64) + T(37, 94, 'flash point', 'sm tm') +
    ['ASTM D56', 'ASTM D93', 'ASTM D3828', 'ASTM D3278'].map((t, i) => tag(106, 22 + i * 17, t, 'mf') + G('pulse', lock(144, 21 + i * 17), { d: i * .3 })).join('') +
    T(80, 104, 'the test method must be bought', 'tb')];

  S['CA-729'] = ['Fire protection is required for "special hazards", a term the code does not define, with no equipment named.',
    undef('"special hazards"', 'hazard?', 'equipment?', 'left to case-by-case judgment')];

  S['CA-730'] = ['A drum marked with the old WHMIS class B3, with no direct match among today\'s hazard classes.',
    T(36, 24, 'Class IIIA or', 'sm tm') + R(18, 30, 36, 50, 'ws', 4) + L(18, 42, 54, 42, 'w') + L(18, 68, 54, 68, 'w') + T(36, 60, 'B3', 'big tw2') +
    G('blink', arrow(60, 56, 92, 56, 'b') + T(76, 50, '?', 'tb')) + P('M120 34l22 22l-22 22l-22-22z', 'bs') + flame(120, 58) + T(120, 90, "today's classes", 'sm tm') +
    T(36, 90, 'old WHMIS class', 'sm tm') + T(80, 105, 'readers must map it themselves', 'tb')];

  S['CA-731'] = ['The warning label rule exempts containers under an Article that lists container standards and no exemption.',
    xref('warning label rule', 'Article 4.2.3.1.', 'it lists container standards only', 'is every listed container exempt?')];

  S['CA-732'] = ['A home with three fire compartments, two rated 1 h and one not: mixed liquids may be totalled per compartment or for the building.',
    P('M12 18v-4h136v4', 'm') + T(80, 10, 'per building?', 'tb sm') + R(12, 22, 136, 56, 'f', 0) + R(56, 22, 4, 56, 'ws', 0) + R(102, 22, 4, 56, 'ws', 0) +
    T(34, 34, '1 h', 'sm ta') + T(81, 34, '1 h', 'sm ta') + T(126, 34, 'no rating', 'sm tb') +
    [22, 36, 68, 82, 114, 128].map((x, i) => G('pulse', R(x, 56, 9, 14, 'as', 1) + L(x + 2, 53, x + 7, 53, 'a'), { d: i * .2 })).join('') +
    P('M14 82v4h40v-4', 'a') + T(34, 94, 'per compartment?', 'ta sm') + G('blink', T(126, 94, 'which limit?', 'tb sm')) +
    T(80, 107, 'mixed classes: where to total?', 'tb')];

  S['CA-733'] = ['Within 250 L, "60 L of Class II, or 10 L of Class I" can mean both caps together or a choice of one.',
    both('250 L allowance: its class sub-limits', '60 + 10 L', 'both caps apply', '60 or 10 L', 'pick one cap', 'and Class IIIA has no cap', '"60 L Class II, or 10 L Class I"')];

  S['CA-734'] = ['Liquids storage can take a protected route to higher limits or an unprotected one; it is unclear if choosing protection triggers the Article.',
    T(80, 13, 'Tables 4.2.7.5.-A and -B: an option', 'tm sm') + R(10, 44, 24, 26, 'ws', 3) + L(10, 52, 34, 52, 'w') + L(10, 62, 34, 62, 'w') +
    P('M36 57c14 0 14-22 30-22', 'm') + P('M36 57c14 0 14 22 30 22', 'm') +
    tag(98, 35, 'protected', 'af') + T(130, 38, 'higher', 'ta sm', 'start') + tag(98, 79, 'unprotected', 'mf') + T(132, 82, 'lower', 'tm sm', 'start') +
    G('blink', T(98, 59, 'is 4.2.7.6. now required?', 'tb sm')) + T(80, 103, '"where protection is required"', 'tb')];

  S['CA-735'] = ['Two Sentences send stores to "storage rooms" in Subsection 4.2.7., which covers industrial storage areas, not rooms.',
    xref('"storage rooms"', 'Subsection 4.2.7.', 'it covers storage areas, not rooms', 'which rules apply in a store?')];

  S['CA-736'] = ['The general storage area limits list Class IB, IC, II and IIIA liquids and say nothing about Class IA.',
    gapTable('general storage areas: limits by class', [['Class IB, IC  (formula calls it "qI")', true], ['Class II, IIIA', true], ['Class IA', false]], 'barred, or capped by 4.2.8.2.?')];

  S['CA-737'] = ['An atmospheric tank must be built to one of 14 listed standards, each sold separately, and none of their content is in the Code.',
    T(80, 13, 'atmospheric tank: built to one of 14', 'tm sm') + R(14, 36, 34, 48, 'f', 3) + P('M14 41a17 5 0 0 0 34 0', 'm') + T(31, 64, 'tank', 'sm') + ground(84, 8, 56) +
    arrow(51, 54, 62, 54, 'm') + Array.from({ length: 14 }, (_, i) => { const x = 66 + (i % 7) * 12.5, y = 24 + Math.floor(i / 7) * 24;
      return doc(x, y, '', 11, 17) + G('blink', T(x + 5.5, y + 15, '&#36;', 'tb sm'), { d: i * .15 }); }).join('') +
    T(109, 74, 'API · ULC · UL', 'tm sm') + T(80, 94, 'later Articles point back to them', 'tm sm') + T(80, 106, 'none of it is in the Code', 'tb')];

  S['CA-738'] = ['A rule exempts tanks "conforming to Sentence 4.3.7.4.(2)", but that Sentence only waives the 1.5 m wall clearance and describes no kind of tank.',
    T(80, 12, 'tank "conforming to 4.3.7.4.(2)"', 'tm sm') + ground(86) + R(12, 22, 8, 64, 'ns', 0) + tag(41, 30, 'waived', 'mf') +
    L(20, 48, 62, 48, 'm') + L(20, 44, 20, 52, 'm') + L(62, 44, 62, 52, 'm') + T(41, 44, '1.5 m', 'sm') +
    R(62, 54, 64, 32, 'f', 14) + R(66, 58, 56, 24, 'm', 10) + T(94, 73, '≤ 80 000 L', 'sm') + G('blink', tag(122, 34, 'a tank type?', 'bf')) +
    T(80, 101, 'written as a waiver, not a tank', 'tb')];

  S['CA-739'] = ['An anti-siphon device is needed only "if the tank holds flammable or combustible liquids", which every tank in the Section does.',
    T(80, 13, 'anti-siphon device needed "if the tank', 'tm sm') + T(80, 21, 'holds flammable or combustible liquids"', 'tm sm') +
    [['Class I', 16], ['Class II', 64], ['Class III', 112]].map(([t, x], i) => R(x, 32, 32, 30, 'f', 3) + T(x + 16, 50, t, 'sm') + G('pop', check(x + 16, 73, 5), { d: i * .4 })).join('') +
    T(80, 90, 'every tank in Section 4.3. qualifies', 'tm sm') + T(80, 103, 'always true, or Class I only?', 'tb')];

  S['CA-740'] = ['The fuel tank table has rows for tanks over 2 500 L and over 20 000 L, and nothing for tanks of 2 500 L or less.',
    T(80, 13, 'Table 4.3.13.4.-B: fuel tank rows', 'tm sm') + R(50, 26, 54, 12, 'as', 0) + P('M104 32h44', 'a dash') + T(77, 35, '> 2 500', 'sm') +
    R(104, 44, 44, 12, 'as', 0) + T(126, 53, '> 20 000', 'sm') + G('pulse', R(14, 44, 36, 12, 'bs', 0)) + T(32, 53, '?', 'tb') +
    L(14, 66, 148, 66, 's') + [14, 50, 104].map(x => L(x, 62, x, 70, 's')).join('') + T(14, 78, '0', 'sm') + T(50, 78, '2 500', 'sm') + T(104, 78, '20 000 L', 'sm') +
    T(80, 90, 'and the two rows overlap as headed', 'tm sm') + T(80, 103, 'no limit for 2 500 L or less?', 'tb')];

  S['CA-741'] = ['A fuel tank may have "300 deg." secondary containment: a ring around most of the tank with a 60 degree opening nobody places.',
    T(80, 12, '"300 deg. secondarily contained"', 'tm sm') + C(56, 56, 20, 'f') + T(56, 59, 'tank', 'sm') +
    G('spin', '<circle cx="56" cy="56" r="28" fill="none"/>' + P('M70 31.8A28 28 0 1 1 42 31.8', 'a') + P('M70 31.8l3-4M42 31.8l-3-4', 'b'), { t: 12 }) +
    T(122, 42, '300°', 'ta big') + T(122, 53, 'contained', 'sm') + T(122, 70, '60° open:', 'tb sm') + T(122, 79, 'top? side? bottom?', 'tb sm') +
    T(80, 101, 'no definition, no standard', 'tb')];

  S['CA-742'] = ['Aboveground tanks out of service have a clear 180-day rule; underground tanks only have to follow "good engineering practice".',
    cal(22, 8, '180 d', 'gf') + R(14, 38, 44, 18, 'f', 9) + L(20, 56, 20, 58, 's') + L(52, 56, 52, 58, 's') + T(36, 70, 'aboveground', 'tm sm') +
    G('blink', cal(104, 8, '?', 'bf')) + ground(58) + [64, 72, 80, 88].map(y => L(90, y, 146, y, 'ml')).join('') + R(96, 64, 44, 18, 'f', 9) + T(118, 92, 'underground', 'tm sm') +
    T(80, 105, 'no time limit, no emptying, no records', 'tb sm')];

  S['CA-743'] = ['A monitoring well beside a buried tank must meet "the requirements of" monitoring systems, but no requirement or standard is named.',
    T(80, 14, 'soil-vapour and groundwater monitoring', 'tm sm') + ground(40) + R(18, 48, 62, 20, 'f', 10) + T(49, 61, 'tank', 'sm') +
    R(100, 28, 8, 64, 'ns', 0) + R(97, 24, 14, 6, 'f', 1) + G('blink', P('M82 56c6-3 10 3 16 0', 'b dash')) + G('pulse', C(104, 84, 2.6, 'af')) +
    P('M8 78h88M112 78h40', 'a dash') + T(114, 74, 'groundwater', 'ta sm', 'start') + G('blink', T(132, 58, 'criteria?', 'tb')) +
    T(80, 104, 'which requirements? not named', 'tb')];

  S['CA-744'] = ['Inventory reconciliation needs a record "of specified length", but the Code never says how many days make a monthly or annual test.',
    T(80, 14, 'statistical inventory reconciliation', 'tm sm') +
    [['monthly test', 32], ['annual test', 62]].map(([t, y], r) => T(12, y - 4, t, 'sm', 'start') + G('growx', Array.from({ length: 8 }, (_, i) => R(12 + i * 12, y, 10, 12, 'f', 1)).join(''), { d: r * .5 }) +
      T(110, y + 9, '…', 'tm') + G('blink', T(138, y + 9, '? days', 'tb'), { d: r * .6 })).join('') +
    T(80, 90, '"an inventory record of specified length"', 'tm sm') + T(80, 103, 'the length is never given', 'tb')];

  S['CA-745'] = ['A leak detector on a fuel pipe must meet ULC/ORD-C107.12, a purchased document, so its performance is not stated in the Code.',
    T(125, 10, 'ULC/ORD-C107.12', 'sm') + doc(112, 14, '', 26, 32, 'ws') + G('pulse', lock(125, 36)) + arrow(90, 52, 108, 36, 'm dash') +
    L(10, 62, 150, 62, 's') + L(10, 72, 150, 72, 's') + R(62, 44, 26, 18, 'f', 2) + C(75, 53, 4, 'as') + T(58, 56, 'detector', 'sm', 'end') +
    G('pulse', P('M120 75c3 4 4 6 4 7a4 4 0 0 1-8 0c0-1 1-3 4-7z', 'bf')) + T(14, 82, 'pipe', 'tm sm', 'start') +
    T(80, 94, 'performance set by a purchased document', 'tm sm') + T(80, 106, 'requirements not in the Code', 'tb')];

  S['CA-746'] = ['A stabilization period "of up to 30 min is required" reads as a minimum, a maximum or any wait up to 30 minutes.',
    T(80, 13, 'after pressurizing: stabilization', 'tm sm') + T(80, 22, '"of up to 30 min is required"', 'tm sm') +
    L(20, 40, 146, 40, 'm') + L(20, 37, 20, 43, 'm') + L(110, 37, 110, 43, 'm') + T(20, 34, '0', 'sm') + T(110, 34, '30 min', 'sm') +
    G('blink', R(110, 48, 30, 10, 'as', 0) + P('M140 53h6M142 50l4 3l-4 3', 'a') + T(104, 56, 'a minimum?', 'sm', 'end')) +
    G('blink', R(20, 62, 90, 10, 'ws', 0) + T(65, 70, 'a maximum?', 'sm') + L(110, 58, 110, 76, 'b'), { d: .8 }) +
    G('blink', R(20, 76, 90, 10, 'm dash', 0) + T(65, 84, 'any wait up to 30?', 'sm'), { d: 1.6 }) + T(80, 102, '"up to" and "required" clash', 'tb')];

  S['CA-747'] = ['Three triggers for an inventory investigation are joined by "and", so read literally all three must happen at once.',
    T(80, 12, 'investigate the inventory when…', 'tm sm') + tag(80, 24, 'monthly loss 0.5 % or 1.0 %', 'af') + G('blink', T(80, 39, 'and', 'tb')) +
    tag(80, 51, '3 losses over 200 L/day', 'af') + G('blink', T(80, 66, 'and', 'tb'), { d: .4 }) + tag(80, 78, 'water over 50 mm', 'af') +
    T(80, 100, 'all three at once, or any one?', 'tb')];

  S['CA-748'] = ['A pipe bridge over a road needs "ample overhead clearance", and no height is given for the truck passing under it.',
    T(80, 15, '"ample overhead clearance"', 'tm sm') + R(14, 22, 132, 8, 'ns', 4) + R(18, 30, 4, 62, 'f', 0) + R(138, 30, 4, 62, 'f', 0) + ground(92) +
    G('move', R(46, 60, 36, 24, 'f', 2) + R(82, 68, 14, 16, 'f', 2) + C(56, 88, 4, 'kf') + C(88, 88, 4, 'kf'), { x: -16, t: 4 }) +
    G('blink', L(116, 31, 116, 91, 'b dash')) + T(122, 66, '?', 'tb big', 'start') + T(80, 106, 'no height is set', 'tb')];

  S['CA-749'] = ['Safety shut-off valves need "frequent" inspections and tests, with no interval, unlike the fixed intervals of Section 4.4.',
    L(10, 50, 38, 50, 's') + L(58, 50, 84, 50, 's') + P('M38 42v16l20-16v16z', 'f') + L(48, 50, 48, 34, 's') + R(40, 30, 16, 4, 'f', 2) + T(47, 72, 'shut-off valve', 'sm') +
    G('blink', cal(102, 26, '?', 'bf')) + T(116, 66, '"frequent"', 'tb sm') +
    T(80, 86, 'Section 4.4. gives fixed intervals', 'tm sm') + T(80, 101, 'no interval for these tests', 'tb')];

  S['CA-750'] = ['Each part of a gas or propane dispenser, from the dispenser to the sump, hose, nozzle and valves, is set by a CSA or ULC standard you must buy.',
    T(80, 13, 'natural gas and propane: CSA B108, B149', 'tm sm') + R(22, 30, 30, 58, 'f', 3) + R(28, 36, 18, 10, 'as', 1) + P('M52 52c14 0 18 10 18 20', 's') + R(66, 72, 8, 10, 'f', 1) +
    R(18, 88, 38, 6, 'ns', 0) + ground(88, 8, 84) +
    ['dispenser', 'sump', 'hose, nozzle', 'valves'].map((t, i) => G('pulse', coin(100, 28 + i * 16), { d: i * .3 }) + T(110, 31 + i * 16, t, 'sm', 'start')).join('') +
    T(80, 104, 'every part set by paid standards', 'tb')];

  S['CA-751'] = ['Class I dispensers must be outside buildings, yet another Sentence sets rules for Class I dispensers inside one, without saying when.',
    T(80, 14, 'fixed Class I dispensers', 'tm sm') + ground(88) + R(70, 28, 78, 60, 'f', 0) + R(22, 52, 16, 36, 'f', 2) + R(25, 56, 10, 7, 'as', 1) + check(30, 40, 5) +
    R(104, 52, 16, 36, 'f', 2) + R(107, 56, 10, 7, 'as', 1) + G('blink', T(112, 46, '?', 'tb big')) +
    T(30, 97, '(1) outside', 'tm sm') + T(112, 97, '(3) inside?', 'tb sm') + T(80, 107, 'when is indoors allowed?', 'tb')];

  S['CA-752'] = ['Hoses, flexible connections, cargo hose and distillery tank vents must follow "good engineering practice", with no standard to check against.',
    undef('"good engineering practice"', 'pass?', 'fail?', 'hoses and vents: no test named')];

  S['CA-753'] = ['Rail clearances are sent to Transport Canada General Order O-32, an old order that has since been replaced.',
    T(80, 12, 'rail clearance sent to an old order', 'tm sm') + G('blink', tag(92, 26, 'O-32  (C.R.C., c. 1148)', 'ws', 'tw2')) +
    ground(90) + L(8, 86, 100, 86, 's') + R(14, 52, 60, 28, 'f', 2) + C(26, 82, 4, 'kf') + C(62, 82, 4, 'kf') + T(44, 69, 'rail car', 'sm') +
    R(110, 40, 40, 50, 'f', 0) + L(74, 46, 110, 46, 'm') + L(74, 42, 74, 50, 'm') + L(110, 42, 110, 50, 'm') + T(92, 56, '? m', 'tb sm') +
    T(80, 104, 'in force, or replaced?', 'tb')];

  S['CA-754'] = ['A bulk plant needs 2 extinguishers "at hazardous locations", which could mean 2 for the whole plant or 2 at each location.',
    T(80, 13, 'bulk plant: 2 "at hazardous locations"', 'tm sm') + P('M10 20h140v60h-140z', 'm dash') +
    [['pumps', 18], ['loading', 64], ['tanks', 110]].map(([t, x]) => R(x, 26, 32, 20, 'ws', 2) + T(x + 16, 39, t, 'sm')).join('') +
    [70, 84].map(x => R(x, 56, 6, 13, 'bf', 2) + L(x + 3, 56, x + 3, 53, 'b')).join('') + G('blink', T(34, 66, '2?', 'tb') + T(126, 66, '2?', 'tb')) +
    T(80, 93, '2 for the plant, or 2 at each?', 'tb') + T(80, 105, 'and how many 40-B:C near pumps?', 'tm sm')];

  S['CA-755'] = ['Separation distances are given for outdoor process equipment with emergency relief venting, and none for equipment without it.',
    gapTable('outdoor process equipment: separation', [['with emergency relief venting', true], ['without such venting', false]], 'no distance for the rest')];

  S['CA-756'] = ['A plant needs hydrants and fire water only "where the process warrants protection", with no criteria for when it does.',
    T(80, 14, '"where the process warrants protection"', 'tm sm') + R(14, 42, 56, 46, 'f', 0) + R(52, 22, 8, 20, 'f', 0) + L(14, 64, 70, 64, 'm') + T(42, 56, 'plant', 'sm') + ground(88) +
    R(118, 62, 12, 26, 'f', 3) + C(124, 60, 6, 'f') + R(112, 70, 24, 6, 'f', 2) + G('blink', T(124, 48, '?', 'tb big')) + T(96, 82, 'hydrant', 'tm sm') +
    T(80, 102, 'any fire water at all? not said', 'tb')];

  S['CA-757'] = ['Fuelling vehicles from a tank vehicle over 3 000 L has conditions; for a smaller tank vehicle the Code is silent.',
    T(80, 12, 'fuelling vehicles, Class II or IIIA', 'tm sm') + ground(76) +
    check(40, 26, 5) + T(40, 40, 'over 3 000 L', 'sm') + R(10, 46, 52, 22, 'f', 11) + R(62, 52, 16, 16, 'f', 2) + C(22, 72, 4, 'kf') + C(70, 72, 4, 'kf') +
    G('blink', T(118, 30, '?', 'tb big')) + T(118, 44, '3 000 L or less', 'sm') + R(96, 52, 32, 16, 'f', 8) + R(128, 56, 12, 12, 'f', 2) + C(104, 72, 4, 'kf') + C(134, 72, 4, 'kf') +
    T(42, 88, 'conditions set', 'tg sm') + T(118, 88, 'free? barred?', 'tb sm') + T(80, 103, 'smaller vehicles: not addressed', 'tb')];

  S['CA-758'] = ['After hot work the final inspection comes 4 h later, or right after a 60 min fire watch if "more comprehensive", which is never defined.',
    T(80, 13, 'final inspection after hot work', 'tm sm') +
    R(12, 24, 20, 12, 'bs', 0) + T(22, 32.5, 'work', 'sm') + R(32, 24, 70, 12, 'ns', 0) + T(67, 32.5, 'wait 4 h', 'sm') + T(126, 32.5, 'inspect', 'sm') + check(146, 30, 5) +
    R(12, 50, 20, 12, 'bs', 0) + T(22, 58.5, 'work', 'sm') + R(32, 50, 30, 12, 'ws', 0) + T(47, 58.5, '60 min', 'sm') +
    G('blink', R(62, 48, 86, 16, 'bs', 2) + T(105, 58.5, '"more comprehensive"', 'tb sm')) +
    T(80, 82, 'what it adds is only in a Note', 'tm sm') + T(80, 100, '"more comprehensive" how?', 'tb')];

  S['CA-759'] = ['A fire watch rule cites Clauses (b) and (c), but Clause (c) describes the final inspection, not the fire watch.',
    xref('fire watch rule', 'Clause (c)', 'it describes the final inspection', 'an extra watcher there too?')];

  S['CA-760'] = ['Power to a building under fumigation must be shut off, while its sprinklers and fire alarm are assumed to stay on.',
    T(80, 14, 'building under fumigation', 'tm sm') + ground(88) + R(40, 24, 80, 64, 'f', 0) + L(46, 34, 114, 34, 'm') + [56, 72, 88, 104].map(x => P(`M${x} 34v4l-3 3h6l-3-3`, 's')).join('') +
    T(80, 52, 'sprinklers', 'sm') + C(98, 66, 7, 'ws') + T(98, 69, '!', 'tw2') + T(98, 82, 'alarm', 'sm') + G('blink', T(64, 74, '?', 'tb big')) +
    R(12, 46, 18, 24, 'f', 2) + G('shake', L(21, 60, 27, 52, 'b')) + L(30, 58, 40, 58, 's') + T(21, 80, 'power off', 'tb sm') +
    R(132, 34, 6, 36, 's', 3) + C(135, 74, 5, 'bf') + T(135, 28, '? °C', 'tb sm') + T(80, 102, 'power off, alarms still on?', 'tb')];

  S['CA-761'] = ['Warning signs are required at premises being fumigated; the same Article covers fogging but asks for no sign there.',
    T(80, 14, 'warning signs: Sentence (2)', 'tm sm') + ground(80) + house(8, 80, 40) + house(84, 80, 40) +
    L(62, 64, 62, 80, 's') + R(51, 46, 22, 18, 'ws', 2) + T(62, 59, '!', 'tw2 big') + check(62, 34, 5) +
    G('blink', L(138, 64, 138, 80, 'b dash') + R(127, 46, 22, 18, 'b dash', 2) + T(138, 59, '?', 'tb big')) +
    [96, 104, 112].map((x, i) => G('pulse', C(x, 30, 3, 'mf'), { d: i * .3 })).join('') +
    T(28, 92, 'fumigation', 'tm sm') + T(104, 92, 'fogging', 'tm sm') + T(80, 105, 'signs for fogging too?', 'tb')];

  S['CA-762'] = ['One Sentence requires a laboratory fire safety plan under Section 2.8., and the next requires the same with an exception that relaxes nothing.',
    R(12, 16, 136, 22, 'f', 3) + T(18, 30, '(1)  fire safety plan: Section 2.8.', 'sm', 'start') + G('blink', T(80, 53, '=', 'big tb')) +
    R(12, 58, 136, 22, 'ws', 3) + T(18, 72, '(2)  labs: 2.8., except (3) to (6)', 'sm', 'start') +
    T(80, 92, '(3) to (6) add rules, relax none', 'tm sm') + T(80, 104, 'two Sentences overlap', 'tb')];

  S['CA-763'] = ['A burning construction site next to a neighbouring building, with the gap unmeasured: "measures" are required but none is defined.',
    ground(88) + P('M14 88V30h50v58', 's') + [44, 58, 72].map(y => L(14, y, 64, y, 'ml')).join('') + L(39, 30, 39, 88, 'ml') + T(39, 25, 'site', 'tm sm') + flame(30, 84) +
    R(104, 34, 44, 54, 'f', 0) + [[112, 44], [130, 44], [112, 62], [130, 62]].map(([x, y]) => R(x, y, 10, 10, 'as', 0)).join('') +
    [0, 1, 2].map(i => G('pulse', P(`M${70 + i * 9} ${50}a12 12 0 0 1 0 24`, 'b'), { d: i * .3 })).join('') +
    L(64, 20, 104, 20, 'm') + L(64, 16, 64, 24, 'm') + L(104, 16, 104, 24, 'm') + T(84, 16, '? m', 'tb sm') + T(80, 104, '"measures": none measurable', 'tb')];

  S['CA-764'] = ['A bitumen kettle needs an "adequate" No. 14 gauge steel cover and no "excessive" residue; the words are undefined and the gauge is not metric.',
    ground(88) + R(12, 42, 52, 6, 'ws', 1) + R(14, 50, 48, 30, 'f', 3) + G('pulse', R(18, 70, 40, 7, 'bs', 0)) + C(24, 84, 4, 'f') + C(52, 84, 4, 'f') +
    T(74, 30, '"adequate" cover', 'tb sm', 'start') + T(74, 40, 'of No. 14 gauge steel', 'tm sm', 'start') + G('blink', T(74, 55, 'gauge: which system?', 'tb sm', 'start')) +
    T(74, 75, '"excessive" residue', 'tb sm', 'start') + P('M70 73h-8', 'b') + P('M70 28L64 42', 'b') + T(80, 104, 'undefined words, non-metric size', 'tb')];

  S['CA-765'] = ['A contractor shuts a sprinkler valve because keeping it on is "not practical", and the Code gives no test of what is practical.',
    L(14, 26, 146, 26, 's') + [44, 76, 108, 140].map(x => P(`M${x} 26v4l-3 3h6l-3-3`, 's')).join('') + L(20, 26, 20, 80, 's') + ground(80) +
    P('M12 52h16l-16 16h16z', 'bs') + T(32, 64, 'off', 'tb sm', 'start') + person(58, 62) + tag(108, 54, '"not practical"', 'mf') +
    T(80, 93, 'no 6.1.1.4. measures needed?', 'tm sm') + T(80, 105, 'who judges "reasonably practical"?', 'tb sm')];

  S['CA-766'] = ['The hourly watch in a partly occupied building is dropped if there is a "fire alarm system or similar equipment", even if it misses the work floor.',
    bldg(30, 18, 100, 66, 3) + R(30, 40, 100, 22, 'ws', 0) + T(60, 32, 'occupied', 'sm') + T(80, 54, 'construction', 'sm') + T(80, 77, 'occupied', 'sm') +
    C(112, 28, 5, 'as') + T(112, 30.5, '!', 'ta sm') + G('blink', P('M112 34v14', 'b dash') + T(122, 55, '?', 'tb')) +
    C(144, 34, 8, 's') + P('M144 29v5h4', 's') + cross(144, 52, 5) + T(144, 67, 'hourly', 'sm') + T(144, 75, 'watch', 'sm') +
    ground(84, 8, 152) + T(80, 100, '"or similar": what counts?', 'tb')];

  S['CA-767'] = ["High-building tests in the 2020 Code are defined by pointing to Commentary C of the 1995 NBC User's Guide, about 25 years older.",
    T(31, 18, 'Code', 'tm sm') + doc(14, 24, '2020', 34, 44) + T(128, 18, "User's Guide", 'tm sm') + doc(110, 24, '1995', 36, 48, 'ws') +
    G('move', P('M52 46H102M97 42l5 4l-5 4', 'b'), { x: 3 }) + T(78, 40, 'tests', 'tm sm') +
    T(80, 88, 'Commentary C, Part 3, 25 years older', 'tm sm') + T(80, 102, 'tests defined by an old guide', 'tb')];

  S['CA-768'] = ["The mandatory smoke control tests apply \"unless otherwise specified in the fire safety plan\", so the owner's own plan could waive them.",
    T(39, 16, "owner's plan", 'tm sm') + R(14, 22, 50, 62, 'f', 2) + [30, 36].map(y => L(20, y, 58, y, 'ml')).join('') +
    T(39, 50, '"unless', 'tb sm') + T(39, 59, 'otherwise', 'tb sm') + T(39, 68, 'specified"', 'tb sm') + arrow(66, 52, 86, 52, 'b') +
    T(117, 16, 'mandatory tests', 'tm sm') + R(88, 22, 58, 62, 'ws', 2) + [38, 54, 70].map((y, i) => L(94, y, 124, y, 'ml') + G('pop', cross(136, y, 4.5), { d: i * .4 })).join('') +
    T(80, 102, 'who approves the change?', 'tb')];

  S['CA-769'] = ['Each smoke control test points to Measures A to N of a 1995 guide published outside the Code, so what each part must do is not in the Code.',
    'ABCDEFGHIJKLMN'.split('').map((c, i) => { const x = 12 + (i % 7) * 20, y = 12 + Math.floor(i / 7) * 16;
      return G('pulse', R(x, y, 16, 12, 'as', 2), { d: i * .12 }) + T(x + 8, y + 9, c, 'sm'); }).join('') +
    arrow(80, 44, 80, 52, 'm') + doc(62, 54, '1995', 36, 30, 'ws') + T(80, 96, 'what each vent, damper, fan must do', 'tm sm') + T(80, 107, 'only in the 1995 guide', 'tb')];

  S['CA-770'] = ['Some smoke control checks repeat the Article 7.2.1.1. interval and others give none, so it is unclear whether the 3-month default covers them.',
    gapTable('smoke control checks: how often?', [['some items: "at 7.2.1.1. intervals"', true], ['other items in the same Articles', false], ['7.3.2.1., 7.3.4.1., 7.3.8.1.', false], ['7.3.14.1., 7.3.15.1.', false]], 'all every 3 months, or not?')];


  // shown for a bug or fix that has no drawing of its own yet (tools/check_art.js lists them)
  S.fallback = ['Drawing to come for this item.',
    doc(56, 22, '', 48, 60) + bugi(80, 58, 1.3) + T(80, 100, 'drawing to come', 'tm')];

  S['H-start'] = ['A small apartment building, ready to be designed.',
    bldg(50, 30, 60, 62, 3) + [0, 1, 2].map(r => [0, 1, 2].map(c => R(57 + c * 17, 36 + r * 20.7, 11, 9, 'as', 0)).join('')).join('') + ground(92) + G('bob', P('M80 6v14M74 14l6 6l6-6', 'a'), { t: 1.8 })];
  S['H-bad'] = ['A permit that arrives late, after questions nobody could answer in advance.',
    doc(44, 14, '', 50, 66) + T(67, 30, 'PERMIT', 'tm') + G('blink', T(67, 62, '?', 'huge tb')) + C(116, 68, 17, 'f') + G('spin', L(116, 68, 116, 56, 'b'), { t: 4 }) + L(116, 68, 124, 72, 's') + T(80, 100, 'months later', 'tb')];
  S['H-good'] = ['A permit issued on the first pass.',
    doc(52, 12, '', 56, 72, 'gs') + T(78, 28, 'PERMIT', 'tg') + G('pop', check(78, 56, 15), { t: 4 }) + T(80, 100, 'first time', 'tg')];

  // ---------- fixes ----------
  S['F1'] = ['Every rule that binds a builder is free to read online, including the standards.',
    ['Code', 'Standards', 'Ontario'].map((t, i) => doc(16 + i * 46, 18, '', 32, 42) + T(32 + i * 46, 71, t, 'sm') + G('pop', check(46 + i * 46, 20), { d: i * .5, t: 5 })).join('') + tag(80, 90, 'free to read, all of it', 'gf')];

  S['F2'] = ['Codes are published as open structured data with a permanent link for every article.',
    doc(14, 28, 'PDF', 32, 44) + P('M52 50H92', 'g draw', 'pathLength="100"') + P('M88 46l5 4l-5 4', 'g') +
    R(98, 24, 50, 52, 'gs', 4) + braces(123, 46, 'big tg') + L(106, 56, 140, 56, 'g') + L(106, 64, 130, 64, 'g') + G('pulse', C(140, 28, 6, 'gf')) + T(80, 96, 'one link per article', 'tm')];

  S['F3'] = ['Each province publishes its changes as a short list, each with a reason.',
    doc(18, 18, 'National', 50, 70) + T(80, 58, '+', 'big tm') + R(94, 30, 52, 46, 'f', 3) + T(120, 42, 'Quebec') +
    L(100, 50, 104, 50, 'g') + L(102, 48, 102, 52, 'g') + P('M110 50H138', 'g draw', 'pathLength="100"') +
    L(100, 60, 104, 60, 'b') + P('M110 60H130', 'b draw', 'pathLength="100" style="--d:.5s"') +
    L(100, 69, 104, 69, 'g') + L(102, 67, 102, 71, 'g') + P('M110 69H134', 'g draw', 'pathLength="100" style="--d:1s"') + T(80, 102, 'short, public, with reasons', 'tm')];

  S['F4'] = ['Every jurisdiction adopts within a fixed window after the national code is published.',
    L(12, 62, 148, 62, 's') + L(24, 56, 24, 68) + T(24, 80, 'published', 'tm') + R(74, 44, 50, 36, 'gs', 3) + T(99, 94, '18 to 24 months', 'tg') +
    G('go', C(24, 62, 3.5, 'af'), { x: 50, t: 2.5 }) + [0, 1, 2].map(i => G('pop', C(86 + i * 13, 62, 4, 'gf'), { d: i * .5, t: 5 })).join('') + T(99, 36, 'all 13 arrive', 'tg')];

  S['F5'] = ['Small, regular releases instead of one big edition every five years.',
    L(10, 70, 150, 70, 's') + [26, 58, 90, 122].map(x => L(x, 66, x, 74)).join('') + T(80, 90, 'small updates, fixed calendar', 'tm') +
    [0, 1, 2, 3].map(i => G('move', R(18 + i * 32, 46, 16, 14, 'gs', 2), { x: 14, t: 1.6 })).join('') + R(54, 12, 52, 20, 'ns dash', 3) + T(80, 25, 'no big bang', 'tm')];

  S['F6'] = ['Every change carries a public reason and cost, within a budget for each cycle.',
    R(12, 16, 62, 60, 'f', 4) + T(43, 30, 'Change') + T(22, 46, 'why', 'tm', 'start') + check(62, 43, 5) + T(22, 64, 'cost', 'tm', 'start') + check(62, 61, 5) +
    R(90, 16, 20, 60, 'f', 3) + G('growy', R(90, 40, 20, 36, 'gs', 3), { t: 5 }) + L(84, 30, 116, 30, 'b') + T(132, 33, 'cap', 'tb') + T(112, 92, 'cost budget', 'tm')];

  S['F7'] = ['At most twelve months where two editions are both usable.',
    T(40, 22, 'two editions', 'tm') + R(12, 30, 86, 14, 'ns', 3) + T(40, 40, 'old', 'tm') + R(70, 56, 80, 14, 'as', 3) + T(124, 66, 'new', 'ta') +
    G('pulse', R(70, 24, 28, 52, 'g dash', 3), { t: 3 }) + T(84, 90, '12 months max', 'tg')];

  S['F8'] = ['Towns pick a tier from a provincial menu instead of writing their own rules.',
    R(48, 10, 64, 84, 'f', 4) + T(80, 24, 'Menu') + [1, 2, 3, 4].map(i => C(60, 22 + i * 15, 4, 'm') + T(70, 25 + i * 15, 'Tier ' + i, '', 'start')).join('') +
    G('pop', C(60, 52, 2.4, 'gf'), { t: 4 }) + G('pop', C(60, 67, 2.4, 'gf'), { t: 4, d: .7 }) +
    house(10, 60, 22) + arrow(34, 52, 52, 52, 'g') + house(128, 78, 22) + arrow(126, 68, 108, 67, 'g')];

  S['F9'] = ['One public, searchable registry of interpretations and accepted alternative solutions.',
    P('M54 30v44a26 8 0 0 0 52 0V30', 'f') + `<ellipse class="gs" cx="80" cy="30" rx="26" ry="8"/>` + P('M54 46a26 8 0 0 0 52 0M54 60a26 8 0 0 0 52 0', 'm') +
    G('go', bubble(14, 30, '§'), { x: 34, y: 14, t: 3.5 }) + G('go', bubble(146, 30, '§'), { x: -34, y: 14, t: 3.5, d: 1.7 }) + G('move', mag(100, 60, 8), { x: -28, y: -6, t: 2.5 }) + T(80, 100, 'ask once, reuse everywhere', 'tm')];

  S['F10'] = ['A fast lane to flag absurd outcomes and get a ruling by a deadline.',
    L(18, 78, 18, 40, 's') + P('M18 40h22l-5 7l5 7h-22z', 'bs') + T(24, 92, 'flag', 'tb') + R(46, 52, 62, 14, 'ns', 7) +
    [0, 1, 2].map(i => G('go', P('M48 59h8', 'g'), { x: 50, t: 1.6, d: i * .5 })).join('') + T(77, 46, 'fast lane', 'tg') +
    G('pop', C(132, 59, 15, 'gs') + P('M125 59l5 5l9-10', 'g'), { t: 4 }) + T(132, 92, 'ruling', 'tg')];

  S['F11'] = ['Allow single-stair buildings and elevators built to European standards.',
    R(40, 14, 80, 72, 'f', 0) + [32, 50, 68].map(y => L(40, y, 120, y, 'm')).join('') + ground(86) +
    R(66, 14, 14, 72, 'ws', 0) + P('M66 86l14-18l-14-18l14-18l-14-18', 'w') + R(84, 14, 14, 72, 'ns', 0) + G('move', R(86, 70, 10, 14, 'gs', 1), { y: -52, t: 3.5 }) +
    T(56, 100, '1 stair', 'tg') + T(112, 100, 'European lift', 'tg') + check(132, 26)];

  S['F12'] = ['One national code for renovating existing buildings.',
    bldg(18, 36, 40, 60, 4) + ground(98, 6, 70) + P('M12 96V42M64 96V42M12 60h52M12 80h52', 'w') +
    doc(92, 18, '', 46, 44, 'gs') + T(115, 36, 'Existing', 'tg') + T(115, 46, 'buildings', 'tg') + G('pop', check(138, 20), { t: 4 }) +
    ['BC', 'ON', 'QC', 'NS'].map((t, i) => R(86 + i * 16, 76, 14, 12, 'gs', 2)).join('') + T(118, 102, 'same in every province', 'tm sm')];

  S['F13'] = ['Every province posts its amendments, current and past, free on its official laws site.',
    win(18, 10, 124, 70, 'official laws site') + ['2024', '2025', '2026'].map((t, i) => G('pop', doc(30 + i * 36, 28, t, 28, 36, 'gs'), { d: i * .5, t: 6 })).join('') + G('pulse', check(140, 14)) + tag(80, 94, 'every version, free', 'gf')];

  S['F14'] = ['Every town publishes which code it enforces, feeding one national public list.',
    R(22, 10, 116, 78, 'f', 4) + T(80, 23, 'Which code, where') + ['St. John\'s', 'Granby', 'Whistler', 'Iqaluit'].map((t, i) => G('pop', C(32, 34 + i * 14, 2.5, 'bf') + T(40, 37 + i * 14, t, '', 'start') + R(100, 29 + i * 14, 30, 10, i === 3 ? 'bs' : 'as', 5) + T(115, 36.5 + i * 14, ['2025', '2020', '2020', '2015'][i], 'sm'), { d: i * .45, t: 6 })).join('') + T(80, 102, 'one open list for every address', 'tm')];

  // ---------- Prove it cards: the harm, and the simulation that checks it (viewBox 160 x 110) ----------
  const dot = (x, y, c = 'af') => C(x, y, 2.4, c);
  const wave = (x, y, r, cls = 'a') => P(`M${x} ${y - r}a${r} ${r} 0 0 1 0 ${2 * r}`, cls);
  S['pv-escape'] = ['Drawing: a section through a three-storey building. Simulated people walk down the stair and out to the street while smoke fills the top floor from the ceiling down. A bar compares the time to get out with the time before the smoke reaches head height.',
    R(14, 18, 92, 72, 'f', 0) + L(14, 42, 106, 42, 'm') + L(14, 66, 106, 66, 'm') + R(80, 18, 26, 72, 'ns', 0) + [0, 1, 2].map(i => P(`M83 ${40 + i * 24}l18 -14`, 's')).join('') +
    G('growy', R(14, 18, 66, 10, 'ws', 0), { t: 5 }) + flame(36, 40) +
    [0, 1, 2].map(i => G('go', dot(60, 35 + i * 24), { x: 18, t: 2.4, d: i * .5 })).join('') + G('go', dot(92, 38), { y: 48, t: 3, d: .3 }) +
    P('M106 86h28', 'a') + P('M130 82l5 4l-5 4', 'a') + L(8, 90, 150, 90, 's') +
    R(116, 22, 34, 6, 'as', 0) + R(116, 32, 26, 6, 'ws', 0) + T(133, 50, 'out vs', 'sm tm') + T(133, 59, 'smoke', 'sm tm') + T(80, 104, 'every person, every exit', 'sm tm')];
  S['pv-smoke'] = ['Drawing: a room in section with a fire on the floor. The smoke layer under the ceiling grows downward toward a person\'s head height, marked by a dashed line, while a clock counts the seconds.',
    R(14, 14, 110, 80, 'f', 0) + flame(50, 92) + G('growy', R(14, 14, 110, 34, 'ws', 0), { t: 6 }) + L(14, 60, 124, 60, 'b dash') + T(130, 63, '1.5 m', 'sm', 'start') +
    person(96, 66) + C(142, 26, 11, 's') + G('spin', L(142, 26, 142, 18, 's'), { t: 6 }) + T(80, 106, 'smoke layer vs head height', 'sm tm')];
  S['pv-access'] = ['Drawing: a floor plan. A wheelchair route comes in from the street, goes through the front door and along the hall, and stops at a narrow door marked with a cross. The walking route goes on into the room.',
    P('M16 92V16H144V92Z', 's') + P('M16 54H62M78 54H144M90 54V16M100 92V54', 'm') + L(48, 92, 70, 92, 'ml') +
    P('M58 104V70H84V54H96V38', 'a dash') + P('M58 104V70H84V60', 'b draw', 'pathLength="100"') + cross(84, 57, 5) + T(112, 74, 'door 760', 'sm') + T(80, 108, 'wheelchair stopped here', 'sm tm')];
  S['pv-falls'] = ['Drawing: a raised floor with an open edge and no guard. A simulated walker heads toward the edge, and a dashed arrow shows the drop below. A small step in the floor is circled as a trip hazard.',
    P('M10 44H86V96', 's') + R(10, 44, 76, 6, 'f', 0) + L(86, 96, 150, 96, 's') + P('M30 44v-3h20v3', 's') + C(40, 40, 8, 'b dash') +
    G('go', person(18, 26), { x: 56, t: 3.4 }) + P('M98 50v40', 'b dash') + P('M94 84l4 6l4-6', 'b') + T(122, 70, 'drop', 'sm', 'start') + T(122, 80, '1.2 m', 'sm', 'start') +
    T(80, 108, 'no guard: fall hazard', 'sm tm')];
  S['pv-neighbours'] = ['Drawing: two houses side by side. Fire fills the window of the left house; arcs of heat radiate across the gap toward the right house, with the distance between them marked.',
    house(8, 92, 52) + R(22, 62, 18, 16, 'ws', 1) + flame(31, 74) + house(104, 92, 50) +
    [0, 1, 2].map(i => G('pulse', wave(62 + i * 10, 68, 10 + i * 3, 'b'), { d: i * .3 })).join('') + L(60, 100, 104, 100, 's') + T(82, 108, 'gap', 'sm tm')];
  S['pv-fire-resistance'] = ['Drawing: a wall section with layers of board and studs. Fire burns on one side; a thermometer on the other side rises over time, and the floor beam above sags slightly.',
    R(64, 14, 6, 80, 'f', 0) + R(70, 14, 20, 80, 'ns', 0) + R(90, 14, 6, 80, 'f', 0) + [24, 44, 64, 84].map(y => L(70, y, 90, y, 'ml')).join('') +
    flame(40, 80) + flame(30, 60) + G('pulse', P('M30 30c6 4 6 10 0 14', 'b'), {}) +
    R(118, 26, 6, 50, 's', 3) + G('growy', R(119, 50, 4, 25, 'bf', 2), { t: 6 }) + C(121, 80, 5, 'bf') + T(80, 106, 'minutes before it fails', 'sm tm')];
  S['validation'] = ['Drawing: three sources, a web page, a VIM plugin and Revit, feed arrows into one box labelled "one engine", which sends back check marks.',
    R(8, 14, 40, 24, 's', 3) + T(28, 30, 'web', 'sm') + R(8, 46, 40, 24, 's', 3) + T(28, 62, 'VIM', 'sm') + R(8, 78, 40, 24, 's', 3) + T(28, 94, 'Revit', 'sm') +
    [26, 58, 90].map((y, i) => G('pulse', P(`M50 ${y}L92 58`, 'b'), { d: i * .3 })).join('') +
    R(94, 40, 52, 36, 'ns', 4) + T(120, 56, 'one', 'sm') + T(120, 68, 'engine', 'sm') +
    P('M106 88l5 5l9-10', 'b') + P('M126 88l5 5l9-10', 'b') + T(80, 112, 'same rules everywhere', 'sm tm')];
  S['pv-ignition'] = ['Drawing: a wood stove with its required clearance drawn as a dashed zone. A shelf that burns sits inside the zone and is flagged.',
    R(56, 52, 36, 40, 'f', 3) + P('M68 52V20h12v32', 's') + flame(74, 84) + R(34, 30, 80, 70, 'b dash', 4) + R(100, 40, 30, 6, 'ws', 1) + cross(132, 34, 5) + T(80, 108, 'too close to something that burns', 'sm tm')];
  S['pv-alarm'] = ['Drawing: a bedroom with a sleeping person and a smoke alarm on the ceiling of the hall outside. Sound rings travel through the door, getting fainter, and a meter shows the sound level at the pillow.',
    R(10, 20, 140, 72, 'f', 0) + L(76, 20, 76, 92, 'm') + C(40, 24, 5, 'af') + [0, 1, 2].map(i => G('pulse', wave(46 + i * 10, 30, 6 + i * 4, 'a'), { d: i * .4 })).join('') +
    R(96, 70, 46, 12, 'ns', 2) + C(104, 68, 5, 'f') + T(118, 56, 'loud', 'sm') + T(118, 46, 'enough?', 'sm') + T(80, 106, 'heard at the pillow', 'sm tm')];
  S['pv-moisture'] = ['Drawing: a wall section with rain on the outside and warm moist air on the inside. Arrows show water vapour moving into the wall, and a wet spot forms where it condenses on a cold layer.',
    R(60, 12, 8, 84, 'f', 0) + R(68, 12, 22, 84, 'ns', 0) + R(90, 12, 6, 84, 'f', 0) + [0, 1, 2, 3].map(i => G('go', L(20 + i * 9, 14, 14 + i * 9, 28, 'a'), { y: 50, t: 1.6, d: i * .3 })).join('') +
    [0, 1].map(i => G('go', P(`M124 ${40 + i * 24}h-20`, 'w'), { x: -10, t: 2.4, d: i * .6 })).join('') + G('pulse', C(72, 58, 7, 'as'), {}) + T(80, 108, 'where water gets trapped', 'sm tm')];
  S['pv-air'] = ['Drawing: a room in section with a person. Fresh air flows in from a vent on one side and stale air leaves on the other; a small cloud of stale air fades as the flow sweeps it out.',
    R(14, 16, 132, 76, 'f', 0) + person(80, 58) + R(14, 30, 6, 12, 'ns', 0) + R(140, 30, 6, 12, 'ns', 0) +
    [0, 1, 2].map(i => G('go', P(`M24 ${32 + i * 4}h18`, 'a'), { x: 90, t: 3, d: i * .5 })).join('') + G('pulse', C(54, 40, 9, 'ws'), {}) + T(80, 106, 'fresh air reaching each room', 'sm tm')];
  S['pv-hazards'] = ['Drawing: a child and an adult walking past a hot radiator and an electrical outlet. Shaded reach zones around each person show what they could touch; the hot surface inside the child\'s reach is flagged.',
    L(8, 92, 152, 92, 's') + R(80, 62, 34, 26, 'ws', 2) + [86, 94, 102, 110].map(x => L(x, 64, x, 86, 'w')).join('') + R(130, 72, 10, 12, 'f', 2) +
    G('go', C(56, 70, 20, 'as') + person(56, 64), { x: 20, t: 3.6 }) + G('pulse', bolt(135, 58), {}) + T(80, 106, 'what a child can touch', 'sm tm')];
  S['pv-security'] = ['Drawing: the front of a house with a door and windows. Dashed lines show what someone standing on the ground can reach; the reachable window is flagged and the door shows a lock.',
    house(36, 96, 88) + R(70, 68, 18, 28, 'f', 1) + lock(84, 82) + R(44, 62, 16, 14, 'f', 1) + R(98, 40, 16, 14, 'f', 1) + person(20, 80) + P('M26 76L44 66', 'b dash') + cross(52, 60, 4) + T(80, 108, 'what an intruder can reach', 'sm tm')];
  S['pv-sanitation'] = ['Drawing: a sink and a toilet connected by pipes to a drain. Each fixture has a trap drawn under it, and water flows along the pipes to the sewer.',
    R(24, 30, 30, 12, 'f', 3) + P('M39 42v10a6 6 0 0 0 12 0v-4', 's') + R(94, 36, 22, 26, 'f', 4) + P('M105 62v14', 's') + P('M51 58V80H146', 'a') +
    [0, 1, 2].map(i => G('go', dot(60, 80, 'af'), { x: 80, t: 2.6, d: i * .8 })).join('') + T(80, 104, 'every fixture trapped and drained', 'sm tm')];
  S['pv-structure'] = ['Drawing: a frame of beams and columns with snow loading the roof and wind pushing the side. The beam bends under the load, shown exaggerated.',
    L(30, 94, 30, 40, 's') + L(130, 94, 130, 40, 's') + G('move', P('M30 40Q80 52 130 40', 's'), { y: 3 }) + L(14, 94, 146, 94, 's') +
    [40, 60, 80, 100, 120].map(x => P(`M${x} 20v12`, 'a') + P(`M${x - 3} 28l3 4l3-4`, 'a')).join('') + P('M6 60h18', 'a') + P('M20 56l4 4l-4 4', 'a') + T(80, 108, 'snow, wind, earthquake', 'sm tm')];
  S['pv-energy'] = ['Drawing: two houses side by side, the design and the code\'s reference house. Heat leaves each through walls and windows, and two bars compare their yearly energy use.',
    house(10, 80, 46) + house(66, 80, 46) + G('pulse', P('M33 30c4-4 0-8 4-12', 'b') + P('M89 30c4-4 0-8 4-12', 'b'), {}) + T(33, 94, 'design', 'sm') + T(89, 94, 'reference', 'sm') +
    R(124, 44, 10, 36, 'as', 0) + R(138, 52, 10, 28, 'gs', 0) + T(80, 108, 'a year of weather', 'sm tm')];
  S['pv-sound'] = ['Drawing: two apartments side by side sharing a wall. Sound from a speaker on one side passes through the wall and around it through the floor, getting fainter on the other side.',
    R(10, 24, 140, 66, 'f', 0) + R(76, 24, 8, 66, 'ns', 0) + R(24, 62, 12, 18, 's', 2) + [0, 1, 2].map(i => G('pulse', wave(40 + i * 10, 70, 6 + i * 4, 'a'), { d: i * .3 })).join('') +
    P('M60 92q20 10 40 0', 'a dash') + person(118, 58) + T(80, 108, 'through the wall and around it', 'sm tm')];
  S['pv-comfort'] = ['Drawing: a room in winter with a cold window. Cold air falls from the window toward a person, and a thermometer shows the room temperature.',
    R(14, 16, 132, 76, 'f', 0) + R(20, 28, 6, 36, 'as', 0) + [0, 1].map(i => G('go', P(`M32 ${36 + i * 10}q10 16 30 26`, 'a'), { x: 6, t: 3, d: i * .8 })).join('') + person(96, 60) +
    R(126, 30, 6, 40, 's', 3) + R(127, 50, 4, 20, 'bf', 2) + T(80, 106, 'warm enough, no drafts', 'sm tm')];
  S['pv-site'] = ['Drawing: a building under construction next to a sidewalk. A pedestrian walks under a covered walkway while the fall zone below the working level is shaded.',
    R(30, 30, 60, 64, 'ns', 0) + [46, 62, 78].map(y => L(30, y, 90, y, 'm')).join('') + R(90, 54, 40, 4, 'f', 0) + L(130, 54, 130, 94, 's') + R(92, 30, 60, 22, 'ws', 0) +
    G('go', person(140, 68), { x: -44, t: 4 }) + L(8, 94, 152, 94, 's') + T(80, 108, 'covered where things can fall', 'sm tm')];

  // ---------- mission page steps ----------
  S['ms-today'] = ['Drawing: a stack of codes, by-laws and a paid standard. A person asks which one applies while the weeks go by on a calendar.',
    doc(14, 16, '', 34, 44) + doc(28, 24, '', 34, 44, 'ws') + doc(42, 32, '$', 34, 44, 'as') + person(104, 54) +
    G('pulse', P('M96 30h16v12h-9l-4 4v-4h-3z', 'as') + T(104, 39, '?'), { t: 3 }) + cal(122, 60, 'wk 9') + T(80, 104, 'read, ask, wait', 'sm tm')];
  S['ms-software'] = ['Drawing: one rule written as a clear test. The building model goes through it and comes out with a pass or a fail.',
    R(10, 22, 70, 60, 'f', 5) + T(20, 40, '{', '', 'start') + T(26, 52, 'rise', 'sm', 'start') + T(26, 66, '≤ 200 mm', 'sm', 'start') + T(72, 76, '}', '', 'end') +
    P('M86 52h20', 'm dash') + P('M101 47l6 5l-6 5', 'm') + G('go', C(86, 52, 3, 'af'), { x: 18, t: 1.6 }) +
    P('M114 80V54L134 38L154 54V80Z', 'f') + G('pop', check(146, 30, 7), { d: .8, t: 4 }) + T(80, 104, 'same test, same answer', 'sm tm')];
  S['ms-prove'] = ['Drawing: a floor plan. Simulated people walk from a room to the exit while a clock runs, which proves the design gets everyone out in time.',
    R(12, 14, 136, 70, 'f', 0) + L(80, 14, 80, 56, 's') + L(12, 50, 56, 50, 's') + R(140, 40, 8, 16, 'gs', 0) +
    P('M30 34H68V68H134V48', 'a dash') + G('go', C(30, 34, 3.5, 'af'), { x: 104, t: 4 }) + G('go', C(46, 70, 3.5, 'af'), { x: 88, t: 4, d: 1 }) +
    C(110, 28, 9, 'as') + G('spin', L(110, 28, 110, 22, 's'), { t: 4 }) + T(80, 104, 'shown on the model, not argued', 'sm tm')];
  S['ms-admin'] = ['Drawing: a tall pile of forms and letters shrinks to one page with a check mark.',
    [0, 1, 2, 3, 4].map(i => R(18, 74 - i * 12, 50, 10, 'f', 1)).join('') + cross(70, 22, 6) +
    P('M80 52h20', 'm dash') + P('M95 47l6 5l-6 5', 'm') +
    doc(110, 30, '', 30, 40) + G('pop', check(136, 66, 7), { d: .8, t: 4 }) + T(80, 104, 'less paperwork, same safety', 'sm tm')];

  // ---------- page drawings (viewBox 640 x 170) ----------
  const W = {};
  const big = (x, y, s, inner) => `<g class="sc" transform="translate(${x} ${y}) scale(${s})">${inner}</g>`;

  W.method = ['Drawing: a magnifier scans a page of the building code, finds bugs, and each one is logged as a card with evidence and a fix.',
    big(40, 14, 2, doc(0, 0, 'CODE', 56, 70) + L(6, 29, 40, 29, 'b') + L(6, 47, 34, 47, 'b') + L(6, 59, 44, 59, 'b') + G('move', mag(8, 26, 9), { x: 34, y: 30, t: 3.5 })) +
    P('M180 85H250', 'm dash') + P('M244 79l7 6l-7 6', 'm') +
    [0, 1, 2].map(i => G('pop', bugi(215, 40 + i * 44, 1.3), { d: i * .5, t: 5 })).join('') +
    [['CA-003', 'format', 'bs'], ['QC-005', 'ambiguity', 'ws'], ['ON-004', 'access', 'bs']].map(([id, cat, c], i) => G('pop', R(270, 14 + i * 50, 200, 42, 'f', 5) + R(270, 14 + i * 50, 5, 42, c, 2) + T(286, 31 + i * 50, id, '', 'start') + R(340, 21 + i * 50, 64, 15, 'ns', 7.5) + T(372, 32 + i * 50, cat, 'sm tm') + L(286, 45 + i * 50, 440, 45 + i * 50, 'ml'), { d: .6 + i * .5, t: 5 })).join('') +
    P('M486 85H520', 'm dash') + R(526, 30, 100, 110, 'gs', 6) + ['Evidence', 'Severity', 'Fix'].map((t, i) => T(538, 54 + i * 26, t, 'tg', 'start') + check(610, 50 + i * 26, 7)).join('') + T(576, 130, 'published', 'sm tm')];

  W.roadmap = ['Drawing: a route with five stops. Audit site (now), structured code, model checking in Revit and IFC, AI code assistant, automatic checks on the code itself.',
    P('M60 90C120 40 150 62 190 62S270 96 320 96S400 62 450 62S540 90 580 90', 'm dash') +
    [[60, 90, '1', 'Audit site', 'now', 'gs'], [190, 62, '2', 'Structured code', 'one record per article', 'as'], [320, 96, '3', 'Check a model', 'Revit and IFC', 'as'], [450, 62, '4', 'AI assistant', 'always cites articles', 'as'], [580, 90, '5', 'Lint the code', 'finds bugs itself', 'as']].map(([x, y, n, t, sub, c], i) =>
      G('pulse', C(x, y, 20, c) + T(x, y + 6, n, 'big'), { d: i * .8, t: 4 }) + T(x, y + (i % 2 ? -40 : 38), t) + T(x, y + (i % 2 ? -27 : 51), sub, 'sm tm')).join('')];

  W.diff = ['Drawing: the national code and a provincial code side by side. Matching articles are grey, changed ones are highlighted, added ones are green and removed ones are red.',
    T(170, 22, 'National code') + T(470, 22, 'Provincial code') +
    [0, 1, 2, 3, 4, 5].map(i => {
      const y = 34 + i * 21, k = [0, 1, 0, 2, 0, 3][i];
      const l = R(60, y, 220, 15, k === 3 ? 'bs' : k === 1 ? 'ws' : 'ns', 3) + L(70, y + 7.5, 200 - i * 10, y + 7.5, 'ml');
      const r = k === 3 ? R(360, y, 220, 15, 'm dash', 3) : R(360, y, 220, 15, k === 2 ? 'gs' : k === 1 ? 'ws' : 'ns', 3) + L(370, y + 7.5, 500 - i * 10, y + 7.5, 'ml');
      const mid = k === 0 ? T(320, y + 11, '=', 'tm') : G('pulse', T(320, y + 11, ['', '≠', '+', '−'][k], k === 2 ? 'tg big' : k === 3 ? 'tb big' : 'tw2 big'), { d: i * .2 });
      return (k === 2 ? R(60, y, 220, 15, 'm dash', 3) : l) + r + mid;
    }).join('') + G('move', L(52, 30, 588, 30, 'a'), { y: 132, t: 4 })];

  W.tools = ['Drawing: the diff pipeline. Official PDF, plain text, articles, then an article-by-article comparison.',
    [['PDF', 'official file'], ['Text', 'pdftotext'], ['Articles', 'parse.py'], ['Diff', 'diffcodes.py']].map(([t, s], i) =>
      R(40 + i * 150, 50, 110, 70, i === 3 ? 'gs' : 'f', 6) + T(95 + i * 150, 84, t, 'big') + T(95 + i * 150, 104, s, 'sm tm') +
      (i < 3 ? P(`M${154 + i * 150} 85h32`, 'm dash') + G('go', C(154 + i * 150, 85, 4, 'af'), { x: 32, t: 1.8, d: i * .6 }) : '')).join('')];

  W.report = ['Drawing: three steps. You spot a rule that makes no sense, you describe it in the form, we check the sources and publish it as a bug.',
    big(40, 20, 1.6, doc(0, 0, '', 44, 56) + L(5, 27, 30, 27, 'b') + G('move', mag(10, 20, 8), { x: 14, y: 10, t: 2.5 })) + T(84, 140, '1. Spot it') + T(84, 156, 'a rule that makes no sense', 'sm tm') +
    P('M170 70h60', 'm dash') + G('go', C(170, 70, 4, 'af'), { x: 60, t: 2 }) +
    R(250, 16, 140, 104, 'f', 6) + [0, 1, 2].map(i => R(262, 28 + i * 22, 116, 14, 'ns', 3) + P(`M268 ${35 + i * 22}H${340 - i * 14}`, 'a draw', `pathLength="100" style="--d:${i * .6}s"`)).join('') + R(262, 96, 54, 16, 'af', 8) + T(289, 107.5, 'Send', 'tw sm') +
    T(320, 140, '2. Tell us') + T(320, 156, 'a few minutes, free account', 'sm tm') +
    P('M410 70h60', 'm dash') + G('go', C(410, 70, 4, 'af'), { x: 60, t: 2, d: 1 }) +
    R(486, 26, 130, 84, 'gs', 6) + bugi(516, 62, 1.5) + G('pop', check(590, 40, 10), { t: 4 }) + T(566, 66, 'verified') + T(566, 82, 'published', 'sm tm') +
    T(551, 140, '3. We check it') + T(551, 156, 'sources linked, fix proposed', 'sm tm')];

  W.changes = ['Drawing: on the left, a tangle of codes, paywalls and local patches. On the right, one free national code with short provincial diffs.',
    T(150, 20, 'Today', 'tb') + [0, 1, 2, 3, 4, 5].map(i => G('bob', big(34 + (i % 3) * 80, 34 + Math.floor(i / 3) * 60, 1.1, doc(0, 0, ['2015', '2020', '2025', 'Ontario', 'Quebec', 'Vancouver'][i], 56, 40, ['bs', 'ws', 'ns', 'ws', 'bs', 'ns'][i]) + (i % 2 ? lock(54, 36) : '')), { d: i * .3 })).join('') +
    P('M290 90h56', 'a') + P('M340 83l8 7l-8 7', 'a') + G('go', C(290, 90, 4, 'af'), { x: 56, t: 2 }) +
    T(490, 20, 'After', 'tg') + big(380, 34, 2.2, doc(0, 0, 'Code', 46, 52, 'gs')) + G('pulse', check(484, 40, 10)) +
    ['Quebec', 'Ontario', 'Alberta'].map((t, i) => G('pop', R(506, 40 + i * 36, 116, 26, 'f', 4) + T(516, 57 + i * 36, t, '', 'start') + L(566, 49 + i * 36, 600, 49 + i * 36, 'g') + L(566, 57 + i * 36, 590, 57 + i * 36, 'b'), { d: i * .5, t: 6 })).join('') + T(490, 160, 'free, structured, short local changes', 'sm tm')];

  W.ontario = ['Drawing: today, Ontario\'s amendments travel by email from the ministry as a locked document. The fix: every version posted on e-Laws for anyone to read.',
    T(160, 20, 'Today', 'tb') + big(30, 44, 1.8, civic(0, 0)) + T(55, 120, 'Ministry', 'sm tm') + P('M100 76h120', 'm dash') + G('go', big(100, 62, 1.4, env(0, 0)), { x: 100, t: 4 }) +
    big(232, 40, 1.7, doc(0, 0, '586', 34, 44, 'bs') + lock(30, 40)) + T(236, 140, 'by email, non-commercial', 'sm tb') +
    L(320, 14, 320, 156, 'ml') +
    T(480, 20, 'The fix', 'tg') + big(370, 34, 1, win(0, 0, 220, 110, 'ontario.ca/laws')) + [0, 1, 2, 3].map(i => G('pop', big(384 + i * 50, 62, 1, doc(0, 0, ['2025', 'Apr 26', 'Jul 26', 'Oct 26'][i], 40, 50, 'gs')), { d: i * .4, t: 6 })).join('') + G('pulse', check(596, 44, 10)) + T(480, 160, 'every version, open terms', 'sm tg')];

  W.search = ['Drawing: one search box in the middle. Lines run from it to five drawers: rules, bugs, by-laws, standards and towns.',
    R(190, 16, 260, 36, 'f', 18) + C(214, 33, 7, 'a') + P('M219 38l7 7', 'a') + T(238, 39, 'stair width', 'big', 'start') + G('blink', L(330, 24, 330, 44, 'a'), { t: 1.4 }) +
    P('M64 74H576', 'm') + P('M320 52V74', 'm') +
    ['Rules', 'Bugs', 'By-laws', 'Standards', 'Towns'].map((t, i) => { const x = 64 + i * 128, k = ['as', 'bs', 'ws', 'ns', 'gs'][i];
      return P(`M${x} 74V88`, 'm') + R(x - 50, 90, 100, 52, 'f', 4) + G('bob', [0, 1, 2].map(j => R(x - 36 + j * 5, 98 + j * 3, 62, 14, k, 2)).join(''), { d: i * .3, t: 3.6 }) + R(x - 50, 116, 100, 26, 'f', 4) + T(x, 133, t); }).join('') +
    T(320, 162, 'one search, every drawer', 'sm tm')];

  W.find = ['Drawing: a pin drops on one province in a row of thirteen, and points to that place\'s code with a free official link.',
    ['BC', 'AB', 'SK', 'MB', 'ON', 'QC', 'NB', 'NS', 'PE', 'NL', 'YT', 'NT', 'NU'].map((t, i) => R(24 + (i % 7) * 44 + (i > 6 ? 22 : 0), 70 + (i > 6 ? 36 : 0), 38, 28, t === 'QC' ? 'as' : 'ns', 4) + T(43 + (i % 7) * 44 + (i > 6 ? 22 : 0), 88 + (i > 6 ? 36 : 0), t)).join('') +
    G('bob', P('M263 62s-13-12-13-23a13 13 0 0 1 26 0c0 11-13 23-13 23z', 'bf') + C(263, 39, 4.5, 'tk'), { t: 2 }) + T(160, 30, 'Where are you building?') +
    P('M350 85h50', 'm dash') + G('go', C(350, 85, 4, 'af'), { x: 50, t: 2 }) +
    R(416, 20, 200, 130, 'f', 6) + T(432, 44, 'Quebec', 'big', 'start') + ['Building', 'Fire', 'Plumbing', 'Energy'].map((t, i) => G('pop', T(432, 68 + i * 20, t, '', 'start') + P(`M500 ${65 + i * 20}h70`, 'a') + check(596, 64 + i * 20, 6), { d: i * .4, t: 6 })).join('') + T(516, 164, 'official source, free link', 'sm tm')];

  W.cats = ['Drawing: the bug categories used by the audit: access, format, fragmentation, lag, layering, transition, ambiguity, process, stale information.',
    [['access', lock(0, 2)], ['format', braces(0, 6, 'big')], ['fragmentation', R(-12, -8, 10, 8, 'as') + R(2, -8, 10, 8, 'ws') + R(-12, 4, 10, 8, 'bs') + R(2, 4, 10, 8, 'gs')], ['lag', C(0, 0, 10, 's') + P('M0-6V0l5 3', 's')],
      ['layering', P('M-12 4l12-6l12 6l-12 6zM-12-2l12-6l12 6', 's')], ['transition', R(-13, -8, 16, 8, 'as') + R(-3, 2, 16, 8, 'ws')], ['ambiguity', T(0, 7, '?', 'big')], ['process', C(0, 0, 9, 's dash') + P('M-4 0l3 3l5-6', 's')], ['stale info', P('M-10 0a10 10 0 1 1 3 7', 's') + P('M-11 8l4-1l-1-4', 's')]]
      .map(([t, ic], i) => G('bob', C(48 + i * 68, 64, 26, 'f') + big(48 + i * 68, 64, 1.3, ic), { d: i * .25, t: 3.5 }) + T(48 + i * 68, 116, t, 'sm')).join('') + T(320, 150, 'nine ways a building code can be buggy', 'sm tm')];

  // ---------- Stories page: timelines of neighbouring places ----------
  // lanes: [[name, [[year, label, cls, above]], ...]]; one row per place, one dot per event, a year axis at the bottom
  function lanes(rows, y0, y1, caption) {
    const x0 = 150, x1 = 618, X = y => x0 + (y - y0) * (x1 - x0) / (y1 - y0), n = rows.length;
    const gap = n > 1 ? Math.min(40, 104 / (n - 1)) : 0, top = 30 + (104 - (n - 1) * gap) / 2, step = y1 - y0 <= 10 ? 1 : 5;
    let s = L(x0, 142, x1, 142, 's');
    for (let y = Math.ceil(y0 / step) * step; y <= y1; y += step) s += L(X(y), 142, X(y), 146, 's') + T(X(y), 155, y, 'sm tm');
    rows.forEach(([name, evs], i) => {
      const ly = top + i * gap;
      s += T(x0 - 10, ly + 3, name, '', 'end') + L(x0, ly, x1, ly, 'ml');
      evs.forEach(([yr, lab, c = 'af', up = true, anc], j) => {
        const x = X(yr);
        anc = anc || (x > x1 - 40 ? 'end' : x < x0 + 30 ? 'start' : 'middle');
        s += G('pop', C(x, ly, 4.2, c), { d: (i * 3 + j) * .35, t: 6 }) + T(anc === 'end' ? x + 4 : anc === 'start' ? x - 4 : x, up ? ly - 7 : ly + 12, lab, 'sm', anc);
      });
    });
    return s + T(x0, 167, caption, 'sm tm', 'start');
  }
  W.stories = ['Drawing: one road west of Montréal crosses three towns. The same house needs a permit from each town, and each town names a different building code: the 1995 code in Hudson and in Saint-Lazare, the 2015 code in Vaudreuil-Dorion.',
    P('M10 128H630', 's') + P('M10 136H630', 'ml') + [212, 426].map(x => P(`M${x} 30V150`, 'm dash')).join('') +
    [['Hudson', 106, '1995 code', 'bs', 'tb'], ['Saint-Lazare', 319, '1995 code', 'bs', 'tb'], ['Vaudreuil-Dorion', 532, '2015 code', 'gs', 'tg']].map(([n, x, y, c, tc], i) =>
      T(x, 24, n, 'big') + big(x - 30, 124, 2.1, house(0, 0, 28)) + G('bob', R(x - 34, 50, 68, 16, c, 8) + T(x, 61.5, y, tc), { d: i * .4, t: 3.2 })).join('') +
    G('go', R(0, 117, 22, 9, 'af', 2) + C(5, 127, 2.6, 'kf') + C(17, 127, 2.6, 'kf'), { x: 600, t: 9 }) +
    T(320, 162, 'town limits (dashed): cross one and the rulebook for a house changes', 'sm tm')];
  W.stVaudreuil = ['Timeline: Quebec moved its code from the 1995 edition to 2005, 2010, 2015 and 2020. Hudson wrote the 1995 code into its by-law in 2009, Saint-Lazare\'s by-laws also point to the 1995 code, and Vaudreuil-Dorion adopted a new by-law in 2025 that follows the province\'s 2015 code and its updates.',
    lanes([['Quebec code', [[2000, '1995 code'], [2008, '2005'], [2015, '2010'], [2022, '2015'], [2025, '2020']]],
      ['Hudson', [[2009, 'by-law 528 names the 1995 code', 'bf']]],
      ['Saint-Lazare', [[2009, 'fire by-law: our code is 1995', 'bf']]],
      ['Vaudreuil-Dorion', [[2025, 'by-law 1874: 2015 + updates', 'gf']]]], 1998, 2027, 'dot = the year a rule was adopted; Quebec dates are when each edition came into force')];
  W.stMtlwest = ['Timeline: Montréal-Ouest was merged into Montréal in 2002 and became a town again in 2006. Its 2009 construction by-law names no building code at all, while the province updated its code four times.',
    lanes([['Montréal-Ouest', [[2002, 'merged into Montréal', 'mf'], [2006, 'a town again', 'af', false], [2009, 'own by-law, no code named', 'bf', true, 'start'], [2023, 'amended: cameras', 'mf']]],
      ['Quebec code', [[2000, '1995 code'], [2008, '2005'], [2015, '2010'], [2022, '2015'], [2025, '2020']]]], 1998, 2027, 'Montréal-Ouest is surrounded by the City of Montréal')];
  W.stVancouver = ['Timeline: Vancouver, which has required sprinklers in new houses since 1990, barred gas heating in new houses in 2022, fought over it in 2024 and voted to drop it in May 2026, months before electing a mayor who voted against that. Next door, Burnaby required zero-carbon houses from 2025. The province set one energy floor in 2023.',
    lanes([['Vancouver', [[2022, 'no gas heat in new houses', 'gf'], [2024.5, '6-5, then 5-5', 'wf', false], [2026.4, 'votes to repeal', 'bf', true, 'end'], [2026.8, 'new mayor', 'mf', false, 'end']]],
      ['Burnaby', [[2023.3, 'energy step 3', 'af'], [2024, 'carbon level 3', 'af', false], [2025.1, 'zero carbon', 'gf']]],
      ['British Columbia', [[2015.9, 'Building Act', 'mf'], [2017.95, 'local rules frozen', 'bf', false], [2023.33, '20% more efficient', 'af']]]], 2014, 2027, 'also: Vancouver has required sprinklers in new houses since 1990, under its own by-law')];
  W.stSprinkler = ['Timeline: British Columbia\'s Building Act let local sprinkler rules survive only if they were in force by December 15, 2017 and never changed after. North Vancouver District adopted a new construction by-law on December 11, 2017, four days before the cut-off.',
    lanes([['British Columbia', [[2015.9, 'Building Act passes', 'mf'], [2017.95, 'cut-off: Dec 15, 2017', 'bf', false]]],
      ['North Vancouver District', [[2017.94, 'by-law 8271: Dec 11, 2017', 'af']]],
      ['Any other town', [[2019, 'new sprinkler rule: no effect', 'bf', false]]]], 2014, 2021, 'after the cut-off, a town that changes its sprinkler rule loses it')];
  W.stToronto = ['Timeline: builders went to court against Toronto\'s Green Standard in December 2024. Ontario passed Bill 17 on June 3, 2025, ending municipal by-laws on construction. Toronto\'s staff said the standard still applies; the province said its mandatory tier does not.',
    lanes([['Toronto', [[2024.95, 'builders sue the city', 'bf'], [2025.45, 'staff: "no impact"', 'af', false]]],
      ['Ontario', [[2025.42, 'Bill 17 passes', 'bf']]]], 2024, 2027, 'positions as reported in June 2025; we found no court ruling yet')];
  W.stAvalon = ['Timeline: in the St. John\'s area, four neighbouring places adopt the national building code four different ways: St. John\'s names the 2020 edition, Conception Bay South named 2005 plus future editions in 2007, Mount Pearl says current edition, and Paradise applies the code through its development regulations with no year. The province leaves houses out.',
    lanes([['Province', [[2012, 'houses left out', 'bf']]],
      ['St. John\'s', [[2001, 'by-law 1438', 'mf'], [2023, 'names 2020 code', 'af']]],
      ['Conception Bay South', [[2007, '2005 code + future editions', 'af']]],
      ['Mount Pearl', [[2019, '"current edition"', 'af']]],
      ['Paradise', [[2017, 'code applies, no year', 'wf']]]], 2000, 2027, 'dot = the year each rule was adopted or last changed')];

  // ---------- output ----------
  const escA = s => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;');

  W.lobby = ['Drawing: the money loop. Public money pays a private body to write a standard, the building code makes that standard mandatory, and the people who must follow it pay to read it.',
    big(46, 42, 1.6, civic(0, 0)) + T(70, 128, '1. Public money') + T(70, 143, 'grants to write standards', 'sm tm') +
    P('M130 82h50', 'm dash') + P('M174 76l7 6l-7 6', 'm') + G('go', coin(132, 82), { x: 44, t: 2.4 }) +
    big(200, 38, 1.5, doc(0, 0, 'Standard', 46, 56, 'ns')) + T(234, 142, '2. Standard written', '') + T(234, 157, 'by a private body', 'sm tm') +
    P('M286 82h50', 'm dash') + P('M330 76l7 6l-7 6', 'm') +
    big(356, 38, 1.5, doc(0, 0, 'Code', 46, 56, 'as')) + G('pulse', check(418, 46, 8), { t: 3 }) + T(390, 142, '3. Code makes it law') + T(390, 157, 'you must comply with it', 'sm tm') +
    P('M442 82h50', 'm dash') + P('M486 76l7 6l-7 6', 'm') +
    big(512, 38, 1.5, doc(0, 0, 'Copy', 46, 56, 'bs') + lock(40, 50)) + G('blink', T(604, 66, '$', 'tb big'), { t: 2 }) + T(546, 142, '4. Pay to read it') + T(546, 157, 'sold per copy', 'sm tm') +
    P('M546 34V16H394', 'm dash') + P('M236 16H70V34', 'm dash') + P('M64 28l6 7l6-7', 'm') + T(315, 20, 'the same public pays again', 'sm tb')];

  W.standards = ['Drawing: the national building code points to 354 outside standards and makes them law. Each small square is one standard: 234 are sold, 69 can only be read on screen and 51 are free.',
    big(30, 34, 1.7, doc(0, 0, 'Code', 46, 56, 'as')) + T(69, 150, 'National building code') +
    P('M124 82h62', 'm dash') + P('M180 76l7 6l-7 6', 'm') + T(155, 72, 'makes law', 'sm tm') +
    Array.from({ length: 354 }, (_, i) => { const c = i % 33, r = Math.floor(i / 33), k = i < 234 ? 'bf' : i < 303 ? 'wf' : 'gf';
      return `<rect class="${k} pop" x="${204 + c * 12.6}" y="${20 + r * 10.5}" width="9.6" height="8" rx="1.5" style="animation-delay:${(c * 30 + r * 60)}ms"/>`; }).join('') +
    R(204, 139, 9.6, 8, 'bf', 1.5) + T(218, 146, '234 sold', 'tb', 'start') + R(300, 139, 9.6, 8, 'wf', 1.5) + T(314, 146, '69 read on screen only', '', 'start') + R(452, 139, 9.6, 8, 'gf', 1.5) + T(466, 146, '51 free to read', 'tg', 'start') +
    T(204, 164, '354 standards the code makes mandatory, one square each', 'sm tm', 'start')];

  W.bylaws = ['Drawing: the provincial code leaves houses and small buildings out. Each town fills the gap with its own by-law, and each by-law names a different edition of the national code.',
    big(26, 30, 1.7, doc(0, 0, 'Code', 46, 56, 'as')) + T(65, 146, 'Provincial code') + T(65, 160, 'leaves small buildings out', 'sm tm') +
    G('pulse', R(46, 86, 40, 22, 'bs', 3) + T(66, 100, 'gap', 'tb'), { t: 3 }) +
    [0, 1, 2].map(i => P(`M124 82C170 82 170 ${42 + i * 44} 214 ${42 + i * 44}`, 'm dash')).join('') +
    [['Town A', '1995 edition', 'bs', 'tb'], ['Town B', '2010 edition', 'ws', 'tw2'], ['Town C', '2020 edition', 'gs', 'tg']].map(([n, e, c, tc], i) => { const y = 24 + i * 44;
      return big(222, y, .95, civic(0, 0)) + T(262, y + 16, n, '', 'start') + T(262, y + 28, 'writes its own by-law', 'sm tm', 'start') +
        P(`M362 ${y + 18}h40`, 'm') + P(`M397 ${y + 13}l6 5l-6 5`, 'm') + G('bob', R(414, y + 4, 26, 30, 'f', 2) + L(419, y + 12, 435, y + 12, 'ml') + L(419, y + 18, 435, y + 18, 'ml') + L(419, y + 24, 430, y + 24, 'ml'), { d: i * .5, t: 3.4 }) +
        R(452, y + 8, 78, 20, c, 10) + T(491, y + 21.5, e, tc); }).join('') +
    big(548, 60, 1.6, house(0, 30, 28)) + T(588, 128, 'Same house,') + T(588, 141, 'three rulebooks')];

  W.localRules = ['Table drawing: four rules from three neighbouring towns west of Montréal. All three ban bulletproof glass. Footing depth differs: Pointe-Claire 1.37 m, Beaconsfield 1.40 m, Hudson 1.45 m. Backwater valves: Pointe-Claire and Beaconsfield require one; Hudson\'s by-law has no such rule.',
    [['Pointe-Claire', 266], ['Beaconsfield', 396], ['Hudson', 526]].map(([n, x]) => T(x, 26, n, '')).join('') +
    [['Ban on bulletproof glass', ['banned', 'banned', 'banned'], ['gs', 'gs', 'gs']], ['Minimum footing depth', ['1.37 m', '1.40 m', '1.45 m'], ['bs', 'ws', 'as']],
     ['Backwater valve', ['required', 'required', 'not in by-law'], ['gs', 'gs', 'f']]].map(([lab, vals, cls], r) => { const y = 46 + r * 34;
      return L(20, y - 4, 600, y - 4, 'ml') + T(30, y + 14, lab, '', 'start') + vals.map((v, i) => G('bob', R(266 + i * 130 - 52, y + 2, 104, 18, cls[i], 9) + T(266 + i * 130, y + 14.5, v, 'sm'), { d: (r * 3 + i) * .25, t: 3.6 })).join(''); }).join('') +
    L(20, 148, 600, 148, 'ml') + T(310, 168, 'one row per subject, one column per town: same subject, different numbers', 'sm tm')];

  W.modelBylaw = ['Drawing: three town by-laws on the left ask for an excavation fence of 1.2 m, 1.5 m and 2 m. An arrow leads to one model by-law page on the right with a single rule, fence 1.8 m, its reason written under it, and a short menu of three local options beside it.',
    [['Town A', '1.2 m', 'bs', 0], ['Town B', '1.5 m', 'ws', 1], ['Town C', '2 m', 'as', 2]].map(([n, v, c, i]) => G('bob', doc(34 + i * 62, 34 + i * 6, n, 50, 74) + R(40 + i * 62, 82 + i * 6, 38, 16, c, 8) + T(59 + i * 62, 93.5 + i * 6, v, 'sm'), { d: i * .4, t: 3.4 })).join('') +
    T(121, 24, 'same rule, three numbers', 'sm tm') +
    arrow(232, 84, 292, 84) + T(262, 74, 'one text', 'sm tm') +
    P('M306 18h128l12 12v124h-140z', 'f') + P('M434 18v12h12', 's') + T(372, 36, 'Model by-law', 'big') +
    L(320, 46, 432, 46, 'ml') + T(320, 62, 'D3  Excavation fence', '', 'start') + R(320, 70, 60, 18, 'gs', 9) + T(350, 82.5, '1.8 m', '') + check(394, 79, 7) +
    T(320, 102, 'Why: people fall into holes', 'sm tm', 'start') + T(320, 114, 'Value: standard fence panel', 'sm tm', 'start') +
    L(320, 124, 432, 124, 'ml') + L(320, 132, 420, 132, 'ml') + L(320, 140, 400, 140, 'ml') +
    R(462, 34, 164, 104, 'f', 6) + T(544, 50, 'Menu of local options', '') +
    [['Sprinklers past fire-truck reach', 0], ['Cool or green flat roofs', 1], ['Electric-car circuit', 2]].map(([t, i]) => G('bob', R(470, 60 + i * 24, 148, 17, 'gs', 8.5) + T(544, 71.8 + i * 24, t, 'sm'), { d: 1 + i * .35, t: 3.8 })).join('') +
    T(544, 154, 'a town picks only what it can justify', 'sm tm')];

  W.clearcode = ['Drawing: one long article of the national code on the left becomes one short rule card on the right, with three parts: when it applies, what it requires, and the article it comes from.',
    R(40, 22, 190, 118, 'f', 4) + T(135, 16, 'The original article', 'tm') +
    Array.from({ length: 12 }, (_, i) => L(52, 36 + i * 8.4, 52 + [166, 150, 160, 120, 166, 140, 158, 166, 96, 150, 164, 110][i], 36 + i * 8.4, 'ml')).join('') +
    P('M250 82h80', 'm dash') + P('M324 76l7 6l-7 6', 'm') + T(290, 70, 'same rule,', 'sm tm') + T(290, 100, 'own words', 'sm tm') +
    R(352, 30, 248, 104, 'as', 8) + T(476, 22, 'One Clear Code rule', 'ta') +
    [['When', 'a stair serves one home', 'af'], ['Require', 'one number, one unit', 'gf'], ['Source', 'the article it comes from', 'mf']].map(([k, v, c], i) => { const y = 44 + i * 28;
      return G('pop', R(364, y, 62, 20, c, 10) + T(395, y + 13.5, k, 'tw'), { d: .3 + i * .35 }) + T(436, y + 13.5, v, '', 'start'); }).join('') +
    T(320, 160, 'shorter, in order, and readable by a person and by a computer', 'sm tm')];

  W.compliance = ['Drawing: a building design goes into a checker that holds the published rules and comes out as one shared report listing each rule as pass, fail or could not check. The same design and the same rules always give the same answer.',
    big(40, 44, 2.3, house(0, 30, 28)) + T(72, 136, 'Your design') + T(72, 150, 'a drawing or a model', 'sm tm') +
    P('M126 84h62', 'm dash') + P('M182 78l7 6l-7 6', 'm') +
    R(204, 40, 150, 88, 'as', 8) + T(279, 60, 'The checker', 'ta') + [0, 1, 2].map(i => R(218, 70 + i * 17, 122, 12, 'f', 6) + T(279, 79 + i * 17, ['rules for this town', 'same rules for everyone', 'open for anyone to rerun'][i], 'sm')).join('') +
    P('M370 84h62', 'm dash') + P('M426 78l7 6l-7 6', 'm') + G('go', C(372, 84, 3, 'af'), { x: 54, t: 2.6 }) +
    R(448, 26, 150, 116, 'f', 4) + T(523, 44, 'One shared report') + L(460, 50, 586, 50, 'm') +
    [['stair width', 'ok'], ['guard height', 'ok'], ['exit distance', 'no'], ['fire rating', '?']].map(([n, r], i) => { const y = 66 + i * 19;
      return T(464, y + 3, n, 'sm', 'start') + G('pop', r === 'ok' ? check(574, y, 6) : r === 'no' ? cross(574, y, 6) : C(574, y, 6, 'ws') + T(574, y + 2.8, '?', 'tw2'), { d: .4 + i * .3 }); }).join('') +
    T(320, 164, 'same design + same rules = same answer, whoever runs the check', 'sm tm')];

  W.prove = ['Drawing: two routes to the same level of safety. On the left, the rulebook route: follow every prescriptive rule. On the right, the proof route: a building model is run through validated software, compared with the code\'s own benchmark design, and a licensed professional signs the result for the building official.',
    T(110, 18, 'Rulebook route') + big(52, 30, 1.6, doc(0, 0, 'Rules', 40, 56)) + [0, 1, 2].map(i => G('pop', check(138, 44 + i * 24, 7), { d: i * .5, t: 6 }) + L(150, 44 + i * 24, 176, 44 + i * 24, 'ml')).join('') +
    T(110, 150, 'follow each rule as written', 'sm tm') + L(214, 14, 214, 160, 'ml') +
    T(430, 18, 'Proof route') +
    bldg(238, 50, 50, 72, 4, 'f') + T(263, 140, 'model', 'sm tm') +
    P('M300 86h28', 'm dash') + G('go', C(300, 86, 3.5, 'af'), { x: 28, t: 2 }) +
    R(336, 42, 100, 86, 'as', 5) + T(386, 58, 'validated', 'sm') + T(386, 70, 'software', 'sm') + P('M348 118C366 112 378 92 392 90S414 80 426 74', 'a draw', 'pathLength="100"') + L(348, 104, 426, 104, 'b dash') + T(386, 140, 'tested method', 'sm tm') +
    P('M444 86h28', 'm dash') + G('go', C(444, 86, 3.5, 'af'), { x: 28, t: 2, d: .7 }) +
    R(480, 38, 64, 84, 'f', 3) + [0, 1, 2, 3].map(i => L(488, 52 + i * 10, 536, 52 + i * 10, 'ml')).join('') + P('M488 108c6-8 10 4 16-3s8 2 14-2', 's') + T(512, 140, 'signed report', 'sm tm') +
    P('M552 80h22', 'm dash') + big(580, 62, 1.3, civic(0, 0)) + G('pulse', check(616, 58, 7), { d: 1.5 }) + T(598, 120, 'official', 'sm tm') + T(598, 132, 'decides', 'sm tm') +
    T(430, 162, 'must perform at least as well as the rulebook design', 'sm ta')];

  W.escape = ['Drawing: a section through a four-storey building. People leave each floor by the stair and reach the street, while smoke fills a room on level 2 from the ceiling down. On the right, two time bars compare the design with the code\'s benchmark design: detection, time before people start to move, and movement.',
    // section: levels on the left, building with stair at right side of the building
    [0, 1, 2, 3, 4].map(i => L(20, 30 + i * 32, 60, 30 + i * 32, 'ml') + T(20, 26 + i * 32, ['Roof', 'Level 4', 'Level 3', 'Level 2', 'Level 1'][i], 'sm tm', 'start')).join('') + L(14, 158, 250, 158, 's') +
    R(64, 30, 150, 128, 'f', 0) + [1, 2, 3].map(i => L(64, 30 + i * 32, 214, 30 + i * 32, 'm')).join('') +
    R(170, 30, 44, 128, 'ns', 0) + [0, 1, 2, 3].map(i => P(`M174 ${62 + i * 32}l18 -14h18`, 's')).join('') +
    R(72, 98, 70, 28, 'f', 0) + G('move', R(72, 98, 70, 6, 'ws', 0), { y: 10, t: 4 }) + flame(107, 124) +
    [0, 1, 2].map(i => G('go', C(146, 58 + i * 32, 3, 'af'), { x: 26, t: 2.4, d: i * .6 })).join('') +
    [0, 1, 2].map(i => G('go', C(200, 52 + i * 32, 3, 'af'), { y: 100 - i * 32, t: 3.2, d: i * .8 })).join('') + P('M214 150h30', 'a') + P('M238 145l7 5l-7 5', 'a') + T(229, 168, 'street', 'sm tm') +
    // timeline
    T(440, 22, 'Time to get everyone out') +
    [['Your design', [40, 70, 84], 46], ['Code benchmark', [40, 70, 98], 86]].map(([n, w, y]) => T(286, y + 12, n, 'sm', 'start') +
      G('pop', R(370, y, w[0], 16, 'ws', 0) + R(370 + w[0], y, w[1], 16, 'as', 0) + R(370 + w[0] + w[1], y, w[2], 16, 'gs', 0), { t: 6, d: y > 50 ? .6 : 0 })).join('') +
    T(390, 128, 'detect', 'sm tm') + T(445, 128, 'start to move', 'sm tm') + T(545, 128, 'walk and queue', 'sm tm') +
    L(370, 40, 370, 112, 'ml') + L(596, 40, 596, 112, 'b dash') + T(600, 36, 'smoke reaches head height', 'sm tb', 'end') + T(440, 156, 'design must be as fast as the benchmark', 'sm ta')];

  W.walk = ['Drawing: a floor plan seen from above. A wheelchair user comes up a ramp from the street, goes through the front door and along the corridor, and is stopped at a narrow door. A person walking takes the front steps and reaches every room. A numbered marker shows an open platform edge where someone could fall.',
    R(20, 142, 600, 22, 'ns', 0) + T(560, 157, 'street', 'sm tm') +
    P('M60 134V24H460V134Z', 's') + P('M60 80H200M240 80H460M60 98H120M150 98H290M320 98H460M180 98V24M330 98V24M200 80V134', 'm') +
    R(220, 106, 60, 28, 'as', 0) + T(250, 124, 'platform', 'sm') +
    R(470, 120, 140, 14, 'f', 0) + T(540, 116, 'ramp 1 in 12', 'sm tm') +
    [0, 1, 2].map(i => L(90, 136 + i * 2, 130, 136 + i * 2, 'ml')).join('') + T(110, 134, 'steps', 'sm tm') +
    P('M600 150V127H470M470 127H340V112H300V89H160', 'b draw', 'pathLength="100"') + G('go', C(160, 89, 4, 'bf'), { x: 0, t: 3 }) +
    cross(150, 98, 7) + T(150, 116, 'door 760 mm', 'sm tm') +
    P('M110 150V112H150V89H100V60', 'a dash') + P('M150 89H380V60', 'a dash') +
    G('pulse', C(220, 120, 9, 'ws') + T(220, 124, '1', 'sm tb'), { d: 1.2 }) +
    T(560, 40, 'wheelchair route', 'sm', 'end') + L(568, 36, 600, 36, 'b') + T(560, 58, 'walking route', 'sm', 'end') + L(568, 54, 600, 54, 'a dash') +
    T(560, 76, 'stopped here', 'sm', 'end') + cross(584, 72, 6) + T(560, 94, 'fall hazard', 'sm', 'end') + C(584, 90, 7, 'ws')];

  W.about = ['Drawing: this site reads the building codes and logs their bugs in public. It is not affiliated with any government, code body or standards organization.',
    R(232, 30, 176, 104, 'as', 10) + big(256, 48, 1.25, doc(0, 0, 'Code', 46, 56, 'f')) + C(352, 78, 17, 's') + L(364, 91, 378, 106, 's') + bugi(352, 78, 1.1) +
    T(320, 150, 'An independent, open audit') + T(320, 163, 'every finding links to its source', 'sm tm') +
    big(52, 44, 1.5, civic(0, 0)) + T(73, 112, 'Governments') + P('M122 78h96', 'm dash') + cross(170, 78, 8) +
    R(506, 44, 70, 48, 'f', 4) + T(541, 74, '$', 'tb big') + T(541, 112, 'Standards bodies') + T(541, 125, 'and code bodies', 'sm tm') + P('M422 70h76', 'm dash') + cross(460, 70, 8) +
    T(170, 62, 'not affiliated', 'sm tm') + T(460, 54, 'not affiliated', 'sm tm')];

  W.mission = ['Drawing: three stages. Today, a pile of codes, by-laws and paid standards that people read, question and argue over. Next, each rule written once like software: what it applies to and the limit it sets. Last, a building model checked against those rules in seconds, with the same answer in every town.',
    // today: a pile of documents and two people asking each other
    big(24, 26, 1.1, doc(0, 0, '', 40, 50) + doc(22, 10, '', 40, 50, 'ws') + doc(44, 20, '$', 40, 50, 'as')) +
    person(52, 104) + person(122, 104) + G('pulse', P('M44 92h16v12h-9l-4 4v-4h-3z', 'as') + T(52, 101, '?'), { t: 3 }) + G('pulse', P('M114 92h16v12h-9l-4 4v-4h-3z', 'as') + T(122, 101, '?'), { t: 3, d: 1.5 }) +
    P('M64 112C80 124 100 100 112 112', 'm dash') +
    T(92, 146, 'Today') + T(92, 160, 'read, ask, argue, wait', 'sm tm') +
    P('M186 80h40', 'm dash') + P('M220 74l7 6l-7 6', 'm') + G('go', C(186, 80, 3, 'af'), { x: 36, t: 2 }) +
    // next: rules as software
    R(242, 22, 156, 108, 'f', 6) + T(260, 44, '{', 'big', 'start') + T(380, 120, '}', 'big', 'end') +
    T(270, 60, 'applies to: stairs in homes', 'sm', 'start') + T(270, 80, 'measure: rise of each step', 'sm', 'start') + T(270, 100, 'limit: 200 mm or less', 'sm', 'start') +
    T(320, 146, 'Written like software') + T(320, 160, 'one rule, one clear test', 'sm tm') +
    P('M414 80h40', 'm dash') + P('M448 74l7 6l-7 6', 'm') + G('go', C(414, 80, 3, 'af'), { x: 36, t: 2, d: 1 }) +
    // last: model checked, result in seconds
    P('M474 124V80L526 46L578 80V124Z', 'f') + R(516, 96, 20, 28, 's', 2) + R(486, 88, 18, 16, 's', 2) + R(548, 88, 18, 16, 's', 2) + L(466, 124, 600, 124, 'm') +
    G('pop', check(596, 54, 9), { d: 1.4, t: 5 }) + G('pop', check(612, 80, 7), { d: 1.8, t: 5 }) +
    T(536, 146, 'Checked in seconds') + T(536, 160, 'same answer in every town', 'sm tm')];

  W.notfound = ['Drawing: a link that leads to a page that is not there, next to the pages that do exist: Find your code, Bugs and What needs to change.',
    big(60, 40, 1.4, doc(0, 0, 'Link', 46, 56, 'f')) + P('M134 80h120', 'm dash') + cross(194, 80, 8) + T(194, 62, 'leads nowhere', 'sm tm') +
    R(262, 44, 70, 72, 'as', 6) + T(297, 90, '?', 'tb big') + T(297, 134, 'No page here') +
    P('M352 80h60', 'm') + P('M404 74l8 6-8 6', 'm') +
    R(424, 30, 170, 30, 'f', 6) + T(509, 50, 'Find your code') + R(424, 68, 170, 30, 'f', 6) + T(509, 88, 'Bugs') + R(424, 106, 170, 30, 'f', 6) + T(509, 126, 'What needs to change') +
    T(509, 154, 'pages that exist', 'sm tm')];

  W.zoning = ['Drawing: three lots on a street seen from above. A pin drops on the middle lot; dashed lines show how far the house must stay from the street and the neighbours, and a tag gives the zone and height limit read from the city\'s own map.',
    R(10, 132, 620, 24, 'ns', 0) + T(320, 148, 'street', 'sm tm') +
    R(30, 24, 180, 102, 'f', 2) + R(230, 24, 180, 102, 'as', 2) + R(430, 24, 180, 102, 'f', 2) +
    R(62, 44, 100, 50, 's', 2) + R(470, 40, 96, 56, 's', 2) +
    P('M248 34V104H392V34', 'm dash') +
    G('pop', R(262, 44, 116, 52, 's', 2), { d: .6, t: 6 }) +
    G('pop', L(320, 104, 320, 126, 's') + T(326, 120, 'front 4.5 m', 'sm', 'start') + L(230, 70, 248, 70, 's') + T(239, 64, '1.2 m', 'sm'), { d: 1.2, t: 6 }) +
    G('bob', P('M320 62s-11-10-11-19a11 11 0 0 1 22 0c0 9-11 19-11 19z', 'bf') + C(320, 43, 4, 'tk'), { t: 2 }) +
    G('pop', R(452, 100, 140, 26, 'f', 4) + T(522, 117, 'zone RS · 10.5 m high', 'sm'), { d: 1.8, t: 6 }) +
    T(120, 116, 'type an address', 'sm tm')];

  W.project = ['Drawing: an address pin on a lot, then a short list of answers, then a tag of project parameters that drops into a building model.',
    R(20, 40, 150, 92, 'f', 2) + R(62, 66, 66, 44, 's', 2) + G('bob', P('M95 78s-11-10-11-19a11 11 0 0 1 22 0c0 9-11 19-11 19z', 'bf') + C(95, 59, 4, 'tk'), { t: 2 }) + T(95, 150, 'the address', 'sm tm') +
    G('pop', L(180, 86, 226, 86, 's') + P('M220 80l8 6l-8 6', 's'), { d: .5, t: 6 }) +
    G('pop', R(236, 34, 150, 104, 'f', 4) + ['homes · 1', 'storeys · 2', 'footprint · 80 m²', 'sprinklers · no'].map((t, i) => T(248, 56 + i * 22, t, 'sm', 'start')).join(''), { d: .8, t: 6 }) + T(311, 150, 'five answers', 'sm tm') +
    G('pop', L(396, 86, 442, 86, 's') + P('M436 80l8 6l-8 6', 's'), { d: 1.3, t: 6 }) +
    G('pop', P('M470 132V78L530 44L590 78V132Z', 'as') + R(516, 96, 28, 36, 's', 2) + R(484, 60, 92, 22, 'f', 4) + T(530, 75, 'OB_ parameters', 'sm'), { d: 1.6, t: 6 }) + T(530, 150, 'in the model', 'sm tm')];

  W.dashboard = ['Drawing: the same three-storey building on three dates. On the first, three parts are marked; on the second, two; on the third, one. A line under the buildings carries the dates.',
    [0, 1, 2].map(i => { const x = 24 + i * 212, marks = [[[44, 0], [92, 1], [44, 2]], [[44, 0], [92, 1]], [[92, 1]]][i];
      return G('pop', R(x, 26, 160, 102, 'f', 0) + [0, 1, 2].map(f => L(x, 60 + f * 34, x + 160, 60 + f * 34, 's') + [0, 1, 2].map(w => R(x + 16 + w * 48, 34 + f * 34, 28, 18, 's', 0)).join('')).join('') +
        marks.map(([mx, f]) => R(x + mx + 20, 34 + f * 34, 28, 18, 'bf', 0)).join('') + P(`M${x - 8} 128H${x + 168}`, 's') + T(x + 80, 158, ['23 April', '21 May', '18 June'][i], 'sm tm'), { d: .2 + i * .6, t: 6 }) + C(x + 80, 142, 3, 'tk'); }).join('') + L(24, 142, 608, 142, 'm')];

  W.models = ['Drawing: three building models side by side, a house, a row of houses and an apartment block. Each has been checked: a tag under each says how many checks pass and how many fail.',
    R(10, 132, 620, 6, 'ns', 0) +
    G('pop', P('M40 132V78L100 44L160 78V132Z', 'f') + R(86, 96, 28, 36, 's', 2) + R(52, 92, 22, 20, 's', 2) + R(126, 92, 22, 20, 's', 2), { d: .2, t: 6 }) +
    G('pop', P('M230 132V70L262 50L294 70L326 50L358 70L390 50L422 70V132Z', 'as') + R(248, 100, 20, 32, 's', 2) + R(312, 100, 20, 32, 's', 2) + R(376, 100, 20, 32, 's', 2), { d: .7, t: 6 }) +
    G('pop', R(480, 30, 120, 102, 'f', 2) + R(494, 44, 22, 18, 's', 2) + R(529, 44, 22, 18, 's', 2) + R(564, 44, 22, 18, 's', 2) + R(494, 74, 22, 18, 's', 2) + R(529, 74, 22, 18, 's', 2) + R(564, 74, 22, 18, 's', 2) + R(529, 104, 22, 28, 's', 2), { d: 1.2, t: 6 }) +
    G('pop', T(100, 156, '73 pass', 'sm') + T(326, 156, '3 to fix', 'sm') + T(540, 156, 'turn it in 3D', 'sm tm'), { d: 1.8, t: 6 })];

  W.scoreboard = ['Drawing: six small houses, each beside a bar. Part of each bar is filled for the checks that pass, part is dashed for what the model does not say, and two bars end with a short piece for a check that fails.',
    [0, 1, 2, 3, 4, 5].map(i => { const x = i < 3 ? 14 : 334, y = 22 + (i % 3) * 46, ok = [120, 86, 104, 132, 70, 96][i], no = [0, 16, 0, 0, 12, 0][i], end = 226;
      return P(`M${x} ${y + 26}V${y + 10}L${x + 17} ${y}L${x + 34} ${y + 10}V${y + 26}Z`, i % 2 ? 'as' : 's') + R(x + 13, y + 15, 8, 11, 'f', 1) +
        G('pop', R(x + 48, y + 8, ok, 14, 'as', 2), { d: .2 + i * .2, t: 6 }) + P(`M${x + 48 + ok + no} ${y + 8}H${x + 48 + end}V${y + 22}H${x + 48 + ok + no}`, 'm dash') +
        (no ? G('pop', R(x + 48 + ok, y + 8, no, 14, 'bf', 1), { d: .5 + i * .2, t: 6 }) : ''); }).join('') +
    T(320, 162, 'filled: passes · dashed: the model does not say · short piece: fails', 'sm tm')];

  W.permit = ['Drawing: a section through a house with a basement, two stairs, a guard and a smoke alarm on each ceiling. The model goes into the checker and, in a few milliseconds, each part comes back as pass or fail with the article it comes from.',
    // section: slabs (heavy), walls, roof, ground line; level markers on the right
    P('M44 146H236M44 110H236M44 74H236M44 40H236', 's') + P('M48 146V40M232 146V40', 's') + P('M36 40L140 12L244 40', 's') +
    P('M8 110H44M236 110H262', 'm') + [0, 1, 2, 3, 4].map(i => L(10 + i * 7, 116, 16 + i * 7, 110, 'ml')).join('') +
    [[74, 'Upper', '+2 660'], [110, 'Ground', '±0'], [146, 'Basement', '−2 660']].map(([y, n, e]) => P(`M240 ${y}l5 -5h-10z`, 'f') + T(250, y - 1, n + ' ' + e, 'sm', 'start')).join('') +
    // stairs: basement to ground, ground to upper
    P('M70 146' + Array.from({ length: 6 }, () => 'v-6h8').join(''), 's') + P('M130 110' + Array.from({ length: 6 }, () => 'v-6h8').join(''), 's') +
    L(178, 74, 178, 62, 's') + L(178, 62, 214, 62, 's') + [184, 190, 196, 202, 208].map(x => L(x, 62, x, 74, 'ml')).join('') +
    // smoke alarms on the ceilings
    [[110, 113], [200, 113], [100, 77], [204, 77], [90, 43], [180, 43]].map(([x, y], i) => G('blink', C(x, y + 3, 3.4, 'ws') , { d: i * .25 })).join('') +
    T(140, 164, 'Section through the model', 'sm tm') +
    P('M300 84h48', 'm dash') + P('M342 78l7 6l-7 6', 'm') + G('go', C(300, 84, 3, 'af'), { x: 44, t: 1.6 }) +
    // stopwatch
    C(386, 86, 22, 'as') + L(386, 64, 386, 58, 's') + R(380, 54, 12, 5, 'f', 1) + G('spin', L(386, 86, 386, 70, 's') + L(386, 86, 386, 102, 'hide'), { t: 2 }) + T(386, 126, 'a few milliseconds', 'sm') +
    P('M420 84h40', 'm dash') + P('M454 78l7 6l-7 6', 'm') + G('go', C(420, 84, 3, 'af'), { x: 36, t: 1.6, d: .8 }) +
    R(472, 22, 150, 124, 'f', 4) + T(547, 40, 'Result') + L(484, 46, 610, 46, 'm') +
    [['Stairs', '9.8.4.', 'ok'], ['Guards', '9.8.8.', 'ok'], ['Smoke alarms', '9.10.19.', 'no'], ['Bedroom windows', '9.9.10.', 'ok']].map(([n, a, r], i) => { const y = 64 + i * 21;
      return T(484, y + 3, n, 'sm', 'start') + T(484, y + 12, a, 'sm tm', 'start') + G('pop', r === 'ok' ? check(600, y + 2, 6.5) : cross(600, y + 2, 6.5), { d: .5 + i * .35 }); }).join('')];

  function svg(key) {
    const wide = W[key], e = wide || S[key];
    if (!e) return '';
    return `<svg class="art${wide ? ' wide' : ''}" viewBox="0 0 ${wide ? '640 170' : '160 110'}" role="img" aria-label="${escA(e[0])}"><title>${e[0].replace(/&/g, '&amp;')}</title>${e[1]}</svg>`;
  }
  // pause drawings that are off screen
  const io = 'IntersectionObserver' in window ? new IntersectionObserver(es => es.forEach(e => e.target.classList.toggle('paused', !e.isIntersecting)), { rootMargin: '80px' }) : null;
  function watch(root) { if (io) (root || document).querySelectorAll('svg.art').forEach(s => io.observe(s)); }
  function fill(root) {
    (root || document).querySelectorAll('[data-art]').forEach(el => { if (!el.firstChild) el.innerHTML = svg(el.dataset.art); zoomable(el); });
    watch(root);
  }
  // Phone: a wide drawing shrinks to half size and its labels get too small to read. A button on the drawing opens it
  // large, on its own screen, where it can be dragged sideways. The button only shows on narrow screens (style.css).
  let dlg = null;
  function enlarge(el) {
    if (!dlg) {
      dlg = document.createElement('dialog'); dlg.className = 'art-dlg';
      dlg.innerHTML = '<div class="art-dlg-bar"><div><p></p><small>Drag sideways to see all of it.</small></div><button type="button" class="btn ghost">Close</button></div><div class="art-dlg-pan" tabindex="0"></div>';
      dlg.querySelector('button').addEventListener('click', () => dlg.close());
      dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); });
      document.body.appendChild(dlg);
    }
    const src = el.querySelector('svg.art');
    dlg.querySelector('p').textContent = src.getAttribute('aria-label') || '';
    dlg.querySelector('.art-dlg-pan').innerHTML = src.outerHTML.replace('class="art wide', 'class="art wide big-view');
    dlg.showModal(); dlg.querySelector('.art-dlg-pan').scrollLeft = 0;
  }
  function zoomable(el) {
    if (!el.querySelector(':scope > svg.art.wide') || el.querySelector('.art-zoom') || !window.HTMLDialogElement) return;
    el.classList.add('art-box');
    const b = document.createElement('button'); b.type = 'button'; b.className = 'art-zoom'; b.setAttribute('aria-label', 'Enlarge this drawing');
    b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 4H4v5M15 4h5v5M9 20H4v-5M15 20h5v-5"/></svg>';
    b.addEventListener('click', () => enlarge(el));
    el.appendChild(b);
  }
  window.BCArt = { svg, fill, watch, has: k => !!(S[k] || W[k]), keys: () => Object.keys(S), wideKeys: () => Object.keys(W) };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => fill()); else fill();
})();

// Small flag for a jurisdiction code: 'CA' or a province or territory code. Pictures are in assets/flags (Wikimedia Commons, public domain).
window.BCFlag = (code, name) => { const c = String(code || '').toLowerCase(), w = { ab: 96, bc: 80, ca: 96, mb: 96, nb: 77, nl: 96, ns: 96, nt: 96, nu: 86, on: 96, pe: 72, qc: 72, sk: 96, yt: 96 }[c]; return w ? `<img class="flag" src="assets/flags/${c}.png" alt="${name ? '' : c === 'ca' ? 'Canada' : ''}" width="${w}" height="48">` : ''; };
