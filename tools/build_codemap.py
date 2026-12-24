"""Build data/code/codemap.json: every Article of the National Building Code 2020 (one box each, sized by its word count),
with its status in the Clear Code rewrite and in each province's, territory's or city's version of the code.
Usage: python3 tools/build_codemap.py /tmp/nbc/plain.txt   (full build, re-reads the Articles from the code text)
       python3 tools/build_codemap.py                       (refresh rewrite status, bugs, standards, places and towns; run after every Clear Code batch)
       python3 tools/build_codemap.py --check               (exit 1 if codemap.json is out of date; run by tools/check_pages.js)
plain.txt is `pdftotext` output (no -layout) of the NBC 2020 PDF. Stores numbers, titles and counts only, never code text."""
import glob, json, re, sys
sys.path.insert(0, 'tools')
from parse import parse

args = [x for x in sys.argv[1:] if not x.startswith('--')]
CHECK = '--check' in sys.argv
PARTS = {'A-1': 'Compliance', 'A-2': 'Objectives', 'A-3': 'Functional statements', 'B-1': 'General', 'B-2': 'Farm buildings',
         'B-3': 'Fire protection, occupant safety and accessibility', 'B-4': 'Structural design', 'B-5': 'Environmental separation',
         'B-6': 'Heating, ventilating and air-conditioning', 'B-7': 'Plumbing services', 'B-8': 'Safety at construction and demolition sites',
         'B-9': 'Housing and small buildings', 'C-1': 'General', 'C-2': 'Administrative provisions'}
if args:  # full build from the national code text
    src = args[0]
    arts, titles, order, _ = parse(src)
    lines = [l.strip() for l in open(src, encoding='utf-8', errors='replace').read().split('\n')]
    secname, div = {}, 'A'
    for i, l in enumerate(lines):
        m = re.match(r'^Division ([ABC])$', l)
        if m: div = m.group(1); continue
        m = re.match(r'^Section (\d+\.\d+)\. ([A-Z].+)$', l)
        if m and (div, m.group(1)) not in secname:
            t = m.group(2); nxt = lines[i + 1] if i + 1 < len(lines) else ''
            if nxt and nxt[0].islower(): t += ' ' + nxt
            secname[(div, m.group(1))] = t
    cov = json.load(open('data/code/coverage.json'))
    for x in cov['sections']: secname[('B', x['section'])] = x['title']
    HDR = re.compile(r'^(National Building|Division [ABC]|©|\d+-\d+$)')
    words = lambda s: len(re.findall(r'\w+', '\n'.join(l for l in s.split('\n') if not HDR.match(l))))
    CAP = 3000  # the last Article of a Part can swallow the notes that follow it in the PDF
    keys = [k for k in order if f"{k[0]}-{k[1].split('.')[0]}" in PARTS]
    art_list = []
    for k in keys:
        p = k[1].split('.')
        art_list.append({'d': k[0], 'a': k[1], 't': titles.get(k, ''), 'w': min(CAP, max(8, words(arts[k]) + len(titles.get(k, '').split()))), 's': f"{p[0]}.{p[1]}"})
else:  # no PDF text: keep the Articles, titles, sizes and Section names already in codemap.json, refresh everything else from the repo
    old = json.load(open('data/code/codemap.json'))
    art_list = old['articles']
    secname = {tuple(k.split('|')): v for k, v in old['sections'].items()}
have = {(x['d'], x['a']) for x in art_list}

