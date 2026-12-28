"""Generalized SF-quality track builder: turn any road coordinates (TOML spec or CLI waypoints) into a playable Death Fog level.

Usage:
    python tools/tracks/build_track.py tracks/mt-hamilton.toml [--view-ex 1.0] [--out DIR]
    python tools/tracks/build_track.py --id my-hill --name "My Hill" --waypoints 37.3414,-121.6429 37.3679,-121.8256
"""
from __future__ import annotations

import argparse
import hashlib
import heapq
import json
import math
import sys
import time
import tomllib
from collections import defaultdict
from pathlib import Path

import numpy as np
import shapely
from pyproj import Transformer
from shapely.geometry import LineString, Point

ROOT = Path(__file__).resolve().parents[2]
sys.path[:0] = [str(ROOT), str(ROOT / "tools" / "game"), str(Path(__file__).resolve().parent)]

from microclimate.live.roadnet import RIDE_HIGHWAYS  # noqa: E402
from microclimate.paths import data_dir  # noqa: E402
from build_roads import home_bases, junction_control, pack, press_terrain, ribbon_samples, write_terrain  # noqa: E402
from dem import MultiTileDEM, ensure_dem_tiles, sample_vista_grid, utm_epsg  # noqa: E402
from pavement import road_points, survey_roads  # noqa: E402
from osm import extract_osm_buildings, fetch_track_osm, pack_scene_buildings  # noqa: E402
from roadgraph import build_topology, chain, incident, length  # noqa: E402
from roadshape import arc_len, at_arc, fit_widths, part_levels, shape_roads  # noqa: E402

# @sec: defaults & config parsing
# What every level gets. A level's .toml says which road it is and where, nothing else (PLACE_KEYS); tests/test_tracks_pipeline.py checks that.
PLACE_KEYS = {"track": {"id", "name", "online", "has_ocean"}, "route": {"id", "name", "color", "start_label", "end_label", "waypoints"}}

DEFAULT_TRACK = {
    "corridor_m": 1600.0,
    "road_corridor_m": 450.0,
    "fine_corridor_m": 400.0,
    "fine_patch_m": 2000.0,
    "terrain_cell_m": 20.0,
    "fine_cell_m": 10.0,
    "view_ex": 1.0,
    "min_elev_m": -100.0,
    "has_ocean": False,
    "include_buildings": True,
    "paved_only": True,
    "osm_highways": sorted(RIDE_HIGHWAYS),
}

DEFAULT_SHAPING = {
    "max_grade": 0.24,
    "max_bank": 0.055,
    "pad_grade": 0.12,
    "smooth_m": 14.0,
    "bend_extra_r": 3.5,
    "press_down_m": 18.0,
    "press_up_m": 8.0,
    "under_m": 0.15,
    "true_bank": False,
    "bank_smooth_m": 38.0,
    "survey": True,  # measure the route's own road from the laser points at full density (pavement.py)
}

DEFAULT_DRESSING = {
    "lamps": False,
    "parked_cars": False,
    "wires": False,
    "trees": True,
    "sidewalks": False,
    "guardrails": True,
}


def parse_latlon(text: str) -> tuple[float, float]:
    """Parse 'lat,lon' string into (lat, lon) floats."""
    parts = [p.strip() for p in str(text).split(",")]
    if len(parts) != 2:
        raise ValueError(f"Expected 'lat,lon' coordinate, got {text!r}")
    return float(parts[0]), float(parts[1])


def load_track_spec(path: Path) -> dict:
    """Load a track .toml file: the place it names, with the settings every level gets."""
    raw = tomllib.loads(Path(path).read_text(encoding="utf-8"))
    own = [k for k in raw if k not in PLACE_KEYS] + [f"{s}.{k}" for s, ok in PLACE_KEYS.items() for d in (raw.get(s, {}) if s == "route" else [raw.get(s, {})]) for k in d if k not in ok]
    if own:
        raise ValueError(f"{path}: a level has no settings of its own ({', '.join(own)}). What a level looks like is set for all of them, in tools/tracks/build_track.py")
    trk = {**DEFAULT_TRACK, **raw.get("track", {})}
    shp = {**DEFAULT_SHAPING, **raw.get("shaping", {})}
    drs = {**DEFAULT_DRESSING, **raw.get("dressing", {})}
    routes = raw.get("route", [])
    if not trk.get("id"):
        trk["id"] = Path(path).stem
    if not trk.get("name"):
        trk["name"] = trk["id"]
    if not routes:
        raise ValueError(f"{path}: at least one [[route]] is required")
    return {"track": trk, "shaping": shp, "dressing": drs, "routes": routes}


