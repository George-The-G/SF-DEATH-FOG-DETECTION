"""The traffic lights that street photos show around San Francisco's signals, with place, facing, kind and height, for signs.py.

    python tools/game/lights.py <photo-lights.json.gz>

Places, facing and kinds are what Mapillary recognized (map features). Their height is worked out here, from the recorded places and from how big the light
looks, and for the high ones whether the photos show a pole right under them. That tells lights on an arm over the road from those on posts.
Needs mapbox-vector-tile, and MAPILLARY_TOKEN or an environment that adds the key on the way. Takes about twenty minutes.
"""

import base64
import gzip
import json
import math
import os
import statistics
import struct
import sys
import time
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools/game"))

from photos import spot, turn  # noqa: E402
from signs import HIGH, KINDS, POST, SINCE, is_signal, rows  # noqa: E402

CAMERA = 2.0  # m over the ground: most cameras are on or in cars
TALL = 1.07  # m: a head with three lamps


def ask(path, **q):
    key = os.environ.get("MAPILLARY_TOKEN")
    head = {"User-Agent": "street-photos/1.0", **({"Authorization": f"OAuth {key}"} if key else {})}
    for wait in (1, 4, 15, 30, None):
        try:
            with urllib.request.urlopen(urllib.request.Request(f"https://graph.mapillary.com/{path}?{urllib.parse.urlencode(q)}", headers=head), timeout=60) as f:
                return json.load(f).get("data", [])
        except (OSError, ValueError):
            if wait is None:
                raise
            time.sleep(wait)


def around(signal):
    """What is recognized within 45 m of a signal."""
    lon, lat = signal["shape"]["coordinates"]
    a, b = 45 / 88000, 45 / 111000
    values = ",".join(f"object--traffic-light--{k}{s}" for k in KINDS for s in ("", "-front", "-side", "-back"))
    box = f"{lon - a:.6f},{lat - b:.6f},{lon + a:.6f},{lat + b:.6f}"
    return ask("map_features", fields="id,object_value,geometry,aligned_direction,last_seen_at", bbox=box, limit=2000, object_values=values)


def ground():
    """The city's heights: (x, z) -> m. The file is described in site/v3/game/world/terrain.js."""
    b = (ROOT / "site/v3/game/data/terrain_city.bin").read_bytes()
    fine = b[:4] == struct.pack("<I", 0x32544644)
    nx, nz, x0, z0, cell = struct.unpack_from("<IIfff", b, 4)
    base, step = struct.unpack_from("<ff", b, 24) if fine else (0, 0.01)
    d = np.frombuffer(b, "<i2", nx * nz, 32 if fine else 24).reshape(nz, nx).astype(np.int64).copy()
    d[:, 0] = np.cumsum(d[:, 0])
    h = base + np.cumsum(d, 1) * step

    def at(x, z):
        i, j = min(nx - 1.001, max(0, (x - x0) / cell)), min(nz - 1.001, max(0, (z - z0) / cell))
        a, c = int(i), int(j)
        u, v = i - a, j - c
        return (h[c, a] * (1 - u) + h[c, a + 1] * u) * (1 - v) + (h[c + 1, a] * (1 - u) + h[c + 1, a + 1] * u) * v

    return at


def ray(m, u, v):
    """The way a point of a photo (0 to 1, from its upper left) is seen: (right, down, ahead) of the camera."""
    if m["camera_type"] in ("spherical", "equirectangular"):
        lon, lat = (u - 0.5) * 2 * math.pi, (0.5 - v) * math.pi
        return np.array([math.sin(lon) * math.cos(lat), -math.sin(lat), math.cos(lon) * math.cos(lat)])
    w, h = m["width"], m["height"]
    f, k1, k2 = (list(m.get("camera_parameters") or [0.85]) + [0, 0])[:3]
    x, y = (u - 0.5) * w / max(w, h) / f, (v - 0.5) * h / max(w, h) / f
    r = t = math.hypot(x, y)
    for _ in range(8):  # undo the lens
        t = r / (1 + k1 * t * t + k2 * t**4)
    if m["camera_type"] == "fisheye":
        k = math.sin(t) / r if r else 1
        return np.array([x * k, y * k, math.cos(t)])
    k = t / r if r else 1
    return np.array([x * k, y * k, 1.0])


def outlines(geometry):
    """The outer lines of what was recognized in a photo, in 0 to 1 from its upper left."""
    import mapbox_vector_tile

    for layer in mapbox_vector_tile.decode(base64.b64decode(geometry), default_options={"y_coord_down": True}).values():
        for f in layer["features"]:
            c = f["geometry"]["coordinates"]
            for poly in [c] if f["geometry"]["type"] == "Polygon" else c:
                yield [(u / layer["extent"], v / layer["extent"]) for u, v in poly[0]]


def box(geometry):
    """Left, top, right, bottom of an outline, or None."""
    p = [q for line in outlines(geometry) for q in line]
    return (*map(min, zip(*p)), *map(max, zip(*p))) if p else None


