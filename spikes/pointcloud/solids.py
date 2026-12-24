"""Spike: landmarks as a short list of solids. One family covers box, cylinder, cone, pyramid, dome, tapered tower and everything between: an outline |x/a|^p + |y/b|^p = 1,
turned (p = 2 round, p = 12 a box), full height inside the share t of it, falling to its lower height at the rim, straight or like a dome, or the other way round: a ring round a lower middle. A solid is added
(the higher surface wins) or cuts down to a height (a courtyard, a setback). The program puts the next one where it lowers the error most per try, then moves
all of its numbers in shrinking steps; every number is a whole step, so nothing is lost by storing it.

A phone builds each as one small mesh. About ten bytes each.      python spikes/pointcloud/solids.py <run> [name ...]
"""
import json
import sys
import time
from concurrent.futures import ProcessPoolExecutor

import numpy as np
from numba import njit
from scipy import ndimage as nd
from scipy.spatial import cKDTree

from landmarks import C, N, OUT, PLACES, grade, paint, pack, pieces, scene, squeeze, at_price

STEP = np.array([.5, .5, .5, .5, np.pi / 64, .5, .5, 1 / 16, 1, 1, 1])       # east, north, half sizes a and b, turn, height at the rim, height on top, share t, roundness, dome, cut
POW = np.array([2., 2.5, 3.2, 4.5, 7., 12.]); CUT, FAR = 1.5, .05


@njit(cache=True, fastmath=True)
def solid(v, h, W, z, out, write):
    """-> how much the loss falls when solid v joins the surface z. write: also put the new surface into out."""
    x0, y0, a, b, an, lo, hi, t, k, dome, cut = v; c, s = np.cos(an), np.sin(an); r = np.hypot(a, b); p = POW[int(k)]; n = h.shape[0]; won = 0.
    for i in range(max(0, int((x0 - r) / C)), min(n, int((x0 + r) / C) + 2)):
        for j in range(max(0, int((y0 - r) / C)), min(n, int((y0 + r) / C) + 2)):
            dx, dy = (i + .5) * C - x0, (j + .5) * C - y0; u, w = abs(dx * c + dy * s) / a, abs(dy * c - dx * s) / b
            if u >= 1 or w >= 1: continue
            q = (u ** p + w ** p) ** (1 / p)
            if q >= 1: continue
            g = 1. if q <= t else (1 - q) / (1 - t)
            if dome == 1 and q > t: g = np.sqrt(1 - (1 - g) ** 2)
            if dome == 2: g = 0. if q <= t else 1.          # hollow: a ring at full height round a lower middle
            f = lo + (hi - lo) * g; old = z[i, j]; new = min(old, f) if cut else max(old, f)
            if new == old: continue
            if write: out[i, j] = new
            e, d = abs(h[i, j] - old), abs(h[i, j] - new); won += W[i, j] * (min(e, CUT) + FAR * min(e, 60.) - min(d, CUT) - FAR * min(d, 60.))
    return won


@njit(cache=True)
def climb(k, h, W, z, tries, seed, cuts=True):
    """Random moves of one to three numbers, in steps that get smaller. k: the solid in whole steps. It must stay inside the picture."""
    np.random.seed(seed); best = solid(k * STEP, h, W, z, z, False); m = np.zeros(11)
    for it in range(tries):
        m[:] = k; big = 8. * (1 - it / tries) ** 2 + 1
        for _ in range(np.random.randint(1, 4)):
            i = np.random.randint(0, 9); m[i] += np.round(np.random.normal() * (big if i < 7 else min(big, 3.))) + (np.random.randint(0, 2) * 2 - 1)
        if np.random.random() < .08: m[9] = np.random.randint(0, 3)
        if m[2] < 2 or m[3] < 2 or m[2] > 400 or m[3] > 400 or not 0 <= m[7] <= 16 or not 0 <= m[8] < 6 or m[5] < 0 or m[6] < 0 or m[6] < m[5]: continue
        c, s = abs(np.cos(m[4] * STEP[4])), abs(np.sin(m[4] * STEP[4])); x, y = m[2] * c + m[3] * s, m[2] * s + m[3] * c
        if m[0] < x or m[1] < y or m[0] + x > h.shape[0] or m[1] + y > h.shape[1]: continue
        w = solid(m * STEP, h, W, z, z, False)
        if w > best: best = w; k = m.copy()
    return best, k


