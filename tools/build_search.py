#!/usr/bin/env python3
"""Build the search index behind the search box on every page: rules, bugs, by-laws, standards, towns and pages.
Run after changing a rule, bug, fix, by-law, standard, town or page title:  python3 tools/build_search.py
Check only (exit 1 if the index is out of date):                           python3 tools/build_search.py --check

It writes two files with the same entries in the same order:
  data/search-index.json  one short record per entry [type, title, where, address, extra words, population]. Loaded when someone uses the box.
  data/search-text.json   the long text of each entry. Loaded only on the results page (search.html).
The matching itself is in assets/search.js."""
import glob, html, json, os, re, sys, unicodedata
from urllib.parse import quote
from build_nav import MENU, CTA
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
load = lambda p: json.load(open(os.path.join(ROOT, p), encoding='utf-8'))
TYPES = ['rule', 'bug', 'bylaw', 'standard', 'town', 'page']  # numbers in the index point into this list

# data file -> (?part= value of book.html, full name of the code). Keep in step with VOLS in assets/book.js.
VOLUMES = {
    'nbc2020-part9': ('9', 'National Building Code 2020'), 'nbc2020-part3': ('3', 'National Building Code 2020'),
    'nbc2020-div-a': ('a', 'National Building Code 2020'), 'nbc2020-general': ('general', 'National Building Code 2020'),
    'nbc2020-part2': ('2', 'National Building Code 2020'), 'nbc2020-part4': ('4', 'National Building Code 2020'),
    'nbc2020-part5': ('5', 'National Building Code 2020'), 'nbc2020-part6': ('6', 'National Building Code 2020'),
    'nbc2020-part7-8': ('7-8', 'National Building Code 2020'), 'nfc2020': ('nfc', 'National Fire Code 2020'),
    'npc2020': ('npc', 'National Plumbing Code 2020'), 'necb2020': ('necb', 'National Energy Code for Buildings 2020'),
}
norm = lambda s: re.sub('[^a-z0-9]', '', re.sub('[\u0300-\u036f]', '', unicodedata.normalize('NFD', s)).lower())
entries = []


def add(kind, title, where, href, extra='', text='', pop=0):
    clean = lambda s: unicodedata.normalize('NFC', re.sub(r'\s+', ' ', s or '').strip())
    entries.append(([TYPES.index(kind), clean(title), clean(where), href, clean(extra), pop], clean(text)))


def rules():
    files = {os.path.basename(f)[:-5] for f in glob.glob(ROOT + '/data/code/n*2020*.json')}
    if files != set(VOLUMES):
        sys.exit(f'build_search.py: VOLUMES does not match data/code: {sorted(files ^ set(VOLUMES))}')
    for f, (part, code) in VOLUMES.items():
        doc = load(f'data/code/{f}.json')
        groups = {g['id']: g['title'] for g in doc['groups']}
        for r in doc['rules']:
            s = r['source']
            also = ' '.join(s.get('also', []))
            add('rule', r['title'], f"{code}, Division {s.get('division', 'B')}, Article {s['article']}",
                f"book.html?part={part}#r-{r['id']}", f"{groups.get(r['group'], '')} {also} {s.get('table', '')}", r['plain'])


def bugs(prov):
    for i in load('data/issues.json')['issues']:
        add('bug', i['title'], f"Bug {i['id']}, {prov[i['jurisdiction']]}", f"bugs.html#{i['id']}", '', f"{i['summary']} Proposed fix: {i['proposed_fix']}")
    for f in load('data/fixes.json')['fixes']:
        add('bug', f['title'], f"Proposed fix {f['id']}", f"changes.html#{f['id']}", '', f"{f['problem']} {f['fix']}")


