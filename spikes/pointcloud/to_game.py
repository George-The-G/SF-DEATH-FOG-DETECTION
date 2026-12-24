"""Spike: a finished city run -> one file for the game on beta (site/v3/city/laser.js reads it).

  python spikes/pointcloud/to_game.py <run> [--workers N]     -> data/spikes/pointcloud/game/city.raw and ids.json
  node spikes/pointcloud/to_game.mjs                          -> site/v3/lasercity/city.<hash>.bin and site/v3/city/laser_files.js

city.raw, little endian: "LCT1", u32 squares, then per square i32 x0, y0 (site metres), u32 buildings, bytes; then the squares as pack.py
writes them. The simple blocks for far away are not in the file: laser.js makes them from the recipes.

trees.raw: "LTR1", u32 squares, then per square i32 x0, y0, u32 trees; then five rows of bytes with one byte per tree: north in 0.5 m steps from the tree before
(low, high byte), east in 0.5 m (low byte), its high byte + 4 x crown radius in 0.5 m, height in 0.5 m. The game puts them on its own ground.
"""
import argparse
import json
import struct
from concurrent.futures import ProcessPoolExecutor

import numpy as np
from scipy.spatial import cKDTree

from city import OUT, PRICE
from decks import clear, inside, touching
from build_page import grown, overhead
from pack import at_price, pack, pieces

FOOT = ("footway", "path", "cycleway", "steps", "pedestrian")
TO = OUT.parent / "game"
DROP = set(json.loads((TO / "drop.json").read_text())) if (TO / "drop.json").exists() else set()  # to_game.mjs: things on a street that are no buildings


def road():
    if not hasattr(road, "got"):
        P = np.concatenate([inside(np.array(w["s"])) for w in json.loads((OUT.parent / "decks.json").read_text()) if w["kind"] not in FOOT]); road.got = P, cKDTree(P[:, :2])
    return road.got


def leafy(d, run, name):
    """The trees of a square that are no wires and stand on no freeway -> bytes, five rows."""
    t = np.array(d["trees"]).reshape(-1, 5); P, K = road(); t = grown(t, overhead(run, name, d["box"])[1], (K, P[:, 2]))
    e, n, h, r = (np.round(v * 2).astype(int) for v in (t[:, 0] - d["box"][0], t[:, 1] - d["box"][1], t[:, 3], t[:, 4])); o = np.lexsort((e, n)); e, n, h, r = e[o].clip(0, 1023), n[o].clip(0, 65535), h[o].clip(1, 255), r[o].clip(1, 63); dn = np.diff(n, prepend=0)
    return np.stack([dn & 255, dn >> 8, e & 255, e >> 8 | r << 2, h]).astype("u1")


def one(f):
    d = json.loads(f.read_text()); R = road(); N = [t for t in clear(at_price(d["programs"], PRICE), *R) if len(pieces([t])) and int(t["id"]) not in DROP]; key = lambda t: (int(t["lo2"][0] // 100), t["lo2"][1])   # the order pack() writes them in
    return d["box"], len(N), pack(N, True), [int(t["id"]) for t in sorted(N, key=key)], len(touching(pieces(N), *R)) if N else 0, leafy(d, f.parent.name, f.stem)


if __name__ == "__main__":
    ap = argparse.ArgumentParser(); ap.add_argument("run"); ap.add_argument("--workers", type=int, default=8); a = ap.parse_args(); TO.mkdir(exist_ok=True)
    with ProcessPoolExecutor(a.workers) as ex: every = list(ex.map(one, sorted((OUT / a.run).glob("*_*.json"))))
    rows = [r for r in every if r[1]]; wood = [r for r in every if r[5].shape[1]]; low = b"LTR1" + struct.pack("<I", len(wood)) + b"".join(struct.pack("<iiI", int(r[0][0]), int(r[0][1]), r[5].shape[1]) for r in wood) + np.concatenate([r[5] for r in wood], 1).tobytes(); (TO / "trees.raw").write_bytes(low); print(sum(r[5].shape[1] for r in wood), "trees")
    head = b"LCT1" + struct.pack("<I", len(rows)) + b"".join(struct.pack("<iiII", int(b[0]), int(b[1]), n, len(p)) for b, n, p, *_ in rows)
    raw = head + b"".join(r[2] for r in rows); (TO / "city.raw").write_bytes(raw); (TO / "ids.json").write_text(json.dumps([r[3] for r in rows]))
    print(len(rows), "squares,", sum(r[1] for r in rows), "buildings,", round(len(raw) / 1e6, 2), "MB before packing;", sum(r[4] for r in rows), "buildings in a road deck")
