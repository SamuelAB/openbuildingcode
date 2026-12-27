#!/usr/bin/env python3
"""Build the local-rules database: what each town's construction by-law sets, subject by subject.

Input:  data/local-rules/checked.json: summaries corrected after a second reading of the by-law (applied on top)
        data/local-rules/reread/KEY.json: a whole by-law re-read from its full text, rule by rule, with a quote (q)
        and testable values (t) per rule. It replaces the first automatic reading of that town. See tools/check_reread.py.
        JSON Lines files written while reading the by-laws (one object per town: key, prov, town, url, read,
        pages, title, adopted, reason, rules=[{id, v, n, art}]). Default folder: /mnt/project-files/local-rules/out
        Also the full list of by-laws to read (in/*.json) so towns not read yet are listed too.
Output: data/local-rules/towns.json   one record per town, rules grouped by subject
        data/local-rules/matrix.csv   one row per town, one column per subject: the value, "silent", or "not read"
        data/local-rules/stats.json   per subject: towns that set it, towns silent, towns not read, number range
Run:    python3 tools/build_local_rules.py [/path/to/folder]"""
import csv, glob, json, os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = sys.argv[1] if len(sys.argv) > 1 else '/mnt/project-files/local-rules'
OUT = os.path.join(ROOT, 'data', 'local-rules')
subj = json.load(open(os.path.join(OUT, 'subjects.json'), encoding='utf-8'))
S = [s['id'] for s in subj['subjects']]
ALIAS = {'wall-bedroom-window': 'bedroom-window'}
# a number outside these bounds is a parsing slip (for example a thickness given in metres), so it is not used in ranges
BOUNDS = {'foundation-depth': (0.3, 4), 'foundation-exposed': (0.05, 4), 'floor-above-sewer': (0.05, 3), 'floor-above-street': (0.05, 3),
          'excavation-fence': (0.5, 3.5), 'site-fence': (0.5, 3.5), 'pool-fence': (0.5, 3), 'water-fixtures': (2, 15),
          'accessory-foundation': (5, 200), 'cameras': (1, 20), 'spark-arrestor': (0.5, 30), 'retaining-wall': (0.3, 5),
          'party-wall': (0.5, 4), 'ceiling-height': (1.8, 3.5), 'finish-deadline': (1, 60), 'guards': (600, 1500),
          'foundation-wall': (100, 400), 'wood-stoves': (0.5, 10)}
# a value that only says the by-law sets nothing on the subject is not a rule
NOT_A_RULE = re.compile(r'^(not required\b(?! everywhere)|not regulated|not addressed|no rule requires|does not adopt|only headings|no (sprinkler requirement|insulation values|minimum floor area|opening size))', re.I)
RANK = {'full': 3, 'part': 2, 'none': 1}

best = {}
for f in sorted(glob.glob(os.path.join(SRC, 'out', '*.jsonl'))):
    for line in open(f, encoding='utf-8'):
        line = line.strip()
        if not line:
            continue
        try:
            r = json.loads(line)
        except ValueError:
            continue
        k = r.get('key')
        if not k:
            continue
        score = (RANK.get(r.get('read'), 0), len(r.get('rules') or []))
        o = best.get(k)
        if not o or score > (RANK.get(o.get('read'), 0), len(o.get('rules') or [])):
            best[k] = r

todo = {}
for f in sorted(glob.glob(os.path.join(SRC, 'in', '*.json'))):
    for x in json.load(open(f, encoding='utf-8')):
        todo.setdefault(x['key'], x)


def num(sid, n):
    if isinstance(n, str):
        m = re.search(r'-?\d+(?:[.,]\d+)?', n)
        n = float(m.group(0).replace(',', '.')) if m else None
    if not isinstance(n, (int, float)) or isinstance(n, bool):
        return None
    if sid == 'foundation-wall' and n < 1:
        n = n * 1000  # given in metres
    if sid not in BOUNDS:
        return None
    lo, hi = BOUNDS[sid]
    if not (lo <= n <= hi):
        return None
    return n


towns = {}
for k in sorted(set(best) | set(todo)):
    r = best.get(k) or {}
    t = todo.get(k) or {}
    rec = {'town': r.get('town') or t.get('town'), 'prov': r.get('prov') or t.get('prov'),
           'url': r.get('url') or t.get('url'), 'read': r.get('read') or 'not yet',
           'title': r.get('title') or t.get('name') or '', 'adopted': str(r.get('adopted') or '')}
    if r.get('reason') and rec['read'] != 'full':
        rec['reason'] = r['reason']
    rules, other = {}, []
    for x in r.get('rules') or []:
        sid = ALIAS.get(x.get('id'), x.get('id'))
        v = (x.get('v') or '').strip()
        if not v or NOT_A_RULE.search(v):
            continue
        item = {'v': v, 'art': str(x.get('art') or '')}
        if sid in S:
            n = num(sid, x.get('n'))
            if n is not None:
                item['n'] = n
            rules.setdefault(sid, []).append(item)
        else:
            other.append(item)
    rec['rules'] = rules
    rec['other'] = other
    towns[k] = rec

