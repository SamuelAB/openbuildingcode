#!/usr/bin/env python3
"""Keep this site on OpenBEP's parameter names, read from OpenBEP's one published file.

OpenBEP publishes every parameter name, French name and GUID, every retired name with what replaces it, and the
names this site asked for, at one fixed address:

    https://openbep.com/names/openbep-parameters.json

This repository never edits its copies of OpenBEP's lists by hand. It reads that file:

  python3 tools/openbep_sync.py --check     automatic tests: fails when a file here uses a name OpenBEP retired
                                            (and says the new name), uses an older name of this site that OpenBEP
                                            mapped, or a name OpenBEP doesn't have and nobody asked for
  python3 tools/openbep_sync.py --update    downloads OpenBEP's lists over data/openbep/ (JSON, parameter and
                                            family CSVs, name map), then run --fix
  python3 tools/openbep_sync.py --fix       renames retired names (English and French) and their GUIDs everywhere
                                            the check looks, where one name has one replacement; lists the rest
  --file <path>                             read a local openbep-parameters.json instead of downloading it

A name is fine when OpenBEP has it (English or French), when it is in OpenBEP's "requested" list, or when this
site proposes it in data/openbep/to-add.csv (Change = new). Ask OpenBEP for a parameter with an issue:
https://github.com/SamuelAB/openbep/issues/new?template=parameter-request.yml

Files that must keep old names are skipped: OpenBEP's own lists and maps, and the old-name tables the model readers
use to still read older models (assets/openbep-legacy.js and its copies; tools/openbep_rename.py writes them).
"""
import csv, io, json, os, re, subprocess, sys, urllib.request

ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
D = os.path.join(ROOT, 'data', 'openbep')
BASE = 'https://openbep.com/'
URL = BASE + 'names/openbep-parameters.json'
DOWNLOADS = {  # file here: address on openbep.com (raw GitHub for files the site doesn't serve under /names/)
    'openbep-parameters.json': BASE + 'names/openbep-parameters.json',
    'openbep-parameters.csv': BASE + 'names/openbep-parameters.csv',
    'openbep-families.csv': BASE + 'names/openbep-families.csv',
    'openbuildingcode-names.csv': BASE + 'shared-parameters/sync/openbuildingcode-names.csv',
}
# files that keep old names on purpose (OpenBEP's lists and maps, old-name tables, this script and the rename tool)
KEEP = {'data/openbep/openbuildingcode-names.csv', 'data/openbep/rename-extra.csv', 'data/openbep/openbep-parameters.csv',
        'data/openbep/openbep-families.csv', 'data/openbep/openbep-parameters.json', 'data/openbep/legacy-names.json',
        'assets/openbep-legacy.js', 'tools/vimflex/BuildingCodeCheck/openbep-legacy.js',
        'tools/openbep_rename.py', 'tools/openbep_sync.py', 'data/openbep/sync-allow.csv',
        'data/dashboard/walkup.json', 'data/dashboard/triplex.json'}  # what the 2027 test models hold, old names included; written by build_dashboard.js
SKIP_EXT = ('.vim', '.png', '.jpg', '.jpeg', '.gif', '.pdf', '.zip', '.rfa', '.rvt', '.woff', '.woff2', '.ico', '.dll',
            '.exe', '.vxwf', '.svg', '.webp')
NAME = re.compile(r'(?<![A-Za-z0-9_])OB_[A-Za-z0-9_]*[A-Za-z0-9](?![A-Za-z0-9_])')
LEG = re.compile(r'LEGACY-NAMES-BEGIN.*?LEGACY-NAMES-END', re.S)


def fetch(url):
    req = urllib.request.Request(url, headers={'User-Agent': 'openbuildingcode-sync'})
    with urllib.request.urlopen(req, timeout=60) as r:
        return r.read()


def load(path=None):
    if path:
        return json.load(open(path, encoding='utf-8'))
    try:
        return json.loads(fetch(URL).decode('utf-8'))
    except Exception as e:  # say what failed in one line, not a traceback
        sys.exit(f'Could not read {URL}: {e}')