def seeds(h, z, W, rng, n, cuts=True):
    """Places to start from: patches of one height around cells with a large error, and whole lumps that stick out."""
    e = (h - z) * W; w = np.minimum(np.abs(e) if cuts else np.maximum(e, 0), 6).ravel(); out = []
    if w.sum() < 1: return out
    for c in rng.choice(w.size, n, p=w / w.sum()):
        i, j = divmod(int(c), h.shape[1]); cut = e[i, j] < 0; near = (h - z < -1) if cut else (h - z > .7); wide = rng.random() < .5
        if not wide: near = near & (np.abs(h - h[i, j]) < rng.choice([.7, 1.5, 4]))
        lab = nd.label(near[max(0, i - 160):i + 160, max(0, j - 160):j + 160])[0]; a, b = max(0, i - 160), max(0, j - 160); l = lab[i - a, j - b]
        if not l: continue
        P = np.argwhere(lab == l) + [a, b]
        if len(P) < 12: continue
        m = P.mean(0); val, vec = np.linalg.eigh(np.cov((P - m).T) + np.eye(2) * .1); s = np.sqrt(val[::-1]) * C; ax = vec[:, 1]; H = h[P[:, 0], P[:, 1]]; box = len(P) * C * C / (12 * s[0] * s[1]); top, low = np.percentile(H, 97 if wide else 50), np.percentile(H, 10)
        for t, k, dome in (((1, 5, 0), (.5, 0, 1), (0, 0, 0), (.3, 5, 0), (.75, 5, 2), (.75, 0, 2)) if wide else ((1, 5, 0), (1, 0, 0))):
            f = 1.75 if k == 5 else 2.0; out.append(np.round(np.array([(m[0] + .5) * C, (m[1] + .5) * C, max(1, s[0] * f), max(1, s[1] * f), np.arctan2(ax[1], ax[0]), low if t < 1 else top, top, t, k, dome, cut]) / STEP))
    return out


def describe(h, ins, z, want=(4, 8, 16, 32, 64), tries=500, cuts=True, W=None):
    """Yields the list of solids and the surface at each wanted length."""
    rng = np.random.default_rng(5); W = np.where(ins, 1., .5) if W is None else W; L = []; z = z.copy()
    for n in range(1, max(want) + 1):
        S = [(solid(k * STEP, h, W, z, z, False), i, k) for i, k in enumerate(seeds(h, z, W, rng, 40, cuts)) if k[2] >= 2 and k[3] >= 2 and k[2] <= 400 and k[3] <= 400]; S.sort(key=lambda s: -s[0])
        if not S: break
        got = max((climb(k, h, W, z, tries, int(rng.integers(1 << 30))) for _, _, k in S[:8]), key=lambda r: r[0])
        if got[0] < 10: break
        L.append(got[1]); solid(got[1] * STEP, h, W, z, z, True)
        if n in want: yield L, z
    if len(L) not in want: yield L, z


def build(L, z0):
    z = z0.copy()
    for k in L: solid(k * STEP, z, z, z, z, True)
    return z


def settle(L, h, W, z0, tries=250, rounds=2, least=10):
    """For solids that only add: takes each one out, moves it again now that the others are there, and drops it if it no longer earns its bytes. -> solids, surface"""
    rng = np.random.default_rng(7); L = list(L)
    for _ in range(rounds):
        for i in range(len(L) - 1, -1, -1):
            z = build(L[:i] + L[i + 1:], z0); won, k = climb(L[i], h, W, z, tries, int(rng.integers(1 << 30)), False)
            if won < least: L.pop(i)
            else: L[i] = k
    return L, build(L, z0)


def one(job):
    run, name = job; t0 = time.time(); raw, box, gnd, h, ins, Q = scene(run, PLACES[name]); tree = cKDTree(Q); R = []; t = at_price([raw], 1); own = np.where(ins, paint(pieces(t), gnd, box, C) - gnd, 0).astype(float); pic = {}
    for what, size, z0, cuts in (("solids", 0, np.zeros((N, N)), True), ("only added", 0, np.zeros((N, N)), False), ("recipe + solids", len(pack(t)), own, True), ("recipe + added", len(pack(t)), own, False)):
        for L, z in describe(h, ins, z0, cuts=cuts): R.append((f"{what}, {len(L)}", size + squeeze([np.array(L)[:, i] for i in range(11)]), *grade(np.where(ins, z, 0), ins, Q, tree))); pic[what] = z.astype("f4").copy()
    np.savez_compressed(OUT.parent / f"solids_{name.replace(' ', '_').replace('.', '')}.npz", h=h.astype("f4"), own=own.astype("f4"), **{k.replace(" + ", "_"): v for k, v in pic.items()}); return name, R, time.time() - t0


if __name__ == "__main__":
    run, names = sys.argv[1], sys.argv[2:] or list(PLACES); f = OUT.parent / "solids.json"; keep = {}
    with ProcessPoolExecutor(8) as ex:
        for name, R, s in ex.map(one, [(run, k) for k in names]):
            keep[name] = R; print(f"\n{name} ({s:.0f} s)")
            for what, size, found, true, both in R: print(f"  {what:22}{size:8} bytes  found {found:6.1%}  true {true:6.1%}  both {both:6.1%}")
    f.write_text(json.dumps(keep, default=float))
