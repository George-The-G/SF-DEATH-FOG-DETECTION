"""tools/tracks/driveways.py: where driveways cross the sidewalks of a level, from the aerial photo."""
import json
import tempfile
import unittest
from pathlib import Path
from unittest import mock

try:
    import numpy as np

    from tools.tracks import driveways as D
    from tools.tracks import fences
except ImportError as e:  # the release check has no map packages
    raise unittest.SkipTest(f"needs the map packages: {e}") from e

STREET = {"pts": [[0, 0], [200, 0]], "hw": 4.0, "walk": (0, 1.5), "bridge": False, "tunnel": False}  # runs east; its right side, south, has a sidewalk
CONCRETE, GRASS, DIRT, SHADE = (190, 182, 170), (90, 120, 70), (190, 150, 110), (50, 55, 60)


def house(x):
    return np.array([[x, 15], [x + 14, 15], [x + 14, 25], [x, 25]], float)


def photo(*strips, ground=GRASS):
    """strips: (from x, to x, color) from the street to the houses."""
    def look(p):
        out = np.zeros((*p.shape[:-1], 3)) + ground
        for a, b, c in strips:
            out[(p[..., 0] > a) & (p[..., 0] < b)] = c
        return out
    return look


class Driveways(unittest.TestCase):
    def find(self, look, *houses):
        return D.find_driveways(D.curbs([STREET]), list(houses), look)[0]

    def test_a_paved_strip_to_the_house_is_one_on_the_curb_and_as_wide(self):
        (x, z, wide), = self.find(photo((52, 57, CONCRETE)), house(50))
        self.assertAlmostEqual(x, 54.5, delta=0.6)
        self.assertAlmostEqual(z, 4, delta=0.1)
        self.assertAlmostEqual(wide, 5, delta=0.6)

    def test_grass_dirt_shade_a_path_and_a_parking_lot_are_none(self):
        for look in (photo(), photo(ground=DIRT), photo(ground=SHADE), photo((52, 53.5, CONCRETE)), photo((30, 90, CONCRETE))):
            self.assertEqual(self.find(look, house(50)), [])

    def test_two_houses_at_one_driveway_have_one(self):
        self.assertEqual(len(self.find(photo((63, 68, CONCRETE)), house(50), house(67))), 1)

    def test_a_side_without_a_sidewalk_gets_none(self):
        self.assertEqual(self.find(photo((52, 57, CONCRETE)), house(50) * (1, -1)), [])

    def test_without_the_photo_the_build_goes_on_and_says_so(self):
        with tempfile.TemporaryDirectory() as d, mock.patch.object(D, "level_streets", return_value=[STREET]), mock.patch.object(D, "_scene"), mock.patch.object(D, "_fetch_aerial_tile", side_effect=RuntimeError("bad gateway")):
            level, said = Path(d) / "road", []
            level.mkdir()
            (level / "meta.json").write_text(json.dumps({"id": "road", "crs": "EPSG:32610", "x0": 0, "y0": 0}))
            (level / "roads.json").write_text(json.dumps({"sidewalks": "sidewalks.json", "driveways": "driveways.json"}))
            self.assertEqual(D.add_driveways(level, Path(d) / "lidar", log=said.append), [])
            self.assertNotIn("driveways", json.loads((level / "roads.json").read_text()))
            self.assertIn(D.UNSURE, said[-1])

    def test_a_fence_leaves_them_open(self):
        s = np.arange(0.0, 201.0)
        road = [{"e": 3, "s": s, "p": np.column_stack([s, 0 * s]), "r": np.tile([0.0, 1.0], (201, 1)), "hw": 4.0}]
        self.assertEqual(fences.driveways([[50, 4, 6], [90, -4, 3], [90, 40, 3]], road), [(3, 1, 47.0, 53.0), (3, -1, 88.5, 91.5)])


if __name__ == "__main__":
    unittest.main()
