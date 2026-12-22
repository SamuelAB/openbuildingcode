#!/usr/bin/env python3
"""Builds SampleHouse.ifc: a two-storey house with a basement, to Canadian Part 9 (NBC 2020) dimensions,
as a sample model for the Open Building Code house checker (check.html).

Built without Revit, with IfcOpenShell. Every element carries:
  - the standard IFC4 property sets the checker reads (Pset_StairFlightCommon, Pset_RailingCommon, IfcSensor SMOKESENSOR...)
  - an OpenBuildingCode property set (fact names and units from data/code/facts.json) for facts IFC has no place for
  - an OpenBEP property set using OpenBEP's parameter names (OpenBEP_IFC_PropertySets_v0.1), as the Revit exporter would write it

Units: millimetres. Footprint 10 m x 8 m. Basement floor -2600, ground 0, second 2800, roof 5400.

Run: python make_house.py   (needs ifcopenshell 0.8+)
"""
import os
import sys
import re
import ifcopenshell
import ifcopenshell.api as api
import ifcopenshell.guid

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, '..', 'data', 'examples', 'sample-house-openbep.ifc')

LX, LY = 10000, 8000          # footprint, outside faces
EXT, INT = 200, 100           # wall thicknesses
SLAB = 200                    # floor assembly depth (sits under each storey's elevation)
LEVELS = [('B', 'Basement', -2600, 2600), ('G', 'Ground floor', 0, 2800), ('U', 'Second floor', 2800, 2600)]
ROOF_ELEV = 5400

f = ifcopenshell.file(schema='IFC4')
proj = api.run('root.create_entity', f, ifc_class='IfcProject', name='Sample house (Part 9)')
api.run('unit.assign_unit', f)  # millimetres
ctx = api.run('context.add_context', f, context_type='Model')
body = api.run('context.add_context', f, context_type='Model', context_identifier='Body', target_view='MODEL_VIEW', parent=ctx)


# ---------- helpers ----------
def P(*c):
    return f.createIfcCartesianPoint(tuple(float(v) for v in c))


def D(*c):
    return f.createIfcDirection(tuple(float(v) for v in c))


def place(prod, x, y, z, rel=None):
    ax = f.createIfcAxis2Placement3D(P(x, y, z), D(0, 0, 1), D(1, 0, 0))
    prod.ObjectPlacement = f.createIfcLocalPlacement(rel.ObjectPlacement if rel else None, ax)


def boxsolid(dx, dy, dz, x=0, y=0, z=0):
    prof = f.createIfcRectangleProfileDef('AREA', None, f.createIfcAxis2Placement2D(P(dx / 2., dy / 2.), None), float(dx), float(dy))
    return f.createIfcExtrudedAreaSolid(prof, f.createIfcAxis2Placement3D(P(x, y, z), None, None), D(0, 0, 1), float(dz))


def xzsolid(pts, y, thick):
    """A plate drawn in the XZ plane (pts are (x, z)), thick in Y, centred on y."""
    poly = f.createIfcPolyline([f.createIfcCartesianPoint((float(a), float(b))) for a, b in pts + [pts[0]]])
    prof = f.createIfcArbitraryClosedProfileDef('AREA', None, poly)
    # local X = global X, local Y = global Z, local Z (extrusion) = -global Y
    pos = f.createIfcAxis2Placement3D(P(0, y + thick / 2., 0), D(0, -1, 0), D(1, 0, 0))
    return f.createIfcExtrudedAreaSolid(prof, pos, D(0, 0, 1), float(thick))


def shape(prod, solids):
    rep = f.createIfcShapeRepresentation(body, 'Body', 'SweptSolid', solids)
    prod.Representation = f.createIfcProductDefinitionShape(None, None, [rep])


def box(prod, dx, dy, dz):
    shape(prod, [boxsolid(dx, dy, dz)])


def props(prod, name, d):
    p = api.run('pset.add_pset', f, product=prod, name=name)
    api.run('pset.edit_pset', f, pset=p, properties=d)


