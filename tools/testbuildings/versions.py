# Builds the dated design versions V1-V5 of the two Montreal test buildings (plans/versions.json) in one command.
#
#   python tools/testbuildings/versions.py [triplex|walkup|all] [--from N] [--to N] [--specs-only]
#
# Each version is the previous version's .rvt opened in change mode (revit_build.py, SPEC['open']) and saved under a
# new name, so element ids survive from version to version: nothing is rebuilt and nothing is deleted. V1 is built new.
# For every version this script:
#   1. writes specs/mtl_<b>_V<n>.json from mtl_<b>.json (the V4 state) and the version's story below,
#   2. builds or changes the model in Revit 2027 (build.py --revit 2027),
#   3. exports the VIM (revit_export_vim.py), fixes room links (vim_room_fix.js),
#   4. runs check_vim.js against the version's own answer key and fill_vim.js for OpenBEP fill,
#   5. checks that every id from the previous version is still there, with the same element id.
# Results land next to the .rvt: <name>.ids.json, <name>.check.txt, <name>.fill.txt; a summary is printed at the end.
#
# OpenBEP fill is lowered in early versions by leaving whole parameters unbound (DEFER): presence.js counts an unset
# number or Yes/No as filled ("0|"), so blank values cannot lower it. Every deferred parameter is bound in a later
# version; deferral sets only shrink.
#
# Parameter names come from the base specs and data/openbep/reference.json. After the OpenBEP rename, regenerate the
# base specs (montreal_gen.py) and rerun this script; the names below are mapped through RENAME if it is filled in.
import copy, json, os, subprocess, sys

HERE = os.path.dirname(os.path.abspath(__file__))
OUTDIR = 'C:/Users/Sam-Beast/Architecture/testbuildings/2027'
BRIDGE = os.path.expanduser('~/Architecture/analysis/revit.py')
ENV = dict(os.environ, REVITBRIDGE_PORT='48885')
PLAN = json.load(open(os.path.join(HERE, 'plans', 'versions.json'), encoding='utf-8'))
RENAME = {}   # old OpenBEP name -> new name; empty: the subject-first rename landed (tools/openbep_rename.py)

def nm(n): return RENAME.get(n, n)

# ---------------------------------------------------------------- deferred (unbound) parameters, per version
DEFER = {
    'triplex': {
        1: ['OB_Assembly_FireCompartmentBoundary', 'OB_Element_FireResistanceRating_min', 'OB_Assembly_STC', 'OB_Assembly_ASTC', 'OB_Door_FireExit'],
        2: ['OB_Assembly_STC', 'OB_Assembly_ASTC', 'OB_Door_FireExit'],
        3: ['OB_Assembly_ASTC'],
        4: [], 5: []},
    'walkup': {
        1: ['OB_Assembly_FireCompartmentBoundary', 'OB_Damper_FireResistanceRating', 'OB_Element_FireResistanceRating_min', 'OB_Assembly_STC', 'OB_Assembly_ASTC',
            'OB_Wall_SeparatesSuites', 'OB_Room_OccupantLoad', 'OB_Code_Sprinklered', 'OB_Door_FireExit', 'OB_Door_SelfClosing'],
        2: ['OB_Assembly_STC', 'OB_Assembly_ASTC', 'OB_Room_OccupantLoad', 'OB_Code_Sprinklered', 'OB_Door_FireExit'],
        3: ['OB_Assembly_ASTC', 'OB_Code_Sprinklered'],
        4: [], 5: []},
}

def base(b): return json.load(open(os.path.join(HERE, 'mtl_%s.json' % b), encoding='utf-8'))
def date(b, n): return PLAN['buildings'][b][n - 1]['date']
def rvt(b, n): return '%s/mtl_%s_V%d_%s.rvt' % (OUTDIR, b, n, date(b, n))
def by(lst, key, val): return [x for x in lst if x.get(key) == val][0]

def valued(s):
    """Every dict of OpenBEP values in a spec."""
    for k in ('walls', 'floors', 'roofs', 'rooms', 'windows', 'doors', 'alarms'):
        for e in s.get(k, []): yield e.setdefault('values', {})
    for st in s.get('stairs', []):
        yield st.setdefault('values', {})
        if 'rail_values' in st: yield st['rail_values']
        for r in st.get('railings', []): yield r.setdefault('values', {})
    if s.get('project'): yield s['project'].setdefault('values', {})

