"""True ground beside a level's own road: the laser survey's bare earth at 1.25 m, kept only as fine as the shape needs.

The level's ground is a grid of 10 m cells, pulled to the road where one crosses it. A rock wall beside the asphalt becomes a grass
strip that way, with a slope behind it. This step takes every ground point within SURVEY_M of the runs and gives each 10 m cell near
a run a grid of its own of 1, 2, 4 or 8 parts: the coarsest that stays within ERROR_M of the survey. It works on a finished level
folder (roads.bin, routes.json, terrain_p*.bin), so the road itself does not change.

    python tools/tracks/near.py site/v3/game/tracks/<id> [--out FOLDER]

Writes terrain_near.bin (gzip; read by site/v3/game/world/near.js), moves the corners of the 10 m cells to the same ground, and names
the file in roads.json ("near"), whose worldId then covers it.
"""
from __future__ import annotations

import argparse
import gzip
import hashlib
import json
import shutil
import struct
import subprocess
import sys
from pathlib import Path
from typing import Callable

import numpy as np
from scipy import ndimage as nd
from scipy.spatial import cKDTree

ROOT = Path(__file__).resolve().parents[2]
sys.path[:0] = [str(ROOT), str(ROOT / "tools" / "game")]
from build_roads import write_terrain  # noqa: E402
from tools.tracks.pavement import resample, road_points  # noqa: E402

CELL_M = 10.0         # the level's fine ground cell, which is divided here
PARTS = 8             # most parts to a side: 1.25 m
STEP_M = CELL_M / PARTS
NEAR_M = 30.0         # ground this far to each side of a run is measured
FADE_M = 8.0          # over the last of it the ground turns into the level's own
SURVEY_M = 34.0       # points kept to each side
SPACING_M = 0.3       # the survey is read down to this distance between points
GAP_M = 7.0           # further than this from a ground point the level's own ground stays
ERROR_M = 0.15        # a cell is divided until it is this close to the survey
QUANT_M = 0.04        # heights are stored in steps of this
UNDER_M = 0.15        # the ground lies this far under the pavement
EDGE_M = 1.0          # shoulder: from here outward the ground may leave the road's height (SHOULDER in site/v3/game/world/roads.js)
RISE_M = 1.3          # and from here it may rise: a little further out, as the ground runs straight between points up to 1.8 m apart
WALL, BANK = 3.0, 1.3  # steepest rise and fall beside the shoulder, where the game's road is wider than the real one (height per metre)
SHEER = 12.0          # steepest bank, only where the upper road of a hairpin would hang in the air


# @sec: reading a level
def read_terrain(path: Path) -> tuple[float, float, float, np.ndarray]:
    """A terrain_*.bin (DFT1 or DFT2) -> (x0, z0, cell, heights[row z, column x])."""
    b = path.read_bytes()
    nx, nz = struct.unpack("<II", b[4:12])
    x0, z0, cell = struct.unpack("<fff", b[12:24])
    base, scale, at = (0.0, 0.01, 24) if b[:4] == b"DFT1" else (*struct.unpack("<ff", b[24:32]), 32)
    d = np.frombuffer(b, "<i2", nx * nz, at).reshape(nz, nx).astype(np.int64).copy()
    d[:, 0] = np.cumsum(d[:, 0])
    return x0, z0, cell, base + scale * np.cumsum(d, axis=1)


def triangle(h00, h10, h01, h11, u, v):
    """Height inside a cell split from (1, 0) to (0, 1), as the game reads it."""
    return np.where(u + v <= 1, h00 + u * (h10 - h00) + v * (h01 - h00), h11 + (1 - u) * (h01 - h11) + (1 - v) * (h10 - h11))