def qto(prod, name, d):
    q = api.run('pset.add_qto', f, product=prod, name=name)
    api.run('pset.edit_qto', f, qto=q, properties=d)


def contain(prod, where):
    api.run('spatial.assign_container', f, relating_structure=where, products=[prod])


def entity(cls, name, **kw):
    return api.run('root.create_entity', f, ifc_class=cls, name=name, **kw)


def opening(host, x, y, z, dx, dy, dz):
    """Cut a box-shaped void in host; x, y, z are in host's local coordinates."""
    o = entity('IfcOpeningElement', 'Opening')
    place(o, x, y, z, host)
    box(o, dx, dy, dz)
    api.run('feature.add_feature', f, feature=o, element=host)
    return o


# ---------- site, building, storeys ----------
site = entity('IfcSite', 'Sample lot')
bldg = entity('IfcBuilding', 'Sample house')
api.run('aggregate.assign_object', f, relating_object=proj, products=[site])
api.run('aggregate.assign_object', f, relating_object=site, products=[bldg])
place(site, 0, 0, 0)
place(bldg, 0, 0, 0, site)
props(bldg, 'Pset_BuildingCommon', {'OccupancyType': 'Residential: single house', 'NumberOfStoreys': 2,
                                     'GrossPlannedArea': LX * LY / 1e6, 'SprinklerProtection': False})
props(bldg, 'OpenBuildingCode', {'group': 'C', 'is_house': True, 'secondary_suite': False, 'storeys': 2,
                                  'building_area': LX * LY / 1e6, 'off_grid': False})
props(bldg, 'OpenBEP', {'OB_Code_MajorOccupancy': 'C', 'OB_Code_Sprinklered': False, 'Description': 'Detached house, two storeys and basement, NBC 2020 Part 9'})

storey, height = {}, {}
for key, name, elev, h in LEVELS + [('R', 'Roof', ROOF_ELEV, 0)]:
    s = entity('IfcBuildingStorey', name)
    s.Elevation = float(elev)
    place(s, 0, 0, elev, bldg)
    api.run('aggregate.assign_object', f, relating_object=bldg, products=[s])
    storey[key], height[key] = s, h

# ---------- slabs and roof ----------
slabs = {}
for key, name, thick in [('B', 'Basement slab on grade', 100), ('G', 'Ground floor assembly', SLAB), ('U', 'Second floor assembly', SLAB)]:
    sl = entity('IfcSlab', name, predefined_type='BASESLAB' if key == 'B' else 'FLOOR')
    place(sl, 0, 0, -thick, storey[key])
    box(sl, LX, LY, thick)
    contain(sl, storey[key])
    props(sl, 'Pset_SlabCommon', {'IsExternal': key == 'B', 'LoadBearing': True, 'Combustible': key != 'B'})
    props(sl, 'OpenBEP', {'Assembly Code': 'A1030' if key == 'B' else 'B1010', 'Type Mark': 'F1' if key == 'B' else 'F2',
                          'Default Thickness': float(thick),
                          'Structure': '100 concrete slab / 150 crushed stone' if key == 'B' else '19 subfloor / 241 wood I-joist @ 400 / 16 GWB',
                          'Fire Rating': 'None', 'OB_Assembly_FireCompartmentBoundary': False, 'Area': LX * LY / 1e6})
    slabs[key] = sl

roof = entity('IfcSlab', 'Roof', predefined_type='ROOF')
place(roof, -300, -300, 0, storey['R'])
box(roof, LX + 600, LY + 600, 300)
contain(roof, storey['R'])
props(roof, 'Pset_SlabCommon', {'IsExternal': True, 'LoadBearing': True, 'PitchAngle': 1.0})
props(roof, 'OpenBEP', {'Assembly Code': 'B3010', 'Type Mark': 'R1', 'Structure': 'Membrane / 200 insulation / 19 sheathing / wood trusses @ 600',
                        'OB_Roof_MembraneSystem': '2-ply SBS modified bitumen', 'Thermal Resistance (R) - analytical properties': 8.7,
                        'Area': (LX + 600) * (LY + 600) / 1e6})

