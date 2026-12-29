"""The street lamps of a level: lamps.json, placed and drawn by the same code as San Francisco's (site/v3/game/world/lamps.js, render/city.js).

From OpenStreetMap, which has every lamp in some neighborhoods and none in most, and from street photos, in which Mapillary recognizes them (of 30 looked at in three towns, 27 were
street lamps, the others lights on buildings). Only what one of the two knows: a street without a known lamp stays dark.

    python tools/tracks/lamps.py site/v3/game/tracks/<id>
"""
from __future__ import annotations

import argparse
import json
import subprocess
import sys
from pathlib import Path
from typing import Callable

import numpy as np
from pyproj import Transformer
from scipy.spatial import cKDTree

REPO_ROOT = Path(__file__).resolve().parents[2]
sys.path[:0] = [str(REPO_ROOT)]

from tools.tracks.foliage import _read_roads_bin  # noqa: E402
from tools.tracks.pavement import resample  # noqa: E402
from tools.tracks.road_signs import SINCE, in_squares, squares_beside  # noqa: E402

KIND = "object--street-light"
SIGHT = 60.0  # m from a run within which photos are asked for
BESIDE = 8.0  # m beyond the asphalt: what is farther off lights a yard or a path. Photos are off by up to 5 m
SAME = 12.0  # m: a lamp in photos this near to another is that one seen again


def pick(mapped: list[tuple[float, float]], seen: list[tuple[float, float]], streets: list[tuple[np.ndarray, float]]) -> list[list[int]]:
    """Those beside a street of the level, each once: [x dm, z dm, from the map?]. streets: (points, half its width)."""
    tree, half = cKDTree(np.concatenate([p for p, _ in streets])), np.concatenate([np.full(len(p), h) for p, h in streets])
    out: list[tuple[float, float, int]] = []
    for places, own, apart in ((mapped, 1, 1.0), (seen, 0, SAME)):
        for x, z in sorted(places):
            d, i = tree.query((x, z))
            if d < half[i] + BESIDE and all(np.hypot(x - a, z - b) >= apart for a, b, _ in out):
                out.append((x, z, own))
    return sorted([round(x * 10), round(z * 10), own] for x, z, own in out)


def add_lamps(level: Path, lidar_dir: Path, *, log: Callable[[str], None] = print) -> dict:
    """The step of roadside.py: write lamps.json of a finished level and name it in roads.json; a level without known lamps gets no file."""
    meta = json.loads((level / "meta.json").read_text(encoding="utf-8"))
    tid, x0, y0 = meta.get("id", level.resolve().name), meta["x0"], meta["y0"]
    to, back = Transformer.from_crs(4326, meta["crs"], always_xy=True), Transformer.from_crs(meta["crs"], 4326, always_xy=True)

    def scene(lon: float, lat: float) -> tuple[float, float]:
        x, y = to.transform(lon, lat)
        return x - x0, y0 - y

    osm, cache = lidar_dir.parent / f"{tid}_osm.json", lidar_dir.parent / f"{tid}_lamps.json"
    nodes = [q for q in json.loads(osm.read_text(encoding="utf-8"))["elements"] if q["type"] == "node"] if osm.exists() else []
    mapped = [scene(q["lon"], q["lat"]) for q in nodes if q.get("tags", {}).get("highway") == "street_lamp"]
    if not mapped:
        log(f"lamps: none in {osm.name}; map data from before this step never has them (build_track.py --force-osm asks again)")
    runs = np.array([[q[0], q[2]] for r in json.loads((level / "routes.json").read_text(encoding="utf-8"))["routes"] for q in r["poly"]])
    squares = [list(q) for q in squares_beside(runs, SIGHT)]
    kept = json.loads(cache.read_text(encoding="utf-8")) if cache.exists() else {}
    if kept.get("squares") != squares:
        try:
            kept = {"squares": squares, "lamps": in_squares([tuple(q) for q in squares], KIND, lambda x, z: back.transform(x + x0, y0 - z))}
            cache.parent.mkdir(parents=True, exist_ok=True)
            cache.write_text(json.dumps(kept), encoding="utf-8")
        except (OSError, ValueError) as err:
            log(f"lamps: street photos could not be read ({err}); from the map alone")
            kept = {"lamps": []}
    seen = [scene(*f["geometry"]["coordinates"]) for f in kept["lamps"] if (f.get("last_seen_at") or "") >= SINCE]
    lines = _read_roads_bin(level / "roads.bin")[0]
    out = {"v": 1, "lamps": pick(mapped, seen, [(resample(xy, 2.0)[1], half) for xy, half in lines]), "placed": 0}  # placed: how many the game finds room for, below
    head, file = json.loads((level / "roads.json").read_text(encoding="utf-8")), level / "lamps.json"
    had = head.pop("lamps", None)
    if out["lamps"]:
        head["lamps"] = file.name
        file.write_text(json.dumps(out, separators=(",", ":")) + "\n", encoding="utf-8")
    if had or out["lamps"]:
        (level / "roads.json").write_text(json.dumps(head, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
    if not out["lamps"]:
        log("lamps: none known beside these streets")
        return out
    checked = json.loads(subprocess.run(["node", str(REPO_ROOT / "tools" / "tracks" / "check_build.mjs"), str(level)], check=True, stdout=subprocess.PIPE, text=True, encoding="utf-8").stdout.splitlines()[0])  # the build rules
    out["placed"] = checked["lamp"]
    file.write_text(json.dumps(out, separators=(",", ":")) + "\n", encoding="utf-8")
    n = sum(q[2] for q in out["lamps"])
    log(f"lamps: {out['placed']} street lamps stand; {n} known from the map, {len(out['lamps']) - n} only from photos")
    return out


def main() -> int:
    """Command line."""
    from microclimate.paths import data_dir

    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("level", type=Path)
    a = ap.parse_args()
    tid = json.loads((a.level / "meta.json").read_text(encoding="utf-8")).get("id", a.level.resolve().name)
    add_lamps(a.level, Path(data_dir()) / "raw" / "tracks" / f"{tid}_lidar")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
