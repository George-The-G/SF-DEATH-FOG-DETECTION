"""Spike: how high the pavement of San Francisco lies, straight from the laser survey, for streets that follow it as closely as the generated roads do.

    python spikes/pointcloud/street_heights.py <out.npz> --box 6080,-8240,7360,-6320 --cache <folder of photo.py>

The city's streets took their heights from a ground grid of 10 m. Here every CELL m has the middle height of the survey's ground points within REACH m (about 250 points on a street); where there are fewer than LEAST, nothing.
widths.mjs --heights <out.npz> puts the streets of the box on it and eases it into today's heights along the edge of the box.
"""
import argparse
from multiprocessing.pool import ThreadPool
from pathlib import Path

import numpy as np
from scipy import ndimage as nd

CELL, REACH, LEAST = .5, 1.25, 20


def heights(points, box, part=4_000_000):
    w, h = (round((box[k + 2] - box[k]) / CELL) for k in (0, 1)); total, count = np.zeros(w * h), np.zeros(w * h)

    def some(i):
        q = np.array(points[i:i + part]); q = q[(q[:, 3] == 2) & (q[:, 0] >= 0) & (q[:, 0] < w * CELL) & (q[:, 1] >= 0) & (q[:, 1] < h * CELL)]
        k = (q[:, 1] / CELL).astype(int) * w + (q[:, 0] / CELL).astype(int); return np.bincount(k, q[:, 2].astype(float), w * h), np.bincount(k, minlength=w * h)
    with ThreadPool(4) as pool:
        for a, b in pool.imap(some, range(0, len(points), part)): total += a; count += b
    n = round(2 * REACH / CELL); near = lambda v: nd.uniform_filter(v.reshape(h, w), n, mode="constant"); c = near(count)
    return np.where(c * n * n >= LEAST, near(total) / np.maximum(c, 1e-9), np.nan).astype("<f4")


if __name__ == "__main__":
    ap = argparse.ArgumentParser(); ap.add_argument("out", type=Path); ap.add_argument("--box", required=True); ap.add_argument("--cache", type=Path, required=True); a = ap.parse_args(); box = [float(v) for v in a.box.split(",")]
    from photo import survey
    G = heights(survey(box, a.cache), box); np.savez_compressed(a.out, heights=G, box=box, cell=CELL); print("ground seen on", round(float(np.isfinite(G).mean()), 3), "of the box")
