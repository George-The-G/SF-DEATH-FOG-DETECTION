"""Shapes of the buildings of a level: outlines moved onto the laser points, and domes, tanks and towers found before the rest of a building is cut into boxes.

The recipe of a building (spikes/pointcloud/fit.py) is made of straight cuts, so a dome comes out as a staircase of boxes, and solids (solids.py) can only add to
that, never take a box away. Here the round parts are found first; the recipe then describes what is left. By rule for every building of every level, nobody
picks them: a round part must follow the laser points closely, and it stays only where the building gets cheaper by it, error and bytes counted together.
"""
from __future__ import annotations

import numpy as np
import shapely
from scipy import ndimage as nd

REACH = 4.0  # m: how far an outline may be off
LEAST_R = 2.0  # m: smallest round part
CLOSE = 0.4  # m: a cell this near to the shape counts as following it
FOLLOW = 0.72  # share of the cells inside a round part that must; a small one has to do better, since a bush or a corner of a house can pass for one
LEAFY = 0.3  # share of split pulses from which it is a tree
MOST_ROUND = 6  # round parts in one building
LOWER, AROUND = 1.2, 0.8  # m: how far it must drop outside the rim, and on what share of the way round


# @sec: outlines
def snap(blds: list[dict], g: dict, reach_m: float = REACH) -> list[dict]:
    """Move each block of touching outlines to where it covers the most roof and the least ground, as spikes/pointcloud/city.py snap() does in San Francisco."""
    if not blds:
        return blds
    C, b0, n = g["cell"], g["box"][:2], len(g["gnd"])
    up = g["solid"] - g["gnd"] > 2.2
    w = np.where(g["seen"] & ~g["deck"] & (g["leaf"] < 0.25), np.where(up, 1, -1), 0).astype("i4")
    F = [shapely.make_valid(shapely.Polygon(b["ring"])) for b in blds]
    whole = shapely.union_all([f.buffer(0.05) for f in F])
    parts = list(getattr(whole, "geoms", [whole]))
    tree = shapely.STRtree(parts)
    own = [int(tree.nearest(f.representative_point())) for f in F]
    k = int(round(reach_m / C))
    move = {}
    for q in set(own):
        p = parts[q]
        x0, y0, x1, y1 = p.bounds
        i0, j0 = (max(0, int((v - b) / C) - 1) for v, b in zip((x0, y0), b0))
        i1, j1 = (min(n, int((v - b) / C) + 2) for v, b in zip((x1, y1), b0))
        if i0 >= i1 or j0 >= j1:
            continue
        X, Y = np.meshgrid(b0[0] + (np.arange(i0, i1) + 0.5) * C, b0[1] + (np.arange(j0, j1) + 0.5) * C, indexing="ij")
        i, j = np.nonzero(shapely.contains_xy(p, X, Y))
        i, j = i + i0, j + j0
        ok = (i >= k) & (i < n - k) & (j >= k) & (j < n - k)
        i, j = i[ok], j[ok]
        if len(i) * C * C < 25:
            continue
        now = int(w[i, j].sum())
        best = (0.0, 0, 0)
        for a in range(-k, k + 1):
            for c in range(-k, k + 1):
                best = max(best, ((int(w[i + a, j + c].sum()) - now) / len(i) - 0.004 * np.hypot(a, c), a, c))
        if best[0] > 0.02 and now > -0.5 * len(i):
            move[q] = np.array(best[1:], dtype=np.float64) * C
    return [{**b, "ring": b["ring"] + move[q]} if q in move else b for b, q in zip(blds, own)]


# @sec: round parts
def _profile(h: np.ndarray, D: np.ndarray, R: float, C: float) -> tuple[float, float, float, float, np.ndarray]:
    """Best drum, cone or dome of radius R on the heights h at distances D. -> (rim, top, share, dome, its heights)"""
    d, y = D / R, h
    best = (np.inf, 0.0, 0.0, 1.0, 0.0, y)
    for dome in (0, 1):
        for share in (0.0, 0.125, 0.25, 0.5, 1.0):
            if share == 1.0:
                if dome:
                    continue
                t = float(np.median(y))
                f = np.full_like(y, t)
                lo = hi = t
            else:
                s = np.clip((1 - d) / (1 - share), 0, 1)
                if dome:
                    s = np.sqrt(1 - (1 - s) ** 2)
                k = np.ones(len(y))
                for _ in range(4):  # a slit or a mast on the dome must not bend it
                    A = np.column_stack([np.ones(len(y)), s]) * k[:, None]
                    lo, rise = np.linalg.lstsq(A, y * k, rcond=None)[0]
                    k = np.sqrt(1 / np.maximum(0.2, np.abs(y - lo - rise * s)))
                hi = lo + rise
                if rise < 0.6 or lo < 0:
                    continue
                f = lo + rise * s
            e = float(np.minimum(np.abs(y - f), 1.5).mean())
            if e < best[0] - 0.01:
                best = (e, float(lo), float(hi), share, float(dome), f)
    return best[1:]


