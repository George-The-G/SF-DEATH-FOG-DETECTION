"""Spike: what would a dictionary of whole houses save? Sizes of the packed streams of a city run, exact copies, and near copies.

  python spikes/pointcloud/share.py [run]

Near copy: the same cuts and roof types, every cut and size within 1 m, every height within 0.5 m, also mirrored. The saving counts one byte or two for "same as house n"
plus the bytes for place, angle and foot height, which every house needs anyway. No correction is counted, so it is an upper limit.
"""
import json
import struct
import sys
from collections import Counter
from concurrent.futures import ProcessPoolExecutor

import brotli
import numpy as np

from city import OUT, PRICE
from pack import at_price, pack


def flat(n, r=None):
    """Recipe as text of its form, and its numbers: cuts in cells, heights in 0.5 m."""
    if "k" in n:
        ks = [flat(k) for k in n["k"]]; return f"{n['x']}({ks[0][0]}{ks[1][0]})", [n["p"] - n["r"][0 if n["x"] == 0 else 2], *ks[0][1], *ks[1][1]], ["c", *ks[0][2], *ks[1][2]]
    return str(n["t"]), [n["a"], n["b"]] if n["t"] > 1 else [n["a"]] if n["t"] else [], ["h"] * (2 if n["t"] > 1 else 1 if n["t"] else 0)


def read(f):
    d = json.loads(f.read_text()); T = at_price(d["programs"], PRICE); out = []
    for t in T:
        s, v, k = flat(t["tree"]); v = np.array([*t["n"], *v], float); k = ["c", "c", *k]; exact = (s, *v.round(1)); near = (s, *[round(a / 2) if q == "c" else round(a) for a, q in zip(v, k)]); out.append((exact, near, len(v)))
    return pack(T, True), out


if __name__ == "__main__":
    run = sys.argv[1] if len(sys.argv) > 1 else "city2"; streams = [b""] * 5; H = []
    with ProcessPoolExecutor(6) as ex:
        for p, o in ex.map(read, sorted((OUT / run).glob("*_*.json")), chunksize=8):
            i = 0; H += o
            for k in range(5): n = struct.unpack_from("<I", p, i)[0]; streams[k] += p[i + 4:i + 4 + n]; i += 4 + n
    z = [len(brotli.compress(s, quality=11, lgwin=24)) for s in streams]; n = len(H); names = ("places, angle, size, foot", "roof types", "cuts", "heights", "rises")
    print(f"{n:,} houses, {sum(z) / 1e6:.2f} MB, {sum(z) / n:.1f} bytes each:", ", ".join(f"{a} {b / n:.2f}" for a, b in zip(names, z)))
    for what, k in (("exact", 0), ("near", 1)):
        c = Counter(h[k] for h in H); again = sum(v for v in c.values() if v > 1); kinds = sum(v > 1 for v in c.values()); one = [h for h in H if h[2] <= 3]
        print(f"{what} copies: {again / n:.1%} of the houses share a recipe with another one, {kinds:,} shared recipes; of the houses with more than one roof piece: {sum(c[h[k]] > 1 for h in H if h[2] > 4) / max(1, sum(h[2] > 4 for h in H)):.1%}")
    body = sum(z[1:]); size = sum(h[2] for h in H); c = Counter(h[1] for h in H); numbers = sum(h[2] for h in H) - 2 * n; saved = sum((h[2] - 2) for h in H if c[h[1]] > 1) - sum(k[0] != "" and (len(k) - 3) for k, v in c.items() if v > 1); ref = sum(v for v in c.values() if v > 1) * np.log2(max(2, sum(v > 1 for v in c.values()))) / 8 * .8
    print(f"upper limit of the saving: {(body * saved / numbers - ref) / 1e6:.2f} MB of {sum(z) / 1e6:.2f}")
