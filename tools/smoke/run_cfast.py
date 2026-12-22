#!/usr/bin/env python3
"""Runs the smoke model CFAST (NIST, public domain) on a plan written by ifc2plan.py:
one fire in every room, with the bedroom doors open and with them shut, and writes one results file per fire.

  python tools/smoke/run_cfast.py plan.json out_dir --cfast /path/to/cfast8_linux [--work /tmp/cfast-work] [--jobs 4]

How the plan becomes a CFAST model (all of it is listed again on the page, under "What was assumed"):
  - Every room is one compartment, a box as high as its storey.
  - An open interior door is an opening of its clear width. A shut door leaves a 12 mm gap under it.
  - A stair is a one-zone shaft two storeys high, open to the room at its foot and to the room at its head.
    (Openings in floors make CFAST stall; NIST's own guide says the two-layer idea breaks down in stairways.)
  - The house leaks to the outside through a 5 mm crack along every window and a 10 mm gap under every outside door.
  - A window's glass falls out when it reaches GLASS_FAILS_C. Before that the window is shut.
  - The fire grows as 0.0469 t^2 kW (the "fast" fire of New Zealand's Verification Method C/VM2) up to PEAK_KW,
    with C/VM2's pre-flashover yields: soot 0.07 kg/kg, carbon monoxide 0.04 kg/kg, heat of combustion 20 MJ/kg.
  - Smoke alarms are where the model puts them. CFAST decides when each one sounds.
A run that passes WALL_LIMIT_S seconds of computing is stopped and its results kept up to that point.
"""
import argparse
import csv
import json
import os
import subprocess
import sys
import time
from concurrent.futures import ThreadPoolExecutor

SIM_S, STEP_S = 600, 5
ALPHA, PEAK_KW = 0.0469, 2500.0
GLASS_FAILS_C = 300.0
SHUT_GAP_M = 0.012
WALL_LIMIT_S = 240          # a run that takes longer is stopped and kept as far as it got; --redo gives the unfinished ones more time
LIMIT = {'s': WALL_LIMIT_S}
OXYGEN_LIMITS = (0.10, 0.05, 0.0)   # share of oxygen below which the fire stops burning; tried in this order
CFAST_VERSION_NOTE = 'CFAST 8 development version, NIST, built from source with gfortran'


def cid(room):
    return room['id']