def defer(s, names):
    names = set(names)
    s['parameters'] = [p for p in s['parameters'] if p['name'] not in names]
    for v in valued(s):
        for n in names: v.pop(n, None)

def code(s, rule, where_has=None, **kw):
    """Set fields on the answer-key entry for rule (and where_has)."""
    hit = [e for e in s['expected']['code'] if e['rule'] == rule and (where_has is None or e.get('where_has') == where_has)]
    if not hit: raise SystemExit('no expected entry %s %s' % (rule, where_has))
    for e in hit: e.update(kw)

def drop_code(s, *rules): s['expected']['code'] = [e for e in s['expected']['code'] if e['rule'] not in rules]
def drop_quality(s, test): s['expected']['quality'] = [q for q in s['expected']['quality'] if not test(q)]

# ---------------------------------------------------------------- the triplex story
def triplex_english(s):
    s['project']['values']['OB_Site_Region'] = 'CA-QC'
    by(s['rooms'], 'name', 'F1 Kitchen')['values']['OB_Code_MajorOccupancy'] = 'C'
    by(s['rooms'], 'name', 'F3 Bedroom 2')['values']['OB_Room_Use'] = 'Bedroom'
    by(s['walls'], 'id', '2-west')['values']['OB_Damper_FireResistanceRating'] = '1 h'
    drop_quality(s, lambda q: q.get('value') in ('Québec', 'Résidentiel', 'Chambre', '1 heure'))

def triplex(s, n):
    if n in (1, 2, 4, 5): triplex_english(s)
    if n == 1:
        for k in ('alarms', 'stairs', 'furniture'): s[k] = []
        s['project']['values']['OB_Building_SmokeAlarmsModelled'] = 0
        code(s, 'smoke-alarms-bedrooms', result='fail', why='No smoke alarms modelled: every bedroom lacks one')
        code(s, 'smoke-alarms-linked', result='not-applicable', why='No smoke alarms modelled, so nothing to interconnect')
        drop_code(s, 'handrail-height', 'guard-openings')
        s['expected']['probes'] = [p for p in s['expected']['probes'] if 'rise-private' not in p.get('rules', [])]
    if n == 2:
        s['furniture'] = [f for f in s['furniture'] if f['name'].split(' ', 1)[1] in ('tub', 'toilet', 'basin')]
    if n <= 3:   # the F2 double bedroom alarm arrives in V4
        s['alarms'] = [a for a in s['alarms'] if a['room'] != 'F2 Double bedroom']
    if n >= 4:
        if not any(a['room'] == 'F2 Double bedroom' for a in s['alarms']):
            a = copy.deepcopy(by(s['alarms'], 'name', 'SA-1-DB'))
            a.update(name='SA-2-DB', room='F2 Double bedroom', level='Level 2')
            s['alarms'].append(a)
        g = [r for r in s['stairs'][0]['railings'] if r['kind'] == 'Guard'][0]
        g['values']['OB_Guard_InfillOpeningMax'] = 95
        code(s, 'smoke-alarms-bedrooms', result='pass', why='SA-2-DB added in the F2 double bedroom')
        code(s, 'guard-openings', result='pass', why='Guard infill reduced to 95 mm')
    if n == 5:
        for k, lv in ((1, 'Level 1'), (2, 'Level 2'), (3, 'Level 3')):
            h = 2900 if k == 3 else 3000
            s['walls'] += [
                {'id': '%d-well-s' % k, 'level': lv, 'from': [5200, 6200], 'to': [6600, 6200], 'height_mm': h, 'type': 'Generic - 150mm', 'values': {'OB_Assembly_CombustibleConstruction': 1}},
                {'id': '%d-well-w' % k, 'level': lv, 'from': [5200, 6200], 'to': [5200, 7200], 'height_mm': h, 'type': 'Generic - 150mm', 'values': {'OB_Assembly_CombustibleConstruction': 1}}]
            s['windows'].append({'name': 'F%d Double bedroom window' % k, 'in_room': 'F%d Double bedroom' % k, 'wall': '%d-well-s' % k,
                                 'x_mm': 5900, 'sill_mm': 900, 'type': '0915 x 1220',
                                 'values': {'OB_Window_OpeningClearArea': 0.45, 'OB_Window_OpeningClearDimensionMin': 450, 'OB_Window_Egress': 1}})
        s['shafts'] = [{'name': 'Light well', 'base_level': 'Level 1', 'top_level': 'Level 3', 'base_offset_mm': 50, 'top_offset_mm': 3500,
                        'outline': [[5200, 6200], [6600, 6200], [6600, 7200], [5200, 7200]]}]
        w = by(s['windows'], 'name', 'F3 Bedroom 2 window')
        w['type'] = '0915 x 1220'
        w['values'].update(OB_Window_OpeningClearArea=0.45, OB_Window_OpeningClearDimensionMin=450, OB_Window_Egress=1)
        by(s['alarms'], 'name', 'SA-3-B1')['values']['OB_SmokeAlarm_Interconnected'] = 1
        code(s, 'bedroom-escape-size', 'F3 Bedroom 2', result='pass', why='Window changed to 0915 x 1220: 0.45 m2 and 450 mm')
        code(s, 'bedroom-escape-size', 'F1 Double bedroom', result='pass', why='New window onto the light well, 0.45 m2 and 450 mm')
        code(s, 'smoke-alarms-linked', result='pass', why='SA-3-B1 now interconnected')

