"""Spike: the same squares, the same yardstick, different mathematics. Bytes per building (after brotli) against roof area within 0.5 m.

programs   the fitted cuts and roof shapes (fit.py)
wavelets   the height picture of all buildings, as wavelet coefficients: haar (steps) and bior4.4 (smooth, as in JPEG 2000)
voxels     a sparse octree of the solid buildings, down to 1 m or 0.5 m
Wavelets and voxels get the ground and the outlines of the buildings for free, which favours them.

python spikes/pointcloud/race.py <run> [square ...]"""
import json
import sys

import brotli
import numpy as np
import pywt
import shapely

import grids
from city import OUT, points
from common import footprints
from measure import paint
from pack import at_price, pack, pieces

N = 1024


def scene(run, name):
    """Heights above ground on 0.5 m cells inside building outlines, and the cells that count."""
    d = json.load(open(OUT / run / f"{name}.json")); b = np.array(d["box"]); big = np.array([b[0] - 6, b[1] - 6, b[0] + 506, b[1] + 506])
    g = grids.make(*points(big), big); gnd = g["gnd"][::2, ::2]; h = np.maximum(g["solid"][::2, ::2] - gnd, 0); a = (np.arange(N) + .5) * .5; X, Y = np.meshgrid(big[0] + a, big[1] + a, indexing="ij")
    ids = {p["id"] for p in d["programs"] if "gone" not in p and p["id"] >= 0}; ins = np.zeros((N, N), bool)
    for f in footprints(b):
        if f["id"] not in ids: continue
        r = f["ring"]; i0, j0 = np.clip(((r.min(0) - big[:2]) * 2).astype(int) - 1, 0, N); i1, j1 = np.clip(((r.max(0) - big[:2]) * 2).astype(int) + 2, 0, N); s = np.s_[i0:i1, j0:j1]
        if X[s].size: ins[s] |= shapely.contains_xy(shapely.make_valid(shapely.Polygon(r)), X[s], Y[s])
    raw = [p for p in d["programs"] if p["id"] in ids]; return raw, big, gnd, np.where(ins, h, 0).astype("f4"), ins & (g["leaf"][::2, ::2] < .25) & g["seen"][::2, ::2]


def squeeze(ints):
    v = np.concatenate([np.asarray(x).ravel() for x in ints]).astype("<i2"); u = ((v << 1) ^ (v >> 15)).astype("<u2")
    return len(brotli.compress(np.concatenate([(u & 255).astype("u1"), (u >> 8).astype("u1")]).tobytes(), quality=11, lgwin=24))


def wavelet(h, kind, q):
    """Bigger blocks carry more, so every scale gets the same step in an orthonormal basis (the best choice for squared error)."""
    c = pywt.wavedec2(h, kind, mode="periodization", level=7); step = lambda x: np.round(x / q); keep = [step(c[0])] + [tuple(np.sign(x) * np.floor(np.abs(x) / q + .35) for x in l) for l in c[1:]]
    size = squeeze([keep[0]] + [x for l in keep[1:] for x in l]); return size, pywt.waverec2([keep[0] * q] + [tuple(x * q for x in l) for l in keep[1:]], kind, mode="periodization")


def octree(h, s):
    """-> bytes of a tree whose nodes say for each child: empty, full, or look closer; and the heights it gives back."""
    f = int(s / .5); m = h.reshape(N // f, f, N // f, f).mean((1, 3)); k = np.round(m / s).astype(int); lo, hi = [k], [k]
    while len(lo[-1]) > 2: a, b = lo[-1], hi[-1]; n = len(a) // 2; lo.append(a.reshape(n, 2, n, 2).min((1, 3))); hi.append(b.reshape(n, 2, n, 2).max((1, 3)))
    top = len(lo) - 1; nodes = np.array([(i, j, z) for i in range(2) for j in range(2) for z in range(2)]); out = []
    for l in range(top, -1, -1):
        w = 2 ** l; i, j, z = nodes.T; a, b = lo[l][i, j], hi[l][i, j]; code = np.where(a >= (z + 1) * w, 1, np.where(b <= z * w, 0, 2)); out.append(code.astype("u1"))
        mix = nodes[code == 2]
        if not len(mix) or l == 0: break
        nodes = (mix[:, None, :] * 2 + np.array([(i, j, z) for i in range(2) for j in range(2) for z in range(2)])[None]).reshape(-1, 3)
    c = np.concatenate(out); c = np.pad(c, (0, -len(c) % 4)).reshape(-1, 4); return len(brotli.compress((c[:, 0] | c[:, 1] << 2 | c[:, 2] << 4 | c[:, 3] << 6).astype("u1").tobytes(), quality=11)), np.repeat(np.repeat(k * s, f, 0), f, 1)


def main():
    run, names = sys.argv[1], sys.argv[2:] or ["alamo", "sunset", "bernal", "downtown"]; tot = {}
    for name in names:
        raw, big, gnd, h, m = scene(run, name); n = len(raw)
        def add(what, size, z): t = tot.setdefault(what, np.zeros(4)); e = np.abs(z - h)[m]; t += (size, n, (e < .5).sum(), m.sum())
        for p in (8, 2, 1, .25): t = at_price(raw, p); add(f"programs, price {p}", len(pack(t)), paint(pieces(t), gnd, big, .5) - gnd)
        for kind in ("haar", "bior4.4"):
            for q in (24, 12, 6, 3, 1.5): add(f"wavelets {kind}, step {q}", *wavelet(h, kind, q))
        for s in (2, 1, .5): add(f"voxels {s} m", *octree(h, s))
    for k, (size, n, good, cells) in tot.items(): print(f"{k:28}{size/n:8.1f} bytes per building  {good/cells:6.1%}")


if __name__ == "__main__":
    main()