def level_streets(level: Path) -> list[dict]:
    """The streets of a level as the game reads them: {pts: x, z, y, bank per point, hw, bridge, tunnel}, and its junctions as {node}."""
    js = """import { readFileSync } from 'node:fs'; import { parseRoads } from '%s';
const b = readFileSync(process.argv[1]), g = parseRoads(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)), out = [];
for (let e = 0; e < g.nEdges; e++) { const pts = []; for (let p = g.polyOff[e]; p < g.polyOff[e + 1]; p++) pts.push([g.px[p], g.pz[p], g.py[p], g.pbank[p]]); out.push({ pts, hw: g.edgeHalfW[e], bridge: !!(g.edgeFlags[e] & 1), tunnel: !!(g.edgeFlags[e] & 2) }); }
for (let n = 0; n < g.nNodes; n++) out.push({ node: [g.nodeX[n], g.nodeZ[n], g.nodeY[n], g.nodeGx[n], g.nodeGz[n]], r: g.nodeR[n] });
console.log(JSON.stringify(out));""" % (ROOT / "site/v3/game/world/roads.js").as_uri()
    return json.loads(subprocess.run(["node", "--input-type=module", "-e", js, str(level / "roads.bin")], check=True, capture_output=True, text=True).stdout)


# @sec: the ground itself
def fill_gaps(total: np.ndarray, count: np.ndarray) -> np.ndarray:
    """Means of a grid of sums, its empty cells filled smoothly from around (pull up to coarser grids, push back down)."""
    if (count > 0).all() or min(count.shape) < 2:
        return total / np.maximum(count, 1e-9)
    a, b = (s + s % 2 for s in count.shape)
    pad = ((0, a - count.shape[0]), (0, b - count.shape[1]))
    half = [np.pad(np.where(count > 0, v, 0.0), pad).reshape(a // 2, 2, b // 2, 2).sum((1, 3)) for v in (total / np.maximum(count, 1e-9), np.ones_like(count))]
    coarse = fill_gaps(*half)
    at = np.meshgrid((np.arange(count.shape[0]) - 0.5) / 2, (np.arange(count.shape[1]) - 0.5) / 2, indexing="ij")
    up = nd.map_coordinates(coarse, at, order=1, mode="nearest")
    return np.where(count > 0, total / np.maximum(count, 1e-9), up)


def beside_roads(X: np.ndarray, Z: np.ndarray, H: np.ndarray, streets: list[dict]) -> tuple[np.ndarray, np.ndarray]:
    """Fit the ground to the streets: under the pavement, free from the shoulder outward. -> (heights, most height allowed)."""
    cap, floor, sheer = np.full(X.shape, np.inf), np.full(X.shape, -np.inf), np.full(X.shape, np.inf)
    xz = np.column_stack([X.ravel(), Z.ravel()])
    lo, hi = xz.min(0) - 20, xz.max(0) + 20
    for s in streets:
        if "node" in s:
            x, z, y, gx, gz = s["node"]
            d = np.hypot(X - x, Z - z) - s["r"]
            top = y + gx * (X - x) + gz * (Z - z)
            bridge = False
        else:
            if s["tunnel"]:
                continue
            p = np.asarray(s["pts"])
            if (p[:, :2].max(0) < lo).any() or (p[:, :2].min(0) > hi).any():
                continue
            a = np.concatenate([[0.0], np.cumsum(np.hypot(*np.diff(p[:, :2], axis=0).T))])
            t = np.linspace(0, a[-1], max(2, int(a[-1] / 0.4)))
            q = np.column_stack([np.interp(t, a, p[:, c]) for c in range(4)])
            dist, k = cKDTree(q[:, :2]).query(xz, distance_upper_bound=s["hw"] + 14.0)
            far = ~np.isfinite(dist)
            k = np.where(far, 0, k)
            tan = np.gradient(q[:, :2], axis=0)
            tan /= np.maximum(np.hypot(*tan.T), 1e-9)[:, None]
            side = (xz[:, 0] - q[k, 0]) * -tan[k, 1] + (xz[:, 1] - q[k, 1]) * tan[k, 0]
            top = (q[k, 2] + np.clip(side, -s["hw"] - EDGE_M, s["hw"] + EDGE_M) * q[k, 3]).reshape(X.shape)
            d = np.where(far, np.inf, dist - s["hw"]).reshape(X.shape)
            bridge = s["bridge"]
        out = np.maximum(d - EDGE_M, 0.0)
        cap = np.minimum(cap, np.where(d < 14, top - UNDER_M + WALL * np.maximum(d - RISE_M, 0.0), np.inf))
        sheer = np.minimum(sheer, np.where(d < 14, top - UNDER_M + SHEER * np.maximum(d - RISE_M, 0.0), np.inf))
        if not bridge:
            floor = np.maximum(floor, np.where(d < 14, top - UNDER_M - BANK * out, -np.inf))
    # inside a hairpin the two roads leave no room for a slope: there the bank under the upper one stands as steep as it must
    cap = np.where(floor > cap, np.minimum(floor, sheer), cap)
    return np.minimum(np.maximum(H, floor), cap), cap


def build_ground(pts: np.ndarray, runs: list[np.ndarray], streets: list[dict], own: Callable[[np.ndarray, np.ndarray], np.ndarray]) -> dict:
    """The ground near the runs on a 1.25 m grid whose lines include the 10 m ones. pts: x, z, height. own: the level's ground."""
    line = np.concatenate([resample(r, 2.0)[1] for r in runs])
    tree = cKDTree(line)
    lo = np.floor((line.min(0) - NEAR_M) / CELL_M).astype(int)
    hi = np.ceil((line.max(0) + NEAR_M) / CELL_M).astype(int)
    nx, nz = hi - lo
    n = np.array([nx, nz]) * PARTS + 1
    x, z = lo[0] * CELL_M + np.arange(n[0]) * STEP_M, lo[1] * CELL_M + np.arange(n[1]) * STEP_M
    # heights around each grid point, half a step to each side
    i = np.rint((pts[:, 0] - x[0]) / STEP_M).astype(int)
    j = np.rint((pts[:, 1] - z[0]) / STEP_M).astype(int)
    ok = (i >= 0) & (j >= 0) & (i < n[0]) & (j < n[1])
    c = j[ok] * n[0] + i[ok]
    count = np.bincount(c, minlength=n[0] * n[1]).reshape(n[1], n[0]).astype(float)
    H = fill_gaps(np.bincount(c, pts[ok, 2], minlength=n[0] * n[1]).reshape(n[1], n[0]), count)
    H = nd.gaussian_filter(H, 0.45)
    X, Z = np.meshgrid(x, z)
    r = tree.query(np.column_stack([X.ravel(), Z.ravel()]), distance_upper_bound=NEAR_M + 2)[0].reshape(X.shape)
    base = own(X, Z)
    gap = nd.distance_transform_edt(count == 0) * STEP_M
    w = np.clip((NEAR_M - r) / FADE_M, 0, 1) * np.clip((GAP_M - gap) / 3.0, 0, 1)
    w = np.where(np.isfinite(r), w * w * (3 - 2 * w), 0.0)
    free = np.where(np.isfinite(r), H * w + base * (1 - w), base)
    fitted, cap = beside_roads(X, Z, free, streets)
    use = np.isfinite(r) & (r < NEAR_M)
    fitted = np.where(use, fitted, base)
    mid = (np.minimum.reduceat(np.minimum.reduceat(np.where(use, r, np.inf)[:-1, :-1], np.arange(0, n[1] - 1, PARTS), axis=0), np.arange(0, n[0] - 1, PARTS), axis=1))
    near = mid < NEAR_M - 1.0
    # a corner that an undivided cell outside also stands on stays where it was, or that cell would rise over a side road in it
    inside = nd.minimum_filter(np.pad(near, 1), 2, origin=0)[1:, 1:]
    corner = fitted[::PARTS, ::PARTS]
    corner[~inside] = base[::PARTS, ::PARTS][~inside]
    return {"x": x, "z": z, "H": fitted, "cap": np.where(use, cap, np.inf), "near": near, "moved": inside, "survey": np.where(gap <= STEP_M, H, np.nan)}


# @sec: as fine as needed
def drawn(block: np.ndarray, n: int) -> np.ndarray:
    """What a 9 x 9 block of heights looks like when only every (8 / n)th is kept."""
    s = PARTS // n
    g = np.arange(PARTS + 1)
    a = np.minimum(g // s, n - 1)
    f = (g - a * s) / s
    k = block[..., ::s, ::s]
    J, I = np.meshgrid(a, a, indexing="ij")
    V, U = np.meshgrid(f, f, indexing="ij")
    return triangle(k[..., J, I], k[..., J, I + 1], k[..., J + 1, I], k[..., J + 1, I + 1], U, V)


def choose_parts(G: dict, error: float = ERROR_M) -> np.ndarray:
    """Parts to a side (0 = not in the file, 1, 2, 4, 8) for every 10 m cell."""
    H, cap = G["H"], G["cap"]
    nz, nx = G["near"].shape
    J, I = np.meshgrid(np.arange(nz) * PARTS, np.arange(nx) * PARTS, indexing="ij")
    g = np.arange(PARTS + 1)
    jj, ii = np.nonzero(G["near"])
    rows, cols = (J[jj, ii][:, None, None] + g[None, :, None]), (I[jj, ii][:, None, None] + g[None, None, :])
    B, C = H[rows, cols], cap[rows, cols]
    got = np.zeros(len(jj), int)
    for n in (8, 4, 2, 1):
        D = drawn(B, n)
        good = (np.abs(D - B).max((1, 2)) <= error) & ((D - C).max((1, 2)) <= UNDER_M * 0.6)
        got[good | (n == 8)] = n  # from fine to coarse, so the coarsest good one stays
    out = np.zeros((nz, nx), int)
    out[jj, ii] = got
    return out


def pack_near(G: dict, parts: np.ndarray) -> bytes:
    """terrain_near.bin, before gzip: "DFN1", cells x and z, first cell x and z, cell, step of height; then per cell a byte with its parts (0 none), then the heights
    of the divided cells, each without its right and lower side and its corner: in steps above the flat cell between its corners, less the one before, low bytes first."""
    H, (nz, nx) = G["H"], parts.shape
    lows = []
    for j, i in zip(*np.nonzero(parts > 1)):
        n = int(parts[j, i])
        b = H[j * PARTS:(j + 1) * PARTS + 1, i * PARTS:(i + 1) * PARTS + 1]
        off = np.rint((b - drawn(b, 1)) / QUANT_M)[::PARTS // n, ::PARTS // n][:n, :n].astype(int)
        q = off.copy()
        q[:, 1:] -= off[:, :-1]
        q[1:, 0] -= off[:-1, 0]
        lows.append(q.ravel()[1:])
    v = (np.concatenate(lows) if lows else np.zeros(0, int)).astype("<i2")
    two = v.view("u1").reshape(-1, 2)
    head = struct.pack("<4sIIffff", b"DFN1", nx, nz, G["x"][0], G["z"][0], CELL_M, QUANT_M)
    return head + parts.astype("u1").tobytes() + two[:, 0].tobytes() + two[:, 1].tobytes()


# @sec: a level
def add_near_ground(level: Path, lidar_dir: Path, *, out: Path | None = None, error: float = ERROR_M, log: Callable[[str], None] = print) -> dict:
    """Give a finished level folder the measured ground beside its runs, in place or as a copy in out."""
    meta = json.loads((level / "meta.json").read_text(encoding="utf-8"))
    head = json.loads((level / "roads.json").read_text(encoding="utf-8"))
    if "near" in head:
        raise ValueError(f"{level} has its near ground already; build the level again first")
    runs = [np.asarray(r["poly"], float)[:, [0, 2]] for r in json.loads((level / "routes.json").read_text(encoding="utf-8"))["routes"]]
    epsg = int(str(meta["crs"]).split(":")[-1])
    lidar_dir.mkdir(parents=True, exist_ok=True)
    if not (lidar_dir / "source.json").exists():
        src = json.loads((level / "laser.json").read_text(encoding="utf-8"))
        (lidar_dir / "source.json").write_text(json.dumps({"name": src["source"], "base": src["url"]}), encoding="utf-8")
    pts = road_points(runs, epsg, float(meta["x0"]), float(meta["y0"]), lidar_dir, reach=SURVEY_M, spacing=SPACING_M, cache="near_points.npz", log=log)
    if pts is None or not len(pts):
        raise RuntimeError("No survey points near this road")
    city, patches = read_terrain(level / "terrain_city.bin"), {k: read_terrain(level / d["terrain"]) for k, d in head["districts"].items()}

    def own(X: np.ndarray, Z: np.ndarray) -> np.ndarray:
        y = np.full(X.shape, np.nan)
        for x0, z0, cell, h in (*patches.values(), city):
            fx, fz = (X - x0) / cell, (Z - z0) / cell
            ins = np.isnan(y) & (fx >= 0) & (fz >= 0) & (fx <= h.shape[1] - 1) & (fz <= h.shape[0] - 1)
            i, j = np.minimum(fx[ins].astype(int), h.shape[1] - 2), np.minimum(fz[ins].astype(int), h.shape[0] - 2)
            y[ins] = triangle(h[j, i], h[j, i + 1], h[j + 1, i], h[j + 1, i + 1], fx[ins] - i, fz[ins] - j)
        return y

    G = build_ground(pts, runs, level_streets(level), own)
    # the corners of the 10 m cells are the level's own ground file, stored in whole centimetres; what is stored here counts from them
    to = out or level
    if out is not None:
        shutil.copytree(level, out, dirs_exist_ok=True)
    # (only those that may have moved: where two patches meet, each has its own height on the shared line)
    corner = np.where(G["moved"], G["H"][::PARTS, ::PARTS], np.nan)
    for k, (x0, z0, cell, h) in patches.items():
        if cell != CELL_M:
            raise ValueError(f"ground cells of {cell} m, not {CELL_M}")
        i, j = int(round((G["x"][0] - x0) / cell)), int(round((G["z"][0] - z0) / cell))
        a0, b0 = max(0, -j), max(0, -i)
        a1, b1 = min(corner.shape[0], h.shape[0] - j), min(corner.shape[1], h.shape[1] - i)
        if a1 <= a0 or b1 <= b0:
            continue
        s = corner[a0:a1, b0:b1]
        t = h[a0 + j:a1 + j, b0 + i:b1 + i]
        t[np.isfinite(s)] = s[np.isfinite(s)]
        write_terrain(to / head["districts"][k]["terrain"], h, x0, z0, cell)
    parts = choose_parts(G, error)
    blob = gzip.compress(pack_near(G, parts), 9, mtime=0)
    (to / "terrain_near.bin").write_bytes(blob)
    head["near"] = "terrain_near.bin"
    hh = hashlib.sha256()
    for fn in ("roads.bin", "routes.json", "terrain_city.bin", "buildings.bin", *(v["terrain"] for v in head["districts"].values()), head["near"]):
        hh.update((to / fn).read_bytes())
    head["worldId"] = hh.hexdigest()[:16]
    (to / "roads.json").write_text(json.dumps(head, separators=(",", ":")), encoding="utf-8")
    if (to / "stand.bin").exists():  # the trees stood on the old ground
        log(subprocess.run(["node", str(ROOT / "tools/tracks/clear_road.mjs"), str(to.resolve()), "--seat"], check=True, capture_output=True, text=True).stdout.strip())
    n = {k: int((parts == k).sum()) for k in (1, 2, 4, 8)}
    tri = 2 * sum(k * k * v for k, v in n.items())
    log(f"near ground: {len(pts):,} points, cells by parts {n}, {tri:,} triangles, {len(blob) / 1024:.0f} KB")
    return {"ground": G, "parts": parts, "bytes": len(blob), "triangles": tri}


def main(argv: list[str] | None = None) -> int:
    """Command line."""
    from microclimate.paths import data_dir

    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("level", type=Path, help="folder of a built level")
    ap.add_argument("--out", type=Path, help="write a copy here instead of changing the level")
    ap.add_argument("--error", type=float, default=ERROR_M, help="metres a cell may be off the survey")
    a = ap.parse_args(argv)
    tid = json.loads((a.level / "meta.json").read_text(encoding="utf-8"))["id"]
    add_near_ground(a.level, Path(data_dir()) / "raw" / "tracks" / f"{tid}_lidar", out=a.out, error=a.error)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
