#!/usr/bin/env python3
"""Check every number in the Clear Code rewrite against the official text.

For each rewritten rule, take the numbers in its plain wording (sizes, counts,
temperatures, areas) and look for each one in the official Article the rule
cites, then in the rest of that Section, then anywhere in the code. A number
that is not in the rule's own Section is listed for a person to read.

This finds a mistyped or invented number. It does not show that a number sits
beside the right condition, or that the rewrite left nothing out.

The official text is not kept in this repository (copyright). Get the PDF from
the NRC archive (tools/sources.json), run `pdftotext nbc2020.pdf nbc2020.txt`,
then:  python3 tools/check_numbers.py nbc2020.txt
Writes data/code/number-check.json (counts and rule ids only).
"""
import sys, re, json, glob, os, datetime
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import parse

NUM = re.compile(r'(?<![\w.])\d{1,3}(?:[ \u00a0\u202f]\d{3})+(?:\.\d+)?(?![\d])|(?<![\w.])\d+(?:\.\d+)?(?![\d])')
REFS = re.compile(r'\b\d+(?:\.\d+){2,}\.?(?:\(\d+\))?|\b(?:Part|Section|Subsection|Table|Sentence|Article|Group|Division)s? [\dA-Z][\d.A-Z-]*'
                  r'|\b[A-Z]{2,}[A-Z/ -]*\d[\w./-]*|\b(?:19|20)\d\d\b|\b\d+M\b')

def flat(v):
    v = re.sub(r'[ \u00a0\u202f]', '', v)
    return v.rstrip('0').rstrip('.') if '.' in v else v

def numbers(text, small=False):
    text = REFS.sub(' ', text)
    out = set()
    for m in NUM.finditer(text):
        v = flat(m.group(0))
        if not small and '.' not in v and int(v) < 10:
            continue                       # 1 to 9 appear in every Article
        out.add(v)
    return out

def main(src):
    arts, _, _, _ = parse.parse(src)
    section = {}
    for (div, a), t in arts.items():
        k = '.'.join(a.split('.')[:2])
        section[k] = section.get(k, '') + ' ' + t
    everything = numbers(open(src, encoding='utf-8', errors='replace').read(), True)
    cache = {}
    result = {'checked': datetime.date.today().isoformat(), 'source': 'National Building Code of Canada 2020, official PDF',
              'method': 'Each number in a rule\'s plain wording is looked up in the official Article it cites, then in that Section, then in the whole code.',
              'limits': 'Finds a mistyped or invented number. Does not show that the number sits beside the right condition or that nothing was left out.',
              'parts': {}, 'totals': {}}
    tot = dict(rules=0, numbers=0, in_article=0, in_section=0, elsewhere=0, not_found=0)
    for f in sorted(glob.glob('data/code/nbc2020-part*.json')):
        d = json.load(open(f)); c = dict(rules=0, numbers=0, in_article=0, in_section=0, elsewhere=0, not_found=0); todo = []
        for r in d['rules']:
            s = r.get('source') or {}
            if not s.get('article'): continue
            ns = numbers(r.get('plain', ''))
            if not ns: continue
            keys = [s['article'], *s.get('also', [])]
            own = numbers(' '.join(arts.get((dv, k), '') for k in keys for dv in ('A', 'B', 'C')), True)
            sk = '.'.join(s['article'].split('.')[:2])
            sec = cache.setdefault(sk, numbers(section.get(sk, ''), True))
            c['rules'] += 1; miss = []
            for v in ns:
                c['numbers'] += 1
                if v in own: c['in_article'] += 1
                elif v in sec: c['in_section'] += 1
                elif v in everything: c['elsewhere'] += 1; miss.append(v)
                else: c['not_found'] += 1; miss.append(v)
            if miss: todo.append({'rule': r['id'], 'article': s['article'], 'numbers': sorted(miss)})
        name = os.path.basename(f)[:-5]
        result['parts'][name] = {**c, 'to_read': todo}
        for k in tot: tot[k] += c[k]
        print(name, c)
    result['totals'] = tot
    json.dump(result, open('data/code/number-check.json', 'w'), indent=1, ensure_ascii=False)
    print('total', tot)

if __name__ == '__main__':
    if len(sys.argv) != 2: sys.exit(__doc__)
    main(sys.argv[1])
