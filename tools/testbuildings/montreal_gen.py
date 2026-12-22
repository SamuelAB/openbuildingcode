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
SUITE = 'openbep'   # OB_Room_Suite, locked in OpenBEP (Builder v0.85)
RATED = 'Interior - 138mm Partition (1-hr)'
P = lambda n, on, t, g='openbep', b='instance', **k: dict(name=n, on=on, type=t, binding=b, guid=g, **k)
# Parameters still only proposed (not locked in OpenBEP yet): their GUIDs come from data/openbep/reference.json too.
PR14 = {'OB_Wall_SeparatesSuites': 'openbep', 'OB_Zoning_StoreysMin': 'openbep',
        'OB_Zoning_LotCoverageMin': 'openbep', 'OB_Zoning_DwellingUnitsMin': 'openbep',
        'OB_Zoning_DwellingUnitsMax': 'openbep', 'OB_Zoning_Uses': 'openbep',
        'OB_Zoning_SetbackFront': 'openbep'}


def zoning_params():
    """Zoning limits on Project Information, with the register's names (not project.html's old OB_SideSetback etc.)."""
    pi = 'ProjectInformation'
    return [P('OB_Zoning_Bylaw', pi, 'Text'), P('OB_Zoning_Zone', pi, 'Text'), P('OB_Zoning_Uses', pi, 'Text', PR14['OB_Zoning_Uses']),
            P('OB_Zoning_DwellingUnitsMin', pi, 'Integer', PR14['OB_Zoning_DwellingUnitsMin']), P('OB_Zoning_DwellingUnitsMax', pi, 'Integer', PR14['OB_Zoning_DwellingUnitsMax']),
            P('OB_Zoning_StoreysMin', pi, 'Integer', PR14['OB_Zoning_StoreysMin']), P('OB_Zoning_StoreysMax', pi, 'Integer'), P('OB_Zoning_HeightMax', pi, 'Length'),
            P('OB_Zoning_SetbackSide', pi, 'Length'), P('OB_Zoning_SetbackRear', pi, 'Length'),
            P('OB_Zoning_LotCoverageMin', pi, 'Number', PR14['OB_Zoning_LotCoverageMin']), P('OB_Zoning_LotCoverageMax', pi, 'Number')]


def zoning_values(zone, storeys_min):
    """01-277 (Plateau-Mont-Royal) limits for an H.2-4 zone, as on the zone sheet (see plans/*.obc-project.json)."""
    return dict(OB_Zoning_Bylaw='01-277', OB_Zoning_Zone=zone, OB_Zoning_Uses='H.2-4', OB_Zoning_DwellingUnitsMin=2, OB_Zoning_DwellingUnitsMax=8,
                OB_Zoning_StoreysMin=storeys_min, OB_Zoning_StoreysMax=3, OB_Zoning_HeightMax=12500, OB_Zoning_SetbackSide=1500, OB_Zoning_SetbackRear=3000,
                OB_Zoning_LotCoverageMin=30, OB_Zoning_LotCoverageMax=70)


OK_WIN = {'OB_Window_OpeningClearArea': 0.45, 'OB_Window_OpeningClearDimensionMin': 450}
SMALL_WIN = {'OB_Window_OpeningClearArea': 0.30, 'OB_Window_OpeningClearDimensionMin': 300}


def room(rooms, name, lv, x, y, use, sleep, occ='C', **extra):
    v = dict(OB_Code_MajorOccupancy=occ, OB_Room_Use=use, OB_Room_Sleeping=sleep)
    v.update(extra)
    rooms.append(dict(name=name, level=lv, x_mm=x, y_mm=y, values={k: x for k, x in v.items() if x is not None}))


# ------------------------------------------------------------------ furniture and fixtures
# Sam's own families (absolute paths on his machine; they are not in the repo). Sizes measured from the families.
FAM = 'C:/Users/Sam-Beast/Architecture/families/'
BED, SOFA, ARM, DRESS, NIGHT, COFFEE = 'OR-Bed-Queen-BoxSpring.rfa', 'OR-Sofa-Brown.rfa', 'OR-Armchair-Origami.rfa', 'OR-Dresser-Low-Black.rfa', 'OR-SideTable-Plywood.rfa', 'OR-Table-Small-Dark.rfa'
CHAIR, SINK_BASE, FRIDGE, RANGE = 'Kitchen-Chair-WireSled.rfa', 'Kitchen-BaseCabinets-Sink.rfa', 'Kitchen-Fridge.rfa', 'Kitchen-Range.rfa'
WC, TUB, BASIN = 'BA-Toilet.rfa', 'BA-Tub.rfa', 'BA-Sink-Pedestal.rfa'
SHELF, LAMP, TV = 'OR-KALLAX-4x4.rfa', 'OR-Light-TallStand.rfa', 'OR-TV-Bedroom-43in.rfa'   # 1470 x 390 x 1470; 600 x 600 x 1900; 43 in TV
# The side each family's back is on before rotation (degrees: 0 east, 90 north); "against" names the wall its back goes to
BACK = {BED: 180}
DIR = dict(e=0, n=90, w=180, s=270)
FLIP = dict(e='w', w='e', n='n', s='s')
DOOR = '0864 x 2032mm'   # duplicated to an 813 mm leaf (width_mm) -- the template has no 0813 x 2032
DINING = dict(family='M_Desk', type='1525 x 762mm', type_name='Dining table 1100 x 750', type_values={'Width': 1100, 'Depth': 750})


