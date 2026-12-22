#!/usr/bin/env python3
"""Builds data/openbep-register.json: every OpenBEP parameter the site's checks and simulations need,
checked against OpenBEP's own parameter list.

Inputs (all in data/openbep/):
  needs.json               hand-written: what each tool and each Prove it goal needs, and the proposals
  openbep-parameters.csv   OpenBEP's parameter list, copied from
                           https://raw.githubusercontent.com/SamuelAB/openbep/main/names/openbep-parameters.csv
  openbep-families.csv     OpenBEP's family list (same repository, names/openbep-families.csv)
  ifc-targets.json         IFC property each parameter exports to, taken from OpenBEP's manifest
                           (shared-parameters/OpenBEP_Parameters_Manifest_v0.1.csv). Refresh with
                           --manifest /path/to/OpenBEP_Parameters_Manifest_v0.1.csv

Run: python3 tools/build_openbep_register.py [--manifest FILE]
Fails if a name used in needs.json is neither in OpenBEP nor proposed (new, extend, builtin_to_add), or if a
proposed name already exists in OpenBEP. Prints a warning when an existing parameter is needed on an element
type OpenBEP does not give it, and the extension is not proposed.
To refresh OpenBEP: download the two CSV files again over the copies here and rerun.
"""
import csv, json, os, sys, datetime, collections

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
D = os.path.join(ROOT, 'data', 'openbep')
SRC = 'https://github.com/SamuelAB/openbep/blob/main/names/openbep-parameters.csv'

# element ids in needs.json -> OpenBEP element types
ELEMENT_TYPES = {
    'room': ['Rooms and spaces'], 'door': ['Doors'], 'window': ['Windows and skylights'], 'stair': ['Stairs'],
    'guard': ['Railings, guards and handrails'], 'sprinkler': ['Sprinklers'], 'project': ['Project Information', 'Site, topography and earthworks'],
    'separation': ['Interior walls / partitions', 'Floors and structural slabs'], 'control': ['Receptacles, switches and wiring devices'],
    'smoke-alarm': ['Fire alarm devices'], 'co-alarm': ['Fire alarm devices'], 'smoke-co-alarm': ['Fire alarm devices'],
    'smoke-detector': ['Fire alarm devices'], 'heat-detector': ['Fire alarm devices'], 'sounder': ['Fire alarm devices'],
}
TYPE_WORDS = {'TEXT': 'text', 'YESNO': 'yes or no', 'INTEGER': 'whole number', 'NUMBER': 'number', 'LENGTH': 'length', 'AREA': 'area',
              'VOLUME': 'volume', 'MULTILINETEXT': 'text', 'HVAC_TEMPERATURE': 'temperature', 'PIPING_TEMPERATURE': 'temperature',
              'HVAC_AIR_FLOW': 'air flow', 'ANGLE': 'angle', 'FORCE': 'force', 'MASS': 'mass',
              'SPEED': 'speed', 'HVAC_VELOCITY': 'speed', 'AREA_FORCE': 'load per area', 'LINEAR_FORCE': 'load per length',
              'ELECTRICAL_ILLUMINANCE': 'illuminance', 'HVAC_AIRFLOW_DENSITY': 'air flow per area'}