# ---------------------------------------------------------------- the walk-up story
def walkup(s, n):
    corridor3 = by(s['rooms'], 'name', 'Corridor 3')['values']
    u202 = by(s['doors'], 'name', 'U202 entry')
    if n in (1, 2, 5):   # no landing closet: corridor 3 at full width
        corridor3['OB_Room_WidthClear'] = 1700
        code(s, 'corridor-width', 'Corridor 3', result='pass', why='No closet in the landing (yet / any more): 1700 mm')
    if n in (1, 2):      # U202 keeps its original 864 mm door
        u202['type'] = '0864 x 2032mm'
        u202['values'].update(OB_Door_WidthClear=820)
        code(s, 'door-width', 'U202 Living', result='pass', why='Original 864 mm door, 820 mm clear')
    if n == 1:
        for k in ('windows', 'alarms', 'furniture'): s[k] = []
        s['project']['values']['OB_Building_SmokeAlarmsModelled'] = 0
        # no wall carries OB_Assembly_FireCompartmentBoundary yet, so the reader skips this rule (a reader warning, no result)
        drop_code(s, 'separate-residential-suites')
        for w in ('U001 Bedroom 1', 'U002 Bedroom 1'):
            code(s, 'bedroom-escape-size', w, result='fail or missing-info', why='No windows modelled yet')
        code(s, 'smoke-alarms-bedrooms', result='fail', why='No smoke alarms modelled: every bedroom lacks one')
        code(s, 'smoke-alarms-linked', result='not-applicable', why='No smoke alarms modelled, so nothing to interconnect')
    if n == 5:
        s['move_mm'] = [0, -400]
        s['site']['front_setback_mm'] = 2200
        s['site']['rear_yard_mm'] = 3100

def drop_deferred_quality(s, names):
    drop_quality(s, lambda q: q['param'] in names)

def variant(b, n):
    s = base(b)
    s['name'] = '%s V%d (%s)' % (s['name'], n, date(b, n))
    s['save_as'] = rvt(b, n)
    if n > 1: s['open'] = rvt(b, n - 1)
    (triplex if b == 'triplex' else walkup)(s, n)
    defer(s, DEFER[b][n])
    drop_deferred_quality(s, set(DEFER[b][n]))
    s['version'] = PLAN['buildings'][b][n - 1]
    if RENAME:
        txt = json.dumps(s, ensure_ascii=False)
        for o, w in sorted(RENAME.items(), key=lambda kv: -len(kv[0])): txt = txt.replace('"%s"' % o, '"%s"' % w)
        s = json.loads(txt)
    return s

# ---------------------------------------------------------------- running
def run(cmd, **kw):
    r = subprocess.run(cmd, capture_output=True, env=ENV, cwd=HERE, **kw)
    return r.returncode, r.stdout.decode('utf-8', 'replace'), r.stderr.decode('utf-8', 'replace')

def bridge(header, script):
    src = header + open(os.path.join(HERE, script), encoding='utf-8').read()
    code_, out, err = run([sys.executable, BRIDGE, '-'], input=src.encode('utf-8'))
    out = out.strip()
    if code_ or 'Exception' in out or 'Error' in (out.split('\n') or [''])[-1]:
        sys.stderr.write(out[-2000:] + '\n' + err[-2000:]); raise SystemExit('%s failed' % script)
    return out