def build_input(plan, fire_room, doors, title, oxygen_limit=0.10):
    """doors: 'open' = interior doors as the model says (OB_Valve_NormallyOpen); 'shut' = doors of sleeping rooms shut."""
    S, R = plan['storeys'], {r['id']: r for r in plan['rooms']}
    o = ["&HEAD VERSION = 8000, TITLE = '%s' /" % title,
         '&TIME SIMULATION = %d PRINT = 60 SMOKEVIEW = 60 SPREADSHEET = %d /' % (SIM_S, STEP_S),
         '&MISC LOWER_OXYGEN_LIMIT = %.2f /' % oxygen_limit,
         '&INIT PRESSURE = 101325 RELATIVE_HUMIDITY = 50 INTERIOR_TEMPERATURE = 20 EXTERIOR_TEMPERATURE = 20 /',
         "&MATL ID = 'Gyp' MATERIAL = 'Gypsum board', CONDUCTIVITY = 0.16 DENSITY = 480 SPECIFIC_HEAT = 1, THICKNESS = 0.013 EMISSIVITY = 0.9 /",
         "&MATL ID = 'Glass' MATERIAL = 'Window glass', CONDUCTIVITY = 0.8 DENSITY = 2500 SPECIFIC_HEAT = 0.84, THICKNESS = 0.004 EMISSIVITY = 0.9 /"]
    surf = "CEILING_MATL_ID = 'Gyp' CEILING_THICKNESS = 0.013 WALL_MATL_ID = 'Gyp' WALL_THICKNESS = 0.013 FLOOR_MATL_ID = 'Gyp' FLOOR_THICKNESS = 0.013"
    for r in plan['rooms']:
        s = S[r['storey']]
        o.append("&COMP ID = '%s' DEPTH = %.3f HEIGHT = %.3f WIDTH = %.3f %s ORIGIN = %.3f, %.3f, %.3f GRID = 50, 50, 50 /" % (
            cid(r), r['dy'], s['height'], r['dx'], surf, r['x'], r['y'], s['elev']))
    for st in plan['stairs']:
        lo, hi = S[st['from']], S[st['to']]
        o.append("&COMP ID = '%s' DEPTH = %.3f HEIGHT = %.3f WIDTH = %.3f SHAFT = .TRUE. %s ORIGIN = %.3f, %.3f, %.3f GRID = 50, 50, 50 /" % (
            st['id'], st['dy'], lo['height'] + hi['height'], st['dx'], surf, st['x'], st['y'], lo['elev']))

    def face(room, x, y, along):
        """Which wall of the room a point on its edge is on, and the distance along that wall."""
        if along == 'x':
            return ('FRONT' if abs(y - room['y']) < abs(y - room['y'] - room['dy']) else 'REAR'), x - room['x']
        return ('LEFT' if abs(x - room['x']) < abs(x - room['x'] - room['dx']) else 'RIGHT'), y - room['y']

    def wall_vent(vid, a, b, x, y, along, width, bottom, height, extra=''):
        room = R[a]
        wall_len = room['dx'] if along == 'x' else room['dy']
        f, off = face(room, x, y, along)
        width = min(width, wall_len - 0.02)
        off = min(max(off - width / 2, 0.01), wall_len - width - 0.01)
        o.append("&VENT TYPE = 'WALL' ID = '%s' COMP_IDS = '%s', '%s', BOTTOM = %.3f HEIGHT = %.3f, WIDTH = %.3f%s FACE = '%s' OFFSET = %.3f /" % (
            vid, a, b or 'OUTSIDE', bottom, height, width, extra, f, off))

    shut = set()
    for d in plan['doors']:
        if d['exterior'] or not (d['a'] and d['b']):
            wall_vent(d['id'], d['a'] or d['b'], None, d['x'], d['y'], d['along'], d['width'], 0, 0.010)   # gap under an outside door
            continue
        is_shut = not d['normally_open'] or (doors == 'shut' and (R[d['a']]['sleeping'] or R[d['b']]['sleeping']))
        if is_shut:
            shut.add(d['id'])
            wall_vent(d['id'], d['a'], d['b'], d['x'], d['y'], d['along'], d['width'], 0, SHUT_GAP_M)
        else:
            wall_vent(d['id'], d['a'], d['b'], d['x'], d['y'], d['along'], d['clear'], 0, min(d['height'], 2.03))
    for op in plan['openings']:
        h = S[op['storey']]['height'] - 0.25
        wall_vent(op['id'], op['a'], op['b'], op['x'], op['y'], op['along'], op['width'] - 0.1, 0, h)
    for st in plan['stairs']:
        lo, hi = S[st['from']], S[st['to']]
        w = max(st['dx'], st['dy']) - 0.6
        if st['low_room']:
            o.append("&VENT TYPE = 'WALL' ID = '%s-low' COMP_IDS = '%s', '%s', BOTTOM = 0 HEIGHT = %.3f, WIDTH = %.3f FACE = 'FRONT' OFFSET = 0.3 /" % (
                st['id'], st['low_room'], st['id'], lo['height'] - 0.25, min(w, R[st['low_room']]['dx'] - 0.4)))
        if st['high_room']:
            o.append("&VENT TYPE = 'WALL' ID = '%s-high' COMP_IDS = '%s', '%s', BOTTOM = 0 HEIGHT = %.3f, WIDTH = %.3f FACE = 'FRONT' OFFSET = 0.3 /" % (
                st['id'], st['high_room'], st['id'], hi['height'] - 0.25, min(w, R[st['high_room']]['dx'] - 0.4)))
    devc = []
    for w in plan['windows']:
        if not w['room'] or w['width'] <= 0:
            continue
        room = R[w['room']]
        hmax = S[room['storey']]['height']
        sill = min(w['sill'], hmax - 0.3)
        ht = min(w['height'], hmax - sill - 0.05)
        mid = sill + ht / 2
        wall_vent(w['id'] + '-crack', w['room'], None, w['x'], w['y'], w['along'], w['width'], mid, 0.005)
        tx = min(max(w['x'] - room['x'], 0.05), room['dx'] - 0.05)
        ty = min(max(w['y'] - room['y'], 0.05), room['dy'] - 0.05)
        devc.append("&DEVC ID = '%s-glass' COMP_ID = '%s' LOCATION = %.3f, %.3f, %.3f TYPE = 'PLATE' MATL_ID = 'Glass' NORMAL = %s TEMPERATURE_DEPTH = 0.002 DEPTH_UNITS = 'M' /" % (
            w['id'], w['room'], tx, ty, mid, '0, %d, 0' % (1 if ty < room['dy'] / 2 else -1) if w['along'] == 'x' else '%d, 0, 0' % (1 if tx < room['dx'] / 2 else -1)))
        wall_vent(w['id'], w['room'], None, w['x'], w['y'], w['along'], w['width'], sill, ht,
                  " CRITERION = 'TEMPERATURE' DEVC_ID = '%s-glass' SETPOINT = %.0f PRE_FRACTION = 0 POST_FRACTION = 1" % (w['id'], GLASS_FAILS_C))
    fr = R[fire_room]
    o.append("&FIRE ID = 'Fire' COMP_ID = '%s', FIRE_ID = 'Design fire' LOCATION = %.3f, %.3f /" % (fire_room, fr['dx'] / 2, fr['dy'] / 2))
    o.append("&CHEM ID = 'Design fire' CARBON = 1 CHLORINE = 0 HYDROGEN = 2 NITROGEN = 0 OXYGEN = 0.5 HEAT_OF_COMBUSTION = 20000 RADIATIVE_FRACTION = 0.35 /")
    o.append("&TABL ID = 'Design fire' LABELS = 'TIME', 'HRR' , 'HEIGHT' , 'AREA' , 'CO_YIELD' , 'SOOT_YIELD' , 'HCN_YIELD' , 'HCL_YIELD' , 'TRACE_YIELD' /")
    for t in range(0, SIM_S + 1, 15):
        q = min(ALPHA * t * t, PEAK_KW)
        o.append("&TABL ID = 'Design fire', DATA = %d, %.1f, 0.3, %.3f, 0.04, 0.07, 0, 0, 0 /" % (t, q, max(q / 500.0, 0.01)))
    for a in plan['alarms']:
        if not a['room']:
            continue
        room = R[a['room']]
        o.append("&DEVC ID = '%s' COMP_ID = '%s' LOCATION = %.3f, %.3f, %.3f TYPE = '%s' SETPOINT = %s /" % (
            a['id'], a['room'], min(max(a['x'] - room['x'], 0.05), room['dx'] - 0.05), min(max(a['y'] - room['y'], 0.05), room['dy'] - 0.05),
            S[room['storey']]['height'] - 0.05, 'HEAT_DETECTOR' if a['kind'] == 'HEATSENSOR' else 'SMOKE_DETECTOR',
            '57, RTI = 30' if a['kind'] == 'HEATSENSOR' else '23.93'))
    o += devc
    o.append('&TAIL /')
    return '\n'.join(o) + '\n', sorted(shut)


