"""High-voltage lines from laser points (tools/tracks/towers.py)."""
from __future__ import annotations

import sys
import unittest
from pathlib import Path

try:
    import laspy  # noqa: F401
    import numpy as np
    import pyproj  # noqa: F401
    import scipy  # noqa: F401
except ImportError as e:  # the map packages are not installed everywhere the tests run
    raise unittest.SkipTest(f"needs the map packages: {e}") from e

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from tools.tracks.towers import _apart, find_lines, find_wires, in_air  # noqa: E402


def _line(rng: np.random.Generator, across=(-5.0, 0.0, 5.0)) -> np.ndarray:
    """Three towers 300 m apart, wires held at 30 m, on level ground at 100 m; a point every metre or so, 4 cm scatter."""
    out = []
    for a in (0.0, 300.0):
        for side in across:
            t = np.sort(rng.uniform(2, 298, 300))
            y = 130 - 0.0005 * t * (300 - t)
            out.append(np.column_stack([a + t, np.full(300, side), y]) + rng.normal(0, 0.04, (300, 3)))
    return np.concatenate(out)


def _with_height(p: np.ndarray) -> np.ndarray:
    return np.column_stack([p, p[:, 2] - 100])


def test_three_towers_and_six_wires():
    got = find_lines(find_wires(_with_height(_line(np.random.default_rng(2))), workers=1), lambda x, z: 100.0)
    assert len(got["towers"]) == 3 and len(got["wires"]) == 6
    assert sorted(round(t[0] / 300) * 300 for t in got["towers"]) == [0, 300, 600]
    for t in got["towers"]:
        assert min(abs(t[0] - x) for x in (0, 300, 600)) < 8 and abs(t[1]) < 2 and 28 < t[3] - t[2] < 31 and t[6] == 1
    for w in got["wires"]:
        assert 10 < w[6] < 12.5  # 0.0005 * 150^2


def test_leaves_are_no_wires():
    rng = np.random.default_rng(3)
    p = np.column_stack([rng.uniform(0, 400, 40000), rng.uniform(0, 400, 40000), 100 + rng.uniform(14, 26, 40000)])
    assert find_lines(find_wires(_with_height(p), workers=1), lambda x, z: 100.0)["towers"] == []


def test_air_under_a_wire_but_not_in_a_tree():
    rng = np.random.default_rng(4)
    ground = np.column_stack([rng.uniform(0, 60, 8000), rng.uniform(0, 60, 8000), np.zeros(8000)])
    tree = np.column_stack([rng.uniform(13, 17, 20000), rng.uniform(13, 17, 20000), rng.uniform(0.5, 18, 20000)])
    wire = np.column_stack([np.arange(0, 60, 0.5), np.full(120, 45.0), np.full(120, 20.0)])
    P = np.concatenate([ground, tree, wire]).astype("f4")
    got = in_air(P, np.arange(len(P)) < 8000)
    assert (got[:, 1] > 40).sum() > 50  # nearly all of the wire
    assert (got[:, 1] < 30).sum() < 0.2 * (tree[:, 2] > 12).sum()  # and only stray points of the tree


def test_two_lines_side_by_side_have_a_tower_each():
    stacked = [(-10, 20), (-10, 24), (-10, 28), (8, 20), (8, 24), (12, 24)]
    assert _apart(stacked) == [(-10, -10), (8, 12)]
    assert _apart([(-15, 30), (0, 30.5), (15, 30)]) == [(-15, 15)]  # one tower with long arms
