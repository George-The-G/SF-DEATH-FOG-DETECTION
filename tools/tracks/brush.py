"""Bushes beside a level's own road, each where the laser survey has one.

The trees of a level come from thinned points and leave out what is lower than a tree, so a slope covered with brush is bare in the game. This step
reads every point within 34 m of the runs: the tops of low plants (BRUSH_M to TALL_M above the ground) on half a metre, and puts one bush on each top, as
high as it was measured and as wide as the way to the next one. Runs on a finished level folder, after near.py:

    python tools/tracks/brush.py site/v3/game/tracks/<id> [--out FOLDER]

Writes brush.bin (gzip) and names it in roads.json ("brush"); drawn by site/v3/game/render/brush.js.
"""
from __future__ import annotations

import argparse
import gzip
import json
import struct
import subprocess
import sys
from pathlib import Path
from typing import Callable

import numpy as np
from scipy import ndimage as nd
from scipy.spatial import cKDTree

ROOT = Path(__file__).resolve().parents[2]
sys.path[:0] = [str(ROOT)]
from tools.tracks.near import fill_gaps, level_streets  # noqa: E402
from tools.tracks.near_color import NEAR_M, PIXEL_M, REACH_M, SPACING_M  # noqa: E402
from tools.tracks.pavement import resample, road_points  # noqa: E402

BRUSH_M, TALL_M = 0.35, 3.5  # height of what counts as a bush; the level's trees are the rest
AIR_M = 8.0           # boughs from this height on don't reach down to a bush
SPACE_M = 1.05        # bushes stand at least this far apart
WIDE_M = 1.9          # largest radius
CLEAR_M = 0.5         # no bush comes closer to the game's asphalt
SQUARE_M = 40.0       # bushes are stored and drawn by squares of this
STEP_M = 0.05         # places and sizes are stored in steps of this


def standing_trees(level: Path) -> np.ndarray:
    """x, z and crown radius of the trees the level has already."""
    if not (level / "stand.bin").exists():
        return np.zeros((0, 3))
    js = """import { readFileSync } from 'node:fs'; import { gunzipSync } from 'node:zlib'; import { readStand } from '%s';
const b = gunzipSync(readFileSync(process.argv[1])), S = readStand(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)), out = [];
for (let i = 0; i < S.n; i++) out.push([S.x[i], S.z[i], S.r[i]].map((v) => +v.toFixed(2))); console.log(JSON.stringify(out));""" % (ROOT / "site/v3/game/render/trees.js").as_uri()
    return np.array(json.loads(subprocess.run(["node", "--input-type=module", "-e", js, str(level / "stand.bin")], check=True, capture_output=True, text=True).stdout)).reshape(-1, 3)


