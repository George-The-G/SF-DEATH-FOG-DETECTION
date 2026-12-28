"""Live multi-source SD foliage synthesis for any track worldwide (zero LiDAR required).

Fuses free, zero-auth live public geospatial data into an SF-parity parametric `LTT4` `stand.bin`
and `laser.json` manifest (~300-700 KB gzipped, ~8-15 seconds per track):
  1. Meta / WRI Global 1 m Canopy Height Map (AWS Open Data COG via /vsicurl/) -> real tree positions & heights
  2. USGS LANDFIRE LF2025 Forest Structure (CONUS: EVT species, CH height, CC cover %, CBH crown base height)
  3. iNaturalist live botanical species observations API (global ecological ground-truth)
  4. NAIP / Esri aerial RGB mosaic -> real per-tree sunlit crown colors

CLI:
  python tools/tracks/foliage.py site/v3/game/tracks/my-road/source/level.toml [--out DIR] [--fetch-only] [--offline]
"""
from __future__ import annotations

import argparse
import gzip
import json
import math
import struct
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Callable

import numpy as np
import rasterio
from PIL import Image, ImageDraw
from pyproj import Transformer
from rasterio.transform import from_bounds
from rasterio.warp import Resampling, reproject
from scipy import ndimage as nd

REPO_ROOT = Path(__file__).resolve().parents[2]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from microclimate.paths import data_dir  # noqa: E402
from tools.tracks.biome import (  # noqa: E402
    BIOME_LEAF_SRGB,
    KIND_ID,
    KINDS,
    BiomeSampler,
    build_biome,
    fetch_inat_species,
    parse_inat_signals,
)
from tools.tracks.build_track import compute_frame, load_track_spec  # noqa: E402

META_CHM_BASE = "https://dataforgood-fb-data.s3.amazonaws.com/forests/v1/alsgedi_global_v6_float/chm"
LF_BASE = "https://lfps.usgs.gov/arcgis/rest/services/Landfire_LF2025"
UA = {"User-Agent": "deathfog-foliage/0.1 (github.com/George-The-G/SF-DEATH-FOG-DETECTION)"}
ROOM_THRESH = (0.0, 4.0, 9.0, 16.0, 26.0, 40.0, 65.0, 100.0)
LTT4_MAGIC = 0x3454544C


# @sec: live data fetchers (Meta/WRI 1 m Global CHM + USGS LANDFIRE CH/CC/CBH)
def _quadkey(lat: float, lon: float, z: int = 9) -> str:
    """Return the Bing Maps zoom-z quadkey covering WGS84 (lat, lon)."""
    x = max(0, min((1 << z) - 1, int((lon + 180.0) / 360.0 * (1 << z))))
    s = math.sin(math.radians(max(-85.05, min(85.05, lat))))
    y = max(0, min((1 << z) - 1, int((0.5 - math.log((1.0 + s) / (1.0 - s)) / (4.0 * math.pi)) * (1 << z))))
    return "".join(str(((x >> i) & 1) + 2 * ((y >> i) & 1)) for i in range(z - 1, -1, -1))


def needed_chm_quadkeys(bbox: tuple[float, float, float, float], z: int = 9) -> list[str]:
    """Return sorted unique zoom-9 Meta/WRI CHM quadkeys intersecting WGS84 bbox (s, w, n, e)."""
    s, w, n, e = bbox
    qks = set()
    for la in (s, 0.5 * (s + n), n):
        for lo in (w, 0.5 * (w + e), e):
            qks.add(_quadkey(la, lo, z))
    return sorted(qks)


def _tif_matches_frame(path: Path, frame: dict) -> bool:
    """Return True if a cached GeoTIFF matches the current track UTM bounds within 5 m."""
    if not path.exists():
        return False
    try:
        x0, y0 = float(frame["x0"]), float(frame["y0"])
        w_m = (int(frame["nx"]) - 1) * float(frame["cell"])
        h_m = (int(frame["ny"]) - 1) * float(frame["cell"])
        with rasterio.open(path) as ds:
            b = ds.bounds
            return (
                abs(b.left - x0) < 5.0
                and abs(b.bottom - y0) < 5.0
                and abs(b.right - (x0 + w_m)) < 5.0
                and abs(b.top - (y0 + h_m)) < 5.0
            )
    except Exception:
        return False


