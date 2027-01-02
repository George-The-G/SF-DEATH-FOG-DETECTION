"""Wooden poles and the wires between them beside a level's own road, found in the laser survey.

A wire is a thin line of points high above the ground. Those points are joined into spans, each a straight line on the map that hangs in a shallow
curve; spans side by side are one line of wires, and where two lines end at one place, or a post stands under an end, there is a pole. What hangs
higher than a wooden pole reaches belongs to steel towers and is left out. Poles whose wires the survey lost come from street photos and the open map (photo_poles.py). No wire hangs from nothing: each end is fastened to a pole or its crossarm. Runs on a finished level folder:

    python tools/tracks/overhead.py site/v3/game/tracks/<id> [--out FOLDER]

Writes overhead.json and names it in roads.json ("overhead"); read by plantPoles in site/v3/city/poles.js, drawn by site/v3/game/render/wires.js.
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Callable

import numpy as np
from scipy import ndimage as nd
from scipy.spatial import cKDTree

ROOT = Path(__file__).resolve().parents[2]
sys.path[:0] = [str(ROOT)]
from tools.tracks.frames import strands  # noqa: E402
from tools.tracks.near import fill_gaps, level_streets  # noqa: E402
from tools.tracks.pavement import resample, road_points  # noqa: E402

REACH_M = 60.0        # points looked at to each side
SPACING_M = 0.3
SAME_M = 3.0           # a wire this near to a high-voltage line is a piece of it
LOW_M, HIGH_M = 4.0, 60.0  # wires are looked for this high above the ground
THIN_M, LONG_M = 0.12, 0.5  # spread of a wire point's neighbours across and along
SPAN_M = 18.0         # shortest piece of wire that counts
MISS_M = 0.3          # a point this far off the curve is not on it
FULL = 0.45           # share of a piece's 2 m steps that must hold points
BRIDGE_SAG = 0.0008   # curve of a wire that was not seen, as the seen ones have it
SAG = (-0.0004, 0.004)  # curve of a hanging wire (height per metre squared); branches bend more or the other way
BESIDE_M = 2.6        # wires this close side by side hang on the same poles
MEET_M = 14.0         # ends of two lines this close meet at one pole
SEEK_M = 45.0         # a post under the end of a line is looked for this far on
POLE_M = (6.0, 20.0)  # height of a wooden pole
SHAFT_M = 0.25        # a wire closer than this to the middle of a pole is fastened to the pole itself, others to a crossarm
ARM_M, ARM_GAP_M, ARMS = 0.7, 0.8, 3  # least half length of a crossarm, least height between two, most on a pole
SAME_M = 4.5          # two poles closer than this are one
BRIDGE_M = 130.0      # two loose ends that point at each other are joined up to here: the laser loses thin wires in places
POST_M = 25.0         # poles of one line stand at least this far apart
ALONE_M = 60.0        # a line shorter than this with no post seen is left out
CLEAR_M = 0.6         # a pole stands at least this far outside the asphalt


# @sec: points on wires
class Ground:
    """Bare earth under the points, on 1 m."""

    def __init__(self, pts: np.ndarray):
        self.o = np.floor(pts[:, :2].min(0))
        n = (np.ceil(pts[:, :2].max(0) - self.o) + 1).astype(int)
        g = pts[pts[:, 4] == 2]
        c = (g[:, 1] - self.o[1]).astype(int) * n[0] + (g[:, 0] - self.o[0]).astype(int)
        self.h = fill_gaps(np.bincount(c, g[:, 2], minlength=n[0] * n[1]).reshape(n[1], n[0]), np.bincount(c, minlength=n[0] * n[1]).reshape(n[1], n[0]).astype(float))

    def __call__(self, xz: np.ndarray) -> np.ndarray:
        xz = np.atleast_2d(xz)
        return nd.map_coordinates(self.h, [xz[:, 1] - self.o[1] - 0.5, xz[:, 0] - self.o[0] - 0.5], order=1, mode="nearest")


def wire_points(high: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """Points whose neighbours lie on a line that is not upright -> (points, directions)."""
    if len(high) < 12:
        return np.zeros((0, 3)), np.zeros((0, 3))
    tree, P, D = cKDTree(high), [], []
    for a in range(0, len(high), 500_000):
        p = high[a:a + 500_000]
        d, i = tree.query(p, 12, distance_upper_bound=4.0, workers=-1)
        m = np.isfinite(d)
        n = m.sum(1)
        p, i, m, n = p[n >= 5], i[n >= 5], m[n >= 5], n[n >= 5]
        q = high[np.where(m, i, 0)]
        q = (q - ((q * m[..., None]).sum(1) / n[:, None])[:, None]) * m[..., None]
        w, v = np.linalg.eigh(np.einsum("nki,nkj->nij", q, q) / n[:, None, None])
        ok = (np.sqrt(np.maximum(w[:, 1], 0)) < THIN_M) & (np.sqrt(w[:, 2]) > LONG_M) & (np.abs(v[:, 2, 2]) < 0.5)
        P.append(p[ok])
        D.append(v[ok][:, :, 2])
    return np.concatenate(P), np.concatenate(D)


# @sec: spans
def find_spans(P: np.ndarray, D: np.ndarray) -> list[dict]:
    """Pieces of wire: {o, d: a point and the way on the map; a, b: from where to where along it; c: height as a polynomial of that; n}."""
    if not len(P):
        return []
    tree, used, out = cKDTree(P[:, :2]), np.zeros(len(P), bool), []
    for k in np.argsort(-tree.query_ball_point(P[:, :2], 6.0, return_length=True), kind="stable"):
        if used[k]:
            continue
        used[k] = True
        flat = np.hypot(*D[k, :2])
        o, d, near = P[k, :2], D[k, :2] / flat, np.array(tree.query_ball_point(P[k, :2], 150.0))
        near = near[~used[near] | (near == k)]
        v, sel = P[near, :2] - o, None
        s, side = v @ d, v[:, 1] * d[0] - v[:, 0] * d[1]
        m = (np.abs(s) < 7) & (np.abs(side) < 0.35) & (np.abs(P[near, 2] - P[k, 2] - s * D[k, 2] / flat) < MISS_M)
        for _ in range(60):  # a short piece, then on along its curve as long as points follow
            if m.sum() < 6 or (sel is not None and m.sum() <= sel.sum()):
                break
            sel, q = m, P[near[m]]
            o = q[:, :2].mean(0)
            w = np.linalg.svd(q[:, :2] - o, full_matrices=False)[2][0]
            d = w * (np.sign(w @ d) or 1)
            v = P[near, :2] - o
            s, side = v @ d, v[:, 1] * d[0] - v[:, 0] * d[1]
            a, b = s[m].min(), s[m].max()
            c = np.polyfit(s[m], q[:, 2], 2 if b - a > 25 else 1)
            m = (s > a - 9) & (s < b + 9) & (np.abs(side) < 0.4) & (np.abs(P[near, 2] - np.polyval(c, s)) < MISS_M)
        if sel is None:
            continue
        used[near[sel]] = True
        full = len(np.unique((s[sel] // 2).astype(int))) / ((b - a) / 2 + 1)
        c = c if len(c) == 3 else np.r_[0.0, c]
        if b - a >= SPAN_M and full >= FULL and SAG[0] <= c[0] <= SAG[1] and abs(c[1]) < 0.6:
            out.append({"o": o, "d": d, "a": a, "b": b, "c": c, "n": int(sel.sum())})
    return out


def cross(a: np.ndarray, b: np.ndarray) -> float:
    """Of two vectors on the map."""
    return float(a[0] * b[1] - a[1] * b[0])


def bundle(spans: list[dict]) -> list[dict]:
    """Spans side by side as one line of wires: {o, d, a, b, wires: [(distance to the side, a, b, height polynomial, points)]}."""
    out = []
    for s in sorted(spans, key=lambda s: -s["n"]):
        for l in out:
            mid = s["o"] + s["d"] * (s["a"] + s["b"]) / 2 - l["o"]
            t, turn = mid @ l["d"], abs(cross(l["d"], s["d"]))
            half = (s["b"] - s["a"]) / 2
            lap = min(t + half, l["b"]) - max(t - half, l["a"])
            if turn < 0.1 and abs(cross(l["d"], mid)) < BESIDE_M and lap > min(half * 2, l["b"] - l["a"]) * 0.4 and abs(np.polyval(l["wires"][0][3], t) - np.polyval(s["c"], (s["a"] + s["b"]) / 2)) < 6:
                break
        else:
            l = {"o": s["o"], "d": s["d"], "a": s["a"], "b": s["b"], "wires": []}
            out.append(l)
        way = np.sign(s["d"] @ l["d"])
        shift = (s["o"] - l["o"]) @ l["d"]
        # height along the line's own measure: s = (t - shift) * way
        c = np.poly1d(s["c"])(np.poly1d([way, -shift * way])).coeffs
        ends = sorted((shift + way * s["a"], shift + way * s["b"]))
        l["wires"].append((cross(l["d"], s["o"] - l["o"]), *ends, np.r_[np.zeros(3 - len(c)), c], s["n"]))
        l["a"], l["b"] = min(l["a"], ends[0]), max(l["b"], ends[1])
    return out


# @sec: poles
def find_post(xz: np.ndarray, high: np.ndarray, tree: cKDTree, ground: Ground, reach: float, top: float) -> tuple[np.ndarray, float] | None:
    """The upright row of points nearest to a place: many heights within a hand's width, and little around them. -> (place, share of its height seen)."""
    near = high[tree.query_ball_point(xz, reach + 1.6)]
    foot = float(ground(xz)[0])
    near = near[(near[:, 2] > foot + 2) & (near[:, 2] < top + 0.5)]
    if len(near) < 5:
        return None
    t, steps, best = cKDTree(near[:, :2]), max((top - foot - 2) / 0.7, 1), None
    for p in near[np.hypot(*(near[:, :2] - xz).T) < reach]:
        i = t.query_ball_point(p[:2], 0.4)
        q = near[i]
        seen = len(np.unique(((q[:, 2] - foot) / 0.7).astype(int))) / steps
        below = near[t.query_ball_point(p[:2], 1.5)]
        crowd = ((below[:, 2] < top - 1.5).sum() + 1) / ((q[:, 2] < top - 1.5).sum() + 1)
        score = seen - 0.12 * (crowd - 1) - 0.02 * np.hypot(*(p[:2] - xz))
        if seen >= 0.4 and score > 0.2 and (best is None or score > best[0]):
            best = (score, q[:, :2].mean(0), seen)
    return None if best is None else (best[1], best[2])


