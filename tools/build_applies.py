"""Build the 'what applies here' API: one JSON file per place under api/v1/applies/.

Each file answers, for a province, territory, city or town:
  - which layers of code apply (national model, provincial or territorial code, local rules),
  - which edition is in force,
  - which national articles this place changes (provision numbers only),
  - whether each machine-readable rule set (data/rulesets.json) is valid here as written,
  - which overlay files (data/code/overlays/) turn the national rules into the rules in force here, and how many of the
    house checker's rules are tested at local values, confirmed the same, left out, or still unread,
  - whether a local by-law rule file exists (api/v1/local/{place}.json).

Inputs: data/code/overlays/*.json, api/v1/local/*.json, data/jurisdictions.json, data/codes-directory.json, data/municipalities.json,
tools/sources.json, data/diffs/*.json, data/amendments/*.json, data/rulesets.json.
Run: python3 tools/build_applies.py
"""
import json, os, pathlib, re, shutil

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = pathlib.Path(os.environ.get('OBC_APPLIES_OUT') or ROOT / 'api' / 'v1' / 'applies')
SITE = 'https://openbuildingcode.ca'
load = lambda p: json.loads((ROOT / p).read_text(encoding='utf-8'))

jur = {j['code']: j for j in load('data/jurisdictions.json')['jurisdictions']}
jur_as_of = load('data/jurisdictions.json')['as_of']
directory = {p['code']: p for p in load('data/codes-directory.json')['places']}
muni = load('data/municipalities.json')
status = {j['code']: j for j in load('tools/sources.json')['jurisdictions']}
rulesets = load('data/rulesets.json')['rulesets']
for _rs in rulesets:
    _doc = load(_rs['file'])
    _rs['articles'] = sorted({f"{r['source'].get('division', 'B')}:{r['source']['article']}" for r in _doc['rules'] if r.get('source', {}).get('article')},
                             key=lambda a: (a[0], [int(x) for x in a[2:].strip('.').split('.') if x.isdigit()]))

# OBC_OVERLAYS and OBC_LOCAL point the build at other folders, for tests (tools/test_layers.js)
OVERLAYS = pathlib.Path(os.environ.get('OBC_OVERLAYS') or ROOT / 'data' / 'code' / 'overlays')
LOCAL = pathlib.Path(os.environ.get('OBC_LOCAL') or ROOT / 'api' / 'v1' / 'local')
for _rs in rulesets:
    _rs['checker'] = [(r['id'], f"{r['source'].get('division', 'B')}:{r['source']['article']}") for r in load(_rs['file'])['rules']
                      if isinstance(r.get('applies_to'), list) and r.get('source', {}).get('article')]


def overlay(code):
    f = OVERLAYS / f'{code}.json'
    return json.loads(f.read_text(encoding='utf-8')) if f.exists() else None


def overlay_stack(code, city=None):
    """Overlay files to apply at a place, in order: the edition it builds on, the province or territory, then a city with its own code."""
    ed = base_edition(code)
    names = ([f'NBC{ed}'] if ed and ed != '2020' else []) + [code] + ([city] if city else [])
    return [o for o in (overlay(n) for n in names) if o]


def layering(rs, stack, hit):
    """What the overlays do to the rules the house checker runs (those with applies_to). Mirrors localize() in assets/engine.js."""
    how = {}
    arts = dict(rs['checker'])
    for ov in stack:
        for o in ov.get('rules', []):
            if o.get('op') == 'add':
                rid = o['rule']['id']
                how[rid] = 'added'
                src = o['rule'].get('source', {})
                arts[rid] = f"{src.get('division', 'B')}:{src.get('article', '')}"
            elif o.get('id') in arts and how.get(o['id']) != 'removed':
                how[o['id']] = 'removed' if o.get('op') == 'remove' else 'replaced'
        for s in ov.get('same', []):
            for rid, art in arts.items():
                if art == s['article'] and (not s.get('rules') or rid in s['rules']) and how.get(rid) not in ('removed', 'replaced', 'added'):
                    how[rid] = 'same'
    hit = set(hit or [])
    n = lambda k: sum(1 for v in how.values() if v == k)
    return {'local_value': n('replaced') + n('added'), 'same': n('same'), 'removed': n('removed'),
            'open': sum(1 for rid, art in arts.items() if art in hit and rid not in how)}


