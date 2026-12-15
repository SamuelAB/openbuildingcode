# Runs inside Revit 2020 through RevitBridge (IronPython 2.7). build.py puts SPEC (the building's JSON) and
# GUIDS (OpenBEP name -> GUID) above this text. It makes a new project from the template, binds the
# parameters as the spec says (right or deliberately wrong), draws levels, walls, rooms, windows, doors,
# smoke alarms, stairs and railings, fills values, and saves a copy. It never touches the document that is
# open in Revit.
#
# Spec shapes (all lengths in mm, points [x, y] in mm):
#   levels:   [{name, elev_mm}]                        reuses the template's levels in order, then adds more
#   walls:    {width_mm, depth_mm, height_mm, partitions_x_mm, level}   a rectangle (south/east/north/west)
#          or [{id, level, from, to, height_mm, type, values}]   explicit segments (type matches a wall type name)
#   rooms:    [{name, level, x_mm, y_mm, values}]
#   windows / doors: [{wall, at_mm | x_mm/y_mm, type, sill_mm, values, in_room}]  type matches "Family : Type"
#   alarms:   [{name, room | x_mm/y_mm, level, height_mm, values}]   needs families.smoke_alarm (an .rfa)
#   stairs:   [{name, base_level, top_level, start, direction 'x'|'-x'|'y'|'-y', width_mm, risers, tread_mm,
#               type, values, railings: [{type, height_mm, kind}]}]   one railing entry: both sides; two: one per side
#   railings: [{name, level, path: [[x, y], ...], type, height_mm, kind}]   loose guards
#   project:  {values}                                  on Project Information
#   floors:   [{level, outline: [[x, y], ...], type, offset_mm, openings: [[[x, y], ...]], values}]   slab or joist floor
#   roof:     {level, footprint: [[x, y], ...], type, slope_deg, overhang_mm, sloped_edges: [i, ...]}   edge i = point i to i+1
#   ground:   {points: [[x, y, z], ...]}                toposurface
#   view3d:   {name, from: [dx, dy, dz]}                shaded isometric with levels hidden, eye toward 'from'
#   stairs may give runs: [{start, direction, risers}, ...] for a switchback; landings are automatic
#   wall_types: {name: {make_from, thickness_mm}}; missing floor/roof/door/window types are duplicated too
#   room_separations: [{level, from, to}] for open-plan rooms
#   plans:    made automatically, one per level with walls, cropped to the building, rooms tagged
import os, uuid, tempfile, json, clr
from Autodesk.Revit.DB import *
from Autodesk.Revit.DB.Architecture import *
from System import Guid
from System.Collections.Generic import List

MM = 1.0 / 304.8
def P(x, y, z=0.0): return XYZ(x * MM, y * MM, z * MM)
def nm(e): return Element.Name.GetValue(e)

class Quiet(IFailuresPreprocessor):
    # deletes warnings (a seeded too-tall riser is a warning in Revit) so the build does not stop on them
    def PreprocessFailures(self, fa):
        for f in list(fa.GetFailureMessages()):
            if f.GetSeverity() == FailureSeverity.Warning: fa.DeleteWarning(f)
        return FailureProcessingResult.Continue

OPEN = []   # transactions and stair edit scopes, so a failure can roll them back and close the document
def tx(d, name):
    t = Transaction(d, name); o = t.GetFailureHandlingOptions(); o.SetFailuresPreprocessor(Quiet()); t.SetFailureHandlingOptions(o); t.Start(); OPEN.append(t); return t

