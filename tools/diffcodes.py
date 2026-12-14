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
    for k in bo:  # same number, different title (retitled)
        if k not in pairs and k in oa and k not in used: pairs[k] = k; used.add(k)
    for k in oo:
        if k not in used:
            res['added'].append({'div': k[0], 'art': k[1], 'title': ot.get(k, ''), 'words': len(norm(oa[k], ob))})
    for k in bo:
        if k not in pairs:
            res['removed'].append({'div': k[0], 'art': k[1], 'title': bt.get(k, '')}); continue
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
    return res

if __name__ == '__main__':
    base, other, label, out = sys.argv[1:5]
    r = run(base, other, label)
    json.dump(r, open(out, 'w'), indent=1, ensure_ascii=False)
    print(label, 'same', r['same'], 'changed', len(r['changed']), 'added', len(r['added']), 'removed', len(r['removed']), 'renumbered', len(r['renumbered']))