def add_layering(entry, rs, stack, hit, who):
    """Record the overlays and say in plain words how far the checker's own rules have been read for this place."""
    if stack:
        entry['overlays'] = [{'place': o['place'], 'level': o.get('level', 'provincial'), 'code': o.get('code', o['place']),
                              'url': f"{SITE}/data/code/overlays/{o['place']}.json"} for o in stack]
    if entry.get('valid_here') == 'unknown':
        return entry
    c = layering(rs, stack, hit)
    entry['checked_here'] = c
    total = len(rs['checker'])
    if not stack:
        if c['open']:
            entry['why'] += f" Of the {total} rules the house checker runs, {c['open']} sit on a changed Article. We know which Articles changed here but have not yet read the new values, so those results are tested at the national value and marked."
        elif entry.get('valid_here') == 'changed-here':
            entry['why'] += f" None of the {total} rules the house checker runs sits on a changed Article, so every check here uses the value in force."
        return entry
    bits = []
    if c['local_value']:
        bits.append(f"{c['local_value']} are tested at the values in force here")
    if c['same']:
        bits.append(f"{c['same']} sit on a changed Article that we read and found the same for what the rule tests")
    if c['removed']:
        bits.append(f"{c['removed']} {'is' if c['removed'] == 1 else 'are'} not a rule here and {'is' if c['removed'] == 1 else 'are'} left out")
    if c['open']:
        bits.append(f"{c['open']} sit on a changed Article we have not read yet, so they are tested at the national value and marked")
    if bits:
        entry['why'] += f" Of the {total} rules the house checker runs: " + '; '.join(bits) + '.'
    if not c['open']:
        entry['why'] += ' Every changed Article that carries a checker rule has been read.'
    return entry


NUM = re.compile(r'(?<![\d.])(\d+(?:\.\d+)*\.?)')


def norm(n):
    return n if n.endswith('.') else n + '.'


def ref_numbers(ref):
    """'Sentences 9.8.8.1.(6) to (8)' -> ['9.8.8.1.'], 'Part 7' -> ['7.']"""
    ref = re.sub(r'\(\w+\)', ' ', ref)
    return [norm(m) for m in NUM.findall(ref)]


def changed_articles(code):
    """Provision numbers this place changes, as division:number (B:9.8.4.1.), from our diff or amendment list. None = no comparison yet."""
    st = (status.get(code) or {}).get('status', '')
    if st == 'done':
        d = load(f'data/diffs/{code}.json')
        arts = {f"{x['div']}:{x['art']}" for x in d['changed'] if x.get('class') != 'editorial'}
        arts |= {f"{x['div']}:{x['art']}" for x in d['added'] + d['removed']}
        return sorted(arts, key=sortkey), 'article-level diff of the official texts'
    if st == 'done-amendments':
        d = load(f'data/amendments/{code}.json')
        arts = {f"{x.get('div', 'B')}:{n}" for x in d['items'] if x.get('div', 'B') in ('A', 'B', 'C') for n in ref_numbers(x['ref'])}
        return sorted(arts, key=sortkey), 'list of amendment instructions in the provincial regulation'
    return None, None


def sortkey(a):
    div, _, num = a.rpartition(':')
    return (div, [int(x) for x in num.strip('.').split('.') if x.isdigit()])


def touches(article, changed):
    """True if a changed provision (article, subsection, section or part) covers this article, or sits inside it."""
    return any(c.split(':')[0] == article.split(':')[0] and (article.startswith(c) or c.startswith(article)) for c in changed)


def base_edition(code):
    m = re.match(r'(\d{4})', jur[code]['nbc'])
    return m.group(1) if m else None


