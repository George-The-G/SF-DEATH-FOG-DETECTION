"""The level tool's work on this computer (tools/tracks/level_api.py): drop-ins and ends on a built road, and the list of its sources."""
from __future__ import annotations

import json
import shutil
import sys
import unittest
from pathlib import Path

try:
    import pytest
except ImportError as e:  # the release check has no pytest
    raise unittest.SkipTest(f"needs pytest: {e}") from e

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tools" / "tracks"))

import batch  # noqa: E402
import catalog  # noqa: E402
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


def test_checkpoints_give_every_run_between_them(tracks: Path, tmp_path: Path) -> None:
    v = level_api.view(TID, tracks, tmp_path)
    body = {"checkpoint": [{"id": "in-a", "name": "Bend", "at": at(v, 0.3)}, {"id": "out-a", "name": "Bridge", "at": at(v, 0.7)}], "road": v["road"]["id"], "top": "Summit", "bottom": "Highway"}
    level_api.save(TID, body, tracks)
    v = level_api.view(TID, tracks, tmp_path)
    assert {(r["from"]["name"], r["to"]["name"]) for r in v["runs"]} == {("Summit", "Bend"), ("Summit", "Bridge"), ("Bend", "Highway"), ("Bend", "Bridge"), ("Bridge", "Highway")}
    assert all(r["b"] - r["a"] == pytest.approx(r["length"], abs=2) and r["drop"] > 0 for r in v["runs"])
    routes = json.loads((tracks / TID / "routes.json").read_text(encoding="utf-8"))
    assert all("poly" not in r for r in routes["runs"]), "the road is in the file once"
    assert levels.read_spec(levels.spec_path(TID, tracks))["checkpoint"] == body["checkpoint"]
    run = next(r for r in v["runs"] if r["from"]["id"] == "in-a" and r["to"]["id"] == "bottom")
    level_api.save(TID, {"run": [{"id": run["id"], "name": "The fast half", "start": "in-a", "end": "bottom"}]}, tracks)
    assert "The fast half" in [r["name"] for r in level_api.view(TID, tracks, tmp_path)["runs"]]
    level_api.save(TID, {"checkpoint": [], "run": []}, tracks)
    assert not level_api.view(TID, tracks, tmp_path)["runs"]


@pytest.mark.parametrize(("spot", "why"), [("37.0,-121.0", "from the road"), (0.001, "of the road itself")])
def test_a_place_that_cannot_be_used_is_refused_and_nothing_is_written(tracks: Path, tmp_path: Path, spot: str | float, why: str) -> None:
    v, spec = level_api.view(TID, tracks, tmp_path), levels.spec_path(TID, tracks)
    was = [p.read_bytes() for p in (spec, tracks / TID / "routes.json", tracks / TID / "meta.json")]
    with pytest.raises(ValueError, match=why):
        level_api.save(TID, {"name": "Other", "checkpoint": [{"id": "in-a", "name": "Bend", "at": spot if isinstance(spot, str) else at(v, spot)}]}, tracks)
    assert was == [p.read_bytes() for p in (spec, tracks / TID / "routes.json", tracks / TID / "meta.json")]


def test_a_run_that_is_too_short_is_left_out_with_the_reason(tracks: Path, tmp_path: Path) -> None:
    v = level_api.view(TID, tracks, tmp_path)
    level_api.save(TID, {"checkpoint": [{"id": "in-a", "name": "Bend", "at": at(v, 0.5)}, {"id": "out-a", "name": "Bridge", "at": at(v, 0.54)}]}, tracks)
    assert [w for w in level_api.view(TID, tracks, tmp_path)["without"] if w.startswith("Bend to Bridge: only")]


