"""San Francisco's roads in the level tool: another top or bottom, checkpoints and names, without a build (tools/tracks/city.py)."""
import json
import shutil
import sys
import unittest
from pathlib import Path

try:
    import numpy  # noqa: F401
    import pyproj  # noqa: F401
    import pytest
except ImportError as e:  # the release check has plain Python: no pytest, no map packages
    raise unittest.SkipTest(f"needs pytest and the map packages: {e}") from e
if not shutil.which("node"):
    raise unittest.SkipTest("needs node")

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT / "tools" / "tracks"), str(ROOT / "tools" / "game"), str(ROOT)]

import city  # noqa: E402


@pytest.fixture
def data(tmp_path):
    (tmp_path / "source").mkdir()
    for f in city.FILES:
        shutil.copy(city.DATA / f, tmp_path / f)
    if city.view(road_id="ggh-red", data=tmp_path)["moved"]:  # the tests begin with it as it was built
        city.change("move", {"road": "ggh-red", "back": True}, tmp_path)
    city._steps.clear()
    yield tmp_path
    city._steps.clear()


def files(d: Path) -> dict:
    return {f: (d / f).read_bytes() for f in city.FILES}


def place(d: Path, road: str, share: float) -> str:
    line = city.view(road_id=road, data=d)["line"]
    return "{},{}".format(*line[int(len(line) * share)][:2])


def test_what_is_in_the_repository_is_what_the_tool_writes(data):
    was = files(data)
    c = city.City(data)
    c.write(c.spec)
    assert files(data) == was


def test_a_top_moves_keeps_ids_and_comes_back(data):
    was, before = files(data), city.view(road_id="ggh-red", data=data)
    assert city.change("move", {"road": "ggh-red", "top": place(data, "ggh-red", 0.2)}, data)["ok"]
    now = city.view(road_id="ggh-red", data=data)
    assert now["moved"] and now["road"]["id"] == "ggh-red" and now["road"]["length"] < before["road"]["length"]
    assert now["top"] != before["top"] and now["bottom"] == before["bottom"]  # named after the corner it is at
    assert {r["id"] for r in now["runs"]} <= {r["id"] for r in before["runs"]}
    assert all(r == q for r, q in zip(now["roads"], before["roads"]) if r["id"] != "ggh-red")
    c = city.City(data)
    c.write(c.spec)  # read back and written again it stays
    assert city.view(road_id="ggh-red", data=data) == now
    city.change("move", {"road": "ggh-red", "back": True}, data)
    assert files(data) == was
    city.change("undo", {}, data)
    city.change("undo", {}, data)
    assert files(data) == was


def test_names_and_checkpoints(data):
    v = city.view(road_id="ggh-green", data=data)
    spot = {"id": "new-one", "name": "New one", "at": place(data, "ggh-green", 0.75), "route": "ggh-green"}
    city.change("save", {"road": "ggh-green", "top": "The top", "bottom": v["bottom"], "checkpoint": [*v["checkpoint"], spot], "run": v["run"]}, data)
    now = city.view(road_id="ggh-green", data=data)
    assert now["top"] == "The top" and now["bottom"] == v["bottom"] and not now["moved"]
    assert any(r["to"]["id"] == "new-one" and r["from"]["name"] == "The top" for r in now["runs"])
    text = (data / "source" / "level.toml").read_text(encoding="utf-8")
    assert "start_label" in text and "end_label" not in text  # only what is not its own anyway


@pytest.mark.parametrize("at, why", [("37.80,-122.60", "No street is there"), ("37.7640,-122.4660", "would be left")])
def test_what_is_no_road_is_refused(data, at, why):
    was = files(data)
    with pytest.raises(ValueError, match=why):
        city.change("move", {"road": "ggh-red", "top": at}, data)
    assert files(data) == was


def test_undo_names_its_road_and_never_throws_away_what_others_wrote(data, monkeypatch):
    city.change("move", {"road": "ggh-red", "top": place(data, "ggh-red", 0.2)}, data)
    assert city.change("undo", {}, data) == {"ok": True, "road": "ggh-red"}
    for f in city.FILES:
        city.change("move", {"road": "ggh-red", "top": place(data, "ggh-red", 0.2)}, data)
        assert city.view(data=data)["undo"]
        with (data / f).open("a", encoding="utf-8", newline="\n") as out:  # a git pull, another agent, streets measured anew
            out.write("# new\n" if f.endswith("toml") else "// new\n")
        theirs = files(data)
        assert not city.view(data=data)["undo"]
        with pytest.raises(ValueError, match="changed since then"):
            city.change("undo", {}, data)
        assert files(data) == theirs
    city.change("move", {"road": "ggh-red", "back": True}, data)
    monkeypatch.setattr(city._steps_of(data), "streets", lambda: ("built anew",))
    assert not city._steps_of(data).last()
