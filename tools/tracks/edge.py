"""What edges a level's road: asphalt curbs, marker posts and gravel turnouts, written to edge.json of a finished level.
A step of every build (roadside.py); alone:

    python tools/tracks/edge.py <level folder> [--lidar <folder with road_points.npz>] [--photos <cache.json>]

The same rules for every road, no settings for single ones:
- Curbs: where Mapillary's own recognition sees a curb in most of the street photos that look at that side of the road. The laser cannot tell a curb from a ridge of
  dirt or a cut bank (docs/journal/city/2026-12-28-road-edge.md), so a road without recognized photos gets none.
- Marker posts: along the outside of tight bends, spaced by the rule for delineators (MUTCD, table 3F-1).
- Turnouts: ground beside the asphalt that is nearly in the road's own plane and wide enough to pull out on, from the laser's ground points.
Places are given as street, side (-1 left, 1 right, going from its first to its last point) and metres along it, so the file belongs to the roads.bin beside it.
"""
from __future__ import annotations

import argparse
import base64
import collections
import concurrent.futures as cf
import json
import math
import os
import subprocess
import sys
import time
import urllib.parse
import urllib.request
from collections.abc import Callable
from pathlib import Path

import numpy as np
from pyproj import Transformer
from scipy import ndimage as nd
from scipy.spatial import cKDTree

REPO_ROOT = Path(__file__).resolve().parents[2]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from tools.tracks.foliage import _read_roads_bin  # noqa: E402
from tools.tracks.near import level_streets  # noqa: E402
from tools.tracks.pavement import _bridge, _normals, fit_planes, resample  # noqa: E402

STEP = 2.0  # m along the road between the places looked at
JOINT = 8.0  # m round a junction that stay free
ALONG = 60.0  # m a run goes along a street at least, or it only crosses it

# curbs
API = "https://graph.mapillary.com"
PHOTO_EVERY = 12.0  # m
PER_PLACE = 5  # photos: the middle one of each year, way of looking and kind
CAMERA_M = 2.0  # height of a camera on a car
SEES = (3.0, 14.0)  # m ahead in which a photo shows the edge well enough to count
SHARE, LEAST = 0.4, 2  # of the photos that see a place, how many must show the curb, and how many there must be
CURB_OUT = 0.45  # m a curb reaches beyond the asphalt of its street
CURB_RUN, CURB_GAP, CURB_H = 12.0, 14.0, 0.15  # m: shortest curb, longest hole closed, height (asphalt dikes are about 6 inches)

# posts
BEND_R = 150.0  # m: bends tighter than this have posts
POST_OUT = 0.9  # m outside the edge of the asphalt

# turnouts
CELL = 0.5  # m across the road
WIDE, LONG, WIDEST = 3.0, 12.0, 12.0  # m: least width beyond the edge, least length, and as far as it is looked for
FLAT, LEAN = 0.2, 0.08  # m off the road's plane at the edge, and how much more a metre farther out
ROUGH = 0.12  # m between neighbouring cells: more is a bank or a ditch