def one(b, n, specs_only=False):
    s = variant(b, n)
    os.makedirs(os.path.join(HERE, 'specs'), exist_ok=True)
    sp = os.path.join(HERE, 'specs', 'mtl_%s_V%d.json' % (b, n))
    json.dump(s, open(sp, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print('== %s V%d: %s' % (b, n, sp), flush=True)
    if specs_only: return None
    stem = s['save_as'][:-4]
    if n > 1 and not os.path.exists(s['open']): raise SystemExit('missing previous version ' + s['open'])
    c, out, err = run([sys.executable, os.path.join(HERE, 'build.py'), sp, '--revit', '2027'])
    last = [l for l in out.strip().split('\n') if l.startswith('{')]
    if c or not last:
        sys.stderr.write(out[-3000:] + '\n' + err[-3000:]); raise SystemExit('build failed for %s V%d' % (b, n))
    rep = json.loads(last[-1])
    json.dump(rep['ids'], open(stem + '.ids.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=0, sort_keys=True)
    json.dump(rep, open(stem + '.build.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    notes = rep.get('notes', [])
    print('   built: %d ids, %d notes%s' % (len(rep['ids']), len(notes), (', moved ' + json.dumps(rep['moved'])) if rep.get('moved') else ''), flush=True)
    for x in notes[:15]: print('     note:', x)
    vim = stem + '.vim'
    bridge('SRC = %r\nDST = %r\nEXPORT3D = True\n' % (s['save_as'], vim), 'revit_export_vim.py')
    c, out, err = run(['node', 'vim_room_fix.js', vim])
    if c: raise SystemExit('vim_room_fix failed: ' + out + err)
    c, chk, err = run(['node', 'check_vim.js', sp, vim, '--route', 'ifc', '--all'])
    open(stem + '.check.txt', 'w', encoding='utf-8').write(chk + err)
    c2, fill, err2 = run(['node', 'fill_vim.js', vim, '--list'])
    open(stem + '.fill.txt', 'w', encoding='utf-8').write(fill + err2)
    tail = [l for l in chk.strip().split('\n') if 'expected' in l][-1:]
    fl = [l for l in fill.strip().split('\n') if 'all OpenBEP parameters' in l][-1:]
    lost = []
    if n > 1:
        prev = json.load(open(rvt(b, n - 1)[:-4] + '.ids.json', encoding='utf-8'))
        lost = ['%s %s->%s' % (k, v, rep['ids'].get(k)) for k, v in prev.items() if rep['ids'].get(k) != v]
    res = {'version': 'V%d' % n, 'check_exit': c, 'check': tail[0] if tail else chk[-200:], 'fill': fl[0] if fl else fill[-200:],
           'target': s['version'].get('openbep_fill'), 'ids': len(rep['ids']), 'ids_changed': lost}
    print('   check: %s\n   fill:  %s (target %s)\n   ids changed since V%d: %s' % (res['check'], res['fill'], res['target'], n - 1, lost or 'none'), flush=True)
    return res

if __name__ == '__main__':
    a = sys.argv[1:]
    which = [x for x in a if not x.startswith('--') and not x.isdigit()] or ['all']
    blds = ['triplex', 'walkup'] if which[0] == 'all' else which
    lo = int(a[a.index('--from') + 1]) if '--from' in a else 1
    hi = int(a[a.index('--to') + 1]) if '--to' in a else 5
    summary = {}
    for b in blds:
        summary[b] = [one(b, n, '--specs-only' in a) for n in range(lo, hi + 1)]
    if '--specs-only' not in a:
        # merge with earlier runs, so a partial run (--from/--to, one building) keeps the other results
        sp = os.path.join(OUTDIR, 'versions-summary.json')
        old = json.load(open(sp, encoding='utf-8')) if os.path.exists(sp) else {}
        for b, rows in summary.items():
            keep = {r['version']: r for r in old.get(b, [])}
            keep.update({r['version']: r for r in rows})
            old[b] = [keep[v] for v in sorted(keep)]
        json.dump(old, open(sp, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
        print(json.dumps(summary, ensure_ascii=False, indent=1))