# Floors and roof. Separating floors between suites are 1 h with STC 50 / ASTC 47 (NBC 9.10.9 and 9.11);
# the floor on the ground is not a separation and gets no rating. GUIDs for STC/ASTC/rating in minutes are not in
# this branch's register; they are the OpenBEP-style uuid5 ones the checker proposes.
STC = '57fe8e48-73d7-5469-9864-d988452ff28f'; ASTC = '0c70a59d-e7f8-5bcd-8d33-034177dcec29'; FRMIN = '13209d38-32a4-567c-8bf6-a53e967e1d0e'
SEP_FLOOR = {'OB_Assembly_FireCompartmentBoundary': 1, 'OB_Damper_FireResistanceRating': '1 h', 'OB_Element_FireResistanceRating_min': 60, 'OB_Assembly_STC': 50, 'OB_Assembly_ASTC': 47}
ROOF = {'OB_Roof_MembraneSystem': 'Multi-ply bituminous membrane with gravel (BUR)', 'OB_Roof_SolarReflectanceIndex': 30}


def sep_params():
    return [P('OB_Assembly_FireCompartmentBoundary', ['Walls', 'Floors'], 'YesNo'), P('OB_Damper_FireResistanceRating', ['Walls', 'Floors'], 'Text'),
            P('OB_Element_FireResistanceRating_min', ['Walls', 'Floors'], 'Integer', FRMIN), P('OB_Assembly_STC', ['Walls', 'Floors'], 'Integer', STC),
            P('OB_Assembly_ASTC', ['Walls', 'Floors'], 'Integer', ASTC),
            P('OB_Roof_MembraneSystem', 'Roofs', 'Text'), P('OB_Roof_SolarReflectanceIndex', 'Roofs', 'Number')]


def slabs(levels, outline, roof_level, roof_offset):
    """One floor per level (the first one on the ground), a flat roof on top of the top storey's walls."""
    fl = [dict(name='Floor ' + lv, level=lv, outline=outline, values=({} if i == 0 else dict(SEP_FLOOR))) for i, lv in enumerate(levels)]
    return fl, [dict(name='Roof', level=roof_level, outline=outline, offset_mm=roof_offset, values=dict(ROOF))]


def living_extras(put1, x_tv, y_tv, tv_back, shelf, lamp):
    """A TV unit (low dresser as the stand, the TV on it), a 4x4 bookcase against a wall, a floor lamp."""
    put1(' TV stand', DRESS, x_tv, y_tv, tv_back)
    put1(' TV', TV, x_tv, y_tv, tv_back, base_mm=750)
    put1(' bookcase', SHELF, shelf[0], shelf[1], shelf[2])
    put1(' floor lamp', LAMP, lamp[0], lamp[1], None)


def put(furn, name, fam, lv, x, y, against=None, face_of=None, **k):
    f = dict(name=name, level=lv, x_mm=x, y_mm=y, **k)
    if fam.endswith('.rfa'): f['family_path'] = FAM + fam
    if fam == BED: f['type'] = 'Queen'
    if against: f['rotation_deg'] = (DIR[against] - BACK.get(fam, 90)) % 360
    if face_of: f['face_of'] = face_of
    furn.append(f)