def ruleset_status(code, changed, local_rules=None, who='This place', city=None):
    out = []
    stack = overlay_stack(code, city)
    for rs in rulesets:
        ed = base_edition(code)
        entry = {'id': rs['id'], 'title': rs['title'], 'url': SITE + '/' + rs['file']}
        if local_rules == 'own-code':
            entry.update(valid_here='unknown', why='This city has its own building code; no comparison yet.')
        elif ed != rs['edition'] and not (ROOT / f'data/diffs/editions/NBC{ed}.json').exists():
            entry.update(valid_here='unknown', why=f"These rules encode the {rs['edition']} national code; this place builds on the {ed} edition.")
        elif ed != rs['edition']:
            e = load(f'data/diffs/editions/NBC{ed}.json')
            ech = {f"{x['div']}:{x['art']}" for x in e['changed'] if x.get('class') != 'editorial'} | {f"{x['div']}:{x['art']}" for x in e['added'] + e['removed']}
            hit = sorted({a for a in rs['articles'] if touches(a, ech | set(changed or []))}, key=sortkey)
            if changed is None:
                entry.update(valid_here='unknown', why='We have not compared this code with the national code yet.')
            elif hit:
                entry.update(valid_here='changed-here', why=f"{who} builds on the {ed} national code. {len(hit)} of the {len(rs['articles'])} articles these rules encode differ from the {rs['edition']} edition or are changed here.", changed_articles=hit)
            else:
                entry.update(valid_here='yes', why=f"{who} builds on the {ed} national code, but none of the {len(rs['articles'])} encoded articles differs from the {rs['edition']} edition or is changed here.")
        elif changed is None:
            entry.update(valid_here='unknown', why='We have not compared this code with the national code yet.')
        else:
            hit = sorted({a for a in rs['articles'] if touches(a, changed)}, key=sortkey)
            if hit:
                entry.update(valid_here='changed-here', why=f"{who} changes {len(hit)} of the {len(rs['articles'])} articles these rules encode.", changed_articles=hit)
            else:
                entry.update(valid_here='yes', why=f"None of the {len(rs['articles'])} encoded articles is changed here.")
        if local_rules != 'own-code' or city:
            add_layering(entry, rs, stack, entry.get('changed_articles'), who)
        out.append(entry)
    return out


def province_layer(code):
    j, d = jur[code], directory[code]
    changed, method = changed_articles(code)
    layer = {
        'level': 'territorial' if d['kind'] == 'territory' else 'provincial',
        'code': code, 'name': d['name'], 'model': j['model'],
        'building_code_in_force': j['nbc'], 'fire': j['nfc'], 'plumbing': j['npc'], 'energy': j['necb'],
        'read': d['read'], 'changes': d['changes'], 'ask': d['ask'],
    }
    if changed is not None:
        layer['changes_national_articles'] = {'count': len(changed), 'method': method, 'diff_page': f'{SITE}/diff.html#{code}'}
    else:
        layer['changes_national_articles'] = {'count': None, 'method': 'not compared yet'}
    return layer, changed


def national_layer(code):
    ed = base_edition(code)
    return {'level': 'national', 'code': 'CA', 'name': f'National Building Code of Canada {ed}' if ed else 'National Building Code of Canada',
            'edition': ed, 'role': 'Model code. Law only through the provincial or territorial layer below.',
            'read': directory['CA']['read']}


def stack_id(code, local=None):
    ed = base_edition(code)
    s = f'NBC{ed}+{code}'
    return s + (f'+{local}' if local else '')


def stack_label(code, local_name=None, rules=None):
    ed = base_edition(code)
    if rules == 'own-code':
        return f'{local_name} has its own building code, based on the National Building Code {ed}'
    s = f"National Building Code {ed}, as changed by {directory[code]['name']}"
    return s + (f', plus {local_name} rules' if local_name else '')


def write(pid, doc, compact=False):
    text = json.dumps(doc, ensure_ascii=False, separators=(',', ':')) if compact else json.dumps(doc, ensure_ascii=False, indent=1)
    (OUT / f'{pid}.json').write_text(text + '\n', encoding='utf-8')


