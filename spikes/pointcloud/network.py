"""Spike: at which height every freeway and ramp runs, found for the whole network at once.

Where roads cross, the laser sees the upper deck only. A road that looks for its own height in one square then jumps up to that deck. Here every station (5 m) holds all
heights at which there are points, and neighbors tell each other which heights they can live with: a freeway climbs at most a tenth of its way, and pieces that share a
node of the map share their height. That goes on until nothing changes (max-sum message passing). Two roads that cross without a shared node cannot lie at one height:
the one on the lower layer of the map gives way, and everything is settled once more.

  levels(workers) -> {id of a way: heights at the stations of decks.lines()}
  smooth(ways, seen) -> the measured heights as one smooth network: gaps are bridged at an even grade, joined ends meet
"""
from collections import defaultdict
from concurrent.futures import ProcessPoolExecutor

import numba as nb
import numpy as np
from scipy.spatial import cKDTree
from scipy.sparse import coo_matrix, csr_matrix
from scipy.sparse.csgraph import dijkstra
from scipy.sparse.linalg import spsolve

from decks import lines, normals

DZ, LOW, BINS, REACH = .5, -6., 400, 4.     # m: height steps, lowest height; their number; how far beside the line to look
FULL, CLIMB, STEEP, CLEAR, MERGE = 40, 3., .1, 4., (80., 300.)  # points that count as certain; price of a height step from station to station; steepest road; m of height between crossing roads; roads that merge meet within so many m of road: those that cross, those side by side
FREE = ("motorway", "motorway_link")


def ways(): return [{**w, "ground": g} for g in (0, 1) for w in lines(bool(g)) if w["kind"] in FREE]


def square(q):
    """One square -> for its stations: way, station, and how many ground and deck points lie at each height."""
    from city import points
    from download import SQ
    lo = np.array(q) * SQ; own = [(n, i) for n, w in enumerate(ways()) for i in np.where(((w["p"] >= lo) & (w["p"] < lo + SQ)).all(1))[0]]
    if not own: return [], np.zeros((0, 2, BINS), "u1")
    W = ways(); P = np.array([W[n]["p"][i] for n, i in own]); xyz, att = points(np.r_[lo - 6, lo + SQ + 6.]); H = np.zeros((len(own), 2, BINS), "u1")
    for c, k in enumerate((2, 17)):
        z = xyz[att[:, 0] == k]
        if not len(z): continue
        for r, near in enumerate(cKDTree(z[:, :2]).query_ball_point(P, REACH)):
            if near: H[r, c] = np.minimum(np.bincount(np.clip((z[near, 2] - LOW) / DZ, 0, BINS - 1).astype(int), minlength=BINS), 255)
    return own, H


@nb.njit(cache=True)
def chain(U, step, climb):
    """Best total along a chain that ends in each height, seen from both sides; U: what each station gains by each height; step: height steps allowed up to the next station."""
    n, B = U.shape; F, R = np.zeros((n, B), np.float32), np.zeros((n, B), np.float32)
    for back in (False, True):
        M = R if back else F
        for k in range(1, n):
            i = n - 1 - k if back else k; j = i + 1 if back else i - 1; s = step[i] if back else step[j]; top = -1e9
            for b in range(B):
                m = -1e9
                for t in range(max(0, b - s), min(B, b + s + 1)): m = max(m, M[j, t] + U[j, t] - climb * abs(t - b))
                M[i, b] = m; top = max(top, m)
            for b in range(B): M[i, b] -= top
    return F, R


def links(W):
    """Stations of two ways that are one place of the map: (way, station, way, station)."""
    at = defaultdict(list); out = []
    for n, w in enumerate(W):
        for k, s in w["n"]: at[k].append((n, min(len(w["p"]) - 1, int(round(s)))))
    for v in at.values(): out += [(*a, *b) for x, a in enumerate(v) for b in v[x + 1:] if a[0] != b[0]]
    return out


