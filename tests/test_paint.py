"""tools/tracks/paint.py finds painted lines in the laser's brightness, on a made-up road."""
import unittest

try:
    import numpy as np
    import pytest

    from tools.tracks.paint import lines_on, rows
except ImportError as e:  # the release check has neither pytest nor the map packages
    raise unittest.SkipTest(f"needs pytest and the map packages: {e}") from e

LONG = 2000.0


def survey(center: str, edges: bool, *, seed: int = 1, until: float = LONG, dirt: float = 1.0) -> np.ndarray:
    """Points on a straight road along x: 7 m of asphalt, brightness with noise; paint as given up to `until`, none after it."""
    r = np.random.default_rng(seed)
    n = int(LONG * 10 * 12)
    x, y = r.uniform(0, LONG, n), r.uniform(-5, 5, n)
    b = np.where(np.abs(y) < 3.5, 1.0, dirt)
    paint = np.zeros(n, bool)
    if center == "double":
        paint |= np.abs(np.abs(y) - 0.12) < 0.06
    if center == "dashed":
        paint |= (np.abs(y) < 0.06) & (x % 14.6 < 3.7)
    if edges:
        paint |= np.abs(np.abs(y) - 3.2) < 0.06
    b = np.where(paint & (x < until), 1.3, b) * r.normal(1, 0.1, n)
    return np.column_stack([x, y, np.zeros(n), b, np.full(n, 2.0)])


LINE = np.column_stack([np.linspace(0, LONG, 201), np.zeros(201)])


@pytest.mark.parametrize("center,code", [("none", 0), ("dashed", 1), ("double", 2)])
@pytest.mark.parametrize("edges", [False, True])
def test_each_kind_of_paint_is_found(center, code, edges):
    v = lines_on(LINE, survey(center, edges))
    assert (v[:, 0] == code).mean() > 0.95 and (v[:, 1] == edges).mean() > 0.95


def test_bright_dirt_beside_the_road_is_no_edge_line():
    assert not lines_on(LINE, survey("none", False, dirt=1.5))[:, 1].any()


def test_paint_ends_where_it_ends():
    v = lines_on(LINE, survey("double", False, until=1000))[:, 0]
    assert abs(np.flatnonzero(v == 2).max() * 5 - 1000) < 60


def test_every_row_of_paint_has_a_length():
    t = np.linspace(0, 42.2, 9)
    v = np.array([[0, 0]] * 8 + [[-1, -1]])  # what is said of the last place is of no way at all
    assert rows(t, v) == [[0.0, 42.2, 0, 0]]
    v[3:] = 1, 0
    assert rows(t, v) == [[0.0, 15.8, 0, 0], [15.8, 42.2, 1, 0]]
