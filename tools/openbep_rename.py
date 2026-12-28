#!/usr/bin/env python3
"""Switch the repository to OpenBEP's subject-first parameter names (OpenBEP Builder v0.85, PR 184).

OpenBEP names every new parameter subject first, then property: OB_SmokeAlarm_Interconnected, OB_Room_Use,
OB_Zoning_SetbackFront. The map from the names this site used to OpenBEP's names is OpenBEP's own file,
copied here as data/openbep/openbuildingcode-names.csv from
https://raw.githubusercontent.com/SamuelAB/openbep/main/shared-parameters/sync/openbuildingcode-names.csv
plus data/openbep/rename-extra.csv for the names that file does not list (zoning minimums, OB_SeparatesSuites,
French names it leaves blank, and the misspelled names the test buildings carry on purpose).

A proposed or newly locked OpenBEP GUID is a hash of the name (tools/openbep_reference.js, openbepGuid), so the
GUID of an old name is replaced by the GUID of its new name too.

Where one old name becomes one parameter per subject (OB_ClearWidth -> OB_Door_ClearWidth and OB_Room_ClearWidth),
the test-building specs are split by the element the value sits on; elsewhere the name is listed for a hand edit.

Run:   python3 tools/openbep_rename.py            rewrite files
       python3 tools/openbep_rename.py --check    exit 1 if an old name is still used (outside the map files)

The model readers (assets/vim.js, assets/ifc.js) still accept a model that carries the old names, and warn. Their
table of old names sits between the lines LEGACY-NAMES-BEGIN and LEGACY-NAMES-END, which this script writes and
never renames.
"""
import csv, hashlib, json, os, re, subprocess, sys, uuid

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
D = os.path.join(ROOT, 'data', 'openbep')
# files that must keep the old names: the maps themselves, OpenBEP's own lists, and the old-name readers' table
KEEP = {'data/openbep/openbuildingcode-names.csv', 'data/openbep/rename-extra.csv', 'tools/openbep_rename.py',
        'data/openbep/openbep-parameters.csv', 'data/openbep/openbep-families.csv', 'assets/openbep-legacy.js',
        'tools/vimflex/BuildingCodeCheck/openbep-legacy.js', 'data/openbep/legacy-names.json',
        'data/openbep/sync-allow.csv', 'data/openbep/openbep-parameters.json',
        'data/dashboard/walkup.json', 'data/dashboard/triplex.json',  # what the 2027 test models hold, old names included
        'data/openbep-register.json'}  # generated from needs.json by build_openbep_register.py, which keeps its history names
SKIP_EXT = ('.vim', '.png', '.jpg', '.jpeg', '.gif', '.pdf', '.zip', '.rfa', '.rvt', '.woff', '.woff2', '.ico', '.dll', '.exe', '.vxwf')
# which subject a split name takes, by the spec section (test buildings) or needs.json element id
SUBJECT = {'rooms': 'Room', 'doors': 'Door', 'windows': 'Window', 'walls': 'Wall', 'floors': 'Floor', 'stairs': 'Stair',
           'room': 'Room', 'door': 'Door', 'window': 'Window', 'stair': 'Stair', 'separation': 'Wall', 'Rooms': 'Room',
           'Doors': 'Door', 'Windows': 'Window', 'Walls': 'Wall', 'Floors': 'Floor', 'Stairs': 'Stair'}


def guid(name):
    """OpenBEP's GUID for a name: UUID v5 (URL namespace) of urn:canbim:parameter:CA_<name without OB_>."""
    return str(uuid.uuid5(uuid.NAMESPACE_URL, 'urn:canbim:parameter:' + ('CA_' + name[3:] if name.startswith('OB_') else name)))


