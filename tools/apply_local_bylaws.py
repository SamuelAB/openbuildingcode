"""Apply data/local-bylaws.json (one record per town: its building by-law, code edition, rules for houses)
and data/local-bylaw-rules.json (what each province or territory lets towns change) to data/municipalities.json
(map notes), data/access-tree.json (Local by-laws page) and data/bylaw-houses.json (house summaries).
Run: python3 -I tools/apply_local_bylaws.py"""
import json, re, unicodedata
def slug(s):
    s = unicodedata.normalize('NFKD', s).encode('ascii', 'ignore').decode().lower(); return re.sub(r'[^a-z0-9]+', '-', s).strip('-')
ALIAS = {'portugal-cove-st-phillip-s': 'portugal-cove-st-phillips'}
recs = json.load(open('data/local-bylaws.json', encoding='utf-8'))
RULES = json.load(open('data/local-bylaw-rules.json', encoding='utf-8'))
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
        if r['status'] == 'unchecked':
            return f"Quebec's code leaves out most houses, so {town} regulates them by its own construction by-law. We have not looked for it yet."
        if r['status'] == 'missing':
            return f"Quebec's code leaves out most houses, so {town} covers them with its own construction by-law{f' ({what})' if what else ''}. We could not find its text online. {r['why']}".strip()
        return ' '.join(x for x in [f"Quebec's code leaves out most houses, so {town}'s own construction by-law{f' ({what})' if what else ''} sets the rules for them.", edition_sentence(r)] if x)
    if r['status'] == 'unchecked':
        return f"{town}'s development regulations are posted by the province. We have not yet read whether they apply the building code."
    if r['status'] == 'none': return r['why']
    if r['prov'] == 'NL':
        if r['status'] == 'missing': return r['why']
        return ' '.join(x for x in [f"{town} sets its building rules in its {what or 'own by-law'}.", edition_sentence(r)] if x)
    if r['status'] == 'missing': return f"We could not find {town}'s building by-law online. {r['why']}"
    k, lvl = r.get('kind'), 'territorial' if r['prov'] in ('YT', 'NT', 'NU') else 'provincial'
    if k == 'own-code': return f"{town} has its own building code{f', {what}' if what else ''}."
    if k == 'adds': return f"{town}'s building by-law{f' ({what})' if what else ''} adds local rules above the {lvl} code."
    return f"{town}'s building by-law{f' ({what})' if what else ''} sets permits, fees and inspections; the {lvl} code's technical rules apply unchanged."
# map
md = json.load(open('data/municipalities.json', encoding='utf-8')); n = 0
for p in md['places']:
    r = by.get((p['prov'], slug(p['name'])))
    if not r or p.get('dir') == 'MTL': continue
    p['note'] = note(r, p['name']); n += 1
    p['bylaw'] = {k: r[k] for k in ('name', 'url', 'status', 'edition', 'edition_year', 'dynamic', 'adopted', 'houses', 'read')}
    p['bylaw']['why'] = r['why']
    p.pop('links', None)  # the map shows the by-law link from access-tree.json
    if r.get('kind') == 'adds' and p['rules'] == 'provincial': p['rules'] = 'adds-standard'
for p in md['places']:
    if 'Ask the town office' in p.get('note', ''): raise SystemExit(f"unmatched town still says ask the town office: {p['name']}")
json.dump(md, open('data/municipalities.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
# Local by-laws page
t = json.load(open('data/access-tree.json', encoding='utf-8'))
t['statuses'].setdefault('none', {'label': 'No local by-law', 'short': 'none', 'plain': 'The town has no building by-law of its own: the province, territory or a regional body issues building permits there.'})
have = {g['parent'] for g in t['groups']}
for P in dict.fromkeys(r['prov'] for r in recs):
    if P not in have: t['groups'].append({'parent': P, 'rules': 'bylaw', 'label': 'municipalities with their own building by-law', 'status': 'missing', 'checked': []})
for g in t['groups']:
    if g['parent'] in RULES: g['allows'] = RULES[g['parent']]['text']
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
    if k in hd['towns'] or not r['houses'] or r['status'] == 'missing' or (r['prov'] in ('QC', 'NL') and not r['read']): continue
    hd['towns'][k] = {'town': r['town'], 'code': r['edition'] or '', 'rules': r['houses'], 'adopted': (r['adopted'] or '')[:4], 'read': 'full' if r['read'] else 'part'}; added += 1
hd['gap'] = {P: v['text'] for P, v in RULES.items()}
json.dump(hd, open('data/bylaw-houses.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print(f'{n} map places updated, {added} house summaries added')
