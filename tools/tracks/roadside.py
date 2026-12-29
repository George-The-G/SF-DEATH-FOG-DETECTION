"""Everything beside a level's own road that the full laser survey shows, in the order the steps need: ground, color, walls, brush, power lines, poles and wires, lane paint, curbs, marker posts and turnouts.

The last part of a build (build_all.py); it can also be run alone on a level that was just built:

    python tools/tracks/roadside.py site/v3/game/tracks/<id>

The same steps with the same numbers on every road. The color of the ground comes from each road's own aerial photo. The look of the brush was measured in dry California
hills, so other kinds of land go without it until it is measured there too: the level's own biome (meta.json, from LANDFIRE) decides.
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Callable

ROOT = Path(__file__).resolve().parents[2]
sys.path[:0] = [str(ROOT)]
from tools.tracks.barriers import add_barriers  # noqa: E402
from tools.tracks.brush import add_brush  # noqa: E402
from tools.tracks.edge import add_edge  # noqa: E402
from tools.tracks.near import add_near_ground  # noqa: E402
from tools.tracks.near_color import add_near_color  # noqa: E402
from tools.tracks.overhead import add_overhead  # noqa: E402
from tools.tracks.paint import add_paint  # noqa: E402
from tools.tracks.towers import add_power  # noqa: E402

FILES = {"near": "terrain_near.bin", "barriers": "barriers.json", "brush": "brush.bin", "power": "power.json", "overhead": "overhead.json", "paint": "paint.json", "edge": "edge.json"}  # as roads.json names them
COLOR = "near_color.webp"
MEASURED = ("california_dry",)  # land whose brush is known
POINTS = ("near_points.npz", "near_all.npz", "wide_all.npz")  # what the steps keep of the survey


def clear(level: Path) -> None:
    """Forget what an earlier build left: the steps begin from the level as build_track.py wrote it."""
    for f in (*FILES.values(), COLOR):
        (level / f).unlink(missing_ok=True)
    for name, keys in (("roads.json", FILES), ("meta.json", ("near_color",))):
        d = json.loads((level / name).read_text(encoding="utf-8"))
        old = [k for k in keys if k in d]
        for k in old:
            del d[k]
        if old:
            (level / name).write_text(json.dumps(d, indent=1) if name == "meta.json" else json.dumps(d, separators=(",", ":")), encoding="utf-8")


def add_roadside(level: Path, lidar_dir: Path, *, download: bool = True, log: Callable[[str], None] = print) -> bool:
    """Add all of it to a level that was just built. -> False when the survey's points are not here and may not be downloaded."""
    clear(level)
    if not download and not all((lidar_dir / f).exists() for f in POINTS):
        log("roadside: the full survey beside this road is not here yet; run once with downloads allowed. The level keeps its coarse ground")
        return False
    style = json.loads((level / "meta.json").read_text(encoding="utf-8")).get("biome", {}).get("under", {}).get("style")
    steps = [add_near_ground, add_near_color, add_barriers, *([add_brush] if style in MEASURED else []), add_power, add_overhead, add_paint, add_edge]  # the street wires leave out what add_power has found
    for step in steps:
        step(level, lidar_dir, log=log)
    return True


def main(argv: list[str] | None = None) -> int:
    """Command line."""
    from microclimate.paths import data_dir

    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("level", type=Path, help="folder of a level that was just built")
    a = ap.parse_args(argv)
    if "near" in json.loads((a.level / "roads.json").read_text(encoding="utf-8")):
        ap.error("this level has its roadside already; build it again first")
    tid = json.loads((a.level / "meta.json").read_text(encoding="utf-8"))["id"]
    add_roadside(a.level, Path(data_dir()) / "raw" / "tracks" / f"{tid}_lidar")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
