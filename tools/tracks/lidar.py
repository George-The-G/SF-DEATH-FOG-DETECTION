"""Generalized California USGS 3DEP EPT LiDAR fetcher & SF-parity Laser City compressor.

Builds phone-friendly compressed Laser City layers (ground, trees, buildings + landmark domes)
from free public USGS 3DEP EPT point clouds (`s3://usgs-lidar-public/`) for any California track.

Two-phase CLI (sandbox-friendly):
  1. Fetch corridor EPT tiles once to `data/raw/tracks/<id>_lidar/`:
       python tools/tracks/lidar.py site/v3/game/tracks/mt-hamilton/source/level.toml --fetch-only
  2. Compress cached tiles offline into `site/v3/game/tracks/<id>/{trees.bin,city.bin,laser.json}`
     plus `data/raw/tracks/<id>_lidar/ground.npz` (consumed automatically by `build_track.py`):
       python tools/tracks/lidar.py site/v3/game/tracks/mt-hamilton/source/level.toml
"""
from __future__ import annotations

import argparse
import concurrent.futures as cf
import gzip
import json
import math
import os
import struct
import sys
import time
import urllib.request
from pathlib import Path
from typing import Callable

import numpy as np
import shapely
from pyproj import Transformer
from scipy import ndimage as nd

REPO_ROOT = Path(__file__).resolve().parents[2]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))
PC_DIR = REPO_ROOT / "spikes" / "pointcloud"

from microclimate.paths import data_dir  # noqa: E402
from tools.tracks.build_track import load_track_spec  # noqa: E402
from tools.tracks.pavement import depth_for  # noqa: E402
from tools.tracks.osm import extract_osm_buildings  # noqa: E402
from tools.tracks.shapes import snap  # noqa: E402

CATALOG_URL = "https://raw.githubusercontent.com/hobuinc/usgs-lidar/master/boundaries/resources.geojson"
UA = {"User-Agent": "generic-ept-client/1.0"}
SQ = 500  # m: square size matching site/v3/city/laser.js (500 m squares)
CELL = 0.5  # m: raster resolution for corridor tree/building fitting
WOODS_SPACING = 2.4  # m: distance between the points kept for woods and terrain; around buildings half of it
GROUND_CELL = 5.0  # m: cached LiDAR bare-earth mosaic cell size for build_track.py


# @sec: EPT discovery and octree fetching
def _http_get(url: str, timeout: int = 60) -> bytes:
    """Download bytes from url with exponential backoff retries."""
    req = urllib.request.Request(url, headers=UA)
    for k in range(4):
        try:
            with urllib.request.urlopen(req, timeout=timeout) as r:
                return r.read()
        except OSError:
            if k == 3:
                raise
            time.sleep(2 ** k)
    raise RuntimeError(f"Failed to fetch {url}")


def ensure_ept_catalog(raw_tracks: Path, *, download: bool = True, log: Callable[[str], None] = print) -> Path:
    """Locate or download the Hobu USGS 3DEP EPT boundary catalog GeoJSON."""
    raw_tracks.mkdir(parents=True, exist_ok=True)
    p = raw_tracks / "usgs_ept_catalog.geojson"
    if not p.exists():
        if not download:
            raise FileNotFoundError(f"Missing EPT catalog {p}; run with --fetch-only first")
        log(f"downloading USGS 3DEP EPT catalog from {CATALOG_URL} ...")
        tmp = p.with_suffix(".geojson.part")
        tmp.write_bytes(_http_get(CATALOG_URL, timeout=60))
        tmp.replace(p)
        log(f"saved {p} ({p.stat().st_size / (1 << 20):.1f} MB)")
    return p


def discover_ept(
    route_lonlat: list[tuple[float, float]],
    raw_tracks: Path,
    *,
    download: bool = True,
    log: Callable[[str], None] = print,
) -> dict:
    """Find the best public USGS 3DEP EPT dataset covering a WGS84 route polyline."""
    cat_path = ensure_ept_catalog(raw_tracks, download=download, log=log)
    gj = json.loads(cat_path.read_text(encoding="utf-8"))
    line = shapely.LineString(route_lonlat)
    cands = []
    for f in gj.get("features", []):
        props = f.get("properties", {})
        url = props.get("url", "")
        if not url:
            continue
        geom = shapely.geometry.shape(f["geometry"])
        if not geom.intersects(line):
            continue
        cov = geom.intersection(line).length / max(line.length, 1e-9)
        cnt = int(props.get("count") or 0)
        name = props.get("name", "")
        # Prefer highest coverage, then newest 4-digit year in name, then point count
        yr = 0
        for tok in name.replace("-", "_").split("_"):
            if len(tok) == 4 and tok.isdigit():
                yr = max(yr, int(tok))
            elif len(tok) == 3 and tok.startswith("B") and tok[1:].isdigit():
                yr = max(yr, 2000 + int(tok[1:]))
        cands.append((round(cov, 3), yr, cnt, name, url.rsplit("/ept.json", 1)[0]))
    if not cands:
        raise RuntimeError("No public USGS 3DEP EPT dataset intersects this track corridor")
    cands.sort(reverse=True)
    cov, yr, cnt, name, base = cands[0]
    log(f"selected USGS 3DEP EPT: {name} (coverage {cov * 100:.1f}%, {cnt:,} pts, {base})")
    return {"name": name, "base": base, "coverage": cov, "points": cnt}


def node_box(root: list[float], key: tuple[int, int, int, int]) -> tuple[float, float, float, float]:
    """Return horizontal bounds (minx, miny, maxx, maxy) of an EPT octree node in EPSG:3857."""
    d, x, y, _ = key
    s = (root[3] - root[0]) / (2 ** d)
    return root[0] + x * s, root[1] + y * s, root[0] + (x + 1) * s, root[1] + (y + 1) * s


def corridor_squares(
    routes_json: dict,
    buffer_m: float = 250.0,
) -> list[tuple[int, int]]:
    """Return sorted 500 m local squares (sx, sy) within buffer_m of any track route polyline."""
    sqs: set[tuple[int, int]] = set()
    step = int(max(1, math.ceil(buffer_m / SQ)))
    for r in routes_json.get("routes", []):
        pts = r.get("poly", [])
        if not pts:
            continue
        arr = np.asarray(pts, dtype=np.float64)
        xs = arr[:, 0]
        ys = -arr[:, 2]  # local north = -scene_z
        for x, y in zip(xs, ys):
            for dx in (-buffer_m, 0.0, buffer_m):
                for dy in (-buffer_m, 0.0, buffer_m):
                    sqs.add((int(math.floor((x + dx) / SQ)) * SQ, int(math.floor((y + dy) / SQ)) * SQ))
    return sorted(sqs)