def height(feature, seen, photos, at, spot=spot):
    """How high a light hangs over the ground, or None, and the photos that show it best: [(photo, box), ...]. Two measures that go wrong for different reasons, half of each:
    from the recorded places of light and camera, and from how big a light of known size looks."""
    x, z = spot(feature["geometry"])
    placed, sized, best = [], [], []
    for photo, outline in seen:
        m = photos.get(photo)
        b = m and m.get("computed_geometry") and m.get("computed_rotation") and box(outline)
        if not b:
            continue
        back, u = turn(m["computed_rotation"]).T, (b[0] + b[2]) / 2
        top, mid, low = (back @ ray(m, u, v) for v in (b[1], (b[1] + b[3]) / 2, b[3]))
        rise = [r[2] / max(1e-6, math.hypot(r[0], r[1])) for r in (top, mid, low)]
        if rise[0] > rise[2]:
            far = TALL / (rise[0] - rise[2])
            sized.append(CAMERA + far * rise[1])
            if 6 < far < 30 and b[3] - b[1] > 0.012:
                best.append((abs(far - 14), photo, b))
        cx, cz = spot(m["computed_geometry"])
        d = math.hypot(x - cx, z - cz)
        off = (math.degrees(math.atan2(mid[0], mid[1]) - math.atan2(x - cx, cz - z)) + 180) % 360 - 180
        if 5 < d < 45 and abs(off) < 8:  # else the photo's recorded place or heading is wrong
            placed.append(CAMERA + d * rise[1] + at(cx, cz) - at(x, z))
    both = [statistics.median(k) for k in (placed, sized) if k]
    return (round(float(sum(both) / len(both)), 2) if both else None), [(p, b) for _, p, b in sorted(best)[:3]]


def under(b, things):
    """How much of the space under a light has a pole in it, 0 to 1. On a post there is one, under an arm there is street."""
    x0, y0, x1, y1 = b
    h, beside, best = y1 - y0, 1.3 * max(x1 - x0, (y1 - y0) * 0.3), 0
    for d in things:
        if d["value"] not in ("object--support--pole", "object--support--utility-pole"):
            continue
        for line in outlines(d["geometry"]):
            n = 0
            for i in range(10):
                y = y1 + h * (0.5 + i / 4)
                xs = [p[0] + (q[0] - p[0]) * (y - p[1]) / (q[1] - p[1]) for p, q in zip(line, line[1:] + line[:1]) if (p[1] > y) != (q[1] > y)]
                n += bool(xs) and min(xs) < x1 + beside and max(xs) > x0 - beside
            best = max(best, n / 10)
    return best


def add_heights(found, at, spot=spot):
    """Give the drivers' lights among found (id -> feature) their "height". at: the ground (x, z) -> m; spot: a photo's or a light's geometry -> x, z. -> how many got one"""
    want = [i for i, f in found.items() if "general" in f["object_value"] and not f["object_value"].endswith("side") and (f.get("last_seen_at") or "") >= SINCE]
    print("heights wanted of", len(want), "of", len(found), "lights", flush=True)

    def sightings(i):
        return [(d["image"]["id"], d["geometry"]) for d in ask(f"{i}/detections", fields="image,geometry") if d.get("image")][:8]

    with ThreadPoolExecutor(20) as ex:
        seen = dict(zip(want, ex.map(sightings, want)))
    ids = sorted({p for s in seen.values() for p, _ in s})
    print(len(ids), "photos", flush=True)
    fields = "id,computed_geometry,computed_rotation,camera_parameters,camera_type,width,height"
    with ThreadPoolExecutor(8) as ex:
        pages = ex.map(lambda k: ask("images", image_ids=",".join(ids[k : k + 50]), fields=fields), range(0, len(ids), 50))
        photos = {m["id"]: m for page in pages for m in page}
    show = {}
    for i in want:
        h, best = height(found[i], seen[i], photos, at, spot)
        if h is not None:
            found[i]["height"] = h
            if h > HIGH and best:
                show[i] = best
    ids = sorted({p for b in show.values() for p, _ in b})
    print(sum("height" in f for f in found.values()), "heights;", len(show), "are high, to be looked at in", len(ids), "photos", flush=True)

    def poles(p):  # only what is needed of it: some photos hold hundreds of outlines
        return [d for d in ask(f"{p}/detections", fields="value,geometry") if "--support--" in d["value"]]

    with ThreadPoolExecutor(20) as ex:
        things = dict(zip(ids, ex.map(poles, ids)))
    for i, best in show.items():
        found[i]["pole"] = round(statistics.median(under(b, things[p]) for p, b in best), 2)
    return sum("height" in f for f in found.values())


if __name__ == "__main__":
    import mapbox_vector_tile  # noqa: F401  before anything is asked

    signals = [r for r in rows(None, "ybh5-27n2") if is_signal(r)]
    with ThreadPoolExecutor(6) as ex:
        found = {f["id"]: f for page in ex.map(around, signals) for f in page}
    add_heights(found, ground())
    Path(sys.argv[1]).write_bytes(gzip.compress(json.dumps(list(found.values())).encode(), 9, mtime=0))
    print(sum(f.get("pole", 0) > POST for f in found.values()), "of them stand on a post", flush=True)
