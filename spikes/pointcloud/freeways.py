"""Spike: freeways and ramps where they run on the ground, as ribbons like those of decks.py. The laser gives height and tilt. On the ground nothing marks where the road ends
to the side, so its width comes from the lanes of the street map, cut halfway to the next road.

python spikes/pointcloud/freeways.py [workers]      -> freeways.json, same form as decks.json (decks.py first)
"""
import json
import sys
from concurrent.futures import ProcessPoolExecutor

import numpy as np
from scipy.spatial import cKDTree

from common import RAW
from decks import lines, normals, thin

LANE, SIDE, FLOOR = 3.6, {"motorway": 2.4, "motorway_link": 1.2}, 3.     # m: a lane, the shoulder on each side, how close in height two roads must be to share their edge
OUT = RAW.parent / "spikes" / "pointcloud"


def half(w): return max(1, w["lanes"] or (3 if w["kind"] == "motorway" else 1)) * LANE / 2 + SIDE[w["kind"]]


def surface(c, h, pts, tree):
    """Height and tilt of the road at the stations c, h metres to each side, or None."""
    d, nor = normals(c); z, tilt = np.full(len(c), np.nan), np.zeros(len(c))
    for i, near in enumerate(tree.query_ball_point(c, np.hypot(h, STEP_))):
        if len(near) < 12: continue
        rel = pts[near, :2] - c[i]; o, a = rel @ nor[i], rel @ d[i]; m = (np.abs(o) < h) & (np.abs(a) < STEP_); o, v = o[m], pts[near, 2][m]
        if len(o) < 12 or np.ptp(o) < 2: continue
        m = np.abs(v - np.median(v)) < .4 + .12 * np.abs(o)
        for _ in range(2):
            if m.sum() < 8: break
            A = np.polyfit(o[m], v[m], 1); m = np.abs(v - np.polyval(A, o)) < .25
        if m.sum() >= 8: z[i], tilt[i] = A[1], np.clip(A[0], -.12, .12)
    ok = np.isfinite(z)
    if ok.sum() < 2: return None
    x = np.arange(len(c)); z = np.interp(x, x[ok], z[ok]); tilt = np.interp(x, x[ok], tilt[ok])
    if len(c) > 4: z, tilt = (np.array([np.median(v[max(0, i - 1):i + 2]) for i in x]) for v in (z, tilt))
    return z, tilt


def square(q):
    """One square -> its ribbons on the ground, the edges not yet cut."""
    from city import points
    from download import SQ
    box = np.array([q[0], q[1], q[0] + 1, q[1] + 1.]) * SQ; xyz, att = points(box + [-20, -20, 20, 20]); pts = [xyz[att[:, 0] == k].astype("f8") for k in (2, 17)]; out = []
    if len(pts[0]) < 50: return []
    tree = [cKDTree(p[:, :2]) if len(p) else None for p in pts]
    for w in lines(True):
        p = w["p"]; k = np.where(((p > box[:2] - 5) & (p < box[2:] + 5)).all(1))[0]
        for run in np.split(k, np.where(np.diff(k) > 1)[0] + 1):     # a way may leave the square and come back
            if len(run) < 2: continue
            c = p[run]; h = half(w); got = surface(c, h, pts[0], tree[0]); air = surface(c, h, pts[1], tree[1]) if tree[1] else None     # air: the same road, should it turn out to be on a bridge the map does not know
            if got is None: continue
            out.append({**{k: w[k] for k in ("id", "kind", "lanes", "both")}, "ground": 1, "s": np.column_stack([c, got[0], np.full(len(c), -h), np.full(len(c), h), got[1] * 10, np.zeros(len(c))]), "air": air})
    return out


STEP_, EASE = 4., 30.


