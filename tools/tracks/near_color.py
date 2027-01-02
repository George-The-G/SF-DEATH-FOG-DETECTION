"""Color of the ground beside a level's own road, from the aerial photo at half a metre a pixel and, on banks, from how steep and overgrown they are.

A photo from above shows open ground well, a wall of rock hardly, and what is under a tree or in its shadow not at all. The laser survey says for every
half metre how steep the ground is, how much of it low plants cover and where trees stand over it. So gentle open ground has the photo's own color; steep
ground has TONES, what such ground looks like in street photos of lower Tuna Canyon matched to the survey (docs/journal/city/2026-12-28-true-ground.md),
turned toward this road's own colors by how its open ground differs from Tuna Canyon's in the aerial photo; ground nobody sees is filled in from round it,
and has the color of fallen leaves where the trees over it are closed.
Runs on a finished level folder, after near.py:

    python tools/tracks/near_color.py site/v3/game/tracks/<id> [--out FOLDER]

Writes near_color.webp, squares of TILE_M side by side, and names them in meta.json ("near_color"); read by site/v3/game/render/city.js. The photo is
USGS NAIP Plus, in the public domain.
"""
from __future__ import annotations

import argparse
import concurrent.futures as cf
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
from tools.tracks.biome import _fetch_aerial_tile  # noqa: E402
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


AERIAL_GAIN = 1.0     # the balanced photo is as bright as TONES as it is: bare gentle ground of Tuna Canyon 0.23 0.18 0.12 from above, 0.24 to 0.26 0.18 to 0.20 0.11 to 0.13 from the street
LITTER = np.array([0.15, 0.092, 0.062])  # fallen leaves under closed trees: hue from street photos of Jamison Creek (wet, no measure of brightness), as light as dry leaf litter (estimate)
USUAL = np.array([[0.217, 0.183, 0.126], [0.082, 0.085, 0.059]])  # usual() of Tuna Canyon, where TONES come from
ROAD_M, VERGE_M = 3.7, 6.5  # the asphalt, and how far out grey pixels are still taken for it
SHADE = 0.45          # darker than this share of what is round it: a shadow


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


def shape_and_cover(pts: np.ndarray, box: tuple[float, float, int, int]) -> tuple[np.ndarray, ...]:
    """Rows of x, z, height, brightness, class -> per pixel: upward part of the normal, share of brush, echo brightness against its surroundings (1 = same), 1 where there are points, whether a tree stands over it."""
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
    return 1 / np.sqrt(1 + dx * dx + dz * dz), share, np.clip(rel, 0.5, 1.6), np.clip(nd.gaussian_filter((n > 0).astype(np.float32), 4.0) * 20, 0, 1), nd.gaussian_filter(grid(~low), 1.0) > 0.08


def fetch_aerial(level_box: tuple[float, float, int, int], need: np.ndarray, meta: dict, cache: Path, log: Callable[[str], None]) -> np.ndarray:
    """The aerial photo on the pixels of a box, linear; blocks without a needed pixel stay black. need: per pixel. cache: folder for the pieces."""
    x0, z0, nx, nz = level_box
    epsg, B = int(str(meta["crs"]).split(":")[-1]), 512
    jobs = [(i, j, min(B, nx - i), min(B, nz - j)) for j in range(0, nz, B) for i in range(0, nx, B) if need[j:j + B, i:i + B].any()]
    cache.mkdir(parents=True, exist_ok=True)

    def piece(q: tuple[int, int, int, int]) -> Path:
        i, j, w, h = q
        return cache / f"{float(meta['x0']) + x0 + i * PIXEL_M:.1f}_{float(meta['y0']) - z0 - j * PIXEL_M:.1f}_{w}x{h}_{PIXEL_M}.png"

    def fetch(q: tuple[int, int, int, int]) -> None:
        to, (_, _, w, h) = piece(q), q
        e, n = (float(v) for v in to.name.split("_")[:2])
        part = to.with_suffix(".part")
        _fetch_aerial_tile(e, n - h * PIXEL_M, e + w * PIXEL_M, n, epsg, w, h).save(part, format="PNG")
        part.replace(to)

    new = [q for q in jobs if not piece(q).exists()]
    if new:
        log(f"aerial photo: {len(new)} of {len(jobs)} pieces to download, at {PIXEL_M} m a pixel")
    for n in (4, 2, 2):  # each piece is kept as it comes: the server is slow where nobody has looked for a while, and gives up when asked for many at once. So what it did not send is asked for again, fewer at a time
        with cf.ThreadPoolExecutor(n) as pool:
            tries = [(q, pool.submit(fetch, q)) for q in new]
        missed = [(q, t.exception()) for q, t in tries if t.exception()]
        if not missed:
            break
        new = [q for q, _ in missed]
        log(f"aerial photo: {len(new)} pieces did not come")
    else:
        raise missed[0][1]
    rgb = np.zeros((nz, nx, 3), np.uint8)
    for q in jobs:
        i, j, w, h = q
        rgb[j:j + h, i:i + w] = np.asarray(Image.open(piece(q)).convert("RGB"))
    return to_linear(rgb)


