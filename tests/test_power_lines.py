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

from tools.tracks.frames import fit, off_streets, within  # noqa: E402
from tools.tracks.towers import _apart, find_lines, find_wires, ground_box, in_air, join  # noqa: E402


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
    raw = find_lines(find_wires(_with_height(_line(np.random.default_rng(2))), workers=1), lambda x, z: 100.0)
    got = fit(raw, lambda x, z: 100.0)
    assert len(got["towers"]) == 3 and sum(w[1] >= 0 for w in got["wires"]) == 6
    assert sorted(round(t[0] / 300) * 300 for t in got["towers"]) == [0, 300, 600]
    for t in got["towers"]:
        assert min(abs(t[0] - x) for x in (0, 300, 600)) < 8 and abs(t[1]) < 2 and 28 < t[3] - t[2] < 31 and t[5] == 0
    assert got["designs"][0]["hold"] == [[-5.0, 0.0], [0.0, 0.0], [5.0, 0.0]] and got["designs"][0]["kind"] == "lattice"
    for w in got["wires"]:
        if min(w[1], w[3]) >= 0:
            assert 10 < w[4] < 12.5  # 0.0005 * 150^2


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


def test_wires_seen_in_part_get_a_whole_line_on_attachment_points():
    """Two circuits of three wires; each span shows only some of them, half a metre off, and the towers were guessed a little beside the line."""
    rng, true = np.random.default_rng(5), [(s, y) for s in (-3, 3) for y in (30, 27, 24)]
    raw = {"towers": [[300 * k, rng.uniform(-1, 1), 100, 130, 0.0, 3, 1] for k in range(4)], "wires": []}
    for k in range(3):
        for n in rng.permutation(6)[:4]:
            s, y = true[n]
            e = rng.normal(0, 0.3, 4)
            raw["wires"].append([k, k + 1, s - raw["towers"][k][1] + e[0], 100 + y + e[1], s - raw["towers"][k + 1][1] + e[2], 100 + y + e[3], 11.0, 1])
    got = fit(raw, lambda x, z: 100.0)
    assert len(got["designs"]) == 1 and got["designs"][0]["hold"] == [[s, -d] for s in (-3.0, 3.0) for d in (0.0, 3.0, 6.0)]
    assert all(abs(t[1]) < 0.7 and abs(t[3] - 130) < 0.7 for t in got["towers"])
    for k in range(3):  # all six and the earth wire, each on its own place and straight across
        assert sorted((w[1], w[3]) for w in got["wires"] if w[0] == k) == [(n, n) for n in range(-1, 6)]


def test_a_line_ends_at_its_last_tower_on_the_levels_ground():
    lo, hi = ground_box({"cell_m": 20, "nx": 51, "ny": 11})
    assert (lo, hi) == ((20.0, -180.0), (980.0, -20.0))
    towers = [[x, -100, 0, 30, 0.0, d] for x, d in ((-73, 0), (200, 1), (500, 1), (800, 1), (1100, 1))]
    file = {"v": 2, "towers": towers, "designs": [{"hold": "a"}, {"hold": "b"}], "wires": [[k, 0, k + 1, 0, 5.0] for k in range(4)]}
    got = within(file, lo, hi)
    assert [t[0] for t in got["towers"]] == [200, 500, 800] and got["designs"] == [{"hold": "b"}] and {t[5] for t in got["towers"]} == {0}
    assert got["wires"] == [[0, 0, 1, 0, 5.0], [1, 0, 2, 0, 5.0]]
    assert within({**file, "towers": [[-9, 0, 0, 30, 0, 0], *towers[1:]], "wires": file["wires"][:1]}, lo, hi)["towers"] == []  # one tower alone is no line


def test_a_tower_beside_a_street_stands_on_narrower_feet():
    file = {"v": 2, "designs": [{"kind": "lattice"}, {"kind": "pole"}], "wires": [],
            "towers": [[0, 7, 0, 33, 0.0, 0], [100, 7, 0, 33, 0.0, 1], [200, 30, 0, 33, 0.0, 0], [300, 1, 0, 33, 0.0, 0]]}
    street = (np.array([[-50.0, 0.0], [350.0, 0.0]]), 3.0)
    got = [t[6:] for t in off_streets(file, [street])["towers"]]
    assert got == [[3.25], [], [], []]  # the pole and the far tower need nothing, and the last stands on the street itself
    assert off_streets(file, [])["towers"] == file["towers"]


def _hung(rng: np.random.Generator, spans, gone=()) -> np.ndarray:
    """Three wires on towers 30 m over level ground at 100 m: spans (from, to) along x; gone: the part (from, to) no point shows."""
    out = []
    for a, b in spans:
        for side in (-5.0, 0.0, 5.0):
            x = np.sort(rng.uniform(a + 2, b - 2, int(b - a)))
            x = x[~((x > gone[0]) & (x < gone[1]))] if gone else x
            out.append(np.column_stack([x, np.full(len(x), side), 160 - 0.0004 * (x - a) * (b - x)]) + rng.normal(0, 0.04, (len(x), 3)))
    return np.concatenate(out)


def test_a_long_span_seen_at_both_ends_has_no_tower_in_the_middle():
    p = _hung(np.random.default_rng(5), [(0, 700)], (250, 460))
    got = find_lines(find_wires(_with_height(p), workers=1), lambda x, z: 100.0)
    assert sorted(round(t[0] / 700) for t in got["towers"]) == [0, 1] and len(got["wires"]) == 3


def test_a_tower_nobody_saw_wires_at_stays_a_tower():
    p = _hung(np.random.default_rng(6), [(0, 350), (350, 700)], (290, 410))  # the slope jumps in the part not seen
    wires = find_wires(_with_height(p), workers=1)
    assert len(join(wires)) == len(wires)


def test_a_wire_high_over_a_canyon_is_seen():
    ground = np.column_stack([np.tile(np.arange(0.0, 60), 60), np.repeat(np.arange(0.0, 60), 60), np.zeros(3600)])
    wire = np.column_stack([np.arange(0, 60, 0.5), np.full(120, 30.0), np.full(120, 210.0)])
    assert len(in_air(np.concatenate([ground, wire]).astype("f4"), np.arange(3720) < 3600)) > 50
