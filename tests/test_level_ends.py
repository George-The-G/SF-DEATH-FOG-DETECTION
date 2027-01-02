"""Moving the top or the bottom of a built road without a build (tools/tracks/ends.py, level_api.move), and what a new build would give (features.gains)."""
from __future__ import annotations

import json
import re
import shutil
import sys
import unittest
from pathlib import Path

try:
    import pytest
    for needed in ("rasterio", "pyproj", "shapely"):
        pytest.importorskip(needed)
except ImportError as e:  # the release check has no pytest
    raise unittest.SkipTest(f"needs pytest: {e}") from e

ROOT = Path(__file__).resolve().parent.parent
sys.path[:0] = [str(ROOT / "tools" / "tracks"), str(ROOT / "tools" / "game"), str(ROOT)]

import ends  # noqa: E402
import features  # noqa: E402
import level_api  # noqa: E402
import levels  # noqa: E402

LEVELS = sorted(p.parent.name for p in levels.TRACKS_DIR.glob("*/routes.json") if (p.parent / "meta.json").exists())
TID = "cowtown-024520"
SMALL = ("routes.json", "meta.json", "roads.json", "source/level.toml")


@pytest.fixture
def tracks(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    shutil.copytree(levels.TRACKS_DIR / TID, tmp_path / "tracks" / TID)
    monkeypatch.setattr(level_api, "write_catalog", lambda d: None)
    if (tmp_path / "tracks" / TID / ends.KEPT).exists():  # its road has been moved since it was built: the tests begin with the built one
        level_api.move(TID, {"back": True}, tmp_path / "tracks")
        level_api._steps.clear()
    return tmp_path / "tracks"


def files(tracks: Path) -> dict:
    return {f: json.loads((tracks / TID / f).read_text()) if f.endswith("json") else levels.read_spec(tracks / TID / f) for f in SMALL}


def at(v: dict, metres: float) -> str:
    la, lo, *_ = min(v["line"], key=lambda p: abs(p[3] - metres))
    return f"{la},{lo}"


@pytest.mark.parametrize("tid", LEVELS)
def test_a_road_laid_anew_over_its_streets_is_the_road_that_was_built(tid: str) -> None:
    d = levels.TRACKS_DIR / tid
    streets, doc = ends.Streets(d), json.loads((d / "routes.json").read_text())
    for r in doc["routes"]:
        new = ends.moved(streets, r)
        assert {k: new[k] for k in ("edges", "s0", "s1")} == {k: r[k] for k in ("edges", "s0", "s1")}
        assert len(new["poly"]) == len(r["poly"])
        assert max(abs(a - b) for p, q in zip(new["poly"], r["poly"]) for a, b in zip(p, q)) < 0.05


def test_a_lower_top_takes_effect_at_once_and_undo_brings_everything_back(tracks: Path, tmp_path: Path) -> None:
    was, v = files(tracks), level_api.view(TID, tracks, tmp_path)
    assert not v["moved"] and not v["undo"]
    assert level_api.move(TID, {"road": v["road"]["id"], "top": at(v, 500)}, tracks) == {"ok": True, "say": ""}
    n = level_api.view(TID, tracks, tmp_path)
    assert n["road"]["length"] == pytest.approx(v["road"]["length"] - 500, abs=12)
    assert [r["id"] for r in n["runs"]] == [r["id"] for r in v["runs"]] and n["road"]["id"] == v["road"]["id"], "best scores hang on the ids"
    assert n["moved"] and n["undo"] and n["outside"] == 0
    assert files(tracks)["roads.json"]["worldId"] != was["roads.json"]["worldId"]
    level_api.undo(TID, tracks)
    assert files(tracks) == was and not (tracks / TID / ends.KEPT).exists()


def test_back_to_the_built_road_is_exactly_that(tracks: Path, tmp_path: Path) -> None:
    was, v = files(tracks), level_api.view(TID, tracks, tmp_path)
    for s in (400, 900):
        level_api.move(TID, {"top": at(v, s)}, tracks)
    level_api.move(TID, {"back": True}, tracks)
    now = files(tracks)
    assert now["roads.json"] == was["roads.json"] and now["routes.json"]["routes"][0]["edges"] == was["routes.json"]["routes"][0]["edges"]
    assert not level_api.view(TID, tracks, tmp_path)["moved"]


def test_a_top_on_a_side_road_that_is_built(tracks: Path, tmp_path: Path) -> None:
    v = level_api.view(TID, tracks, tmp_path)
    streets, doc, meta = ends.Streets(tracks / TID), files(tracks)["routes.json"], files(tracks)["meta.json"]
    own = {e for e, _ in doc["routes"][0]["edges"]}
    highest = max((e for e in range(len(streets.lines)) if e not in own), key=lambda e: streets.lines[e][:, 2].max())
    p = streets.lines[highest][streets.lines[highest][:, 2].argmax()]
    la, lo = level_api._to_ll(meta)(p[0], p[1])
    try:
        out = level_api.move(TID, {"top": f"{la:.6f},{lo:.6f}"}, tracks)
    except ValueError as e:
        assert "climbs" in str(e) or "above" in str(e)
        return
    n = level_api.view(TID, tracks, tmp_path)
    assert not out.get("build") and n["outside"] > 20 and n["road"]["id"] == v["road"]["id"]


def test_where_no_street_is_built_it_says_so_and_changes_nothing(tracks: Path) -> None:
    was = files(tracks)
    out = level_api.move(TID, {"top": "38.39900,-122.09500"}, tracks)
    assert out["build"] and "No street is built there" in out["say"]
    assert files(tracks) == was


def test_an_uphill_or_tiny_road_is_refused(tracks: Path, tmp_path: Path) -> None:
    was, v = files(tracks), level_api.view(TID, tracks, tmp_path)
    for body in ({"top": at(v, 3000), "bottom": at(v, 500)}, {"top": at(v, 3600)}):
        with pytest.raises(ValueError):
            level_api.move(TID, body, tracks)
    assert files(tracks) == was


def test_a_checkpoint_that_the_top_has_passed_goes_and_is_named(tracks: Path, tmp_path: Path) -> None:
    v = level_api.view(TID, tracks, tmp_path)
    out = level_api.move(TID, {"top": at(v, 2200)}, tracks)
    assert v["checkpoint"][0]["name"] in out["say"] and not level_api.view(TID, tracks, tmp_path)["checkpoint"]
    level_api.undo(TID, tracks)
    assert level_api.view(TID, tracks, tmp_path)["checkpoint"] == v["checkpoint"]


def test_gains_names_new_steps_and_those_that_got_better(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    d = tmp_path / TID
    shutil.copytree(levels.TRACKS_DIR / TID, d)
    assert not [g for g in features.gains(d) if g["why"] == "New in the generator"]
    monkeypatch.setattr(features, "BETTER", (("2099-01-01T00:00", "edge", "Rounder curbs"), ("2099-01-01T00:00", "roads.bin", "Truer heights"), ("2001-01-01T00:00", "near", "Old news")))
    assert features.gains(d) == [{"name": "Road and land", "why": "Truer heights"}, {"name": "Curbs, marker posts and turnouts", "why": "Rounder curbs"}]
    (d / features.REPORT).unlink()
    (d / "edge.json").unlink()
    assert {"name": "Curbs, marker posts and turnouts", "why": "New in the generator"} in features.gains(d)


def test_every_better_line_names_a_step() -> None:
    assert {part for _, part, _ in features.BETTER if "." not in part} <= {s.id for s in features.STEPS}


@pytest.mark.parametrize("f", ["source/level.toml", "routes.json", "meta.json"])
def test_undo_never_throws_away_what_others_wrote(tracks: Path, tmp_path: Path, f: str) -> None:
    v = level_api.view(TID, tracks, tmp_path)
    level_api.move(TID, {"top": at(v, 500)}, tracks)
    p = tracks / TID / f
    own = p.read_bytes()
    p.write_bytes(own + b"\n# by hand\n" if f.endswith("toml") else own.replace(b"{", b'{"new":1,', 1))  # a git pull, another agent
    theirs = {q: (tracks / TID / q).read_bytes() for q in SMALL}
    assert not level_api.view(TID, tracks, tmp_path)["undo"]
    with pytest.raises(ValueError, match="changed since then"):
        level_api.undo(TID, tracks)
    assert {q: (tracks / TID / q).read_bytes() for q in SMALL} == theirs
    level_api.move(TID, {"top": at(v, 900)}, tracks)  # a change after theirs can be taken back, down to what they wrote and no further
    assert level_api.undo(TID, tracks)["road"] == v["road"]["id"]
    assert not level_api.view(TID, tracks, tmp_path)["undo"] and files(tracks)[f].get("new") == (None if f.endswith("toml") else 1)


def test_undo_goes_past_the_online_switch_and_leaves_it(tracks: Path, tmp_path: Path) -> None:
    v = level_api.view(TID, tracks, tmp_path)
    for s in (500, 900):
        level_api.move(TID, {"top": at(v, s)}, tracks)
        level_api.set_online(TID, False, tracks_dir=tracks)
    for _ in range(2):
        assert level_api.view(TID, tracks, tmp_path)["undo"]
        level_api.undo(TID, tracks)
    now = files(tracks)
    assert now["meta.json"]["online"] is False and now["source/level.toml"]["track"]["online"] is False
    assert level_api.view(TID, tracks, tmp_path)["line"] == v["line"]


def test_a_change_that_fails_half_way_leaves_nothing(tracks: Path, tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    was, v = files(tracks), level_api.view(TID, tracks, tmp_path)

    def full(*a, **k):
        raise OSError("disk full")
    monkeypatch.setattr(level_api, "save_spots", full)
    with pytest.raises(OSError):
        level_api.move(TID, {"top": at(v, 500)}, tracks)
    assert files(tracks) == was and not level_api.view(TID, tracks, tmp_path)["undo"]


def test_a_bottom_without_room_for_cars_is_said_and_stays(tracks: Path, tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    v = level_api.view(TID, tracks, tmp_path)
    said = []
    monkeypatch.setattr(level_api, "cars_say", lambda place, rid: said.append((place, rid)) or "No cars.")
    assert level_api.move(TID, {"top": at(v, 500)}, tracks)["say"] == "" and not said  # only the bottom has cars
    assert level_api.move(TID, {"bottom": at(v, 3000)}, tracks)["say"].endswith("No cars.") and said == [(str(tracks / TID), v["road"]["id"])]
    assert level_api.view(TID, tracks, tmp_path)["undo"]


def test_how_far_the_cars_stand_comes_from_the_game(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    rid = f"{TID}-run"
    monkeypatch.setattr(level_api, "CARS_M", 5)
    assert re.fullmatch(r"No cars can park near this bottom: they stand [\d,]+ ft before it\.", level_api.cars_say(str(levels.TRACKS_DIR / TID), rid))
    monkeypatch.setattr(level_api, "CARS_M", 600)
    assert level_api.cars_say(str(levels.TRACKS_DIR / TID), rid) == "" and level_api.cars_say(str(tmp_path), rid) == ""
