"""Spike: overhead wires and poles from the laser points, and which "trees" are really those.

  python spikes/pointcloud/wires.py all | <i>,<j> ... [--workers N]   -> data/spikes/pointcloud/wires/<i>_<j>.json

A wire is a thin, nearly level strand of points outside the houses; strands in one line are joined across gaps and kept as a few
corners [x, y, z]. A pole is a narrow stack of points from the ground up with clear air around it: [x, y, ground, height].
fake: numbers of the trees (rows of the run in --trees, default city2) that have too little left once wires and poles are taken away.
"""
import argparse
import json
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
import shapely
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from scipy.spatial import cKDTree

from common import RAW, footprints

DATA = RAW.parent / "spikes" / "pointcloud"
PAD = 15


def strands(X, h, house):
    """Points from which one direction keeps meeting points for up to 12 m both ways while the other directions stay empty -> their numbers and that direction."""
    m = np.where((h > 4.5) & (h < 28) & ~house)[0]; Q = X[m]
    if len(Q) < 10: return m[:0], np.zeros((0, 3))
    thin = cKDTree(Q).query_ball_point(Q, 3, return_length=True) < 130; m, Q = m[thin], Q[thin]  # crowns are dense clumps and go first
    if len(Q) < 10: return m[:0], np.zeros((0, 3))
    _, one = np.unique(np.floor(Q / .25).astype(int), axis=0, return_index=True); t = cKDTree(Q[one]); T = Q[one]; few = np.arange(len(Q)); S, V = [], []; B = 90
    for part in np.array_split(few, max(1, len(few) // 4000)):
        nb = t.query_ball_point(Q[part], 12); n = np.fromiter(map(len, nb), int, len(nb)); i = np.repeat(np.arange(len(part)), n); d = T[np.concatenate(nb).astype(int)] - Q[part][i]
        flat = np.hypot(d[:, 0], d[:, 1]); ok = (flat > 1.5) & (np.abs(d[:, 2]) < .3 * flat); i, d, flat = i[ok], d[ok], flat[ok]
        az = np.arctan2(d[:, 1], d[:, 0]); step = np.floor(flat).astype(int) + 12 * (az < 0); az = np.where(az < 0, az + np.pi, az); sl = d[:, 2] / flat * np.where(step >= 12, -1, 1); rise = np.clip(((sl + .3) / .1).astype(int), 0, 5)
        best = np.zeros(len(part)); way = np.zeros((len(part), 3)); usual = np.zeros(len(part))
        for shift in (0, .5):  # two sets of direction bins, so that no wire falls between two of them
            c = np.floor(az / np.pi * B + shift).astype(int) % B; key = np.unique(((i * B + c) * 6 + rise) * 24 + step) // 24; u, k = np.unique(key, return_counts=True); o = u // 6 // B
            full = np.zeros((len(part), B)); np.maximum.at(full, (o, u // 6 % B), k); usual = np.maximum(usual, np.percentile(full, 80, axis=1)); top = full.argmax(1); val = full[np.arange(len(part)), top]; g = val > best
            an = (top + .5 - shift) / B * np.pi; best[g] = val[g]; way[g] = np.column_stack([np.cos(an), np.sin(an), 0 * an])[g]
        ok = (best >= 8) & (best > 2.2 * usual + 1); S.append(m[part[ok]]); V.append(way[ok])
    return np.concatenate(S), np.concatenate(V)


def joined(P, V):
    """Strand points -> list of point sets, one per wire."""
    if len(P) < 2: return []
    ab = cKDTree(P).query_pairs(6, output_type="ndarray"); d = P[ab[:, 1]] - P[ab[:, 0]]; L = np.linalg.norm(d, axis=1) + 1e-6; va, vb = V[ab[:, 0]], V[ab[:, 1]]
    off = lambda v: np.abs(d[:, 0] * v[:, 1] - d[:, 1] * v[:, 0]); flat = np.hypot(d[:, 0], d[:, 1])
    ok = (np.abs((va * vb).sum(1)) > .99) & (np.maximum(off(va), off(vb)) < .15 + .035 * L) & (np.abs(d[:, 2]) < .12 + .3 * flat); ab = ab[ok]
    n, lab = connected_components(coo_matrix((np.ones(len(ab)), (ab[:, 0], ab[:, 1])), (len(P), len(P))), directed=False)
    sets = [P[lab == i] for i in np.where(np.bincount(lab) >= 5)[0]]
    ends = lambda q: (lambda c, v: (q[np.argmin((q - c) @ v)], q[np.argmax((q - c) @ v)], v))(q.mean(0), np.linalg.svd(q - q.mean(0), full_matrices=False)[2][0])
    sets = [(s, *ends(s)) for s in sets]; sets = [s for s in sets if np.linalg.norm(s[2] - s[1]) > 3]
    if len(sets) < 2: return [s[0] for s in sets if np.linalg.norm(s[2] - s[1]) > 9]
    # join strands that lie in one line, shortest gap first; every end is used once
    E = np.array([(s[1], s[2]) for s in sets]).reshape(-1, 3); W = np.repeat([s[3][:2] / np.linalg.norm(s[3][:2]) for s in sets], 2, 0); ab = cKDTree(E).query_pairs(30, output_type="ndarray"); ab = ab[ab[:, 0] // 2 != ab[:, 1] // 2]; i, j = ab.T
    g = E[j] - E[i]; l = np.linalg.norm(g, axis=1); side = np.maximum(*(np.abs(g[:, 0] * W[k][:, 1] - g[:, 1] * W[k][:, 0]) for k in (i, j)))
    ok = (np.abs((W[i] * W[j]).sum(1)) > .994) & (side < .25 + .035 * l) & (np.abs(g[:, 2]) < .4 + .06 * l) & (((E[i] - E[i ^ 1]) * g).sum(1) > -.5 * l) & (((E[j] - E[j ^ 1]) * -g).sum(1) > -.5 * l)
    used, up = set(), list(range(len(sets)))
    def root(x):
        while up[x] != x: x = up[x]
        return x
    for i, j in ab[ok][np.argsort(l[ok])].tolist():
        if i in used or j in used or root(i // 2) == root(j // 2): continue
        used |= {i, j}; up[root(i // 2)] = root(j // 2)
    whole = {}
    for k, s in enumerate(sets): whole.setdefault(root(k), []).append(s[0])
    whole = [np.concatenate(v) for v in whole.values()]; return [q for q in whole if np.linalg.norm(np.ptp(q[:, :2], 0)) > 9]


def corners(q, tol=.3):
    """A wire's points -> few corners that stay within tol of them."""
    v = np.linalg.svd(q[:, :2] - q[:, :2].mean(0), full_matrices=False)[2][0]; s = (q[:, :2] - q[:, :2].mean(0)) @ v; q = q[np.argsort(s)]; s = np.sort(s)
    b = ((s - s[0]) // 2).astype(int); u = np.unique(b); p = np.array([np.median(q[b == i], 0) for i in u])
    def dp(a, z):
        if z - a < 2: return []
        t = (p[a + 1:z, :2] - p[a, :2]) @ v / max(1e-6, (p[z, :2] - p[a, :2]) @ v); e = np.linalg.norm(p[a + 1:z] - (p[a] + t[:, None] * (p[z] - p[a])), axis=1); i = int(e.argmax())
        return dp(a, a + 1 + i) + [a + 1 + i] + dp(a + 1 + i, z) if e[i] > tol else []
    return p[[0, *dp(0, len(p) - 1), len(p) - 1]]


def poles(X, h, g, house):
    m = (h > 1.5) & (h < 25) & ~house; Q, H, G = X[m], h[m], g[m]
    if len(Q) < 10: return np.zeros((0, 4))
    c = np.floor(Q[:, :2] / .5).astype(int); _, first, lab, n = np.unique(c, axis=0, return_index=True, return_inverse=True, return_counts=True); lab = lab.ravel()
    t = cKDTree(Q[:, :2]); out = []
    # quick look at all half-meter cells at once: tall enough, filled from low to high
    top = np.full(len(n), -1.); np.maximum.at(top, lab, H); layer = np.unique(np.column_stack([lab, H.astype(int)]), axis=0); full = np.bincount(layer[:, 0], minlength=len(n)); low = np.bincount(lab, H < 4, len(n))
    order = np.argsort(lab, kind="stable"); start = np.concatenate([[0], np.cumsum(n)])
    for i in np.where((n >= 5) & (top >= 5.5) & (full >= .4 * (top - 1.5)) & (low >= 1))[0]:
        q = Q[order[start[i]:start[i + 1]], :2]; mid = np.median(q, 0); k = np.array(t.query_ball_point(mid, 2.5)); d = np.linalg.norm(Q[k, :2] - mid, axis=1); hh = H[k]; core = d < .45; top_ = hh[core].max() if core.any() else 0
        if top_ < 5.5: continue
        full = np.unique(hh[core].astype(int)); low_ = hh < top_ - 2.5
        if len(full) < .6 * (top_ - 1.5) or (hh[core] < 4).sum() < 2: continue
        if (low_ & (d > .8)).sum() > .5 * (low_ & core).sum() or (d > .8).sum() > 1.5 * core.sum(): continue  # a trunk or a hedge
        out.append((*mid, G[k][core].min(), top_, core.sum()))
    out.sort(key=lambda r: -r[4]); keep = []
    for r in out:
        if all((r[0] - q[0]) ** 2 + (r[1] - q[1]) ** 2 > 4 for q in keep): keep.append(r)
    return np.array(keep).reshape(-1, 5)[:, :4]


def square(X, A, box, trees):
    """Points with a margin of PAD around the box -> wires, poles, fake trees."""
    G = X[A[:, 0] == 2]; X = X[~np.isin(A[:, 0], (2, 7, 17, 18))]
    if len(G) < 10 or len(X) < 10: return {"wires": [], "poles": [], "fake": []}
    g = G[cKDTree(G[:, :2]).query(X[:, :2])[1], 2]; h = X[:, 2] - g
    F = [shapely.make_valid(shapely.Polygon(f["ring"])).buffer(.8) for f in footprints(box, 40)]; house = np.zeros(len(X), bool)
    if F: u = shapely.union_all(F); shapely.prepare(u); house = shapely.contains_xy(u, X[:, 0], X[:, 1])
    s, V = strands(X, h, house); W = [corners(q) for q in joined(X[s], V)]; P = poles(X, h, g, shapely.contains_xy(u.buffer(1.2), X[:, 0], X[:, 1]) if F else house)
    fake = []
    if len(trees) and (W or len(P)):
        line = np.concatenate([np.concatenate([a + (b - a) * np.linspace(0, 1, max(2, int(np.linalg.norm(b - a) / .4)))[:, None] for a, b in zip(w, w[1:])]) for w in W]) if W else np.zeros((0, 3))
        near = np.zeros(len(X), bool)
        if len(line): near |= cKDTree(line).query(X, distance_upper_bound=.8)[0] < .8
        if len(P): near |= cKDTree(P[:, :2]).query(X[:, :2], distance_upper_bound=1.2)[0] < 1.2
        t = cKDTree(X[:, :2])
        for i, (x, y, _, th, r) in enumerate(trees):
            k = np.array(t.query_ball_point((x, y), r), int); k = k[h[k] > 2] if len(k) else k
            if len(k) and near[k].mean() > .5: fake.append(i)
    own = lambda x, y: box[0] <= x < box[2] and box[1] <= y < box[3]
    return {"wires": [w.round(2).tolist() for w in W if own(*w[len(w) // 2][:2])], "poles": [p.round(2).tolist() for p in P if own(*p[:2])], "fake": fake}


def job(a):
    from city import points
    f, run = a; d = json.loads((DATA / "city" / run / f"{f}.json").read_text()); b = d["box"]; X, A = points([b[0] - PAD, b[1] - PAD, b[2] + PAD, b[3] + PAD])
    r = square(X.astype("f8"), A, b, np.array(d["trees"]).reshape(-1, 5)); r["trees"] = len(d["trees"]); (DATA / "wires" / f"{f}.json").write_text(json.dumps(r)); return f, r


if __name__ == "__main__":
    ap = argparse.ArgumentParser(); ap.add_argument("what", nargs="+"); ap.add_argument("--workers", type=int, default=6); ap.add_argument("--trees", default="city2"); a = ap.parse_args(); (DATA / "wires").mkdir(exist_ok=True)
    fs = [w.replace(",", "_") for w in a.what] if a.what != ["all"] else sorted(p.stem for p in (DATA / "city" / a.trees).glob("*_*.json")); t = [0, 0, 0., 0, 0]
    with ProcessPoolExecutor(a.workers) as ex:
        for n, (f, r) in enumerate(ex.map(job, [(f, a.trees) for f in fs]), 1):
            t = [t[0] + len(r["wires"]), t[1] + len(r["poles"]), t[2] + sum(np.linalg.norm(np.diff(w, axis=0), axis=1).sum() for w in r["wires"]), t[3] + len(r["fake"]), t[4] + r["trees"]]
            if len(fs) < 9 or n % 25 == 0: print(f"{f} {n}/{len(fs)}: {len(r['wires'])} wires, {len(r['poles'])} poles, {len(r['fake'])} of {r['trees']} trees fake", flush=True)
    print(f"{len(fs)} squares: {t[0]:,} wires, {t[2] / 1000:.0f} km, {t[1]:,} poles, {t[3]:,} of {t[4]:,} trees were wires or poles")
