"""Spike: tree tops from the point grids. One row per tree: east, north, ground, height, crown radius (m)."""
import sys
from pathlib import Path

import numpy as np
import shapely
from scipy import ndimage as nd

from common import footprints


def trees(g):
    """g: the rasters of grids.py."""
    box, C = g["box"], .5
    top, gnd, leaf = (g[k][::2, ::2] for k in ("top", "gnd", "leaf"))
    a = (np.arange(len(top)) + .5) * C; X, Y = np.meshgrid(box[0] + a, box[1] + a, indexing="ij"); house = np.zeros(X.shape, bool)
    for b in footprints(box, 20):
        lo = np.clip(((b["ring"].min(0) - box[:2]) / C).astype(int) - 1, 0, None); hi = np.clip(((b["ring"].max(0) - box[:2]) / C).astype(int) + 2, 0, None)
        s = np.s_[lo[0]:hi[0], lo[1]:hi[1]]
        if X[s].size: house[s] |= shapely.contains_xy(shapely.make_valid(shapely.Polygon(b["ring"])), X[s], Y[s])
    house = nd.binary_dilation(house, iterations=2)
    h = np.where(house, 0, top - gnd); sm = nd.gaussian_filter(h, 2)
    green = (h > 2.2) & (nd.uniform_filter((leaf > .3).astype("f4"), 5) > .35)
    green = nd.binary_opening(green, iterations=2)
    peak = (sm == nd.maximum_filter(sm, 9)) & green
    lab, n = nd.label(peak)
    if not n: return np.zeros((0, 5))
    # each leafy cell goes to its nearest top
    own = lab[tuple(nd.distance_transform_edt(~peak, return_distances=False, return_indices=True))]
    ids = np.arange(1, n + 1); area = nd.sum(green, own, ids) * C * C; c = np.array(nd.center_of_mass(green.astype("f4"), own, ids))
    H = nd.maximum(sm * green, own, ids); r = np.clip(np.sqrt(area / np.pi) * 1.1, 1, 9); k = area > 3; c = c[k]
    ii, jj = c.astype(int).T
    return np.column_stack([box[0] + (c[:, 0] + .5) * C, box[1] + (c[:, 1] + .5) * C, gnd[ii, jj], H[k], r[k]])


if __name__ == "__main__":
    t = trees(np.load(Path(sys.argv[1]) / "grids.npz")); print(len(t), "trees, median height", np.median(t[:, 3]).round(1))
