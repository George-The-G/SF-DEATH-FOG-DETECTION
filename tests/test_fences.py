"""Fences beside a generated road (tools/tracks/fences.py)."""
from __future__ import annotations

import sys
import unittest
from pathlib import Path

try:
    import numpy as np
    import pyproj  # noqa: F401
    import pytest  # noqa: F401
    import rasterio  # noqa: F401
    import scipy  # noqa: F401
    import shapely  # noqa: F401
    from PIL import Image  # noqa: F401
except ImportError as e:  # the map packages are not installed everywhere the tests run
    raise unittest.SkipTest(f"needs the map packages: {e}") from e

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from tools.tracks import fences as N  # noqa: E402

LONG = 200


def _beside(**change) -> tuple[np.ndarray, list[dict]]:
    """A straight street to the east with open, level ground on both sides; change: column name -> value, or f(metres, side)."""
    rows = []
    for s in np.arange(0, LONG + 1, N.STEP):
        for side in (-1, 1):
            r = np.zeros(N.RISE + 7)
            r[[N.SIDE, N.S, N.X, N.Z, N.TX, N.HOME, N.OFF]] = side, s, s, side * 6.5, 1, 60, 2.8
            for k, v in change.items():
                r[getattr(N, k)] = v(s, side) if callable(v) else v
            rows.append(r)
    s = np.arange(0, LONG + 1, N.STEP)
    return np.array(rows), [{"e": 0, "s": s, "free": np.ones(len(s), bool)}]


def _none(F):
    return np.zeros(len(F)), np.zeros(len(F))


def test_without_photos_wire_goes_along_open_ground_only():
    F, road = _beside(COVER=lambda s, side: 1.0 if side > 0 else 0.0)
    got = N.find_fences(F, road, *_none(F), [])
    assert {(f[0], f[2]) for f in got} == {("wire", -1)}
    F, road = _beside(STEEP=0.9)
    assert N.find_fences(F, road, *_none(F), []) == []


def test_where_photos_look_only_what_they_show_counts():
    F, road = _beside()
    look, yes = np.full(len(F), 3.0), np.zeros(len(F))
    assert N.find_fences(F, road, look, yes, []) == []
    yes[(F[:, N.SIDE] > 0) & (F[:, N.S] >= 40) & (F[:, N.S] <= 80)] = 2
    assert N.find_fences(F, road, look, yes, []) == [["wire", 0, 1, 40.0, 80.0, 2.8]]
    F, road = _beside(HOME=12)
    assert N.find_fences(F, road, look, yes, [])[0][0] == "boards"
    F, road = _beside(HOME=12, FLOOR=400)
    assert N.find_fences(F, road, look, yes, [])[0][0] == "chain"


def test_a_turnout_stays_open_and_gets_a_gate_where_a_car_could_drive_on():
    turnout = [[0, 1, 100.0, [60] * 9, 2.0]]
    F, road = _beside()
    got = [f for f in N.find_fences(F, road, *_none(F), turnout) if f[2] == 1]
    gate = [f for f in got if f[0] == "gate"]
    assert len(gate) == 1 and gate[0][5] == 6.0
    assert all(f[4] < 100 or f[3] > 116 for f in got if f[0] == "wire")
    F[:, N.RISE + 3:] = 6.0  # a bank rises behind it
    assert not [f for f in N.find_fences(F, road, *_none(F), turnout) if f[0] == "gate"]


def test_a_photo_shows_a_fence_only_in_its_direction():
    F, _ = _beside()
    left = [[x, y] for x, y in ((0.1, 0.4), (0.4, 0.4), (0.4, 0.6), (0.1, 0.6))]  # in the left half of the picture
    look, yes = N.seen(F, [{"x": 100.0, "z": 0.0, "look": 90.0, "round": False, "fences": [left]}])  # it looks east, so north, side -1, is on its left
    assert yes.sum() > 0 and set(F[yes > 0, N.SIDE]) == {-1.0}
    assert (F[look > 0, N.X] > 100).all()
