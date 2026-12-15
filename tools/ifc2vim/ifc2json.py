"""Dump an IFC's elements (world-space meshes in metres, storey, space, psets) to JSON for the VIM builder."""
import json, sys, multiprocessing
import ifcopenshell, ifcopenshell.geom, ifcopenshell.util.element as ue

src, dst = sys.argv[1], sys.argv[2]
f = ifcopenshell.open(src)

COLORS = {  # plain category colours (r, g, b, transparency)
    "IfcWall": (0.92, 0.90, 0.85, 0), "IfcSlab": (0.75, 0.75, 0.72, 0),
    "IfcRoof": (0.45, 0.30, 0.25, 0), "IfcWindow": (0.55, 0.75, 0.90, 0.6),
    "IfcDoor": (0.55, 0.38, 0.22, 0), "IfcStair": (0.70, 0.55, 0.35, 0),
    "IfcStairFlight": (0.70, 0.55, 0.35, 0), "IfcRailing": (0.25, 0.25, 0.28, 0),
    "IfcSensor": (0.95, 0.20, 0.20, 0), "IfcSpace": (0.40, 0.70, 0.45, 0.85),
    "IfcFooting": (0.6, 0.6, 0.6, 0), "IfcMember": (0.6, 0.5, 0.4, 0),
}

def psets(el):
    out = {}
    for pname, props in ue.get_psets(el).items():
        for k, v in props.items():
            if k == "id":
                continue
            out[f"{pname}.{k}"] = v if isinstance(v, (str, int, float, bool)) or v is None else str(v)
    return out

def storey_of(el):
    c = el
    for _ in range(6):
        c = ue.get_container(c) or ue.get_aggregate(c)
        if c is None:
            return None
        if c.is_a("IfcBuildingStorey"):
            return c.GlobalId
    return None

def space_of(el):
    c = ue.get_container(el)
    return c.GlobalId if c is not None and c.is_a("IfcSpace") else None

settings = ifcopenshell.geom.settings()
settings.set("use-world-coords", True)

geoms = {}
it = ifcopenshell.geom.iterator(settings, f, multiprocessing.cpu_count(),
                                include=f.by_type("IfcProduct"))
if it.initialize():
    while True:
        s = it.get()
        g = s.geometry
        geoms[s.guid] = (list(g.verts), list(g.faces))
        if not it.next():
            break

storeys = [{"guid": s.GlobalId, "name": s.Name, "elevation": float(s.Elevation or 0) / 1000.0}
           for s in sorted(f.by_type("IfcBuildingStorey"), key=lambda s: s.Elevation or 0)]

elements = []
for el in f.by_type("IfcProduct"):
    if el.is_a("IfcOpeningElement") or el.is_a("IfcSpatialStructureElement") and not el.is_a("IfcSpace"):
        continue
    v, fc = geoms.get(el.GlobalId, ([], []))
    cls = el.is_a()
    col = COLORS.get(cls) or next((c for k, c in COLORS.items() if el.is_a(k)), (0.7, 0.7, 0.7, 0))
    t = ue.get_type(el)
    elements.append({
        "guid": el.GlobalId, "ifc": cls, "name": el.Name or "",
        "longName": getattr(el, "LongName", None) or "",
        "predefined": str(ue.get_predefined_type(el) or ""),
        "type": t.Name if t else "", "storey": storey_of(el), "space": space_of(el),
        "color": col, "verts": v, "faces": fc, "props": psets(el),
    })

json.dump({"project": f.by_type("IfcProject")[0].Name, "storeys": storeys, "elements": elements},
          open(dst, "w"), separators=(",", ":"))
print(len(elements), "elements,", sum(1 for e in elements if e["faces"]), "with geometry")