# ---------- walls ----------
def wall(name, key, x, y, dx, dy, external):
    w = entity('IfcWall', name, predefined_type='SOLIDWALL' if external else 'PARTITIONING')
    place(w, x, y, 0, storey[key])
    box(w, dx, dy, height[key])
    contain(w, storey[key])
    props(w, 'Pset_WallCommon', {'IsExternal': external, 'LoadBearing': external, 'Combustible': not (external and key == 'B')})
    if external:
        props(w, 'OpenBEP', {'Assembly Code': 'A2020' if key == 'B' else 'B2010', 'Type Mark': 'W1' if key == 'B' else 'W2',
                             'Width': float(EXT), 'Fire Rating': 'None',
                             'Structure': '200 cast-in-place concrete foundation wall' if key == 'B'
                             else '16 GWB / 140 wood stud @ 400 + batt / 11 OSB / air barrier / siding',
                             'OB_Assembly_CombustibleConstruction': key != 'B', 'Area': max(dx, dy) * height[key] / 1e6})
    else:
        props(w, 'OpenBEP', {'Assembly Code': 'C1010', 'Type Mark': 'P1', 'Width': float(INT), 'Fire Rating': 'None',
                             'Structure': '13 GWB / 89 wood stud @ 400 / 13 GWB', 'OB_Assembly_CombustibleConstruction': True,
                             'Area': max(dx, dy) * height[key] / 1e6})
    return w


ext = {}
for key, *_ in LEVELS:
    ext[key, 'S'] = wall('Exterior wall, south', key, 0, 0, LX, EXT, True)
    ext[key, 'N'] = wall('Exterior wall, north', key, 0, LY - EXT, LX, EXT, True)
    ext[key, 'W'] = wall('Exterior wall, west', key, 0, EXT, EXT, LY - 2 * EXT, True)
    ext[key, 'E'] = wall('Exterior wall, east', key, LX - EXT, EXT, EXT, LY - 2 * EXT, True)

# Every storey has a central hall (y 3200-5200) with rooms north and south of it.
# interior partitions: (storey, x, y, dx, dy)
partitions = [
    ('B', EXT, 3200 - INT, LX - 2 * EXT, INT), ('B', EXT, 5200, LX - 2 * EXT, INT), ('B', 5000, EXT, INT, 3200 - INT - EXT),
    ('G', EXT, 3200 - INT, LX - 2 * EXT, INT), ('G', 6000, 5200 + INT, INT, LY - 5200 - INT - EXT), ('G', 6500, EXT, INT, 3200 - INT - EXT),
    ('U', EXT, 3200 - INT, LX - 2 * EXT, INT), ('U', EXT, 5200, LX - 2 * EXT, INT), ('U', 5000, 5200 + INT, INT, LY - 5200 - INT - EXT),
    ('U', 4000, EXT, INT, 3200 - INT - EXT), ('U', 6500, EXT, INT, 3200 - INT - EXT),
    ('G', EXT, 5200, 4200 - EXT, INT),   # wall behind the main stair, between the stair and the living room
]
part = {}
for i, (key, x, y, dx, dy) in enumerate(partitions):
    part[i] = (wall('Partition %d' % (i + 1), key, x, y, dx, dy, False), x, y)

