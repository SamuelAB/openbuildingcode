import json, copy, sys
T = json.load(open('/home/user/samuelab/openbep/montreal/plan/montreal-bibliotheque.openbep.json'))
ELS = ['door','window','wall_interior','wall_exterior','slab','roof','stair','railing','plumbing_fixture','furniture_casework','fire_alarm_device','space','site_terrain','ceiling','light_fixture','water_heater','distribution_board']
OPTS = ['site.context','site.geo','program.rooms','program.sheets','authoring.native','authoring.coords','authoring.share','doc2d.all','doc2d.check','review.viewer','review.issues','code.plans','code.access','qto.main','qto.uniformat','coord.cycle','coord.rules','change.versions','change.linked','space.list','space.data','security.lifesafety']
def plan(slug, name, addr, units):
    d = copy.deepcopy(T)
    d['example'] = 'montreal-' + slug
    d['lang'] = 'en'
    d['project'].update(name=f'Fictional project: {name}, {addr}, Montréal (lot demolished and rebuilt)',
        owner='Fictional private owner-developer (test project for OpenBEP and Open Building Code)',
        juris='qc', asset='residential', renovation=False, current='final', deliv='dbb',
        stages={'plan': False, 'concept': True, 'prelim': True, 'final': True, 'constr': True, 'ops': False})
    d['opts'] = {k: (k in OPTS) for k in d['opts']}
    d['elUse'] = {k: (k in ELS) for k in d['elUse']}
    d['ms'] = {'start': '2027-01-11', 'concept': '2027-02-26', 'freeze': '2027-03-12', 'prelim50': '2027-03-26', 'prelim100': '2027-04-23',
               'final50': '2027-06-04', 'final90': '2027-07-16', 'final100': '2027-08-27', 'award': '2027-10-01', 'cstart': '2027-11-01', 'subst': '2028-08-31'}
    d['records'] = []
    d['lod'] = {}
    d.pop('_score', None)
    return d
for slug, name, addr, u in [('triplex', 'Plateau triplex (3 dwellings)', '4389 rue Marquette', 3), ('walkup', 'walk-up (8 dwellings)', '4365 rue Fabre', 8)]:
    json.dump(plan(slug, name, addr, u), open(f'plans/mtl_{slug}.openbep.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print('ok')
