"""Round buildings and moved outlines of generated levels (tools/tracks/shapes.py)."""
from __future__ import annotations

import subprocess
import sys
import unittest
from pathlib import Path

try:
    import numpy as np
    import scipy  # noqa: F401
    import shapely  # noqa: F401
    import numba  # noqa: F401  (spikes/pointcloud/fit.py, solids.py)
except ImportError as e:  # the map packages are not installed everywhere the tests run
    raise unittest.SkipTest(f"needs the map packages: {e}") from e

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT)]

from tools.tracks.lidar import _building_code  # noqa: E402
from tools.tracks.shapes import rounds, snap  # noqa: E402

solid = _building_code()[3].solid

C = 0.5


def _grid(n: int, m: int) -> tuple[np.ndarray, np.ndarray]:
    return np.meshgrid((np.arange(n) + 0.5) * C, (np.arange(m) + 0.5) * C, indexing="ij")


def _find(h: np.ndarray) -> list[dict]:
    noise = np.random.default_rng(0).normal(0, 0.05, h.shape)
    return rounds(np.where(h > 0, h + noise, 0), (0.0, 0.0), np.ones(h.shape, bool), C)


def test_observatory_dome_is_one_round_part():
    """A dome of 10 m radius on a 6 m drum comes back as one dome at the right place, with a slit in it and a wing beside it."""
    X, Y = _grid(80, 110)
    D = np.hypot(X - 18, Y - 30)
    h = np.where(D < 10, 6 + np.sqrt(np.maximum(0, 100 - D**2)), 0)
    h[(np.abs(X - 18) < 0.8) & (Y > 30) & (D < 9)] -= 1.0
    h[(np.abs(X - 18) < 4) & (Y > 38) & (Y < 52) & (D >= 10)] = 5.0
    got = _find(h)
    assert len(got) == 1
    assert np.hypot(got[0]["x"] - 18, got[0]["y"] - 30) < 1 and abs(got[0]["r"] - 10) <= 0.5
    lo, hi, dome = got[0]["k"][5] / 2, got[0]["k"][6] / 2, got[0]["k"][9]
    assert dome == 1 and 14.5 < hi < 17.5 and lo < 9


def test_houses_are_not_round():
    """A flat square house, an L and a hip roof have no round part, even though circles fit inside."""
    X, Y = _grid(70, 70)
    square = np.where((np.abs(X - 17) < 7) & (np.abs(Y - 17) < 7), 5.0, 0)
    ell = np.where((np.abs(X - 17) < 9) & (np.abs(Y - 12) < 4) | (np.abs(X - 12) < 4) & (np.abs(Y - 17) < 9), 5.0, 0)
    edge = np.minimum(7 - np.abs(X - 17), 7 - np.abs(Y - 17))
    hip = np.where(edge > 0, 3 + 0.5 * edge, 0)
    for h in (square, ell, hip):
        assert _find(h) == []


def test_leaves_are_not_round_parts():
    X, Y = _grid(60, 60)
    D = np.hypot(X - 15, Y - 15)
    h = np.where(D < 6, 3 + np.sqrt(np.maximum(0, 36 - D**2)), 0)
    everywhere = np.ones(h.shape, bool)
    assert rounds(h, (0.0, 0.0), everywhere, C, leaf=np.zeros(h.shape))
    assert rounds(h, (0.0, 0.0), everywhere, C, leaf=np.ones(h.shape)) == []


def test_outline_moves_onto_the_roof():
    """An outline drawn 3 m off the roof in the points is moved back onto it; one that fits stays."""
    n = 120
    X, Y = _grid(n, n)
    top = np.where((np.abs(X - 30) < 6) & (np.abs(Y - 30) < 5), 6.0, 0)
    g = {"cell": C, "box": (0.0, 0.0, n * C, n * C), "gnd": np.zeros((n, n)), "solid": top, "seen": np.ones((n, n), bool),
         "deck": np.zeros((n, n), bool), "leaf": np.zeros((n, n))}
    ring = np.array([[24, 25], [36, 25], [36, 35], [24, 35]], float)
    off = snap([{"ring": ring + [3, -2]}], g)[0]["ring"]
    assert np.abs(off - ring).max() <= 0.5
    assert np.abs(snap([{"ring": ring}], g)[0]["ring"] - ring).max() <= 0.5


def test_solids_reach_the_far_end_of_a_long_window():
    """A window that is longer north than wide used to be read only as far north as it is wide."""
    h = np.zeros((40, 120))
    h[10:30, 90:110] = 8.0
    v = np.array([10.0, 50.0, 5.0, 5.0, 0.0, 8.0, 8.0, 1.0, 5.0, 0.0, 0.0])
    out = np.zeros(h.shape)
    assert solid(v, h, np.ones(h.shape), np.zeros(h.shape), out, True) > 0
    assert out[20, 100] == 8.0


def test_building_code_loads_beside_the_citys_manage_code():
    """tools/tracks and spikes/pointcloud both have a city.py. A build has the first folder in front, and may have its city.py loaded: each side still gets its own. It stopped the build of every road with houses."""
    code = f"""
import sys
sys.path[:0] = [{str(ROOT)!r}]
from tools.tracks import lidar
sys.path[:0] = [{str(ROOT / 'tools' / 'tracks')!r}]
for loaded in (False, True):
    if loaded:
        import city
    fit, measure, pack, solids = lidar._building_code()
    assert callable(fit.one) and callable(measure.paint) and callable(pack.at_price) and callable(solids.build)
    import city
    assert 'tracks' in city.__file__, city.__file__
    del sys.modules['city']
"""
    done = subprocess.run([sys.executable, "-c", code], capture_output=True, text=True)
    assert done.returncode == 0, done.stderr[-800:]
