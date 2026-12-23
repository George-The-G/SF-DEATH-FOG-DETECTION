"""Spike: each building becomes a small program that is fitted to the laser points.

A program is a tree of straight cuts in the building's own rotated frame. A leaf is one roof piece: open, flat, gable or
hip, or a slope to one side. loss = height error against the points (cut off at 2 m) + price * bytes. The tree is grown
greedily, then pruned bottom up, so one growth gives every price; every inner node keeps its own best single piece, which is its
coarser level of detail.
"""
import json
import sys
import time
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numba as nb
import numpy as np
import shapely
from scipy import ndimage as nd

from common import footprints

S = 0.5          # m, fitting grid
CUT = 2.0        # m, an error counts no more than this
MIN = 3          # cells, narrowest piece (1.5 m)
MAXD = 7
SPLIT_B, LEAF_B = 1.5, 3.0  # bytes: cut, and piece
OPEN, FLAT, GABLE_U, GABLE_V, HIP, SHED_U, SHED_V = range(7)


@nb.njit(cache=True)
def shape(t, u, v, w, d):
    """0..1 height of roof type t at u, v (0..1) in a piece of w x d metres."""
    if t == GABLE_U: return 1 - abs(2 * v - 1)      # ridge runs along u
    if t == GABLE_V: return 1 - abs(2 * u - 1)
    if t == HIP:
        m = min(w, d) / 2
        return min(min(u, 1 - u) * w, min(v, 1 - v) * d) / m
    if t == SHED_U: return u
    if t == SHED_V: return v
    return 0.0


@nb.njit(cache=True)
def fit_one(H, W, a0, a1, b0, b1, t):
    """Robust fit of height = a + b * shape. -> (cost in m2 of error, a, b)."""
    w, d = (a1 - a0) * S, (b1 - b0) * S
    st = 1 + int((a1 - a0) * (b1 - b0) > 1200)  # big pieces: every second cell is enough
    a = b = 0.0
    if t != OPEN:
        for it in range(5):
            sw = ss = sh = sss = ssh = 0.0
            for i in range(a0, a1, st):
                for j in range(b0, b1, st):
                    k = W[i, j]
                    if k <= 0: continue
                    s = shape(t, (i - a0 + .5) / (a1 - a0), (j - b0 + .5) / (b1 - b0), w, d); h = H[i, j]
                    if it: k /= max(.1, abs(h - a - b * s)) * (1 if abs(h - a - b * s) < CUT else 4)
                    sw += k; ss += k * s; sh += k * h; sss += k * s * s; ssh += k * s * h
            if sw <= 0: break
            q = sw * sss - ss * ss
            if t == FLAT or q < 1e-6: a, b = sh / sw, 0.0
            else: b = (sw * ssh - ss * sh) / q; a = (sh - b * ss) / sw
        a = round(a * 10) / 10; b = round(b * 5) / 5
        if t in (GABLE_U, GABLE_V, HIP) and (b < .4 or b > 9): return 1e9, a, b
        if t in (SHED_U, SHED_V) and (abs(b) < .4 or abs(b) > 6): return 1e9, a, b
        if a < 1.5: return 1e9, a, b
    c = 0.0
    for i in range(a0, a1, st):
        for j in range(b0, b1, st):
            s = shape(t, (i - a0 + .5) / (a1 - a0), (j - b0 + .5) / (b1 - b0), w, d)
            c += W[i, j] * min(CUT, abs(H[i, j] - a - b * s))
    return c * S * S * st * st, a, b


@nb.njit(cache=True)
def best(H, W, a0, a1, b0, b1):
    r = (1e9, 0, 0.0, 0.0)
    for t in range(7):
        c, a, b = fit_one(H, W, a0, a1, b0, b1, t)
        c += 0.02 * t  # ties go to the simpler roof
        if c < r[0]: r = (c, t, a, b)
    return r


@nb.njit(cache=True)
def quick(H, W, a0, a1, b0, b1, nz):
    """Cheap stand-in for best() while looking for a cut: spread around a plane, plus nothing for roofs with a ridge."""
    r = 1e9
    for t in (OPEN, FLAT, GABLE_U, GABLE_V):
        c, _, _ = fit_one(H, W, a0, a1, b0, b1, t)
        if c < r: r = c
    return r


