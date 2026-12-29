"""Stop signs and traffic lights beside a level's road, and on the streets that meet it.

The same as San Francisco has, drawn by the same code (site/v3/game/world/signs.js), which stands each post beside its street. Only the sources differ, because other places have no
city list that can be read:
- Stop signs: OpenStreetMap, where they are points on the street, mostly with the way they face; and the signs that Mapillary recognized in street photos.
- Traffic lights: which junctions have them, from OpenStreetMap; where each light hangs, and whether on an arm, from street photos (tools/game/lights.py). A way in that no photo
  shows a light for gets one where the rule expects it, as in the city.
Where neither the map nor a photo has a stop sign, none is made up.

    python tools/tracks/road_signs.py site/v3/game/tracks/<id>
"""
from __future__ import annotations

import argparse
import collections
import concurrent.futures as cf
import json
import math
import subprocess
import sys
from pathlib import Path
from typing import Callable

import numpy as np
from pyproj import Transformer
from scipy.spatial import cKDTree

REPO_ROOT = Path(__file__).resolve().parents[2]
sys.path[:0] = [str(REPO_ROOT), str(REPO_ROOT / "tools" / "game")]
import lights as photo_lights  # noqa: E402
from roadgraph import RIDE_HIGHWAYS  # noqa: E402
from signs import SINCE, heads  # noqa: E402

from tools.tracks.foliage import _read_roads_bin, _TrackTerrain  # noqa: E402
from tools.tracks.pavement import resample  # noqa: E402

REACH = 350.0  # m from the runs: farther posts are never drawn (QUALITY in render/signs.js)
SIGHT = 60.0  # m from the runs within which photos are asked for stop signs
BOX = 200.0  # m: a larger question makes Mapillary time out
SAME, TURN = 15.0, 45.0  # m and degrees within which the map and the photos mean the same sign
STOP = "regulatory--stop--g1"
OFF_ROAD = {"footway", "path", "steps", "cycleway", "pedestrian", "bridleway", "corridor", "construction", "proposed", "platform", "elevator", "raceway"}
RANK = {"motorway": 7, "trunk": 6, "primary": 5, "secondary": 4, "tertiary": 3, "service": 0, "track": 0, "driveway": 0}  # of a way: what is not named here is an ordinary street, 1
BEFORE, KERB, OFF = 25.0, 4.5, 9.0  # m before a junction in which a sign stops for it; from the middle of its street to the sign; how far from there a photo may have it
UNLIKE = 0.6  # by so much another street must fit a photo's sign worse
IN_LEVEL = 9.0  # m from a street of the map to the one of the level that it is: the survey moves them


# @sec: the open map
def _nodes(osm: dict) -> dict[int, dict]:
    """Every point once: Overpass gives those of a street a second time, without what it knows about them."""
    out: dict[int, dict] = {}
    for q in osm["elements"]:
        if q["type"] == "node" and "lat" in q and ("tags" in q or q["id"] not in out):
            out[q["id"]] = q
    return out


