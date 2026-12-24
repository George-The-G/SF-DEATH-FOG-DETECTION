"""Spike: the test bed and the whole city are the same command.

python spikes/pointcloud/city.py test                 the test squares
python spikes/pointcloud/city.py all                  every square of San Francisco; stop and start as you like
python spikes/pointcloud/city.py 37.7764,-122.4335    the square around a place
  --name try2      keep the result under another name;   --against main   then say which squares got better or worse

One JSON per square: the building programs, the trees and the score. A building belongs to the square its middle is in, and is
always fitted whole, also where it crosses into the next square.
"""
import argparse
import hashlib
import json
import os
import time
from concurrent.futures import ProcessPoolExecutor, as_completed
from pathlib import Path

import laspy
import numpy as np
import shapely
from pyproj import Transformer
from scipy import ndimage as nd

import fit
import grids
import kinds
from common import RAW, X0, Y0, footprints
from download import SQ, STORE, squares
from fetch import get, node_box
from measure import paint
from pack import at_price, pack, pieces
from trees import trees

HERE = Path(__file__).resolve().parent
OUT = RAW.parent / "spikes" / "pointcloud" / "city"
TEST = {"alamo": (37.7764, -122.4335), "downtown": (37.7937, -122.4000), "sunset": (37.7530, -122.4900), "interchange": (37.7335, -122.4065),
        "pacific heights": (37.7925, -122.4350), "bernal": (37.7390, -122.4150), "soma": (37.7790, -122.3990), "twin peaks": (37.7530, -122.4450)}
PRICE = 1
DATUM = (-1.17, .55)  # m: the laser files count in NAD83(2011), the maps in WGS 84; read as the same thing, the laser lands 1.3 m off (EPSG:6318 to EPSG:9057 at San Francisco)


def version():
    """Changes when the way a square is made changes, so old results are never mistaken for new ones."""
    return hashlib.sha1(b"".join((HERE / f).read_bytes() for f in ("fit.py", "grids.py", "trees.py", "pack.py", "city.py", "kinds.py", "kinds.json"))).hexdigest()[:8]


def points(box):
    """Laser points in a box, on the map's coordinates, from the store; a file that is not there yet is fetched and kept."""
    box = np.asarray(box, float) - (*DATUM, *DATUM)
    if not hasattr(points, "nodes"):
        points.root = json.loads(get("ept.json"))["bounds"]; ks = list(json.loads((STORE / "nodes.json").read_text()))
        points.nodes = ks; points.boxes = np.array([node_box(points.root, tuple(map(int, k.split("-")))) for k in ks])
        points.tf = Transformer.from_crs(32610, 3857, always_xy=True); points.back = Transformer.from_crs(3857, 32610, always_xy=True)
    c = np.array([points.tf.transform(X0 + x, Y0 + y) for x in (box[0], box[2]) for y in (box[1], box[3])]); lo, hi = c.min(0), c.max(0)
    b = points.boxes; hit = np.where((b[:, 2] >= lo[0]) & (b[:, 0] <= hi[0]) & (b[:, 3] >= lo[1]) & (b[:, 1] <= hi[1]))[0]
    X, A = [np.zeros((0, 3), "f4")], [np.zeros((0, 3), "u1")]
    for k in hit:
        f = STORE / f"{points.nodes[k]}.laz"
        if not f.exists():
            mine = f.with_suffix(f".{os.getpid()}"); mine.write_bytes(get(f"ept-data/{points.nodes[k]}.laz"))
            try: mine.replace(f)
            except PermissionError: mine.unlink()  # somebody else brought it in the meantime
        for k in range(6):  # the downloader may be putting this very file in place
            try: p = laspy.read(f); break
            except PermissionError:
                if k == 5: raise
                time.sleep(.5)
        x, y = np.asarray(p.x), np.asarray(p.y); m = (x >= lo[0]) & (x <= hi[0]) & (y >= lo[1]) & (y <= hi[1])
        if not m.any(): continue
        x, y = points.back.transform(x[m], y[m]); x, y = x - X0, y - Y0; q = (x >= box[0]) & (x < box[2]) & (y >= box[1]) & (y < box[3])
        X.append(np.column_stack([x, y, np.asarray(p.z)[m]])[q].astype("f4"))
        A.append(np.column_stack([np.asarray(p.classification)[m], np.asarray(p.return_number)[m], np.asarray(p.number_of_returns)[m]])[q].astype("u1"))
    X = np.concatenate(X); X[:, :2] += DATUM; return X, np.concatenate(A)


