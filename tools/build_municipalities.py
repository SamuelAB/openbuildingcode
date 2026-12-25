"""Build data/municipalities.json: every populated place in Canada (GeoNames, CC BY 4.0) with the
building-code rules that apply there. Inputs (download first, see README in tools/):
  cities1000.json  - lutangar/cities.json mirror of GeoNames cities1000 (name, lat, lng, country, admin1)
  cities5000.tsv   - busbud GeoNames extract with feature codes and population (places of 5,000+)
Run: python3 -I tools/build_municipalities.py <cities1000.json> <cities5000.tsv> data/municipalities.json
Places inside a larger town's radius (see radius()) that are not themselves listed as towns are treated as
neighbourhoods and dropped. Territorial communities missing from GeoNames are added from EXTRA
(approximate coordinates)."""
import json, csv, math, sys, unicodedata
csv.field_size_limit(10**8)
PROV = {'01':'AB','02':'BC','03':'MB','04':'NB','05':'NL','07':'NS','08':'ON','09':'PE','10':'QC','11':'SK','12':'YT','13':'NT','14':'NU'}
EXTRA = {  # communities GeoNames cities1000 lacks; approximate centre points
 'NU': [('Arctic Bay',73.04,-85.15),('Chesterfield Inlet',63.34,-90.70),('Grise Fiord',76.42,-82.89),('Sanirajak',68.78,-81.24),('Kimmirut',62.85,-69.87),('Kugaaruk',68.53,-89.82),('Qikiqtarjuaq',67.55,-64.03),('Resolute',74.70,-94.83),('Taloyoak',69.54,-93.53),('Whale Cove',62.17,-92.58)],
 'YT': [('Carmacks',62.09,-136.29),('Faro',62.23,-133.35),('Haines Junction',60.75,-137.51),('Mayo',63.59,-135.90),('Teslin',60.17,-132.72),('Old Crow',67.57,-139.83),('Carcross',60.17,-134.71),('Ross River',61.98,-132.45),('Beaver Creek',62.38,-140.88),('Pelly Crossing',62.82,-136.58),('Burwash Landing',61.35,-139.00),('Destruction Bay',61.25,-138.80)],
 'AB': [('Chestermere',51.05,-113.82)],
 # Quebec towns whose by-law was first filed under a namesake (points: Commission de toponymie du Québec)
 'QC': [("L'Ascension",46.5522,-74.83),('Saint-Augustin-de-Woburn',45.3847,-70.8636),('Saint-Damien-de-Buckland',46.6261,-70.6572),('Saint-Narcisse-de-Rimouski',48.286,-68.4386)],
 'NT': [('Aklavik',68.22,-135.01),('Tuktoyaktuk',69.45,-133.03),('Fort McPherson',67.44,-134.88),('Tsiigehtchic',67.44,-133.75),('Fort Good Hope',66.26,-128.63),('Colville Lake',67.04,-126.09),('Délı̨nę',65.19,-123.42),('Tulita',64.90,-125.58),('Ulukhaktok',70.74,-117.77),('Paulatuk',69.35,-124.07),('Sachs Harbour',71.99,-125.25),('Fort Providence',61.35,-117.66),('Fort Resolution',61.17,-113.67),('Fort Liard',60.24,-123.47),('Whatì',63.14,-117.27),('Wekweètì',64.19,-114.18),("Łutselk'e",62.40,-110.74),('Enterprise',60.60,-116.14),('Kakisa',60.94,-117.41),('Dettah',62.42,-114.31)],
}
DIR = {('Vancouver','BC'):'VAN',('Toronto','ON'):'TOR',('Montréal','QC'):'MTL',('Whitehorse','YT'):'WHI',("St. John's",'NL'):'STJ'}
OVERRIDE = {
 'VAN': ('own-code', 'Vancouver has its own building code, the Vancouver Building By-law, instead of the British Columbia Building Code.'),
 'TOR': ('adds-standard', 'Ontario code, plus the Toronto Green Standard for new development.'),
 'MTL': ('partial', 'Montreal adds its own construction by-law (11-018) for buildings the Quebec code leaves out.'),
 'WHI': ('bylaw', 'Whitehorse applies the code through its own Building and Plumbing By-law and issues its own permits.'),
 'STJ': ('bylaw', "St. John's is outside the provincial Building Standards Act and adopts the code by its own Building By-law."),
}
PROV_DEFAULT = {
 'NL': ('bylaw', 'Towns in Newfoundland and Labrador sit outside the provincial Building Standards Act and adopt building rules by their own by-laws or regulations. Ask the town office.'),
 'QC': ('partial', "Quebec's Construction Code leaves out many small buildings, such as most houses; the municipality regulates those by its own by-law."),
}
def dist(a, b):
    la1, lo1, la2, lo2 = map(math.radians, (a[0], a[1], b[0], b[1]))
    return 6371 * 2 * math.asin(math.sqrt(math.sin((la2-la1)/2)**2 + math.cos(la1)*math.cos(la2)*math.sin((lo2-lo1)/2)**2))
