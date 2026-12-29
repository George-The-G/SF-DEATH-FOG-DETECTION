"""Deterministic California biome, LANDFIRE LF2025 EVT, and NAIP 0.6 m aerial albedo/foliage pipeline.

Fetches free public USGS LANDFIRE 2025 Existing Vegetation Type (30 m) and USGS NAIP aerial
imagery (public domain, United States only) for any track bounding box, and provides:
  - `ground_albedo.jpg`: compact real-color terrain texture (~100-180 KB) for game/render/city.js
  - `BiomeSampler`: deterministic (x, y) -> ecological family + growth-family priors
  - `sample_tree_colors`: real per-tree NAIP canopy RGB sampled inside each tree's crown disk
  - `biome_summary`: track-level undergrowth palette (golden dry grass / chaparral vs coastal fern)

CLI:
  python tools/tracks/biome.py site/v3/game/tracks/mt-hamilton/source/level.toml --fetch-only
  python tools/tracks/biome.py site/v3/game/tracks/mt-hamilton/source/level.toml
"""
from __future__ import annotations

import argparse
import csv
import io
import json
import math
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Callable

import numpy as np
import rasterio
from PIL import Image, ImageEnhance, ImageFilter
from rasterio.transform import from_bounds
from rasterio.warp import transform as transform_coords
from scipy import ndimage as nd
from scipy.spatial import cKDTree

REPO_ROOT = Path(__file__).resolve().parents[2]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from microclimate.paths import data_dir  # noqa: E402
from tools.tracks.build_track import compute_frame, load_track_spec  # noqa: E402

EVT_CSV_URL = "https://landfire.gov/sites/default/files/CSV/LF2025/LF2025_EVT.csv"
EVT_IMAGE_URL = "https://lfps.usgs.gov/arcgis/rest/services/Landfire_LF2025/LF2025_EVT_CONUS/ImageServer/exportImage"
NAIP_IMAGE_URL = "https://imagery.nationalmap.gov/arcgis/rest/services/USGSNAIPPlus/ImageServer/exportImage"
INAT_SPECIES_URL = "https://api.inaturalist.org/v1/observations/species_counts"
INAT_SIGHTINGS_URL = "https://api.inaturalist.org/v1/observations"
PALMS_TAXON = 48867  # Arecaceae, the palm family
PALM_NEAR = 500.0  # m: a tree may be a palm only this near to where somebody recorded one
UA = {"User-Agent": "deathfog-biome/0.3 (github.com/George-The-G/SF-DEATH-FOG-DETECTION)"}

# Matches KINDS in site/v3/game/render/trees.js (0..8 SF-compatible, 9..12 California native grammars)
KINDS = [
    "broad", "airy", "gum", "cypress", "conifer", "column", "palm", "plum", "bush",
    "oak", "foothill_pine", "chaparral", "redwood",
]
KIND_ID = {k: i for i, k in enumerate(KINDS)}

# Biome-typical fallback foliage sRGB colors (used when NAIP hits asphalt/roof/shadow outliers)
BIOME_LEAF_SRGB = {
    "redwood": (0.14, 0.25, 0.16),
    "mixed_evergreen": (0.18, 0.28, 0.16),
    "oak": (0.24, 0.30, 0.17),
    "foothill_pine": (0.23, 0.31, 0.23),
    "conifer": (0.16, 0.26, 0.17),
    "chaparral": (0.27, 0.30, 0.20),
    "coastal_scrub": (0.32, 0.34, 0.24),
    "grassland": (0.34, 0.36, 0.21),
    "riparian": (0.22, 0.34, 0.16),
    "urban": (0.24, 0.33, 0.18),
    "desert": (0.38, 0.37, 0.25),
    "barren": (0.30, 0.31, 0.22),
}


# @sec: HTTP fetchers (LANDFIRE LF2025 EVT + NAIP aerial imagery)
def _http_get(url: str, timeout: int = 45, retries: int = 3) -> bytes:
    """Download bytes from url with bounded backoff."""
    req = urllib.request.Request(url, headers=UA)
    for k in range(retries):
        try:
            with urllib.request.urlopen(req, timeout=timeout) as r:
                return r.read()
        except OSError:
            if k == retries - 1:
                raise
            time.sleep(1.5 * 2 ** k)
    raise RuntimeError(f"Failed to fetch {url}")


def ensure_evt_csv(raw_tracks: Path, *, download: bool = True, log: Callable[[str], None] = print) -> Path:
    """Locate or download the official USGS LANDFIRE LF2025_EVT.csv attribute table."""
    raw_tracks.mkdir(parents=True, exist_ok=True)
    p = raw_tracks / "LF2025_EVT.csv"
    if not p.exists():
        if not download:
            raise FileNotFoundError(f"Missing {p}; run biome.py --fetch-only first")
        log(f"downloading LANDFIRE LF2025_EVT.csv ...")
        tmp = p.with_suffix(".csv.part")
        tmp.write_bytes(_http_get(EVT_CSV_URL, timeout=45))
        tmp.replace(p)
    return p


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


