"""Apply data/local-bylaws.json (one record per Quebec and Newfoundland and Labrador town: its building
by-law, code edition, rules for houses) to data/municipalities.json (map notes) and data/access-tree.json
(Local by-laws page). Run: python3 -I tools/apply_local_bylaws.py"""
import json, re, unicodedata
def slug(s):
    s = unicodedata.normalize('NFKD', s).encode('ascii', 'ignore').decode().lower(); return re.sub(r'[^a-z0-9]+', '-', s).strip('-')
ALIAS = {'portugal-cove-st-phillip-s': 'portugal-cove-st-phillips'}
recs = json.load(open('data/local-bylaws.json', encoding='utf-8'))
by = {(r['prov'], ALIAS.get(slug(r['town']), slug(r['town']))): r for r in recs}
def year(r): return (re.match(r'\d{4}', r.get('adopted') or '') or [None])[0]
def edition_sentence(r):
    if r['edition']:
        return f"It applies the {r['edition'].rstrip('.')}" + (', and later changes to the code apply automatically.' if r['dynamic'] and 'automatic' not in r['edition'] and 'amended' not in r['edition'] else '.')
    if r['houses'] and r['status'] != 'missing': return 'It names no building code edition.'
    if r['status'] != 'missing': return 'We have not yet read which code edition it uses.'
    return ''
def note(r, town):
    nm = re.sub(r'^' + re.escape(town) + r'\s*:\s*', '', r['name'] or '')
    nm = re.sub(r'\s*\(([^()]*)\)', r' \1', nm).strip()
    nm = nm if nm and slug(nm) != slug(town) else ''
    y = year(r); what = f"{nm}{f', adopted {y}' if y and nm else ''}"
    if r['prov'] == 'QC':
        if r['status'] == 'missing':
            return f"Quebec's code leaves out most houses, so {town} covers them with its own construction by-law{f' ({what})' if what else ''}. We could not find its text online. {r['why']}".strip()
        return ' '.join(x for x in [f"Quebec's code leaves out most houses, so {town}'s own construction by-law{f' ({what})' if what else ''} sets the rules for them.", edition_sentence(r)] if x)
    if r['status'] == 'unchecked':
        return f"{town}'s development regulations are posted by the province. We have not yet read whether they apply the building code."
    if r['status'] in ('missing', 'none'): return r['why']
    return ' '.join(x for x in [f"{town} sets its building rules in its {what or 'own by-law'}.", edition_sentence(r)] if x)
# map
md = json.load(open('data/municipalities.json', encoding='utf-8')); n = 0
for p in md['places']:
    r = by.get((p['prov'], slug(p['name'])))
    if not r or p.get('dir') == 'MTL': continue
    p['note'] = note(r, p['name']); n += 1
    p['bylaw'] = {k: r[k] for k in ('name', 'url', 'status', 'edition', 'edition_year', 'dynamic', 'adopted', 'houses', 'read')}
    p['bylaw']['why'] = r['why']
    p.pop('links', None)  # the map shows the by-law link from access-tree.json
for p in md['places']:
    if 'Ask the town office' in p.get('note', ''): raise SystemExit(f"unmatched town still says ask the town office: {p['name']}")
json.dump(md, open('data/municipalities.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
# Local by-laws page
t = json.load(open('data/access-tree.json', encoding='utf-8'))
for g in t['groups']:
    if g['parent'] not in ('QC', 'NL'): continue
    order = {slug(d['town']): i for i, d in enumerate(g.get('checked', []))}  # keep the page's order (largest places first)
    g['checked'] = [{'town': r['town'], 'name': r['name'] or r['town'], 'status': r['status'],
                     'why': r['why'] + (f" Code named: {r['edition'].rstrip('.')}." if r['edition'] else ''), 'url': r['url'],
                     **({'houses': r['houses']} if r['houses'] else {})}
                    for r in sorted((r for r in recs if r['prov'] == g['parent']), key=lambda r: order.get(slug(r['town']), 10**6))]
json.dump(t, open('data/access-tree.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
# house summaries (data/bylaw-houses.json, shown by assets/houses.js): add towns not summarised yet, never overwrite
norm = lambda x: re.sub(r'[^a-z0-9]', '', unicodedata.normalize('NFD', x).encode('ascii', 'ignore').decode().lower())
hd = json.load(open('data/bylaw-houses.json', encoding='utf-8')); added = 0
for r in recs:
    k = f"{r['prov']}|{norm(r['town'])}"
    if k in hd['towns'] or not r['read'] or not r['houses'] or r['status'] == 'missing': continue
    hd['towns'][k] = {'town': r['town'], 'code': r['edition'] or '', 'rules': r['houses'], 'adopted': (r['adopted'] or '')[:4], 'read': 'full'}; added += 1
json.dump(hd, open('data/bylaw-houses.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print(f'{n} map places updated, {added} house summaries added')
