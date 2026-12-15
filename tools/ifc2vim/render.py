import json, sys, matplotlib; matplotlib.use("Agg")
import matplotlib.pyplot as plt
from mpl_toolkits.mplot3d.art3d import Poly3DCollection
d = json.load(open(sys.argv[2] if len(sys.argv) > 2 else "house.json"))
fig = plt.figure(figsize=(12, 6), dpi=150)
for k, (elev, azim, cut) in enumerate([(22, -55, None), (28, -55, 2.6)]):
    ax = fig.add_subplot(1, 2, k + 1, projection="3d")
    for e in d["elements"]:
        if not e["faces"] or e["ifc"] == "IfcSpace": continue
        v = e["verts"]; P = [(v[i], v[i+1], v[i+2]) for i in range(0, len(v), 3)]
        if cut is not None and min(p[2] for p in P) > cut: continue
        f = e["faces"]; tris = [[P[f[i]], P[f[i+1]], P[f[i+2]]] for i in range(0, len(f), 3)]
        r, g, b, t = e["color"]
        ax.add_collection3d(Poly3DCollection(tris, facecolor=(r, g, b, 1 - t * 0.7), edgecolor=(0, 0, 0, 0.08), linewidth=0.2))
    ax.set_xlim(-1, 11); ax.set_ylim(-2, 10); ax.set_zlim(-2.6, 7); ax.set_box_aspect((12, 12, 9.6))
    ax.view_init(elev, azim); ax.set_axis_off()
    ax.set_title("Whole house" if cut is None else "Second floor and roof removed", fontsize=10)
plt.tight_layout(); plt.savefig(sys.argv[1])