report = {'notes': []}
d = app.NewProjectDocument(SPEC['template'])
try:
    # ---------- levels ----------
    t = tx(d, 'Levels')
    have = sorted(FilteredElementCollector(d).OfClass(Level).ToElements(), key=lambda l: l.Elevation)
    levels = {}
    specl = SPEC.get('levels') or [{'name': have[0].Name, 'elev_mm': have[0].Elevation / MM}]
    # set elevations top-down when lowering would collide, bottom-up otherwise: simplest is set all to temp first
    for i, L in enumerate(specl):
        lv = have[i] if i < len(have) else Level.Create(d, L['elev_mm'] * MM)
        lv.Elevation = L['elev_mm'] * MM
        if lv.Name != L['name']: lv.Name = L['name']
        levels[L['name']] = lv
    if not specl or len(specl) < len(have):
        for lv in have[len(specl):]: levels.setdefault(lv.Name, lv)
    lvl0 = levels[specl[0]['name']]
    def LV(name): return levels[name] if name else lvl0
    t.Commit()

    # ---------- shared parameters ----------
    t = tx(d, 'Parameters')
    old = app.SharedParametersFilename
    tmp = os.path.join(tempfile.gettempdir(), 'obc_testbuilding_sp.txt'); open(tmp, 'w').close()
    app.SharedParametersFilename = tmp
    grp = app.OpenSharedParameterFile().Groups.Create('OpenBEP test')
    PT = {'Text': ParameterType.Text, 'YesNo': ParameterType.YesNo, 'Integer': ParameterType.Integer, 'Number': ParameterType.Number, 'Area': ParameterType.Area, 'Length': ParameterType.Length}
    CAT = {'Rooms': BuiltInCategory.OST_Rooms, 'Windows': BuiltInCategory.OST_Windows, 'Doors': BuiltInCategory.OST_Doors, 'Stairs': BuiltInCategory.OST_Stairs,
           'FireAlarmDevices': BuiltInCategory.OST_FireAlarmDevices, 'ProjectInformation': BuiltInCategory.OST_ProjectInformation,
           'Railings': BuiltInCategory.OST_StairsRailing, 'Walls': BuiltInCategory.OST_Walls, 'Levels': BuiltInCategory.OST_Levels}
    made = []
    for p in SPEC['parameters']:
        if p.get('defect') == 'not-shared': continue   # made in the family, not here
        o = ExternalDefinitionCreationOptions(p['name'], PT[p['type']])
        g = GUIDS.get(p['name']) if p['guid'] == 'openbep' else (p['guid'] if len(p['guid']) == 36 else str(uuid.uuid4()))
        o.GUID = Guid(g)
        df = grp.Definitions.Create(o)
        cs = app.Create.NewCategorySet()
        for c in (p['on'] if isinstance(p['on'], list) else [p['on']]): cs.Insert(d.Settings.Categories.get_Item(CAT[c]))
        b = app.Create.NewInstanceBinding(cs) if p['binding'] == 'instance' else app.Create.NewTypeBinding(cs)
        d.ParameterBindings.Insert(df, b, BuiltInParameterGroup.PG_DATA)
        made.append(p['name'] + ' ' + g)
    app.SharedParametersFilename = old or ''
    t.Commit()

    def fill(el, values, where):
        for k, v in values.items():
            prm = el.LookupParameter(k)
            if prm is None:
                et = d.GetElement(el.GetTypeId()) if el.GetTypeId() != ElementId.InvalidElementId else None
                prm = et.LookupParameter(k) if et else None
            if prm is None: report['notes'].append('%s: no parameter %s' % (where, k)); continue
            if prm.IsReadOnly: report['notes'].append('%s: %s is read-only' % (where, k)); continue
            if prm.StorageType == StorageType.String: prm.Set(str(v))
            elif prm.StorageType == StorageType.Integer: prm.Set(int(v))
            elif prm.Definition.ParameterType == ParameterType.Area: prm.Set(float(v) / 0.09290304)
            elif prm.Definition.ParameterType == ParameterType.Length: prm.Set(float(v) * MM)
            else: prm.Set(float(v))

    def pick(cat, want, cls=FamilySymbol):
        syms = list(FilteredElementCollector(d).OfCategory(cat).OfClass(cls).ToElements())
        lab = lambda s: (s.FamilyName + ' : ' + nm(s)) if hasattr(s, 'FamilyName') else nm(s)
        hit = [s for s in syms if not want or want.lower() in lab(s).lower()]
        if not hit: raise Exception('No type matching %r; have %s' % (want, [lab(s) for s in syms]))
        s = hit[0]
        if isinstance(s, FamilySymbol) and not s.IsActive: s.Activate(); d.Regenerate()
        return s, lab(s)

    # ---------- types the spec names that the template lacks: duplicate a near one and size it ----------
    t = tx(d, 'Types')
    report['made_types'] = []
    def has(cat, cls, want):
        try: pick(cat, want, cls); return True
        except Exception: return False
    def first(cat, cls, wants):
        for w in wants:
            if w is not None and has(cat, cls, w): return pick(cat, w, cls)[0]
        return pick(cat, '', cls)[0]
    def thick(tp, mm):
        # keep the other layers, make the core (or only) layer take up the rest of the total
        cs = tp.GetCompoundStructure()
        if cs is None or not mm: return
        i = cs.GetFirstCoreLayerIndex()
        if i < 0: i = 0
        other = sum(cs.GetLayerWidth(j) for j in range(cs.LayerCount) if j != i)
        cs.SetLayerWidth(i, max(mm * MM - other, 10 * MM)); tp.SetCompoundStructure(cs)
    for name, ws in (SPEC.get('wall_types') or {}).items():
        if has(BuiltInCategory.OST_Walls, WallType, name): continue
        nt = first(BuiltInCategory.OST_Walls, WallType, [ws.get('make_from'), 'Generic']).Duplicate(name)
        thick(nt, ws.get('thickness_mm')); report['made_types'].append(name)
    for f in SPEC.get('floors', []):
        if f.get('type') and not has(BuiltInCategory.OST_Floors, FloorType, f['type']):
            nt = first(BuiltInCategory.OST_Floors, FloorType, [f.get('make_from'), 'Generic']).Duplicate(f['type'])
            thick(nt, f.get('thickness_mm')); report['made_types'].append(f['type'])
    R0 = SPEC.get('roof')
    if R0 and R0.get('type') and not has(BuiltInCategory.OST_Roofs, RoofType, R0['type']):
        nt = first(BuiltInCategory.OST_Roofs, RoofType, [R0.get('make_from'), 'Generic']).Duplicate(R0['type'])
        thick(nt, R0.get('thickness_mm')); report['made_types'].append(R0['type'])
    for cat, ops in ((BuiltInCategory.OST_Doors, SPEC.get('doors', [])), (BuiltInCategory.OST_Windows, SPEC.get('windows', []))):
        for want in sorted(set(o['type'] for o in ops if o.get('type') and ' : ' in o['type'])):
            if has(cat, FamilySymbol, want): continue
            fam, size = want.split(' : ', 1)
            syms = [s for s in FilteredElementCollector(d).OfCategory(cat).OfClass(FamilySymbol).ToElements() if s.FamilyName == fam]
            if not syms: raise Exception('No family %r to make %r from' % (fam, want))
            nt = syms[0].Duplicate(size.strip())
            wmm, hmm = [float(x) for x in size.lower().replace('mm', '').split('x')]
            for pn, v in (('Width', wmm), ('Height', hmm)):
                prm = nt.LookupParameter(pn)
                if prm and not prm.IsReadOnly: prm.Set(v * MM)
            report['made_types'].append(want)
    t.Commit()

    # ---------- walls, rooms, openings, alarms, loose railings, project ----------
    t = tx(d, 'Build ' + SPEC['name'])
    W = SPEC['walls']; walls = {}
    if isinstance(W, dict):
        w, dp, h = W['width_mm'], W['depth_mm'], W['height_mm']; wl = LV(W.get('level'))
        segs = [{'id': s, 'from': a, 'to': b, 'height_mm': h, 'level': W.get('level')} for s, a, b in
                [('south', [0, 0], [w, 0]), ('east', [w, 0], [w, dp]), ('north', [w, dp], [0, dp]), ('west', [0, dp], [0, 0])]]
        segs += [{'id': 'p%d' % x, 'from': [x, 0], 'to': [x, dp], 'height_mm': h, 'level': W.get('level')} for x in W.get('partitions_x_mm', [])]
        segs += [{'id': 'q%d' % y, 'from': [0, y], 'to': [w, y], 'height_mm': h, 'level': W.get('level')} for y in W.get('partitions_y_mm', [])]
    else: segs = W
    for s in segs:
        lv = LV(s.get('level'))
        wa = Wall.Create(d, Line.CreateBound(P(*s['from']), P(*s['to'])), lv.Id, False)
        wa.get_Parameter(BuiltInParameter.WALL_USER_HEIGHT_PARAM).Set(s['height_mm'] * MM)
        if s.get('type'):
            wt, _ = pick(BuiltInCategory.OST_Walls, s['type'], WallType); wa.ChangeTypeId(wt.Id)
        mk = wa.get_Parameter(BuiltInParameter.ALL_MODEL_MARK)
        if mk: mk.Set(s['id'])
        fill(wa, s.get('values', {}), 'wall ' + s['id'])
        walls[s['id']] = (wa, s)
    d.Regenerate()

    # room separation lines (open-plan rooms), drawn in a plan of their level before the rooms are placed
    seps = SPEC.get('room_separations', [])
    if seps:
        pft0 = [x for x in FilteredElementCollector(d).OfClass(ViewFamilyType).ToElements() if x.ViewFamily == ViewFamily.FloorPlan][0]
        for lname in sorted(set(sp.get('level') for sp in seps)):
            lv = LV(lname)
            vp = [v for v in FilteredElementCollector(d).OfClass(ViewPlan).ToElements()
                  if not v.IsTemplate and v.ViewType == ViewType.FloorPlan and v.GenLevel and v.GenLevel.Id == lv.Id]
            vp = vp[0] if vp else ViewPlan.Create(d, pft0.Id, lv.Id)
            sk = SketchPlane.Create(d, Plane.CreateByNormalAndOrigin(XYZ.BasisZ, XYZ(0, 0, lv.Elevation)))
            ca = CurveArray()
            for sp in seps:
                if sp.get('level') == lname:
                    ca.Append(Line.CreateBound(P(sp['from'][0], sp['from'][1], lv.Elevation / MM), P(sp['to'][0], sp['to'][1], lv.Elevation / MM)))
            d.Create.NewRoomBoundaryLines(sk, ca, vp)
        d.Regenerate(); report['room_separations'] = len(seps)

    rooms = {}
    for r in SPEC['rooms']:
        rm = d.Create.NewRoom(LV(r.get('level')), UV(r['x_mm'] * MM, r['y_mm'] * MM))
        rm.Name = r['name']; fill(rm, r.get('values', {}), r['name']); rooms[r['name']] = rm
        # Revit's default room top is 8 ft above the level, below a ceiling-mounted alarm; take the room up to the
        # tallest wall on its level (or height_mm) so devices on the ceiling are inside the room
        hs = [s['height_mm'] for s in segs if LV(s.get('level')).Id == LV(r.get('level')).Id]
        rm.get_Parameter(BuiltInParameter.ROOM_UPPER_OFFSET).Set(r.get('height_mm', max(hs) if hs else 2700) * MM)

    def place_opening(op, cat, what):
        wa, s = walls[op['wall']]
        a, b = P(*s['from']), P(*s['to']); dirv = (b - a).Normalize()
        if 'at_mm' in op: loc = a + dirv * (op['at_mm'] * MM)
        elif 'x_mm' in op or 'y_mm' in op:
            loc = wa.Location.Curve.Project(P(op.get('x_mm', s['from'][0]), op.get('y_mm', s['from'][1]))).XYZPoint
        else: loc = wa.Location.Curve.Evaluate(0.5, True)
        sym, lab = pick(cat, op.get('type'))
        fi = d.Create.NewFamilyInstance(loc, sym, wa, LV(s.get('level')), Structure.StructuralType.NonStructural)
        if 'sill_mm' in op: fi.get_Parameter(BuiltInParameter.INSTANCE_SILL_HEIGHT_PARAM).Set(op['sill_mm'] * MM)
        if op.get('name'):
            mk = fi.get_Parameter(BuiltInParameter.ALL_MODEL_MARK)
            if mk: mk.Set(op['name'])
        fill(fi, op.get('values', {}), what)
        return lab
    report['windows'] = [place_opening(o, BuiltInCategory.OST_Windows, 'window in ' + o.get('in_room', '?')) for o in SPEC.get('windows', [])]
    report['doors'] = [place_opening(o, BuiltInCategory.OST_Doors, 'door ' + o.get('name', '')) for o in SPEC.get('doors', [])]

    report['alarms'] = []
    if SPEC.get('alarms'):
        fam = clr.Reference[Family]()
        path = SPEC['families']['smoke_alarm']
        if not d.LoadFamily(path, fam): raise Exception('Could not load ' + path)
        sym = d.GetElement(list(fam.Value.GetFamilySymbolIds())[0])
        if not sym.IsActive: sym.Activate(); d.Regenerate()
        for al in SPEC['alarms']:
            lv = LV(al.get('level'))
            if 'room' in al:
                rr = [r for r in SPEC['rooms'] if r['name'] == al['room']][0]; x, y = rr['x_mm'], rr['y_mm']
            else: x, y = al['x_mm'], al['y_mm']
            fi = d.Create.NewFamilyInstance(P(x, y, 0) + XYZ(0, 0, lv.Elevation), sym, lv, Structure.StructuralType.NonStructural)
            off = fi.get_Parameter(BuiltInParameter.INSTANCE_FREE_HOST_OFFSET_PARAM) or fi.get_Parameter(BuiltInParameter.INSTANCE_ELEVATION_PARAM)
            if off and not off.IsReadOnly: off.Set(al.get('height_mm', 2400) * MM)
            mk = fi.get_Parameter(BuiltInParameter.ALL_MODEL_MARK)
            if mk and al.get('name'): mk.Set(al['name'])
            fill(fi, al.get('values', {}), 'alarm ' + al.get('name', ''))
            report['alarms'].append(al.get('name') or al.get('room'))

    def rail_type(want, height_mm, kind):
        rt, lab = pick(BuiltInCategory.OST_StairsRailing, want, RailingType) if want else pick(BuiltInCategory.OST_StairsRailing, '', RailingType)
        if height_mm is None and not kind: return rt
        newname = '%s %s %dmm' % (kind or 'Railing', nm(rt), height_mm or 0)
        same = [x for x in FilteredElementCollector(d).OfClass(RailingType).ToElements() if nm(x) == newname]
        if same: return same[0]
        nt = rt.Duplicate(newname)
        if height_mm is not None:
            done = False
            try: nt.TopRailHeight = height_mm * MM; done = 'TopRailHeight'   # Revit 2020: 'Railing Height' is read-only, set from the top rail
            except Exception: pass
            for pn in ([] if done else ('Railing Height', 'Top Rail Height', 'Height')):
                pr = nt.LookupParameter(pn)
                if pr and not pr.IsReadOnly: pr.Set(height_mm * MM); done = pn; break
            if not done: report['notes'].append('railing type %s: no settable height parameter' % newname)
        return nt

    report['railings'] = []
    for rl in SPEC.get('railings', []):
        lv = LV(rl.get('level'))
        cl = CurveLoop()
        pts = rl['path']
        for i in range(len(pts) - 1): cl.Append(Line.CreateBound(P(pts[i][0], pts[i][1], 0) + XYZ(0, 0, lv.Elevation), P(pts[i + 1][0], pts[i + 1][1], 0) + XYZ(0, 0, lv.Elevation)))
        rt = rail_type(rl.get('type'), rl.get('height_mm'), rl.get('kind', 'Guard'))
        ra = Railing.Create(d, cl, rt.Id, lv.Id)
        if rl.get('name'): ra.get_Parameter(BuiltInParameter.ALL_MODEL_MARK).Set(rl['name'])
        fill(ra, rl.get('values', {}), 'railing ' + rl.get('name', ''))
        report['railings'].append(nm(rt))

    if SPEC.get('project'):
        fill(d.ProjectInformation, SPEC['project'].get('values', {}), 'Project Information')
        for k in ('name', 'number', 'address', 'issue_date', 'status'):
            v = SPEC['project'].get(k)
            if v is None: continue
            bip = {'name': BuiltInParameter.PROJECT_NAME, 'number': BuiltInParameter.PROJECT_NUMBER, 'address': BuiltInParameter.PROJECT_ADDRESS,
                   'issue_date': BuiltInParameter.PROJECT_ISSUE_DATE, 'status': BuiltInParameter.PROJECT_STATUS}[k]
            d.ProjectInformation.get_Parameter(bip).Set(str(v))
    t.Commit()

    # ---------- floors, roof, ground, 3D view ----------
    def loop(pts, z=0.0):
        ca = CurveArray()
        for i in range(len(pts)):
            a, b = pts[i], pts[(i + 1) % len(pts)]
            ca.Append(Line.CreateBound(P(a[0], a[1], z), P(b[0], b[1], z)))
        return ca
    t = tx(d, 'Envelope')
    report['floors'] = []
    for f in SPEC.get('floors', []):
        lv = LV(f.get('level'))
        ft, flab = pick(BuiltInCategory.OST_Floors, f.get('type', ''), FloorType)
        fl = d.Create.NewFloor(loop(f['outline'], lv.Elevation / MM), ft, lv, bool(f.get('structural', False)))
        if f.get('offset_mm'): fl.get_Parameter(BuiltInParameter.FLOOR_HEIGHTABOVELEVEL_PARAM).Set(f['offset_mm'] * MM)
        d.Regenerate()
        for o in f.get('openings', []): d.Create.NewOpening(fl, loop(o, lv.Elevation / MM), True)
        fill(fl, f.get('values', {}), 'floor ' + f.get('name', lv.Name))
        report['floors'].append('%s: %s' % (lv.Name, flab))
    R = SPEC.get('roof')
    if R:
        # footprint roof; sloped_edges are indexes into the footprint's edges (edge i runs from point i to point i+1)
        lv = LV(R['level']); rt, rlab = pick(BuiltInCategory.OST_Roofs, R.get('type', ''), RoofType)
        import clr
        mref = clr.Reference[ModelCurveArray](ModelCurveArray())
        # overhang: Revit only offsets pick-wall roofs, so push a convex footprint's points outward instead
        oh = R.get('overhang_mm', 0); fp = R['footprint']
        cx = sum(p[0] for p in fp) / float(len(fp)); cy = sum(p[1] for p in fp) / float(len(fp))
        fp = [[p[0] + (oh if p[0] > cx else -oh), p[1] + (oh if p[1] > cy else -oh)] for p in fp]
        roof = d.Create.NewFootPrintRoof(loop(fp, lv.Elevation / MM), lv, rt, mref)
        mca = mref.Value
        import math
        sl = set(R.get('sloped_edges', range(len(R['footprint']))))
        for i, mc in enumerate(mca or []):
            roof.set_DefinesSlope(mc, i in sl)
            if i in sl: roof.set_SlopeAngle(mc, math.tan(math.radians(R.get('slope_deg', 30))))
        report['roof'] = rlab
    G = SPEC.get('ground')
    if G:
        pts = List[XYZ]([P(*p) for p in G['points']])
        TopographySurface.Create(d, pts); report['ground'] = len(G['points'])
    t.Commit()

    V = SPEC.get('view3d')
    if V:
        t = tx(d, '3D view')
        vft = [x for x in FilteredElementCollector(d).OfClass(ViewFamilyType).ToElements() if x.ViewFamily == ViewFamily.ThreeDimensional][0]
        v = View3D.CreateIsometric(d, vft.Id)
        v.Name = V.get('name', SPEC['name'] + ' 3D')
        fr = V.get('from', [-1, -1, 0.8])   # where the eye is, relative to the model: default south-west, above
        fwd = XYZ(-fr[0], -fr[1], -fr[2]).Normalize(); right = fwd.CrossProduct(XYZ.BasisZ).Normalize(); up = right.CrossProduct(fwd)
        v.SetOrientation(ViewOrientation3D(XYZ(0, 0, 0), up, fwd))
        v.DisplayStyle = DisplayStyle.ShadingWithEdges
        for c in (BuiltInCategory.OST_Levels, BuiltInCategory.OST_Grids):
            try: v.SetCategoryHidden(ElementId(c), True)
            except Exception: pass
        t.Commit(); report['view3d'] = v.Name

    # ---------- floor plans: one per level, cropped to the building, rooms tagged ----------
    t = tx(d, 'Plans')
    xs = [p[0] for s in segs for p in (s['from'], s['to'])]; ys = [p[1] for s in segs for p in (s['from'], s['to'])]
    pad = 1500
    lo, hi = P(min(xs) - pad, min(ys) - pad), P(max(xs) + pad, max(ys) + pad)
    pft = [x for x in FilteredElementCollector(d).OfClass(ViewFamilyType).ToElements() if x.ViewFamily == ViewFamily.FloorPlan][0]
    plans = {}   # a level can have several plans (the template's "Site" is on Level 1): prefer the one named after it
    for v in FilteredElementCollector(d).OfClass(ViewPlan).ToElements():
        if v.IsTemplate or v.ViewType != ViewType.FloorPlan or not v.GenLevel: continue
        if v.GenLevel.Id not in plans or v.Name == v.GenLevel.Name: plans[v.GenLevel.Id] = v
    report['plans'] = []
    for name, lv in levels.items():
        if not any(LV(s.get('level')).Id == lv.Id for s in segs): continue   # a roof level has no walls
        vp = plans.get(lv.Id) or ViewPlan.Create(d, pft.Id, lv.Id)
        bb = BoundingBoxXYZ(); bb.Min = XYZ(lo.X, lo.Y, -100); bb.Max = XYZ(hi.X, hi.Y, 100)
        vp.CropBox = bb; vp.CropBoxActive = True; vp.CropBoxVisible = False
        for rn, rm in rooms.items():
            if rm.LevelId == lv.Id:
                pt = rm.Location.Point
                d.Create.NewRoomTag(LinkElementId(rm.Id), UV(pt.X, pt.Y), vp.Id)
        report['plans'].append(vp.Name)
    t.Commit()

    # ---------- stairs: each in its own edit scope ----------
    report['stairs'] = []
    for st in SPEC.get('stairs', []):
        b, tp = LV(st['base_level']), LV(st['top_level'])
        sc = StairsEditScope(d, 'Stair ' + st.get('name', '')); OPEN.append(sc)
        sid = sc.Start(b.Id, tp.Id)
        t = tx(d, 'Stair run')
        stairs = d.GetElement(sid)
        if st.get('type'):
            stt, _ = pick(BuiltInCategory.OST_Stairs, st['type'], StairsType); stairs.ChangeTypeId(stt.Id)
        stairs.DesiredRisersNumber = int(st['risers'])
        if st.get('tread_mm'): stairs.ActualTreadDepth = st['tread_mm'] * MM
        DIRS = {'x': (1, 0), '-x': (-1, 0), 'y': (0, 1), '-y': (0, -1)}
        n = int(st['risers']); tread = (st.get('tread_mm') or 280)
        # one straight run, or several (a switchback) joined by automatic landings; each run starts at the
        # height of the risers below it
        runs = st.get('runs') or [{'start': st['start'], 'direction': st.get('direction', 'x'), 'risers': n}]
        rise = (tp.Elevation - b.Elevation) / n
        made_runs = []; below = 0
        for rs in runs:
            dx = DIRS[rs.get('direction', 'x')]; k = int(rs['risers'])
            sx, sy = rs['start']; ex, ey = sx + dx[0] * tread * (k - 1), sy + dx[1] * tread * (k - 1)
            z = b.Elevation + rise * below
            path = Line.CreateBound(P(sx, sy) + XYZ(0, 0, z), P(ex, ey) + XYZ(0, 0, z))
            run = StairsRun.CreateStraightRun(d, sid, path, StairsRunJustification.Center)
            if st.get('width_mm'): run.ActualRunWidth = st['width_mm'] * MM
            made_runs.append(run); below += k
        for r1, r2 in zip(made_runs, made_runs[1:]):
            StairsLanding.CreateAutomaticLanding(d, r1.Id, r2.Id)
        t.Commit()
        sc.Commit(Quiet())
        t = tx(d, 'Stair values')
        stairs = d.GetElement(sid)
        if st.get('name'): stairs.get_Parameter(BuiltInParameter.ALL_MODEL_MARK).Set(st['name'])
        fill(stairs, st.get('values', {}), 'stair ' + st.get('name', ''))
        rails = []
        RL = st.get('railings', [])
        if RL:
            # Revit gives a new stair its default railings; replace them. Railing.Create puts one railing on each
            # side: with one spec entry both sides get it, with two the first side gets the first, the second the second.
            for ri in list(stairs.GetAssociatedRailings()): d.Delete(ri)
            types = [rail_type(rl.get('type'), rl.get('height_mm'), rl.get('kind', 'Handrail')) for rl in RL]
            made_r = [d.GetElement(ri) for ri in Railing.Create(d, sid, types[0].Id, RailingPlacementPosition.Treads)]
            for i, ra in enumerate(made_r):
                k = min(i, len(RL) - 1)
                if types[k].Id != ra.GetTypeId(): ra.ChangeTypeId(types[k].Id)
                fill(ra, RL[k].get('values', {}), 'stair railing'); rails.append(nm(types[k]))
        t.Commit()
        report['stairs'].append({'name': st.get('name'), 'risers': stairs.ActualRisersNumber, 'rise_mm': round(stairs.ActualRiserHeight / MM, 1),
                                 'tread_mm': round(stairs.ActualTreadDepth / MM, 1), 'railings': rails})
except Exception:
    import sys
    ei = sys.exc_info()
    for o in reversed(OPEN):
        try:
            if isinstance(o, StairsEditScope):
                if o.IsActive: o.Cancel()
            elif o.GetStatus() == TransactionStatus.Started: o.RollBack()
        except Exception: pass
    try: d.Close(False)
    except Exception: pass
    raise ei[0], ei[1], ei[2]

out = SPEC['save_as']
if not os.path.isdir(os.path.dirname(out)): os.makedirs(os.path.dirname(out))
so = SaveAsOptions(); so.OverwriteExistingFile = True
report.update({'saved': out, 'parameters': made, 'rooms': list(rooms.keys()), 'levels': dict((k, round(v.Elevation / MM)) for k, v in levels.items())})
d.SaveAs(out, so)
try: d.Close(False)
except Exception: report['notes'].append('Close raised; the document may still be open')
OUT = json.dumps(report)
