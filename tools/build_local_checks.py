#!/usr/bin/env python3
"""Turn town by-law records into checks the house checker can run: one file per town under api/v1/local/.

Inputs
  data/local-rules/towns.json      what each town's construction by-law says, per subject (machine summaries)
  data/local-rules/check-map.json  hand classification: which summaries can be tested on a model, and with what value
  data/local-rules/checked.json    second reading of some summaries against the by-law text (optional)
  data/local-rules/subjects.json, data/municipalities.json, data/code/facts.json

Output, api/v1/local/{place id}.json
  ruleset.rules  rules in the Clear Code format (assets/engine.js). Each carries layer.level = 'local'.
                 A rule whose summary no person or second reading has confirmed carries advisory = 'unconfirmed':
                 it can fail without rejecting the design. advisory = 'scope' means the text is confirmed but the
                 model cannot show whether the rule applies to this part (a party wall must sit on a lot line).
  paper          every other rule of the by-law about the building or its site, which a model cannot show
  code           which building code the by-law says applies

To change what is tested, edit check-map.json and run:  python3 tools/build_local_checks.py
A summary corrected by the second reading is not tested until check-map.json is reviewed against the new text.
"""
import json, os, re, shutil, unicodedata

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'api/v1/local')
SITE = 'https://openbuildingcode.ca'
load = lambda p: json.load(open(os.path.join(ROOT, p), encoding='utf-8'))

# Facts the rules below read that the model readers do not supply yet. storey_number exists, but only on storeys:
# until the readers also put it on rooms, the ceiling rules limited to one level wait for that answer.
NEEDS_READER = ['storey_number on room, bedroom and hallway elements (0 = basement, 1 = ground floor)']
NEW_FACTS = {}  # none: every fact used is already in data/code/facts.json

# subjects that are about administration or about buildings that already exist, not about a new design
NOT_DESIGN = {'code-edition', 'code-houses', 'damaged-building', 'vacant-building'}

ROOM_WORDS = {'bedroom': 'bedrooms', 'living': 'living rooms', 'dining': 'dining rooms', 'kitchen': 'kitchens', 'bathroom': 'bathrooms', 'other': 'other rooms'}
LEVEL = {'any': [], 'above': [{'fact': 'storey_number', 'min': 1}], 'ground': [{'fact': 'storey_number', 'is': 1}], 'basement': [{'fact': 'storey_number', 'is': 0}]}
LEVEL_WORDS = {'any': '', 'above': ' on the ground floor and above', 'ground': ' on the ground floor', 'basement': ' in the basement'}


def slug(s):
    s = unicodedata.normalize('NFKD', s).encode('ascii', 'ignore').decode().lower()
    return re.sub(r'[^a-z0-9]+', '', s.replace('saint', 'st').replace('sainte', 'ste'))


def mm(n):
    return f'{n:,}'.replace(',', ' ') + ' mm'


def words(types):
    w = [ROOM_WORDS[t] for t in types]
    return w[0] if len(w) == 1 else ', '.join(w[:-1]) + ' and ' + w[-1]


