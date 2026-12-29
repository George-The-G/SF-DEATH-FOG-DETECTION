"""Spike: the ground of the whole city from the laser survey, in cells of half a meter near its streets, for street_heights.py and city_near.py.

    python spikes/pointcloud/city_points.py <folder> [--over widths] [--depth 8] [--humps footprints.json]

The full survey is some 60 GB. Down to octree depth 8 it has a point every 0.64 m, an even selection of the whole, and is about 8 GB; it passes through and only the ground is kept: per cell the middle height of its points and their number,
in blocks of BLOCK cells (blocks.json: name of the block -> its place in means.npy and counts.npy). Scene metres, x east and z south, from the origin.
"""
import argparse
import concurrent.futures as cf
import io
import json
import sys
import tempfile
import time
from pathlib import Path

import numpy as np
from scipy import ndimage as nd

sys.path[:0] = [str(Path(__file__).resolve().parent), str(Path(__file__).resolve().parents[2])]
from photo import EPSG, SURVEY, X0, Y0  # noqa: E402

CELL, BLOCK, REACH, LEAST = .5, 512, 48., 6   # m; cells to a side of a block (256 m); m from the middle of a street; points a height needs
M = CELL * BLOCK


class Ground:
    """What main() wrote. at(x, z): middle height of the ground within about 1.25 m (nan: fewer than LEAST points)."""
    def __init__(self, folder):
        folder = Path(folder); self.mean, self.count = np.load(folder / "means.npy", mmap_mode="r"), np.load(folder / "counts.npy", mmap_mode="r"); self.look = np.full((400, 400), -1)
        self.names, self.folder, self.even = {}, folder, None
        for k, n in json.loads((folder / "blocks.json").read_text()).items(): i, j = map(int, k.split(",")); self.look[i + 200, j + 200] = n; self.names[n] = i, j

    def cells(self, i, j):
        """Mean height (0 where none) and number of points of cells"""
        bi, bj = i // BLOCK, j // BLOCK; k = self.look[np.clip(bi + 200, 0, 399), np.clip(bj + 200, 0, 399)]; q = (j - bj * BLOCK) * BLOCK + i - bi * BLOCK; n = np.where(k >= 0, self.count[k, q], 0).astype(float); return np.where(n > 0, np.nan_to_num(self.mean[k, q]), 0.), n

    def smooth(self, n):
        """One block: at the middle of each cell the mean of the points in the 2.5 m square round it"""
        i, j = self.names[n]; a, b = np.meshgrid(np.arange(i * BLOCK - 2, (i + 1) * BLOCK + 2), np.arange(j * BLOCK - 2, (j + 1) * BLOCK + 2)); y, c = self.cells(a, b); f = lambda v: nd.uniform_filter(v, 5, mode="constant")[2:-2, 2:-2] * 25; m = f(c); return np.where(m > LEAST - .5, f(y * c) / np.maximum(m, 1e-9), np.nan).astype("f4").ravel()

    def at(self, x, z):
        if self.even is None: self.even = np.load(self.folder / "smooth.npy", mmap_mode="r")
        x, z = np.asarray(x, float) / CELL - .5, np.asarray(z, float) / CELL - .5; i, j = np.floor(x).astype(np.int64), np.floor(z).astype(np.int64); u, v = x - i, z - j; I, J = np.stack([i, i + 1, i, i + 1]), np.stack([j, j, j + 1, j + 1]); bi, bj = I // BLOCK, J // BLOCK
        k = self.look[np.minimum(np.maximum(bi + 200, 0), 399), np.minimum(np.maximum(bj + 200, 0), 399)]; y = np.where(k >= 0, self.even[k, (J - bj * BLOCK) * BLOCK + I - bi * BLOCK], np.nan); return (y[0] * (1 - u) + y[1] * u) * (1 - v) + (y[2] * (1 - u) + y[3] * u) * v


def tiles(depth, blocks):
    """Files of the survey down to this depth that touch one of the blocks."""
    from pyproj import Transformer
    from tools.tracks.pavement import _get

    root = json.loads(_get(f"{SURVEY}/ept.json"))["bounds"]; sizes, todo = {}, ["0-0-0-0"]
    with cf.ThreadPoolExecutor(16) as pool:
        while todo:
            more = []
            for page in pool.map(lambda k: json.loads(_get(f"{SURVEY}/ept-hierarchy/{k}.json")), todo):
                for k, n in page.items():
                    if int(k.split("-")[0]) > depth: continue
                    if n == -1: more.append(k)
                    elif n > 0: sizes[k] = n
            todo = more
    K = np.array([[int(v) for v in k.split("-")] for k in sizes]); side = (root[3] - root[0]) / 2.0 ** K[:, 0]; back = Transformer.from_crs(3857, EPSG, always_xy=True)
    cx, cy = root[0] + (K[:, 1] + .5) * side, root[1] + (K[:, 2] + .5) * side; ux, uy = back.transform(cx, cy); x, z, r = ux - X0, Y0 - uy, side * .5   # a metre on the web map is .79 m here, so .5 of it is enough for the turned square
    have = np.zeros((400, 400), bool); have[tuple((np.array(list(blocks)) + 200).T)] = True; keep = []
    for k, a, b, q in zip(sizes, x, z, r):
        i0, i1, j0, j1 = (int(np.clip(np.floor(v / M) + 200, 0, 399)) for v in (a - q, a + q, b - q, b + q))
        if have[i0:i1 + 1, j0:j1 + 1].any(): keep.append(k)
    return keep, sum(sizes[k] for k in keep)


