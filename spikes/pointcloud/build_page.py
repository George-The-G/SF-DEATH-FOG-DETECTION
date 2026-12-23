"""Spike: a finished city run -> the files of the city page. One small file for the whole city seen from far, one file per square for close by.

python spikes/pointcloud/build_page.py <run> <folder>      then serve city.html as index.html in that folder
"""
import base64
import gzip
import io
import json
import struct
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from pyproj import Transformer

from city import OUT, PRICE
from common import RAW, X0, Y0
from download import SQ
from export import WIDTH
from pack import at_price, pack

FAR = 40  # bytes are dear: about one piece per building
HERE = Path(__file__).resolve().parent
z = lambda b: base64.b64encode(gzip.compress(b, 9)).decode()


def ways():
    tf = Transformer.from_crs(4326, 32610, always_xy=True); city = json.load(open(RAW / "osm_city.json", encoding="utf8"))["elements"]
    ids = {e["id"]: k for k, e in enumerate(e for e in city if e["type"] == "node")}; nodes = [e for e in city if e["type"] == "node"]
    x, y = tf.transform([e["lon"] for e in nodes], [e["lat"] for e in nodes]); xy = np.column_stack([x, y]) - (X0, Y0); out = []
    for e in city:
        t = e.get("tags", {}); w = WIDTH.get(t.get("highway", "").replace("_link", "")); q = [ids[k] for k in e.get("nodes", []) if k in ids]
        if w and len(q) > 1 and "tunnel" not in t: out.append((w, xy[q]))
    return out


def picture(lines, x0, y0, side, n, planted=None):
    """Ground seen from above, north up: blocks, planted ground, sidewalks, streets."""
    k = n / side; im = Image.new("RGB", (n, n), (201, 190, 168)); d = ImageDraw.Draw(im)
    if planted is not None: im.paste((134, 170, 98), (0, 0), Image.fromarray((np.flipud(np.array(planted).T) * 255).astype("u1")).resize((n, n), Image.BILINEAR).point(lambda v: 255 * (v > 127)))
    near = [(w, p) for w, p in lines if p[:, 0].max() > x0 - 20 and p[:, 0].min() < x0 + side + 20 and p[:, 1].max() > y0 - 20 and p[:, 1].min() < y0 + side + 20]
    for extra, col in ((7, (222, 214, 198)), (0, (96, 98, 108))):
        for w, p in near:
            if extra and w < 6: continue
            r = (w + extra) * k / 2; q = [((a - x0) * k, n - (b - y0) * k) for a, b in p]; d.line(q, fill=col, width=max(1, round(2 * r)))
            if r > 1:
                for a, b in q: d.ellipse((a - r, b - r, a + r, b + r), fill=col)
    out = io.BytesIO(); im.quantize(12).save(out, "PNG", optimize=True); return "data:image/png;base64," + base64.b64encode(out.getvalue()).decode()


def main(run, to):
    (to / "s").mkdir(parents=True, exist_ok=True); lines = ways(); far, near_b, green, tot = [], [], np.zeros((3424, 3424), int), {"buildings": 0, "pieces": 0, "trees": 0, "programs": 0, "good": 0, "cells": 0}
    for f in sorted((OUT / run).glob("*.json")):
        d = json.loads(f.read_text()); b = d["box"]; s = d["score"]; T = at_price(d["programs"], PRICE); F = at_price(d["programs"], FAR)
        t = np.array(d["trees"]).reshape(-1, 5); tb = np.column_stack([(t[:, 0] - b[0]) * 10, (t[:, 1] - b[1]) * 10, t[:, 2] * 10, t[:, 3] * 10, t[:, 4] * 10]).clip(0, 65535).astype("<u2").T.tobytes()
        if d["score"].get("seconds") and min(b[:2]) >= 0: i, j = int(b[0] // 5), int(b[1] // 5); q = np.array(d["planted"])[:3424 - i, :3424 - j]; green[i:i + q.shape[0], j:j + q.shape[1]] = q
        body = json.dumps({"box": b, "n": len(T), "programs": z(pack(T, True)), "trees": z(tb), "ground": z(np.diff(np.array(d["ground"]), axis=1, prepend=0).astype("<i2").tobytes()), "tex": picture(lines, b[0], b[1], SQ, 768, d["planted"])}, separators=(",", ":"))
        (to / "s" / f"{f.stem}.json").write_text(body); near_b.append(len(body)); p = pack(F, True); far.append((f.stem, b, len(F), p))
        for k in ("buildings", "pieces", "trees", "good", "cells"): tot[k] += s.get(k, 0)
        tot["programs"] += s.get("bytes", 0)
    ter = np.load(RAW.parent / "grids" / "terrain_20m.npy")[::2, ::2]; g = np.round(ter * 10).clip(-300, 32000).astype("<i2")
    blob = b"".join(p for *_, p in far); side = max(g.shape) * 40; assert side == 5 * len(green)
    head = {"squares": [[n, [round(v) for v in b], c, len(p)] for n, b, c, p in far], "far": z(blob), "ground": z(np.diff(g, axis=1, prepend=0).astype("<i2").tobytes()), "shape": g.shape, "step": 40, "side": side, "tex": picture(lines, 0, 0, side, 2048, green), "total": tot}
    (to / "city.json").write_text(json.dumps(head, separators=(",", ":"))); (to / "index.html").write_bytes((HERE / "city.html").read_bytes())
    print(len(far), "squares; first load", round((to / "city.json").stat().st_size / 1e6, 2), "MB; a square", round(np.mean(near_b) / 1e3), "KB on average, largest", round(max(near_b) / 1e3), "KB;", tot)


main(sys.argv[1], Path(sys.argv[2]))
