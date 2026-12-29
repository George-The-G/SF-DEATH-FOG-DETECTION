"""Color of the ground beside a level's own road: how steep it is, how much brush stands on it, and what that looks like in real photos.

The aerial photo has one pixel for several metres and hardly sees a wall of rock, so a cliff beside the road got a made-up color. The laser
survey says for every half metre how steep the ground is and how much of it low plants cover. TONES says what such ground looks like, measured
in street photos matched to the survey (docs/journal/city/2026-12-28-true-ground.md). The aerial photo and the brightness of the laser's echo
add what differs from place to place. Runs on a finished level folder, after near.py:

    python tools/tracks/near_color.py site/v3/game/tracks/<id> [--out FOLDER]

Writes near_color.webp, squares of TILE_M side by side, and names them in meta.json ("near_color"); read by site/v3/game/render/city.js.
"""
from __future__ import annotations

import argparse
import json
import shutil
import sys
from pathlib import Path
from typing import Callable

import numpy as np
from PIL import Image
from scipy import ndimage as nd
from scipy.spatial import cKDTree

ROOT = Path(__file__).resolve().parents[2]
sys.path[:0] = [str(ROOT)]
from tools.tracks.near import fill_gaps  # noqa: E402
from tools.tracks.pavement import resample, road_points  # noqa: E402

PIXEL_M = 0.5         # one pixel
TILE_M = 40.0         # one square
GUTTER = 8            # pixels round each square that repeat its neighbours, so that no edge shows
NEAR_M = 30.0         # ground this far to each side of a run
FADE_M = 10.0         # over the last of it the color turns into the aerial photo's
REACH_M = 34.0        # points kept to each side
SPACING_M = 0.3
LOW_M = 4.0           # plants up to here cover the ground; higher ones are trees, which the level draws itself
BRUSH_M = 0.3         # and from here they are brush
# Linear color by steepness (upward part of the ground's normal) and by share of brush, for asphalt of 0.23. From 400,000 points seen in 142
# photos of lower Tuna Canyon, the asphalt in each photo being its grey card (taken a little warm, 1.08 : 1 : 0.9, as old asphalt is). Little
# brush: the median of the sunlit points whose color is that of bare earth, the same tan on every slope. Much brush: the brightness is
# measured, but its blue, which comes from the sky in the shade, is reduced by eye.
STEEP = (0.45, 0.70, 0.87, 0.97)
BRUSH = (0.05, 0.20, 0.45, 0.80)
TONES = np.array([
    [[0.229, 0.163, 0.102], [0.205, 0.150, 0.098], [0.150, 0.118, 0.078], [0.088, 0.082, 0.056]],
    [[0.225, 0.163, 0.100], [0.210, 0.157, 0.100], [0.150, 0.122, 0.082], [0.090, 0.088, 0.060]],
    [[0.240, 0.180, 0.110], [0.210, 0.165, 0.108], [0.155, 0.138, 0.092], [0.112, 0.112, 0.078]],
    [[0.262, 0.195, 0.130], [0.210, 0.165, 0.112], [0.145, 0.130, 0.090], [0.100, 0.104, 0.072]],
])


def to_linear(a: np.ndarray) -> np.ndarray:
    """sRGB 0 to 255 -> linear 0 to 1."""
    a = np.asarray(a, np.float32) / 255
    return np.where(a <= 0.04045, a / 12.92, ((a + 0.055) / 1.055) ** 2.4)


def to_srgb(a: np.ndarray) -> np.ndarray:
    """Linear 0 to 1 -> sRGB 0 to 255."""
    a = np.clip(a, 0, 1)
    return np.rint(255 * np.where(a <= 0.0031308, a * 12.92, 1.055 * np.maximum(a, 1e-9) ** (1 / 2.4) - 0.055)).astype(np.uint8)


def tone(up: np.ndarray, brush: np.ndarray) -> np.ndarray:
    """Measured color of ground this steep under this much brush."""
    i, j = np.interp(up, STEEP, np.arange(4)), np.interp(brush, BRUSH, np.arange(4))
    return np.stack([nd.map_coordinates(TONES[..., c], [i, j], order=1, mode="nearest") for c in range(3)], -1)