def join(lines: list[dict], high: np.ndarray, ground: Ground) -> tuple[list[dict], list[list]]:
    """Poles at the ends of the lines -> (poles {xz, seen}, spans [pole, pole, line])."""
    tree = cKDTree(high[:, :2])
    ends = []  # line, which end, place, way outward, height
    for n, l in enumerate(lines):
        for e, t in enumerate((l["a"], l["b"])):
            y = max(np.polyval(w[3], t) for w in l["wires"] if w[1] - 8 <= t <= w[2] + 8)
            ends.append((n, e, l["o"] + l["d"] * t, l["d"] * (1 if e else -1), y))
    pole_of, poles = {}, []

    def stand(xz: np.ndarray, seen: float) -> int:
        for k, p in enumerate(poles):
            if np.hypot(*(p["xz"] - xz)) < SAME_M:
                if seen > p["seen"]:
                    p["xz"], p["seen"] = np.asarray(xz, float), round(float(seen), 2)
                return k
        poles.append({"xz": np.asarray(xz, float), "seen": round(float(seen), 2)})
        return len(poles) - 1

    # two ends that point at each other, or cross close by, share a pole; the closest pairs first
    pairs = []
    for i, u in enumerate(ends):
        for j in range(i + 1, len(ends)):
            v = ends[j]
            gap = v[2] - u[2]
            dist = np.hypot(*gap)
            if u[0] == v[0] or dist > SEEK_M or abs(u[4] - v[4]) > 4:
                continue
            turn = cross(u[3], v[3])
            if abs(turn) > 0.17:
                a, b = cross(gap, v[3]) / turn, cross(gap, u[3]) / turn
                if -4 < a < MEET_M and -4 < b < MEET_M:
                    pairs.append((max(abs(a), abs(b)), i, j, u[2] + u[3] * a, 3.0))
            elif u[3] @ v[3] < 0 and abs(cross(gap, u[3])) < 1.5 and gap @ u[3] > -4:
                pairs.append((dist, i, j, u[2] + gap / 2, max(dist / 2, 2.5)))
    for dist, i, j, xz, reach in sorted(pairs, key=lambda p: p[0]):
        if i in pole_of and j in pole_of:
            continue
        top = max(ends[i][4], ends[j][4])
        if i in pole_of or j in pole_of:  # a third line at a pole that stands already
            k = pole_of.get(i, pole_of.get(j))
            if np.hypot(*(poles[k]["xz"] - xz)) < 4:
                pole_of[i] = pole_of[j] = k
            continue
        post = find_post(xz, high, tree, ground, reach, top)
        if post is None and dist > MEET_M * 1.5:
            continue
        pole_of[i] = pole_of[j] = stand(*(post or (xz, 0)))
    # the others: a post further on under the line, or else a pole where the wire is lost
    for i, (_, _, xz, way, y) in enumerate(ends):
        if i in pole_of:
            continue
        found = None
        for d in np.arange(-2, SEEK_M, 2.0):
            found = find_post(xz + way * d, high, tree, ground, 1.6, y + 0.5)
            if found and abs(cross(way, found[0] - xz)) < 1.6:
                break
            found = None
        pole_of[i] = stand(*(found or (xz + way * 0.5, 0)))
    links = [[pole_of[2 * n], pole_of[2 * n + 1], l] for n, l in enumerate(lines)]
    return poles, [k for k in links if k[0] != k[1]]


