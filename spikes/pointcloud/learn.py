"""Spike: a program that invents house shapes. It breeds small formulas s(u, v) over the footprint of a house (u, v from 0 to 1) and keeps the ones that lower
the error against measured houses the most: height = a + b * s(u, v), with a and b solved exactly for every house, in the best of its 8 mirrorings and turns.
It begins with flat boxes only and is never told what a gable is. Houses from the test squares are used for the final marks alone.

python spikes/pointcloud/learn.py houses      cut measured houses out of the points (learning squares and test squares)
python spikes/pointcloud/learn.py evolve [seconds per shape] [shapes]"""
import json
import sys
import time
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
import shapely
from scipy import ndimage as nd

import grids
from city import TEST, points
from common import RAW, X0, Y0, footprints
from download import SQ, squares
from fit import frame

M = 16                      # cells along each side of a house
FILE = RAW.parent / "spikes" / "pointcloud" / "houses.npz"
UV = (np.arange(M) + .5) / M


def cut(box):
    """Every ordinary house of a square as M x M measured heights above its lowest ground, with weights (0 outside the house or under leaves)."""
    big = box + np.array([-40, -40, 40, 40]); p = points(big)
    if (p[1][:, 0] == 2).sum() < 1000: return None
    g = grids.make(*p, big); C = g["cell"]; hh = nd.median_filter(g["solid"][::2, ::2], 3); H, W, A, I = [], [], [], []
    for f in footprints(box):
        a, lo, hi = frame(f["ring"]); size = hi - lo
        if not (5 < size.min() and size.max() < 45): continue
        U, V = np.meshgrid(lo[0] + UV * size[0], lo[1] + UV * size[1], indexing="ij"); c, s = np.cos(a), np.sin(a); X, Y = U * c - V * s, U * s + V * c
        at = lambda k, z, o: nd.map_coordinates(z, [(X - big[0]) / (C * k) - .5, (Y - big[1]) / (C * k) - .5], order=o, mode="nearest")
        ins = shapely.contains_xy(shapely.make_valid(shapely.Polygon(f["ring"])), X, Y)
        if ins.mean() < .6: continue
        gnd = at(1, g["gnd"], 1); h = at(2, hh, 1) - gnd[ins].min(); w = ins * (at(1, g["leaf"], 1) < .3)
        if w.mean() < .5 or np.median(h[w > 0]) < 2.5 or h[w > 0].max() > 40: continue
        H.append(h); W.append(w); A.append(size.prod()); I.append(f["id"])
    return (np.array(H, "f4"), np.array(W, "f4"), np.array(A, "f4"), np.array(I)) if H else None


def houses():
    from pyproj import Transformer
    tf = Transformer.from_crs(4326, 32610, always_xy=True); tests = []
    for la, lo in TEST.values(): x, y = tf.transform(lo, la); tests.append((x - X0, y - Y0))
    far = [q for q in squares() if min(np.hypot((q[0] + .5) * SQ - x, (q[1] + .5) * SQ - y) for x, y in tests) > 800]
    pick = [far[k] for k in np.random.default_rng(3).choice(len(far), 48, replace=False)]; out = {}
    with ProcessPoolExecutor(8) as ex:
        for name, boxes in (("learn", [np.array([i * SQ, j * SQ, (i + 1) * SQ, (j + 1) * SQ], float) for i, j in pick]), ("test", [np.array([x - 250, y - 250, x + 250, y + 250]) for x, y in tests])):
            got = [r for r in ex.map(cut, boxes) if r]
            for k, n in enumerate("HWAI"): out[f"{name}_{n}"] = np.concatenate([r[k] for r in got])
            print(name, len(out[f"{name}_H"]), "houses")
    np.savez(FILE, **out)


# ---- formulas: nested tuples
U, V = np.meshgrid(UV, UV, indexing="ij")
TWO = {"min": np.minimum, "max": np.maximum, "+": np.add, "-": np.subtract, "*": np.multiply}
ONE = {"abs": np.abs, "step": lambda x: (x > 0).astype("f4"), "fold": lambda x: np.minimum(x, 1 - x), "root": lambda x: np.sqrt(np.abs(x)), "sq": np.square}


