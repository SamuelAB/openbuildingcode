import re, json, sys
t = open(sys.argv[1]).read()
i = t.find('Part 3: Amendments to Adopted National Codes'); j = t.find('Schedule A: Forms', i)
toc = t[i:j]
segs = re.split(r'(Amendments to (?:Division [ABC]|Part \d+) \([^)]*\)\s*(?:of Division [ABC] )?of National (?:Building|Plumbing|Fire|Energy) Code)', toc)
items = []; ctx = None
for s in segs:
    if s.startswith('Amendments to'): ctx = s; continue
    if not ctx: continue
    code = re.search(r'National (\w+) Code', ctx).group(1)
    div = (re.search(r'Division ([ABC])', ctx) or [None, '?'])[1]
    for m in re.finditer(r'((?:Sentences?|Articles?|Clauses?|Sections?|Tables?|Part)\s+[\d.()a-z]+(?:[^()]*?)?)\s*(?:\(([^)]+)\)|—([^—]+)—)(?:\s*and\s*[^)]*?\([^)]*\))?\s*(?:and Note [A-Z0-9.-]+\s*)?(replaced(?: by Schedule [A-Z])?|added|repealed|amended|modified)', s):
        items.append({'code': 'N' + code[0] + 'C', 'div': div, 'ref': re.sub(r'\s+', ' ', m.group(1)).strip(), 'title': (m.group(2) or m.group(3) or '').strip(), 'action': m.group(4)})
json.dump(items, open(sys.argv[2], 'w'), indent=1)
print(len(items)); [print(x['code'], x['div'], x['ref'], '|', x['title'], '|', x['action']) for x in items]
