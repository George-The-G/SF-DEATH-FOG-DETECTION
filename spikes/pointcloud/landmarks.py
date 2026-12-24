"""Spike: which mathematics describes a landmark best per byte? The same laser points and the same grade for all of them.

ceiling    the measured height picture itself, 0.5 m cells, not packed: no method that stores one height per place can do better
recipe     the fitted cuts and roof shapes (fit.py), also with bytes made cheaper, so that it cuts further
2D         wavelets on the height picture
rest       a recipe, and wavelets on what it leaves over
3D         wavelets on the signed distance to the surface in space (the idea George asked about)
mesh       triangles through the points where the error is largest. Only the corners are stored, the triangles follow from them (Delaunay), so this is a cheaper
           mesh than FlexiCubes could store: a bound for it, not a test of it

Grade: of the laser points on the building, the share within 0.5 m of the surface, walls included ("found"); of the roof cells, the share within 0.5 m of a point
("true"); and their harmonic mean.      python spikes/pointcloud/landmarks.py <run> [name ...]
"""
import json
import sys
import time
from concurrent.futures import ProcessPoolExecutor

import brotli
import numpy as np
import pywt
import shapely
from pyproj import Transformer
from scipy import ndimage as nd
from scipy.interpolate import LinearNDInterpolator
from scipy.spatial import cKDTree

import grids
from city import OUT, points
from common import X0, Y0, footprints
from measure import paint
from pack import at_price, pack, pieces
from race import squeeze, wavelet

PLACES = {"City Hall": (37.77926, -122.41925), "Palace of Fine Arts": (37.80292, -122.44841), "Transamerica": (37.79516, -122.40279), "Coit Tower": (37.80239, -122.40582),
          "Salesforce Tower": (37.78977, -122.39695), "St. Mary's": (37.78430, -122.42540), "Ferry Building": (37.79550, -122.39370), "Grace Cathedral": (37.79190, -122.41330)}
N, C = 512, .5     # cells of the picture, metres per cell


