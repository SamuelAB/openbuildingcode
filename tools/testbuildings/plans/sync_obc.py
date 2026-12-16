"""Bring the Open Building Code project files in line with the Revit specs.

make_obc.js wrote the zoning parameters under project.js's old names
(OB_MaxBuildingHeight, OB_SideSetback, ...). The models carry the register
names (OB_Zoning_HeightMax, OB_Zoning_SetbackSide, ...), and PR 14 adds the minimums.
This renames them, adds the missing ones from the spec, and copies the lot.
Run from this folder: python sync_obc.py
"""
import json, io

RENAME = {'OB_MaxBuildingHeight': 'OB_Zoning_HeightMax', 'OB_Zoning_StoreysMax': 'OB_Zoning_StoreysMax',
          'OB_SideSetback': 'OB_Zoning_SetbackSide', 'OB_RearSetback': 'OB_Zoning_SetbackRear',
          'OB_MaxLotCoverage': 'OB_Zoning_LotCoverageMax'}
LABELS = {'OB_Zoning_Uses': ('Uses the zone allows', 'text', None),
          'OB_Zoning_DwellingUnitsMin': ('Dwellings the uses allow, at least', 'integer', None),
          'OB_Zoning_DwellingUnitsMax': ('Dwellings the uses allow, at most', 'integer', None),
          'OB_Zoning_StoreysMin': ('Storeys the zone requires, at least', 'integer', None),
          'OB_Zoning_LotCoverageMin': ('Share of the lot a building must cover, at least', 'number', '%')}

for slug in ('triplex', 'walkup'):
    spec = json.load(io.open('../mtl_%s.json' % slug, encoding='utf-8'))
    path = 'mtl_%s.obc-project.json' % slug
    d = json.load(io.open(path, encoding='utf-8'))
    vals = spec['project']['values']
    for p in d['parameters']:
        p['name'] = RENAME.get(p['name'], p['name'])
    have = set(p['name'] for p in d['parameters'])
    for name, (label, typ, unit) in LABELS.items():
        if name in have or name not in vals:
            continue
        p = {'name': name, 'value': vals[name], 'type': typ, 'from': 'zoning', 'label': label}
        if unit:
            p['unit'] = unit
        d['parameters'].append(p)
    if spec.get('site'):
        s = spec['site']
        d['site']['lot_polygon_mm'] = s['lot_mm']
        d['site']['lot_polygon_note'] = ('Model coordinates, mm. Street side is y < 0. Front setback %d mm, rear yard %d mm.'
                                         % (s['front_setback_mm'], s['rear_yard_mm']))
    d['parameter_names'] = 'Register names (data/openbep-register.json and PR 14), the same the Revit model carries.'
    io.open(path, 'w', encoding='utf-8').write(json.dumps(d, ensure_ascii=False, indent=1))
    print(slug, sorted(p['name'] for p in d['parameters'] if p.get('from') == 'zoning'))
