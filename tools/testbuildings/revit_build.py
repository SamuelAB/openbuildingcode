# Runs inside Revit through RevitBridge: Revit 2020 (IronPython 2.7, port 48884) or Revit 2027 (CPython 3.11
# via pythonnet, port 48885). The compat block below hides the API and language differences. build.py puts SPEC (the building's JSON) and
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
#   windows / doors: [{wall, at_mm | x_mm/y_mm, type, sill_mm, width_mm, values, in_room}]  type matches "Family : Type";
#             width_mm makes a copy of the type with that Width
#   openings: [{name, wall, at x_mm/y_mm, width_mm, height_mm, sill_mm}]   a bare hole in a wall, no leaf
#   alarms:   [{name, room | x_mm/y_mm, level, height_mm, values}]   needs families.smoke_alarm (an .rfa)
#   furniture: [{name, family_path | family, type, type_name, type_values, room | x_mm/y_mm, level, rotation_deg, face_of}]
#             see the furniture block below
#   stairs:   [{name, base_level, top_level, start, direction 'x'|'-x'|'y'|'-y', width_mm, risers, tread_mm,
#               type, values, railings: [{type, height_mm, kind, values}], rail_values}]   one railing entry: both sides; two: one
#               per side; with no railings, Revit's default railings stay and get rail_values
#   railings: [{name, level, path: [[x, y], ...], type, height_mm, kind}]   loose guards
#   project:  {values}                                  on Project Information
#   floors:   [{name, level, outline: [[x, y], ...], type, offset_mm, values}]   a slab whose top is at the level (+offset)
#   roofs:    [{name, level, outline, type, offset_mm, values}]   a flat footprint roof, offset_mm above the level
#   wall_colour: [r, g, b]   a light material put on every layer of the wall types the walls use
#   furniture base_mm: the piece's underside this far above its level (a TV on a stand); default 0
#   shafts:   [{name, base_level, top_level, outline, base_offset_mm, top_offset_mm}]   a shaft opening through floors and roofs
#
# Change mode (the dated versions, versions.py): with open (a .rvt saved by an earlier run) the script opens that
# file instead of a new project and changes it, so every element keeps its id. Elements are found by their Mark (walls
# by id, everything else by name; rooms by level and name) and only made when missing; a found one gets its type and
# values set again. move_mm: [dx, dy] moves the whole building (not the lot line) first. Nothing is ever deleted.
# Both paths must be mtl_* files under testbuildings/2027, and neither may be open in Revit.
import os, sys, uuid, tempfile, json, clr
from Autodesk.Revit.DB import *
from Autodesk.Revit.DB.Architecture import *
from Autodesk.Revit.DB import Structure
from System import Guid
from System.Collections.Generic import List

# ---------- compat: Revit 2020 / IronPython 2.7 and Revit 2022+ / pythonnet ----------
IRON = sys.platform == 'cli'
NEW_SPECS = 'SpecTypeId' in globals()          # ForgeTypeId specs (2022+); ParameterType is gone in 2024+
def nm(e): return Element.Name.GetValue(e) if IRON else e.Name
def eid(i): return i.IntegerValue if IRON or not hasattr(i, 'Value') else i.Value
FAM_UP = 'C:/Users/Sam-Beast/Architecture/testbuildings/families%s' % app.VersionNumber
def load_family(path):
    # a family already in the project is used as it is: loading it again re-upgrades it (a progress window each time)
    have = [x for x in FilteredElementCollector(d).OfClass(Family).ToElements() if nm(x) == os.path.splitext(os.path.basename(path))[0]]
    if have: return have[0]
    # a family saved in an older Revit is upgraded on every load (a progress window each time): load the copy already
    # upgraded once into testbuildings/families<version>/ when there is one; the originals stay as they are
    up = os.path.join(FAM_UP, os.path.basename(path))
    if os.path.exists(up): path = up
    if IRON:
        r = clr.Reference[Family]()
        return (r.Value if d.LoadFamily(path, r) else None)
    res = d.LoadFamily(path, None)              # pythonnet returns (bool, out Family)
    return res[1] if res[0] else None
if NEW_SPECS:
    PT = {'Text': SpecTypeId.String.Text, 'YesNo': SpecTypeId.Boolean.YesNo, 'Integer': SpecTypeId.Int.Integer,
          'Number': SpecTypeId.Number, 'Area': SpecTypeId.Area, 'Length': SpecTypeId.Length}
    DATA_GROUP = GroupTypeId.Data
    def spec_of(prm): return prm.Definition.GetDataType()
else:
    PT = {'Text': ParameterType.Text, 'YesNo': ParameterType.YesNo, 'Integer': ParameterType.Integer,
          'Number': ParameterType.Number, 'Area': ParameterType.Area, 'Length': ParameterType.Length}
    DATA_GROUP = BuiltInParameterGroup.PG_DATA
    def spec_of(prm): return prm.Definition.ParameterType

MM = 1.0 / 304.8
def P(x, y, z=0.0): return XYZ(x * MM, y * MM, z * MM)

class Quiet(IFailuresPreprocessor):
    __namespace__ = 'OBCTestBuildings'          # pythonnet needs a namespace to implement a .NET interface; IronPython ignores it
    # deletes warnings (a seeded too-tall riser is a warning in Revit) so the build does not stop on them
    def PreprocessFailures(self, fa):
        for f in list(fa.GetFailureMessages()):
            if f.GetSeverity() == FailureSeverity.Warning: fa.DeleteWarning(f)
        return FailureProcessingResult.Continue