def run(f):
    if f[0] == "u": return U
    if f[0] == "v": return V
    if f[0] == "c": return np.full((M, M), f[1])
    return ONE[f[0]](run(f[1])) if f[0] in ONE else TWO[f[0]](run(f[1]), run(f[2]))


def size(f): return 1 + sum(size(k) for k in f[1:] if isinstance(k, tuple))
def text(f): return f[0] if f[0] in "uv" else f"{f[1]:g}" if f[0] == "c" else f"{f[0]}({text(f[1])})" if f[0] in ONE else f"{f[0]}({text(f[1])}, {text(f[2])})" if f[0] in ("min", "max") else f"({text(f[1])} {f[0]} {text(f[2])})"


def rand(r, d):
    if d == 0 or r.random() < .2: k = r.random(); return ("u",) if k < .35 else ("v",) if k < .7 else ("c", round(r.integers(1, 20) / 20, 2))
    if r.random() < .45: return (str(r.choice(list(ONE))), rand(r, d - 1))
    return (str(r.choice(list(TWO))), rand(r, d - 1), rand(r, d - 1))


def spots(f, at=()):
    yield at, f
    for i, k in enumerate(f[1:], 1):
        if isinstance(k, tuple): yield from spots(k, at + (i,))


def put(f, at, new): return new if not at else f[:at[0]] + (put(f[at[0]], at[1:], new),) + f[at[0] + 1:]


def child(r, a, b):
    """A changed copy: swap in a part of another formula, a new random part, a nudged number, or wrap it in an operation."""
    s = list(spots(a)); at, old = s[r.integers(len(s))]; k = r.random()
    if k < .35: t = list(spots(b)); return put(a, at, t[r.integers(len(t))][1])
    if k < .6: return put(a, at, rand(r, 2))
    if k < .85:
        c = [q for q in s if q[1][0] == "c"]
        if c: at, old = c[r.integers(len(c))]; return put(a, at, ("c", round(float(np.clip(old[1] + r.normal() * .1, 0, 1)), 2)))
    return put(a, at, (str(r.choice(list(TWO))), old, rand(r, 1)) if r.random() < .6 else (str(r.choice(list(ONE))), old))


def turns(s): return [q for t in (s, s.T) for q in (t, t[::-1], t[:, ::-1], t[::-1, ::-1])]


class Class:
    """The houses that a formula is graded on."""
    def __init__(self, H, W, A):
        self.n = len(H); self.H = np.minimum(H, 60).reshape(self.n, -1); self.W = W.reshape(self.n, -1); self.A = A
        self.w = self.W.sum(1); self.WH = self.W * self.H; self.h1 = self.WH.sum(1); self.h2 = (self.WH * self.H).sum(1)
        self.flat = self.h2 - self.h1 ** 2 / self.w; self.best = self.flat.copy()   # squared error of a flat box

    def errors(self, S):
        """S: cells x shapes -> squared error left for each house and shape, a and b solved."""
        s1, s2, sh = self.W @ S, self.W @ (S * S), self.WH @ S; w, h1 = self.w[:, None], self.h1[:, None]
        q = np.maximum(s2 - s1 ** 2 / w, 1e-3 * w); return self.flat[:, None] - np.maximum(0, sh - s1 * h1 / w) ** 2 / q   # b >= 0; its mirror image is its own shape

    def gain(self, S, turned=8):
        """How much the total error falls if this shape joins the box. Measured per cell and softened, so a few odd houses do not decide."""
        soft = lambda e: np.sqrt(np.maximum(e, 0) / self.w[:, None]); e = self.errors(S).reshape(self.n, -1, turned).min(2); return np.maximum(0, soft(self.best[:, None]) - soft(e)).mean(0)

    def add(self, s): self.best = np.minimum(self.best, self.errors(np.stack([t.ravel() for t in turns(s)], 1).astype("f4")).min(1))
    def mark(self): return float(np.sqrt(np.maximum(self.best, 0) / self.w).mean())


