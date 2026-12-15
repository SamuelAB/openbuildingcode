#!/usr/bin/env python3
"""Build data/examples/cmhc-catalogue.json: the list of designs in the federal Housing Design Catalogue
(Canada Mortgage and Housing Corporation) with the address of each technical package on CMHC's own server.

The site stores no CMHC file. check.html fetches the package from CMHC in the visitor's browser, after the visitor
accepts CMHC's terms, and reads the IFC model out of the zip there. This script only records names and addresses,
and where the IFC sits in each zip so the browser can fetch that part alone.

Usage: python3 tools/build_cmhc_catalogue.py [--save-ifc DIR]   (DIR: keep local copies for testing; never commit them)
"""
import json, re, struct, sys, time, html, zlib, os, urllib.request, urllib.parse

BASE = 'https://www.housingcatalogue.cmhc-schl.gc.ca'
REGION = {'ab': 'Alberta', 'atl': 'Atlantic', 'bc': 'British Columbia', 'nor': 'The North', 'on': 'Ontario', 'qc': 'Quebec', 'skmb': 'Saskatchewan and Manitoba'}
# a default place to check each region's designs against (the visitor can change it)
PLACE = {'ab': 'AB', 'atl': 'NB', 'bc': 'BC', 'nor': 'YT', 'on': 'ON', 'qc': 'QC', 'skmb': 'SK'}
UA = {'User-Agent': 'openbuildingcode-catalogue-index'}


def get(url, rng=None):
    h = dict(UA)
    if rng: h['Range'] = 'bytes=%d-%d' % rng
    for i in range(4):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=h), timeout=120) as r:
                return r.read(), r.headers
        except Exception as e:
            if i == 3: raise
            time.sleep(2 ** i)


def zip_entries(url):
    """Central directory of a remote zip, read with two range requests."""
    _, hd = get(url, (0, 0))
    total = int(hd['Content-Range'].split('/')[1])
    tail, _ = get(url, (max(0, total - 65536), total - 1))
    i = tail.rfind(b'PK\x05\x06')
    n, size, off = struct.unpack('<HII', tail[i + 10:i + 20])
    cd = tail[len(tail) - (total - off):][:size] if total - off <= len(tail) else get(url, (off, off + size - 1))[0]
    out, p = [], 0
    for _ in range(n):
        method, = struct.unpack('<H', cd[p + 10:p + 12])
        csize, usize, nl, el, cl = struct.unpack('<IIHHH', cd[p + 20:p + 34])
        lho, = struct.unpack('<I', cd[p + 42:p + 46])
        name = cd[p + 46:p + 46 + nl].decode('utf8', 'replace')
        out.append({'name': name, 'method': method, 'csize': csize, 'usize': usize, 'offset': lho})
        p += 46 + nl + el + cl
    return total, out


def read_entry(url, e):
    head, _ = get(url, (e['offset'], e['offset'] + 29))
    nl, el = struct.unpack('<HH', head[26:30])
    start = e['offset'] + 30 + nl + el
    data, _ = get(url, (start, start + e['csize'] - 1))
    return zlib.decompress(data, -15) if e['method'] == 8 else data


def main():
    save = sys.argv[sys.argv.index('--save-ifc') + 1] if '--save-ifc' in sys.argv else None
    sm = get(BASE + '/sitemap.xml')[0].decode()
    pages = sorted(set(u for u in re.findall(r'<loc>([^<]*/designs/[^<]+)</loc>', sm) if '/fr/' not in u))
    items = []
    for u in pages:
        page = get(u)[0].decode('utf8', 'replace')
        region, slug = u.split('/designs/')[1].split('/')
        m = re.search(r'id="completePackage-downloadfile"[^>]*value="([^"]+)"', page)
        t = re.search(r'<h1[^>]*>(.*?)</h1>', page, re.S)
        title = html.unescape(re.sub(r'<[^>]+>', '', t.group(1))).strip() if t else slug
        it = {'id': f'cmhc-{region}-{slug}'.replace('---', '-'), 'region': region, 'region_name': REGION.get(region, region), 'title': title, 'page': u, 'place': PLACE.get(region)}
        if m:
            raw = html.unescape(m.group(1))
            pr = urllib.parse.urlsplit(raw)
            url = urllib.parse.urlunsplit((pr.scheme, pr.netloc, urllib.parse.quote(urllib.parse.unquote(pr.path)), '', ''))
            it['package'] = url
            try:
                total, ents = zip_entries(url)
                it['package_mb'] = round(total / 1e6, 1)
                ifcs = [e for e in ents if e['name'].lower().endswith('.ifc')]
                it['ifc'] = [{'name': e['name'].split('/')[-1], 'mb': round(e['usize'] / 1e6, 1)} for e in ifcs]
                if save:
                    for e in ifcs:
                        open(os.path.join(save, it['id'] + '__' + e['name'].split('/')[-1]), 'wb').write(read_entry(url, e))
            except Exception as ex:
                it['error'] = str(ex)
        items.append(it)
        print(it['id'], it.get('package_mb'), [x['name'] for x in it.get('ifc', [])], it.get('error', ''), flush=True)
        time.sleep(0.5)
    out = {
        'about': 'Designs in the federal Housing Design Catalogue and the address of each technical package on CMHC\'s server. No CMHC file is stored on this site: the checker fetches the package from CMHC in the visitor\'s browser after the visitor accepts CMHC\'s terms.',
        'source': BASE, 'terms': 'https://www.housingcatalogue.cmhc-schl.gc.ca/', 'owner': 'Canada Mortgage and Housing Corporation (CMHC)',
        'built': time.strftime('%Y-%m-%d'), 'built_by': 'tools/build_cmhc_catalogue.py', 'items': items}
    json.dump(out, open('data/examples/cmhc-catalogue.json', 'w'), indent=1, ensure_ascii=False)
    print(len(items), 'designs,', sum(1 for i in items if i.get('ifc')), 'with an IFC model')


main()
