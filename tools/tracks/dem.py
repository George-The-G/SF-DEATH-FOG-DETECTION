"""Multi-tile USGS 3DEP DEM discovery, download, and bilinear elevation sampling in auto-selected UTM CRS."""
from __future__ import annotations

import math
from pathlib import Path
from typing import Callable

import numpy as np
import rasterio
from pyproj import Transformer
from rasterio.enums import Resampling
from rasterio.transform import from_origin
from rasterio.vrt import WarpedVRT
from rasterio.windows import from_bounds
from scipy import ndimage as nd

USGS_3DEP_13_URL = "https://prd-tnm.s3.amazonaws.com/StagedProducts/Elevation/13/TIFF/current/{tile}/USGS_13_{tile}.tif"
TERRARIUM_URL = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"
UA = {"User-Agent": "deathfog-track-builder/0.1 (github.com/George-The-G/SF-DEATH-FOG-DETECTION)"}


def terrarium_decode(rgb: np.ndarray) -> np.ndarray:
    """Decode Mapzen Terrarium RGB uint8 array (H, W, 3) into float32 elevation metres."""
    arr = np.asarray(rgb, dtype=np.float32)
    return (arr[..., 0] * 256.0 + arr[..., 1] + arr[..., 2] / 256.0) - 32768.0


def _tile_bounds_wgs84(tile: str) -> tuple[float, float, float, float]:
    """Return (south, west, north, east) degrees for a 1-degree USGS tile id like 'n38w122'."""
    ns, lat_s, ew, lon_s = tile[0], tile[1:3], tile[3], tile[4:7]
    lat_n = int(lat_s) * (1 if ns == "n" else -1)
    lon_w = int(lon_s) * (-1 if ew == "w" else 1)
    return float(lat_n - 1), float(lon_w), float(lat_n), float(lon_w + 1)


def _download_terrarium_geotiff(
    bbox: tuple[float, float, float, float],
    dst: Path,
    *,
    zoom: int = 12,
    log: Callable[[str], None] = print,
) -> Path:
    """Build a WGS84 elevation GeoTIFF covering bbox from global AWS Mapzen Terrarium tiles."""
    import concurrent.futures as cf
    import io
    import requests
    from PIL import Image

    south, west, north, east = bbox
    pad = 0.04
    s, w, n, e = max(-85.0, south - pad), max(-179.9, west - pad), min(85.0, north + pad), min(179.9, east + pad)
    nt = 1 << zoom

    def lon2x(lon: float) -> int:
        return max(0, min(nt - 1, int(math.floor((lon + 180.0) / 360.0 * nt))))

    def lat2y(lat: float) -> int:
        r = math.radians(lat)
        return max(0, min(nt - 1, int(math.floor((1.0 - math.log(math.tan(r) + 1.0 / math.cos(r)) / math.pi) / 2.0 * nt))))

    x0, x1 = lon2x(w), lon2x(e)
    y0, y1 = lat2y(n), lat2y(s)
    jobs = [(x, y) for y in range(y0, y1 + 1) for x in range(x0, x1 + 1)]
    log(f"fetching global Terrarium elevation ({len(jobs)} tiles @ z{zoom}) ...")

    def grab(xy: tuple[int, int]) -> tuple[int, int, np.ndarray]:
        tx, ty = xy
        r = requests.get(TERRARIUM_URL.format(z=zoom, x=tx, y=ty), timeout=30, headers=UA)
        if r.status_code != 200:
            raise RuntimeError(f"Terrarium HTTP {r.status_code} at z{zoom}/{tx}/{ty}")
        im = Image.open(io.BytesIO(r.content)).convert("RGB")
        return tx, ty, terrarium_decode(np.asarray(im))

    mosaic = np.zeros(((y1 - y0 + 1) * 256, (x1 - x0 + 1) * 256), dtype=np.float32)
    with cf.ThreadPoolExecutor(min(8, len(jobs))) as pool:
        for tx, ty, elev in pool.map(grab, jobs):
            ox, oy = (tx - x0) * 256, (ty - y0) * 256
            mosaic[oy:oy + 256, ox:ox + 256] = elev

    # Reproject Web Mercator mosaic into EPSG:4326 GeoTIFF so MultiTileDEM & sample_vista_grid read it uniformly
    def merc_x(tx: float) -> float:
        return (tx / nt * 2.0 - 1.0) * 20037508.342789244

    def merc_y(ty: float) -> float:
        return (1.0 - ty / nt * 2.0) * 20037508.342789244

    px_m = (merc_x(x1 + 1) - merc_x(x0)) / mosaic.shape[1]
    py_m = (merc_y(y0) - merc_y(y1 + 1)) / mosaic.shape[0]
    src_tf = from_origin(merc_x(x0), merc_y(y0), px_m, py_m)
    out_deg = 0.00027777778  # ~30m in degrees (1 arc-second)
    dst_w = max(64, int(math.ceil((e - w) / out_deg)))
    dst_h = max(64, int(math.ceil((n - s) / out_deg)))
    dst_tf = from_origin(w, n, (e - w) / dst_w, (n - s) / dst_h)
    from rasterio.warp import reproject

    dst_arr = np.full((dst_h, dst_w), np.nan, dtype=np.float32)
    reproject(
        source=mosaic,
        destination=dst_arr,
        src_transform=src_tf,
        src_crs="EPSG:3857",
        dst_transform=dst_tf,
        dst_crs="EPSG:4326",
        resampling=Resampling.bilinear,
        dst_nodata=np.nan,
    )
    tmp = dst.with_suffix(".tif.part")
    with rasterio.open(
        tmp,
        "w",
        driver="GTiff",
        height=dst_h,
        width=dst_w,
        count=1,
        dtype="float32",
        crs="EPSG:4326",
        transform=dst_tf,
        nodata=np.nan,
        compress="deflate",
    ) as out_ds:
        out_ds.write(dst_arr, 1)
    tmp.replace(dst)
    log(f"saved global DEM {dst} ({dst.stat().st_size / (1 << 20):.1f} MB)")
    return dst


