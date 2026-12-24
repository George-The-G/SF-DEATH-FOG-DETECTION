"""Spike: freeways and ramps as ribbons, bridges and ground in one piece. network.py says at which level each one runs; the laser points at that level give height and tilt,
and smooth() bridges what an upper deck hides. A bridge has the edges the laser saw (decks.py); on the ground nothing marks where the road ends to the side, so there its
width comes from the lanes of the street map, cut halfway to the next road. Part of `python spikes/pointcloud/decks.py all`.
"""
from concurrent.futures import ProcessPoolExecutor

import numpy as np
from scipy import ndimage as nd
from scipy.spatial import cKDTree

from decks import normals, thin
from network import links, smooth, ways

LANE, SIDE, FLOOR = 3.6, {"motorway": 2.4, "motorway_link": 1.2}, 3.     # m: a lane, the shoulder on each side, how close in height two roads must be to share their edge
NEXT, EASE = 4., 40.     # m along the road that count for a station; over which the width of a road on the ground goes over into that of a bridge


def half(w): return max(1, w["lanes"] or (3 if w["kind"] == "motorway" else 1)) * LANE / 2 + SIDE[w["kind"]]


def square(job):
    """One square and the levels -> for its stations: way, station, height, tilt, points on a deck there, points on the ground there, whether there are any points at all."""
    from city import points
    from download import SQ
    q, Z = job; lo = np.array(q) * SQ; W = ways(); out = []; xyz, att = points(np.r_[lo - 20, lo + SQ + 20.]); m = (att[:, 0] == 2) | (att[:, 0] == 17); pts, deck = xyz[m].astype("f8"), att[m, 0] == 17
    if len(pts) < 50: return out
    tree = cKDTree(pts[:, :2])
    for n, w in enumerate(W):
        own = np.where(((w["p"] >= lo) & (w["p"] < lo + SQ)).all(1))[0]
        if not len(own): continue
        d, nor = normals(w["p"]); h = half(w); z = Z[w["id"]]
        for i in own:
            k = np.array(tree.query_ball_point(w["p"][i], np.hypot(h, NEXT)), int); any_ = float(len(k) > 0); rel = pts[k, :2] - w["p"][i]; o, a = rel @ nor[i], rel @ d[i]; m = (np.abs(o) < h) & (np.abs(a) < NEXT) & (np.abs(pts[k, 2] - z[i]) < .8 + .1 * np.abs(o)); k, o = k[m], o[m]; v = pts[k, 2]; got = np.nan, np.nan
            if len(o) >= 12 and np.ptp(o) > 2:
                m = np.abs(v - np.median(v)) < .4 + .12 * np.abs(o)
                for _ in range(2):
                    if m.sum() < 8: break
                    A = np.polyfit(o[m], v[m], 1); m = np.abs(v - np.polyval(A, o)) < .25
                if m.sum() >= 8: got = A[1], np.clip(A[0], -.12, .12)
            out.append((n, i, *got, int(deck[k].sum()), int((~deck[k]).sum()), any_))
    return out


def edges(w, seen):
    """Left and right edge of a bridge: what the laser saw, and over a gap what lies on both sides of it."""
    ok = np.isfinite(seen).all(1); h = half(w); x = np.arange(len(seen))
    if ok.sum() < 2: return np.full(len(x), -h), np.full(len(x), h)
    return [np.array([np.median(v[max(0, i - 2):i + 3]) for i in x]) for v in (np.interp(x, x[ok], seen[ok, k]) for k in (0, 1))]


def cut(W, D):
    """Where two roads run side by side at one height, each ends halfway to the other. D: the bridges, which keep their measured edges."""
    line = [w["s"] for w in W] + [w["s"] for w in D]; who = np.repeat(np.arange(len(line)), [len(s) for s in line]); P = np.concatenate([s[:, :3] for s in line]); tree = cKDTree(P[:, :2])
    for n, w in enumerate(W):
        s = w["s"]; d, nor = normals(s[:, :2])
        for i, near in enumerate(tree.query_ball_point(s[:, :2], 2 * s[:, 4].max())):
            near = np.array([k for k in near if who[k] != n and abs(P[k, 2] - s[i, 2]) < FLOOR], int)
            if not len(near): continue
            rel = P[near, :2] - s[i, :2]; o = rel[np.abs(rel @ d[i]) < 3.] @ nor[i]
            if (o > .3).any(): s[i, 4] = min(s[i, 4], o[o > .3].min() / 2 + .05)
            if (o < -.3).any(): s[i, 3] = max(s[i, 3], o[o < -.3].max() / 2 - .05)


