# Runs inside Revit through RevitBridge (2020 IronPython or 2027 Python 3). run.py puts SRC (.rvt) and DST (.vim)
# above this text, and EXPORT3D=True for Revit 2027. Revit 2020 here has no material library, and Export3d needs
# one, so the 2020 export carries no 3D render data.
# Also writes <DST>.rooms.json (each window's and door's rooms) for tools/testbuildings/vim_room_fix.js.
# The VIM license is read from the user's VIM Baker folder at run time; it is never copied anywhere.
import System
from System import Nullable, Boolean, Int64
from Autodesk.Revit.DB import *
asms = dict((a.GetName().Name, a) for a in System.AppDomain.CurrentDomain.GetAssemblies())
Exp = asms['Vim.Revit.Core'].GetType('Vim.Revit.Core.Exporter')
Opt = asms['Vim.Revit.Core.Config'].GetType('Vim.Revit.Core.ExportOptions')
src = SRC; dst = DST
export3d = globals().get('EXPORT3D', False)
o = System.Activator.CreateInstance(Opt)
def setb(n, v): Opt.GetProperty(n).SetValue(o, Nullable[Boolean](v))
for n, v in [('ShowDialogs', False), ('FallbackToDefaultView', True), ('StoreParameters', True), ('StoreRooms', True), ('IgnoreEmptyParameters', False), ('StopOnError', True), ('Export3d', export3d), ('Render3dView', export3d), ('StoreRoomGeometry', True)]: setb(n, v)
Opt.GetProperty('VimLicenseString').SetValue(o, System.IO.File.ReadAllText(System.IO.Path.Combine(System.Environment.GetFolderPath(System.Environment.SpecialFolder.LocalApplicationData), 'VIM', 'Baker', 'vim.license')))
Opt.GetProperty('Log').SetValue(o, dst + '.log')
full = lambda q: System.IO.Path.GetFullPath(q).lower() if q else ""
was_open = any(full(x.PathName) == full(src) for x in app.Documents)
d = app.OpenDocumentFile(src)
err = None
try:
    Exp.GetMethod('Export').Invoke(None, System.Array[System.Object]([d, dst, o, None]))
except Exception as e:
    ie = getattr(e, 'clsException', e)  # IronPython wraps the .NET exception; pythonnet raises it as is
    while ie.InnerException is not None: ie = ie.InnerException
    err = ie.GetType().FullName + ': ' + ie.Message + '\n' + str(ie.StackTrace)[:1500]
# Windows' and doors' rooms as Revit sees them, for vim_room_fix.js: Revit leaves From/To room empty on some windows
# (a high hopper in a bedroom has neither) although the window is in a room.
try:
    import json
    ph = list(d.Phases)[-1]; uid = lambda r: r.UniqueId if r else None; side = {}
    for c in (BuiltInCategory.OST_Windows, BuiltInCategory.OST_Doors):
        for w in FilteredElementCollector(d).OfCategory(c).WhereElementIsNotElementType():
            side[w.UniqueId] = [uid(w.get_FromRoom(ph)), uid(w.get_ToRoom(ph)), uid(w.get_Room(ph))]
    with open(dst + '.rooms.json', 'w') as f: json.dump(side, f)
except Exception as e:
    err = (err or '') + ' (rooms sidecar not written: %s)' % e
if not was_open: d.Close(False)  # leave a document the user already had open
OUT = err or ('exported %s (%d bytes)' % (dst, System.IO.FileInfo(dst).Length))
