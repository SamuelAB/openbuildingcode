import sys, re, json, difflib
from collections import Counter
sys.path.insert(0, '/tmp/tools')
import parse

TAG = re.compile(r'\[F\d+[^\]]*\]|\[[A-Z]{1,3}\d[^\]]*\]')
HDR = re.compile(r'^\d{1,2}\.\d{1,2}\.\d{1,2}\.\d{1,2}\.\s+\S.*$')

def boiler(path):
    c = Counter(l.strip() for l in open(path, encoding='utf-8', errors='replace'))
    return {l for l, n in c.items() if n >= 40 and l}

def norm(text, bp):
    out = []; skip_title = False
    for l in text.split('\n'):
        s = l.strip()
        if not s or s in bp or HDR.match(s) or re.fullmatch(r'\(\d+\)', s): continue
        if re.match(r'^(Section )?\d{1,2}\.\d{1,2}\.(\d{1,2}\.)?(\s.*)?$', s) and len(s) < 90 and not s.endswith(('.', ',', ';')) or re.match(r'^(Section )?\d{1,2}\.\d{1,2}\.(\d{1,2}\.)?$', s): skip_title = True; continue
        if skip_title and s[0].isupper() and len(s) < 80 and not s.endswith(('.', ',', ';', ':')): skip_title = False; continue
        skip_title = False
        if re.match(r'^Division [ABC]( \d+-\d+)?$', s) or re.match(r'^\d+-\d+ Division [ABC]$', s): continue
        s = TAG.sub(' ', s)
        out.append(s)
    t = ' '.join(out)
    t = re.sub(r'\((See|Voir) (Note|Notes|also)[^)]*\)\.?', ' ', t)
    t = re.sub(r'\bN([BFP])C\((AE|QC)\)', r'N\1C', t)
    t = re.sub(r'-\s+(?=[a-z])', '', t)  # de-hyphenate
    return re.findall(r"[\w’'.%/()-]+", t)

BADTITLE = re.compile(r'[“”=Σ]| shall |\(see | – Part|^[A-Z]{1,4}\d+[/-]|Building Codes? \d{4}|^Reserved$')

def suspect_title(t):
    """A 'title' that is really a line of body text, a standard's name, an index entry or a page header: the parser misread the page."""
    return bool(BADTITLE.search(t or ''))

