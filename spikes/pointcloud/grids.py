"""Spike: points -> rasters at 0.25 m. ground (m), top (first returns), solid (last returns, sees through leaves), leaf (share of pulses that split)."""
import sys
from pathlib import Path

import numpy as np
from scipy import ndimage as nd

C = 0.25


def fill(a):
    """Empty cells take the nearest value."""
    bad = ~np.isfinite(a)
    if not bad.any():
        return a
    i = nd.distance_transform_edt(bad, return_distances=False, return_indices=True)
    return a[tuple(i)]


def main(d):
    z = np.load(d / "points.npz")
    xyz, att, box = z["xyz"], z["att"], z["box"]
    n = int(round((box[2] - box[0]) / C))
    ok = (att[:, 0] != 7) & (att[:, 0] != 18)
    xyz, att = xyz[ok], att[ok]
    i = np.clip(((xyz[:, 0] - box[0]) / C).astype(int), 0, n - 1)
    j = np.clip(((xyz[:, 1] - box[1]) / C).astype(int), 0, n - 1)
    c, h = i * n + j, xyz[:, 2]

    def grid(m, how):
        g = np.full(n * n, -np.inf if how is np.maximum else np.inf, "f4")
        how.at(g, c[m], h[m])
        g[~np.isfinite(g)] = np.nan
        return g.reshape(n, n)

    gnd = nd.gaussian_filter(fill(grid(att[:, 0] == 2, np.minimum)), 2)
    top = fill(grid(att[:, 1] == 1, np.maximum))
    solid = fill(grid(att[:, 1] == att[:, 2], np.maximum))
    tot = np.bincount(c, minlength=n * n)
    leaf = nd.uniform_filter(np.bincount(c, att[:, 2] > 1, n * n).reshape(n, n).astype("f4"), 5) / np.maximum(nd.uniform_filter(tot.reshape(n, n).astype("f4"), 5), 1e-3)
    np.savez_compressed(d / "grids.npz", gnd=gnd, top=top, solid=solid, leaf=leaf.astype("f4"), box=box, cell=C)
    print("empty cells", round(float((tot == 0).mean()), 3))


if __name__ == "__main__":
    main(Path(sys.argv[1]))