def fetch_evt_raster(
    frame: dict,
    dst: Path,
    *,
    force: bool = False,
    log: Callable[[str], None] = print,
) -> Path:
    """Fetch 30 m USGS LANDFIRE LF2025 EVT GeoTIFF aligned to the track's UTM terrain frame."""
    if dst.exists() and not force and _tif_matches_frame(dst, frame):
        return dst
    dst.parent.mkdir(parents=True, exist_ok=True)
    epsg = int(frame["epsg"])
    x0, y0 = float(frame["x0"]), float(frame["y0"])
    w_m = (int(frame["nx"]) - 1) * float(frame["cell"])
    h_m = (int(frame["ny"]) - 1) * float(frame["cell"])
    # 30 m native LANDFIRE resolution, capped at 2048 px per axis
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
    log(f"fetching LANDFIRE LF2025 EVT ({px_w}x{px_h} @ ~30m, EPSG:{epsg}) ...")
    raw = _http_get(f"{EVT_IMAGE_URL}?{q}", timeout=60)
    tmp = dst.with_suffix(".tif.part")
    tmp.write_bytes(raw)
    tmp.replace(dst)
    log(f"saved {dst} ({len(raw) / 1024:.1f} KB)")
    return dst


def _fetch_aerial_tile(
    x0: float, y0: float, x1: float, y1: float, epsg: int, w: int, h: int,
) -> Image.Image:
    """Fetch one aerial RGB tile from USGS NAIP Plus. It is in the public domain, so a level may be published with it; other photo maps do not allow that, so there is no fallback."""
    params = urllib.parse.urlencode({
        "bbox": f"{x0:.2f},{y0:.2f},{x1:.2f},{y1:.2f}",
        "bboxSR": epsg,
        "imageSR": epsg,
        "size": f"{w},{h}",
        "format": "jpg",
        "f": "image",
    })
    raw = _http_get(f"{NAIP_IMAGE_URL}?{params}", timeout=60, retries=6)  # the photo server has bad minutes
    im = Image.open(io.BytesIO(raw)).convert("RGB")
    if np.asarray(im).std() <= 3.0:
        raise RuntimeError("USGS has no aerial photo here")
    return im


def fetch_naip_mosaic(
    frame: dict,
    dst_jpg: Path,
    *,
    max_dim: int = 2048,
    tile_px: int = 512,
    force: bool = False,
    log: Callable[[str], None] = print,
) -> Path:
    """Fetch an aspect-matched aerial RGB mosaic covering the track UTM frame in parallel."""
    import concurrent.futures as cf

    if dst_jpg.exists() and not force:
        meta_p = dst_jpg.with_suffix(".json")
        if meta_p.exists():
            try:
                m = json.loads(meta_p.read_text(encoding="utf-8"))
                w_m = (int(frame["nx"]) - 1) * float(frame["cell"])
                h_m = (int(frame["ny"]) - 1) * float(frame["cell"])
                if (
                    abs(float(m.get("x0", -1e9)) - float(frame["x0"])) < 5.0
                    and abs(float(m.get("y0", -1e9)) - float(frame["y0"])) < 5.0
                    and abs(float(m.get("w_m", -1e9)) - w_m) < 5.0
                    and abs(float(m.get("h_m", -1e9)) - h_m) < 5.0
                ):
                    return dst_jpg
            except Exception:
                pass
        else:
            return dst_jpg
    dst_jpg.parent.mkdir(parents=True, exist_ok=True)
    epsg = int(frame["epsg"])
    x0, y0 = float(frame["x0"]), float(frame["y0"])
    w_m = (int(frame["nx"]) - 1) * float(frame["cell"])
    h_m = (int(frame["ny"]) - 1) * float(frame["cell"])
    scale = min(max_dim / max(w_m, h_m), 1.0 / 2.0)  # up to 2 m/px
    W = max(256, int(round(w_m * scale / 16)) * 16)
    H = max(256, int(round(h_m * scale / 16)) * 16)
    nx_t = max(1, int(math.ceil(W / tile_px)))
    ny_t = max(1, int(math.ceil(H / tile_px)))
    log(f"fetching aerial RGB mosaic {W}x{H} ({nx_t}x{ny_t} tiles, ~{w_m / W:.1f} m/px, EPSG:{epsg}) ...")
    jobs = []
    for iy in range(ny_t):
        py0, py1 = iy * tile_px, min(H, (iy + 1) * tile_px)
        ty_hi, ty_lo = y0 + h_m * (1.0 - py0 / H), y0 + h_m * (1.0 - py1 / H)
        for ix in range(nx_t):
            px0, px1 = ix * tile_px, min(W, (ix + 1) * tile_px)
            tx_lo, tx_hi = x0 + w_m * (px0 / W), x0 + w_m * (px1 / W)
            jobs.append((px0, py0, tx_lo, ty_lo, tx_hi, ty_hi, px1 - px0, py1 - py0))
    canvas = Image.new("RGB", (W, H))
    with cf.ThreadPoolExecutor(min(4, len(jobs))) as pool:
        tiles = list(pool.map(lambda j: (j[0], j[1], _fetch_aerial_tile(j[2], j[3], j[4], j[5], epsg, j[6], j[7])), jobs))
    for px0, py0, im in tiles:
        canvas.paste(im, (px0, py0))
    tmp = dst_jpg.with_suffix(".jpg.part")
    canvas.save(tmp, format="JPEG", quality=90, optimize=True)
    tmp.replace(dst_jpg)
    meta_p = dst_jpg.with_suffix(".json")
    meta_p.write_text(json.dumps({"x0": x0, "y0": y0, "w_m": w_m, "h_m": h_m, "width": W, "height": H, "epsg": epsg, "source": "USGS NAIP Plus"}), encoding="utf-8")
    log(f"saved {dst_jpg} ({dst_jpg.stat().st_size / 1024:.1f} KB)")
    return dst_jpg