# a by-law re-read from its full text replaces the first reading of that town
reread = set()
for f in sorted(glob.glob(os.path.join(OUT, 'reread', '*.json'))):
    d = json.load(open(f, encoding='utf-8'))
    k = d['key']
    if k not in towns:
        sys.exit(f"reread: unknown town {k}")
    rec = towns[k]
    rec['first'] = sum(len(v) for v in rec['rules'].values()) + len(rec['other'])  # rules the first reading had found
    rules, other = {}, []
    for x in d['rules']:
        item = {'v': x['v'], 'art': x['art'], 'q': x['q']}
        if x.get('t'):
            item['t'] = x['t']
        if x['s'] == 'other':
            other.append(item)
        else:
            n = num(x['s'], x.get('n'))
            if n is not None:
                item['n'] = n
            rules.setdefault(x['s'], []).append(item)
    rec.update(read='full', rules=rules, other=other, title=f"{rec['town']}: {d['doc']}", adopted=d.get('adopted') or rec['adopted'],
               reread={'on': d['read_on'], **({'notes': d['notes']} if d.get('notes') else {})})
    rec.pop('reason', None)
    reread.add(k)

# corrections from the second reading of the by-laws (data/local-rules/checked.json): a corrected summary replaces ours
ck_path = os.path.join(OUT, 'checked.json')
if os.path.exists(ck_path):
    for k, c in json.load(open(ck_path, encoding='utf-8'))['towns'].items():
        for x in c['items']:
            if not x.get('v') or k not in towns or k in reread:
                continue
            pool = towns[k]['other'] if x['s'] == 'other' else towns[k]['rules'].get(x['s'], [])
            hit = [i for i in pool if not x.get('m') or re.search(x['m'], i['v'], re.I) or i['v'] == x['v']]
            if not hit:
                sys.exit(f"checked.json: no rule to correct for {k} {x['s']}")
            hit[0]['v'] = x['v']

stats = {}
for sid in S:
    have = [k for k, t in towns.items() if sid in t['rules']]
    silent = [k for k, t in towns.items() if t['read'] == 'full' and sid not in t['rules']]
    unseen = [k for k, t in towns.items() if t['read'] == 'part' and sid not in t['rules']]
    nums = sorted(i['n'] for k in have for i in towns[k]['rules'][sid][:1] if 'n' in i)
    st = {'sets': len(have), 'silent': len(silent), 'part_unseen': len(unseen)}
    if sid in BOUNDS and len(nums) >= 3:
        st['min'], st['max'] = nums[0], nums[-1]
        st['values'] = len(set(nums))
    stats[sid] = st

counts = {'towns': len(towns), 'full': sum(t['read'] == 'full' for t in towns.values()),
          'part': sum(t['read'] == 'part' for t in towns.values()),
          'none': sum(t['read'] == 'none' for t in towns.values()),
          'not_yet': sum(t['read'] == 'not yet' for t in towns.values()),
          'rules': sum(len(v) for t in towns.values() for v in t['rules'].values()),
          'other': sum(len(t['other']) for t in towns.values()),
          'reread': len(reread), 'reread_rules': sum(len(v) for k in reread for v in towns[k]['rules'].values()) + sum(len(towns[k]['other']) for k in reread)}
json.dump({'as_of': subj['as_of'], 'counts': counts, 'towns': towns}, open(os.path.join(OUT, 'towns.json'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
json.dump({'as_of': subj['as_of'], 'counts': counts, 'subjects': stats}, open(os.path.join(OUT, 'stats.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
with open(os.path.join(OUT, 'matrix.csv'), 'w', newline='', encoding='utf-8') as fh:
    w = csv.writer(fh)
    w.writerow(['province', 'town', 'read', 'by-law', 'url'] + S)
    for k, t in towns.items():
        row = [t['prov'], t['town'], t['read'], t['title'], t['url']]
        for sid in S:
            if sid in t['rules']:
                row.append(' | '.join(i['v'] + (f" (art. {i['art']})" if i['art'] else '') for i in t['rules'][sid]))
            elif t['read'] == 'full':
                row.append('silent')
            elif t['read'] == 'part':
                row.append('not in the part read')
            else:
                row.append('not read')
        w.writerow(row)
print(json.dumps(counts))
# refresh the comparison with the model by-law (verdicts per town)
import subprocess
subprocess.run([sys.executable, '-I', os.path.join(ROOT, 'tools', 'build_template_compare.py')], check=True)