def join(W, D):
    """Near the end of a bridge the laser sees the slope under the road, not the road. So a road that goes on from a bridge eases into its height and tilt over EASE metres."""
    E, H = [], []     # ends of the bridges, and which way they point out
    for w in D:
        if not w["kind"].startswith("motorway"): continue
        s = np.array(w["s"])
        for k, m in ((0, 1), (-1, -2)): v = s[k, :2] - s[m, :2]; E.append(s[k]); H.append(v / max(np.hypot(*v), 1e-6))
    E, H = np.array(E), np.array(H); tree = cKDTree(E[:, :2]); n = 0
    for w in W:
        s = w["s"]; t = np.r_[0, np.cumsum(np.hypot(*np.diff(s[:, :2], axis=0).T))]
        for k, m, far in ((0, 1, t), (-1, -2, t[-1] - t)):
            v = s[m, :2] - s[k, :2]; v /= max(np.hypot(*v), 1e-6); c = [e for e in tree.query_ball_point(s[k, :2], 6.) if H[e] @ v > .9 and abs(E[e, 2] - s[k, 2]) < 4]
            up = [e for e in tree.query_ball_point(s[k, :2], 6.) if abs(H[e] @ v) > .8 and w["air"] is not None and abs(E[e, 2] - w["air"][0][k]) < 1.5 and E[e, 2] - s[k, 2] > 4]
            if up and not c: s[:, 2], s[:, 5], s[:, 6] = w["air"][0], w["air"][1] * 10, 3; w["ground"] = 0; n += 1; continue
            if not c: continue
            e = E[min(c, key=lambda e: np.hypot(*(E[e, :2] - s[k, :2])))]; f = np.clip(1 - far / min(EASE, max(t[-1], 1)), 0, 1); s[:, 2] += (e[2] - s[k, 2]) * f; s[:, 5] = np.clip(s[:, 5] + (e[5] - s[k, 5]) * f, -1.2, 1.2); n += 1
    return n


def cut(W, D):
    """Where two roads run side by side at one height, each ends halfway to the other. D: the bridges, which keep their measured edges."""
    line = [w["s"] for w in W] + [np.array(w["s"]) for w in D if w["kind"].startswith("motorway")]
    far = []     # the bridges keep only the stations that matter: put the others back
    for s in line: t = np.r_[0, np.cumsum(np.hypot(*np.diff(s[:, :2], axis=0).T))]; at = np.linspace(0, t[-1], max(2, int(t[-1] / 2) + 1)); far.append(np.column_stack([np.interp(at, t, s[:, k]) for k in range(3)]))
    who = np.repeat(np.arange(len(far)), [len(f) for f in far]); P = np.concatenate(far); tree = cKDTree(P[:, :2])
    for n, w in enumerate(W):
        s = w["s"]; d, nor = normals(s[:, :2])
        for i, near in enumerate(tree.query_ball_point(s[:, :2], 2 * s[:, 4].max())):
            near = np.array([k for k in near if who[k] != n and abs(P[k, 2] - s[i, 2]) < FLOOR], int)
            if not len(near): continue
            rel = P[near, :2] - s[i, :2]; o = rel[np.abs(rel @ d[i]) < 1.5] @ nor[i]
            if (o > .3).any(): s[i, 4] = min(s[i, 4], o[o > .3].min() / 2 + .05)
            if (o < -.3).any(): s[i, 3] = max(s[i, 3], o[o < -.3].max() / 2 - .05)
        w["s"] = np.round(s[thin(s)], 1).tolist(); w.pop("air")


if __name__ == "__main__":
    from download import SQ
    every = sorted({(int(a), int(b)) for w in lines(True) for a, b in np.floor(w["p"] / SQ)}); have = {tuple(map(int, f.stem.split("_"))) for f in (OUT / "city" / "city3").glob("*_*.json")}; every = [q for q in every if q in have]
    with ProcessPoolExecutor(int(sys.argv[1]) if len(sys.argv) > 1 else 6) as ex: W = [w for r in ex.map(square, every) for w in r]
    D = json.loads((OUT / "decks.json").read_text()); n = join(W, D); cut(W, D); (OUT / "freeways.json").write_text(json.dumps(W, separators=(",", ":")))
    km = sum(np.hypot(*np.diff(np.array(w["s"])[:, :2], axis=0).T).sum() for w in W) / 1000
    ends = np.array([w["s"][k][:3] for w in D if w["kind"].startswith("motorway") for k in (0, -1)]); mine = np.array([w["s"][k][:3] for w in W for k in (0, -1)]); d, i = cKDTree(mine[:, :2]).query(ends[:, :2]); m = d < 6; gap = np.abs(mine[i[m], 2] - ends[m, 2])
    print(len(every), "squares,", len(W), f"ribbons, {km:.1f} km, {sum(len(w['s']) for w in W)} stations; where they meet a bridge ({m.sum()} ends, {n} eased in): step in height median {np.median(gap):.2f} m, 90% {np.percentile(gap, 90):.2f} m")
