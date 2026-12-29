"""tools/tracks/surface.py: where a road is dirt or bad pavement, from the map's tags and from someone who knows it."""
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
    got = surface.surfaces(ROAD, RUN, [], osm, scene)
    assert list(got) == ["0"] and [k for _, _, k in got["0"]] == ["dirt", "bad"] and abs(got["0"][0][0] - 400) < 2 and abs(got["0"][0][1] - 700) < 2
    got = surface.surfaces(ROAD, RUN, [{"kind": "good", "from": "0,500", "to": "0,600"}, {"kind": "dirt", "from": "0,900", "to": "0,800"}], osm, scene)["0"]
    assert [(round(a, -1), round(b, -1), k) for a, b, k in got] == [(400, 500, "dirt"), (600, 700, "dirt"), (700, 800, "bad"), (800, 900, "dirt"), (900, 1000, "bad")]


def test_good_roads_get_nothing_and_wrong_facts_are_refused():
    assert surface.surfaces(ROAD, RUN, [], {"elements": way({}, (0, 1), (1000, 1))}, scene) == {}
    assert surface.surfaces(ROAD, RUN, [], None, scene) == {}
    for row in ({"kind": "mud", "from": "0,1", "to": "0,9"}, {"kind": "dirt", "from": "0,1", "to": "500,500"}):
        with pytest.raises(ValueError):
            surface.surfaces(ROAD, RUN, [row], None, scene)


def test_what_the_tags_mean():
    for tags, kind in (({"surface": "asphalt"}, "good"), ({}, "good"), ({"surface": "dirt"}, "dirt"), ({"highway": "track"}, "dirt"), ({"tracktype": "grade3"}, "dirt"), ({"surface": "asphalt", "smoothness": "bad"}, "bad")):
        assert surface.way_kind(tags) == kind, tags
