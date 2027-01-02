"""Where a level's road is not good pavement, written to surface.json of a finished level: really bad pavement, or dirt.
A step of every build (features.py); alone, on any built level, also without the laser survey:

    python tools/tracks/surface.py <level folder>

Two sources, the second wins:
- the map's own tags: a way with an unpaved `surface` is dirt, one with a bad `smoothness` is bad pavement;
- what someone who knows the road says, as [[surface]] in source/level.toml: kind = "good", "bad" or "dirt", from and to = "lat,lon" on one of its runs, or on one street of the level, as where a good road goes on below the finish. A fact about the road, not a setting.
Neither the laser nor the photos decide it: they called Cowtown's dirt pavement, because it is as dark as asphalt.
What each kind is like to ride is the same on every road (site/v3/game/world/pave.js).
"""
from __future__ import annotations

import argparse
import json
import math
import sys
from pathlib import Path
from typing import Callable

import numpy as np
from scipy.spatial import cKDTree

ROOT = Path(__file__).resolve().parents[2]
sys.path[:0] = [str(ROOT), str(ROOT / "tools" / "game")]
from roadgraph import RIDE_HIGHWAYS, UNPAVED_SURFACES  # noqa: E402
from tools.tracks.levels import cut, distances, read_spec, route_diagnostics, scene_of  # noqa: E402
from tools.tracks.near import level_streets  # noqa: E402

KINDS = ("good", "bad", "dirt")
BAD_SMOOTHNESS = {"bad", "very_bad", "horrible", "very_horrible", "impassable"}
STEP_M = 0.5
ON_M = 30.0  # how near a run or street a place someone gives must be
WAY_M = 10.0  # how near a street the map's way must be to be that street
DRAG = {"bad": 0.004, "dirt": 0.018}  # rolling resistance on top of the pavement's: FEEL in site/v3/game/world/pave.js
SHORT_M = 15.0  # a shorter stretch in the map is not worth a change


def way_kind(tags: dict) -> str:
    """What the map says a way is."""
    ground = tags.get("surface", "").lower()  # where it is said, it counts more than what kind of track it is
    if ground in UNPAVED_SURFACES | {"compacted"} or (not ground and (tags.get("tracktype", "grade1") != "grade1" or (tags.get("highway") == "track" and "tracktype" not in tags))):
        return "dirt"
    return "bad" if tags.get("smoothness", "").lower() in BAD_SMOOTHNESS else "good"


def along(line: np.ndarray, step: float = STEP_M) -> tuple[np.ndarray, np.ndarray]:
    """(metres, points) every step along a line of x, z."""
    a = np.r_[0, np.cumsum(np.hypot(*np.diff(line, axis=0).T))]
    t = np.linspace(0, a[-1], max(2, int(a[-1] / step) + 1))
    return t, np.column_stack([np.interp(t, a, line[:, c]) for c in (0, 1)])


def from_map(osm: dict, to_scene) -> tuple[np.ndarray, np.ndarray]:
    """Points along the map's ways and the kind (index) of each."""
    at = {e["id"]: to_scene(e["lat"], e["lon"]) for e in osm["elements"] if e["type"] == "node"}
    pts, kinds = [np.empty((0, 2))], [np.empty(0, int)]
    for w in osm["elements"]:
        t = w.get("tags", {})
        if w["type"] != "way" or t.get("highway") not in RIDE_HIGHWAYS | {"track"} or t.get("area") == "yes":
            continue
        line = np.array([at[n] for n in w["nodes"] if n in at], float)
        if len(line) > 1:
            q = along(line, 2.0)[1]
            pts.append(q)
            kinds.append(np.full(len(q), KINDS.index(way_kind(t))))
    return np.concatenate(pts), np.concatenate(kinds)