def batch(fs):
    out, ok = [], []
    with np.errstate(all="ignore"):
        for f in fs:
            s = np.asarray(run(f), "f4"); ptp = np.ptp(s) if np.isfinite(s).all() else 0
            if not 1e-3 < ptp < 1e3: ok.append(False); out += [np.zeros(M * M, "f4")] * 8; continue
            ok.append(True); out += [t.ravel() for t in turns((s - s.min()) / ptp)]
    return np.stack(out, 1), np.array(ok)


def inner(z, part, pick=slice(None)):
    """Houses without the cells at the edge of the outline: there the measured height is a blur of roof and yard, and the breeding would learn that blur."""
    H, W, A = (z[f"{part}_{c}"][pick] for c in "HWA"); W = W * np.stack([nd.binary_erosion(x > 0, np.ones((3, 3))) for x in W]); ok = W.sum((1, 2)) > 20; return Class(H[ok], W[ok], A[ok])


def evolve(secs=20, shapes=12):
    z = np.load(FILE); r = np.random.default_rng(0); n = len(z["learn_H"]); k = r.permutation(n); pick = k[:1500]; L, T = inner(z, "learn", pick), inner(z, "test")
    print(f"{n} houses to learn from ({len(pick)} used for breeding), {T.n} test houses. Flat boxes: {L.mark():.3f} m off, test {T.mark():.3f} m"); book, tried = [], 0
    for i in range(shapes):
        pop = [rand(r, 3) for _ in range(400)] + [b for b, _ in book]; seen = {}; t0 = time.time()
        while time.time() - t0 < secs:
            new = [f for f in dict.fromkeys(pop) if f not in seen and size(f) <= 22]
            for q in range(0, len(new), 200):
                S, ok = batch(new[q:q + 200]); g = np.where(ok, L.gain(S), 0); tried += len(ok)
                for f, x in zip(new[q:q + 200], g): seen[f] = float(x) - 1e-4 * size(f)   # a longer formula has to earn it
            top = sorted(seen, key=seen.get, reverse=True)[:120]; pop = [child(r, top[int(len(top) * r.random() ** 2)], top[r.integers(len(top))]) for _ in range(500)] + [rand(r, 3) for _ in range(60)]
        f = max(seen, key=seen.get); s = np.asarray(run(f), "f4"); s = (s - s.min()) / np.ptp(s); L.add(s); T.add(s); book.append((f, s)); print(f"{i+1:2} learn {L.mark():.3f}  test {T.mark():.3f} m   {text(f)}", flush=True)
    print(tried, "formulas tried"); json.dump([{"f": f, "text": text(f), "s": s.round(3).tolist()} for f, s in book], open(FILE.with_name("shapes.json"), "w"))
    # the hand-made roof types, on the same test houses and the same terms
    m = lambda a, b: np.minimum(a, b); hand = {"gable": m(U, 1 - U) * 2, "hip": m(m(U, 1 - U), m(V, 1 - V)) * 2, "slope": U}; B = inner(z, "test")
    for s in hand.values(): B.add(s.astype("f4"))
    print(f"hand-made gable, hip and slope: test {B.mark():.3f} m")