def read(keys):
    """Ground points of some files -> cells (as one number), sum of heights, how many"""
    import laspy
    from pyproj import Transformer
    from tools.tracks.pavement import _get

    back = Transformer.from_crs(3857, EPSG, always_xy=True); out = []
    with cf.ThreadPoolExecutor(8) as pool:
        for raw in pool.map(lambda k: _get(f"{SURVEY}/ept-data/{k}.laz"), keys):
            las = laspy.read(io.BytesIO(raw)); g = np.asarray(las.classification) == 2
            if not g.any(): continue
            ux, uy = back.transform(np.asarray(las.x)[g], np.asarray(las.y)[g]); i, j = np.floor((ux - X0) / CELL).astype(np.int64) + 2 ** 20, np.floor((Y0 - uy) / CELL).astype(np.int64) + 2 ** 20
            out.append((i << 32 | j, np.asarray(las.z)[g]))
    if not out: return np.zeros(0, np.int64), np.zeros(0, "f4"), np.zeros(0, "u2")
    c, y = np.concatenate([o[0] for o in out]), np.concatenate([o[1] for o in out]); u, back_to = np.unique(c, return_inverse=True)
    return u, np.bincount(back_to, y).astype("f4"), np.bincount(back_to).astype("u2")


def _some(q):
    folder, ns = q; g = Ground(folder); out = np.load(g.folder / "smooth.npy", mmap_mode="r+")
    for n in ns: out[n] = g.smooth(n)
    out.flush()


def even_out(folder):
    """smooth.npy: the height that at() reads, for all blocks"""
    N = len(Ground(folder).names); np.lib.format.open_memmap(Path(folder) / "smooth.npy", "w+", "f4", (N, BLOCK * BLOCK)).flush()
    with cf.ProcessPoolExecutor(4) as pool: list(pool.map(_some, [(folder, range(a, min(a + 32, N))) for a in range(0, N, 32)]))


def leave_out(folder, places, more=1.75):
    """No height inside footprints [x, z, direction, half length, half width] and `more` m round them: what stands there is a shape of its own (speed humps), and a street runs straight on."""
    g = Ground(folder); even = np.load(g.folder / "smooth.npy", mmap_mode="r+")
    for x, z, a, l, w in places:
        r = np.hypot(l + more, w + more); i, j = np.meshgrid(np.arange(int((x - r) / CELL), int((x + r) / CELL) + 2), np.arange(int((z - r) / CELL) - 1, int((z + r) / CELL) + 1)); u, v = (i + .5) * CELL - x, (j + .5) * CELL - z; ok = (np.abs(u * np.cos(a) + v * np.sin(a)) < l + more) & (np.abs(v * np.cos(a) - u * np.sin(a)) < w + more); i, j = i[ok], j[ok]; bi, bj = i // BLOCK, j // BLOCK; k = g.look[bi + 200, bj + 200]; s = k >= 0; even[k[s], ((j - bj * BLOCK) * BLOCK + i - bi * BLOCK)[s]] = np.nan
    even.flush()


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("out", type=Path); ap.add_argument("--over", default="widths"); ap.add_argument("--depth", type=int, default=8); ap.add_argument("--humps", type=Path, help="footprints to leave out"); a = ap.parse_args(); a.out.mkdir(parents=True, exist_ok=True); t0 = time.time()
    from photo import city_now
    with tempfile.TemporaryDirectory() as tmp: now = city_now(a.over, (-2e4, -2e4, 4e4, 2e4), Path(tmp))
    P = np.concatenate([np.array([s["node"][:2]] if "node" in s else s["pts"])[:, :2] for s in now["streets"]]); d = np.array([(u, v) for u in (-REACH, 0, REACH) for v in (-REACH, 0, REACH)])
    blocks = {tuple(k): n for n, k in enumerate(np.unique(np.floor((P[:, None] + d).reshape(-1, 2) / M).astype(int), axis=0).tolist())}
    keys, n = tiles(a.depth, blocks); print(f"{len(blocks)} blocks, {len(keys)} files, {n / 1e6:.0f} million points", flush=True)
    total, count = np.zeros((len(blocks), BLOCK * BLOCK), "f4"), np.zeros((len(blocks), BLOCK * BLOCK), "u2"); look = np.full((400, 400), -1); look[tuple((np.array(list(blocks)) + 200).T)] = list(blocks.values()); done = 0; groups = [keys[i:i + 48] for i in range(0, len(keys), 48)]
    with cf.ProcessPoolExecutor(4) as pool:
        waiting = set(); left = iter(groups)
        while True:
            while len(waiting) < 12 and (g := next(left, None)) is not None: waiting.add(pool.submit(read, g))
            if not waiting: break
            ready, waiting = cf.wait(waiting, return_when=cf.FIRST_COMPLETED)
            for f in ready:
                u, s, c = f.result(); i, j = (u >> 32) - 2 ** 20, (u & 0xffffffff) - 2 ** 20; bi, bj = i // BLOCK, j // BLOCK; k = look[np.clip(bi + 200, 0, 399), np.clip(bj + 200, 0, 399)]; ok = k >= 0; k, at = k[ok], ((j - bj * BLOCK) * BLOCK + i - bi * BLOCK)[ok]
                total[k, at] += s[ok]; count[k, at] += c[ok]; done += 1
                if done % 50 == 0: print(f"{done}/{len(groups)} {time.time() - t0:.0f} s", flush=True)
    np.save(a.out / "means.npy", np.where(count, total / np.maximum(count, 1), np.nan).astype("f4")); np.save(a.out / "counts.npy", np.minimum(count, 255).astype("u1")); (a.out / "blocks.json").write_text(json.dumps({f"{i},{j}": n for (i, j), n in blocks.items()})); even_out(a.out); a.humps and leave_out(a.out, json.loads(a.humps.read_text())); print("ground in", round(float((count > 0).mean()), 3), "of the cells", f"{time.time() - t0:.0f} s")


if __name__ == "__main__": main()