# ------------------------------------------------------------------ triplex
def triplex():
    L = [('Level 1', '1', 0, 3000), ('Level 2', '2', 3050, 3000), ('Level 3', '3', 6100, 2900)]
    walls, rooms, windows, doors, alarms, openings, furn = [], [], [], [], [], [], []
    for lv, k, _, h in L:
        def W(i, a, b, t='Generic - 200mm', v=None):
            walls.append(dict(id=k + '-' + i, level=lv, **{'from': a}, to=b, height_mm=h, type=t, values=v or {}))
        party = {'OB_Assembly_FireCompartmentBoundary': 1, 'OB_Damper_FireResistanceRating': '1 h', 'OB_Element_FireResistanceRating_min': 60, 'OB_Assembly_STC': 50, 'OB_Assembly_ASTC': 47}
        # Seeded value mistake: a French rating on the level 2 west party wall, not OpenBEP's "1 h" pattern
        W('south', [0, 0], [7620, 0])
        W('east', [7620, 0], [7620, 10200], RATED, party)
        W('jog', [7620, 10200], [4600, 10200])
        W('wing-e', [4600, 10200], [4600, 15000])
        W('north', [4600, 15000], [0, 15000])
        W('west', [0, 15000], [0, 0], RATED, dict(party, OB_Damper_FireResistanceRating='1 heure' if k == '2' else '1 h'))
        W('salon', [0, 4200], [7620, 4200], 'Generic - 150mm')
        W('hall', [6600, 4200], [6600, 10200], 'Generic - 150mm')
        W('arch', [0, 7200], [6600, 7200], 'Generic - 150mm')
        W('kitchen-n', [0, 10200], [4600, 10200], 'Generic - 150mm')
        W('wing-mid', [0, 12600], [4600, 12600], 'Generic - 150mm')
        # bathroom off the hall, taken out of the east end of the kitchen (non-rated partitions)
        W('bath-n', [4600, 9000], [6600, 9000], 'Generic - 150mm')
        W('bath-w', [4600, 7200], [4600, 9000], 'Generic - 150mm')
        f = 'F' + k
        room(rooms, f + ' Living', lv, 3300, 2100, 'Living', 0)
        # The renovation: the back half of the double parlour, closed off as a bedroom. No outside wall, no window.
        room(rooms, f + ' Double bedroom', lv, 3300, 5700, 'Bedroom', 1)
        room(rooms, f + ' Kitchen', lv, 3300, 8700, 'Kitchen', 0, occ='Résidentiel' if k == '1' else 'C')
        room(rooms, f + ' Hall', lv, 7100, 7200, 'Hallway', 0, OB_Room_WidthClear=840 if k == '2' else 960)
        room(rooms, f + ' Bedroom 2', lv, 2300, 11400, 'Chambre' if k == '3' else 'Bedroom', 1)
        room(rooms, f + ' Bedroom 1', lv, 2300, 13800, 'Bedroom', 1)
        room(rooms, f + ' Bathroom', lv, 5600, 8100, 'Bathroom', 0)
        windows += [
            dict(in_room=f + ' Living', wall=k + '-south', x_mm=2500, sill_mm=600, type='0915 x 1830', values={}),
            dict(in_room=f + ' Kitchen', wall=k + '-jog', x_mm=5600, sill_mm=900, type='0915 x 1220', values={}),
            # Seeded: the level 3 Bedroom 2 window is a narrow 406 mm unit, 0.30 m2 and 300 mm clear
            dict(in_room=f + ' Bedroom 2', wall=k + '-wing-e', y_mm=11400, sill_mm=900, type='0406 x 1830' if k == '3' else '0915 x 1220',
                 values=SMALL_WIN if k == '3' else OK_WIN),
            dict(in_room=f + ' Bedroom 1', wall=k + '-north', x_mm=2300, sill_mm=900, type='0915 x 1220', values=OK_WIN)]
        # Each flat's own door is in the street wall (in the real building the level 3 door is on the level 2
        # landing and opens on an inside stair; not modelled).
        doors.append(dict(name=f + ' entry', wall=k + '-south', x_mm=7000, type='0864 x 2032mm', values={'OB_Door_WidthClear': 820}))
        # Interior swing doors, 813 mm (bathroom 711 mm). Bedroom 1 is reached through Bedroom 2, as in the back wing
        # of many plexes (no separate passage modelled).
        def D(n, w, x=None, y=None, **o):
            d = dict(name=f + ' ' + n, wall=k + '-' + w, type=DOOR, width_mm=813, values={'OB_Door_WidthClear': 770})
            if x is not None: d['x_mm'] = x
            if y is not None: d['y_mm'] = y
            d.update(o); doors.append(d)
        D('living-hall', 'salon', x=7100)
        D('double bedroom', 'hall', y=5700)
        D('bathroom', 'hall', y=8100, type='0762 x 2032mm', width_mm=711, values={'OB_Door_WidthClear': 670})
        D('kitchen', 'hall', y=9600)
        D('bedroom 2', 'kitchen-n', x=3800)
        D('bedroom 1', 'wing-mid', x=3800)
        # Where the arch was: a sliding pocket door. The template has no pocket-door family, so this is a bare
        # 813 x 2032 opening in the new wall.
        openings.append(dict(name=f + ' pocket door (opening)', wall=k + '-salon', x_mm=3300, width_mm=813, height_mm=2032))
        # furniture: living
        put(furn, f + ' sofa', SOFA, lv, 560, 2100, 'w'); put(furn, f + ' coffee table', COFFEE, lv, 1500, 2100, 'w')
        put(furn, f + ' armchair', ARM, lv, 3600, 700, 's')
        living_extras(lambda n, fam, x, y, a, **o: put(furn, f + n, fam, lv, x, y, a, **o), 2700, 2100, 'e', (5300, 3930, 'n'), (400, 3700))
        # double bedroom
        put(furn, f + ' DB bed', BED, lv, 1100, 5700, 'w')
        put(furn, f + ' DB night table 1', NIGHT, lv, 300, 4719, 'w'); put(furn, f + ' DB night table 2', NIGHT, lv, 300, 6681, 'w')
        put(furn, f + ' DB dresser', DRESS, lv, 3300, 6890, 'n')
        # kitchen: fridge, sink base, range on the old arch wall; table and four chairs
        put(furn, f + ' fridge', FRIDGE, lv, 470, 7675, 's'); put(furn, f + ' sink cabinets', SINK_BASE, lv, 1735, 7597, 's')
        put(furn, f + ' range', RANGE, lv, 2995, 7635, 's')
        put(furn, f + ' dining table', 'M_Desk', lv, 2300, 9200, **DINING)
        for i, (cx, cy, ag) in enumerate([(2000, 8565, 's'), (2600, 8565, 's'), (2000, 9835, 'n'), (2600, 9835, 'n')], 1):
            put(furn, f + ' chair %d' % i, CHAIR, lv, cx, cy, ag)
        # bathroom: tub on the old arch wall, toilet and basin on the new partitions
        put(furn, f + ' tub', TUB, lv, 5270, 7650, face_of=k + '-arch')
        put(furn, f + ' toilet', WC, lv, 5000, 8500, face_of=k + '-bath-w')
        put(furn, f + ' basin', BASIN, lv, 5800, 8700, face_of=k + '-bath-n')
        # bedrooms in the back wing: bed head to the north wall
        for b, yn in (('Bedroom 2', 12525), ('Bedroom 1', 14900)):
            put(furn, f + ' %s bed' % b, BED, lv, 1800, yn - 1021, 'n')
            put(furn, f + ' %s night table 1' % b, NIGHT, lv, 830, yn - 210, 'n'); put(furn, f + ' %s night table 2' % b, NIGHT, lv, 2770, yn - 210, 'n')
            put(furn, f + ' %s dresser' % b, DRESS, lv, 300, yn - 1600, 'w')
        al = lambda n, r, link=1: alarms.append(dict(name=n, room=r, level=lv, height_mm=h - 150, values={'OB_SmokeAlarm_Interconnected': link}))
        al('SA-%s-H' % k, f + ' Hall'); al('SA-%s-B1' % k, f + ' Bedroom 1', 0 if k == '3' else 1); al('SA-%s-B2' % k, f + ' Bedroom 2')
        if k != '2': al('SA-%s-DB' % k, f + ' Double bedroom')   # seeded: no alarm in the level 2 double bedroom
    FL, RF = slabs([n for n, _, _, _ in L], [[0, 0], [7620, 0], [7620, 10200], [4600, 10200], [4600, 15000], [0, 15000]], 'Level 3', 2900)
    spec = dict(
        name='mtl_triplex',
        about='Plateau-Mont-Royal triplex, about 1910, on a 7.62 m (25 ft) row lot: three flats, one per storey, L-shaped '
              'plan (living room on the street, a side hall, kitchen behind, two bedrooms in the back wing). Party walls '
              'east and west are 1 h. Renovation: the arch of each double parlour was closed to make a third bedroom with '
              'no window. Outdoor front stair from the sidewalk to the level 2 landing. Seeded code problems: the closed-off '
              'double bedrooms have no window at all; the level 3 Bedroom 2 window is 0.30 m2 and 300 mm clear; no smoke '
              'alarm in the level 2 double bedroom; the level 3 Bedroom 1 alarm is not interconnected; the outdoor stair '
              'has 203 mm risers, an 800 mm handrail and a guard with 120 mm gaps. Seeded parameter mistakes: French '
              'values (Québec, Résidentiel, Chambre, 1 heure) where OpenBEP expects its own codes, OB_Building_DwellingUnits '
              'misspelled OB_Building_DwellingUnit with a home-made GUID, and OB_Site_Municipality left at TBD. Fitted out as a lived-in '
              'flat: swing doors (813 mm, bathroom 711 mm), a pocket-door opening where the arch was, a bathroom off the hall, '
              'and furniture at real sizes (Sam\'s families), including a TV unit, a bookcase and a floor lamp in the living room. '
              'Floor slab on each level (the suite-separating ones 1 h, STC 50) and a flat membrane roof.',
        sources=['A. Kennedy, "Montreal\'s Duplexes and Triplexes", The Fifth Column 10(4), McGill, figs 2-4 '
                 '(https://fifthcolumn.library.mcgill.ca/article/view/645/633)',
                 'J.-C. Marsan, Montreal in Evolution, McGill-Queen\'s University Press, 1974, pp. 277-278 (via Kennedy)'],
        template=TEMPLATE,
        save_as='C:/Users/Sam-Beast/Architecture/testbuildings/mtl_triplex.rvt',
        families={'smoke_alarm': SA_FAMILY},
        levels=[dict(name=n, elev_mm=e) for n, _, e, _ in L],
        walls=walls, floors=FL, roofs=RF, wall_colour=[205, 195, 180],
        parameters=[P('OB_Code_MajorOccupancy', 'Rooms', 'Text'), P('OB_Room_Use', 'Rooms', 'Text'), P('OB_Room_Sleeping', 'Rooms', 'YesNo'),
                    P('OB_Room_WidthClear', 'Rooms', 'Length'), P('OB_Door_WidthClear', 'Doors', 'Length'),
                    P('OB_Window_OpeningClearArea', 'Windows', 'Area'), P('OB_Window_OpeningClearDimensionMin', 'Windows', 'Length'),
                    P('OB_SmokeAlarm_Interconnected', 'FireAlarmDevices', 'YesNo'),
                    *sep_params(),
                    P('OB_Stair_Headroom', 'Stairs', 'Length'), P('OB_Guard_InfillOpeningMax', 'Railings', 'Length'),
                    P('OB_Building_DwellingUnit', 'ProjectInformation', 'Integer', 'random', defect='near-miss', of='OB_Building_DwellingUnits'),
                    P('OB_Building_StoreysAboveGrade', 'ProjectInformation', 'Integer'), P('OB_Building_Area', 'ProjectInformation', 'Area'),
                    P('OB_Code_Sprinklered', 'ProjectInformation', 'YesNo'), P('OB_Building_SecondarySuite', 'ProjectInformation', 'YesNo'),
                    P('OB_Site_Region', 'ProjectInformation', 'Text'), P('OB_Site_Municipality', 'ProjectInformation', 'Text'),
                    P('OB_Code_Applicable', 'ProjectInformation', 'Text')] + zoning_params(),
        rooms=rooms, windows=windows, doors=doors, alarms=alarms, openings=openings, furniture=furn,
        # Outdoor front stair: 15 risers of 203 mm from the sidewalk up to the level 2 landing, in front of the facade
        stairs=[dict(name='EXT-FRONT', base_level='Level 1', top_level='Level 2', start=[6600, -3600], direction='y', width_mm=900,
                     risers=15, tread_mm=230, values={'OB_Stair_Headroom': 2100},
                     railings=[dict(kind='Handrail', height_mm=800, values={}), dict(kind='Guard', height_mm=920, values={'OB_Guard_InfillOpeningMax': 120})])],
        project=dict(name='Triplex, Plateau-Mont-Royal (test)', number='TB-MTL-1', address='4389-4391, rue Marquette, Montréal (Québec), lot 2 316 860 (fictional project)', values=dict(
            OB_Building_DwellingUnit=3, OB_Building_StoreysAboveGrade=3, OB_Building_Area=100, OB_Code_Sprinklered=0, OB_Building_SecondarySuite=0,
            OB_Site_Region='Québec', OB_Site_Municipality='TBD', OB_Code_Applicable='Code de construction du Québec, chapitre I (CNB 2015 modifié)',
            **zoning_values('0443', 2))),
        expected=dict(
            quality=[dict(param='OB_Site_Region', kind='bad-pattern', value='Québec'),
                     dict(param='OB_Code_MajorOccupancy', kind='not-allowed', value='Résidentiel'),
                     dict(param='OB_Room_Use', kind='not-allowed', value='Chambre'),
                     dict(param='OB_Damper_FireResistanceRating', kind='bad-pattern', value='1 heure'),
                     dict(param='OB_Building_DwellingUnits', kind='near-miss'),
                     dict(param='OB_Site_Municipality', kind='placeholder')],
            code=[dict(check='bedroom window opening', rule='bedroom-escape-size', where_has='F3 Bedroom 2', result='fail', why='Seeded: 0.30 m2 and 300 mm clear', routes=['ifc']),
                  dict(check='bedroom window opening', rule='bedroom-escape-size', where_has='F1 Bedroom 1', result='pass', why='0.45 m2 and 450 mm clear', routes=['ifc']),
                  dict(check='bedroom with no window', rule='bedroom-escape-size', where_has='F1 Double bedroom', result='fail or missing-info',
                       why='The renovation left this bedroom with no window. A pass here would be a checker bug; missing-info means the checker cannot tell "no window" from "window not described".', routes=['ifc']),
                  dict(check='smoke alarms', rule='smoke-alarms-bedrooms', result='fail', why='Seeded: no alarm in F2 Double bedroom', routes=['ifc']),
                  dict(check='smoke alarms interconnected', rule='smoke-alarms-linked', result='fail', why='Seeded: SA-3-B1 not interconnected', routes=['ifc']),
                  dict(check='handrail height', rule='handrail-height', result='fail', why='Outdoor stair handrail 800 mm, under 865 mm', routes=['ifc']),
                  dict(check='guard openings', rule='guard-openings', result='fail', why='OB_Guard_InfillOpeningMax 120 mm, over 100 mm', routes=['ifc'])],
            probes=[dict(check='outdoor stair rise', rules=['rise-private', 'rise-public'], why='203 mm risers: over 200 mm either way. Which rule the checker picks for an outdoor stair serving two flats is itself the test.'),
                    dict(check='hallway width', rule='hallway-width', where='F2 Hall', why='OB_Room_WidthClear 840 mm, under 860 mm. Not yet proven on any test building.'),
                    dict(check='Quebec edition', why='OB_Code_Applicable names the Quebec code. The checker runs NBC 2020 rules; it should say so, not silently pass a Quebec building on national rules.')],
            cannot_see=[dict(check='stairs, railings and smoke alarms on the native route', why="Revit 2020's VIM export left out stairs and family instances; Revit 2027's export carries them (see plans/GAPS.md).")],
            routes={'native': "Revit's own VIM export (mtl_triplex.vim).", 'ifc': 'IFC export with space boundaries, ifc2vim, then vim_room_links.js (mtl_triplex-ifc-rooms.vim).'}))
    return spec