def make_rules(key, town, cmap):
    """[(subject, rule without layer/advisory)] for one town."""
    out = []
    R = town['rules']
    art = lambda s: '; '.join(dict.fromkeys(r['art'] for r in R[s] if r.get('art')))
    said = lambda s: ' '.join(r['v'].rstrip('.') + '.' for r in R[s])

    c = cmap['ceiling-height'].get(key)
    if c:
        req = [{'fact': 'ceiling_height', 'min': c['min']}]
        if c.get('note'):
            req.append({'site': c['note']})
        out.append(('ceiling-height', {
            'id': 'local-ceiling-height', 'title': f"Ceiling height{LEVEL_WORDS[c['storey']]}",
            'plain': f"{words(c['types']).capitalize()}{LEVEL_WORDS[c['storey']]} need a ceiling at least {mm(c['min'])} high. The by-law says: {said('ceiling-height')}",
            'when': [{'fact': 'room_type', 'is': c['types']}] + LEVEL[c['storey']],
            'applies_to': ['room', 'bedroom'], 'require': req, 'source': {'article': art('ceiling-height')}}))

    w = cmap['foundation-wall'].get(key)
    if w:
        t = w['min']
        if w.get('or_reinforced'):
            req = [{'test': {'any': [{'fact': 'wall_thickness', 'min': t}, {'all': [{'fact': 'wall_thickness', 'min': w['or_reinforced']}, {'fact': 'wall_reinforced', 'is': True}]}]},
                    'fact': 'wall_thickness', 'say': f"at least {mm(t)} thick, or {mm(w['or_reinforced'])} with reinforcing bars"}]
        else:
            # a nominal 200 mm block is 190 mm thick, so block is held to 10 mm less
            req = [{'fact': 'wall_thickness', 'min': t, 'only_if': [{'fact': 'foundation_material', 'is': 'concrete'}]},
                   {'fact': 'wall_thickness', 'min': t - 10, 'only_if': [{'fact': 'foundation_material', 'is': 'block'}]}]
        if w.get('strength'):
            req.append({'fact': 'concrete_strength', 'min': w['strength'], 'unit': 'MPa', 'only_if': [{'fact': 'foundation_material', 'is': 'concrete'}],
                        'else_site': f"Concrete of at least {w['strength']} MPa is confirmed from the delivery slip on site."})
        out.append(('foundation-wall', {
            'id': 'local-foundation-wall', 'title': 'Foundation wall thickness',
            'plain': f"Foundation walls must be at least {mm(t)} thick (a nominal {t} mm block wall counts). The by-law says: {said('foundation-wall')}",
            'applies_to': ['foundation-wall'], 'require': req, 'source': {'article': art('foundation-wall')}}))

    for subj, rid, title, lead in [('block-foundation', 'local-no-block-foundation', 'No concrete block foundation', 'The foundation of a new main building may not be concrete block.'),
                                   ('foundation-type', 'local-foundation-concrete', 'Poured concrete foundation', 'The foundation walls of a main building must be poured concrete.')]:
        b = cmap[subj].get(key)
        if b is None or (subj == 'foundation-type' and key in cmap['block-foundation']):
            continue
        rule = {'id': rid, 'title': title, 'plain': f'{lead} The by-law says: {said(subj)}', 'applies_to': ['foundation-wall'],
                'require': [{'fact': 'foundation_material', 'is': 'concrete'}], 'source': {'article': art(subj)}}
        if b.get('exterior_only'):
            rule['when'] = [{'fact': 'exterior', 'is': True}]
        out.append((subj, rule))

    e = cmap['foundation-exposed'].get(key)
    if e:
        q = {'fact': 'foundation_above_ground', 'max': e['max']}
        if e.get('min'):
            q['min'] = e['min']
        req = [q] + ([{'site': e['note']}] if e.get('note') else [])
        out.append(('foundation-exposed', {
            'id': 'local-foundation-exposed', 'title': 'Foundation showing above the ground',
            'plain': f"No more than {mm(e['max'])} of foundation wall may show above the ground{' and no less than ' + mm(e['min']) if e.get('min') else ''}. The by-law says: {said('foundation-exposed')}",
            'when': [{'fact': 'exterior', 'is': True}], 'applies_to': ['foundation-wall'], 'require': req, 'source': {'article': art('foundation-exposed')}}))

    p = cmap['party-wall'].get(key)
    if p:
        h = p['min'] // 60
        out.append(('party-wall', {
            'id': 'local-party-wall', 'title': 'Wall between attached homes',
            'plain': f"The wall between homes that sit side by side must resist fire for at least {h} hour{'s' if h > 1 else ''}. The by-law says: {said('party-wall')}",
            'when': [{'fact': 'is_house', 'is': False}, {'fact': 'separation_part', 'is': 'wall'}, {'fact': 'homes_stacked', 'is': False}],
            'applies_to': ['separation'],
            'require': [{'fact': 'fire_rating', 'min': p['min'], 'unit': 'min'}, {'site': 'The material of the wall and how far it rises above the roof are checked on site.'}],
            'source': {'article': art('party-wall')}}))

    s = cmap['sprinklers'].get(key)
    if s is not None:
        rule = {'id': 'local-sprinklers', 'title': 'Sprinklers',
                'plain': f"The building must be sprinklered{' when it has ' + str(s['storeys_min']) + ' storeys or more' if s.get('storeys_min') else ''}. The by-law says: {said('sprinklers')}",
                'applies_to': ['home', 'building'], 'require': [{'fact': 'sprinklered', 'is': True}], 'source': {'article': art('sprinklers')}}
        if s.get('storeys_min'):
            rule['when'] = [{'fact': 'storeys', 'min': s['storeys_min']}]
        out.append(('sprinklers', rule))
    return out


def facts_in(x, out):
    if isinstance(x, dict):
        if isinstance(x.get('fact'), str):
            out.add(x['fact'])
        for v in x.values():
            facts_in(v, out)
    elif isinstance(x, list):
        for v in x:
            facts_in(v, out)
    return out


