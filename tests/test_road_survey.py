"""The road measured from laser points (tools/tracks/pavement.py): middle of the asphalt, height and camber."""
from __future__ import annotations

import math
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT), str(ROOT / "tools" / "game")]

try:
    import numpy as np

    from roadshape import shape_roads
    from tools.tracks.pavement import depth_for, resample, settle, survey_roads
except ImportError as e:
    raise unittest.SkipTest(f"needs the map packages: {e}") from e

R, BANK, GRADE = 90.0, 0.09, 0.06  # a right-hand bend, leaning into the turn, going down


def _scene():
    """Laser points of a bend with a cut slope inside and a ditch outside, and a map line that runs 2.2 m beside the asphalt."""
    rng = np.random.default_rng(3)
    n = 60000
    a, lat = rng.uniform(-0.1, 1.9, n), rng.uniform(-14, 14, n)
    road = np.abs(lat) < 3.5
    h = 100 - GRADE * R * a - BANK * lat
    h += np.where(lat > 4.2, 0.9 * (lat - 4.2), 0) - np.where((lat < -4) & (lat > -7), 1.0, 0)
    h += rng.normal(0, 0.015, n) + np.where(road, 0, rng.normal(0, 0.08, n))
    shade = np.where(road, 20.0, rng.uniform(20, 60, n)) + np.where(np.abs(lat) < 0.2, 40, 0) + rng.normal(0, 2, n)
    pts = np.column_stack([(R - lat) * np.sin(a), R - (R - lat) * np.cos(a), h, shade])
    t = np.linspace(0, 1.8, 24)
    line = np.column_stack([(R - 2.2) * np.sin(t), R - (R - 2.2) * np.cos(t)])
    edge = {"a": 0, "b": 1, "xy": line, "hw": 3.7, "cls": 2, "lf": 1, "lb": 1, "mph": 35, "name": "Test Rd", "flags": 0, "lvl": 0, "layer": 0}
    return [edge], {0: line[0].copy(), 1: line[-1].copy()}, pts


def test_depth_goes_by_the_distance_between_points():
    """The same spacing is a different depth in surveys of different size."""
    assert depth_for(416484, 128, 1.6) == 11
    assert depth_for(121492, 128, 1.6) == 10
    assert 416484 / 128 / 2 ** depth_for(416484, 128, 0.3) <= 0.3


def test_road_is_moved_onto_the_asphalt_with_its_own_height_and_camber():
    """Line, height and camber come from the asphalt, not from the slopes beside it or the coarse terrain."""
    edges, pos, pts = _scene()
    rough = lambda x, z: 103.0 + 0.2 * np.sin(np.asarray(x, float) / 9)  # noqa: E731  the thinned ground knows nothing of the road
    road = survey_roads(edges, pos, {0}, pts, log=lambda *_: None)
    assert np.allclose(pos[0], edges[0]["xy"][0]) and np.allclose(pos[1], edges[0]["xy"][-1])
    shape_roads(edges, pos, road.wrap(rough), log=lambda *_: None, max_bank=0.055, smooth_m=8.0, smooth_plan=True)
    q = edges[0]["pts"]
    q = q[np.hypot(q[:, 0] - pos[0][0], q[:, 1] - pos[0][1]) > 40]  # the junction pads at the two ends are planes of their own
    q = q[np.hypot(q[:, 0] - pos[1][0], q[:, 1] - pos[1][1]) > 40]
    off = np.hypot(q[:, 0], q[:, 1] - R) - R
    a = np.arctan2(q[:, 0], R - q[:, 1])
    assert np.abs(off).max() < 0.5, f"line {np.abs(off).max():.2f} m beside the middle"
    assert np.abs(q[:, 2] - (100 - GRADE * R * a + BANK * off)).max() < 0.08
    assert np.abs(q[:, 3] + BANK).max() < 0.012, f"camber {q[:, 3].min():.3f}..{q[:, 3].max():.3f}, expected {-BANK}"


def test_a_hairpin_is_followed_where_the_map_cuts_it():
    """The asphalt of a hairpin is wider and lies up to 6 m outside the map's line, on ground that slopes along the bend."""
    rng = np.random.default_rng(5)
    r, leg, n = 9.0, 60.0, 90000

    def bend(s, out):
        """Place at s along the middle (legs, then half a circle between them) and out metres to its outside."""
        a = np.clip((s - leg) / r, 0, np.pi)
        x = np.where(s < leg, s, np.where(s > leg + np.pi * r, 2 * leg + np.pi * r - s, leg)) + (r + out) * np.sin(a)
        return np.column_stack([x, -(r + out) * np.cos(a)])

    s, out = rng.uniform(0, 2 * leg + np.pi * r, n), rng.uniform(-9, 14, n)
    half = 3.5 + 2.0 * np.exp(-(((s - leg - np.pi * r / 2) / 10) ** 2))
    road = np.abs(out) < half
    h = 100 - 0.05 * s + 0.08 * out + np.where(road, 0, rng.normal(0, 0.15, n)) + rng.normal(0, 0.015, n)
    shade = np.where(road, 20.0, rng.uniform(20, 70, n)) + np.where(np.abs(out) < 0.2, 40, 0) + rng.normal(0, 2, n)
    pts = np.column_stack([bend(s, out), h, shade])
    along = np.arange(0, 2 * leg + np.pi * r, 1.0)
    cut = 6.0 * np.exp(-(((along - leg - np.pi * r / 2) / 9) ** 2))
    p = settle(resample(bend(along, -cut), 2.0)[1], pts, 3.5)
    off = np.where(p[:, 0] > leg, np.hypot(p[:, 0] - leg, p[:, 1]) - r, np.abs(p[:, 1]) - r)
    assert np.abs(off).max() < 1.0, f"line {np.abs(off).max():.1f} m beside the middle"


def test_without_points_the_road_stays_as_the_map_has_it():
    """No survey here: nothing moves."""
    edges, pos, _ = _scene()
    before = edges[0]["xy"].copy()
    assert survey_roads(edges, pos, {0}, None) is None
    assert np.array_equal(before, edges[0]["xy"]) and math.isfinite(pos[0][0])


def load_tests(loader, tests, pattern):
    """Lets `python -m unittest` run the plain functions above too."""
    return unittest.TestSuite(unittest.FunctionTestCase(f) for name, f in sorted(globals().items()) if name.startswith("test_"))