# @sec: the road
def streets(track_dir: Path) -> list[dict]:
    """The streets the runs go down, as places every STEP metres: { e, s, p, r (to the right), hw, near (on a run), free (on a run and away from junctions),
    walk (width of the sidewalk left and right, 0 none), patches (x, z, radius of the asphalt where streets meet) }."""
    edges, nodes = _read_roads_bin(track_dir / "roads.bin")
    runs = json.loads((track_dir / "routes.json").read_text(encoding="utf-8"))["routes"]
    tree = cKDTree(np.array([[q[0], q[2]] for r in runs for q in r["poly"]]))
    ends = collections.Counter(tuple(np.round(xy[k], 1)) for xy, _ in edges for k in (0, -1))
    joints = [(x, z, r) for x, z, r in nodes if ends[tuple(np.round((x, z), 1))] != 2]
    roads, walk = track_dir / "roads.json", [(0, 0)] * len(edges)
    if roads.exists() and "sidewalks" in json.loads(roads.read_text(encoding="utf-8")):
        walk = [s["walk"] for s in level_streets(track_dir) if "pts" in s]
    out = []
    for e, (xy, hw) in enumerate(edges):
        s, p = resample(xy, STEP)
        near = np.zeros(len(p), bool)  # a run may use only a part of a street, and keeps to one side of a wide one
        for a, b in _runs(tree.query(p)[0] < hw + 2, 30.0, ALONG):
            near[a:b + 1] = True
        if not near.any():
            continue
        free = near.copy()
        for x, z, r in joints:
            free &= np.hypot(p[:, 0] - x, p[:, 1] - z) > r + JOINT
        out.append({"e": e, "s": s, "p": p, "r": _normals(p), "hw": hw, "near": near, "free": free, "walk": walk[e], "patches": nodes})
    return out


def _runs(on: np.ndarray, gap: float, least: float) -> list[tuple[int, int]]:
    """Stretches that are on, with short holes closed and short stretches left out. -> [(first, last)]"""
    k = int(round(gap / STEP))
    on = nd.binary_closing(np.pad(on, k + 1), np.ones(k + 1))[k + 1:-(k + 1)] if k else on
    lab, _ = nd.label(on)
    return [(c.start, c.stop - 1) for (c,) in nd.find_objects(lab) if (c.stop - 1 - c.start) * STEP >= least]


# @sec: curbs from photos
def _ask(path: str, **q: str) -> list[dict]:
    """One question to Mapillary. The key comes from MAPILLARY_TOKEN, or is added on the way where the environment does that."""
    token = os.environ.get("MAPILLARY_TOKEN")
    req = urllib.request.Request(f"{API}/{path}?{urllib.parse.urlencode(q)}", headers={"User-Agent": "level-generator/1.0", **({"Authorization": f"OAuth {token}"} if token else {})})
    for wait in (0, 1, 3):
        time.sleep(wait)
        try:
            with urllib.request.urlopen(req, timeout=40) as r:
                return json.load(r).get("data", [])
        except (OSError, ValueError) as err:
            last = err
    raise RuntimeError(f"Mapillary: {last}")


def _outline(b64: str) -> list[list[float]]:
    """The points of a recognized shape as shares of the picture, right and down."""
    import mapbox_vector_tile

    out = []
    for layer in mapbox_vector_tile.decode(base64.b64decode(b64), default_options={"y_coord_down": True}).values():
        for f in layer["features"]:
            c = f["geometry"]["coordinates"]
            for poly in c if f["geometry"]["type"] == "MultiPolygon" else [c]:
                out += [[round(x / layer["extent"], 3), round(y / layer["extent"], 3)] for x, y in poly[0]]
    return out