def snap(fp, g, reach=7):
    """Outlines come from several surveys, each a little off. Every block of touching outlines moves by up to 1.75 m to where it covers the most roof and the least ground. The laser is the truth."""
    C, b0 = g["cell"], g["box"][:2]; n = len(g["gnd"]); w = np.where((g["leaf"] < .25) & g["seen"] & ~g["deck"], np.where(g["solid"] - g["gnd"] > 2.2, 1, -1), 0).astype("i4"); F = {k: shapely.make_valid(shapely.Polygon(b["ring"])) for k, b in fp.items()}
    if not F: return fp
    whole = shapely.union_all([f.buffer(.05) for f in F.values()]); parts = list(getattr(whole, "geoms", [whole])); tree = shapely.STRtree(parts); own = {k: int(tree.nearest(f.representative_point())) for k, f in F.items()}; move = {}
    for q in set(own.values()):
        p = parts[q]; b = p.bounds; i0, j0 = (max(0, int((b[k] - b0[k]) / C) - 1) for k in (0, 1)); i1, j1 = (min(n, int((b[k + 2] - b0[k]) / C) + 2) for k in (0, 1)); X, Y = np.meshgrid(b0[0] + (np.arange(i0, i1) + .5) * C, b0[1] + (np.arange(j0, j1) + .5) * C, indexing="ij"); shapely.prepare(p)
        i, j = np.nonzero(shapely.contains_xy(p, X, Y)); i, j = i + i0, j + j0; ok = (i >= reach) & (i < n - reach) & (j >= reach) & (j < n - reach); i, j = i[ok], j[ok]; best = (0., 0, 0)
        if len(i) < 400: continue
        now = int(w[i, j].sum())
        for a in range(-reach, reach + 1):
            for c in range(-reach, reach + 1): best = max(best, ((int(w[i + a, j + c].sum()) - now) / len(i) - .002 * np.hypot(a, c), a, c))
        if best[0] > .005 and now > .2 * len(i): move[q] = np.array(best[1:]) * C
    return {k: {**b, "ring": b["ring"] + move[own[k]], "move": move[own[k]].tolist()} if own[k] in move else b for k, b in fp.items()}


def unmapped(g, box, fp):
    """Buildings that the footprint map lacks: solid, higher than 3 m, not leaves, not a freeway deck. -> like footprints(), plus g["found"], which cell is whose."""
    C, b0 = g["cell"], g["box"]; n = len(g["gnd"]); mapped = np.zeros((n, n), bool); a = (np.arange(n) + .5) * C
    for f in {**{b["id"]: b for b in footprints(b0, 60)}, **fp}.values():
        r = f["ring"]; i0, j0 = np.clip(((r.min(0) - b0[:2]) / C).astype(int) - 1, 0, n); i1, j1 = np.clip(((r.max(0) - b0[:2]) / C).astype(int) + 2, 0, n)
        if i0 >= i1 or j0 >= j1: continue
        X, Y = np.meshgrid(b0[0] + a[i0:i1], b0[1] + a[j0:j1], indexing="ij"); mapped[i0:i1, j0:j1] |= shapely.contains_xy(shapely.make_valid(shapely.Polygon(r)), X, Y)
    free = ~nd.binary_dilation(mapped, iterations=4) & ~nd.binary_dilation(g["deck"], iterations=8); a = b0[0] + a, b0[1] + a
    free &= ((a[0] >= box[0]) & (a[0] < box[2]))[:, None] & ((a[1] >= box[1]) & (a[1] < box[3]))[None]   # what crosses into the next square is built there
    L = kinds.layers(g); h, rough = L["h"], L["rough"]
    ok = nd.binary_closing(nd.binary_opening((h > 2.5) & free & (rough < .5), iterations=4), iterations=4) & free
    ok = nd.binary_opening(ok | nd.binary_fill_holes(ok) & free & (h > 2.5), iterations=6)
    lab, k = nd.label(ok); g["found"] = lab; out = []
    for i, s in enumerate(nd.find_objects(lab), 1):
        m = lab[s] == i; area = m.sum() * C * C
        if area < 40: continue
        if kinds.chance(kinds.facts(L, s, m)) < .7: continue  # a tree, says the rule learned from the map and the parks
        q = np.argwhere(m); xy = b0[:2] + (q + [s[0].start, s[1].start] + .5) * C; mid = xy.mean(0); r = shapely.minimum_rotated_rectangle(shapely.MultiPoint(xy))
        if r.geom_type != "Polygon" or area < (.45 if area < 150 else .15) * r.area: continue
        out.append({"id": -(int(mid[0]) * 100000 + int(mid[1])), "ring": np.array(r.exterior.coords), "h": 0.0, "own": i})
    return out


