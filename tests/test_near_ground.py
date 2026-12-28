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

    from tools.tracks.near import CELL_M, PARTS, UNDER_M, build_ground, choose_parts, pack_near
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
        G = self.G
        c = G["H"][::PARTS, ::PARTS]
        jj, ii = np.nonzero(self.parts == PARTS)
        q = [[float(G["x"][i * PARTS + 3]), float(G["z"][j * PARTS + 5]), float(G["H"][j * PARTS + 5, i * PARTS + 3])] for j, i in zip(jj, ii)]
        with tempfile.TemporaryDirectory() as d:
            f = Path(d)
            (f / "near.bin").write_bytes(gzip.compress(pack_near(G, self.parts)))
            (f / "in.json").write_text(json.dumps({"x0": float(G["x"][0]), "z0": float(G["z"][0]), "cell": CELL_M, "nx": c.shape[1], "nz": c.shape[0], "h": c.ravel().tolist(), "q": q}))
            js = """import { readFileSync } from 'node:fs'; import { makeTerrain } from '%s'; import { withNear } from '%s';
const [dir] = process.argv.slice(1), t = JSON.parse(readFileSync(dir + '/in.json')), b = readFileSync(dir + '/near.bin');
const T = await withNear(makeTerrain(t, () => 49), b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); let off = 0, crack = 0;
for (const [x, z, h] of t.q) off = Math.max(off, Math.abs(T.at(x, z) - h));
for (let i = 1; i < t.nx - 1; i++) for (let a = 0; a < (t.nz - 1) * 10; a += .31) { const x = t.x0 + i * 10, z = t.z0 + a; crack = Math.max(crack, Math.abs(T.at(x - 1e-6, z) - T.at(x + 1e-6, z))); }
for (let j = 1; j < t.nz - 1; j++) for (let a = 0; a < (t.nx - 1) * 10; a += .31) { const x = t.x0 + a, z = t.z0 + j * 10; crack = Math.max(crack, Math.abs(T.at(x, z - 1e-6) - T.at(x, z + 1e-6))); }
console.log(JSON.stringify({ off, crack, triangles: T.near.triangles }));""" % ((ROOT / "site/v3/game/world/terrain.js").as_uri(), (ROOT / "site/v3/game/world/near.js").as_uri())
            got = json.loads(subprocess.run(["node", "--input-type=module", "-e", js, d], check=True, capture_output=True, text=True).stdout)
        self.assertLess(got["off"], 0.03)
        self.assertLess(got["crack"], 0.01)
        self.assertEqual(got["triangles"], int(2 * (self.parts[self.parts > 1] ** 2).sum()))


if __name__ == "__main__":
    unittest.main()