def load():
    simple, split, frsplit = {}, {}, {}
    rows = list(csv.DictReader(open(os.path.join(D, 'openbuildingcode-names.csv'), encoding='utf-8-sig')))
    rows += list(csv.DictReader(open(os.path.join(D, 'rename-extra.csv'), encoding='utf-8-sig')))
    for r in rows:
        for o, n in ((r['Open Building Code name'], r['OpenBEP name']), (r['Open Building Code French name'], r['OpenBEP French name'])):
            o, n = o.strip(), n.strip()
            if not o.startswith('OB_') or not n or o == n: continue
            if o in (r['OpenBEP name'].strip(), r['OpenBEP French name'].strip()): continue   # the old name is now an OpenBEP name itself (OB_IIB, French of OB_IIC)
            news = [x.strip() for x in n.split(';')]
            if len(news) == 1: simple[o] = news[0]
            else: split[o] = {re.match(r'OB_([A-Za-z]+)_', x).group(1): x for x in news}
        en = [x.strip() for x in r['OpenBEP name'].split(';')]
        frn = [x.strip() for x in r['OpenBEP French name'].split(';')]
        if len(en) > 1 and len(frn) == len(en) and r['Open Building Code French name'].strip():
            frsplit[r['Open Building Code French name'].strip()] = {re.match(r'OB_([A-Za-z]+)_', a).group(1): b for a, b in zip(en, frn)}
    return simple, split, frsplit


def files():
    out = subprocess.run(['git', 'ls-files'], cwd=ROOT, capture_output=True, text=True).stdout.split('\n')
    return [f for f in out if f and f not in KEEP and not f.lower().endswith(SKIP_EXT)]


def word(name):
    return re.compile(r'(?<![A-Za-z0-9_])' + re.escape(name) + r'(?![A-Za-z0-9_])')


def dump(obj, was):
    """JSON in the file's own layout: same indent, same escaping of accents."""
    m = re.search(r'\n( +)"', was)
    return json.dumps(obj, indent=len(m.group(1)) if m else 1, ensure_ascii='\\u00' in was) + ('\n' if was.endswith('\n') else '')


def split_spec(spec, split):
    """Test-building spec: one parameter per subject, values renamed by the section they sit in."""
    changed = False
    params = []
    for p in spec.get('parameters', []):
        if p['name'] not in split: params.append(p); continue
        changed = True
        ons = p['on'] if isinstance(p['on'], list) else [p['on']]
        for on in ons:
            q = dict(p, on=on, name=split[p['name']][SUBJECT[on]])
            if q.get('guid') not in ('openbep', None) and q['guid'] == guid(p['name']): q['guid'] = 'openbep'
            params.append(q)
    spec['parameters'] = params
    for sec, items in spec.items():
        if sec not in SUBJECT or not isinstance(items, list): continue
        for it in items:
            if not isinstance(it, dict): continue
            v = it.get('values') or {}
            for o in [k for k in v if k in split]:
                v[split[o][SUBJECT[sec]]] = v.pop(o); changed = True
            for o in [k for k in it if k in split]:      # values written straight on the item
                it[split[o][SUBJECT[sec]]] = it.pop(o); changed = True
    return changed


def split_needs(needs, split, frsplit):
    """needs.json: one proposal per subject, and each tool or goal list names the subject's parameter."""
    for sect in ('new', 'extend'):
        for o in [k for k in needs.get(sect, {}) if k in split]:
            e = needs[sect].pop(o)
            fr = frsplit.get(e.get('fr'), {})
            for subj, n in split[o].items():
                els = [x for x in e.get('elements', []) if SUBJECT.get(x.split()[0]) == subj or subj.lower() in x.lower()]
                needs[sect][n] = dict(e, elements=els or e.get('elements', []), **({'fr': fr[subj]} if subj in fr else {}))

    def pick(o, element):
        m = split[o]; subj = SUBJECT.get(element)
        if subj in m: return [m[subj]]
        if subj == 'Room' and 'Floor' in m: return [m['Floor']]   # a room's floor
        return list(m.values())

    def walk(x, element=None):
        if isinstance(x, dict):
            element = x.get('element', element)
            for v in x.values(): walk(v, element)
        elif isinstance(x, list):
            i = 0
            while i < len(x):
                v = x[i]
                if isinstance(v, str) and v in split:
                    x[i:i + 1] = pick(v, element); continue
                if isinstance(v, list) and v and isinstance(v[0], str) and v[0] in split:
                    news = pick(v[0], element); x[i:i + 1] = [[n] + v[1:] for n in news]; i += len(news); continue
                walk(v, element); i += 1
    for k in ('tools', 'goals'): walk(needs.get(k))


LEG = re.compile(r'(LEGACY-NAMES-BEGIN[^\n]*\n)(.*?)([ \t]*//[ \t]*LEGACY-NAMES-END)', re.S)