def compare(run_name):
    """Learned shapes against the cut-and-fit recipes on the same test houses: bytes for the shape alone (place, angle and size cost the same for both)."""
    import brotli
    from city import OUT
    from fit import S, prune, shape
    from pack import pack
    z = np.load(FILE); T = Class(*(z[f"test_{c}"] for c in "HWA")); G = Class(T.H.reshape(-1, M, M), np.stack([nd.binary_erosion(x.reshape(M, M) > 0, np.ones((3, 3))) for x in T.W]) * T.W.reshape(-1, M, M) + 1e-6, T.A); row = {int(i): k for k, i in enumerate(z["test_I"])}; raw = {}
    for f in (OUT / run_name).glob("*.json"):
        for t in json.loads(f.read_text())["programs"]:
            if t["id"] in row and "tree" in t: raw[t["id"]] = t
    ids = sorted(raw); k = np.array([row[i] for i in ids]); w = T.w[k]; mark = lambda e: np.sqrt(np.maximum(e, 0) / w); print(len(ids), "test houses that both have")

    def draw(t, n):
        o = np.zeros((M, M)); sz = np.array(t["n"]) * S; X, Y = UV * sz[0] / S, UV * sz[1] / S
        def walk(n):
            if "k" in n: walk(n["k"][0]); walk(n["k"][1]); return
            a0, a1, b0, b1 = n["r"]; i, j = np.where((X >= a0) & (X < a1))[0], np.where((Y >= b0) & (Y < b1))[0]
            if n["t"]:
                for p in i:
                    for q in j: o[p, q] = n["a"] + n["b"] * shape(n["t"], (X[p] - a0) / (a1 - a0), (Y[q] - b0) / (b1 - b0), (a1 - a0) * S, (b1 - b0) * S)
        walk(n); return o.ravel()

    def body(trees):
        b = pack([{**t, "lo2": (0, 0)} for t in trees], True); n = int.from_bytes(b[:4], "little"); return len(brotli.compress(b[4 + n:], quality=11)) / len(trees)
    H, W = T.H[k], T.W[k]; core = np.stack([nd.binary_erosion(x.reshape(M, M) > 0, np.ones((3, 3))).ravel() for x in W]); keep = core.sum(1) > 20

    def marks(D):
        """Two yardsticks (typical squared error, share of roof within 0.5 m), on all cells and without the cells at the edge of the outline."""
        e = np.abs(H - D); r = []
        for w in (W, W * core): ok = keep & (w.sum(1) > 0); n = w[ok].sum(1); r += [np.sqrt((w[ok] * e[ok] ** 2).sum(1) / n).mean(), ((w[ok] * (e[ok] < .5)).sum(1) / n).mean()]
        return "all cells {:.2f} m, {:.1%} within 0.5 m | without edges {:.2f} m, {:.1%}".format(*r)

    def solve(Sx, pick, robust):
        """a and b for the chosen shape of each house; robust: solved again while ignoring cells that are far off."""
        X = Sx[:, pick].T; w = W.astype("f8")
        for _ in range(8 if robust else 1):
            n = w.sum(1) + 1e-9; mx, mh = (w * X).sum(1) / n, (w * H).sum(1) / n; b = np.maximum(0, (w * (X - mx[:, None]) * (H - mh[:, None])).sum(1) / ((w * (X - mx[:, None]) ** 2).sum(1) + 1e-3 * n)); a = np.round((mh - b * mx) * 5) / 5; b = np.round(b * 5) / 5; D = a[:, None] + b[:, None] * X; w = W / (1 + ((H - D) / .5) ** 2) ** 2
        return D, len(brotli.compress(np.concatenate([pick.astype('u1'), *(a * 5).round().astype('<i2').view('u1').reshape(-1, 2).T, (b * 5).round().clip(0, 255).astype('u1')]).tobytes(), quality=11)) / len(pick)
    for price in (20, 8, 4, 2, 1, .25):
        ts = [{**raw[i], "tree": prune(raw[i]["tree"], price)[1]} for i in ids]; print(f"recipes, price {price:<5} {body(ts):5.1f} bytes  {marks(np.stack([draw(t, t['tree']) for t in ts]))}")
    book = [np.array(b["s"], "f4") for b in json.load(open(FILE.with_name("shapes.json")))]; m = np.minimum; hand = [m(U, 1 - U) * 2, m(m(U, 1 - U), m(V, 1 - V)) * 2, U]
    for name, bk in (("hand-made", hand), ("learned", book[:3]), ("learned", book)):
        Sx = np.stack([q.ravel() for s in bk for q in turns(s.astype("f4"))], 1); best = G.errors(Sx)[k].argmin(1)
        for robust in (False, True): D, size_ = solve(Sx, best, robust); print(f"{name}, {len(bk):2} shapes{', robust' if robust else '        '} {size_:5.1f} bytes  {marks(D)}")


if __name__ == "__main__":
    houses() if sys.argv[1] == "houses" else compare(sys.argv[2]) if sys.argv[1] == "compare" else evolve(*(int(x) for x in sys.argv[2:]))
