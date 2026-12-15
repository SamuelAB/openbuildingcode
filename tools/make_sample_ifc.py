#!/usr/bin/env python3
"""Builds the two sample house models used by check.html (Check a house):

  data/examples/sample-house.ifc           a two-storey house with a basement that meets the encoded rules
  data/examples/sample-house-mistakes.ifc  the same house with common mistakes (steep stair, low guard, missing smoke alarms...)

The models are IFC4 (the open file format for building models, ISO 16739), with simple box shapes so they
open in any IFC viewer. Facts that IFC has a standard place for use the standard property sets
(Pset_StairFlightCommon, Pset_RailingCommon, IfcSensor SMOKESENSOR, Qto_SpaceBaseQuantities...).
Facts IFC has no place for go in a property set named OpenBuildingCode whose property names are the
fact names in data/code/facts.json.

Run: pip install ifcopenshell && python3 tools/make_sample_ifc.py
"""
import os
import ifcopenshell
import ifcopenshell.api as api
import ifcopenshell.guid

ROOT = os.path.join(os.path.dirname(__file__), '..')
H = 2660  # floor to floor, mm (14 risers of 190 mm)


def build(mistakes):
    f = ifcopenshell.file(schema='IFC4')
    proj = api.run('root.create_entity', f, ifc_class='IfcProject', name='Open Building Code sample house')
    api.run('unit.assign_unit', f)  # millimetres
    ctx = api.run('context.add_context', f, context_type='Model')
    body = api.run('context.add_context', f, context_type='Model', context_identifier='Body', target_view='MODEL_VIEW', parent=ctx)
    site = api.run('root.create_entity', f, ifc_class='IfcSite', name='Sample lot')
    bldg = api.run('root.create_entity', f, ifc_class='IfcBuilding', name='Sample house' + (' (with mistakes)' if mistakes else ''))
    api.run('aggregate.assign_object', f, relating_object=proj, products=[site])
    api.run('aggregate.assign_object', f, relating_object=site, products=[bldg])
    pset = api.run('pset.add_pset', f, product=bldg, name='Pset_BuildingCommon')
    api.run('pset.edit_pset', f, pset=pset, properties={'OccupancyType': 'Residential: single house', 'NumberOfStoreys': 2, 'GrossPlannedArea': 80.0, 'SprinklerProtection': False})
    obc = api.run('pset.add_pset', f, product=bldg, name='OpenBuildingCode')
    api.run('pset.edit_pset', f, pset=obc, properties={'group': 'C', 'is_house': True, 'building_area': 80.0})

    def place(prod, x, y, z, rel=None):
        loc = f.createIfcCartesianPoint((float(x), float(y), float(z)))
        ax = f.createIfcAxis2Placement3D(loc, f.createIfcDirection((0., 0., 1.)), f.createIfcDirection((1., 0., 0.)))
        prod.ObjectPlacement = f.createIfcLocalPlacement(rel.ObjectPlacement if rel else None, ax)

    def box(prod, dx, dy, dz):
        prof = f.createIfcRectangleProfileDef('AREA', None, f.createIfcAxis2Placement2D(f.createIfcCartesianPoint((dx / 2., dy / 2.)), None), float(dx), float(dy))
        solid = f.createIfcExtrudedAreaSolid(prof, f.createIfcAxis2Placement3D(f.createIfcCartesianPoint((0., 0., 0.)), None, None), f.createIfcDirection((0., 0., 1.)), float(dz))
        rep = f.createIfcShapeRepresentation(body, 'Body', 'SweptSolid', [solid])
        prod.Representation = f.createIfcProductDefinitionShape(None, None, [rep])

    def props(prod, name, d):
        p = api.run('pset.add_pset', f, product=prod, name=name)
        api.run('pset.edit_pset', f, pset=p, properties=d)

    def qto(prod, name, d):
        q = api.run('pset.add_qto', f, product=prod, name=name)
        api.run('pset.edit_qto', f, qto=q, properties=d)

    place(site, 0, 0, 0)
    place(bldg, 0, 0, 0, site)
    storeys = {}
    for key, name, elev in [('B', 'Basement', -H), ('G', 'Ground floor', 0), ('U', 'Upper floor', H)]:
        s = api.run('root.create_entity', f, ifc_class='IfcBuildingStorey', name=name)
        s.Elevation = float(elev)
        place(s, 0, 0, elev, bldg)
        api.run('aggregate.assign_object', f, relating_object=bldg, products=[s])
        storeys[key] = s

    HW = 800 if mistakes else 1500
    # rooms: (storey, name, x, y, dx, dy)
    rooms = [
        ('B', 'Recreation room', 0, 0, 6000, 5000), ('B', 'Bedroom 4', 0, 5000, 4000, 3000), ('B', 'Utility room', 6000, 0, 4000, 4000), ('B', 'Basement hall', 4000, 4000, 6000, 4000),
        ('G', 'Living room', 0, 0, 6000, 5000), ('G', 'Kitchen', 6000, 0, 4000, 5000), ('G', 'Entry hall', 0, 5000, 10000, 3000),
        ('U', 'Bedroom 1', 0, 0, 4500, 4000), ('U', 'Bedroom 2', 4500, 0, 3000, 4000), ('U', 'Bedroom 3', 7500, 0, 2500, 4000),
        # the upper hallway is 1 500 mm wide, or 800 mm in the house with mistakes (the rule asks for 860 mm)
        ('U', 'Hallway', 0, 4000, 10000, HW), ('U', 'Bathroom', 7000, 4000 + HW, 3000, 4000 - HW), ('U', 'Stair landing', 0, 4000 + HW, 7000, 4000 - HW),
    ]
    space, size = {}, {}
    for st, name, x, y, dx, dy in rooms:
        sp = api.run('root.create_entity', f, ifc_class='IfcSpace', name=name.split(' ')[0][:3].upper() + str(len(space) + 1))
        sp.LongName = name
        place(sp, x, y, 0, storeys[st])
        box(sp, dx, dy, H - 300)
        api.run('aggregate.assign_object', f, relating_object=storeys[st], products=[sp])
        # ceiling 2 400 mm; in the house with mistakes the basement bedroom has 2 050 mm (the rule asks for 2 100 mm)
        qto(sp, 'Qto_SpaceBaseQuantities', {'Height': float(H - 300), 'FinishCeilingHeight': 2050. if mistakes and name == 'Bedroom 4' else float(H - 300), 'NetFloorArea': dx * dy / 1e6})
        space[name] = sp
        size[name] = (dx, dy)

    def contain(prod, where):
        api.run('spatial.assign_container', f, relating_structure=where, products=[prod])

    def stair(name, st, x, y, rise, n, run, nosing, width, headroom, handrail, guard, gap):
        s = api.run('root.create_entity', f, ifc_class='IfcStair', name=name, predefined_type='STRAIGHT_RUN_STAIR')
        place(s, x, y, 0, storeys[st])
        contain(s, storeys[st])
        props(s, 'Pset_StairCommon', {'IsExternal': False, 'FireExit': False})
        fl = api.run('root.create_entity', f, ifc_class='IfcStairFlight', name=name + ' flight', predefined_type='STRAIGHT')
        place(fl, 0, 0, 0, s)
        box(fl, run * (n - 1), width, rise * n)
        api.run('aggregate.assign_object', f, relating_object=s, products=[fl])
        props(fl, 'Pset_StairFlightCommon', {'NumberOfRiser': n, 'NumberOfTreads': n - 1, 'RiserHeight': float(rise), 'TreadLength': float(run), 'NosingLength': float(nosing)})
        props(fl, 'OpenBuildingCode', {'stair_width': float(width), 'headroom': float(headroom), 'drop': 0.0 if not guard else float(rise * n), 'rise_diff_adjacent': 0.0, 'rise_diff_flight': 0.0, 'run_diff_adjacent': 0.0, 'run_diff_flight': 0.0})
        parts = []
        hr = api.run('root.create_entity', f, ifc_class='IfcRailing', name=name + ' handrail', predefined_type='HANDRAIL')
        place(hr, 0, 0, 0, s)
        box(hr, run * (n - 1), 50, rise * n + handrail)
        props(hr, 'Pset_RailingCommon', {'Height': float(handrail), 'IsExternal': False})
        parts.append(hr)
        if guard:
            g = api.run('root.create_entity', f, ifc_class='IfcRailing', name=name + ' guard (open side)', predefined_type='GUARDRAIL')
            place(g, 0, width, 0, s)
            box(g, run * (n - 1), 50, rise * n + guard)
            props(g, 'Pset_RailingCommon', {'Height': float(guard), 'IsExternal': False})
            props(g, 'OpenBuildingCode', {'guard_gap': float(gap), 'drop': float(rise * n)})
            parts.append(g)
        api.run('aggregate.assign_object', f, relating_object=s, products=parts)
        return s

    # Basement stair: closed between walls (no guard). Main stair: open on one side, with a guard.
    stair('Basement stair', 'B', 4200, 7000, 190, 14, 260, 25, 900, 1980, 900, None, None)
    stair('Main stair', 'G', 500, 5300,
          205 if mistakes else 190, 13 if mistakes else 14, 240 if mistakes else 260, 25,
          900 if not mistakes else 840, 2000, 900 if not mistakes else 1100, 900, 95 if not mistakes else 120)

    # Guard along the upper landing, beside the stair opening.
    g = api.run('root.create_entity', f, ifc_class='IfcRailing', name='Landing guard', predefined_type='GUARDRAIL')
    place(g, 500, 5500, 0, storeys['U'])
    box(g, 3500, 50, 850 if mistakes else 900)
    contain(g, space['Stair landing'])
    props(g, 'Pset_RailingCommon', {'Height': 850.0 if mistakes else 900.0, 'IsExternal': False})
    props(g, 'OpenBuildingCode', {'guard_gap': 95.0, 'drop': float(H)})

    # Smoke alarms (IfcSensor, type SMOKESENSOR), on the ceiling of each room listed.
    alarm_rooms = ['Recreation room', 'Bedroom 4', 'Basement hall', 'Entry hall', 'Bedroom 1', 'Bedroom 2', 'Bedroom 3', 'Hallway']
    if mistakes:
        alarm_rooms.remove('Bedroom 3')      # no alarm in one bedroom
        alarm_rooms.remove('Recreation room')  # and none anywhere in the basement
        alarm_rooms.remove('Bedroom 4')
        alarm_rooms.remove('Basement hall')
    alarms = []
    for r in alarm_rooms:
        sp = space[r]
        a = api.run('root.create_entity', f, ifc_class='IfcSensor', name='Smoke alarm, ' + r, predefined_type='SMOKESENSOR')
        dx, dy = size[r]
        place(a, dx / 2, dy / 2 + min(600, dy / 4), H - 300 - 60, sp)  # centre of the ceiling, just above the room name
        box(a, 120, 120, 50)
        contain(a, sp)
        props(a, 'OpenBuildingCode', {'listed_standard': 'CAN/ULC-S531', 'hardwired': True, 'battery_backup': not mistakes, **({'interconnected': False} if mistakes else {})})
        alarms.append(a)
    # Interconnection: alarms that share one fire alarm system sound together.
    if not mistakes:
        sysm = api.run('root.create_entity', f, ifc_class='IfcDistributionSystem', name='Interconnected smoke alarms', predefined_type='FIREPROTECTION')
        api.run('group.assign_group', f, group=sysm, products=alarms)

    # Doors: (storey, name, x, y, along, width, height). 'along' is the wall direction: 'x' or 'y'. The checker finds the
    # rooms on each side of a door from its position, so a door on a room's edge with nothing beyond is an outside door.
    def door(st, name, x, y, along, width, height=2030):
        d = api.run('root.create_entity', f, ifc_class='IfcDoor', name=name)
        d.OverallWidth, d.OverallHeight = float(width), float(height)
        loc = f.createIfcCartesianPoint((float(x), float(y), 0.))
        ax = f.createIfcAxis2Placement3D(loc, f.createIfcDirection((0., 0., 1.)), f.createIfcDirection((1., 0., 0.) if along == 'x' else (0., 1., 0.)))
        d.ObjectPlacement = f.createIfcLocalPlacement(storeys[st].ObjectPlacement, ax)
        box(d, width, 40, height)
        contain(d, storeys[st])
        props(d, 'Pset_DoorCommon', {'IsExternal': name == 'Front door'})
        return d
    door('G', 'Front door', 4000, 8000, 'x', 760 if mistakes else 915)      # the main entrance needs 810 mm
    door('G', 'Living room door', 2500, 5000, 'x', 810)
    door('G', 'Kitchen door', 7500, 5000, 'x', 810)
    door('U', 'Bedroom 1 door', 2000, 4000, 'x', 760)
    door('U', 'Bedroom 2 door', 5500, 4000, 'x', 710 if mistakes else 760)   # rooms need 760 mm
    door('U', 'Bedroom 3 door', 8200, 4000, 'x', 760)
    door('U', 'Bathroom door', 8000, 4000 + HW, 'x', 710)                   # bathrooms may have 610 mm
    door('B', 'Bedroom 4 door', 4000, 6000, 'y', 760)
    door('B', 'Utility room door', 7500, 4000, 'x', 810)

    # Bedroom windows, contained in the bedroom they serve.
    for r, area, side, well in [('Bedroom 1', 0.45, 450, None), ('Bedroom 2', 0.45, 450, None), ('Bedroom 3', 0.45, 450, None),
                                ('Bedroom 4', 0.30 if mistakes else 0.40, 400, 800)]:
        w = api.run('root.create_entity', f, ifc_class='IfcWindow', name='Window, ' + r, predefined_type='WINDOW')
        w.OverallWidth, w.OverallHeight = 900., 1000.
        place(w, 1000, 0, 900, space[r])
        box(w, 900, 100, 1000)
        contain(w, space[r])
        d = {'window_opening_area': area, 'window_opening_min_side': float(side)}
        if well:
            d['window_well_clearance'] = float(well)
        props(w, 'OpenBuildingCode', d)
    return f


if __name__ == '__main__':
    for mistakes, name in [(False, 'sample-house.ifc'), (True, 'sample-house-mistakes.ifc')]:
        f = build(mistakes)
        # stable GlobalIds so the report id does not change from one build to the next
        for i, e in enumerate(f.by_type('IfcRoot')):
            e.GlobalId = ifcopenshell.guid.compress(('%032x' % (0x0b0c0000000000000000000000000000 + i * 7919 + (1 if mistakes else 0) * 104729)))
        out = os.path.join(ROOT, 'data/examples', name)
        f.write(out)
        txt = open(out).read()
        # drop the timestamped header line so rebuilding gives the same file
        import re
        txt = re.sub(r"FILE_NAME\('([^']*)','[^']*'", r"FILE_NAME('\1','2026-12-15T00:00:00'", txt)
        open(out, 'w').write(txt)
        print(out, len(f.by_type('IfcRoot')), 'objects')
