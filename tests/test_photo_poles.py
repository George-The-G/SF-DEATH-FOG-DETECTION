"""Poles that only street photos or the open map know (tools/tracks/photo_poles.py)."""
import json
import tempfile
import unittest
from pathlib import Path
from unittest import mock

try:
    import numpy as np

    from tools.tracks import overhead as laser
    from tools.tracks import photo_poles as P
    from tools.tracks.osm import fetch_track_osm
except ImportError as e:  # the release check has no map packages
    raise unittest.SkipTest(f"needs the map packages: {e}") from e

S = np.arange(0.0, 301.0)
STREET = {"e": 0, "s": S, "p": np.column_stack([S, 0 * S]), "r": np.tile([0.0, 1.0], (301, 1)), "hw": 4.0, "near": np.ones(301, bool)}

ASIDE = laser.Aside([{"pts": [[0, 0], [300, 0]], "hw": 4.0, "tunnel": False, "bridge": False}])


def stand(said, posts=(), taken=()):
    """posts: places where the survey has an upright row of points."""
    def post(q):
        near = [p for p in posts if np.hypot(*(np.array(p) - q)) < P.OFF_M]
        return (np.array(near[0], float), 0.8) if near else None
    return P.stand([(*q, False) for q in said], STREET, post, np.array(taken, float).reshape(-1, 2))


class Poles(unittest.TestCase):
    def test_a_pole_stands_where_the_survey_has_a_post_near_the_photos_place(self):
        got = stand([(103, 3)], posts=[(100, 6)])
        self.assertEqual([(q["s"], q["side"], q["sure"]) for q in got], [(100, 6, True)])

    def test_what_few_photos_show_is_no_pole(self):
        seen = [{"id": str(n), "geometry": {"coordinates": [-122.0, 37.0 + n / 1e4]}, "last_seen_at": "2024", "images": {"data": [{}] * n}} for n in (3, P.PHOTOS - 1, P.PHOTOS, 40)]
        with tempfile.TemporaryDirectory() as d, mock.patch.object(P, "in_squares", return_value=seen) as ask:
            for _ in range(2):  # the second time from what was kept
                got = P.known(Path(d) / "road", {"id": "road", "crs": "EPSG:32610", "x0": 0, "y0": 0}, np.zeros((1, 2)), Path(d), print)
                self.assertEqual([q[2] for q in got], [False, False])
            self.assertEqual(ask.call_count, 1)
            self.assertEqual({q["photos"] for q in json.loads((Path(d) / "road_poles.json").read_text())["poles"]}, {3, P.PHOTOS - 1, P.PHOTOS, 40})

    def test_one_pole_seen_from_several_places_is_one(self):
        self.assertEqual(len(stand([(100, 5), (106, 6), (94, 5), (140, 5)])), 2)

    def test_none_stands_on_the_road_nor_far_from_it_nor_where_one_is_already(self):
        got = stand([(50, 6), (100, 0.5), (200, 40), (250, 6)], taken=[(255, 6)])
        self.assertEqual([q["s"] for q in got], [50, 100])
        self.assertGreater(got[1]["side"], 4.5)  # unclear side: that of the pole nearest to it

    def test_wires_go_from_pole_to_pole_on_one_side_and_end_on_them(self):
        poles = [{"xz": np.array([x, z], float), "side": z, "street": 0, "s": x} for x, z in ((0, 6), (40, 6), (80, 6), (20, -6), (250, 6))]
        net = P.string(poles, lambda q: np.full(len(np.atleast_2d(q)), 100.0))
        self.assertEqual((len(net["poles"]), len(net["wires"])), (5, 6))  # three between each two of the first three; the others stand alone
        for w in net["wires"]:
            for x, y, z in (w[:3], w[3:6]):
                self.assertLess(min(np.hypot(p[0] - x, p[1] - z) for p in net["poles"]), P.SIDE_M + 0.1)
                self.assertTrue(107 < y < 110.4)

    def test_a_lone_one_that_only_photos_show_is_left_out(self):
        pts = np.array([[x, z, 100.0, 0, 2] for x in range(0, 301, 2) for z in range(-20, 21, 2)], float)
        said = [(20, 6, False), (60, 6, False), (180, 6, False), (280, 6, True)]  # the last is on the map
        with mock.patch.object(P, "streets", return_value=[STREET]), mock.patch.object(P, "known", return_value=said):
            net = P.add_known({"poles": [], "wires": []}, Path("."), {}, pts, ASIDE, Path("."), lambda s: None)
        self.assertEqual(([round(q[0]) for q in net["poles"]], net["said"], len(net["wires"])), ([20, 60, 280], 3, 3))

    def test_a_pole_past_the_end_of_a_street_is_not_dragged_to_that_end(self):
        self.assertEqual([round(q["s"]) for q in stand([(-14, 6), (314, 6), (-1, 6), (150, 6)])], [0, 150])

    def test_none_is_left_on_asphalt(self):
        wide = laser.Aside([{"pts": [[0, z], [300, z]], "hw": 4.0, "tunnel": False, "bridge": False} for z in (0, 6, 12, 18, 24)])  # pushed out of one it is in the next
        self.assertTrue(wide.paved(np.array([100.0, 6.0])) and not wide.paved(np.array([100.0, -6.0])))
        pts = np.array([[x, z, 100.0, 0, 2] for x in range(0, 301, 2) for z in range(-20, 21, 2)], float)
        with mock.patch.object(P, "streets", return_value=[STREET]), mock.patch.object(P, "known", return_value=[(100, 7, True), (200, -7, True)]):
            net = P.add_known({"poles": [], "wires": []}, Path("."), {}, pts, wide, Path("."), lambda s: None)
        self.assertEqual([round(q[0]) for q in net["poles"]], [200])

    def test_the_asphalt_of_a_junction_counts_too(self):
        crossing = laser.Aside([{"pts": [[0, 0], [300, 0]], "hw": 4.0, "tunnel": False, "bridge": False}, {"node": [100.0, 0.0, 0.0, 0.0, 0.0], "r": 9.0}])
        self.assertTrue(crossing.paved(np.array([100.0, 8.0])) and not crossing.paved(np.array([130.0, 8.0])))
        out = crossing(np.array([100.0, 8.0]))
        self.assertFalse(crossing.paved(out))
        self.assertAlmostEqual(out[1], 9.0 + laser.CLEAR_M)

    def test_the_map_is_asked_for_poles(self):
        answer = mock.Mock(status_code=200, text="{", json=lambda: {"elements": []})
        with tempfile.TemporaryDirectory() as d, mock.patch("requests.post", return_value=answer) as post:
            fetch_track_osm((37, -122, 37.1, -121.9), Path(d) / "road_osm.json", log=lambda s: None)
        self.assertIn('node["power"="pole"](', post.call_args.kwargs["data"]["data"])


if __name__ == "__main__":
    unittest.main()