def utm_epsg(lat: float, lon: float) -> int:
    """Return the WGS84 UTM EPSG code (326xx north, 327xx south) covering (lat, lon)."""
    zone = int(math.floor((lon + 180.0) / 6.0)) % 60 + 1
    return (32600 if lat >= 0.0 else 32700) + zone


def tile_name(lat: float, lon: float) -> str:
    """Return the 1-degree USGS 3DEP tile id (NW corner convention, e.g. 'n38w122') containing (lat, lon)."""
    lat_n = int(math.floor(lat)) + 1
    lon_w = -int(math.floor(lon))
    ns = "n" if lat_n >= 0 else "s"
    ew = "w" if lon_w >= 0 else "e"
    return f"{ns}{abs(lat_n):02d}{ew}{abs(lon_w):03d}"


def needed_tiles(bbox: tuple[float, float, float, float]) -> list[str]:
    """Return sorted USGS 3DEP 1-degree tile ids intersecting bbox (south, west, north, east)."""
    south, west, north, east = bbox
    lat_lo = int(math.floor(south))
    lat_hi = int(math.floor(north))
    lon_lo = int(math.floor(west))
    lon_hi = int(math.floor(east))
    tiles = []
    for la in range(lat_lo, lat_hi + 1):
        for lo in range(lon_lo, lon_hi + 1):
            tiles.append(tile_name(la + 0.5, lo + 0.5))
    return sorted(set(tiles))


