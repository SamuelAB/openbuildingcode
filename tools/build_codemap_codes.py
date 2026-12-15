"""Build data/code/codemap-<CODE>.json for the other 2020 national model codes (Fire, Plumbing, Energy): every Article,
sized by its word count, with Part and Section names and the referenced standards (Division B, Table 1.3.1.2.) that each
Article cites. Same shape as the national-code parts of data/code/codemap.json. Stores numbers, titles and counts only,
never code text.

Usage: python3 tools/build_codemap_codes.py [CODE ...]       (default: NFC NPC NECB; NBC is accepted as a check and not written)
Needs /tmp/codes/<CODE>.pdf (free PDF from the NRC Publications Archive, ids below) and /tmp/codes/<CODE>.txt made by
`pdftotext <CODE>.pdf <CODE>.txt` (no -layout). The standards table is read from the PDF with pdfplumber (word positions)."""
import json, re, sys
from collections import Counter

NRC = 'https://nrc-publications.canada.ca/eng/view/ft/?id={}&dsl=en'
CODES = {
    'NFC': ('National Fire Code of Canada 2020', 'National Fire Code', 'd77ca42c-caef-4769-930e-2eb618111c8e'),
    'NPC': ('National Plumbing Code of Canada 2020', 'National Plumbing Code', '6e7cabf5-d83e-4efd-9a1c-6515fc7cdc71'),
    'NECB': ('National Energy Code of Canada for Buildings 2020', 'National Energy Code', 'af36747e-3eee-4024-a1b4-73833555c7fa'),
    'NBC': ('National Building Code of Canada 2020', 'National Building', '515340b5-f4e0-4798-be69-692e4ec423e8'),
}
SRC = {c: (f'/tmp/codes/{c}.txt', f'/tmp/codes/{c}.pdf') for c in CODES}
SRC['NBC'] = ('/tmp/nbc/plain.txt', '/tmp/nbc/nbc.pdf')
CAP = 3000  # the last Article of a Part can swallow the notes that follow it in the PDF

ART = re.compile(r'^(\d{1,2})\.(\d{1,2})\.(\d{1,2})\.(\d{1,2})\.$')
DIV = re.compile(r'^Division ([ABC])$')
JOIN = ('and', 'of', 'for', 'to', 'the', 'in', 'with', 'or', 'by', 'on', 'from', 'a')
STOP = re.compile(r'^(Notes to Part \d+|Index|Appendix [CD])$')


def parse(path, running):
    """tools/parse.py's parse(), with the code's running header in the filters, titles that start with a number
    ("90° Elbows") allowed, and a hard stop at the Index after Division C (its entries look like numbered titles)."""
    BAD = ('Table', 'Figure', 'Division', '©', running, 'Section', 'Part ', 'Notes', 'Forming Part')
    def titlelike(s):
        return bool(s) and (s[0].isupper() or re.match(r'^\d+°', s)) and len(s) < 95 and not s.endswith(('.', ',', ';', ':')) \
            and not s.startswith(BAD) and not ART.match(s) and not re.search(r'\b(shall|means|is|are|must)\b|[*†]|\(\d+\)|^[a-z]\)', s)
    lines = [l.strip() for l in open(path, encoding='utf-8', errors='replace').read().split('\n')]
    arts, titles, order = {}, {}, []
    div = 'A'; cur = None; buf = []; dups = 0; skip = False
    def flush():
        nonlocal dups
        if cur is None: return
        if cur in arts: dups += 1; arts[cur] += '\n' + '\n'.join(buf)
        else: arts[cur] = '\n'.join(buf); order.append(cur)
    for i, s in enumerate(lines):
        d = DIV.match(s)
        if d: div = d.group(1); skip = False; continue
        if s == 'Index' and any(k[0] == 'C' for k in order + ([cur] if cur else [])):
            flush(); buf = []; cur = None; skip = True; continue
        if skip: continue
        if STOP.match(s): flush(); buf = []; cur = None; continue
        if ART.match(s): continue
        if titlelike(s):
            nums = []; j = i - 1
            while j >= 0 and i - j <= 8:
                t = lines[j]
                if not t or DIV.match(t): j -= 1; continue
                if ART.match(t): nums.insert(0, t); j -= 1; continue
                break
            if not nums:  # the PDF text can put a Sentence's clauses between the number and its title
                nums = [lines[j] for j in range(max(0, i - 15), i) if ART.match(lines[j]) and (div, lines[j]) not in arts and (div, lines[j]) != cur
                        and not any(DIV.match(x) for x in lines[j:i])]
                nums = [n for n in nums if cur is None or tuple(map(int, n.strip('.').split('.'))) > tuple(map(int, cur[1].strip('.').split('.')))][:1]
            if nums:
                pick = next((n for n in nums if (div, n) not in arts and (div, n) != cur), None)
                if pick:
                    flush(); buf = []; cur = (div, pick)
                    n1 = lines[i + 1] if i + 1 < len(lines) else ''  # a title that wraps onto a second line
                    if n1 and (s.split()[-1].lower() in JOIN or s.endswith(',')) and not ART.match(n1) and not re.match(r'^\d+\)', n1):
                        s += ' ' + n1
                    titles[cur] = s; continue
        if cur is not None: buf.append(s)
    flush()
    return arts, titles, order, dups, lines


