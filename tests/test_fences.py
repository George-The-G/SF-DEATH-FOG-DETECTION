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


def test_a_mapped_gate_stands_across_the_way_it_closes(tmp_path):
    import json

    from pyproj import Transformer

    x0, y0 = 580000.0, 4250000.0
    back = Transformer.from_crs(32610, 4326, always_xy=True)
    (tmp_path / "meta.json").write_text(json.dumps({"crs": "EPSG:32610", "x0": x0, "y0": y0}))
    s = np.arange(0, LONG + 1, N.STEP)
    p = np.column_stack([s, np.zeros(len(s))])  # to the east; right of it is south, +z
    road = [{"e": 0, "s": s, "p": p, "r": np.tile([0.0, 1.0], (len(s), 1)), "hw": 3.0, "near": np.ones(len(s), bool)}]

    def gates(x, z, way, side=()):
        nodes = [(1, x, z, {"barrier": "gate"}), *((2 + i, *q, {}) for i, q in enumerate(way))]
        pts = [{"type": "node", "id": i, "lon": lo, "lat": la, "tags": t} for i, a, b, t in nodes for lo, la in [back.transform(x0 + a, y0 - b)]]
        N._read_roads_bin, old = (lambda _: ([(q, hw) for q, hw in [(p, 3.0), *side]], [])), N._read_roads_bin
        try:
            return N.mapped_gates(tmp_path, {"elements": [*pts, *({k: v for k, v in q.items() if k != "tags"} for q in pts), {"type": "way", "nodes": [2, 1, 3], "tags": {"highway": "track"}}]}, road)
        finally:
            N._read_roads_bin = old

    south = [(100, 0), (100, 40)]
    assert gates(100, 10, south) == [["gate", 0, 1, 97.9, 102.1, 7.0, 0]]  # a way that leaves at a right angle: along the street
    (g,) = gates(100, 10, [(90, 0), (110, 20)])  # leaves to the south-east: the gate's line goes north-east, 45 degrees to the left
    assert g[6] == -45
    assert gates(100, 1, south) == []  # across the road itself
    assert gates(100, 5, south) == []  # a turned gate would reach onto the asphalt
    assert gates(100, 60, south) == []  # far off
    assert gates(100, 10, south, [(np.array([[100.0, 0], [100, 40]]), 2.5)]) == []  # across a side street of the level


def test_a_gate_the_map_gives_twice_is_still_a_gate():
    """Overpass gives the points of a way a second time, without their tags."""
    gate = {"type": "node", "id": 1, "lat": 1.0, "lon": 2.0, "tags": {"barrier": "gate"}}
    bare = {k: v for k, v in gate.items() if k != "tags"}
    for some in ([gate, bare], [bare, gate]):
        assert N._nodes({"elements": some})[1] == gate


def test_a_fence_leaves_a_mapped_gate_open():
    F, road = _beside()
    g = ["gate", 0, 1, 98.0, 102.2, 5.0, 0]
    got = N.find_fences(F, road, np.ones(len(F), bool), np.ones(len(F), bool), [], [g])
    assert g in got and len([f for f in got if f[2] == 1]) == 3
    assert all(f[4] <= 97 or f[3] >= 103.2 for f in got if f[2] == 1 and f is not g and f != g)


def test_no_gap_is_closed_where_photos_show_nothing():
    for bare, parts in ((100, 1), (102, 2)):  # one single place without a fence, or two
        F, road = _beside()
        s = F[:, N.S]
        look, yes = np.full(len(F), 3), ((s < 100) | (s > bare)) * 3
        got = [f for f in N.find_fences(F, road, look, yes, []) if f[2] == 1]
        assert len(got) == parts
        assert parts == 1 or not [f for f in got if f[3] < 102 and f[4] > 100]


def test_a_gate_somebody_saw_stands_between_its_two_ends(tmp_path):
    import json

    from pyproj import Transformer

    from tools.tracks import sources

    back = Transformer.from_crs(32610, 4326, always_xy=True)
    (tmp_path / "meta.json").write_text(json.dumps({"crs": "EPSG:32610", "x0": 580000.0, "y0": 4250000.0}))
    ends = [v for x, z in ((98, 8), (102, 12)) for v in back.transform(580000.0 + x, 4250000.0 - z)[::-1]]
    s = np.arange(0, LONG + 1, N.STEP)
    road = [{"e": 0, "s": s, "p": np.column_stack([s, np.zeros(len(s))]), "r": np.tile([0.0, 1.0], (len(s), 1)), "hw": 3.0, "near": np.zeros(len(s), bool)}]
    row = {"id": "g", "kind": "seen", "name": "gate", "use": True, "gates": [ends]}
    for use, want in ((True, [["gate", 0, 1, 97.2, 102.8, 7.0, 45]]), (False, [])):
        sources.write(tmp_path, {"sources": [{**row, "use": use}]})
        assert N.seen_gates(tmp_path, road) == want