class Aside:
    """Moves a place on the game's asphalt, which is wider than some real roads, out to its edge."""

    def __init__(self, streets: list[dict]):
        self.roads = []
        for s in streets:
            if "node" not in s and not s["tunnel"] and not s["bridge"]:
                q = resample(np.asarray(s["pts"], float)[:, :2], 0.5)[1]
                self.roads.append((cKDTree(q), q, s["hw"] + CLEAR_M))
            elif "node" in s:  # the asphalt of a junction reaches past its streets' edges
                q = np.array([s["node"][:2]], float)
                self.roads.append((cKDTree(q), q, s["r"] + CLEAR_M))

    def __call__(self, xz: np.ndarray) -> np.ndarray:
        for _ in range(3):  # out of one street may be into the next
            for tree, q, room in self.roads:
                d, k = tree.query(xz)
                if d < room:
                    xz = q[k] + ((xz - q[k]) / d if d > 0.3 else np.array([1.0, 0.0])) * room
        return xz

    def paved(self, xz: np.ndarray) -> bool:
        """Is there asphalt? Where streets lie close together it may not find a way out."""
        return any(tree.query(xz)[0] < room - CLEAR_M for tree, _, room in self.roads)


def hang(poles: list[dict], links: list[list], ground: Ground, high: np.ndarray, aside: Aside) -> dict:
    """What the game draws: poles [x, z, top, steel, angle, arms, seen] and wires [x, y, z, x, y, z, sag]."""
    wires, good, hung = [], [], {}
    for p in poles:
        p["xz"] = aside(p["xz"])
        p["foot"] = float(ground(p["xz"])[0])
        p["ways"] = []
    for u, v, l in links:
        a, b = poles[u], poles[v]
        L = np.hypot(*(b["xz"] - a["xz"]))
        d = (b["xz"] - a["xz"]) / L
        flip = np.sign(d @ l["d"])
        s0, s1 = ((p["xz"] - l["o"]) @ l["d"] for p in (a, b))
        mid = np.mean([w[0] for w in l["wires"]])
        rows = []
        for off, _, _, c, _ in l["wires"]:
            c = np.r_[max(c[0], 0), c[1:]]
            row = (off - mid, float(np.polyval(c, s0)), float(np.polyval(c, s1)), float(c[0] * L * L / 4))
            if not any(abs(r[0] - row[0]) < 0.3 and abs(r[1] - row[1]) < 0.3 for r in rows + (hung.get((u, v)) or [])):  # one wire found in two pieces
                rows.append(row)
        if not rows:
            continue
        if not all(POLE_M[0] - 1 < max(r[1 + e] for r in rows) - p["foot"] < POLE_M[1] for e, p in enumerate((a, b))):
            continue
        good.append((u, v))
        hung[u, v] = hung.get((u, v), []) + rows
        n = np.array([-d[1], d[0]]) * flip
        for off, y0, y1, sag in rows:
            wires.append((u, v, n * off, y0, y1, sag))
        for e, p in enumerate((a, b)):
            p["ways"].append(d if e == 0 else -d)
            p["high"] = max(p.get("high", 0), max(r[1 + e] for r in rows))
    # over the gaps: loose ends that point at each other, nearest first
    tree = cKDTree(high[:, :2])
    for p in poles:
        p["loose"] = len(p["ways"]) == 1
    pairs = []
    for i, a in enumerate(poles):
        for j in range(i + 1, len(poles)):
            b = poles[j]
            way = b["xz"] - a["xz"]
            L = np.hypot(*way)
            if a["loose"] and b["loose"] and SAME_M < L < BRIDGE_M and -(a["ways"][0] @ way) / L > 0.75 and (b["ways"][0] @ way) / L > 0.75:
                pairs.append((L, i, j))
    for L, i, j in sorted(pairs):
        a, b = poles[i], poles[j]
        if not (a["loose"] and b["loose"]):
            continue
        sag = BRIDGE_SAG * L * L / 4
        t = np.linspace(0, 1, 20)[:, None]
        if (a["high"] + (b["high"] - a["high"]) * t[:, 0] - 4 * sag * t[:, 0] * (1 - t[:, 0]) - ground(a["xz"] + (b["xz"] - a["xz"]) * t)).min() < LOW_M:
            continue
        a["loose"] = b["loose"] = False
        # posts that stand under the gap
        row, way = [i], (b["xz"] - a["xz"]) / L
        for d in np.arange(POST_M, L - POST_M, 2.0):
            at = a["xz"] + way * d
            post = find_post(at, high, tree, ground, 3.0, a["high"] + (b["high"] - a["high"]) * d / L + 1.0)
            if post and post[1] >= 0.55 and np.hypot(*(post[0] - poles[row[-1]]["xz"])) > POST_M and np.hypot(*(post[0] - b["xz"])) > POST_M:
                t = (post[0] - a["xz"]) @ way / L
                foot = float(ground(post[0])[0])
                top = max(foot + 7.5, a["high"] + (b["high"] - a["high"]) * t)
                if top - foot < POLE_M[1]:
                    poles.append({"xz": aside(post[0]), "seen": round(float(post[1]), 2), "foot": foot, "high": top, "ways": [way, -way], "loose": False})
                    row.append(len(poles) - 1)
        for u, v in zip(row, [*row[1:], j]):
            p, q = poles[u], poles[v]
            good.append((u, v))
            wires.append((u, v, np.zeros(2), p["high"], q["high"], BRIDGE_SAG * float(((q["xz"] - p["xz"]) ** 2).sum()) / 4))
    # what hangs together counts together
    group = list(range(len(poles)))
    for u, v in good * 8:
        group[u] = group[v] = min(group[u], group[v])
    long, seen = np.zeros(len(poles)), np.zeros(len(poles))
    for u, v in good:
        long[group[u]] += np.hypot(*(poles[u]["xz"] - poles[v]["xz"]))
    for g, p in zip(group, poles):
        seen[g] = max(seen[g], p["seen"])
    keep = {i for g in good for i in g if long[group[i]] >= ALONE_M or (seen[group[i]] and long[group[i]] >= ALONE_M / 2)}
    wires = [w for w in wires if w[0] in keep and w[1] in keep]
    arms = {k: crossarms(poles[k], [(w[2], w[3 + (w[1] == k)]) for w in wires if k in w[:2]]) for k in sorted(keep)}
    out = [[round(p["xz"][0], 2), round(p["xz"][1], 2), round(p["high"] + 0.3, 2), 0, round(arms[k]["turn"], 3), [[round(h, 2), round(w, 2)] for h, w in arms[k]["arms"]], p["seen"]] for k, p in ((k, poles[k]) for k in arms)]
    ends = [[*fasten(poles[u], arms[u], off, y0), *fasten(poles[v], arms[v], off, y1), sag] for u, v, off, y0, y1, sag in wires]
    return {"poles": out, "wires": [[round(float(v), 2) for v in w] for w in ends]}


