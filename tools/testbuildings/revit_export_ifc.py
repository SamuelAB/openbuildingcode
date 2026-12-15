# Runs inside Revit 2020 through RevitBridge. run.py puts SRC (.rvt), DIR and NAME above this text.
# IFC export with Revit property sets and 1st-level space boundaries (vim_room_links.js needs them).
from Autodesk.Revit.DB import *
d = app.OpenDocumentFile(SRC)
o = IFCExportOptions()
o.AddOption('ExportInternalRevitPropertySets', 'true'); o.AddOption('ExportIFCCommonPropertySets', 'true'); o.AddOption('SpaceBoundaries', '1')
t = Transaction(d, 'ifc'); t.Start()
ok = d.Export(DIR, NAME, o)
t.RollBack()
d.Close(False)
OUT = 'ifc ok=%s' % ok
