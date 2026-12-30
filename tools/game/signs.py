"""Stop signs and traffic signals of San Francisco, for site/v3/game/world/signs.js.

    python tools/game/signs.py [--stops stops.json.gz] [--signals signals.json.gz] [--lights photo-lights.json.gz] [--out site/v3/lasercity]

Data: data.sf.gov/d/4542-gpa3 (stop signs) and /d/ybh5-27n2 (traffic signals), both public domain (PDDL). Without the files the rows are downloaded.
The city does not say what kind of light hangs where. That comes from street photos: tools/game/lights.py writes what they show around
each signal, with place, facing, kind and height. The same light seen many times becomes one here.
A sign is kept by its place, the way its drivers travel and its street's name, a signal by its place only: nothing by edge number.
"""

import argparse
import gzip
import hashlib
import json
import math
import struct
import sys
import urllib.request
from collections import defaultdict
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


KINDS = {"general-upright": 0, "general-single": 0, "general-horizontal": 0, "pedestrians": 1}  # 0 for drivers, 1 for walkers
HIGH, POST = 5.1, 0.52  # m: a drivers' light over this hangs on an arm (kind 2), unless photos show a pole under more than this share of the space below it
NEAR, TURN, SEEN, SINCE = 3.0, 50, 1.4, "2019"  # m and degrees within which two sightings are one light; how much must have been seen of it; older ones are often of lights since replaced


def is_signal(r):
    return bool(r.get("shape")) and r.get("type") in SIGNALS


def heads(found, tf, origin=(X0, Y0)):
    """Sightings -> one [x dm, z dm, facing in degrees from north, kind (2: high up, on an arm), tenths of sightings] per light, those seen most first. tf: from degrees to metres; origin: the corner of the place in them."""
    pts, cells = [], defaultdict(list)
    for f in sorted(found, key=lambda f: f["id"]):
        kind = KINDS.get(f["object_value"].removeprefix("object--traffic-light--").rsplit("-", 1)[0], KINDS.get(f["object_value"].removeprefix("object--traffic-light--")))
        if kind is None or "aligned_direction" not in f or (f.get("last_seen_at") or "") < SINCE:
            continue
        up = 0 if kind or "height" not in f else 1 if f["height"] > HIGH and f.get("pole", 0) <= POST else -1  # 0: not known, it goes with either
        x, y = tf.transform(*f["geometry"]["coordinates"])
        name = f["object_value"]
        pts.append((x - origin[0], origin[1] - y, f["aligned_direction"], kind, 0.4 if name.endswith("side") else 1.0, up))  # seen from the side its facing is a guess
        cells[int(pts[-1][0] // 4), int(pts[-1][1] // 4)].append(len(pts) - 1)

    def like(i):
        x, z, a, k, _, _ = pts[i]
        c = int(x // 4), int(z // 4)
        for j in (j for u in (-1, 0, 1) for v in (-1, 0, 1) for j in cells.get((c[0] + u, c[1] + v), ())):
            p = pts[j]
            if p[3] == k and math.hypot(p[0] - x, p[1] - z) < NEAR and abs((p[2] - a + 180) % 360 - 180) < TURN:
                yield j

    near = [list(like(i)) for i in range(len(pts))]
    out, used = [], set()
    for i in sorted(range(len(pts)), key=lambda i: (-sum(pts[j][4] for j in near[i]), i)):
        if i in used:
            continue
        m = [j for j in near[i] if j not in used]
        high = sum(pts[j][5] for j in m) > 0
        m = [j for j in m if pts[j][5] != (-1 if high else 1)]  # a light on the post under the arm is another one
        w = sum(pts[j][4] for j in m)
        if w < SEEN:
            continue
        used.update(m)
        x, z = (sum(pts[j][c] * pts[j][4] for j in m) / w for c in (0, 1))
        s, c = (sum(fn(math.radians(pts[j][2])) * pts[j][4] for j in m) for fn in (math.sin, math.cos))
        out.append([round(x * 10), round(z * 10), round(math.degrees(math.atan2(s, c))) % 360, 2 if high else pts[i][3], min(99, round(w * 10))])
    return out


def pack(stops, signals, found):
    """-> bytes as parseSigns() reads them, and (signs, signals, lights)."""
    from pyproj import Transformer

    tf = Transformer.from_crs(4326, 32610, always_xy=True)

    def spot(r):
        x, y = tf.transform(*r["shape"]["coordinates"])
        return round((x - X0) * 10), round((Y0 - y) * 10)

    names, stop, had = {}, [], set()
    for r in sorted(stops, key=lambda r: r.get("objectid", "")):
        way = FACING.get(r.get("st_facing"))
        if way is None or not r.get("shape"):
            continue
        key = (*spot(r), way)
        if key not in had:
            had.add(key)
            stop.append([*key, names.setdefault(r.get("street", ""), len(names))])
    lit = sorted({(*spot(r), int(r.get("ped_signal") in ("ALL", "SOME PHASES"))) for r in signals if is_signal(r)})  # and has it lights for walkers?
    seen = heads(found, tf)
    body = json.dumps({"names": list(names), "stops": sorted(stop), "signals": lit, "heads": seen}, separators=(",", ":")).encode()
    return struct.pack("<4sI", b"SFSG", len(body)) + body, (len(stop), len(lit), len(seen))


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--stops")
    ap.add_argument("--signals")
    ap.add_argument("--lights", help="from lights.py; without it every light stands where the rule expects it")
    ap.add_argument("--out", default=str(ROOT / "site/v3/lasercity"))
    a = ap.parse_args()
    signals = rows(a.signals, "ybh5-27n2")
    raw, n = pack(rows(a.stops, "4542-gpa3"), signals, rows(a.lights, "") if a.lights else [])
    z = gzip.compress(raw, 9, mtime=0)
    f = Path(a.out) / f"signs.{hashlib.sha1(raw).hexdigest()[:10]}.bin"
    f.parent.mkdir(parents=True, exist_ok=True)
    f.write_bytes(z)
    print(f"{f.name}: {n[0]} stop signs, {n[1]} signals, {n[2]} lights in photos, {len(z) / 1e3:.0f} kB ({len(raw)} unpacked)")
