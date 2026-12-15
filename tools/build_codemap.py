"""Build data/code/codemap.json: every Article of the National Building Code 2020 (one box each, sized by its word count),
with its status in the Clear Code rewrite and in each province's, territory's or city's version of the code.
Usage: python3 tools/build_codemap.py /tmp/nbc/plain.txt
plain.txt is `pdftotext` output (no -layout) of the NBC 2020 PDF. Stores numbers, titles and counts only, never code text."""
import glob, json, re, sys
sys.path.insert(0, 'tools')
from parse import parse

src = sys.argv[1]
arts, titles, order, _ = parse(src)
PARTS = {'A-1': 'Compliance', 'A-2': 'Objectives', 'A-3': 'Functional statements', 'B-1': 'General', 'B-2': 'Farm buildings',
         'B-3': 'Fire protection, occupant safety and accessibility', 'B-4': 'Structural design', 'B-5': 'Environmental separation',
         'B-6': 'Heating, ventilating and air-conditioning', 'B-7': 'Plumbing services', 'B-8': 'Safety at construction and demolition sites',
         'B-9': 'Housing and small buildings', 'C-1': 'General', 'C-2': 'Administrative provisions'}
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
have = {(x['d'], x['a']) for x in art_list}

# ---- Clear Code status
cc = {}
all_rules = [r for f in ('data/code/nbc2020-part9.json', 'data/code/nbc2020-part3.json') for r in json.load(open(f))['rules']]
for r in all_rules:
  for art in [r['source']['article'], *r['source'].get('also', [])]:
    k = (r['source'].get('division', 'B'), art)
    st = 'auto' if r.get('applies_to') else 'done'
    if r.get('issues'): st = 'bug'
    rank = {'done': 0, 'auto': 1, 'bug': 2}
    if k not in cc or rank[st] > rank[cc[k]['s']]: cc[k] = {'s': st, 'id': r['id']}
clear = {f"{d}|{a}": v for (d, a), v in cc.items() if (d, a) in have}

# ---- other codes: full diffs, amendment lists and national editions
CLS = {'substantive': 'changed', 'minor': 'minor', 'editorial': 'minor', 'reading-error': 'minor', None: 'changed'}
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

# ---- bugs: national bugs that name an Article, and bugs linked from Clear Code rules
iss = json.load(open('data/issues.json'))['issues']
bugs = {}
for i in iss:
    if i.get('jurisdiction') != 'CA': continue
    for a in set(re.findall(r'(?<![\d.A-])(\d{1,2}\.\d{1,2}\.\d{1,2}\.\d{1,2})\.?', json.dumps(i, ensure_ascii=False))):
        k = ('B', a + '.')
        if k in have: bugs.setdefault(f"B|{a}.", set()).add(i['id'])
for r in all_rules:
    for a in [r['source']['article'], *r['source'].get('also', [])]:
        k = (r['source'].get('division', 'B'), a)
        if k in have:
            for b in r.get('issues', []): bugs.setdefault(f"{k[0]}|{a}", set()).add(b)
bugs = {k: sorted(v) for k, v in bugs.items()}
bug_titles = {i['id']: i['title'] for i in iss if any(i['id'] in v for v in bugs.values())}

# ---- standards the code makes law: worst access per Article (paid > read-only > free)
RANK = {'free': 0, 'view': 1, 'paid': 2}
stds = {}
for sd in json.load(open('data/standards.json'))['standards']:
    if not sd.get('mandatory'): continue
    for ref in sd.get('referenced_in', []):
        m = re.match(r'^(\d{1,2}\.\d{1,2}\.\d{1,2}\.\d{1,2}\.)', ref)
        if not m: continue
        k = f"B|{m.group(1)}"
        if ('B', m.group(1)) not in have: continue
        e = stds.setdefault(k, {'s': 'free', 'n': []})
        if RANK[sd['access']] > RANK[e['s']]: e['s'] = sd['access']
        e['n'].append(sd['number'])

# ---- towns: what each town's by-law adds on top of its province's code, mapped by subject to national Articles
SUBJ = {'foundation-type': ['9.15.2.'], 'foundation-depth': ['9.12.2.'], 'foundation-wall': ['9.15.4.2.'], 'block-foundation': ['9.15.2.2.'],
        'accessory-foundation': ['9.15.1.1.'], 'foundation-exposed': ['9.15.4.6.'], 'sump-pump': ['9.14.5.'], 'downspouts': ['9.26.18.2.'],
        'sewer-connection': ['9.14.5.'], 'smoke-alarms': ['9.10.19.'], 'co-alarms': ['9.32.4.'], 'party-wall': ['9.10.11.'],
        'lot-line-wall': ['9.10.14.', '9.10.15.'], 'spark-arrestor': ['9.21.4.'], 'bedroom-window': ['9.9.10.'], 'guards': ['9.8.8.'],
        'ceiling-height': ['9.5.3.'], 'fire-access': ['9.10.20.'], 'wood-stoves': ['9.22.10.', '9.33.5.'], 'radon': ['9.13.4.'],
        'insulation': ['9.36.2.'], 'mobile-homes': ['9.15.1.3.'], 'site-fence': ['8.2.1.'], 'excavation-fence': ['8.2.1.']}
subj_names = {x['id']: x['name'] for x in json.load(open('data/local-rules/subjects.json'))['subjects']}
towns = []
for tk, t in json.load(open('data/local-rules/towns.json'))['towns'].items():
    if t['read'] not in ('full', 'part') or not t['rules']: continue
    st, extra = {}, []
    for sid, vals in t['rules'].items():
        if sid in ('code-edition', 'code-houses'): continue
        pres = SUBJ.get(sid)
        if not pres: extra.append({'id': sid, 't': subj_names.get(sid, sid), 'v': (vals[0].get('v') or '')[:160]}); continue
        for x in art_list:
            if x['d'] == 'B' and any(x['a'].startswith(pr) for pr in pres):
                st.setdefault(f"B|{x['a']}", []).append(subj_names.get(sid, sid))
    ed = t['rules'].get('code-edition', [{}])[0].get('v', '')
    towns.append({'code': 'T-' + tk.replace('|', '-'), 'name': t['town'], 'prov': t['prov'], 'title': t['title'], 'url': t['url'], 'read': t['read'],
                  'edition': ed[:200], 'local': st, 'extra': extra})
towns.sort(key=lambda x: (x['prov'], x['name']))

order_names = ['NBC2025', 'NBC2015', 'BC', 'VAN', 'AB', 'SK', 'MB', 'ON', 'QC', 'NB', 'NS', 'PE', 'NL', 'YT', 'NT', 'NU']
codes.sort(key=lambda c: order_names.index(c['code']) if c['code'] in order_names else 99)
out = {'base': 'National Building Code of Canada 2020', 'note': 'One box per Article, sized by its word count in the national code. Statuses are from our own comparisons; verify before citing.',
       'parts': PARTS, 'sections': {f"{d}|{s}": t for (d, s), t in secname.items()}, 'articles': art_list, 'clear': clear, 'codes': codes, 'bugs': bugs, 'bug_titles': bug_titles, 'standards': stds, 'towns': towns}
json.dump(out, open('data/code/codemap.json', 'w'), ensure_ascii=False, separators=(',', ':'))
print(len(bugs), 'with bugs;', len(stds), 'citing standards;', len(towns), 'towns;', len(art_list), 'articles;', len(clear), 'rewritten;', ', '.join(f"{c['code']} {len(c['status'])}+{len(c['added'])}" for c in codes))
