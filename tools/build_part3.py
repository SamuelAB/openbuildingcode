import json, glob, sys, re
sys.path.insert(0, '/home/user/building-code-canada/tools')
from parse import parse
ROOT = '/home/user/building-code-canada/'
R, G, I, T, F = [], {}, [], {}, {}
seen = set()
for f in sorted(glob.glob('/tmp/p3/out/c*.json')):
    d = json.load(open(f)); ch = d.get('chunk') or f.split('/')[-1][:3]
    for g in d['groups']: G.setdefault(g['id'], g)
    for r in d['rules']:
        r['_chunk'] = ch
        if r['id'] in seen: r['id'] += '-' + ch
        seen.add(r['id']); R.append(r)
    for i in d.get('issues', []): i['_chunk'] = ch; I.append(i)
    T.update(d.get('tables', {}))
    for k, v in d.get('new_facts', {}).items():
        if v.get('type') == 'mm': v = {**v, 'type': 'number', 'unit': 'mm'}
        F.setdefault(k, v)
byid = {r['id']: r for r in R}
# verification
drop, fixsum = set(), {}
for vf in sorted(glob.glob('/tmp/p3/verify/v*.json')):
    v = json.load(open(vf))
    for x in v['issues']:
        if x['verdict'] == 'drop': drop.add(x['key'])
        elif x['verdict'] == 'fix' and x.get('summary'): fixsum[x['key']] = x['summary']
    for x in v['rules']:
        r = byid.get(x['id'])
        if not r: print('verify: no rule', x['id']); continue
        if x.get('plain'): r['plain'] = x['plain']
        if x.get('when') is not None: r['when'] = x['when']
        if x.get('require') is not None: r['require'] = x['require']
# c05-1 duplicates c04-1
alias = {'tmp-c05-1': 'tmp-c04-1'}
drop.add('tmp-c05-1')
ids = {}
n = 301
out_issues = []
for i in I:
    if i['key'] in drop: continue
    ids[i['key']] = f'CA-{n}'; n += 1
    rules = [r['id'] for r in R if i['key'] in r.get('issues', []) or any(alias.get(k) == i['key'] for k in r.get('issues', []))]
    arts = i.get('articles', [])
    out_issues.append({
        'id': ids[i['key']], 'jurisdiction': 'CA', 'level': 'national', 'category': 'ambiguity',
        'severity': i.get('severity', 'low'), 'status': 'verified',
        'title': i['title'], 'summary': fixsum.get(i['key'], i['summary']),
        'evidence': [{'label': 'NBC 2020 Div. B ' + ', '.join(arts), 'url': 'https://nrc-publications.canada.ca/eng/view/ft/?id=515340b5-f4e0-4798-be69-692e4ec423e8&dsl=en'}] +
                    ([{'label': 'Clear Code rewrite of Part 3 (this site)', 'url': f'book.html?part=3#r-{rules[0]}'}] if rules else []),
        'proposed_fix': i.get('proposed_fix', '')})
for r in R:
    iss = [ids[alias.get(k, k)] for k in r.get('issues', []) if alias.get(k, k) in ids]
    iss = list(dict.fromkeys(iss))
    if iss: r['issues'] = iss
    else: r.pop('issues', None)
    # drop overridden_by to missing ids
    if 'overridden_by' in r:
        r['overridden_by'] = [o for o in r['overridden_by'] if o in byid] or None
        if not r['overridden_by']: r.pop('overridden_by')
# order: chunk order already follows the code
arts, titles, order, _ = parse('/tmp/nbc/plain.txt')
done = {a for r in R for a in [r['source']['article'], *r['source'].get('also', [])]}
names = {}
for l in open('/tmp/nbc/plain.txt').read().split('\n'):
    m = re.match(r'^Section (3\.\d+)\. (.+)$', l.strip())
    if m and m.group(1) not in names and not m.group(2)[0].islower(): names[m.group(1)] = m.group(2).strip()
names.update({'3.1': 'General', '3.2': 'Building Fire Safety', '3.3': 'Safety within Floor Areas', '3.4': 'Exits'})
secs = []
for k in order:
    if k[0] != 'B' or not k[1].startswith('3.') or k[1].startswith('3.10.'): continue
    s = '.'.join(k[1].split('.')[:3])
    if not secs or secs[-1]['section'] != s:
        secs.append({'section': s, 'title': '', 'articles': 0, 'rewritten': 0})
    secs[-1]['articles'] += 1; secs[-1]['rewritten'] += k[1] in done
for s in secs:
    s['title'] = titles.get(('B', s['section'] + '.1.'), '')  # filled below from subsection headings
# Subsection titles from layout text "3.2.2. Building Size..."
sub = {}
L = [l.strip() for l in open('/tmp/nbc/plain.txt').read().split('\n')]
for i, l in enumerate(L[:-2]):
    m = re.match(r'^(3\.\d+\.\d+)\.$', l)
    if m and not L[i + 1] and re.match(r'^[A-Z][A-Za-z ,\-]{3,90}$', L[i + 2]) and m.group(1) not in sub: sub[m.group(1)] = L[i + 2]
