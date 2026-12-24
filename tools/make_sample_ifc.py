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
import math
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
    api.run('pset.edit_pset', f, pset=pset, properties={'OccupancyType': 'Residential: single house', 'NumberOfStoreys': 2, 'GrossPlannedArea': 128.0, 'SprinklerProtection': False})
    obc = api.run('pset.add_pset', f, product=bldg, name='OpenBuildingCode')
    api.run('pset.edit_pset', f, pset=obc, properties={'group': 'C', 'is_house': True, 'building_area': 128.0, **({'baths': 0} if mistakes else {})})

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
    for key, name, elev in [('B', 'Basement', -H), ('grade', 'Finished grade', -400 if mistakes else -500), ('G', 'Ground floor', 0), ('U', 'Upper floor', H)]:
        s = api.run('root.create_entity', f, ifc_class='IfcBuildingStorey', name=name)
        s.Elevation = float(elev)
        place(s, 0, 0, elev, bldg)
        api.run('aggregate.assign_object', f, relating_object=bldg, products=[s])
        storeys[key] = s

    HW = 800 if mistakes else 1500
    # rooms: (storey, name, x, y, dx, dy)
    rooms = [
        ('B', 'Recreation room', 0, 0, 6000, 5000), ('B', 'Bedroom 4', 0, 5000, 4000, 3000), ('B', 'Utility room', 6000, 0, 4000, 4000), ('B', 'Basement hall', 4000, 4000, 6000, 4000),
        ('G', 'Living room', 0, 0, 6000, 5000), ('G', 'Kitchen', 6000, 0, 4000, 5000), ('G', 'Entry hall', 0, 5000, 10000, 3000), ('G', 'Garage', 10000, 0, 6000, 8000),
        ('U', 'Bedroom 1', 0, 0, 4500, 4000), ('U', 'Bedroom 2', 4500, 0, 3000, 4000), ('U', 'Bedroom 3', 7500, 0, 2500, 4000),
        # the upper hallway is 1 500 mm wide, or 800 mm in the house with mistakes (the rule asks for 860 mm)
        ('U', 'Hallway', 0, 4000, 10000, HW), ('U', 'Bathroom', 7000, 4000 + HW, 3000, 4000 - HW), ('U', 'Stair landing', 0, 4000 + HW, 7000, 4000 - HW),
    ]
    space, size = {}, {}
    for st, name, x, y, dx, dy in rooms:
        sp = api.run('root.create_entity', f, ifc_class='IfcSpace', name=name.split(' ')[0][:3].upper() + str(len(space) + 1))
        sp.LongName = name
        # the garage floor is 100 mm below the house floor (20 mm, with no slope or curb, in the house with mistakes)
        place(sp, x, y, (-20 if mistakes else -100) if name == 'Garage' else 0, storeys[st])
        box(sp, dx, dy, H - 300)
        api.run('aggregate.assign_object', f, relating_object=storeys[st], products=[sp])
        # ceiling 2 400 mm; in the house with mistakes the basement bedroom has 2 050 mm (the rule asks for 2 100 mm)
        qto(sp, 'Qto_SpaceBaseQuantities', {'Height': float(H - 300), 'FinishCeilingHeight': 2050. if mistakes and name == 'Bedroom 4' else 1950. if mistakes and name == 'Garage' else float(H - 300), 'NetFloorArea': dx * dy / 1e6})
        space[name] = sp
        size[name] = (dx, dy)

    def contain(prod, where):
        api.run('spatial.assign_container', f, relating_structure=where, products=[prod])

    def stair(name, st, x, y, rise, n, run, nosing, width, headroom, handrail, guard, gap, landing=None):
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
        if landing:
            ld = api.run('root.create_entity', f, ifc_class='IfcSlab', name=name + ' landing', predefined_type='LANDING')
            place(ld, -landing, 0, -40, s)
            box(ld, landing, landing, 40)
            parts.append(ld)
        api.run('aggregate.assign_object', f, relating_object=s, products=parts)
        return s

    # Basement stair: closed between walls (no guard). Main stair: open on one side, with a guard.
    stair('Basement stair', 'B', 4200, 7000, 190, 14, 260, 25, 900, 1980, 900, None, None)
    stair('Main stair', 'G', 500, 5300,
          205 if mistakes else 190, 13 if mistakes else 14, 240 if mistakes else 260, 25,
          900 if not mistakes else 840, 2000, 900 if not mistakes else 1100, 900, 95 if not mistakes else 120, landing=700 if mistakes else 900)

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
    door('U', 'Bathroom door', 8000, 4000 + HW, 'x', 710 if mistakes else 760)  # off a hallway 860 mm wide or more, one bathroom door needs 760 mm
    gd = door('G', 'Garage door to the house', 10000, 6000, 'y', 810)
    props(gd, 'OpenBuildingCode', {'self_closing': True})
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

    # ---- what the house is made of: layers, foundation, columns, ramp, fixtures ----
    mats = {}

    def layers(prod, key, items):
        """Give a part its layers, from the outside in or from the top down: (material name, thickness in mm)."""
        if key not in mats:
            ls = []
            for n, t in items:
                if n not in mats:
                    mats[n] = api.run('material.add_material', f, name=n)
                ls.append(f.createIfcMaterialLayer(mats[n], float(t), None, n))
            mats[key] = f.createIfcMaterialLayerSet(ls, key)
        f.createIfcRelAssociatesMaterial(ifcopenshell.guid.new(), None, None, None, [prod], mats[key])

    def material(prod, n):
        if n not in mats:
            mats[n] = api.run('material.add_material', f, name=n)
        f.createIfcRelAssociatesMaterial(ifcopenshell.guid.new(), None, None, None, [prod], mats[n])

    def part(cls, name, st, x, y, z, dx, dy, dz, kind=None):
        p = api.run('root.create_entity', f, ifc_class=cls, name=name, **({'predefined_type': kind} if kind else {}))
        place(p, x, y, z, storeys[st])
        box(p, dx, dy, dz)
        contain(p, storeys[st])
        return p

    stud = 'Wood framing, studs at 600 mm o.c.' if mistakes else 'Wood framing, studs at 400 mm o.c.'
    board, depth = (9.5, 89) if mistakes else (12.7, 140)
    W1 = [('Wood siding', 19), ('Air space', 6 if mistakes else 19), ('Plywood sheathing', 4.8 if mistakes else 12.7), (stud, depth), ('Gypsum board', board)]
    W2 = [('Brick', 90), ('Air space', 10 if mistakes else 25), ('Plywood sheathing', 4.8 if mistakes else 12.7), (stud, depth), ('Gypsum board', board)]
    P1 = [('Gypsum board', board), (stud, 89), ('Gypsum board', board)]
    FW = [('Concrete', 150 if mistakes else 250), ('Rigid insulation (XPS)', 50)] + ([] if mistakes else [('Gypsum board', 12.7)])
    # in the house with mistakes the thin panels carry no stamp that would allow them, and their edges are loose
    loose = {'panel_rated': False, 'panel_edges_supported': False, 'wood_strip_floor': False}
    thick = lambda L: sum(t for _, t in L)

    # outside walls: the brick wall faces the street, on the ground floor. They sit just outside the rooms.
    holes = {'G': [(4000, 'n', 915, 2030, 0)], 'U': [(1000, 's', 900, 1000, 900), (5500, 's', 900, 1000, 900), (8500, 's', 900, 1000, 900)], 'B': []}
    for st in ('G', 'U'):
        for side in 'nsew':
            L, tn = (W2, 'W2 - Brick veneer on studs') if st == 'G' and side == 'n' else (W1, 'W1 - Wood siding on studs')
            t = thick(L)
            x, y, dx, dy = {'s': (0, -t, 10000, t), 'n': (0, 8000, 10000, t), 'w': (-t, 0, t, 8000), 'e': (10000, 0, t, 8000)}[side]
            w = part('IfcWall', tn, st, x, y, 0, dx, dy, H - 300, 'SOLIDWALL')
            w.ObjectType = tn
            layers(w, tn, L)
            props(w, 'Pset_WallCommon', {'IsExternal': True, 'LoadBearing': True})
            if mistakes:
                props(w, 'OpenBuildingCode', loose)
            for hx, hs, hw, hh, hz in holes[st]:
                if hs == side:
                    o = api.run('root.create_entity', f, ifc_class='IfcOpeningElement', name='Opening')
                    place(o, hx, y - 50, hz, storeys[st])
                    box(o, hw, t + 100, hh)
                    f.createIfcRelVoidsElement(ifcopenshell.guid.new(), None, None, None, w, o)
    for x in (4430, 7430):
        w = part('IfcWall', 'P1 - Inside wall', 'U', x, 0, 0, thick(P1), 4000, H - 300, 'SOLIDWALL')
        w.ObjectType = 'P1 - Inside wall'
        layers(w, 'P1', P1)
        props(w, 'Pset_WallCommon', {'IsExternal': False})
    # the foundation: walls 200 mm above the ground (100 mm in the house with mistakes), on strip footings
    t, fw, ft = thick(FW), 300 if mistakes else 500, 80 if mistakes else 200
    for side in 'nsew':
        x, y, dx, dy = {'s': (0, -t, 10000, t), 'n': (0, 8000, 10000, t), 'w': (-t, 0, t, 8000), 'e': (10000, 0, t, 8000)}[side]
        w = part('IfcWall', 'FW1 - Concrete foundation wall', 'B', x, y, 0, dx, dy, H - 300, 'SOLIDWALL')
        w.ObjectType = 'FW1 - Concrete foundation wall'
        layers(w, 'FW1', FW)
        props(w, 'Pset_WallCommon', {'IsExternal': True, 'LoadBearing': True})
        if mistakes:
            props(w, 'OpenBuildingCode', {'foam_covered': False})   # bare foam in a finished basement
        e = (fw - t) / 2
        ox, oy, ox2, oy2 = (0, -e, 0, 2 * e) if side in 'ns' else (-e, 0, 2 * e, 0)
        g = part('IfcFooting', 'Strip footing', 'B', x + ox, y + oy, -ft, dx + ox2, dy + oy2, ft, 'STRIP_FOOTING')
        material(g, 'Concrete')

    # floors, slabs and the roof
    slab = [('Concrete', 60 if mistakes else 100)] + ([] if mistakes else [('Polyethylene', 0.15)]) + [('Gravel', 50 if mistakes else 150)]
    s = part('IfcSlab', 'S1 - Basement slab on ground', 'B', 0, 0, -thick(slab), 10000, 8000, thick(slab), 'BASESLAB')
    s.ObjectType = 'S1 - Basement slab on ground'
    layers(s, 'S1', slab)
    if mistakes:
        props(s, 'OpenBuildingCode', {'slab_dampproofed': False})
    gs = part('IfcSlab', 'S2 - Garage slab on ground', 'G', 10000, 0, -200, 6000, 8000, 100, 'BASESLAB')
    gs.ObjectType = 'S2 - Garage slab on ground'
    layers(gs, 'S2', [('Concrete', 100)])
    F1 = [('Plywood subfloor', 12.7 if mistakes else 19), ('Wood joists at 400 mm o.c.', 235), ('Gypsum board', 12.7)]
    for st in ('G', 'U'):
        s = part('IfcSlab', 'F1 - Wood floor', st, 0, 0, -thick(F1), 10000, 8000, thick(F1), 'FLOOR')
        s.ObjectType = 'F1 - Wood floor'
        layers(s, 'F1', F1)
        if mistakes:
            props(s, 'OpenBuildingCode', loose)
    pitch = math.atan(1 / 8 if mistakes else 1 / 2)   # shingles need 1 in 3, or 1 in 6 with the low-slope method
    R1 = [('Asphalt shingles', 6), ('Plywood sheathing', 9.5 if mistakes else 12.7), ('Wood rafters at 600 mm o.c.', 235)]
    for y, sgn in ((0, 1), (8000, -1)):
        r = api.run('root.create_entity', f, ifc_class='IfcSlab', name='R1 - Shingle roof', predefined_type='ROOF')
        r.ObjectType = 'R1 - Shingle roof'
        loc = f.createIfcCartesianPoint((0. if sgn > 0 else 10000., float(y), float(H - 300)))
        ax = f.createIfcAxis2Placement3D(loc, f.createIfcDirection((0., -sgn * math.sin(pitch), math.cos(pitch))), f.createIfcDirection((float(sgn), 0., 0.)))
        r.ObjectPlacement = f.createIfcLocalPlacement(storeys['U'].ObjectPlacement, ax)
        box(r, 10000, 4000 / math.cos(pitch), thick(R1))
        contain(r, storeys['U'])
        layers(r, 'R1', R1)
        if mistakes:
            props(r, 'OpenBuildingCode', loose)

    # columns: a wood and a steel one in the basement, a concrete one under the porch, a wood one in the garage
    for name, mat, st, x, y, a, extra in [('Wood column', 'Lumber', 'B', 5000, 2500, 89 if mistakes else 140, {}), ('Steel pipe column', 'Steel', 'B', 8000, 3000, 60 if mistakes else 89, {'column_wall_thickness': 4.8}),
                                          ('Concrete column', 'Concrete', 'G', 2500, 9500, 150 if mistakes else 250, {}), ('Garage wood column', 'Lumber', 'G', 13000, 4000, 64 if mistakes else 89, {})]:
        c = part('IfcColumn', name, st, x, y, 0, a, a, H - 300, 'COLUMN')
        material(c, mat)
        props(c, 'OpenBuildingCode', {**extra, 'column_calculated': False})

    # a ramp to the front door: 1 in 12, or 1 in 7 in the house with mistakes
    rise, run = (500, 3500) if mistakes else (500, 6000)
    ang = math.atan(rise / run)
    rp = api.run('root.create_entity', f, ifc_class='IfcRamp', name='Ramp to the front door', predefined_type='STRAIGHT_RUN_RAMP')
    loc = f.createIfcCartesianPoint((float(5200 + 0), 8400., -100.))
    ax = f.createIfcAxis2Placement3D(loc, f.createIfcDirection((math.sin(ang), 0., math.cos(ang))), f.createIfcDirection((math.cos(ang), 0., -math.sin(ang))))
    rp.ObjectPlacement = f.createIfcLocalPlacement(storeys['G'].ObjectPlacement, ax)
    box(rp, run / math.cos(ang), 800 if mistakes else 1100, 100)
    contain(rp, storeys['G'])
    props(rp, 'Pset_RampCommon', {'IsExternal': True})

    # plumbing fixtures. The bathroom of the house with mistakes has no tub or shower.
    for name, r, kind, dx, dy in [('Toilet', 'Bathroom', 'TOILETPAN', 400, 700), ('Washbasin', 'Bathroom', 'WASHHANDBASIN', 600, 500), ('Bathtub', 'Bathroom', 'BATH', 1500, 760), ('Kitchen sink', 'Kitchen', 'SINK', 800, 500)]:
        if mistakes and name == 'Bathtub':
            continue
        p = api.run('root.create_entity', f, ifc_class='IfcSanitaryTerminal', name=name, predefined_type=kind)
        place(p, {'Toilet': 100, 'Washbasin': 700, 'Bathtub': 1400, 'Kitchen sink': 1500}[name], size[r][1] - dy - 50, 0, space[r])
        box(p, dx, dy, 450 if name in ('Toilet', 'Bathtub') else 850)
        contain(p, space[r])

    # carbon monoxide alarms, because of the garage: outside the bedrooms on each floor that has some
    for r in ['Hallway'] if mistakes else ['Hallway', 'Basement hall']:
        a = api.run('root.create_entity', f, ifc_class='IfcSensor', name='Carbon monoxide alarm, ' + r, predefined_type='COSENSOR')
        place(a, 200 if mistakes or r != 'Hallway' else 5000, 400 if mistakes else 700, H - 360, space[r])
        box(a, 120, 120, 50)
        contain(a, space[r])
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
