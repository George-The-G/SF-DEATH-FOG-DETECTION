"""tools/tracks/sidewalks.py: which side of which street has a sidewalk, from the open map."""
import unittest

try:
    import numpy as np

    from tools.tracks.sidewalks import find_walks
except ImportError as e:  # the release check has no map packages
    raise unittest.SkipTest(f"needs the map packages: {e}") from e


def walks(tags, line=((0, 0), (100, 0)), more=()):
    """A street of the map from west to east, x 0 to 100, its level street as given, 4 m to each side. z grows south, so right of eastward is south."""
    nodes, ways = [], []
    for w, (pts, t) in enumerate([(((0, 0), (100, 0)), {"highway": "residential", **tags}), *more]):
        ids = [w * 10 + i for i in range(len(pts))]
        nodes += [{"type": "node", "id": i, "lat": z, "lon": x} for i, (x, z) in zip(ids, pts)]
        ways.append({"type": "way", "id": w, "nodes": ids, "tags": t})
    got = find_walks([(np.array(line, float), 4.0)], {"elements": nodes + ways}, lambda q: np.array([q["lon"], q["lat"]], float))
    return [tuple(q[4:]) for q in got["lines"]], got["meters"]


class Sidewalks(unittest.TestCase):
    def test_what_the_street_says(self):
        self.assertEqual(walks({"sidewalk": "both"})[0], [(1.5, 1.5)])
        self.assertEqual(walks({"sidewalk": "right"})[0], [(0, 1.5)])
        self.assertEqual(walks({"sidewalk:left": "yes", "sidewalk:right": "no", "sidewalk:left:width": "2.4"})[0], [(2.4, 0)])

    def test_a_level_street_that_runs_the_other_way_has_them_on_the_other_side(self):
        self.assertEqual(walks({"sidewalk": "right"}, line=((100, 0), (0, 0)))[0], [(1.5, 0)])

    def test_a_street_nobody_speaks_of_gets_none(self):
        lines, meters = walks({})
        self.assertEqual(lines, [])
        self.assertEqual((meters["known"], meters["silent"]), (0, 200))

    def test_a_sidewalk_drawn_on_its_own_shows_its_side_and_its_width(self):
        south = (((0, 5), (100, 5)), {"highway": "footway", "footway": "sidewalk"})
        self.assertEqual(walks({}, more=[south])[0], [(0, 2.0)])
        across = (((50, -10), (50, 10)), {"highway": "footway", "footway": "sidewalk"})
        self.assertEqual(walks({}, more=[across])[0], [])


if __name__ == "__main__":
    unittest.main()