def _walk_ept_squares(
    base_url: str,
    root: list[float],
    sq_boxes_3857: list[tuple[float, float, float, float, int]],
    *,
    workers: int = 16,
) -> dict[str, int]:
    """Walk EPT hierarchy returning {node_key: point_count} for nodes hitting any (minx,miny,maxx,maxy,maxd)."""
    boxes = np.asarray([[b[0], b[1], b[2], b[3]] for b in sq_boxes_3857], dtype=np.float64)
    maxds = np.asarray([b[4] for b in sq_boxes_3857], dtype=np.int32)
    want_lo = boxes[:, :2].min(0)
    want_hi = boxes[:, 2:].max(0)

    def hits_any(nb: tuple[float, float, float, float], depth: int) -> tuple[bool, bool]:
        if nb[2] < want_lo[0] or nb[0] > want_hi[0] or nb[3] < want_lo[1] or nb[1] > want_hi[1]:
            return False, False
        m = (boxes[:, 2] >= nb[0]) & (boxes[:, 0] <= nb[2]) & (boxes[:, 3] >= nb[1]) & (boxes[:, 1] <= nb[3])
        if not m.any():
            return False, False
        dlim = int(maxds[m].max())
        return depth <= dlim, depth < dlim

    out: dict[str, int] = {}
    pages = ["0-0-0-0"]
    with cf.ThreadPoolExecutor(workers) as pool:
        while pages:
            nxt: list[str] = []
            for h in pool.map(lambda p: json.loads(_http_get(f"{base_url}/ept-hierarchy/{p}.json")), pages):
                for k, n in h.items():
                    parts = tuple(map(int, k.split("-")))
                    depth = parts[0]
                    nb = node_box(root, parts)
                    keep, descend = hits_any(nb, depth)
                    if not keep and not descend:
                        continue
                    if n == -1:
                        if descend or keep:
                            nxt.append(k)
                    elif n > 0 and keep:
                        out[k] = int(n)
            pages = nxt
    return out


