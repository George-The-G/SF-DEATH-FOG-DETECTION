"""Spike: each building becomes a small program that is fitted to the laser points.

A program is a tree of straight cuts in the building's own rotated frame. A leaf is one roof piece: open, flat, gable or
hip, or a slope to one side. loss = height error against the points (counted little beyond 2 m) + price * bytes. The tree is grown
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
CUT = 2.0        # m, up to here an error counts fully
MIXED = 0.03     # weight of mixed heights while looking for a cut
FAR = 0.05       # what each metre counts beyond that
MIN = 3          # cells, narrowest piece (1.5 m)
MAXD = 8
SPLIT_B, LEAF_B = 1.5, 3.0  # bytes: cut, and piece
OPEN, FLAT, GABLE_U, GABLE_V, HIP, SHED_U, SHED_V, ROUND = range(8)  # ROUND: a tower with an oval plan standing on a flat part


@nb.njit(cache=True)
def shape(t, u, v, w, d):
    """0..1 height of roof type t at u, v (0..1) in a piece of w x d metres."""
    if t == GABLE_U: return 1 - abs(2 * v - 1)      # ridge runs along u
    if t == GABLE_V: return 1 - abs(2 * u - 1)
    if t == HIP:
        m = min(w, d) / 2
        return min(min(u, 1 - u) * w, min(v, 1 - v) * d) / m
    if t == ROUND: return 1.0 if (2 * u - 1) ** 2 + (2 * v - 1) ** 2 <= 1 else 0.0
    if t == SHED_U: return u
    if t == SHED_V: return v
    return 0.0


@nb.njit(cache=True)
def loss(e):
    """Counts fully up to CUT, then only a little per metre: a chimney does not bend a roof, a missing tower still hurts."""
    return min(CUT, e) + FAR * min(e, 60.0)


@nb.njit(cache=True)
def level(H, W, a0, a1, b0, b1, st):
    """The most common height in a piece (m), read in 1 m steps."""
    n = np.zeros(420)
    for i in range(a0, a1, st):
        for j in range(b0, b1, st):
            h = H[i, j]
            if W[i, j] > 0 and h > 1.5: n[min(419, int(h))] += W[i, j]
    k = int(np.argmax(n[:-1] + n[1:]))
    return k + 1.0


@nb.njit(cache=True)
def fit_from(H, W, a0, a1, b0, b1, t, a, b, first, st):
    """Robust fit of height = a + b * shape. first: start from everything (0) or from cells near height a (1). -> (cost, a, b)."""
    w, d = (a1 - a0) * S, (b1 - b0) * S
    for it in range(first, 5):
        sw = ss = sh = sss = ssh = 0.0
        for i in range(a0, a1, st):
            for j in range(b0, b1, st):
                k = W[i, j]
                if k <= 0: continue
                s = shape(t, (i - a0 + .5) / (a1 - a0), (j - b0 + .5) / (b1 - b0), w, d); h = H[i, j]
                if it:
                    e = abs(h - a - b * s); reach = 5.0 if it == 1 and first else CUT
                    k *= (1 / max(.1, e) if e < reach else FAR / e)
                sw += k; ss += k * s; sh += k * h; sss += k * s * s; ssh += k * s * h
        if sw <= 0: break
        q = sw * sss - ss * ss
        if t == FLAT or q < 1e-6: a, b = sh / sw, 0.0
        else: b = (sw * ssh - ss * sh) / q; a = (sh - b * ss) / sw
    a = round(a * 10) / 10; b = round(b * 5) / 5
    if t in (GABLE_U, GABLE_V) and (b < .4 or b > 9): return 1e9, a, b
    if t == HIP and (b < .4 or (b > 9 and min(w, d) < 12)): return 1e9, a, b  # wide ones may be spires
    if t == ROUND:
        if b < 5 or min(w, d) < 8 or max(w, d) > 3 * min(w, d): return 1e9, a, b
        if a < 1.5: a = 0.0
        return total(H, W, a0, a1, b0, b1, t, a, b, st), a, b
    if t in (SHED_U, SHED_V) and (abs(b) < .4 or abs(b) > 6): return 1e9, a, b
    if a < 1.5: return 1e9, a, b
    return total(H, W, a0, a1, b0, b1, t, a, b, st), a, b


@nb.njit(cache=True)
def total(H, W, a0, a1, b0, b1, t, a, b, st):
    w, d = (a1 - a0) * S, (b1 - b0) * S; c = 0.0
    for i in range(a0, a1, st):
        for j in range(b0, b1, st):
            c += W[i, j] * loss(abs(H[i, j] - a - b * shape(t, (i - a0 + .5) / (a1 - a0), (j - b0 + .5) / (b1 - b0), w, d)))
    return c * S * S * st * st


@nb.njit(cache=True)
def round_from(H, W, a0, a1, b0, b1, st):
    """Oval tower: the middle height inside the oval, and the middle height outside it."""
    x, y = [0.0], [0.0]; x.clear(); y.clear()
    for i in range(a0, a1, st):
        for j in range(b0, b1, st):
            if W[i, j] <= .2: continue
            (x if shape(ROUND, (i - a0 + .5) / (a1 - a0), (j - b0 + .5) / (b1 - b0), 1.0, 1.0) > 0 else y).append(H[i, j])
    if len(x) < 20 or len(y) < 5: return 1e9, 0.0, 0.0
    lo, hi = float(np.median(np.array(y))), float(np.median(np.array(x)))
    a = round(lo * 10) / 10 if lo >= 1.5 else 0.0; b = round((hi - a) * 5) / 5
    if b < 5 or (a1 - a0) > 3 * (b1 - b0) or (b1 - b0) > 3 * (a1 - a0): return 1e9, a, b
    return total(H, W, a0, a1, b0, b1, ROUND, a, b, st), a, b


@nb.njit(cache=True)
def fit_one(H, W, a0, a1, b0, b1, t):
    """Best of two starts: the average, and the most common height (stepped towers). -> (cost, a, b)."""
    n = (a1 - a0) * (b1 - b0); st = 1 if n < 1200 else 2 if n < 20000 else 3  # big pieces: a sample of the cells is enough
    if t == OPEN: return total(H, W, a0, a1, b0, b1, OPEN, 0.0, 0.0, st), 0.0, 0.0
    if t == ROUND:
        if (a1 - a0) * S < 8 or (b1 - b0) * S < 8: return 1e9, 0.0, 0.0
        return round_from(H, W, a0, a1, b0, b1, st)
    p = fit_from(H, W, a0, a1, b0, b1, t, 0.0, 0.0, 0, st)
    q = fit_from(H, W, a0, a1, b0, b1, t, level(H, W, a0, a1, b0, b1, st), 0.0, 1, st)
    return p if p[0] <= q[0] else q


@nb.njit(cache=True)
def best(H, W, a0, a1, b0, b1):
    r = (1e9, 0, 0.0, 0.0)
    for t in range(8):
        c, a, b = fit_one(H, W, a0, a1, b0, b1, t)
        c += 0.02 * t  # ties go to the simpler roof
        if c < r[0]: r = (c, t, a, b)
    return r


@nb.njit(cache=True)
def quick(H, W, a0, a1, b0, b1, nz):
    """Cheap stand-in for best() while looking for a cut: spread around a plane, plus nothing for roofs with a ridge."""
    n = s1 = s2 = 0.0; st = 1 if (a1 - a0) * (b1 - b0) < 1200 else 2
    for i in range(a0, a1, st):
        for j in range(b0, b1, st): k = W[i, j]; h = H[i, j]; n += k; s1 += k * h; s2 += k * h * h
    mixed = MIXED * np.sqrt(max(0.0, s2 / n - (s1 / n) ** 2)) * n * S * S * st * st if n > 0 else 0.0  # rewards a cut that parts tower from podium, even if neither fits yet
    r = 1e9
    for t in (OPEN, FLAT, GABLE_U, GABLE_V):
        c, _, _ = fit_one(H, W, a0, a1, b0, b1, t)
        if c < r: r = c
    return r + mixed


@nb.njit(cache=True)
def cut(H, W, a0, a1, b0, b1):
    """Best single cut: (cost, axis, where). Coarse steps first, then every cell around the best."""
    r = (1e9, 0, 0)
    for ax in range(2):
        lo, hi = (a0, a1) if ax == 0 else (b0, b1)
        st = max(1, (hi - lo) // 40); m = (1e9, 0, 0)
        for again in range(2):
            step, f, l = st, lo + MIN, hi - MIN
            if again:
                if st == 1 or m[0] >= 1e9: break
                step, f, l = 1, max(lo + MIN, m[2] - st + 1), min(hi - MIN, m[2] + st - 1)
            for p in range(f, l + 1, step):
                if ax == 0: c = quick(H, W, a0, p, b0, b1, 0) + quick(H, W, p, a1, b0, b1, 0)
                else: c = quick(H, W, a0, a1, b0, p, 0) + quick(H, W, a0, a1, p, b1, 0)
                if c < m[0]: m = (c, ax, p)
        if m[0] < r[0]: r = m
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


STEPS = (-1, 1, -2, 2, -4, 4)


def moved(n, H, W, r, price):
    """The same recipe on the rectangle r, its pieces fitted anew -> (loss, tree), or None if a piece gets too narrow."""
    a0, a1, b0, b1 = r
    if "k" not in n:
        if a1 - a0 < MIN or b1 - b0 < MIN: return None
        c, t, a, b = best(H, W, *r); return c + price * (LEAF_B if t else .5), {"r": tuple(r), "c": c, "t": int(t), "a": a, "b": b}
    if tuple(n["r"]) == tuple(r): own = {k: n[k] for k in ("c", "t", "a", "b")}
    else: c, t, a, b = best(H, W, *r); own = {"c": c, "t": int(t), "a": a, "b": b}
    p = n["p"]; q = ((a0, p, b0, b1), (p, a1, b0, b1)) if n["x"] == 0 else ((a0, a1, b0, p), (a0, a1, p, b1))
    if not (a0 if n["x"] == 0 else b0) + MIN <= p <= (a1 if n["x"] == 0 else b1) - MIN: return None
    ks = [k if k["r"] == s and "f" in k else None for k, s in zip(n["k"], q)]; out = []
    for k, s, same in zip(n["k"], q, ks):
        m = (k["f"], k) if same else moved(k, H, W, s, price)
        if m is None: return None
        out.append(m)
    f = sum(m[0] for m in out) + price * SPLIT_B; return f, {**own, "x": n["x"], "p": p, "r": tuple(r), "k": [{**m[1], "f": m[0]} for m in out], "f": f}


def polish(tree, H, W, price=1, rounds=4):
    """Growing is greedy: a cut never moves again once its halves have been cut further. Here every cut of the finished recipe moves again, with all pieces
    below it fitted anew, as long as that lowers the loss. All numbers are whole steps, so the neighbors are tried directly instead of following a gradient."""
    f, t = moved(tree, H, W, tree["r"], price)

    def visit(n):
        if "k" not in n: return n
        top = n
        for s in STEPS:
            m = moved({**n, "p": n["p"] + s}, H, W, n["r"], price)
            if m and m[0] < top["f"] - .05: top = m[1]
        ks = [visit(k) for k in top["k"]]; f = sum(k["f"] for k in ks) + price * SPLIT_B; return {**top, "k": ks, "f": f}
    t = {**t, "f": f}
    for _ in range(rounds):
        new = visit(t); done = new["f"] > t["f"] - .1; t = new
        if done: break
    return t


def bare(n):
    """Without the running totals of polish()."""
    return {k: [bare(q) for q in v] if k == "k" else v for k, v in n.items() if k != "f"}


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


def one(b, fine=True):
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
    inside = shapely.contains_xy(shapely.make_valid(shapely.Polygon(b["ring"])), X, Y) if "own" not in b else nd.map_coordinates(G["found"], at, order=0, mode="nearest") == b["own"]
    if inside.sum() < 40: return None
    gnd, z, leaf = sm("gnd", 1), sm("solid"), sm("leaf", 1)
    under = inside & (sm("deck") > 0) if "deck" in G else np.zeros_like(inside)
    if under.sum() > 8:  # the laser hit a bridge up there, not this roof: carry the roof on from where it can be seen, and stay 2 m below the road
        see = inside & ~under; top = z - 2.; z = z[tuple(nd.distance_transform_edt(~see, return_distances=False, return_indices=True))] if see.sum() > 40 else gnd + 4.
        z = np.where(under, np.maximum(np.minimum(z, top), gnd), sm("solid"))
    base = float(gnd[inside].min())
    H = np.where(inside, z - base, 0).astype("f4")
    W = np.where(inside, np.where((leaf > .35) | under, .1, 1), .5).astype("f4")
    if b.get("round") is not None: W[shapely.contains_xy(b["round"], X, Y)] = 0  # already built as domes and drums (tools/tracks/shapes.py): these cells say nothing about the rest
    core = nd.binary_erosion(inside, iterations=2)
    if core.sum() < 20: core = inside
    if np.median((z - gnd)[core]) < 2: return {"id": b["id"], "gone": True}
    tree = grow(H, W, 0, int(n[0]), 0, int(n[1]))
    if fine: tree = bare(polish(prune(tree, 1)[1], H, W))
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
