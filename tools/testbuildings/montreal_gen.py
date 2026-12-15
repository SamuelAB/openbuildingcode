# Writes two Montreal test buildings, each a real Montreal housing type with a later renovation, as specs for
# build.py / run.py:
#   mtl_triplex.json  a Plateau-Mont-Royal triplex (about 1910): one flat per storey, exterior front stair
#   mtl_walkup.json   a 1960s walk-up (Cote-des-Neiges / Villeray): eight 4 1/2 flats around a central stair hall
# Run: python montreal_gen.py
#
# Where the layouts come from (both are typical plans, not one surveyed address):
# - Triplex: row plex 25 ft (7.62 m) wide, the width limit of the 1865 by-law for attached buildings; one flat per
#   storey, L-shaped plan with the living room on the street, rooms in a line along a side hall, kitchen at the
#   back. A. Kennedy, "Montreal's Duplexes and Triplexes", The Fifth Column 10(4), fig. 4, after J.-C. Marsan,
#   Montreal in Evolution (1974), p. 277. Upper flats reached by the outdoor stair to a second-storey landing.
# - Walk-up: the post-war three-storey brick walk-up over a half-basement, two flats per floor on each side of
#   one stair hall that doubles as the exit, steel balcony stairs at the back.
# The renovation in each is the "modify" step: the triplex closed the arch of its double parlour to make a third
# bedroom with no window (a common Montreal conversion), and the walk-up built a storage closet into its
# third-floor landing. The checks then have to catch what those changes broke.
import json

SA_FAMILY = 'C:/Users/Sam-Beast/Architecture/testbuildings/families/Smoke Alarm.rfa'
TEMPLATE = 'C:/ProgramData/Autodesk/RVT 2020/Templates/Generic/Default_M_ENU.rte'
SUITE = 'ad3db6b8-aac6-5eee-a741-92f1ff39ee13'   # OB_SuiteId, proposed in the open OpenBEP branch
CW = 'aa99be3b-df2e-557e-b0ad-21d1a942c34b'      # OB_ClearWidth, same
RATED = 'Interior - 138mm Partition (1-hr)'
P = lambda n, on, t, g='openbep', b='instance', **k: dict(name=n, on=on, type=t, binding=b, guid=g, **k)
# Zoning limits on Project Information, as Start a project writes them (data/zoning/zones/QC-montreal.json, Plateau
# zone sheets). Lengths in mm, as for every Length parameter here.
ZONING_P = [P('OB_ZoneCode', 'ProjectInformation', 'Text'), P('OB_ZoneUses', 'ProjectInformation', 'Text'),
            P('OB_DwellingUnitsMin', 'ProjectInformation', 'Integer'), P('OB_DwellingUnitsMax', 'ProjectInformation', 'Integer'),
            P('OB_StoreysMin', 'ProjectInformation', 'Integer'), P('OB_StoreysMax', 'ProjectInformation', 'Integer'),
            P('OB_HeightMax', 'ProjectInformation', 'Length'), P('OB_BuildingHeight', 'ProjectInformation', 'Length'),
            P('OB_LotCoverageMin', 'ProjectInformation', 'Number'), P('OB_LotCoverageMax', 'ProjectInformation', 'Number'),
            P('OB_SetbackSide', 'ProjectInformation', 'Length'), P('OB_SetbackRear', 'ProjectInformation', 'Length')]
def zoning(zone, smin, height_mm):
    return dict(OB_ZoneCode=zone, OB_ZoneUses='H.2-4', OB_DwellingUnitsMin=2, OB_DwellingUnitsMax=8, OB_StoreysMin=smin, OB_StoreysMax=3,
                OB_HeightMax=12500, OB_BuildingHeight=height_mm, OB_LotCoverageMin=30, OB_LotCoverageMax=70, OB_SetbackSide=1500, OB_SetbackRear=3000)
OK_WIN = {'OB_ClearOpeningArea': 0.45, 'OB_ClearOpeningMinDimension': 450}
SMALL_WIN = {'OB_ClearOpeningArea': 0.30, 'OB_ClearOpeningMinDimension': 300}