# @sec: projection, bbox & route solving
def compute_frame(spec: dict) -> dict:
    """Compute auto UTM EPSG, padded WGS84 bbox, scene origin (x0, y0), and outer terrain grid shape."""
    trk = spec["track"]
    all_ll = [parse_latlon(w) for r in spec["routes"] for w in r["waypoints"]]
    lats = [p[0] for p in all_ll]
    lons = [p[1] for p in all_ll]
    lat_c = 0.5 * (min(lats) + max(lats))
    lon_c = 0.5 * (min(lons) + max(lons))
    epsg = int(trk.get("epsg") or utm_epsg(lat_c, lon_c))
    tr = Transformer.from_crs(4326, epsg, always_xy=True)
    xs, ys = tr.transform(lons, lats)
    margin = float(trk["corridor_m"])
    cell = float(trk["terrain_cell_m"])
    if "bbox" in trk and trk["bbox"]:
        s, w, n, e = map(float, trk["bbox"])
        bx, by = tr.transform([w, e, w, e], [s, s, n, n])
        x0 = math.floor(min(bx) / cell) * cell
        y0 = math.floor(min(by) / cell) * cell
        x1 = math.ceil(max(bx) / cell) * cell
        y1 = math.ceil(max(by) / cell) * cell
    else:
        x0 = math.floor((min(xs) - margin) / cell) * cell
        y0 = math.floor((min(ys) - margin) / cell) * cell
        x1 = math.ceil((max(xs) + margin) / cell) * cell
        y1 = math.ceil((max(ys) + margin) / cell) * cell
    nx = int(round((x1 - x0) / cell)) + 1
    ny = int(round((y1 - y0) / cell)) + 1
    tr_inv = Transformer.from_crs(epsg, 4326, always_xy=True)
    clons, clats = tr_inv.transform([x0, x1, x0, x1], [y0, y0, y1, y1])
    bbox = (float(min(clats)), float(min(clons)), float(max(clats)), float(max(clons)))
    wp_scene = [(float(x - x0), float(-(y - y0))) for x, y in zip(xs, ys)]
    return {
        "epsg": epsg,
        "x0": float(x0),
        "y0": float(y0),
        "nx": nx,
        "ny": ny,
        "cell": cell,
        "bbox": bbox,
        "lat": round(lat_c, 5),
        "lon": round(lon_c, 5),
        "wp_scene": wp_scene,
        "tr": tr,
    }


def first_zero(meta_path: Path, x0: float, y0: float) -> dict:
    """What meta.json says of the zero point a level was first built with: {"first_zero": [x0, y0]} once the level has another one, else {}.
    Rides that players saved before clips named their zero point (movedBy in site/v3/game/core/clip.js) count from it."""
    if not meta_path.exists():
        return {}
    old = json.loads(meta_path.read_text(encoding="utf-8"))
    first = [float(v) for v in old.get("first_zero") or (old["x0"], old["y0"])]
    return {} if first == [float(x0), float(y0)] else {"first_zero": first}


STUB_M, STUB_TURN = 30.0, 45.0  # a run that begins with less than this many metres of another road, and then turns by more than this many degrees, begins after the turn


def _heading(e: dict, d: int, leaving: bool, over: float = 10.0) -> float:
    """Direction of travel (degrees) in the first metres of an edge driven in direction d, or in its last ones when leaving it."""
    line = LineString(e["xy"] if d > 0 else e["xy"][::-1])
    a, b = (line.interpolate(max(0.0, line.length - over)), line.interpolate(line.length)) if leaving else (line.interpolate(0.0), line.interpolate(min(over, line.length)))
    return math.degrees(math.atan2(b.y - a.y, b.x - a.x))


def starts_on_a_stub(edges: list[dict], path: list[list[int]], rem: float) -> bool:
    """Whether a run begins with only a few metres (rem) of another road and then turns off it: nobody rides that, and who does not steer at once leaves the road."""
    (a, da), (b, db) = path[:2]
    same = edges[a].get("name") and edges[a].get("name") == edges[b].get("name")
    turn = abs((_heading(edges[b], db, False) - _heading(edges[a], da, True) + 180.0) % 360.0 - 180.0)
    return rem < STUB_M and not same and turn > STUB_TURN