# @sec: the build rule: a wire begins and ends on a part of a pole that is drawn
def crossarms(pole: dict, ends: list[tuple[np.ndarray, float]]) -> dict:
    """The crossarms a pole needs for the wires that come to it. ends: (how far to the side of the pole, height). -> {turn, way: unit vector along them, arms: [height, half its length], highest first}."""
    wide = sorted(((float(y), off) for off, y in ends if np.hypot(*off) > SHAFT_M), key=lambda e: -e[0])
    if not wide:
        return {"turn": 0.0, "way": np.array([1.0, 0.0]), "arms": []}
    way = wide[0][1] / np.hypot(*wide[0][1])
    arms: list[list[float]] = []
    for y, off in wide:
        if not arms or (arms[-1][0] - y > ARM_GAP_M and len(arms) < ARMS):
            arms.append([y, ARM_M])
        arms[-1][1] = max(arms[-1][1], float(np.hypot(*off)) + 0.1)
    return {"turn": float(np.arctan2(-way[0], -way[1])), "way": way, "arms": arms}


def fasten(pole: dict, rig: dict, off: np.ndarray, y: float) -> tuple[float, float, float]:
    """Where a wire that comes to a pole ends: on the nearest crossarm, or on the pole itself. -> x, height, z."""
    side = float(np.hypot(*off))
    if side <= SHAFT_M or not rig["arms"]:
        return pole["xz"][0], min(y, pole["high"]), pole["xz"][1]
    arm = min(rig["arms"], key=lambda a: abs(a[0] - y))
    at = pole["xz"] + rig["way"] * (side if off @ rig["way"] >= 0 else -side)
    return at[0], arm[0] + 0.06, at[1]