# ---- Clear Code status, and every rule per Article (any data/code/*.json with a top-level "rules" list, so new Parts join on their own)
cc, rules_of, rinfo = {}, {}, {}
rank = {'done': 0, 'auto': 1, 'bug': 2}
rule_issues = {}
for f in sorted(glob.glob('data/code/*.json')):
    if not f.split('/')[-1].startswith('nbc2020-'): continue  # the Fire, Plumbing and Energy volumes have their own maps
    try: doc = json.load(open(f))
    except ValueError: continue
    if not isinstance(doc, dict) or not isinstance(doc.get('rules'), list): continue
    # the rule's own Clear Code number, computed as book.html does: chapter (story step) . section (group) . rule (by Article)
    stem = f.split('/')[-1][:-5].replace('nbc2020-', '')
    vol = {'div-a': 'a', 'general': 'general'}.get(stem, stem.replace('part', ''))
    by_group = {}
    for r in doc['rules']:
        if isinstance(r, dict) and r.get('source', {}).get('article'): by_group.setdefault(r.get('group'), []).append(r)
    akey = lambda a: [int(x) for x in a.rstrip('.').split('.') if x.isdigit()]
    for st_ in doc.get('story', []):
        for j, g in enumerate([g for g in st_.get('groups', []) if g in by_group]):
            for n_, r in enumerate(sorted(by_group[g], key=lambda r: akey(r['source']['article']))):
                rinfo[r['id']] = [f"{st_['n']}.{j + 1}.{n_ + 1}", r.get('title', ''), vol]
    for r in doc['rules']:
        src = r.get('source') if isinstance(r, dict) else None
        if not isinstance(src, dict) or not src.get('article') or not r.get('id'): continue
        for art in [src['article'], *src.get('also', [])]:
            k = (src.get('division', 'B'), art)
            if k not in have: continue
            st = 'auto' if r.get('applies_to') else 'done'
            if r.get('issues'): st = 'bug'
            if k not in cc or rank[st] > rank[cc[k]['s']]: cc[k] = {'s': st, 'id': r['id']}
            if r['id'] not in rules_of.setdefault(k, []): rules_of[k].append(r['id'])
            for i in r.get('issues') or []: rule_issues.setdefault(k, set()).add(i)
clear = {f"{d}|{a}": v for (d, a), v in cc.items()}
rules = {f"{d}|{a}": v for (d, a), v in rules_of.items()}

# ---- bugs: issues that cite an Article (or a Sentence of it); a Section-only mention is kept apart
def art_key(num):
    """'9.8.4.1' or '9.8.4.1.' -> the (division, Article) it names, preferring Division B."""
    a = '.'.join(num.rstrip('.').split('.')[:4]) + '.'
    for d in ('B', 'A', 'C'):
        if (d, a) in have: return (d, a)
    return None
issues = json.load(open('data/issues.json'))['issues']
bugs_of, bug_sections = {}, {}
for k, ids in rule_issues.items(): bugs_of.setdefault(k, set()).update(ids)
REF = re.compile(r'(?<![\w.-])(\d{1,2}\.\d{1,2}\.\d{1,2}\.\d{1,3})\.?(?:\(\d+\))?(?![\d])')
SEC = re.compile(r'\b(?:Section|Subsection)s?\s+((?:\d{1,2}\.\d{1,2}(?:\.\d{1,2})?\.?(?:\(\d+\))?(?:,\s*|\s+(?:and|or|to)\s+)?)+)')
for i in issues:
    txt = ' '.join([i.get('title', ''), i.get('summary', ''), i.get('proposed_fix', '') or ''] + [e.get('label', '') for e in i.get('evidence', []) if isinstance(e, dict)])
    txt = re.sub(r'\bA-\d[\d.()]*', ' ', txt)  # explanatory notes are not Articles
    for m in REF.finditer(txt):
        k = art_key(m.group(1))
        if k: bugs_of.setdefault(k, set()).add(i['id'])
    for m in SEC.finditer(txt):
        for n in re.findall(r'\d{1,2}\.\d{1,2}(?:\.\d{1,2})?(?![\d.]*\.\d)', m.group(1)):
            if any(x['d'] == 'B' and x['a'].startswith(n + '.') for x in art_list):
                bug_sections.setdefault(f"B|{n}", set()).add(i['id'])
bugs = {f"{d}|{a}": sorted(v) for (d, a), v in bugs_of.items()}
bug_sections = {k: sorted(v) for k, v in bug_sections.items()}