def scene(run, at):
    x, y = Transformer.from_crs(4326, 32610, always_xy=True).transform(at[1], at[0]); x, y = x - X0, y - Y0; q = int(x // 500), int(y // 500); ids, F = {}, []
    for f in (OUT / run / f"{q[0] + a}_{q[1] + b}.json" for a in (-1, 0, 1) for b in (-1, 0, 1)):     # it may stand on the edge of a square
        if f.exists(): d = json.load(open(f)); own = {p["id"]: p for p in d["programs"] if "gone" not in p}; ids |= own; F += [k for k in footprints(np.array(d["box"])) if k["id"] in own]
    P = [shapely.make_valid(shapely.Polygon(f["ring"])) for f in F]
    far = np.array([p.distance(shapely.Point(x, y)) for p in P]); k = int(np.argmax([p.area * (f < max(35, far.min() + .1)) for p, f in zip(P, far)])); poly = P[k]; c = np.array(poly.centroid.coords[0]); lo = np.round(c * 2) / 2 - N * C / 2; box = np.array([*lo, *(lo + N * C)])
    X, A = points(box); g = grids.make(X, A, box); gnd = g["gnd"][::2, ::2]; a = (np.arange(N) + .5) * C; U, V = np.meshgrid(lo[0] + a, lo[1] + a, indexing="ij"); ins = shapely.contains_xy(poly.buffer(1), U, V)
    h = np.where(ins, np.maximum(g["solid"][::2, ::2] - gnd, 0), 0).astype(float); X = X.astype(float); ok = (A[:, 0] != 2) & (A[:, 0] != 7) & (A[:, 0] != 18) & shapely.contains_xy(poly.buffer(.5), X[:, 0], X[:, 1])
    i, j = ((X[ok, :2] - lo) / C).astype(int).T; Q = np.column_stack([X[ok, 0] - lo[0], X[ok, 1] - lo[1], X[ok, 2] - gnd[i, j]]); Q = Q[Q[:, 2] > 2]
    return ids[F[k]["id"]], box, gnd, h, ins & g["seen"][::2, ::2], Q


def grade(z, ins, Q, tree):
    """z: heights over the ground. Its surface: every cell's top, and the walls down to the lower neighbour."""
    a = (np.arange(N) + .5) * C; low = z.copy()
    for ax in (0, 1):
        for s in (-1, 1): low = np.minimum(low, np.roll(z, s, ax))
    i, j = np.nonzero(ins & (z > 2)); top = np.column_stack([a[i], a[j], z[i, j]]); n = np.clip(((z - low)[i, j] / C).astype(int), 0, 700); k = np.repeat(np.arange(len(i)), n); down = (np.arange(len(k)) - np.repeat(np.cumsum(n) - n, n) + 1) * C
    S = np.vstack([top, np.column_stack([top[k, :2], top[k, 2] - down])]); found = (cKDTree(S).query(Q, distance_upper_bound=.5 + 1e-9)[0] <= .5).mean(); true = (tree.query(top, distance_upper_bound=.75)[0] <= .75).mean(); return found, true, 2 * found * true / max(found + true, 1e-9)


def mesh(h, ins, steps=(100, 300, 1000, 3000)):
    """Corners are added where the error is largest, at most one per 3 x 3 cells and round."""
    I = np.argwhere(ins); lo, hi = I.min(0) - 1, I.max(0) + 2; H = h[lo[0]:hi[0], lo[1]:hi[1]]; n, m = H.shape; G = np.stack(np.meshgrid(np.arange(n), np.arange(m), indexing="ij"), -1).reshape(-1, 2); pick = np.zeros((n, m), bool); pick[[0, 0, -1, -1], [0, -1, 0, -1]] = True
    for want in steps:
        while pick.sum() < want:
            p = np.argwhere(pick); z = LinearNDInterpolator(p, H[pick])(G).reshape(n, m); e = np.abs(z - H); e[pick] = 0; top = (e == nd.maximum_filter(e, 5)) & (e > .25); c = np.flatnonzero(top)
            if not len(c): break
            c = c[np.argsort(-e.flat[c])][:max(8, int(min(want - pick.sum(), pick.sum() * .3)))]; pick.flat[c] = True
        p = np.argwhere(pick); z = LinearNDInterpolator(p, H[pick])(G).reshape(n, m); out = np.zeros_like(h); out[lo[0]:hi[0], lo[1]:hi[1]] = z; q = np.round(H[pick] * 4).astype(int); yield len(p), squeeze([np.diff(p[:, 0], prepend=0), np.diff(p[:, 1], prepend=0), np.diff(q, prepend=0)]), out


def space(h, ins, steps):
    """The signed distance to the surface (cut off at 3 m), in cells of 0.5 m, or 1 m for towers over 120 m -> bytes, heights where the topmost sign change lies."""
    I = np.argwhere(ins); f = 2 if h.max() > 120 else 1; m = [(max(0, a - 6) // 8 * 8, min(N, (b + 14) // 8 * 8)) for a, b in zip(I.min(0), I.max(0))]; H = h[m[0][0]:m[0][1], m[1][0]:m[1][1]]
    if f == 2: H = np.median(np.stack([H[a::2, b::2] for a in (0, 1) for b in (0, 1)]), 0)
    c = C * f; nz = int(np.ceil((h.max() + 6) / c / 8) * 8); zc = (np.arange(nz) + .5) * c; full = H[..., None] > zc; D = np.where(full, nd.distance_transform_edt(np.pad(full, ((0, 0), (0, 0), (1, 0)), constant_values=True))[..., 1:] - .5, .5 - nd.distance_transform_edt(~full)) * c
    near = np.abs(D) <= 2; D[near & True] = np.where(np.abs(H[..., None] - zc)[near] < 2 * c, np.clip((H[..., None] - zc)[near], -np.abs(D[near]) - c, np.abs(D[near]) + c), D[near]); W = pywt.wavedecn(np.clip(D, -3, 3).astype("f4"), "bior2.2", mode="periodization", level=3)
    A, key = pywt.coeffs_to_array(W)
    for q in steps:
        k = np.sign(A) * np.floor(np.abs(A) / q + .35); at = np.flatnonzero(k); size = min(squeeze([k]), squeeze([np.minimum(np.diff(at, prepend=0), 32767), k.flat[at]])); B = pywt.waverecn(pywt.array_to_coeffs(k * q, key, "wavedecn"), "bior2.2", mode="periodization")[:H.shape[0], :H.shape[1], :nz]
        on = B > 0; t = nz - 1 - np.argmax(on[..., ::-1], -1); some = on.any(-1); i, j = np.indices(t.shape); a = B[i, j, t]; b = B[i, j, np.minimum(t + 1, nz - 1)]; z = np.where(some, zc[t] + c * np.clip(a / np.maximum(a - b, 1e-6), 0, 1), 0)
        out = np.zeros_like(h); out[m[0][0]:m[0][1], m[1][0]:m[1][1]] = np.repeat(np.repeat(z, f, 0), f, 1); yield q, size, out


def one(job):
    run, name = job; t0 = time.time(); raw, box, gnd, h, ins, Q = scene(run, PLACES[name]); tree = cKDTree(Q); R = []; add = lambda what, size, z: R.append((what, size, *grade(np.where(ins, z, 0), ins, Q, tree)))
    add("ceiling", 0, h); own = {}
    for p in (1, .25, .05): t = at_price([raw], p); own[p] = (len(pack(t)), np.where(ins, paint(pieces(t), gnd, box, C) - gnd, 0)); add(f"recipe, price {p}", *own[p])
    for q in (24, 12, 6, 3): add(f"2D, step {q}", *wavelet(h, "bior4.4", q))
    for kind in ("haar", "bior4.4"):
        for q in (24, 12, 6): size, z = wavelet(h - own[.25][1], kind, q); add(f"rest {kind}, step {q}", own[.25][0] + size, own[.25][1] + z)
    for q, size, z in space(h, ins, (12, 6, 3, 1.5)): add(f"3D, step {q}", size, z)
    for n, size, z in mesh(h, ins): add(f"mesh, {n} corners", size, z)
    return name, len(Q), int(ins.sum() * C * C), float(h.max()), R, time.time() - t0


if __name__ == "__main__":
    run, names = sys.argv[1], sys.argv[2:] or list(PLACES); keep = {}
    with ProcessPoolExecutor(4) as ex:
        for name, n, area, top, R, s in ex.map(one, [(run, k) for k in names]):
            keep[name] = R; print(f"\n{name}: {n} points, {area} m2, {top:.0f} m high ({s:.0f} s)")
            for what, size, found, true, both in R: print(f"  {what:22}{size:8} bytes  found {found:6.1%}  true {true:6.1%}  both {both:6.1%}")
    (OUT.parent / "landmarks.json").write_text(json.dumps(keep, default=float))