def meet(W, D):
    """A road that goes on from a bridge starts as wide as the bridge ends."""
    E = np.array([(*w["s"][k, :3], *(w["s"][k, :2] - w["s"][m, :2]), w["s"][k, 3], w["s"][k, 4], k) for w in D for k, m in ((0, 1), (-1, -2))]); tree = cKDTree(E[:, :2])
    for w in W:
        s = w["s"]; t = np.r_[0, np.cumsum(np.hypot(*np.diff(s[:, :2], axis=0).T))]; old = s[:, 3:5].copy()
        for k, m, far in ((0, 1, t), (-1, -2, t[-1] - t)):
            v = s[m, :2] - s[k, :2]; v /= max(np.hypot(*v), 1e-6); c = [e for e in tree.query_ball_point(s[k, :2], 1.) if abs(E[e, 2] - s[k, 2]) < 1 and E[e, 3:5] @ v > .9 * np.hypot(*E[e, 3:5])]
            if not c: continue
            e = E[c[0]]; l, r = e[5:7]
            if e[7] == k: l, r = -r, -l     # the two were drawn towards each other: left is right
            f = np.clip(1 - far / min(EASE, max(t[-1], 1)), 0, 1)[:, None]; s[:, 3:5] += (np.array([l, r]) - old[k]) * f


def inland(w, near):
    """The stretches of a ribbon that lie in the laser data: a gap of more than 100 m without a single point is outside it."""
    tree, some = near[w["id"]]; ok = some[tree.query(w["s"][:, :2])[1]]; lab, n = nd.label(~ok); out = ~ok & (np.bincount(lab)[lab] > 20); k = np.where(~out)[0]
    return [r for r in np.split(k, np.where(np.diff(k) > 1)[0] + 1) if len(r) > 1]


def build(Z, seen, squares, workers=6, tell=print):
    """Z: network.levels(), seen: {(way, station): left and right edge of the deck} -> ribbons on bridges, ribbons on the ground; stations every 5 m, column 6 of the ground left 0."""
    W = ways(); M = [np.full((len(w["p"]), 5), np.nan) for w in W]
    with ProcessPoolExecutor(workers) as ex:
        for r in ex.map(square, [(q, Z) for q in squares], chunksize=2):
            for n, i, *v in r: M[n][i] = v
    z = smooth(W, [m[:, 0] for m in M], guess=[Z[w["id"]] for w in W]); tilt = smooth(W, [m[:, 1] * 10 for m in M], odd=True); D, G = [], []; hid = sum(int((~np.isfinite(m[:, 0]) & (m[:, 4] > 0)).sum()) for m in M); split = 0
    for n, w in enumerate(W):
        p, m = w["p"], M[n]; h = half(w); head = {k: w[k] for k in ("id", "kind", "lanes", "both")}
        if not w["ground"]:
            l, r = edges(w, np.array([seen.get((n, i), (np.nan, np.nan)) for i in range(len(p))])); D.append({**head, "s": np.column_stack([p, z[n], l, r, np.clip(tilt[n], -1.2, 1.2)])}); continue
        s = np.column_stack([p, z[n], np.full(len(p), -h), np.full(len(p), h), np.clip(tilt[n], -1.2, 1.2), np.zeros(len(p))])
        air = nd.median_filter((np.nan_to_num(m[:, 2]) > np.nan_to_num(m[:, 3])).astype(int), 5, mode="nearest")     # a bridge the map does not know
        for run in np.split(np.arange(len(p)), np.where(np.diff(air))[0] + 1):
            on = int(air[run[0]]); run = np.arange(max(0, run[0] - 1), run[-1] + 1)
            if len(run) > 1: (D if on else G).append({**head, "s": s[run, :7 - on].copy(), **({} if on else {"ground": 1})}); split += on
    near = {w["id"]: (cKDTree(w["p"]), np.nan_to_num(m[:, 4]) > 0) for w, m in zip(W, M)}; D, G = ([{**w, "s": w["s"][run]} for w in part for run in inland(w, near)] for part in (D, G)); cut(G, D); meet(G, D); tell(f"freeways: {sum(map(len, M))} stations, {hid} of them hidden from the laser and bridged; {split} stretches on bridges the map does not know"); return D, G


def done(G): return [{**w, "s": np.round(w["s"][thin(w["s"])], 1).tolist()} for w in G]
