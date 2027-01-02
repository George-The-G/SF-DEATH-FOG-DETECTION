"""Checkpoints that are picked by themselves (tools/tracks/stops.py): spread over the road, shared by roads that pass one place, only where it goes down from, and never over somebody's own."""
from __future__ import annotations

import json
import subprocess
import sys
import unittest
from pathlib import Path

try:
    import pytest
    import pyproj  # noqa: F401
except ImportError as e:  # the release check has neither
    raise unittest.SkipTest(f"needs pytest and pyproj: {e}") from e

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from tools.tracks import build_all, levels, stops  # noqa: E402

META = {"crs": "EPSG:32610", "x0": 540100, "y0": 4171500}


def spot(s: float, x: float | None = None, on: str = "", cross: str = "", cars: int = 5) -> dict:
    return {"s": s, "x": s if x is None else x, "z": 0.0, "cars": cars, "grade": 0.05, "on": on, "cross": cross}


def road(rid: str, length: float, spots: list[dict]) -> dict:
    return {"road": rid, "length": length, "spots": spots}


def poly(length: float, up_from: float = 1e9) -> list[list[float]]:
    return [[s, 500 - 0.05 * s + (0.3 * (s - up_from) if s > up_from else 0), 0.0] for s in range(0, int(length) + 1, 10)]


def test_how_many_and_where() -> None:
    every = [spot(s) for s in range(30, 5000, 30)]
    for length, n in ((600, 0), (1000, 1), (3000, 2), (5000, 3)):
        got = [q["s"] for q in stops.pick([q for q in every if q["s"] < length], length, [])]
        assert len(got) == n
        assert all(abs(s - length * (i + 1) / (n + 1)) < 100 for i, s in enumerate(got))
    assert stops.pick([], 5000, []) == []


def test_roads_share_a_place_they_both_pass() -> None:
    assert [q["s"] for q in stops.pick([spot(400), spot(500)], 1000, [])] == [500]
    assert [q["s"] for q in stops.pick([spot(400), spot(500)], 1000, [spot(0, x=400)])] == [400]


def test_names_say_the_corner_in_the_city_and_never_on_a_level() -> None:
    corner = spot(700, on="10th Avenue", cross="Moraga Street")
    assert stops.name_of(corner, corners=True) == "10th & Moraga"
    assert stops.name_of(corner) == "Pull off at 0.7 km"  # players are not told where a level is
    got = stops.suggest([road("a", 1500, [corner])], {"track": {"id": "a", "name": "A"}, "route": [{"id": "a"}]}, META, [{"id": "a", "poly": poly(1500)}])["checkpoint"]
    assert [(r["id"], r["name"]) for r in got] == [("pull-off-at-0-7-km", "Pull off at 0.7 km")]
    assert stops.name_of(spot(2412)) == "Pull off at 2.4 km"


def test_suggest_leaves_roads_with_checkpoints_alone_and_ends_only_where_it_goes_down() -> None:
    spec = {"track": {"id": "a", "name": "A"}, "route": [{"id": "a"}, {"id": "b"}], "checkpoint": [{"id": "mine", "name": "Mine", "at": "37,-122", "route": "b"}]}
    found = [road("a", 1500, [spot(700), spot(760)]), road("b", 1500, [spot(700)])]
    got = stops.suggest(found, spec, META, [{"id": "a", "poly": poly(1500)}, {"id": "b", "poly": poly(1500)}])["checkpoint"]
    assert [(r["id"], r.get("route")) for r in got] == [("mine", "b"), ("pull-off-at-0-8-km", None)]
    assert got[1]["found"] is True and "found" not in got[0]
    x, z = levels.scene_of(META)(*(float(v) for v in got[1]["at"].split(",")))
    assert abs(x - 760) < 0.2 and abs(z) < 0.2
    hill = stops.suggest([road("a", 1500, [spot(700)])], {**spec, "checkpoint": []}, META, [{"id": "a", "poly": poly(1500, up_from=900)}])
    assert hill["checkpoint"] == []


def test_no_checkpoint_above_a_long_flat_end() -> None:
    flat = [[s, 500 - 0.05 * min(s, 1000) - 0.004 * max(0, s - 1000), 0.0] for s in range(0, 3001, 10)]
    far = levels.distances(flat)
    assert stops.worth_it(flat, 500, far) is False  # 25 m, then 2 km to push
    assert stops.worth_it(poly(1500), 700, levels.distances(poly(1500))) is True


def test_a_place_that_is_renamed_or_moved_is_a_persons_own() -> None:
    from tools.tracks import level_api
    row = {"id": "a", "name": "Pull off at 1.0 km", "at": "37,-122", "found": True}
    spec = {"track": {"id": "x", "name": "X"}, "route": [], "checkpoint": [row], "run": []}
    assert level_api._taken(spec, {"checkpoint": [row]})["checkpoint"] == [row]
    for change in ({"name": "Big bend"}, {"at": "37.1,-122"}):
        assert "found" not in level_api._taken(spec, {"checkpoint": [{**row, **change}]})["checkpoint"][0]


def test_every_level_and_the_city_has_checkpoints() -> None:
    for p in sorted(levels.TRACKS_DIR.glob("*/source/level.toml")):
        assert levels.read_spec(p).get("checkpoint"), p
        assert json.loads((p.parent.parent / "routes.json").read_text(encoding="utf-8")).get("runs"), p
    assert len(levels.read_spec(stops.SF_DATA / "source" / "level.toml")["checkpoint"]) == 6


def test_a_build_without_them_goes_on(monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]) -> None:
    def fail(_: str) -> list[str]:
        raise subprocess.CalledProcessError(1, "node")
    monkeypatch.setattr(build_all, "add_stops", fail)
    build_all._first_stops("x", levels.TRACKS_DIR / "x")
    assert "no checkpoints" in capsys.readouterr().out
