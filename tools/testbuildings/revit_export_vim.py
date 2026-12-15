# Runs inside Revit 2020 through RevitBridge. run.py puts SRC (.rvt) and DST (.vim) above this text.
# Native VIM export without 3D render data: Revit 2020 here has no material library, and Export3d needs one.
# The VIM license is read from the user's VIM Baker folder at run time; it is never copied anywhere.
import System
from System import Nullable, Boolean, Int64
from Autodesk.Revit.DB import *
asms = dict((a.GetName().Name, a) for a in System.AppDomain.CurrentDomain.GetAssemblies())
Exp = asms['Vim.Revit.Core'].GetType('Vim.Revit.Core.Exporter')
Opt = asms['Vim.Revit.Core.Config'].GetType('Vim.Revit.Core.ExportOptions')
src = SRC; dst = DST
o = System.Activator.CreateInstance(Opt)
def setb(n, v): Opt.GetProperty(n).SetValue(o, Nullable[Boolean](v))
for n, v in [('ShowDialogs', False), ('FallbackToDefaultView', True), ('StoreParameters', True), ('StoreRooms', True), ('IgnoreEmptyParameters', False), ('StopOnError', True), ('Export3d', False), ('Render3dView', False), ('StoreRoomGeometry', True)]: setb(n, v)
Opt.GetProperty('VimLicenseString').SetValue(o, System.IO.File.ReadAllText(System.IO.Path.Combine(System.Environment.GetFolderPath(System.Environment.SpecialFolder.LocalApplicationData), 'VIM', 'Baker', 'vim.license')))
Opt.GetProperty('Log').SetValue(o, dst + '.log')
full = lambda q: System.IO.Path.GetFullPath(q).lower() if q else ""
was_open = any(full(x.PathName) == full(src) for x in app.Documents)
d = app.OpenDocumentFile(src)
err = None
try:
    Exp.GetMethod('Export').Invoke(None, System.Array[System.Object]([d, dst, o, None]))
except Exception as e:
    ie = e.clsException
    while ie.InnerException is not None: ie = ie.InnerException
    err = ie.GetType().FullName + ': ' + ie.Message + '\n' + str(ie.StackTrace)[:1500]
if not was_open: d.Close(False)  # leave a document the user already had open
OUT = err or ('exported %s (%d bytes)' % (dst, System.IO.FileInfo(dst).Length))
