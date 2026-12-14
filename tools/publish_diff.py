"""Turn a raw diff (from diffcodes.py) into the trimmed JSON the site reads.
Snippets are cut short on purpose: the site cites article numbers and links to the
official text; it does not republish the code (Crown copyright)."""
import json, sys
from collections import defaultdict

SNIP = 160

def klass(c):
    w = c['changed_words']
    if w <= 3: return 'editorial'
    if w <= 15: return 'minor'
    return 'substantive'

def main(raw, out, code, name, base_label, other_label, base_url, other_url):
    r = json.load(open(raw))
    parts = defaultdict(lambda: {'changed': 0, 'substantive': 0, 'added': 0, 'removed': 0})
    changed = []
    for c in r['changed']:
        k = klass(c); p = f"{c['div']}-{c['art'].split('.')[0]}"
        parts[p]['changed'] += 1; parts[p]['substantive'] += k == 'substantive'
        changed.append({'div': c['div'], 'art': c['art'], 'title': c['title'], 'class': k,
                        'changed_words': c['changed_words'], 'similarity': c['similarity'],
                        'ops': [{'op': o['op'], 'from': o['from'][:SNIP], 'to': o['to'][:SNIP]} for o in c['ops'][:6]]})
    for a in r['added']: parts[f"{a['div']}-{a['art'].split('.')[0]}"]['added'] += 1
    for a in r['removed']: parts[f"{a['div']}-{a['art'].split('.')[0]}"]['removed'] += 1
    doc = {'code': code, 'name': name, 'base': base_label, 'other': other_label,
           'base_url': base_url, 'other_url': other_url, 'method': 'automated article-level diff of the official PDFs; verify before citing',
           'totals': {'identical': r['same'], 'changed': len(r['changed']), 'added': len(r['added']), 'removed': len(r['removed']),
                      'substantive': sum(1 for c in changed if c['class'] == 'substantive')},
           'parts': dict(sorted(parts.items(), key=lambda x: (x[0][0], int(x[0][2:])))),
           'changed': changed,
           'added': [{'div': a['div'], 'art': a['art'], 'title': a['title']} for a in r['added']],
           'removed': [{'div': a['div'], 'art': a['art'], 'title': a['title']} for a in r['removed']]}
    json.dump(doc, open(out, 'w'), ensure_ascii=False, indent=1)
    print(out, doc['totals'])

if __name__ == '__main__':
    main(*sys.argv[1:])