def solve_route_on_graph(edges: list[dict], pos: dict, waypoints_scene: list[tuple[float, float]]) -> tuple[list[list[int]], float, float]:
    """Find a strictly connected edge path through scene waypoints. -> ([[edge, dir], ...], s0, s1)."""
    lines = [LineString(e["xy"]) for e in edges]
    tree = shapely.STRtree(lines)
    adj = defaultdict(list)
    for i, e in enumerate(edges):
        L = lines[i].length
        # Gentle tie-breaker favoring main roads without detouring off residential city streets; strongly avoid F_NOCAR
        cls = int(e.get("cls", 0))
        if e.get("flags", 0) & 4:
            weight = L * 4.0
        elif cls >= 2:
            weight = L * 1.0
        elif cls == 1:
            weight = L * 1.04
        else:
            weight = L * 1.08
        adj[e["a"]].append((i, e["b"], 1, weight))
        adj[e["b"]].append((i, e["a"], -1, weight))

    node_ids = sorted(adj, key=str)
    node_xy = np.array([pos[n] for n in node_ids], dtype=np.float64)

    def snap_edge(pt_xy: tuple[float, float]) -> tuple[int, float]:
        q = Point(pt_xy)
        cands = [int(i) for i in tree.query(q.buffer(120.0))]
        if not cands:
            cands = [int(tree.nearest(q))]
        best_i = min(cands, key=lambda i: lines[i].distance(q))
        return best_i, float(lines[best_i].project(q))

    def snap_node(pt_xy: tuple[float, float]):
        d2 = (node_xy[:, 0] - pt_xy[0]) ** 2 + (node_xy[:, 1] - pt_xy[1]) ** 2
        return node_ids[int(np.argmin(d2))]

    def shortest_nodes(n_start, n_end) -> list[list[int]]:
        if n_start == n_end:
            return []
        dist: dict = {n_start: 0.0}
        prev: dict = {}
        heap = [(0.0, 0, n_start)]
        tick = 1
        while heap:
            c, _, u = heapq.heappop(heap)
            if u == n_end:
                break
            if c > dist.get(u, 1e18):
                continue
            for i, v, d, w in adj[u]:
                nc = c + w
                if nc < dist.get(v, 1e18):
                    dist[v] = nc
                    prev[v] = (u, [i, d])
                    heapq.heappush(heap, (nc, tick, v))
                    tick += 1
        if n_end not in prev:
            raise ValueError(f"No connected street path between nodes {n_start} and {n_end}")
        path = []
        u = n_end
        while u != n_start:
            u, via = prev[u]
            path.append(via)
        path.reverse()
        return path

    def shortest_edge_to_node(e0: int, s0: float, n_end) -> list[list[int]]:
        L0 = lines[e0].length
        best = None
        for nxt_n, d, rem in ((edges[e0]["b"], 1, L0 - s0), (edges[e0]["a"], -1, s0)):
            try:
                tail = shortest_nodes(nxt_n, n_end)
            except ValueError:
                continue
            cost = rem + sum(lines[ei].length for ei, _ in tail)
            if best is None or cost < best[0]:
                best = (cost, [[e0, d], *tail])
        if best is None:
            raise ValueError(f"No connected street path from edge {e0} to node {n_end}")
        return best[1]

    def shortest_node_to_edge(n_start, e1: int, s1: float) -> list[list[int]]:
        L1 = lines[e1].length
        best = None
        for end_n, d1, rem in ((edges[e1]["a"], 1, s1), (edges[e1]["b"], -1, L1 - s1)):
            try:
                head = shortest_nodes(n_start, end_n)
            except ValueError:
                continue
            cost = sum(lines[ei].length for ei, _ in head) + rem
            if best is None or cost < best[0]:
                best = (cost, [*head, [e1, d1]])
        if best is None:
            raise ValueError(f"No connected street path from node {n_start} to edge {e1}")
        return best[1]

    def shortest_edge_to_edge(e0: int, s0: float, e1: int, s1: float) -> list[list[int]]:
        if e0 == e1:
            return [[e0, 1 if s1 >= s0 else -1]]
        L0, L1 = lines[e0].length, lines[e1].length
        best = None
        for na, d0, r0 in ((edges[e0]["b"], 1, L0 - s0), (edges[e0]["a"], -1, s0)):
            for nb, d1, r1 in ((edges[e1]["a"], 1, s1), (edges[e1]["b"], -1, L1 - s1)):
                try:
                    mid = shortest_nodes(na, nb)
                except ValueError:
                    continue
                cost = r0 + sum(lines[ei].length for ei, _ in mid) + r1
                if best is None or cost < best[0]:
                    best = (cost, [[e0, d0], *mid, [e1, d1]])
        if best is None:
            raise ValueError(f"No connected street path between edges {e0} and {e1}")
        return best[1]

    e0, s0_first = snap_edge(waypoints_scene[0])
    e1, s1_last = snap_edge(waypoints_scene[-1])
    if len(waypoints_scene) == 2:
        full_path = shortest_edge_to_edge(e0, s0_first, e1, s1_last)
    else:
        via_nodes = [snap_node(p) for p in waypoints_scene[1:-1]]
        full_path = shortest_edge_to_node(e0, s0_first, via_nodes[0])
        for a_n, b_n in zip(via_nodes, via_nodes[1:]):
            full_path.extend(shortest_nodes(a_n, b_n))
        full_path.extend(shortest_node_to_edge(via_nodes[-1], e1, s1_last))

    # Drop immediate back-and-forth U-turn pairs (e, +d) followed by (e, -d) that can occur if a via node snapped onto a side stub
    # At either end of the route such a pair is no detour but the way itself: a via node past the end, or behind the start
    cleaned: list[list[int]] = []
    for k, step in enumerate(full_path):
        if cleaned and cleaned[-1][0] == step[0] and cleaned[-1][1] == -step[1]:
            if k == len(full_path) - 1:
                if len(cleaned) == 1:  # the route begins and ends on this one road
                    cleaned = [[step[0], 1 if s1_last >= s0_first else -1]]
                break
            cleaned.pop()
            if not cleaned:
                cleaned.append(step)
        else:
            cleaned.append(step)
    if cleaned:
        full_path = cleaned

    # Trim degenerate micro-stubs at either end
    if len(full_path) > 1:
        L0 = lines[full_path[0][0]].length
        rem0 = L0 - s0_first if full_path[0][1] > 0 else s0_first
        if rem0 < 3.0 or starts_on_a_stub(edges, full_path, rem0):
            full_path = full_path[1:]
            s0_first = 0.0 if full_path[0][1] > 0 else lines[full_path[0][0]].length
    if len(full_path) > 1:
        L1 = lines[full_path[-1][0]].length
        rem1 = s1_last if full_path[-1][1] > 0 else L1 - s1_last
        if rem1 < 3.0:
            full_path = full_path[:-1]
            s1_last = lines[full_path[-1][0]].length if full_path[-1][1] > 0 else 0.0

    # Verify strict topological continuity across every edge transition
    for k in range(1, len(full_path)):
        ea, da = full_path[k - 1]
        eb, db = full_path[k]
        end_a = edges[ea]["b"] if da > 0 else edges[ea]["a"]
        start_b = edges[eb]["a"] if db > 0 else edges[eb]["b"]
        if end_a != start_b:
            raise AssertionError(f"Disconnected route edge transition at step {k}: ({ea},{da})->{end_a} != ({eb},{db})->{start_b}")
    return full_path, float(s0_first), float(s1_last)