def room(rooms, name, lv, x, y, use, sleep, occ='C', **extra):
    v = dict(OB_MajorOccupancy=occ, OB_RoomUse=use, OB_SleepingRoom=sleep)
    v.update(extra)
    rooms.append(dict(name=name, level=lv, x_mm=x, y_mm=y, values={k: x for k, x in v.items() if x is not None}))


# ------------------------------------------------------------------ triplex
def triplex():
    L = [('Level 1', '1', 0, 3000), ('Level 2', '2', 3050, 3000), ('Level 3', '3', 6100, 2900)]
    walls, rooms, windows, doors, alarms = [], [], [], [], []
    for lv, k, _, h in L:
        def W(i, a, b, t='Generic - 200mm', v=None):
            walls.append(dict(id=k + '-' + i, level=lv, **{'from': a}, to=b, height_mm=h, type=t, values=v or {}))
        party = {'OB_FireCompartmentBoundary': 1, 'OB_FireResistanceRating': '1 h'}
        # Seeded value mistake: a French rating on the level 2 west party wall, not OpenBEP's "1 h" pattern
        W('south', [0, 0], [7620, 0])
        W('east', [7620, 0], [7620, 10200], RATED, party)
        W('jog', [7620, 10200], [4600, 10200])
        W('wing-e', [4600, 10200], [4600, 15000])
        W('north', [4600, 15000], [0, 15000])
        W('west', [0, 15000], [0, 0], RATED, dict(party, OB_FireResistanceRating='1 heure' if k == '2' else '1 h'))
        W('salon', [0, 4200], [7620, 4200], 'Generic - 150mm')
        W('hall', [6600, 4200], [6600, 10200], 'Generic - 150mm')
        W('arch', [0, 7200], [6600, 7200], 'Generic - 150mm')
        W('kitchen-n', [0, 10200], [4600, 10200], 'Generic - 150mm')
        W('wing-mid', [0, 12600], [4600, 12600], 'Generic - 150mm')
        f = 'F' + k
        room(rooms, f + ' Living', lv, 3300, 2100, 'Living', 0)
        # The renovation: the back half of the double parlour, closed off as a bedroom. No outside wall, no window.
        room(rooms, f + ' Double bedroom', lv, 3300, 5700, 'Bedroom', 1)
        room(rooms, f + ' Kitchen', lv, 3300, 8700, 'Kitchen', 0, occ='Résidentiel' if k == '1' else 'C')
        room(rooms, f + ' Hall', lv, 7100, 7200, 'Hallway', 0, OB_ClearWidth=840 if k == '2' else 960)
        room(rooms, f + ' Bedroom 2', lv, 2300, 11400, 'Chambre' if k == '3' else 'Bedroom', 1)
        room(rooms, f + ' Bedroom 1', lv, 2300, 13800, 'Bedroom', 1)
        windows += [
            dict(in_room=f + ' Living', wall=k + '-south', x_mm=2500, sill_mm=600, type='0915 x 1830', values={}),
            dict(in_room=f + ' Kitchen', wall=k + '-jog', x_mm=5600, sill_mm=900, type='0915 x 1220', values={}),
            # Seeded: the level 3 Bedroom 2 window is a narrow 406 mm unit, 0.30 m2 and 300 mm clear
            dict(in_room=f + ' Bedroom 2', wall=k + '-wing-e', y_mm=11400, sill_mm=900, type='0406 x 1830' if k == '3' else '0915 x 1220',
                 values=SMALL_WIN if k == '3' else OK_WIN),
            dict(in_room=f + ' Bedroom 1', wall=k + '-north', x_mm=2300, sill_mm=900, type='0915 x 1220', values=OK_WIN)]
        # Each flat's own door is in the street wall (in the real building the level 3 door is on the level 2
        # landing and opens on an inside stair; not modelled).
        doors.append(dict(name=f + ' entry', wall=k + '-south', x_mm=7000, type='0864 x 2032mm', values={'OB_ClearWidth': 820}))
        al = lambda n, r, link=1: alarms.append(dict(name=n, room=r, level=lv, height_mm=h - 150, values={'OB_Interconnected': link}))
        al('SA-%s-H' % k, f + ' Hall'); al('SA-%s-B1' % k, f + ' Bedroom 1', 0 if k == '3' else 1); al('SA-%s-B2' % k, f + ' Bedroom 2')
        if k != '2': al('SA-%s-DB' % k, f + ' Double bedroom')   # seeded: no alarm in the level 2 double bedroom
    spec = dict(
        name='mtl_triplex',
        about='Plateau-Mont-Royal triplex, about 1910, on a 7.62 m (25 ft) row lot: three flats, one per storey, L-shaped '
              'plan (living room on the street, a side hall, kitchen behind, two bedrooms in the back wing). Party walls '
              'east and west are 1 h. Renovation: the arch of each double parlour was closed to make a third bedroom with '
              'no window. Outdoor front stair from the sidewalk to the level 2 landing. Seeded code problems: the closed-off '
              'double bedrooms have no window at all; the level 3 Bedroom 2 window is 0.30 m2 and 300 mm clear; no smoke '
              'alarm in the level 2 double bedroom; the level 3 Bedroom 1 alarm is not interconnected; the outdoor stair '
              'has 203 mm risers, an 800 mm handrail and a guard with 120 mm gaps. Seeded parameter mistakes: French '
              'values (Québec, Résidentiel, Chambre, 1 heure) where OpenBEP expects its own codes, OB_DwellingUnits '
              'misspelled OB_DwellingUnit with a home-made GUID, and OB_Municipality left at TBD.',
        sources=['A. Kennedy, "Montreal\'s Duplexes and Triplexes", The Fifth Column 10(4), McGill, figs 2-4 '
                 '(https://fifthcolumn.library.mcgill.ca/article/view/645/633)',
                 'J.-C. Marsan, Montreal in Evolution, McGill-Queen\'s University Press, 1974, pp. 277-278 (via Kennedy)'],
        template=TEMPLATE,
        save_as='C:/Users/Sam-Beast/Architecture/testbuildings/mtl_triplex.rvt',
        families={'smoke_alarm': SA_FAMILY},
        levels=[dict(name=n, elev_mm=e) for n, _, e, _ in L],
        walls=walls,
        parameters=[P('OB_MajorOccupancy', 'Rooms', 'Text'), P('OB_RoomUse', 'Rooms', 'Text'), P('OB_SleepingRoom', 'Rooms', 'YesNo'),
                    P('OB_ClearWidth', ['Rooms', 'Doors'], 'Length', CW),
                    P('OB_ClearOpeningArea', 'Windows', 'Area'), P('OB_ClearOpeningMinDimension', 'Windows', 'Length'),
                    P('OB_Interconnected', 'FireAlarmDevices', 'YesNo'),
                    P('OB_FireCompartmentBoundary', 'Walls', 'YesNo'), P('OB_FireResistanceRating', 'Walls', 'Text'),
                    P('OB_Headroom', 'Stairs', 'Length'), P('OB_InfillMaxOpening', 'Railings', 'Length'),
                    P('OB_DwellingUnit', 'ProjectInformation', 'Integer', 'random', defect='near-miss', of='OB_DwellingUnits'),
                    P('OB_StoreysAboveGrade', 'ProjectInformation', 'Integer'), P('OB_BuildingArea', 'ProjectInformation', 'Area'),
                    P('OB_Sprinklered', 'ProjectInformation', 'YesNo'), P('OB_SecondarySuite', 'ProjectInformation', 'YesNo'),
                    P('OB_ProvinceTerritory', 'ProjectInformation', 'Text'), P('OB_Municipality', 'ProjectInformation', 'Text'),
                    P('OB_ApplicableCode', 'ProjectInformation', 'Text'),
                    P('OB_SiteArea', 'ProjectInformation', 'Area')] + ZONING_P,
        rooms=rooms, windows=windows, doors=doors, alarms=alarms,
        # Outdoor front stair: 15 risers of 203 mm from the sidewalk up to the level 2 landing, in front of the facade
        stairs=[dict(name='EXT-FRONT', base_level='Level 1', top_level='Level 2', start=[6600, -3600], direction='y', width_mm=900,
                     risers=15, tread_mm=230, values={'OB_Headroom': 2100},
                     railings=[dict(kind='Handrail', height_mm=800, values={}), dict(kind='Guard', height_mm=920, values={'OB_InfillMaxOpening': 120})])],
        project=dict(name='Triplex, Plateau-Mont-Royal (test)', number='TB-MTL-1', values=dict(
            OB_DwellingUnit=3, OB_StoreysAboveGrade=3, OB_BuildingArea=100, OB_Sprinklered=0, OB_SecondarySuite=0,
            OB_ProvinceTerritory='Québec', OB_Municipality='TBD', OB_ApplicableCode='Code de construction du Québec, chapitre I (CNB 2015 modifié)',
            OB_SiteArea=205.2, **zoning('0443', 2, 9000))),
        expected=dict(
            quality=[dict(param='OB_ProvinceTerritory', kind='not-allowed', value='Québec'),
                     dict(param='OB_MajorOccupancy', kind='not-allowed', value='Résidentiel'),
                     dict(param='OB_RoomUse', kind='not-allowed', value='Chambre'),
                     dict(param='OB_FireResistanceRating', kind='bad-pattern', value='1 heure'),
                     dict(param='OB_DwellingUnits', kind='near-miss'),
                     dict(param='OB_Municipality', kind='placeholder')],
            code=[dict(check='bedroom window opening', rule='bedroom-escape-size', where='F3 Bedroom 2', result='fail', why='Seeded: 0.30 m2 and 300 mm clear', routes=['ifc']),
                  dict(check='bedroom window opening', rule='bedroom-escape-size', where='F1 Bedroom 1', result='pass', why='0.45 m2 and 450 mm clear', routes=['ifc']),
                  dict(check='bedroom with no window', rule='bedroom-escape-size', where='F1 Double bedroom', result='fail or missing-info',
                       why='The renovation left this bedroom with no window. A pass here would be a checker bug; missing-info means the checker cannot tell "no window" from "window not described".', routes=['ifc']),
                  dict(check='smoke alarms', rule='smoke-alarms-bedrooms', result='fail', why='Seeded: no alarm in F2 Double bedroom', routes=['ifc']),
                  dict(check='smoke alarms interconnected', rule='smoke-alarms-linked', result='fail', why='Seeded: SA-3-B1 not interconnected', routes=['ifc']),
                  dict(check='handrail height', rule='handrail-height', result='fail', why='Outdoor stair handrail 800 mm, under 865 mm', routes=['ifc']),
                  dict(check='guard openings', rule='guard-openings', result='fail', why='OB_InfillMaxOpening 120 mm, over 100 mm', routes=['ifc']),
                  dict(check='dwellings allowed', rule='zoning-uses', result='fail', why='The seeded misspelling OB_DwellingUnit hides the 3 homes, so the reader assumes one home, under the 2 that H.2-4 needs. With OB_DwellingUnits = 3 this passes.'),
                  dict(check='storeys', rule='zoning-storeys', result='pass', why='3 storeys, 2 to 3 allowed'),
                  dict(check='lot coverage', rule='zoning-coverage', result='pass', why='100 m2 on 205.2 m2 (OB_SiteArea): 48.7 %, between 30 and 70 %'),
                  dict(check='height', rule='zoning-height', result='pass', why='9.0 m (OB_BuildingHeight), under 12.5 m')],
            probes=[dict(check='outdoor stair rise', rules=['rise-private', 'rise-public'], why='203 mm risers: over 200 mm either way. Which rule the checker picks for an outdoor stair serving two flats is itself the test.'),
                    dict(check='hallway width', rule='hallway-width', where='F2 Hall', why='OB_ClearWidth 840 mm, under 860 mm. Not yet proven on any test building.'),
                    dict(check='Quebec edition', why='OB_ApplicableCode names the Quebec code. The checker runs NBC 2020 rules; it now says so and refers the articles Quebec changes.')],
            cannot_see=[dict(check='stairs, railings and smoke alarms on the native route', why="Revit 2020's VIM export leaves out stairs and family instances (see house.json).")],
            routes={'native': "Revit's own VIM export (mtl_triplex.vim).", 'ifc': 'IFC export with space boundaries, ifc2vim, then vim_room_links.js (mtl_triplex-ifc-rooms.vim).'}))
    return spec


