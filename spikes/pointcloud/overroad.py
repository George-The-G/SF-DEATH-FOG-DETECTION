"""Spike: does a building part that reaches over a street really stand there? The laser points say: where they reached the pavement under it, it is a tree's
crown or an overhang taken for a house, and the road is open. Where they found no ground, it is a wall and the street has to give way.

  python spikes/pointcloud/overroad.py <work folder> <city file>      called by widths.mjs: <work>/was/walls.raw and <work>/now/roads.bin -> <work>/overroad.json

The answers are kept in overroad.json beside this file, for the city file they belong to, so only new places are read from the public survey (all: about 6 minutes, 1.7 GB,
kept in <DEATHFOG_DATA>/laser).
"""
import io
import json
import os
import sys
import threading
import time
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import laspy
import numpy as np
import shapely
from pyproj import Transformer

import fetch
from fetch import X0, Y0, walk
from widths import read_roads, wall_boxes

DATUM = (-1.17, .55)          # m, as in city.py
IN, LEAST = .3, .3            # m past the kerb before a part counts, and m2 of it
CELL, OPEN = .5, .35          # m; share of the squares under a part where the laser reached the ground, from which the road is open
SQUARE, DEPTH = 120., 9       # m read at once; layers of the survey, about 80 points a square metre
GROUND = 2
KNOWN = Path(__file__).with_name("overroad.json")
_keep, _lock, _get = {}, threading.Lock(), fetch.get


def get(path):
    """A file of the survey: from the disk, or fetched and kept."""
    f = Path(os.environ["DEATHFOG_DATA"]) / "laser" / path.replace("/", "_")
    if f.exists(): return f.read_bytes()
    for k in range(6):
        try: b = _get(path); break
        except Exception:
            if k == 5: raise
            time.sleep(1 + k)
    f.parent.mkdir(parents=True, exist_ok=True); t = f.with_suffix(f".{threading.get_ident()}"); t.write_bytes(b); t.replace(f); return b


fetch.get = get


def over(work):
    """Parts of buildings on a street: part -> their common area, scene metres."""
    A, pts = read_roads(work / "now" / "roads.bin"); ids, P = wall_boxes(work / "was" / "walls.raw"); hw = A["edgeHalfW"] * .01; use = np.nonzero((A["edgeFlags"] & 3) == 0)[0]
    S = shapely.buffer(shapely.make_valid([shapely.LineString(pts[e][:, :2]) for e in use]), np.maximum(hw[use] - IN, .5), cap_style="flat")
    e, i = shapely.STRtree(P).query(S, predicate="intersects"); both = shapely.intersection(P[i], S[e]); k = shapely.area(both) > LEAST; out = defaultdict(list)
    for n, g in zip(i[k], both[k]): out[int(n)].append(g)
    out = {n: shapely.union_all(g) for n, g in out.items()}
    return {int(ids[n]): g for n, g in out.items()}, {int(ids[n]): (reach(P[n], g), round(float(shapely.area(g) / shapely.area(P[n])), 3)) for n, g in out.items()}


def reach(P, g):
    """How far the common area g goes over the part P: from, to along its two sides, -1 to 1."""
    c = shapely.get_coordinates(P)[:4]; m, u, v = c.mean(0), (c[1] - c[0]) / 2, (c[2] - c[1]) / 2; q = shapely.get_coordinates(g) - m; s, t = q @ u / (u @ u), q @ v / (v @ v)
    return [round(float(f(w)), 3) for w in (s, t) for f in (np.min, np.max)]


def judge(job):
    """{ part: share of the squares under it where the laser reached the ground }"""
    root, parts = job; b = shapely.total_bounds(list(parts.values())); to, back = (Transformer.from_crs(*c, always_xy=True) for c in ((32610, 3857), (3857, 32610)))
    c = np.array([to.transform(X0 + x - DATUM[0], Y0 - z - DATUM[1]) for x in (b[0] - 1, b[2] + 1) for z in (b[1] - 1, b[3] + 1)]); lo, hi = c.min(0), c.max(0); Q = []
    for k, _ in walk(root, (*lo, *hi)):
        if int(k.split("-")[0]) > DEPTH: continue
        p = laspy.read(io.BytesIO(get(f"ept-data/{k}.laz"))); x, y, g = np.asarray(p.x), np.asarray(p.y), np.asarray(p.classification) == GROUND; m = g & (x >= lo[0]) & (x <= hi[0]) & (y >= lo[1]) & (y <= hi[1])
        if m.any(): u, v = back.transform(x[m], y[m]); Q.append(np.column_stack([u - X0 + DATUM[0], Y0 - v - DATUM[1]]))
    q = np.unique(np.floor(np.vstack(Q) / CELL).astype(int), axis=0) if Q else np.zeros((0, 2), int); seen, out = {tuple(t) for t in q.tolist()}, {}
    for n, g in parts.items():
        x0, z0, x1, z1 = np.floor(np.array(g.bounds) / CELL).astype(int); I, J = np.meshgrid(np.arange(x0, x1 + 1), np.arange(z0, z1 + 1)); I, J = I.ravel(), J.ravel(); m = shapely.contains_xy(g, (I + .5) * CELL, (J + .5) * CELL)
        if not m.any(): p = g.representative_point(); I, J, m = np.array([int(p.x // CELL)]), np.array([int(p.y // CELL)]), np.array([True])
        out[n] = round(float(np.mean([(i, j) in seen for i, j in zip(I[m].tolist(), J[m].tolist())])), 2)
    return out


def main(work, city):
    t0 = time.time(); on, how = over(work); jobs = defaultdict(dict); kept = json.loads(KNOWN.read_text()) if KNOWN.exists() else {}; known = {int(n): v for n, v in kept["parts"].items()} if kept.get("city") == city else {}
    new = {n: g for n, g in on.items() if n not in known}; root = json.loads(get("ept.json"))["bounds"] if new else None
    for n, g in new.items(): jobs[int(g.centroid.x // SQUARE), int(g.centroid.y // SQUARE)][n] = g
    share = {}
    with ThreadPoolExecutor(8) as pool:
        for r in pool.map(judge, [(root, p) for p in jobs.values()]): share.update(r)
    known.update(share); KNOWN.write_text(json.dumps({"city": city, "parts": {str(n): known[n] for n in sorted(known)}}, separators=(",", ":")) + "\n")
    (work / "overroad.json").write_text(json.dumps({str(n): {"open": known[n] >= OPEN, "reach": how[n][0], "on": how[n][1]} for n in sorted(on)})); v = np.array([known[n] for n in on]); print(f"parts of buildings on a street: {len(v)}, open road under {int((v >= OPEN).sum())}, a wall {int((v < OPEN).sum())}; share of ground, by tenths {np.histogram(v, np.linspace(0, 1, 11))[0].tolist()}; {time.time() - t0:.0f} s")


if __name__ == "__main__": main(Path(sys.argv[1]), sys.argv[2])