# ---------- rooms ----------
# (storey, number, name, x, y, dx, dy): inside faces of walls
I0, IN = EXT, LY - EXT
rooms = [
    ('B', 'B01', 'Recreation room', EXT, 5200 + INT, LX - 2 * EXT, IN - 5200 - INT),
    ('B', 'B02', 'Basement hall', EXT, 3200, LX - 2 * EXT, 2000),
    ('B', 'B03', 'Mechanical room', EXT, I0, 5000 - EXT, 3200 - INT - EXT),
    ('B', 'B04', 'Storage', 5000 + INT, I0, LX - EXT - 5000 - INT, 3200 - INT - EXT),
    ('G', '101', 'Living room', EXT, 5200, 6000 - EXT, IN - 5200),
    ('G', '102', 'Kitchen', 6000 + INT, 5200, LX - EXT - 6000 - INT, IN - 5200),
    ('G', '103', 'Entry hall', EXT, 3200, LX - 2 * EXT, 2000),
    ('G', '104', 'Dining room', EXT, I0, 6500 - EXT, 3200 - INT - EXT),
    ('G', '105', 'Mudroom', 6500 + INT, I0, LX - EXT - 6500 - INT, 3200 - INT - EXT),
    ('U', '201', 'Bedroom 1', EXT, 5200 + INT, 5000 - EXT, IN - 5200 - INT),
    ('U', '202', 'Bedroom 2', 5000 + INT, 5200 + INT, LX - EXT - 5000 - INT, IN - 5200 - INT),
    ('U', '203', 'Upper hall', EXT, 3200, LX - 2 * EXT, 2000),
    ('U', '204', 'Bedroom 3', EXT, I0, 4000 - EXT, 3200 - INT - EXT),
    ('U', '205', 'Bathroom', 4000 + INT, I0, 6500 - 4000 - INT, 3200 - INT - EXT),
    ('U', '206', 'Bedroom 4', 6500 + INT, I0, LX - EXT - 6500 - INT, 3200 - INT - EXT),
]
ROOM_USE = {'Recreation room': 'LIVING', 'Basement hall': 'CIRCULATION', 'Mechanical room': 'MECHANICAL', 'Storage': 'STORAGE',
            'Living room': 'LIVING', 'Kitchen': 'KITCHEN', 'Entry hall': 'CIRCULATION', 'Dining room': 'DINING', 'Mudroom': 'CIRCULATION',
            'Bedroom 1': 'BEDROOM', 'Bedroom 2': 'BEDROOM', 'Upper hall': 'CIRCULATION', 'Bedroom 3': 'BEDROOM', 'Bathroom': 'BATHROOM',
            'Bedroom 4': 'BEDROOM'}
OCCUPANTS = {'Bedroom 1': 2, 'Bedroom 2': 1, 'Bedroom 3': 1, 'Bedroom 4': 1}   # five people at night
space, geom = {}, {}
for key, num, name, x, y, dx, dy in rooms:
    sp = entity('IfcSpace', num)
    sp.LongName = name
    place(sp, x, y, 0, storey[key])
    h = height[key]
    box(sp, dx, dy, h)
    api.run('aggregate.assign_object', f, relating_object=storey[key], products=[sp])
    area = round(dx * dy / 1e6, 2)
    qto(sp, 'Qto_SpaceBaseQuantities', {'Height': float(h), 'NetFloorArea': area, 'NetVolume': round(area * h / 1000, 2)})
    props(sp, 'Pset_SpaceCommon', {'IsExternal': False, 'Reference': num})
    use = ROOM_USE[name]
    props(sp, 'OpenBEP', {'Name': name, 'Number': num, 'Area': area, 'Unbounded Height': float(h),
                          'Department': {'B': 'Basement', 'G': 'Living', 'U': 'Sleeping'}[key], 'OB_Code_MajorOccupancy': 'C', 'OB_Code_Sprinklered': False,
                          # proposed OpenBEP parameters for smoke and escape simulation (not yet in the OpenBEP list)
                          'OB_Room_Use': use, 'OB_Room_Sleeping': use == 'BEDROOM', 'OB_Room_OccupantLoad': OCCUPANTS.get(name, 0)})
    space[name], geom[name] = sp, (key, x, y, dx, dy)