def find_brush(pts: np.ndarray, line: np.ndarray) -> np.ndarray:
    """Rows of x, z, height, brightness, class -> bushes as x, z, height of the ground, radius, height."""
    x0, z0 = np.floor(pts[:, :2].min(0))
    nx, nz = (np.ceil((pts[:, :2].max(0) - [x0, z0]) / PIXEL_M) + 1).astype(int)
    c = ((pts[:, 1] - z0) / PIXEL_M).astype(int) * nx + ((pts[:, 0] - x0) / PIXEL_M).astype(int)
    ground = pts[:, 4] == 2
    count = np.bincount(c[ground], minlength=nx * nz).reshape(nz, nx).astype(float)
    H = nd.gaussian_filter(fill_gaps(np.bincount(c[ground], pts[ground, 2], minlength=nx * nz).reshape(nz, nx), count), 0.8)

    def at(x: np.ndarray, z: np.ndarray) -> np.ndarray:
        return nd.map_coordinates(H, [(z - z0) / PIXEL_M - 0.5, (x - x0) / PIXEL_M - 0.5], order=1, mode="nearest")

    p, c = pts[~ground], c[~ground]
    above = p[:, 2] - at(p[:, 0], p[:, 1])
    # where a tree's boughs hang low the points show those, not bushes; under a high crown there is air between
    crown = nd.maximum_filter(np.bincount(c[(above > TALL_M + 1) & (above < AIR_M)], minlength=nx * nz).reshape(nz, nx) > 0, 3).ravel()
    ok = (above > BRUSH_M) & (above < TALL_M) & ~crown[c]
    p, c, above = p[ok], c[ok], above[ok]
    top = np.zeros(nx * nz, np.float32)
    np.maximum.at(top, c, above)
    top = top.reshape(nz, nx)
    # height of the brush without its single twigs; a place counts when several points around it are brush
    many = nd.uniform_filter(np.bincount(c, minlength=nx * nz).reshape(nz, nx).astype(np.float32), 3) * 9
    soft = nd.gaussian_filter(top, 0.8) / np.maximum(nd.gaussian_filter((top > 0).astype(np.float32), 0.8), 1e-3)
    soft = np.where((many >= 3) & (nd.uniform_filter((top > 0).astype(np.float32), 3) > 0.3), soft, 0)
    j, i = np.nonzero(soft > BRUSH_M)
    x, z, h = x0 + (i + 0.5) * PIXEL_M, z0 + (j + 0.5) * PIXEL_M, soft[j, i]
    rng = np.random.default_rng(7)  # half a metre of grid must not show
    x, z = x + rng.uniform(-0.25, 0.25, len(x)), z + rng.uniform(-0.25, 0.25, len(x))
    near = cKDTree(line).query(np.column_stack([x, z]))[0] < NEAR_M
    x, z, h = x[near], z[near], h[near]
    # highest first, each keeps its distance: a higher bush is a wider one
    order, tree = np.argsort(-h, kind="stable"), cKDTree(np.column_stack([x, z]))
    free, keep = np.ones(len(x), bool), []
    space = np.clip(SPACE_M * (0.65 + 0.35 * h), SPACE_M * 0.75, 2.3)
    xz = np.column_stack([x, z])
    for k in order:
        if free[k]:
            keep.append(k)
            free[tree.query_ball_point(xz[k], space[k])] = False
    x, z, h, space = x[keep], z[keep], h[keep], space[keep]
    if len(x) < 2:
        return np.zeros((0, 5))
    gap = cKDTree(np.column_stack([x, z])).query(np.column_stack([x, z]), 4)[0][:, 1:]
    r = np.clip(np.minimum(gap.mean(1) * 0.85, space * 1.1), 0.4, WIDE_M)
    # on a wall of rock a bush clings to the face: what is 2 m straight up is much less away from the rock
    e = 0.7
    steep = np.hypot(at(x + e, z) - at(x - e, z), at(x, z + e) - at(x, z - e)) / (2 * e)
    lean = 1 / np.sqrt(1 + steep**2)
    return np.column_stack([x, z, at(x, z), np.maximum(r * (0.65 + 0.35 * lean), 0.4), h * (0.35 + 0.65 * lean)])


def clear_of(b: np.ndarray, streets: list[dict], trees: np.ndarray) -> np.ndarray:
    """Bushes that stand beside the asphalt and its sidewalk, made narrower where they would reach over it, and not inside the crown of a low tree's trunk."""
    room = np.full(len(b), np.inf)
    for s in streets:
        if "node" in s:
            room = np.minimum(room, np.hypot(b[:, 0] - s["node"][0], b[:, 1] - s["node"][1]) - s["r"])
        elif not s["tunnel"]:
            q = resample(np.asarray(s["pts"], float)[:, :2], 0.5)[1]
            d, k = cKDTree(q).query(b[:, :2], distance_upper_bound=60)
            k = np.minimum(k, len(q) - 1)
            way, off, walk = np.gradient(q, axis=0)[k], b[:, :2] - q[k], s.get("walk", (0, 0))
            room = np.minimum(room, d - s["hw"] - np.where(way[:, 0] * off[:, 1] - way[:, 1] * off[:, 0] > 0, walk[1], walk[0]))  # right of its way, z grows south
    b = b.copy()
    b[:, 3] = np.minimum(b[:, 3], (room - CLEAR_M) / 1.15)  # leaves reach a little past the radius
    ok = b[:, 3] >= 0.35
    if len(trees):
        ok &= cKDTree(trees[:, :2]).query(b[:, :2])[0] > 0.9
    return b[ok]