def proposals():
    """Names this site proposes to OpenBEP (data/openbep/to-add.csv, Change = new), English and French."""
    p = os.path.join(D, 'to-add.csv')
    out = set()
    if os.path.exists(p):
        for r in csv.DictReader(open(p, encoding='utf-8-sig')):
            if r.get('Change', '').strip() == 'new':
                out |= {x for x in (r['Revit name'].strip(), r.get('French name (Quebec list)', '').strip()) if x}
    return out


def allowed_here():
    """data/openbep/sync-allow.csv: names allowed in some files only (Name, Files, Why). Files is a ;-list of paths,
    or * for anywhere. For history (an old name next to its new one), the test buildings' seeded mistakes, and
    names asked of OpenBEP in an open issue (Why links it)."""
    p = os.path.join(D, 'sync-allow.csv')
    out = {}
    if os.path.exists(p):
        for r in csv.DictReader(open(p, encoding='utf-8-sig')):
            n = r['Name'].strip()
            if n:
                out.setdefault(n, set()).update(x.strip() for x in r['Files'].split(';') if x.strip())
    return out


def tables(data):
    ok = set()
    for p in data['parameters']:
        ok |= {p['name'], p.get('frenchName') or ''}
    for q in data.get('requested', []):
        ok |= {q['name'], q.get('frenchName') or ''}
    ok.discard('')
    retired = {}  # old name -> (replacements, old guid)
    for r in data.get('retired', []):
        retired[r['name']] = (r['replacedBy'], r.get('guid'))
    for o in data.get('otherNames', []):
        if o['name'] not in ok:
            retired.setdefault(o['name'], ([x.strip() for x in o['openbepName'].split(';')], None))
    guid = {}
    for p in data['parameters']:
        if p.get('guid'): guid[p['name']] = p['guid']
        if p.get('frenchName') and p.get('frenchGuid'): guid[p['frenchName']] = p['frenchGuid']
    return ok, retired, guid


def final(name, retired, seen=()):
    """Follow a chain of renames (A retired for B, B retired for C) to today's names."""
    if name not in retired or name in seen:
        return [name]
    out = []
    for n in retired[name][0]:
        out += final(n, retired, seen + (name,))
    return out


def files():
    out = subprocess.run(['git', 'ls-files'], cwd=ROOT, capture_output=True, text=True).stdout.split('\n')
    return [f for f in out if f and f not in KEEP and not f.lower().endswith(SKIP_EXT)]


def read(f):
    try:
        return open(os.path.join(ROOT, f), encoding='utf-8').read()
    except (UnicodeDecodeError, IsADirectoryError, FileNotFoundError):
        return None


def scan(data):
    ok, retired, _ = tables(data)
    ok |= proposals()
    allow = allowed_here()
    renamed, unknown = {}, {}
    for f in files():
        t = read(f)
        if t is None or 'OB_' not in t:
            continue
        t = LEG.sub('', t)
        for n in set(NAME.findall(t)):
            if n in ok or (n in allow and ('*' in allow[n] or f in allow[n])):
                continue
            if n in retired:
                renamed.setdefault(n, []).append(f)
            else:
                unknown.setdefault(n, []).append(f)
    return renamed, unknown, retired