def fetch_photos(track_dir: Path, cache: Path, log: Callable[[str], None] = print) -> list[dict]:
    """What Mapillary recognized as curb or fence in photos along the runs, kept in cache. -> [{ x, z, look (degrees from north), round, seen (shapes in all), curbs, fences }]"""
    if cache.exists():
        kept = json.loads(cache.read_text(encoding="utf-8"))
        if all("fences" in q for q in kept):  # a cache from before fences were kept is asked for again
            return kept
    import mapbox_vector_tile  # noqa: F401  before anything is asked: a cache made without it would have no shapes

    m = json.loads((track_dir / "meta.json").read_text(encoding="utf-8"))
    away, back = Transformer.from_crs(m["crs"], 4326, always_xy=True), Transformer.from_crs(4326, m["crs"], always_xy=True)
    places = [(st["p"][i], st["r"][i]) for st in streets(track_dir) for i in range(0, len(st["p"]), int(PHOTO_EVERY / STEP)) if st["near"][i]]

    def look(place: tuple[np.ndarray, np.ndarray]) -> list[dict]:
        p, r = place
        lon, lat = away.transform(m["x0"] + p[0], m["y0"] - p[1])
        e = 0.0001
        way = math.degrees(math.atan2(r[1], r[0]))  # of the road, from north
        groups = collections.defaultdict(list)
        for q in _ask("images", fields="id,captured_at,is_pano,compass_angle,computed_compass_angle,computed_geometry,geometry", bbox=f"{lon - e:.5f},{lat - e:.5f},{lon + e:.5f},{lat + e:.5f}", limit="100"):
            c = q.get("computed_compass_angle", q.get("compass_angle"))
            g = q.get("computed_geometry") or q.get("geometry")
            if c is None or not g:
                continue
            off = abs((c - way + 180) % 360 - 180)
            if q.get("is_pano") or min(off, 180 - off) < 30:
                groups[(q["captured_at"] // 31_557_600_000, off > 90, bool(q.get("is_pano")))].append((q["id"], c, g["coordinates"]))
        out = []
        for key in sorted(groups, reverse=True)[:PER_PLACE]:
            pid, c, (lo, la) = groups[key][len(groups[key]) // 2]
            shapes = _ask(f"{pid}/detections", fields="value,geometry")
            if shapes:
                x, y = back.transform(lo, la)
                out.append({"x": round(x - m["x0"], 1), "z": round(m["y0"] - y, 1), "look": round(c, 1), "round": key[2], "seen": len(shapes),
                            **{k + "s": [_outline(d["geometry"]) for d in shapes if d["value"] == f"construction--barrier--{k}"] for k in ("curb", "fence")}})
        return out

    with cf.ThreadPoolExecutor(12) as pool:
        photos = [q for some in pool.map(look, places) for q in some]
    cache.parent.mkdir(parents=True, exist_ok=True)
    cache.write_text(json.dumps(photos), encoding="utf-8")
    log(f"road edge: {len(photos)} recognized photos at {len(places)} places")
    return photos


def on_patch(st: dict, side: int) -> np.ndarray:
    """Per place of a street: would a curb on that side (-1 left, 1 right) stand on the round patch of asphalt where streets meet? It can reach farther out than the street is wide."""
    q = st["p"] + st["r"] * side * (st["hw"] + CURB_OUT)
    return np.array([np.hypot(*(q - n[:2]).T) < n[2] + 0.1 for n in st.get("patches", ())]).reshape(-1, len(q)).any(0)


def curbs(road: list[dict], photos: list[dict]) -> list[list]:
    """Where most photos show a curb. -> [[street, side, from, to, height in cm], ...]"""
    if not road or not photos:
        return []
    P = np.concatenate([st["p"] for st in road])
    R = np.concatenate([st["r"] for st in road])
    which = np.concatenate([np.full(len(st["p"]), k) for k, st in enumerate(road)])
    first = np.concatenate([[0], np.cumsum([len(st["p"]) for st in road])])
    yes, all_ = np.zeros((2, len(P))), np.zeros((2, len(P)))
    d, at = cKDTree(P).query([[q["x"], q["z"]] for q in photos])
    for q, dist, i in zip(photos, d, at):
        if dist > 8:
            continue
        lo, hi = first[which[i]], first[which[i] + 1] - 1
        way = math.degrees(math.atan2(R[i, 1], R[i, 0]))
        turn = (q["look"] - way + 180) % 360 - 180
        lat0 = float((np.array([q["x"], q["z"]]) - P[i]) @ R[i])
        for f in (1, -1) if q["round"] else ((1,) if abs(turn) < 90 else (-1,)):
            a, b = sorted(int(i + f * v / STEP) for v in SEES)
            all_[:, max(lo, a):min(hi, b) + 1] += 1
        hit = np.zeros(yes.shape, bool)
        for shape in q["curbs"]:
            v = np.array(shape).reshape(-1, 2) - 0.5
            if not len(v):
                continue
            aside, down = (v[:, 0] * 360, v[:, 1] * 180) if q["round"] else (np.degrees(np.arctan(v[:, 0] * 1.4)), np.degrees(np.arctan(v[:, 1] * 1.05)))
            far = CAMERA_M / np.tan(np.radians(np.maximum(down, 1.0)))
            al, la = far * np.cos(np.radians(turn + aside)), lat0 + far * np.sin(np.radians(turn + aside))
            ok = (down > 6) & (np.abs(la) > 1.5) & (np.abs(la) < 9) & (np.abs(al) < SEES[1] + 2)
            for k in (0, 1):
                m = ok & ((la > 0) == bool(k))
                if m.sum() > 1:
                    hit[k, max(lo, int(i + al[m].min() / STEP)):min(hi, int(i + al[m].max() / STEP)) + 1] = True
        yes += hit & (all_ > 0)
    out = []
    for k, st in enumerate(road):
        c = slice(first[k], first[k + 1])
        for side in (0, 1):
            on = (all_[side, c] >= LEAST) & (yes[side, c] >= SHARE * np.maximum(all_[side, c], 1)) & st["free"] & ~on_patch(st, side * 2 - 1)
            out += [[st["e"], side * 2 - 1, round(st["s"][a], 1), round(st["s"][b], 1), round(CURB_H * 100)] for a, b in _runs(on, CURB_GAP, CURB_RUN)]
    return out


# @sec: posts
def posts(road: list[dict], taken: list[list]) -> list[list]:
    """Along the outside of tight bends, 3 sqrt(R - 50) feet apart (R in feet), at least 20 and at most 300 ft. taken: turnouts, which stay open. -> [[street, side, at], ...]"""
    out = []
    for st in road:
        t = np.unwrap(np.arctan2(-st["r"][:, 0], st["r"][:, 1]))
        k = nd.gaussian_filter1d(np.gradient(t, STEP), 4.0 / STEP)  # + turns right (z points south), so the outside is on the left
        for sign in (1, -1):
            for a, b in _runs((k * sign > 1 / BEND_R) & st["free"], 4.0, 10.0):
                shut = [(u[2], u[2] + (len(u[3]) - 1) * u[4]) for u in taken if u[0] == st["e"] and u[1] == -sign]
                s = st["s"][a]
                while s <= st["s"][b]:
                    if not any(u - 1 < s < v + 1 for u, v in shut):
                        out.append([st["e"], -sign, round(float(s), 1)])
                    feet = 3.2808 / max(1 / 2000, abs(float(np.interp(s, st["s"], k))))
                    s += min(300.0, max(20.0, 3 * math.sqrt(max(0.0, feet - 50)))) / 3.2808
    return out


# @sec: turnouts
def turnouts(road: list[dict], pts: np.ndarray) -> list[list]:
    """Flat ground beside the asphalt. -> [[street, side, from, [width beyond the edge every step, dm], step], ...]"""
    out = []
    n = int(WIDEST / CELL)
    for st in road:
        p, r = st["p"], st["r"]
        near = pts[cKDTree(p).query(pts[:, :2], distance_upper_bound=st["hw"] + WIDEST + 1)[0] < np.inf]
        if len(near) < 100:
            continue
        y, bank = (_bridge(v, 10) for v in fit_planes(p, near))
        i = cKDTree(p).query(near[:, :2])[1]
        lat = ((near[:, :2] - p[i]) * r[i]).sum(1)
        h = near[:, 2] - y[i] - lat * bank[i]
        for side in (-1, 1):
            c = np.floor((lat * side - st["hw"]) / CELL).astype(int)
            ok = np.isfinite(h) & (c >= 0) & (c < n)
            cnt, sm = np.zeros((len(p), n)), np.zeros((len(p), n))
            np.add.at(cnt, (i[ok], c[ok]), 1)
            np.add.at(sm, (i[ok], c[ok]), h[ok])
            cnt, sm = (nd.uniform_filter1d(v, 3, axis=0) for v in (cnt, sm))  # 6 m along the road
            H = np.where(cnt > 0.3, sm / np.maximum(cnt, 1e-6), np.nan)
            good = np.abs(H) < FLAT + LEAN * (np.arange(n) + 0.5) * CELL
            good[:, 1:] &= np.abs(np.diff(H, axis=1)) < ROUGH
            width = np.where(good.all(1), n, np.argmin(good, axis=1)) * CELL
            width = nd.gaussian_filter1d(nd.median_filter(width, 3), 1.0)
            for a, b in _runs((width >= WIDE) & st["free"], 0.0, LONG):
                out.append([st["e"], side, round(st["s"][a], 1), [round(float(w) * 10) for w in width[a:b + 1]], round(float(st["s"][1] - st["s"][0]), 3)])
    return out


# @sec: the file
def build_edge(track_dir: Path, pts: np.ndarray | None, photos: list[dict], log: Callable[[str], None] = print) -> dict:
    """Write edge.json of a finished level and name it in roads.json."""
    road = streets(track_dir)
    out = turnouts(road, pts) if pts is not None and len(pts) else []
    paved = {(st["e"], side) for st in road for side, w in zip((-1, 1), st["walk"]) if w}  # a sidewalk has a curb of its own, and there are no marker posts and no turnouts
    out = [t for t in out if (t[0], t[1]) not in paved]
    got = {"v": 1, "curbs": [c for c in curbs(road, photos) if (c[0], c[1]) not in paved], "posts": [q for q in posts(road, out) if (q[0], q[1]) not in paved], "turnouts": out}
    (track_dir / "edge.json").write_text(json.dumps(got, separators=(",", ":")) + "\n", encoding="utf-8")
    rj = track_dir / "roads.json"
    roads = json.loads(rj.read_text(encoding="utf-8"))
    if roads.get("edge") != "edge.json":
        roads["edge"] = "edge.json"
        rj.write_text(json.dumps(roads, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
    subprocess.run(["node", str(REPO_ROOT / "tools" / "tracks" / "check_build.mjs"), str(track_dir)], check=True)  # the build rules: no floating post, no broken curb
    log(f"road edge: {len(got['curbs'])} curbs, {sum(c[3] - c[2] for c in got['curbs']):.0f} m; {len(got['posts'])} marker posts; {len(out)} turnouts, {sum((len(t[3]) - 1) * t[4] for t in out):.0f} m")
    return got


def add_edge(track_dir: Path, lidar_dir: Path, *, photos: Path | None = None, log: Callable[[str], None] = print) -> dict:
    """The step of roadside.py. What a source is missing for is left out and said: turnouts without the survey, curbs without Mapillary."""
    tid = json.loads((track_dir / "meta.json").read_text(encoding="utf-8")).get("id", track_dir.resolve().name)
    pts, cache = None, lidar_dir / "road_points.npz"
    if cache.exists():
        with np.load(cache) as z:
            pts = z["pts"].astype(np.float64)
    else:
        log(f"road edge: no {cache.name} for {tid}, so no turnouts")
    try:
        seen = fetch_photos(track_dir, photos or lidar_dir.parent / f"{tid}_photos.json", log)
    except (RuntimeError, ImportError) as err:
        log(f"road edge: {err}; no curbs")
        seen = []
    return build_edge(track_dir, pts, seen, log)


def main() -> int:
    """Command line."""
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("level", type=Path)
    ap.add_argument("--lidar", type=Path)
    ap.add_argument("--photos", type=Path)
    a = ap.parse_args()
    raw = Path(os.environ.get("DEATHFOG_DATA", REPO_ROOT / "data")) / "raw" / "tracks"
    add_edge(a.level, a.lidar or raw / f"{a.level.resolve().name}_lidar", photos=a.photos)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