def pack(b: np.ndarray) -> bytes:
    """brush.bin before gzip: "DFB1", squares, bushes, m per square, step; per square its x and z number and its bushes (int16, int16, uint32); then all x, all z (uint16, steps from the square's corner),
    all heights of the ground (float32), all radii and all heights (uint8, steps)."""
    sq = np.floor(b[:, :2] / SQUARE_M).astype(int)
    order = np.lexsort((b[:, 0], sq[:, 0], sq[:, 1]))
    b, sq = b[order], sq[order]
    new = np.flatnonzero(np.r_[True, (np.diff(sq, axis=0) != 0).any(1)])
    n = np.diff(np.r_[new, len(b)])
    head = struct.pack("<4sIIff", b"DFB1", len(new), len(b), SQUARE_M, STEP_M)
    head += b"".join(struct.pack("<hhI", *sq[i], c) for i, c in zip(new, n))
    off = np.rint((b[:, :2] - sq * SQUARE_M) / STEP_M).astype("<u2")
    size = np.clip(np.rint(b[:, 3:5] / STEP_M), 1, 255).astype("u1")
    return head + off[:, 0].tobytes() + off[:, 1].tobytes() + b"\0" * (-(len(head) + len(b) * 4) % 4) + b[:, 2].astype("<f4").tobytes() + size[:, 0].tobytes() + size[:, 1].tobytes()


def add_brush(level: Path, lidar_dir: Path, *, out: Path | None = None, log: Callable[[str], None] = print) -> np.ndarray:
    """Find the bushes beside a finished level's runs and write them into it, or into out."""
    meta = json.loads((level / "meta.json").read_text(encoding="utf-8"))
    runs = [np.asarray(r["poly"], float)[:, [0, 2]] for r in json.loads((level / "routes.json").read_text(encoding="utf-8"))["routes"]]
    pts = road_points(runs, int(str(meta["crs"]).split(":")[-1]), float(meta["x0"]), float(meta["y0"]), lidar_dir, reach=REACH_M, spacing=SPACING_M, cache="near_all.npz", every=True, log=log)
    if pts is None or not len(pts):
        raise RuntimeError("No survey points near this road")
    b = clear_of(find_brush(pts, np.concatenate([resample(r, 2.0)[1] for r in runs])), level_streets(level), standing_trees(level))
    to = out or level
    blob = gzip.compress(pack(b), 9, mtime=0)
    (to / "brush.bin").write_bytes(blob)
    head = json.loads((to / "roads.json").read_text(encoding="utf-8"))
    head["brush"] = "brush.bin"
    (to / "roads.json").write_text(json.dumps(head, separators=(",", ":")), encoding="utf-8")
    log(f"brush: {len(b):,} bushes, height {np.percentile(b[:, 4], [10, 50, 90]).round(2).tolist()} m, radius {np.percentile(b[:, 3], [10, 50, 90]).round(2).tolist()} m, {len(blob) / 1024:.0f} KB")
    return b


def main(argv: list[str] | None = None) -> int:
    """Command line."""
    from microclimate.paths import data_dir

    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("level", type=Path, help="folder of a built level")
    ap.add_argument("--out", type=Path, help="write there instead of changing the level")
    a = ap.parse_args(argv)
    tid = json.loads((a.level / "meta.json").read_text(encoding="utf-8"))["id"]
    add_brush(a.level, Path(data_dir()) / "raw" / "tracks" / f"{tid}_lidar", out=a.out)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
