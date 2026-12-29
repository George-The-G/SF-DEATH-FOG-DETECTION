"""Poles that only street photos or the open map know (tools/tracks/photo_poles.py)."""
import unittest

try:
    import numpy as np

    from tools.tracks import photo_poles as P
except ImportError as e:  # the release check has no map packages
    raise unittest.SkipTest(f"needs the map packages: {e}") from e

S = np.arange(0.0, 301.0)
STREET = {"e": 0, "s": S, "p": np.column_stack([S, 0 * S]), "r": np.tile([0.0, 1.0], (301, 1)), "hw": 4.0, "near": np.ones(301, bool)}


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


if __name__ == "__main__":
    unittest.main()
