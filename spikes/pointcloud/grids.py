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


def make(xyz, att, box):
    """Rasters of one square box."""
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
    solid = np.maximum(solid, np.minimum(nd.grey_closing(solid, 7), top + .5))  # pinholes under 1.5 m wide, from glass and gaps between points
    most = np.repeat(np.repeat(nd.percentile_filter(solid[::2, ::2], 70, size=5), 2, 0), 2, 1)[:n, :n]
    solid = np.where(most > solid + 10, most, solid)  # a low point in the middle of a high roof came in through glass
    tot = np.bincount(c, minlength=n * n); deck = np.zeros(n * n, bool); deck[c[att[:, 0] == 17]] = True
    deck = nd.binary_closing(np.pad(deck.reshape(n, n), 8), iterations=6)[8:-8, 8:-8]
    leaf = nd.uniform_filter(np.bincount(c, att[:, 2] > 1, n * n).reshape(n, n).astype("f4"), 5) / np.maximum(nd.uniform_filter(tot.reshape(n, n).astype("f4"), 5), 1e-3)
    return {"gnd": gnd, "top": top, "solid": solid, "leaf": leaf.astype("f4"), "deck": deck, "seen": tot.reshape(n, n) > 0, "box": np.asarray(box), "cell": C}


def main(d):
    z = np.load(d / "points.npz"); g = make(z["xyz"], z["att"], z["box"]); np.savez_compressed(d / "grids.npz", **g)
    print("empty cells", round(1 - float(g["seen"].mean()), 3))


if __name__ == "__main__":
    main(Path(sys.argv[1]))