# ---------- stairs ----------
def stair(name, mark, key, x, y, rise, n, run, nosing, width, headroom, guard_gap, flip=False):
    """Straight flight rising along +x from (x, y) on storey key; wall side at y, open side (guard) at y + width.
    With flip, the wall side is at y + width and the open side at y."""
    s = entity('IfcStair', name, predefined_type='STRAIGHT_RUN_STAIR')
    s.Tag = mark
    place(s, x, y, 0, storey[key])
    contain(s, storey[key])
    total = rise * n
    props(s, 'Pset_StairCommon', {'IsExternal': False, 'FireExit': False, 'NumberOfRiser': n, 'NumberOfTreads': n - 1,
                                  'RiserHeight': rise, 'TreadLength': float(run), 'NosingLength': float(nosing),
                                  'RequiredHeadroom': float(headroom), 'HasNonSkidSurface': True, 'HandicapAccessible': False})
    props(s, 'OpenBEP', {'Mark': mark, 'Assembly Code': 'C2010', 'Type Mark': 'ST1', 'Description': 'Private stair, wood, closed risers',
                         'Actual Number of Risers': float(n), 'Actual Riser Height': rise, 'Actual Tread Depth': float(run),
                         'Actual Run Width': float(width), 'OB_Stair_Headroom': float(headroom), 'OB_Stair_PartOfExit': False,
                         'OB_Stair_NonSlipSurface': True, 'OB_Element_BarrierFree': False, 'Fire Rating': 'None'})
    fl = entity('IfcStairFlight', name + ' flight', predefined_type='STRAIGHT')
    place(fl, 0, 0, 0, s)
    # one solid per tread: tread i (0-based) spans x run*i .. run*(i+1), top at rise*(i+1); the last riser lands on the floor above
    shape(fl, [boxsolid(run, width, rise * (i + 1), x=run * i) for i in range(n - 1)])
    api.run('aggregate.assign_object', f, relating_object=s, products=[fl])
    props(fl, 'Pset_StairFlightCommon', {'NumberOfRiser': n, 'NumberOfTreads': n - 1, 'RiserHeight': rise,
                                         'TreadLength': float(run), 'NosingLength': float(nosing), 'Headroom': float(headroom)})
    props(fl, 'OpenBuildingCode', {'stair_width': float(width), 'headroom': float(headroom), 'drop': total,
                                   'rise_diff_adjacent': 0.0, 'rise_diff_flight': 0.0, 'run_diff_adjacent': 0.0, 'run_diff_flight': 0.0})
    props(fl, 'OpenBEP', {'Mark': mark + '-1', 'Actual Number of Risers': float(n), 'Actual Riser Height': rise,
                          'Actual Tread Depth': float(run), 'Actual Run Width': float(width), 'OB_Stair_Headroom': float(headroom)})
    L = run * (n - 1)
    # handrail on the wall side, 900 above the nosing line
    hr = entity('IfcRailing', name + ' handrail', predefined_type='HANDRAIL')
    hr.Tag = mark + '-HR'
    place(hr, 0, 0, 0, s)
    shape(hr, [xzsolid([(0, rise + 860), (L, total + 860), (L, total + 900), (0, rise + 900)], width - 60 if flip else 60, 40)])
    props(hr, 'Pset_RailingCommon', {'Height': 900.0, 'IsExternal': False, 'Diameter': 38.0})
    props(hr, 'OpenBEP', {'Mark': mark + '-HR', 'Assembly Code': 'C2010', 'Type Mark': 'HR1', 'Railing Height': 900.0,
                          'OB_Handrail_Diameter': 38.0, 'OB_Guard_LoadLineHorizontal': 0.9, 'Length': round(((L ** 2 + (total - rise) ** 2) ** .5) / 1000, 2)})
    # guard on the open side, 900 above the nosing line, 95 mm max gap between balusters
    g = entity('IfcRailing', name + ' guard (open side)', predefined_type='GUARDRAIL')
    g.Tag = mark + '-G'
    place(g, 0, 0, 0, s)
    shape(g, [xzsolid([(0, rise), (L, total), (L, total + 900), (0, rise + 900)], 20 if flip else width - 20, 40)])
    props(g, 'Pset_RailingCommon', {'Height': 900.0, 'IsExternal': False})
    props(g, 'OpenBuildingCode', {'guard_gap': 95.0, 'drop': total})
    props(g, 'OpenBEP', {'Mark': mark + '-G', 'Assembly Code': 'C2010', 'Type Mark': 'G1', 'Railing Height': 900.0,
                         'OB_Guard_InfillType': 'Wood balusters at 95 mm clear', 'OB_Guard_LoadLineHorizontal': 0.75,
                         'Length': round(((L ** 2 + (total - rise) ** 2) ** .5) / 1000, 2)})
    api.run('aggregate.assign_object', f, relating_object=s, products=[hr, g])
    return s, L