OPEN = []   # transactions and stair edit scopes, so a failure can roll them back and close the document
def tx(d, name):
    t = Transaction(d, name); o = t.GetFailureHandlingOptions(); o.SetFailuresPreprocessor(Quiet()); t.SetFailureHandlingOptions(o); t.Start(); OPEN.append(t); return t

report = {'notes': []}
OPENED = bool(SPEC.get('open'))
if OPENED:
    def safe(pth):
        q = os.path.normpath(pth).replace('\\', '/').lower()
        if '/testbuildings/2027/' not in q or not os.path.basename(q).startswith('mtl_') or not q.endswith('.rvt'):
            raise Exception('refusing to open or save %s: only mtl_*.rvt under testbuildings/2027' % pth)
        for od in app.Documents:
            if od.PathName and os.path.normpath(od.PathName).lower() == os.path.normpath(pth).lower():
                raise Exception('%s is open in Revit; close it first' % pth)
        return q
    if safe(SPEC['open']) == safe(SPEC['save_as']): raise Exception('open and save_as are the same file')
    d = app.OpenDocumentFile(SPEC['open'])
else:
    d = app.NewProjectDocument(SPEC['template'])
CATS = {}
def cid(bic):
    if bic not in CATS: CATS[bic] = eid(Category.GetCategory(d, bic).Id)
    return CATS[bic]
MARKS, ROOMS = {}, {}
if OPENED:
    for e in FilteredElementCollector(d).WhereElementIsNotElementType().ToElements():
        if e.Category is None: continue
        mp = e.get_Parameter(BuiltInParameter.ALL_MODEL_MARK)
        mv = mp.AsString() if mp else None
        if mv: MARKS[(eid(e.Category.Id), mv)] = e
    for e in FilteredElementCollector(d).OfCategory(BuiltInCategory.OST_Rooms).ToElements():
        ROOMS[(eid(e.LevelId), e.get_Parameter(BuiltInParameter.ROOM_NAME).AsString())] = e
def found(bic, mark):
    # change mode: the element already in the opened model with this Mark, else None (always None for a new model)
    return MARKS.get((cid(bic), mark)) if OPENED and mark else None
def set_mark(e, v):
    mk = e.get_Parameter(BuiltInParameter.ALL_MODEL_MARK)
    if mk and v and mk.AsString() != v: mk.Set(v)