# @sec: download and sample elevation tiles
def ensure_dem_tiles(
    bbox: tuple[float, float, float, float],
    raw_dir: Path,
    *,
    download: bool = True,
    log: Callable[[str], None] = print,
) -> list[Path]:
    """Locate local dem_<tile>.tif files for bbox, fetching USGS 3DEP (US) or Terrarium global DEM fallback."""
    import requests

    raw_dir = Path(raw_dir)
    raw_dir.mkdir(parents=True, exist_ok=True)
    paths: list[Path] = []
    for t in needed_tiles(bbox):
        p = raw_dir / f"dem_{t}.tif"
        p_global = raw_dir / f"dem_global_{t}.tif"
        if p.exists():
            paths.append(p)
            continue
        if p_global.exists():
            paths.append(p_global)
            continue
        if not download:
            raise FileNotFoundError(f"Missing DEM tile {p}; rerun without --no-download to fetch elevation for {t}")
        url = USGS_3DEP_13_URL.format(tile=t)
        log(f"downloading USGS 3DEP 1/3\" tile {t} from {url} ...")
        tmp = p.with_suffix(".tif.part")
        with requests.get(url, stream=True, timeout=180, headers=UA) as r:
            if r.status_code == 200:
                with open(tmp, "wb") as f:
                    for chunk in r.iter_content(chunk_size=1 << 20):
                        if chunk:
                            f.write(chunk)
                tmp.replace(p)
                log(f"saved {p} ({p.stat().st_size / (1 << 20):.1f} MB)")
                paths.append(p)
                continue
            log(f"USGS 3DEP unavailable for {t} (HTTP {r.status_code}); falling back to global Terrarium DEM ...")
        # Global fallback outside USGS 3DEP coverage: clip to intersection of bbox and this 1-degree tile (padded)
        ts, tw, tn, te = _tile_bounds_wgs84(t)
        sub_box = (max(bbox[0] - 0.04, ts), max(bbox[1] - 0.04, tw), min(bbox[2] + 0.04, tn), min(bbox[3] + 0.04, te))
        if sub_box[2] <= sub_box[0] or sub_box[3] <= sub_box[1]:
            sub_box = (ts, tw, tn, te)
        _download_terrarium_geotiff(sub_box, p_global, log=log)
        paths.append(p_global)
    return paths