R_B = round(2600 / 14, 1)   # 185.7: basement to ground, 14 risers
R_U = round(2800 / 15, 1)   # 186.7: ground to second, 15 risers
RUN, NOSING, WIDTH, HEAD = 255, 25, 1000, 2050
sb, LB = stair('Basement stair', 'ST-B', 'B', 300, 3200, R_B, 14, RUN, NOSING, WIDTH, HEAD, 95)
# the main stair runs along the north side of the hall, so every room on the south side keeps a door to the hall
su, LU = stair('Main stair', 'ST-1', 'G', 300, 4200, R_U, 15, RUN, NOSING, WIDTH, HEAD, 95, flip=True)

# stairwell openings in the floor above each flight, and guards around them on that floor
opening(slabs['G'], 300, 3200, -50, LB + RUN, WIDTH, SLAB + 100)
opening(slabs['U'], 300, 4200, -50, LU + RUN, WIDTH, SLAB + 100)


def floor_guard(name, mark, key, x, y, length, drop, room):
    g = entity('IfcRailing', name, predefined_type='GUARDRAIL')
    g.Tag = mark
    place(g, x, y, 0, storey[key])
    box(g, length, 40, 900)
    contain(g, space[room])
    props(g, 'Pset_RailingCommon', {'Height': 900.0, 'IsExternal': False})
    props(g, 'OpenBuildingCode', {'guard_gap': 95.0, 'drop': float(drop)})
    props(g, 'OpenBEP', {'Mark': mark, 'Assembly Code': 'C2010', 'Type Mark': 'G1', 'Railing Height': 900.0,
                         'OB_Guard_InfillType': 'Wood balusters at 95 mm clear', 'OB_Guard_LoadLineHorizontal': 0.75, 'Length': length / 1000.})


floor_guard('Guard at basement stair opening', 'G-101', 'G', 300, 3200 + WIDTH, LB + RUN, 2600, 'Entry hall')
floor_guard('Guard at main stair opening', 'G-201', 'U', 300, 4200 - 40, LU + RUN, 2800, 'Upper hall')