sub.update({'3.1.2': 'Classification of Buildings or Parts of Buildings by Major Occupancy', '3.2.1': 'General', '3.2.6': 'Additional Requirements for High Buildings', '3.1.9': 'Penetrations in Fire Separations and Fire-Rated Assemblies', '3.4.6': 'Types of Exit Facilities'})  # headings split across pages
for s in secs: s['title'] = sub.get(s['section'], '')
for s in secs:
    if s['section'] == '3.2.2' and '3.2.2.17.' in done: s['articles'] += 1; s['rewritten'] += 1  # the PDF parser merges 3.2.2.17. into 3.2.2.16.
cov = {'code': 'NBC 2020 Division B Part 3', 'note': 'Article counts from the NBC 2020 PDF, by Subsection; rewritten = Articles with at least one Clear Code rule.',
       'articles': sum(s['articles'] for s in secs), 'rewritten': sum(s['rewritten'] for s in secs), 'sections': secs}
missing = [k[1] for k in order if k[0] == 'B' and k[1].startswith('3.') and not k[1].startswith('3.10.') and k[1] not in done]
print('coverage', cov['rewritten'], '/', cov['articles'], 'missing', missing)
STEPS = [
 ('building', 1, 'What you are building', 'What is it used for, how tall, how big, and what is it built of?',
  'Part 3 starts by sorting the building by its main uses (its major occupancies). Use, height in storeys, footprint, the number of streets it faces and whether it has sprinklers then decide how it must be built: combustible, noncombustible or encapsulated mass timber, and how long floors and roofs must resist fire. The size rules are options: a building needs to meet only one option for its use.'),
 ('people', 2, 'How many people', 'How many people will each floor hold?',
  'The occupant load is the number of people the code assumes are in a space: the floor area divided by a fixed area per person for each use, the number of fixed seats, or 2 people per sleeping room.'),
 ('exits', 3, 'What the use and the number of people decide', 'Fire separations, alarms, sprinklers, exits and firefighter access',
  'Use, size and occupant load set which walls and floors must hold back fire, how close windows may be to the property line, which alarms and sprinklers are needed, how many exits each floor needs, how wide they are and how far people may walk to reach them.'),
 ('rooms', 4, 'Rooms and spaces', 'Rules for the spaces inside: care, homes, assembly, industry, washrooms and access for people with disabilities',
  'Each use brings its own rules inside the floor area: seating and aisles in theatres, compartments in hospitals, suites in apartment buildings, toilets for each use, and the barrier-free paths that let everyone in.'),
 ('parts', 5, 'The parts of the building', 'Stairs, ramps, guards, doors, glass and elevators', 'The component rules for large buildings.'),
 ('systems', 6, 'Service spaces and systems', 'Service rooms, shafts, ducts, lighting and emergency power', 'The spaces that carry pipes, ducts and wires, and the power that keeps lights and fire systems running.'),
 ('build', 7, 'Special structures', 'Tents and air-supported structures', 'Temporary and fabric structures.'),
]
gorder = list(G)
story = [{'id': s, 'n': n, 'title': t, 'q': q, 'text': x, 'groups': [g for g in gorder if G[g].get('step') == s]} for s, n, t, q, x in STEPS]
assert all(G[g].get('step') in {s[0] for s in STEPS} for g in G), [g for g in G if G[g].get('step') not in {s[0] for s in STEPS}]
for r in R: r.pop('_chunk', None)
doc = {
 'edition': 'Clear Code pilot 0.1', 'status': 'draft: not reviewed by a code official',
 'based_on': {'code': 'National Building Code of Canada 2020', 'short': 'NBC 2020', 'volume': 'Volume 1, Division B, Part 3',
   'url': 'https://nrc-publications.canada.ca/eng/view/ft/?id=515340b5-f4e0-4798-be69-692e4ec423e8&dsl=en',
   'copyright': 'The NBC is © His Majesty the King in Right of Canada, as represented by the National Research Council of Canada. This file is an independent plain-language summary in our own words. It does not reproduce the NBC text. Values and article numbers are cited so every rule can be checked against the original.'},
 'scope': 'Part 3 (fire protection, occupant safety and accessibility) of Division B: all 542 Articles of Sections 3.1 to 3.9. Not included: the objectives and functional statements table (Section 3.10), the explanatory Notes (Appendix A), and the formulas printed as images in 3.2.3.1.(5), 3.2.3.1.(9) and 3.2.3.14.(1), which are described and cited instead.',
 'how_to_read': "A rule applies when every condition in 'when' is true. If a rule listed in 'overridden_by' also applies, that more specific rule wins. 'require' lists what must be true; items marked manual cannot be checked from the facts yet. The building size Articles (3.2.2.20. to 3.2.2.92.) are alternatives: a building must meet one option for its major occupancy, not all of them.",
 'facts': F, 'groups': [{'id': g, 'title': G[g]['title']} for g in gorder], 'rules': R, 'story': story, 'tables': T, 'coverage': cov}
json.dump(doc, open(ROOT + 'data/code/nbc2020-part3.json', 'w'), indent=1, ensure_ascii=False)
iss = json.load(open(ROOT + 'data/issues.json'))
iss['issues'] = [x for x in iss['issues'] if not re.match(r'CA-3\d\d$', x['id'])] + out_issues
json.dump(iss, open(ROOT + 'data/issues.json', 'w'), indent=2, ensure_ascii=False); open(ROOT + 'data/issues.json', 'a').write('\n')
print(len(R), 'rules', len(G), 'groups', len(out_issues), 'issues', len(T), 'tables', len(F), 'facts')
