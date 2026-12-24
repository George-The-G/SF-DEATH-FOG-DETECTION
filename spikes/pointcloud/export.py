"""Spike: one JSON per neighborhood for the comparison page (compare.html, published as index.html)."""
import base64
import io
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from pyproj import Transformer

from common import RAW, X0, Y0
from measure import today
from pack import at_price, pack, pieces
from trees import trees

b64 = lambda a: base64.b64encode(a if isinstance(a, bytes) else a.tobytes()).decode()
WIDTH = {"motorway": 14, "trunk": 14, "primary": 13, "secondary": 12, "tertiary": 11, "residential": 9.5, "unclassified": 8, "service": 4, "living_street": 7}


def streets(box, leafy):
    """Ground picture, north up: streets from OpenStreetMap, sidewalks beside them, green where the ground is open and planted."""
    k, n = 2, int((box[2] - box[0]) * 2)
    im = Image.new("RGB", (n, n), (201, 190, 168)); g = Image.fromarray((np.flipud(leafy.T) * 255).astype("u1")).resize((n, n))
    im.paste((134, 170, 98), (0, 0), g); dr = ImageDraw.Draw(im)
    tf = Transformer.from_crs(4326, 32610, always_xy=True); lines = []
    city = json.load(open(RAW / "osm_city.json", encoding="utf8"))["elements"]; at = {e["id"]: (e["lon"], e["lat"]) for e in city if e["type"] == "node"}
    for e in city:
        w = WIDTH.get(e.get("tags", {}).get("highway", "").replace("_link", ""))
        q = [at[k] for k in e.get("nodes", []) if k in at]
        if not w or len(q) < 2: continue
        x, y = tf.transform([p[0] for p in q], [p[1] for p in q]); x, y = np.array(x) - X0, np.array(y) - Y0
        if x.max() < box[0] or x.min() > box[2] or y.max() < box[1] or y.min() > box[3] or "tunnel" in e["tags"]: continue
        lines.append((w, [((a - box[0]) * k, n - (b - box[1]) * k) for a, b in zip(x, y)]))
    for extra, col in ((7, (222, 214, 198)), (0, (96, 98, 108))):
        for w, p in lines:
            if extra and w < 6: continue
            r = (w + extra) * k / 2; dr.line(p, fill=col, width=round(2 * r), joint="curve")
            for a, b in p: dr.ellipse((a - r, b - r, a + r, b + r), fill=col)
    out = io.BytesIO(); im.quantize(16).save(out, "PNG", optimize=True); return len(lines), "data:image/png;base64," + b64(out.getvalue())


def main(d, name, out):
    g = np.load(d / "grids.npz"); box = g["box"]; raw = json.load(open(d / "trees.json")); gnd = g["gnd"]; n = len(gnd)
    i = np.clip((np.arange(126) * n / 125).astype(int), 0, n - 1)
    pts = np.load(d / "points.npz"); rng = np.random.default_rng(1); ok = np.where(~np.isin(pts["att"][:, 0], (7, 18)))[0]; ok = rng.choice(ok, 260000, replace=False)
    p, c = pts["xyz"][ok], pts["att"][ok]; ij = np.clip(((p[:, :2] - box[:2]) / .25).astype(int), 0, n - 1)
    kind = np.where(c[:, 0] == 2, 0, np.where(g["leaf"][ij[:, 0], ij[:, 1]] > .35, 2, 1))
    q = np.column_stack([(p[:, 0] - box[0]) * 100, (p[:, 1] - box[1]) * 100, np.maximum(p[:, 2], 0) * 100, kind]).clip(0, 65535).astype("<u2")
    P, polys = today(box); T = trees(g); prog = {}
    for key, price in (("coarse", 8), ("normal", 1), ("fine", .25)):
        t = at_price(raw, price); prog[key] = {"b64": b64(pack(t, True)), "bytes": len(pack(t)), "buildings": len(t), "pieces": len(pieces(t)), "check": round(float((pieces(t)[:, 3] * pieces(t)[:, 4]).sum()), 1)}
    planted = ((g["leaf"] > .3) & (g["top"] - gnd > .3))[::4, ::4]
    from scipy import ndimage as nd
    ways, tex = streets(box, nd.uniform_filter(planted.astype("f4"), 9) > .3)
    r = json.load(open(d / "measure.json"))["rows"]
    json.dump({"name": name, "box": box.tolist(), "ground": b64(np.round(gnd[np.ix_(i, i)] * 10).astype("<i2")), "tex": tex, "programs": prog,
               "today": {"boxes": P[:, :7].round(2).tolist(), "polys": [[ring.round(1).tolist(), round(top, 1)] for ring, top in polys]},
               "points": b64(q), "trees": T.round(1).tolist(), "measured": {k["what"]: k for k in r}}, open(out, "w"), separators=(",", ":"))
    print(name, ways, "streets", len(T), "trees", out.stat().st_size // 1024, "KB")


if __name__ == "__main__":
    main(Path(sys.argv[1]), sys.argv[2], Path(sys.argv[3]))
