"""Spike: the ground beside every street of San Francisco from the laser survey, for a variant whose streets follow it already.

    python spikes/pointcloud/city_near.py <out> --over <variant> --points <folder of city_points.py> [--error 0.5] [--stairs /mnt/project-files/sidewalks/stairs-survey.json]

The same step as on the generated roads (tools/tracks/near.py), a piece of TILE m at a time: 10 m cells are divided where the city's own ground is more than --error m off. Freeways on the ground are laid on the city's ground (city/laser_roads.js), so it stays as it is round them.
out: the file NEAR of a variant, before gzip, as "DFN3": cells bring their own corners, as most of the city has only a 20 m ground.
"""
import argparse
import concurrent.futures as cf
import json
import subprocess
import sys
import tempfile
import time
from pathlib import Path

import numpy as np
from scipy import ndimage as nd
from scipy.spatial import cKDTree

HERE = Path(__file__).resolve().parent; sys.path[:0] = [str(HERE), str(HERE.parents[1])]
from city_points import CELL as DOT, Ground  # noqa: E402
from photo import BESIDE, _whole, city_now, near  # noqa: E402

C, P, STEP = near.CELL_M, near.PARTS, near.STEP_M
TILE, ROUND = 640., 80.   # m: one piece, and what it sees of its neighbours
FRONT_M, BEHIND_M = 18., 1.5   # to this far from the middle of a street --error holds; the yards behind the houses may be this much off
HIDDEN_M, DEEP = 2., .35    # under the pavement and this much of the sidewalk beside it the ground lies this much lower than it could
FEW = 5                    # of the 81 points of a cell
NOTHING_M = 80             # with no survey point this far around (outside the city's border) today's ground counts, and only gives way to the streets
STAIRS_M = .3             # m the ground may be off under a public stairway
G = {}


def base_at(x, z):
    """The city's ground as the game reads it: the finer pieces first (world/terrain.js patchwork)."""
    out = np.full(np.shape(x), np.nan)
    for x0, z0, c, h in G["ground"]:
        fx, fz = (x - x0) / c, (z - z0) / c; ok = np.isnan(out) & (fx >= 0) & (fz >= 0) & (fx <= h.shape[1] - 1) & (fz <= h.shape[0] - 1); i, j = np.clip(np.floor(fx).astype(int), 0, h.shape[1] - 2), np.clip(np.floor(fz).astype(int), 0, h.shape[0] - 2)
        out = np.where(ok, near.triangle(h[j, i], h[j, i + 1], h[j + 1, i], h[j + 1, i + 1], fx - i, fz - j), out)
    return out


def freeways(over):
    """Points on the freeways that lie on the ground: x, z, half width."""
    js = f"""import {{ readFileSync }} from 'node:fs'; import {{ gunzipSync }} from 'node:zlib'; import {{ parseRoads }} from '{(near.ROOT / 'site/v3/city/laser_roads.js').as_uri()}'; import {{ SETS }} from '{(near.ROOT / 'site/v3/city/sets.js').as_uri()}';
const S = '{near.ROOT}/site/v3/', F = SETS['{over}'] || JSON.parse(readFileSync(S + 'lasercity/try/{over}.json')), b = gunzipSync(readFileSync(S + F.ROADS)); console.log(JSON.stringify(parseRoads(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)).filter((r) => r.ground && !r.foot).map((r) => r.s.map((s) => s.slice(0, 5)))));"""
    out = []
    for s in json.loads(subprocess.run(["node", "--input-type=module", "-e", js], check=True, capture_output=True, text=True).stdout):
        s = np.array(s); t = np.r_[0, np.cumsum(np.hypot(*np.diff(s[:, :2], axis=0).T))]; at = np.linspace(0, t[-1], max(2, int(t[-1] / 3))); out.append(np.column_stack([np.interp(at, t, s[:, 0]), -np.interp(at, t, s[:, 1]), np.interp(at, t, np.abs(s[:, 3:5]).max(1))]))
    return np.concatenate(out)


_folds = near.folds


def folds(xz, q, tan, hw, d):
    """near.folds(), which takes most of the time, only for a street that turns enough for its two arms to cover the same ground."""
    a = np.unwrap(np.arctan2(tan[:, 1], tan[:, 0])); return _folds(xz, q, tan, hw, d) if np.ptp(a) > 1.2 else np.full(len(xz), np.inf)