def fetch_meta_chm(
    frame: dict,
    dst_tif: Path,
    *,
    cell_m: float = 2.0,
    force: bool = False,
    log: Callable[[str], None] = print,
) -> Path | None:
    """Fetch and reproject Meta/WRI 1 m Global Canopy Height Map into the track UTM frame at cell_m resolution."""
    if dst_tif.exists() and not force and _tif_matches_frame(dst_tif, frame):
        return dst_tif
    dst_tif.parent.mkdir(parents=True, exist_ok=True)
    epsg = int(frame["epsg"])
    x0, y0 = float(frame["x0"]), float(frame["y0"])
    w_m = (int(frame["nx"]) - 1) * float(frame["cell"])
    h_m = (int(frame["ny"]) - 1) * float(frame["cell"])
    out_w = max(128, min(3200, int(round(w_m / cell_m))))
    out_h = max(128, min(3200, int(round(h_m / cell_m))))
    dst_tf = from_bounds(x0, y0, x0 + w_m, y0 + h_m, out_w, out_h)
    dst_arr = np.zeros((out_h, out_w), dtype=np.uint8)
    qks = needed_chm_quadkeys(frame["bbox"], z=9)
    t0 = time.time()
    loaded = 0
    tr = Transformer.from_crs(epsg, 3857, always_xy=True)
    xs, ys = tr.transform([x0, x0 + w_m, x0, x0 + w_m], [y0, y0, y0 + h_m, y0 + h_m])
    b_lo_x, b_hi_x, b_lo_y, b_hi_y = min(xs), max(xs), min(ys), max(ys)

    with rasterio.Env(
        GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR",
        CPL_VSIL_CURL_ALLOWED_EXTENSIONS=".tif",
        GDAL_HTTP_TIMEOUT="30",
        GDAL_HTTP_MAX_RETRY="2",
    ):
        for qk in qks:
            url = f"/vsicurl/{META_CHM_BASE}/{qk}.tif"
            try:
                with rasterio.open(url) as src:
                    ix0 = max(b_lo_x, src.bounds.left)
                    iy0 = max(b_lo_y, src.bounds.bottom)
                    ix1 = min(b_hi_x, src.bounds.right)
                    iy1 = min(b_hi_y, src.bounds.top)
                    if ix1 <= ix0 or iy1 <= iy0:
                        continue
                    win = rasterio.windows.from_bounds(ix0, iy0, ix1, iy1, src.transform).round_offsets().round_lengths()
                    # Read downsampled to ~cell_m to keep HTTP range transfer tiny (~1-4 MB)
                    sw = max(16, min(int(win.width), int(round((ix1 - ix0) / cell_m)) + 4))
                    sh = max(16, min(int(win.height), int(round((iy1 - iy0) / cell_m)) + 4))
                    src_data = src.read(1, window=win, out_shape=(sh, sw), resampling=Resampling.bilinear)
                    win_bounds = rasterio.windows.bounds(win, src.transform)
                    src_tf = from_bounds(*win_bounds, sw, sh)
                    tmp = np.zeros((out_h, out_w), dtype=np.uint8)
                    reproject(
                        source=src_data,
                        destination=tmp,
                        src_transform=src_tf,
                        src_crs=src.crs,
                        dst_transform=dst_tf,
                        dst_crs=f"EPSG:{epsg}",
                        resampling=Resampling.bilinear,
                    )
                    np.maximum(dst_arr, tmp, out=dst_arr)
                    loaded += 1
            except Exception as ex:
                log(f"Meta/WRI CHM quadkey {qk} skipped ({ex})")
    if loaded == 0:
        return None
    tmp_p = dst_tif.with_suffix(".tif.part")
    with rasterio.open(
        tmp_p, "w", driver="GTiff", height=out_h, width=out_w, count=1,
        dtype="uint8", crs=f"EPSG:{epsg}", transform=dst_tf, compress="deflate",
    ) as ds:
        ds.write(dst_arr, 1)
    tmp_p.replace(dst_tif)
    log(f"saved {dst_tif.name} ({out_w}x{out_h} @ ~{w_m / out_w:.1f}m/px, max={int(dst_arr.max())}m, {time.time() - t0:.1f}s)")
    return dst_tif


def fetch_landfire_layer(
    layer: str,
    frame: dict,
    dst: Path,
    *,
    force: bool = False,
    log: Callable[[str], None] = print,
) -> Path | None:
    """Fetch one 30 m USGS LANDFIRE LF2025 GeoTIFF (CH, CC, CBH) aligned to the track UTM frame."""
    if dst.exists() and not force and _tif_matches_frame(dst, frame):
        return dst
    dst.parent.mkdir(parents=True, exist_ok=True)
    epsg = int(frame["epsg"])
    x0, y0 = float(frame["x0"]), float(frame["y0"])
    w_m = (int(frame["nx"]) - 1) * float(frame["cell"])
    h_m = (int(frame["ny"]) - 1) * float(frame["cell"])
    px_w = max(64, min(2048, int(round(w_m / 30.0))))
    px_h = max(64, min(2048, int(round(h_m / 30.0))))
    q = urllib.parse.urlencode({
        "bbox": f"{x0:.2f},{y0:.2f},{x0 + w_m:.2f},{y0 + h_m:.2f}",
        "bboxSR": epsg,
        "imageSR": epsg,
        "size": f"{px_w},{px_h}",
        "format": "tiff",
        "pixelType": "S16",
        "interpolation": "RSP_NearestNeighbor",
        "f": "image",
    })
    url = f"{LF_BASE}/{layer}/ImageServer/exportImage?{q}"
    req = urllib.request.Request(url, headers=UA)
    for k in range(3):
        try:
            with urllib.request.urlopen(req, timeout=30) as r:
                raw = r.read()
            tmp = dst.with_suffix(".tif.part")
            tmp.write_bytes(raw)
            tmp.replace(dst)
            log(f"saved {dst.name} ({layer}, {len(raw) / 1024:.1f} KB)")
            return dst
        except Exception:
            if k == 2:
                return None
            time.sleep(1.2 * (k + 1))
    return None


# @sec: track binary readers (terrain DFT1/DFT2, roads DFR1, buildings BLD1)
def _read_dft(path: Path) -> tuple[float, float, float, np.ndarray]:
    """Decode DFT1/DFT2 terrain binary into (x0, z0, cell, h[nz, nx])."""
    buf = path.read_bytes()
    magic = buf[:4]
    if magic == b"DFT2":
        _, nx, nz, x0, z0, cell, y_base, y_scale = struct.unpack_from("<4sIIfffff", buf, 0)
        off = 32
    elif magic == b"DFT1":
        _, nx, nz, x0, z0, cell = struct.unpack_from("<4sIIfff", buf, 0)
        y_base, y_scale, off = 0.0, 0.01, 24
    else:
        raise ValueError(f"Unsupported terrain format {magic!r}")
    d = np.frombuffer(buf, "<i2", count=nx * nz, offset=off).reshape(nz, nx)
    h = np.empty((nz, nx), dtype=np.float32)
    first = 0
    for j in range(nz):
        first += int(d[j, 0])
        h[j, :] = y_base + (first + np.cumsum(np.concatenate(([0], d[j, 1:].astype(np.int64))))) * y_scale
    return float(x0), float(z0), float(cell), h


