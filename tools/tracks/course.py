"""Hay bales, water walls and the start and finish of a skate event on a generated road (the work is done by course.mjs, which rides the finished level)."""
from __future__ import annotations

import argparse
import json
import subprocess
from collections.abc import Callable
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]


def add_course(level: Path, lidar_dir: Path | None = None, *, log: Callable[[str], None] = print) -> dict:
    """The last step of roadside.py: write course.json of a finished level and name it in roads.json."""
    done = subprocess.run(["node", str(REPO_ROOT / "tools/tracks/course.mjs"), str(level.resolve())], check=True, capture_output=True, text=True, encoding="utf-8")
    got = json.loads(done.stdout.splitlines()[-1])
    head = json.loads((level / "roads.json").read_text(encoding="utf-8"))
    if head.get("course") != "course.json":
        head["course"] = "course.json"
        (level / "roads.json").write_text(json.dumps(head, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
    subprocess.run(["node", str(REPO_ROOT / "tools/tracks/check_build.mjs"), str(level)], check=True)  # the build rules
    log(f"course: {got['corners']} corners, {got['bales']} bales, {got['railM']} m before rails, {got['wallM']} m of water wall, {got['posts']} posts")
    return got


def main() -> int:
    """Command line."""
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("level", type=Path)
    add_course(ap.parse_args().level)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
