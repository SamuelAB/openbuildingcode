#!/usr/bin/env python3
"""Withdraw a bug, or put a withdrawn bug back. Nothing is deleted.

  python3 tools/withdraw_bug.py CA-306 "Why the finding fails, with the place in the code that defeats it."
  python3 tools/withdraw_bug.py --restore CA-306

A withdrawn bug moves, whole, from `issues` to `withdrawn` in data/issues.json, with the date, the reason,
the places in the code that were checked and the Clear Code rules that pointed to it. Those rules stop pointing
to it, and the code maps stop colouring its Articles as "has a bug". Its drawing stays in assets/art.js.
--restore moves everything back. After either, run: python3 tools/build_codemap.py, python3 tools/build_search.py,
python3 tools/stamp.py, node tools/check_data.js.
"""
import datetime, glob, json, sys

ISSUES = 'data/issues.json'
VOLUMES = sorted(glob.glob('data/code/nbc2020-*.json')) + ['data/code/nfc2020.json', 'data/code/npc2020.json', 'data/code/necb2020.json']
MAPS = ['data/code/codemap-NFC.json', 'data/code/codemap-NPC.json', 'data/code/codemap-NECB.json']  # the NBC map is rebuilt by build_codemap.py


def load(f): return json.load(open(f, encoding='utf-8'))


def save_issues(doc):
    open(ISSUES, 'w', encoding='utf-8').write(json.dumps(doc, indent=2, ensure_ascii=False) + '\n')


def save_volume(f, doc):
    open(f, 'w', encoding='utf-8').write(json.dumps(doc, indent=1, ensure_ascii=False))


def save_map(f, doc):
    open(f, 'w', encoding='utf-8').write(json.dumps(doc, separators=(',', ':'), ensure_ascii=False))


def withdraw(ids_reasons, date=None):
    """ids_reasons: {id: {"reason": str, "checked": [str]}}"""
    date = date or datetime.date.today().isoformat()
    doc = load(ISSUES)
    gone = set(ids_reasons)
    have = {i['id'] for i in doc['issues']}
    if gone - have: sys.exit('not in the list of bugs: ' + ', '.join(sorted(gone - have)))
    cited = {i: [] for i in gone}
    for f in VOLUMES:
        vol, hit = load(f), False
        for r in vol.get('rules', []):
            mine = [i for i in r.get('issues', []) if i in gone]
            if not mine: continue
            hit = True
            for i in mine: cited[i].append(r['id'])
            r['issues'] = [i for i in r['issues'] if i not in gone]
            if not r['issues']: del r['issues']
        if hit: save_volume(f, vol)
    for f in MAPS:
        cm, hit = load(f), False
        for k in list(cm.get('bugs', {})):
            left = [i for i in cm['bugs'][k] if i not in gone]
            if len(left) == len(cm['bugs'][k]): continue
            hit = True
            if left: cm['bugs'][k] = left
            else:
                del cm['bugs'][k]
                if cm['clear'].get(k, {}).get('s') == 'bug': cm['clear'][k]['s'] = 'done'
        if hit: save_map(f, cm)
    keep, out = [], doc.setdefault('withdrawn', [])
    for i in doc['issues']:
        if i['id'] in gone:
            w = ids_reasons[i['id']]
            i['withdrawn'] = {'date': date, 'reason': w['reason'], 'checked': w.get('checked', []), 'rules': cited[i['id']]}
            out.append(i)
        else: keep.append(i)
    doc['issues'] = keep
    out.sort(key=lambda i: i['id'])
    save_issues(doc)
    return cited


def restore(bug_id):
    doc = load(ISSUES)
    hit = [i for i in doc.get('withdrawn', []) if i['id'] == bug_id]
    if not hit: sys.exit(bug_id + ' is not in the withdrawn list')
    bug = hit[0]
    rules = set(bug.pop('withdrawn').get('rules', []))
    doc['withdrawn'] = [i for i in doc['withdrawn'] if i['id'] != bug_id]
    # put it back after the last bug with a smaller id in the same range
    rest = doc['issues']
    at = max([n for n, i in enumerate(rest) if i['id'][:2] == bug_id[:2] and i['id'] < bug_id], default=len(rest) - 1) + 1
    doc['issues'] = rest[:at] + [bug] + rest[at:]
    save_issues(doc)
    for f in VOLUMES:
        vol, changed = load(f), False
        for r in vol.get('rules', []):
            if r['id'] in rules:
                r['issues'] = sorted(set(r.get('issues', [])) | {bug_id}); changed = True
        if changed: save_volume(f, vol)
    for f in MAPS:
        cm, changed = load(f), False
        for k, c in cm.get('clear', {}).items():
            if rules & set(cm.get('rules', {}).get(k, [])) or c.get('id') in rules:
                cm.setdefault('bugs', {})[k] = sorted(set(cm['bugs'].get(k, [])) | {bug_id}); c['s'] = 'bug'; changed = True
        if changed: save_map(f, cm)
    print(f'{bug_id} is back in the list ({len(rules)} rules point to it again).')


if __name__ == '__main__':
    a = sys.argv[1:]
    if len(a) == 2 and a[0] == '--restore': restore(a[1])
    elif len(a) == 2:
        c = withdraw({a[0]: {'reason': a[1]}})
        print(f'{a[0]} withdrawn ({len(c[a[0]])} rules pointed to it).')
    else: sys.exit(__doc__)