# Former municipalities and districts now part of a larger city (GeoNames lists them as towns).
MERGED = {'ON': {'Etobicoke','North York','Scarborough','East York','York','Willowdale','Concord','Bells Corners','Nepean','Kanata','Gloucester','Orléans','Stoney Creek','Ancaster','Dundas','Hespeler','Preston'},
          'NS': {'Dartmouth','Cole Harbour','Bedford','Sackville','Lower Sackville'},
          'BC': {'Ladner','West End','Tsawwassen','Steveston'},
          'QC': {'Sainte-Foy','Charlesbourg','Beauport','Saint-Hubert','Greenfield Park','Chomedey','Montréal-Nord','Lachine','LaSalle','Verdun','Anjou','Pierrefonds','Saint Romuald','Jonquière','Chicoutimi','Hull','Aylmer','Cap-Rouge','Vimont','Duvernay','Fabreville','Sainte-Rose','Auteuil','Lac-Connelly','Laurentides','Carleton','Cookshire','Leblanc','Linière','Métabetchouan','Betsiamites','Buckingham','Cabano','Caniapiscau','Cap-aux-Meules','Chisasibi','Gentilly','Godefroy','Hauterive','Hébertville-Station','Inukjuak','Kuujjuaq','La Baie','Le Bic','Luceville','Maliotenam','Manawan','Mistissini','Notre-Dame-du-Lac','Pointe-du-Lac','Pont Rouge','Puvirnituq','Rock Forest','Saint-Majorique-de-Grantham','Salluit','Templeton-Est','Wakefield','Waskaganish','Waswanipi','Weymontachie'},
          'NL': {'Goulds','Manuels','Topsail','Southlands','Karwood Estates','Donovans','Newton','Evergreen Village','Clovelly Trails','Seal Cove','Chamberlains','Clarenville-Shoal Harbour'}}
def name_dropped(name, prov): return name in MERGED.get(prov, ())
def radius(t):  # km around a town of 5,000+ inside which unlisted places are taken as its neighbourhoods
    pop = int(t['population'] or 0)
    return max(4, (0.8 if pop > 300000 else 0.55) * math.sqrt(pop / 1000))
def slug(s):
    s = unicodedata.normalize('NFKD', s).encode('ascii', 'ignore').decode().lower()
    import re; return re.sub(r'-+', '-', ''.join(c if c.isalnum() else '-' for c in s)).strip('-')
c1000 = [c for c in json.load(open(sys.argv[1], encoding='utf-8')) if c['country'] == 'CA' and c['admin1'] in PROV]
big = {}
for r in csv.DictReader(open(sys.argv[2], encoding='utf-8'), delimiter='\t', quoting=csv.QUOTE_NONE):
    if r['country'] == 'CA' and r['admin1'] in PROV:
        big[(r['name'], PROV[r['admin1']])] = r
