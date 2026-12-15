"""Build one Clear Code volume (a data/code/nbc2020-<id>.json file) from writer batches, with coverage and word counts.
Usage: python3 tools/build_volume.py nbc.txt <id> "<title>" "<scope>" "<B:4,B:5 ...>" batch1.json [batch2.json ...]
A batch is {"chapters": [...], "groups": [...], "rules": [...]} (see /tmp writer brief). nbc.txt is `pdftotext` output
(no -layout) of the NBC 2020 PDF. Only counts and titles are stored, never NBC text."""
import json, re, sys
sys.path.insert(0, 'tools')
from parse import parse

src, vid, title, scope, parts = sys.argv[1:6]
parts = [tuple(p.split(':')) for p in parts.split(',')]  # (division, Part number)
arts, titles, order, _ = parse(src)

# Section titles, by division: page headers ("Division B 4-12") tell which division a heading is in
sec_title, div = {}, 'A'
lines = [l.strip() for l in open(src, encoding='utf-8', errors='replace')]
for i, l in enumerate(lines):
    m = re.match(r'^Division ([ABC])\b', l) or re.match(r'^\d+-\d+ Division ([ABC])$', l)
    if m: div = m.group(1); continue
    m = re.match(r'^Section (\d+\.\d+)\. ([A-Z].+)$', l)
    if m and (div, m.group(1)) not in sec_title:
        t = m.group(2)
        if re.search(r'\b(and|for|of|to)$', t) and i + 1 < len(lines): t += ' ' + lines[i + 1]  # title wraps in the PDF
        sec_title[(div, m.group(1))] = t
sec_title.setdefault(('C', '1.2'), 'Terms and Abbreviations'); sec_title.setdefault(('C', '2.2'), 'Administration')

FOOT = re.compile(r'^(National Building Code of Canada|Division [ABC]|©|\d+-\d+ Division [ABC]|Division [ABC] \d+-\d+)')
words = lambda s: len(re.findall(r"[A-Za-z0-9][A-Za-z0-9.,'’()/-]*", s))

chapters, groups, rules = [], [], []
for f in sys.argv[6:]:
    b = json.load(open(f))
    chapters += b['chapters']; groups += b['groups']
    for r in b['rules']:
        s = r['source']
        s['also'] = [a.split(':')[-1] for a in s.get('also', [])]
        if not s['also']: s.pop('also')
        rules.append(r)
ids = [r['id'] for r in rules]
dup = {i for i in ids if ids.count(i) > 1}
assert not dup, dup

story = []
for n, c in enumerate(chapters, 1):
    story.append({'id': c['id'], 'n': n, 'title': c['title'], 'q': c.get('q', ''), 'text': c.get('text', ''),
                  'groups': [g['id'] for g in groups if g.get('step') == c['id']]})

done, counts = set(), {}
for r in rules:
    d = r['source'].get('division', 'B')
    for a in [r['source']['article'], *r['source'].get('also', [])]:
        done.add((d, a))
        if (d, a) in arts and (d, a) not in counts:
            body = '\n'.join(l for l in arts[(d, a)].split('\n') if not FOOT.match(l))
            body = re.split(r'\n\d+\.\d+\.\d+\.\n', body)[0]
            counts[(d, a)] = min(3000, words(titles[(d, a)] + '\n' + body))
sections = []
for k in order:
    if (k[0], k[1].split('.')[0]) not in parts: continue
    sec = '.'.join(k[1].split('.')[:2])
    label = sec if len({p[0] for p in parts}) == 1 else f'{k[0]} {sec}'
    if not sections or sections[-1]['section'] != label:
        sections.append({'section': label, 'title': sec_title.get((k[0], sec), ''), 'articles': 0, 'rewritten': 0})
    sections[-1]['articles'] += 1
    sections[-1]['rewritten'] += k in done
missing = [k for k in order if (k[0], k[1].split('.')[0]) in parts and k not in done]
doc = {
    'edition': 'Clear Code pilot 0.1', 'status': 'draft: not reviewed by a code official', 'title': title,
    'based_on': {'code': 'National Building Code of Canada 2020', 'short': 'NBC 2020', 'volume': scope,
                 'url': 'https://nrc-publications.canada.ca/eng/view/ft/?id=515340b5-f4e0-4798-be69-692e4ec423e8&dsl=en',
                 'copyright': 'The NBC is © His Majesty the King in Right of Canada, as represented by the National Research Council of Canada. This file is an independent plain-language summary in our own words. It does not reproduce the NBC text. Values and article numbers are cited so every rule can be checked against the original.'},
    'scope': scope,
    'how_to_read': "Each rule says in plain words what the cited Articles require. 'also' lists further Articles the same rule covers.",
    'groups': [{'id': g['id'], 'title': g['title']} for g in groups], 'rules': rules, 'story': story,
    'coverage': {'code': 'NBC 2020 ' + scope, 'note': 'Article counts from the NBC 2020 PDF, by Section; rewritten = Articles with at least one Clear Code rule.',
                 'articles': sum(s['articles'] for s in sections), 'rewritten': sum(s['rewritten'] for s in sections), 'sections': sections},
    'stats': {'articles': len(counts), 'original_words': sum(counts.values()), 'clear_words': sum(words(r['plain']) for r in rules),
              'note': 'Original counts include article titles, sentence and table text of the covered NBC articles, without page headers. Clear counts are the plain-language sentences only.'}
}
json.dump(doc, open(f'data/code/nbc2020-{vid}.json', 'w'), indent=1, ensure_ascii=False)
print(vid, len(rules), 'rules,', doc['coverage']['rewritten'], 'of', doc['coverage']['articles'], 'Articles;', doc['stats']['original_words'], '->', doc['stats']['clear_words'], 'words; missing', missing[:8])