def score(raw, fp, g):
    """How well the buildings match cells where a point was measured, leaves left out."""
    box, C = g["box"], .5; gnd, leaf = g["gnd"][::2, ::2], g["leaf"][::2, ::2]
    h = np.maximum(g["solid"][::2, ::2], gnd); T = at_price(raw, PRICE); P = pieces(T)
    if not len(T): return {"buildings": 0, "pieces": 0, "bytes": 0, "cells": 0, "good": 0, "bad_3m": 0, "empty": 0}
    z = paint(P, gnd, box, C) if len(P) else gnd; a = (np.arange(len(gnd)) + .5) * C; ins = np.zeros(gnd.shape, bool); empty = 0; has = set(P[:, 9].astype(int)) if len(P) else set()
    for t in T:
        r = fp[t["id"]]["ring"]; empty += t["id"] not in has
        i0, j0 = np.maximum(((r.min(0) - box[:2]) / C).astype(int) - 1, 0); i1, j1 = ((r.max(0) - box[:2]) / C).astype(int) + 2
        X, Y = np.meshgrid(box[0] + a[i0:i1], box[1] + a[j0:j1], indexing="ij"); ins[i0:i1, j0:j1] |= shapely.contains_xy(shapely.make_valid(shapely.Polygon(r)), X, Y)
    m = ins & (leaf < .25) & g["seen"][::2, ::2] & ~g["deck"][::2, ::2]; e = np.abs(z - h)[m]
    return {"buildings": len(T), "pieces": len(P), "bytes": len(pack(T)), "cells": int(m.sum()), "good": int((e < .5).sum()), "bad_3m": int((e > 3).sum()), "empty": empty}


def work(job):
    """One square: points, rasters, buildings, trees, score."""
    name, box, out, stamp = job; t0 = time.time()
    fp = {b["id"]: b for b in footprints(box)}
    ends = np.concatenate([np.array([box[:2], box[2:]]), *(b["ring"] for b in fp.values())]); lo, hi = ends.min(0) - 5, ends.max(0) + 5
    side = float(np.ceil((hi - lo).max())); lo = np.floor(lo); wide = np.array([lo[0], lo[1], lo[0] + side, lo[1] + side])
    p = points(wide)
    if (p[1][:, 0] == 2).sum() < 200: return name, None  # open water
    g = grids.make(*p, wide); g["cell"] = float(g["cell"]); fit.one.g = g; fp = snap(fp, g)
    new = unmapped(g, box, fp); raw = [{**r, **({"move": b["move"]} if "move" in b else {})} for b in [*fp.values(), *new] if (r := fit.one(b))]; fp = {**fp, **{b["id"]: b for b in new}}
    T = trees(g); T = T[(T[:, 0] >= box[0]) & (T[:, 0] < box[2]) & (T[:, 1] >= box[1]) & (T[:, 1] < box[3])]
    C = g["cell"]; i, j = (((box[k] - wide[k] + np.arange(51) * 10.) / C).astype(int).clip(0, len(g["gnd"]) - 1) for k in (0, 1))
    leafy = nd.uniform_filter(((g["leaf"] > .3) & (g["top"] - g["gnd"] > .3)).astype("f4"), 33); k = [(((box[q] - wide[q] + np.arange(100) * 5. + 2.5) / C).astype(int)).clip(0, len(leafy) - 1) for q in (0, 1)]
    s = {**score(raw, fp, g), "gone": sum("gone" in r for r in raw), "found": len(new), "trees": len(T), "seconds": round(time.time() - t0, 1)}
    tmp = out / f"{name}.part"; tmp.write_text(json.dumps({"version": stamp, "box": list(map(float, box)), "score": s, "programs": raw, "trees": T.round(1).tolist(),
        "ground": (g["gnd"][np.ix_(i, j)] * 10).round().astype(int).tolist(), "planted": (leafy[np.ix_(k[0], k[1])] > .3).astype(int).tolist()}, default=float)); tmp.replace(out / f"{name}.json")
    return name, s