def by_parts(X, Z, H, streets, n=48):
    """near.beside_roads() a small piece at a time, each with only the streets it can touch"""
    out = np.empty(X.shape), np.empty(X.shape); B = np.array([(*(p.min(0) - r), *(p.max(0) + r)) for s in streets for p, r in [(np.array([s["node"][:2]] if "node" in s else s["pts"])[:, :2], (s["r"] if "node" in s else s["hw"]) + 14.5)]]).reshape(-1, 4)
    for j in range(0, X.shape[0], n):
        for i in range(0, X.shape[1], n):
            w = np.s_[j:j + n, i:i + n]; x, z = X[w], Z[w]; k = np.flatnonzero((B[:, 0] < x.max()) & (B[:, 2] > x.min()) & (B[:, 1] < z.max()) & (B[:, 3] > z.min())); out[0][w], out[1][w] = _whole(x, z, H[w], [streets[q] for q in k])
    return out


def piece(ij):
    """One tile -> its place in 10 m cells, heights, cap, which cells the survey reaches; None without a street"""
    near.EDGE_M, near.RISE_M = BESIDE; near.folds, near.beside_roads, near.turnouts = folds, by_parts, lambda *_a, **_k: []; lo = np.array(ij) * TILE; hi = lo + TILE; a, b = lo - ROUND, hi + ROUND; B = G["boxes"]
    k = np.flatnonzero((B[:, 0] < b[0]) & (B[:, 2] > a[0]) & (B[:, 1] < b[1]) & (B[:, 3] > a[1])); streets = [G["streets"][q] for q in k]; lines = []
    for s in streets:
        if "node" in s or s["tunnel"]: continue
        p = near.resample(np.array(s["pts"])[:, :2], 4.0)[1]; p = p[((p > lo - 48) & (p < hi + 48)).all(1)]
        if len(p): lines.append(np.repeat(p, 2, 0) if len(p) == 1 else p)
    lines += [q for p in G["stairs"] if len(q := p[((p > lo - 48) & (p < hi + 48)).all(1)]) > 1]
    if not lines: return None
    i, j = np.meshgrid(np.arange(int(a[0] / DOT), int(b[0] / DOT)), np.arange(int(a[1] / DOT), int(b[1] / DOT))); y, n = G["points"].cells(i, j); ok = n > 0; x, z, y = (i[ok] + .5) * DOT, (j[ok] + .5) * DOT, y[ok]
    empty = nd.uniform_filter(ok[::4, ::4].astype("f4"), round(NOTHING_M / DOT / 4), mode="nearest") <= 0; u, v = ((q[::4, ::4][empty] + .5) * DOT for q in (i, j)); w = base_at(u, v); got = np.isfinite(w); x, z, y = (np.append(q, o[got]) for q, o in ((x, u), (z, v), (y, w)))
    if not len(x): return None
    F = G["free"]; F = F[((F[:, :2] > a - 40) & (F[:, :2] < b + 40)).all(1)]
    if len(F): d, q = cKDTree(F[:, :2]).query(np.column_stack([x, z]), distance_upper_bound=40); off = ~(np.isfinite(d) & (d < F[np.minimum(q, len(F) - 1), 2] + 3)); x, z, y = x[off], z[off], y[off]
    if not len(x): return None
    near.resample, keep = (lambda r, s: (None, r)), near.resample     # the lines are points 4 m apart already, some of them in pieces
    try: g = near.build_ground(np.column_stack([x, z, y]), lines, streets, base_at)
    finally: near.resample = keep
    i0, j0 = round(g["x"][0] / C), round(g["z"][0] / C); u0, v0, w = round(lo[0] / C), round(lo[1] / C), round(TILE / C); H, cap, reach = np.full((w * P + 1, w * P + 1), np.nan, "f4"), np.full((w * P + 1, w * P + 1), np.inf, "f4"), np.zeros((w, w), bool); nz, nx = g["near"].shape
    a0, a1, b0, b1 = max(u0, i0), min(u0 + w, i0 + nx), max(v0, j0), min(v0 + w, j0 + nz)
    if a0 >= a1 or b0 >= b1: return None
    to, of = np.s_[(b0 - v0) * P:(b1 - v0) * P + 1, (a0 - u0) * P:(a1 - u0) * P + 1], np.s_[(b0 - j0) * P:(b1 - j0) * P + 1, (a0 - i0) * P:(a1 - i0) * P + 1]; H[to], cap[to] = g["H"][of], g["cap"][of]; reach[b0 - v0:b1 - v0, a0 - u0:a1 - u0] = g["near"][b0 - j0:b1 - j0, a0 - i0:a1 - i0]
    seen = np.zeros(H.shape, bool); seen[to] = np.isfinite(g["survey"][of]); return u0, v0, H, cap, seen, reach & np.isfinite(H[:-1:P, :-1:P])