def legacy(simple, split):
    """new name -> old English names a model may still carry (French names are not read by the checker)."""
    fr = set()
    for f in ('openbuildingcode-names.csv', 'rename-extra.csv'):
        for r in csv.DictReader(open(os.path.join(D, f), encoding='utf-8-sig')): fr.add(r['Open Building Code French name'].strip())
    leg = {}
    for o, n in simple.items():
        if o not in fr: leg.setdefault(n, []).append(o)
    for o, m in split.items():
        if o not in fr:
            for n in m.values(): leg.setdefault(n, []).append(o)
    return {k: sorted(v) for k, v in sorted(leg.items())}


def protect(t):
    """Hide the legacy-names block from renaming; returns text and a function that puts it back."""
    m = LEG.search(t)
    if not m: return t, lambda x: x
    blk = m.group(2)
    return t[:m.start(2)] + '\0LEGACY\0' + t[m.end(2):], lambda x: x.replace('\0LEGACY\0', blk)


def main():
    simple, split, frsplit = load()
    leg = legacy(simple, split)
    block = '    const LEGACY = ' + json.dumps(leg, separators=(',', ':')) + ';\n'
    check = '--check' in sys.argv
    gpairs = {guid(o): guid(n) for o, n in simple.items()}
    one = re.compile(r'(?<![A-Za-z0-9_])(' + '|'.join(re.escape(o) for o in sorted(simple, key=len, reverse=True)) + r')(?![A-Za-z0-9_])')
    anyold = re.compile(r'(?<![A-Za-z0-9_])(' + '|'.join(re.escape(o) for o in sorted(list(simple) + list(split), key=len, reverse=True)) + r')(?![A-Za-z0-9_])')
    gone = re.compile('|'.join(map(re.escape, gpairs)))
    left, changed = {}, []
    allowed = {}
    for r in csv.DictReader(open(os.path.join(D, 'sync-allow.csv'), encoding='utf-8-sig')):
        allowed[r['Name'].strip()] = {x.strip() for x in r['Files'].split(';')}
    explained = list(json.load(open(os.path.join(D, 'needs.json'), encoding='utf-8')).get('use_existing_instead', {}))
    for f in files():
        p = os.path.join(ROOT, f)
        try: s = open(p, encoding='utf-8').read()
        except (UnicodeDecodeError, FileNotFoundError): continue
        t = s
        if LEG.search(t):
            if LEG.search(t).group(2) != block:
                if check: left.setdefault('(legacy table out of date)', []).append(f)
                else: t = LEG.sub(lambda m: m.group(1) + block + m.group(3), t)
        t, back = protect(t)
        if not check:
            if f.startswith('tools/testbuildings/') and f.endswith('.json') and '"parameters"' in t:
                spec = json.loads(t)
                if split_spec(spec, split): t = dump(spec, t)
            if f == 'data/openbep/needs.json':
                needs = json.loads(t); split_needs(needs, split, frsplit); t = dump(needs, t)
            if 'OB_' in t: t = one.sub(lambda m: simple[m.group(1)], t)
            t = gone.sub(lambda m: gpairs[m.group(0)], t)
            if f == 'data/openbep/needs.json':   # its old-name list keeps the old names it explains
                d = json.loads(t); d['use_existing_instead'] = json.loads(s)['use_existing_instead']; t = dump(d, t)
        t = back(t)
        if not check:
            if t != s:
                open(p, 'w', encoding='utf-8').write(t); changed.append(f)
        tt, _ = protect(t)
        if f in ('data/openbep/needs.json', 'data/openbep-register.json'):   # the old names it explains (use_existing_instead)
            for o in explained: tt = word(o).sub('', tt)
        cnt = {}
        for m in anyold.finditer(tt):
            if f in allowed.get(m.group(1), ()) or '*' in allowed.get(m.group(1), ()): continue   # kept on purpose (data/openbep/sync-allow.csv)
            cnt[m.group(1)] = cnt.get(m.group(1), 0) + 1
        for o, k in cnt.items(): left.setdefault(o, []).append(f'{f} ({k})')
    if not check: print(f'Rewrote {len(changed)} file(s).')
    if left:
        print('Old names still used (hand edit, or a reader accepting old names on purpose):')
        for o, fs in sorted(left.items()): print(f'  {o}: ' + ', '.join(fs))
        if check: sys.exit(1)
    else: print('No old OpenBEP names left.')


if __name__ == '__main__':
    main()