def _ring(h: np.ndarray, x: float, y: float, R: float, C: float) -> np.ndarray:
    """Heights on a circle, 48 directions; 0 outside the picture."""
    a = np.arange(48) * np.pi / 24
    i, j = ((x + R * np.cos(a)) / C).astype(int), ((y + R * np.sin(a)) / C).astype(int)
    ok = (i >= 0) & (j >= 0) & (i < h.shape[0]) & (j < h.shape[1])
    return np.where(ok, h[i.clip(0, h.shape[0] - 1), j.clip(0, h.shape[1] - 1)], 0.0)


def _centres(h: np.ndarray, C: float, r_max: float) -> list[tuple[float, float, float]]:
    """Where the edges of the picture point to: every steep step votes for the middles of the circles it could be the rim of. -> [(x, y, radius)]"""
    s = nd.gaussian_filter(h, 1.0)
    gx, gy = np.gradient(s, C)
    m = np.hypot(gx, gy)
    i, j = np.nonzero(m > 1.0)
    if len(i) < 12:
        return []
    ux, uy = gx[i, j] / m[i, j], gy[i, j] / m[i, j]
    out = []
    for R in np.arange(LEAST_R, r_max + 0.01, 0.5):
        a, b = np.round(i + ux * R / C).astype(int), np.round(j + uy * R / C).astype(int)
        ok = (a >= 0) & (b >= 0) & (a < h.shape[0]) & (b < h.shape[1])
        v = np.zeros(h.shape)
        np.add.at(v, (a[ok], b[ok]), 1.0)
        v = nd.gaussian_filter(v, 1.0) / (2 * np.pi * R / C)
        for _ in range(2):
            k = int(np.argmax(v))
            p, q = divmod(k, h.shape[1])
            out.append((float(v[p, q]), (p + 0.5) * C, (q + 0.5) * C, float(R)))
            v[max(0, p - 4):p + 5, max(0, q - 4):q + 5] = 0
    out.sort(reverse=True)
    return [o[1:] for o in out[:24]]


def _judge(h: np.ndarray, X: np.ndarray, Y: np.ndarray, x: float, y: float, R: float, C: float) -> tuple[float, tuple] | None:
    """How much of the building a circle here explains, or None when it is no round part."""
    D = np.hypot(X - x, Y - y)
    m = D < R
    if m.sum() < 24:
        return None
    lo, hi, share, dome, f = _profile(h[m], D[m], R, C)
    follow = float((np.abs(h[m] - f) < CLOSE).mean())
    if hi < 2.2 or follow < (FOLLOW if R >= 5 else FOLLOW + 0.08):
        return None
    # It ends here: outside the rim it drops, except where the rest of the building joins it. A flat roof has room for any number of circles, and none is a round part.
    rim, off = _ring(h, x, y, R - 0.5, C), _ring(h, x, y, R + 1.0, C)
    drop = float((rim - off > LOWER).mean())
    if drop < AROUND:
        return None
    # A house roof touches a circle on two or four sides and sticks out past it elsewhere. Only something as steep as a dome may have a building joined to it.
    if hi - lo < 0.45 * R and float((_ring(h, x, y, R * 1.25, C) > lo - 0.6).mean()) > 0.12:
        return None
    return (follow - 0.5) * R * R, (lo, hi, share, dome)


def rounds(h: np.ndarray, at: np.ndarray, near: np.ndarray, C: float, leaf: np.ndarray | None = None) -> list[dict]:
    """The domes, drums and round towers in the heights h over a building's foot. near: cells that may hold a middle. -> [{x, y, r, row of solids.py}], the largest first."""
    X, Y = np.meshgrid((np.arange(h.shape[0]) + 0.5) * C, (np.arange(h.shape[1]) + 0.5) * C, indexing="ij")
    left, out = h.astype(np.float64).copy(), []
    r_max = min(40.0, min(h.shape) * C / 2)
    for _ in range(MOST_ROUND):
        best = None
        for x, y, R in _centres(left, C, r_max):
            if not near[min(int(x / C), h.shape[0] - 1), min(int(y / C), h.shape[1] - 1)]:
                continue
            got = _judge(left, X, Y, x, y, R, C)
            step = 0.5
            while step >= 0.25:  # walk to the best circle nearby
                again = False
                for dx, dy, dr in ((1, 0, 0), (-1, 0, 0), (0, 1, 0), (0, -1, 0), (0, 0, 1), (0, 0, -1)):
                    x2, y2, R2 = x + dx * step, y + dy * step, R + dr * step
                    if R2 < LEAST_R or R2 > r_max:
                        continue
                    new = _judge(left, X, Y, x2, y2, R2, C)
                    if new and (got is None or new[0] > got[0] + 1e-6):
                        got, x, y, R, again = new, x2, y2, R2, True
                if not again:
                    step /= 2
            if got and (best is None or got[0] > best[0]):
                best = (got[0], x, y, R, got[1])
        if best is None:
            break
        _, x, y, R, (lo, hi, share, dome) = best
        x, y, R = (round(v * 2) / 2 for v in (x, y, R))
        inside = np.hypot(X - x, Y - y) < R - 0.5
        if leaf is not None and leaf[inside].mean() > LEAFY:
            left[inside] = 0
            continue
        out.append({"x": x + at[0], "y": y + at[1], "r": R, "k": [round(x * 2), round(y * 2), round(R * 2), round(R * 2), 0, round(lo * 2), round(hi * 2), round(share * 16), 0, int(dome), 0]})
        left[np.hypot(X - x, Y - y) < R + 0.75] = 0
    return out
