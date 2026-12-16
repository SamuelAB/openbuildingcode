"""Build the Clear Code volume of another 2020 national model code (Fire, Plumbing, Energy) from writer batches,
and mark its Articles as rewritten on the code map.

Usage: python3 tools/build_code_volume.py CODE batch1.json [batch2.json ...]     (CODE = NFC, NPC or NECB)
A batch is {"chapters", "groups", "rules", "issues"} (see docs/CLEAR-CODE.md); issues carry a temporary "key" that rules cite.
Writes data/code/<code>2020.json, adds the issues to data/issues.json (ids CA-5xx Plumbing, CA-6xx Energy, CA-7xx Fire;
a rerun replaces that range), and writes "clear" and "rules" into data/code/codemap-<CODE>.json.
Article list, word counts and Section names come from data/code/codemap-<CODE>.json, so no PDF is needed.
Stores our own words, numbers and Article references only, never the code's text."""
import json, re, sys

code, files = sys.argv[1], sys.argv[2:]
NAMES = {'NPC': ('National Plumbing Code of Canada 2020', 'Plumbing Code', 500, 'npc'),
         'NECB': ('National Energy Code of Canada for Buildings 2020', 'Energy Code', 600, 'necb'),
         'NFC': ('National Fire Code of Canada 2020', 'Fire Code', 700, 'nfc')}
name, short, base, low = NAMES[code]
cm_path = f'data/code/codemap-{code}.json'
cm = json.load(open(cm_path))
arts = {(a['d'], a['a']): a for a in cm['articles']}
key = lambda d, a: ('ABC'.index(d), tuple(int(x) for x in a.strip('.').split('.')))
words = lambda s: len(re.findall(r"[A-Za-z0-9][A-Za-z0-9.,'’()/-]*", s))

chapters, groups, rules, issues = {}, [], [], []
for f in files:
    b = json.load(open(f))
    for c in b['chapters']: chapters.setdefault(c['id'], c)
    groups += b['groups']
    tmp = {}
    for i in b.get('issues', []):
        issues.append(i); tmp[i['key']] = i
    for r in b['rules']:
        r['issues'] = [tmp[k] for k in r.get('issues', []) if k in tmp]  # objects for now, ids below
        rules.append(r)

# ids: unique (a second rule with the same id gets its Article number added)
seen = set()
for r in rules:
    if r['id'] in seen: r['id'] += '-' + r['source']['article'].strip('.').replace('.', '-')
    assert r['id'] not in seen, r['id']; seen.add(r['id'])

# issues: number them in Article order, add to data/issues.json
def first_art(i):
    a = (i.get('articles') or ['B|9.9.9.9.'])[0]
    d, n = a.split('|') if '|' in a else ('B', a)
    n = '.'.join(re.findall(r'\d+', n)[:4]) + '.'
    try: return key(d, n)
    except Exception: return (9,)
issues.sort(key=first_art)
url = cm['source_url']
book = lambda rid: f'book.html?part={low}#r-{rid}'
by_obj = {}
for n, i in enumerate(issues, 1):
    i['id'] = f'CA-{base + n}'; by_obj[id(i)] = i['id']
assert len(issues) < 100, 'issue range full'
first_rule = {}
for r in rules:
    for i in r['issues']: first_rule.setdefault(id(i), r['id'])
    r['issues'] = [by_obj[id(i)] for i in r['issues']]
    if not r['issues']: r.pop('issues')
doc_issues = json.load(open('data/issues.json'))
lo, hi = f'CA-{base + 1}', f'CA-{base + 99}'
keep = [x for x in doc_issues['issues'] if not (x['id'].startswith('CA-') and len(x['id']) == 6 and lo <= x['id'] <= hi)]
for i in issues:
    labels = ', '.join(('Div. ' + a.split('|')[0] + ' ' if a.split('|')[0] != 'B' else '') + a.split('|')[-1] for a in (i.get('articles') or []))
    ev = [{'label': f'{short} 2020 {labels or "text"}', 'url': url}]
    if id(i) in first_rule: ev.append({'label': 'Clear Code rewrite (this site)', 'url': book(first_rule[id(i)])})
    keep.append({'id': i['id'], 'jurisdiction': 'CA', 'level': 'national', 'category': i.get('category', 'ambiguity'),
                 'severity': i.get('severity', 'low'), 'status': 'verified', 'title': i['title'],
                 'summary': f"{name}: " + i['summary'], 'evidence': ev, 'proposed_fix': i.get('proposed_fix', '')})