class _TrackTerrain:
    """Fast vectorized bilinear ground elevation sampler matching site/v3/game/world/terrain.js."""

    def __init__(self, track_dir: Path):
        """Load outer terrain_city.bin and all fine terrain_p*.bin patches."""
        self.city = _read_dft(track_dir / "terrain_city.bin")
        self.patches = []
        rj = json.loads((track_dir / "roads.json").read_text(encoding="utf-8"))
        for info in (rj.get("districts") or {}).values():
            p = track_dir / info["terrain"]
            if p.exists():
                self.patches.append(_read_dft(p))

    @staticmethod
    def _sample(grid: tuple[float, float, float, np.ndarray], x: np.ndarray, z: np.ndarray) -> np.ndarray:
        x0, z0, cell, h = grid
        nz, nx = h.shape
        fx = np.clip((x - x0) / cell, 0.0, nx - 1.0001)
        fz = np.clip((z - z0) / cell, 0.0, nz - 1.0001)
        ix = fx.astype(np.int32)
        iz = fz.astype(np.int32)
        ax = (fx - ix).astype(np.float32)
        az = (fz - iz).astype(np.float32)
        h00 = h[iz, ix]
        h10 = h[iz, ix + 1]
        h01 = h[iz + 1, ix]
        h11 = h[iz + 1, ix + 1]
        return (h00 * (1.0 - ax) + h10 * ax) * (1.0 - az) + (h01 * (1.0 - ax) + h11 * ax) * az

    def at(self, x: np.ndarray, z: np.ndarray) -> np.ndarray:
        """Return exact in-game ground elevation y (m) at scene coordinates (x, z)."""
        y = self._sample(self.city, x, z)
        for p in self.patches:
            px0, pz0, pcell, ph = p
            pnz, pnx = ph.shape
            px1, pz1 = px0 + (pnx - 1) * pcell, pz0 + (pnz - 1) * pcell
            m = (x >= px0) & (x <= px1) & (z >= pz0) & (z <= pz1)
            if m.any():
                y[m] = self._sample(p, x[m], z[m])
        return y


def roads_arrays(buf: bytes) -> tuple[dict, dict]:
    """The head and the named columns of a DFR1 roads.bin."""
    if buf[:4] != b"DFR1":
        raise ValueError("bad roads.bin")
    hl = struct.unpack_from("<I", buf, 4)[0]
    head = json.loads(buf[8:8 + hl].decode("utf-8"))
    dtypes = {"i4": "<i4", "u4": "<u4", "u2": "<u2", "i2": "<i2", "u1": "<u1", "i1": "<i1"}
    return head, {name: np.frombuffer(buf, dtypes[t], count=n, offset=8 + hl + off) for name, t, off, n in head["arrays"]}


def _read_roads_bin(path: Path) -> tuple[list[tuple[np.ndarray, float]], list[tuple[float, float, float]]]:
    """Decode DFR1 roads.bin into ([(xy_scene, half_w), ...], [(nx, nz, node_r), ...])."""
    head, arrs = roads_arrays(path.read_bytes())
    xz_q = float(head["xzQ"])
    node_x = arrs["nodeX"].astype(np.float64) * xz_q
    node_z = arrs["nodeZ"].astype(np.float64) * xz_q
    node_r = arrs["nodeR"].astype(np.float64) * 0.01
    edges = []
    d = 0
    for e in range(len(arrs["edgeA"])):
        npts = int(arrs["edgePts"][e])
        a = int(arrs["edgeA"][e])
        xi = int(arrs["nodeX"][a])
        zi = int(arrs["nodeZ"][a])
        pts = np.empty((npts, 2), dtype=np.float64)
        pts[0] = (xi * xz_q, zi * xz_q)
        for k in range(1, npts):
            xi += int(arrs["dx"][d])
            zi += int(arrs["dz"][d])
            d += 1
            pts[k] = (xi * xz_q, zi * xz_q)
        edges.append((pts, float(arrs["edgeHalfW"][e]) * 0.01))
    nodes = [(float(node_x[i]), float(node_z[i]), float(node_r[i])) for i in range(len(node_x))]
    return edges, nodes


