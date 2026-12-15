"""Count, for each Section of NBC Part 9, how many Articles exist and how many Clear Code rewrites.
Usage: python3 tools/code_coverage.py nbc.txt data/code/nbc2020-part9.json data/code/coverage.json
nbc.txt is `pdftotext` output (no -layout) of the NBC 2020 PDF. Stores counts and Section titles only."""
import json, re, sys
sys.path.insert(0, 'tools')
from parse import parse

arts, titles, order, _ = parse(sys.argv[1])
text = open(sys.argv[1], encoding='utf-8', errors='replace').read().split('\n')
names = {}
for i, l in enumerate(text):
    m = re.match(r'^Section (9\.\d+)\. (.+)$', l.strip())
    if m and m.group(1) not in names:
        t = m.group(2).strip()
        nxt = text[i + 1].strip() if i + 1 < len(text) else ''
        if nxt and nxt[0].islower() or nxt.startswith(('Control', 'Form', 'Flues', 'Condensation')):
            t += ' ' + nxt
        names[m.group(1)] = t
names.update({'9.13': 'Dampproofing, Waterproofing and Soil Gas Control', '9.20': 'Masonry and Insulating Concrete Form Walls Not in Contact with the Ground'})  # titles that wrap in the PDF
rules = json.load(open(sys.argv[2]))['rules']
done = {a for r in rules if r['source'].get('division', 'B') == 'B' for a in [r['source']['article'], *r['source'].get('also', [])]}
sections = []
for k in order:
    if k[0] != 'B' or not k[1].startswith('9.'): continue
    sec = '.'.join(k[1].split('.')[:2])
    if not sections or sections[-1]['section'] != sec:
        sections.append({'section': sec, 'title': names.get(sec, ''), 'articles': 0, 'rewritten': 0})
    sections[-1]['articles'] += 1
    sections[-1]['rewritten'] += k[1] in done
out = {'code': 'NBC 2020 Division B Part 9', 'note': 'Article counts from the NBC 2020 PDF; rewritten = Articles with at least one Clear Code rule.',
       'articles': sum(s['articles'] for s in sections), 'rewritten': sum(s['rewritten'] for s in sections), 'sections': sections}
json.dump(out, open(sys.argv[3], 'w'), indent=1, ensure_ascii=False)
print(out['rewritten'], 'of', out['articles'])