def shape_and_cover(pts: np.ndarray, box: tuple[float, float, int, int]) -> tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray]:
    """Rows of x, z, height, brightness, class -> per pixel: upward part of the normal, share of brush, echo brightness against its surroundings (1 = same), 1 where there are points."""
    x0, z0, nx, nz = box
    i, j = ((pts[:, 0] - x0) / PIXEL_M).astype(int), ((pts[:, 1] - z0) / PIXEL_M).astype(int)
    ok = (i >= 0) & (j >= 0) & (i < nx) & (j < nz)
    pts, c = pts[ok], j[ok] * nx + i[ok]
    ground = pts[:, 4] == 2

    def grid(m: np.ndarray, v: np.ndarray | None = None) -> np.ndarray:
        return np.bincount(c[m], None if v is None else v[m], minlength=nx * nz).reshape(nz, nx).astype(np.float32)

    n = grid(ground)
    H = nd.gaussian_filter(fill_gaps(grid(ground, pts[:, 2]), n), 1.0)
    above = pts[:, 2] - nd.map_coordinates(H, [(pts[:, 1] - z0) / PIXEL_M - 0.5, (pts[:, 0] - x0) / PIXEL_M - 0.5], order=1, mode="nearest")
    dz, dx = np.gradient(H, PIXEL_M)
    low = above < LOW_M
    all_, brush = (nd.gaussian_filter(grid(m), 1.0) for m in (low, low & ~ground & (above > BRUSH_M)))
    share = np.where(all_ > 0.03, brush / np.maximum(all_, 1e-3), 0.5)
    echo, many = nd.gaussian_filter(grid(ground, pts[:, 3]), 0.8), nd.gaussian_filter(n, 0.8)
    echo_wide, many_wide = nd.gaussian_filter(echo, 12.0), nd.gaussian_filter(many, 12.0)
    rel = np.where(many > 0.03, echo / np.maximum(many, 1e-3) / np.maximum(echo_wide / np.maximum(many_wide, 1e-3), 1.0), 1.0)
    return 1 / np.sqrt(1 + dx * dx + dz * dz), share, np.clip(rel, 0.5, 1.6), np.clip(nd.gaussian_filter((n > 0).astype(np.float32), 4.0) * 20, 0, 1)


def paint(up: np.ndarray, brush: np.ndarray, echo: np.ndarray, aerial: np.ndarray) -> np.ndarray:
    """Linear color per pixel. The aerial photo counts by how it differs from the usual for such ground, so its own shadows and haze stay out."""
    col = tone(up, brush)
    light = aerial.mean(-1)
    usual = np.zeros_like(light)
    kind = np.digitize(up, (0.6, 0.8, 0.93)) * 4 + np.digitize(brush, (0.1, 0.3, 0.6))
    for k in np.unique(kind):
        usual[kind == k] = np.median(light[kind == k])
    place = np.clip(light / np.maximum(usual, 1e-3), 0.6, 1.6) ** 0.6
    return col * (place * np.clip(echo, 0.6, 1.5) ** 0.7)[..., None]


