# Runs inside Revit 2020 through RevitBridge. run.py puts SRC (.rvt), DIR and NAME above this text.
# IFC export with Revit property sets and 1st-level space boundaries (vim_room_links.js needs them).
from Autodesk.Revit.DB import *
import System
full = lambda q: System.IO.Path.GetFullPath(q).lower() if q else ''
was_open = any(full(x.PathName) == full(SRC) for x in app.Documents)
d = app.OpenDocumentFile(SRC)
o = IFCExportOptions()
o.AddOption('ExportInternalRevitPropertySets', 'true'); o.AddOption('ExportIFCCommonPropertySets', 'true'); o.AddOption('SpaceBoundaries', '1')
t = Transaction(d, 'ifc'); t.Start()
ok = d.Export(DIR, NAME, o)
t.RollBack()
if not was_open: d.Close(False)  # leave a document the user already had open
OUT = 'ifc ok=%s' % ok
