#!/usr/bin/env python3
"""Reads an IFC model and writes the plan that the smoke and escape simulation needs:
storeys, rooms, doors, open connections between rooms, windows, stairs and smoke alarms.

Rooms come from IfcSpace, as rectangles (the bounding box of the space), because the smoke model
(CFAST) treats every room as a box. Parameters come from the OpenBEP property set where it has
them (OB_Room_Use, OB_Room_Sleeping, OB_Room_OccupantLoad, OB_Valve_NormallyOpen, OB_Door_SelfClosing,
OB_Door_WidthClear, From Room: Name, To Room: Name). Anything missing is filled with a default
and listed under "assumed", so the page can show what was not in the model.

Run: python tools/smoke/ifc2plan.py model.ifc plan.json      (needs ifcopenshell 0.8+)
"""
import json
import re
import sys
import ifcopenshell
import ifcopenshell.geom
import ifcopenshell.util.element as ue

USE_BY_NAME = [
    (r'kitchen|cuisine', 'KITCHEN'), (r'bed ?room|bdrm|chambre|sleeping', 'BEDROOM'),
    (r'living|family|recreation|rec room|salon|den\b|lounge', 'LIVING'), (r'dining|salle . manger', 'DINING'),
    (r'bath|wc|toilet|powder|salle de bain', 'BATHROOM'), (r'laundry|buanderie', 'LAUNDRY'), (r'garage', 'GARAGE'),
    (r'storage|closet|rangement|store', 'STORAGE'), (r'mechanical|furnace|utility|m.canique', 'MECHANICAL'),
    (r'hall|corridor|entry|foyer|mud ?room|landing|vestibule|couloir', 'CIRCULATION'),
]


def r3(v):
    return round(float(v), 3)