def bylaws(prov):
    """The same list as bylaws.html (assets/bylaws.js), plus what the local rules database read in each by-law."""
    tree, towns = load('data/access-tree.json'), load('data/local-rules/towns.json')['towns']
    subjects = {s['id']: s['name'] for s in load('data/local-rules/subjects.json')['subjects']}
    rows = [dict(d, town=p['name'], prov=p['parent']) for p in tree['places'] if p.get('parent') for d in p['docs']]
    seen = {(r['prov'], norm(r['town'])) for r in rows}
    for g in tree['groups']:
        rows += [dict(d, prov=g['parent']) for d in g.get('checked', []) if (g['parent'], norm(d['town'])) not in seen]
    labels = {k: v['label'] for k, v in tree['statuses'].items()}
    for r in rows:
        if r['status'] == 'none':
            continue
        t = towns.get(f"{r['prov']}|{norm(r['town'])}")
        text, href = r.get('why') or '', 'bylaws.html?q=' + quote(f"{r['town']} {r.get('name') or ''}".strip())
        if t and t['rules']:
            href = 'local-rules.html#town=' + quote(f"{r['prov']}|{norm(r['town'])}")
            text += ''.join(f' {subjects[k]}: {x["v"]}' for k, v in t['rules'].items() for x in v)
        name = r.get('name') or 'Building by-law'
        add('bylaw', name if norm(r['town']) in norm(name) else f"{r['town']}: {name}",
            f"By-law in {r['town']}, {prov[r['prov']]}. {labels[r['status']]}", href, 'bylaw règlement', text)


def standards():
    access = {'free': 'Free to read', 'view': 'Free to read on screen only', 'paid': 'Sold by its publisher'}
    for s in load('data/standards.json')['standards']:
        add('standard', f"{s['number']}: {s['title']}", f"{s['publisher_name']}. {access[s['access']]}",
            'standards.html?q=' + quote(s['number']), ' '.join([s['publisher'], *s['referenced_in']]), f"{s.get('about') or ''} {s.get('used_by') or ''}")


def towns(prov):
    muni = load('data/municipalities.json')
    for p in load('data/codes-directory.json')['places']:
        if p['kind'] != 'city':  # cities with their own code are in the town list too
            add('town', p['name'], {'national': 'National model codes'}.get(p['kind'], f"{p['kind'].capitalize()}: which code applies"), 'find.html#' + p['code'], '', p['plain'], 10 ** 7)
    for p in muni['places']:
        add('town', p['name'], f"{prov[p['prov']]}: which code applies here", 'find.html#town/' + p['id'], '',
            p.get('note') or muni['rules'].get(p['rules'], ''), p.get('pop') or 0)


def pages():
    for _, _, items in MENU + [('', '', [CTA])]:
        for href, _, label in (i[:3] for i in items):
            if href == 'search.html':
                continue
            s = open(os.path.join(ROOT, href), encoding='utf-8').read()
            get = lambda pat: html.unescape(re.sub('<[^>]+>', '', (re.search(pat, s, re.S) or ['', ''])[1]))
            add('page', label, 'Page on this site', href, get(r'<h1[^>]*>(.*?)</h1>'), get(r'<meta name="description" content="([^"]*)"'))


def main():
    prov = {j['code']: j['name'] for j in load('data/jurisdictions.json')['jurisdictions']}
    prov.update({p['code']: p['name'] for p in load('data/codes-directory.json')['places'] if p['code'] not in prov})
    prov['CA'] = 'national codes'
    rules(); bugs(prov); bylaws(prov); standards(); towns(prov); pages()
    dump = lambda x: json.dumps(x, ensure_ascii=False, separators=(',', ':'))
    # one entry per line, so two branches that touch different entries merge without a conflict
    lines = lambda head, i: head + '[\n' + ',\n'.join(dump(e[i]) for e in entries) + '\n]}\n'
    out = {'data/search-index.json': lines(f'{{"types":{dump(TYPES)},"entries":', 0), 'data/search-text.json': lines('{"text":', 1)}
    if '--check' in sys.argv:
        stale = [p for p, s in out.items() if not os.path.exists(os.path.join(ROOT, p)) or open(os.path.join(ROOT, p), encoding='utf-8').read() != s]
        if stale:
            sys.exit('The search index is out of date: ' + ', '.join(stale) + '\nRun: python3 tools/build_search.py')
        print(f'Search index is current ({len(entries)} entries).')
        return
    for p, s in out.items():
        open(os.path.join(ROOT, p), 'w', encoding='utf-8').write(s)
    print('Search index:', ', '.join(f'{sum(e[0][0] == k for e in entries)} {t}s' for k, t in enumerate(TYPES)))


if __name__ == '__main__':
    main()