def prune_to_corridor(edges: list[dict], route_edge_sets: list[set[int]], corridor_m: float) -> list[dict]:
    """Keep all route edges plus roads within corridor_m of any route, retaining the connected component of the routes."""
    if corridor_m <= 0 or not route_edge_sets:
        return edges
    route_ids = set().union(*route_edge_sets)
    route_lines = [LineString(edges[i]["xy"]) for i in sorted(route_ids)]
    route_geom = shapely.union_all(route_lines)
    kept = []
    for i, e in enumerate(edges):
        if i in route_ids or route_geom.distance(LineString(e["xy"])) <= corridor_m:
            kept.append(e)
    # Keep only components that touch at least one route node so pruned edges never create disconnected islands
    inc = incident(kept)
    route_nodes = {edges[i]["a"] for i in route_ids} | {edges[i]["b"] for i in route_ids}
    seen_nodes = set(route_nodes)
    stack = list(route_nodes)
    while stack:
        n = stack.pop()
        for ei in inc.get(n, ()):
            e = kept[ei]
            for m in (e["a"], e["b"]):
                if m not in seen_nodes:
                    seen_nodes.add(m)
                    stack.append(m)
    return [e for e in kept if e["a"] in seen_nodes and e["b"] in seen_nodes]


# @sec: gravity diagnostics & fine terrain tiling
def route_diagnostics(poly: list[list[float]]) -> dict:
    """Measure gravity-first metrics (same physics formula as tests_js/game/levels.test.mjs): length, drop, climb, pushed_m."""
    G_ACC = 9.81
    ROLL = 0.06
    DRAG_TUCK = 0.0018
    PUSH_V = 4.0
    TOP_V = 25.0
    v2 = PUSH_V * PUSH_V
    pushed_m = 0.0
    total_len = 0.0
    climb_m = 0.0
    max_grade = 0.0
    ys = [p[1] for p in poly]
    for i in range(1, len(poly)):
        x0, y0, z0 = poly[i - 1]
        x1, y1, z1 = poly[i]
        L = math.hypot(x1 - x0, z1 - z0)
        if L < 1e-6:
            continue
        total_len += L
        dy = y1 - y0
        if dy > 0:
            climb_m += dy
        if L >= 0.5:
            max_grade = max(max_grade, abs(dy) / L)
        n = max(1, math.ceil(L))
        d = L / n
        for _ in range(n):
            v2 = min(TOP_V * TOP_V, v2 - 2.0 * (G_ACC * (dy / n) + (ROLL + DRAG_TUCK * v2) * d))
            if v2 <= 0.0:
                v2 = 0.0
                pushed_m += d
    return {
        "length_m": round(total_len, 1),
        "start_m": round(ys[0], 1),
        "end_m": round(ys[-1], 1),
        "drop_m": round(ys[0] - ys[-1], 1),
        "climb_m": round(climb_m, 1),
        "max_grade": round(max_grade, 3),
        "pushed_m": round(pushed_m, 1),
    }


def plan_fine_patches(
    route_polys: list[np.ndarray],
    x_min: float,
    x_max: float,
    z_min: float,
    z_max: float,
    *,
    patch_m: float = 2400.0,
    corridor_m: float = 250.0,
    fine_cell: float = 10.0,
    outer_cell: float = 20.0,
) -> list[tuple[str, float, float, float]]:
    """Tile the route corridor with aligned fine-terrain squares (name, x0, z0, size) matching patchwork() grid alignment."""
    align = max(outer_cell, fine_cell)
    patch_size = math.ceil(patch_m / align) * align
    all_pts = np.vstack(route_polys)
    # Use a grid of non-overlapping patch_size squares aligned to (0, z_min)
    ox = 0.0
    oz = math.floor(z_min / align) * align
    tiles: set[tuple[int, int]] = set()
    for px, pz in all_pts:
        i0 = int(math.floor((px - corridor_m - ox) / patch_size))
        i1 = int(math.floor((px + corridor_m - ox) / patch_size))
        j0 = int(math.floor((pz - corridor_m - oz) / patch_size))
        j1 = int(math.floor((pz + corridor_m - oz) / patch_size))
        for i in range(i0, i1 + 1):
            for j in range(j0, j1 + 1):
                tiles.add((i, j))
    patches = []
    for k, (i, j) in enumerate(sorted(tiles)):
        px0 = ox + i * patch_size
        pz0 = oz + j * patch_size
        # Keep patch inside the outer terrain bounds
        if px0 + patch_size < x_min or px0 > x_max or pz0 + patch_size < z_min or pz0 > z_max:
            continue
        patches.append((f"p{k}", float(px0), float(pz0), float(patch_size)))
    return patches


