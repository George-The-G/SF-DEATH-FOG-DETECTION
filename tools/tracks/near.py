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
PAST_WALK_M = 0.4, 1.2  # the same, counted from the back edge of a sidewalk
WALL, BANK = 3.0, 1.3  # steepest rise and fall beside the shoulder, where the game's road is wider than the real one (height per metre)
SHEER = 12.0          # steepest bank, only where the upper road of a hairpin would hang in the air


TURNOUT_M, WIDE_M, REACH_M = 34.0, 3.4, 130.0  # level ground for the parked cars at a run's end: length, width, and how far before the end at most (NEAR in site/v3/game/world/endzone.js)
FLAT_M, DROP_M = 0.6, 1.2  # ground this level, that falls no more than this beyond the cars, has room for them as it is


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


def level_streets(level: Path, widths: Path | None = None) -> list[dict]:
    """The streets of a level as the game reads them: {pts: x, z, y, bank per point, hw, bridge, tunnel}, and its junctions as {node}.

    widths: the list of its sidewalks (site/v3/game/world/walks.js, .bin or .json), or else the level's own if it has one (sidewalks.py). Then each has `walk`, how wide they are left and right of its way, 0 none."""
    if widths is None and (level / "roads.json").exists() and (own := json.loads((level / "roads.json").read_text(encoding="utf-8")).get("sidewalks")):
        widths = level / own
    js = """import { readFileSync } from 'node:fs'; import { gunzipSync } from 'node:zlib'; import { createRoadSurface, parseRoads } from '%s'; import { parseWidths, sidewalkWidths, widthsOf } from '%s';
const b = readFileSync(process.argv[1]), g = parseRoads(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)), out = [], file = process.argv[2]; let walk = null;
if (file) { const z = readFileSync(file), u = z[0] === 31 ? gunzipSync(z) : z; walk = sidewalkWidths(g, createRoadSurface(g), file.endsWith('.json') ? widthsOf(JSON.parse(u)) : parseWidths(u.buffer.slice(u.byteOffset, u.byteOffset + u.length))); }
for (let e = 0; e < g.nEdges; e++) { const pts = []; for (let p = g.polyOff[e]; p < g.polyOff[e + 1]; p++) pts.push([g.px[p], g.pz[p], g.py[p], g.pbank[p]]); out.push({ pts, hw: g.edgeHalfW[e], bridge: !!(g.edgeFlags[e] & 1), tunnel: !!(g.edgeFlags[e] & 2), ...(walk && { walk: [walk.of(e, -1), walk.of(e, 1)] }) }); }
for (let n = 0; n < g.nNodes; n++) out.push({ node: [g.nodeX[n], g.nodeZ[n], g.nodeY[n], g.nodeGx[n], g.nodeGz[n]], r: g.nodeR[n], ...(walk && { walk: Math.max(0, ...Array.from(g.nodeEdge.subarray(g.nodeOff[n], g.nodeOff[n + 1]), (e) => [walk.of(e, -1), walk.of(e, 1)]).flat()) }) });
console.log(JSON.stringify(out));""" % tuple((ROOT / "site/v3/game/world" / f).as_uri() for f in ("roads.js", "walks.js"))
    return json.loads(subprocess.run(["node", "--input-type=module", "-e", js, str(level / "roads.bin"), *([str(widths)] if widths else [])], check=True, capture_output=True, text=True).stdout)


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


def folds(xz: np.ndarray, q: np.ndarray, tan: np.ndarray, hw: float, d: np.ndarray) -> np.ndarray:
    """The lowest pavement of one street over each place. In a bend tighter than the street is wide, its two arms cover the same ground."""
    low = np.full(len(xz), np.inf)
    at = np.flatnonzero(d < RISE_M)
    for i, near in zip(at, cKDTree(q[:, :2]).query_ball_point(xz[at], hw + RISE_M), strict=True):
        k = np.asarray(near)
        if len(k) < 2:
            continue
        v = xz[i] - q[k, :2]
        k, v = (a[np.abs((v * tan[k]).sum(1)) < 0.4] for a in (k, v))  # places the street passes square to it
        if len(k):
            low[i] = (q[k, 2] + np.clip((v * np.column_stack([-tan[k, 1], tan[k, 0]])).sum(1), -hw - EDGE_M, hw + EDGE_M) * q[k, 3]).min()
    return low