towns = [r for r in big.values() if r['feat_code'] != 'PPLX']
places = {}
for c in c1000:
    prov = PROV[c['admin1']]; key = (c['name'], prov); lat, lon = float(c['lat']), float(c['lng'])
    b = big.get(key)
    if name_dropped(c['name'], prov) or (b and b['feat_code'] == 'PPLX'): continue
    if c['name'].startswith('Ct 0'): continue
    if not b and any(prov == PROV[t['admin1']] and dist((lat, lon), (float(t['lat']), float(t['long']))) < radius(t) for t in towns): continue
    places[key] = {'name': c['name'], 'prov': prov, 'lat': round(lat, 4), 'lon': round(lon, 4), 'pop': int(b['population']) if b and b['population'] else None}
for prov, rows in EXTRA.items():
    for name, lat, lon in rows:
        if not any(k[1] == prov and slug(k[0]) == slug(name) for k in places):
            places[(name, prov)] = {'name': name, 'prov': prov, 'lat': lat, 'lon': lon, 'pop': None, 'approx': True}
# A place whose by-law on record belongs to a namesake elsewhere in the province: the point moves to the town that wrote it
# (the regional county named in the by-law text, or the town's own website, says which one). Points from the Commission de
# toponymie du Québec. After a move the outline in data/boundaries.json must be rebuilt; until then the place shows as a dot.
MOVE = {
    ('Saint-Elzéar', 'QC'): (48.15, -65.4),        # MRC de Bonaventure, not La Nouvelle-Beauce
    ('Sainte-Monique', 'QC'): (46.1589, -72.5369), # MRC de Nicolet-Yamaska, not Lac-Saint-Jean-Est
    ('Saint-Prosper', 'QC'): (46.6167, -72.2833),  # Saint-Prosper-de-Champlain (Les Chenaux), not Les Etchemins
    ('Saint-Henri', 'QC'): (46.7, -71.0667),       # the municipality in Bellechasse, not the Montréal neighbourhood
    ('Saint-Boniface', 'QC'): (46.5, -72.8167),    # the municipality in Maskinongé (Mauricie)
    ('Lac-Simon', 'QC'): (45.88, -75.0917),        # the municipality in Papineau
    ('Ange-Gardien', 'QC'): (45.6475, -75.3847),   # L'Ange-Gardien in Les Collines-de-l'Outaouais (its by-law covers Lac Donaldson), not Montérégie
}
for k, (lat, lon) in MOVE.items():
    if k in places: places[k].update(lat=lat, lon=lon)
out = []
for (name, prov), p in places.items():
    d = DIR.get((name, prov))
    rules, note = OVERRIDE.get(d) or PROV_DEFAULT.get(prov) or ('provincial', None)
    rec = {'id': f"{prov}-{slug(name)}", **p, 'rules': rules}
    if note: rec['note'] = note
    if d: rec['dir'] = d
    out.append(rec)
out.sort(key=lambda r: (r['prov'], -(r['pop'] or 0), r['name']))
seen = set()
for r in out:
    while r['id'] in seen: r['id'] += '-2'
    seen.add(r['id'])
doc = {'as_of': '2026-12-14',
       'source': 'Place names and locations: GeoNames (geonames.org, CC BY 4.0), places of about 1,000+ people, plus territorial communities added by hand (approx: true). Populations are GeoNames figures for places of 5,000+ and may be dated. Rules: this project.',
       'rules': {'provincial': 'The provincial or territorial code applies as is', 'own-code': 'The city has its own building code', 'bylaw': 'The municipality adopts the code through its own by-law', 'adds-standard': 'The city adds a standard above the code', 'partial': 'The municipality regulates buildings the provincial code leaves out'},
       'places': out}
json.dump(doc, open(sys.argv[3], 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
from collections import Counter
print(len(out), Counter(r['prov'] for r in out), Counter(r['rules'] for r in out), [r['id'] for r in out if 'dir' in r])
