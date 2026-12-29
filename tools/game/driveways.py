"""Driveways and corner ramps of San Francisco, for site/v3/game/world/walks.js.

    python3 tools/game/driveways.py [--src driveways.json.gz] [--out site/v3/lasercity]

Data: SFMTA "Digital Curb", data.sf.gov/d/atn5-adnf (public domain), every stretch of curb whose first rule is "Driveways & Curb Ramps".
They are kept by place in 64 m squares, so a new build of the streets needs no new file. Without --src the lines are downloaded.
"""
import argparse
import gzip
import hashlib
import json
import struct
import sys
import urllib.parse
import urllib.request
from collections import defaultdict
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
from microclimate.live.roadnet import X0, Y0  # noqa: E402

URL, CELL = "https://data.sf.gov/resource/atn5-adnf.json", 64
LEAST, MOST = 1.0, 25.0  # m along the curb; anything else is a misreading


def fetch():
    """All stretches, page by page."""
    rows = []
    while True:
        q = {"$select": "shape", "$where": "cz_primary_curb_policy='Driveways & Curb Ramps'", "$order": "objectid", "$limit": 50000, "$offset": len(rows)}
        with urllib.request.urlopen(f"{URL}?{urllib.parse.urlencode(q)}", timeout=300) as r:
            page = json.load(r)
        rows += page
        if len(page) < 50000:
            return rows


def pack(rows):
    """-> bytes as parseDriveways() reads them, and how many."""
    from pyproj import Transformer

    tf = Transformer.from_crs(4326, 32610, always_xy=True)
    ends = np.array([[*r["shape"]["coordinates"][0][:2], *r["shape"]["coordinates"][-1][:2]] for r in rows if r.get("shape", {}).get("type") == "LineString"])
    ax, ay = tf.transform(ends[:, 0], ends[:, 1])
    bx, by = tf.transform(ends[:, 2], ends[:, 3])
    x, z, n = (ax + bx) / 2 - X0, Y0 - (ay + by) / 2, np.hypot(bx - ax, by - ay)
    keep = (n >= LEAST) & (n <= MOST)
    cells = defaultdict(set)
    for u, v, w in zip(x[keep], z[keep], n[keep]):
        i, j = int(u // CELL), int(v // CELL)
        cells[i, j].add((int((u - i * CELL) * 4), int((v - j * CELL) * 4), round(w * 10)))
    order = sorted(cells)
    items = [t for k in order for t in sorted(cells[k])]
    head = struct.pack("<4sI", b"SFDW", len(order)) + b"".join(struct.pack("<hhH", *k, len(cells[k])) for k in order)
    return head + b"".join(bytes(t[c] for t in items) for c in range(3)), len(items)


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--src")
    ap.add_argument("--out", default=str(ROOT / "site/v3/lasercity"))
    a = ap.parse_args()
    raw, n = pack(json.loads(gzip.decompress(Path(a.src).read_bytes())) if a.src else fetch())
    z = gzip.compress(raw, 9, mtime=0)
    f = Path(a.out) / f"driveways.{hashlib.sha1(raw).hexdigest()[:10]}.bin"
    f.parent.mkdir(parents=True, exist_ok=True)
    f.write_bytes(z)
    print(f"{f.name}: {n} driveways, {len(z) / 1e3:.0f} kB ({len(raw)} unpacked)")