# @sec: streets
def kept(walk) -> tuple:
    """How far beside the pavement the ground keeps the road's height, and from where it may rise. walk: width of the sidewalk there, 0 none."""
    return np.where(walk > 0, walk + PAST_WALK_M[0], EDGE_M), np.where(walk > 0, walk + PAST_WALK_M[1], RISE_M)


def beside_roads(X: np.ndarray, Z: np.ndarray, H: np.ndarray, streets: list[dict]) -> tuple[np.ndarray, np.ndarray]:
    """Fit the ground to the streets: under the pavement, free from the shoulder outward. -> (heights, most height allowed)."""
    cap, floor, sheer, fold = np.full(X.shape, np.inf), np.full(X.shape, -np.inf), np.full(X.shape, np.inf), np.full(X.shape, np.inf)
    xz = np.column_stack([X.ravel(), Z.ravel()])
    lo, hi = xz.min(0) - 20, xz.max(0) + 20
    for s in streets:
        if "node" in s:
            x, z, y, gx, gz = s["node"]
            d = np.hypot(X - x, Z - z) - s["r"]
            top = y + gx * (X - x) + gz * (Z - z)
            bridge = False
            edge, rise = kept(np.float64(s.get("walk", 0)))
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
            left, right = s.get("walk", (0, 0))
            edge, rise = (v.reshape(X.shape) for v in kept(np.where(side < 0, float(left), float(right))))
            top = (q[k, 2] + np.clip(side, -s["hw"] - edge.ravel(), s["hw"] + edge.ravel()) * q[k, 3]).reshape(X.shape)
            d = np.where(far, np.inf, dist - s["hw"]).reshape(X.shape)
            bridge = s["bridge"]
            fold = np.minimum(fold, folds(xz, q, tan, s["hw"], d.ravel()).reshape(X.shape) - UNDER_M)
        out = np.maximum(d - edge, 0.0)
        cap = np.minimum(cap, np.where(d < 14, top - UNDER_M + WALL * np.maximum(d - rise, 0.0), np.inf))
        sheer = np.minimum(sheer, np.where(d < 14, top - UNDER_M + SHEER * np.maximum(d - rise, 0.0), np.inf))
        if not bridge:
            floor = np.maximum(floor, np.where(d < 14, top - UNDER_M - BANK * out, -np.inf))
    # inside a hairpin the two roads leave no room for a slope: there the bank under the upper one stands as steep as it must
    cap = np.where(floor > cap, np.minimum(floor, sheer), cap)
    cap = np.minimum(cap, fold)
    return np.minimum(np.maximum(H, floor), cap), cap


def down_to(way: dict) -> list[np.ndarray]:
    """The roads of a level's routes.json down to each place where a run ends, checkpoints too: rows of x, z."""
    out = []
    for r in way["routes"]:
        p = np.asarray(r["poly"], float)
        a = np.concatenate([[0.0], np.cumsum(np.hypot(*np.diff(p[:, [0, 2]], axis=0).T))])
        for b in sorted({float(q["b"]) for q in way.get("runs", []) if q["of"] == r["id"]} | {float(a[-1])}):
            k = a < min(b, a[-1])
            end = [np.interp(min(b, a[-1]), a, p[:, c]) for c in (0, 2)]
            out.append(np.concatenate([p[k][:, [0, 2]], [end]]))
    return out


