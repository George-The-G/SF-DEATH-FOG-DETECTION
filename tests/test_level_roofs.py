"""tools/tracks/roofs.py: the color of each roof of a level, from the aerial photo."""
import gzip
import json
import shutil
import struct
import tempfile
import unittest
from pathlib import Path
from unittest import mock

try:
    import numpy as np

    from tools.tracks import roofs as R
except ImportError as e:  # the release check has no map packages
    raise unittest.SkipTest(f"needs the map packages: {e}") from e

LEVEL = Path(__file__).resolve().parents[1] / "site/v3/game/tracks/old-san-marcos"
FILES = ("city.bin", "laser.json", "meta.json", "roads.bin", "roads.json", "sidewalks.json")


class Roofs(unittest.TestCase):
    def test_a_tree_over_a_roof_does_not_count_and_a_roof_in_the_shade_has_no_color(self):
        red, leaf, dark = [0.4, 0.2, 0.15], [0.1, 0.2, 0.08], [0.02, 0.02, 0.02]
        np.testing.assert_allclose(R.roof_color(np.array([red] * 20 + [leaf] * 60)), red)
        self.assertIsNone(R.roof_color(np.array([red] * 5 + [leaf] * 60)))
        self.assertIsNone(R.roof_color(np.array([dark] * 60)))

    def test_the_edge_of_a_roof_is_not_looked_at(self):
        p = R.places_on(np.array([0, 100, 50, np.pi / 2, 10, 6, 0]))  # turned by a quarter
        self.assertAlmostEqual(np.ptp(p[:, 0]), 4)
        self.assertAlmostEqual(np.ptp(p[:, 1]), 8)

    def test_a_level_gets_one_color_for_each_house_and_none_without_a_photo(self):
        with tempfile.TemporaryDirectory() as d:
            level = Path(d) / "level"
            level.mkdir()
            for f in FILES:
                shutil.copy(LEVEL / f, level)
            squares, parts = R.houses_of(level)
            self.assertEqual(sum(squares), json.loads((level / "laser.json").read_text())["city"]["buildings"])
            said = []
            with mock.patch.object(R, "aerial", side_effect=OSError("no answer")):
                self.assertEqual(R.add_roofs(level, Path(d) / "x_lidar", log=said.append), 0)
            self.assertIn("cannot tell", said[-1])
            self.assertFalse((level / "roofs.bin").exists())
            with mock.patch.object(R, "aerial", return_value=lambda p: np.full((*p.shape[:-1], 3), 150, np.uint8)):
                n = R.add_roofs(level, Path(d) / "x_lidar", log=said.append)
            named = json.loads((level / "laser.json").read_text())["roofs"]
            raw = gzip.decompress((level / "roofs.bin").read_bytes())
            self.assertGreater(n, 0.9 * sum(squares))
            self.assertEqual((named["bytes"], named["count"]), (len(raw), n))
            self.assertEqual(struct.unpack_from("<4sI", raw), (b"DRF1", len(squares)))


if __name__ == "__main__":
    unittest.main()