def reread_agrees(t, subj, m):
    """True when the town's by-law was re-read in full (a 'reread' record) and one of its testable values ('t') says the same
    as the hand-written test in check-map.json. Then the rule counts as confirmed by a second reading."""
    if not t.get('reread'):
        return False
    tests = [x for items in t['rules'].values() for it in items for x in it.get('t', []) if not (x.get('applies') or {}).get('zone')]
    vals = lambda x: x['val'] if isinstance(x.get('val'), list) else [x.get('val')]
    def mm(x):
        u = (x.get('unit') or '').lower()
        return isinstance(x.get('val'), (int, float)) and round(x['val'] * (1000 if u.startswith('m') and not u.startswith('mm') else 1))
    def minutes(x):
        return isinstance(x.get('val'), (int, float)) and round(x['val'] * (60 if (x.get('unit') or '').lower().startswith('h') else 1))
    of = lambda prefix: [x for x in tests if x['p'] == prefix or x['p'].startswith(prefix + '.')]
    if subj == 'block-foundation':
        return any(x['op'] == 'banned' and 'block' in vals(x) for x in of('block-foundation') + of('foundation-type'))
    if subj == 'foundation-type':
        return any(x['op'] == 'required' and 'poured-concrete' in vals(x) for x in of('foundation-type'))
    if subj == 'foundation-wall':
        return any(x['op'] == '>=' and mm(x) == m.get('min') for x in of('foundation-wall'))
    if subj == 'ceiling-height':
        return any(x['op'] == '>=' and mm(x) == m.get('min') for x in of('ceiling-height'))
    if subj == 'foundation-exposed':
        return any(x['op'] == '<=' and mm(x) == m.get('max') for x in of('foundation-exposed'))
    if subj == 'party-wall':
        return any(x['op'] == '>=' and minutes(x) == m.get('min') for x in of('party-wall'))
    if subj == 'sprinklers':
        return any(x['op'] == 'required' and x.get('val') is True for x in of('sprinklers'))
    return False