def sentence(t):
    w = t.split()
    return ' '.join([w[0]] + [x if (x.isupper() and len(x) > 1) else x.lower() for x in w[1:]])


LEAD = re.compile(r'\s*\.{3,}.*$')


def names(lines):
    """Part names ('Part N' line, then its title on the next line) and Section names, by Division."""
    parts, secs, div = {}, {}, 'A'
    for i, l in enumerate(lines):
        m = DIV.match(l)
        if m: div = m.group(1); continue
        nxt = lines[i + 1] if i + 1 < len(lines) else ''
        m = re.match(r'^Part (\d+)$', l)
        if m and nxt and nxt[0].isupper() and not nxt.startswith(('Part ', 'Appendix')) and f'{div}-{m.group(1)}' not in parts:
            t = LEAD.sub('', nxt).strip(); n2 = lines[i + 2] if i + 2 < len(lines) else ''
            if n2 and (t.split()[-1].lower() in JOIN or t.endswith(',')): t += ' ' + LEAD.sub('', n2).strip()
            parts[f'{div}-{m.group(1)}'] = sentence(t)
        m = re.match(r'^Section (\d+\.\d+)\. ([A-Z].+)$', l)
        if m and (div, m.group(1)) not in secs:
            t = LEAD.sub('', m.group(2)).strip()
            if nxt and (nxt[0].islower() or t.split()[-1].lower() in JOIN or t.endswith(',')) and not ART.match(nxt):
                t += ' ' + LEAD.sub('', nxt).strip()
            secs[(div, m.group(1))] = t
    return parts, secs


# ---- Table 1.3.1.2. (Documents Referenced), read from word positions
REF = re.compile(r'^(?:A-)?(?:Table|Figure)?\s*\d+(\.\d+)*\.?')


def standards_table(pdf_path):
    import pdfplumber
    rows = []
    with pdfplumber.open(pdf_path) as pdf:
        started = False
        for p in pdf.pages:
            txt = p.extract_text() or ''
            if 'Table 1.3.1.2' not in txt or 'Issuing' not in txt:
                if started: break
                continue
            ws = [w for w in p.extract_words(x_tolerance=1.2, y_tolerance=2) if w['x0'] > 40]  # x<40: rotated copyright strip
            lines = []
            for w in sorted(ws, key=lambda w: (round(w['top']), w['x0'])):
                if lines and abs(lines[-1][0] - w['top']) < 2.5: lines[-1][1].append(w)
                else: lines.append([w['top'], [w]])
            hdr = next((k for k, (t, r) in enumerate(lines) if [w['text'] for w in r][:1] == ['Issuing']), None)
            if hdr is None: continue
            started = True
            h = {}
            for w in lines[hdr][1]: h.setdefault(w['text'], w['x0'])
            b1 = (h['Issuing'] + h['Document']) / 2; b2 = (h['Document'] + h['Title']) / 2; xs = Counter(round(w['x0']) for t, r in lines[hdr + 1:] for w in r
                         if w['x0'] > h['Title'] + 60 and re.match(r'^(A-)?(Table|Figure|\d+\.\d+)', w['text']))
            b3 = (xs.most_common(1)[0][0] if xs else h['Code'] - 16) - 2  # the Code Reference column starts where its numbers line up
            for t, r in lines[hdr + 1:]:
                r = sorted(r, key=lambda w: w['x0'])
                s = ' '.join(w['text'] for w in r)
                if s.startswith('Notes to Table') or re.match(r'^\d+-\d+ Division', s) or s.startswith('©') or t > p.height - 30: break
                cols = [[], [], [], []]
                for w in r:
                    x = w['x0']; cols[0 if x < b1 else 1 if x < b2 else 2 if x < b3 else 3].append(w['text'])
                if cols[0]: rows.append([' '.join(c) for c in cols])
                elif rows:
                    for k in (1, 2, 3):
                        if cols[k]:
                            prev = rows[-1][k]
                            rows[-1][k] = prev + ('' if prev.endswith(('/', '-')) or not prev else ' ') + ' '.join(cols[k])
    docs = []
    for pub, num, title, refs in rows:
        num = re.sub(r'\s*\(\d{1,2}\)$', '', num.strip())  # footnote marker, not a year
        refs = re.findall(r'(?:A-)?(?:Table |Figure )?\d+(?:\.\d+)+\.(?:\([0-9a-z]+\))*(?:-[A-Z0-9]+)?', refs.replace('A-Table ', 'A-Table '))
        docs.append({'publisher': pub.strip(), 'number': num, 'title': title.strip(), 'refs': refs})
    return docs