def check(data):
    renamed, unknown, retired = scan(data)
    for n in sorted(renamed):
        to = '; '.join(x for x in final(n, retired) if x) or '(retired, no OpenBEP parameter: see the map)'
        print(f'RENAMED  {n} -> {to}  in {", ".join(sorted(renamed[n])[:4])}'
              + (f' (+{len(renamed[n]) - 4})' if len(renamed[n]) > 4 else ''))
    for n in sorted(unknown):
        print(f'UNKNOWN  {n}  in {", ".join(sorted(unknown[n])[:4])}' + (f' (+{len(unknown[n]) - 4})' if len(unknown[n]) > 4 else ''))
    if renamed:
        print(f'\n{len(renamed)} name(s) OpenBEP renamed: run python3 tools/openbep_sync.py --update (or --fix)')
    if unknown:
        print(f'{len(unknown)} name(s) OpenBEP does not have: propose them in data/openbep/to-add.csv and ask OpenBEP '
              '(https://github.com/SamuelAB/openbep/issues/new?template=parameter-request.yml), or list them in '
              'data/openbep/sync-allow.csv if they are not parameters')
    if not renamed and not unknown:
        print(f'All OB_ names match OpenBEP ({data["counts"]["shared"]} shared parameters, {data["counts"]["retired"]} retired names)')
    return 1 if (renamed or unknown) else 0


def fix(data):
    renamed, _, retired = scan(data)
    _, _, guid = tables(data)
    simple = {}
    for n in renamed:
        new = [x for x in final(n, retired) if x]
        if len(new) == 1:
            simple[n] = new[0]
        else:
            print(f'HAND EDIT  {n} became {"; ".join(new) or "no OpenBEP parameter"}: {", ".join(sorted(renamed[n]))}')
    if not simple:
        print('nothing to rename')
        return 0
    old_guid = {r['name']: r['guid'] for r in data.get('retired', []) if r.get('guid')}
    pat = re.compile(r'(?<![A-Za-z0-9_])(' + '|'.join(re.escape(n) for n in sorted(simple, key=len, reverse=True)) + r')(?![A-Za-z0-9_])')
    gmap = {old_guid[o]: guid[n] for o, n in simple.items() if o in old_guid and n in guid}
    changed = set()
    for f in files():
        t = read(f)
        if t is None:
            continue
        legs = LEG.findall(t)
        u = LEG.sub('\0LEGACY\0', t)
        u = pat.sub(lambda m: simple[m.group(1)], u)
        for a, b in gmap.items():
            u = u.replace(a, b)
        for blk in legs:
            u = u.replace('\0LEGACY\0', blk, 1)
        if u != t:
            open(os.path.join(ROOT, f), 'w', encoding='utf-8').write(u)
            changed.add(f)
    # remember each rename in rename-extra.csv, so openbep_rename.py puts the old name in the readers' old-name table
    # (older models that still carry it are read, with a warning naming the new name)
    lang = {r['name']: r['language'] for r in data.get('retired', [])}
    extra = os.path.join(D, 'rename-extra.csv')
    have = {(r['Open Building Code name'], r['Open Building Code French name']) for r in csv.DictReader(open(extra, encoding='utf-8-sig'))}
    with open(extra, 'a', encoding='utf-8', newline='') as fh:
        w = csv.writer(fh, lineterminator='\n')
        for o, n in sorted(simple.items()):
            row = [o, '', n, ''] if lang.get(o, 'en') == 'en' else ['', o, '', n]
            if (row[0], row[1]) not in have:
                w.writerow(row + ['renamed in OpenBEP', 'From openbep.com/names/openbep-parameters.json (retired, replaced by)'])
    for o, n in sorted(simple.items()):
        print(f'renamed {o} -> {n}')
    print(f'{len(changed)} file(s) changed. Now run: python3 tools/openbep_rename.py (old-name table for older models), '
          'python3 tools/build_openbep_register.py, node tools/build_vimflex.js, then --check again')
    return 0


def update():
    for name, url in DOWNLOADS.items():
        body = fetch(url)
        open(os.path.join(D, name), 'wb').write(body)
        print(f'downloaded {url} -> data/openbep/{name}')
    return fix(load(os.path.join(D, 'openbep-parameters.json')))


def main():
    a = sys.argv[1:]
    path = a[a.index('--file') + 1] if '--file' in a else None
    if '--update' in a:
        sys.exit(update())
    data = load(path)
    if '--fix' in a:
        sys.exit(fix(data))
    sys.exit(check(data))


if __name__ == '__main__':
    main()
