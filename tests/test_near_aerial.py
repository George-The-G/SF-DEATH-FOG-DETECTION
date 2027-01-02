"""tools/tracks/near_color.py: the photo server leaves out pieces when it is busy; what it did not send is asked for again."""
import unittest

try:
    import numpy as np
    import pytest
    from PIL import Image

    from tools.tracks import near_color
except ImportError as e:  # the release check has neither pytest nor the map packages
    raise unittest.SkipTest(f"needs pytest and the map packages: {e}") from e

META = {"crs": "EPSG:32610", "x0": 0, "y0": 0}


def run(monkeypatch, tmp_path, fails):
    """Four pieces, the first `fails` answers of each an error. -> how often each was asked for."""
    asked = {}

    def tile(x0, y0, x1, y1, epsg, w, h):
        asked[x0, y0] = asked.get((x0, y0), 0) + 1
        if asked[x0, y0] <= fails:
            raise OSError("HTTP Error 504")
        return Image.new("RGB", (w, h), (200, 200, 200))
    monkeypatch.setattr(near_color, "_fetch_aerial_tile", tile)
    got = near_color.fetch_aerial((0.0, 0.0, 1024, 1024), np.ones((1024, 1024), bool), META, tmp_path, lambda m: None)
    assert (got > 0).all()
    return list(asked.values())


def test_a_busy_photo_server_is_asked_again(monkeypatch, tmp_path):
    assert run(monkeypatch, tmp_path, 2) == [3] * 4
    assert run(monkeypatch, tmp_path, 9) == [], "pieces that are here are not asked for"


def test_a_photo_server_that_is_down_fails_the_build(monkeypatch, tmp_path):
    with pytest.raises(OSError):
        run(monkeypatch, tmp_path, 9)