def build(code, write=True):
    name, running, oid = CODES[code]
    txt, pdf = SRC[code]
    arts, titles, order, dups, lines = parse(txt, running)
    parts, secs = names(lines)
    HDR = re.compile(r'^(' + re.escape(running) + r'|Division [ABC]|©|\d+-\d+$)')
    words = lambda s: len(re.findall(r'\w+', '\n'.join(l for l in s.split('\n') if not HDR.match(l))))
    # Division B ends each Part with "Attribution to Acceptable Solutions" tables that list every Article as "N.N.N.N. Title":
    # a cleaner title source than the body, where pdftotext sometimes puts a table heading or a clause next to the number
    att, d0 = {}, 'A'
    for i, l in enumerate(lines):
        m = DIV.match(l)
        if m: d0 = m.group(1); continue
        m = re.match(r'^(\d+\.\d+\.\d+\.\d+\.) ([A-Z][^.\[]{2,90})$', l)
        if m and d0 == 'B' and m.group(1) not in att:
            t = m.group(2); n1 = lines[i + 1] if i + 1 < len(lines) else ''
            if re.match(r'^[A-Za-z]', n1) and not ART.match(n1) and len(t) > 30: t += ' ' + n1
            att[m.group(1)] = t
    fixed = 0
    for k in order:
        if k[0] == 'B' and k[1] in att and not titles.get(k, '').startswith(att[k[1]]):
            titles[k] = att[k[1]]; fixed += 1
    key = lambda k: ('ABC'.index(k[0]), tuple(int(x) for x in k[1].strip('.').split('.')))
    order = sorted(order, key=key)
    art_list = []
    for k in order:
        p = k[1].split('.')
        if f'{k[0]}-{p[0]}' not in parts: continue
        art_list.append({'d': k[0], 'a': k[1], 't': titles.get(k, ''), 'w': min(CAP, max(8, words(arts[k]) + len(titles.get(k, '').split()))),
                         's': f'{p[0]}.{p[1]}'})
    have = {(x['d'], x['a']) for x in art_list}
    used_parts = {f"{x['d']}-{x['a'].split('.')[0]}" for x in art_list}
    used_secs = {(x['d'], x['s']) for x in art_list}
    # checks
    seen = {(d, l) for d, l in [(None, l) for l in lines if ART.match(l)]}
    nums_seen = {l for l in lines if ART.match(l)}
    missing = sorted(nums_seen - {a for _, a in have})
    dup = [k for k, v in Counter((x['d'], x['a']) for x in art_list).items() if v > 1]
    nosec = sorted({f'{d}|{s}' for d, s in used_secs if (d, s) not in secs})
    # standards
    docs = standards_table(pdf)
    std, documents, notes, unmatched = {}, {}, 0, []
    for d in docs:
        key = f"{d['publisher']} {d['number']}"
        documents[key] = {'publisher': d['publisher'], 'number': d['number'], 'title': d['title']}
        for r in d['refs']:
            if r.startswith('A-'): notes += 1; continue
            m = re.match(r'^(?:Table |Figure )?(\d+\.\d+\.\d+\.\d+\.)', r)
            # a trailing footnote marker after a Sentence number, e.g. 1.1.1.3.(1)(3): "Code reference is in Division A" (or C)
            dv = 'B'
            if m and re.search(r'\(\d+\)\(\d+\)$', r):
                dv = next((x for x in 'AC' if (x, m.group(1)) in have), 'B')
            if not m or (dv, m.group(1)) not in have: unmatched.append(r); continue
            lst = std.setdefault(f'{dv}|{m.group(1)}', [])
            if key not in lst: lst.append(key)
    out = {'base': name, 'code': code, 'source_url': NRC.format(oid),
           'note': 'One box per Article, sized by its word count in the national code. Standards from Division B, Table 1.3.1.2.; verify before citing.',
           'parts': {k: v for k, v in sorted(parts.items(), key=lambda kv: (kv[0][0], int(kv[0][2:]))) if k in used_parts},
           'sections': {f'{d}|{s}': t for (d, s), t in secs.items() if (d, s) in used_secs},
           'articles': art_list, 'standards': std, 'documents': documents}
    if write:
        try:  # keep the Clear Code status written by tools/build_code_volume.py
            old = json.load(open(f'data/code/codemap-{code}.json'))
            for k in ('clear', 'rules', 'bugs'):
                if k in old: out[k] = old[k]
        except (OSError, ValueError): pass
        json.dump(out, open(f'data/code/codemap-{code}.json', 'w'), ensure_ascii=False, separators=(',', ':'))
    n_refs = sum(len(v) for v in std.values())
    print(f"{code}: {len(art_list)} articles ({dict(Counter(x['d'] for x in art_list))}), {len(out['parts'])} parts, {len(out['sections'])} sections, "
          f"{len(documents)} documents, {n_refs} standard-article links over {len(std)} articles; "
          f"{notes} note refs dropped; {len(unmatched)} refs not matched {unmatched[:8]}; "
          f"dups {len(dup)} (merged {dups}); article numbers in text not parsed: {missing[:10]}; sections without name: {nosec[:10]}; "
          f"{fixed} titles taken from the attribution tables ({len(att)} listed); "
          f"capped {sum(1 for x in art_list if x['w'] == CAP)}, total words {sum(x['w'] for x in art_list)}")
    return out


if __name__ == '__main__':
    for c in (sys.argv[1:] or ['NFC', 'NPC', 'NECB']):
        build(c, write=(c != 'NBC'))