def said(rows: list[dict], runs: list[np.ndarray], streets: list[np.ndarray], to_scene) -> list[tuple[np.ndarray, int]]:
    """What level.toml says, as (points of the run or street between the two places, kind)."""
    out = []
    for r in rows:
        if r.get("kind") not in KINDS:
            raise ValueError(f"[[surface]] kind = {r.get('kind')!r}: it is one of {', '.join(KINDS)}")
        ends = [np.array(to_scene(*map(float, r[k].split(",")))) for k in ("from", "to")]
        best = None
        for lines in (runs, streets):  # a street only where no run has both places
            for line in lines if best is None else ():
                q = along(line)[1]
                d = [np.hypot(*(q - e).T) for e in ends]
                far = max(float(d[0].min()), float(d[1].min()))
                if far <= ON_M and (best is None or far < best[0]):
                    best = far, q[slice(*sorted((int(d[0].argmin()), int(d[1].argmin()) + 1)))]
        if best is None or len(best[1]) < 2:
            raise ValueError(f"[[surface]] {r['kind']} from {r['from']} to {r['to']} is not on a run or a street of this level")
        out.append((best[1], KINDS.index(r["kind"])))
    return out


def spans(t: np.ndarray, kind: np.ndarray) -> list[list]:
    """[[from, to, kind]] of the stretches that are not good."""
    cut = np.r_[0, np.flatnonzero(np.diff(kind)) + 1, len(kind)]
    ends = np.r_[t, t[-1]]
    return [[round(float(t[i]), 1), round(float(ends[j]), 1), KINDS[kind[i]]] for i, j in zip(cut, cut[1:]) if kind[i] and ends[j] > t[i]]


def of_map(streets: list[dict], osm: dict, to_scene) -> dict[str, list]:
    """{street: [[from, to, kind], ...]} as the map has it."""
    ways = from_map(osm, to_scene)
    tree = cKDTree(ways[0]) if len(ways[0]) else None
    out = {}
    for n, s in enumerate(streets):
        if "node" in s:
            continue
        t, q = along(np.asarray(s["pts"], float)[:, :2])
        kind = np.zeros(len(q), int)
        if tree is not None:
            d, k = tree.query(q)
            kind = np.where(d <= WAY_M, ways[1][k], 0)
            for a, b, _ in spans(t, kind):
                if b - a < min(SHORT_M, 0.8 * t[-1]):
                    kind[(t >= a - STEP_M / 4) & ((t < b - STEP_M / 4) | (b >= t[-1] - STEP_M / 4))] = 0  # a and b are rounded
        if kind.any():
            out[str(n)] = spans(t, kind)
    return out


def surfaces(streets: list[dict], runs: list[np.ndarray], rows: list[dict], mapped: dict[str, list], to_scene) -> dict[str, list]:
    """The same with what people say on top of what the map has."""
    facts = [(cKDTree(p), k) for p, k in said(rows, runs, [np.asarray(s["pts"], float)[:, :2] for s in streets if "node" not in s], to_scene)]
    out = {}
    for n, s in enumerate(streets):
        if "node" in s:
            continue
        t, q = along(np.asarray(s["pts"], float)[:, :2])
        kind = np.zeros(len(q), int)
        for a, b, k in mapped.get(str(n), []):
            kind[(t >= a - STEP_M / 4) & (t < b - STEP_M / 4)] = KINDS.index(k)
        for tr, k in facts:
            kind[tr.query(q)[0] < 1.5] = k
        if kind.any():
            out[str(n)] = spans(t, kind)
    return out


def slow_places(streets: list[dict], found: dict[str, list]) -> Callable[[float, float], float]:
    """(x, z) -> how much more than good pavement the ground there slows a rider, m/s2."""
    pts, slow = [np.empty((0, 2))], [np.empty(0)]
    for n, l in found.items():
        t, q = along(np.asarray(streets[int(n)]["pts"], float)[:, :2], 2.0)
        for a, b, k in l:
            on = (t >= a) & (t <= b)
            pts.append(q[on])
            slow.append(np.full(int(on.sum()), 9.81 * DRAG[k]))
    at, much = np.concatenate(pts), np.concatenate(slow)
    if not len(at):
        return lambda x, z: 0.0
    tree = cKDTree(at)

    def there(x: float, z: float) -> float:
        d, i = tree.query((x, z))
        return float(much[i]) if d <= WAY_M else 0.0
    return there


