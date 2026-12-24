// One search for the whole site: rules, bugs, by-laws, standards, towns and pages.
// The box in every page's header suggests matches by title; search.html also reads the long text and shows every result.
// Data: data/search-index.json and data/search-text.json, written by tools/build_search.py. Nothing typed here is sent
// to a server: the search runs in the browser, and the words travel after the # in the address, which browsers keep to themselves.
// tools/test_search.js runs the matching in Node.
(function () {
  // ---------- matching ----------
  // fold keeps one character per character, so a position in the folded text is the same position in the original
  const fold = s => String(s).normalize('NFC').replace(/[^\x00-\x7f]/g, c => { const b = c.normalize('NFD')[0]; return b.length === c.length ? b : ' '; }).toLowerCase().replace(/[^a-z0-9.]/g, ' ');
  // what people type -> the words the codes use. The typed words still match too.
  const SAME = {
    'smoke detector': ['smoke alarm'], 'co detector': ['carbon monoxide'], 'co alarm': ['carbon monoxide'], 'railing': ['guard', 'handrail'], 'banister': ['guard', 'handrail'], 'stairway': ['stair'], 'staircase': ['stair'],
    'backyard house': ['backyard home', 'house design'], 'backyard home': ['backyard', 'house design'], 'laneway house': ['backyard home', 'house design'], 'laneway home': ['backyard home', 'house design'], 'garden suite': ['backyard home', 'house design'], 'coach house': ['backyard home', 'house design'], 'accessory dwelling unit': ['backyard home', 'house design'], 'accessory dwelling': ['backyard home', 'house design'], 'adu': ['backyard home', 'house design'], 'tiny house': ['backyard home', 'house design'],
    'basement suite': ['secondary suite'], 'basement apartment': ['secondary suite'], 'granny flat': ['secondary suite'], 'in law suite': ['secondary suite'], 'egress window': ['escape window', 'bedroom window'], 'egress': ['exit', 'escape'],
    'bathroom': ['washroom', 'water closet'], 'toilet': ['water closet', 'washroom'], 'wheelchair': ['barrier free', 'accessib'], 'accessible': ['barrier free', 'accessib'], 'accessibility': ['barrier free', 'accessib'], 'drywall': ['gypsum'],
    'sewer backup': ['backwater'], 'rebar': ['reinforc'], 'ev charger': ['electric vehicle'], 'ev charging': ['electric vehicle'], 'bylaw': ['by law'], 'by law': ['bylaw'], 'wood stove': ['solid fuel'], 'air conditioning': ['cooling'],
    'high': ['height'], 'tall': ['height'], 'wide': ['width'], 'deep': ['depth'], 'long': ['length'], 'cost': ['price', 'pay', 'paid'], 'paywall': ['pay', 'paid', 'sold'],
    'nbc': ['national building code'], 'nfc': ['national fire code'], 'npc': ['national plumbing code'], 'necb': ['national energy code'], 'cec': ['canadian electrical code'],
    'bc': ['british columbia'], 'pei': ['prince edward island'], 'nl': ['newfoundland'], 'nwt': ['northwest territories'],
    'escalier': ['stair'], 'garde corps': ['guard'], 'avertisseur de fumee': ['smoke alarm'], 'clapet': ['backwater'], 'gicleur': ['sprinkler'], 'fondation': ['foundation'], 'piscine': ['pool'], 'norme': ['standard']
  };
  const PHRASES = Object.keys(SAME).sort((a, b) => b.length - a.length);
  const SMALL = new Set('a an and are at be by can do does for from has have how i if in is it many me much must my need of on or should that the there to what when where which with without you your'.split(' '));
  const stem = w => /\d/.test(w) || w.length < 4 ? w : w.replace(/ies$/, '').replace(/(ch|sh|x|ss|z)es$/, '$1').replace(/([^s])s$/, '$1');

  // a search becomes a list of terms; each term is a list of spellings, and one of them must start a word
  const parse = q => {
    let rest = ' ' + fold(q).replace(/\.+(?= |$)/g, ' ').replace(/ +/g, ' ').trim() + ' ';
    const terms = [];
    for (const p of PHRASES) {
      const m = new RegExp(` ${p}s? `).exec(rest);
      if (m) { terms.push([p, ...SAME[p]]); rest = rest.slice(0, m.index) + ' | ' + rest.slice(m.index + m[0].length); }
    }
    const words = rest.split(/[ |]+/).filter(Boolean), big = words.filter(w => !SMALL.has(w));
    for (const w of big.length || terms.length ? big : words) terms.push([stem(w)]);
    return { terms, id: fold(q).trim() };
  };
  const starts = (hay, w) => { let i = hay.indexOf(w); while (i > 0 && hay[i - 1] !== ' ') i = hay.indexOf(w, i + 1); return i; };
  const whole = (hay, i, w) => !/[a-z0-9]/.test(hay[i + w.length] || ' ');

  const prepare = doc => doc.entries.map((e, i) => ({ i, type: doc.types[e[0]], title: e[1], where: e[2], href: e[3], pop: e[5], t: fold(e[1]), k: fold(e[2] + ' ' + e[4]), text: '', x: '' }));
  const addText = (list, doc) => list.forEach(d => { d.text = doc.text[d.i]; d.x = fold(d.text); });

  // how well one term fits one entry: title first, then the line under it, then the long text
  const fit = (d, term) => {
    let best = 0;
    term.forEach((w, n) => {
      const less = n ? .8 : 1; let i;
      if ((i = starts(d.t, w)) >= 0) best = Math.max(best, less * (whole(d.t, i, w) ? 12 : 9) + (i === 0 ? 2 : 0));
      else if (best < 6 && (i = starts(d.k, w)) >= 0) best = Math.max(best, less * (whole(d.k, i, w) ? 6 : 3));
      else if (best < 3 && d.x && starts(d.x, w) >= 0) best = Math.max(best, less * 2.5);
    });
    return best;
  };
  const search = (list, q) => {
    const { terms, id } = parse(q); if (!terms.length) return { hits: [], all: true };
    const code = /^[a-z]{1,2} ?\d{1,3}$/.test(id) ? id.replace(/^([a-z]+) ?/, '$1 ') : '', full = [], part = [];
    for (const d of list) {
      let sum = 0, met = 0;
      for (const t of terms) { const f = fit(d, t); if (f) met++; sum += f; }
      if (!met) continue;
      let s = sum / terms.length;
      if (d.t === id) s += 14; else if (d.t.startsWith(id + ' ')) s += 5; else if (id.includes(' ') && d.t.includes(id)) s += 4;
      if (code && d.type === 'bug' && new RegExp(`(bug|fix) ${code}( |$)`).test(d.k)) s += 40;
      if (/^\d+\.\d/.test(id)) { const a = id.replace(/\.$/, ''); if (d.k.includes(` article ${a}. `) || d.k.includes(` article ${a}.`)) s += 10; }
      s += 2 / Math.sqrt(d.t.length) + (d.pop ? Math.log10(d.pop) / 4 : 0) + (d.type === 'page' ? 1 : 0);
      (met === terms.length ? full : part).push({ d, s: s + met * 3 });
    }
    const best = l => l.sort((a, b) => b.s - a.s || a.d.i - b.d.i).map(h => h.d);
    if (full.length) return { hits: best(full), all: true };
    const most = Math.max(0, ...part.map(h => h.s)); // nothing has every word: keep only the closest
    return { hits: best(part.filter(h => h.s >= most * .7)).slice(0, 60), all: false };
  };
  // the ranges of a text to mark, as [start, end]
  const marks = (text, q) => {
    const f = fold(text), out = [];
    for (const w of parse(q).terms.flat()) { let i = -1; while ((i = f.indexOf(w, i + 1)) >= 0) if (i === 0 || f[i - 1] === ' ') { let e = i + w.length; while (/[a-z0-9]/.test(f[e] || ' ')) e++; out.push([i, e]); } }
    out.sort((a, b) => a[0] - b[0]);
    return out.reduce((l, r) => { const p = l[l.length - 1]; if (p && r[0] <= p[1]) p[1] = Math.max(p[1], r[1]); else l.push(r.slice()); return l; }, []);
  };
  if (typeof module === 'object' && module.exports) { module.exports = { prepare, addText, search, marks }; return; }

  // ---------- shared by the header box and the results page ----------
  const form = document.querySelector('form.site-q'), page = document.getElementById('sq-page');
  const up = form ? form.getAttribute('action').replace(/search\.html$/, '') : '';
  const NAMES = { rule: 'Rules', bug: 'Bugs and fixes', bylaw: 'By-laws', standard: 'Standards', town: 'Towns', page: 'Pages' };
  const ONE = { rule: 'Rule', bug: 'Bug', bylaw: 'By-law', standard: 'Standard', town: 'Town', page: 'Page' };
  const kind = d => d.href.startsWith('changes.html') ? 'Fix' : /^find\.html#[A-Z]+$/.test(d.href) ? 'Place' : ONE[d.type];
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const lit = (text, q) => { let at = 0, out = ''; for (const [a, b] of marks(text, q)) { out += esc(text.slice(at, a)) + '<mark>' + esc(text.slice(a, b)) + '</mark>'; at = b; } return out + esc(text.slice(at)); };
  const json = u => fetch(up + u).then(r => { if (!r.ok) throw new Error(u + ' ' + r.status); return r.json(); });
  let list = null;
  // a failed download is forgotten, so the next keystroke tries again
  const load = () => list || (list = json('data/search-index.json').then(prepare).catch(e => { list = null; throw e; }));
  const results = q => up + 'search.html#q=' + encodeURIComponent(q);

  // ---------- the box in the header: suggestions while typing ----------
  if (form) {
    const input = form.querySelector('input'), box = document.createElement('div');
    box.className = 'sq-drop'; box.id = 'sq-drop'; box.hidden = true; box.setAttribute('role', 'listbox'); box.setAttribute('aria-label', 'Suggestions');
    form.append(box);
    for (const [k, v] of [['role', 'combobox'], ['aria-autocomplete', 'list'], ['aria-expanded', 'false'], ['aria-controls', 'sq-drop']]) input.setAttribute(k, v);
    let on = -1;
    const opts = () => [...box.querySelectorAll('[role=option]')];
    const close = () => { box.hidden = true; on = -1; input.setAttribute('aria-expanded', 'false'); input.removeAttribute('aria-activedescendant'); };
    const pick = n => {
      const o = opts(); if (!o.length) return;
      on = (n + o.length) % o.length;
      o.forEach((x, i) => x.setAttribute('aria-selected', i === on)); o[on].scrollIntoView({ block: 'nearest' }); input.setAttribute('aria-activedescendant', o[on].id);
    };
    const draw = async () => {
      const q = input.value.trim(); if (q.length < 2) return close();
      let docs; try { docs = await load(); } catch (e) { return close(); } // Enter still opens the results page
      if (input.value.trim() !== q || document.activeElement !== input) return;
      const seen = {}, { hits, all } = search(docs, q);
      const top = all ? hits.filter(d => (seen[d.type] = (seen[d.type] || 0) + 1) <= 3).slice(0, 8) : [];
      box.innerHTML = top.map((d, i) => `<a role="option" tabindex="-1" id="sq-${i}" aria-selected="false" href="${esc(up + d.href)}"><i class="sq-k sq-${d.type}">${kind(d)}</i><span><b>${lit(d.title, q)}</b><small>${esc(d.where)}</small></span></a>`).join('') +
        `<a role="option" tabindex="-1" id="sq-all" class="sq-more" aria-selected="false" href="${esc(results(q))}">Search the full text for “${esc(q)}”</a>`;
      box.hidden = false; on = -1; input.setAttribute('aria-expanded', 'true'); input.removeAttribute('aria-activedescendant');
    };
    input.addEventListener('focus', () => { load().catch(() => {}); if (input.value) draw(); });
    input.addEventListener('input', draw);
    input.addEventListener('keydown', e => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { if (box.hidden) return; e.preventDefault(); pick(e.key === 'ArrowDown' ? on + 1 : on < 0 ? -1 : on - 1); }
      else if (e.key === 'Escape' && !box.hidden) { e.preventDefault(); close(); }
      else if (e.key === 'Tab') close();
    });
    form.addEventListener('submit', e => { e.preventDefault(); const o = opts()[on], q = input.value.trim(); if (o && !box.hidden) o.click(); else if (q) location.href = results(q); });
    box.addEventListener('mousedown', e => e.preventDefault()); // keep the focus in the box, so the click lands
    box.addEventListener('click', e => { if (e.target.closest('a')) close(); });
    input.addEventListener('blur', close);
  }

  // ---------- the results page ----------
  if (!page) return;
  const $ = s => document.querySelector(s), input = $('#sq-q'), FEW = 5, MORE = 30;
  let type = 'all', shown = MORE, docs = null, failed = false;
  const read = () => { const p = new URLSearchParams(location.hash.slice(1) || location.search); input.value = p.get('q') || ''; type = NAMES[p.get('in')] ? p.get('in') : 'all'; shown = MORE; };
  const write = () => { const p = new URLSearchParams(), q = input.value.trim(); if (q) p.set('q', q); if (q && type !== 'all') p.set('in', type); const h = p.toString(); history.replaceState(null, '', location.pathname + (h ? '#' + h : '')); };
  // the part of the long text around the first marked word
  const snip = (text, q) => {
    const m = marks(text, q)[0]; if (!m || text.length < 240) return lit(text.length > 240 ? text.slice(0, 220).replace(/\s\S*$/, '') + ' …' : text, q);
    const a = m[0] < 90 ? 0 : text.indexOf(' ', m[0] - 80) + 1, cut = text.slice(a, a + 230);
    return (a ? '… ' : '') + lit(a + 230 < text.length ? cut.replace(/\s\S*$/, '') : cut, q) + (a + 230 < text.length ? ' …' : '');
  };
  const card = (d, q) => `<li><a href="${esc(d.href)}">${lit(d.title, q)}</a><small>${esc(d.where)}</small>${d.text ? `<p>${snip(d.text, q)}</p>` : ''}</li>`;
  const draw = () => {
    const q = input.value.trim(), out = $('#sq-out'), note = $('#sq-note'), tabs = $('#sq-in');
    if (failed) { note.textContent = 'The search index did not load. Check your connection and reload the page.'; return; }
    if (!q) { tabs.hidden = true; out.innerHTML = ''; note.textContent = ''; $('#sq-addr').hidden = true; $('#sq-try').hidden = false; return; }
    $('#sq-try').hidden = true;
    if (!docs) { note.textContent = 'Loading the index…'; return; }
    const { hits, all } = search(docs, q), by = {};
    for (const d of hits) (by[d.type] = by[d.type] || []).push(d);
    if (type !== 'all' && !by[type]) type = 'all';
    const order = Object.keys(by); // the kind with the best match comes first
    tabs.hidden = !hits.length;
    tabs.innerHTML = [['all', `All (${hits.length})`], ...Object.keys(NAMES).filter(k => by[k]).map(k => [k, `${NAMES[k]} (${by[k].length})`])].map(([k, l]) => `<button type="button" data-k="${k}" aria-pressed="${k === type}">${l}</button>`).join('');
    note.textContent = !hits.length ? `Nothing matches “${q}”. Try fewer words, or one word such as stair, sprinkler or a town name.`
      : all ? `${hits.length.toLocaleString('en-CA')} result${hits.length === 1 ? '' : 's'}` : `Nothing has all of these words. The closest ${hits.length === 1 ? 'match' : 'matches'}:`;
    $('#sq-addr').hidden = all && hits.length > 0;
    out.innerHTML = (type === 'all' ? order : [type]).map(k => {
      const l = by[k], n = type === 'all' ? FEW : shown;
      return `<section><h2>${NAMES[k]}</h2><ol class="sq-list">${l.slice(0, n).map(d => card(d, q)).join('')}</ol>${l.length > n ? `<button type="button" class="btn" data-more="${k}">${type === 'all' ? `All ${l.length} in ${NAMES[k].toLowerCase()}` : `Show ${Math.min(MORE, l.length - n)} more of ${l.length}`}</button>` : ''}</section>`;
    }).join('');
  };
  let wait = 0;
  input.addEventListener('input', () => { shown = MORE; clearTimeout(wait); wait = setTimeout(() => { draw(); write(); }, 120); });
  $('#sq-form').addEventListener('submit', e => { e.preventDefault(); draw(); write(); });
  $('#sq-in').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; type = b.dataset.k; shown = MORE; draw(); write(); });
  $('#sq-out').addEventListener('click', e => { const b = e.target.closest('[data-more]'); if (!b) return; if (type === 'all') { type = b.dataset.more; draw(); write(); $('#sq-form').scrollIntoView(); } else { shown += MORE; draw(); } });
  addEventListener('hashchange', () => { read(); draw(); });
  read(); draw(); if (!input.value) input.focus();
  Promise.all([load(), json('data/search-text.json')]).then(([l, t]) => { addText(l, t); docs = l; draw(); }).catch(() => { failed = true; draw(); });
})();
