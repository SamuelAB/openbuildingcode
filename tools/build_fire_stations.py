"""Builds data/fire/stations-ca.json: every Overture Maps place in Canada tagged fire_station (fallback for /api/fire).
Reads only the row groups whose bounding box touches Canada, over HTTPS byte ranges. pip install pyarrow fsspec aiohttp.
Step 1 writes /tmp/ovs/fire_ov.json; step 2 (end of file) filters and writes the data file."""
import sys, json, re, fsspec, pyarrow.parquet as pq, pyarrow.compute as pc, concurrent.futures as cf
BASE='https://overturemaps-us-west-2.s3.amazonaws.com/'
import urllib.request
keys=[]; tok=None
while True:
    u=BASE+'?list-type=2&prefix=release/2026-11-18.0/theme=places/type=place/'+('&continuation-token='+urllib.parse.quote(tok) if tok else '')
    x=urllib.request.urlopen(u).read().decode()
    keys+=re.findall(r'<Key>([^<]+\.parquet)</Key>',x)
    m=re.search(r'<NextContinuationToken>([^<]+)',x)
    if not m: break
    tok=m.group(1)
print(len(keys),'files',flush=True)
fs=fsspec.filesystem('https', block_size=4*2**20)
W,E,S,N=-141.1,-52.5,41.6,83.2
def stat(rg, name):
    for i in range(rg.num_columns):
        c=rg.column(i)
        if c.path_in_schema==name and c.statistics and c.statistics.has_min_max: return c.statistics.min, c.statistics.max
def one(k):
    out=[]
    with fs.open(BASE+k,'rb') as f:
        pf=pq.ParquetFile(f)
        md=pf.metadata
        rgs=[]
        for i in range(md.num_row_groups):
            rg=md.row_group(i)
            a=stat(rg,'bbox.xmin'); b=stat(rg,'bbox.ymin'); c=stat(rg,'bbox.xmax'); d=stat(rg,'bbox.ymax')
            if a and b and c and d and (c[1]<W or a[0]>E or d[1]<S or b[0]>N): continue
            rgs.append(i)
        for i in rgs:
            t=pf.read_row_group(i, columns=['id','names','basic_category','taxonomy','bbox','addresses','confidence','operating_status'])
            for r in t.to_pylist():
                bb=r['bbox']; tx=r['taxonomy'] or {}
                if not (W<=bb['xmin']<=E and S<=bb['ymin']<=N): continue
                cats=[r['basic_category'],tx.get('primary')]+list(tx.get('hierarchy') or [])+list(tx.get('alternates') or [])
                if not any(x and 'fire' in x for x in cats): continue
                ad=(r['addresses'] or [{}])[0] or {}
                out.append({'id':r['id'],'name':(r['names'] or {}).get('primary'),'cat':cats,'lon':(bb['xmin']+bb['xmax'])/2,'lat':(bb['ymin']+bb['ymax'])/2,'conf':r['confidence'],'country':ad.get('country'),'region':ad.get('region'),'locality':ad.get('locality'),'status':r.get('operating_status')})
    return k,len(rgs),out
res=[]
with cf.ThreadPoolExecutor(6) as ex:
    for k,n,o in ex.map(one,keys):
        res+=o; print(k[-40:],n,len(o),flush=True)
json.dump(res,open('/tmp/ovs/fire_ov.json','w'))
print('done',len(res))

# step 2: Canada, confidence 0.4+, open, duplicates within ~150 m removed
import os
os.makedirs('data/fire', exist_ok=True)
f = [x for x in res if x['country'] == 'CA' and x['cat'][0] == 'fire_station' and (x['conf'] or 0) >= 0.4 and x['status'] in (None, 'open')]
f.sort(key=lambda x: -(x['conf'] or 0))
keep = []
for x in f:
    if any(abs(x['lat'] - k['lat']) < 0.0015 and abs(x['lon'] - k['lon']) < 0.002 for k in keep): continue
    keep.append(x)
rows = sorted([[round(x['lat'], 5), round(x['lon'], 5), x['name'] or 'Fire station', 1 if re.search(r'olunt|bénévole', x['name'] or '', re.I) else 0] for x in keep])
src = {'title': 'Overture Maps Foundation places, release 2026-11-18.0', 'url': 'https://docs.overturemaps.org/attribution/', 'licence': 'Community Data License Agreement Permissive 2.0', 'read_on': '2026-12-15',
       'note': 'Places with category fire_station in Canada, confidence 0.4 or more, duplicates within about 150 m removed. Used when the live OpenStreetMap servers do not answer.'}
json.dump({'source': src, 'fields': ['lat', 'lon', 'name', 'volunteer_in_name'], 'stations': rows}, open('data/fire/stations-ca.json', 'w'), separators=(',', ':'), ensure_ascii=False)
print(len(rows), 'stations')
