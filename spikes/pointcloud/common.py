"""Spike: shared inputs."""
import json
import os
from pathlib import Path

import numpy as np
from pyproj import Transformer

for k in ("OPENBLAS_NUM_THREADS", "OMP_NUM_THREADS", "MKL_NUM_THREADS"): os.environ.setdefault(k, "1")  # for the worker processes: numpy sets aside 1 GB in each of them for its threads, and ten of those ran the PC out of memory

X0, Y0 = 540100, 4171500
RAW = Path(__file__).resolve().parents[4] / "data" / "raw"


def footprints(box, pad=0):
    """DataSF footprints whose middle is in the box: ring in site metres (east, north), old height, id."""
    cache = RAW.parent / "spikes" / "pointcloud" / "footprints.npz"
    if not cache.exists():
        tf = Transformer.from_crs(4326, 32610, always_xy=True)
        rings, off, hs = [], [0], []
        for f in json.load(open(RAW / "bldg.geojson"))["features"]:
            g = f["geometry"]
            for p in (g["coordinates"] if g["type"] == "MultiPolygon" else [g["coordinates"]]):
                rings.append(np.asarray(p[0], "f8")[:, :2]); off.append(off[-1] + len(p[0]))
                hs.append(float(f["properties"].get("hgt_median_m") or 0))
        r = np.concatenate(rings)
        x, y = tf.transform(r[:, 0], r[:, 1])
        np.savez(cache, xy=np.column_stack([x - X0, y - Y0]), off=np.array(off), h=np.array(hs))
    z = np.load(cache)
    xy, off, h = z["xy"], z["off"], z["h"]
    mid = np.add.reduceat(xy, off[:-1]) / np.diff(off)[:, None]
    m = (mid[:, 0] > box[0] - pad) & (mid[:, 0] < box[2] + pad) & (mid[:, 1] > box[1] - pad) & (mid[:, 1] < box[3] + pad)
    return [{"id": int(k), "ring": xy[off[k]:off[k + 1]], "h": float(h[k])} for k in np.where(m)[0]]