def balance(photo: np.ndarray, use: np.ndarray, road: np.ndarray) -> np.ndarray:
    """The photo without its haze (the darkest pixels are not black) and color cast (asphalt is grey, a little warm), as bright as TONES."""
    clear = np.maximum(photo - np.percentile(photo[use], 0.5, axis=0) * 0.8, 1e-4)
    sunny = clear[road]
    sunny = sunny[sunny.mean(-1) >= np.percentile(sunny.mean(-1), 85)]  # asphalt under trees is lit by the blue sky and would turn everything red
    grey = np.median(sunny, axis=0)
    cast = grey / grey.mean() / (np.array([1.08, 1.0, 0.9]) / (2.98 / 3))
    return (clear / np.clip(cast, 0.7, 1.4) * AERIAL_GAIN).astype(np.float32)


def wide(a: np.ndarray, sigma: float) -> np.ndarray:
    """Gaussian blur; a large one on a coarser grid, which takes seconds in place of minutes."""
    k = max(1, int(sigma / 3))
    if k == 1:
        return nd.gaussian_filter(a, sigma)
    h, w = -(-a.shape[0] // k), -(-a.shape[1] // k)
    small = np.pad(a, ((0, h * k - a.shape[0]), (0, w * k - a.shape[1]))).reshape(h, k, w, k).mean((1, 3))
    at = [np.clip((np.arange(n) + 0.5) / k - 0.5, 0, None) for n in a.shape]
    small = nd.gaussian_filter(small, sigma / k)
    rows = np.minimum(at[0].astype(int), h - 1), np.minimum(at[0].astype(int) + 1, h - 1)
    cols = np.minimum(at[1].astype(int), w - 1), np.minimum(at[1].astype(int) + 1, w - 1)
    f, g = (at[0] % 1).astype(np.float32)[:, None], (at[1] % 1).astype(np.float32)
    rowwise = small[rows[0]] * (1 - f) + small[rows[1]] * f
    return (rowwise[:, cols[0]] * (1 - g) + rowwise[:, cols[1]] * g).astype(np.float32)


def fill(col: np.ndarray, seen: np.ndarray) -> np.ndarray:
    """Color of the pixels that are not seen, from the seen ones round them: near ones first, then ever wider."""
    out, have = np.where(seen[..., None], col, 0).astype(np.float32), seen.astype(np.float32)
    total, weight = np.zeros_like(out), np.zeros(seen.shape, np.float32)
    for sigma, share in ((2, 1.0), (6, 0.1), (20, 0.01), (80, 0.001), (300, 0.0001)):
        weight += share * wide(have, sigma)
        for c in range(3):
            total[..., c] += share * wide(out[..., c], sigma)
    return np.where(seen[..., None], col, total / np.maximum(weight, 1e-9)[..., None])


def usual(col: np.ndarray, up: np.ndarray, brush: np.ndarray, seen: np.ndarray) -> np.ndarray:
    """What a road's open ground looks like from above: median color of the bare and of the overgrown."""
    out = []
    for m in (brush < 0.2, brush > 0.5):
        m = m & seen & (up > 0.7)
        out.append(np.median(col[m], axis=0) if m.sum() > 500 else np.full(3, np.nan))
    return np.array(out)


def leaf_tint(own: np.ndarray) -> list[float]:
    """Hue of this road's bushes against Tuna Canyon's, whose street photos gave the game its leaves (TINTS in site/v3/game/render/brush.js). Half of what the photo from above says: it also sees the soil
    and dry grass between them, and street photos of HWY 35 are less green than it. Brightness stays."""
    t = np.where(np.isfinite(own[1]), own[1] / USUAL[1], 1.0)
    return [round(float(v), 3) for v in np.clip(t / t.mean(), 0.5, 1.8) ** 0.5]


def paint(up: np.ndarray, brush: np.ndarray, echo: np.ndarray, aerial: np.ndarray, seen: np.ndarray, own: np.ndarray, roof: np.ndarray) -> np.ndarray:
    """Linear color per pixel. aerial: balanced and filled; own: usual() of this road; roof: how closed the trees over it are, 0 to 1."""
    turn = np.clip(np.where(np.isfinite(own), own / USUAL, 1.0), 0.5, 1.8)
    b = np.clip((brush - 0.2) / 0.3, 0, 1)[..., None]
    bank = tone(up, brush) * (turn[0] * (1 - b) + turn[1] * b)
    w = (np.clip((up - 0.6) / 0.25, 0, 1) * np.where(seen, 1.0, 0.7))[..., None]
    leaves = (0.8 * np.clip((roof - 0.5) / 0.35, 0, 1) * np.clip((up - 0.45) / 0.25, 0, 1) * ~seen)[..., None]  # the photo shows the treetops there; leaves don't stay on a steep bank
    return ((bank * (1 - w) + aerial * w) * (1 - leaves) + LITTER * leaves) * (np.clip(echo, 0.6, 1.5) ** (0.7 - 0.4 * w[..., 0]))[..., None]


def add_near_color(level: Path, lidar_dir: Path, *, out: Path | None = None, pts: np.ndarray | None = None, log: Callable[[str], None] = print) -> dict:
    """Give a finished level folder the color of the ground beside its runs, in place or in out (a copy that near.py made)."""
    meta = json.loads((level / "meta.json").read_text(encoding="utf-8"))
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
    up, brush, echo, known, tree_over = shape_and_cover(pts, (x0, z0, nx, nz))
    x, z = x0 + (np.arange(nx) + 0.5) * PIXEL_M, z0 + (np.arange(nz) + 0.5) * PIXEL_M
    # only pixels near the road count, for the usual colors too
    R = np.full((nz, nx), np.inf, np.float32)
    for a, b in tiles - lo:
        s = np.s_[b * px:(b + 1) * px + 2 * GUTTER, a * px:(a + 1) * px + 2 * GUTTER]
        X, Z = np.meshgrid(x[s[1]], z[s[0]])
        R[s] = tree.query(np.column_stack([X.ravel(), Z.ravel()]))[0].reshape(X.shape)
    use = (R < NEAR_M) & (known > 0)
    col = np.zeros((nz, nx, 3), np.float32)
    photo = fetch_aerial((x0, z0, nx, nz), np.isfinite(R), meta, lidar_dir / "near_aerial", log)
    road = R < 1.8
    aerial = balance(photo, use, road & ~tree_over)
    light = aerial.mean(-1)
    chroma = aerial / np.maximum(light, 1e-4)[..., None]
    grey = np.abs(chroma - np.median(chroma[road & ~tree_over], axis=0)).max(-1) < 0.12
    seen = use & ~tree_over & (R > ROAD_M) & ~((R < VERGE_M) & grey)
    seen &= light > SHADE * wide(np.where(seen, light, 0), 20) / np.maximum(wide(seen.astype(np.float32), 20), 1e-3)
    own = usual(aerial, up, brush, seen)
    log(f"open ground from above: bare {own[0].round(3).tolist()}, overgrown {own[1].round(3).tolist()}; {seen[use].mean():.0%} of the ground is seen")
    aerial = fill(aerial, seen)
    roof = nd.gaussian_filter(tree_over.astype(np.float32), 8.0)
    col[use] = paint(up[use], brush[use], echo[use], aerial[use], seen[use], own, roof[use])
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
    m["near_color"] = {"file": "near_color.webp", "tile_m": TILE_M, "px": px, "gutter": GUTTER, "cols": cols, "rows": sheet.shape[0] // side, "bytes": size, "brush": leaf_tint(own), "tiles": " ".join(f"{a},{b}" for a, b in tiles)}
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
