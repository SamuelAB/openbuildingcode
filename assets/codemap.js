/* The code map: every Article of the National Building Code 2020 as one box, sized by its length,
   grouped by Part and Section, coloured by status. Like the progress maps of software decompilation projects.
   Data: data/code/codemap.json (built by tools/build_codemap.py). */
(async function () {
  const NBC = await fetch('data/code/codemap.json').then(r => r.json());
  let M = NBC;  // the code on screen: the Building Code, or the Fire, Plumbing or Energy code
  const CODES = [{id: 'NBC', name: 'Building', full: 'National Building Code 2020'}, {id: 'NFC', name: 'Fire', full: 'National Fire Code 2020'},
    {id: 'NPC', name: 'Plumbing', full: 'National Plumbing Code 2020'}, {id: 'NECB', name: 'Energy', full: 'National Energy Code for Buildings 2020'}];
  const loaded = {NBC};
  const nbcStd = Object.fromEntries(NBC.standards.map(s => [`${s.p} ${s.n}`, s]));
  // a publisher whose every standard in the Building Code list has the same access (all sold, all free...) likely treats its other editions the same way
  const pubAcc = {}; for (const s of NBC.standards) (pubAcc[s.p] = pubAcc[s.p] || new Set()).add(s.a);
  // another national code: same shape as the Building Code; its standards are joined to our checked list where the same edition appears
  function asMap(D) {
    const idx = {}, standards = [], std = {};
    for (const [k, names] of Object.entries(D.standards || {})) std[k] = names.map(nm => {
      if (!(nm in idx)) { const doc = (D.documents || {})[nm] || {}, j = nbcStd[nm]; idx[nm] = standards.length;
        const pa = pubAcc[doc.publisher], g = pa && pa.size === 1 ? [...pa][0] : 'unk';
        standards.push(j ? {...j} : {n: doc.number || nm, p: doc.publisher || '', a: g, guess: g !== 'unk', cad: null, t: doc.title || ''}); }
      return idx[nm]; });
    return {...D, clear: D.clear || {}, rules: D.rules || {}, bugs: D.bugs || {}, bug_sections: {}, standards, std, codes: [], towns: [], subjects: {}};
  }
  async function useCode(id) {
    if (!loaded[id]) loaded[id] = asMap(await fetch(`data/code/codemap-${id}.json`).then(r => r.json()));
    M = loaded[id]; code = id; byKey = Object.fromEntries(M.articles.map(a => [`${a.d}|${a.a}`, a])); views = makeViews();
    if (!views.some(v => v.id === cur)) cur = 'clear';
  }
  let towns = null;  // every read town by-law, loaded the first time a town is picked
  const loadTowns = async () => towns || (towns = Object.fromEntries((await fetch('data/code/codemap-towns.json').then(r => r.json())).towns.map(t => [t.code, t])));
  const PROV = {QC: 'Quebec', NL: 'Newfoundland and Labrador', ON: 'Ontario', NS: 'Nova Scotia', NB: 'New Brunswick', BC: 'British Columbia', AB: 'Alberta', SK: 'Saskatchewan', MB: 'Manitoba', PE: 'Prince Edward Island'};
  const $ = s => document.querySelector(s);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
  const fmt = n => n.toLocaleString('en-CA').replace(/,/g, ' ');
  const money = n => 'CA$' + fmt(Math.round(n));
  const VIEWS = {
    clear: {legend: [['auto', 'Rewritten and checked automatically on 3D models'], ['done', 'Rewritten in plain words'], ['bug', 'Rewritten, and we found a bug in the original'], ['todo', 'Not rewritten yet']]},
    drawn: {legend: [['dall', 'Every rule of the Article is drawn'], ['dsome', 'Some of its rules are drawn'], ['dnone', 'Rewritten, not drawn'], ['todo', 'Not rewritten yet']]},
    paid: {legend: [['spaid', 'Needs at least one standard you have to buy'], ['sview', 'Free to read on screen only (no copy to keep)'], ['sfree', 'Only free standards'], ['sunk', 'Cites a standard whose access we have not checked yet'], ['snone', 'Cites no standard']]},
    town: {legend: [['ttight', 'The by-law sets a stricter or different rule on this subject'], ['trepeat', 'The by-law repeats or adds to the code on this subject'], ['added', 'Only in the by-law: the code has no rule on it'], ['prov', 'Changed by the province, not the town'], ['same', 'Same as the national code']]},
    place: {legend: [['changed', 'Changed by this place'], ['added', 'Added by this place (not in the national code)'], ['removed', 'Removed or revoked by this place'], ['edition', 'Different because it uses another national edition'], ['minor', 'Wording only'], ['same', 'Same as the national code'], ['out', 'Not compared']]}
  };
  const makeViews = () => [{id: 'clear', name: 'Clear Code rewrite', group: 'Our rewrite'}, ...(!M.code && Object.keys(M.clear).length && window.BKArt ? [{id: 'drawn', name: 'Clear Code drawings', group: 'Our rewrite'}] : []), {id: 'paid', name: 'Paid standards', group: 'Mandatory standards'},
    ...M.codes.map(c => ({id: c.code, name: c.name, group: c.kind === 'edition' ? 'National editions' : c.kind === 'city' ? 'Cities' : 'Provinces and territories', c})),
    ...(M.towns || []).map(t => ({id: t.code, name: t.name, group: 'Towns', town: t}))];
  let views = makeViews(), code = 'NBC';
  const vkind = id => id === 'clear' || id === 'paid' || id === 'drawn' ? id : id.startsWith('T-') ? 'town' : 'place';
  const ACCESS = {free: 'Free', view: 'Free to view', paid: 'Paid'};
  // the standards an Article makes mandatory, and the worst access among them
  const stdOf = k => (M.std[k] || []).map(n => M.standards[n]);
  const stdStatus = k => { const a = stdOf(k).map(s => s.a); return a.includes('paid') ? 'spaid' : a.includes('view') ? 'sview' : a.includes('unk') ? 'sunk' : a.length ? 'sfree' : 'snone'; };
  const Q = new URLSearchParams(location.search);
  let cur = Q.get('v') || 'clear';
  // a town view: the national Articles its by-law touches, by subject, and boxes of their own for what the code does not cover
  let townMap = {}, townExtra = [];
  function prepTown(view) {
    townMap = {}; townExtra = [];
    if (!view || !view.town || !towns) return;
    const T = towns[view.id]; if (!T) return;
    for (const [sid, [v, art]] of Object.entries(T.sets)) {
      const S = M.subjects[sid] || {t: sid, r: 'outside', arts: []};
      if (S.r === 'outside' || !S.arts.length) { townExtra.push({d: 'L', a: sid, s: 'subjects', t: S.t, w: 60, added: true, town: {sid, v, art, r: 'outside'}}); continue; }
      for (const k of S.arts) (townMap[k] = townMap[k] || []).push({sid, t: S.t, r: S.r, v, art});
    }
    T.other.forEach(([v, art], i) => townExtra.push({d: 'L', a: 'o' + i, s: 'other', t: v.length > 70 ? v.slice(0, 68) + '…' : v, w: 40, added: true, town: {sid: '', v, art, r: 'other'}}));
  }
  const LPARTS = {'L-x': 'Only in the town by-law'}, LSECS = {'L|subjects': 'Subjects the code does not cover', 'L|other': 'Other rules in the by-law'};
  let sel = '', added = {};  // the open Article ("B|9.8.4.1.") and the Articles the current place added

  const squarify = BCTreemap.squarify;

  // ---- hierarchy: Part > Section > Article
  function tree(view) {
    const extra = view.c && view.c.added ? view.c.added.map(a => ({...a, w: 60, added: true, s: a.a.split('.').slice(0, 2).join('.')})) : view.town ? townExtra : [];
    const parts = {};
    for (const a of [...M.articles, ...extra]) {
      const pk = a.d === 'L' ? 'L-x' : `${a.d}-${a.a.split('.')[0]}`; if (!partName(pk)) continue;
      const p = parts[pk] = parts[pk] || {k: pk, secs: {}}; const sk = `${a.d}|${a.s}`;
      (p.secs[sk] = p.secs[sk] || {k: sk, arts: []}).arts.push(a);
    }
    return Object.values(parts).map(p => ({...p, secs: Object.values(p.secs).map(s => ({...s, v: s.arts.reduce((t, a) => t + a.w, 0)})).sort((a, b) => b.v - a.v)}))
      .map(p => ({...p, v: p.secs.reduce((t, s) => t + s.v, 0)})).sort((a, b) => b.v - a.v);
  }
  // the book volume a rule is read in, from the Article it rewrites
  const volOf = (id, k) => { const [d, num] = k.split('|'), p = num.split('.')[0]; if (code !== 'NBC') return code.toLowerCase(); return id.startsWith('p3-') ? '3' : d === 'A' ? 'a' : d === 'C' || p === '1' ? 'general' : p === '7' || p === '8' ? '7-8' : p; };
  const bookUrl = (id, k) => { const v = volOf(id, k); return `book.html${v === '9' ? '' : '?part=' + v}#r-${esc(id)}`; };
  const rulesOf = k => M.rules[k] || (M.clear[k] ? [M.clear[k].id] : []);
  function status(view, a) {
    const k = `${a.d}|${a.a}`;
    if (view.id === 'clear') return M.clear[k] ? M.clear[k].s : 'todo';
    if (view.id === 'drawn') { const r = rulesOf(k), n = r.filter(id => BKArt.has(id)).length; return !r.length ? 'todo' : n === r.length ? 'dall' : n ? 'dsome' : 'dnone'; }
    if (view.id === 'paid') return a.added ? 'snone' : stdStatus(k);
    if (a.added) return 'added';
    if (view.town) {
      const t = townMap[k]; if (t) return t.some(x => x.r === 'tightens') ? 'ttight' : 'trepeat';
      const pc = M.codes.find(c => c.code === view.town.prov), ps = pc && pc.status[k];
      return ps && ps !== 'minor' ? 'prov' : 'same';
    }
    if (view.c.scope && `${a.d}-${a.a.split('.')[0]}` !== view.c.scope) return 'out';
    return view.c.status[k] || 'same';
  }

  function render() {
    const view = views.find(v => v.id === cur), W = 1200, H = 760, HEAD = 15;
    const codeBar = `<div class="cm-vgroup cm-codes"><span>Which code</span>${CODES.map(c => `<button type="button" data-code="${c.id}" aria-pressed="${c.id === code}" title="${esc(c.full)}">${esc(c.name)}</button>`).join('')}</div>`;
    const tv = views.filter(v => v.town), provs = [...new Set(tv.map(v => v.town.prov))];
    const townBar = tv.length ? `<div class="cm-vgroup"><span>Towns (${fmt(tv.length)} by-laws read)</span><label class="cm-town"><span class="cm-live">Pick a town</span><select id="cm-town"><option value="">Pick a town to see what its by-law adds…</option>${provs.map(p => `<optgroup label="${esc(PROV[p] || p)}">${tv.filter(v => v.town.prov === p).map(v => `<option value="${v.id}"${v.id === cur ? ' selected' : ''}>${esc(v.name)}</option>`).join('')}</optgroup>`).join('')}</select></label></div>` : '';
    $('#cm-views').innerHTML = codeBar + [...new Set(views.filter(v => !v.town).map(v => v.group))].map(g => `<div class="cm-vgroup"><span>${g}</span>${views.filter(v => v.group === g).map(v => `<button type="button" data-v="${v.id}" aria-pressed="${v.id === cur}">${esc(v.name)}</button>`).join('')}</div>`).join('') + townBar;
    if (view.town) prepTown(view);
    const T = tree(view), counts = {}, wcount = {}; added = {};
    let svg = '';
    for (const p of squarify(T, 0, 0, W, H)) {
      svg += `<g class="cm-part"><rect class="cm-pbox" x="${p.x}" y="${p.y}" width="${p.w}" height="${p.h}"/>`;
      const showHead = p.h > HEAD * 2 && p.w > 40;
      for (const s of squarify(p.secs, p.x + 1, p.y + (showHead ? HEAD : 1), p.w - 2, p.h - (showHead ? HEAD + 1 : 2))) {
        const sh = s.h > 30 && s.w > 60 ? 11 : 0;
        svg += `<rect class="cm-sbox" x="${s.x}" y="${s.y}" width="${s.w}" height="${s.h}"/>`;
        for (const a of squarify(s.arts.map(a => ({...a, v: a.w})).sort((x, y) => artCmp(x.a, y.a)), s.x + 1, s.y + 1 + sh, s.w - 2, s.h - 2 - sh)) {
          const st = status(view, a); counts[st] = (counts[st] || 0) + 1; wcount[st] = (wcount[st] || 0) + a.w;
          const ak = `${a.d}|${a.a}`; if (a.added) added[ak] = a;
          svg += `<rect class="cm-a ${st}${ak === sel ? ' sel' : ''}" x="${(a.x + .4).toFixed(1)}" y="${(a.y + .4).toFixed(1)}" width="${Math.max(.3, a.w - .8).toFixed(1)}" height="${Math.max(.3, a.h - .8).toFixed(1)}" data-k="${a.d}|${a.a}" data-t="${esc(a.t)}" data-s="${st}"/>`;
        }
        if (sh) svg += `<text class="cm-st" x="${s.x + 3}" y="${s.y + 9}">${esc(clip(LSECS[s.k] || `${s.k.split('|')[1]} ${M.sections[s.k] || ''}`, s.w))}</text>`;
      }
      if (showHead) svg += `<text class="cm-pt" x="${p.x + 4}" y="${p.y + 11}">${esc(clip(p.k === 'L-x' ? `${partName(p.k)} · ${fmt(p.secs.reduce((t, s) => t + s.arts.length, 0))} rules` : `${p.k.startsWith('B-') ? 'Part ' + p.k.slice(2) : 'Division ' + p.k[0] + ', Part ' + p.k.slice(2)} · ${M.parts[p.k]} · ${pctOf(p, view)}`, p.w))}</text>`;
      svg += '</g>';
    }
    $('#cm-map').innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="application" tabindex="0" aria-label="Map of every Article of the ${esc(codeName())}, coloured by status. Use the arrow keys to move from one Article to the next; the details show below the map." aria-describedby="cm-help">${svg}</svg>`;
    const all = Object.values(counts).reduce((a, b) => a + b, 0);
    if (view.id === 'clear') {
      const done = (counts.auto || 0) + (counts.done || 0) + (counts.bug || 0), dw = (wcount.auto || 0) + (wcount.done || 0) + (wcount.bug || 0), tw = Object.values(wcount).reduce((a, b) => a + b, 0);
      $('#cm-head').innerHTML = code !== 'NBC' ? `<b>${(100 * dw / tw).toFixed(1)}% of the ${esc(codeName())} rewritten in plain words: ${fmt(done)} of ${fmt(all)} Articles</b><span>${fmt(counts.bug || 0)} with a bug found in the original · ${fmt(counts.todo || 0)} still to rewrite. <a href="book.html?part=${code.toLowerCase()}">Read it in the Clear Code book</a>.</span>`
        : `<b>${(100 * dw / tw).toFixed(1)}% of the national building code rewritten in plain words: ${fmt(done)} of ${fmt(all)} Articles</b><span>${fmt(counts.auto || 0)} checked automatically on 3D models · ${fmt(counts.bug || 0)} with a bug found in the original · ${fmt(counts.todo || 0)} still to rewrite. ${partProgress()}</span>`;
    } else if (view.id === 'drawn') {
      const ids = new Set(Object.keys(byKey).flatMap(rulesOf)), n = [...ids].filter(id => BKArt.has(id)).length;
      $('#cm-head').innerHTML = `<b>${fmt(n)} of ${fmt(ids.size)} Clear Code rules drawn</b><span>${fmt(counts.dall || 0)} Articles fully drawn · ${fmt(counts.dsome || 0)} partly · ${fmt(counts.dnone || 0)} rewritten but not drawn · ${fmt(counts.todo || 0)} not rewritten. Click a box to see its drawings.</span>`;
    } else if (view.id === 'paid') {
      const paid = new Set(), view_ = new Set(), unk = new Set(); let nPaid = 0, nView = 0, nFree = 0, nUnk = 0;
      for (const a of M.articles) { const k = `${a.d}|${a.a}`, st = stdStatus(k);
        if (st === 'spaid') nPaid++; else if (st === 'sview') nView++; else if (st === 'sfree') nFree++; else if (st === 'sunk') nUnk++;
        for (const s of stdOf(k)) if (s.a === 'paid') paid.add(s); else if (s.a === 'view') view_.add(s); else if (s.a === 'unk') unk.add(s); }
      if (code !== 'NBC') {
        $('#cm-head').innerHTML = `<b>${esc(codeName())}: ${fmt(nPaid + nView + nFree + nUnk)} of ${fmt(M.articles.length)} Articles make you follow an outside standard</b><span>They cite ${fmt(Object.keys(M.documents || {}).length)} documents: ${fmt(paid.size)} you have to buy, ${fmt(view_.size)} free to read on screen only, ${fmt(unk.size)} not checked yet. Where the Building Code cites the same edition we use our checked access and price; otherwise we go by the publisher when every standard of theirs we checked has the same access (for example, CSA sells all of them). Counts the rules; explanatory notes are not law. <a href="standards.html">Building Code standards and prices</a>.</span>`;
        return legend(view, counts);
      }
      const priced = [...paid].filter(s => s.cad != null), cost = priced.reduce((t, s) => t + s.cad, 0), nop = paid.size - priced.length;
      $('#cm-head').innerHTML = `<b>${fmt(nPaid)} of ${fmt(M.articles.length)} Articles make you follow a standard you have to buy</b><span>They point to ${fmt(paid.size)} different paid standards. Buying one copy of each costs about ${money(cost)}${nop ? `, plus ${fmt(nop)} with no published price` : ''}. ${fmt(nView)} more Articles only need standards you can read on screen for free, and ${fmt(nFree)} only free ones. Counts the rules of Division B; explanatory notes are not law. <a href="standards.html">All mandatory standards and prices</a>.</span>`;
    } else if (view.town) {
      $('#cm-head').innerHTML = townHead(view, counts);
    } else {
      const c = view.c, diff = (counts.changed || 0) + (counts.removed || 0), ed = counts.edition || 0;
      $('#cm-head').innerHTML = `<b>${esc(c.name)}: ${fmt(diff)} national Articles changed or removed, ${fmt(counts.added || 0)} added${ed ? `, ${fmt(ed)} different through another national edition` : ''}</b><span>${esc(c.label)}. ${c.how === 'diff' ? 'Compared Article by Article with the national code 2020.' : 'Read from the amendment list; a change to a whole Section counts every Article in it, a change to one Sentence counts its Article.'}${c.scope ? ' Only Part 9 was compared.' : ''} <a href="diff.html">Details in Compare codes</a>.</span>`;
    }
    legend(view, counts);
  }
  const legend = (view, counts) => { $('#cm-legend').innerHTML = VIEWS[vkind(view.id)].legend.filter(([k]) => counts[k] || view.id === 'clear' || (view.id === 'paid' && (k !== 'sunk' || code !== 'NBC'))).map(([k, t]) => `<span><i class="cm-a ${k}"></i>${t} <b>${fmt(counts[k] || 0)}</b></span>`).join(''); };
  // which Parts are finished and which are under way, straight from the rewrite data
  function partProgress() {
    const P = {};
    for (const a of M.articles) { const pk = `${a.d}-${a.a.split('.')[0]}`, p = P[pk] = P[pk] || {n: 0, d: 0}; p.n++; if (M.clear[`${a.d}|${a.a}`]) p.d++; }
    const nm = pk => pk.startsWith('B-') ? `Part ${pk.slice(2)} (${M.parts[pk].toLowerCase()})` : `Division ${pk[0]} Part ${pk.slice(2)}`;
    const full = Object.keys(P).filter(k => P[k].d === P[k].n), part = Object.keys(P).filter(k => P[k].d && P[k].d < P[k].n);
    return [full.length ? `Done: ${full.map(nm).join(', ')}.` : '', part.length ? `Under way: ${part.map(k => `${nm(k)} ${Math.floor(100 * P[k].d / P[k].n)}%`).join(', ')}.` : ''].join(' ');
  }
  const VOLNAME = {'9': 'Part 9 book', '3': 'Part 3 book', a: 'Division A book', general: 'General rules book', '2': 'Part 2 book', '4': 'Part 4 book', '5': 'Part 5 book', '6': 'Part 6 book', '7-8': 'Parts 7 and 8 book'};
  const codeName = () => CODES.find(c => c.id === code).full;
  const partName = pk => LPARTS[pk] || M.parts[pk];
  function townHead(view, counts) {
    const T = towns && towns[view.id]; if (!T) return `<b>${esc(view.name)}</b><span>Loading the by-law…</span>`;
    const n = Object.keys(T.sets).length, inCode = Object.keys(T.sets).filter(s => (M.subjects[s] || {}).r && M.subjects[s].r !== 'outside' && M.subjects[s].arts.length).length;
    const tight = Object.keys(T.sets).filter(s => (M.subjects[s] || {}).r === 'tightens').length;
    return `<b>${esc(T.name)} (${esc(PROV[T.prov] || T.prov)}): the by-law sets ${fmt(n)} of our ${fmt(Object.keys(M.subjects).length - 2)} subjects. ${fmt(inCode)} land on ${fmt((counts.ttight || 0) + (counts.trepeat || 0))} national Articles, ${fmt(n - inCode)} are outside the code${T.other.length ? `, plus ${fmt(T.other.length)} other rules` : ''}</b><span><a href="${esc(T.url)}" rel="noopener">${esc(T.title)}</a>${T.read === 'part' ? ' (only partly read so far)' : ''}. ${T.edition ? 'Code edition: ' + esc(T.edition) + '. ' : ''}${tight ? `${fmt(tight)} subjects where towns usually ask more than the code. ` : ''}Boxes in purple are changes by the province. <a href="local-rules.html">All towns, subject by subject</a>.</span>`;
  }
  const clip = (t, w) => t.length * 6 > w - 6 ? t.slice(0, Math.max(0, Math.floor((w - 6) / 6) - 1)) + (w > 30 ? '…' : '') : t;
  const artCmp = (a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < 4; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0); return 0; };
  function pctOf(p, view) {
    let n = 0, t = 0;
    for (const s of p.secs) for (const a of s.arts) { const st = status(view, a); t++; if (view.id === 'clear' ? st !== 'todo' : ['changed', 'removed', 'added', 'edition', 'ttight', 'trepeat'].includes(st)) n++; }
    if (view.id === 'drawn') { n = 0; for (const s of p.secs) for (const a of s.arts) if (status(view, a) === 'dall') n++; return `${Math.round(100 * n / t)}% drawn`; }
    if (view.id === 'paid') { n = 0; for (const s of p.secs) for (const a of s.arts) if (status(view, a) === 'spaid') n++; return `${Math.round(100 * n / t)}% need a paid standard`; }
    if (view.town) return n ? `${fmt(n)} touched by the by-law` : 'not touched';
    return view.id === 'clear' ? `${Math.round(100 * n / t)}% rewritten` : st0(view, p) ? 'not compared' : `${Math.round(100 * n / t)}% different`;
  }
  const st0 = (view, p) => view.c && view.c.scope && view.c.scope !== p.k;

  // ---- interaction
  const tip = $('#cm-tip'), det = $('#cm-detail');
  const SNAME = Object.fromEntries([...VIEWS.clear.legend, ...VIEWS.drawn.legend, ...VIEWS.paid.legend, ...VIEWS.place.legend, ...VIEWS.town.legend]);
  let byKey = Object.fromEntries(M.articles.map(a => [`${a.d}|${a.a}`, a]));
  const inOrder = () => [...M.articles, ...Object.values(added)].sort((x, y) => x.d.localeCompare(y.d) || artCmp(x.a, y.a)).map(a => `${a.d}|${a.a}`);
  const artName = k => { const [d, a] = k.split('|'); return d === 'L' ? 'Town by-law' : `${d === 'B' ? '' : 'Division ' + d + ', '}Article ${a}`; };
  let issues = null;  // bug titles, loaded the first time a box with bugs is opened
  const loadIssues = () => issues || (issues = fetch('data/issues.json').then(r => r.json()).then(d => Object.fromEntries(d.issues.map(i => [i.id, i.title]))).catch(() => ({})));

  $('#cm-map').addEventListener('mousemove', e => {
    const r = e.target.closest('.cm-a'); if (!r) { tip.hidden = true; return; }
    tip.innerHTML = `<b>${artName(r.dataset.k)}</b> ${esc(r.dataset.t)}<br><span>${SNAME[r.dataset.s]}</span><br><i>Click for details</i>`;
    tip.hidden = false; const box = $('#cm-map').getBoundingClientRect();
    tip.style.left = Math.min(e.clientX - box.left + 14, box.width - 260) + 'px'; tip.style.top = (e.clientY - box.top + 14) + 'px';
  });
  $('#cm-map').addEventListener('mouseleave', () => { tip.hidden = true; });
  $('#cm-map').addEventListener('click', e => { const r = e.target.closest('.cm-a'); if (r) open(r.dataset.k, true); });
  $('#cm-map').addEventListener('keydown', e => {
    const step = {ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1, PageDown: 10, PageUp: -10}[e.key];
    if (step) { e.preventDefault(); const o = inOrder(); let i = o.indexOf(sel); i = i < 0 ? (step > 0 ? 0 : o.length - 1) : Math.max(0, Math.min(o.length - 1, i + step)); open(o[i], false); }
    else if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); const o = inOrder(); open(o[e.key === 'Home' ? 0 : o.length - 1], false); }
    else if (e.key === 'Enter' && sel) { e.preventDefault(); det.querySelector('h2').focus(); }
    else if (e.key === 'Escape' && sel) close();
  });
  const setUrl = () => { const q = new URLSearchParams(); if (code !== 'NBC') q.set('code', code); if (cur !== 'clear') q.set('v', cur);
    history.replaceState(null, '', location.pathname + (q.toString() ? '?' + q : '') + (sel ? '#a=' + sel : '')); };
  async function show(v) {
    cur = v; const view = views.find(x => x.id === cur);
    if (view && view.town && !towns) { render(); await loadTowns(); }
    if (sel && !(byKey[sel])) close();
    setUrl(); render(); if (sel) open(sel, false);
  }
  $('#cm-views').addEventListener('click', async e => {
    const c = e.target.closest('button[data-code]');
    if (c) { if (c.dataset.code === code) return; if (sel) close(); await useCode(c.dataset.code); return show(cur); }
    const b = e.target.closest('button[data-v]'); if (b) show(b.dataset.v);
  });
  $('#cm-views').addEventListener('change', e => { if (e.target.id === 'cm-town') show(e.target.value || 'clear'); });
  $('#cm-go').addEventListener('submit', e => {
    e.preventDefault(); const q = $('#cm-q').value.trim().replace(/^(article|art\.?)\s*/i, ''), m = q.match(/^(?:([ABC])[\s|,-]*)?(\d+\.\d+\.\d+\.\d+)\.?/i);
    const msg = $('#cm-go-msg');
    if (!m) { msg.textContent = 'Type an Article number with four parts, like 9.8.4.1.'; return; }
    const a = m[2] + '.', d = m[1] ? m[1].toUpperCase() : ['B', 'A', 'C'].find(x => byKey[`${x}|${a}`] || added[`${x}|${a}`]);
    if (!d || !(byKey[`${d}|${a}`] || added[`${d}|${a}`])) { msg.textContent = `There is no Article ${a} in this map.`; return; }
    msg.textContent = ''; open(`${d}|${a}`, true);
  });

  function open(k, focus) {
    const a = byKey[k] || added[k]; if (!a) return close();
    sel = k;
    const [qd, qa] = k.split('|'); if (qd !== 'L') { $('#cm-q').value = (qd === 'B' ? '' : qd + ' ') + qa.replace(/\.$/, ''); $('#cm-go-msg').textContent = ''; }
    document.querySelectorAll('.cm-a.sel').forEach(r => r.classList.remove('sel'));
    const rect = document.querySelector(`.cm-a[data-k="${CSS.escape(k)}"]`); if (rect) rect.classList.add('sel');
    const view = views.find(v => v.id === cur), st = status(view, a), [d, num] = k.split('|'), pk = `${d}-${num.split('.')[0]}`;
    if (a.town) return openTown(k, a, view, st, focus);
    const secNum = num.split('.').slice(0, 2).join('.'), subNum = num.split('.').slice(0, 3).join('.');
    const rules = rulesOf(k), bugs = M.bugs[k] || [];
    const secBugs = [...new Set([...(M.bug_sections[`${d}|${secNum}`] || []), ...(M.bug_sections[`${d}|${subNum}`] || [])])].filter(b => !bugs.includes(b));
    const stds = a.added ? [] : stdOf(k).slice().sort((x, y) => ['paid', 'view', 'free'].indexOf(x.a) - ['paid', 'view', 'free'].indexOf(y.a) || x.n.localeCompare(y.n));
    const figs = window.BKArt ? rules.filter(id => BKArt.has(id)) : [];
    const bugList = (ids, t) => ids.map(id => `<li><a href="bugs.html#${esc(id)}">${esc(id)}</a> <span data-bug="${esc(id)}">${esc(t[id] || '')}</span></li>`).join('');
    const where = view.c ? (view.c.kind === 'edition' ? 'diff.html' : `diff.html#${encodeURIComponent(view.c.code)}`) : '';
    det.innerHTML = `<button type="button" class="cm-x" aria-label="Close the details">×</button>
      <p class="cm-crumb">${esc(pk.startsWith('B-') ? 'Part ' + pk.slice(2) : 'Division ' + d + ', Part ' + pk.slice(2))} · ${esc(M.parts[pk] || '')} › Section ${esc(secNum)} ${esc(M.sections[`${d}|${secNum}`] || '')}</p>
      <h2 tabindex="-1"><small class="cm-lbl">${code === 'NBC' ? 'National Building Code 2020' : esc(codeName())}</small>${artName(k)} <span>${esc(a.t)}</span></h2>
      <p class="cm-st-now"><i class="cm-a ${st}"></i><b>${esc(view.name)}:</b> ${esc(SNAME[st] || st)}${a.added ? '. This Article is not in the national code.' : ''}</p>
      <div class="cm-cols">
        <section><h3>Clear Code</h3>${rules.length ? `<ul>${rules.map(id => { const [n, t] = (M.rinfo || {})[id] || ['', '']; return `<li><a href="${bookUrl(id, k)}">${n ? `<b class="cm-ccn">${esc(n)}</b> ` : ''}${t ? esc(t) : `Read rule <code>${esc(id)}</code>`}</a></li>`; }).join('')}</ul>${rules.some(id => (M.rinfo || {})[id]) ? `<p class="cm-sub">Clear Code numbers its rules by chapter, section and rule (like 1.1.10), in the order you design. They are not the national code's Article numbers.</p>` : ''}` : `<p class="muted">Not rewritten in plain words yet. Not yet: the rewrite goes Part by Part.</p>`}</section>
        <section><h3>Bugs</h3>${bugs.length || secBugs.length ? `${bugs.length ? `<ul>${bugList(bugs, {})}</ul>` : '<p class="muted">None logged on this Article.</p>'}${secBugs.length ? `<p class="cm-sub">About its whole Section or Subsection:</p><ul>${bugList(secBugs, {})}</ul>` : ''}` : '<p class="muted">None logged. <a href="report.html">Report one</a>.</p>'}</section>
        <section class="cm-wide"><h3>Standards it makes mandatory</h3>${stds.length ? `<ul class="cm-stds">${stds.map(s => `<li><span class="cm-acc ${s.a}">${ACCESS[s.a] || 'Not checked'}</span> <b>${esc(s.p)} ${esc(s.n)}</b> ${esc(s.t)}${s.guess ? ' <em>(access judged from the publisher)</em>' : ''}${s.a === 'paid' ? (s.cad != null ? ` <em>about ${money(s.cad)}</em>` : ' <em>price not published</em>') : s.a === 'view' ? ` <em>free to read on screen${s.cad != null ? `, about ${money(s.cad)} for a copy to keep` : ''}</em>` : ''}</li>`).join('')}</ul><p class="cm-sub"><a href="standards.html">How we checked access and prices</a></p>` : `<p class="muted">${a.added || (d !== 'B' && code === 'NBC') ? 'Not counted here: we only read the standards cited in Division B of the national code.' : 'Cites no outside standard.'}</p>`}</section>
        ${figs.length ? `<section class="cm-wide"><h3>Drawings</h3><div class="cm-figs">${figs.map(id => `<a href="${bookUrl(id, k)}" aria-label="Read rule ${esc(id)}">${BKArt.rule({id, title: a.t})}</a>`).join('')}</div></section>` : ''}
        ${view.town && townMap[k] ? `<section class="cm-wide"><h3>${esc(view.name)} by-law on this subject</h3><ul>${townMap[k].map(x => `<li><b>${esc(x.t)}</b>${x.r === 'tightens' ? ' (towns usually ask more than the code)' : ''}: ${esc(x.v)}${x.art ? ` <span class="muted">(by-law ${esc(x.art)})</span>` : ''}</li>`).join('')}</ul><p class="cm-sub">${esc((M.subjects[townMap[k][0].sid] || {}).why || '')}</p></section>` : ''}
        ${view.c ? `<section class="cm-wide"><h3>${esc(view.c.name)}</h3><p><a href="${where}">Compare ${esc(view.c.name)} with the national code</a>${view.c.how === 'amendments' ? ' (read from its amendment list)' : ''}.</p></section>` : ''}
      </div>`;
    det.hidden = false;
    if (bugs.length || secBugs.length) loadIssues().then(t => det.querySelectorAll('[data-bug]').forEach(s => { s.textContent = t[s.dataset.bug] || ''; }));
    const h = '#a=' + k; if (location.hash !== h) history.replaceState(null, '', location.pathname + location.search + h);
    done(k, a, st, focus);
  }
  function openTown(k, a, view, st, focus) {
    const T = towns[view.id], x = a.town;
    det.innerHTML = `<button type="button" class="cm-x" aria-label="Close the details">×</button>
      <p class="cm-crumb">${esc(T.name)} · ${esc(T.title)}</p>
      <h2 tabindex="-1">${esc(x.sid ? a.t : 'Other rule in the by-law')}</h2>
      <p class="cm-st-now"><i class="cm-a added"></i>${x.sid ? 'The national code has no rule on this subject.' : 'A rule of the by-law outside our list of subjects.'}</p>
      <div class="cm-cols"><section class="cm-wide"><h3>What the by-law says</h3><p>${esc(x.v)}${x.art ? ` <span class="muted">(by-law ${esc(x.art)})</span>` : ''}</p>
      ${x.sid ? `<p class="cm-sub">${esc((M.subjects[x.sid] || {}).why || '')}</p>` : ''}<p class="cm-sub"><a href="${esc(T.url)}" rel="noopener">Read the by-law</a> · <a href="local-rules.html">Compare this subject across towns</a></p></section></div>`;
    det.hidden = false; done(k, a, st, focus);
  }
  function done(k, a, st, focus) {
    const h = '#a=' + k; if (location.hash !== h) history.replaceState(null, '', location.pathname + location.search + h);
    $('#cm-live').textContent = `${artName(k)}, ${a.t}: ${SNAME[st] || st}`;
    if (focus) { det.querySelector('h2').focus({preventScroll: true}); const b = det.getBoundingClientRect(); if (b.top > innerHeight - 80 || b.bottom < 0) det.scrollIntoView({behavior: 'smooth', block: 'nearest'}); }
  }
  function close() {
    const back = sel; sel = ''; det.hidden = true; det.innerHTML = '';
    document.querySelectorAll('.cm-a.sel').forEach(r => r.classList.remove('sel'));
    history.replaceState(null, '', location.pathname + location.search);
    if (back) $('#cm-map svg').focus({preventScroll: true});
  }
  det.addEventListener('click', e => { if (e.target.closest('.cm-x')) close(); });
  det.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
  const fromHash = () => { const m = decodeURIComponent(location.hash).match(/^#a=([ABCL]\|[\w.]+)$/); if (m && (byKey[m[1]] || added[m[1]])) open(m[1], false); else if (sel && !m) close(); };
  addEventListener('hashchange', fromHash);
  // start: ?code=NFC picks another code, ?v= a view (a town loads its by-law first)
  if (CODES.some(c => c.id === Q.get('code')) && Q.get('code') !== 'NBC') await useCode(Q.get('code'));
  if (!views.some(v => v.id === cur)) cur = 'clear';
  if (cur.startsWith('T-')) await loadTowns();
  render();
  fromHash();
})();