# ---------- windows ----------
# (room, wall side, x or y along the wall, width, height, sill, egress opening area m2 / min side mm or None)
windows = [
    ('Bedroom 1', 'N', 1800, 900, 1200, 900, (0.62, 760)), ('Bedroom 2', 'N', 7000, 900, 1200, 900, (0.62, 760)),
    ('Bedroom 3', 'S', 1500, 900, 1200, 900, (0.62, 760)), ('Bedroom 4', 'S', 7800, 900, 1200, 900, (0.62, 760)),
    ('Bedroom 4', 'E', 1200, 600, 1200, 900, None), ('Bathroom', 'S', 4900, 600, 600, 1400, None),
    ('Living room', 'N', 1200, 2400, 1500, 600, None), ('Living room', 'W', 6100, 1200, 1500, 600, None),
    ('Kitchen', 'N', 7300, 1500, 1000, 1100, None), ('Dining room', 'S', 2000, 1800, 1500, 600, None),
    ('Mudroom', 'E', 1500, 600, 1200, 900, None),
    ('Recreation room', 'N', 2000, 1200, 500, 1800, None), ('Recreation room', 'N', 7000, 1200, 500, 1800, None),
    ('Mechanical room', 'S', 2500, 900, 500, 1800, None),
]
wnum = {}
for room, side, along, w, h, sill, egress in windows:
    key = geom[room][0]
    host = ext[key, side]
    wnum[key] = wnum.get(key, 0) + 1
    mark = 'W-%s%02d' % ({'B': 'B', 'G': '1', 'U': '2'}[key], wnum[key])
    win = entity('IfcWindow', 'Window, ' + room, predefined_type='WINDOW')
    win.OverallWidth, win.OverallHeight, win.Tag = float(w), float(h), mark
    if side in 'NS':
        wx, wy, ox, oy, odx, ody = along, (0 if side == 'S' else LY - EXT), along, -10, w, EXT + 20
        frame = (w, EXT / 2, h, 0, EXT / 4)
    else:
        wx, wy, ox, oy, odx, ody = (0 if side == 'W' else LX - EXT), along, -10, along, EXT + 20, w
        frame = (EXT / 2, w, h, EXT / 4, 0)
    # window frame (in storey coordinates), and the hole it fills in the wall (in wall coordinates)
    place(win, wx, wy, sill, storey[key])
    fw, fd, fh, offx, offy = frame
    shape(win, [boxsolid(fw, fd, fh, x=offx, y=offy)])
    contain(win, space[room])
    o = opening(host, ox, oy if side in 'NS' else along - EXT, sill, odx, ody, h)
    api.run('feature.add_filling', f, opening=o, element=win)
    props(win, 'Pset_WindowCommon', {'IsExternal': True, 'ThermalTransmittance': 1.6, 'Infiltration': 0.3})
    d = {'Mark': mark, 'Assembly Code': 'B2020', 'Type Mark': 'WN-C' if egress else 'WN-F',
         'Description': 'Casement, egress hardware' if egress else ('Basement hopper' if key == 'B' else 'Fixed and awning'),
         'Width': float(w), 'Height': float(h), 'Sill Height': float(sill),
         'OB_Window_OperationPartitioning': 'SINGLE_PANEL', 'OB_Fenestration_GlazingMakeUp': '4 low-e / 16 argon / 4 clear',
         'Heat Transfer Coefficient (U) - analytical properties': 1.6, 'OB_Fenestration_AirInfiltrationRate': 0.3, 'OB_Fenestration_PerformanceClass': 'R-PG35'}
    props(win, 'OpenBEP', d)
    if egress:
        props(win, 'OpenBuildingCode', {'window_opening_area': egress[0], 'window_opening_min_side': float(egress[1]),
                                        'window_in_well': False})

# ---------- entry door ----------
door = entity('IfcDoor', 'Front door', predefined_type='DOOR')
door.OverallWidth, door.OverallHeight, door.Tag = 915., 2134., 'D-101'
place(door, 8000, 0, 0, storey['G'])
shape(door, [boxsolid(915, 50, 2134, y=EXT / 2 - 25)])
contain(door, storey['G'])
o = opening(ext['G', 'S'], 8000, -10, 0, 915, EXT + 20, 2134)
api.run('feature.add_filling', f, opening=o, element=door)
props(door, 'Pset_DoorCommon', {'IsExternal': True, 'FireExit': True, 'ThermalTransmittance': 1.9})
props(door, 'OpenBEP', {'Mark': 'D-101', 'Assembly Code': 'B2030', 'Type Mark': 'DR-E', 'Width': 915.0, 'Height': 2134.0,
                        'OB_Door_OperationType': 'SINGLE_SWING_LEFT', 'OB_Door_FireExit': True, 'OB_Door_LeafMaterial': 'Insulated steel',
                        'From Room: Name': 'Mudroom', 'To Room: Name': '', 'OB_Door_WidthClear': 865.0, 'OB_Valve_NormallyOpen': False})

