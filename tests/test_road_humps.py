"""tools/tracks/road_humps.py: speed humps of any street from the laser survey and the open map."""
import unittest

try:
    import numpy as np

    from tools.game.humps import HUMP, TABLE, shape
    from tools.tracks.road_humps import lay, like_humps
except ImportError as e:  # the release check has no map packages
    raise unittest.SkipTest(f"needs the map packages: {e}") from e


def street(*humps):
    """A sloping, crowned street 700 m long as the survey sees it: 40 points a square metre of 9 m width, 1.5 cm of noise."""
    r = np.random.default_rng(1)
    s, lat = r.uniform(0, 700, 250_000), r.uniform(-4.5, 4.5, 250_000)
    y = 50 - 0.06 * s - 0.02 * np.abs(lat) + r.normal(0, 0.015, len(s))
    for at, h in humps:
        y += h * shape(s - at, HUMP)
    p = np.column_stack([np.arange(0, 701, 2.0), np.zeros(351)])
    return p, p[:, 0], np.column_stack([s, lat, y]), 4.5


class Humps(unittest.TestCase):
    def test_the_survey_alone_finds_them_also_where_two_pieces_meet(self):
        got = lay(like_humps(*street((120, 0.08), (300, 0.09), (560, 0.075))), [])
        self.assertEqual([round(q["s"]) for q in got], [120, 300, 560])
        self.assertTrue(all(abs(q["h"] - h) < 0.015 and not q["rule"] for q, h in zip(got, (0.08, 0.09, 0.075))))

    def test_a_street_without_them_gets_none(self):
        self.assertEqual(lay(like_humps(*street()), []), [])

    def test_one_only_the_map_has_stands_there_by_rule(self):
        got = lay(like_humps(*street((120, 0.08))), [(125, HUMP), (400, TABLE)])
        self.assertEqual([(round(q["s"]), q["kind"], q["rule"]) for q in got], [(120, HUMP, False), (400, TABLE, True)])


if __name__ == "__main__":
    unittest.main()
