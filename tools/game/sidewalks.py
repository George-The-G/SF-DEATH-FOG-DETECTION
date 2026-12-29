"""Real widths of San Francisco's sidewalks, from the city's public list (data.sf.gov 4g86-grxu, public domain), as one small file for the game.

    python tools/game/sidewalks.py [--src sidewalks.json.gz] [--out site/v3/lasercity]

The list has a line along the middle of each block and the width from the curb to the property line, for both sides or for one ("N", "SE").
0 means unknown and a negative number means that it varies; both are left out, and the game then goes by the type of street.
Kept by place: pieces of the middle line with the width to the left and to the right of the way it is drawn. The streets of the game find theirs (site/v3/game/world/walks.js).
"""

import argparse
import gzip
import hashlib
import json
import struct
import sys
import urllib.parse
import urllib.request
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
from microclimate.live.roadnet import X0, Y0  # noqa: E402

URL = "https://data.sf.gov/resource/4g86-grxu.json"
FOOT, MOST = 0.3048, 40.0  # m; a width over so many feet is a misreading
WAY = {"N": (0, -1), "S": (0, 1), "E": (1, 0), "W": (-1, 0)}  # in the game z grows to the south


def fetch():
    """All blocks, page by page."""
    rows = []
    while True:
        q = {"$select": "objectid,sidewalk_f,side,shape", "$order": "objectid", "$limit": 50000, "$offset": len(rows)}
        with urllib.request.urlopen(f"{URL}?{urllib.parse.urlencode(q)}", timeout=300) as r:
            page = json.load(r)
        rows += page
        if len(page) < 50000:
            return rows


def _toward(side):
    """The way a side of the street lies ("N", "SE", "STH"), or None for both."""
    s = (side or "BOTH").strip().upper()
    if s.startswith("BOTH"):
        return None
    letters = s if set(s) <= set(WAY) else s[:1]
    return np.sum([WAY[c] for c in letters if c in WAY], axis=0) if letters[:1] in WAY else None


def pieces(rows, to_m):
    """-> {(ax, az, bx, bz) in dm: [left, right] in dm, 0 unknown}. to_m(lon, lat) gives metres east and north."""
    out = {}
    for r in rows:
        try:
            w = float(r.get("sidewalk_f") or 0)
        except ValueError:
            continue
        shape = r.get("shape")
        if not shape or not 0 < w <= MOST:
            continue
        way, dm = _toward(r.get("side")), round(w * FOOT * 10)
        for line in [shape["coordinates"]] if shape["type"] == "LineString" else shape["coordinates"]:
            e, n = to_m([p[0] for p in line], [p[1] for p in line])
            p = [(round((a - X0) * 10), round((Y0 - b) * 10)) for a, b in zip(e, n)]
            if p[0] > p[-1]:
                p.reverse()  # the same block may be listed twice, once for each side
            for a, b in zip(p, p[1:]):
                if a == b:
                    continue
                right = (a[1] - b[1], b[0] - a[0])
                at = out.setdefault((*a, *b), [0, 0])
                for k, sign in enumerate((-1, 1)):
                    if way is None or sign * (right[0] * way[0] + right[1] * way[1]) > 0:
                        at[k] = dm
    return out


def pack(got):
    """As parseWidths() reads them: "SFSW", how many, all ax, az, bx, bz (i32, dm), all widths to the left, all to the right (u8, dm)."""
    keys = sorted(got)
    ends = np.array(keys, "<i4").reshape(-1, 4)
    w = np.array([got[k] for k in keys], "u1").reshape(-1, 2)
    return struct.pack("<4sI", b"SFSW", len(keys)) + ends.T.tobytes() + w.T.tobytes()


def main():
    from pyproj import Transformer

    ap = argparse.ArgumentParser()
    ap.add_argument("--src")
    ap.add_argument("--out", default=str(ROOT / "site/v3/lasercity"))
    a = ap.parse_args()
    rows = json.loads(gzip.decompress(Path(a.src).read_bytes())) if a.src else fetch()
    got = pieces(rows, Transformer.from_crs(4326, 32610, always_xy=True).transform)
    raw = pack(got)
    z = gzip.compress(raw, 9, mtime=0)
    f = Path(a.out) / f"sidewalks.{hashlib.sha1(raw).hexdigest()[:10]}.bin"
    f.parent.mkdir(parents=True, exist_ok=True)
    f.write_bytes(z)
    print(f"{f.name}: {len(got)} pieces, {len(z) / 1e3:.0f} kB ({len(raw)} unpacked)")


if __name__ == "__main__":
    main()
