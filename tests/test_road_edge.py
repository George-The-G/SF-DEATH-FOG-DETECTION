"""Curbs, marker posts and turnouts beside a generated road (tools/tracks/edge.py)."""
from __future__ import annotations

import json
import sys
import unittest
from pathlib import Path

try:
    import numpy as np
    import pyproj  # noqa: F401
    import pytest
    import scipy  # noqa: F401
    import shapely  # noqa: F401
    from PIL import Image  # noqa: F401
except ImportError as e:  # the map packages are not installed everywhere the tests run
    raise unittest.SkipTest(f"needs the map packages: {e}") from e

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from tools.tracks.edge import _runs, curbs, on_patch, posts, streets, turnouts  # noqa: E402
from tools.tracks.pavement import _normals, resample  # noqa: E402

LEVELS = ROOT / "site" / "v3" / "game" / "tracks"


def _street(xy: np.ndarray) -> dict:
    s, p = resample(np.asarray(xy, float), 2.0)
    return {"e": 0, "s": s, "p": p, "r": _normals(p), "hw": 3.7, "free": np.ones(len(p), bool)}


EAST = _street([[0, 0], [200, 0]])  # to the east; z points south, so its right side is z > 0


def test_turnout_is_found_on_its_side_and_a_bank_is_not():
    """Flat ground 8 m wide on the right between 80 and 120 m; elsewhere a bank rises from the edge."""
    rng = np.random.default_rng(1)
    x, z = rng.uniform(0, 200, 60000), rng.uniform(-15, 15, 60000)
    bank = np.maximum(0, np.abs(z) - 4.2) * 0.8
    flat = (z > 0) & (x > 80) & (x < 120) & (z < 11.7)
    y = 50 + 0.02 * z + np.where(flat, 0, bank) + rng.normal(0, 0.02, len(x))
    got = turnouts([EAST], np.column_stack([x, z, y, np.ones(len(x))]))
    assert len(got) == 1
    e, side, start, wide, step = got[0]
    assert (e, side) == (0, 1) and abs(start - 80) < 7 and abs(start + (len(wide) - 1) * step - 120) < 7
    assert 60 <= max(wide) <= 95


def test_posts_stand_outside_tight_bends_only():
    a = np.linspace(0, np.pi / 2, 60)
    left = np.column_stack([100 + 40 * np.sin(a), -40 + 40 * np.cos(a)])  # east, then north: a left bend of 40 m radius
    road = _street(np.concatenate([[[0, 0]], left, [[140, -140]]]))
    got = posts([road], [])
    assert len(got) > 3 and {p[1] for p in got} == {1}  # its outside is on the right
    assert min(p[2] for p in got) > 85 and max(p[2] for p in got) < 180
    assert 8 < np.diff([p[2] for p in got]).mean() < 11  # 3 sqrt(131 - 50) = 27 ft
    assert posts([EAST], []) == []
    assert posts([road], [[0, 1, 0.0, [50] * 200, 2.0]]) == []  # a turnout stays open


def test_curb_needs_most_photos():
    """Round photos on the road, all with a curb in the ground 4 m to the right; with one in four it is no curb."""
    ahead = np.arange(2.0, 16.0)
    far = np.hypot(ahead, 4.0)
    shape = np.column_stack([0.5 + np.degrees(np.arctan2(4.0, ahead)) / 360, 0.5 + np.degrees(np.arctan(2.0 / far)) / 180]).tolist()
    photo = lambda x, on: {"x": float(x), "z": 0.0, "look": 90.0, "round": True, "seen": 20, "curbs": [shape] if on else []}  # noqa: E731
    got = curbs([EAST], [photo(x, True) for x in range(40, 120, 4)])
    assert len(got) == 1 and got[0][1] == 1 and got[0][2] < 50 and got[0][3] > 115
    assert curbs([EAST], [photo(x, x % 16 == 0) for x in range(40, 120, 4)]) == []
    assert curbs([EAST], []) == []


def test_no_curb_stands_on_the_asphalt_where_streets_meet():
    street = {**EAST, "patches": [(0.0, 0.0, 4.6)]}  # wider than the street, whose half is 3.7
    assert on_patch(street, 1).nonzero()[0].tolist() == on_patch(street, -1).nonzero()[0].tolist() == [0, 1]
    assert not on_patch(EAST, 1).any()


def test_runs_close_holes_and_drop_short_ones():
    on = np.zeros(60, bool)
    on[10:20] = on[23:30] = on[50:52] = True
    assert _runs(on, 8.0, 10.0) == [(10, 29)]


@pytest.mark.parametrize("tid", ["tuna-canyon", "old-san-marcos", "hwy35-skyline-r4w", "mt-hamilton", "san-jose-r4w", "jamison-creek", "montevina-road"])
def test_every_level_has_the_street_its_run_goes_down(tid):
    """Also where the run uses less than half of a long street (Skyline Boulevard), and only there."""
    road = streets(LEVELS / tid)
    runs = json.loads((LEVELS / tid / "routes.json").read_text())["routes"]
    long = max(sum(np.hypot(b[0] - a[0], b[2] - a[2]) for a, b in zip(r["poly"], r["poly"][1:], strict=False)) for r in runs)
    near = sum(int(st["near"].sum()) for st in road) * 2.0
    assert near > 0.8 * long
    assert all(not (st["free"] & ~st["near"]).any() for st in road)


def test_a_gutter_is_no_edge_line(tmp_path, monkeypatch):
    from tools.tracks import paint

    streets = [(np.array([[0.0, 0], [100, 0]]), 4.0)] * 4
    monkeypatch.setattr(paint, "_read_roads_bin", lambda p: (streets, []))
    monkeypatch.setattr(paint, "roads_arrays", lambda b: ({}, {"edgeClass": [0, 0, 0, 1]}))
    (tmp_path / "roads.bin").write_bytes(b"")
    (tmp_path / "edge.json").write_text(json.dumps({"curbs": [[0, 1, 0, 80, 15], [1, 1, 0, 20, 15], [2, 1, 0, 80, 15], [3, 1, 0, 80, 15]]}))
    found = {str(e): [[0, 100, int(e == 2), 1]] for e in range(4)}  # with curbs; with few; with a center line; a larger road
    paint.gutters(found, tmp_path)
    assert [found[str(e)][0][3] for e in range(4)] == [0, 1, 1, 1]
    (tmp_path / "roads.json").write_text('{"sidewalks": "sidewalks.json"}')
    monkeypatch.setattr(paint, "level_streets", lambda level: [{"pts": [], "walk": [0, 1.5 * (e == 1)]} for e in range(4)] + [{"node": []}])
    found["1"][0][3] = 1
    paint.gutters(found, tmp_path)
    assert found["1"][0][3] == 0  # a sidewalk has a curb of its own