def fetch_palms(area: dict, *, log: Callable[[str], None] = print) -> list[list[float]]:
    """Where palms were recorded in an area: [[lat, lon], ...]. The species report names only the 35 plants seen most, so they are asked for by themselves.
    Records whose place is hidden or known only roughly are left out."""
    out: list[list[float]] = []
    for page in range(1, 6):
        q = urllib.parse.urlencode({**area, "taxon_id": PALMS_TAXON, "per_page": 200, "page": page})
        data = json.loads(_http_get(f"{INAT_SIGHTINGS_URL}?{q}", timeout=20, retries=2).decode("utf-8"))
        rows = data.get("results", [])
        for o in rows:
            if o.get("location") and not o.get("obscured") and (o.get("positional_accuracy") or 0) <= PALM_NEAR:
                la, lo = o["location"].split(",")
                out.append([float(la), float(lo)])
        if len(rows) < 200:
            break
    log(f"iNaturalist: {len(out)} palms recorded")
    return out


def fetch_inat_species(
    bbox: tuple[float, float, float, float],
    dst_json: Path,
    *,
    force: bool = False,
    log: Callable[[str], None] = print,
) -> dict:
    """Fetch top georeferenced plant species counts from iNaturalist for global botanical ground-truth."""
    old = json.loads(dst_json.read_text(encoding="utf-8")) if dst_json.exists() and not force else None
    if old is not None and "palms" in old:
        return old
    s, w, n, e = bbox
    # Pad tiny bboxes slightly so rural canyons capture nearby botanical observations
    area = {
        "swlat": f"{s - 0.008:.5f}",
        "swlng": f"{w - 0.008:.5f}",
        "nelat": f"{n + 0.008:.5f}",
        "nelng": f"{e + 0.008:.5f}",
    }
    if old is not None:  # a report from before palms were asked for
        old["palms"] = fetch_palms(area, log=log)
        dst_json.write_text(json.dumps(old, indent=1), encoding="utf-8")
        return old
    q = urllib.parse.urlencode({**area, "iconic_taxa": "Plantae", "per_page": 35})
    log(f"fetching iNaturalist botanical species report for bbox {tuple(round(v, 3) for v in bbox)} ...")
    raw = _http_get(f"{INAT_SPECIES_URL}?{q}", timeout=20, retries=2)
    data = json.loads(raw.decode("utf-8"))
    species = []
    for row in data.get("results", []):
        tx = row.get("taxon") or {}
        species.append({
            "count": int(row.get("count") or 0),
            "scientific": tx.get("name", ""),
            "common": tx.get("preferred_common_name") or "",
        })
    out = {"bbox": list(bbox), "species": species, "palms": fetch_palms(area, log=log)}
    dst_json.parent.mkdir(parents=True, exist_ok=True)
    dst_json.write_text(json.dumps(out, indent=1), encoding="utf-8")
    return out


def parse_inat_signals(inat_data: dict | None) -> dict:
    """Derive deterministic ecological species priors from an iNaturalist botanical report."""
    species = (inat_data or {}).get("species") or []
    sig = {
        "redwood": 0, "conifer": 0, "oak": 0, "madrone_tanoak": 0,
        "chaparral": 0, "fern": 0, "eucalyptus": 0,
        "palms": (inat_data or {}).get("palms") or [],  # [[lat, lon], ...]
        "top": [],
    }
    for sp in species:
        cnt = int(sp.get("count") or 0)
        sci = (sp.get("scientific") or "").lower()
        com = (sp.get("common") or "").lower()
        text = f"{sci} {com}"
        if any(k in text for k in ("sequoia", "sequoiadendron", "redwood")):
            sig["redwood"] += cnt
        if any(k in text for k in ("pseudotsuga", "pinus", "abies", "picea", "tsuga", "cryptomeria", "cedrus", "larix", "cupressus", "douglas-fir", "pine", "fir", "spruce", "cedar")):
            sig["conifer"] += cnt
        if any(k in text for k in ("quercus", "oak")):
            sig["oak"] += cnt
        if any(k in text for k in ("arbutus", "notholithocarpus", "umbellularia", "madrone", "tanoak", "bay laurel")):
            sig["madrone_tanoak"] += cnt
        if any(k in text for k in ("arctostaphylos", "ceanothus", "adenostoma", "baccharis", "artemisia", "manzanita", "chamise", "sagebrush")):
            sig["chaparral"] += cnt
        if any(k in text for k in ("polystichum", "pteridium", "woodwardia", "oxalis", "fern", "redwood sorrel")):
            sig["fern"] += cnt
        if "eucalyptus" in text:
            sig["eucalyptus"] += cnt
    sig["top"] = [
        {"name": sp["common"] or sp["scientific"], "scientific": sp["scientific"], "count": sp["count"]}
        for sp in species[:8]
    ]
    return sig


