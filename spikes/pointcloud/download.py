"""Spike: keep the laser points of the whole city on disk, each octree file once, exactly as USGS publishes it. Safe to stop and start again.

python spikes/pointcloud/download.py [--maxdepth 8] [--check]     (--check only adds up what is needed)
"""
import argparse
import concurrent.futures as cf
import json
import shutil
import time
import urllib.request

import numpy as np
from pyproj import Transformer
from scipy import ndimage as nd

from common import RAW, X0, Y0, footprints
from fetch import BASE, get, node_box

STORE = RAW / "usgs_sf_b23"
SQ = 500          # m, one square
KEEP_FREE = 40e9  # bytes of disk that are never used


def squares():
    """Squares of the city, (i, j) with the south-west corner at i * 500, j * 500 in site metres: those with buildings, and the parks and shores between them."""
    f = footprints((-1e6, -1e6, 1e6, 1e6))
    has = {(int(b["ring"][:, 0].mean() // SQ), int(b["ring"][:, 1].mean() // SQ)) for b in f}
    m = np.zeros((60, 60), bool); m[tuple(np.array([q for q in has if min(q) >= -5]).T + 10)] = True
    return sorted(has | {(int(i) - 10, int(j) - 10) for i, j in np.argwhere(nd.binary_fill_holes(nd.binary_closing(m, iterations=2)))})


def plan(maxdepth, pad=40):
    """Every octree file that touches a wanted square, with its number of points."""
    root = json.loads(get("ept.json"))["bounds"]
    tf = Transformer.from_crs(32610, 3857, always_xy=True)
    s = np.array(squares()) * SQ
    c = [tf.transform(X0 + s[:, 0] + dx, Y0 + s[:, 1] + dy) for dx in (-pad, SQ + pad) for dy in (-pad, SQ + pad)]
    xs, ys = np.array([q[0] for q in c]), np.array([q[1] for q in c])
    x0, x1, y0, y1 = xs.min(0), xs.max(0), ys.min(0), ys.max(0)
    out, pages, seen = {}, ["0-0-0-0"], set()
    with cf.ThreadPoolExecutor(16) as pool:
        while pages:
            nxt = []
            for h in pool.map(lambda p: json.loads(get(f"ept-hierarchy/{p}.json")), pages):
                for k, n in h.items():
                    key = tuple(map(int, k.split("-")))
                    if key[0] > maxdepth: continue
                    b = node_box(root, key)
                    if not ((x1 >= b[0]) & (x0 <= b[2]) & (y1 >= b[1]) & (y0 <= b[3])).any(): continue
                    if n == -1 and k not in seen: seen.add(k); nxt.append(k)
                    elif n > 0: out[k] = n
            pages = nxt
    return out


def size(k):
    r = urllib.request.Request(f"{BASE}/ept-data/{k}.laz", method="HEAD")
    return int(urllib.request.urlopen(r, timeout=60).headers["Content-Length"])


def main():
    a = argparse.ArgumentParser(); a.add_argument("--maxdepth", type=int, default=8); a.add_argument("--check", action="store_true"); a = a.parse_args()
    STORE.mkdir(parents=True, exist_ok=True)
    nodes = plan(a.maxdepth); (STORE / "nodes.json").write_text(json.dumps(nodes))
    print(len(squares()), "squares,", len(nodes), "files,", round(sum(nodes.values()) / 1e9, 2), "billion points", flush=True)
    if a.check:
        some = np.random.default_rng(1).choice(sorted(nodes), 200, replace=False)
        with cf.ThreadPoolExecutor(16) as p: b = sum(p.map(size, some))
        print("about", round(b / sum(nodes[k] for k in some) * sum(nodes.values()) / 1e9, 1), "GB;", round(shutil.disk_usage(STORE).free / 1e9), "GB free"); return
    todo = [k for k in nodes if not (STORE / f"{k}.laz").exists()]; t0 = time.time(); done = [0, 0]; bad = []

    def one(k):
        if shutil.disk_usage(STORE).free < KEEP_FREE: raise SystemExit("stopped: disk is getting full")
        try: raw = get(f"ept-data/{k}.laz")
        except OSError as e: bad.append((k, str(e))); return
        if raw[:4] != b"LASF": bad.append((k, "not a LAZ file")); return
        tmp = STORE / f"{k}.part"; tmp.write_bytes(raw); tmp.replace(STORE / f"{k}.laz")
        done[0] += 1; done[1] += len(raw)
        if done[0] % 500 == 0: print(f"{done[0]}/{len(todo)} files, {done[1]/1e9:.1f} GB, {(time.time()-t0)/60:.0f} min", flush=True)

    with cf.ThreadPoolExecutor(12) as pool: list(pool.map(one, todo))
    print(f"finished: {done[0]} new files, {done[1]/1e9:.1f} GB, {len(bad)} failed, {(time.time()-t0)/60:.0f} min", bad[:5])


if __name__ == "__main__":
    main()
