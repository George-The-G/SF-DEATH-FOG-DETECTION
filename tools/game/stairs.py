"""Public stairways of San Francisco for site/v3/game/world/stairs.js, from the open map (highway=steps, ODbL).

    python tools/game/stairs.py <osm_city.json.gz> [--out <folder>]

Reads an Overpass answer with ways and nodes. Leaves out what is indoors, underground, covered, an escalator, or not open to the public.
Writes stairs.<hash>.bin: heights are not in it, the game takes them from its own hill.
"""
import argparse
import gzip
import hashlib
import json
import struct
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
from microclimate.live.roadnet import X0, Y0  # noqa: E402


def public(t):
    below = any(p.strip().startswith("-") for k in ("layer", "level") for p in t.get(k, "0").split(";"))
    return (
        t.get("highway") == "steps"
        and t.get("indoor", "no") == "no"
        and t.get("covered", "no") == "no"
        and t.get("tunnel", "no") == "no"
        and not t.get("conveying")
        and t.get("location") != "underground"
        and t.get("access") not in ("private", "no", "permit", "customers")
        and not below
    )


def width(t):
    """Decimetres, 0 where the map has none or says it in words."""
    try:
        return round(float(t.get("width", 0)) * 10)
    except ValueError:
        return 0


def pack(elements):
    from pyproj import Transformer

    tf = Transformer.from_crs(4326, 32610, always_xy=True)
    nodes = {e["id"]: (e["lon"], e["lat"]) for e in elements if e["type"] == "node"}
    ways = sorted((e for e in elements if e["type"] == "way" and public(e.get("tags", {}))), key=lambda e: e["id"])
    out, n = [], 0
    for w in ways:
        p = [tf.transform(*nodes[k]) for k in w["nodes"] if k in nodes]
        if len(p) < 2:
            continue
        out += [len(p), width(w["tags"])] + [round(v * 10) for x, y in p for v in (x - X0, Y0 - y)]
        n += 1
    return struct.pack(f"<4si{len(out)}i", b"SFST", n, *out), n


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("src")
    ap.add_argument("--out", default=str(ROOT / "site/v3/lasercity"))
    a = ap.parse_args()
    raw, n = pack(json.loads(gzip.decompress(Path(a.src).read_bytes()))["elements"])
    z = gzip.compress(raw, 9, mtime=0)
    f = Path(a.out) / f"stairs.{hashlib.sha1(raw).hexdigest()[:10]}.bin"
    f.write_bytes(z)
    print(f"{f.name}: {n} stairways, {len(z) / 1e3:.0f} kB ({len(raw)} unpacked)")