# ------------------------------------------------------------------ walk-up
def walkup():
    L = [('Basement', '0', -1200, 2500), ('Level 1', '1', 1350, 2700), ('Level 2', '2', 4150, 2700), ('Level 3', '3', 6950, 2700)]
    walls, rooms, windows, doors, alarms, furn = [], [], [], [], [], []
    for lv, k, _, h in L:
        def W(i, a, b, t='Generic - 200mm', v=None):
            walls.append(dict(id=k + '-' + i, level=lv, **{'from': a}, to=b, height_mm=h, type=t, values=v or {}))
        sep = lambda r: {'OB_Assembly_FireCompartmentBoundary': 1, 'OB_Damper_FireResistanceRating': r, 'OB_Element_FireResistanceRating_min': 30 if r == '30 min' else 60, 'OB_Assembly_STC': 50, 'OB_Assembly_ASTC': 47}
        W('south', [0, 0], [13400, 0]); W('east', [13400, 0], [13400, 12200]); W('north', [13400, 12200], [0, 12200]); W('west', [0, 12200], [0, 0])
        # seeded: level 3 west stair-hall wall marked 30 min where 45 min is needed around suites and exits
        # OB_Wall_SeparatesSuites (proposed by Open Building Code) says what the wall stands between, e.g. "U101 / Public corridor"
        W('hall-w', [5800, 0], [5800, 12200], RATED, dict(sep('30 min' if k == '3' else '1 h'), OB_Wall_SeparatesSuites='U%s01 / Public corridor' % k))
        W('hall-e', [7600, 0], [7600, 12200], RATED, dict(sep('1 h'), OB_Wall_SeparatesSuites='U%s02 / Public corridor' % k))
        W('landing', [5800, 6000], [7600, 6000], 'Generic - 150mm')
        # The stair enclosure opens on the corridor through a self-closing exit door in the landing wall, every level
        doors.append(dict(name='Stair door ' + k, wall=k + '-landing', x_mm=7050, type=DOOR,
                          values={'OB_Door_WidthClear': 820, 'OB_Door_FireExit': 1, 'OB_Door_SelfClosing': 1}))
        for side, x0, x1 in (('w', 0, 5800), ('e', 7600, 13400)):
            W(side + '-front', [x0, 4600], [x1, 4600], 'Generic - 150mm')
            W(side + '-back', [x0, 8400], [x1, 8400], 'Generic - 150mm')
            W(side + '-bed', [(x0 + x1) // 2, 8400], [(x0 + x1) // 2, 12200], 'Generic - 150mm')
        for side, x0, x1 in (('w', 0, 5800), ('e', 7600, 13400)):
            u = 'U%s0%d' % (k, 1 if side == 'w' else 2)
            mid, q1, q3 = (x0 + x1) // 2, x0 + (x1 - x0) // 4, x0 + 3 * (x1 - x0) // 4
            room(rooms, u + ' Living', lv, mid, 2300, 'Living', 0, OB_Room_Suite=u)
            room(rooms, u + ' Kitchen', lv, mid, 6500, 'Kitchen', 0, occ=None if u == 'U002' else 'C', OB_Room_Suite=u)  # seeded empty
            room(rooms, u + ' Bedroom 1', lv, q1, 10300, 'Bedroom', 1, OB_Room_Suite=u)
            room(rooms, u + ' Bedroom 2', lv, q3, 10300, 'Chambre' if u == 'U101' else 'Bedroom', 1, OB_Room_Suite=u)
            hall_wall = k + ('-hall-w' if side == 'w' else '-hall-e')
            # seeded: U202's door was swapped for a 762 mm leaf, 760 mm clear
            doors.append(dict(name=u + ' entry', wall=hall_wall, y_mm=2300, type='0762 x 2032mm' if u == 'U202' else '0864 x 2032mm',
                              values={'OB_Door_WidthClear': 760 if u == 'U202' else 820}))
            bw = k + '-north'
            # basement bedrooms get high hopper windows; seeded: U001 Bedroom 1 is 0.30 m2, 300 mm
            windows += [dict(in_room=u + ' Living', wall=k + '-south', x_mm=mid, sill_mm=1300 if k == '0' else 600, type='0915 x 1220' if k == '0' else '0915 x 1830', values={}),
                        dict(in_room=u + ' Bedroom 1', wall=bw, x_mm=q1, sill_mm=1300 if k == '0' else 900,
                             type='0406 x 1830' if u == 'U001' else '0915 x 1220', values=SMALL_WIN if u == 'U001' else OK_WIN),
                        dict(in_room=u + ' Bedroom 2', wall=bw, x_mm=q3, sill_mm=1300 if k == '0' else 900, type='0915 x 1220', values=OK_WIN)]
            # --- fit-out: bathroom at the back of the kitchen against the outside wall, interior doors, furniture.
            # X(dx) measures from the outside wall, so the east flat is the mirror of the west one.
            X = (lambda dx: x0 + dx) if side == 'w' else (lambda dx: x1 - dx)
            ag = (lambda a: a) if side == 'w' else (lambda a: FLIP[a])
            sk = k + '-' + side
            ext = k + ('-west' if side == 'w' else '-east')
            W(side + '-baths', [X(0), 6800], [X(1700), 6800], 'Generic - 150mm')
            W(side + '-bathx', [X(1700), 6800], [X(1700), 8400], 'Generic - 150mm')
            room(rooms, u + ' Bathroom', lv, X(850), 7600, 'Bathroom', 0, OB_Room_Suite=u)
            iw = lambda n, w, **o: doors.append(dict(dict(name=u + ' ' + n, wall=w, type=DOOR, width_mm=813, values={'OB_Door_WidthClear': 770}), **o))
            iw('bathroom', sk + '-bathx', y_mm=7600, type='0762 x 2032mm', width_mm=711, values={'OB_Door_WidthClear': 670})
            outer, inner = ('Bedroom 1', 'Bedroom 2') if side == 'w' else ('Bedroom 2', 'Bedroom 1')
            iw(outer.lower(), sk + '-back', x_mm=X(2300))
            iw(inner.lower(), sk + '-back', x_mm=X(3500))
            iw('kitchen', sk + '-front', x_mm=X(5000))
            if k != '0':   # balcony door at the back, in Bedroom 2
                iw('balcony door', k + '-north', x_mm=5250 if side == 'w' else 12850)
            windows.append(dict(in_room=u + ' Kitchen', wall=ext, y_mm=5700, sill_mm=1300 if k == '0' else 900, type='0915 x 1220', values={}))
            F = lambda n, fam, dx, y, a=None, **o: put(furn, u + ' ' + n, fam, lv, X(dx), y, ag(a) if a else None, **o)
            F('sofa', SOFA, 560, 2300, 'w'); F('coffee table', COFFEE, 1500, 2300, 'w'); F('armchair', ARM, 3800, 700, 's')
            living_extras(lambda n, fam, dx, y, a, **o: F(n.strip(), fam, dx, y, a, **o), 2700, 2300, 'e', (3000, 4330, 'n'), (400, 4000))
            F('fridge', FRIDGE, 1280, 5075, 's'); F('sink cabinets', SINK_BASE, 2535, 4997, 's'); F('range', RANGE, 3790, 5035, 's')
            put(furn, u + ' dining table', 'M_Desk', lv, X(3200), 6700, **DINING)
            for i, (dx, cy, a) in enumerate([(2900, 6065, 's'), (3500, 6065, 's'), (2900, 7335, 'n'), (3500, 7335, 'n')], 1):
                F('chair %d' % i, CHAIR, dx, cy, a)
            F('tub', TUB, 700, 7900, face_of=sk + '-back'); F('toilet', WC, 450, 7200, face_of=ext); F('basin', BASIN, 1250, 7100, face_of=sk + '-baths')
            for b, bx, nx, dx, a in ((outer, 1121, 305, 1200, 'w'), (inner, 4690, 5490, 4500, 'e')):
                F(b + ' bed', BED, bx, 10100, a)
                F(b + ' night table 1', NIGHT, nx, 9119, a); F(b + ' night table 2', NIGHT, nx, 11081, a)
                F(b + ' dresser', DRESS, dx, 8705, 's')
            al = lambda n, r, link=1: alarms.append(dict(name=n, room=r, level=lv, height_mm=h - 150, values={'OB_SmokeAlarm_Interconnected': link}))
            al('SA-%s-L' % u, u + ' Living', 0 if u == 'U201' else 1)   # seeded: not interconnected
            al('SA-%s-B1' % u, u + ' Bedroom 1')
            if u != 'U302': al('SA-%s-B2' % u, u + ' Bedroom 2')    # seeded: missing
        # The renovation: a storage closet built into the level 3 landing leaves 1000 mm clear
        room(rooms, 'Corridor ' + k, lv, 6700, 3000, 'Public corridor', 0, OB_Room_WidthClear=1000 if k == '3' else 1700)
        room(rooms, 'Exit stair ' + k, lv, 6700, 9100, 'Exit stair', 0)
    FL, RF = slabs([n for n, _, _, _ in L], [[0, 0], [13400, 0], [13400, 12200], [0, 12200]], 'Level 3', 2700)
    doors.append(dict(name='Main entrance', wall='1-south', x_mm=6700, type='0915 x 2134mm', values={'OB_Door_WidthClear': 860}))
    spec = dict(
        name='mtl_walkup',
        about='Montreal walk-up, 1960s: three storeys over a half-basement, 13.4 x 12.2 m, eight 4 1/2 flats (living room on '
              'the street, kitchen in the middle, two bedrooms at the back), two per floor on each side of one stair hall '
              'that is also the exit. Stair-hall walls are 1 h fire separations flagged with OB_Assembly_FireCompartmentBoundary. '
              'Renovation: a storage closet built into the level 3 landing. Seeded code problems: the level 3 west hall '
              'wall marked 30 min; the level 3 landing 1000 mm clear; U202 entry door 760 mm clear; U001 basement bedroom '
              'window 0.30 m2 and 300 mm; no alarm in U302 Bedroom 2; U201 living room alarm not interconnected. Seeded '
              'parameter mistakes: OB_Room_OccupantLoad as text, OB_Code_Sprinklered with a home-made GUID, a French room use '
              '(Chambre), U002 Kitchen with no OB_Code_MajorOccupancy. Also exposes a mismatch to fix: the checker reads the '
              'room uses "Public corridor" and "Exit stair", which are not on OpenBEP\'s OB_Room_Use list. The stair enclosure opens on the corridor through a self-closing exit door on every level. Fitted out as lived-in '
              'flats: a bathroom per flat, swing doors (813 mm, bathroom 711 mm), a kitchen window, a balcony door at the back '
              '(levels 1-3), and furniture at real sizes (Sam\'s families), including a TV unit, a bookcase and a floor lamp in the living room. '
              'Floor slab on each level (the suite-separating ones 1 h, STC 50) and a flat membrane roof.',
        sources=['Typical post-war Montreal walk-up plan; not one surveyed address.'],
        template=TEMPLATE,
        save_as='C:/Users/Sam-Beast/Architecture/testbuildings/mtl_walkup.rvt',
        families={'smoke_alarm': SA_FAMILY},
        levels=[dict(name=n, elev_mm=e) for n, _, e, _ in L],
        walls=walls, floors=FL, roofs=RF,
        parameters=[P('OB_Code_MajorOccupancy', 'Rooms', 'Text'), P('OB_Room_Use', 'Rooms', 'Text'), P('OB_Room_Sleeping', 'Rooms', 'YesNo'),
                    P('OB_Room_Suite', 'Rooms', 'Text', SUITE), P('OB_Room_WidthClear', 'Rooms', 'Length'), P('OB_Door_WidthClear', 'Doors', 'Length'),
                    P('OB_Room_OccupantLoad', 'Rooms', 'Text', defect='wrong-type'),
                    P('OB_Window_OpeningClearArea', 'Windows', 'Area'), P('OB_Window_OpeningClearDimensionMin', 'Windows', 'Length'),
                    P('OB_SmokeAlarm_Interconnected', 'FireAlarmDevices', 'YesNo'),
                    *sep_params(),
                    P('OB_Building_DwellingUnits', 'ProjectInformation', 'Integer'), P('OB_Building_StoreysAboveGrade', 'ProjectInformation', 'Integer'),
                    P('OB_Building_Area', 'ProjectInformation', 'Area'), P('OB_Code_Sprinklered', 'ProjectInformation', 'YesNo', 'random', defect='wrong-guid'),
                    P('OB_Site_Region', 'ProjectInformation', 'Text'), P('OB_Site_Municipality', 'ProjectInformation', 'Text'),
                    P('OB_Code_Applicable', 'ProjectInformation', 'Text'),
                    P('OB_Wall_SeparatesSuites', 'Walls', 'Text', PR14['OB_Wall_SeparatesSuites']),
                    P('OB_Door_FireExit', 'Doors', 'YesNo'), P('OB_Door_SelfClosing', 'Doors', 'YesNo')] + zoning_params(),
        rooms=rooms, windows=windows, doors=doors, alarms=alarms, furniture=furn,
        stairs=[dict(name='ST-%d' % i, base_level=a, top_level=b, start=[6300, 6400], direction='y', width_mm=1100, risers=r, tread_mm=255, values={})
                for i, (a, b, r) in enumerate([('Level 1', 'Level 2', 15), ('Level 2', 'Level 3', 15)], 1)],
        project=dict(name='Walk-up, Montréal (test)', number='TB-MTL-2', address='4365-4375, rue Fabre, Montréal (Québec), lot 1 884 836 (fictional project)', values=dict(
            OB_Building_DwellingUnits=8, OB_Building_StoreysAboveGrade=3, OB_Building_Area=163, OB_Code_Sprinklered=0,
            OB_Site_Region='CA-QC', OB_Site_Municipality='Montréal', OB_Code_Applicable='Code de construction du Québec, chapitre I (CNB 2015 modifié)',
            **zoning_values('0390', 3))),
        # Assumed lot 13.7 x 17.5 m (plans/mtl_walkup.obc-project.json). Street side is y < 0 (the living rooms face it).
        # Building 13.4 x 12.2 m, 2.6 m back from the street line, 0.15 m from each side line: rear yard 2.7 m, 3.0 m
        # required, so zoning-rear-setback fails. Lot 239.75 m2, coverage 163.5 m2 = 68 %, passes. V5 moves the building
        # 0.4 m toward the street (shift_mm), so the rear yard becomes 3.1 m; the lot does not move.
        site=dict(lot_mm=[[-150, -2600], [13550, -2600], [13550, 14900], [-150, 14900]],
                  address='4365-4375, rue Fabre, Montréal (Québec)', cadastre_lot='1 884 836', front_setback_mm=2600, rear_yard_mm=2700),
        expected=dict(
            quality=[dict(param='OB_Room_OccupantLoad', kind='wrong-type'),
                     dict(param='OB_Code_Sprinklered', kind='wrong-guid'),
                     dict(param='OB_Room_Use', kind='not-allowed', value='Chambre'),
                     dict(param='OB_Room_Use', kind='not-allowed', value='Public corridor'),
                     dict(param='OB_Code_MajorOccupancy', kind='empty', room='U002 Kitchen', routes=['native'])],
            code=[dict(check='public corridor width', rule='corridor-width', where_has='Corridor 3', result='fail', why='Seeded: closet in the landing, 1000 mm clear, under 1100 mm'),
                  dict(check='public corridor width', rule='corridor-width', where_has='Corridor 1', result='pass', why='1700 mm'),
                  dict(check='suite entry door width', rule='door-width', where_has='U202 Living', result='fail', why='Seeded: 760 mm clear, under 800 mm', routes=['ifc']),
                  dict(check='suite entry door width', rule='door-width', where_has='U201 Living', result='pass', why='820 mm clear', routes=['ifc']),
                  dict(check='suite fire separation', rule='separate-residential-suites', where_has='(Level 3)', result='fail', why='Seeded: level 3 hall wall marked 30 min', routes=['ifc']),
                  dict(check='suite fire separation', rule='separate-residential-suites', where_has='(Level 1)', result='pass', why='1 h', routes=['ifc']),
                  dict(check='bedroom window opening', rule='bedroom-escape-size', where_has='U001 Bedroom 1', result='fail', why='Seeded basement hopper, 0.30 m2 and 300 mm', routes=['ifc']),
                  dict(check='bedroom window opening', rule='bedroom-escape-size', where_has='U002 Bedroom 1', result='pass', why='0.45 m2 and 450 mm', routes=['ifc']),
                  dict(check='smoke alarms', rule='smoke-alarms-bedrooms', result='fail', why='Seeded: none in U302 Bedroom 2', routes=['ifc']),
                  dict(check='smoke alarms interconnected', rule='smoke-alarms-linked', result='fail', why='Seeded: SA-U201-L not interconnected', routes=['ifc'])],
            probes=[dict(check='Quebec edition', why='Same as the triplex: the model says Quebec code, the rules are NBC 2020.'),
                    dict(check='basement bedroom sill', why='Basement windows have 1300 mm sills. No OB parameter carries sill height above the floor yet, so 9.9.10.1 cannot be fully checked.')],
            cannot_see=[dict(check='stairs and smoke alarms on the native route', why="Revit 2020's VIM export left out stairs and family instances; Revit 2027's export carries them (see plans/GAPS.md).")],
            routes={'native': "Revit's own VIM export (mtl_walkup.vim).", 'ifc': 'IFC export with space boundaries, ifc2vim, then vim_room_links.js (mtl_walkup-ifc-rooms.vim).'}))
    return spec


def more_values(s, triplex):
    """The rest of the OpenBEP slots the dashboards count, with values true to these buildings.
    Both are wood-frame (brick veneer) Part 9 houses, so walls are combustible construction. Seeded defects stay."""
    have = {p['name'] for p in s['parameters']}
    def bind(*ps): s['parameters'].extend(p for p in ps if p['name'] not in have)
    bind(P('OB_Assembly_CombustibleConstruction', 'Walls', 'YesNo', b='type'),
         P('OB_Window_Egress', 'Windows', 'YesNo'),
         P('OB_FireAlarm_Listing', 'FireAlarmDevices', 'Text', b='type'),
         P('OB_FireAlarmDevice_DetectorType', 'FireAlarmDevices', 'Text', b='type'),
         P('OB_CommunicationDevice_PowerSource', 'FireAlarmDevices', 'Text', b='type'),
         P('OB_Stair_PartOfExit', 'Stairs', 'YesNo'),
         P('OB_Guard_InfillType', 'Railings', 'Text', b='type'), P('OB_Guard_Climbable', 'Railings', 'YesNo', b='type'),
         P('OB_Building_SmokeAlarmsModelled', 'ProjectInformation', 'YesNo'), P('OB_Site_GradeElevation', 'ProjectInformation', 'Length'),
         P('OB_Building_SecondarySuite', 'ProjectInformation', 'YesNo'))
    if triplex:
        bind(P('OB_Room_OccupantLoad', 'Rooms', 'Number'), P('OB_Door_FireExit', 'Doors', 'YesNo'), P('OB_Door_SelfClosing', 'Doors', 'YesNo', b='type'))
    for w in s['walls']:
        w['values'] = dict(w['values'], OB_Assembly_CombustibleConstruction=1)
    for r in s['rooms']:
        if r['values'].get('OB_Room_Sleeping') == 1:   # two people per bedroom (NBC 3.1.17.1); the walk-up's Text binding stays the seeded wrong type
            r['values']['OB_Room_OccupantLoad'] = 2 if triplex else '2'
    for w in s['windows']:   # bedroom windows are the designated escape windows (the seeded small ones too)
        w['values'] = dict(w['values'], OB_Window_Egress=1 if 'Bedroom' in w['in_room'] else 0)
    widths = {}
    for dr in s['doors']:   # the clear width of the door type, the same for every door of that type
        cw = dr['values'].get('OB_Door_WidthClear')
        key = (dr['type'], dr.get('width_mm'))
        assert widths.setdefault(key, cw) == cw, ('one door type, two clear widths', key)
        v = dict(dr['values'])
        if triplex: v.update(OB_Door_FireExit=1 if dr['name'].endswith(' entry') else 0, OB_Door_SelfClosing=0)
        dr['values'] = v
    for a in s['alarms']:
        a['values'] = dict(a['values'], OB_FireAlarm_Listing='CAN/ULC-S531', OB_FireAlarmDevice_DetectorType='Smoke-Photoelectric', OB_CommunicationDevice_PowerSource='120 V')
    # Railings are Revit's 900mm Pipe: horizontal pipe rails, a 25 mm baluster every 1000 mm, so climbable
    rail = {'OB_Guard_InfillType': 'Horizontal rails', 'OB_Guard_Climbable': 1}
    for st in s['stairs']:
        st['values'] = dict(st['values'], OB_Stair_PartOfExit=1)
        if st.get('railings'):
            for rl in st['railings']: rl['values'] = dict(rl['values'], **rail)
        else: st['rail_values'] = rail
    s['project']['values'].update(OB_Building_SmokeAlarmsModelled=1, OB_Building_SecondarySuite=0,
                                  OB_Site_GradeElevation=-150)   # finished grade 150 mm below level 1
    # Every window carries a name (its Mark), so a later version can find it again in the saved model.
    for w in s['windows']: w.setdefault('name', w['in_room'] + ' window')
    names = [w['name'] for w in s['windows']]
    assert len(names) == len(set(names)), 'window names must be unique'
    return s


if __name__ == '__main__':
    for s in (more_values(triplex(), True), more_values(walkup(), False)):
        json.dump(s, open(s['name'] + '.json', 'w', encoding='utf-8'), indent=1, ensure_ascii=False)
        print(s['name'], len(s['walls']), 'walls', len(s['rooms']), 'rooms', len(s['windows']), 'windows', len(s['doors']), 'doors', len(s['alarms']), 'alarms')