try:
    # ---------- levels ----------
    t = tx(d, 'Levels')
    have = sorted(FilteredElementCollector(d).OfClass(Level).ToElements(), key=lambda l: l.Elevation)
    levels = {}
    specl = SPEC.get('levels') or [{'name': have[0].Name, 'elev_mm': have[0].Elevation / MM}]
    byname = dict((l.Name, l) for l in have) if OPENED else {}
    # set elevations top-down when lowering would collide, bottom-up otherwise: simplest is set all to temp first
    for i, L in enumerate(specl):
        lv = byname.get(L['name']) or (have[i] if i < len(have) and not OPENED else Level.Create(d, L['elev_mm'] * MM))
        lv.Elevation = L['elev_mm'] * MM
        if lv.Name != L['name']: lv.Name = L['name']
        levels[L['name']] = lv
    if not specl or len(specl) < len(have):
        for lv in have[len(specl):]: levels.setdefault(lv.Name, lv)
    lvl0 = levels[specl[0]['name']]
    def LV(name): return levels[name] if name else lvl0
    t.Commit()

    # ---------- change mode: move the whole building (walls, slabs, roofs, rooms, stairs, free-standing pieces; whatever
    # is hosted on them follows its host). The lot line, levels and views stay. ----------
    if OPENED and SPEC.get('move_mm'):
        t = tx(d, 'Move building')
        ids = []
        for cls in (Wall, Floor, FootPrintRoof, Stairs):
            ids += [e.Id for e in FilteredElementCollector(d).OfClass(cls).WhereElementIsNotElementType().ToElements()]
        ids += [e.Id for e in FilteredElementCollector(d).OfCategory(BuiltInCategory.OST_Rooms).ToElements()]
        # level-based furniture reports its Level as Host, so 'unhosted' means no host or a Level host
        ids += [e.Id for e in FilteredElementCollector(d).OfClass(FamilyInstance).ToElements() if e.Host is None or isinstance(e.Host, Level)]
        ids += [e.Id for e in FilteredElementCollector(d).OfClass(Railing).ToElements() if e.HostId == ElementId.InvalidElementId]
        ids += [e.Id for e in FilteredElementCollector(d).OfClass(Opening).ToElements() if e.Host is None]
        def where(e):
            if isinstance(e, SpatialElement):   # a room's box follows its boundary late; its point is what moves
                lc = e.Location
                return lc.Point if lc is not None else None
            bb = e.get_BoundingBox(None)
            if bb is not None: return (bb.Min + bb.Max) / 2
            lc = e.Location
            return lc.Point if hasattr(lc, 'Point') else None
        watch = [e for e in FilteredElementCollector(d).WhereElementIsNotElementType().ToElements()
                 if e.Category is not None and e.get_Parameter(BuiltInParameter.ALL_MODEL_MARK) is not None
                 and e.get_Parameter(BuiltInParameter.ALL_MODEL_MARK).AsString()]
        watch += list(FilteredElementCollector(d).OfCategory(BuiltInCategory.OST_Rooms).ToElements())
        before = dict((eid(e.Id), where(e)) for e in watch)
        dx, dy = SPEC['move_mm']
        lid = List[ElementId]()
        for i in ids: lid.Add(i)
        ElementTransformUtils.MoveElements(d, lid, XYZ(dx * MM, dy * MM, 0))
        d.Regenerate()
        want = XYZ(dx * MM, dy * MM, 0); off = []
        for e in watch:
            a, b2 = before.get(eid(e.Id)), where(e)
            if a is None or b2 is None: continue
            if (b2 - a - want).GetLength() > 5 * MM:
                mk = e.get_Parameter(BuiltInParameter.ALL_MODEL_MARK)
                off.append('%s %s moved %s' % (e.Category.Name, (mk.AsString() if mk else None) or nm(e), [round(v / MM) for v in (b2.X - a.X, b2.Y - a.Y, b2.Z - a.Z)]))
        report['moved'] = {'elements': len(ids), 'checked': len(watch), 'not_moved_as_asked': off}
        t.Commit()

    # ---------- shared parameters ----------
    t = tx(d, 'Parameters')
    old = app.SharedParametersFilename
    tmp = os.path.join(tempfile.gettempdir(), 'obc_testbuilding_sp.txt'); open(tmp, 'w').close()
    app.SharedParametersFilename = tmp
    grp = app.OpenSharedParameterFile().Groups.Create('OpenBEP test')
    CAT = {'Rooms': BuiltInCategory.OST_Rooms, 'Windows': BuiltInCategory.OST_Windows, 'Doors': BuiltInCategory.OST_Doors, 'Stairs': BuiltInCategory.OST_Stairs,
           'FireAlarmDevices': BuiltInCategory.OST_FireAlarmDevices, 'ProjectInformation': BuiltInCategory.OST_ProjectInformation,
           'Railings': BuiltInCategory.OST_StairsRailing, 'Walls': BuiltInCategory.OST_Walls, 'Levels': BuiltInCategory.OST_Levels,
           'Floors': BuiltInCategory.OST_Floors, 'Roofs': BuiltInCategory.OST_Roofs}
    made = []
    bound = set()
    it = d.ParameterBindings.ForwardIterator()
    while it.MoveNext(): bound.add(it.Key.Name)
    for p in SPEC['parameters']:
        if p.get('defect') == 'not-shared': continue   # made in the family, not here
        if p['name'] in bound: continue                # change mode: bound in an earlier version, left as it is
        o = ExternalDefinitionCreationOptions(p['name'], PT[p['type']])
        g = GUIDS.get(p['name']) if p['guid'] == 'openbep' else (p['guid'] if len(p['guid']) == 36 else str(uuid.uuid4()))
        o.GUID = Guid(g)
        df = grp.Definitions.Create(o)
        cs = app.Create.NewCategorySet()
        for c in (p['on'] if isinstance(p['on'], list) else [p['on']]): cs.Insert(Category.GetCategory(d, CAT[c]))
        b = app.Create.NewInstanceBinding(cs) if p['binding'] == 'instance' else app.Create.NewTypeBinding(cs)
        d.ParameterBindings.Insert(df, b, DATA_GROUP)
        made.append(p['name'] + ' ' + g)
    app.SharedParametersFilename = old or ''
    t.Commit()

    def fill(el, values, where):
        for k, v in values.items():
            if v is None: continue
            prm = el.LookupParameter(k)
            if prm is None:
                et = d.GetElement(el.GetTypeId()) if el.GetTypeId() != ElementId.InvalidElementId else None
                prm = et.LookupParameter(k) if et else None
            if prm is None: report['notes'].append('%s: no parameter %s' % (where, k)); continue
            if prm.IsReadOnly: report['notes'].append('%s: %s is read-only' % (where, k)); continue
            if prm.StorageType == StorageType.String: prm.Set(str(v))
            elif prm.StorageType == StorageType.Integer: prm.Set(int(v))
            elif spec_of(prm) == PT['Area']: prm.Set(float(v) / 0.09290304)
            elif spec_of(prm) == PT['Length']: prm.Set(float(v) * MM)
            else: prm.Set(float(v))

    def pick(cat, want, cls=FamilySymbol):
        syms = list(FilteredElementCollector(d).OfCategory(cat).OfClass(cls).ToElements())
        lab = lambda s: (s.FamilyName + ' : ' + nm(s)) if hasattr(s, 'FamilyName') else nm(s)
        hit = [s for s in syms if not want or want.lower() in lab(s).lower()]
        if not hit: raise Exception('No type matching %r; have %s' % (want, [lab(s) for s in syms]))
        s = hit[0]
        if isinstance(s, FamilySymbol) and not s.IsActive: s.Activate(); d.Regenerate()
        return s, lab(s)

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
        wa = found(BuiltInCategory.OST_Walls, s['id']) or Wall.Create(d, Line.CreateBound(P(*s['from']), P(*s['to'])), lv.Id, False)
        wa.get_Parameter(BuiltInParameter.WALL_USER_HEIGHT_PARAM).Set(s['height_mm'] * MM)
        if s.get('type'):
            wt, _ = pick(BuiltInCategory.OST_Walls, s['type'], WallType)
            if wa.GetTypeId() != wt.Id: wa.ChangeTypeId(wt.Id)
        set_mark(wa, s['id'])
        fill(wa, s.get('values', {}), 'wall ' + s['id'])
        walls[s['id']] = (wa, s)
    d.Regenerate()

    def pick_soft(cat, want, cls):
        try: return pick(cat, want, cls)
        except Exception as e:
            report['notes'].append('%s; used the first' % e); return pick(cat, '', cls)
    def curves(pts, z=0.0):
        return [Line.CreateBound(P(pts[i][0], pts[i][1]) + XYZ(0, 0, z), P(pts[(i + 1) % len(pts)][0], pts[(i + 1) % len(pts)][1]) + XYZ(0, 0, z))
                for i in range(len(pts))]

    # ---------- floor slabs: top at the level (offset_mm moves it), outline on the wall centrelines ----------
    report['floors'] = []
    for fl in SPEC.get('floors', []):
        lv = LV(fl.get('level'))
        ft, flab = pick_soft(BuiltInCategory.OST_Floors, fl.get('type', ''), FloorType)
        fe = found(BuiltInCategory.OST_Floors, fl.get('name'))
        if fe is not None: pass
        elif hasattr(Floor, 'Create'):
            cl = CurveLoop()
            for c in curves(fl['outline']): cl.Append(c)
            loops = List[CurveLoop](); loops.Add(cl)
            fe = Floor.Create(d, loops, ft.Id, lv.Id)
        else:
            ca = CurveArray()
            for c in curves(fl['outline'], lv.Elevation): ca.Append(c)
            fe = d.Create.NewFloor(ca, ft, lv, False)
        if fl.get('offset_mm'): fe.get_Parameter(BuiltInParameter.FLOOR_HEIGHTABOVELEVEL_PARAM).Set(fl['offset_mm'] * MM)
        mk = fe.get_Parameter(BuiltInParameter.ALL_MODEL_MARK)
        if mk and fl.get('name'): mk.Set(fl['name'])
        fill(fe, fl.get('values', {}), 'floor ' + fl.get('name', ''))
        report['floors'].append('%s | %s | %s' % (fl.get('name'), fl.get('level'), flab))

    # ---------- roofs: flat footprint roofs, raised offset_mm above their level (to the wall tops) ----------
    report['roofs'] = []
    for rf in SPEC.get('roofs', []):
        lv = LV(rf.get('level'))
        rt, rlab = pick_soft(BuiltInCategory.OST_Roofs, rf.get('type', ''), RoofType)
        roof = found(BuiltInCategory.OST_Roofs, rf.get('name'))
        if roof is not None:
            fill(roof, rf.get('values', {}), 'roof ' + rf.get('name', '')); report['roofs'].append('%s | %s | kept' % (rf.get('name'), rf.get('level'))); continue
        ca = CurveArray()
        for c in curves(rf['outline'], lv.Elevation): ca.Append(c)
        if IRON:
            mca = ModelCurveArray(); roof = d.Create.NewFootPrintRoof(ca, lv, rt, mca)
        else:
            res = d.Create.NewFootPrintRoof(ca, lv, rt, ModelCurveArray())
            roof, mca = (res[0], res[1]) if isinstance(res, tuple) else (res, None)
        for mc in (list(mca) if mca is not None else []):
            try: roof.set_DefinesSlope(mc, False)
            except Exception:
                try: roof.DefinesSlope[mc] = False
                except Exception as e: report['notes'].append('roof slope: %s' % e)
        if rf.get('offset_mm'): roof.get_Parameter(BuiltInParameter.ROOF_LEVEL_OFFSET_PARAM).Set(rf['offset_mm'] * MM)
        mk = roof.get_Parameter(BuiltInParameter.ALL_MODEL_MARK)
        if mk and rf.get('name'): mk.Set(rf['name'])
        fill(roof, rf.get('values', {}), 'roof ' + rf.get('name', ''))
        report['roofs'].append('%s | %s | %s' % (rf.get('name'), rf.get('level'), rlab))

    # ---------- shaft openings: a hole through every floor and roof between two levels (a light well) ----------
    report['shafts'] = []
    for sh in SPEC.get('shafts', []):
        op = found(BuiltInCategory.OST_ShaftOpening, sh.get('name'))
        if op is None:
            ca = CurveArray()
            for c in curves(sh['outline'], LV(sh['base_level']).Elevation): ca.Append(c)
            op = d.Create.NewOpening(LV(sh['base_level']), LV(sh['top_level']), ca)
            for k, pn in (('base_offset_mm', 'Base Offset'), ('top_offset_mm', 'Top Offset')):
                if sh.get(k) is not None:
                    pr = op.LookupParameter(pn)
                    if pr and not pr.IsReadOnly: pr.Set(sh[k] * MM)
                    else: report['notes'].append('shaft %s: no %s' % (sh.get('name'), pn))
            set_mark(op, sh.get('name'))
        report['shafts'].append(sh.get('name'))

    # ---------- a light wall material (the template's walls render near black in a shaded 3D view) ----------
    if SPEC.get('wall_colour') and not OPENED:   # change mode: the walls already have it
        r_, g_, b_ = SPEC['wall_colour']
        mid = Material.Create(d, 'OBC light wall finish'); mat = d.GetElement(mid)
        mat.Color = Color(r_, g_, b_)
        try: mat.UseRenderAppearanceForShading = False
        except Exception: pass
        done_t = set()
        for wa, s in walls.values():
            wt = d.GetElement(wa.GetTypeId())
            if eid(wt.Id) in done_t: continue
            done_t.add(eid(wt.Id))
            cs = wt.GetCompoundStructure()
            if cs is None: continue
            for i in range(cs.LayerCount): cs.SetMaterialId(i, mid)
            wt.SetCompoundStructure(cs)
        report['wall_colour'] = '%d wall types' % len(done_t)
    d.Regenerate()

    rooms = {}
    for r in SPEC['rooms']:
        rm = ROOMS.get((eid(LV(r.get('level')).Id), r['name'])) or d.Create.NewRoom(LV(r.get('level')), UV(r['x_mm'] * MM, r['y_mm'] * MM))
        if rm.get_Parameter(BuiltInParameter.ROOM_NAME).AsString() != r['name']: rm.Name = r['name']
        fill(rm, r.get('values', {}), r['name']); rooms[r['name']] = rm
        # Revit's default room top is 8 ft above the level, below a ceiling-mounted alarm; take the room up to the
        # tallest wall on its level (or height_mm) so devices on the ceiling are inside the room
        hs = [s['height_mm'] for s in segs if LV(s.get('level')).Id == LV(r.get('level')).Id]
        rm.get_Parameter(BuiltInParameter.ROOM_UPPER_OFFSET).Set(r.get('height_mm', max(hs) if hs else 2700) * MM)

    def place_opening(op, cat, what):
        wa, s = walls[op['wall']]
        if OPENED and not op.get('name'): raise Exception('change mode needs a name on every window and door (%s)' % what)
        sym, lab = pick(cat, op.get('type'))
        if op.get('width_mm'):
            # a leaf width the template has no type for (a 711 mm bathroom door): a copy of the picked type, Width changed
            tn = '%s w%d' % (nm(sym), op['width_mm'])
            same = [x for x in FilteredElementCollector(d).OfClass(FamilySymbol).ToElements() if x.FamilyName == sym.FamilyName and nm(x) == tn]
            if same: sym = same[0]
            else:
                sym = sym.Duplicate(tn); sym.LookupParameter('Width').Set(op['width_mm'] * MM)
            if not sym.IsActive: sym.Activate(); d.Regenerate()
            lab = sym.FamilyName + ' : ' + tn
        fi = found(cat, op.get('name'))
        if fi is not None:
            if fi.GetTypeId() != sym.Id: fi.ChangeTypeId(sym.Id)
        else:
            a, b = P(*s['from']), P(*s['to']); dirv = (b - a).Normalize()
            if 'at_mm' in op: loc = a + dirv * (op['at_mm'] * MM)
            elif 'x_mm' in op or 'y_mm' in op:
                loc = wa.Location.Curve.Project(P(op.get('x_mm', s['from'][0]), op.get('y_mm', s['from'][1]))).XYZPoint
            else: loc = wa.Location.Curve.Evaluate(0.5, True)
            fi = d.Create.NewFamilyInstance(loc, sym, wa, LV(s.get('level')), Structure.StructuralType.NonStructural)
        if 'sill_mm' in op: fi.get_Parameter(BuiltInParameter.INSTANCE_SILL_HEIGHT_PARAM).Set(op['sill_mm'] * MM)
        set_mark(fi, op.get('name'))
        fill(fi, op.get('values', {}), what)
        return lab
    report['windows'] = [place_opening(o, BuiltInCategory.OST_Windows, 'window in ' + o.get('in_room', '?')) for o in SPEC.get('windows', [])]
    report['doors'] = [place_opening(o, BuiltInCategory.OST_Doors, 'door ' + o.get('name', '')) for o in SPEC.get('doors', [])]

    report['alarms'] = []
    if SPEC.get('alarms'):
        path = SPEC['families']['smoke_alarm']
        fam = load_family(path)
        if fam is None: raise Exception('Could not load ' + path)
        sym = d.GetElement(list(fam.GetFamilySymbolIds())[0])
        if not sym.IsActive: sym.Activate(); d.Regenerate()
        for al in SPEC['alarms']:
            ex = found(BuiltInCategory.OST_FireAlarmDevices, al.get('name'))
            if ex is not None:
                fill(ex, al.get('values', {}), 'alarm ' + al.get('name', '')); report['alarms'].append(al.get('name')); continue
            lv = LV(al.get('level'))
            if 'room' in al:
                rr = [r for r in SPEC['rooms'] if r['name'] == al['room']][0]; x, y = rr['x_mm'], rr['y_mm']
            else: x, y = al['x_mm'], al['y_mm']
            fi = d.Create.NewFamilyInstance(P(x, y, 0) + XYZ(0, 0, lv.Elevation), sym, lv, Structure.StructuralType.NonStructural)
            off = fi.get_Parameter(BuiltInParameter.INSTANCE_FREE_HOST_OFFSET_PARAM) or fi.get_Parameter(BuiltInParameter.INSTANCE_ELEVATION_PARAM)
            if off and not off.IsReadOnly:
                off.Set(al.get('height_mm', 2400) * MM)
                # the floor slab above hangs below its level, so a device at the wall top can sit in the slab, outside
                # every room: lower it in 50 mm steps (up to 600 mm) until its room finds it, i.e. just under the ceiling
                tgt = rooms.get(al.get('room'))
                for _ in range(12):
                    d.Regenerate(); pt = fi.Location.Point
                    if tgt is None or tgt.IsPointInRoom(pt - XYZ(0, 0, 0.05)): break
                    off.Set(off.AsDouble() - 50 * MM)
            mk = fi.get_Parameter(BuiltInParameter.ALL_MODEL_MARK)
            if mk and al.get('name'): mk.Set(al['name'])
            fill(fi, al.get('values', {}), 'alarm ' + al.get('name', ''))
            report['alarms'].append(al.get('name') or al.get('room'))

    # ---------- wall openings with no door leaf (a pocket door stand-in: the template has no sliding door) ----------
    report['openings'] = []
    for op in SPEC.get('openings', []):
        wa, s = walls[op['wall']]; lv = LV(s.get('level'))
        if OPENED and [o for o in FilteredElementCollector(d).OfClass(Opening).ToElements() if o.Host is not None and o.Host.Id == wa.Id]:
            report['openings'].append((op.get('name') or op['wall']) + ' (kept)'); continue
        a, b = P(*s['from']), P(*s['to']); dirv = (b - a).Normalize()
        c = wa.Location.Curve.Project(P(op.get('x_mm', s['from'][0]), op.get('y_mm', s['from'][1]))).XYZPoint
        z0 = lv.Elevation + op.get('sill_mm', 0) * MM
        p1 = XYZ(c.X, c.Y, z0) - dirv * (op['width_mm'] * MM / 2)
        p2 = XYZ(c.X, c.Y, z0 + op['height_mm'] * MM) + dirv * (op['width_mm'] * MM / 2)
        d.Create.NewOpening(wa, p1, p2)
        report['openings'].append(op.get('name') or op['wall'])

    # ---------- furniture and fixtures ----------
    # Each entry: family_path (an .rfa) or family (one already in the template), type (substring of the type name;
    # with type_name and type_values a copy of that type is made with those values), room | x_mm/y_mm (where the
    # middle of its bounding box goes), level, rotation_deg (about the vertical, counter-clockwise), and face_of (a wall
    # id) for face-hosted families: placed on the side of that wall facing the point, centred along the wall there.
    report['furniture'] = []
    fams = {}
    def fam_symbols(f):
        if 'family_path' in f:
            path = f['family_path']
            if path not in fams:
                fam = load_family(path)
                if fam is not None: fams[path] = fam
                else:
                    want = os.path.splitext(os.path.basename(path))[0]
                    hit = [x for x in FilteredElementCollector(d).OfClass(Family).ToElements() if nm(x) == want]
                    if not hit: raise Exception('Could not load ' + path)
                    fams[path] = hit[0]
            return [d.GetElement(i) for i in fams[path].GetFamilySymbolIds()]
        return [x for x in FilteredElementCollector(d).OfClass(FamilySymbol).ToElements() if x.FamilyName == f['family']]
    for f in SPEC.get('furniture', []):
        ex = [e for (c_, m_), e in MARKS.items() if m_ == f.get('name') and isinstance(e, FamilyInstance)] if OPENED and f.get('name') else []
        if ex:
            fill(ex[0], f.get('values', {}), 'furniture ' + f.get('name', '')); report['furniture'].append(f.get('name') + ' | kept'); continue
        syms = fam_symbols(f)
        if f.get('type_name'):
            same = [x for x in syms if nm(x) == f['type_name']]
            if same: sym = same[0]
            else:
                base = [x for x in syms if not f.get('type') or f['type'].lower() in nm(x).lower()]
                if not base: raise Exception('No type %r in %s' % (f.get('type'), f.get('family_path') or f.get('family')))
                sym = base[0].Duplicate(f['type_name']); fill(sym, f.get('type_values', {}), 'type ' + f['type_name'])
        else:
            hit = [x for x in syms if not f.get('type') or f['type'].lower() in nm(x).lower()]
            if not hit: raise Exception('No type %r in %s; have %s' % (f.get('type'), f.get('family_path') or f.get('family'), [nm(x) for x in syms]))
            sym = hit[0]
        if not sym.IsActive: sym.Activate(); d.Regenerate()
        lv = LV(f.get('level'))
        if 'room' in f:
            rr = [r for r in SPEC['rooms'] if r['name'] == f['room']][0]; x, y = rr['x_mm'], rr['y_mm']
        else: x, y = f['x_mm'], f['y_mm']
        T = P(x, y, 0) + XYZ(0, 0, lv.Elevation)
        base_z = lv.Elevation + f.get('base_mm', 0) * MM   # where the underside goes
        if f.get('face_of'):
            wa, s = walls[f['face_of']]
            crv = wa.Location.Curve; dirv = (crv.GetEndPoint(1) - crv.GetEndPoint(0)).Normalize()
            q = crv.Project(XYZ(T.X, T.Y, crv.GetEndPoint(0).Z)).XYZPoint; q = XYZ(q.X, q.Y, lv.Elevation)
            ref = None
            for side in (ShellLayerType.Interior, ShellLayerType.Exterior):
                for r in HostObjectUtils.GetSideFaces(wa, side):
                    fc = wa.GetGeometryObjectFromReference(r)
                    if fc.FaceNormal.DotProduct(T - q) > 0: ref = r
            if ref is None: raise Exception('No face of %s faces %s' % (f['face_of'], f.get('name')))
            fi = d.Create.NewFamilyInstance(ref, q, dirv, sym)
            d.Regenerate()
            bb = fi.get_BoundingBox(None); c = (bb.Min + bb.Max) / 2
            ElementTransformUtils.MoveElement(d, fi.Id, dirv * (T - c).DotProduct(dirv) + XYZ(0, 0, base_z - bb.Min.Z))
        else:
            if sym.Family.FamilyPlacementType == FamilyPlacementType.WorkPlaneBased:
                # work-plane-based families ignore the point's Z and the level overload drops them on the ground plane;
                # hosting them on the level's own plane puts them on the storey
                fi = d.Create.NewFamilyInstance(lv.GetPlaneReference(), T, XYZ.BasisX, sym)
            else:
                fi = d.Create.NewFamilyInstance(T, sym, lv, Structure.StructuralType.NonStructural)
            if f.get('rotation_deg'):
                ElementTransformUtils.RotateElement(d, fi.Id, Line.CreateBound(T, T + XYZ.BasisZ), f['rotation_deg'] * 3.141592653589793 / 180)
            d.Regenerate()
            bb = fi.get_BoundingBox(None); c = (bb.Min + bb.Max) / 2
            ElementTransformUtils.MoveElement(d, fi.Id, XYZ(T.X - c.X, T.Y - c.Y, base_z - bb.Min.Z))
        # (families differ in whether the insertion point's Z is read as absolute or as an offset; this puts every
        # piece's underside on its level)
        if f.get('name'):
            mk = fi.get_Parameter(BuiltInParameter.ALL_MODEL_MARK)
            if mk: mk.Set(f['name'])
        fill(fi, f.get('values', {}), 'furniture ' + f.get('name', ''))
        d.Regenerate()
        bb = fi.get_BoundingBox(None)
        dz = base_z - bb.Min.Z
        if abs(dz) > MM:
            # face-based pieces hosted on an upper storey's wall keep their Z as an offset from the host's base level,
            # so a plain move is undone on regenerate; shift the elevation parameter instead, then fall back to a move
            ep = fi.get_Parameter(BuiltInParameter.INSTANCE_ELEVATION_PARAM) or fi.LookupParameter('Elevation from Level')
            if ep and not ep.IsReadOnly: ep.Set(ep.AsDouble() + dz)
            else: ElementTransformUtils.MoveElement(d, fi.Id, XYZ(0, 0, dz))
            d.Regenerate(); bb = fi.get_BoundingBox(None)
        report['furniture'].append('%s | %s : %s | %dx%dx%d | base %+d' % (f.get('name', ''), sym.FamilyName, nm(sym),
            round((bb.Max.X - bb.Min.X) / MM), round((bb.Max.Y - bb.Min.Y) / MM), round((bb.Max.Z - bb.Min.Z) / MM), round((bb.Min.Z - lv.Elevation) / MM)))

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
        ex = found(BuiltInCategory.OST_StairsRailing, rl.get('name'))
        if ex is not None:
            fill(ex, rl.get('values', {}), 'railing ' + rl.get('name', '')); report['railings'].append(rl.get('name') + ' (kept)'); continue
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

    # ---------- stairs: each in its own edit scope ----------
    report['stairs'] = []
    for st in SPEC.get('stairs', []):
        b, tp = LV(st['base_level']), LV(st['top_level'])
        ex = found(BuiltInCategory.OST_Stairs, st.get('name'))
        if ex is not None:
            # change mode: the stair stays; its values, and its railings' types and values, are set again
            t = tx(d, 'Stair values'); stairs = ex
            fill(stairs, st.get('values', {}), 'stair ' + st.get('name', ''))
            have_r = sorted([d.GetElement(ri) for ri in stairs.GetAssociatedRailings()], key=lambda r: eid(r.Id))
            RL = st.get('railings', []); rails = []
            for i, ra in enumerate(have_r):
                if RL:
                    k = min(i, len(RL) - 1); rt_ = rail_type(RL[k].get('type'), RL[k].get('height_mm'), RL[k].get('kind', 'Handrail'))
                    if ra.GetTypeId() != rt_.Id: ra.ChangeTypeId(rt_.Id)
                    fill(ra, RL[k].get('values', {}), 'stair railing')
                elif st.get('rail_values'): fill(ra, st['rail_values'], 'stair railing')
                rails.append(nm(d.GetElement(ra.GetTypeId())))
            t.Commit()
            report['stairs'].append({'name': st.get('name'), 'kept': True, 'risers': stairs.ActualRisersNumber, 'railings': rails}); continue
        sc = StairsEditScope(d, 'Stair ' + st.get('name', '')); OPEN.append(sc)
        sid = sc.Start(b.Id, tp.Id)
        t = tx(d, 'Stair run')
        stairs = d.GetElement(sid)
        if st.get('type'):
            stt, _ = pick(BuiltInCategory.OST_Stairs, st['type'], StairsType); stairs.ChangeTypeId(stt.Id)
        stairs.DesiredRisersNumber = int(st['risers'])
        if st.get('tread_mm'): stairs.ActualTreadDepth = st['tread_mm'] * MM
        dx = {'x': (1, 0), '-x': (-1, 0), 'y': (0, 1), '-y': (0, -1)}[st.get('direction', 'x')]
        n = int(st['risers']); tread = (st.get('tread_mm') or 280)
        sx, sy = st['start']; ex, ey = sx + dx[0] * tread * (n - 1), sy + dx[1] * tread * (n - 1)
        path = Line.CreateBound(P(sx, sy) + XYZ(0, 0, b.Elevation), P(ex, ey) + XYZ(0, 0, b.Elevation))
        run = StairsRun.CreateStraightRun(d, sid, path, StairsRunJustification.Center)
        if st.get('width_mm'): run.ActualRunWidth = st['width_mm'] * MM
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
        elif st.get('rail_values'):
            # keep Revit's default railings, but fill them
            for ri in stairs.GetAssociatedRailings():
                ra = d.GetElement(ri)
                fill(ra, st['rail_values'], 'stair railing'); rails.append(nm(d.GetElement(ra.GetTypeId())))
        t.Commit()
        report['stairs'].append({'name': st.get('name'), 'risers': stairs.ActualRisersNumber, 'rise_mm': round(stairs.ActualRiserHeight / MM, 1),
                                 'tread_mm': round(stairs.ActualTreadDepth / MM, 1), 'railings': rails})
