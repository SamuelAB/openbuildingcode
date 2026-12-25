#!/usr/bin/env python3
"""Check the full second readings in data/local-rules/reread/*.json.

Each file is one town's by-law re-read from its full text: every building rule, with the article, a detailed
summary (v), a short quote from the by-law (q) and, where a value can be tested on a house, tests (t):
  {p: parameter, op: >= | <= | = | in | not-in | required | banned, val, unit,
   applies: {use: [house, two-family, semi, row, multi, mobile, accessory, garage, commercial, industrial, institutional, all],
             where: text, zone: text, new_only: bool}, except: text}
This script checks the shape of every file and, when the by-law texts are at hand (a folder of KEY.md files,
default /mnt/project-files/bylaw-text), that every quote really is in the by-law.
Run:    python3 tools/check_reread.py [/path/to/texts]"""
import glob, json, os, re, sys, unicodedata

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TXT = sys.argv[1] if len(sys.argv) > 1 else '/mnt/project-files/bylaw-text'
SUBJ = {s['id'] for s in json.load(open(os.path.join(ROOT, 'data', 'local-rules', 'subjects.json'), encoding='utf-8'))['subjects']}
OPS = {'>=', '<=', '=', 'in', 'not-in', 'required', 'banned'}
USES = {'house', 'two-family', 'semi', 'row', 'multi', 'mobile', 'accessory', 'garage', 'commercial', 'industrial', 'institutional', 'all'}


def norm(s):
    s = unicodedata.normalize('NFKD', s)
    s = ''.join(c for c in s if not unicodedata.combining(c)).lower()
    s = re.sub(r'</?[a-z][a-z0-9]{0,9}>|[*_#|~]', '', s)   # markdown and html tags left by the PDF reader (not a bare "<")
    s = re.sub(r'[’‘`´]', "'", s).replace('«', '"').replace('»', '"').replace('“', '"').replace('”', '"')
    s = re.sub(r'-\s*\n\s*', '', s)                 # a word cut at a line end
    return re.sub(r'[^a-z0-9]+', '', s)             # compare letters and digits only


bad, n_rules, n_q, n_seen = [], 0, 0, 0
for f in sorted(glob.glob(os.path.join(ROOT, 'data', 'local-rules', 'reread', '*.json'))):
    d = json.load(open(f, encoding='utf-8'))
    name = os.path.basename(f)
    for need in ('key', 'doc', 'read_on', 'rules'):
        if not d.get(need):
            bad.append(f'{name}: no {need}')
    if name != d.get('key', '').replace('|', '_') + '.json':
        bad.append(f'{name}: file name does not match key {d.get("key")}')
    tp = os.path.join(TXT, name[:-5] + '.md')
    text = norm(open(tp, encoding='utf-8').read()) if os.path.exists(tp) else None
    for i, r in enumerate(d.get('rules', [])):
        n_rules += 1
        where = f'{name} rule {i + 1} ({r.get("s")}, art. {r.get("art")})'
        if r.get('s') != 'other' and r.get('s') not in SUBJ:
            bad.append(f'{where}: unknown subject')
        if not r.get('v') or not r.get('art'):
            bad.append(f'{where}: needs a summary and an article')
        if not r.get('q'):
            bad.append(f'{where}: no quote')
        elif text is not None:
            n_q += 1
            if norm(r['q']) in text:
                n_seen += 1
            else:
                bad.append(f'{where}: quote not found in the by-law text: {r["q"][:70]}')
        for t in r.get('t', []):
            if t.get('op') not in OPS or not t.get('p') or 'val' not in t:
                bad.append(f'{where}: test needs p, a known op and val')
            if not set(t.get('applies', {}).get('use', [])) or set(t['applies']['use']) - USES:
                bad.append(f'{where}: test needs applies.use from the known list')
print(f'check_reread: {n_rules} rules; {n_seen} of {n_q} quotes found in the by-law texts at hand.')
if bad:
    print('\n'.join(bad))
    sys.exit(1)