def mapped(osm: dict, scene: Callable[[float, float], tuple[float, float]]) -> tuple[list[tuple], list[tuple], int]:
    """What OpenStreetMap has. scene: (lon, lat) -> x, z. -> (stop signs: x, z, the way their drivers travel in degrees from north, street), (signals: x, z, 1 with lights for walkers), and how many
    stop signs were left out because the map doesn't say whom they stop."""
    P = _nodes(osm)
    ways = [q for q in osm["elements"] if q["type"] == "way" and q.get("tags", {}).get("highway") in RIDE_HIGHWAYS and all(n in P for n in q["nodes"])]
    arms, on = collections.Counter(), collections.defaultdict(list)
    for w in ways:
        for i, n in enumerate(w["nodes"]):
            arms[n] += (i > 0) + (i < len(w["nodes"]) - 1)
            on[n].append((w, i))

    def at(n: int) -> np.ndarray:
        return np.array(scene(P[n]["lon"], P[n]["lat"]))

    def travel(w: dict, i: int, step: int) -> float | None:
        """The way somebody travels who passes point i of a street towards its end (step 1) or its beginning (-1)."""
        k = i - step if 0 <= i - step < len(w["nodes"]) else i
        v = at(w["nodes"][k + step]) - at(w["nodes"][k]) if 0 <= k + step < len(w["nodes"]) else np.zeros(2)
        return math.degrees(math.atan2(v[0], -v[1])) % 360 if v.any() else None

    def to_junction(w: dict, i: int, step: int) -> float:
        d, k = 0.0, i
        while 0 <= k + step < len(w["nodes"]):
            d += float(np.hypot(*(at(w["nodes"][k + step]) - at(w["nodes"][k]))))
            k += step
            if arms[w["nodes"][k]] >= 3:
                return d
        return math.inf

    stops, unclear = [], 0
    for n in sorted(n for n, q in P.items() if q.get("tags", {}).get("highway") == "stop" and n in on):
        t, got = P[n]["tags"], []
        if arms[n] >= 3:  # on the junction itself: only "all" says whom it stops
            if t.get("stop") == "all":
                got = [(w, i, step) for w, i in on[n] for step in (1, -1) if 0 <= i - step < len(w["nodes"])]
        else:
            w, i = on[n][0]
            said = {"forward": (1,), "backward": (-1,), "both": (1, -1)}.get(t.get("direction", t.get("traffic_signals:direction", "")))
            ahead = {s: to_junction(w, i, s) for s in (1, -1)}
            got = [(w, i, s) for s in said or ([min(ahead, key=ahead.get)] if ahead[1] != ahead[-1] else [])]
        ways_in = [(v, w["tags"].get("name", "")) for w, i, s in got if (v := travel(w, i, s)) is not None and not (w["tags"].get("oneway") == "yes" and s < 0)]
        unclear += not ways_in
        stops += [(*at(n), v, name) for v, name in ways_in]
    walk = [at(n) for n, q in P.items() if q.get("tags", {}).get("crossing") == "traffic_signals"]
    signals = []
    for n in sorted(n for n, q in P.items() if q.get("tags", {}).get("highway") == "traffic_signals" and n in on):
        g = at(n)
        signals.append((*g, int(any(np.hypot(*(p - g)) < 40 for p in walk) or P[n]["tags"].get("crossing") == "traffic_signals")))
    return stops, signals, unclear


# @sec: street photos
def squares_beside(runs: np.ndarray, reach: float) -> list[tuple[int, int]]:
    """Squares of BOX metres that hold everything within reach of the runs."""
    return sorted({(int(i), int(j)) for d in ((-reach, -reach), (-reach, reach), (reach, -reach), (reach, reach)) for i, j in np.floor((runs + d) / BOX)})


def in_squares(squares: list[tuple[int, int]], kinds: str, away: Callable[[float, float], tuple[float, float]], more: str = "") -> list[dict]:
    """What Mapillary recognized there of these kinds, each thing once. more: further fields, each after a comma. away: x, z -> lon, lat."""
    def one(q: tuple[int, int]) -> list[dict]:
        a, b = away(q[0] * BOX, (q[1] + 1) * BOX), away((q[0] + 1) * BOX, q[1] * BOX)
        return photo_lights.ask("map_features", fields="id,object_value,geometry,aligned_direction,last_seen_at" + more, bbox=f"{a[0]:.6f},{a[1]:.6f},{b[0]:.6f},{b[1]:.6f}", limit=2000, object_values=kinds)

    with cf.ThreadPoolExecutor(6) as pool:
        return list({f["id"]: f for page in pool.map(one, squares) for f in page}.values())


def seen(runs: np.ndarray, signals: list[tuple], away: Callable[[float, float], tuple[float, float]], ground: Callable[[float, float], float], spot: Callable[[dict], tuple[float, float]], cache: Path, log: Callable[[str], None]) -> dict:
    """What Mapillary recognized: { stops, lights }, its features as it gives them, the lights with their height. Kept in cache as long as the same places are asked for. away: x, z -> lon, lat."""
    squares = squares_beside(runs, SIGHT)
    asked = {"squares": [list(q) for q in squares], "signals": [[round(x), round(z)] for x, z, _ in signals]}
    if cache.exists():
        kept = json.loads(cache.read_text(encoding="utf-8"))
        if kept.get("asked") == asked:
            return kept
    import mapbox_vector_tile  # noqa: F401  before anything is asked

    stops = in_squares(squares, STOP, away)
    with cf.ThreadPoolExecutor(6) as pool:
        around = {f["id"]: f for page in pool.map(lambda s: photo_lights.around({"shape": {"coordinates": away(s[0], s[1])}}), signals) for f in page}
    if around:
        photo_lights.add_heights(around, ground, spot)
    got = {"asked": asked, "stops": stops, "lights": list(around.values())}
    cache.parent.mkdir(parents=True, exist_ok=True)
    cache.write_text(json.dumps(got), encoding="utf-8")
    log(f"signs: {len(stops)} stop signs and {len(around)} lights recognized in street photos, asked in {len(squares)} squares")
    return got