def find_overhead(pts: np.ndarray, streets: list[dict], log: Callable[[str], None] = print) -> dict:
    """Rows of x, z, height, brightness, class -> {poles, wires}."""
    ground = Ground(pts)
    p = pts[pts[:, 4] != 2]
    above = p[:, 2] - ground(p[:, :2])
    high = p[(above > 1.5) & (above < HIGH_M)][:, :3]
    P, D = wire_points(p[(above > LOW_M) & (above < HIGH_M)][:, :3])
    spans = find_spans(P, D)
    lines = bundle(spans)
    ok = [l for l in lines if min(max(np.polyval(w[3], t) for w in l["wires"]) - float(ground(l["o"] + l["d"] * t)[0]) for t in (l["a"], l["b"])) < POLE_M[1]]
    poles, links = join(ok, high, ground)
    net = hang(poles, links, ground, high, Aside(streets))
    log(f"overhead: {len(P):,} points on wires, {len(spans)} pieces, {len(lines)} lines of wires ({len(lines) - len(ok)} too high for wooden poles); "
        f"{len(net['poles'])} poles ({sum(p[6] > 0 for p in net['poles'])} seen as posts), {len(net['wires'])} wires, {sum(np.hypot(w[3] - w[0], w[5] - w[2]) for w in net['wires']):.0f} m")
    return net