# @sec: Deterministic LANDFIRE EVT ecological family classifier
def _evt_family(row: dict) -> str:
    """Map one LF2025_EVT.csv row into a clean California ecological biome family."""
    name = (row.get("EVT_NAME") or "").lower()
    phys = (row.get("EVT_PHYS") or "").lower()
    lf = (row.get("EVT_LF") or "").lower()
    gp = (row.get("EVT_GP_N") or "").lower()

    if "developed" in phys or "urban" in name or "developed" in lf:
        return "urban"
    if "water" in phys or "open water" in name:
        return "water"
    if "barren" in phys or "quarry" in phys or "rock" in name or "cliff" in name or "dune" in name:
        return "barren"
    if "riparian" in name or "riparian" in phys or "riparian" in gp or "wetland" in name or "sycamore" in name:
        return "riparian"
    if "redwood" in name or "sequoia" in name:
        return "redwood"
    if "mixed evergreen" in name:
        return "mixed_evergreen"
    if "chaparral" in name or "chaparral" in gp:
        return "chaparral"
    if "coastal scrub" in name or "coastal scrub" in gp or "sage" in name:
        return "coastal_scrub"
    if "desert" in name or "creosote" in name or "joshua" in name:
        return "desert"
    if "conifer-hardwood" in phys or ("mixed" in name and ("pine" in name or "conifer" in name) and "oak" in name):
        return "conifer_hardwood"
    if "conifer" in phys or "pine" in name or "fir" in name or "cypress" in name or "spruce" in name or "juniper" in name:
        return "conifer"
    if "oak" in name or "hardwood" in phys or "woodland" in name:
        return "oak"
    if "shrub" in phys or lf == "shrub":
        return "chaparral"
    if "grass" in phys or "herb" in phys or lf == "herb" or "meadow" in name or "agricultural" in phys:
        return "grassland"
    return "oak"


def load_evt_table(csv_path: Path) -> dict[int, tuple[str, str]]:
    """Return {evt_code: (biome_family, evt_name)} from LF2025_EVT.csv."""
    out: dict[int, tuple[str, str]] = {}
    with open(csv_path, encoding="utf-8", errors="ignore") as f:
        for row in csv.DictReader(f):
            val = row.get("VALUE", "")
            if not val or not val.lstrip("-").isdigit():
                continue
            out[int(val)] = (_evt_family(row), row.get("EVT_NAME", ""))
    return out