# ---- standards each Article makes mandatory (sentence references in Division B; notes "A-..." are not law)
standards, std_of = [], {}
for s in json.load(open('data/standards.json'))['standards']:
    arts = set()
    for ref in s.get('referenced_in', []):
        m = re.match(r'^(?:Table )?(\d+\.\d+\.\d+\.\d+)\.', ref)
        if m and ('B', m.group(1) + '.') in have: arts.add(('B', m.group(1) + '.'))
    if not arts: continue
    cad = s.get('price_cad') if s.get('price_cad') is not None else s.get('buy_cad')
    n = len(standards)
    standards.append({'n': s['number'], 'p': s['publisher'], 'a': s.get('access', 'paid'), 'cad': cad, 't': s.get('title', '')})
    for k in arts: std_of.setdefault(k, []).append(n)
std = {f"{d}|{a}": v for (d, a), v in std_of.items()}

# ---- other codes: full diffs, amendment lists and national editions
CLS = {'substantive': 'changed', 'minor': 'minor', 'editorial': 'minor', 'reading-error': 'minor', 'unreadable': 'minor', 'table': 'minor', None: 'changed'}
def from_diff(d):
    st, added = {}, []
    for x in d.get('changed', []): st[f"{x['div']}|{x['art']}"] = CLS.get(x.get('class'), 'changed')
    for x in d.get('removed', []): st[f"{x['div']}|{x['art']}"] = 'removed'
    for x in d.get('added', []):
        if (x['div'], x['art']) not in have: added.append({'d': x['div'], 'a': x['art'], 't': x.get('title', '')})
        else: st[f"{x['div']}|{x['art']}"] = 'changed'
    return st, added
def from_amend(d):
    st, added = {}, []
    for it in d['items']:
        if it.get('code', 'NBC') != 'NBC': continue
        ref = it.get('ref', ''); dv = it.get('div', 'B')
        if ref.startswith(('A-', 'Note', 'Appendix')) or 'Note' in ref: continue
        act = (it.get('action') or '').lower()
        s = 'removed' if act in ('repealed', 'revoked', 'removed') else 'changed'
        m = re.match(r'^Part (\d+)', ref)
        if m: pre = f"{m.group(1)}."
        else:
            m = re.search(r'(\d+(?:\.\d+)+)', ref)
            if not m: continue
            parts = m.group(1).split('.')
            pre = '.'.join(parts[:4]) + '.'
            if len(parts) >= 4:
                if (dv, pre) not in have:
                    if act == 'added': added.append({'d': dv, 'a': pre, 't': it.get('title', '')})
                    continue
        for x in art_list:
            if x['d'] == dv and x['a'].startswith(pre):
                k = f"{dv}|{x['a']}"
                if st.get(k) != 'changed': st[k] = s
    return st, added
codes = []
ov = {r['code']: r for r in json.load(open('data/diffs/overview.json'))['rows']}
for f in sorted(glob.glob('data/diffs/*.json')):
    c = f.split('/')[-1][:-5]
    if c in ('notes', 'overview'): continue
    d = json.load(open(f)); st, add = from_diff(d)
    codes.append({'code': c, 'name': d['name'], 'label': d['other'], 'kind': 'city' if c == 'VAN' else 'own', 'how': 'diff', 'status': st, 'added': add, **({'scope': 'B-9'} if c == 'VAN' else {})})
for f in sorted(glob.glob('data/amendments/*.json')):
    c = f.split('/')[-1][:-5]; d = json.load(open(f)); st, add = from_amend(d)
    codes.append({'code': c, 'name': d['name'], 'label': ov.get(c, {}).get('label', d.get('regulation', '')), 'kind': ov.get(c, {}).get('model', 'amend'), 'how': 'amendments', 'status': st, 'added': add, 'base': d.get('base', '')})
for f, name in (('NBC2015', 'National code 2015'), ('NBC2025', 'National code 2025')):
    d = json.load(open(f'data/diffs/editions/{f}.json')); st, add = from_diff(d)
    codes.append({'code': f, 'name': name, 'label': d['to'], 'kind': 'edition', 'how': 'diff', 'status': st, 'added': add})