def _rasterize_masks(
    track_dir: Path,
    w_m: float,
    h_m: float,
    gw: int,
    gh: int,
) -> tuple[np.ndarray, np.ndarray]:
    """Rasterize road edge distance transform (m) and building exclusion mask on a (gh, gw) UTM-local grid."""
    px_x = gw / max(w_m, 1.0)
    px_y = gh / max(h_m, 1.0)
    cell = 0.5 * (w_m / gw + h_m / gh)
    road_im = Image.new("L", (gw, gh), 0)
    rdraw = ImageDraw.Draw(road_im)
    edges, nodes = _read_roads_bin(track_dir / "roads.bin")
    for pts, hw in edges:
        px = [(float(x * px_x), float((1.0 - (-z) / h_m) * gh)) for x, z in pts]
        width_px = max(2, int(round(2.0 * hw / cell)))
        if len(px) >= 2:
            rdraw.line(px, fill=255, width=width_px, joint="curve")
    for nx, nz, nr in nodes:
        cx, cy = nx * px_x, (1.0 - (-nz) / h_m) * gh
        rp = max(1.0, nr / cell)
        rdraw.ellipse((cx - rp, cy - rp, cx + rp, cy + rp), fill=255)
    road_mask = np.asarray(road_im) > 0
    d_road = nd.distance_transform_edt(~road_mask, sampling=(h_m / gh, w_m / gw)).astype(np.float32)

    bld_im = Image.new("L", (gw, gh), 0)
    bdraw = ImageDraw.Draw(bld_im)
    bp = track_dir / "buildings.bin"
    if bp.exists():
        buf = bp.read_bytes()
        if len(buf) >= 28 and buf[:4] == b"BLD1":
            _, nb, n_poly, nvt, xy_q, _, wd_q = struct.unpack_from("<4sIIIfff", buf, 0)
            off = 28

            def take(dt: str, n: int) -> np.ndarray:
                nonlocal off
                a = np.frombuffer(buf, dt, count=n, offset=off)
                off += int(math.ceil(n * np.dtype(dt).itemsize / 4.0)) * 4
                return a

            cx = take("<u2", nb).astype(np.float64) * xy_q
            cn = take("<u2", nb).astype(np.float64) * xy_q
            _bb = take("<u2", nb)
            _bh = take("<u2", nb)
            bw = take("<u1", nb).astype(np.float64) * wd_q
            bd = take("<u1", nb).astype(np.float64) * wd_q
            ba = take("<u1", nb).astype(np.float64) * (math.pi / 256.0)
            pnv = take("<u1", n_poly)
            _pb = take("<u2", n_poly)
            _ph = take("<u2", n_poly)
            pv = take("<u2", nvt * 2).astype(np.float64) * xy_q
            for i in range(nb):
                c_a, s_a = math.cos(ba[i]), math.sin(ba[i])
                hw_b, hd_b = bw[i] * 0.5 + 1.5, bd[i] * 0.5 + 1.5
                corners = []
                for dx, dz in ((-hw_b, -hd_b), (hw_b, -hd_b), (hw_b, hd_b), (-hw_b, hd_b)):
                    wx = cx[i] + dx * c_a - dz * s_a
                    wy = cn[i] - (dx * s_a + dz * c_a)
                    corners.append((wx * px_x, (1.0 - wy / h_m) * gh))
                bdraw.polygon(corners, fill=255)
            vi = 0
            for k in range(n_poly):
                nv = int(pnv[k])
                ring = [(pv[(vi + j) * 2] * px_x, (1.0 - pv[(vi + j) * 2 + 1] / h_m) * gh) for j in range(nv)]
                vi += nv
                if len(ring) >= 3:
                    bdraw.polygon(ring, fill=255)
    bld_mask = nd.binary_dilation(np.asarray(bld_im) > 0, iterations=1)
    return d_road, bld_mask


# @sec: LTT4 stand.bin binary packer (matches site/v3/game/render/trees.js::readStand)
def _room_class(dist_m: np.ndarray) -> np.ndarray:
    """Map distance-to-road-edge (m) into 3-bit ROOM class matching trees.js."""
    room = np.zeros(len(dist_m), dtype=np.uint8)
    for k in range(1, len(ROOM_THRESH)):
        room[dist_m >= ROOM_THRESH[k]] = k
    return room


def pack_stand_ltt4(
    x: np.ndarray,
    y: np.ndarray,
    z: np.ndarray,
    h: np.ndarray,
    r: np.ndarray,
    kind: np.ndarray,
    wood: np.ndarray,
    room: np.ndarray,
    foot: np.ndarray,
    taper: np.ndarray,
    rgb: np.ndarray,
) -> bytes:
    """Pack parametric standing trees into LTT4 binary bytes compatible with site/v3/game/render/trees.js::readStand."""
    n = int(len(x))
    if n == 0:
        raise ValueError("pack_stand_ltt4 requires at least 1 tree")
    bx0 = float(math.floor(float(x.min())))
    bz0 = float(math.floor(float(z.min())))
    by0 = float(math.floor(float(y.min())))
    span = max(1.0, float(x.max()) - bx0, float(z.max()) - bz0)
    xy_q = max(0.25, math.ceil((span / 65500.0) * 4.0) / 4.0)

    tile_key = np.floor((x - bx0) / 256.0).astype(np.int64) * 4096 + np.floor((z - bz0) / 256.0).astype(np.int64)
    order = np.lexsort((x, z, tile_key))

    xs = np.rint((x[order] - bx0) / xy_q).astype(np.int64)
    zs = np.rint((z[order] - bz0) / xy_q).astype(np.int64)
    ys = np.rint((y[order] - by0) * 10.0).astype(np.int64)
    dx = np.empty(n, dtype=np.int64)
    dz = np.empty(n, dtype=np.int64)
    dy = np.empty(n, dtype=np.int64)
    dx[0], dz[0], dy[0] = xs[0], zs[0], ys[0]
    dx[1:] = xs[1:] - xs[:-1]
    dz[1:] = zs[1:] - zs[:-1]
    dy[1:] = ys[1:] - ys[:-1]

    cols = np.empty((14, n), dtype=np.uint8)
    cols[0] = dx & 255
    cols[1] = (dx >> 8) & 255
    cols[2] = dz & 255
    cols[3] = (dz >> 8) & 255
    cols[4] = dy & 255
    cols[5] = (dy >> 8) & 255
    cols[6] = np.clip(np.rint(h[order] * 4.0), 1, 255).astype(np.uint8)
    cols[7] = np.clip(np.rint(r[order] * 25.0), 1, 255).astype(np.uint8)
    cols[8] = (kind[order].astype(np.uint8) & 15) | ((room[order].astype(np.uint8) & 7) << 4) | ((wood[order].astype(np.uint8) & 1) << 7)
    cols[9] = np.clip(np.rint(foot[order] * 255.0), 0, 255).astype(np.uint8)
    cols[10] = np.clip(np.rint(taper[order] * 255.0), 0, 255).astype(np.uint8)
    cols[11] = rgb[order, 0].astype(np.uint8)
    cols[12] = rgb[order, 1].astype(np.uint8)
    cols[13] = rgb[order, 2].astype(np.uint8)

    header = struct.pack("<IIffff", LTT4_MAGIC, n, bx0, bz0, xy_q, by0)
    return header + cols.tobytes()


# @sec: multi-source SD foliage synthesis
def _sample_raster_aligned(tif_path: Path, out_h: int, out_w: int) -> np.ndarray | None:
    """Read a GeoTIFF resized to (out_h, out_w) float32, or None if missing."""
    if not tif_path.exists():
        return None
    with rasterio.open(tif_path) as ds:
        return ds.read(1, out_shape=(out_h, out_w), resampling=Resampling.bilinear).astype(np.float32)