def settle(W, U, J, rounds=40):
    """Messages along every way and across every link until the heights stay -> bin of every station."""
    near = np.stack([np.arange(BINS)] * 3); tell = {}; mine = defaultdict(list); todo = set(range(len(W))); pick = [None] * len(W)
    for a, i, b, j in J: mine[a].append((i, b, j)); mine[b].append((j, a, i))
    step = [np.maximum(1, np.ceil(np.hypot(*np.diff(w["p"], axis=0).T) * STEEP / DZ - .3)).astype(np.int64) for w in W]
    for r in range(rounds):
        nxt = set()
        for n in sorted(todo):
            u = U[n].copy()
            for i, b, j in mine[n]:
                if (n, i, b, j) in tell: u[i] += tell[n, i, b, j]
            F, R = chain(u, step[n], CLIMB); T = F + R + u; pick[n] = T.argmax(1)
            for i, b, j in mine[n]:
                m = T[i] - tell.get((n, i, b, j), 0); m = np.maximum(m, np.maximum(np.r_[-1e9, m[:-1]], np.r_[m[1:], -1e9]) - CLIMB); m = np.maximum(m - m.max(), -4000).astype("f4"); old = tell.get((b, j, n, i))
                if old is not None: m = (m + old) / 2 if r > 8 else m     # loops may swing: calm them down
                if old is None or np.abs(m - old).max() > 1: tell[b, j, n, i] = m; nxt.add(b)
        todo = nxt
        if not todo: break
    return pick, r + 1


def crossings(W, J):
    """Places where one way runs over another: (upper way, station, lower way, station, whether they run the same way) by the layers of the map. They cross, or run one above the other. Roads that merge
    also come close side by side, but those soon share a node: then they are no crossing."""
    n = [len(w["p"]) for w in W]; who = np.repeat(np.arange(len(W)), n); off = np.r_[0, np.cumsum(n)]; P = np.concatenate([w["p"] for w in W]); sta = np.arange(len(P)) - off[who]; D = np.concatenate([normals(w["p"])[0] for w in W]); out = []
    k = np.where(who[1:] == who[:-1])[0]; a, b = np.array([(off[a] + i, off[b] + j) for a, i, b, j in J]).T; net = csr_matrix((np.r_[np.hypot(*(P[k + 1] - P[k]).T), np.full(len(a), .1)], (np.r_[k, a], np.r_[k + 1, b])), (len(P), len(P))); seen = {}
    def around(x):
        if x not in seen: seen[x] = dijkstra(net, False, x, limit=MERGE[1])
        return seen[x]
    def merge(x, y, along): return bool((np.maximum(around(x), around(y)) < MERGE[int(along)]).any())     # is there a place that both reach on the road?
    wide = np.array([(w["lanes"] or (3 if w["kind"] == "motorway" else 1)) * 1.8 for w in W])
    for x, y in cKDTree(P).query_pairs(9., output_type="ndarray"):
        a, b = who[x], who[y]; la, lb = W[a]["layer"], W[b]["layer"]
        if a == b or la == lb: continue
        along = abs(D[x] @ D[y]) > .97; v = P[y] - P[x]
        if along and abs(v @ D[x]) > 2.6: continue     # only the station right beside
        if np.hypot(*v) > (.6 * (wide[a] + wide[b]) if along else 3.6) or merge(x, y, along): continue     # side by side they would lie further apart than that
        out.append((a, sta[x], b, sta[y], along) if la > lb else (b, sta[y], a, sta[x], along))
    return out