class MultiTileDEM:
    """Fast bilinear elevation sampler and UTM grid reprojector across one or more USGS 3DEP GeoTIFFs."""

    def __init__(
        self,
        tile_paths: list[Path],
        bbox: tuple[float, float, float, float],
        epsg: int,
        x0: float,
        y0: float,
        lidar_ground: Path | None = None,
    ):
        """Load the cropped DEM window covering bbox and optional LiDAR bare-earth ground overlay."""
        self.tile_paths = [Path(p) for p in tile_paths]
        self.bbox = bbox
        self.epsg = int(epsg)
        self.x0 = float(x0)
        self.y0 = float(y0)
        self.tr_inv = Transformer.from_crs(self.epsg, 4326, always_xy=True)
        self._tiles: list[tuple[np.ndarray, object, int, int]] = []
        self._lidar = None
        if lidar_ground is not None and Path(lidar_ground).exists():
            z = np.load(lidar_ground)
            aligned = True
            if "utm_x0" in z and "utm_y0" in z:
                if abs(float(z["utm_x0"]) - self.x0) > 1.0 or abs(float(z["utm_y0"]) - self.y0) > 1.0:
                    aligned = False
                if "epsg" in z and int(z["epsg"]) != self.epsg:
                    aligned = False
            lg = np.asarray(z["z"], dtype=np.float32) if aligned else np.empty((0, 0), dtype=np.float32)
            have = np.isfinite(lg)
            if aligned and have.any():
                # Smooth distance fade (8 cells) into 10 m USGS DEM outside the LiDAR corridor (matches spikes/pointcloud/ground.py)
                mix = np.clip(nd.distance_transform_edt(nd.binary_closing(have, iterations=2) | have) / 8.0, 0.0, 1.0) * have
                self._lidar = (
                    float(z["x0"]),
                    float(z["y0"]),
                    float(z["cell"]),
                    np.where(have, lg, 0.0).astype(np.float32),
                    have,
                    mix.astype(np.float32),
                )
        south, west, north, east = bbox
        pad = 0.015
        for p in self.tile_paths:
            with rasterio.open(p) as src:
                b = src.bounds
                w0, s0 = max(west - pad, b.left), max(south - pad, b.bottom)
                e0, n0 = min(east + pad, b.right), min(north + pad, b.top)
                if e0 <= w0 or n0 <= s0:
                    continue
                win = from_bounds(w0, s0, e0, n0, src.transform).round_offsets().round_lengths()
                arr = src.read(1, window=win, masked=True).astype(np.float32).filled(np.nan)
                inv = ~src.window_transform(win)
                self._tiles.append((arr, inv, arr.shape[0], arr.shape[1]))
        if not self._tiles:
            raise RuntimeError(f"No DEM tiles covered bbox {bbox}")

    def sample_utm(self, xs: np.ndarray, ys: np.ndarray) -> np.ndarray:
        """Bilinearly sample elevation (m) at UTM coordinates (xs, ys)."""
        xs = np.asarray(xs, dtype=np.float64)
        ys = np.asarray(ys, dtype=np.float64)
        lon, lat = self.tr_inv.transform(xs, ys)
        out = np.full(xs.shape, np.nan, dtype=np.float64)
        for arr, inv, H, W in self._tiles:
            need = np.isnan(out)
            if not np.any(need):
                break
            colf, rowf = inv * (lon[need], lat[need])
            inside = (colf >= 0.0) & (rowf >= 0.0) & (colf <= W - 1.0001) & (rowf <= H - 1.0001)
            if not np.any(inside):
                continue
            cf, rf = colf[inside], rowf[inside]
            c0 = np.clip(np.floor(cf).astype(np.int32), 0, W - 2)
            r0 = np.clip(np.floor(rf).astype(np.int32), 0, H - 2)
            fc = np.clip(cf - c0, 0.0, 1.0)
            fr = np.clip(rf - r0, 0.0, 1.0)
            z = (
                (1.0 - fc) * (1.0 - fr) * arr[r0, c0]
                + fc * (1.0 - fr) * arr[r0, c0 + 1]
                + (1.0 - fc) * fr * arr[r0 + 1, c0]
                + fc * fr * arr[r0 + 1, c0 + 1]
            )
            idx = np.flatnonzero(need)[inside]
            out.ravel()[idx] = z
        if np.isnan(out).any():
            # Fallback to nearest clamped pixel of first tile for boundary points
            arr, inv, H, W = self._tiles[0]
            need = np.isnan(out)
            colf, rowf = inv * (lon[need], lat[need])
            c0 = np.clip(np.rint(colf).astype(np.int32), 0, W - 1)
            r0 = np.clip(np.rint(rowf).astype(np.int32), 0, H - 1)
            out[need] = np.nan_to_num(arr[r0, c0], nan=0.0)
        return out

    def _blend_lidar_local(self, lx: np.ndarray, ly: np.ndarray, base_z: np.ndarray) -> np.ndarray:
        """Blend high-res LiDAR bare-earth ground over base DEM at local (east, north) coordinates."""
        if self._lidar is None:
            return base_z
        lx0, ly0, cell, H, have, mix = self._lidar
        fi = (np.asarray(lx, dtype=np.float64) - lx0) / cell
        fj = (np.asarray(ly, dtype=np.float64) - ly0) / cell
        nx, ny = H.shape
        ins = (fi >= 0.0) & (fj >= 0.0) & (fi < nx - 1.001) & (fj < ny - 1.001)
        if not np.any(ins):
            return base_z
        out = np.array(base_z, dtype=np.float64, copy=True)
        p = fi[ins].astype(np.int32)
        q = fj[ins].astype(np.int32)
        u = fi[ins] - p
        v = fj[ins] - q
        ok = have[p, q] & have[p + 1, q] & have[p, q + 1] & have[p + 1, q + 1]
        if not np.any(ok):
            return base_z
        p, q, u, v = p[ok], q[ok], u[ok], v[ok]
        hz = (H[p, q] * (1.0 - u) + H[p + 1, q] * u) * (1.0 - v) + (H[p, q + 1] * (1.0 - u) + H[p + 1, q + 1] * u) * v
        w = (mix[p, q] * (1.0 - u) + mix[p + 1, q] * u) * (1.0 - v) + (mix[p, q + 1] * (1.0 - u) + mix[p + 1, q + 1] * u) * v
        idx = np.flatnonzero(ins)[ok]
        out.ravel()[idx] = hz * w + out.ravel()[idx] * (1.0 - w)
        return out

    def sample_scene(self, x: np.ndarray, z: np.ndarray) -> np.ndarray:
        """Bilinearly sample elevation (m) at scene coordinates (x east, z minus north)."""
        xa = np.asarray(x, dtype=np.float64)
        za = np.asarray(z, dtype=np.float64)
        base = self.sample_utm(xa + self.x0, self.y0 - za)
        return self._blend_lidar_local(xa, -za, base)

    def sample_grid(self, x0_scene: float, z0_scene: float, nx: int, nz: int, cell_m: float) -> np.ndarray:
        """Return elevation grid h[j, i] (m) at scene (x0_scene + i*cell_m, z0_scene + j*cell_m), north-to-south."""
        utm_west = self.x0 + x0_scene - 0.5 * cell_m
        utm_north = self.y0 - z0_scene + 0.5 * cell_m
        dst_tf = from_origin(utm_west, utm_north, cell_m, cell_m)
        out = np.full((nz, nx), np.nan, dtype=np.float32)
        crs = f"EPSG:{self.epsg}"
        for p in self.tile_paths:
            with rasterio.open(p) as src, WarpedVRT(
                src,
                crs=crs,
                transform=dst_tf,
                width=nx,
                height=nz,
                resampling=Resampling.bilinear,
                nodata=np.nan,
                src_nodata=src.nodata,
            ) as vrt:
                a = vrt.read(1, masked=True).astype(np.float32).filled(np.nan)
            take = np.isnan(out) & np.isfinite(a)
            out[take] = a[take]
        if np.isnan(out).any():
            # Fill any remaining edge cell via direct bilinear sampler
            jj, ii = np.nonzero(np.isnan(out))
            out[jj, ii] = self.sample_scene(x0_scene + ii * cell_m, z0_scene + jj * cell_m).astype(np.float32)
        if self._lidar is not None:
            gx = x0_scene + np.arange(nx, dtype=np.float64)[None, :] * cell_m
            gz = z0_scene + np.arange(nz, dtype=np.float64)[:, None] * cell_m
            out = self._blend_lidar_local(np.broadcast_to(gx, (nz, nx)), np.broadcast_to(-gz, (nz, nx)), out).astype(np.float32)
        return out