def main(src, dst):
    f = ifcopenshell.open(src)
    st = ifcopenshell.geom.settings()
    st.set('use-world-coords', True)
    assumed = []

    def bbox(prod):
        try:
            sh = ifcopenshell.geom.create_shape(st, prod)
        except Exception:
            return None
        v = sh.geometry.verts
        xs, ys, zs = v[0::3], v[1::3], v[2::3]
        return [min(xs), min(ys), min(zs), max(xs), max(ys), max(zs)]

    def verts(prod):
        try:
            v = ifcopenshell.geom.create_shape(st, prod).geometry.verts
        except Exception:
            return []
        return [(v[i], v[i + 1], v[i + 2]) for i in range(0, len(v), 3)]

    def pset(prod, name):
        return ue.get_psets(prod).get(name, {})

    storeys = sorted(f.by_type('IfcBuildingStorey'), key=lambda s: s.Elevation or 0)
    unit = 0.001 if abs((storeys[-1].Elevation or 0)) > 100 else 1.0   # storey elevations are in model units
    elev = [(s.Elevation or 0) * unit for s in storeys]
    # a storey counts if it has rooms; its height runs to the next storey up
    out_storeys, rooms = [], []
    by_storey = {}
    for sp in f.by_type('IfcSpace'):
        par = ue.get_aggregate(sp) or ue.get_container(sp)
        by_storey.setdefault(par.id() if par else None, []).append(sp)
    for i, s in enumerate(storeys):
        if s.id() not in by_storey:
            continue
        top = elev[i + 1] if i + 1 < len(elev) else None
        key = len(out_storeys)
        hs = []
        for sp in by_storey[s.id()]:
            b = bbox(sp)
            if not b:
                continue
            ob = pset(sp, 'OpenBEP')
            name = sp.LongName or ob.get('Name') or sp.Name
            use = ob.get('OB_Room_Use')
            if not use:
                use = next((u for rx, u in USE_BY_NAME if re.search(rx, name, re.I)), 'OTHER')
                assumed.append('%s: room use guessed from its name (%s). Missing OB_Room_Use.' % (name, use))
            sleeping = ob.get('OB_Room_Sleeping')
            if sleeping is None:
                sleeping = use == 'BEDROOM'
                assumed.append('%s: sleeping room guessed from its use. Missing OB_Room_Sleeping.' % name)
            people = ob.get('OB_Room_OccupantLoad')
            if people is None:
                people = 1 if use == 'BEDROOM' else 0
                assumed.append('%s: number of people guessed. Missing OB_Room_OccupantLoad.' % name)
            hs.append(b[5] - b[2])
            rooms.append({'id': 'R%d' % sp.id(), 'ifc': sp.GlobalId, 'number': sp.Name, 'name': name, 'storey': key, 'use': use,
                          'sleeping': bool(sleeping), 'people': int(people), 'sprinklered': bool(ob.get('OB_Code_Sprinklered', False)),
                          'x': r3(b[0]), 'y': r3(b[1]), 'dx': r3(b[3] - b[0]), 'dy': r3(b[4] - b[1])})
        h = (top - elev[i]) if top is not None else max(hs)
        out_storeys.append({'name': s.Name, 'elev': r3(elev[i]), 'height': r3(h), 'ifc': s.GlobalId})
    sidx = {s['ifc']: i for i, s in enumerate(out_storeys)}

    def storey_of(z):
        best = 0
        for i, s in enumerate(out_storeys):
            if z >= s['elev'] - 0.3:
                best = i
        return best

    def room_at(x, y, k, pad=0.0):
        for r in rooms:
            if r['storey'] == k and r['x'] - pad <= x <= r['x'] + r['dx'] + pad and r['y'] - pad <= y <= r['y'] + r['dy'] + pad:
                return r
        return None

    def by_name(n, k):
        return next((r for r in rooms if r['name'] == n and r['storey'] == k), None)

    walls = []
    for w in f.by_type('IfcWall'):
        b = bbox(w)
        if b:
            walls.append((storey_of(b[2] + 0.5), b))

    # doors: which two rooms each one joins
    doors = []
    for d in f.by_type('IfcDoor'):
        b = bbox(d)
        if not b:
            continue
        k = storey_of(b[2] + 0.5)
        ob, common = pset(d, 'OpenBEP'), pset(d, 'Pset_DoorCommon')
        along_x = (b[3] - b[0]) >= (b[4] - b[1])
        cx, cy = (b[0] + b[3]) / 2, (b[1] + b[4]) / 2
        a = by_name(ob.get('From Room: Name'), k) if ob.get('From Room: Name') else None
        c = by_name(ob.get('To Room: Name'), k) if ob.get('To Room: Name') else None
        if 'From Room: Name' not in ob:
            off = 0.45
            a = room_at(cx, cy - off, k) if along_x else room_at(cx - off, cy, k)
            c = room_at(cx, cy + off, k) if along_x else room_at(cx + off, cy, k)
            assumed.append('Door %s: the rooms it joins were worked out from geometry. Missing From Room and To Room.' % (d.Tag or d.Name))
        width = (d.OverallWidth or 0) * unit or (b[3] - b[0] if along_x else b[4] - b[1])
        clear = ob.get('OB_Door_WidthClear')
        if clear is None:
            clear = width * 1000 - 50
            assumed.append('Door %s: clear width taken as the leaf width less 50 mm. Missing OB_Door_WidthClear.' % (d.Tag or d.Name))
        nopen = ob.get('OB_Valve_NormallyOpen')
        exterior = bool(common.get('IsExternal')) or not (a and c)
        if nopen is None:
            nopen = not exterior
            assumed.append('Door %s: assumed normally %s. Missing OB_Valve_NormallyOpen.' % (d.Tag or d.Name, 'open' if nopen else 'shut'))
        doors.append({'id': 'D%d' % d.id(), 'ifc': d.GlobalId, 'mark': d.Tag or d.Name, 'name': d.Name, 'storey': k,
                      'x': r3(cx), 'y': r3(cy), 'along': 'x' if along_x else 'y', 'width': r3(width),
                      'clear': r3(clear / 1000.0), 'height': r3((d.OverallHeight or 2032 / unit) * unit),
                      'a': a['id'] if a else None, 'b': c['id'] if c else None, 'exterior': exterior,
                      'exit': bool(ob.get('OB_Door_FireExit', common.get('FireExit', exterior))),
                      'normally_open': bool(nopen), 'self_closing': bool(ob.get('OB_Door_SelfClosing', common.get('SelfClosing', False)))})

    # open connections: two rooms side by side with no wall between them
    def uncovered(lo, hi, cover):
        segs = [(lo, hi)]
        for c0, c1 in cover:
            nxt = []
            for s0, s1 in segs:
                if c1 <= s0 or c0 >= s1:
                    nxt.append((s0, s1))
                else:
                    if c0 > s0:
                        nxt.append((s0, c0))
                    if c1 < s1:
                        nxt.append((c1, s1))
            segs = nxt
        return segs

    opens = []
    for i, a in enumerate(rooms):
        for c in rooms[i + 1:]:
            if a['storey'] != c['storey']:
                continue
            for ax in ('x', 'y'):
                o = 'y' if ax == 'x' else 'x'       # ax: axis along the shared edge; o: axis across it
                da, do = 'd' + ax, 'd' + o
                lo, hi = max(a[ax], c[ax]), min(a[ax] + a[da], c[ax] + c[da])
                for p, q in ((a, c), (c, a)):
                    gap = q[o] - (p[o] + p[do])
                    if hi - lo > 0.5 and -0.05 <= gap <= 0.3:
                        line = p[o] + p[do] + gap / 2
                        ai, oi = (0, 1) if ax == 'x' else (1, 0)
                        cover = [(w[ai], w[ai + 3]) for k, w in walls if k == a['storey'] and w[oi] - 0.06 <= line <= w[oi + 3] + 0.06
                                 and (w[ai + 3] - w[ai]) > (w[oi + 3] - w[oi])]
                        for s0, s1 in uncovered(lo, hi, cover):
                            if s1 - s0 > 0.5:
                                opens.append({'id': 'O%d' % len(opens), 'storey': a['storey'], 'a': p['id'], 'b': q['id'], 'along': ax,
                                              'x': r3((s0 + s1) / 2 if ax == 'x' else line), 'y': r3(line if ax == 'x' else (s0 + s1) / 2),
                                              'width': r3(s1 - s0)})

    windows = []
    for w in f.by_type('IfcWindow'):
        b = bbox(w)
        if not b:
            continue
        k = storey_of(b[2])
        cx, cy = (b[0] + b[3]) / 2, (b[1] + b[4]) / 2
        r = room_at(cx, cy, k, 0.35)
        obc = pset(w, 'OpenBuildingCode')
        windows.append({'id': 'W%d' % w.id(), 'ifc': w.GlobalId, 'mark': w.Tag, 'room': r['id'] if r else None, 'storey': k,
                        'x': r3(cx), 'y': r3(cy), 'along': 'x' if (b[3] - b[0]) >= (b[4] - b[1]) else 'y',
                        'width': r3((w.OverallWidth or 0) * unit), 'height': r3((w.OverallHeight or 0) * unit),
                        'sill': r3(b[2] - out_storeys[k]['elev']), 'egress': 'window_opening_area' in obc})

    stairs = []
    for s in f.by_type('IfcStair'):
        pts = verts(s)
        for c in ue.get_decomposition(s):           # the geometry is usually on the flights, not on the stair itself
            if c.is_a('IfcStairFlight'):
                pts += verts(c)
        if not pts:
            continue
        b = [min(p[i] for p in pts) for i in range(3)] + [max(p[i] for p in pts) for i in range(3)]
        k = storey_of(b[2] + 0.3)
        if k + 1 >= len(out_storeys):
            continue
        ob = pset(s, 'OpenBEP')
        cx, cy = (b[0] + b[3]) / 2, (b[1] + b[4]) / 2
        lo, hi = room_at(cx, cy, k), room_at(cx, cy, k + 1)
        along_x = (b[3] - b[0]) >= (b[4] - b[1])
        ai = 0 if along_x else 1                     # which way is up: where the highest points sit along the run
        zmid = (b[2] + b[5]) / 2
        top = [p[ai] for p in pts if p[2] > zmid]
        bot = [p[ai] for p in pts if p[2] <= zmid]
        up = 1 if sum(top) / len(top) >= sum(bot) / len(bot) else -1
        stairs.append({'id': 'S%d' % s.id(), 'ifc': s.GlobalId, 'name': s.Name, 'from': k, 'to': k + 1,
                       'x': r3(b[0]), 'y': r3(b[1]), 'dx': r3(b[3] - b[0]), 'dy': r3(b[4] - b[1]), 'along': 'x' if along_x else 'y', 'up': up,
                       'width': r3((ob.get('Actual Run Width') or 0) / 1000.0) or r3(min(b[3] - b[0], b[4] - b[1])),
                       'low_room': lo['id'] if lo else None, 'high_room': hi['id'] if hi else None})

    alarms = []
    for a in f.by_type('IfcSensor'):
        if (a.PredefinedType or '') not in ('SMOKESENSOR', 'HEATSENSOR', 'FIRESENSOR'):
            continue
        b = bbox(a)
        if not b:
            continue
        k = storey_of(b[2] - 1.0)
        cx, cy = (b[0] + b[3]) / 2, (b[1] + b[4]) / 2
        r = room_at(cx, cy, k)
        obc = pset(a, 'OpenBuildingCode')
        alarms.append({'id': 'A%d' % a.id(), 'mark': a.Tag, 'room': r['id'] if r else None, 'storey': k, 'x': r3(cx), 'y': r3(cy),
                       'kind': a.PredefinedType, 'interconnected': bool(obc.get('interconnected', False))})

    bl = f.by_type('IfcBuilding')[0]
    out = {'source': src.replace('\\', '/').split('/')[-1], 'building': bl.Name,
           'sprinklered': bool(pset(bl, 'OpenBEP').get('OB_Code_Sprinklered', False)),
           'storeys': out_storeys, 'rooms': rooms, 'doors': doors, 'openings': opens, 'windows': windows, 'stairs': stairs,
           'alarms': alarms, 'assumed': assumed}
    json.dump(out, open(dst, 'w'), indent=1)
    print(dst, '%d storeys, %d rooms, %d doors, %d open connections, %d windows, %d stairs, %d alarms, %d assumed' % (
        len(out_storeys), len(rooms), len(doors), len(opens), len(windows), len(stairs), len(alarms), len(assumed)))


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
