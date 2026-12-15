"""Build data/boundaries.json: the outline of each municipality in data/municipalities.json.

Source: census subdivision boundaries of Statistics Canada (2016), as redistributed by geoBoundaries
(github.com/wmgeolab/geoBoundaries, file CAN/ADM3 "simplified"). Statistics Canada Open Licence.

  python3 tools/build_boundaries.py /path/to/geoBoundaries-CAN-ADM3_simplified.geojson

Each place is matched to the subdivision that carries its name and contains (or sits closest to) its point.
Outlines are projected with the projection stored in data/map-canada.json, so the site can draw them as they are.
Paths use whole numbers; divide by `scale` (the site does it with one SVG transform).
"""
import json, math, re, sys, unicodedata
from shapely.geometry import shape, Point
from shapely.strtree import STRtree

SCALE = 1000          # path units per map unit (one map unit is about 5.4 km)
TOL = 0.012           # simplification, in map units (about 65 m)
MIN_PART = 0.0006     # drop islands smaller than this share of... (map units squared)

def norm(s):
    s = unicodedata.normalize('NFD', s)
    s = ''.join(c for c in s if not unicodedata.combining(c)).lower()
    s = re.sub(r'\b(saint|sainte)\b', lambda m: 'st' if m.group(1) == 'saint' else 'ste', s)
    return re.sub(r'[^a-z0-9]', '', s)

def main(src):
    m = json.load(open('data/map-canada.json'))
    pr = m['projection']; rad = math.pi / 180
    def project(lon, lat):
        r = pr['F'] / math.tan(math.pi / 4 + lat * rad / 2) ** pr['n']
        t = pr['n'] * (lon - pr['origin'][0]) * rad
        return (r * math.sin(t) * pr['k'] + pr['tx'], -(pr['r0'] - r * math.cos(t)) * pr['k'] + pr['ty'])

    feats = json.load(open(src))['features']
    geoms = [shape(f['geometry']).buffer(0) for f in feats]
    def fix(n):  # the source file has accented names double-encoded
        try: return n.encode('cp1252').decode('utf-8')
        except Exception:
            try: return n.encode('latin-1').decode('utf-8')
            except Exception: return n
    names = [norm(fix(f['properties']['shapeName'])) for f in feats]
    tree = STRtree(geoms)
    places = json.load(open('data/municipalities.json'))['places']
    out, miss, used = {}, [], {}
    for p in places:
        pt = Point(p['lon'], p['lat']); n = norm(p['name'])
        near = [int(i) for i in tree.query(pt.buffer(0.35))]
        same = [i for i in near if names[i] == n] or [i for i in near if len(n) > 5 and (names[i].startswith(n) or n.startswith(names[i])) and len(names[i]) > 5]
        if not same:  # one or two letters apart (spelling variants), only when the point is inside
            def lev(a, b):
                pv = list(range(len(b) + 1))
                for i in range(1, len(a) + 1):
                    q = [i]
                    for j in range(1, len(b) + 1): q.append(min(pv[j] + 1, q[j - 1] + 1, pv[j - 1] + (a[i - 1] != b[j - 1])))
                    pv = q
                return pv[-1]
            same = [i for i in near if len(n) > 7 and lev(names[i], n) <= 2 and geoms[i].distance(pt) < 0.02]
        if not same:
            miss.append(p['id']); continue
        i = min(same, key=lambda i: (geoms[i].distance(pt), -geoms[i].area))
        if geoms[i].distance(pt) > 0.25:
            miss.append(p['id']); continue
        used.setdefault(i, []).append(p['id'])
        g = geoms[i]
        polys = list(g.geoms) if g.geom_type == 'MultiPolygon' else [g]
        rings = []
        for poly in polys:
            from shapely.geometry import Polygon
            q = Polygon([project(x, y) for x, y in poly.exterior.coords]).buffer(0)
            # open the shape a little: removes the hair-thin spikes the source leaves along rivers and borders
            q = q.buffer(-0.02, join_style=2).buffer(0.02, join_style=2).simplify(TOL, preserve_topology=True)
            for part in (list(q.geoms) if q.geom_type == 'MultiPolygon' else [q]):
                if not part.is_empty and part.geom_type == 'Polygon': rings.append(part)
        if not rings:
            miss.append(p['id']); continue
        big = max(r.area for r in rings)
        # drop specks, and thin slivers of water between a shore and a border (area tiny for their length)
        rings = sorted([r for r in rings if r.area >= max(MIN_PART, big * 0.01) and (r.area == big or 4 * math.pi * r.area / r.length ** 2 > 0.04)], key=lambda r: -r.area)[:12]
        d = []; x0 = y0 = 1e9; x1 = y1 = -1e9
        for r in rings:
            pts = [(round(x * SCALE), round(y * SCALE)) for x, y in r.exterior.coords][:-1]
            seq = [pts[0]] + [b for a, b in zip(pts, pts[1:]) if b != a]
            if len(seq) < 3: continue
            s = f'M{seq[0][0]},{seq[0][1]}l' + ' '.join(f'{b[0]-a[0]},{b[1]-a[1]}' for a, b in zip(seq, seq[1:])) + 'z'
            d.append(s)
            for x, y in seq:
                x0 = min(x0, x); x1 = max(x1, x); y0 = min(y0, y); y1 = max(y1, y)
        if d:
            out[p['id']] = {'d': ''.join(d), 'bb': [x0 / SCALE, y0 / SCALE, x1 / SCALE, y1 / SCALE]}
    doc = {'source': 'Statistics Canada, census subdivision boundaries 2016 (Statistics Canada Open Licence), via geoBoundaries',
           'scale': SCALE, 'places': out}
    json.dump(doc, open('data/boundaries.json', 'w'), ensure_ascii=False, separators=(',', ':'))
    shared = {k: v for k, v in used.items() if len(v) > 1}
    print(len(out), 'outlines;', len(miss), 'places without one;', len(shared), 'outlines shared by two places')
    print('no outline:', ', '.join(miss[:60]))
    print('shared:', list(shared.values())[:20])

if __name__ == '__main__':
    main(sys.argv[1])
