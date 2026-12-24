"""Spike: size against accuracy for today's city, simplified meshes and building programs, on the same cells."""
import json
import struct
import subprocess
import sys
from pathlib import Path

import fast_simplification as fs
import numba as nb
import numpy as np
import shapely
from scipy import ndimage as nd

from common import footprints
from fit import shape
from pack import at_price, pack, pieces

HERE = Path(__file__).resolve().parent


def grid_xy(box, C):
    n = int(round((box[2] - box[0]) / C)); a = (np.arange(n) + .5) * C
    return np.meshgrid(box[0] + a, box[1] + a, indexing="ij")


def paint(P, gnd, box, C):
    """Height map of a list of pieces."""
    z = gnd.copy(); n = len(z)
    for x, y, an, w, d, base, a, b, t, _ in P:
        r = np.hypot(w, d) / 2 + C
        i0, i1 = (np.clip([(x - r - box[0]) / C, (x + r - box[0]) / C + 1], 0, n)).astype(int)
        j0, j1 = (np.clip([(y - r - box[1]) / C, (y + r - box[1]) / C + 1], 0, n)).astype(int)
        if i0 >= i1 or j0 >= j1: continue
        X, Y = np.meshgrid(box[0] + (np.arange(i0, i1) + .5) * C - x, box[1] + (np.arange(j0, j1) + .5) * C - y, indexing="ij")
        c, s = np.cos(an), np.sin(an); u, v = (X * c + Y * s) / w + .5, (-X * s + Y * c) / d + .5
        m = (u >= 0) & (u <= 1) & (v >= 0) & (v <= 1)
        if t == 7: m &= (2 * u - 1) ** 2 + (2 * v - 1) ** 2 <= 1
        sh = np.array([shape(int(t), p, q, w, d) for p, q in zip(u[m], v[m])]) if t > 1 else 0
        sub = z[i0:i1, j0:j1]; sub[m] = np.maximum(sub[m], base + a + b * sh)
    return z


def today(box):
    """Boxes and outlines of the site's buildings.bin in the box, as pieces and polygons, with their byte share."""
    buf = (HERE.parents[1] / "site/v3/data/buildings.bin").read_bytes()
    _, nb_, np_, nv = struct.unpack_from("<4I", buf, 0); xq, hq, wq = struct.unpack_from("<3f", buf, 16); o = 28
    def take(t, n):
        nonlocal o
        a = np.frombuffer(buf, t, n, o); o += (a.nbytes + 3) // 4 * 4; return a
    cx, cy, bb, bh = (take("<u2", nb_) for _ in range(4)); w, d, an = (take("u1", nb_) for _ in range(3))
    pn, pb, ph, pv = take("u1", np_), take("<u2", np_), take("<u2", np_), take("<u2", nv * 2).reshape(-1, 2)
    x, y = cx * xq, cy * xq; m = (x > box[0]) & (x < box[2]) & (y > box[1]) & (y < box[3])
    P = np.column_stack([x, y, an * np.pi / 256, w * wq, d * wq, bb * hq, bh * hq, 0 * x, 0 * x + 1, 0 * x])[m]
    polys, k = [], 0
    for i in range(np_):
        c = int(pn[i]); r = pv[k:k + c] * xq; k += c
        if (r.mean(0) > box[:2]).all() and (r.mean(0) < box[2:]).all(): polys.append((r, (float(pb[i]) + float(ph[i])) * hq))
    return P, polys