class Approaches:
    """Every way into every junction of the map, those from driveways and parking lots too."""

    def __init__(self, osm: dict, scene: Callable[[float, float], tuple[float, float]]):
        P = _nodes(osm)
        ways = [q for q in osm["elements"] if q["type"] == "way" and q.get("tags", {}).get("highway", "footway") not in OFF_ROAD and len(q["nodes"]) > 1 and all(n in P for n in q["nodes"])]
        at = {n: np.array(scene(P[n]["lon"], P[n]["lat"]), float) for w in ways for n in w["nodes"]}
        out = collections.defaultdict(list)  # point -> [(way, index, step away from it)]
        for w in ways:
            for i, n in enumerate(w["nodes"]):
                out[n] += [(w, i, s) for s in (1, -1) if 0 <= i + s < len(w["nodes"])]
        self.all: list[dict] = []
        self.at: dict[int, list[dict]] = {}
        self.every = {n for n, q in P.items() if q.get("tags", {}).get("stop") == "all" or q.get("tags", {}).get("highway") == "stop" and q["tags"].get("stop") == "all"}
        for n, arms in out.items():
            if len(arms) < 3:
                continue
            for w, i, s in arms:
                line, d, k, near = [at[n]], 0.0, i, {n}
                while d < BEFORE and 0 <= k + s < len(w["nodes"]):
                    k += s
                    d += float(np.hypot(*(at[w["nodes"][k]] - line[-1])))
                    line.append(at[w["nodes"][k]])
                    near.add(w["nodes"][k])
                    if len(out[w["nodes"][k]]) >= 3:
                        break
                t = w["tags"]
                one = {"yes": 1, "true": 1, "1": 1, "-1": -1}.get(t.get("oneway", ""), 1 if t.get("junction") == "roundabout" else 0)
                if d < 1:
                    continue
                self.all.append({"n": n, "line": np.array(line), "name": t.get("name", ""), "rank": RANK.get(t["highway"].removesuffix("_link"), 1), "in": one != s, "every": bool(near & self.every)})
                self.at.setdefault(n, []).append(self.all[-1])
        self.tree = cKDTree([a["line"][0] for a in self.all]) if self.all else None

    @staticmethod
    def way_in(a: dict, back: float) -> tuple[np.ndarray, np.ndarray]:
        """The place so many metres before the junction, and the way one travels there."""
        size = np.hypot(*np.diff(a["line"], axis=0).T)
        s = np.r_[0, np.cumsum(size)]
        back = min(back, float(s[-1]))
        k = min(int(np.searchsorted(s, back, side="right")) - 1, len(size) - 1)
        u = (a["line"][k + 1] - a["line"][k]) / max(size[k], 1e-9)
        return a["line"][k] + u * (back - s[k]), -u

    def misfit(self, a: dict, q: np.ndarray, way: float) -> float:
        """How badly a sign at q for those who travel this way (degrees) fits the right kerb of a way in: 0 perfect, inf not at all."""
        v = np.array([math.sin(math.radians(way)), -math.cos(math.radians(way))])
        best = math.inf
        for back in np.arange(0.0, float(np.hypot(*np.diff(a["line"], axis=0).T).sum()) + 0.1, 1.0):
            p, u = self.way_in(a, back)
            off = float(np.hypot(*(p + KERB * np.array([-u[1], u[0]]) - q)))
            turn = math.degrees(math.acos(float(np.clip(u @ v, -1, 1))))
            if off < OFF and turn < TURN:
                best = min(best, off / 4 + turn / 25 + back / 50)
        return best

    def main(self, a: dict) -> bool:
        """Does it go on through the junction as the larger street, or as the one that others only end at?"""
        rest = [b for b in self.at[a["n"]] if b is not a]
        u = self.way_in(a, 8.0)[1]
        ahead = [b for b in rest if -(self.way_in(b, 8.0)[1] @ u) > 0.7]
        if not ahead:
            return False
        on = max(ahead, key=lambda b: (b["name"] == a["name"] != "", -(self.way_in(b, 8.0)[1] @ u)))
        side = [b for b in rest if b is not on]
        return any(b["rank"] < a["rank"] for b in side) or len(side) == 1 and side[0]["rank"] <= a["rank"]