def count_pushing(level: Path, streets: list[dict] | None = None) -> None:
    """Count again how far a rider has to push on each road and run of a level, now with its dirt and bad pavement: they stop him sooner than the good pavement the build counts with."""
    path, file = level / "routes.json", level / "surface.json"
    doc = json.loads(path.read_text(encoding="utf-8"))
    found = json.loads(file.read_text(encoding="utf-8"))["streets"] if file.exists() else {}
    slow = slow_places(level_streets(level) if streets is None else streets, found) if found else None
    roads = {r["id"]: r for r in doc["routes"]}
    for r in [*doc["routes"], *doc.get("runs", [])]:
        if "pushed_m" in r:
            poly = r["poly"] if "poly" in r else cut(roads[r["of"]]["poly"], r["a"], r["b"], distances(roads[r["of"]]["poly"]))
            r["pushed_m"] = route_diagnostics(poly, slow)["pushed_m"]
    path.write_text(json.dumps(doc, separators=(",", ":")), encoding="utf-8", newline="\n")
    meta = json.loads((level / "meta.json").read_text(encoding="utf-8"))
    for r in meta.get("routes", []):
        if r["id"] in roads and "pushed_m" in r:
            r["pushed_m"] = roads[r["id"]]["pushed_m"]
    (level / "meta.json").write_text(json.dumps(meta, indent=1), encoding="utf-8", newline="\n")


def add_surface(level: Path, lidar_dir: Path | None = None, *, log: Callable[[str], None] = print) -> dict:
    """Write what the road's surface is into a finished level. A road that is good all the way gets no file."""
    meta = json.loads((level / "meta.json").read_text(encoding="utf-8"))
    runs = [np.asarray(r["poly"], float)[:, [0, 2]] for r in json.loads((level / "routes.json").read_text(encoding="utf-8"))["routes"]]
    spec = level / "source" / "level.toml"
    rows = read_spec(spec).get("surface", []) if spec.exists() else []
    osm = lidar_dir.parent / f"{meta['id']}_osm.json" if lidar_dir else None
    old, streets = level / "surface.json", level_streets(level)
    if osm and osm.exists():
        mapped = of_map(streets, json.loads(osm.read_text(encoding="utf-8")), scene_of(meta))
    elif old.exists():
        mapped = json.loads(old.read_text(encoding="utf-8")).get("map", {})
        log("surface: the map's data for this road is not on this computer; what the map said at the last build is kept")
    else:
        mapped = {}
        log("surface: the map's data for this road is not on this computer; only level.toml counts")
    found = surfaces(streets, runs, rows, mapped, scene_of(meta))
    head = json.loads((level / "roads.json").read_text(encoding="utf-8"))
    head.pop("surface", None)
    old.unlink(missing_ok=True)
    if found or mapped:  # the map's part stays on its own, so that level.toml can change without the map's data
        old.write_text(json.dumps({"v": 1, "streets": found, **({"map": mapped} if mapped else {})}, separators=(",", ":")), encoding="utf-8")
        head["surface"] = "surface.json"
    (level / "roads.json").write_text(json.dumps(head, separators=(",", ":")), encoding="utf-8")
    count_pushing(level, streets)
    total = {k: sum(b - a for l in found.values() for a, b, q in l if q == k) for k in KINDS[1:]}
    log(f"surface: {total['dirt']:.0f} m of dirt, {total['bad']:.0f} m of bad pavement")
    return found


def main(argv: list[str] | None = None) -> int:
    """Command line."""
    from microclimate.paths import data_dir

    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("level", type=Path, help="folder of a built level")
    a = ap.parse_args(argv)
    tid = json.loads((a.level / "meta.json").read_text(encoding="utf-8"))["id"]
    add_surface(a.level, Path(data_dir()) / "raw" / "tracks" / f"{tid}_lidar")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
