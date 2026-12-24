"""Turn a raw diff (from diffcodes.py) into the trimmed JSON the site reads.
No code wording is kept: the site cites article numbers, counts the words that
differ and links to the official texts. It does not republish the codes (copyright)."""
import json, sys
from collections import defaultdict

def klass(c):
    if c.get('suspect'): return 'unreadable'  # the parser lost or mixed up this Article's text; not counted as a change in the rule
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
        e = {'div': c['div'], 'art': c['art'], 'title': c['title'], 'class': k,
             'changed_words': c['changed_words'], 'similarity': c['similarity']}
        if c.get('new_art') and c['new_art'] != c['art']: e['new_art'] = c['new_art']  # same rule under another number
        changed.append(e)
    unread = sum(1 for a in r['added'] + r['removed'] if a.get('suspect'))
    r['added'] = [a for a in r['added'] if not a.get('suspect')]; r['removed'] = [a for a in r['removed'] if not a.get('suspect')]
    for a in r['added']: parts[f"{a['div']}-{a['art'].split('.')[0]}"]['added'] += 1
    for a in r['removed']: parts[f"{a['div']}-{a['art'].split('.')[0]}"]['removed'] += 1
    doc = {'code': code, 'name': name, 'base': base_label, 'other': other_label,
           'base_url': base_url, 'other_url': other_url, 'method': 'automated article-level diff of the official PDFs; Articles are paired by number and title, or by matching text when the number moved; verify before citing',
           'totals': {'identical': r['same'], 'changed': len(r['changed']), 'added': len(r['added']), 'removed': len(r['removed']),
                      'substantive': sum(1 for c in changed if c['class'] == 'substantive'),
                      'renumbered': sum(1 for c in changed if c.get('new_art')) + sum(1 for x in r.get('renumbered', []) if not any(c['art'] == x['art'] and c['div'] == x['div'] for c in changed)),
                      'reused': sum(1 for a in r['removed'] if a.get('reused_for')),
                      'unreadable': unread + sum(1 for c in changed if c['class'] == 'unreadable')},
           'parts': dict(sorted(parts.items(), key=lambda x: (x[0][0], int(x[0][2:])))),
           'changed': changed,
           'added': [{'div': a['div'], 'art': a['art'], 'title': a['title']} for a in r['added']],
           'removed': [{'div': a['div'], 'art': a['art'], 'title': a['title'], **({'reused_for': a['reused_for']} if a.get('reused_for') else {})} for a in r['removed']]}
    json.dump(doc, open(out, 'w'), ensure_ascii=False, indent=1)
    print(out, doc['totals'])

if __name__ == '__main__':
    main(*sys.argv[1:])