def run(base, other, label):
    ba, bt, bo, _ = parse.parse(base); oa, ot, oo, _ = parse.parse(other)
    def keep(k, t):
        if k[0] == 'C' and int(k[1].split('.')[0]) > 2: return False
        if re.search(r'\d+\.\d+\.\d+', t) or t.count(',') > 1: return False
        return True
    bo = [k for k in bo if keep(k, bt.get(k, ''))]; oo = [k for k in oo if keep(k, ot.get(k, ''))]
    bb, ob = boiler(base), boiler(other)
    res = {'base': base, 'other': other, 'label': label, 'added': [], 'removed': [], 'changed': [], 'renumbered': [], 'same': 0}
    tnorm = lambda t: re.sub(r'[^a-z]', '', t.lower())
    part = lambda k: (k[0], k[1].split('.')[0])
    pairs = {}; used = set()
    for k in bo:  # exact number + title
        if k in oa and tnorm(bt.get(k,'')) == tnorm(ot.get(k,'')): pairs[k] = k; used.add(k)
    from collections import defaultdict
    idx = defaultdict(list)
    for k in oo:
        if k not in used: idx[(part(k), tnorm(ot.get(k,'')))].append(k)
    for k in bo:  # renumbered: same title in same Part
        if k in pairs: continue
        c = idx.get((part(k), tnorm(bt.get(k,''))), [])
        if len(c) == 1 and c[0] not in used: pairs[k] = c[0]; used.add(c[0])
    # Same number, different title. The province may have reworded the title, or it may use the number for
    # another rule altogether. Pair the two only when the titles or the texts are clearly related; pairing on
    # the number alone compared unrelated rules (British Columbia's ventilation and bracing Articles).
    words = {}
    def W(side, k):
        if (side, k) not in words: words[(side, k)] = norm((ba if side == 'b' else oa)[k], bb if side == 'b' else ob)
        return words[(side, k)]
    def tsim(x, y):
        return difflib.SequenceMatcher(None, re.findall(r'[a-z]+', x.lower()), re.findall(r'[a-z]+', y.lower())).ratio()
    def xsim(k, k2):
        a, b = W('b', k), W('o', k2)
        if not a or not b: return 0.0
        sm = difflib.SequenceMatcher(None, a, b, autojunk=False)
        return sm.ratio() if sm.quick_ratio() >= 0.15 else 0.0
    for k in bo:
        if k in pairs or k not in oa or k in used: continue
        x = xsim(k, k)
        if x >= 0.35 or (x >= 0.15 and tsim(bt.get(k, ''), ot.get(k, '')) >= 0.5) or (suspect_title(bt.get(k, '')) or suspect_title(ot.get(k, ''))): pairs[k] = k; used.add(k)
    # What is left on both sides: look for the same text under another number in the same Section (renumbered and retitled).
    sect = lambda k: (k[0], '.'.join(k[1].split('.')[:2]))
    left = defaultdict(list)
    for k in oo:
        if k not in used: left[sect(k)].append(k)
    cands = []
    for k in bo:
        if k in pairs: continue
        for k2 in left.get(sect(k), []):
            r = xsim(k, k2)
            if r >= 0.5: cands.append((r, k, k2))
    for r, k, k2 in sorted(cands, reverse=True):
        if k not in pairs and k2 not in used: pairs[k] = k2; used.add(k2)
    for k in oo:
        if k not in used:
            e = {'div': k[0], 'art': k[1], 'title': ot.get(k, ''), 'words': len(norm(oa[k], ob))}
            if suspect_title(e['title']) and e['title'] != 'Reserved': e['suspect'] = 'title'
            if e['title'] == 'Reserved': continue  # a number the other code keeps empty is not a new rule
            res['added'].append(e)
    for k in bo:
        if k not in pairs:
            r0 = {'div': k[0], 'art': k[1], 'title': bt.get(k, '')}
            if k in oa: r0['reused_for'] = ot.get(k, '')  # the other code has this number, for a different rule
            if suspect_title(r0['title']) or (k in oa and suspect_title(ot.get(k, '')) and ot.get(k) != 'Reserved'): r0['suspect'] = 'title'
            res['removed'].append(r0); continue
        k2 = pairs[k]
        if k2 != k: res['renumbered'].append({'div': k[0], 'art': k[1], 'new_art': k2[1], 'title': bt.get(k, '')})
        a, b = norm(ba[k], bb), norm(oa[k2], ob)
        if a == b: res['same'] += 1; continue
        sm = difflib.SequenceMatcher(None, a, b, autojunk=False)
        r = sm.ratio()
        ops = []
        for tag, i1, i2, j1, j2 in sm.get_opcodes():
            if tag == 'equal': continue
            ops.append({'op': tag, 'from': ' '.join(a[i1:i2])[:400], 'to': ' '.join(b[j1:j2])[:400]})
        changed_words = sum(max(i2-i1, j2-j1) for t,i1,i2,j1,j2 in sm.get_opcodes() if t != 'equal')
        res['changed'].append({'div': k[0], 'art': k[1], 'new_art': k2[1], 'title': bt.get(k, ''), 'new_title': ot.get(k2, ''),
                               'similarity': round(r, 3), 'changed_words': changed_words,
                               'words_base': len(a), 'words_other': len(b), 'ops': ops[:25]})
        lo, hi = sorted((len(a), len(b)))
        if suspect_title(bt.get(k, '')) or suspect_title(ot.get(k2, '')): res['changed'][-1]['suspect'] = 'title'
        elif lo < 8 and hi >= 25 or (hi > 60 and lo < 0.12 * hi): res['changed'][-1]['suspect'] = 'length'  # one side lost most of its text: tables or a merged Article
    return res

if __name__ == '__main__':
    base, other, label, out = sys.argv[1:5]
    r = run(base, other, label)
    json.dump(r, open(out, 'w'), indent=1, ensure_ascii=False)
    print(label, 'same', r['same'], 'changed', len(r['changed']), 'added', len(r['added']), 'removed', len(r['removed']), 'renumbered', len(r['renumbered']))
