# Writes fourplex.json: a two-storey, four-unit building (two suites per floor off a shared corridor,
# one exit stair hall). Run: python fourplex_gen.py
import json
SUITE = 'openbep'   # OB_Room_Suite, locked in OpenBEP (Builder v0.85)
L = [('Level 1', '1', 0, 2800), ('Level 2', '2', 2800, 2700)]
RATED = 'Interior - 138mm Partition (1-hr)'
walls, rooms, doors = [], [], []
for lv, k, _, h in L:
    W = lambda i, a, b, t='Generic - 200mm', v=None: walls.append(dict(id=k + '-' + i, level=lv, **{'from': a}, to=b, height_mm=h, type=t, values=v or {}))
    W('south', [0, 0], [16000, 0]); W('east', [16000, 0], [16000, 10000])
    W('north', [16000, 10000], [0, 10000]); W('west', [0, 10000], [0, 0])
    sep = lambda r: {'OB_Assembly_FireCompartmentBoundary': 1, 'OB_Damper_FireResistanceRating': r}
    # seeded: Level 2 south corridor wall rated 45 min where suites need 1 h (9.10.9.13)
    W('corr-s', [0, 4200], [13000, 4200], RATED, sep('30 min' if k == '2' else '1 h'))
    W('corr-n', [0, 5800], [13000, 5800], RATED, sep('1 h'))
    W('stair', [13000, 0], [13000, 10000], RATED, sep('1 h'))
    W('part-s', [6500, 0], [6500, 4200], 'Generic - 150mm'); W('part-n', [6500, 5800], [6500, 10000], 'Generic - 150mm')
    for side, y, ys in (('S', 2100, 'corr-s'), ('N', 7900, 'corr-n')):
        u = 'U%s0%d' % (k, 1 if side == 'S' else 2)
        R = lambda n, x, use, sl, extra=None: rooms.append(dict(name=n, level=lv, x_mm=x, y_mm=y, values=dict(OB_Code_MajorOccupancy='C', OB_Room_Use=use, OB_Room_Sleeping=sl, OB_Room_Suite=u, **(extra or {}))))
        R(u + ' Bedroom', 3250, 'Bedroom', 1); R(u + ' Living', 9750, 'Living room', 0)
        # seeded: U202 entrance door 760 mm clear, under 800 mm (9.9.9 / 9.5.5)
        doors.append(dict(name=u + ' entry', wall=k + '-' + ys, x_mm=9750, type='0864 x 2032mm' if u != 'U202' else '0762 x 2032mm',
                          values={'OB_Door_WidthClear': 760 if u == 'U202' else 820}))
    # seeded: Level 2 corridor 1000 mm clear in the OB param, under 1100 mm (9.9.3)
    rooms.append(dict(name='Corridor ' + k, level=lv, x_mm=6500, y_mm=5000, values=dict(OB_Code_MajorOccupancy='C', OB_Room_Use='Public corridor', OB_Room_Sleeping=0, OB_Room_WidthClear=1000 if k == '2' else 1600)))
    rooms.append(dict(name='Exit stair ' + k, level=lv, x_mm=14500, y_mm=5000, values=dict(OB_Code_MajorOccupancy='C', OB_Room_Use='Exit stair', OB_Room_Sleeping=0)))
    doors.append(dict(name='Stair door ' + k, wall=k + '-stair', y_mm=5000, type='0915 x 2032mm', values={'OB_Door_WidthClear': 860}))