def main():
    if '--manifest' in sys.argv:
        man = sys.argv[sys.argv.index('--manifest') + 1]
        t = {}
        for r in csv.DictReader(open(man, encoding='utf-8-sig')):
            n, v = r['Parameter (Revit name)'], r['IFC target'].strip()
            if v and n not in t: t[n] = v
        json.dump(t, open(os.path.join(D, 'ifc-targets.json'), 'w'), indent=0, ensure_ascii=False, sort_keys=True)
    ifc = json.load(open(os.path.join(D, 'ifc-targets.json')))
    need = json.load(open(os.path.join(D, 'needs.json')))
    rows = list(csv.DictReader(open(os.path.join(D, 'openbep-parameters.csv'), encoding='utf-8-sig')))
    fams = list(csv.DictReader(open(os.path.join(D, 'openbep-families.csv'), encoding='utf-8-sig')))
    ob = {}
    for r in rows:
        n = r['Revit name']
        if n in ob:  # built-ins can be listed once per job; merge element types
            ob[n]['elements'] = sorted(set(ob[n]['elements']) | set(x for x in r['Element types'].split('; ') if x))
            continue
        ob[n] = {
            'name': n, 'shared': r['Shared or built-in'] == 'Shared', 'guid': r['GUID'], 'type': r['Data type'], 'unit': r['Unit'],
            'instance': r['Instance or type'], 'group': r['Group'], 'label': r['Label (EN)'], 'label_fr': r['Label (FR)'],
            'fr': r['French name (Quebec list)'], 'elements': [x for x in r['Element types'].split('; ') if x],
            'lod': r['First required at LOD'], 'example': r['Example value'], 'description': r['Description'], 'ifc': ifc.get(n, ''),
        }
    errors, warns = [], []
    new, ext, bta = need['new'], need['extend'], need['builtin_to_add']
    for n in new:
        if n in ob: errors.append(f'{n} is proposed as new but already exists in OpenBEP')
        if not n.startswith('OB_'): errors.append(f'{n}: new names start with OB_')
    for n in ext:
        if n not in ob: errors.append(f'{n} is proposed as an extension but is not in OpenBEP')
        for e in ext[n]['add']:
            if e in ob.get(n, {}).get('elements', []): warns.append(f'{n} already applies to {e}; drop it from extend')
    for old, n in need['use_existing_instead'].items():
        if n not in ob: errors.append(f'use_existing_instead: {n} is not in OpenBEP')

    params, used = {}, collections.defaultdict(list)

    def ref(n, where, element=None):
        used[n].append(where)
        if n in params: p = params[n]
        elif n in new:
            v = new[n]; p = params[n] = {'name': n, 'status': 'new', 'label': v['label'], 'type': v['type'], 'unit': v.get('unit', ''),
                                         'instance': v['instance'], 'elements': [], 'proposed_elements': v['elements'], 'values': v.get('values', []),
                                         'why': v['why'], 'fr': v.get('fr', ''), 'proposed_by': v.get('proposed_by', []), 'was': v.get('was', [])}
        elif n in bta:
            v = bta[n]; p = params[n] = {'name': n, 'status': 'builtin_to_add', 'label': n, 'type': '', 'unit': '', 'instance': 'instance',
                                         'elements': [], 'proposed_elements': v['elements'], 'why': v['why'], 'was': v.get('was', [])}
        elif n in ob:
            o = ob[n]; p = params[n] = dict(o, status='exists' if o['shared'] else 'builtin')
            if n in ext: p.update(status='extend', proposed_elements=ext[n]['add'], why=ext[n]['why'], values=ext[n].get('values', []),
                                  proposed_by=ext[n].get('proposed_by', []))
        else:
            errors.append(f'{where}: {n} is not an OpenBEP parameter and is not proposed (add it to new, extend or builtin_to_add)')
            return
        if element and p['status'] in ('exists', 'builtin', 'extend'):
            have = set(p['elements']) | set(p.get('proposed_elements', []))
            miss = [e for e in ELEMENT_TYPES[element] if e.lower() not in {h.lower() for h in have}]   # OpenBEP writes both 'Project Information' and 'Project information'
            # an element that maps to several OpenBEP types (a wall or a floor; project or site) needs only one of them
            if len(miss) < len(ELEMENT_TYPES[element]): miss = []
            if miss: warns.append(f'{where}: {n} is needed on {", ".join(miss)} but OpenBEP gives it only to {", ".join(p["elements"]) or "nothing"}')

    tools = []
    for t in need['tools']:
        groups = []
        for g in t['groups']:
            if g['element'] not in ELEMENT_TYPES: errors.append(f'{t["id"]}: unknown element {g["element"]}')
            ps = []
            for n, use, reads in g['params']:
                ref(n, f'tool:{t["id"]}', g['element'])
                ps.append({'name': n, 'use': use, 'reads': reads})
            groups.append({'element': g['element'], 'params': ps})
        tools.append(dict({k: t[k] for k in ('id', 'name', 'page', 'what')}, groups=groups))
    for gid, names in need['goals'].items():
        for n in names: ref(n, f'goal:{gid}')
    # every proposal appears even if no tool uses it yet
    for n in list(new) + list(ext) + list(bta): ref(n, 'proposal')
    for n, p in params.items():
        p['used_by'] = sorted(set(u for u in used[n] if u != 'proposal'))

    fam_names = {f['Family'] for f in fams}
    for e in need['elements']:
        if e.get('family_status') == 'exists' and e['family'].startswith('OpenBEP_') and e['family'] not in fam_names:
            errors.append(f'element {e["id"]}: family {e["family"]} is marked as existing but is not in openbep-families.csv')
        if e.get('family_status') == 'new' and e['family'] in fam_names:
            errors.append(f'element {e["id"]}: family {e["family"]} already exists')

    for w in warns: print('warning:', w)
    if errors:
        for e in errors: print('error:', e)
        sys.exit(1)

    order = {'new': 0, 'extend': 1, 'builtin_to_add': 2, 'exists': 3, 'builtin': 4}
    plist = sorted(params.values(), key=lambda p: (order[p['status']], p['name'].lower()))
    for p in plist: p['type_words'] = TYPE_WORDS.get(p['type'], p['type'].replace('_', ' ').lower())
    counts = collections.Counter(p['status'] for p in plist)
    out = {
        'about': 'Every OpenBEP parameter the checks and simulations on openbuildingcode.ca need, and the ones to add to OpenBEP. Built by tools/build_openbep_register.py from data/openbep/needs.json and OpenBEP\'s own parameter list.',
        'openbep': {'source': SRC, 'version': 'v0.1', 'parameters': len(ob), 'shared': sum(1 for o in ob.values() if o['shared']),
                    'checked': datetime.date.today().isoformat()},
        'counts': dict(counts),
        'elements': need['elements'],
        'tools': tools,
        'goals': need['goals'],
        'params': plist,
        'renames': sorted([{'from': w, 'to': p['name']} for p in plist for w in p.get('was', [])] +
                          [{'from': a, 'to': b} for a, b in need['use_existing_instead'].items()], key=lambda r: r['from']),
        'families_to_add': [{'family': e['family'], 'element': e['name'], 'category': e['revit_category'], 'ifc': e['ifc'], 'listing': e.get('listing', ''), 'note': e.get('family_note', '')}
                            for e in need['elements'] if e.get('family_status') == 'new'],
        'openbep_issues': need['openbep_issues'],
    }
    json.dump(out, open(os.path.join(ROOT, 'data', 'openbep-register.json'), 'w'), indent=1, ensure_ascii=False)
    # the list to add, in OpenBEP's own columns (GUIDs left for OpenBEP to mint), ready to paste
    cols = ['Revit name', 'Shared or built-in', 'GUID', 'Data type', 'Unit', 'Instance or type', 'Group', 'Label (EN)', 'Label (FR)',
            'French name (Quebec list)', 'French GUID', 'Element types', 'Revit categories', 'First required at LOD', 'LOD per element type',
            'Example value', 'Description']
    with open(os.path.join(D, 'to-add.csv'), 'w', newline='', encoding='utf-8') as f:
        w = csv.writer(f); w.writerow(cols + ['Change', 'Values', 'Was'])
        for p in plist:
            if p['status'] == 'new':
                w.writerow([p['name'], 'Shared', '', p['type'], p['unit'], p['instance'], '', p['label'], '', p.get('fr', ''), '',
                            '; '.join(p['proposed_elements']), '', '', '', '', p['why'], 'new', '; '.join(p.get('values', [])), '; '.join(p.get('was', []))])
            elif p['status'] == 'extend':
                w.writerow([p['name'], 'Shared', p['guid'], p['type'], p['unit'], p['instance'], p['group'], p['label'], p['label_fr'], p['fr'], '',
                            '; '.join(p['elements'] + p['proposed_elements']), '', p['lod'], '', p['example'], p['why'],
                            'add element types: ' + '; '.join(p['proposed_elements']), '; '.join(p.get('values', [])), ''])
            elif p['status'] == 'builtin_to_add':
                w.writerow([p['name'], 'Built-in', '', '', '', 'instance', '01 Identity and asset', p['label'], '', '', '',
                            '; '.join(p['proposed_elements']), 'Project Information', '', '', '', p['why'], 'list this built-in', '', '; '.join(p.get('was', []))])
    print(f'{len(plist)} parameters: ' + ', '.join(f'{k} {v}' for k, v in sorted(counts.items(), key=lambda kv: order[kv[0]])))


if __name__ == '__main__':
    main()