# ------------------------------------------------------------------ walk-up
def walkup():
    L = [('Basement', '0', -1200, 2500), ('Level 1', '1', 1350, 2700), ('Level 2', '2', 4150, 2700), ('Level 3', '3', 6950, 2700)]
    walls, rooms, windows, doors, alarms = [], [], [], [], []
    for lv, k, _, h in L:
        def W(i, a, b, t='Generic - 200mm', v=None):
            walls.append(dict(id=k + '-' + i, level=lv, **{'from': a}, to=b, height_mm=h, type=t, values=v or {}))
        sep = lambda r, u: {'OB_FireCompartmentBoundary': 1, 'OB_FireResistanceRating': r, 'OB_SeparatesSuites': u + ' / Public corridor'}
        W('south', [0, 0], [13400, 0]); W('east', [13400, 0], [13400, 12200]); W('north', [13400, 12200], [0, 12200]); W('west', [0, 12200], [0, 0])
        # seeded: level 3 west stair-hall wall marked 30 min where 45 min is needed around suites and exits
        W('hall-w', [5800, 0], [5800, 12200], RATED, sep('30 min' if k == '3' else '1 h', 'U%s01' % k))
        W('hall-e', [7600, 0], [7600, 12200], RATED, sep('1 h', 'U%s02' % k))
        W('landing', [5800, 6000], [7600, 6000], 'Generic - 150mm')
        for side, x0, x1 in (('w', 0, 5800), ('e', 7600, 13400)):
            W(side + '-front', [x0, 4600], [x1, 4600], 'Generic - 150mm')
            W(side + '-back', [x0, 8400], [x1, 8400], 'Generic - 150mm')
            W(side + '-bed', [(x0 + x1) // 2, 8400], [(x0 + x1) // 2, 12200], 'Generic - 150mm')
        for side, x0, x1 in (('w', 0, 5800), ('e', 7600, 13400)):
            u = 'U%s0%d' % (k, 1 if side == 'w' else 2)
            mid, q1, q3 = (x0 + x1) // 2, x0 + (x1 - x0) // 4, x0 + 3 * (x1 - x0) // 4
            room(rooms, u + ' Living', lv, mid, 2300, 'Living', 0, OB_SuiteId=u)
            room(rooms, u + ' Kitchen', lv, mid, 6500, 'Kitchen', 0, occ=None if u == 'U002' else 'C', OB_SuiteId=u)  # seeded empty
            room(rooms, u + ' Bedroom 1', lv, q1, 10300, 'Bedroom', 1, OB_SuiteId=u)
            room(rooms, u + ' Bedroom 2', lv, q3, 10300, 'Chambre' if u == 'U101' else 'Bedroom', 1, OB_SuiteId=u)
            hall_wall = k + ('-hall-w' if side == 'w' else '-hall-e')
            # seeded: U202's door was swapped for a 762 mm leaf, 760 mm clear
            doors.append(dict(name=u + ' entry', wall=hall_wall, y_mm=2300, type='0762 x 2032mm' if u == 'U202' else '0864 x 2032mm',
                              values={'OB_ClearWidth': 760 if u == 'U202' else 820}))
            bw = k + '-north'
            # basement bedrooms get high hopper windows; seeded: U001 Bedroom 1 is 0.30 m2, 300 mm
            windows += [dict(in_room=u + ' Living', wall=k + '-south', x_mm=mid, sill_mm=1300 if k == '0' else 600, type='0915 x 1220' if k == '0' else '0915 x 1830', values={}),
                        dict(in_room=u + ' Bedroom 1', wall=bw, x_mm=q1, sill_mm=1300 if k == '0' else 900,
                             type='0406 x 1830' if u == 'U001' else '0915 x 1220', values=SMALL_WIN if u == 'U001' else OK_WIN),
                        dict(in_room=u + ' Bedroom 2', wall=bw, x_mm=q3, sill_mm=1300 if k == '0' else 900, type='0915 x 1220', values=OK_WIN)]
            al = lambda n, r, link=1: alarms.append(dict(name=n, room=r, level=lv, height_mm=h - 150, values={'OB_Interconnected': link}))
            al('SA-%s-L' % u, u + ' Living', 0 if u == 'U201' else 1)   # seeded: not interconnected
            al('SA-%s-B1' % u, u + ' Bedroom 1')
            if u != 'U302': al('SA-%s-B2' % u, u + ' Bedroom 2')    # seeded: missing
        # The renovation: a storage closet built into the level 3 landing leaves 1000 mm clear
        room(rooms, 'Corridor ' + k, lv, 6700, 3000, 'Public corridor', 0, OB_ClearWidth=1000 if k == '3' else 1700)
        room(rooms, 'Exit stair ' + k, lv, 6700, 9100, 'Exit stair', 0)
    doors.append(dict(name='Main entrance', wall='1-south', x_mm=6700, type='0915 x 2134mm', values={'OB_ClearWidth': 860}))
    spec = dict(
        name='mtl_walkup',
        about='Montreal walk-up, 1960s: three storeys over a half-basement, 13.4 x 12.2 m, eight 4 1/2 flats (living room on '
              'the street, kitchen in the middle, two bedrooms at the back), two per floor on each side of one stair hall '
              'that is also the exit. Stair-hall walls are 1 h fire separations flagged with OB_FireCompartmentBoundary. '
              'Renovation: a storage closet built into the level 3 landing. Seeded code problems: the level 3 west hall '
              'wall marked 30 min; the level 3 landing 1000 mm clear; U202 entry door 760 mm clear; U001 basement bedroom '
              'window 0.30 m2 and 300 mm; no alarm in U302 Bedroom 2; U201 living room alarm not interconnected. Seeded '
              'parameter mistakes: OB_OccupantLoad as text, OB_Sprinklered with a home-made GUID, a French room use '
              '(Chambre), U002 Kitchen with no OB_MajorOccupancy. Room uses "Public corridor" and "Exit stair" are on the '
              'OB_RoomUse list (added Dec 15 2026). Hall walls say what they separate (OB_SeparatesSuites). Zone 0390 '
              '(Plateau, H.2-4 = 2 to 8 homes, exactly 3 storeys, 12.5 m) is on Project Information.',
        sources=['Typical post-war Montreal walk-up plan; not one surveyed address.'],
        template=TEMPLATE,
        save_as='C:/Users/Sam-Beast/Architecture/testbuildings/mtl_walkup.rvt',
        families={'smoke_alarm': SA_FAMILY},
        levels=[dict(name=n, elev_mm=e) for n, _, e, _ in L],
        walls=walls,
        parameters=[P('OB_MajorOccupancy', 'Rooms', 'Text'), P('OB_RoomUse', 'Rooms', 'Text'), P('OB_SleepingRoom', 'Rooms', 'YesNo'),
                    P('OB_SuiteId', 'Rooms', 'Text', SUITE), P('OB_ClearWidth', ['Rooms', 'Doors'], 'Length', CW),
                    P('OB_OccupantLoad', 'Rooms', 'Text', defect='wrong-type'),
                    P('OB_ClearOpeningArea', 'Windows', 'Area'), P('OB_ClearOpeningMinDimension', 'Windows', 'Length'),
                    P('OB_Interconnected', 'FireAlarmDevices', 'YesNo'),
                    P('OB_FireCompartmentBoundary', 'Walls', 'YesNo'), P('OB_FireResistanceRating', 'Walls', 'Text'),
                    P('OB_SeparatesSuites', 'Walls', 'Text'),
                    P('OB_DwellingUnits', 'ProjectInformation', 'Integer'), P('OB_StoreysAboveGrade', 'ProjectInformation', 'Integer'),
                    P('OB_BuildingArea', 'ProjectInformation', 'Area'), P('OB_Sprinklered', 'ProjectInformation', 'YesNo', 'random', defect='wrong-guid'),
                    P('OB_ProvinceTerritory', 'ProjectInformation', 'Text'), P('OB_Municipality', 'ProjectInformation', 'Text'),
                    P('OB_ApplicableCode', 'ProjectInformation', 'Text')] + ZONING_P,
        rooms=rooms, windows=windows, doors=doors, alarms=alarms,
        stairs=[dict(name='ST-%d' % i, base_level=a, top_level=b, start=[6300, 6400], direction='y', width_mm=1100, risers=r, tread_mm=255, values={})
                for i, (a, b, r) in enumerate([('Level 1', 'Level 2', 15), ('Level 2', 'Level 3', 15)], 1)],
        project=dict(name='Walk-up, Montréal (test)', number='TB-MTL-2', values=dict(
            OB_DwellingUnits=8, OB_StoreysAboveGrade=3, OB_BuildingArea=163, OB_Sprinklered=0,
            OB_ProvinceTerritory='QC', OB_Municipality='Montréal', OB_ApplicableCode='Code de construction du Québec, chapitre I (CNB 2015 modifié)',
            **zoning('0390', 3, 9600))),
        expected=dict(
            quality=[dict(param='OB_OccupantLoad', kind='wrong-type'),
                     dict(param='OB_Sprinklered', kind='wrong-guid'),
                     dict(param='OB_RoomUse', kind='not-allowed', value='Chambre'),
                     dict(param='OB_MajorOccupancy', kind='empty', room='U002 Kitchen', routes=['native'])],
            code=[dict(check='public corridor width', rule='corridor-width', where_has='Corridor 3', result='fail', why='Seeded: closet in the landing, 1000 mm clear, under 1100 mm'),
                  dict(check='public corridor width', rule='corridor-width', where_has='Corridor 1', result='pass', why='1700 mm'),
                  dict(check='suite entry door width', rule='door-width', where_has='U202 Living', result='fail', why='Seeded: 760 mm clear, under 800 mm', routes=['ifc']),
                  dict(check='suite entry door width', rule='door-width', where_has='U201 Living', result='pass', why='820 mm clear', routes=['ifc']),
                  dict(check='suite fire separation', rule='separate-residential-suites', where_has='(Level 3)', result='fail', why='Seeded: level 3 hall wall marked 30 min', routes=['ifc']),
                  dict(check='suite fire separation', rule='separate-residential-suites', where_has='(Level 1)', result='pass', why='1 h', routes=['ifc']),
                  dict(check='bedroom window opening', rule='bedroom-escape-size', where='U001 Bedroom 1', result='fail', why='Seeded basement hopper, 0.30 m2 and 300 mm', routes=['ifc']),
                  dict(check='bedroom window opening', rule='bedroom-escape-size', where='U002 Bedroom 1', result='pass', why='0.45 m2 and 450 mm', routes=['ifc']),
                  dict(check='smoke alarms', rule='smoke-alarms-bedrooms', result='fail', why='Seeded: none in U302 Bedroom 2', routes=['ifc']),
                  dict(check='smoke alarms interconnected', rule='smoke-alarms-linked', result='fail', why='Seeded: SA-U201-L not interconnected', routes=['ifc']),
                  dict(check='dwellings allowed', rule='zoning-uses', result='pass', why='8 homes; H.2-4 allows 2 to 8 (H.4 is 4 to 8 homes). The first answer key said fail, reading H.2-4 as 2 to 4 homes.'),
                  dict(check='storeys', rule='zoning-storeys', result='pass', why='3 storeys; the zone requires exactly 3'),
                  dict(check='height', rule='zoning-height', result='pass', why='9.6 m (OB_BuildingHeight), under 12.5 m')],
            probes=[dict(check='Quebec edition', why='Same as the triplex: the model says Quebec code, the rules are NBC 2020. The checker now refers the 155 articles Quebec changes and says so.'),
                    dict(check='basement bedroom sill', why='Basement windows have 1300 mm sills. No OB parameter carries sill height above the floor yet, so 9.9.10.1 cannot be fully checked.')],
            cannot_see=[dict(check='stairs and smoke alarms on the native route', why="Revit 2020's VIM export leaves out stairs and family instances (see house.json).")],
            routes={'native': "Revit's own VIM export (mtl_walkup.vim).", 'ifc': 'IFC export with space boundaries, ifc2vim, then vim_room_links.js (mtl_walkup-ifc-rooms.vim).'}))
    return spec


if __name__ == '__main__':
    for s in (triplex(), walkup()):
        json.dump(s, open(s['name'] + '.json', 'w', encoding='utf-8'), indent=1, ensure_ascii=False)
        print(s['name'], len(s['walls']), 'walls', len(s['rooms']), 'rooms', len(s['windows']), 'windows', len(s['doors']), 'doors', len(s['alarms']), 'alarms')