def table(path):
    rows = list(csv.reader(open(path)))
    code, name = [c.strip() for c in rows[0]], [c.strip() for c in rows[2]]
    data = []
    for row in rows[4:]:
        try:
            data.append([float(x) for x in row[:len(code)]])
        except ValueError:
            break
    return code, name, data


def collect(plan, work, run):
    code, name, data = table(os.path.join(work, run + '_compartments.csv'))
    data = [r for r in data if len(r) == len(code)]
    t = [int(round(r[0])) for r in data]
    comps = {}
    for cidx, c in enumerate(code):
        if c.startswith('HGT_'):
            n, room = c[4:], name[cidx]
            col = {k: code.index(k + '_' + n) for k in ('ULT', 'LLT', 'ULOD', 'LLOD', 'ULCO', 'LLCO', 'ULO2', 'LLO2')}
            comps[room] = {
                'h': [round(r[cidx], 2) for r in data],                       # smoke layer height above the floor, m
                'tu': [int(round(r[col['ULT']])) for r in data],              # upper layer temperature, C
                'tl': [int(round(r[col['LLT']])) for r in data],
                'su': [round(r[col['ULOD']], 1) for r in data],               # soot, mg/m3
                'sl': [round(r[col['LLOD']], 1) for r in data],
                'cu': [int(round(r[col['ULCO']] * 1e6)) for r in data],       # carbon monoxide, ppm
                'cl': [int(round(r[col['LLCO']] * 1e6)) for r in data],
                'ou': [round(r[col['ULO2']] * 100, 1) for r in data],         # oxygen, %
                'ol': [round(r[col['LLO2']] * 100, 1) for r in data]}
    alarms, glass = {}, {}
    code, name, data = table(os.path.join(work, run + '_devices.csv'))
    for cidx, c in enumerate(code):
        if c.startswith('SENSACT_'):
            alarms[name[cidx]] = next((int(round(r[0])) for r in data if len(r) > cidx and r[cidx] >= 1), None)
        if c.startswith('TRGSURT_') and name[cidx].endswith('-glass'):
            glass[name[cidx][:-6]] = next((int(round(r[0])) for r in data if len(r) > cidx and r[cidx] >= GLASS_FAILS_C), None)
    return t, comps, alarms, glass


