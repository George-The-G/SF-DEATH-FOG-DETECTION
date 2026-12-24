"""Spike: a finished city run -> one file for the game on beta (site/v3/city/laser.js reads it).

  python spikes/pointcloud/to_game.py <run> [--workers N]     -> data/spikes/pointcloud/game/city.raw and ids.json
  node spikes/pointcloud/to_game.mjs                          -> site/v3/lasercity/city.<hash>.bin and site/v3/city/laser_files.js

city.raw, little endian: "LCT1", u32 squares, then per square i32 x0, y0 (site metres), u32 buildings, bytes; then the squares as pack.py
writes them, and pack_solids() behind them (city_solids.py). The simple blocks for far away are not in the file: laser.js makes them from the recipes.

trees.raw: "LTR1", u32 squares, then per square i32 x0, y0, u32 trees; then five rows of bytes with one byte per tree: north in 0.5 m steps from the tree before
(low, high byte), east in 0.5 m (low byte), its high byte + 4 x crown radius in 0.5 m, height in 0.5 m. The game puts them on its own ground.

wires.raw: whole numbers of 4 bytes: "LWR1", poles, wires; per pole east, north, top (0.1 m, each from the pole before); then per wire how many corners, and east, north,
height of each corner (0.1 m, each from the corner before). Only poles that hold a wire, and those where wires meet: the others are mostly street lamps, and the game has its own.
"""
import argparse
import json
import os
import struct
from concurrent.futures import ProcessPoolExecutor

import numpy as np
from scipy.spatial import cKDTree

from city import OUT, PRICE
from decks import clear, inside, touching
from build_page import fitted, grown, overhead
from pack import at_price, pack, pack_solids, pieces

FOOT = ("footway", "path", "cycleway", "steps", "pedestrian")
TO = OUT.parent / ("game" + (f"-{os.environ['LASER_VARIANT']}" if os.environ.get("LASER_VARIANT") else ""))  # a named variant has its own folder (beta.py)
DROP = set(json.loads((TO / "drop.json").read_text())) if (TO / "drop.json").exists() else set()  # to_game.mjs: things on a street that are no buildings


def road():
    if not hasattr(road, "got"):
        P = np.concatenate([inside(np.array(w["s"])) for w in json.loads((OUT.parent / "decks.json").read_text()) if w["kind"] not in FOOT]); road.got = P, cKDTree(P[:, :2])
    return road.got


def leafy(d, run, name):
    """The trees of a square that are no wires and stand on no freeway -> bytes, five rows."""
    t = np.array(d["trees"]).reshape(-1, 5); P, K = road(); t = grown(t, overhead(run, name, d["box"])[1], (K, P[:, 2]))
    e, n, h, r = (np.round(v * 2).astype(int) for v in (t[:, 0] - d["box"][0], t[:, 1] - d["box"][1], t[:, 3], t[:, 4])); o = np.lexsort((e, n)); e, n, h, r = e[o].clip(0, 1023), n[o].clip(0, 65535), h[o].clip(1, 255), r[o].clip(1, 63); dn = np.diff(n, prepend=0)
    return np.stack([dn & 255, dn >> 8, e & 255, e >> 8 | r << 2, h]).astype("u1")


def supports(W):
    """A hanging wire is highest where something holds it. Where at least two wires end or peak together stands a pole, which the pole finder often misses among the wires.
    In the raw points such spots are filled over half their height, spots 8 m to the side hardly at all."""
    at, who = [], []
    for n, w in enumerate(W):
        z = np.r_[-1e9, w[:, 2], -1e9]; k = np.where((np.arange(len(w)) % (len(w) - 1) == 0) | ((z[1:-1] >= z[:-2]) & (z[1:-1] >= z[2:])))[0]; at.append(w[k]); who += [n] * len(k)
    at, who = np.concatenate(at), np.array(who); near = cKDTree(at[:, :2]).query_ball_point(at[:, :2], 2.5); many = np.array([len(set(who[q])) for q in near]); used, out = np.zeros(len(at), bool), []
    for i in np.argsort(-many, kind="stable"):
        q = [k for k in near[i] if not used[k]]
        if used[i] or len(set(who[q])) < 2: continue
        used[near[i]] = True; out.append([*np.median(at[q, :2], 0), at[q, 2].max() + .3])
    return np.array(out).reshape(-1, 3)


def samples(w): t = np.r_[0, np.cumsum(np.hypot(*np.diff(w[:, :2], axis=0).T))]; at = np.linspace(0, t[-1], max(2, int(t[-1]))); return np.column_stack([np.interp(at, t, w[:, k]) for k in range(3)])