def turnouts(runs: list[np.ndarray], streets: list[dict], height: Callable[[np.ndarray, np.ndarray], np.ndarray]) -> list[dict]:
    """A strip beside the road for each run's end that has no room for parked cars, where it takes the least digging. -> streets for beside_roads()"""
    rows = []
    for s in streets:
        if "node" not in s and not s["bridge"] and not s["tunnel"]:
            p = np.asarray(s["pts"])
            a = np.concatenate([[0.0], np.cumsum(np.hypot(*np.diff(p[:, :2], axis=0).T))])
            t = np.linspace(0, a[-1], max(2, int(a[-1] / 0.5)))
            q = np.column_stack([np.interp(t, a, p[:, c]) for c in range(4)])
            tan = np.gradient(q[:, :2], axis=0)
            rows.append(np.column_stack([q, tan / np.maximum(np.hypot(*tan.T), 1e-9)[:, None], np.full(len(q), s["hw"])]))
    nodes = np.asarray([[*s["node"][:2], s["r"]] for s in streets if "node" in s]).reshape(-1, 3)
    if not rows:
        return []
    road = np.concatenate(rows)
    tree = cKDTree(road[:, :2])
    ends, out = [], []
    for run in runs:
        if any(np.hypot(*(run[-1] - e)) < 60 for e in ends):  # those share their cars
            continue
        ends.append(run[-1])
        at = resample(run[::-1], 1.0)[1][6:int(REACH_M)]  # from the end up the road
        off, k = tree.query(at)
        x, z, y, bank, tx, tz, hw = road[k].T
        best = None
        for side in (-1.0, 1.0):
            lat = hw + 0.3 + WIDE_M / 2
            place = lambda w: np.column_stack([x - tz * side * w, z + tx * side * w])  # noqa: E731, B023
            mid = place(lat)
            top = y + np.clip(side * hw * bank, -0.3, 0.3)
            ok = (off < 1.0) & (tree.query(mid)[0] > lat - 0.3)  # not where another road or the other arm of a bend runs
            if len(nodes):
                ok &= (np.hypot(mid[:, None, 0] - nodes[:, 0], mid[:, None, 1] - nodes[:, 1]) > nodes[:, 2] + 4).all(1)
            dig = np.max([np.abs(height(*place(hw + w).T) - top + UNDER_M) for w in (1.0, 2.0, 3.0, 3.7)], axis=0)
            level = (np.max([np.abs(height(*place(hw + w).T) - y) for w in (0.4, 2.1)], axis=0) < FLAT_M) & (height(*place(hw + 5.5).T) > y - DROP_M)
            n = int(TURNOUT_M)
            for i in range(0, len(at) - n, 3):
                w = np.s_[i:i + n]
                if not ok[w].all():
                    continue
                if level[w].all():
                    best = (-1.0, None)
                    break
                if best is None or dig[w].mean() < best[0]:
                    best = (float(dig[w].mean()), {"pts": np.column_stack([mid[w], top[w], np.zeros(n)]).tolist(), "hw": WIDE_M / 2, "bridge": False, "tunnel": False})
            if best and best[1] is None:
                break
        if best and best[1]:
            out.append(best[1])
    return out


def build_ground(pts: np.ndarray, runs: list[np.ndarray], streets: list[dict], own: Callable[[np.ndarray, np.ndarray], np.ndarray], stops: list[np.ndarray] | None = None) -> dict:
    """The ground near the runs on a 1.25 m grid whose lines include the 10 m ones. pts: x, z, height. own: the level's ground. stops: the road down to each place where a run ends."""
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
    room = turnouts(runs if stops is None else stops, streets, lambda a, b: nd.map_coordinates(fitted, [(b - z[0]) / STEP_M, (a - x[0]) / STEP_M], order=1, mode="nearest"))
    if room:
        fitted, cap = beside_roads(X, Z, free, [*streets, *room])
    use = np.isfinite(r) & (r < NEAR_M)
    fitted = np.where(use, fitted, base)
    mid = (np.minimum.reduceat(np.minimum.reduceat(np.where(use, r, np.inf)[:-1, :-1], np.arange(0, n[1] - 1, PARTS), axis=0), np.arange(0, n[0] - 1, PARTS), axis=1))
    near = mid < NEAR_M - 1.0
    # a corner that an undivided cell outside also stands on stays where it was, or that cell would rise over a side road in it
    inside = nd.minimum_filter(np.pad(near, 1), 2, origin=0)[1:, 1:]
    corner = fitted[::PARTS, ::PARTS]
    corner[~inside] = base[::PARTS, ::PARTS][~inside]
    return {"x": x, "z": z, "H": fitted, "cap": np.where(use, cap, np.inf), "near": near, "moved": inside, "survey": np.where(gap <= STEP_M, H, np.nan), "turnouts": room}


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