def without(net: dict, lines: np.ndarray) -> dict:
    """Leave out what is part of a high-voltage line (towers.py): wires whose middle hangs within SAME_M of one, and the poles that then hold none."""
    if not len(lines) or not net["wires"]:
        return net
    mid = [[(x + u) / 2, (z + w) / 2, (y + v) / 2 - sag] for x, y, z, u, v, w, sag in net["wires"]]
    wires = [r for r, d in zip(net["wires"], cKDTree(lines).query(mid)[0]) if d > SAME_M]
    had, has = (cKDTree([p for r in rows for p in ((r[0], r[2]), (r[3], r[5]))] or [(1e9, 1e9)]) for rows in (net["wires"], wires))
    return {**net, "wires": wires, "poles": [p for p in net["poles"] if has.query(p[:2])[0] < 1.5 or had.query(p[:2])[0] >= 1.5]}


def add_overhead(level: Path, lidar_dir: Path, *, out: Path | None = None, log: Callable[[str], None] = print) -> dict:
    """Find the poles and wires beside a finished level's runs and write them into it, or into out."""
    meta = json.loads((level / "meta.json").read_text(encoding="utf-8"))
    runs = [np.asarray(r["poly"], float)[:, [0, 2]] for r in json.loads((level / "routes.json").read_text(encoding="utf-8"))["routes"]]
    pts = road_points(runs, int(str(meta["crs"]).split(":")[-1]), float(meta["x0"]), float(meta["y0"]), lidar_dir, reach=REACH_M, spacing=SPACING_M, cache="wide_all.npz", every=True, log=log)
    if pts is None or not len(pts):
        raise RuntimeError("No survey points near this road")
    net = find_overhead(pts, level_streets(level), log)
    if (level / "power.json").exists():
        net = without(net, strands(json.loads((level / "power.json").read_text(encoding="utf-8"))))
    from tools.tracks.photo_poles import add_known  # it uses this file

    net = add_known(net, level, meta, pts, Aside(level_streets(level)), lidar_dir.parent, log)
    to = out or level
    head = json.loads((to / "roads.json").read_text(encoding="utf-8"))
    if net["poles"]:
        (to / "overhead.json").write_text(json.dumps(net, separators=(",", ":")), encoding="utf-8")
        head["overhead"] = "overhead.json"
    else:
        head.pop("overhead", None)
    (to / "roads.json").write_text(json.dumps(head, separators=(",", ":")), encoding="utf-8")
    return net


def main(argv: list[str] | None = None) -> int:
    """Command line."""
    from microclimate.paths import data_dir

    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("level", type=Path, help="folder of a built level")
    ap.add_argument("--out", type=Path, help="write there instead of changing the level")
    a = ap.parse_args(argv)
    tid = json.loads((a.level / "meta.json").read_text(encoding="utf-8"))["id"]
    add_overhead(a.level, Path(data_dir()) / "raw" / "tracks" / f"{tid}_lidar", out=a.out)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
