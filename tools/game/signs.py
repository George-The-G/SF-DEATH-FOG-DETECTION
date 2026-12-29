"""Stop signs and traffic signals of San Francisco, for site/v3/game/world/signs.js.

    python tools/game/signs.py [--stops stops.json.gz] [--signals signals.json.gz] [--out site/v3/lasercity]

Data: data.sf.gov/d/4542-gpa3 (stop signs) and /d/ybh5-27n2 (traffic signals), both public domain (PDDL). Without the files the rows are downloaded.
A sign is kept by its place, the way its drivers travel and its street's name, a signal by its place only: nothing by edge number.
"""

import argparse
import gzip
import hashlib
import json
import struct
import sys
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
from microclimate.live.roadnet import X0, Y0  # noqa: E402

URL = "https://data.sf.gov/resource/{}.json?$limit=50000"
SIGNALS = ("SIGNAL", "SIGNAL (CONTRACTOR MAINTAINED)", "CALTRANS")  # beacons, radar signs and planned ones are left out
FACING = {"NB": 0, "EB": 1, "SB": 2, "WB": 3}  # st_facing: the way the traffic that obeys the sign travels


def rows(path, dataset):
    if path:
        return json.loads(gzip.decompress(Path(path).read_bytes()))
    with urllib.request.urlopen(URL.format(dataset), timeout=300) as r:
        return json.load(r)


def pack(stops, signals):
    """-> bytes as parseSigns() reads them, and (signs, signals)."""
    from pyproj import Transformer

    tf = Transformer.from_crs(4326, 32610, always_xy=True)

    def spot(r):
        x, y = tf.transform(*r["shape"]["coordinates"])
        return round((x - X0) * 10), round((Y0 - y) * 10)

    names, stop, seen = {}, [], set()
    for r in sorted(stops, key=lambda r: r.get("objectid", "")):
        way = FACING.get(r.get("st_facing"))
        if way is None or not r.get("shape"):
            continue
        key = (*spot(r), way)
        if key not in seen:
            seen.add(key)
            stop.append([*key, names.setdefault(r.get("street", ""), len(names))])
    lit = sorted({spot(r) for r in signals if r.get("shape") and r.get("type") in SIGNALS})
    body = json.dumps({"names": list(names), "stops": sorted(stop), "signals": lit}, separators=(",", ":")).encode()
    return struct.pack("<4sI", b"SFSG", len(body)) + body, (len(stop), len(lit))


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--stops")
    ap.add_argument("--signals")
    ap.add_argument("--out", default=str(ROOT / "site/v3/lasercity"))
    a = ap.parse_args()
    raw, n = pack(rows(a.stops, "4542-gpa3"), rows(a.signals, "ybh5-27n2"))
    z = gzip.compress(raw, 9, mtime=0)
    f = Path(a.out) / f"signs.{hashlib.sha1(raw).hexdigest()[:10]}.bin"
    f.parent.mkdir(parents=True, exist_ok=True)
    f.write_bytes(z)
    print(f"{f.name}: {n[0]} stop signs, {n[1]} signals, {len(z) / 1e3:.0f} kB ({len(raw)} unpacked)")
