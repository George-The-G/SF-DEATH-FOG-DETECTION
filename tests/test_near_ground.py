"""Measured ground beside a level's road: written by tools/tracks/near.py, read by site/v3/game/world/near.js."""
from __future__ import annotations

import gzip
import json
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT), str(ROOT / "tools" / "game")]

try:
    import numpy as np

    from tools.tracks.near import CELL_M, PARTS, UNDER_M, beside_roads, build_ground, choose_parts, down_to, pack_near, turnouts
except ImportError as e:
    raise unittest.SkipTest(f"needs the map packages: {e}") from e

LINE = np.array([[0.0, 3.0], [150.0, 3.0]])  # a level road along x, 3.7 m to each side
CLIFF = 8.0                                  # rock 5 m beside its middle


def _scene():
    """Ground points with a cliff beside the road, and the street that runs past it."""
    rng = np.random.default_rng(5)
    x, z = rng.uniform(-35, 185, 200_000), rng.uniform(-32, 38, 200_000)
    h = 50 + np.where(z > 9.0, CLIFF, 0.0) + rng.normal(0, 0.02, x.size)
    street = {"pts": [[a, b, 50.0, 0.0] for a, b in LINE], "hw": 3.7, "bridge": False, "tunnel": False}
    return np.column_stack([x, z, h]), [street]