def sample_vista_grid(
    raw_dir: Path,
    epsg: int,
    x0: float,
    y0: float,
    vx0_scene: float,
    vz0_scene: float,
    vnx: int,
    vnz: int,
    vcell_m: float,
    *,
    has_ocean: bool = False,
) -> np.ndarray:
    """Build a wide-area distant horizon DEM grid (e.g. 50-70 km) from all cached USGS 3DEP tiles in raw_dir."""
    utm_west = x0 + vx0_scene - 0.5 * vcell_m
    utm_north = y0 - vz0_scene + 0.5 * vcell_m
    utm_east = utm_west + vnx * vcell_m
    utm_south = utm_north - vnz * vcell_m
    tr_inv = Transformer.from_crs(int(epsg), 4326, always_xy=True)
    xs = [utm_west, utm_east, utm_west, utm_east]
    ys = [utm_south, utm_south, utm_north, utm_north]
    lons, lats = tr_inv.transform(xs, ys)
    w_ll, e_ll, s_ll, n_ll = min(lons), max(lons), min(lats), max(lats)

    dst_tf = from_origin(utm_west, utm_north, vcell_m, vcell_m)
    out = np.full((vnz, vnx), np.nan, dtype=np.float32)
    crs = f"EPSG:{int(epsg)}"
    for p in sorted(Path(raw_dir).glob("dem_*.tif")):
        with rasterio.open(p) as src:
            b = src.bounds
            if b.right < w_ll or b.left > e_ll or b.top < s_ll or b.bottom > n_ll:
                continue
            with WarpedVRT(
                src,
                crs=crs,
                transform=dst_tf,
                width=vnx,
                height=vnz,
                resampling=Resampling.average,
                nodata=np.nan,
                src_nodata=src.nodata,
            ) as vrt:
                a = vrt.read(1, masked=True).astype(np.float32).filled(np.nan)
            take = np.isnan(out) & np.isfinite(a)
            out[take] = a[take]
    bad = ~np.isfinite(out)
    if bad.any():
        if bad.all():
            out[:] = 0.0
        else:
            idx = nd.distance_transform_edt(bad, return_distances=False, return_indices=True)
            filled = out[tuple(idx)]
            if has_ocean:
                # Gently taper uncovered far-ocean corners below sea level if bordering low elevation
                out[bad] = np.where(filled[bad] < 12.0, -2.0, filled[bad])
            else:
                out[bad] = filled[bad]
    return out