@nb.njit(cache=True)
def cut(H, W, a0, a1, b0, b1):
    """Best single cut: (cost, axis, where)."""
    r = (1e9, 0, 0)
    for ax in range(2):
        lo, hi = (a0, a1) if ax == 0 else (b0, b1)
        st = max(1, (hi - lo) // 40)
        for p in range(lo + MIN, hi - MIN + 1, st):
            if ax == 0: c = quick(H, W, a0, p, b0, b1, 0) + quick(H, W, p, a1, b0, b1, 0)
            else: c = quick(H, W, a0, a1, b0, p, 0) + quick(H, W, a0, a1, p, b1, 0)
            if c < r[0]: r = (c, ax, p)
    return r


def grow(H, W, a0, a1, b0, b1, d=0):
    c, t, a, b = best(H, W, a0, a1, b0, b1)
    n = {"r": (a0, a1, b0, b1), "c": c, "t": int(t), "a": a, "b": b}
    if d < MAXD and c > 1.5 and (a1 - a0 >= 2 * MIN or b1 - b0 >= 2 * MIN):
        q, ax, p = cut(H, W, a0, a1, b0, b1)
        if q < 1e9:
            n["x"], n["p"] = int(ax), int(p)
            n["k"] = [grow(H, W, a0, p, b0, b1, d + 1), grow(H, W, p, a1, b0, b1, d + 1)] if ax == 0 else [grow(H, W, a0, a1, b0, p, d + 1), grow(H, W, a0, a1, p, b1, d + 1)]
    return n


def prune(n, price):
    """-> (total loss, tree). Keep a cut only where it pays for its bytes."""
    one = n["c"] + price * (LEAF_B if n["t"] else 0.5)
    if "k" in n:
        ks = [prune(k, price) for k in n["k"]]
        two = sum(k[0] for k in ks) + price * SPLIT_B
        if two < one:
            return two, {**n, "k": [k[1] for k in ks]}
    return one, {k: v for k, v in n.items() if k != "k"}


def frame(ring):
    """Angle that the walls agree on, middle, and half sizes."""
    e = np.diff(ring, axis=0); l = np.hypot(*e.T); th = np.arctan2(e[:, 1], e[:, 0])
    A = np.linspace(0, np.pi / 2, 180, endpoint=False)
    w = [(l * np.abs(np.cos(2 * (th - a))) ** 8).sum() for a in A]
    a = float(A[int(np.argmax(w))]); a = round(a / (np.pi / 256)) * np.pi / 256
    c, s = np.cos(a), np.sin(a)
    uv = ring @ np.array([[c, -s], [s, c]])
    lo, hi = uv.min(0), uv.max(0)
    return a, lo, hi


def one(b):
    G = one.g
    C, box = G["cell"], G["box"]
    a, lo, hi = frame(b["ring"])
    n = np.maximum(np.ceil((hi - lo) / S).astype(int), 1)
    if n.min() < 2 or n.max() > 700: return None
    U, V = np.meshgrid(lo[0] + (np.arange(n[0]) + .5) * S, lo[1] + (np.arange(n[1]) + .5) * S, indexing="ij")
    c, s = np.cos(a), np.sin(a)
    X, Y = U * c - V * s, U * s + V * c
    at = [(X - box[0]) / C - .5, (Y - box[1]) / C - .5]
    sm = lambda k, o=0: nd.map_coordinates(G[k], at, order=o, mode="nearest")
    inside = shapely.contains_xy(shapely.make_valid(shapely.Polygon(b["ring"])), X, Y)
    if inside.sum() < 40: return None
    gnd, z, leaf = sm("gnd", 1), sm("solid"), sm("leaf", 1)
    base = float(gnd[inside].min())
    H = np.where(inside, z - base, 0).astype("f4")
    W = np.where(inside, np.where(leaf > .35, .1, 1), .5).astype("f4")
    core = nd.binary_erosion(inside, iterations=2)
    if core.sum() < 20: core = inside
    if np.median((z - gnd)[core]) < 2: return {"id": b["id"], "gone": True}
    tree = grow(H, W, 0, int(n[0]), 0, int(n[1]))
    return {"id": b["id"], "ang": a, "lo": lo.tolist(), "n": n.tolist(), "base": base, "area": float(inside.sum() * S * S), "tree": tree}


def init(d):
    z = np.load(Path(d) / "grids.npz")
    one.g = {k: z[k] for k in ("gnd", "solid", "leaf", "box")}; one.g["cell"] = float(z["cell"])


def main(d):
    t0 = time.time()
    box = np.load(d / "grids.npz")["box"]
    fp = [b for b in footprints(box) if (b["ring"].min(0) > box[:2]).all() and (b["ring"].max(0) < box[2:]).all()]
    with ProcessPoolExecutor(8, initializer=init, initargs=(str(d),)) as ex:
        out = [r for r in ex.map(one, fp, chunksize=4) if r]
    json.dump(out, open(d / "trees.json", "w"))
    print(d.name, len(fp), "footprints,", sum("gone" in r for r in out), "no longer there,", round(time.time() - t0), "s")


if __name__ == "__main__":
    main(Path(sys.argv[1]))