except Exception:
    ei = sys.exc_info()
    for o in reversed(OPEN):
        try:
            if isinstance(o, StairsEditScope):
                if o.IsActive: o.Cancel()
            elif o.GetStatus() == TransactionStatus.Started: o.RollBack()
        except Exception: pass
    try: d.Close(False)
    except Exception: pass
    if IRON: exec('raise ei[0], ei[1], ei[2]')   # Python 2 syntax, parsed only under IronPython
    raise ei[1].with_traceback(ei[2])

# ---------- views: a floor plan for every level, all plans/elevations/sections at 1:50 (Sam: smaller text than 1:100) ----------
SCALE = int(SPEC.get('view_scale', 50))
t = Transaction(d, 'Views'); t.Start()
try:
    vft = [v for v in FilteredElementCollector(d).OfClass(ViewFamilyType) if v.ViewFamily == ViewFamily.FloorPlan][0]
    planned = set(eid(v.GenLevel.Id) for v in FilteredElementCollector(d).OfClass(ViewPlan)
                  if not v.IsTemplate and v.ViewType == ViewType.FloorPlan and v.GenLevel is not None)
    for lv in levels.values():
        if eid(lv.Id) not in planned:
            ViewPlan.Create(d, vft.Id, lv.Id)
    scaled = 0
    for v in FilteredElementCollector(d).OfClass(View):
        if v.IsTemplate or v.ViewType not in (ViewType.FloorPlan, ViewType.CeilingPlan, ViewType.AreaPlan,
                                              ViewType.Elevation, ViewType.Section, ViewType.Detail): continue
        if v.ViewTemplateId != ElementId.InvalidElementId: v.ViewTemplateId = ElementId.InvalidElementId
        try: v.Scale = SCALE; scaled += 1
        except Exception as e: report['notes'].append('scale %s: %s' % (v.Name, e))
    report['views_scaled'] = scaled
    t.Commit()
