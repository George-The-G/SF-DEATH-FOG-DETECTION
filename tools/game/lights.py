"""The traffic lights that street photos show around San Francisco's signals, with place, facing, kind and height, for signs.py.

    python tools/game/lights.py <photo-lights.json.gz>

Places, facing and kinds are what Mapillary recognized (map features). Their height is worked out here: a light's outline in a photo gives the angle it is seen under, its distance
is known, and the city's ground says how much higher or lower the camera stands. That tells lights on an arm over the road from those on posts.
Needs mapbox-vector-tile, and MAPILLARY_TOKEN or an environment that adds the key on the way. Takes about ten minutes.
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
from signs import KINDS, SINCE, is_signal, rows  # noqa: E402

CAMERA = 2.0  # m over the ground: most cameras are on or in cars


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


def middle(geometry):
    """The middle of a recognized outline in its photo, or None."""
    import mapbox_vector_tile

    p = []
    for layer in mapbox_vector_tile.decode(base64.b64decode(geometry), default_options={"y_coord_down": True}).values():
        for f in layer["features"]:
            c = f["geometry"]["coordinates"]
            p += [(q[0] / layer["extent"], q[1] / layer["extent"]) for q in (c[0] if f["geometry"]["type"] == "Polygon" else c[0][0])]
    return [(min(k) + max(k)) / 2 for k in zip(*p)] if p else None


def height(feature, seen, photos, at):
    """How high a light hangs over the ground, the middle of what its photos say, or None."""
    x, z = spot(feature["geometry"])
    out = []
    for photo, outline in seen:
        m = photos.get(photo)
        if not m or not m.get("computed_geometry") or not m.get("computed_rotation"):
            continue
        mid = middle(outline)
        if not mid:
            continue
        r = turn(m["computed_rotation"]).T @ ray(m, *mid)
        cx, cz = spot(m["computed_geometry"])
        d, flat = math.hypot(x - cx, z - cz), math.hypot(r[0], r[1])
        off = (math.degrees(math.atan2(r[0], r[1]) - math.atan2(x - cx, cz - z)) + 180) % 360 - 180
        if 5 < d < 45 and abs(off) < 8 and flat > 1e-6:  # else the photo's recorded place or heading is wrong
            out.append(CAMERA + d * r[2] / flat + at(cx, cz) - at(x, z))
    return round(float(statistics.median(out)), 2) if out else None


if __name__ == "__main__":
    import mapbox_vector_tile  # noqa: F401  before anything is asked

    signals = [r for r in rows(None, "ybh5-27n2") if is_signal(r)]
    with ThreadPoolExecutor(6) as ex:
        found = {f["id"]: f for page in ex.map(around, signals) for f in page}
    want = [i for i, f in found.items() if "general" in f["object_value"] and not f["object_value"].endswith("side") and (f.get("last_seen_at") or "") >= SINCE]
    print(len(found), "lights around", len(signals), "signals; heights wanted of", len(want), flush=True)

    def outlines(i):
        return [(d["image"]["id"], d["geometry"]) for d in ask(f"{i}/detections", fields="image,geometry") if d.get("image")][:8]

    with ThreadPoolExecutor(12) as ex:
        seen = dict(zip(want, ex.map(outlines, want)))
    ids = sorted({p for s in seen.values() for p, _ in s})
    print(len(ids), "photos", flush=True)
    fields = "id,computed_geometry,computed_rotation,camera_parameters,camera_type,width,height"
    with ThreadPoolExecutor(8) as ex:
        pages = ex.map(lambda k: ask("images", image_ids=",".join(ids[k : k + 50]), fields=fields), range(0, len(ids), 50))
        photos = {m["id"]: m for page in pages for m in page}
    at, n = ground(), 0
    for i in want:
        h = height(found[i], seen[i], photos, at)
        if h is not None:
            found[i]["height"] = h
            n += 1
    Path(sys.argv[1]).write_bytes(gzip.compress(json.dumps(list(found.values())).encode(), 9, mtime=0))
    print(n, "heights", flush=True)
