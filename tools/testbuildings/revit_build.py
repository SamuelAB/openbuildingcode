# Runs inside Revit 2020 through RevitBridge (IronPython 2.7). build.py puts SPEC (the building's JSON) and
# GUIDS (OpenBEP name -> GUID) above this text. It makes a new project from the template, binds the
# parameters as the spec says (right or deliberately wrong), draws walls, rooms and windows, fills values,
# and saves a copy. It never touches the document that is open in Revit.
import os, uuid, tempfile
from Autodesk.Revit.DB import *
from System import Guid

MM = 1.0 / 304.8
def P(x, y, z=0.0): return XYZ(x * MM, y * MM, z * MM)

d = app.NewProjectDocument(SPEC['template'])
t = Transaction(d, 'Build ' + SPEC['name']); t.Start()
try:
    lvl = FilteredElementCollector(d).OfClass(Level).FirstElement()
    W = SPEC['walls']; w, dp, h = W['width_mm'], W['depth_mm'], W['height_mm']
    walls = {}
    for side, a, b in [('south', P(0, 0), P(w, 0)), ('east', P(w, 0), P(w, dp)), ('north', P(w, dp), P(0, dp)), ('west', P(0, dp), P(0, 0))]:
        walls[side] = Wall.Create(d, Line.CreateBound(a, b), lvl.Id, False)
        walls[side].get_Parameter(BuiltInParameter.WALL_USER_HEIGHT_PARAM).Set(h * MM)
    for x in W.get('partitions_x_mm', []):
        Wall.Create(d, Line.CreateBound(P(x, 0), P(x, dp)), lvl.Id, False).get_Parameter(BuiltInParameter.WALL_USER_HEIGHT_PARAM).Set(h * MM)
    d.Regenerate()

    # shared parameters: write a temporary file holding each definition with the GUID the spec asks for
    old = app.SharedParametersFilename
    tmp = os.path.join(tempfile.gettempdir(), 'obc_testbuilding_sp.txt'); open(tmp, 'w').close()
    app.SharedParametersFilename = tmp
    grp = app.OpenSharedParameterFile().Groups.Create('OpenBEP test')
    PT = {'Text': ParameterType.Text, 'YesNo': ParameterType.YesNo, 'Integer': ParameterType.Integer, 'Number': ParameterType.Number, 'Area': ParameterType.Area, 'Length': ParameterType.Length}
    CAT = {'Rooms': BuiltInCategory.OST_Rooms, 'Windows': BuiltInCategory.OST_Windows, 'Doors': BuiltInCategory.OST_Doors, 'Stairs': BuiltInCategory.OST_Stairs}
    made = []
    for p in SPEC['parameters']:
        o = ExternalDefinitionCreationOptions(p['name'], PT[p['type']])
        g = GUIDS.get(p['name']) if p['guid'] == 'openbep' else (p['guid'] if len(p['guid']) == 36 else str(uuid.uuid4()))
        o.GUID = Guid(g)
        df = grp.Definitions.Create(o)
        cs = app.Create.NewCategorySet(); cs.Insert(d.Settings.Categories.get_Item(CAT[p['on']]))
        b = app.Create.NewInstanceBinding(cs) if p['binding'] == 'instance' else app.Create.NewTypeBinding(cs)
        d.ParameterBindings.Insert(df, b, BuiltInParameterGroup.PG_DATA)
        made.append(p['name'] + ' ' + g)
    app.SharedParametersFilename = old or ''

    def fill(el, values):
        for k, v in values.items():
            prm = el.LookupParameter(k)
            if prm is None: continue
            if prm.StorageType == StorageType.String: prm.Set(str(v))
            elif prm.StorageType == StorageType.Integer: prm.Set(int(v))
            elif prm.Definition.ParameterType == ParameterType.Area: prm.Set(float(v) / 0.09290304)
            else: prm.Set(float(v))

    rooms = {}
    for r in SPEC['rooms']:
        rm = d.Create.NewRoom(lvl, UV(r['x_mm'] * MM, r['y_mm'] * MM))
        rm.Name = r['name']; fill(rm, r.get('values', {})); rooms[r['name']] = rm
    sym = FilteredElementCollector(d).OfCategory(BuiltInCategory.OST_Windows).OfClass(FamilySymbol).FirstElement()
    if not sym.IsActive: sym.Activate(); d.Regenerate()
    for wn in SPEC.get('windows', []):
        host = walls[wn['wall']]
        loc = host.Location.Curve.Evaluate(0.5, True) if 'x_mm' not in wn else P(wn['x_mm'], 0 if wn['wall'] == 'south' else dp)
        fi = d.Create.NewFamilyInstance(loc, sym, host, lvl, Structure.StructuralType.NonStructural)
        fi.get_Parameter(BuiltInParameter.INSTANCE_SILL_HEIGHT_PARAM).Set(wn.get('sill_mm', 900) * MM)
        fill(fi, wn.get('values', {}))
    t.Commit()
except Exception:
    t.RollBack(); d.Close(False); raise

out = SPEC['save_as']
if not os.path.isdir(os.path.dirname(out)): os.makedirs(os.path.dirname(out))
so = SaveAsOptions(); so.OverwriteExistingFile = True
OUT = {'saved': out, 'parameters': made, 'rooms': list(rooms.keys()), 'window_family': sym.FamilyName + ' : ' + Element.Name.GetValue(sym)}
d.SaveAs(out, so)
d.Close(False)