def add_near_color(level: Path, lidar_dir: Path, *, out: Path | None = None, pts: np.ndarray | None = None, log: Callable[[str], None] = print) -> dict:
    """Give a finished level folder the color of the ground beside its runs, in place or in out (a copy that near.py made)."""
    meta = json.loads((level / "meta.json").read_text(encoding="utf-8"))
    ga = meta["ground_albedo"]
    runs = [np.asarray(r["poly"], float)[:, [0, 2]] for r in json.loads((level / "routes.json").read_text(encoding="utf-8"))["routes"]]
    if pts is None:
        pts = road_points(runs, int(str(meta["crs"]).split(":")[-1]), float(meta["x0"]), float(meta["y0"]), lidar_dir, reach=REACH_M, spacing=SPACING_M, cache="near_all.npz", every=True, log=log)
    if pts is None or not len(pts):
        raise RuntimeError("No survey points near this road")
    line = np.concatenate([resample(r, 2.0)[1] for r in runs])
    tree = cKDTree(line)
    lo, hi = np.floor((line.min(0) - NEAR_M) / TILE_M).astype(int), np.ceil((line.max(0) + NEAR_M) / TILE_M).astype(int)
    px = int(TILE_M / PIXEL_M)
    I, J = np.meshgrid(np.arange(lo[0], hi[0]), np.arange(lo[1], hi[1]))
    mid = (np.column_stack([I.ravel(), J.ravel()]) + 0.5) * TILE_M
    tiles = np.column_stack([I.ravel(), J.ravel()])[tree.query(mid)[0] < NEAR_M + TILE_M * 0.71]
    x0, z0 = lo * TILE_M - GUTTER * PIXEL_M
    nx, nz = (hi - lo) * px + 2 * GUTTER
    up, brush, echo, known = shape_and_cover(pts, (x0, z0, nx, nz))
    x, z = x0 + (np.arange(nx) + 0.5) * PIXEL_M, z0 + (np.arange(nz) + 0.5) * PIXEL_M
    photo = to_linear(np.asarray(Image.open(level / ga["file"]).convert("RGB")))
    at = np.meshgrid((z - ga["z0"]) / ga["depth_m"] * photo.shape[0] - 0.5, (x - ga["x0"]) / ga["width_m"] * photo.shape[1] - 0.5, indexing="ij")
    aerial = np.stack([nd.map_coordinates(photo[..., c], at, order=1, mode="nearest") for c in range(3)], -1)
    # only pixels near the road count, for the usual brightness too
    R = np.full((nz, nx), np.inf, np.float32)
    for a, b in tiles - lo:
        s = np.s_[b * px:(b + 1) * px + 2 * GUTTER, a * px:(a + 1) * px + 2 * GUTTER]
        X, Z = np.meshgrid(x[s[1]], z[s[0]])
        R[s] = tree.query(np.column_stack([X.ravel(), Z.ravel()]))[0].reshape(X.shape)
    use = (R < NEAR_M) & (known > 0)
    col = np.zeros((nz, nx, 3), np.float32)
    col[use] = paint(up[use], brush[use], echo[use], aerial[use])
    w = np.clip((NEAR_M - R) / FADE_M, 0, 1) * known
    side = px + 2 * GUTTER
    cols = int(np.ceil(np.sqrt(len(tiles))))
    sheet = np.zeros((int(np.ceil(len(tiles) / cols)) * side, cols * side, 4), np.uint8)
    for k, (a, b) in enumerate(tiles - lo):
        s = np.s_[b * px:b * px + side, a * px:a * px + side]
        q = np.s_[k // cols * side:(k // cols + 1) * side, k % cols * side:(k % cols + 1) * side]
        sheet[q][..., :3], sheet[q][..., 3] = to_srgb(col[s]), np.rint(w[s] * 255)
    to = out or level
    if out is not None and not out.exists():
        shutil.copytree(level, out)
    Image.fromarray(sheet).save(to / "near_color.webp", quality=88, method=6, exact=True)
    size = (to / "near_color.webp").stat().st_size
    m = json.loads((to / "meta.json").read_text(encoding="utf-8"))
    m["near_color"] = {"file": "near_color.webp", "tile_m": TILE_M, "px": px, "gutter": GUTTER, "cols": cols, "rows": sheet.shape[0] // side, "bytes": size, "tiles": " ".join(f"{a},{b}" for a, b in tiles)}
    (to / "meta.json").write_text(json.dumps(m, indent=1), encoding="utf-8")
    log(f"near color: {len(tiles)} squares, {sheet.shape[1]} x {sheet.shape[0]} pixels, {size / 1024:.0f} KB")
    return m["near_color"]


def main(argv: list[str] | None = None) -> int:
    """Command line."""
    from microclimate.paths import data_dir

    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("level", type=Path, help="folder of a built level")
    ap.add_argument("--out", type=Path, help="write there instead of changing the level")
    a = ap.parse_args(argv)
    tid = json.loads((a.level / "meta.json").read_text(encoding="utf-8"))["id"]
    add_near_color(a.level, Path(data_dir()) / "raw" / "tracks" / f"{tid}_lidar", out=a.out)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