class NearGround(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        pts, streets = _scene()
        cls.G = build_ground(pts, [LINE], streets, lambda X, Z: np.full(X.shape, 49.0))
        cls.parts = choose_parts(cls.G)

    def test_cliff_stays_a_cliff_and_the_road_stays_clear(self):
        G = self.G
        X, Z = np.meshgrid(G["x"], G["z"])
        mid = (X > 20) & (X < 130)
        self.assertGreater(G["H"][mid & (Z > 12) & (Z < 15)].min(), 50 + CLIFF - 0.3)
        self.assertLess(G["H"][mid & (np.abs(Z - 3) < 3.7)].max(), 50 - UNDER_M + 0.01)

    def test_flat_ground_is_not_divided(self):
        j = int((-16 - self.G["z"][0]) // CELL_M)
        i = int((75 - self.G["x"][0]) // CELL_M)
        self.assertEqual(self.parts[j, i], 1)
        self.assertEqual(self.parts.max(), PARTS)

    @unittest.skipUnless(shutil.which("node"), "needs node")
    def test_the_game_reads_the_same_heights_without_cracks(self):
        self.read_back(self.parts, None)

    @unittest.skipUnless(shutil.which("node"), "needs node")
    def test_a_ground_that_keeps_its_corners(self):
        """A city's ground is not written again: the cells bring their own corners."""
        c = self.G["H"][::PARTS, ::PARTS]
        base = np.where(self.G["moved"], c - 2.0, c)
        self.assertGreater(int(self.G["moved"].sum()), 20)
        self.read_back(np.where(self.G["near"], np.maximum(self.parts, 2), self.parts), base)

    def read_back(self, parts, base):
        G = self.G
        c = G["H"][::PARTS, ::PARTS] if base is None else base
        jj, ii = np.nonzero(parts == PARTS)
        q = [[float(G["x"][i * PARTS + 3]), float(G["z"][j * PARTS + 5]), float(G["H"][j * PARTS + 5, i * PARTS + 3])] for j, i in zip(jj, ii)]
        with tempfile.TemporaryDirectory() as d:
            f = Path(d)
            (f / "near.bin").write_bytes(gzip.compress(pack_near(G, parts, base)))
            (f / "in.json").write_text(json.dumps({"x0": float(G["x"][0]), "z0": float(G["z"][0]), "cell": CELL_M, "nx": c.shape[1], "nz": c.shape[0], "h": c.ravel().tolist(), "q": q}))
            js = """import { readFileSync } from 'node:fs'; import { makeTerrain } from '%s'; import { withNear } from '%s';
const [dir, own] = process.argv.slice(1), t = JSON.parse(readFileSync(dir + '/in.json')), b = readFileSync(dir + '/near.bin');
const whole = b.buffer.slice(b.byteOffset, b.byteOffset + b.length), T = await withNear(makeTerrain(t, () => 49), whole); let off = 0, crack = 0, other = 0;
if (own) { const L = await withNear(makeTerrain(t, () => 49), whole, { lazy: true }); for (let x = t.x0; x < t.x0 + t.nx * 10; x += .83) for (let z = t.z0; z < t.z0 + t.nz * 10; z += .71) if (!Object.is(L.at(x, z), T.at(x, z))) other++; }
for (const [x, z, h] of t.q) off = Math.max(off, Math.abs(T.at(x, z) - h));
for (let i = 1; i < t.nx - 1; i++) for (let a = 0; a < (t.nz - 1) * 10; a += .31) { const x = t.x0 + i * 10, z = t.z0 + a; crack = Math.max(crack, Math.abs(T.at(x - 1e-6, z) - T.at(x + 1e-6, z))); }
for (let j = 1; j < t.nz - 1; j++) for (let a = 0; a < (t.nx - 1) * 10; a += .31) { const x = t.x0 + a, z = t.z0 + j * 10; crack = Math.max(crack, Math.abs(T.at(x, z - 1e-6) - T.at(x, z + 1e-6))); }
console.log(JSON.stringify({ off, crack, other, triangles: T.near.triangles }));""" % ((ROOT / "site/v3/game/world/terrain.js").as_uri(), (ROOT / "site/v3/game/world/near.js").as_uri())
            got = json.loads(subprocess.run(["node", "--input-type=module", "-e", js, d, *(["own"] if base is not None else [])], check=True, capture_output=True, text=True).stdout)
        self.assertEqual(got["other"], 0)  # laid square by square, for the online server
        self.assertLess(got["off"], 0.03)
        self.assertLess(got["crack"], 0.01)
        self.assertEqual(got["triangles"], int(2 * (parts[parts > 1] ** 2).sum()))


if __name__ == "__main__":
    unittest.main()


def test_ground_color_follows_rock_and_brush():
    from tools.tracks.near_color import GUTTER, PIXEL_M, paint, shape_and_cover

    rng = np.random.default_rng(1)
    x, z = rng.uniform(0, 40, 60000), rng.uniform(0, 40, 60000)
    ground = np.column_stack([x, z, np.where(x > 20, (x - 20) * 1.8, 0.0), np.full(len(x), 100.0), np.full(len(x), 2.0)])
    bush = ground[(z > 20)].copy()
    bush[:, 2] += rng.uniform(0.5, 2, len(bush))
    bush[:, 4] = 1
    n = int(40 / PIXEL_M)
    up, share, echo, known, tree_over = shape_and_cover(np.concatenate([ground, bush]), (0.0, 0.0, n, n))
    mid = np.s_[n // 8:3 * n // 8]
    far = np.s_[5 * n // 8:7 * n // 8]
    assert up[:, mid].min() > 0.95 and np.median(up[:, far]) < 0.6
    assert share[mid].max() < 0.1 and np.median(share[far]) > 0.45
    assert known[n // 2, n // 2] == 1 and GUTTER % 8 == 0
    photo, own, open_, bare = np.full((n, n, 3), 0.2, np.float32), np.full((2, 3), np.nan), np.zeros((n, n), np.float32), np.ones((n, n), bool)
    assert not tree_over.any()
    col = paint(up, share, echo, photo, bare, own, open_)
    rock, brush = col[mid][:, far].mean((0, 1)), col[far][:, far].mean((0, 1))
    assert rock[0] > 1.8 * rock[2] and rock.mean() > 1.2 * brush.mean()  # tan rock, darker brush
    assert np.allclose(col[mid][:, mid].mean((0, 1)), 0.2, atol=0.02)  # gentle open ground has the photo's color
    leaves = paint(up, share, echo, photo, ~bare, own, open_ + 1)
    flat, steep = leaves[mid][:, mid].mean((0, 1)), np.abs(leaves - paint(up, share, echo, photo, ~bare, own, open_))[:, far].max()
    assert flat[0] > 1.4 * flat[1] and steep < 0.05  # fallen leaves under closed trees, none on the bank


def test_a_bend_tighter_than_the_road_keeps_its_ground_down():
    a = np.radians(np.arange(0, 181, 5))
    bend = np.column_stack([4 * np.cos(a), 4 * np.sin(a)])
    line = np.concatenate([np.column_stack([np.full(30, 4.0), np.arange(-30, 0)]), bend, np.column_stack([np.full(30, -4.0), -np.arange(1, 31)])])
    s = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(line, axis=0).T))])
    pts = np.column_stack([line, 50 - 0.2 * s, np.zeros(len(s))])
    X, Z = np.meshgrid(np.arange(-12, 12.1, 0.5), np.arange(-20, 12.1, 0.5))
    H, _ = beside_roads(X, Z, np.full(X.shape, 60.0), [{"tunnel": False, "bridge": False, "hw": 4.6, "pts": pts.tolist()}])
    # just inside the upper arm, where the lower one lies too
    low = np.interp(s[-1] - 20, s, pts[:, 2])
    assert H[20, 25] < low + 0.05


def test_the_ground_stays_under_a_wide_sidewalk_and_only_on_its_side():
    X, Z = np.meshgrid(np.arange(-14, 14.1, 0.5), np.arange(-10, 10.1, 0.5))
    pts = [[0, z, 50, 0] for z in (30, 0, -30)]  # goes to -z, so left is -x
    s = {"tunnel": False, "bridge": False, "hw": 4.0, "pts": pts}
    H, _ = beside_roads(X, Z, np.full(X.shape, 60.0), [{**s, "walk": [5.0, 0]}])
    row = H[20]
    at = {float(x): float(y) for x, y in zip(X[20], row)}
    assert at[-9.0] < 50 < at[9.0]  # 5 m beside the curb: sidewalk to the left, bank to the right
    plain, _ = beside_roads(X, Z, np.full(X.shape, 60.0), [s])
    assert np.array_equal(plain[:, X[0] > 0], H[:, X[0] > 0])


def test_barrier_is_found_and_a_hedge_is_not():
    from tools.tracks.barriers import find_barriers

    rng = np.random.default_rng(2)
    s = np.arange(0, 60, 0.5)
    line = np.column_stack([s, np.zeros_like(s), np.zeros_like(s)])
    n = 90000
    x, z = rng.uniform(0, 60, n), rng.uniform(-8, 8, n)
    h = np.where(np.abs(z) < 3.6, 0.0, -0.8 * (np.abs(z) - 3.6))  # falls away on both sides
    bright = np.full(n, 150.0)
    wall = (z > 3.0) & (z < 3.4) & (x > 15) & (x < 45)
    hedge = (z < -3.0) & (z > -3.4) & (x > 15) & (x < 45)
    h[wall], bright[wall] = 0.5, 185.0
    h[hedge], bright[hedge] = rng.uniform(0.3, 1.1, hedge.sum()), 120.0
    found = find_barriers(line, np.column_stack([x, z, h, bright, np.ones(n)]))
    assert [(b["kind"], b["side"]) for b in found] == [("stone", 1)]
    assert abs(found[0]["h"] - 0.5) < 0.05 and abs((found[0]["at"][1] - found[0]["at"][0]) * 0.5 - 30) < 3


def test_bushes_stand_where_the_points_are_and_off_the_road():
    from tools.tracks.brush import CLEAR_M, clear_of, find_brush, pack

    rng = np.random.default_rng(3)
    x, z = rng.uniform(0, 40, 40000), rng.uniform(-20, 20, 40000)
    flat = np.column_stack([x, z, np.zeros(len(x)), np.full(len(x), 100.0), np.full(len(x), 2.0)])
    a = rng.uniform(0, 2 * np.pi, 400)
    d = np.sqrt(rng.uniform(0, 1, 400))
    bush = np.column_stack([20 + d * np.cos(a), 10 + d * np.sin(a), rng.uniform(0.5, 1.6, 400), np.full(400, 80.0), np.ones(400)])
    b = find_brush(np.concatenate([flat, bush]), np.column_stack([np.arange(0, 40, 2.0), np.zeros(20)]))
    assert 1 <= len(b) <= 8 and np.hypot(b[:, 0] - 20, b[:, 1] - 10).max() < 2 and 1.0 < b[:, 4].max() < 1.8
    road = [{"pts": [[0, 0, 0, 0], [40, 0, 0, 0]], "hw": 3.7, "bridge": False, "tunnel": False}]
    c = clear_of(np.array([[10, 4.0, 0, 1.0, 1.0], [10, 5.2, 0, 1.5, 1.0], [10, 12.0, 0, 1.5, 1.0]]), road, np.zeros((0, 3)))
    assert len(c) == 2 and (c[:, 1] - c[:, 3] * 1.15 - 3.7 >= CLEAR_M - 1e-6).all()
    assert len(pack(c)) == 20 + 8 * len(np.unique(np.floor(c[:, :2] / 40), axis=0)) + 10 * len(c)


def test_a_run_that_ends_on_a_slope_gets_room_for_its_cars():
    way = {"routes": [{"id": "r", "poly": [[x, 50 - 0.1 * x, 0] for x in range(0, 401, 5)]}], "runs": [{"of": "r", "a": 0, "b": 202}]}
    stops = down_to(way)
    assert [round(float(s[-1][0])) for s in stops] == [202, 400]
    street = {"tunnel": False, "bridge": False, "hw": 3.7, "pts": [[x, 0, 50 - 0.1 * x, 0] for x in range(0, 401, 5)]}
    slope = lambda x, z: 50 - 0.1 * x + 0.8 * np.sign(z) * np.maximum(np.abs(z) - 3.7, 0)  # noqa: E731  up on one side, down on the other
    made = turnouts(stops, [street], slope)
    assert len(made) == 2 and all(3.7 < abs(q["pts"][0][1]) < 7 for q in made)
    X, Z = np.meshgrid(np.arange(100, 200, 1.0), np.arange(-15, 16, 1.0))
    H, _ = beside_roads(X, Z, slope(X, Z), [street, *made])
    x, z = np.array(made[0]["pts"])[:, :2].T
    i, j = np.rint(x[5:-5] - 100).astype(int), int(np.rint(z[0] + 15))
    assert np.abs(H[j, i] - (50 - 0.1 * x[5:-5])).max() < 0.4
    assert turnouts(stops, [street], lambda x, z: 50 - 0.1 * x) == []  # flat ground stays as it is
