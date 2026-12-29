"""High-voltage lines round a level: towers and hanging wires measured in the laser survey, written to power.json of a finished level.

    python tools/tracks/towers.py <level folder> [--lidar <folder with tiles/>]

The same rules for every road, no settings for single ones, and no labels needed (most surveys label neither wires nor towers):
1. Points high above the ground with open air under them. Leaves pass this too.
2. A wire is thin, straight from above and hangs in a gentle curve. In squares of 120 m, strips that hold points along most of their length are looked for in every
   direction, and in each strip curves that keep to 35 cm. Leaves do not line up like that for long.
3. Pieces that continue each other are one wire. Wires side by side with the same slope hang between the same two towers: at a tower the slope jumps.
4. Spans in a row are a line; a short span the laser missed between two of its towers is filled in. Only long lines are kept. Street wires on wooden poles have spans
   under LEAST_M and are not looked for here.
5. Each line gets one design of tower, and every wire runs between attachment points of two towers (frames.py).
Coordinates are the level's metres: x east, z south, heights as in its roads.
"""
from __future__ import annotations

import argparse
import concurrent.futures as cf
import json
import math
import os
import subprocess
import sys
from collections.abc import Callable
from pathlib import Path

import laspy
import numpy as np
from pyproj import Transformer
from scipy import ndimage as nd
from scipy.spatial import cKDTree

REPO_ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO_ROOT))
from tools.tracks.foliage import _read_roads_bin  # noqa: E402
from tools.tracks.frames import fit, off_streets, within  # noqa: E402

AROUND = 1500.0  # m beyond the runs that are looked at
HIGH, OVER, AIR = 12.0, 400.0, 5.0  # m: least and most height of a wire above the ground (over a canyon it hangs hundreds of metres up), and least open air under it

SIDE, STEP, BAND, BIN = 120.0, 60.0, 1.5, 5.0  # m: a square, from square to square, width of a strip, and pieces of its length that hold a point or not
FULL = 0.5  # of a strip's length has points on the wire
THICK = 0.35  # m a point may lie off the curve
BENT = (1.2e-4, 1.5e-3)  # 1/m: y = a t^2 of a real span; flatter or rounder is no wire
LEAST_M, ROUGH = 90.0, 0.13  # m: least length of a wire, and scatter round its curve; real wires stay under 0.12, chance rows of leaves lie over 0.15

HOLE = 60.0  # m: a wire goes on across a hole this long
MEET, PAST, FAR_PAST = 40.0, 90.0, 130.0  # m: spans that end this near each other share a tower; so do two in a row that overlap by up to PAST, or FAR_PAST where neither has met another
SLOPE = 0.035  # wires of one span differ less than this in slope
UNSEEN, OFF = 300.0, 4.0  # m: a span goes on across a part this long that nobody saw, if one curve fits both sides to this height
BUNDLE = 32.0  # m: wires of one span are at most this far apart
LINE_M, HANGS = 400.0, 12.0  # m: least length of a line, and how high its wires hang on their towers at least (middle value)
ALONE_M, SURE, SKIP_M = 150.0, 0.08, 140.0  # m: a wire this long and this clean may be the only one of its span; the longest span filled in
GAP, STACK = 8.0, 2.5  # m: free space between the wires of two towers side by side, and least height between the wires of each
LATTICE_H, LATTICE_ARM, TALL = 18.0, 3.0, 28.0  # m: from this height and half width a tower is a lattice, or from this height alone; else a tall pole

ANG = np.radians(np.arange(0, 180, 1.0))
ALONG, ACROSS = np.stack([np.cos(ANG), np.sin(ANG)]), np.stack([-np.sin(ANG), np.cos(ANG)])