class BiomeSampler:
    """Deterministic biome family & NAIP canopy RGB sampler for any local scene (x, y) coordinates."""

    def __init__(self, evt_tif: Path, evt_csv: Path, naip_jpg: Path, frame: dict):
        """Load cached LANDFIRE EVT GeoTIFF and aerial RGB mosaic for the track frame."""
        self.x0 = float(frame["x0"])
        self.y0 = float(frame["y0"])
        self.w_m = (int(frame["nx"]) - 1) * float(frame["cell"])
        self.h_m = (int(frame["ny"]) - 1) * float(frame["cell"])
        self.table = load_evt_table(evt_csv)
        with rasterio.open(evt_tif) as ds:
            self.evt = ds.read(1)
            self.crs = ds.crs
            self.evt_h, self.evt_w = self.evt.shape
        im = Image.open(naip_jpg).convert("RGB")
        self.rgb = np.asarray(im, dtype=np.float32) / 255.0
        self.rgb_h, self.rgb_w = self.rgb.shape[:2]

    def family_at(self, lx: np.ndarray, ly: np.ndarray) -> list[str]:
        """Return ecological family string at local (east, north) coordinates."""
        lx = np.asarray(lx, dtype=np.float64)
        ly = np.asarray(ly, dtype=np.float64)
        col = np.clip((lx / self.w_m * self.evt_w).astype(np.int32), 0, self.evt_w - 1)
        row = np.clip(((1.0 - ly / self.h_m) * self.evt_h).astype(np.int32), 0, self.evt_h - 1)
        codes = self.evt[row, col]
        return [self.table.get(int(c), ("oak", ""))[0] for c in codes]

    def sample_canopy_srgb(
        self,
        lx: np.ndarray,
        ly: np.ndarray,
        radii: np.ndarray,
        families: list[str],
    ) -> np.ndarray:
        """Sample sunlit NAIP crown RGB (sRGB 0..1) per tree, guarding against road/roof outliers."""
        n = len(lx)
        out = np.zeros((n, 3), dtype=np.float32)
        if n == 0:
            return out
        px_per_m_x = self.rgb_w / max(self.w_m, 1.0)
        px_per_m_y = self.rgb_h / max(self.h_m, 1.0)
        cx = np.clip((lx / self.w_m * self.rgb_w), 0, self.rgb_w - 1)
        cy = np.clip(((1.0 - ly / self.h_m) * self.rgb_h), 0, self.rgb_h - 1)

        # Sample center + 4 sunlit crown offsets (~0.45 * radius) and take bright vegetated pixel median
        offs = [(0.0, 0.0), (0.45, -0.35), (-0.45, -0.35), (0.0, -0.5), (0.35, 0.35)]
        samps = np.zeros((len(offs), n, 3), dtype=np.float32)
        for k, (ox, oy) in enumerate(offs):
            sx = np.clip(np.rint(cx + ox * radii * px_per_m_x).astype(np.int32), 0, self.rgb_w - 1)
            sy = np.clip(np.rint(cy + oy * radii * px_per_m_y).astype(np.int32), 0, self.rgb_h - 1)
            samps[k] = self.rgb[sy, sx]

        # Pick the 70th-percentile luminance sample per tree to avoid deep dark crown self-shadow
        lum = 0.2126 * samps[:, :, 0] + 0.7152 * samps[:, :, 1] + 0.0722 * samps[:, :, 2]
        order = np.argsort(lum, axis=0)
        pick = order[min(len(offs) - 1, 3)]  # 4th brightest of 5 samples (sunlit canopy top)
        idx = np.arange(n)
        raw = samps[pick, idx]

        # Blend toward natural biome foliage if sample looks like bright concrete/roof or pure black shadow
        for i in range(n):
            fam = families[i]
            fb = np.array(BIOME_LEAF_SRGB.get(fam, BIOME_LEAF_SRGB["oak"]), dtype=np.float32)
            r, g, b = float(raw[i, 0]), float(raw[i, 1]), float(raw[i, 2])
            l = 0.2126 * r + 0.7152 * g + 0.0722 * b
            # Reject neutral bright roofs/asphalt or deep shadows
            sat = max(r, g, b) - min(r, g, b)
            is_roof = l > 0.62 or (sat < 0.04 and l > 0.36)
            is_dark = l < 0.08
            if is_roof or is_dark or b > max(r, g) + 0.05:
                c = fb
            else:
                # Subtle lift + slight biome anchor (75% measured NAIP + 25% biome prior) so leaves read rich under sun+fog
                c = 0.75 * np.array([r, g, b], dtype=np.float32) + 0.25 * fb
                # Ensure foliage doesn't get washed out or muddy dark
                l2 = float(0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2])
                if l2 < 0.16:
                    c = c * (0.18 / max(l2, 1e-4))
                elif l2 > 0.44:
                    c = c * (0.42 / l2)
            out[i] = np.clip(c, 0.04, 0.85)
        return out

    def near_palms(self, lx: np.ndarray, ly: np.ndarray, palms: list[list[float]]) -> np.ndarray:
        """Whether a palm was recorded within PALM_NEAR of each place (local east, north)."""
        if not palms:
            return np.zeros(len(lx), dtype=bool)
        ex, ny = transform_coords("EPSG:4326", self.crs, [p[1] for p in palms], [p[0] for p in palms])
        at = np.column_stack([np.asarray(ex) - self.x0, np.asarray(ny) - self.y0])
        return cKDTree(at).query(np.column_stack([lx, ly]))[0] <= PALM_NEAR

    def classify_trees(
        self,
        lx: np.ndarray,
        ly: np.ndarray,
        h: np.ndarray,
        r: np.ndarray,
        foot: np.ndarray,
        taper: np.ndarray,
        *,
        inat_signals: dict | None = None,
    ) -> tuple[np.ndarray, np.ndarray, list[str]]:
        """Deterministically assign KINDS index (u1) and NAIP foliage sRGB (Nx3 u1) per tree."""
        fams = self.family_at(lx, ly)
        srgb = self.sample_canopy_srgb(lx, ly, r, fams)
        has_rw = bool((inat_signals or {}).get("redwood", 0) >= 3)
        palm_ok = self.near_palms(lx, ly, (inat_signals or {}).get("palms") or [])
        n = len(lx)
        kinds = np.zeros(n, dtype=np.uint8)
        for i in range(n):
            fam = fams[i]
            hi = float(h[i])
            ri = float(r[i])
            fi = float(foot[i])
            ti = float(taper[i])
            slim = hi / max(ri, 0.5)
            # Deterministic hash 0..1 from position (matches trees.js spirit)
            hv = ((int(round(lx[i] * 2)) * 2654435761 ^ int(round(ly[i] * 2)) * 2246822519) & 0xFFFF) / 65536.0

            # Low, ground-hugging vegetation -> California chaparral/scrub (never tall lollipop trees!)
            if hi < 3.4 or (hi < 5.0 and fi < 0.14 and fam in ("chaparral", "coastal_scrub", "grassland", "desert", "barren")):
                kinds[i] = KIND_ID["chaparral"]
                continue

            if fam == "redwood":
                if hi >= 11.0:
                    kinds[i] = KIND_ID["redwood"] if hv < 0.84 else (KIND_ID["conifer"] if hv < 0.95 else KIND_ID["oak"])
                elif hi >= 5.5:
                    kinds[i] = KIND_ID["redwood"] if hv < 0.62 else (KIND_ID["conifer"] if hv < 0.82 else KIND_ID["oak"])
                else:
                    kinds[i] = KIND_ID["conifer"] if hv < 0.40 else (KIND_ID["oak"] if hv < 0.72 else KIND_ID["chaparral"])
            elif fam == "mixed_evergreen":
                if hi >= 12.0:
                    if has_rw and hv < 0.68:
                        kinds[i] = KIND_ID["redwood"]
                    else:
                        kinds[i] = KIND_ID["conifer"] if hv < 0.86 else KIND_ID["oak"]
                elif hi >= 6.5:
                    if has_rw and hv < 0.42:
                        kinds[i] = KIND_ID["redwood"]
                    else:
                        kinds[i] = KIND_ID["conifer"] if hv < 0.65 else KIND_ID["oak"]
                else:
                    kinds[i] = KIND_ID["oak"] if hv < 0.55 else KIND_ID["chaparral"]
            elif fam in ("chaparral", "coastal_scrub", "desert", "barren"):
                if hi < 5.5 or fi < 0.18:
                    kinds[i] = KIND_ID["chaparral"]
                elif slim > 3.6 and ti < 0.55:
                    kinds[i] = KIND_ID["foothill_pine"]
                else:
                    kinds[i] = KIND_ID["oak"]
            elif fam == "conifer":
                if has_rw and hi >= 18.0 and hv < 0.45:
                    kinds[i] = KIND_ID["redwood"]
                elif hi > 16.0 and slim > 3.2:
                    kinds[i] = KIND_ID["conifer"]
                elif slim > 2.8 or ti < 0.55:
                    kinds[i] = KIND_ID["foothill_pine"] if hv < 0.65 else KIND_ID["conifer"]
                else:
                    kinds[i] = KIND_ID["oak"] if hv < 0.35 else KIND_ID["foothill_pine"]
            elif fam == "conifer_hardwood":
                if slim > 3.2 or (hi > 15.0 and ti < 0.58):
                    kinds[i] = KIND_ID["foothill_pine"] if hi < 22.0 else KIND_ID["conifer"]
                else:
                    kinds[i] = KIND_ID["oak"]
            elif fam == "oak":
                if slim > 3.8 and hi > 12.0:
                    kinds[i] = KIND_ID["foothill_pine"]
                elif hi < 4.5 and fi < 0.18:
                    kinds[i] = KIND_ID["chaparral"]
                else:
                    kinds[i] = KIND_ID["oak"] if hv < 0.85 else KIND_ID["airy"]
            elif fam == "riparian":
                if has_rw and hi >= 16.0 and hv < 0.50:
                    kinds[i] = KIND_ID["redwood"]
                elif hi < 4.5 and fi < 0.15:
                    kinds[i] = KIND_ID["chaparral"]
                else:
                    kinds[i] = KIND_ID["airy"] if hv < 0.6 else KIND_ID["oak"]
            elif fam == "grassland":
                if hi < 4.8 and fi < 0.18:
                    kinds[i] = KIND_ID["chaparral"]
                elif slim > 3.7 and hi > 11.0:
                    kinds[i] = KIND_ID["foothill_pine"]
                else:
                    kinds[i] = KIND_ID["oak"]
            elif fam == "urban":
                if has_rw and hi >= 18.0 and hv < 0.45:
                    kinds[i] = KIND_ID["redwood"]
                elif palm_ok[i] and slim > 4.8 and hi > 8.0 and hv < 0.30:
                    kinds[i] = KIND_ID["palm"]
                elif slim > 4.2:
                    kinds[i] = KIND_ID["column"] if hv < 0.5 else KIND_ID["gum"]
                elif hi > 18.0:
                    kinds[i] = KIND_ID["gum"] if hv < 0.5 else KIND_ID["conifer"]
                elif hi < 4.2 and fi < 0.16:
                    kinds[i] = KIND_ID["bush"]
                else:
                    kinds[i] = KIND_ID["broad"] if hv < 0.55 else KIND_ID["oak"]
            else:
                kinds[i] = KIND_ID["oak"]

        rgb_u8 = np.clip(np.rint(srgb * 255.0), 0, 255).astype(np.uint8)
        return kinds, rgb_u8, fams

    def export_ground_albedo(self, dst_jpg: Path, *, max_dim: int = 1024) -> dict:
        """Produce a compact real-color ground albedo JPEG for game/render/city.js terrain shading."""
        im = Image.fromarray(np.clip(self.rgb * 255.0, 0, 255).astype(np.uint8))
        w, h = im.size
        if max(w, h) > max_dim:
            sc = max_dim / max(w, h)
            im = im.resize((max(64, int(round(w * sc))), max(64, int(round(h * sc)))), Image.Resampling.LANCZOS)
        # Gentle de-noise of tiny roofs/cars + slight warm saturation lift so sunlit terrain looks rich and natural
        im = im.filter(ImageFilter.GaussianBlur(radius=0.6))
        im = ImageEnhance.Color(im).enhance(1.12)
        dst_jpg.parent.mkdir(parents=True, exist_ok=True)
        im.save(dst_jpg, format="JPEG", quality=84, optimize=True)
        return {
            "file": dst_jpg.name,
            "width": im.size[0],
            "height": im.size[1],
            "bytes": dst_jpg.stat().st_size,
            "x0": 0.0,
            "z0": -self.h_m,
            "width_m": self.w_m,
            "depth_m": self.h_m,
        }

    def summary(
        self,
        *,
        route_polys: list[np.ndarray] | None = None,
        inat_signals: dict | None = None,
    ) -> dict:
        """Compute deterministic track biome summary & undergrowth style weighted toward the playable road corridor."""
        u, c = np.unique(self.evt, return_counts=True)
        counts: dict[str, int] = {}
        total = 0
        for code, cnt in zip(u.tolist(), c.tolist()):
            fam = self.table.get(int(code), ("oak", ""))[0]
            if fam == "water":
                continue
            counts[fam] = counts.get(fam, 0) + int(cnt)
            total += int(cnt)
        shares = {k: round(v / max(total, 1), 3) for k, v in sorted(counts.items(), key=lambda kv: -kv[1])}

        # When route polylines exist, weight corridor (+/- 75 m) heavily so canyon forest roads are not overruled by outer ridgetop scrub
        corr_counts: dict[str, int] = {}
        if route_polys:
            pts = np.vstack([np.asarray(p, dtype=np.float64)[:, [0, 2]] for p in route_polys if len(p)])
            if len(pts):
                step = max(1, len(pts) // 250)
                sub = pts[::step]
                offs = (-65.0, -30.0, 0.0, 30.0, 65.0)
                lx = np.concatenate([sub[:, 0] + ox for ox in offs for _ in offs])
                ly = np.concatenate([-sub[:, 1] + oy for _ in offs for oy in offs])
                for fam in self.family_at(lx, ly):
                    if fam in ("water", "urban"):
                        continue
                    corr_counts[fam] = corr_counts.get(fam, 0) + 1

        nat_frame = {k: v for k, v in counts.items() if k != "urban"}
        use_nat = corr_counts if sum(corr_counts.values()) >= 30 else nat_frame
        nat_total = max(1, sum(use_nat.values()))
        rw_share = use_nat.get("redwood", 0) / nat_total
        moist_forest = (use_nat.get("redwood", 0) + use_nat.get("mixed_evergreen", 0) + use_nat.get("conifer", 0)) / nat_total
        dry_nat = sum(use_nat.get(k, 0) for k in ("chaparral", "coastal_scrub", "grassland", "oak", "desert")) / nat_total
        inat_rw = int((inat_signals or {}).get("redwood", 0))
        dominant = "urban" if shares.get("urban", 0) > 0.72 else (max(use_nat, key=use_nat.get) if use_nat else "oak")

        # Choose authentic undergrowth & ground-floor style
        if rw_share >= 0.15 or (inat_rw >= 5 and moist_forest >= 0.35):
            if rw_share >= 0.15:
                dominant = "redwood"
            under = {
                "style": "redwood_forest",
                "grass": [0.105, 0.185, 0.060],  # redwood sorrel / forest sedge
                "scrub": [0.064, 0.175, 0.050],  # lush emerald Western sword fern
                "shrub": [0.052, 0.132, 0.046],  # evergreen huckleberry / hazelnut
                "bloom": [0.38, 0.18, 0.24],     # Pacific rhododendron
            }
        elif dry_nat >= 0.45:
            under = {
                "style": "california_dry",
                "grass": [0.34, 0.28, 0.13],   # golden dry California hillside grass (linear)
                "scrub": [0.14, 0.17, 0.09],   # dusty olive sage / chamise
                "shrub": [0.16, 0.19, 0.10],   # coastal chaparral bush
                "bloom": [0.36, 0.30, 0.12],   # golden wild buckwheat / coyote brush
            }
        else:
            under = {
                "style": "coastal_moist",
                "grass": [0.16, 0.22, 0.082],
                "scrub": [0.075, 0.185, 0.060],
                "shrub": [0.062, 0.145, 0.058],
                "bloom": [0.42, 0.26, 0.30],
            }
        out = {"families": shares, "dominant": dominant, "under": under}
        if corr_counts:
            ct = sum(corr_counts.values())
            out["corridor_families"] = {k: round(v / ct, 3) for k, v in sorted(corr_counts.items(), key=lambda kv: -kv[1])}
        if inat_signals and inat_signals.get("top"):
            out["observed_species"] = inat_signals["top"]
        return out


def export_aerial_albedo(naip_jpg: Path, dst_jpg: Path, w_m: float, h_m: float, *, max_dim: int = 1024) -> dict:
    """Produce a compact real-color ground albedo JPEG from an aerial mosaic without requiring LANDFIRE EVT."""
    im = Image.open(naip_jpg).convert("RGB")
    w, h = im.size
    if max(w, h) > max_dim:
        sc = max_dim / max(w, h)
        im = im.resize((max(64, int(round(w * sc))), max(64, int(round(h * sc)))), Image.Resampling.LANCZOS)
    im = im.filter(ImageFilter.GaussianBlur(radius=0.6))
    im = ImageEnhance.Color(im).enhance(1.12)
    dst_jpg.parent.mkdir(parents=True, exist_ok=True)
    im.save(dst_jpg, format="JPEG", quality=84, optimize=True)
    return {
        "file": dst_jpg.name,
        "width": im.size[0],
        "height": im.size[1],
        "bytes": dst_jpg.stat().st_size,
        "x0": 0.0,
        "z0": -h_m,
        "width_m": w_m,
        "depth_m": h_m,
    }


def fallback_biome_summary(lat: float, *, inat_signals: dict | None = None) -> dict:
    """Return a clean global biome fallback enhanced by iNaturalist species observations when LANDFIRE EVT is unavailable."""
    sig = inat_signals or {}
    if sig.get("redwood", 0) >= 3:
        out = {
            "families": {"redwood": 0.7, "conifer": 0.3},
            "dominant": "redwood",
            "under": {
                "style": "redwood_forest",
                "grass": [0.105, 0.185, 0.060],
                "scrub": [0.064, 0.175, 0.050],
                "shrub": [0.052, 0.132, 0.046],
                "bloom": [0.38, 0.18, 0.24],
            },
        }
    else:
        moist = (sig.get("conifer", 0) + sig.get("fern", 0) > sig.get("chaparral", 0) * 1.4) or abs(lat) >= 38.0
        dry = not moist
        out = {
            "families": {"woodland": 0.6, "grassland": 0.4},
            "dominant": "oak" if dry else "conifer",
            "under": {
                "style": "california_dry" if dry else "coastal_moist",
                "grass": [0.34, 0.28, 0.13] if dry else [0.16, 0.22, 0.082],
                "scrub": [0.14, 0.17, 0.09] if dry else [0.075, 0.185, 0.060],
                "shrub": [0.16, 0.19, 0.10] if dry else [0.062, 0.145, 0.058],
                "bloom": [0.36, 0.30, 0.12] if dry else [0.42, 0.26, 0.30],
            },
        }
    if sig.get("top"):
        out["observed_species"] = sig["top"]
    return out


def build_biome(
    spec_path: Path,
    *,
    track_dir: Path | None = None,
    fetch_only: bool = False,
    force: bool = False,
    log: Callable[[str], None] = print,
) -> dict:
    """Fetch and process aerial imagery, iNaturalist species reports, and optional LANDFIRE EVT worldwide."""
    spec = load_track_spec(spec_path)
    tid = spec["track"]["id"]
    frame = compute_frame(spec)
    raw_tracks = Path(data_dir()) / "raw" / "tracks"
    evt_tif = raw_tracks / f"{tid}_evt.tif"
    naip_jpg = raw_tracks / f"{tid}_naip.jpg"
    inat_json = raw_tracks / f"{tid}_inat.json"

    evt_ok = False
    try:
        evt_csv = ensure_evt_csv(raw_tracks, download=True, log=log)
        fetch_evt_raster(frame, evt_tif, force=force, log=log)
        with rasterio.open(evt_tif) as ds:
            arr = ds.read(1)
            evt_ok = bool((arr > 0).any())
    except Exception as ex:
        log(f"[{tid}] LANDFIRE EVT unavailable ({ex}); using global aerial + biome fallback")
        evt_csv = None

    inat_signals: dict = {}
    try:
        inat_data = fetch_inat_species(frame["bbox"], inat_json, force=force, log=log)
        inat_signals = parse_inat_signals(inat_data)
    except Exception as ex:
        log(f"[{tid}] iNaturalist species report unavailable ({ex}); continuing without it")

    fetch_naip_mosaic(frame, naip_jpg, force=force, log=log)
    if fetch_only:
        return {
            "id": tid,
            "evt_tif": str(evt_tif) if evt_ok else None,
            "naip_jpg": str(naip_jpg),
            "inat_json": str(inat_json) if inat_json.exists() else None,
        }

    out_dir = track_dir or (REPO_ROOT / "site" / "v3" / "game" / "tracks" / tid)
    out_dir.mkdir(parents=True, exist_ok=True)
    route_polys: list[np.ndarray] | None = None
    routes_p = out_dir / "routes.json"
    if routes_p.exists():
        try:
            rj = json.loads(routes_p.read_text(encoding="utf-8"))
            route_polys = [np.asarray(r["poly"], dtype=np.float64) for r in rj.get("routes", []) if r.get("poly")]
        except Exception:
            route_polys = None

    if evt_ok and evt_csv is not None:
        sampler = BiomeSampler(evt_tif, evt_csv, naip_jpg, frame)
        albedo = sampler.export_ground_albedo(out_dir / "ground_albedo.jpg")
        summ = sampler.summary(route_polys=route_polys, inat_signals=inat_signals)
    else:
        w_m = (int(frame["nx"]) - 1) * float(frame["cell"])
        h_m = (int(frame["ny"]) - 1) * float(frame["cell"])
        albedo = export_aerial_albedo(naip_jpg, out_dir / "ground_albedo.jpg", w_m, h_m)
        summ = fallback_biome_summary(frame["lat"], inat_signals=inat_signals)

    record_p = naip_jpg.with_suffix(".json")  # the download's own record of where the photo is from: only a photo with a known source may be published
    if record_p.exists():
        albedo["source"] = json.loads(record_p.read_text(encoding="utf-8")).get("source", "")
    info = {"albedo": albedo, "biome": summ}
    # Merge biome & albedo metadata into track meta.json if present
    meta_p = out_dir / "meta.json"
    if meta_p.exists():
        meta = json.loads(meta_p.read_text(encoding="utf-8"))
        meta["ground_albedo"] = albedo
        meta["biome"] = summ
        meta_p.write_text(json.dumps(meta, indent=1), encoding="utf-8")
    log(f"[{tid}] biome={summ['dominant']} ({summ['under']['style']}) {summ.get('corridor_families') or summ['families']}, ground_albedo.jpg={albedo['bytes'] / 1024:.1f} KB")
    return info


def main(argv: list[str] | None = None) -> int:
    """CLI entry point for fetching LANDFIRE EVT + NAIP aerial imagery and building ground_albedo.jpg."""
    ap = argparse.ArgumentParser(description="Fetch LANDFIRE LF2025 EVT + NAIP aerial imagery for a California track.")
    ap.add_argument("spec", help="Path to track .toml spec")
    ap.add_argument("--out", type=Path, default=None, help="Track output directory")
    ap.add_argument("--fetch-only", action="store_true", help="Only download and cache EVT + NAIP rasters")
    ap.add_argument("--force", action="store_true", help="Re-download even if cached")
    args = ap.parse_args(argv)
    build_biome(Path(args.spec), track_dir=args.out, fetch_only=args.fetch_only, force=args.force)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
