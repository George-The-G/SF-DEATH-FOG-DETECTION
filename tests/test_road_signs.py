"""Stop signs and traffic lights from the open map and street photos (tools/tracks/road_signs.py)."""
import unittest

try:
    from tools.tracks.road_signs import Approaches, mapped, placed, together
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


def branch(*more, **tags):
    """Mountain Road from south to north through point 2; Side Road comes from the south, 31 degrees west of it, and ends there. tags go to the junction."""
    at = {1: (0, -100), 2: (0, 0), 3: (0, 100), 4: (-51.5, -85.7), 5: (60, -30)}
    ways = [("Mountain Road", "secondary", [1, 2, 3]), ("Side Road", "residential", [4, 2]), *more]
    return {"elements": [{"type": "node", "id": i, "lon": x, "lat": y, **({"tags": tags} if i == 2 and tags else {})} for i, (x, y) in at.items()] + [{"type": "way", "id": k, "nodes": n, "tags": {"highway": c, **({"name": s} if s else {})}} for k, (s, c, n) in enumerate(ways)]}


def whose(osm, *photos, stops=(), in_level=lambda p, u: True):
    got, lost = placed([(x, -y, a, "") for x, y, a in photos], Approaches(osm, flat), list(stops), in_level)
    return sorted((name, round(a)) for *_, a, name in got), lost


def test_a_sign_in_a_photo_belongs_to_the_side_road_at_whose_kerb_it_stands_not_to_the_main_road():
    at_side = (-4.0, -16.0, 14)  # right of Side Road, 12 m before the junction; the photo has it turned halfway to the main road
    assert whose(branch(), at_side) == ([("Side Road", 31)], 0)


def test_one_that_would_stop_the_main_road_needs_more_than_a_photo():
    at_main, at_other = (4.5, -10.0, 0), (-4.5, 10.0, 180)
    assert whose(branch(), at_main) == ([], 1)
    assert whose(branch(stop="all"), at_main) == ([("Mountain Road", 0)], 0)
    assert whose(branch(), at_main, at_other, (-4.0, -16.0, 31)) == ([("Mountain Road", 0), ("Mountain Road", 180), ("Side Road", 31)], 0)


def test_the_sign_of_a_parking_lot_or_of_a_street_the_level_lacks_is_left_out():
    lot = ("", "service", [5, 2])  # comes from the east-southeast
    x, y, a = -8.0 * 0.447 + 4.5 * 0.447 + 8 * 1.341, -4.0 + 4.5 * 0.894 + 0.5, 297  # at its right kerb
    osm = branch(lot)
    assert whose(osm, (x, y, a), in_level=lambda p, u: False) == ([], 1)
    assert "Mountain Road" not in str(whose(osm, (x, y, a)))