def placed(photos: list[tuple], ways: Approaches, stops: list[tuple], in_level: Callable[[np.ndarray, np.ndarray], bool]) -> tuple[list[tuple], int]:
    """Photos show a sign but not whose it is: give each to the way in at whose right kerb it stands. photos, stops: x, z, way, name; stops: the map's. in_level: is there a street of the level at a
    place, going this way? -> (signs as in stops, how many were left out: on no street of the level, two streets fit alike, or on the main street with no sign that the others have to stop too)"""
    got: dict[int, dict] = {}
    lost = 0
    for x, z, way, _ in photos:
        q, fits = np.array([x, z]), []
        for i in ways.tree.query_ball_point(q, BEFORE + OFF + KERB) if ways.tree else []:
            if ways.all[i]["in"] and (m := ways.misfit(ways.all[i], q, way)) < math.inf:
                fits.append((m, i))
        fits.sort()
        lost += 1  # until it is told whose it is
        if not fits:
            continue
        a = ways.all[fits[0][1]]
        same = [i for m, i in fits if a["name"] and ways.all[i]["name"] == a["name"]]  # two junctions of one street close to each other are no doubt
        if any(m - fits[0][0] < UNLIKE for m, i in fits[1:] if i not in same):
            continue
        p, u = ways.way_in(a, 6.0)
        if in_level(p, u):
            lost -= 1
            got.setdefault(id(a), {"a": a, "sign": (float(p[0]), float(p[1]), math.degrees(math.atan2(u[0], -u[1])) % 360, a["name"])})

    def stopped(b: dict) -> bool:
        p, u = ways.way_in(b, 6.0)
        w = math.degrees(math.atan2(u[0], -u[1]))
        return id(b) in got or any(math.hypot(s[0] - p[0], s[1] - p[1]) < SAME and abs((s[2] - w + 180) % 360 - 180) < TURN for s in stops)

    out = []
    for g in got.values():
        a = g["a"]
        rest = [b for b in ways.at[a["n"]] if b is not a and b["in"] and b["rank"] > 0]
        if not ways.main(a) or a["every"] or rest and sum(map(stopped, rest)) >= min(2, len(rest)):
            out.append(g["sign"])
        else:
            lost += 1
    return out, lost


def _way(p: np.ndarray) -> np.ndarray:
    """The way a line goes at each of its points."""
    t = np.gradient(p, axis=0)
    return t / np.maximum(np.hypot(*t.T), 1e-9)[:, None]


def together(stops: list[tuple], photos: list[tuple]) -> list[tuple]:
    """The map's signs and those only photos show."""
    out = list(stops)
    for p in photos:
        if not any(math.hypot(q[0] - p[0], q[1] - p[1]) < SAME and abs((q[2] - p[2] + 180) % 360 - 180) < TURN for q in out):
            out.append(p)
    return out