# @sec: main build pipeline
def build_track(
    spec: dict,
    *,
    out_dir: Path | None = None,
    raw_dir: Path | None = None,
    osm_path: Path | None = None,
    download_dem: bool = True,
    force_osm: bool = False,
    fetch_only: bool = False,
    use_lidar_ground: bool = True,
    download_survey: bool = True,
    log: Callable[[str], None] = print,
) -> dict:
    """Run the full generalized track creation algorithm and write an SF-quality game level package."""
    t0 = time.time()
    trk, shp, drs = spec["track"], spec["shaping"], spec["dressing"]
    tid = trk["id"]
    dd = data_dir()
    raw = Path(raw_dir) if raw_dir is not None else dd / "raw"
    out = Path(out_dir) if out_dir is not None else ROOT / "site" / "v3" / "game" / "tracks" / tid
    out.mkdir(parents=True, exist_ok=True)

    frame = compute_frame(spec)
    epsg, x0, y0 = frame["epsg"], frame["x0"], frame["y0"]
    nx, ny, cell = frame["nx"], frame["ny"], frame["cell"]
    z0_outer = -cell * (ny - 1)
    log(f"[{tid}] CRS EPSG:{epsg}, origin ({x0:.0f}, {y0:.0f}), outer grid {nx}x{ny} @ {cell:.0f}m, bbox {tuple(round(v, 4) for v in frame['bbox'])}")

    # 1. Multi-tile DEM (+ optional LiDAR bare-earth ground mosaic from tools/tracks/lidar.py)
    tile_paths = ensure_dem_tiles(frame["bbox"], raw, download=download_dem, log=log)
    lidar_gnd = (raw / "tracks" / f"{tid}_lidar" / "ground.npz") if use_lidar_ground else None
    if lidar_gnd is not None and not lidar_gnd.exists():
        lidar_gnd = None
    dem_obj = MultiTileDEM(tile_paths, frame["bbox"], epsg, x0, y0, lidar_ground=lidar_gnd)
    has_lidar_gnd = dem_obj._lidar is not None
    dem = dem_obj.sample_scene
    h_outer = dem_obj.sample_grid(0.0, z0_outer, nx, ny, cell)
    elev_min, elev_max = float(np.nanmin(h_outer)), float(np.nanmax(h_outer))
    log(f"[{tid}] DEM tiles {[p.name for p in tile_paths]}{' + LiDAR ground' if has_lidar_gnd else ''}, elevation {elev_min:.1f}..{elev_max:.1f} m")

    # 2. Fetch OSM roads + optional buildings (or reuse explicit --osm extract)
    osm_cache = Path(osm_path) if osm_path is not None else raw / "tracks" / f"{tid}_osm.json"
    if osm_path is not None and osm_cache.exists():
        osm_data = json.loads(osm_cache.read_text(encoding="utf-8"))
    else:
        osm_data = fetch_track_osm(frame["bbox"], osm_cache, include_buildings=bool(trk["include_buildings"]), force=force_osm, log=log)
    if fetch_only:
        return {"id": tid, "bbox": frame["bbox"], "dem_tiles": [p.name for p in tile_paths], "osm_cache": str(osm_cache)}

    # 3. Road topology (same SF algorithm, generalized CRS/origin/ocean mask)
    def land_mask(ux: np.ndarray, uy: np.ndarray) -> np.ndarray:
        inside = (ux >= x0) & (ux <= x0 + (nx - 1) * cell) & (uy >= y0) & (uy <= y0 + (ny - 1) * cell)
        if not trk["has_ocean"]:
            return inside
        z_m = dem_obj.sample_utm(ux, uy)
        return inside & (z_m > 0.5)

    hw_set = set(trk["osm_highways"])
    edges, pos, sig_xy, st1 = build_topology(
        osm_cache,
        land_mask,
        log=log,
        x0=x0,
        y0=y0,
        epsg=epsg,
        include_highways=hw_set,
        paved_only=bool(trk.get("paved_only", True)),
        keep_bay_islands=False,
        keep_points=frame["wp_scene"],
    )
    if not edges:
        raise RuntimeError(f"[{tid}] No drivable OSM roads found in bbox {frame['bbox']}")

    # 4. Solve routes on raw topology & optionally prune distant side roads outside corridor
    tr = frame["tr"]
    route_wp_scene = []
    pre_routes = []
    for r in spec["routes"]:
        wps = []
        for w in r["waypoints"]:
            la, lo = parse_latlon(w)
            ux, uy = tr.transform(lo, la)
            wps.append((float(ux - x0), float(-(uy - y0))))
        route_wp_scene.append(wps)
        path, s0, s1 = solve_route_on_graph(edges, pos, wps)
        pre_routes.append((path, s0, s1))

    corridor_r = float(trk.get("road_corridor_m", 0.0))
    if corridor_r > 0:
        before_n = len(edges)
        edges = chain(prune_to_corridor(edges, [{i for i, _ in p} for p, _, _ in pre_routes], corridor_r))
        used_nodes = {e["a"] for e in edges} | {e["b"] for e in edges}
        pos = {n: p for n, p in pos.items() if n in used_nodes}
        log(f"[{tid}] pruned road corridor ({corridor_r:.0f}m) + merged chains: {before_n} -> {len(edges)} edges")

    # 5. Optional OSM building footprints near kept roads
    polys = np.array([], dtype=object)
    bheights = np.zeros(0, dtype=np.float32)
    if trk["include_buildings"]:
        road_union = shapely.union_all([LineString(e["xy"]) for e in edges])
        b_margin = 160.0
        polys, bheights = extract_osm_buildings(
            osm_data,
            epsg,
            x0,
            y0,
            keep_fn=lambda bx, bz: road_union.distance(Point(bx, bz)) <= b_margin,
        )
        log(f"[{tid}] OSM buildings in road corridor: {len(polys)}")

    # 6. SF-quality road shaping (bend rounding, junction pads, smooth vertical profiles, banking)
    cut = fit_widths(edges, polys, log=log)
    # Rural mountain highways have no SF curbside parking lanes: trim excessive boulevard width so tight switchbacks never fold
    if drs.get("sidewalks") is False and drs.get("parked_cars") is False:
        for e in edges:
            lanes = max(1, int(e["lf"]) + int(e["lb"]))
            rural_hw = max(2.8, min(4.2, 1.85 * lanes))
            if e["hw"] > rural_hw:
                e["hw"] = rural_hw

    # 6b. Put the route's own road where the laser survey shows its asphalt, with the height and camber measured there
    if use_lidar_ground and shp["survey"]:
        on_route = {i for wps in route_wp_scene for i, _ in solve_route_on_graph(edges, pos, wps)[0]}
        pts = road_points([edges[i]["xy"] for i in sorted(on_route)], epsg, x0, y0, raw / "tracks" / f"{tid}_lidar", download=download_survey, log=log)
        road = survey_roads(edges, pos, on_route, pts, log=log)
        if road is not None:
            dem = road.wrap(dem)

    part_levels(edges, dem, log=log)
    nodes, arms, st2, _ = shape_roads(
        edges,
        pos,
        dem,
        log=log,
        max_grade=float(shp["max_grade"]),
        max_bank=float(shp["max_bank"]),
        pad_grade=float(shp["pad_grade"]),
        smooth_m=min(float(shp["smooth_m"]), 11.5) if has_lidar_gnd else float(shp["smooth_m"]),
        bend_extra_r=float(shp["bend_extra_r"]),
        min_elev=float(trk["min_elev_m"]),
        smooth_plan=True,
        true_bank=bool(shp.get("true_bank", False)),
        bank_smooth_m=float(shp.get("bank_smooth_m", 38.0)),
    )
    n_sig, n_stop = junction_control(edges, pos, nodes, arms, sig_xy)
    homes = home_bases(edges, polys, bheights)

    # 7. Passages (buildings overlapping a street centerline)
    if len(polys):
        mid = [LineString(e["xy"]) for e in edges if not e["flags"] & 3]
        passages = np.unique(shapely.STRtree(polys).query(mid, predicate="dwithin", distance=1.3)[1])
    else:
        passages = np.zeros(0, dtype=np.uint32)

    # 8. Pack DFR1 roads.bin (nWet=0, no SF wetness tables required)
    blob, new_order, head, streets = pack(edges, nodes, pos, arms, homes, None, passages)
    (out / "roads.bin").write_bytes(blob)

    # 9. Re-solve routes on shaped edges & emit routes.json with gravity-first diagnostics
    out_routes = []
    route_polys_xz = []
    for r, wps in zip(spec["routes"], route_wp_scene):
        path, s0, s1 = solve_route_on_graph(edges, pos, wps)
        line = []
        for k, (ei, d) in enumerate(path):
            q = edges[ei]["pts"][:, :3]
            a = arc_len(q[:, :2])
            lo, hi = 0.0, float(a[-1])
            if k == 0:
                lo, hi = (s0, hi) if d > 0 else (lo, s0)
            if k == len(path) - 1:
                lo, hi = (lo, s1) if d > 0 else (s1, hi)
            s_arr = np.unique(np.concatenate([[lo], a[(a > lo) & (a < hi)], [hi]]))
            v = np.column_stack([np.interp(s_arr, a, q[:, c]) for c in range(3)])
            pts_k = (v if d > 0 else v[::-1]).tolist()
            if line and pts_k and math.hypot(pts_k[0][0] - line[-1][0], pts_k[0][1] - line[-1][1]) < 0.15:
                pts_k = pts_k[1:]
            line += pts_k
        poly = [[round(float(v), 2) for v in (p[0], p[2], p[1])] for p in line]
        diag = route_diagnostics(poly)
        route_polys_xz.append(np.array([[p[0], p[2]] for p in poly], dtype=np.float64))
        out_routes.append({
            "id": r["id"],
            "name": r["name"],
            "zone": tid,
            "district": tid,
            "color": r.get("color", "#5ef2ff"),
            "edges": [[new_order[ei], d] for ei, d in path],
            "s0": round(float(s0), 2),
            "s1": round(float(s1), 2),
            "start": r.get("start_label", r["waypoints"][0]),
            "end": r.get("end_label", r["waypoints"][-1]),
            "length": diag["length_m"],
            "drop": diag["drop_m"],
            "drop_m": diag["drop_m"],
            "climb_m": diag["climb_m"],
            "pushed_m": diag["pushed_m"],
            "poly": poly,
            "wetCols": [],
        })
        log(
            f"[{tid}] route {r['id']}: {diag['length_m']:.0f}m, drop {diag['drop_m']:.1f}m, "
            f"climb {diag['climb_m']:.1f}m, max_grade {diag['max_grade']*100:.1f}%, pushed {diag['pushed_m']:.0f}m"
        )
    (out / "routes.json").write_text(json.dumps({"routes": out_routes}, separators=(",", ":")), encoding="utf-8")

    # 10. Press outer terrain & fine 10m corridor patches, write DFT2 (or DFT1 if within +-300m)
    for n, dn in nodes.items():
        dn["span"] = all(edges[i]["flags"] & 3 for i in arms[n])
    press_kw = {"down_lim": float(shp["press_down_m"]), "up_lim": float(shp["press_up_m"]), "under_m": float(shp["under_m"])}
    P_all = ribbon_samples(edges, nodes, pos)
    H_outer, bad_o, tot_o = press_terrain(h_outer, 0.0, z0_outer, cell, P_all, below=ribbon_samples(edges, nodes, pos, bridges=True), **press_kw)
    write_terrain(out / "terrain_city.bin", H_outer, 0.0, z0_outer, cell)
    log(f"[{tid}] terrain_city.bin ({nx}x{ny}@{cell:.0f}m): {bad_o}/{tot_o} points above pavement")

    fine_cell = float(trk["fine_cell_m"])
    patches = plan_fine_patches(
        route_polys_xz,
        0.0,
        (nx - 1) * cell,
        z0_outer,
        0.0,
        patch_m=float(trk["fine_patch_m"]),
        corridor_m=float(trk["fine_corridor_m"]),
        fine_cell=fine_cell,
        outer_cell=cell,
    )
    # Remove any orphaned fine patches from previous builds with different bounds
    for old_p in out.glob("terrain_p*.bin"):
        old_p.unlink(missing_ok=True)
    districts = {}
    for pname, px0, pz0, psize in patches:
        box = (px0 - 30, pz0 - 30, px0 + psize + 30, pz0 + psize + 30)
        P_loc = ribbon_samples(edges, nodes, pos, box)
        if len(P_loc) == 0:
            continue
        pn = int(round(psize / fine_cell)) + 1
        f_raw = dem_obj.sample_grid(px0, pz0, pn, pn, fine_cell)
        F, bad_f, tot_f = press_terrain(f_raw, px0, pz0, fine_cell, P_loc, below=ribbon_samples(edges, nodes, pos, box, bridges=True), **press_kw)
        if tot_f == 0:
            continue
        fname = f"terrain_{pname}.bin"
        write_terrain(out / fname, F, px0, pz0, fine_cell)
        districts[pname] = {"terrain": fname, "x0": px0, "z0": pz0, "size": psize}
        log(f"[{tid}] {fname} ({pn}x{pn}@{fine_cell:.0f}m): {bad_f}/{tot_f} points above pavement")

    # 10b. Wide-area distant horizon vista DEM (±25 km @ 180 m -> ~150-250 KB) for long mountain sight lines
    vista_pad = 25000.0
    vista_cell = 180.0
    vx0 = -vista_pad
    vz0 = z0_outer - vista_pad
    vnx = int(math.ceil(((nx - 1) * cell + 2.0 * vista_pad) / vista_cell)) + 1
    vnz = int(math.ceil(((ny - 1) * cell + 2.0 * vista_pad) / vista_cell)) + 1
    h_vista = sample_vista_grid(raw, epsg, x0, y0, vx0, vz0, vnx, vnz, vista_cell, has_ocean=bool(trk["has_ocean"]))
    vista_file = "terrain_vista.bin"
    write_terrain(out / vista_file, h_vista, vx0, vz0, vista_cell)
    log(f"[{tid}] {vista_file} ({vnx}x{vnz}@{vista_cell:.0f}m, {(out / vista_file).stat().st_size / 1024:.0f} KB)")

    # 11. Pack buildings.bin (always valid BLD1, even if 0 buildings)
    b_blob, b_stats = pack_scene_buildings(polys, bheights, dem)
    (out / "buildings.bin").write_bytes(b_blob)

    # 12. Hash worldId and write roads.json + meta.json
    hh = hashlib.sha256()
    for fn in ("roads.bin", "routes.json", "terrain_city.bin", "buildings.bin", *(v["terrain"] for v in districts.values())):
        hh.update((out / fn).read_bytes())
    stats = {
        **st1,
        **st2,
        "streets_narrowed": cut,
        "signals": n_sig,
        "stop_junctions": n_stop,
        "homes": sum(map(len, homes)),
        "buildings": b_stats["boxes"] + b_stats["polygons"],
        "fine_patches": len(districts),
    }
    roads_meta = {
        "worldId": hh.hexdigest()[:16],
        "bytes": len(blob),
        "tiles": head["tiles"],
        "districts": districts,
        "streets": streets,
        "stats": stats,
    }
    (out / "roads.json").write_text(json.dumps(roads_meta, separators=(",", ":")), encoding="utf-8")

    track_meta = {
        "id": tid,
        "name": trk["name"],
        "online": trk.get("online") is True,
        "crs": f"EPSG:{epsg}",
        "x0": x0,
        "y0": y0,
        **first_zero(out / "meta.json", x0, y0),
        "cell_m": cell,
        "nx": nx,
        "ny": ny,
        "lat": frame["lat"],
        "lon": frame["lon"],
        "min_elev_m": round(elev_min, 1),
        "max_elev_m": round(elev_max, 1),
        "view_ex": float(trk["view_ex"]),
        "has_ocean": bool(trk["has_ocean"]),
        "has_buildings": bool(b_stats["boxes"] + b_stats["polygons"] > 0),
        "vista": vista_file,
        "dressing": drs,
        "shaping": shp,
        "buildings": b_stats,
        "routes": [{k: r[k] for k in ("id", "name", "length", "drop", "climb_m", "pushed_m")} for r in out_routes],
        "seconds": round(time.time() - t0, 1),
    }
    (out / "meta.json").write_text(json.dumps(track_meta, indent=1), encoding="utf-8")
    total_kb = sum((out / fn).stat().st_size for fn in ("roads.bin", "roads.json", "routes.json", "terrain_city.bin", "buildings.bin", "meta.json", *(v["terrain"] for v in districts.values()))) / 1024.0
    log(f"[{tid}] built in {track_meta['seconds']}s -> {out} ({total_kb:.0f} KB total)")
    return track_meta


