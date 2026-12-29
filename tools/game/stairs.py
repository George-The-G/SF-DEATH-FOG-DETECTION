"""Public stairways of San Francisco for site/v3/game/world/stairs.js, from the open map (highway=steps, ODbL).

    python tools/game/stairs.py <osm_city.json.gz> <survey.json> [--out <folder>]

Reads an Overpass answer with ways and nodes. Leaves out what is indoors, underground, covered, an escalator, or not open to the public.
survey.json has their true place, width and heights from the laser survey (tools/game/stairs_survey.py). What it could not tell is taken from the map and the game's own hill.
Writes stairs.<hash>.bin.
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


def rails(t):
    """Bits: 1 the map says something, 2 a rail on the left, 4 on the right (seen along the line), 8 in the middle. Where it says only that there is one, both sides: so it is at 9 in 10 stairways that name the side."""
    side = [t.get(f"handrail:{k}") == "yes" for k in ("left", "right", "center")]
    if any(side):
        return 1 + 2 * side[0] + 4 * side[1] + 8 * side[2]
    if t.get("handrail") == "yes":
        return 7
    return 1 if "no" in (t.get("handrail"), t.get("handrail:left"), t.get("handrail:right")) else 0


def ways(elements):
    """The public stairways: id, tags, and their points in the game's metres."""
    import numpy as np
    from pyproj import Transformer

    tf = Transformer.from_crs(4326, 32610, always_xy=True)
    nodes = {e["id"]: (e["lon"], e["lat"]) for e in elements if e["type"] == "node"}
    out = []
    for w in sorted((e for e in elements if e["type"] == "way" and public(e.get("tags", {}))), key=lambda e: e["id"]):
        p = [tf.transform(*nodes[k]) for k in w["nodes"] if k in nodes]
        p = [q for i, q in enumerate(p) if i == 0 or q != p[i - 1]]
        if len(p) > 1:
            out.append({"id": w["id"], "tags": w["tags"], "p": np.array([(x - X0, Y0 - y) for x, y in p])})
    return out


def pack(elements, seen):
    """seen: what stairs_survey.py measured, by way."""
    out, n = [], 0
    ranks = {k: i for i, k in enumerate(seen)}               # the order in which the game lays them
    for w in sorted(ways(elements), key=lambda w: ranks.get(str(w["id"]), 1e9)):
        parts = seen.get(str(w["id"])) or [{"p": w["p"].tolist()}]
        out += [len(parts), rails(w["tags"])]
        for m in parts:
            h = m.get("h", [])
            out += [len(m["p"]), round(m["half"] * 20) if "half" in m else width(w["tags"]), len(h), len(m["map"]) if h else 0]
            out += [round(v * 10) for q in m["p"] + (m["map"] if h else []) for v in q] + [v for s, y in h for v in (round(s * 10), round(y * 100))]
        n += 1
    return struct.pack(f"<4si{len(out)}i", b"SFS2", n, *out), n


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("src")
    ap.add_argument("survey", help="from tools/game/stairs_survey.py")
    ap.add_argument("--out", default=str(ROOT / "site/v3/lasercity"))
    a = ap.parse_args()
    raw, n = pack(json.loads(gzip.decompress(Path(a.src).read_bytes()))["elements"], json.loads(Path(a.survey).read_text()))
    z = gzip.compress(raw, 9, mtime=0)
    f = Path(a.out) / f"stairs.{hashlib.sha1(raw).hexdigest()[:10]}.bin"
    f.write_bytes(z)
    print(f"{f.name}: {n} stairways, {len(z) / 1e3:.0f} kB ({len(raw)} unpacked)")
