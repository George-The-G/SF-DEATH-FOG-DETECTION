"""Spike: a finished city run -> one file for the game on beta (site/v3/city/laser.js reads it).

  python spikes/pointcloud/to_game.py <run> [--workers N]     -> data/spikes/pointcloud/game/city.raw and ids.json
  node spikes/pointcloud/to_game.mjs                          -> site/v3/lasercity/city.<hash>.bin and site/v3/city/laser_files.js

city.raw, little endian: "LCT1", u32 squares, then per square i32 x0, y0 (site metres), u32 buildings, bytes; then the squares as pack.py
writes them. The simple blocks for far away are not in the file: laser.js makes them from the recipes.
"""
import argparse
import json
import struct
from concurrent.futures import ProcessPoolExecutor

import numpy as np
from scipy.spatial import cKDTree

from city import OUT, PRICE
from decks import clear, inside, touching
from pack import at_price, pack, pieces

FOOT = ("footway", "path", "cycleway", "steps", "pedestrian")
TO = OUT.parent / "game"
DROP = set(json.loads((TO / "drop.json").read_text())) if (TO / "drop.json").exists() else set()  # to_game.mjs: things on a street that are no buildings


def road():
    if not hasattr(road, "got"):
        P = np.concatenate([inside(np.array(w["s"])) for w in json.loads((OUT.parent / "decks.json").read_text()) if w["kind"] not in FOOT]); road.got = P, cKDTree(P[:, :2])
    return road.got


def one(f):
    d = json.loads(f.read_text()); R = road(); N = [t for t in clear(at_price(d["programs"], PRICE), *R) if len(pieces([t])) and int(t["id"]) not in DROP]; key = lambda t: (int(t["lo2"][0] // 100), t["lo2"][1])   # the order pack() writes them in
    return d["box"], len(N), pack(N, True), [int(t["id"]) for t in sorted(N, key=key)], len(touching(pieces(N), *R)) if N else 0


if __name__ == "__main__":
    ap = argparse.ArgumentParser(); ap.add_argument("run"); ap.add_argument("--workers", type=int, default=8); a = ap.parse_args(); TO.mkdir(exist_ok=True)
    with ProcessPoolExecutor(a.workers) as ex: rows = [r for r in ex.map(one, sorted((OUT / a.run).glob("*_*.json"))) if r[1]]
    head = b"LCT1" + struct.pack("<I", len(rows)) + b"".join(struct.pack("<iiII", int(b[0]), int(b[1]), n, len(p)) for b, n, p, *_ in rows)
    raw = head + b"".join(r[2] for r in rows); (TO / "city.raw").write_bytes(raw); (TO / "ids.json").write_text(json.dumps([r[3] for r in rows]))
    print(len(rows), "squares,", sum(r[1] for r in rows), "buildings,", round(len(raw) / 1e6, 2), "MB before packing;", sum(r[4] for r in rows), "buildings in a road deck")