ed = {c['code']: c for c in codes}
for c in codes:  # a place on another national edition: that edition's differences sit under its own amendments
    b = c.get('base', '') or c.get('label', '')
    e = 'NBC2025' if 'Code 2025' in b else 'NBC2015' if 'Code 2015' in b else None
    if c['how'] == 'amendments' and e:
        c['edition'] = e
        c['status'] = {**{k: 'edition' for k, v in ed[e]['status'].items() if v != 'minor'}, **c['status']}
# ---- towns: what each read town by-law sets, by subject; subjects map to national Articles (data/local-rules/subject-articles.json).
# Written to its own file, data/code/codemap-towns.json, loaded only when a town is picked.
SA = json.load(open('data/local-rules/subject-articles.json'))['subjects']
subj_names = {x['id']: x['name'] for x in json.load(open('data/local-rules/subjects.json'))['subjects']}
subjects = {k: {'t': subj_names.get(k, k), 'r': v['relation'], 'why': v['why'],
                'arts': [k2 for k2 in (f"{v.get('div', 'B')}|{a}" for a in v.get('articles', [])) if tuple(k2.split('|')) in have]} for k, v in SA.items()}
towns = []
for tk, t in json.load(open('data/local-rules/towns.json'))['towns'].items():
    if t['read'] not in ('full', 'part') or not (t['rules'] or t.get('other')): continue
    sets = {sid: ['; '.join((x.get('v') or '')[:200] for x in vals[:2]), ', '.join(x.get('art', '') for x in vals[:2] if x.get('art'))]
            for sid, vals in t['rules'].items() if sid not in ('code-edition', 'code-houses')}
    other = [[(o.get('v') or '')[:200], o.get('art', '')] for o in t.get('other', [])[:15]]
    ed = (t['rules'].get('code-edition') or [{}])[0].get('v', '')
    towns.append({'code': 'T-' + tk.replace('|', '-'), 'name': t['town'], 'prov': t['prov'], 'title': t['title'], 'url': t['url'], 'read': t['read'],
                  'edition': ed[:220], 'sets': sets, 'other': other})
towns.sort(key=lambda x: (x['prov'], x['name']))

order_names = ['NBC2025', 'NBC2015', 'BC', 'VAN', 'AB', 'SK', 'MB', 'ON', 'QC', 'NB', 'NS', 'PE', 'NL', 'YT', 'NT', 'NU']
codes.sort(key=lambda c: order_names.index(c['code']) if c['code'] in order_names else 99)
out = {'base': 'National Building Code of Canada 2020', 'note': 'One box per Article, sized by its word count in the national code. Statuses are from our own comparisons; verify before citing.',
       'parts': PARTS, 'sections': {f"{d}|{s}": t for (d, s), t in secname.items()}, 'articles': art_list, 'clear': clear, 'rules': rules, 'rinfo': rinfo,
       'bugs': bugs, 'bug_sections': bug_sections, 'standards': standards, 'std': std, 'codes': codes, 'subjects': subjects,
       'towns': [{k: t[k] for k in ('code', 'name', 'prov')} for t in towns]}
files = {'data/code/codemap.json': out, 'data/code/codemap-towns.json': {'as_of': json.load(open('data/local-rules/towns.json')).get('as_of', ''), 'towns': towns}}
if CHECK:
    stale = [f for f, d in files.items() if json.load(open(f)) != json.loads(json.dumps(d, ensure_ascii=False))]
    if stale: print('Code map is out of date with the Clear Code rules or other data: ' + ', '.join(stale) + '\nRun: python3 tools/build_codemap.py'); sys.exit(1)
    print('Code map is up to date.'); sys.exit(0)
for f, d in files.items(): json.dump(d, open(f, 'w'), ensure_ascii=False, separators=(',', ':'))
print(len(towns), 'towns;', len(art_list), 'articles;', len(clear), 'rewritten;', len(bugs), 'with bugs;', len(std), 'citing', len(standards), 'standards;', ', '.join(f"{c['code']} {len(c['status'])}+{len(c['added'])}" for c in codes))