def levels(workers=6, tell=print):
    from download import SQ
    W = ways(); every = sorted({(int(a), int(b)) for w in W for a, b in np.floor(w["p"] / SQ)}); G = [np.zeros((len(w["p"]), 2, BINS), "u1") for w in W]
    with ProcessPoolExecutor(workers) as ex:
        for own, H in ex.map(square, every, chunksize=2):
            for (n, i), h in zip(own, H): G[n][i] = h
    U = []
    for w, g in zip(W, G):     # a road on the ground lies on ground points, a bridge on deck points; the other kind counts a little, for the map does not know every bridge and dams are ground
        g = g.astype("f4"); g[:, :, :-1] += .5 * g[:, :, 1:]; g = np.minimum(g, FULL); U.append(g[:, 0] * (1. if w["ground"] else .4) + g[:, 1] * (.3 if w["ground"] else 1.))
    J = links(W); X = crossings(W, J); pick, r = settle(W, U, J); bad = 0
    for turn in range(5):
        hit = [(a, i, b, j) for a, i, b, j, _ in X if (int(pick[a][i]) - int(pick[b][j])) * DZ < CLEAR]
        if not hit: break
        bad += len(hit)
        for a, i, b, j, along in X:     # two decks of one bridge: what the laser cannot see of the lower one runs along under the upper one
            if along and turn == 0: k = pick[a][i]; U[b][j, max(0, k - int(9 / DZ)):max(0, k - int(6 / DZ))] += 4
        for a, i, b, j in hit: k = pick[a][i]; U[b][max(0, j - 2):j + 3, max(0, k - int(CLEAR / DZ)):] = -20     # not at the height of the upper road, nor above it
        pick, r = settle(W, U, J)
    tell(f"{len(W)} ways, {sum(map(len, pick))} stations, {len(J)} links, settled in {r} rounds; {len(X)} crossings, {bad} gave way, {len(hit)} still at one height")
    return {w["id"]: LOW + (k + .75) * DZ for w, k in zip(W, pick)}


def smooth(W, Z, stiff=4., tie=30., odd=False, guess=None):
    """Z: per way a column of measurements at its stations, nan where nothing was seen -> one smooth column each. A thin beam through the measurements, across the links too.
    odd: a value that changes its sign when a road is drawn the other way round (tilt). guess: what counts a little where nothing was seen, else a long gap would drift off."""
    off = np.r_[0, np.cumsum([len(w["p"]) for w in W])]; z = np.concatenate(Z).astype(float); ok = np.isfinite(z); R, C, V = [], [], []; row = 0; D = [normals(w["p"])[0] for w in W]
    def add(ks, vs):
        nonlocal row
        R.extend([row] * len(ks)); C.extend(ks); V.extend(vs); row += 1
    def bend(a, b, c, u, v, g=1.): u, v = max(u, 1.), max(v, 1.); add((a, b, c), (stiff * 5 / u, -stiff * 5 * (1 / u + 1 / v), g * stiff * 5 / v))
    L = [np.hypot(*np.diff(w["p"], axis=0).T) for w in W]
    for n, w in enumerate(W):
        for i in range(1, len(w["p"]) - 1): bend(off[n] + i - 1, off[n] + i, off[n] + i + 1, L[n][i - 1], L[n][i])
    for a, i, b, j in links(W):
        s = np.sign(D[a][i] @ D[b][j]); g = s if odd else 1.; same = abs(D[a][i] @ D[b][j]) > .9
        if same or not odd: add((off[a] + i, off[b] + j), (tie, -tie * g))
        if not same: continue
        for p, u, q, v in ((i - 1, a, j + int(s), b), (i + 1, a, j - int(s), b)):     # the road goes straight on in height as well
            if 0 <= p < len(W[u]["p"]) and 0 <= q < len(W[v]["p"]): bend(off[u] + p, off[a] + i, off[v] + q, np.hypot(*(W[u]["p"][p] - W[a]["p"][i])), np.hypot(*(W[v]["p"][q] - W[a]["p"][i])), g)
    B = coo_matrix((V, (R, C)), (row, len(z))).tocsr(); K = (B.T @ B).tocsc(); fill = np.concatenate(guess) if guess else np.full(len(z), 0.); weak = np.where(ok, 1e-7, .01); w8 = ok.astype(float)
    for _ in range(4):     # what lies far off the line counts less each time
        x = spsolve(K + coo_matrix((w8 + weak, (np.arange(len(z)),) * 2)).tocsc(), w8 * np.nan_to_num(z) + weak * fill); e = np.abs(np.nan_to_num(z - x)); w8 = ok * np.minimum(1, .3 / np.maximum(e, .3))
    return [x[a:b] for a, b in zip(off[:-1], off[1:])]
