"""Everything beside a level's own road: runs the steps of features.py, the one list of what the generator puts there, and writes what came of each (source/report.json).

The last part of a build (build_all.py); it can also be run alone on a level that was just built:

    python tools/tracks/roadside.py site/v3/game/tracks/<id>

The same steps with the same numbers on every road and on every kind of land. The color of the ground and the hue of the bushes come from each road's own aerial photo.
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Callable

ROOT = Path(__file__).resolve().parents[2]
sys.path[:0] = [str(ROOT)]
from tools.tracks.features import STEPS, write_report  # noqa: E402

ELSEWHERE = {"near_color": "meta.json", "roofs": "laser.json"}  # the files roads.json doesn't name
FILES = {q.key: q.file for q in STEPS if q.key not in ELSEWHERE}
POINTS = ("near_points.npz", "near_all.npz", "wide_all.npz")  # what the steps keep of the survey


def clear(level: Path) -> None:
    """Forget what an earlier build left: the steps begin from the level as build_track.py wrote it."""
    for f in (q.file for q in STEPS):
        (level / f).unlink(missing_ok=True)
    for name, keys in (("roads.json", FILES), *((name, (k,)) for k, name in ELSEWHERE.items())):
        if not (level / name).exists():
            continue
        d = json.loads((level / name).read_text(encoding="utf-8"))
        old = [k for k in keys if k in d]
        for k in old:
            del d[k]
        if old:
            (level / name).write_text(json.dumps(d, indent=1) if name != "roads.json" else json.dumps(d, separators=(",", ":")), encoding="utf-8")


def run_steps(level: Path, lidar_dir: Path, *, skipped: str = "", log: Callable[[str], None] = print) -> None:
    """Run the steps one after the other and write what came of each. skipped: why there is no laser survey; then only the steps that need none run."""
    said: dict[str, list[str]] = {}
    for step in STEPS:
        if skipped and step.laser:
            continue
        lines = said.setdefault(step.id, [])
        step.add()(level, lidar_dir, log=lambda m, lines=lines: (lines.append(m), log(m))[1])
    write_report(level, lidar_dir, said, skipped)


def add_roadside(level: Path, lidar_dir: Path, *, download: bool = True, log: Callable[[str], None] = print) -> bool:
    """Add all of it to a level that was just built. -> False when the survey's points are not here and may not be downloaded."""
    clear(level)
    if not download and not all((lidar_dir / f).exists() for f in POINTS):
        log("roadside: the full survey beside this road is not here yet; run once with downloads allowed. The level keeps its coarse ground")
        run_steps(level, lidar_dir, skipped="The full laser survey was not downloaded", log=log)
        return False
    run_steps(level, lidar_dir, log=log)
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
