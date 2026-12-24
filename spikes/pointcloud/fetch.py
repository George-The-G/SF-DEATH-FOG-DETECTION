"""Spike: stream one square of the public USGS point cloud (EPT) and save it in the site's own frame.

python spikes/pointcloud/fetch.py --lat 37.7764 --lon -122.4335 --size 500 --out <dir>
Points come out as float32 east, north, up in metres from the origin in site/v3/data/meta.json.
"""
import argparse
import concurrent.futures as cf
import io
import json
import time
import urllib.request
from pathlib import Path

import laspy
import numpy as np
from pyproj import Transformer

BASE = "https://s3-us-west-2.amazonaws.com/usgs-lidar-public/CA_SanFrancisco_1_B23"
X0, Y0 = 540100, 4171500  # site/v3/data/meta.json


def get(path):
    for k in range(4):
        try:
            return urllib.request.urlopen(f"{BASE}/{path}", timeout=60).read()
        except OSError:
            if k == 3:
                raise
            time.sleep(2 ** k)


def node_box(root, key):
    """Bounds of an octree node: root cube halved d times."""
    d, x, y, z = key
    s = (root[3] - root[0]) / 2 ** d
    return root[0] + x * s, root[1] + y * s, root[0] + (x + 1) * s, root[1] + (y + 1) * s


def walk(root, want):
    """Every node with points that touches the wanted square (EPSG:3857)."""
    out, pages = [], ["0-0-0-0"]
    pool = cf.ThreadPoolExecutor(16)
    while pages:
        nxt = []
        for h in pool.map(lambda p: json.loads(get(f"ept-hierarchy/{p}.json")), pages):
            for k, n in h.items():
                b = node_box(root, tuple(map(int, k.split("-"))))
                if b[2] < want[0] or b[0] > want[2] or b[3] < want[1] or b[1] > want[3]:
                    continue
                if n == -1:
                    nxt.append(k)
                elif n > 0:
                    out.append((k, n))
        pages = nxt
    return out


def main():
    a = argparse.ArgumentParser()
    a.add_argument("--lat", type=float, default=37.7764)
    a.add_argument("--lon", type=float, default=-122.4335)
    a.add_argument("--size", type=float, default=500)
    a.add_argument("--maxdepth", type=int, default=99, help="skip the densest layers of the tree")
    a.add_argument("--out", type=Path, required=True)
    a = a.parse_args()
    t0 = time.time()
    root = json.loads(get("ept.json"))["bounds"]
    cx, cy = Transformer.from_crs(4326, 32610, always_xy=True).transform(a.lon, a.lat)
    cx, cy = round(cx - X0), round(cy - Y0)
    r = a.size / 2
    box = (cx - r, cy - r, cx + r, cy + r)
    to_m = Transformer.from_crs(32610, 3857, always_xy=True)
    c = [to_m.transform(X0 + x, Y0 + y) for x in (box[0], box[2]) for y in (box[1], box[3])]
    want = (min(p[0] for p in c), min(p[1] for p in c), max(p[0] for p in c), max(p[1] for p in c))
    nodes = [n for n in walk(root, want) if int(n[0].split("-")[0]) <= a.maxdepth]
    print("nodes by depth", np.bincount([int(k.split("-")[0]) for k, _ in nodes]).tolist())
    print(len(nodes), "nodes,", sum(n for _, n in nodes) / 1e6, "M points before the cut", round(time.time() - t0), "s", flush=True)
    to_utm = Transformer.from_crs(3857, 32610, always_xy=True)
    size = [0]

    def load(k):
        raw = get(f"ept-data/{k}.laz")
        size[0] += len(raw)
        p = laspy.read(io.BytesIO(raw))
        x, y = np.asarray(p.x), np.asarray(p.y)
        m = (x >= want[0]) & (x <= want[2]) & (y >= want[1]) & (y <= want[3])
        x, y = to_utm.transform(x[m], y[m])
        xyz = np.column_stack([x - X0, y - Y0, np.asarray(p.z)[m]]).astype("f4")
        att = np.column_stack([np.asarray(p.classification)[m], np.asarray(p.return_number)[m], np.asarray(p.number_of_returns)[m]]).astype("u1")
        inten = np.asarray(p.intensity)[m].astype("u2")
        k = (xyz[:, 0] >= box[0]) & (xyz[:, 0] < box[2]) & (xyz[:, 1] >= box[1]) & (xyz[:, 1] < box[3])
        return xyz[k], att[k], inten[k]

    with cf.ThreadPoolExecutor(12) as pool:
        got = list(pool.map(load, [k for k, _ in nodes]))
    xyz, att, inten = (np.concatenate([g[i] for g in got]) for i in range(3))
    a.out.mkdir(parents=True, exist_ok=True)
    np.savez(a.out / "points.npz", xyz=xyz, att=att, inten=inten, box=np.array(box))
    cls, n = np.unique(att[:, 0], return_counts=True)
    print(f"{len(xyz)/1e6:.1f} M points, {len(xyz)/a.size**2:.0f} per m2, {size[0]/1e6:.0f} MB downloaded, {time.time()-t0:.0f} s")
    print("classes", dict(zip(cls.tolist(), (n / len(xyz)).round(3).tolist())), "multi-return share", round(float((att[:, 2] > 1).mean()), 3))


if __name__ == "__main__":
    main()