# ---------- interior doors ----------
# (mark, partition index, distance along the wall from the storey origin, room, hall, width)
# Every room has a door to its hall. The living room and kitchen are open to the entry hall and have none.
idoors = [
    ('D-B01', 1, 4500, 'Recreation room', 'Basement hall', 810), ('D-B02', 0, 4100, 'Mechanical room', 'Basement hall', 810),
    ('D-B03', 0, 6000, 'Storage', 'Basement hall', 810),
    ('D-102', 3, 4500, 'Dining room', 'Entry hall', 860), ('D-103', 3, 7000, 'Mudroom', 'Entry hall', 860),
    ('D-201', 7, 4170, 'Bedroom 1', 'Upper hall', 810), ('D-202', 7, 5600, 'Bedroom 2', 'Upper hall', 810),
    ('D-203', 6, 2500, 'Bedroom 3', 'Upper hall', 810), ('D-204', 6, 5000, 'Bathroom', 'Upper hall', 760),
    ('D-205', 6, 7500, 'Bedroom 4', 'Upper hall', 810),
]
for mark, pi, along, room, hall, w in idoors:
    host, px, py = part[pi]
    key = geom[room][0]
    d = entity('IfcDoor', 'Door, ' + room, predefined_type='DOOR')
    d.OverallWidth, d.OverallHeight, d.Tag = float(w), 2032., mark
    place(d, along, py, 0, storey[key])
    shape(d, [boxsolid(w, 40, 2032, y=INT / 2 - 20)])
    contain(d, storey[key])
    o = opening(host, along - px, -10, 0, w, INT + 20, 2032)
    api.run('feature.add_filling', f, opening=o, element=d)
    props(d, 'Pset_DoorCommon', {'IsExternal': False, 'FireExit': False, 'SelfClosing': False, 'SmokeStop': False})
    props(d, 'OpenBEP', {'Mark': mark, 'Assembly Code': 'C1020', 'Type Mark': 'DR-I', 'Width': float(w), 'Height': 2032.0,
                         'OB_Door_OperationType': 'SINGLE_SWING_LEFT', 'OB_Door_FireExit': False, 'OB_Door_SelfClosing': False, 'OB_Door_SmokeStop': False,
                         'OB_Door_LeafMaterial': 'Hollow-core wood', 'From Room: Name': room, 'To Room: Name': hall,
                         # proposed OpenBEP parameters (not yet in the OpenBEP list)
                         'OB_Door_WidthClear': float(w - 50), 'OB_Valve_NormallyOpen': True})

# ---------- smoke alarms ----------
alarm_rooms = ['Bedroom 1', 'Bedroom 2', 'Bedroom 3', 'Bedroom 4', 'Upper hall', 'Entry hall', 'Basement hall', 'Recreation room']
alarms = []
for i, r in enumerate(alarm_rooms):
    key, x, y, dx, dy = geom[r]
    mark = 'SA-%02d' % (i + 1)
    a = entity('IfcSensor', 'Smoke alarm, ' + r, predefined_type='SMOKESENSOR')
    a.Tag = mark
    # centre of the ceiling (halls: past the stair opening, toward the bedrooms)
    ax, ay = (dx / 2, dy / 2) if 'hall' not in r.lower() else (dx * 0.45, dy * 0.75)
    place(a, ax - 60, ay - 60, height[key] - 50, space[r])
    box(a, 120, 120, 50)
    contain(a, space[r])
    props(a, 'OpenBuildingCode', {'listed_standard': 'CAN/ULC-S531', 'hardwired': True, 'battery_backup': True,
                                  'interconnected': True, 'on_ceiling': True})
    props(a, 'OpenBEP', {'Mark': mark, 'Assembly Code': 'D5030', 'Type Mark': 'SA1',
                         'Description': 'Photoelectric smoke alarm, 120 V with battery backup, interconnected',
                         'OB_FireAlarm_Listing': 'CAN/ULC-S531', 'OB_Equipment_EmergencyPower': False,
                         'Elevation from Level': float(height[key] - 50), 'Manufacturer': 'Generic', 'Model': 'Hardwired photoelectric'})
    alarms.append(a)
sysm = entity('IfcDistributionSystem', 'Interconnected smoke alarms', predefined_type='FIREPROTECTION')
api.run('group.assign_group', f, group=sysm, products=alarms)

# ---------- write, with stable ids ----------
for i, e in enumerate(f.by_type('IfcRoot')):
    e.GlobalId = ifcopenshell.guid.compress('%032x' % (0x5a3e0000000000000000000000000000 + i * 7919))
f.write(OUT)
txt = open(OUT, encoding='utf-8').read()
txt = re.sub(r"FILE_NAME\('([^']*)','[^']*'", r"FILE_NAME('\1','2026-12-14T00:00:00'", txt)
open(OUT, 'w', encoding='utf-8').write(txt)
print(OUT, len(f.by_type('IfcRoot')), 'objects')