def main(argv: list[str] | None = None) -> int:
    """CLI entry point for building a track from a TOML spec or direct road coordinates."""
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("spec", nargs="?", type=Path, help="Path to track TOML spec (e.g. tracks/mt-hamilton.toml)")
    ap.add_argument("--id", dest="track_id", help="Track slug when building directly from --waypoints")
    ap.add_argument("--name", help="Display name for the track")
    ap.add_argument("--waypoints", nargs="+", help="Ordered 'lat,lon' road coordinates (start [via...] end)")
    ap.add_argument("--view-ex", type=float, default=None, help="Vertical exaggeration stored in meta.json (default 1.0)")
    ap.add_argument("--corridor-m", type=float, default=None, help="Outer terrain margin around route (m)")
    ap.add_argument("--road-corridor-m", type=float, default=None, help="Road retention margin around route (m; 0 = keep all)")
    ap.add_argument("--no-buildings", action="store_true", help="Skip OSM building footprints")
    ap.add_argument("--no-download", action="store_true", help="Fail instead of downloading missing USGS 3DEP DEM tiles")
    ap.add_argument("--osm", type=Path, default=None, help="Explicit local OSM JSON extract (skips Overpass fetch)")
    ap.add_argument("--force-osm", action="store_true", help="Re-fetch Overpass OSM data ignoring local cache")
    ap.add_argument("--fetch-only", action="store_true", help="Only fetch/cache DEM and OSM inputs, then exit")
    ap.add_argument("--out", type=Path, default=None, help="Output directory (default: site/v3/game/tracks/<id>)")
    args = ap.parse_args(argv)

    if args.spec is not None:
        spec = load_track_spec(args.spec)
    elif args.waypoints and len(args.waypoints) >= 2:
        tid = args.track_id or "custom-track"
        spec = {
            "track": {**DEFAULT_TRACK, "id": tid, "name": args.name or tid},
            "shaping": dict(DEFAULT_SHAPING),
            "dressing": dict(DEFAULT_DRESSING),
            "routes": [{"id": tid, "name": args.name or tid, "color": "#5ef2ff", "waypoints": args.waypoints}],
        }
    else:
        ap.error("Provide a track .toml file OR --waypoints with at least 2 'lat,lon' coordinates")

    if args.view_ex is not None:
        spec["track"]["view_ex"] = args.view_ex
    if args.corridor_m is not None:
        spec["track"]["corridor_m"] = args.corridor_m
    if args.road_corridor_m is not None:
        spec["track"]["road_corridor_m"] = args.road_corridor_m
    if args.no_buildings:
        spec["track"]["include_buildings"] = False

    build_track(spec, out_dir=args.out, osm_path=args.osm, download_dem=not args.no_download, download_survey=not args.no_download, force_osm=args.force_osm, fetch_only=args.fetch_only)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