def head(f):
    """Version and score of a finished square, without reading the rest."""
    t = f.open().read(1500); return json.loads(t[:t.index(', "programs"')] + "}")


def report(rows):
    rows = [r for r in rows if r]; tot = lambda k: sum(r[k] for r in rows)
    print(f"{len(rows)} squares, {tot('buildings'):,} buildings, {tot('trees'):,} trees, {tot('pieces'):,} pieces, {tot('bytes')/1e6:.2f} MB, "
          f"{tot('good')/tot('cells'):.1%} within half a metre, {tot('bad_3m')/tot('cells'):.1%} off by over 3 m, {tot('empty')} buildings without a shape, {tot('found')} found that the map lacks, {tot('gone')} gone")


def main():
    a = argparse.ArgumentParser(); a.add_argument("what"); a.add_argument("--name", default="main"); a.add_argument("--against"); a.add_argument("--workers", type=int, default=6); a = a.parse_args()
    if a.what == "all": jobs = {f"{i}_{j}": (i * SQ, j * SQ, (i + 1) * SQ, (j + 1) * SQ) for i, j in squares()}
    else:
        tf = Transformer.from_crs(4326, 32610, always_xy=True); jobs = {}
        for n, (lat, lon) in (TEST if a.what == "test" else {a.what: map(float, a.what.split(","))}).items():
            x, y = tf.transform(lon, lat); x, y = round(x - X0), round(y - Y0); jobs[n] = (x - 250, y - 250, x + 250, y + 250)
    out = OUT / a.name; out.mkdir(parents=True, exist_ok=True); v = version(); t0 = time.time()
    done = {n: h["score"] for n in jobs if (out / f"{n}.json").exists() and (h := head(out / f"{n}.json"))["version"] == v}
    todo = [(n, np.array(b, float), out, v) for n, b in jobs.items() if n not in done]; failed = []
    print(len(jobs), "squares,", len(done), "already done, version", v, flush=True)
    with ProcessPoolExecutor(min(a.workers, max(1, len(todo)))) as ex:
        fs = {ex.submit(work, j): j[0] for j in todo}
        for k, f in enumerate(as_completed(fs), 1):
            try: n, s = f.result()
            except Exception as e: failed.append((fs[f], repr(e)[:200])); continue
            if s: done[n] = s
            if a.what != "all" and s: print(f"{n:16}", {**s, "good": round(s["good"] / max(1, s["cells"]), 3), "bad_3m": round(s["bad_3m"] / max(1, s["cells"]), 3)}, flush=True)
            elif k % 25 == 0: print(f"{k}/{len(todo)}, {(time.time()-t0)/60:.1f} min", flush=True)
    report(list(done.values())); print(len(failed), "failed", failed[:5])
    if a.against:
        old = {n: head(OUT / a.against / f"{n}.json")["score"] for n in done if (OUT / a.against / f"{n}.json").exists()}
        d = sorted((done[n]["good"] / done[n]["cells"] - o["good"] / o["cells"], n) for n, o in old.items() if o.get("cells") and done[n].get("cells"))
        print("better:", sum(x > .002 for x, _ in d), "worse:", sum(x < -.002 for x, _ in d)); print("worst", [(n, f"{x:+.1%}") for x, n in d[:5]], "best", [(n, f"{x:+.1%}") for x, n in d[-5:]])


if __name__ == "__main__":
    main()