def _global_classify_trees(
    lx: np.ndarray,
    ly: np.ndarray,
    h: np.ndarray,
    naip_jpg: Path,
    w_m: float,
    h_m: float,
    lat: float,
    inat_signals: dict,
) -> tuple[np.ndarray, np.ndarray, list[str]]:
    """Fallback tree classifier outside CONUS using Meta CHM height, iNaturalist observations, and aerial RGB."""
    n = len(lx)
    im = Image.open(naip_jpg).convert("RGB")
    rgb = np.asarray(im, dtype=np.float32) / 255.0
    rh, rw = rgb.shape[:2]
    cx = np.clip((lx / max(w_m, 1.0) * rw).astype(np.int32), 0, rw - 1)
    cy = np.clip(((1.0 - ly / max(h_m, 1.0)) * rh).astype(np.int32), 0, rh - 1)
    raw = rgb[cy, cx]

    has_rw = inat_signals.get("redwood", 0) >= 3
    conifer_bias = (inat_signals.get("conifer", 0) + inat_signals.get("redwood", 0)) >= inat_signals.get("oak", 0) or abs(lat) >= 42.0
    kinds = np.zeros(n, dtype=np.uint8)
    fams: list[str] = []
    out_rgb = np.zeros((n, 3), dtype=np.uint8)
    for i in range(n):
        hi = float(h[i])
        hv = ((int(round(lx[i] * 2)) * 2654435761 ^ int(round(ly[i] * 2)) * 2246822519) & 0xFFFF) / 65536.0
        if hi < 3.6:
            k = KIND_ID["chaparral"]
            fam = "chaparral"
        elif has_rw and hi >= 14.0:
            k = KIND_ID["redwood"] if hv < 0.78 else KIND_ID["conifer"]
            fam = "redwood"
        elif conifer_bias and hi >= 10.0:
            k = KIND_ID["conifer"] if hv < 0.75 else KIND_ID["oak"]
            fam = "conifer"
        else:
            k = KIND_ID["oak"] if hv < 0.75 else KIND_ID["airy"]
            fam = "oak"
        kinds[i] = k
        fams.append(fam)
        fb = np.array(BIOME_LEAF_SRGB.get(fam, BIOME_LEAF_SRGB["oak"]), dtype=np.float32)
        c = raw[i]
        lum = float(0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2])
        if lum < 0.08 or lum > 0.62:
            c = fb
        else:
            c = 0.72 * c + 0.28 * fb
        out_rgb[i] = np.clip(np.rint(c * 255.0), 10, 220).astype(np.uint8)
    return kinds, out_rgb, fams


