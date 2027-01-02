"""tools/tracks/surface.py: where a road is dirt or bad pavement, from the map's tags and from someone who knows it."""
import json
import unittest

try:
    import numpy as np
    import pytest

    from tools.tracks import surface
except ImportError as e:  # the release check has neither pytest nor the map packages
    raise unittest.SkipTest(f"needs pytest and the map packages: {e}") from e

ROAD = [{"pts": [[float(x), 0.0, 0.0, 0.0] for x in range(0, 1001, 10)]}, {"pts": [[0.0, float(z), 0.0, 0.0] for z in range(0, 201, 10)]}, {"node": [0, 0, 0, 0, 0]}]
RUN = [np.array([[0.0, 0.0], [1000.0, 0.0]])]


def scene(la, lo):
    return float(lo), float(la)


def way(tags, *pts):
    nodes = [{"type": "node", "id": hash(p), "lat": p[1], "lon": p[0]} for p in pts]
    return [*nodes, {"type": "way", "nodes": [n["id"] for n in nodes], "tags": {"highway": "residential", **tags}}]


def test_the_map_says_dirt_and_a_person_wins():
    osm = {"elements": way({"surface": "asphalt"}, (0, 1), (400, 1)) + way({"surface": "gravel"}, (400, 1), (700, 1)) + way({"smoothness": "very_bad"}, (700, 1), (1000, 1))}
    mapped = surface.of_map(ROAD, osm, scene)
    got = surface.surfaces(ROAD, RUN, [], mapped, scene)
    assert got == mapped and list(got) == ["0"] and [k for _, _, k in got["0"]] == ["dirt", "bad"] and abs(got["0"][0][0] - 400) < 2 and abs(got["0"][0][1] - 700) < 2
    got = surface.surfaces(ROAD, RUN, [{"kind": "good", "from": "0,500", "to": "0,600"}, {"kind": "dirt", "from": "0,900", "to": "0,800"}], mapped, scene)["0"]
    assert [(round(a, -1), round(b, -1), k) for a, b, k in got] == [(400, 500, "dirt"), (600, 700, "dirt"), (700, 800, "bad"), (800, 900, "dirt"), (900, 1000, "bad")]


def test_what_somebody_knows_may_lie_beside_the_runs():
    osm = {"elements": way({"surface": "unpaved"}, (0, 1), (1000, 1))}
    run = [np.array([[0.0, 0.0], [600.0, 0.0]])]  # the finish; the good road goes on below it
    got = surface.surfaces(ROAD, run, [{"kind": "good", "from": "0,300", "to": "0,600"}, {"kind": "good", "from": "0,600", "to": "0,900"}], surface.of_map(ROAD, osm, scene), scene)["0"]
    assert [(round(a, -1), round(b, -1), k) for a, b, k in got] == [(0, 300, "dirt"), (900, 1000, "dirt")]


def test_good_roads_get_nothing_and_wrong_facts_are_refused():
    assert surface.of_map(ROAD, {"elements": way({}, (0, 1), (1000, 1))}, scene) == {}
    assert surface.surfaces(ROAD, RUN, [], {}, scene) == {}
    for row in ({"kind": "mud", "from": "0,1", "to": "0,9"}, {"kind": "dirt", "from": "0,1", "to": "500,500"}):
        with pytest.raises(ValueError):
            surface.surfaces(ROAD, RUN, [row], {}, scene)


def test_a_short_stretch_leaves_nothing_behind():
    for end in range(985, 1000):  # a dirt track that begins at the last few meters of a street; a place that is rounded up once left its first half meter as dirt
        road = [{"pts": [[float(x), 0.0, 0.0, 0.0] for x in (0, 1000.13)]}]
        osm = {"elements": way({}, (0, 1), (end, 1)) + way({"surface": "dirt"}, (end + 0.3, 1), (1040, 1))}
        assert surface.of_map(road, osm, scene) == {}, end


def test_what_the_tags_mean():
    for tags, kind in (({"surface": "asphalt"}, "good"), ({}, "good"), ({"surface": "dirt"}, "dirt"), ({"highway": "track"}, "dirt"), ({"tracktype": "grade3"}, "dirt"), ({"surface": "asphalt", "smoothness": "bad"}, "bad"), ({"surface": "asphalt", "tracktype": "grade2"}, "good"), ({"surface": "compacted"}, "dirt"), ({"highway": "track", "tracktype": "grade1"}, "good")):
        assert surface.way_kind(tags) == kind, tags


def test_what_the_map_said_is_kept_where_its_data_is_missing(tmp_path, monkeypatch):
    level, lidar = tmp_path / "road", tmp_path / "raw" / "road_lidar"
    level.mkdir()
    lidar.mkdir(parents=True)
    for name, d in (("meta", {"id": "road"}), ("roads", {}), ("routes", {"routes": [{"poly": [[0, 0, 0], [1000, 0, 0]]}]})):
        (level / f"{name}.json").write_text(json.dumps(d))
    monkeypatch.setattr(surface, "level_streets", lambda lv: ROAD)
    monkeypatch.setattr(surface, "scene_of", lambda meta: scene)
    osm = lidar.parent / "road_osm.json"
    osm.write_text(json.dumps({"elements": way({"surface": "gravel"}, (400, 1), (700, 1)) + way({}, (0, 1), (400, 1)) + way({}, (700, 1), (1000, 1))}))
    first, said = surface.add_surface(level, lidar, log=lambda m: None), []
    osm.unlink()
    assert first and surface.add_surface(level, lidar, log=said.append) == first and "not on this computer" in said[0]
    assert json.loads((level / "roads.json").read_text())["surface"] == "surface.json"