def main():
    if OUT.exists():
        shutil.rmtree(OUT)
    OUT.mkdir(parents=True)
    index = []
    common = {'api': 'applies/1', 'as_of': jur_as_of,
              'docs': f'{SITE}/docs/COMPLIANCE-REPORT.html',
              'disclaimer': 'Not legal advice. Confirm the code in force with the local permit office before you design or build.'}
    prov_cache = {}
    for code, d in directory.items():
        if d['kind'] not in ('province', 'territory'):
            continue
        layer, changed = province_layer(code)
        prov_cache[code] = (layer, changed)
        doc = {**common, 'place': {'id': code, 'name': d['name'], 'kind': d['kind']},
               'ruleset_stack': stack_id(code), 'ruleset_stack_label': stack_label(code), 'plain': d['plain'],
               'layers': [national_layer(code), layer],
               'rulesets': ruleset_status(code, changed)}
        if changed is not None:
            doc['changed_national_articles'] = changed
        write(code, doc)
        index.append({'id': code, 'name': d['name'], 'kind': d['kind'], 'url': f'{SITE}/api/v1/applies/{code}.json'})

    for t in muni['places']:
        prov = t['prov']
        layer, changed = prov_cache[prov]
        local = {'level': 'local', 'name': t['name'], 'rules': t['rules'], 'meaning': muni['rules'].get(t['rules'], t['rules'])}
        if t.get('note'):
            local['note'] = t['note']
        if t.get('links'):
            local['sources'] = t['links']
        if t.get('dir') and t['dir'] in directory:
            c = directory[t['dir']]
            local.update(read=c['read'], changes=c['changes'], ask=c['ask'])
        has_local = t['rules'] in ('own-code', 'adds-standard') or t.get('dir')
        doc = {**common, 'place': {'id': t['id'], 'name': t['name'], 'kind': 'municipality', 'province': prov,
                                   'lat': t['lat'], 'lon': t['lon']},
               'ruleset_stack': stack_id(prov, t.get('dir') if has_local else None),
               'ruleset_stack_label': stack_label(prov, t['name'] if has_local else None, t['rules']),
               'layers': [{'level': 'national', 'code': 'CA', 'edition': base_edition(prov)},
                          {'level': layer['level'], 'code': prov, 'name': layer['name'],
                           'building_code_in_force': layer['building_code_in_force'],
                           'changes_national_articles': layer['changes_national_articles']['count'],
                           'details': f'{SITE}/api/v1/applies/{prov}.json'},
                          local],
               'rulesets': [{k: v for k, v in r.items() if k != 'changed_articles'} for r in ruleset_status(prov, changed, t['rules'], who=layer['name'])]}
        cd = t.get('dir')
        if t['rules'] == 'own-code' and cd and (ROOT / f'data/diffs/{cd}.json').exists() and changed is not None:
            vd = load(f'data/diffs/{cd}.json')
            own = {f"{x['div']}:{x['art']}" for x in vd['changed'] + vd['added'] + vd['removed']}
            st = ruleset_status(prov, sorted(set(changed) | own), who=t['name'], city=cd)
            for r in st:
                r['why'] = r['why'] + f" Includes {t['name']}'s own changes to Part 9."
            doc['rulesets'] = st  # a city with its own code keeps its list of changed Articles: the province's list is not enough
        lf = LOCAL / f"{t['id']}.json"
        if lf.exists():
            ld = json.loads(lf.read_text(encoding='utf-8'))
            doc['local'] = {'url': f"{SITE}/api/v1/local/{t['id']}.json", 'rules': len((ld.get('ruleset') or {}).get('rules', [])), 'paper': len(ld.get('paper', []))}
        write(t['id'], doc, compact=True)
        index.append({'id': t['id'], 'name': t['name'], 'kind': 'municipality', 'province': prov, 'url': f'{SITE}/api/v1/applies/{t["id"]}.json'})

    (OUT / 'index.json').write_text(json.dumps({**common, 'count': len(index), 'places': index}, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf-8')
    # one small file for pages that only need to say how far each layer goes
    # every province and territory: 'read' is true when no check rests on a changed Article we have not read
    own = [{'place': c, 'name': directory[c]['name'], 'code': (o or {}).get('code', 'NBC ' + str(base_edition(c))), 'checked_here': cov, 'read': prov_cache[c][1] is not None and not cov['open']}
           for c in prov_cache for o in [overlay(c)]
           for cov in [next((r.get('checked_here') for r in ruleset_status(c, prov_cache[c][1]) if r['id'] == 'clear-code/nbc2020-part9'), None)]]
    cities = [{'place': t['id'], 'name': t['name'], 'code': overlay(t['dir']).get('code', t['dir'])} for t in muni['places'] if t['rules'] == 'own-code' and t.get('dir') and overlay(t['dir'])]
    local_by = {}
    for t in muni['places']:
        if (LOCAL / f"{t['id']}.json").exists():
            local_by[t['prov']] = local_by.get(t['prov'], 0) + 1
    (OUT / 'layers.json').write_text(json.dumps({**common, 'own_values': own, 'own_code_cities': cities,
        'local_bylaws': {'towns': sum(local_by.values()), 'by_province': local_by}}, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
    print(f'wrote {len(index)} places to {OUT}')
    for code, (layer, changed) in prov_cache.items():
        print(code, ruleset_status(code, changed)[0]['valid_here'], (len(changed) if changed is not None else '-'))


if __name__ == '__main__':
    main()
