"""Measured trees keep a leaf color when a source can't be reached (tools/tracks/lidar.py)."""
import unittest

try:
    import numpy as np
    from PIL import Image

    from tools.tracks.lidar import tree_looks
except ImportError as e:  # the release check has no map packages
    raise unittest.SkipTest(f"needs the map packages: {e}") from e

META = {"nx": 11, "ny": 11, "cell_m": 10.0, "lat": 34.4}


def test_no_tree_is_black_without_the_plant_map(tmp_path):
    trees = np.array([[25.0, 50, 0, 12, 3, 0.2, 0.5], [75, 50, 0, 8, 2, 0.2, 0.5]])
    kinds, rgb, counts = tree_looks(trees, tmp_path, "x", META, (0.0, 0.0), lambda m: None)  # no photo either
    assert set(kinds) == {255} and rgb.min() > 40 and not counts
    photo = np.zeros((100, 100, 3), np.uint8)
    photo[:, :50], photo[:, 50:] = (60, 110, 50), (120, 100, 60)
    Image.fromarray(photo).save(tmp_path / "x_naip.jpg", quality=95)
    kinds, rgb, counts = tree_looks(trees, tmp_path, "x", META, (0.0, 0.0), lambda m: None)
    assert (kinds != 255).all() and sum(counts.values()) == 2
    assert rgb[0, 1] > rgb[0, 0] and rgb[1, 0] > rgb[1, 1] and rgb.min() > 30  # each in the color it has in the photo