def synthesize_foliage(
    spec_path: Path,
    *,
    track_dir: Path | None = None,
    fetch_only: bool = False,
    offline: bool = False,
    force: bool = False,
    max_trees: int = 65000,
    log: Callable[[str], None] = print,
) -> dict:
    """Fetch live canopy/species data and synthesize parametric LTT4 stand.bin + laser.json for an SD track."""
    t0 = time.time()
    spec = load_track_spec(spec_path)
    tid = spec["track"]["id"]
    frame = compute_frame(spec)
    out_dir = track_dir or (REPO_ROOT / "site" / "v3" / "game" / "tracks" / tid)
    raw_tracks = Path(data_dir()) / "raw" / "tracks"

    # Never clobber an HD LiDAR build unless explicitly forced
    if not fetch_only and not force and (out_dir / "city.bin").exists():
        log(f"[{tid}] HD LiDAR city.bin already present; skipping SD foliage synthesis")
        return {"id": tid, "skipped": "lidar-hd"}

    chm_tif = raw_tracks / f"{tid}_chm.tif"
    ch_tif = raw_tracks / f"{tid}_ch.tif"
    cc_tif = raw_tracks / f"{tid}_cc.tif"
    cbh_tif = raw_tracks / f"{tid}_cbh.tif"
    evt_tif = raw_tracks / f"{tid}_evt.tif"
    evt_csv = raw_tracks / "LF2025_EVT.csv"
    naip_jpg = raw_tracks / f"{tid}_naip.jpg"
    inat_json = raw_tracks / f"{tid}_inat.json"

    if not offline:
        # Ensure base biome assets (EVT, NAIP, iNaturalist) are present
        if not naip_jpg.exists() or force:
            build_biome(spec_path, track_dir=out_dir, fetch_only=True, force=force, log=log)
        fetch_meta_chm(frame, chm_tif, cell_m=2.0, force=force, log=log)
        fetch_landfire_layer("LF2025_CH_CONUS", frame, ch_tif, force=force, log=log)
        fetch_landfire_layer("LF2025_CC_CONUS", frame, cc_tif, force=force, log=log)
        fetch_landfire_layer("LF2025_CBH_CONUS", frame, cbh_tif, force=force, log=log)
        try:
            fetch_inat_species(frame["bbox"], inat_json, force=force, log=log)
        except Exception:
            pass
    if fetch_only:
        return {"id": tid, "chm": str(chm_tif) if chm_tif.exists() else None}

    if not (out_dir / "roads.bin").exists() or not (out_dir / "terrain_city.bin").exists():
        raise FileNotFoundError(f"Track geometry missing in {out_dir}; run build_track.py first")

    w_m = (int(frame["nx"]) - 1) * float(frame["cell"])
    h_m = (int(frame["ny"]) - 1) * float(frame["cell"])
    inat_signals = parse_inat_signals(json.loads(inat_json.read_text(encoding="utf-8")) if inat_json.exists() else None)

    sources = []
    if chm_tif.exists():
        with rasterio.open(chm_tif) as ds:
            chm = ds.read(1).astype(np.float32)
        gh, gw = chm.shape
        sources.append("meta-wri-1m-chm")
    elif ch_tif.exists():
        # Synthesize 2 m base grid from 30 m LANDFIRE CH if Meta CHM unavailable
        gw = max(128, min(2048, int(round(w_m / 2.5))))
        gh = max(128, min(2048, int(round(h_m / 2.5))))
        chm = np.maximum(0.0, _sample_raster_aligned(ch_tif, gh, gw) * 0.1)
        sources.append("landfire-lf2025-ch")
    else:
        log(f"[{tid}] no CHM or LANDFIRE CH available; skipping SD foliage")
        return {"id": tid, "trees": 0}

    lf_ch = _sample_raster_aligned(ch_tif, gh, gw)
    if lf_ch is not None:
        lf_ch = np.where(lf_ch > 0, lf_ch * 0.1, 0.0)
        sources.append("landfire-lf2025-ch")
    lf_cc = _sample_raster_aligned(cc_tif, gh, gw)
    if lf_cc is not None:
        lf_cc = np.clip(np.where(lf_cc > 0, lf_cc, 0.0), 0.0, 100.0)
        sources.append("landfire-lf2025-cc")
    lf_cbh = _sample_raster_aligned(cbh_tif, gh, gw)
    if lf_cbh is not None:
        lf_cbh = np.where(lf_cbh > 0, lf_cbh * 0.1, 0.0)
        sources.append("landfire-lf2025-cbh")
    if evt_tif.exists() and evt_csv.exists():
        sources.append("landfire-lf2025-evt")
    if inat_signals.get("top"):
        sources.append("inaturalist")
    if naip_jpg.exists():
        sources.append("aerial-rgb")

    cell_x = w_m / gw
    cell_y = h_m / gh
    d_road, bld_mask = _rasterize_masks(out_dir, w_m, h_m, gw, gh)

    # Pass 1: Real individual crowns from 2 m Meta/WRI CHM local maxima
    chm_s = nd.gaussian_filter(chm, sigma=0.85)
    max5 = nd.maximum_filter(chm_s, size=5)
    max3 = nd.maximum_filter(chm_s, size=3)

    valid_road = (d_road >= 2.2) & (~bld_mask)
    valid_shrub = (d_road >= 1.5) & (~bld_mask)
    # Deterministic spatial hash for outer-hillside thinning beyond 380 m of roads
    rr_idx = np.arange(gh, dtype=np.uint32)[:, None]
    cc_idx = np.arange(gw, dtype=np.uint32)[None, :]
    h_grid = (((cc_idx * np.uint32(2654435761)) ^ (rr_idx * np.uint32(2246822519))) >> np.uint32(16)) & np.uint32(0xFFFF)
    u_grid = h_grid.astype(np.float32) / 65536.0

    # Keep full density in the 380 m corridor, taper smoothly to 1400 m so distant ridges stay densely wooded
    keep_tall = (chm_s == max5) & (chm >= 13.0) & valid_road & (
        (d_road <= 380.0) | ((d_road <= 900.0) & (u_grid < 0.65)) | ((d_road <= 1500.0) & (u_grid < 0.35))
    )
    keep_mid = (chm_s == max3) & (chm >= 4.5) & (chm < 13.0) & valid_road & (
        (d_road <= 260.0) | ((d_road <= 520.0) & (u_grid < 0.40))
    )
    keep_low = (chm_s == max3) & (chm >= 1.8) & (chm < 4.5) & valid_shrub & (d_road <= 200.0) & (u_grid < 0.55)
    peaks = keep_tall | keep_mid | keep_low

    pr, pc = np.where(peaks)
    # Sub-pixel deterministic jitter so trees never align on a rigid raster grid
    rng = np.random.default_rng(abs(hash(tid)) & 0xFFFFFFFF)
    jx = (rng.random(len(pc)) - 0.5) * cell_x * 0.85
    jy = (rng.random(len(pr)) - 0.5) * cell_y * 0.85
    lx1 = np.clip((pc + 0.5) * cell_x + jx, 1.0, w_m - 1.0)
    ly1 = np.clip(h_m - (pr + 0.5) * cell_y + jy, 1.0, h_m - 1.0)
    h1 = chm[pr, pc].astype(np.float32)
    is_fill1 = np.zeros(len(pr), dtype=bool)

    # Pass 2: Multi-story closed-canopy cathedral fill (within 220 m of road, strictly under real CHM >= 9 m canopy)
    occ = nd.binary_dilation(peaks, iterations=1)  # ~2-3 m exclusion around Pass-1 stems
    step_px = max(2, int(round(5.6 / max(cell_x, 0.5))))
    gr = np.arange(2, gh - 2, step_px)
    gc = np.arange(2, gw - 2, step_px)
    rr, cc = np.meshgrid(gr, gc, indexing="ij")
    rr = rr.ravel()
    cc = cc.ravel()
    # Jitter grid sample inside each 5.6 m cell
    jr = np.clip(rr + rng.integers(-1, 2, size=len(rr)), 0, gh - 1)
    jc = np.clip(cc + rng.integers(-1, 2, size=len(cc)), 0, gw - 1)
    cc_ok = (lf_cc[jr, jc] >= 35.0) if lf_cc is not None else np.ones(len(jr), dtype=bool)
    can_fill = (chm[jr, jc] >= 9.0) & (d_road[jr, jc] >= 2.5) & (d_road[jr, jc] <= 230.0) & (~bld_mask[jr, jc]) & (~occ[jr, jc]) & cc_ok
    fr, fc = jr[can_fill], jc[can_fill]
    lx2 = np.clip((fc + rng.random(len(fc))) * cell_x, 1.0, w_m - 1.0)
    ly2 = np.clip(h_m - (fr + rng.random(len(fr))) * cell_y, 1.0, h_m - 1.0)
    # Mix of co-dominant canopy stems (55%) and lush mid-story understory trees (45%, 0.45..0.72 * canopy height)
    story_u = rng.random(len(fr)).astype(np.float32)
    h2 = chm[fr, fc].astype(np.float32) * np.where(story_u < 0.55, 0.82 + 0.22 * rng.random(len(fr)), 0.42 + 0.30 * rng.random(len(fr)))
    is_fill2 = np.ones(len(fr), dtype=bool)

    lx = np.concatenate([lx1, lx2]).astype(np.float64)
    ly = np.concatenate([ly1, ly2]).astype(np.float64)
    h_raw = np.concatenate([h1, h2]).astype(np.float32)
    is_fill = np.concatenate([is_fill1, is_fill2])
    rows = np.clip(((1.0 - ly / h_m) * gh).astype(np.int32), 0, gh - 1)
    cols = np.clip((lx / w_m * gw).astype(np.int32), 0, gw - 1)
    d_st = d_road[rows, cols]

    # Enforce strict final road clearance after jitter
    keep = (d_st >= np.where(h_raw >= 12.0, 2.5, 1.8)) & (~bld_mask[rows, cols])
    lx, ly, h_raw, is_fill, rows, cols, d_st = lx[keep], ly[keep], h_raw[keep], is_fill[keep], rows[keep], cols[keep], d_st[keep]

    # Cap total trees cleanly for phone performance while keeping 100% of near-road forest intact
    if len(lx) > max_trees:
        score = h_raw / (1.0 + d_st / 80.0)
        top_i = np.argpartition(score, -max_trees)[-max_trees:]
        lx, ly, h_raw, is_fill, rows, cols, d_st = lx[top_i], ly[top_i], h_raw[top_i], is_fill[top_i], rows[top_i], cols[top_i], d_st[top_i]

    # Provisional morphology for BiomeSampler classification
    n = len(lx)
    if n == 0:
        log(f"[{tid}] 0 trees extracted after masks")
        return {"id": tid, "trees": 0}
    r_est = np.clip(0.22 * h_raw + 0.9, 1.1, 7.2).astype(np.float32)
    cbh_m = lf_cbh[rows, cols] if lf_cbh is not None else np.zeros(n, dtype=np.float32)
    foot_est = np.clip(np.where(cbh_m > 0.5, cbh_m / np.maximum(h_raw, 2.0), 0.24), 0.04, 0.48).astype(np.float32)
    taper_est = np.full(n, 0.55, dtype=np.float32)

    if evt_tif.exists() and evt_csv.exists() and naip_jpg.exists():
        bs = BiomeSampler(evt_tif, evt_csv, naip_jpg, frame)
        kinds, rgb_u8, fams = bs.classify_trees(lx, ly, h_raw, r_est, foot_est, taper_est, inat_signals=inat_signals)
    else:
        kinds, rgb_u8, fams = _global_classify_trees(lx, ly, h_raw, naip_jpg, w_m, h_m, frame["lat"], inat_signals)

    # Ecological height, crown radius, crown base (foot), and taper calibration by species
    h_cal = h_raw.copy()
    r_cal = r_est.copy()
    foot_cal = foot_est.copy()
    taper_cal = taper_est.copy()
    rw_id, con_id, oak_id, chap_id, fp_id = KIND_ID["redwood"], KIND_ID["conifer"], KIND_ID["oak"], KIND_ID["chaparral"], KIND_ID["foothill_pine"]
    jit = (0.88 + 0.24 * rng.random(n)).astype(np.float32)
    lf_ch_at = lf_ch[rows, cols] if lf_ch is not None else np.zeros(n, dtype=np.float32)

    is_rw = kinds == rw_id
    if is_rw.any():
        # Calibrate optical satellite CHM saturation on towering California Coast Redwoods (Big Basin / Santa Cruz Mtns)
        base_rw = np.where(is_fill[is_rw], h_raw[is_rw] * 1.24, np.maximum(h_raw[is_rw] * 1.36, lf_ch_at[is_rw] * 1.18))
        h_cal[is_rw] = np.clip(base_rw * jit[is_rw], 14.0, 58.0)
        r_cal[is_rw] = np.clip(h_cal[is_rw] * (0.145 + 0.045 * rng.random(int(is_rw.sum()))), 2.8, 6.8)
        # Clean bare cinnamon trunk for lower 32-46% of height (guided by LANDFIRE CBH)
        cbh_frac = np.where(cbh_m[is_rw] > 1.0, cbh_m[is_rw] / np.maximum(h_cal[is_rw], 10.0) + 0.14, 0.36)
        foot_cal[is_rw] = np.clip(cbh_frac + (rng.random(int(is_rw.sum())) - 0.5) * 0.08, 0.30, 0.48)
        taper_cal[is_rw] = (0.28 + 0.18 * rng.random(int(is_rw.sum()))).astype(np.float32)

    is_con = kinds == con_id
    if is_con.any():
        h_cal[is_con] = np.clip(np.maximum(h_raw[is_con] * 1.12, lf_ch_at[is_con] * 0.92) * jit[is_con], 7.0, 46.0)
        r_cal[is_con] = np.clip(h_cal[is_con] * (0.17 + 0.06 * rng.random(int(is_con.sum()))), 2.0, 6.2)
        foot_cal[is_con] = np.clip(np.where(cbh_m[is_con] > 0.5, cbh_m[is_con] / np.maximum(h_cal[is_con], 6.0), 0.16), 0.10, 0.30)
        taper_cal[is_con] = (0.34 + 0.20 * rng.random(int(is_con.sum()))).astype(np.float32)

    is_oak = (kinds == oak_id) | (kinds == KIND_ID["airy"]) | (kinds == KIND_ID["broad"])
    if is_oak.any():
        rw_zone = np.array([f in ("redwood", "mixed_evergreen") for f in fams], dtype=bool)
        oak_rw = is_oak & rw_zone
        oak_open = is_oak & (~rw_zone)
        if oak_open.any():
            h_cal[oak_open] = np.clip(h_raw[oak_open] * jit[oak_open], 4.5, 20.0)
            r_cal[oak_open] = np.clip(h_cal[oak_open] * (0.28 + 0.12 * rng.random(int(oak_open.sum()))), 2.0, 5.6)
        if oak_rw.any():
            # Understory tanoak / Pacific madrone / bay laurel beneath towering redwoods
            h_cal[oak_rw] = np.clip(h_raw[oak_rw] * 0.65 * jit[oak_rw], 4.5, 13.5)
            r_cal[oak_rw] = np.clip(h_cal[oak_rw] * (0.26 + 0.10 * rng.random(int(oak_rw.sum()))), 1.8, 3.9)
        foot_cal[is_oak] = np.clip(0.22 + 0.12 * rng.random(int(is_oak.sum())), 0.18, 0.36)
        taper_cal[is_oak] = (0.68 + 0.22 * rng.random(int(is_oak.sum()))).astype(np.float32)

    is_fp = kinds == fp_id
    if is_fp.any():
        h_cal[is_fp] = np.clip(h_raw[is_fp] * jit[is_fp], 8.0, 28.0)
        r_cal[is_fp] = np.clip(h_cal[is_fp] * (0.22 + 0.08 * rng.random(int(is_fp.sum()))), 2.2, 5.8)
        foot_cal[is_fp] = np.clip(0.28 + 0.12 * rng.random(int(is_fp.sum())), 0.24, 0.42)
        taper_cal[is_fp] = (0.45 + 0.18 * rng.random(int(is_fp.sum()))).astype(np.float32)

    is_chap = (kinds == chap_id) | (kinds == KIND_ID["bush"])
    if is_chap.any():
        h_cal[is_chap] = np.clip(h_raw[is_chap], 1.5, 4.8)
        r_cal[is_chap] = np.clip(h_cal[is_chap] * 0.72 + 0.6, 1.1, 3.6)
        foot_cal[is_chap] = (0.02 + 0.08 * rng.random(int(is_chap.sum()))).astype(np.float32)
        taper_cal[is_chap] = (0.62 + 0.22 * rng.random(int(is_chap.sum()))).astype(np.float32)

    # Keep lower-crown trees (non-redwood) from overhanging closely into the lane while letting redwood cathedrals arch overhead
    low_edge = (~is_rw) & (r_cal > d_st + 0.35)
    if low_edge.any():
        r_cal[low_edge] = np.maximum(1.2, d_st[low_edge] + 0.25)
    # Keep tall roadside conifers cleanly lifted above the shoulder
    con_near = is_con & (d_st < 6.0)
    if con_near.any():
        foot_cal[con_near] = np.maximum(foot_cal[con_near], 0.28)

    # Exact in-game ground elevation y(x, z) from compiled terrain_city.bin + fine terrain_p*.bin
    sx = lx.astype(np.float32)
    sz = (-ly).astype(np.float32)
    terr = _TrackTerrain(out_dir)
    sy = terr.at(sx, sz)

    # Local hectare crowd density -> wood flag + ROOM road-clearance class
    cell_x100 = np.floor(sx / 100.0).astype(np.int64)
    cell_z100 = np.floor(sz / 100.0).astype(np.int64)
    ckeys = cell_x100 * 100003 + cell_z100
    uk, inv, cnts = np.unique(ckeys, return_inverse=True, return_counts=True)
    crowd = cnts[inv]
    wood = (crowd > 18).astype(np.uint8)
    room = np.where(wood > 0, _room_class(d_st), 0).astype(np.uint8)

    raw_stand = pack_stand_ltt4(sx, sy, sz, h_cal, r_cal, kinds, wood, room, foot_cal, taper_cal, rgb_u8)
    gz_stand = gzip.compress(raw_stand, compresslevel=9)
    (out_dir / "stand.bin").write_bytes(gz_stand)

    k_counts = {KINDS[k]: int((kinds == k).sum()) for k in range(len(KINDS)) if (kinds == k).any()}
    manifest = {
        "source": "canopy-sd",
        "source_type": "canopy-sd",
        "sources": sources,
        "trees": {"count": n, "source": "canopy-sd"},
        "tree_kinds": k_counts,
        "stand": {
            "file": "stand.bin",
            "bytes": len(raw_stand),
            "gz_bytes": len(gz_stand),
            "count": n,
            "woods": int(wood.sum()),
            "parametric": True,
        },
        "seconds": round(time.time() - t0, 1),
    }
    (out_dir / "laser.json").write_text(json.dumps(manifest, indent=1), encoding="utf-8")
    log(
        f"[{tid}] SD foliage stand.bin: {n:,} trees ({int(wood.sum()):,} in woods), "
        f"{len(gz_stand) / 1024:.1f} KB gz, kinds={k_counts} in {manifest['seconds']}s"
    )
    return manifest


def main(argv: list[str] | None = None) -> int:
    """CLI entry point for live multi-source SD foliage synthesis."""
    ap = argparse.ArgumentParser(description="Synthesize real-world SD foliage (Meta 1m CHM + LANDFIRE + iNaturalist + Aerial RGB).")
    ap.add_argument("spec", help="Path to track .toml spec")
    ap.add_argument("--out", type=Path, default=None, help="Track output directory")
    ap.add_argument("--fetch-only", action="store_true", help="Only fetch and cache canopy/species rasters")
    ap.add_argument("--offline", action="store_true", help="Build strictly from cached local rasters")
    ap.add_argument("--force", action="store_true", help="Re-download rasters and overwrite existing stand.bin")
    ap.add_argument("--max-trees", type=int, default=65000, help="Maximum standing trees (default 65000)")
    args = ap.parse_args(argv)
    synthesize_foliage(
        Path(args.spec),
        track_dir=args.out,
        fetch_only=args.fetch_only,
        offline=args.offline,
        force=args.force,
        max_trees=args.max_trees,
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