def test_a_longer_road_keeps_todays_run_and_its_id() -> None:
    spec = {"track": {"id": "hill", "name": "Hill"}, "route": [{"id": "hill-run", "name": "Hill", "start_label": "Gate", "waypoints": ["37.20,-122.00", "37.19,-122.00", "37.18,-122.00"]}], "checkpoint": [], "run": []}
    ways = ["37.22,-122.00", "37.19,-122.00", "37.16,-122.00"]
    out = level_api.another_road(spec, "hill-run", ways, True)
    assert out["route"][0]["id"] == "hill-road2" and out["route"][0]["waypoints"] == ways and "start_label" not in out["route"][0]
    assert out["checkpoint"] == [{"id": "first-top", "name": "Gate", "at": "37.20,-122.00"}, {"id": "first-bottom", "name": "First bottom", "at": "37.18,-122.00"}]
    assert out["run"] == [{"id": "hill-run", "start": "first-top", "end": "first-bottom"}]
    assert level_api.another_road(spec, "hill-run", ways, False)["run"] == [] and spec["route"][0]["id"] == "hill-run"
    assert level_api.another_road(spec, "hill-run", spec["route"][0]["waypoints"], True)["route"][0]["id"] == "hill-run", "the same road is the same run"


def test_a_road_can_say_where_most_runs_end(tracks: Path, tmp_path: Path) -> None:
    v = level_api.view(TID, tracks)
    level_api.save(TID, {"checkpoint": [{"id": "in-a", "name": "Bend", "at": at(v, 0.5)}]}, tracks)
    spec = levels.read_spec(levels.spec_path(TID, tracks))
    spec["route"][0]["ends_at"] = "in-a"
    levels.save_spots(TID, spec, tracks)
    assert [(r["from"]["id"], r["to"]["id"]) for r in json.loads((tracks / TID / "routes.json").read_text(encoding="utf-8"))["runs"] if r.get("first")] == [("top", "in-a")]
    level_api.save(TID, {"name": "Other"}, tracks)  # the tool's page does not know it, and leaves it as it is
    assert levels.read_spec(levels.spec_path(TID, tracks))["route"][0]["ends_at"] == "in-a"


def test_a_checkpoint_near_the_top_leaves_the_top_on_the_map(tracks: Path, tmp_path: Path) -> None:
    v = level_api.view(TID, tracks, tmp_path)
    level_api.save(TID, {"checkpoint": [{"id": "near", "name": "Near top", "at": at(v, 200 / v["line"][-1][3])}]}, tracks)
    road = next(t for t in catalog.build_catalog(tracks)["tracks"] if t["id"] == TID)["routes"][0]
    assert [q["id"] for q in road["checkpoints"]] == ["top", "near", "bottom"]


def test_a_kept_run_that_is_upside_down_now_is_named(tracks: Path, tmp_path: Path) -> None:
    v = level_api.view(TID, tracks, tmp_path)
    level_api.save(TID, {"checkpoint": [{"id": "a", "name": "Bend", "at": at(v, 0.7)}, {"id": "b", "name": "Gate", "at": at(v, 0.4)}], "run": [{"id": "old", "name": "Old run", "start": "a", "end": "b"}]}, tracks)
    v = level_api.view(TID, tracks, tmp_path)
    assert "Old run: Bend is below Gate now" in v["without"] and "old" not in [r["id"] for r in v["runs"]]


def test_todays_run_is_kept_only_where_there_is_room_for_it(tracks: Path, tmp_path: Path) -> None:
    v = level_api.view(TID, tracks, tmp_path)
    level_api.save(TID, {"checkpoint": [{"id": f"c{k}", "name": f"C{k}", "at": at(v, 0.2 + k * 0.1)} for k in range(levels.MOST - 1)]}, tracks)
    change = {"road": v["road"]["id"], "waypoints": [at(v, 0.1), at(v, 0.9)], "keep": True}
    with pytest.raises(ValueError, match="at most"):
        level_api.changed(TID, [change], tracks)
    assert level_api.changed(TID, [{**change, "keep": False}], tracks)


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
    level_api.save(tid, {"checkpoint": [{"id": "in-a", "name": "Summit", "at": at(v, 0.25), "route": second}]}, tracks)
    assert [(r["id"], r["of"]) for r in level_api.view(tid, tracks, tmp_path)["runs"]] == [(f"{second}-in-a-bottom", second)], "the first quarter climbs, so it is no run"
    with pytest.raises(ValueError, match="not there"):
        level_api.save(tid, {"checkpoint": [{"id": "in-a", "name": "Summit", "at": at(v, 0.25), "route": "gone"}]}, tracks)
    spec = levels.read_spec(levels.spec_path(tid, tracks))
    assert level_api.without_road(spec, second)["checkpoint"] == []
    left = level_api.without_road(spec, first)
    assert [r["id"] for r in left["route"]] == [second] and "route" not in left["checkpoint"][0]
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


