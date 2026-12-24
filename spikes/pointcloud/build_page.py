"""Spike: a finished city run -> the files of the city page. One small file for the whole city seen from far, one file per square for close by.

python spikes/pointcloud/build_page.py <run> <folder> [run of flags.py]      then serve city.html as index.html in that folder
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
from scipy.spatial import cKDTree

from city import OUT, PRICE
from common import RAW, X0, Y0
from download import SQ
from decks import clear, inside, touching
from export import WIDTH
from pack import at_price, pack, pieces

FOOT = ("footway", "path", "cycleway", "steps", "pedestrian")
FAR = 40  # bytes are dear: about one piece per building
HERE = Path(__file__).resolve().parent
z = lambda b: base64.b64encode(gzip.compress(b, 9, mtime=0)).decode()


def ways(built):
    tf = Transformer.from_crs(4326, 32610, always_xy=True); city = json.load(open(RAW / "osm_city.json", encoding="utf8"))["elements"]
    ids = {e["id"]: k for k, e in enumerate(e for e in city if e["type"] == "node")}; nodes = [e for e in city if e["type"] == "node"]
    x, y = tf.transform([e["lon"] for e in nodes], [e["lat"] for e in nodes]); xy = np.column_stack([x, y]) - (X0, Y0); out = []
    for e in city:
        t = e.get("tags", {}); w = WIDTH.get(t.get("highway", "").replace("_link", "")); q = [ids[k] for k in e.get("nodes", []) if k in ids]
        if w and len(q) > 1 and "tunnel" not in t and e["id"] not in built: out.append((w, xy[q]))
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


def drawing(lines, b):
    """Streets of a square as numbers instead of a picture, for the page to draw: per street its width in 0.5 m, how many points, then the points in 0.25 m steps from the one before."""
    out = []
    for w, p in lines:
        if p[:, 0].max() < b[0] - 20 or p[:, 0].min() > b[0] + SQ + 20 or p[:, 1].max() < b[1] - 20 or p[:, 1].min() > b[1] + SQ + 20: continue
        near = ((p > np.array(b[:2]) - 300) & (p < np.array(b[:2]) + SQ + 300)).all(1); i = np.where(near)[0]
        if not len(i): continue
        q = np.round((p[max(0, i[0] - 1):i[-1] + 2] - b[:2]) * 4).clip(-32000, 32000).astype(int); d = np.diff(q, axis=0, prepend=0); out.append(np.r_[round(w * 2), len(q), d.ravel().clip(-32768, 32767)])
    return z(np.concatenate(out).astype("<i2").tobytes()) if out else z(b"")


def grown(t, fake, deck):
    """The rows of trees.py that are trees. Left out: wires (fake, from wires.py), what stands on a freeway (deck: tree of its points, their heights), and cranes, tower fronts and
    bridge cables: the tallest eucalyptus of the city reach about 60 m, and none is over 20 m high with a crown a fifteenth of that."""
    t = np.delete(t, fake, 0); t = t[(t[:, 3] <= 62) & ((t[:, 3] <= 20) | (t[:, 3] <= 15 * t[:, 4]))]
    if len(t) and deck: far, k = deck[0].query(t[:, :2]); t = t[~((far < 2.5) & (t[:, 2] + t[:, 3] > deck[1][k] - 1))]
    return t


def overhead(run, name, b):
    """Poles and wires of a square from wires.py, in 0.1 m steps: how many poles, [east, north, foot, height] for each, then per wire how many corners and the corners, each from the one before. Also the numbers of the trees that are really wires; they hold only for the run that wires.py looked at."""
    f = OUT.parent / "wires" / f"{name}.json"
    if not f.exists(): return z(b""), [], (0, 0, 0)
    d = json.loads(f.read_text()); mixed = OUT / run / "from.json"; run = json.loads(mixed.read_text()).get(name, run) if mixed.exists() else run; fake = d["fake"] if d.get("run") == run else []; at = np.array([b[0], b[1], 0]); P = np.array(d["poles"]).reshape(-1, 4) - [b[0], b[1], 0, 0]; out = [np.r_[len(P), (P * 10).ravel()]]; W = [np.array(w) for w in d["wires"]]
    for w in W: q = np.round((w - at) * 10); out.append(np.r_[len(q), np.diff(q, axis=0, prepend=0).ravel()])
    return z(np.concatenate(out).round().clip(-32768, 32767).astype("<i2").tobytes()), fake, (len(P), len(W), sum(np.linalg.norm(np.diff(w, axis=0), axis=1).sum() for w in W))


def fitted(run, name, T, road, tall=0):
    """Solids from city_solids.py for the buildings T of a square: {id: ...}, those at least so tall. A building whose solids reach into a road deck keeps its recipe."""
    f = OUT / f"{run}_solids" / f"{name}.json"
    if not f.exists(): return {}
    ids = {int(t["id"]) for t in T}; D = {int(i): d for i, d in json.loads(f.read_text())["solids"].items()}; D = {i: d for i, d in D.items() if i in ids and max(s[6] for s in d["S"]) / 2 >= max(tall, 1)}
    if road and D:
        bad = touching([(s[0] / 2, s[1] / 2, s[4] * np.pi / 64, s[2], s[3], d["base"], s[6] / 2, 0, 0, i) for i, d in D.items() for s in d["S"]], *road); D = {i: d for i, d in D.items() if i not in bad}
    return D


def solids(run, name, T, b, road, tall=0):
    """Solids of a square for the page -> which buildings need no recipe, by their place in the packed list, and int16 columns: how many,
    then for all solids the building's place, its foot in 0.1 m, and the eleven numbers, east and north from the corner of the square."""
    D = fitted(run, name, T, road, tall); at = {int(t["id"]): k for k, t in enumerate(sorted(T, key=lambda t: (int(t["lo2"][0] // 100), t["lo2"][1])))}
    rows = [(at[i], round(d["base"] * 10), s[0] - round(b[0] * 2), s[1] - round(b[1] * 2), *s[2:]) for i, d in D.items() for s in d["S"]]
    return [at[i] for i, d in D.items() if d["only"]], np.r_[len(rows), np.array(rows).T.ravel()].astype("<i2").tobytes() if rows else b""


def extras(marks):
    """The other layers: bridge ribbons (decks.py), and the places flags.py found, as [east, north, height, cause, m3, m2]."""
    f = OUT.parent / "decks.json"; decks = json.loads(f.read_text()) if f.exists() else []; flags = {"what": {}, "places": []}; f = OUT.parent / f"flags_{marks}" / "flags.json"
    if f.exists():
        d = json.loads(f.read_text()); tf = Transformer.from_crs(4326, 32610, always_xy=True); d["places"] = [p for p in d["places"] if p["cause"] != "deck" or not decks][:3000]; x, y = tf.transform([p["lon"] for p in d["places"]], [p["lat"] for p in d["places"]])
        flags = {"what": d["what"], "squares": d["squares"], "places": [[round(a - X0), round(b - Y0), p["cause"], p["volume"], p["area"], p["off"]] for a, b, p in zip(x, y, d["places"])]}
    return decks, flags


def main(run, to, marks):
    (to / "s").mkdir(parents=True, exist_ok=True); decks, flags = extras(marks); lines = ways({w["id"] for w in decks}); on = np.concatenate([inside(np.array(w["s"])) for w in decks]) if decks else []; deck = (cKDTree(on[:, :2]), on[:, 2]) if len(on) else None; road = np.concatenate([inside(np.array(w["s"])) for w in decks if w["kind"] not in FOOT]) if decks else np.zeros((0, 3)); road = (road, cKDTree(road[:, :2])) if len(road) else None; before, after = {}, {}; far, high, near_b, blocks, green, tot = [], [], [], {}, np.zeros((3424, 3424), int), {"buildings": 0, "solids": 0, "pieces": 0, "trees": 0, "programs": 0, "good": 0, "cells": 0, "poles": 0, "wires": 0, "km": 0.}
    for f in sorted((OUT / run).glob("*.json")):
        d = json.loads(f.read_text()); b = d["box"]; s = d["score"]; T = at_price(d["programs"], PRICE); F = at_price(d["programs"], FAR)
        if road: before |= touching(pieces(T), *road); T, F = clear(T, *road), clear(F, *road); after |= touching(pieces(T), *road) | touching(pieces(F), *road)
        t = np.array(d["trees"]).reshape(-1, 5); lines_up, fake, n = overhead(run, f.stem, b); t, had = grown(t, fake, deck), len(t); tot["trees"] -= had - len(t); tot["poles"] += n[0]; tot["wires"] += n[1]; tot["km"] += n[2] / 1000
        tb = np.column_stack([(t[:, 0] - b[0]) * 10, (t[:, 1] - b[1]) * 10, t[:, 2] * 10, t[:, 3] * 10, t[:, 4] * 10]).clip(0, 65535).astype("<u2").T.tobytes()
        if d["score"].get("seconds") and min(b[:2]) >= 0: i, j = int(b[0] // 5), int(b[1] // 5); q = np.array(d["planted"])[:3424 - i, :3424 - j]; green[i:i + q.shape[0], j:j + q.shape[1]] = q
        only, so = solids(run, f.stem, T, b, road); lone, skyline = solids(run, f.stem, F, b, road, 35); high.append(skyline); tot["solids"] += len(so) // 26
        body = json.dumps({"box": b, "n": len(T), "programs": z(pack(T, True)), "trees": z(tb), "wires": lines_up, "only": only, "solids": z(so), "ground": z(np.diff(np.array(d["ground"]), axis=1, prepend=0).astype("<i2").tobytes()), "streets": drawing(lines, b), "planted": z(np.packbits(np.array(d["planted"], "u1")).tobytes())}, separators=(",", ":"))
        i, j = int(b[0] // SQ) // 3, int(b[1] // SQ) // 3; blocks.setdefault(f"{i}_{j}", {})[f.stem] = json.loads(body); near_b.append(len(body)); p = pack(F, True); far.append((f.stem, b, len(F), p, lone, len(skyline)))
        for k in ("buildings", "pieces", "trees", "good", "cells"): tot[k] += s.get(k, 0)
        tot["programs"] += s.get("bytes", 0)
    for k, v in blocks.items(): (to / "s" / f"{k}.json").write_text(json.dumps(v, separators=(",", ":")))  # nine squares in a file, so that there are few files to publish
    ter = np.load(RAW.parent / "grids" / "terrain_20m.npy")[::2, ::2]; g = np.round(ter * 10).clip(-300, 32000).astype("<i2")
    blob = b"".join(r[3] for r in far); side = max(g.shape) * 40; assert side == 5 * len(green)
    head = {"squares": [[n, [round(v) for v in b], c, len(p), o, k] for n, b, c, p, o, k in far], "far": z(blob), "solids": z(b"".join(high)), "ground": z(np.diff(g, axis=1, prepend=0).astype("<i2").tobytes()), "shape": g.shape, "step": 40, "side": side, "tex": picture(lines, 0, 0, side, 2048, green), "total": tot, "decks": [[int(w["kind"] in FOOT), w["s"], w["lanes"], int(w["both"])] for w in decks], "flags": flags}
    (to / "city.json").write_text(json.dumps(head, separators=(",", ":"))); (to / "index.html").write_bytes((HERE / "city.html").read_bytes())
    print("buildings that touch a road deck:", len(before), "before trimming,", len(after), "after", after); print(len(blocks), "files,", len(far), "squares; first load", round((to / "city.json").stat().st_size / 1e6, 2), "MB; a square", round(np.mean(near_b) / 1e3), "KB on average, largest", round(max(near_b) / 1e3), "KB;", tot)


if __name__ == "__main__": main(sys.argv[1], Path(sys.argv[2]), sys.argv[3] if len(sys.argv) > 3 else sys.argv[1])