@nb.njit(cache=True)
def raster(V, F, n):
    z = np.full((n, n), -1e9)
    for f in F:
        a, b, c = V[f[0]], V[f[1]], V[f[2]]
        q = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
        if abs(q) < 1e-9: continue
        for i in range(max(0, int(np.ceil(min(a[0], b[0], c[0])))), min(n - 1, int(max(a[0], b[0], c[0]))) + 1):
            for j in range(max(0, int(np.ceil(min(a[1], b[1], c[1])))), min(n - 1, int(max(a[1], b[1], c[1]))) + 1):
                l1 = ((i - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (j - a[1])) / q; l2 = ((b[0] - a[0]) * (j - a[1]) - (i - a[0]) * (b[1] - a[1])) / q
                if l1 >= -1e-6 and l2 >= -1e-6 and l1 + l2 <= 1 + 1e-6: z[i, j] = max(z[i, j], a[2] + l1 * (b[2] - a[2]) + l2 * (c[2] - a[2]))
    return z


def main(d, js):
    g = np.load(d / "grids.npz"); box, C = g["box"], .5
    gnd, sol, leaf = g["gnd"][::2, ::2], np.maximum(g["solid"][::2, ::2], g["gnd"][::2, ::2]), g["leaf"][::2, ::2]
    raw = json.load(open(d / "trees.json")); ids = {r["id"] for r in raw if "gone" not in r}
    X, Y = grid_xy(box, C); ins = np.zeros(X.shape, bool)
    fps = [b for b in footprints(box) if b["id"] in ids]
    for b in fps:
        lo = np.maximum(((b["ring"].min(0) - box[:2]) / C).astype(int) - 1, 0); hi = ((b["ring"].max(0) - box[:2]) / C).astype(int) + 2
        s = np.s_[lo[0]:hi[0], lo[1]:hi[1]]; ins[s] |= shapely.contains_xy(shapely.make_valid(shapely.Polygon(b["ring"])), X[s], Y[s])
    m = ins & (leaf < .25); nbl = len(fps); rows = []

    def row(name, z, size, parts):
        e = np.abs(z - sol)[m]
        rows.append({"what": name, "bytes_per_building": round(size / nbl, 1), "median_m": round(float(np.median(e)), 2), "mean_m": round(float(np.minimum(e, 10).mean()), 2),
                     "within_half_m": round(float((e < .5).mean()), 3), "within_1m": round(float((e < 1).mean()), 3), "drawn": parts})
        print(rows[-1], flush=True)

    P, polys = today(box); z = paint(P, gnd, box, C)
    for r, top in polys:
        q = shapely.contains_xy(shapely.make_valid(shapely.Polygon(r)), X, Y); z[q] = np.maximum(z[q], top)
    row("today", z, 7.8 * nbl, f"{len(P)} boxes + {len(polys)} outlines")
    for price in (8, 4, 2, 1, .5, .25):
        t = at_price(raw, price); P = pieces(t); row(f"program, price {price}", paint(P, gnd, box, C), len(pack(t)), f"{len(P)} pieces")
    # ordinary route: the measured surface as a mesh, simplified, then meshopt + brotli
    n = len(sol); near = nd.binary_dilation(ins, iterations=2); src = np.where(ins, sol, gnd)
    idx = np.arange(n * n).reshape(n, n); q = near[:-1, :-1]; a, b, c, e = idx[:-1, :-1][q], idx[1:, :-1][q], idx[:-1, 1:][q], idx[1:, 1:][q]
    F = np.vstack([np.column_stack([a, b, c]), np.column_stack([b, e, c])]); ii, jj = np.divmod(np.arange(n * n), n)
    V = np.column_stack([ii / 1., jj / 1., src.ravel() * 2]).astype("f4"); u, inv = np.unique(F, return_inverse=True); V, F = V[u], inv.reshape(-1, 3)
    for per in (400, 150, 50, 20):
        v, f = fs.simplify(V, F.astype("i4"), target_count=per * nbl, agg=7); v = v.astype("f8"); v[:, 2] /= 2
        (d / "m.bin").write_bytes(struct.pack("<II", len(v), len(f)) + v.astype("<f4").tobytes() + f.astype("<u4").tobytes())
        size = int(subprocess.run(["node", str(js / "enc.mjs"), str(d / "m.bin")], capture_output=True, text=True, check=True).stdout)
        row(f"mesh, {per} triangles each", np.maximum(raster(v, f, n), gnd), size, f"{len(f)} triangles")
    json.dump({"tile": d.name, "buildings": nbl, "rows": rows}, open(d / "measure.json", "w"), indent=1)


if __name__ == "__main__":
    main(Path(sys.argv[1]), Path(sys.argv[2]))