def fetch_corridor_lidar(
    track_dir: Path,
    lidar_dir: Path,
    *,
    ept_url: str | None = None,
    buffer_m: float = 250.0,
    spacing_m: float = WOODS_SPACING,
    maxdepth: int | None = None,
    building_depth: int | None = None,
    osm_path: Path | None = None,
    workers: int = 16,
    log: Callable[[str], None] = print,
) -> dict:
    """Fetch EPT hierarchy and corridor .laz tiles into lidar_dir, reusing already-cached tiles."""
    meta = json.loads((track_dir / "meta.json").read_text(encoding="utf-8"))
    routes = json.loads((track_dir / "routes.json").read_text(encoding="utf-8"))
    epsg = int(str(meta["crs"]).split(":")[-1])
    x0, y0 = float(meta["x0"]), float(meta["y0"])
    to_ll = Transformer.from_crs(epsg, 4326, always_xy=True)
    to_3857 = Transformer.from_crs(epsg, 3857, always_xy=True)

    # Pick EPT source automatically if not specified
    lidar_dir.mkdir(parents=True, exist_ok=True)
    src_file = lidar_dir / "source.json"
    if ept_url:
        src = {"name": ept_url.rstrip("/").split("/")[-1], "base": ept_url.rstrip("/"), "coverage": 1.0, "points": 0}
    elif src_file.exists():
        src = json.loads(src_file.read_text(encoding="utf-8"))
    else:
        r0 = max(routes["routes"], key=lambda r: r.get("length", 0))
        arr = np.asarray(r0["poly"], dtype=np.float64)
        step = max(1, len(arr) // 200)
        lons, lats = to_ll.transform(x0 + arr[::step, 0], y0 - arr[::step, 2])
        src = discover_ept(list(zip(lons.tolist(), lats.tolist())), lidar_dir.parent, download=True, log=log)
    src_file.write_text(json.dumps(src, indent=2), encoding="utf-8")

    # Fetch & cache ept.json
    ept_file = lidar_dir / "ept.json"
    if ept_file.exists():
        ept = json.loads(ept_file.read_text(encoding="utf-8"))
    else:
        ept = json.loads(_http_get(f"{src['base']}/ept.json"))
        ept_file.write_text(json.dumps(ept), encoding="utf-8")
    root = ept["bounds"]
    # The same depth is 1 m between points in one survey and 6 m in another: go by the distance, not by the depth
    if maxdepth is None:
        maxdepth = depth_for(root[3] - root[0], ept["span"], spacing_m)
    if building_depth is None:
        building_depth = maxdepth + 1

    # Determine corridor squares and which squares contain OSM buildings (get higher building_depth)
    sqs = corridor_squares(routes, buffer_m=buffer_m)
    bld_sqs: set[tuple[int, int]] = set()
    if osm_path and osm_path.exists():
        osm = json.loads(osm_path.read_text(encoding="utf-8"))
        polys, _ = extract_osm_buildings(osm, epsg, x0, y0)
        for p in polys:
            cx, cz = p.centroid.x, p.centroid.y
            bld_sqs.add((int(math.floor(cx / SQ)) * SQ, int(math.floor((-cz) / SQ)) * SQ))

    sq_boxes_3857 = []
    for sx, sy in sqs:
        cs = [to_3857.transform(x0 + x, y0 + y) for x in (sx - 12, sx + SQ + 12) for y in (sy - 12, sy + SQ + 12)]
        dlim = building_depth if (sx, sy) in bld_sqs else maxdepth
        sq_boxes_3857.append((min(p[0] for p in cs), min(p[1] for p in cs), max(p[0] for p in cs), max(p[1] for p in cs), dlim))

    t0 = time.time()
    log(f"walking EPT hierarchy for {len(sqs)} squares ({len(bld_sqs & set(sqs))} with buildings, depth {maxdepth}/{building_depth}) ...")
    nodes = _walk_ept_squares(src["base"], root, sq_boxes_3857, workers=workers)
    (lidar_dir / "nodes.json").write_text(json.dumps(nodes), encoding="utf-8")
    (lidar_dir / "squares.json").write_text(json.dumps(sqs), encoding="utf-8")

    tiles_dir = lidar_dir / "tiles"
    tiles_dir.mkdir(exist_ok=True)
    todo = [k for k in nodes if not (tiles_dir / f"{k}.laz").exists()]
    log(f"corridor needs {len(nodes)} EPT nodes ({sum(nodes.values()) / 1e6:.1f} M pts); downloading {len(todo)} missing .laz tiles ...")
    dl_bytes = [0]

    def grab(k: str) -> None:
        raw = _http_get(f"{src['base']}/ept-data/{k}.laz", timeout=90)
        dl_bytes[0] += len(raw)
        dst = tiles_dir / f"{k}.laz"
        tmp = dst.with_suffix(f".{os.getpid()}.part")
        tmp.write_bytes(raw)
        try:
            tmp.replace(dst)
        except PermissionError:
            tmp.unlink(missing_ok=True)

    if todo:
        with cf.ThreadPoolExecutor(workers) as pool:
            done = 0
            for _ in pool.map(grab, todo):
                done += 1
                if done % 100 == 0 or done == len(todo):
                    log(f"  fetched {done}/{len(todo)} tiles ({dl_bytes[0] / (1 << 20):.1f} MB, {time.time() - t0:.0f}s)")
    return {"source": src, "squares": len(sqs), "nodes": len(nodes), "downloaded_mb": round(dl_bytes[0] / (1 << 20), 2)}


# @sec: Local rasterization and SF-parity Laser City compression
def _rasterize_square(
    xyz: np.ndarray,
    att: np.ndarray,
    box: tuple[float, float, float, float],
    cell: float = CELL,
) -> dict:
    """Convert local (x, y, z) points & (cls, ret, nret) into SF-style 0.5 m rasters."""
    n = int(round((box[2] - box[0]) / cell))
    ok = (att[:, 0] != 7) & (att[:, 0] != 18) & np.isfinite(xyz[:, 2])
    xyz, att = xyz[ok], att[ok]
    i = np.clip(((xyz[:, 0] - box[0]) / cell).astype(np.int32), 0, n - 1)
    j = np.clip(((xyz[:, 1] - box[1]) / cell).astype(np.int32), 0, n - 1)
    c, h = i * n + j, xyz[:, 2]

    def fill(a: np.ndarray) -> np.ndarray:
        bad = ~np.isfinite(a)
        if not bad.any():
            return a
        if bad.all():
            return np.zeros_like(a)
        idx = nd.distance_transform_edt(bad, return_distances=False, return_indices=True)
        return a[tuple(idx)]

    def grid(mask: np.ndarray, how) -> np.ndarray:
        g = np.full(n * n, -np.inf if how is np.maximum else np.inf, dtype=np.float32)
        if mask.any():
            how.at(g, c[mask], h[mask])
        g[~np.isfinite(g)] = np.nan
        return g.reshape(n, n)

    gnd_mask = att[:, 0] == 2
    gnd_raw = grid(gnd_mask, np.minimum)
    if not np.isfinite(gnd_raw).any():
        gnd_raw = grid(np.ones(len(h), dtype=bool), np.minimum)
    seen_gnd = np.isfinite(gnd_raw)
    gnd = nd.gaussian_filter(fill(gnd_raw), 1.5).astype(np.float32)

    top_raw = grid(att[:, 1] == 1, np.maximum)
    if not np.isfinite(top_raw).any():
        top_raw = grid(np.ones(len(h), dtype=bool), np.maximum)
    top = fill(top_raw).astype(np.float32)

    # Lowest non-ground canopy return per cell -> measures real crown base height (foot ratio)
    gnd_at_pt = gnd[i, j]
    can_mask = (att[:, 0] != 2) & (h > gnd_at_pt + 0.5)
    bot_raw = grid(can_mask, np.minimum)
    bot_canopy = np.where(np.isfinite(bot_raw), bot_raw, gnd).astype(np.float32)

    last_mask = att[:, 1] == att[:, 2]
    solid_raw = grid(last_mask, np.maximum)
    solid = fill(solid_raw).astype(np.float32)
    solid = np.maximum(solid, np.minimum(nd.grey_closing(solid, 5), top + 0.5))

    tot = np.bincount(c, minlength=n * n).reshape(n, n)
    # Include unclassified (class 1) returns >0.65m above bare earth so single-return SoCal chaparral is captured
    veg = (att[:, 2] > 1) | np.isin(att[:, 0], [3, 4, 5]) | ((att[:, 0] == 1) & (h > gnd_at_pt + 0.65))
    veg_cnt = np.bincount(c, veg.astype(np.float32), minlength=n * n).reshape(n, n)
    leaf = (nd.uniform_filter(veg_cnt, 5) / np.maximum(nd.uniform_filter(tot.astype(np.float32), 5), 1e-3)).astype(np.float32)
    # Roofs go by the split pulses alone, as in San Francisco: some surveys leave every roof unclassified, others call it vegetation, and a leafy cell counts only a tenth in the fit
    veg_cnt = np.bincount(c, (att[:, 2] > 1).astype(np.float32), minlength=n * n).reshape(n, n)
    roof_leaf = (nd.uniform_filter(veg_cnt, 5) / np.maximum(nd.uniform_filter(tot.astype(np.float32), 5), 1e-3)).astype(np.float32)
    # Where a survey records few split pulses, a crown still gives itself away: its surface jumps from cell to cell, a roof's does not
    jump = (np.abs(solid - nd.median_filter(solid, 3)) > 0.3).astype(np.float32)
    roof_leaf = np.maximum(roof_leaf, nd.uniform_filter(jump, 7) * 1.5).astype(np.float32)
    deck = np.zeros((n, n), dtype=bool)
    if (att[:, 0] == 17).any():
        deck_flat = np.zeros(n * n, dtype=bool)
        deck_flat[c[att[:, 0] == 17]] = True
        deck = nd.binary_closing(np.pad(deck_flat.reshape(n, n), 4), iterations=3)[4:-4, 4:-4]

    return {
        "gnd": gnd,
        "top": top,
        "bot": bot_canopy,
        "solid": solid,
        "leaf": leaf,
        "roof_leaf": roof_leaf,
        "deck": deck,
        "seen": tot > 0,
        "seen_gnd": seen_gnd,
        "box": np.asarray(box, dtype=np.float64),
        "cell": float(cell),
    }


def _detect_trees(g: dict, local_polys: list[np.ndarray]) -> np.ndarray:
    """Detect real LiDAR trees & chaparral -> Nx7 [east, north, ground, height, crown_radius, foot_ratio, taper]."""
    box, C = g["box"], g["cell"]
    top, gnd, leaf, bot = g["top"], g["gnd"], g["leaf"], g["bot"]
    n = top.shape[0]
    a = (np.arange(n) + 0.5) * C
    X, Y = np.meshgrid(box[0] + a, box[1] + a, indexing="ij")
    house = np.zeros((n, n), dtype=bool)
    for ring in local_polys:
        lo = np.clip(((ring.min(0) - box[:2]) / C).astype(int) - 1, 0, n)
        hi = np.clip(((ring.max(0) - box[:2]) / C).astype(int) + 2, 0, n)
        if lo[0] >= hi[0] or lo[1] >= hi[1]:
            continue
        s = np.s_[lo[0]:hi[0], lo[1]:hi[1]]
        poly = shapely.make_valid(shapely.Polygon(ring))
        if not poly.is_empty:
            house[s] |= shapely.contains_xy(poly, X[s], Y[s])
    if house.any():
        house = nd.binary_dilation(house, iterations=3)

    h = np.where(house | ~g["seen"], 0.0, np.maximum(0.0, top - gnd))
    sm = nd.gaussian_filter(h, 1.5)
    # Include low California chaparral/scrub (down to 1.15 m) alongside taller woodland trees
    green = (h > 1.15) & (nd.uniform_filter((leaf > 0.18).astype("f4"), 5) > 0.18)
    green = nd.binary_opening(green, iterations=1)
    peak = (sm == nd.maximum_filter(sm, 7)) & green
    lab, cnt = nd.label(peak)
    if not cnt:
        return np.zeros((0, 7), dtype=np.float32)

    own = lab[tuple(nd.distance_transform_edt(~peak, return_distances=False, return_indices=True))]
    ids = np.arange(1, cnt + 1)
    area = nd.sum(green, own, ids) * C * C
    c = np.asarray(nd.center_of_mass(green.astype("f4"), own, ids), dtype=np.float64)
    H = nd.maximum(sm * green, own, ids)
    r = np.clip(np.sqrt(area / np.pi) * 1.1, 0.9, 9.0)

    # Crown base ratio (foot): mean lowest canopy height above ground / H
    bot_h = np.where(green, np.maximum(0.0, bot - gnd), 0.0)
    mean_bot = nd.sum(bot_h, own, ids) / np.maximum(nd.sum(green, own, ids), 1.0)
    foot = np.clip((mean_bot - 0.5) / np.maximum(H, 1.0), 0.0, 0.72)

    # Crown taper: sqrt(upper crown area above 0.72*H / total crown area) -> 0.25 conical, 0.90 flat spreading oak
    h_of_own = np.zeros(cnt + 1, dtype=np.float32)
    h_of_own[1:] = H
    upper = green & (h >= 0.72 * h_of_own[own])
    upper_area = nd.sum(upper, own, ids) * C * C
    taper = np.clip(np.sqrt(upper_area / np.maximum(area, 1e-3)), 0.18, 0.98)

    keep = (area > 1.8) & (H >= 1.15) & (H <= 60.0) & np.isfinite(c[:, 0]) & np.isfinite(c[:, 1])
    if not keep.any():
        return np.zeros((0, 7), dtype=np.float32)
    c, H, r, foot, taper = c[keep], H[keep], r[keep], foot[keep], taper[keep]
    ii = np.clip(c[:, 0].astype(int), 0, n - 1)
    jj = np.clip(c[:, 1].astype(int), 0, n - 1)
    return np.column_stack([box[0] + (c[:, 0] + 0.5) * C, box[1] + (c[:, 1] + 0.5) * C, gnd[ii, jj], H, r, foot, taper]).astype(np.float32)


def _pack_trees_square(t: np.ndarray, box: tuple[float, float, float, float]) -> tuple[np.ndarray, np.ndarray]:
    """Pack Nx7 trees of one 500 m square into SF's 5-row LTR1 matrix + sorted Nx7 array in matching order."""
    if len(t) == 0:
        return np.zeros((5, 0), dtype=np.uint8), np.zeros((0, 7), dtype=np.float32)
    e = np.round((t[:, 0] - box[0]) * 2.0).astype(np.int32)
    n = np.round((t[:, 1] - box[1]) * 2.0).astype(np.int32)
    h = np.round(t[:, 3] * 2.0).astype(np.int32)
    r = np.round(t[:, 4] * 2.0).astype(np.int32)
    o = np.lexsort((e, n))
    e = e[o].clip(0, 1023)
    n = n[o].clip(0, 65535)
    h = h[o].clip(1, 255)
    r = r[o].clip(1, 63)
    dn = np.diff(n, prepend=0)
    packed = np.stack([dn & 255, dn >> 8, e & 255, (e >> 8) | (r << 2), h]).astype(np.uint8)
    return packed, t[o]


def _building_code() -> tuple:
    """fit, measure, pack and solids of spikes/pointcloud. They ask for their own modules by bare name, and both folders have a city.py: theirs goes first here, and a `city` of tools/tracks is as before afterwards."""
    import types
    sys.modules.setdefault("fast_simplification", types.ModuleType("fast_simplification"))
    ours = sys.modules.pop("city", None)
    sys.path.insert(0, str(PC_DIR))
    try:
        import fit
        import measure
        import pack
        import solids
    finally:
        sys.path.remove(str(PC_DIR))
        sys.modules.pop("city", None)
        if ours is not None:
            sys.modules["city"] = ours
    return fit, measure, pack, solids


def _fit_square_buildings(
    g: dict,
    blds: list[dict],
    *,
    fit_solids: bool = True,
    solid_over: float = 120.0,
) -> tuple[bytes, int, int]:
    """Fit SF Laser City building recipes (+ tapered dome/landmark solids) for one 500 m square."""
    from tools.tracks.shapes import rounds  # noqa: E402

    fit, measure, pc_pack, pc_solids = _building_code()

    fit.one.g = g
    C = g["cell"]
    lo = g["box"][:2]
    raw = []
    spot = {}  # building -> its window on the rasters, the heights and weights there, and the round parts found in it
    for b in blds:
        res = fit.one(b, fine=True)
        if res is None:
            continue
        r = b["ring"]
        i0, j0 = (max(0, int(math.floor((r[:, k].min() - lo[k] - 6.0) / C))) for k in (0, 1))
        i1, j1 = (min(g["gnd"].shape[k], int(math.ceil((r[:, k].max() - lo[k] + 6.0) / C))) for k in (0, 1))
        got = None
        if fit_solids and i1 - i0 >= 6 and j1 - j0 >= 6:
            s = np.s_[i0:i1, j0:j1]
            at = lo + np.array([i0, j0], dtype=np.float64) * C
            X, Y = np.meshgrid(at[0] + (np.arange(i1 - i0) + 0.5) * C, at[1] + (np.arange(j1 - j0) + 0.5) * C, indexing="ij")
            ins = shapely.contains_xy(shapely.make_valid(shapely.Polygon(r)), X, Y)
            if ins.sum() >= 24:
                base = float(res["base"]) if "base" in res else float(g["gnd"][s][ins].min())
                over = np.maximum(g["solid"][s] - base, 0.0).astype(np.float64)
                R = rounds(over, at, nd.binary_dilation(ins, iterations=2), C, g["leaf"][s])
                own = ins.copy()
                for q in R:
                    own |= np.hypot(X - q["x"], Y - q["y"]) < q["r"]
                got = {"b": b, "s": s, "at": at, "ins": own, "base": base, "R": R, "over": over}
        if "gone" in res:
            if not got or not got["R"]:
                continue
            # The outline lies mostly on open ground, but something round stands on it: nothing but that
            res = {"id": b["id"], "ang": 0.0, "lo": r.min(0).tolist(), "n": np.maximum(np.ceil(np.ptp(r, axis=0) / fit.S).astype(int), 1).tolist(), "base": got["base"], "area": 0.0,
                   "tree": {"r": (0, 1, 0, 1), "c": 0.0, "t": 0, "a": 0.0, "b": 0.0}}
        raw.append(res)
        if got:
            spot[int(b["id"])] = got
    if not raw:
        return b"", 0, 0

    trees = pc_pack.at_price(raw, 1)
    D: dict[int, dict] = {}
    n_solids = 0
    for n_t, t in enumerate(trees):
        bid = int(t["id"])
        p = spot.get(bid)
        if p is None:
            continue
        s, at, ins, shape = p["s"], p["at"], p["ins"], p["over"].shape
        h = np.where(ins, p["over"], 0.0)
        W = np.where(ins, np.where(g["leaf"][s] > 0.35, 0.1, 1.0), 0.5).astype(np.float64)
        rows = [np.asarray(q["k"], dtype=np.float64) for q in p["R"]]
        if rows:  # what follows a dome this closely is no tree, whatever the survey calls it
            W[pc_solids.build(rows, np.zeros(shape)) > 0] = 1.0

        def surface(tree: dict) -> np.ndarray:
            P = pc_pack.pieces([{**tree, "base": 0.0}])
            q = max(shape)
            return measure.paint(P, np.zeros((q, q)), np.array([*at, *(at + q * C)]), C)[:shape[0], :shape[1]].copy() if len(P) else np.zeros(shape)

        def cost(z: np.ndarray, n_bytes: int, inside: bool = False) -> float:
            e = np.abs(z - h)
            return float(((np.minimum(e, pc_solids.CUT) + pc_solids.FAR * np.minimum(e, 60.0)) * W * (ins if inside else 1.0)).sum()) + n_bytes

        z = surface(t)
        size = len(pc_pack.pack([t], plain=True))
        best = (cost(z, size), t, [], z)  # (price, recipe or None, solids, surface)
        if rows:
            free = shapely.union_all([shapely.Point(q["x"], q["y"]).buffer(q["r"]) for q in p["R"]])
            tries = [(None, 0)]
            again = fit.one({**p["b"], "round": free}, fine=True)
            if again and "gone" not in again:
                t2 = pc_pack.at_price([again], 1)[0]
                t2["base"] = t["base"] = p["base"]
                tries.append((t2, len(pc_pack.pack([t2], plain=True))))
            for t2, n2 in tries:
                y = pc_solids.build(rows, surface(t2) if t2 else np.zeros(shape))
                v = cost(y, n2 + 10 * len(rows))
                if v < best[0] * 0.95:
                    best = (v, t2, rows, y)
        # Tapered solids for what is still far off (towers, complex roofs)
        if cost(best[3], 0, True) >= solid_over:
            was = best
            for t2, L0, z0, n2 in ((was[1], was[2], was[3], len(pc_pack.pack([was[1]], plain=True)) if was[1] else 0), (None, [], np.zeros(shape), 0)):
                got = list(pc_solids.describe(h, ins, z0, want=(16,), tries=260, cuts=False, W=W))
                if not got:
                    continue
                L, y = pc_solids.settle(got[-1][0], h, W, z0)
                v = cost(y, n2 + 10 * (len(L) + len(L0)))
                if L and v < best[0]:
                    best = (v, t2, [*L0, *L], y)
        if best[2]:
            if best[1] is not None:
                trees[n_t] = t = best[1]
            L = np.asarray(best[2], dtype=np.int32)
            L[:, :2] += np.round(at / C).astype(np.int32)
            D[bid] = {"only": best[1] is None, "base": t["base"], "S": L.tolist()}
            n_solids += len(L)

    final_trees = [
        {**t, "tree": {"r": t["tree"]["r"], "t": 0}} if D.get(int(t["id"]), {}).get("only") else t
        for t in trees
        if len(pc_pack.pieces([t])) or int(t["id"]) in D
    ]
    if not final_trees:
        return b"", 0, 0
    payload = pc_pack.pack(final_trees, plain=True) + pc_pack.pack_solids(final_trees, D)
    return payload, len(final_trees), n_solids


def _process_one_square(job: tuple) -> dict | None:
    """Worker: rasterize one 500 m square, extract 5 m ground, trees (LTR1), and buildings (LCT1)."""
    import laspy  # noqa: E402

    (
        sx, sy, epsg, x0, y0, tiles_dir_str, hit_files,
        sq_blds, mask_rings, fit_buildings, fit_solids, solid_over, ground_cell,
    ) = job
    tiles_dir = Path(tiles_dir_str)
    box = (float(sx), float(sy), float(sx + SQ), float(sy + SQ))
    pad = 12.0
    to_3857 = Transformer.from_crs(epsg, 3857, always_xy=True)
    to_utm = Transformer.from_crs(3857, epsg, always_xy=True)
    cs = np.asarray([to_3857.transform(x0 + x, y0 + y) for x in (sx - pad, sx + SQ + pad) for y in (sy - pad, sy + SQ + pad)])
    lo, hi = cs.min(0), cs.max(0)

    xs_l, att_l = [], []
    for fn in hit_files:
        p = laspy.read(tiles_dir / fn)
        px, py = np.asarray(p.x), np.asarray(p.y)
        m = (px >= lo[0]) & (px <= hi[0]) & (py >= lo[1]) & (py <= hi[1])
        if not m.any():
            continue
        ux, uy = to_utm.transform(px[m], py[m])
        lx, ly = ux - x0, uy - y0
        q = (lx >= sx - pad) & (lx < sx + SQ + pad) & (ly >= sy - pad) & (ly < sy + SQ + pad)
        if not q.any():
            continue
        xs_l.append(np.column_stack([lx[q], ly[q], np.asarray(p.z)[m][q]]).astype(np.float32))
        att_l.append(
            np.column_stack([
                np.asarray(p.classification)[m][q],
                np.asarray(p.return_number)[m][q],
                np.asarray(p.number_of_returns)[m][q],
            ]).astype(np.uint8)
        )
    if not xs_l:
        return None
    xyz = np.concatenate(xs_l)
    att = np.concatenate(att_l)
    in_sq = (xyz[:, 0] >= box[0]) & (xyz[:, 0] < box[2]) & (xyz[:, 1] >= box[1]) & (xyz[:, 1] < box[3])
    if in_sq.sum() < 100:
        return None
    g = _rasterize_square(xyz[in_sq], att[in_sq], box, cell=CELL)

    step_g = max(1, int(round(ground_cell / CELL)))
    sub_g = g["gnd"][::step_g, ::step_g].copy()
    sub_seen = nd.binary_dilation(g["seen_gnd"], iterations=6)[::step_g, ::step_g].copy()

    g_pad = None
    if fit_buildings and sq_blds:
        pad_box = (box[0] - pad, box[1] - pad, box[2] + pad, box[3] + pad)
        g_pad = _rasterize_square(xyz, att, pad_box, cell=CELL)
        g_pad["leaf"] = g_pad["roof_leaf"]
        sq_blds = snap(sq_blds, g_pad)
        mask_rings = [*mask_rings, *(b["ring"] for b in sq_blds)]  # no tree on the part of a dome that the old outline left out
    t_arr = _detect_trees(g, mask_rings)
    packed_t, sorted_t = _pack_trees_square(t_arr, box) if len(t_arr) else (np.zeros((5, 0), dtype=np.uint8), np.zeros((0, 7), dtype=np.float32))

    payload, nb, ns = b"", 0, 0
    if g_pad is not None:
        payload, nb, ns = _fit_square_buildings(g_pad, sq_blds, fit_solids=fit_solids, solid_over=solid_over)

    return {
        "sx": sx,
        "sy": sy,
        "pts": int(len(xyz)),
        "sub_g": sub_g,
        "sub_seen": sub_seen,
        "packed_t": packed_t,
        "sorted_t": sorted_t,
        "payload": payload,
        "nb": nb,
        "ns": ns,
    }


def tree_looks(all_t: np.ndarray, raw_tracks: Path, tid: str, meta: dict, corner: tuple[float, float], log: Callable[[str], None] = print) -> tuple[np.ndarray, np.ndarray, dict]:
    """The kind and leaf color of each measured tree: from the plant map and the aerial photo, from the photo alone if the map could not be had, else a plain leaf green (kind 255: the game's own choice). -> kinds, colors, how many of each kind"""
    from tools.tracks.biome import BIOME_LEAF_SRGB, KINDS, BiomeSampler, parse_inat_signals

    evt_tif, evt_csv, photo, seen = raw_tracks / f"{tid}_evt.tif", raw_tracks / "LF2025_EVT.csv", raw_tracks / f"{tid}_naip.jpg", raw_tracks / f"{tid}_inat.json"
    x, y, h, r = all_t[:, 0], all_t[:, 1], all_t[:, 3], all_t[:, 4]
    if not photo.exists():
        log(f"no aerial photo for {tid}: all trees in a plain leaf green")
        return np.full(len(all_t), 255, dtype=np.uint8), np.tile(np.rint(np.array(BIOME_LEAF_SRGB["oak"]) * 255).astype(np.uint8), (len(all_t), 1)), {}
    signals = parse_inat_signals(json.loads(seen.read_text(encoding="utf-8"))) if seen.exists() else {}
    if evt_tif.exists() and evt_csv.exists():
        frame = {"x0": corner[0], "y0": corner[1], "nx": meta["nx"], "ny": meta["ny"], "cell": meta["cell_m"]}
        kinds, rgb, _ = BiomeSampler(evt_tif, evt_csv, photo, frame).classify_trees(x, y, h, r, all_t[:, 5], all_t[:, 6], inat_signals=signals or None)
        how = "LANDFIRE+NAIP+LiDAR"
    else:
        from tools.tracks.foliage import _global_classify_trees

        kinds, rgb, _ = _global_classify_trees(x, y, h, photo, (meta["nx"] - 1) * meta["cell_m"], (meta["ny"] - 1) * meta["cell_m"], meta["lat"], signals)
        how = "the aerial photo and LiDAR alone, without LANDFIRE"
    counts = {KINDS[k]: int((kinds == k).sum()) for k in range(len(KINDS)) if (kinds == k).any()}
    log(f"classified {len(all_t):,} trees via {how}: {counts}")
    return kinds, rgb, counts


def compress_track_lidar(
    track_dir: Path,
    lidar_dir: Path,
    *,
    osm_path: Path | None = None,
    fit_buildings: bool = True,
    fit_solids: bool = True,
    solid_over: float = 400.0,
    ground_cell: float = GROUND_CELL,
    workers: int = 8,
    log: Callable[[str], None] = lambda msg: print(msg, flush=True),
) -> dict:
    """Compress cached EPT .laz tiles into ground.npz, trees.bin (LTR1), city.bin (LCT1), and laser.json."""
    t0 = time.time()
    meta = json.loads((track_dir / "meta.json").read_text(encoding="utf-8"))
    epsg = int(str(meta["crs"]).split(":")[-1])
    x0, y0 = float(meta["x0"]), float(meta["y0"])
    src = json.loads((lidar_dir / "source.json").read_text(encoding="utf-8"))
    ept = json.loads((lidar_dir / "ept.json").read_text(encoding="utf-8"))
    root = ept["bounds"]
    routes = json.loads((track_dir / "routes.json").read_text(encoding="utf-8"))
    sqs: list[tuple[int, int]] = corridor_squares(routes, buffer_m=250.0)
    tiles_dir = lidar_dir / "tiles"

    # The tiles of the last fetch, not all in the folder: ones left from a finer build would give the level other trees
    listed = lidar_dir / "nodes.json"
    node_keys = sorted(json.loads(listed.read_text(encoding="utf-8"))) if listed.exists() else []
    if not node_keys or any(not (tiles_dir / f"{k}.laz").exists() for k in node_keys):
        raise FileNotFoundError(f"The .laz tiles listed in {listed} are not all in {tiles_dir}; run with --fetch-only first")
    node_boxes = np.asarray([node_box(root, tuple(map(int, k.split("-")))) for k in node_keys], dtype=np.float64)
    to_3857 = Transformer.from_crs(epsg, 3857, always_xy=True)

    # Load OSM buildings as local (east, north) rings for roof fitting & tree masking
    blds_by_sq: dict[tuple[int, int], list[dict]] = {}
    if osm_path and osm_path.exists():
        osm = json.loads(osm_path.read_text(encoding="utf-8"))
        polys, heights = extract_osm_buildings(osm, epsg, x0, y0)
        for idx, (poly, h_est) in enumerate(zip(polys, heights)):
            if poly.area < 12.0:
                continue
            coords = np.asarray(poly.exterior.coords, dtype=np.float64)
            ring = np.column_stack([coords[:, 0], -coords[:, 1]])  # local (east, north)
            cx, cy = float(ring[:-1, 0].mean()), float(ring[:-1, 1].mean())
            sq = (int(math.floor(cx / SQ)) * SQ, int(math.floor(cy / SQ)) * SQ)
            blds_by_sq.setdefault(sq, []).append({"id": idx + 1, "ring": ring, "h": float(h_est)})
        log(f"loaded {sum(len(v) for v in blds_by_sq.values())} OSM building footprints across {len(blds_by_sq)} squares")

    # Build per-square jobs (heaviest building squares first for optimal load balancing)
    pad = 12.0
    jobs = []
    for sx, sy in sqs:
        cs = np.asarray([to_3857.transform(x0 + x, y0 + y) for x in (sx - pad, sx + SQ + pad) for y in (sy - pad, sy + SQ + pad)])
        lo, hi = cs.min(0), cs.max(0)
        hit = np.where((node_boxes[:, 2] >= lo[0]) & (node_boxes[:, 0] <= hi[0]) & (node_boxes[:, 3] >= lo[1]) & (node_boxes[:, 1] <= hi[1]))[0]
        if not len(hit):
            continue
        hit_files = [f"{node_keys[idx]}.laz" for idx in hit]
        sq_blds = blds_by_sq.get((sx, sy), [])
        mask_rings = [b["ring"] for dx in (-SQ, 0, SQ) for dy in (-SQ, 0, SQ) for b in blds_by_sq.get((sx + dx, sy + dy), [])]
        jobs.append((sx, sy, epsg, x0, y0, str(tiles_dir), hit_files, sq_blds, mask_rings, fit_buildings, fit_solids, solid_over, float(ground_cell)))
    jobs.sort(key=lambda j: -len(j[7]))

    # Prepare corridor ground mosaic spanning all corridor squares
    gc = float(ground_cell)
    min_sx = min(s[0] for s in sqs)
    max_sx = max(s[0] for s in sqs) + SQ
    min_sy = min(s[1] for s in sqs)
    max_sy = max(s[1] for s in sqs) + SQ
    gnx = int(round((max_sx - min_sx) / gc))
    gny = int(round((max_sy - min_sy) / gc))
    g_mosaic = np.full((gnx, gny), np.nan, dtype=np.float32)

    tree_rows: list[tuple[int, int, np.ndarray, np.ndarray]] = []
    city_rows: list[tuple[int, int, int, bytes]] = []
    total_solids = 0
    total_pts = 0
    n_workers = max(1, min(int(workers), os.cpu_count() or 4, len(jobs)))
    log(f"compressing {len(jobs)} squares across {n_workers} workers (solid_over={solid_over}) ...")

    def collect(res: dict | None, done_i: int) -> None:
        nonlocal total_solids, total_pts
        if res is not None:
            sx, sy = res["sx"], res["sy"]
            total_pts += res["pts"]
            gi = int(round((sx - min_sx) / gc))
            gj = int(round((sy - min_sy) / gc))
            sub_g, sub_seen = res["sub_g"], res["sub_seen"]
            g_slice = g_mosaic[gi:gi + sub_g.shape[0], gj:gj + sub_g.shape[1]]
            g_slice[sub_seen] = sub_g[sub_seen]
            if res["packed_t"].shape[1]:
                tree_rows.append((sx, sy, res["packed_t"], res["sorted_t"]))
            if res["nb"] > 0:
                city_rows.append((sx, sy, res["nb"], res["payload"]))
                total_solids += res["ns"]
        if done_i % 10 == 0 or done_i == len(jobs):
            log(
                f"  processed {done_i}/{len(jobs)} squares "
                f"({sum(r[2].shape[1] for r in tree_rows):,} trees, "
                f"{sum(r[2] for r in city_rows):,} buildings, {total_solids} solids, {time.time() - t0:.1f}s)"
            )

    if n_workers == 1:
        for i, job in enumerate(jobs, 1):
            collect(_process_one_square(job), i)
    else:
        with cf.ProcessPoolExecutor(max_workers=n_workers) as ex:
            futs = [ex.submit(_process_one_square, j) for j in jobs]
            for i, f in enumerate(cf.as_completed(futs), 1):
                collect(f.result(), i)

    tree_rows.sort(key=lambda r: (r[0], r[1]))
    city_rows.sort(key=lambda r: (r[0], r[1]))

    # Save LiDAR bare-earth ground mosaic with UTM frame metadata for alignment verification in MultiTileDEM
    np.savez_compressed(
        lidar_dir / "ground.npz",
        x0=np.float64(min_sx),
        y0=np.float64(min_sy),
        cell=np.float64(gc),
        utm_x0=np.float64(x0),
        utm_y0=np.float64(y0),
        epsg=np.int32(epsg),
        z=g_mosaic,
    )

    # Write LTR1 trees.bin (gzipped, matching site/v3/city/laser.js::parseTrees)
    manifest: dict = {
        "source": src["name"],
        "url": src["base"],
        "squares": len(sqs),
        "points_processed": int(total_pts),
        "ground": {"cell_m": gc, "valid_cells": int(np.isfinite(g_mosaic).sum())},
    }
    if tree_rows:
        n_trees = sum(r[2].shape[1] for r in tree_rows)
        raw_trees = (
            b"LTR1"
            + struct.pack("<I", len(tree_rows))
            + b"".join(struct.pack("<iiI", sx, sy, arr.shape[1]) for sx, sy, arr, _ in tree_rows)
            + np.concatenate([arr for _, _, arr, _ in tree_rows], axis=1).tobytes()
        )
        gz_trees = gzip.compress(raw_trees, compresslevel=9)
        (track_dir / "trees.bin").write_bytes(gz_trees)
        manifest["trees"] = {
            "file": "trees.bin",
            "bytes": len(raw_trees),
            "gz_bytes": len(gz_trees),
            "count": int(n_trees),
            "squares": len(tree_rows),
        }
        log(f"wrote trees.bin: {n_trees:,} measured trees, {len(gz_trees) / 1024:.1f} KB gz ({len(raw_trees) / 1024:.1f} KB raw)")

        # Export per-tree parametric morphology (foot, taper) + LANDFIRE/NAIP kind & RGB for LTT4 stand.bin
        all_t = np.concatenate([st for _, _, _, st in tree_rows], axis=0)
        foot_u8 = np.clip(np.rint(all_t[:, 5] * 255.0), 0, 255).astype(np.uint8)
        taper_u8 = np.clip(np.rint(all_t[:, 6] * 255.0), 0, 255).astype(np.uint8)
        raw_tracks = lidar_dir.parent
        tid = meta["id"]
        kinds_u8, rgb_u8, k_counts = tree_looks(all_t, raw_tracks, tid, meta, (x0, y0), log)
        if k_counts:
            manifest["tree_kinds"] = k_counts
        # Compact sidecar: "TRT1" + u32 n + 6*n uint8 [kind, foot, taper, r, g, b]
        traits_raw = b"TRT1" + struct.pack("<I", n_trees) + np.column_stack([kinds_u8, foot_u8, taper_u8, rgb_u8[:, 0], rgb_u8[:, 1], rgb_u8[:, 2]]).tobytes()
        (lidar_dir / "tree_traits.bin").write_bytes(traits_raw)

    # Write LCT1 city.bin (gzipped, matching site/v3/city/laser.js::parse)
    if city_rows:
        n_blds = sum(r[2] for r in city_rows)
        raw_city = (
            b"LCT1"
            + struct.pack("<II", len(city_rows), 0)
            + b"".join(struct.pack("<iiII", sx, sy, nb, len(p)) for sx, sy, nb, p in city_rows)
            + b"".join(p for _, _, _, p in city_rows)
        )
        gz_city = gzip.compress(raw_city, compresslevel=9)
        (track_dir / "city.bin").write_bytes(gz_city)
        manifest["city"] = {
            "file": "city.bin",
            "bytes": len(raw_city),
            "gz_bytes": len(gz_city),
            "buildings": int(n_blds),
            "solids": int(total_solids),
            "squares": len(city_rows),
        }
        log(f"wrote city.bin: {n_blds:,} laser buildings ({total_solids} solids), {len(gz_city) / 1024:.1f} KB gz ({len(raw_city) / 1024:.1f} KB raw)")

    manifest["seconds"] = round(time.time() - t0, 1)
    (track_dir / "laser.json").write_text(json.dumps(manifest, indent=1), encoding="utf-8")
    return manifest


def main(argv: list[str] | None = None) -> int:
    """CLI entry point for fetching and compressing USGS 3DEP LiDAR for a track."""
    ap = argparse.ArgumentParser(description="Fetch and compress USGS 3DEP EPT LiDAR into SF-style Laser City track layers.")
    ap.add_argument("spec", help="Path to track .toml spec (site/v3/game/tracks/<id>/source/level.toml)")
    ap.add_argument("--out", type=Path, default=None, help="Track directory (default: site/v3/game/tracks/<id>)")
    ap.add_argument("--osm", type=Path, default=None, help="Cached OSM JSON path (default: data/raw/tracks/<id>_osm.json)")
    ap.add_argument("--ept-url", default=None, help="Override public USGS EPT base URL")
    ap.add_argument("--buffer-m", type=float, default=250.0, help="Corridor buffer around route polylines (m)")
    ap.add_argument("--spacing", type=float, default=WOODS_SPACING, help="Metres between laser points in the wooded corridor")
    ap.add_argument("--maxdepth", type=int, default=None, help="EPT octree depth for the wooded corridor, instead of --spacing")
    ap.add_argument("--building-depth", type=int, default=None, help="EPT max octree depth for squares with buildings ")
    ap.add_argument("--workers", type=int, default=8, help="Parallel fetch/compression workers (default: 8)")
    ap.add_argument("--fetch-only", action="store_true", help="Only fetch and cache EPT .laz tiles")
    ap.add_argument("--no-buildings", action="store_true", help="Skip LCT1 building/solid fitting")
    ap.add_argument("--no-solids", action="store_true", help="Skip tapered dome/landmark solid fitting")
    ap.add_argument("--solid-over", type=float, default=400.0, help="Residual error threshold for tapered solids (default: 400)")
    args = ap.parse_args(argv)

    spec = load_track_spec(Path(args.spec))
    tid = spec["track"]["id"]
    raw_tracks = Path(data_dir()) / "raw" / "tracks"
    lidar_dir = raw_tracks / f"{tid}_lidar"
    track_dir = args.out or (REPO_ROOT / "site" / "v3" / "game" / "tracks" / tid)
    osm_path = args.osm or (raw_tracks / f"{tid}_osm.json")

    if args.fetch_only:
        fetch_corridor_lidar(
            track_dir,
            lidar_dir,
            ept_url=args.ept_url,
            buffer_m=args.buffer_m,
            spacing_m=args.spacing,
            maxdepth=args.maxdepth,
            building_depth=args.building_depth,
            osm_path=osm_path,
            workers=args.workers,
        )
        return 0

    compress_track_lidar(
        track_dir,
        lidar_dir,
        osm_path=osm_path,
        fit_buildings=not args.no_buildings,
        fit_solids=not args.no_solids,
        solid_over=args.solid_over,
        workers=args.workers,
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