def one(args):
    plan, room, doors, cfast, work, out = args
    run = '%s-%s' % (room['id'], doors)
    # CFAST crawls when a fire in a closed room runs short of air and hovers at the oxygen level where flames go out.
    # The fire is first allowed to burn down to 10% oxygen (CFAST's own default is 15%); a run that still does not
    # finish in the time allowed is tried again with a lower level, and the level used is kept with the results.
    t0 = time.time()
    for oxygen in OXYGEN_LIMITS:
        text, shut = build_input(plan, room['id'], doors, 'Fire in %s, bedroom doors %s' % (room['name'], doors), oxygen)
        for f in os.listdir(work):
            if f.startswith(run + '.') or f.startswith(run + '_'):
                os.remove(os.path.join(work, f))
        open(os.path.join(work, run + '.in'), 'w').write(text)
        try:
            subprocess.run([cfast, run + '.in'], cwd=work, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=LIMIT['s'])
            stopped = False
        except subprocess.TimeoutExpired:
            stopped = True
        try:
            if collect(plan, work, run)[0][-1] >= SIM_S:
                break
        except Exception:
            pass
    took = time.time() - t0
    log = open(os.path.join(work, run + '.log'), errors='replace').read() if os.path.exists(os.path.join(work, run + '.log')) else ''
    try:
        t, comps, alarms, glass = collect(plan, work, run)
    except Exception as e:                                      # nothing usable was written
        return {'id': run, 'room': room['id'], 'doors': doors, 'ok': False, 'reached': 0, 'error': str(e) or log[-200:], 'seconds': round(took)}
    res = {'id': run, 'room': room['id'], 'doors': doors, 'shut_doors': shut, 'step': STEP_S, 'time': t, 'rooms': comps,
           'alarms': alarms, 'glass_out': glass, 'complete': bool(t) and t[-1] >= SIM_S, 'reached': t[-1] if t else 0,
           'stopped_by_time_limit': stopped, 'oxygen_limit': oxygen}
    json.dump(res, open(os.path.join(out, run + '.json'), 'w'), separators=(',', ':'))
    return {'id': run, 'room': room['id'], 'doors': doors, 'ok': True, 'complete': res['complete'], 'reached': res['reached'], 'oxygen_limit': oxygen, 'seconds': round(took)}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('plan')
    ap.add_argument('out')
    ap.add_argument('--cfast', required=True)
    ap.add_argument('--work', default='/tmp/cfast-work')
    ap.add_argument('--jobs', type=int, default=4)
    ap.add_argument('--only', default='', help='room names, comma separated')
    ap.add_argument('--redo', action='store_true', help='run again only the fires whose results file is missing or stops early')
    ap.add_argument('--limit', type=int, default=WALL_LIMIT_S, help='seconds of computer time allowed per fire')
    a = ap.parse_args()
    LIMIT['s'] = a.limit
    plan = json.load(open(a.plan))
    os.makedirs(a.work, exist_ok=True)
    os.makedirs(a.out, exist_ok=True)

    def finished(room, doors):
        f = os.path.join(a.out, '%s-%s.json' % (room['id'], doors))
        return os.path.exists(f) and json.load(open(f)).get('complete')
    jobs = [(plan, r, d, os.path.abspath(a.cfast), a.work, a.out) for r in plan['rooms'] for d in ('open', 'shut')
            if (not a.only or r['name'] in a.only.split(',')) and not (a.redo and finished(r, d))]
    with ThreadPoolExecutor(a.jobs) as ex:
        for d in ex.map(one, jobs):
            print(d)
    # the index lists every results file in the folder, so a partial rerun keeps the rest
    done = []
    for r in plan['rooms']:
        for d in ('open', 'shut'):
            f = os.path.join(a.out, '%s-%s.json' % (r['id'], d))
            if os.path.exists(f):
                x = json.load(open(f))
                done.append({'id': x['id'], 'room': x['room'], 'doors': x['doors'], 'complete': x['complete'], 'reached': x['reached'], 'oxygen_limit': x.get('oxygen_limit')})
    index = {'model': plan['source'], 'engine': CFAST_VERSION_NOTE, 'simulated_seconds': SIM_S,
             'fire': {'growth_kw_per_s2': ALPHA, 'peak_kw': PEAK_KW, 'soot_yield': 0.07, 'co_yield': 0.04, 'heat_of_combustion_mj_kg': 20},
             'glass_fails_c': GLASS_FAILS_C, 'shut_door_gap_m': SHUT_GAP_M, 'runs': done}
    json.dump(index, open(os.path.join(a.out, 'index.json'), 'w'), indent=1)
    bad = [d for d in done if not d.get('complete')]
    print('%d runs, %d complete, %d incomplete' % (len(done), len(done) - len(bad), len(bad)))
    return 1 if bad else 0


if __name__ == '__main__':
    sys.exit(main())