# @sec: points
def in_air(P: np.ndarray, ground: np.ndarray) -> np.ndarray:
    """P: x, z, y of all points; ground: which are ground. -> x, z, y, height of those high up with open air under their bunch."""
    lo = P[:, :2].min(0)
    n = ((P[:, :2].max(0) - lo) / 3).astype(int) + 2
    i = ((P[:, :2] - lo) / 3).astype(int)
    low = np.full(n, np.inf, "f4")
    np.minimum.at(low, (i[ground, 0], i[ground, 1]), P[ground, 2])
    low = low[tuple(nd.distance_transform_edt(~np.isfinite(low), return_distances=False, return_indices=True))]
    h = P[:, 2] - low[i[:, 0], i[:, 1]]
    c = ((P[:, :2] - lo) / 1.5).astype(np.int64)
    key = c[:, 0] * (int(c[:, 1].max()) + 1) + c[:, 1]
    o = np.lexsort((P[:, 2], key))
    k, y, h = key[o], P[o, 2], h[o]
    gap = np.r_[np.inf, np.where(np.diff(k) == 0, np.diff(y), np.inf)]
    first = np.maximum.accumulate(np.where(gap > 1.5, np.arange(len(gap)), 0))  # the lowest point of the bunch each belongs to
    ok = (gap[first] > AIR) & (h > HIGH) & (h < OVER)
    q = np.column_stack([P[o][ok], h[ok]]).astype(float)
    return q[np.unique(np.round(q[:, :3] / [1, 1, 0.5]).astype(int), axis=0, return_index=True)[1]] if len(q) else q


def read_tiles(track_dir: Path, tiles: Path) -> tuple[np.ndarray, np.ndarray]:
    """All points round the runs from a level's laser tiles. -> (x, z, y), ground or not"""
    m = json.loads((track_dir / "meta.json").read_text(encoding="utf-8"))
    runs = np.concatenate([[[q[0], q[2]] for q in r["poly"]] for r in json.loads((track_dir / "routes.json").read_text(encoding="utf-8"))["routes"]])
    lo, hi = runs.min(0) - AROUND, runs.max(0) + AROUND
    listed = tiles.parent / "nodes.json"  # the tiles of the last fetch; ones left from a finer build would give other wires
    files = [tiles / f"{k}.laz" for k in sorted(json.loads(listed.read_text(encoding="utf-8")))] if listed.exists() else sorted(tiles.glob("*.laz"))
    to = Transformer.from_crs(3857, m["crs"], always_xy=True)

    def one(f: Path) -> np.ndarray:
        p = laspy.read(f)
        c = np.asarray(p.classification)
        k = (c != 7) & (c != 18)  # noise
        x, y = to.transform(np.asarray(p.x)[k], np.asarray(p.y)[k])
        a = np.column_stack([x - m["x0"], m["y0"] - y, np.asarray(p.z)[k], c[k] == 2])
        return a[((a[:, :2] > lo) & (a[:, :2] < hi)).all(1)].astype("f4")

    with cf.ThreadPoolExecutor(4) as pool:
        P = np.concatenate(list(pool.map(one, files)))
    return P[:, :3], P[:, 3] > 0


