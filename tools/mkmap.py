"""Build data/map-canada.json from Natural Earth 1:50m admin-1 (public domain).
Projects with a Lambert conformal conic (the usual one for maps of Canada), simplifies, and writes one SVG path per province."""
import json, math, sys
src, out = sys.argv[1], sys.argv[2]
P1, P2, P0, L0 = map(math.radians, (49, 77, 63.39, -91.87))
n = math.log(math.cos(P1) / math.cos(P2)) / math.log(math.tan(math.pi/4 + P2/2) / math.tan(math.pi/4 + P1/2))
F = math.cos(P1) * math.tan(math.pi/4 + P1/2) ** n / n
r0 = F / math.tan(math.pi/4 + P0/2) ** n
def proj(lon, lat):
    r = F / math.tan(math.pi/4 + math.radians(lat)/2) ** n
    t = n * (math.radians(lon) - L0)
    return r * math.sin(t), -(r0 - r * math.cos(t))
def area(ring): return abs(sum(a[0]*b[1]-b[0]*a[1] for a, b in zip(ring, ring[1:] + ring[:1]))) / 2
def dp(pts, eps):
    if len(pts) < 3: return pts
    keep = [False]*len(pts); keep[0] = keep[-1] = True; st = [(0, len(pts)-1)]
    while st:
        a, b = st.pop(); (x1, y1), (x2, y2) = pts[a], pts[b]; dx, dy = x2-x1, y2-y1; L = math.hypot(dx, dy)
        m, mi = 0, None
        for i in range(a+1, b):
            d = abs(dy*(pts[i][0]-x1) - dx*(pts[i][1]-y1)) / L if L > 1e-9 else math.hypot(pts[i][0]-x1, pts[i][1]-y1)
            if d > m: m, mi = d, i
        if mi is not None and m > eps: keep[mi] = True; st += [(a, mi), (mi, b)]
    return [p for p, k in zip(pts, keep) if k]
feats = [f for f in json.load(open(src))['features'] if f['properties'].get('iso_a2') == 'CA']
raw = {}
for f in feats:
    g = f['geometry']; polys = g['coordinates'] if g['type'] == 'MultiPolygon' else [g['coordinates']]
    raw[f['properties']['iso_3166_2'][3:]] = [[proj(*pt[:2]) for pt in poly[0]] for poly in polys]
xs = [p[0] for rs in raw.values() for r in rs for p in r]; ys = [p[1] for rs in raw.values() for r in rs for p in r]
W = 1000; k = (W - 20) / (max(xs) - min(xs)); H = round((max(ys) - min(ys)) * k + 20)
tx, ty = 10 - min(xs) * k, 10 - min(ys) * k
NAMES = {'BC':'British Columbia','AB':'Alberta','SK':'Saskatchewan','MB':'Manitoba','ON':'Ontario','QC':'Quebec','NB':'New Brunswick','NS':'Nova Scotia','PE':'Prince Edward Island','NL':'Newfoundland and Labrador','YT':'Yukon','NT':'Northwest Territories','NU':'Nunavut'}
regions = []
for code in NAMES:
    rings = [[(x*k+tx, y*k+ty) for x, y in r] for r in raw[code]]
    rings.sort(key=area, reverse=True)
    minA = 3 if code not in ('PE',) else 0
    d = ''; bb = [1e9, 1e9, -1e9, -1e9]
    for i, r in enumerate(rings):
        if i and area(r) < minA: continue
        s = dp(r, 0.55)
        if len(s) < 4: continue
        for x, y in s: bb = [min(bb[0], x), min(bb[1], y), max(bb[2], x), max(bb[3], y)]
        d += 'M' + 'L'.join(f'{x:.1f} {y:.1f}'.replace('.0 ', ' ').removesuffix('.0') for x, y in s[:-1]) + 'Z'
    big = rings[0]; A = cx = cy = 0
    for a, b in zip(big, big[1:] + big[:1]):
        c = a[0]*b[1]-b[0]*a[1]; A += c; cx += (a[0]+b[0])*c; cy += (a[1]+b[1])*c
    regions.append({'code': code, 'name': NAMES[code], 'bbox': [round(v, 1) for v in bb], 'label': [round(cx/(3*A), 1), round(cy/(3*A), 1)], 'd': d})
json.dump({'source': 'Natural Earth 1:50m admin-1 states and provinces (public domain), simplified. Built by tools/mkmap.py.',
           'width': W, 'height': H,
           'projection': {'type': 'lambert-conformal-conic', 'parallels': [49, 77], 'origin': [-91.87, 63.39], 'n': n, 'F': F, 'r0': r0, 'k': k, 'tx': tx, 'ty': ty},
           'regions': regions}, open(out, 'w'), separators=(',', ':'))
print(W, H, sum(len(r['d']) for r in regions))
