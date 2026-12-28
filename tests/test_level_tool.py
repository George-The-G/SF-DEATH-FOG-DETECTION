"""The level tool's work on this computer (tools/tracks/level_api.py): drop-ins and ends on a built road, and the list of its sources."""
from __future__ import annotations

import json
import shutil
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tools" / "tracks"))

import level_api  # noqa: E402
import levels  # noqa: E402
import sources  # noqa: E402

TID = "jamison-creek"


@pytest.fixture
def tracks(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    shutil.copytree(levels.TRACKS_DIR / TID, tmp_path / "tracks" / TID)
    monkeypatch.setattr(level_api, "write_catalog", lambda d: None)
    return tmp_path / "tracks"


def at(view: dict, share: float) -> str:
    far = view["line"][-1][3]
    la, lo, *_ = min(view["line"], key=lambda p: abs(p[3] - far * share))
    return f"{la},{lo}"


def test_drop_ins_and_ends_give_every_run_between_them(tracks: Path, tmp_path: Path) -> None:
    v = level_api.view(TID, tracks, tmp_path)
    body = {"start": [{"id": "in-a", "name": "Bend", "at": at(v, 0.3)}], "end": [{"id": "out-a", "name": "Bridge", "at": at(v, 0.7)}], "road": v["road"]["id"], "top": "Summit", "bottom": "Highway"}
    level_api.save(TID, body, tracks)
    v = level_api.view(TID, tracks, tmp_path)
    assert {(r["from"]["name"], r["to"]["name"]) for r in v["runs"]} == {("Summit", "Bridge"), ("Bend", "Highway"), ("Bend", "Bridge")}
    assert all(r["b"] - r["a"] == pytest.approx(r["length"], abs=2) and r["drop"] > 0 for r in v["runs"])
    routes = json.loads((tracks / TID / "routes.json").read_text(encoding="utf-8"))
    assert all("poly" not in r for r in routes["runs"]), "the road is in the file once"
    assert levels.read_spec(levels.spec_path(TID, tracks))["start"] == body["start"]
    run = next(r for r in v["runs"] if r["from"]["id"] == "in-a" and r["to"]["id"] == "bottom")
    level_api.save(TID, {"run": [{"id": run["id"], "name": "The fast half", "start": "in-a", "end": "bottom"}]}, tracks)
    assert "The fast half" in [r["name"] for r in level_api.view(TID, tracks, tmp_path)["runs"]]
    level_api.save(TID, {"start": [], "end": [], "run": []}, tracks)
    assert not level_api.view(TID, tracks, tmp_path)["runs"]


@pytest.mark.parametrize(("spot", "why"), [("37.0,-121.0", "from the road"), (0.001, "of the road itself")])
def test_a_place_that_cannot_be_used_is_refused_and_nothing_is_written(tracks: Path, tmp_path: Path, spot: str | float, why: str) -> None:
    v, spec = level_api.view(TID, tracks, tmp_path), levels.spec_path(TID, tracks)
    was = [p.read_bytes() for p in (spec, tracks / TID / "routes.json", tracks / TID / "meta.json")]
    with pytest.raises(ValueError, match=why):
        level_api.save(TID, {"name": "Other", "start": [{"id": "in-a", "name": "Bend", "at": spot if isinstance(spot, str) else at(v, spot)}]}, tracks)
    assert was == [p.read_bytes() for p in (spec, tracks / TID / "routes.json", tracks / TID / "meta.json")]


def test_a_run_that_is_too_short_is_left_out_with_the_reason(tracks: Path, tmp_path: Path) -> None:
    v = level_api.view(TID, tracks, tmp_path)
    level_api.save(TID, {"start": [{"id": "in-a", "name": "Bend", "at": at(v, 0.5)}], "end": [{"id": "out-a", "name": "Bridge", "at": at(v, 0.54)}]}, tracks)
    assert [w for w in level_api.view(TID, tracks, tmp_path)["without"] if w.startswith("Bend to Bridge: only")]


def test_a_longer_road_keeps_todays_run_and_its_id() -> None:
    spec = {"track": {"id": "hill", "name": "Hill"}, "route": [{"id": "hill-run", "name": "Hill", "start_label": "Gate", "waypoints": ["37.20,-122.00", "37.19,-122.00", "37.18,-122.00"]}], "start": [], "end": [], "run": []}
    ways = ["37.22,-122.00", "37.19,-122.00", "37.16,-122.00"]
    out = level_api.another_road(spec, "hill-run", ways, True)
    assert out["route"][0]["id"] == "hill-road2" and out["route"][0]["waypoints"] == ways and "start_label" not in out["route"][0]
    assert out["start"] == [{"id": "first-top", "name": "Gate", "at": "37.20,-122.00"}] and out["end"][0]["at"] == "37.18,-122.00"
    assert out["run"] == [{"id": "hill-run", "start": "first-top", "end": "first-bottom"}]
    assert level_api.another_road(spec, "hill-run", ways, False)["run"] == [] and spec["route"][0]["id"] == "hill-run"
    assert level_api.another_road(spec, "hill-run", spec["route"][0]["waypoints"], True)["route"][0]["id"] == "hill-run", "the same road is the same run"


def test_a_film_is_used_only_once_its_maker_agrees(tracks: Path, tmp_path: Path) -> None:
    d, local = tracks / TID, tmp_path / "films"
    local.mkdir()
    (local / "run one.mp4").write_bytes(b"film")
    (local / "notes.txt").write_text("no source")
    assert sources.found(d, local) == [{"file": "run one.mp4", "kind": "video", "bytes": 4}]
    s = level_api.source(TID, {"do": "add", "kind": "video", "file": "run one.mp4"}, tracks, local)["source"]
    assert not sources.usable(s) and not sources.found(d, local)
    s = level_api.source(TID, {"do": "change", "source": s["id"], "permission": "yes", "filmed_by": "Sam", "cover": [{"box": [0, 0, 1, 0.1]}]}, tracks, local)["source"]
    assert sources.usable(s) and str(local) not in json.dumps(sources.read(d))
    assert not sources.usable(level_api.source(TID, {"do": "change", "source": s["id"], "use": False}, tracks, local)["source"])
    for bad in ({"file": "../x.mp4"}, {"file": "gone.mp4"}, {"url": "javascript:alert(1)"}, {}):
        with pytest.raises(ValueError):
            level_api.source(TID, {"do": "add", "kind": "video", **bad}, tracks, local)
    sources.record(d, tmp_path / "raw")
    assert s["id"] in [q["id"] for q in sources.read(d)["sources"]], "a build leaves it on the list"
    level_api.source(TID, {"do": "remove", "source": s["id"]}, tracks, local)
    level_api.source(TID, {"do": "remove", "source": "laser"}, tracks, local)
    assert (local / "run one.mp4").exists() and [q["kind"] for q in sources.read(d)["sources"]][0] == "laser"


def test_only_levels_that_are_there_can_be_asked_for(tracks: Path) -> None:
    for bad in ("..", "../jamison-creek", "nowhere", ""):
        with pytest.raises(ValueError):
            level_api.folder(bad, tracks)


def test_every_road_of_a_level_has_drop_ins_and_runs_of_its_own(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    tid, tracks = "tuna-canyon", tmp_path / "tracks"
    shutil.copytree(levels.TRACKS_DIR / tid, tracks / tid)
    monkeypatch.setattr(level_api, "write_catalog", lambda d: None)
    first, second = (r["id"] for r in level_api.view(tid, tracks, tmp_path)["roads"])
    v = level_api.view(tid, tracks, tmp_path, second)
    assert v["road"]["id"] == second
    level_api.save(tid, {"start": [{"id": "in-a", "name": "Summit", "at": at(v, 0.25), "route": second}]}, tracks)
    assert [(r["id"], r["of"]) for r in level_api.view(tid, tracks, tmp_path)["runs"]] == [(f"{second}-in-a-bottom", second)]
    with pytest.raises(ValueError, match="not there"):
        level_api.save(tid, {"start": [{"id": "in-a", "name": "Summit", "at": at(v, 0.25), "route": "gone"}]}, tracks)
    spec = levels.read_spec(levels.spec_path(tid, tracks))
    assert level_api.without_road(spec, second)["start"] == []
    left = level_api.without_road(spec, first)
    assert [r["id"] for r in left["route"]] == [second] and "route" not in left["start"][0]
    more = level_api.with_road(spec, "Side street", ["34.05,-118.60", "34.04,-118.60"])
    assert more["route"][-1]["id"] == f"{tid}-road2" and len(spec["route"]) == 2


def test_the_map_shows_the_roads_around_that_can_be_built(tracks: Path, tmp_path: Path) -> None:
    nodes = [{"type": "node", "id": i, "lat": 37.14 + i * 0.001, "lon": -122.18} for i in range(3)]
    ways = [("Side Road", {"highway": "residential"}), ("Dirt", {"highway": "residential", "surface": "gravel"}), ("Path", {"highway": "footway"})]
    (tmp_path / f"{TID}_osm.json").write_text(json.dumps({"elements": nodes + [{"type": "way", "id": 9 + k, "nodes": [0, 1, 2], "tags": {"name": n, **t}} for k, (n, t) in enumerate(ways)]}), encoding="utf-8")
    got = level_api.roads(TID, tracks, tmp_path)
    assert [n for n, _ in got["more"]] == ["Side Road"] and any(n == "Jamison Creek Road" for n, _ in got["built"])
    v = level_api.view(TID, tracks, tmp_path)
    pts = [p for n, line in got["built"] if n == "Jamison Creek Road" for p in line]
    assert max(min(abs(p[0] - la) + abs(p[1] - lo) for la, lo in pts) for p in v["line"]) < 0.0005, "where the road is"
    assert not level_api.roads(TID, tracks, tmp_path / "none")["more"]
