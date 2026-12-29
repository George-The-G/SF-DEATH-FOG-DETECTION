"""Stop signs and traffic lights from the open map and street photos (tools/tracks/road_signs.py)."""
import unittest

try:
    from tools.tracks.road_signs import mapped, together
except ImportError as e:  # the release check has no map packages
    raise unittest.SkipTest(f"needs the map packages: {e}") from e


def flat(lon, lat):
    """Degrees taken for metres: north is up."""
    return lon, -lat


def town(**tags):
    """Main Street from west to east through point 2, Hill Street from the south ending there; point 5 on Hill Street, 6 m before the junction, carries tags."""
    at = {1: (-100, 0), 2: (0, 0), 3: (100, 0), 4: (0, -100), 5: (0, -6)}
    ways = [("Main Street", [1, 2, 3]), ("Hill Street", [4, 5, 2])]
    nodes = [{"type": "node", "id": i, "lon": x, "lat": y, **({"tags": tags} if i == 5 else {})} for i, (x, y) in at.items()]
    return {"elements": nodes + [{"type": "way", "id": k, "nodes": n, "tags": {"highway": "residential", "name": s}} for k, (s, n) in enumerate(ways)] + [{"type": "node", "id": 5, "lon": 0, "lat": -6}]}


def ways_of(osm):
    stops, _, unclear = mapped(osm, flat)
    return [(round(a) % 360, name) for *_, a, name in stops], unclear


def test_a_mapped_sign_faces_the_drivers_the_map_names():
    assert ways_of(town(highway="stop", direction="forward")) == ([(0, "Hill Street")], 0)
    assert ways_of(town(highway="stop", direction="backward")) == ([(180, "Hill Street")], 0)


def test_without_a_direction_it_stops_those_who_come_to_the_next_junction():
    assert ways_of(town(highway="stop")) == ([(0, "Hill Street")], 0)


def test_a_sign_on_the_junction_itself_counts_only_when_it_stops_everybody():
    osm = town()
    osm["elements"][1]["tags"] = {"highway": "stop"}
    assert ways_of(osm) == ([], 1)
    osm["elements"][1]["tags"]["stop"] = "all"
    assert sorted(ways_of(osm)[0]) == [(0, "Hill Street"), (90, "Main Street"), (270, "Main Street")]


def test_signals_come_from_the_map_and_say_whether_walkers_have_lights():
    osm = town(highway="crossing", crossing="traffic_signals")
    osm["elements"][1]["tags"] = {"highway": "traffic_signals"}
    assert mapped(osm, flat)[1] == [(0, 0, 1)]


def test_photos_add_only_the_signs_the_map_lacks():
    known = [(0, 0, 0, "Hill Street")]
    assert together(known, [(3, 4, 10, "")]) == known
    assert len(together(known, [(3, 4, 180, ""), (40, 0, 0, "")])) == 3
