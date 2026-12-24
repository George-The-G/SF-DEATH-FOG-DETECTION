"""The live build's weather.json: a browser reads no NaN, so a series the forecast did not send has to stay out of the file."""
import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
try:
    import numpy as np
    from microclimate.live import forcing, outputs
except ImportError as e:  # the weather build's packages are not installed everywhere the tests run
    raise unittest.SkipTest(f"needs the weather build's packages: {e}")


class WholeCloudCover(unittest.TestCase):
    idx = np.array([0, 6, 12])

    def test_missing_cover_is_left_out(self):
        n = 13
        full = np.full((2, 3), 40.0)
        one_point_empty = full.copy()
        one_point_empty[1] = np.nan
        g, th = np.arange(n) / 6.0, np.arange(3.0)
        cover = lambda a: outputs.whole_cover({"cloud_cover": forcing.to_grid(a, th, g).mean(axis=0)}, self.idx)
        self.assertEqual(cover(full), [40.0, 40.0, 40.0])
        self.assertIsNone(cover(one_point_empty))  # Open-Meteo sent nothing for one coast point: the mean is NaN
        self.assertIsNone(outputs.whole_cover({}, self.idx))


if __name__ == "__main__":
    unittest.main()