class Waiting(batch.Batch):
    """A list that is busy with another road."""

    def start(self) -> None:
        pass


def test_a_waiting_build_keeps_every_change_and_what_is_saved_meanwhile(tracks: Path, tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    v, queue = level_api.view(TID, tracks, tmp_path), Waiting(tmp_path / "list.json", tracks_dir=tracks)
    part, longer = [at(v, 0.2), at(v, 0.9)], [at(v, 0.3), at(v, 1)]
    for name in ("Route A", "Route B", "Route B"):
        level_api.build(TID, {"add": name, "waypoints": part}, queue, tracks)
    for ways in (part, longer):
        level_api.build(TID, {"road": v["road"]["id"], "waypoints": ways, "keep": False}, queue, tracks)
    level_api.build(TID, {}, queue, tracks)
    level_api.save(TID, {"name": "Jaws", "checkpoint": [{"id": "in-a", "name": "Bend", "at": at(v, 0.5)}]}, tracks)
    batch.set_online(TID, True, tracks_dir=tracks)

    built = []
    monkeypatch.setattr(level_api, "TRACKS_DIR", tracks)
    monkeypatch.setattr(level_api.changed, "__defaults__", (tracks,))
    monkeypatch.setattr(batch, "build_level", lambda text, tid, **k: built.append(levels.tomllib.loads(text())) or "ok")
    job, = Waiting(tmp_path / "list.json", tracks_dir=tracks).jobs  # as after the server was closed and opened again
    batch.build_job(job)
    spec = built[0]
    assert [r["name"] for r in spec["route"]] == ["Jaws", "Route A", "Route B"]
    assert len({r["id"] for r in spec["route"]}) == 3
    assert spec["route"][0]["waypoints"] == [f"{float(a):.5f},{float(o):.5f}" for a, o in (p.split(",") for p in longer)], "the last word on a road counts"
    assert spec["checkpoint"][0]["name"] == "Bend" and spec["track"]["online"] is True

    queue._set(queue.jobs[0], "failed", "no")
    level_api.save(TID, {"name": "Later"}, tracks)
    queue.retry(TID)
    batch.build_job(queue.jobs[0])
    assert built[1]["track"]["name"] == "Later", "Try again takes what is saved now"
    with pytest.raises(ValueError, match="needs a road"):
        level_api.build(TID, {"drop": v["road"]["id"]}, queue, tracks)
    with pytest.raises(ValueError, match="not there"):
        level_api.build(TID, {"road": "gone", "waypoints": part}, queue, tracks)


def test_a_level_built_before_there_was_a_spec_in_its_folder(tracks: Path, tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    spec, raw = levels.spec_path(TID, tracks), tmp_path / "raw"
    raw.mkdir()
    monkeypatch.setattr(level_api, "_raw", lambda: raw)
    text = spec.read_bytes()
    spec.unlink()
    with pytest.raises(ValueError, match="Build it as a new road"):
        level_api.view(TID, tracks, tmp_path)
    (raw / f"{TID}.toml").write_bytes(text)
    assert level_api.view(TID, tracks, tmp_path)["road"] and spec.read_bytes() == text


def test_the_api_answers_only_to_this_computers_own_address() -> None:
    import http.client
    import threading
    from http.server import ThreadingHTTPServer

    sys.path.insert(0, str(ROOT / "tools"))
    import preview
    srv = ThreadingHTTPServer(("127.0.0.1", 0), preview._make_handler(preview.V3_DIR, quiet=True, enable_api=True))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    try:
        def cache(path: str) -> str:
            c = http.client.HTTPConnection("127.0.0.1", srv.server_address[1], timeout=20)
            c.request("GET", path)
            got = c.getresponse().getheader("Cache-Control")
            c.close()
            return got
        assert [cache(p) for p in ("/overworld.js", f"/api/level?id={TID}")] == ["no-cache", "no-store"], "a reload shows new code"

        def ask(host: str, method: str = "GET", path: str = f"/api/level?id={TID}") -> int:
            c = http.client.HTTPConnection("127.0.0.1", srv.server_address[1], timeout=20)
            c.request(method, path, body="{}" if method == "POST" else None, headers={"Host": host, "Content-Type": "application/json"})
            status = c.getresponse().status
            c.close()
            return status
        assert [ask(h) for h in ("localhost:8147", "127.0.0.1", "[::1]:8147")] == [200, 200, 200]
        assert [ask(h) for h in ("evil.example", "evil.example:8147", "localhost.evil.example", "[")] == [403] * 4
        assert ask("evil.example", "POST", "/api/level") == 403 and ask("localhost", "POST", "/api/level") == 400
    finally:
        srv.shutdown()
        srv.server_close()


def asked(v: dict, *shares: float, **more) -> dict:
    return {"spots": [{"name": f"Stop <{n}>\n", "at": at(v, s)} for n, s in enumerate(shares)], "top": "Gate", "bottom": "Creek\u0000 ", **more}


def test_checkpoints_somebody_asked_for_go_on_the_built_road(tracks: Path, tmp_path: Path) -> None:
    v = level_api.view(TID, tracks, tmp_path)
    a = level_api.asked_for(asked(v, 0.6, 0.3, 0.301, 0.0001), v["waypoints"], True)
    a["spots"].append({"name": "Elsewhere", "at": "37.0,-121.0"})
    say = level_api.put_spots(TID, a, tracks)
    v = level_api.view(TID, tracks, tmp_path)
    assert [c["name"] for c in v["checkpoint"]] == ["Stop <1>", "Stop <0>"], "down the road, in place of those the build chose"
    assert (v["top"], v["bottom"]) == ("Gate", "Creek")
    assert say.startswith("2 of 5 checkpoints added") and "from the road" in say and "the top itself" in say and "already" in say
    say = level_api.put_spots(TID, level_api.asked_for({**asked(v, 0.1, 0.2, 0.4, 0.5, 0.8, 0.9), "top": "Other"}, [], False), tracks, road_id=v["road"]["id"])
    v = level_api.view(TID, tracks, tmp_path)
    assert len(v["checkpoint"]) == levels.MOST and "no room" in say and v["top"] == "Gate", "those that are there stay, and so do the names"
    with pytest.raises(ValueError, match="not in this level"):
        level_api.put_spots(TID, {**a, "waypoints": ["1,2", "3,4"]}, tracks)


def test_several_asked_roads_make_one_level() -> None:
    from batch import build_job
    pts = [(37.2, -122.0), (37.18, -122.0)]
    one, none = level_api.new_level("hill", "Hill", pts, {})
    assert none == [] and len(levels.tomllib.loads(one)["route"]) == 1
    text, want = level_api.new_level("hill", "Hill", pts, {"spots": [], "more": [{"name": 'Back "road"\n[[x]]', "waypoints": ["37.2,-122.01", "37.18,-122.0"], "spots": [{"name": "A", "at": "37.19,-122.0"}]}]})
    spec = levels.tomllib.loads(text)
    assert not levels.unknown_keys(spec) and [r["waypoints"] for r in spec["route"]] == [a["waypoints"] for a in want]
    for bad in ("nan,1", "99,1", "x"):
        with pytest.raises(ValueError):
            level_api.asked_for({"spots": [{"at": bad}]}, [], False)
    assert callable(build_job)


def test_checkpoints_that_do_not_fit_never_fail_a_build(monkeypatch: pytest.MonkeyPatch) -> None:
    import batch
    monkeypatch.setattr(batch, "_build_job", lambda j: "1 mi")
    monkeypatch.setattr(level_api, "put_spots", lambda tid, a: (_ for _ in ()).throw(ValueError("no such road")))
    assert "not on it: no such road" in batch.build_job({"id": "x", "asked": [{}]})
    assert batch.build_job({"id": "x", "changes": [{"add": "y"}]}) == "1 mi"


def test_every_road_of_every_level_can_be_compared(tracks: Path, tmp_path: Path) -> None:
    got = level_api.lines(tracks)
    assert [q["id"] for q in got] == [TID] and len(got[0]["roads"][0]["line"]) > 50 and len(got[0]["roads"][0]["line"][0]) == 2


def test_an_asked_road_waits_on_the_list(tracks: Path, tmp_path: Path) -> None:
    from batch import Batch
    b = Batch(tmp_path / "list.json", build=lambda j: "", tests=lambda: [], finish=lambda: {}, tracks_dir=tracks)
    v = level_api.view(TID, tracks, tmp_path)
    level_api.build(TID, {"wait": True, "add": "Side", "waypoints": ["37.15,-122.16", "37.14,-122.15"], **asked(v, 0.5)}, b, tracks)
    assert not b.running and b.jobs[0]["state"] == "waiting" and b.jobs[0]["changes"][0]["asked"]["instead"] is True
    assert "Side" in level_api.changed(TID, b.jobs[0]["changes"], tracks)
    longer = {"wait": True, "road": v["road"]["id"], "waypoints": [v["waypoints"][0], "37.13,-122.15"], **asked(v, 0.5)}
    level_api.build(TID, longer, b, tracks)
    with pytest.raises(ValueError, match="on the list already"):
        level_api.build(TID, longer, b, tracks)
    assert len(b.jobs[0]["changes"]) == 2
    with pytest.raises(ValueError, match="at most 21"):
        level_api.new_level("hill", "Hill", [(37.2, -122.0), (37.18, -122.0)], {"more": [{}] * 21})


def test_a_named_run_goes_with_the_checkpoint_it_began_at(tracks: Path, tmp_path: Path) -> None:
    v = level_api.view(TID, tracks, tmp_path)
    level_api.save(TID, {"checkpoint": [{"id": "old", "name": "Old", "at": at(v, 0.5)}], "run": [{"id": "old-run", "name": "Old run", "start": "old", "end": "bottom"}]}, tracks)
    level_api.put_spots(TID, level_api.asked_for(asked(v, 0.3), v["waypoints"], True), tracks)
    v = level_api.view(TID, tracks, tmp_path)
    assert len(v["checkpoint"]) == 1 and not v["run"]


def test_a_rebuild_finds_every_checkpoint_on_its_own_road():
    from build_track import load_track_spec

    for p in levels.TRACKS_DIR.glob("*/source/level.toml"):
        d = p.parent.parent
        doc, meta = (json.loads((d / f).read_text(encoding="utf-8")) for f in ("routes.json", "meta.json"))
        was = [r["id"] for r in doc.get("runs") or []]
        runs, _ = levels.all_runs(load_track_spec(p), doc["routes"], levels.scene_of(meta))
        assert {r["id"] for r in runs} == set(was), d.name


def test_no_level_goes_by_a_real_road_name():
    for p in levels.TRACKS_DIR.glob("*/source/level.toml"):
        assert levels.name_faults(p.parent.parent.name) == [], p.parent.parent.name


def test_a_real_road_name_is_caught(tracks):
    path = levels.spec_path(TID, tracks)
    for name, caught in (("Jaws", False), ("Skyline", False), ("Jamison Creek Road", True), ("Jamison Creek", True), ("Hwy 9 drop", True), ("CA-130", True), ("Hwy35", True), ("I-280", True), ("Booty Road", False), ("Booty Road Rd", True)):
        path.write_text(f'[track]\nid = "{TID}"\nname = "{name}"\n', encoding="utf-8")
        assert levels.name_faults(TID, tracks) == ([name] if caught else []), name