def main():
    towns = load('data/local-rules/towns.json')
    subjects = {s['id']: s for s in load('data/local-rules/subjects.json')['subjects']}
    cmap = load('data/local-rules/check-map.json')
    facts = load('data/code/facts.json')
    known_facts, kinds = set(facts['facts']) | set(NEW_FACTS), set(facts['element_kinds']['kinds'])
    places = load('data/municipalities.json')['places']
    by_name = {(p['name'], p['prov']): p for p in places}
    by_slug = {(slug(p['name']), p['prov']): p for p in places}
    cp = os.path.join(ROOT, 'data/local-rules/checked.json')
    checked = json.load(open(cp, encoding='utf-8'))['towns'] if os.path.exists(cp) else {}

    for subj in cmap:
        if isinstance(cmap[subj], dict):
            for key in cmap[subj]:
                assert key in towns['towns'] and subj in towns['towns'][key]['rules'], f'check-map.json: {key} has no {subj} rule'

    if os.path.exists(OUT):
        shutil.rmtree(OUT)
    os.makedirs(OUT)
    index, unmatched, per_subject, set_aside, doubles = [], [], {}, [], []
    tot = {'towns': 0, 'towns_with_rules': 0, 'rules': 0, 'confirmed': 0, 'unconfirmed': 0, 'paper': 0}
    # towns.json holds a few towns twice (two readings of the same by-law): the fuller record leads, the other only adds tests
    groups = {}
    for key, t in sorted(towns['towns'].items(), key=lambda kv: (-len(kv[1]['rules']), kv[0])):
        if t.get('read') == 'none' and not t['rules']:
            continue
        p = by_name.get((t['town'], t['prov'])) or by_slug.get((slug(t['town']), t['prov'])) or by_slug.get((slug(key.split('|')[1]), t['prov']))
        if not p:
            unmatched.append(f"{t['town']} ({t['prov']})")
            continue
        groups.setdefault(p['id'], [p]).append(key)
    for pid, (p, key, *twins) in sorted(groups.items()):
        t = towns['towns'][key]
        if twins:
            doubles.append(f"{pid}: {key} + {', '.join(twins)}")
        short = f"{t['town']} {'development regulations' if t['prov'] == 'NL' else 'by-law'}"
        second = {}
        for i in (checked.get(key) or {}).get('items', []):
            second.setdefault(i['s'], []).append(i)
        rules, tested = [], set()
        made = make_rules(key, t, cmap)
        for k2 in twins:
            for i in (checked.get(k2) or {}).get('items', []):
                second.setdefault(i['s'], []).append(i)
            made += [(sj, r) for sj, r in make_rules(k2, towns['towns'][k2], cmap) if r['id'] not in {x['id'] for _, x in made}]
        if any(r['id'] == 'local-no-block-foundation' for _, r in made):
            made = [(sj, r) for sj, r in made if r['id'] != 'local-foundation-concrete']
        for subj, rule in made:
            marks = {i['r'] for i in second.get(subj, [])}
            if reread_agrees(t, subj, (cmap.get(subj) or {}).get(key) or {}):
                marks.add('confirmed')
            if 'corrected' in marks:  # the test was written from the old summary: leave it on paper until someone reviews check-map.json
                set_aside.append(f'{key} {subj}')
                continue
            bad = facts_in(rule, set()) - known_facts
            assert not bad, f'{key} {subj}: unknown facts {bad}'
            assert set(rule['applies_to']) <= kinds, f"{key} {subj}: unknown kinds {rule['applies_to']}"
            rule = {**rule, 'subject': subj, 'layer': {'level': 'local', 'place': pid, 'code': short, 'how': 'added'}}
            if 'confirmed' in marks:
                rule['confirmed'] = 'second reading against the by-law text'
                tot['confirmed'] += 1
                if subj == 'party-wall':  # the text is confirmed, but a model does not say whether a wall between homes sits on a lot line
                    rule['advisory'] = 'scope'
            else:
                rule['advisory'] = 'unconfirmed'
                tot['unconfirmed'] += 1
            rules.append(rule)
            tested.add(subj)
            per_subject[subj] = per_subject.get(subj, 0) + 1
        paper = []
        for subj, rs in t['rules'].items():
            if subj in NOT_DESIGN or subj in tested:
                continue
            fix = {i.get('art'): i['v'] for i in second.get(subj, []) if i['r'] == 'corrected' and i.get('v')}
            for r in rs:
                item = {'subject': subj, 'name': subjects.get(subj, {}).get('name', subj), 'v': fix.get(r.get('art'), r['v']), 'art': r.get('art', '')}
                if any(i['r'] in ('confirmed', 'corrected') for i in second.get(subj, [])):
                    item['second_read'] = True
                paper.append(item)
        code = None
        if t['rules'].get('code-edition'):
            r = t['rules']['code-edition'][0]
            fix = [i for i in second.get('code-edition', []) if i['r'] == 'corrected' and i.get('v')]
            code = {'v': fix[0]['v'] if fix else r['v'], 'art': r.get('art', '')}
            if t['rules'].get('code-houses'):
                h = t['rules']['code-houses'][0]
                fixh = [i for i in second.get('code-houses', []) if i['r'] == 'corrected' and i.get('v')]
                code['houses'] = fixh[0]['v'] if fixh else h['v']
        doc = {'api': 'local/1', 'as_of': towns['as_of'], 'key': key,
               'place': {'id': pid, 'name': p['name'], 'province': t['prov']},
               'bylaw': {'title': t.get('title', ''), 'url': t.get('url', ''), 'read': t.get('read', ''), 'adopted': t.get('adopted', '')},
               'code': code,
               'ruleset': {'id': f'local/{pid}', 'title': f"{p['name']} construction {'regulations' if t['prov'] == 'NL' else 'by-law'}", 'code': short, 'rules': rules},
               'paper': paper,
               'disclaimer': 'Summaries of the by-law, most of them read by machine. Read the by-law itself before you design or build.'}
        json.dump(doc, open(os.path.join(OUT, f'{pid}.json'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
        index.append({'id': pid, 'name': p['name'], 'province': t['prov'], 'rules': len(rules), 'paper': len(paper),
                      'confirmed': sum(1 for r in rules if 'confirmed' in r)})
        tot['towns'] += 1
        tot['towns_with_rules'] += 1 if rules else 0
        tot['rules'] += len(rules)
        tot['paper'] += len(paper)
    idx = {'api': 'local/1', 'as_of': towns['as_of'],
           'about': 'Town construction by-laws as checks a model can be tested against. One file per town: '
                    f'{SITE}/api/v1/local/{{id}}.json. Rules marked advisory come from a summary no second reading has confirmed.',
           'totals': tot, 'subjects': dict(sorted(per_subject.items())), 'needs_reader': NEEDS_READER, 'facts': NEW_FACTS,
           'unmatched': unmatched, 'towns_recorded_twice': doubles, 'set_aside_after_correction': set_aside, 'towns': index}
    json.dump(idx, open(os.path.join(OUT, 'index.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print(tot, per_subject, 'unmatched:', unmatched, 'twice:', doubles, 'set aside:', set_aside)


if __name__ == '__main__':
    main()
