"""tools/tracks/lamps.py: street lamps of a level, from the open map and street photos."""
import json
import shutil
import tempfile
import unittest
from pathlib import Path
from unittest import mock

try:
    import numpy as np

    from tools.tracks import lamps as L
except ImportError as e:  # the release check has no map packages
    raise unittest.SkipTest(f"needs the map packages: {e}") from e

LEVEL = Path(__file__).resolve().parents[1] / "site/v3/game/tracks/old-san-marcos"


class Lamps(unittest.TestCase):
    def test_each_lamp_beside_a_street_counts_once_and_the_map_goes_first(self):
        street = [(np.column_stack([np.arange(0.0, 200, 2), np.zeros(100)]), 4.0)]
        got = L.pick([(50, 6), (54, -6), (100, 40)], [(53, 3), (120, 2), (126, 4), (160, 13)], street)
        self.assertEqual(got, [[500, 60, 1], [540, -60, 1], [1200, 20, 0]])

    def test_a_level_without_known_lamps_gets_no_file(self):
        with tempfile.TemporaryDirectory() as d:
            level, said = Path(d) / "level", []
            level.mkdir()
            for f in ("meta.json", "roads.bin", "roads.json", "routes.json"):
                shutil.copy(LEVEL / f, level)
            with mock.patch.object(L, "in_squares", side_effect=OSError("no answer")):
                self.assertEqual(L.add_lamps(level, Path(d) / "x_lidar", log=said.append)["lamps"], [])
            self.assertIn("could not be read", " ".join(said))
            self.assertFalse((level / "lamps.json").exists())
            self.assertNotIn("lamps", json.loads((level / "roads.json").read_text()))


if __name__ == "__main__":
    unittest.main()