doors.append(dict(name='Exit door', wall='1-east', y_mm=7000, type='0915 x 2134mm', values={'OB_Door_WidthClear': 860}))
P = lambda n, on, t, g='openbep': dict(name=n, on=on, type=t, binding='instance', guid=g)
spec = dict(
    name='fourplex',
    about='Two-storey four-unit building: two suites per floor off a shared public corridor, one exit stair hall. '
          'Corridor and stair walls are 1 h fire separations flagged with OB_Assembly_FireCompartmentBoundary. '
          'Seeded code problems: Level 2 south corridor wall rated 45 min (needs 1 h), Level 2 corridor 1000 mm clear '
          '(needs 1100 mm), U202 entry door 760 mm clear (needs 800 mm). OB_Room_Suite, OB_Room_WidthClear and '
          'OB_Door_WidthClear are in the OpenBEP library since Builder v0.85.',
    template='C:/ProgramData/Autodesk/RVT 2020/Templates/Generic/Default_M_ENU.rte',
    save_as='C:/Users/Sam-Beast/Architecture/testbuildings/fourplex.rvt',
    levels=[dict(name=n, elev_mm=e) for n, _, e, _ in L],
    walls=walls,
    parameters=[P('OB_Code_MajorOccupancy', 'Rooms', 'Text'), P('OB_Room_Use', 'Rooms', 'Text'), P('OB_Room_Sleeping', 'Rooms', 'YesNo'),
                P('OB_Room_Suite', 'Rooms', 'Text', SUITE), P('OB_Room_WidthClear', 'Rooms', 'Length'), P('OB_Door_WidthClear', 'Doors', 'Length'),
                P('OB_Assembly_FireCompartmentBoundary', 'Walls', 'YesNo'), P('OB_Damper_FireResistanceRating', 'Walls', 'Text'),
                P('OB_Building_DwellingUnits', 'ProjectInformation', 'Integer'), P('OB_Building_StoreysAboveGrade', 'ProjectInformation', 'Integer'),
                P('OB_Building_Area', 'ProjectInformation', 'Area'), P('OB_Code_Sprinklered', 'ProjectInformation', 'YesNo'),
                P('OB_Site_Region', 'ProjectInformation', 'Text'), P('OB_Code_Applicable', 'ProjectInformation', 'Text')],
    rooms=rooms, windows=[], doors=doors, alarms=[],
    stairs=[dict(name='ST-1', base_level='Level 1', top_level='Level 2', start=[14000, 800], direction='y', width_mm=1100, risers=15, tread_mm=260, values={})],
    project=dict(name='Test fourplex', number='TB-04', values=dict(OB_Building_DwellingUnits=4, OB_Building_StoreysAboveGrade=2, OB_Building_Area=160,
                 OB_Code_Sprinklered=0, OB_Site_Region='CA-QC', OB_Code_Applicable='NBC 2020')),
    expected=dict(quality=[], code=[
        dict(check='public corridor width', rule='corridor-width', where_has='Corridor 2', result='fail', why='Seeded: the level 2 corridor OB_Room_WidthClear is 1000 mm, under 1100 mm'),
        dict(check='public corridor width', rule='corridor-width', where_has='Corridor 1', result='pass', why='Level 1 corridor is 1600 mm'),
        dict(check='suite entry door width', rule='door-width', where_has='U202 Living', result='fail', why='Seeded: U202 entry door is 762 mm wide, clear width 760 mm, under 800 mm', routes=['ifc']),
        dict(check='suite entry door width', rule='door-width', where_has='U201 Living', result='pass', why='864 mm door, 820 mm clear', routes=['ifc']),
        dict(check='suite fire separation', rule='separate-residential-suites', where_has='(Level 2)', result='fail', why='Seeded: the level 2 corridor wall is marked 30 min, under the 45 min needed between suites', routes=['ifc']),
        dict(check='suite fire separation', rule='separate-residential-suites', where_has='(Level 1)', result='pass', why='Level 1 suite walls are 1 h', routes=['ifc'])], cannot_see=[], routes={'native': "Revit's own VIM export (fourplex.vim).", 'ifc': 'IFC export with space boundaries, ifc2vim, then vim_room_links.js (fourplex-ifc-rooms.vim).'}))
json.dump(spec, open('fourplex.json', 'w'), indent=1)
print(len(walls), 'walls', len(rooms), 'rooms', len(doors), 'doors')