def off(d, error):
    """Is a cell too far off? A few points may be, up to three times as far: a light well, a garage ramp, a car the survey took for ground."""
    return ((d > error[:, None, None]).sum((1, 2)) > FEW) | (d.max((1, 2)) > 3 * error)


def choose(H, cap, seen, cells, error):
    """near.choose_parts(), but only what the survey saw counts: under a house nobody sees whether the ground is right, and that is half of a city."""
    jj, ii = np.nonzero(cells); k = np.arange(P + 1); got = np.zeros(len(jj), int)
    for s in range(0, len(jj), 20000):
        j, i = jj[s:s + 20000, None, None] * P + k[None, :, None], ii[s:s + 20000, None, None] * P + k[None, None, :]; b, c, w = H[j, i], cap[j, i], seen[j, i]; q = np.zeros(len(b), int)
        for n in (8, 4, 2, 1): d = near.drawn(b, n); q[(n == 8) | (~off(np.where(w, np.abs(d - b), 0), error[jj[s:s + 20000], ii[s:s + 20000]]) & ((d - c).max((1, 2)) <= near.UNDER_M * .6))] = n
        got[s:s + 20000] = q
    out = np.zeros(cells.shape, int); out[jj, ii] = got; return out


def under(H, seen, gx, gz):
    """Under the pavement nobody sees the ground: it goes DEEP lower there and its shape does not count, so that a street over a hill needs no fine ground below it."""
    for s in G["streets"]:
        if "node" in s: q, r = np.array([s["node"][:2]]), s["r"] + min(HIDDEN_M, s.get("walk", HIDDEN_M))
        elif s["tunnel"] or s["bridge"]: continue
        else: q, r = near.resample(np.array(s["pts"])[:, :2], 1.5)[1], s["hw"] + min(HIDDEN_M, *s.get("walk", (HIDDEN_M,)))
        a, b = q.min(0) - r, q.max(0) + r; i, j = np.arange(max(0, int((a[0] - gx[0]) / STEP)), min(len(gx), int((b[0] - gx[0]) / STEP) + 2)), np.arange(max(0, int((a[1] - gz[0]) / STEP)), min(len(gz), int((b[1] - gz[0]) / STEP) + 2))
        if not len(i) or not len(j): continue
        X, Z = np.meshgrid(gx[i], gz[j]); on = np.isfinite(cKDTree(q).query(np.column_stack([X.ravel(), Z.ravel()]), distance_upper_bound=r)[0]).reshape(X.shape); J, I = j[0] + np.nonzero(on)[0], i[0] + np.nonzero(on)[1]; new = G["deep"][J, I] == 0; J, I = J[new], I[new]; G["deep"][J, I] = 1; H[J, I] -= DEEP; seen[J, I] = False


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("out", type=Path); ap.add_argument("--over", required=True); ap.add_argument("--points", type=Path, required=True); ap.add_argument("--error", type=float, default=.5); ap.add_argument("--stairs", type=Path, help="what tools/game/stairs_survey.py measured: public stairways are ridden too, the ground under them is fitted to STAIRS_M"); ap.add_argument("--step", type=float, default=near.QUANT_M, help="heights are stored in steps of this"); ap.add_argument("--keep", type=Path, help="folder for the fitted ground, so that another --error takes a minute"); ap.add_argument("--box"); a = ap.parse_args(); t0 = time.time(); near.QUANT_M = a.step
    with tempfile.TemporaryDirectory() as tmp:
        now = city_now(a.over, (0, 0, 1, 1), Path(tmp)); D = Path(tmp) / "game/data"; G["ground"] = [near.read_terrain(D / f"terrain_{n}.bin") for n in ("potrero", "ggh", "city")]; G["streets"] = now["streets"]
    G["free"], G["points"], box = freeways(a.over), Ground(a.points), []; G["stairs"] = [near.resample(np.array(m["p"], float), 1.0)[1] for v in json.loads(a.stairs.read_text()).values() for m in v] if a.stairs else []
    for s in G["streets"]: p = np.array([s["node"][:2]] if "node" in s else s["pts"])[:, :2]; r = (s["r"] if "node" in s else s["hw"]) + 16; box.append((*(p.min(0) - r), *(p.max(0) + r)))
    G["boxes"] = B = np.array(box); lo, hi = np.floor(B[:, :2].min(0) / TILE).astype(int), np.ceil(B[:, 2:].max(0) / TILE).astype(int)
    if a.box: q = np.array([float(v) for v in a.box.split(",")]) / TILE; lo, hi = np.floor(q[:2]).astype(int), np.ceil(q[2:]).astype(int)
    tiles = [(i, j) for i in range(lo[0], hi[0]) for j in range(lo[1], hi[1])]; w = round(TILE / C); nx, nz = (hi - lo) * w; H, cap, seen, reach = np.full((nz * P + 1, nx * P + 1), np.nan, "f4"), np.full((nz * P + 1, nx * P + 1), np.inf, "f4"), np.zeros((nz * P + 1, nx * P + 1), bool), np.zeros((nz, nx), bool)
    kept = a.keep and (a.keep / "reach.npy").exists()
    if kept: H, cap, seen, reach = (np.load(a.keep / f"{n}.npy") for n in ("H", "cap", "seen", "reach"))
    with cf.ProcessPoolExecutor(4) as pool:
        for q in pool.map(piece, [] if kept else tiles, chunksize=2):
            if q is None: continue
            u, v, h, c, e, r = q; u, v = u - lo[0] * w, v - lo[1] * w; at = np.s_[v * P:(v + w) * P + 1, u * P:(u + w) * P + 1]; ok = np.isfinite(h); H[at][ok] = h[ok]; cap[at] = np.minimum(cap[at], c); seen[at] |= e; reach[v:v + w, u:u + w] = r
    if a.keep and not kept: a.keep.mkdir(parents=True, exist_ok=True); [np.save(a.keep / f"{n}.npy", v) for n, v in (("H", H), ("cap", cap), ("seen", seen), ("reach", reach))]
    print(f"{len(tiles)} pieces {time.time() - t0:.0f} s", flush=True)
    x0, z0 = lo * TILE; gx, gz = x0 + np.arange(nx * P + 1) * STEP, z0 + np.arange(nz * P + 1) * STEP; wrong = np.zeros((nz, nx), bool); strict = np.zeros((nz, nx), bool); k = np.arange(P + 1); jj, ii = np.nonzero(reach); G["deep"] = np.zeros(H.shape, "u1"); under(H, seen, gx, gz)
    for p in G["stairs"]: c = np.floor((p[None] + 1.5 * np.array([[-1, -1], [-1, 1], [1, -1], [1, 1]])[:, None] - lo * TILE) / C).astype(int).reshape(-1, 2); c = c[((c >= 0) & (c < (nx, nz))).all(1)]; strict[c[:, 1], c[:, 0]] = True
    most = np.full((nz, nx), max(a.error, BEHIND_M)); on = np.concatenate([near.resample(np.array(s["pts"])[:, :2], 4.0)[1] for s in G["streets"] if "node" not in s and not s["tunnel"]]); k0 = cKDTree(on).query(np.column_stack([gx[ii * P] + C / 2, gz[jj * P] + C / 2]), distance_upper_bound=FRONT_M)[0] < FRONT_M; most[jj[k0], ii[k0]] = a.error; most[strict] = min(a.error, STAIRS_M)
    def block(M, j, i): return M[j[:, None, None] * P + k[None, :, None], i[:, None, None] * P + k[None, None, :]]
    for s in range(0, len(jj), 20000):
        j, i = jj[s:s + 20000], ii[s:s + 20000]; b = block(H, j, i); X, Z = np.broadcast_arrays(gx[i[:, None, None] * P + k[None, None, :]], gz[j[:, None, None] * P + k[None, :, None]]); own = base_at(X, Z); wrong[j, i] = (off(np.where(block(seen, j, i), np.abs(b - own), 0), most[j, i]) | ((own - block(cap, j, i)).max((1, 2)) > near.UNDER_M * .6)) & np.isfinite(b).all((1, 2)) & np.isfinite(own).all((1, 2))
    corner = base_at(*np.meshgrid(gx[::P], gz[::P])); inside = nd.minimum_filter(np.pad(wrong, 1), 2, origin=0)[1:, 1:]; at = H[::P, ::P]; at[~inside] = corner[~inside]; moved = inside & (np.abs(at - corner) > near.QUANT_M / 2)
    parts = choose(H, cap, seen, wrong, most)
    beside = moved[:-1, :-1] | moved[1:, :-1] | moved[:-1, 1:] | moved[1:, 1:]; assert not (beside & ~wrong).any(); parts[(parts == 1) & beside] = 2; parts[parts == 1] = 0
    n = {p: int((parts == p).sum()) for p in (2, 4, 8)}; a.out.write_bytes(near.pack_near({"H": H, "x": gx, "z": gz}, parts, corner)); print(json.dumps({"cells reached": int(reach.sum()), "wrong": int(wrong.sum()), "parts": n, "triangles": 2 * sum(p * p * v for p, v in n.items())}), f"{time.time() - t0:.0f} s")


if __name__ == "__main__": main()
