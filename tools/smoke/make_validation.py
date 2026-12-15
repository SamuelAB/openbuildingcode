#!/usr/bin/env python3
"""Builds data/smoke/validation.json: a real house fire test set beside CFAST's prediction of it.

The test: NIST Home Smoke Alarm tests (NIST Technical Note 1455-1), test SDC02, a burning upholstered chair in
the living room of a manufactured home. The measurements are in github.com/firemodels/exp (NIST_Smoke_Alarms);
the CFAST input for the same test is in github.com/firemodels/cfast (Validation/NIST_Dunes_2000). Both are
NIST's and in the public domain. Measuring stations A to E are paired with rooms the way NIST's own validation table pairs the alarms
(Utilities/Python/CFAST_validation_dataplot_inputs.csv: A Bedroom 2, B Bedroom 1, C Kitchen, D Hallway,
E Living room). The top thermocouple of each station (TCx_1) is compared with CFAST's gas temperature at
the detector in that room.

Run CFAST on NIST_Dunes_2000_SDC02.in first, then:
  python3 tools/smoke/make_validation.py <exp/NIST_Smoke_Alarms> <folder with the CFAST output> data/smoke/validation.json
"""
import csv, json, sys

exp_dir, run_dir, dst = sys.argv[1:4]
rows = list(csv.reader(open(exp_dir + '/NIST_Smoke_Alarms_SDC02.csv')))
E = {h: [float(r[i]) for r in rows[1:] if len(r) > i and r[i] != ''] for i, h in enumerate(rows[0]) if h}
dev = list(csv.reader(open(run_dir + '/NIST_Dunes_2000_SDC02_devices.csv')))
C = {h: [float(r[i]) for r in dev[4:]] for i, h in enumerate(dev[0])}
act = list(csv.reader(open(exp_dir + '/Activation_Times.csv')))
A = {h: float(act[1][i]) for i, h in enumerate(act[0]) if h.startswith('SDC02-') and act[1][i] != ''}

END = 180
pairs = [('Living room (the room on fire)', 'TCE_1', 'SENSGAST_5'), ('Kitchen', 'TCC_1', 'SENSGAST_3'), ('Hallway', 'TCD_1', 'SENSGAST_4'),
         ('Bedroom 1', 'TCB_1', 'SENSGAST_2'), ('Bedroom 2', 'TCA_1', 'SENSGAST_1')]
temps = []
for name, e, c in pairs:
    m = [[t, round(v, 1)] for t, v in zip(E['TIME'], E[e]) if t <= END and t % 4 == 0]
    p = [[round(t), round(v, 1)] for t, v in zip(C['Time'], C[c]) if t <= END and round(t) % 4 == 0]
    rise_m, rise_p = max(v for _, v in m) - m[0][1], max(v for _, v in p) - p[0][1]
    temps.append({'room': name, 'measured': m, 'cfast': p, 'peak_rise_measured_c': round(rise_m, 1), 'peak_rise_cfast_c': round(rise_p, 1),
                  'difference_pct': round((rise_p - rise_m) / rise_m * 100)})
alarms = []
for name, letter, c in [('Bedroom 2', 'A', 'SENSACT_6'), ('Bedroom 1', 'B', 'SENSACT_7'), ('Kitchen', 'C', 'SENSACT_8'), ('Hallway', 'D', 'SENSACT_9'), ('Living room', 'E', 'SENSACT_10')]:
    real = sorted(v for k, v in A.items() if k.endswith(letter))
    t = next((round(x) for x, v in zip(C['Time'], C[c]) if v >= 1), None)
    alarms.append({'room': name, 'measured_s': real, 'cfast_s': t})
json.dump({
    'test': 'NIST Home Smoke Alarm tests, test SDC02: a burning upholstered chair in the living room of a manufactured home',
    'sources': [
        {'title': 'Measurements: NIST fire experiments repository, NIST_Smoke_Alarms', 'url': 'https://github.com/firemodels/exp/tree/master/NIST_Smoke_Alarms'},
        {'title': 'CFAST input for the same test: NIST_Dunes_2000_SDC02.in', 'url': 'https://github.com/firemodels/cfast/tree/master/Validation/NIST_Dunes_2000'},
        {'title': 'Test report: NIST Technical Note 1455-1, Performance of Home Smoke Alarms', 'url': None}],
    'what': 'Air temperature at the ceiling in five rooms, and when the smoke alarms in each room sounded. CFAST was run here, with the same build that made the house simulations.',
    'seconds': END, 'temperatures': temps, 'alarms': alarms}, open(dst, 'w'), indent=1)
for t in temps:
    print('%-32s measured rise %5.1f C, CFAST %5.1f C (%+d%%)' % (t['room'], t['peak_rise_measured_c'], t['peak_rise_cfast_c'], t['difference_pct']))
for a in alarms:
    print('%-12s alarms measured %s, CFAST %s' % (a['room'], a['measured_s'], a['cfast_s']))
