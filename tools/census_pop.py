#!/usr/bin/env python3
"""Fill the population of each place in data/municipalities.json from the 2021 census.
Source: Statistics Canada, 2021 Census of Population, population of every census subdivision
(municipality), table 98-10-0002, saved as data/census/csd-population-2021.csv.
A place gets a census figure only when its name matches exactly one census subdivision of its
province (or, where a town and a rural municipality share the name, the one within 25% of the old GeoNames figure) (accents, case, hyphens and "St." spelling ignored). Places that are not municipalities
(neighbourhoods, unincorporated communities) keep no population rather than a guess.
Run: python3 tools/census_pop.py"""
import csv, json, os, re, unicodedata, collections
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PROV = {'Newfoundland and Labrador': 'NL', 'Prince Edward Island': 'PE', 'Nova Scotia': 'NS', 'New Brunswick': 'NB',
        'Quebec': 'QC', 'Ontario': 'ON', 'Manitoba': 'MB', 'Saskatchewan': 'SK', 'Alberta': 'AB',
        'British Columbia': 'BC', 'Yukon': 'YT', 'Northwest Territories': 'NT', 'Nunavut': 'NU'}
def norm(s):
    s = unicodedata.normalize('NFKD', s).encode('ascii', 'ignore').decode().lower()
    s = re.sub(r'\bste?\.?\s', lambda m: 'sainte ' if m.group(0).startswith('ste') else 'saint ', s + ' ').strip()
    s = re.sub(r'\(.*?\)', '', s)
    return re.sub(r'[^a-z0-9]+', ' ', s).strip()
csd = collections.defaultdict(list)
for r in csv.DictReader(open(os.path.join(root, 'data/census/csd-population-2021.csv'), encoding='utf-8')):
    if r['population_2021']: csd[(PROV[r['province']], norm(r['census_subdivision']))].append(int(r['population_2021']))
path = os.path.join(root, 'data/municipalities.json')
d = json.load(open(path, encoding='utf-8'))
n = dup = miss = 0
for p in d['places']:
    c = csd.get((p['prov'], norm(p['name'])), [])
    if len(c) > 1 and p.get('pop') and p.get('pop_source') != 'census2021':
        # a town and a rural municipality or parish share the name: keep the one near the old GeoNames figure
        best = min(c, key=lambda v: abs(v - p['pop']))
        c = [best] if abs(best - p['pop']) <= 0.25 * p['pop'] else c
    if len(c) == 1:
        p['pop'] = c[0]; p['pop_source'] = 'census2021'; n += 1
    else:
        if len(c) > 1: dup += 1
        else: miss += 1
        if p.get('pop_source') == 'census2021': p.pop('pop_source')
d['population_source'] = ('Populations: Statistics Canada, 2021 Census of Population (census subdivisions), where a place name matches one '
                          'municipality of its province; otherwise GeoNames for places of 5,000+, or none.')
json.dump(d, open(path, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print(f'{n} places got a 2021 census population; {dup} names match more than one municipality; {miss} match none.')
print('Still without population:', sum(1 for p in d['places'] if p.get('pop') is None), 'of', len(d['places']))