# @sec: the step
def add_signs(level: Path, lidar_dir: Path, *, log: Callable[[str], None] = print) -> dict:
    """The step of roadside.py: write signs.json of a finished level and name it in roads.json; a level without signs gets no file."""
    meta = json.loads((level / "meta.json").read_text(encoding="utf-8"))
    tid, x0, y0 = meta.get("id", level.resolve().name), meta["x0"], meta["y0"]
    to, back = Transformer.from_crs(4326, meta["crs"], always_xy=True), Transformer.from_crs(meta["crs"], 4326, always_xy=True)

    def scene(lon: float, lat: float) -> tuple[float, float]:
        x, y = to.transform(lon, lat)
        return x - x0, y0 - y

    def spot(g: dict) -> tuple[float, float]:
        return scene(*g["coordinates"])

    land = _TrackTerrain(level)
    runs = np.array([[q[0], q[2]] for r in json.loads((level / "routes.json").read_text(encoding="utf-8"))["routes"] for q in r["poly"]])
    tree = cKDTree(runs)

    def close(rows: list[tuple]) -> list[tuple]:
        return [q for q in rows if tree.query(q[:2])[0] < REACH]

    cache = lidar_dir.parent / f"{tid}_osm.json"
    osm = json.loads(cache.read_text(encoding="utf-8")) if cache.exists() else {"elements": []}
    if not any(q.get("tags", {}).get("highway") == "stop" for q in osm["elements"] if q["type"] == "node"):
        log(f"signs: no stop signs in {cache.name}; map data from before this step never has them (build_track.py --force-osm asks again)")
    stops, signals, unclear = mapped(osm, scene)
    stops, signals = close(stops), close(signals)
    try:
        photos = seen(runs, signals, lambda x, z: back.transform(x + x0, y0 - z), lambda x, z: float(land.at(np.array([x]), np.array([z]))[0]), spot, lidar_dir.parent / f"{tid}_signs.json", log)
    except (OSError, ValueError, ImportError) as err:
        log(f"signs: street photos could not be read ({err}); from the map alone")
        photos = {"stops": [], "lights": []}
    known = [(*spot(f["geometry"]), (f["aligned_direction"] + 180) % 360, "") for f in sorted(photos["stops"], key=lambda f: f["id"]) if "aligned_direction" in f and (f.get("last_seen_at") or "") >= SINCE]  # a sign faces the drivers it stops
    level_lines = [resample(xy, 2.0)[1] for xy, _ in _read_roads_bin(level / "roads.bin")[0]]
    level_at, level_way = cKDTree(np.concatenate(level_lines)), np.concatenate([_way(p) for p in level_lines])

    def in_level(p: np.ndarray, u: np.ndarray) -> bool:
        return any(abs(level_way[i] @ u) > 0.8 for i in level_at.query_ball_point(p, IN_LEVEL))

    own, lost = placed(close(known), Approaches(osm, scene), stops, in_level)
    both = together(stops, own)
    if lost:
        log(f"signs: {lost} stop signs in photos left out: on no street of the level, not clear whose, or on the main street with none for the others")
    names: dict[str, int] = {}
    out = {
        "v": 1,
        "names": [],
        "stops": sorted([round(float(x) * 10), round(float(z) * 10), round(a / 90) % 4, names.setdefault(name, len(names)), round(a) % 360] for x, z, a, name in both),
        "signals": sorted([round(float(x) * 10), round(float(z) * 10), w] for x, z, w in signals),
        "heads": heads(photos["lights"], to, (x0, y0)),
        "placed": [0, 0, 0],  # stop signs, lights, and how many of these by rule: what the game makes of them, below
    }
    out["names"] = list(names)
    head, file = json.loads((level / "roads.json").read_text(encoding="utf-8")), level / "signs.json"
    had = head.pop("signs", None)
    if out["stops"] or out["signals"]:
        head["signs"] = file.name
        file.write_text(json.dumps(out, separators=(",", ":")) + "\n", encoding="utf-8")
    if had or "signs" in head:
        (level / "roads.json").write_text(json.dumps(head, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
    if "signs" not in head:
        log(f"signs: none here, neither on the map nor in photos{f'; {unclear} on the map do not say whom they stop' if unclear else ''}")
        return out
    checked = json.loads(subprocess.run(["node", str(REPO_ROOT / "tools" / "tracks" / "check_build.mjs"), str(level)], check=True, stdout=subprocess.PIPE, text=True, encoding="utf-8").stdout.splitlines()[0])  # the build rules
    out["placed"] = [checked["stop"], checked["light"], checked["lightByRule"]]
    file.write_text(json.dumps(out, separators=(",", ":")) + "\n", encoding="utf-8")
    log(f"signs: {checked['stop']} stop signs stand ({len(stops)} known from the map, {len(both) - len(stops)} only from photos{f', {unclear} on the map do not say whom they stop' if unclear else ''}); "
        f"{checked['light']} traffic lights at {len(signals)} mapped signals, {checked['lightByRule']} of them by rule")
    return out


def main() -> int:
    """Command line."""
    from microclimate.paths import data_dir

    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("level", type=Path)
    a = ap.parse_args()
    tid = json.loads((a.level / "meta.json").read_text(encoding="utf-8")).get("id", a.level.resolve().name)
    add_signs(a.level, Path(data_dir()) / "raw" / "tracks" / f"{tid}_lidar")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