doc_issues['issues'] = keep
json.dump(doc_issues, open('data/issues.json', 'w'), indent=2, ensure_ascii=False)
open('data/issues.json', 'a').write('\n')

# coverage and stats per Section
done = {}
for r in rules:
    s = r['source']; d = s.get('division', 'B')
    for a in [s['article'], *s.get('also', [])]:
        if (d, a) in arts: done.setdefault((d, a), []).append(r)
sections = []
for k in sorted(arts, key=lambda k: key(*k)):
    a = arts[k]; label = f"{k[0]} {a['s']}"
    if not sections or sections[-1]['section'] != label:
        sections.append({'section': label, 'title': cm['sections'].get(f"{k[0]}|{a['s']}", ''), 'articles': 0, 'rewritten': 0})
    sections[-1]['articles'] += 1; sections[-1]['rewritten'] += k in done
missing = [f'{d}|{a}' for (d, a) in arts if (d, a) not in done]

# chapters in code order (one per Section), each listing its groups
story = []
chs = sorted(chapters.values(), key=lambda c: key(c['section'].split()[0], c['section'].split()[1] + '.'))
for n, c in enumerate(chs, 1):
    gs = [g['id'] for g in groups if g.get('step') == c['id']]
    story.append({'id': c['id'], 'n': n, 'title': c['title'], 'q': c.get('q', ''), 'text': c.get('text', ''), 'groups': gs})
out = {
    'edition': 'Clear Code pilot 0.1', 'status': 'draft: not reviewed by a code official', 'title': f'The {short}',
    'based_on': {'code': name, 'short': code + ' 2020', 'volume': 'whole code', 'url': url,
                 'copyright': f'The {name} is © His Majesty the King in Right of Canada, as represented by the National Research Council of Canada. This file is an independent plain-language summary in our own words. It does not reproduce the code text. Values and article numbers are cited so every rule can be checked against the original.'},
    'scope': f'{name}: Divisions A, B and C',
    'how_to_read': "Each rule says in plain words what the cited Articles require. 'also' lists further Articles the same rule covers.",
    'groups': [{'id': g['id'], 'title': g['title']} for g in groups], 'rules': rules, 'story': story,
    'coverage': {'code': name, 'note': 'Article counts from the code PDF, by Section; rewritten = Articles with at least one Clear Code rule.',
                 'articles': len(arts), 'rewritten': len(arts) - len(missing), 'sections': sections},
    'stats': {'articles': len(done), 'original_words': sum(arts[k]['w'] for k in done), 'clear_words': sum(words(r['plain']) for r in rules),
              'note': 'Original counts are the code map word counts of the covered Articles (capped at 3,000 per Article). Clear counts are the plain-language sentences only.'}}
json.dump(out, open(f'data/code/{low}2020.json', 'w'), indent=1, ensure_ascii=False)

# code map: status and rules per Article
clear, rmap = {}, {}
for (d, a), rs in done.items():
    k = f'{d}|{a}'
    clear[k] = {'s': 'bug' if any(r.get('issues') for r in rs) else 'done', 'id': rs[0]['id']}
    rmap[k] = [r['id'] for r in rs]
cm['clear'], cm['rules'] = clear, rmap
cm['bugs'] = {k: sorted({i for r in done[(k.split('|')[0], k.split('|')[1])] for i in r.get('issues', [])}) for k in clear if clear[k]['s'] == 'bug'}
json.dump(cm, open(cm_path, 'w'), ensure_ascii=False, separators=(',', ':'))
print(f'{code}: {len(rules)} rules, {len(issues)} issues ({lo}..), {out["coverage"]["rewritten"]} of {len(arts)} Articles; '
      f'{out["stats"]["original_words"]} -> {out["stats"]["clear_words"]} words; missing {missing[:10]}')