def _flat(c: np.ndarray) -> np.ndarray:
    """A 9 x 9 block of the plane pieces between four corners."""
    b = np.zeros((PARTS + 1, PARTS + 1))
    b[::PARTS, ::PARTS] = c
    return drawn(b, 1)


def _short(v: np.ndarray) -> bytes:
    """Small whole numbers in one byte each; beyond 127 either way 128, low byte, high byte."""
    v = v.astype("<i2")
    far = np.abs(v.astype(int)) > 127
    size = np.where(far, 3, 1)
    out = np.repeat(np.where(far, 128, v & 255), size).astype("u1")
    at = (np.cumsum(size) - size)[far]
    out[at + 1], out[at + 2] = v[far] & 255, (v[far] >> 8) & 255
    return out.tobytes()


def pack_near(G: dict, parts: np.ndarray, base: np.ndarray | None = None) -> bytes:
    """terrain_near.bin, before gzip: "DFN1", cells x and z, first cell x and z, cell, step of height; then per cell a byte with its parts (0 none), then the heights
    of the divided cells, each without its right and lower side and its corner: in steps above the flat cell between its corners, less the one before, low bytes first.
    base: the ground's own height at the corners of the 10 m cells, where it keeps them ("DFN3"): a cell then also brings its first corner, all is stored above the flat cell between the base's corners,
    and a height takes one byte, or three (128, low, high) if it is beyond 127 steps, so that a square of the city can be read alone."""
    H, (nz, nx) = G["H"], parts.shape
    lows = []
    for j, i in zip(*np.nonzero(parts > 1)):
        n = int(parts[j, i])
        b = H[j * PARTS:(j + 1) * PARTS + 1, i * PARTS:(i + 1) * PARTS + 1]
        flat = drawn(b, 1) if base is None else _flat(base[j:j + 2, i:i + 2])
        off = np.rint((b - flat) / QUANT_M)[::PARTS // n, ::PARTS // n][:n, :n].astype(int)
        q = off.copy()
        q[:, 1:] -= off[:, :-1]
        q[1:, 0] -= off[:-1, 0]
        lows.append(q.ravel()[1 if base is None else 0:])
    v = (np.concatenate(lows) if lows else np.zeros(0, int)).astype("<i2")
    two = v.view("u1").reshape(-1, 2)
    head = struct.pack("<4sIIffff", b"DFN1" if base is None else b"DFN3", nx, nz, G["x"][0], G["z"][0], CELL_M, QUANT_M)
    if base is not None:
        return head + parts.astype("u1").tobytes() + _short(v)
    return head + parts.astype("u1").tobytes() + two[:, 0].tobytes() + two[:, 1].tobytes()


# @sec: a level
def add_near_ground(level: Path, lidar_dir: Path, *, out: Path | None = None, error: float = ERROR_M, log: Callable[[str], None] = print) -> dict:
    """Give a finished level folder the measured ground beside its runs, in place or as a copy in out."""
    meta = json.loads((level / "meta.json").read_text(encoding="utf-8"))
    head = json.loads((level / "roads.json").read_text(encoding="utf-8"))
    if "near" in head:
        raise ValueError(f"{level} has its near ground already; build the level again first")
    way = json.loads((level / "routes.json").read_text(encoding="utf-8"))
    runs = [np.asarray(r["poly"], float)[:, [0, 2]] for r in way["routes"]]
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

    G = build_ground(pts, runs, level_streets(level), own, down_to(way))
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
    log(f"near ground: {len(pts):,} points, cells by parts {n}, {tri:,} triangles, {len(blob) / 1024:.0f} KB; {len(G['turnouts'])} turnouts made for parked cars")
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
