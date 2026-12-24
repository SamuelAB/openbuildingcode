"""Build data/diffs/overview.json: one row per jurisdiction saying how far its code departs from the
National Building Code. Reads tools/sources.json, data/diffs/*.json, data/amendments/*.json and
data/jurisdictions.json. Run: python3 tools/build_overview.py"""
import json, re, pathlib
ROOT = pathlib.Path(__file__).resolve().parent.parent
src = json.load(open(ROOT / 'tools/sources.json'))
jur = {j['code']: j for j in json.load(open(ROOT / 'data/jurisdictions.json'))['jurisdictions']}
TOTAL = 2046  # articles in the National Building Code 2020, Divisions A to C, as counted for Ontario
MODEL = {
 'QC': 'own', 'AB': 'own', 'BC': 'own', 'ON': 'amend', 'SK': 'amend', 'MB': 'amend', 'NB': 'amend', 'NS': 'amend',
 'PE': 'amend', 'YT': 'amend', 'NT': 'amend', 'NL': 'amend', 'NU': 'older', 'VAN': 'city',
}
rows = []
for s in src['jurisdictions']:
    c = s['code']; j = jur.get(c, {})
    r = {'code': c, 'name': j.get('name', {'VAN': 'Vancouver'}.get(c, c)), 'model': MODEL.get(c, 'amend'),
         'label': s['label'], 'in_force': j.get('nbc', ''), 'detail': None}
    if s['status'] == 'done':
        d = json.load(open(ROOT / f'data/diffs/{c}.json')); t = d['totals']
        base = t['identical'] + t['changed'] + t['removed']
        r.update(detail='diff', touched=t['changed'] + t['removed'], total=base, pct=round(100 * (t['changed'] + t['removed']) / base),
                 added=t['added'], removed=t['removed'], changed=t['changed'], substantive=t['substantive'], minimum=False)
    elif s['status'] == 'done-amendments':
        d = json.load(open(ROOT / f'data/amendments/{c}.json'))
        if 'touched_share' in d:
            ts = d['touched_share']; r.update(touched=ts['touched'], total=ts['total'], pct=ts['pct'], minimum=False)
        else:
            arts = {m.group(0) for i in d['items'] for m in [re.search(r'\d+\.\d+\.\d+\.\d+', i['ref'])] if m}
            wider = [i['ref'] for i in d['items'] if not re.search(r'\d+\.\d+\.\d+\.\d+', i['ref'])]
            n = len(arts) + len(wider)
            r.update(touched=n, total=TOTAL, pct=round(100 * n / TOTAL, 1), minimum=bool(wider), wider=wider)
        r.update(detail='amendments', amendments=d['count'], regulation=d.get('regulation', ''))
    else:
        r.update(pct=None, todo=s.get('todo', s['status']))
    rows.append(r)
order = {'own': 0, 'amend': 1, 'older': 2, 'city': 3}
rows.sort(key=lambda r: (r['pct'] is None, -(r['pct'] or 0)))
# national editions compared with 2020 (not a jurisdiction, so kept out of the ranking)
editions = []
for code, name, label, blurb in [('NBC2025', 'National code 2025', 'National Building Code 2025, compared with the 2020 edition',
                                 'Published December 22, 2025. Find your code lists who has adopted it.')]:
    f = ROOT / f'data/diffs/{code}.json'
    if f.exists():
        t = json.load(open(f))['totals']
        editions.append({'code': code, 'name': name, 'label': label, 'blurb': blurb, 'edition': True, 'detail': 'diff',
                         'changed': t['changed'], 'added': t['added'], 'removed': t['removed'], 'substantive': t['substantive']})
doc = {'as_of': '2026-12-14', 'base': 'National Building Code 2020',
       'models': {'own': 'Publishes its own edition of the code', 'amend': 'Adopts the national code and lists its changes', 'older': 'Still on an older national edition', 'city': 'A city with its own code'},
       'note': 'Share of national articles changed or removed. For provinces that amend by regulation it counts provisions named in the amendments; a change to a whole Section or Part counts once, so the true share is higher (marked minimum).',
       'rows': rows, 'editions': editions}
json.dump(doc, open(ROOT / 'data/diffs/overview.json', 'w'), indent=1, ensure_ascii=False)
for r in rows: print(r['code'], r.get('pct'), r.get('minimum'), r['model'])