def railings(W):
    """Which wires are none: wires.py counts heights from the ground, so a railing or a barrier on a bridge hangs "high up". 37 km of the city's wires lay within a metre of a
    road deck and next to none 1 to 5 m above one; real wires cross roads higher. -> a flag for each wire, and the freeways, on which no wooden pole stands either."""
    every = [w for f in ("decks", "freeways") for w in json.loads((OUT.parent / f"{f}.json").read_text()) if len(w["s"]) > 1]; P = [inside(np.array(w["s"])) for w in every]; free = np.concatenate([p for p, w in zip(P, every) if w["kind"].startswith("motorway")]); P = np.concatenate(P)
    C = [samples(w) for w in W]; who = np.repeat(np.arange(len(C)), [len(c) for c in C]); C = np.concatenate(C); on = np.array([any(-2 < z - P[q, 2] < 4 for q in k) for k, z in zip(cKDTree(P[:, :2]).query_ball_point(C[:, :2], 1.5), C[:, 2])]); n = np.bincount(who, on, len(W))
    return (n >= 3) | (n > .3 * np.bincount(who)), cKDTree(free[:, :2])


def overheads(files, run):
    """Poles and wires of wires.py -> bytes."""
    P, W = [], []
    for f in files:
        g = OUT.parent / "wires" / f.name
        if g.exists(): d = json.loads(g.read_text()); W += [np.array(w)[:, :3] for w in d["wires"] if len(w) > 1]; P += d["poles"]
    low, free = railings(W); W = [w for w, r in zip(W, low) if not r]; P = np.array(P).reshape(-1, 4); C = np.concatenate([samples(w) for w in W])
    near = cKDTree(C[:, :2]).query_ball_point(P[:, :2], 1.6); hold = np.array([any(P[i, 2] + 3 < C[k, 2] < P[i, 2] + P[i, 3] + 1.5 for k in q) for i, q in enumerate(near)], bool); P = P[hold]
    P = np.column_stack([P[:, 0], P[:, 1], P[:, 2] + P[:, 3]]); more = supports(W); more = more[cKDTree(P[:, :2]).query(more[:, :2])[0] > 3]; P = np.vstack([P, more]); P = P[free.query(P[:, :2])[0] > 1]; p = np.round(P * 10).astype("<i4"); out = [np.array([0x3152574C, len(p), len(W)], "<i4"), np.diff(p, axis=0, prepend=0).ravel()]; was = np.zeros(3, int)
    for w in W: q = np.round(w * 10).astype("<i4"); out += [[len(q)], np.diff(np.vstack([was, q]), axis=0).ravel()]; was = q[-1]
    print(low.sum(), "railings among the wires;", len(W), "wires,", len(p), "poles:", hold.sum(), "found that hold one,", len(more), "where wires meet"); return np.concatenate(out).astype("<i4").tobytes()


def one(f):
    d = json.loads(f.read_text()); R = road(); N = [t for t in clear(at_price(d["programs"], PRICE), *R) if int(t["id"]) not in DROP]; D = fitted(f.parent.name, f.stem, N, R); N = [{**t, "tree": {"r": t["tree"]["r"], "t": 0}} if D.get(int(t["id"]), {}).get("only") else t for t in N if len(pieces([t])) or int(t["id"]) in D]; key = lambda t: (int(t["lo2"][0] // 100), t["lo2"][1])   # the order pack() writes them in
    return d["box"], len(N), pack(N, True) + pack_solids(N, D), [int(t["id"]) for t in sorted(N, key=key)], len(touching(pieces(N), *R)) if N else 0, leafy(d, f.parent.name, f.stem)


if __name__ == "__main__":
    ap = argparse.ArgumentParser(); ap.add_argument("run"); ap.add_argument("--workers", type=int, default=8); a = ap.parse_args(); TO.mkdir(exist_ok=True)
    with ProcessPoolExecutor(a.workers) as ex: every = list(ex.map(one, sorted((OUT / a.run).glob("*_*.json"))))
    rows = [r for r in every if r[1]]; wood = [r for r in every if r[5].shape[1]]; low = b"LTR1" + struct.pack("<I", len(wood)) + b"".join(struct.pack("<iiI", int(r[0][0]), int(r[0][1]), r[5].shape[1]) for r in wood) + np.concatenate([r[5] for r in wood], 1).tobytes(); (TO / "trees.raw").write_bytes(low); (TO / "wires.raw").write_bytes(overheads(sorted((OUT / a.run).glob("*_*.json")), a.run)); print(sum(r[5].shape[1] for r in wood), "trees")
    head = b"LCT1" + struct.pack("<I", len(rows)) + b"".join(struct.pack("<iiII", int(b[0]), int(b[1]), n, len(p)) for b, n, p, *_ in rows)
    raw = head + b"".join(r[2] for r in rows); (TO / "city.raw").write_bytes(raw); (TO / "ids.json").write_text(json.dumps([r[3] for r in rows]))
    print(len(rows), "squares,", sum(r[1] for r in rows), "buildings,", round(len(raw) / 1e6, 2), "MB before packing;", sum(r[4] for r in rows), "buildings in a road deck")