except Exception as e:
    t.RollBack(); report['notes'].append('views step failed: %s' % e)

# ---------- site: the lot line (assumed lot), as a property line, else as model lines on the level nearest grade ----------
site = SPEC.get('site')
if site and site.get('lot_mm') and not OPENED:   # change mode: drawn in the first version, never moved
    t = Transaction(d, 'Lot line'); t.Start()
    try:
        pts = site['lot_mm']
        segs = [Line.CreateBound(P(pts[i][0], pts[i][1]), P(pts[(i + 1) % len(pts)][0], pts[(i + 1) % len(pts)][1])) for i in range(len(pts))]
        try:
            loop = CurveLoop()
            for c in segs: loop.Append(c)
            ll = List[CurveLoop](); ll.Add(loop)
            PropertyLine.Create(d, ll)   # not in every Revit API version; fall back below
            report['lot_line'] = 'property line'
        except Exception as e:
            report['notes'].append('property line: %s; drew model lines instead' % e)
            base = sorted(levels.values(), key=lambda lv: abs(lv.Elevation))[0]
            up = XYZ(0, 0, base.Elevation)
            sp = SketchPlane.Create(d, Plane.CreateByNormalAndOrigin(XYZ.BasisZ, up))
            for c in segs:
                mc = d.Create.NewModelCurve(Line.CreateBound(c.GetEndPoint(0) + up, c.GetEndPoint(1) + up), sp)
            report['lot_line'] = 'model lines on ' + base.Name
        t.Commit()
    except Exception as e:
        t.RollBack(); report['notes'].append('lot line step failed: %s' % e)

out = SPEC['save_as']
if not os.path.isdir(os.path.dirname(out)): os.makedirs(os.path.dirname(out))
so = SaveAsOptions(); so.OverwriteExistingFile = True
ids = {}
for e in FilteredElementCollector(d).WhereElementIsNotElementType().ToElements():
    if e.Category is None: continue
    mp = e.get_Parameter(BuiltInParameter.ALL_MODEL_MARK); mv = mp.AsString() if mp else None
    if mv: ids['%s|%s' % (e.Category.Name, mv)] = eid(e.Id)
for e in FilteredElementCollector(d).OfCategory(BuiltInCategory.OST_Rooms).ToElements():
    ids['Rooms|%s|%s' % (d.GetElement(e.LevelId).Name, e.get_Parameter(BuiltInParameter.ROOM_NAME).AsString())] = eid(e.Id)
report['ids'] = ids
report.update({'saved': out, 'parameters': made, 'rooms': list(rooms.keys()), 'levels': dict((k, round(v.Elevation / MM)) for k, v in levels.items())})
d.SaveAs(out, so)
try: d.Close(False)
except Exception: report['notes'].append('Close raised; the document may still be open')
OUT = json.dumps(report)
