#!/usr/bin/env python3
"""Builds data/code/objectives.json: every objective and functional statement of the
National Building Code 2020 (Division A, Parts 2 and 3) and, for every article of
Division B, the objectives and functional statements the code itself attributes to it
(the "Attributions to Acceptable Solutions" tables at the end of Parts 2 to 9).

Run: python3 tools/build_objectives.py /path/to/nbc2020.pdf
The PDF is the free NRC copy listed as "base" in tools/sources.json. Needs pdftotext (poppler).
Each attribution table is printed in two columns, so each page is cropped into its left and
right halves before reading; reading the whole page mixes the two columns.
"""
import json, re, subprocess, sys, collections, os
pdf = sys.argv[1]
ROOT = os.path.join(os.path.dirname(__file__), '..')

def text(first, last, x=None, w=None):
    a = ['pdftotext', '-f', str(first), '-l', str(last)]
    if x is not None: a += ['-x', str(x), '-y', '0', '-W', str(w), '-H', '792']
    return subprocess.run(a + ['-raw' if x is not None else '-layout', pdf, '-'], capture_output=True, text=True).stdout

pages = text(1, 2000).split('\f')
tpages = [i + 1 for i, p in enumerate(pages) if 'Functional Statements and Objectives' in p]
cols = ''.join(text(p, p, 0, 306) + '\n' + text(p, p, 306, 306) + '\n' for p in tpages)
tok = re.compile(r'(?m)^(\d{1,2}\.\d{1,2}\.\d{1,2}\.\d{1,2}\.)\s+([A-Z][^\n]*)$|\((\d+)\)|\[([^\]\[]*?-\s*O[^\]\[]*?)\]')
arts = collections.OrderedDict(); art = None
for m in tok.finditer(cols):
    if m.group(1):
        if 'Attributions to Acceptable Solutions' in m.group(2) or m.group(2).startswith('Table'): continue
        art = m.group(1); arts.setdefault(art, {'title': m.group(2).strip(), 'pairs': set()})
    elif m.group(4) and art:
        b = re.sub(r'\s+', '', m.group(4)); fs, obs = b.split('-', 1)
        for f in fs.split(','):
            for o in obs.split(','):
                if re.fullmatch(r'F\d+', f) and re.fullmatch(r'O[SHAPE]\d(\.\d)?', o): arts[art]['pairs'].add((f, o))

meta = json.load(open(os.path.join(os.path.dirname(__file__), 'objectives_meta.json')))
by_obj = collections.Counter(); by_fs = collections.Counter(); by_part = collections.defaultdict(collections.Counter)
out_arts = {}
for a, v in arts.items():
    pairs = sorted(v['pairs'])
    if not pairs: continue
    out_arts[a] = {'t': v['title'], 'f': sorted({p[0] for p in pairs}, key=lambda s: int(s[1:])), 'o': sorted({p[1] for p in pairs})}
    for o in out_arts[a]['o']: by_obj[o] += 1; by_part[o][a.split('.')[0]] += 1
    for f in out_arts[a]['f']: by_fs[f] += 1
for o in meta['objectives']:
    o['articles'] = by_obj.get(o['id'], 0); o['by_part'] = dict(sorted(by_part.get(o['id'], {}).items(), key=lambda kv: int(kv[0])))
for f in meta['functions']: f['articles'] = by_fs.get(f['id'], 0)
meta['articles'] = out_arts
meta['stats'] = {'articles_with_attributions': len(out_arts), 'pages_read': len(tpages)}
json.dump(meta, open(os.path.join(ROOT, 'data/code/objectives.json'), 'w'), ensure_ascii=False, separators=(',', ':'))
print(len(out_arts), 'articles;', sum(1 for o in meta['objectives'] if o['articles']), 'objectives used')