# @sec: wires
def _curves(a: np.ndarray, b: np.ndarray, y: np.ndarray, rng: np.random.Generator) -> list[np.ndarray]:
    """The wires in one strip: a along, b across, y up. -> indices of the points on each"""
    out, left = [], np.ones(len(a), bool)
    for _ in range(6):
        at = np.flatnonzero(left)
        if len(at) < 8:
            break
        k = at[rng.integers(0, len(at), (300, 3))]
        A = a[k]
        V = np.stack([np.ones_like(A), A, A * A], 2)
        g = (np.ptp(A, 1) > 50) & (np.abs(np.linalg.det(V)) > 2000)
        if not g.any():
            break
        c = np.linalg.solve(V[g], y[k][g][..., None])[..., 0]
        c = c[(c[:, 2] > -2e-4) & (c[:, 2] < 3e-3) & (np.abs(c[:, 1]) < 0.8)]
        if not len(c):
            break
        on = np.abs(y[at] - (c[:, :1] + c[:, 1:2] * a[at] + c[:, 2:] * a[at] ** 2)) < THICK
        part = np.clip(((a[at] + SIDE / 2) // BIN).astype(int), 0, int(SIDE / BIN) - 1)
        full = np.zeros((len(c), int(SIDE / BIN)), bool)
        r, q = np.nonzero(on)
        full[r, part[q]] = True
        best = full.sum(1).argmax()
        if full[best].sum() < FULL * SIDE / BIN:
            break
        m = at[on[best]]
        thin = m[np.abs(b[m] - np.polyval(np.polyfit(a[m], b[m], 1), a[m])) < 0.45]
        if len(np.unique(a[thin] // BIN)) >= FULL * SIDE / BIN:
            out.append(thin)
        left[m] = False
    return out


def _square(job: tuple[np.ndarray, np.ndarray]) -> list[np.ndarray]:
    """Pieces of wire in one square: job = (its points round its middle, their numbers). -> numbers of the points on each"""
    p, num = job
    rng = np.random.default_rng(len(p))
    a, b = p[:, :2] @ ALONG, p[:, :2] @ ACROSS
    nb, na = int(2 * STEP / BAND), int(SIDE / BIN)
    B, A = np.floor((b + STEP) / BAND).astype(int), np.floor((a + SIDE / 2) / BIN).astype(int)
    ok = (B >= 0) & (B < nb) & (A >= 0) & (A < na)
    full = np.zeros((len(ANG), nb, na), bool)
    full[np.broadcast_to(np.arange(len(ANG)), a.shape)[ok], B[ok], A[ok]] = True
    long = (full[:, :-1] | full[:, 1:]).sum(2)
    T, R = np.nonzero(long >= 0.55 * na)
    out, got = [], np.zeros(len(p), bool)
    for k in np.argsort(-long[T, R], kind="stable")[:60]:
        at = np.flatnonzero((np.abs(b[:, T[k]] - ((R[k] + 1) * BAND - STEP)) < BAND) & (np.abs(a[:, T[k]]) < SIDE / 2) & ~got)
        if len(at) < 12:
            continue
        for w in _curves(a[at, T[k]], b[at, T[k]], p[at, 2], rng):
            got[at[w]] = True
            out.append(num[at[w]])
    return out


def _wire(p: np.ndarray, at: np.ndarray) -> dict:
    """The straight line and the curve through points: middle c, way v, from lo to hi, curve P, and its scatter across and up."""
    X = p[at, :2]
    c = X.mean(0)
    v = np.linalg.svd(X - c, full_matrices=False)[2][0]
    a, b = (X - c) @ v, (X - c) @ [-v[1], v[0]]
    P = np.polyfit(a, p[at, 2], 2)
    k = np.abs(p[at, 2] - np.polyval(P, a)) < 0.5
    if k.sum() > 8:
        P = np.polyfit(a[k], p[at, 2][k], 2)
    rough = float(np.sqrt(np.mean((p[at, 2][k] - np.polyval(P, a[k])) ** 2))) if k.any() else 9.0
    return {"at": at, "c": c, "v": v, "lo": a.min(), "hi": a.max(), "P": P, "wide": float(np.sqrt(np.mean(b**2))), "rough": rough}


def _same(A: dict, B: dict) -> bool:
    """Do two pieces run into each other?"""
    s = 1.0 if A["v"] @ B["v"] > 0 else -1.0
    if abs(A["v"] @ B["v"]) < math.cos(math.radians(2.5)):
        return False
    d = (B["c"] - A["c"]) @ A["v"]
    t0, t1 = sorted([d + s * B["lo"], d + s * B["hi"]])
    lo, hi = max(A["lo"], t0), min(A["hi"], t1)
    if hi - lo < 12:
        return False
    t = np.linspace(lo, hi, 5)
    X = A["c"] + t[:, None] * A["v"] - B["c"]
    dy = np.abs(np.polyval(A["P"], t) - np.polyval(B["P"], X @ B["v"]))
    return np.abs(X @ [-B["v"][1], B["v"][0]]).max() < 0.7 and np.median(dy) < 0.45 and dy.max() < 1.0


def _goes_on(A: dict, B: dict) -> bool:
    """Is B the rest of the same hanging wire, across a hole? At a tower the curve breaks, so there it is not."""
    if abs(A["v"] @ B["v"]) < math.cos(math.radians(1.5)):
        return False
    d = (B["c"] - A["c"]) @ A["v"]
    s = 1.0 if A["v"] @ B["v"] > 0 else -1.0
    t0, t1 = sorted([d + s * B["lo"], d + s * B["hi"]])
    if t0 - A["hi"] > HOLE or A["lo"] - t1 > HOLE:
        return False
    for P, Q, q0, q1 in ((A, B, B["lo"], B["hi"]), (B, A, A["lo"], A["hi"])):  # each one's curve, carried on over the nearest 60 m of the other
        e = float((P["c"] - Q["c"]) @ Q["v"])
        t = np.linspace(q0, min(q1, q0 + 60), 5) if e < (q0 + q1) / 2 else np.linspace(max(q0, q1 - 60), q1, 5)
        X = Q["c"] + t[:, None] * Q["v"] - P["c"]
        if np.abs(X @ [-P["v"][1], P["v"][0]]).max() > 1.2 or np.abs(np.polyval(P["P"], X @ P["v"]) - np.polyval(Q["P"], t)).max() > 1.2:
            return False
    return True


def _groups(n: int, pairs) -> list[list[int]]:
    up = list(range(n))

    def top(i: int) -> int:
        while up[i] != i:
            up[i] = up[up[i]]
            i = up[i]
        return i

    for i, j in pairs:
        up[top(i)] = top(j)
    out: dict[int, list[int]] = {}
    for i in range(n):
        out.setdefault(top(i), []).append(i)
    return list(out.values())


def find_wires(p: np.ndarray, workers: int = 4) -> list[dict]:
    """Every wire between two towers, from the points of in_air()."""
    if len(p) < 20:
        return []
    tree, lo, hi = cKDTree(p[:, :2]), p[:, :2].min(0), p[:, :2].max(0)
    jobs = []
    for x in np.arange(lo[0], hi[0] + STEP, STEP):
        for z in np.arange(lo[1], hi[1] + STEP, STEP):
            at = np.sort(np.array(tree.query_ball_point((x, z), SIDE / 2 + 10, p=np.inf), int))
            if len(at) >= 12:
                jobs.append((p[at, :3] - [x, z, 0], at))
    if workers > 1:
        with cf.ProcessPoolExecutor(workers) as pool:
            found = [w for some in pool.map(_square, jobs, chunksize=40) for w in some]
    else:
        found = [w for j in jobs for w in _square(j)]
    pieces = [w for w in (_wire(p, at) for at in found) if w["wide"] < 0.5]
    if not pieces:
        return []
    pairs = [(i, j) for i, j in sorted(cKDTree([w["c"] for w in pieces]).query_pairs(SIDE + 5)) if _same(pieces[i], pieces[j])]
    rows = [_wire(p, np.unique(np.concatenate([pieces[i]["at"] for i in g]))) for g in _groups(len(pieces), pairs)]
    rows = [w for w in rows if w["rough"] < ROUGH and w["wide"] < 1 and BENT[0] < w["P"][0] < BENT[1]]
    while True:  # close the holes
        near = [(i, j) for i, j in sorted(cKDTree([w["c"] for w in rows]).query_pairs(700)) if _goes_on(rows[i], rows[j])] if len(rows) > 1 else []
        if not near:
            break
        rows = [_wire(p, np.unique(np.concatenate([rows[i]["at"] for i in g]))) if len(g) > 1 else rows[g[0]] for g in _groups(len(rows), near)]
    out = []
    for w in rows:
        if w["hi"] - w["lo"] < LEAST_M or w["rough"] > ROUGH or w["wide"] > 1 or not BENT[0] < w["P"][0] < BENT[1]:
            continue
        for end, way in (("lo", -1), ("hi", 1)):  # follow it to where its points stop
            x, hole = w[end], 0.0
            while hole < 30:
                x += 3 * way
                q = np.array(tree.query_ball_point(w["c"] + w["v"] * x, 2.2), int)
                if len(q) and (np.abs(p[q, 2] - np.polyval(w["P"], (p[q, :2] - w["c"]) @ w["v"])) < 0.6).any():
                    w[end], hole = x, 0.0
                else:
                    hole += 3
        out.append(w)
    return out


# @sec: towers
def _one_span(A: dict, B: dict) -> bool:
    """Do two wires hang between the same towers? Side by side they have the same slope all along; at a tower it jumps, by 0.1 or more for a span of 110 m."""
    s = float(A["v"] @ B["v"])
    if abs(s) < math.cos(math.radians(3)):
        return False
    s, d = math.copysign(1.0, s), B["c"] - A["c"]
    m = float(d @ A["v"])
    t0, t1 = sorted([m + s * B["lo"], m + s * B["hi"]])
    lo, hi = max(A["lo"], t0), min(A["hi"], t1)
    if abs(float(d @ [-A["v"][1], A["v"][0]])) > BUNDLE or lo - hi > HOLE:
        return False
    slope = [2 * A["P"][0] * t + A["P"][1] - s * (2 * B["P"][0] * s * (t - m) + B["P"][1]) for t in (lo, hi)]
    return max(map(abs, slope)) < SLOPE


def _spans(wires: list[dict]) -> list[tuple[list[int], np.ndarray]]:
    """Wires that hang between the same towers. -> [(their numbers, the two places in the middle of the bunch where it ends)]"""
    out = []
    for g in _groups(len(wires), [(i, j) for i, j in sorted(cKDTree([w["c"] for w in wires]).query_pairs(700)) if _one_span(wires[i], wires[j])]):
        a = max((wires[k] for k in g), key=lambda w: w["hi"] - w["lo"])
        t = np.array([sorted(float((w["c"] + w["v"] * w[k] - a["c"]) @ a["v"]) for k in ("lo", "hi")) for w in (wires[k] for k in g)])
        n = np.array([-a["v"][1], a["v"][0]])
        side = [float((wires[k]["c"] - a["c"]) @ n) for k in g]
        lo, hi = t[:, 0].min(), t[:, 1].max()
        if len(g) > 1 or (hi - lo > ALONE_M and a["rough"] < SURE):
            out.append((g, np.array([a["c"] + a["v"] * u + n * (min(side) + max(side)) / 2 for u in (lo, hi)])))
    return out


def _toward(w: dict, to: np.ndarray) -> dict:
    """The same wire, told so that its way leads toward `to`."""
    if w["v"] @ to >= 0:
        return w
    return {**w, "v": -w["v"], "lo": -w["hi"], "hi": -w["lo"], "P": w["P"] * [1, -1, 1]}


def _joined(A: dict, B: dict) -> tuple[float, float, dict] | None:
    """One wire of the two parts of it that were seen, if a single curve runs through both across the part nobody saw. At a tower the slope jumps, so there none does. -> (how far the curves miss each other in height, metres nobody saw, the wire)"""
    d = B["c"] - A["c"]
    A, B = _toward(A, d), _toward(B, d)
    if A["v"] @ B["v"] < math.cos(math.radians(1.5)):
        return None
    m = float(d @ A["v"])  # from the middle of the one to that of the other
    hole = m + B["lo"] - A["hi"]
    if hole < HOLE or abs(float((d + B["lo"] * B["v"]) @ [-A["v"][1], A["v"][0]])) > 5:
        return None
    ka, kb = (float(np.polyval(np.polyder(w["P"]), w[end])) for w, end in ((A, "hi"), (B, "lo")))
    if abs(kb - ka - (A["P"][0] + B["P"][0]) * hole) > SLOPE:
        return None
    miss = abs(float(np.polyval(B["P"], B["lo"]) - np.polyval(A["P"], A["hi"]) - (ka + kb) / 2 * hole))
    if miss > OFF:
        return None
    a, b = np.linspace(A["lo"], A["hi"], 20), np.linspace(B["lo"], B["hi"], 20)
    v = d + B["hi"] * B["v"] - A["lo"] * A["v"]  # from the one far end to the other
    v = v / np.linalg.norm(v)
    x = np.r_[a * float(A["v"] @ v), (d + b[:, None] * B["v"]) @ v]
    P = np.polyfit(x, np.r_[np.polyval(A["P"], a), np.polyval(B["P"], b)], 2)
    return miss, hole, {**A, "v": v, "lo": float(x.min()), "hi": float(x.max()), "P": P, "rough": max(A["rough"], B["rough"])}


def join(wires: list[dict]) -> list[dict]:
    """The wires, with those of a span made whole that goes on across a long part nobody saw. What was seen on only one side of it goes: the others say where it ends."""
    of = {k: n for n, (g, _) in enumerate(_spans(wires)) for k in g} if len(wires) > 1 else {}
    by: dict[tuple[int, int], list] = {}
    for i, j in sorted(cKDTree([w["c"] for w in wires]).query_pairs(1200)) if of else ():
        if i in of and j in of and of[i] != of[j] and (one := _joined(wires[i], wires[j])):
            by.setdefault((min(of[i], of[j]), max(of[i], of[j])), []).append((*one, i, j))
    whole, gone, used = [], set(), set()
    for spans, some in sorted(by.items()):
        if gone & set(spans) or min(q[1] for q in some) > UNSEEN:
            continue
        gone |= set(spans)
        for _, _, w, i, j in sorted(some, key=lambda q: q[0]):  # those that fit best belong together
            if not used & {i, j}:
                whole.append(w)
                used |= {i, j}
    return [w for k, w in enumerate(wires) if of.get(k) not in gone] + whole


def _missed(mid: dict, span: list[tuple[int, int]]) -> list[tuple[int, int]]:
    """Pairs of towers at the ends of two lines that look at each other across a short span nobody saw."""
    ways = {g: [mid[b if g == a else a] - mid[g] for a, b in span if g in (a, b)] for g in mid}
    end = {g: -d[0] / np.linalg.norm(d[0]) for g, d in ways.items() if len(d) == 1}
    out, used = [], set()
    for far, a, b in sorted((float(np.linalg.norm(mid[a] - mid[b])), a, b) for a in end for b in end if a < b):
        if far > SKIP_M or a in used or b in used or (a, b) in span:
            continue
        d = (mid[b] - mid[a]) / max(far, 1e-6)
        if d @ end[a] > 0.8 and -d @ end[b] > 0.8:
            out.append((a, b))
            used |= {a, b}
    return out


def _apart(held: list[tuple[float, float]]) -> list[tuple[float, float]]:
    """Two lines side by side have a tower each: wires stacked over each other on both sides of a wide gap. One tower with long arms has its wires at one height. -> [(from, to)] across"""
    s = sorted(held)
    cut = [k for k in range(1, len(s)) if s[k][0] - s[k - 1][0] > GAP]
    parts = [s[a:b] for a, b in zip([0, *cut], [*cut, len(s)])]
    if len(parts) > 1 and all(max(y for _, y in q) - min(y for _, y in q) > STACK for q in parts):
        return [(q[0][0], q[-1][0]) for q in parts]
    return [(s[0][0], s[-1][0])]


def find_lines(wires: list[dict], ground: Callable[[float, float], float]) -> dict:
    """Towers where wires end together, and the spans between them. -> { v, towers: [[x, z, foot, top, way in degrees, half its width, lattice]], wires: [[tower, tower, across, y, across, y, sag, seen or filled in]] }"""
    none = {"v": 1, "towers": [], "wires": []}
    wires = join(wires)
    if not wires:
        return none
    found = _spans(wires)
    if not found:
        return none
    ends = np.concatenate([e for _, e in found])
    out = [(e[k] - e[1 - k]) / max(1e-6, np.linalg.norm(e[k] - e[1 - k])) for _, e in found for k in (0, 1)]
    pairs = sorted(cKDTree(ends).query_pairs(MEET))
    met = {k for i, j in pairs if i // 2 != j // 2 and out[i] @ out[j] < -0.5 for k in (i, j)}  # these know the next span at their tower already
    bend_at = {}
    for i, j in sorted(cKDTree(ends).query_pairs(FAR_PAST)):  # both were followed past the tower between them: they run into each other
        d, u = ends[j] - ends[i], float(out[i] @ out[j])
        if i // 2 == j // 2 or d @ out[i] >= 0 or abs(d @ [-out[i][1], out[i][0]]) >= 12:
            continue
        if u < -0.97 and np.linalg.norm(d) < PAST or u < -0.85 and not {i, j} & met:
            pairs.append((i, j))
            if u > -0.97:  # the line turns here: its tower stands where the two ways cross
                bend_at[i] = ends[i] + out[i] * float(np.linalg.solve(np.column_stack([out[i], -out[j]]), d)[0])
    group = _groups(len(ends), pairs)
    of = {i: g for g, some in enumerate(group) for i in some}
    span: dict[tuple[int, int], list[int]] = {}
    for k, (g, _) in enumerate(found):
        a, b = of[2 * k], of[2 * k + 1]
        if a != b:
            span.setdefault((min(a, b), max(a, b)), []).extend(g)
    mid = {g: np.mean([bend_at[i] for i in group[g] if i in bend_at] or ends[group[g]], axis=0) for ab in span for g in ab}

    def hangs(g: int) -> float:
        """Height of the wires at a tower, middle value."""
        ks = [k for ab, some in span.items() if g in ab for k in some]
        return float(np.median([np.polyval(wires[k]["P"], (mid[g] - wires[k]["c"]) @ wires[k]["v"]) for k in ks]))

    hang = {g: hangs(g) - ground(*mid[g]) for g in mid}
    short = _missed(mid, list(span))
    span.update({ab: [] for ab in short})
    number = {g: i for i, g in enumerate(sorted(mid))}
    kept: list[tuple[int, int]] = []
    for g in _groups(len(number), [(number[a], number[b]) for a, b in span]):
        mine = [ab for ab in span if number[ab[0]] in g]
        high = [hang[k] for k in mid if number[k] in g]
        if sum(float(np.linalg.norm(mid[a] - mid[b])) for a, b in mine) >= LINE_M and np.median(high) >= HANGS:
            kept += mine
    if not kept:
        return none
    use = sorted({g for ab in kept for g in ab})
    way, rows, turned = {}, [], set()
    for g in use:  # the arms stand across the middle of the ways out of it
        t = [math.atan2(*(mid[b if a == g else a] - mid[g])[::-1]) for a, b in kept if g in (a, b)]
        way[g] = 0.5 * math.atan2(sum(math.sin(2 * x) for x in t), sum(math.cos(2 * x) for x in t))
        if len(t) == 2 and abs(math.cos(t[0] - t[1])) < 0.94:
            way[g] = (t[0] + t[1]) / 2 + math.pi / 2
    at = {g: i for i, g in enumerate(use)}
    held: dict[int, list[tuple[float, float]]] = {g: [] for g in use}
    for a, b in kept:
        seen: list[tuple[float, float]] = []
        for k in sorted(span[a, b], key=lambda k: wires[k]["lo"] - wires[k]["hi"]):
            w, row, hold = wires[k], [at[a], at[b]], []
            u = (mid[b] - mid[a]) / np.linalg.norm(mid[b] - mid[a])
            off = float((w["c"] - mid[a]) @ [-u[1], u[0]])  # wires of a span are parallel: one seen only in part is too short to say its own direction
            for g in (a, b):
                d = np.array([-math.sin(way[g]), math.cos(way[g])])
                t = float((mid[g] - w["c"]) @ w["v"])
                side = off * math.copysign(1.0, float(d @ [-u[1], u[0]]))
                hold.append((side, float(np.polyval(w["P"], t)), t))
                row += [round(side, 1), round(hold[-1][1], 1)]
            if any(abs(hold[0][0] - s) < 0.8 and abs(hold[0][1] - y) < 0.8 for s, y in seen):
                continue  # the same wire, found twice
            seen.append(hold[0][:2])
            for g, h in zip((a, b), hold):
                held[g].append(h[:2])
            rows.append([*row, round(float(w["P"][0]) * (hold[0][2] - hold[1][2]) ** 2 / 4, 2), 1])
    bend = float(np.median([w["P"][0] for w in wires]))
    for a, b in (ab for ab in kept if not span[ab]):  # filled in: the wires of the one with fewer go on to the nearest of the other
        d, near = mid[b] - mid[a], []
        turn = 1.0 if math.cos(way[a] - way[b]) > 0 else -1.0
        one, two = (sorted(set((round(x, 1), round(y, 1)) for x, y in held[g])) for g in (a, b))
        for sa, ya in one:
            sb, yb = min(two, key=lambda q: (q[0] * turn - sa) ** 2 + 0.2 * (q[1] - ya) ** 2)
            if not any(abs(sa - u) < 0.8 and abs(ya - v) < 0.8 for u, v in near):
                near.append((sa, ya))
                rows.append([at[a], at[b], sa, ya, sb, yb, round(bend * float(d @ d) / 4, 2), 0])
    towers, place = [], {}
    for g in use:
        d = np.array([-math.sin(way[g]), math.cos(way[g])])
        for lo, hi in _apart(held[g]):
            mine = [(s, y) for s, y in held[g] if lo <= s <= hi]
            middle = 0.0 if len(mine) == len(held[g]) else (lo + hi) / 2
            x, z = mid[g] + d * middle
            foot, top, half = ground(x, z), max(y for _, y in mine), max(abs(s - middle) for s, _ in mine)
            place.setdefault(at[g], []).append((lo, hi, middle, len(towers)))
            towers.append([round(float(x), 1), round(float(z), 1), round(foot, 1), round(top, 1), round(math.degrees(way[g]) % 180, 1), round(half, 1), int(top - foot >= TALL or (top - foot >= LATTICE_H and half >= LATTICE_ARM))])
            if math.degrees(way[g]) % 360 >= 180:  # the way is kept from 0 to 180 degrees, so left and right change places
                turned.add(len(towers) - 1)

    def on(i: int, side: float) -> tuple[int, float]:
        """The tower at place i that carries a wire on this side, and how far from its middle."""
        lo, hi, middle, k = min(place[i], key=lambda q: max(q[0] - side, side - q[1]))
        return k, round((side - middle) * (-1 if k in turned else 1), 1)

    done = []
    for i, j, sa, ya, sb, yb, sag, seen in rows:
        (a, u), (b, v) = on(i, sa), on(j, sb)
        done.append([a, b, u, ya, v, yb, sag, seen])
    return {"v": 1, "towers": towers, "wires": done}


# @sec: the file
def ground_box(meta: dict) -> tuple[tuple[float, float], tuple[float, float]]:
    """The part of a level that has ground, less one cell of it at each side: (least x, least z), (most x, most z)."""
    c = float(meta["cell_m"])
    return (c, -(int(meta["ny"]) - 2) * c), ((int(meta["nx"]) - 2) * c, -c)


def add_power(track_dir: Path, lidar_dir: Path, *, log: Callable[[str], None] = print) -> dict:
    """Write power.json of a finished level and name it in roads.json; a level without a line gets no file."""
    tiles = lidar_dir / "tiles"
    P, floor = read_tiles(track_dir, tiles)
    low = cKDTree(P[floor][:, :2])
    y = P[floor][:, 2]

    def ground(x: float, z: float) -> float:
        return float(np.median(y[low.query((x, z), 9)[1]]))

    got = within(fit(find_lines(find_wires(in_air(P, floor)), ground), ground), *ground_box(json.loads((track_dir / "meta.json").read_text(encoding="utf-8"))))
    got = off_streets(got, _read_roads_bin(track_dir / "roads.bin")[0])
    rj = track_dir / "roads.json"
    roads = json.loads(rj.read_text(encoding="utf-8"))
    had = roads.pop("power", None)
    if got["towers"]:
        (track_dir / "power.json").write_text(json.dumps(got, separators=(",", ":")) + "\n", encoding="utf-8")
        roads["power"] = "power.json"
    if got["towers"] or had:
        rj.write_text(json.dumps(roads, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
    subprocess.run(["node", str(REPO_ROOT / "tools" / "tracks" / "check_build.mjs"), str(track_dir)], check=True)  # the build rules: no loose wire, no floating part
    log(f"power lines: {len(got['towers'])} towers, {len(got['wires'])} wires")
    return got


def main() -> int:
    """Command line."""
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("level", type=Path)
    ap.add_argument("--lidar", type=Path)
    a = ap.parse_args()
    raw = Path(os.environ.get("DEATHFOG_DATA", REPO_ROOT / "data")) / "raw" / "tracks"
    add_power(a.level, a.lidar or raw / f"{a.level.resolve().name}_lidar")
    return 0


if __name__ == "__main__":
    sys.exit(main())
