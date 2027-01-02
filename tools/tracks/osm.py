"""OpenStreetMap road & building extraction and BLD1 packing for arbitrary geographic bounding boxes."""
from __future__ import annotations

import heapq
import json
import math
import re
import struct
import sys
import time
from pathlib import Path
from typing import Callable

import numpy as np
import shapely
from pyproj import Transformer
from shapely.geometry import Polygon

sys.path[:0] = [str(Path(__file__).resolve().parents[2]), str(Path(__file__).resolve().parents[1] / "game")]

from roadgraph import RIDE_HIGHWAYS, UNPAVED_SURFACES  # noqa: E402

MIRRORS = [
    "https://overpass-api.de/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
    "https://overpass.private.coffee/api/interpreter",
]
UA = {"User-Agent": "deathfog-track-builder/0.1 (github.com/George-The-G/SF-DEATH-FOG-DETECTION)", "Accept": "application/json"}

DEFAULT_HEIGHT_BY_TYPE = {
    "observatory": 14.0,
    "dome": 14.0,
    "tower": 18.0,
    "apartments": 12.0,
    "commercial": 10.0,
    "retail": 7.5,
    "industrial": 9.0,
    "warehouse": 8.5,
    "school": 9.0,
    "public": 9.0,
    "barn": 6.5,
    "farm": 6.5,
    "house": 6.0,
    "detached": 6.0,
    "residential": 6.5,
    "cabin": 4.5,
    "garage": 3.8,
    "shed": 3.5,
    "greenhouse": 3.5,
    "roof": 4.0,
}

_NUM_RE = re.compile(r"([0-9]+(?:\.[0-9]+)?)")


def fetch_track_osm(
    bbox: tuple[float, float, float, float],
    cache_path: Path,
    *,
    include_buildings: bool = True,
    force: bool = False,
    log: Callable[[str], None] = print,
) -> dict:
    """Fetch OSM highways, signals, stop signs, crossings, speed humps, gates, wooden poles, street lamps, and optional buildings in bbox (s, w, n, e) with local JSON caching."""
    import requests

    cache_path = Path(cache_path)
    if cache_path.exists() and not force:
        return json.loads(cache_path.read_text(encoding="utf-8"))
    cache_path.parent.mkdir(parents=True, exist_ok=True)
    s, w, n, e = bbox
    parts = [
        f'way["highway"]({s:.5f},{w:.5f},{n:.5f},{e:.5f});',
        f'node["highway"="traffic_signals"]({s:.5f},{w:.5f},{n:.5f},{e:.5f});',
        f'node["barrier"~"gate"]({s:.5f},{w:.5f},{n:.5f},{e:.5f});',
        f'node["highway"="stop"]({s:.5f},{w:.5f},{n:.5f},{e:.5f});',
        f'node["highway"="crossing"]["crossing"="traffic_signals"]({s:.5f},{w:.5f},{n:.5f},{e:.5f});',
        f'node["traffic_calming"]({s:.5f},{w:.5f},{n:.5f},{e:.5f});',
        f'node["power"="pole"]({s:.5f},{w:.5f},{n:.5f},{e:.5f});',
        f'node["highway"="street_lamp"]({s:.5f},{w:.5f},{n:.5f},{e:.5f});',
    ]
    if include_buildings:
        parts.append(f'way["building"]({s:.5f},{w:.5f},{n:.5f},{e:.5f});')
    q = f'[out:json][timeout:120];({"".join(parts)});out body;>;out skel qt;'
    err = None
    for attempt in range(3):
        for url in MIRRORS:
            try:
                log(f"fetching OSM from {url} (attempt {attempt + 1}) ...")
                r = requests.post(url, data={"data": q}, timeout=150, headers=UA)
                if r.status_code == 200 and r.text.lstrip().startswith("{"):
                    data = r.json()
                    if "elements" in data:
                        cache_path.write_text(r.text, encoding="utf-8")
                        log(f"saved {cache_path} ({len(data['elements'])} elements)")
                        return data
                err = f"{url} -> HTTP {r.status_code}"
            except Exception as ex:
                err = f"{url} -> {ex!r}"
        time.sleep(4)
    raise RuntimeError(f"Overpass fetch failed: {err}")


TAIL_M, TAIL_NEAR_M = 260.0, 40.0  # how much of the dirt goes on beyond a run, and how near its first or last point the dirt has to begin
TAIL_OF = RIDE_HIGHWAYS | {"track"}


def dirt_tails(osm: dict, ends: list[tuple[float, float]]) -> list[dict]:
    """Where a run begins or ends at the point where the asphalt does, the first metres of the dirt beyond it, as ways of the paved road: [{type, id, nodes, tags}].
    Without them the world would stop there: the cars that come up the run have to drive on out of sight. ends: (lat, lon) of the first and the last point of every run."""
    at = {e["id"]: (e["lat"], e["lon"]) for e in osm["elements"] if e["type"] == "node"}

    def far(a: tuple[float, float], b: tuple[float, float]) -> float:
        return math.hypot((a[1] - b[1]) * 111320.0 * math.cos(math.radians(a[0])), (a[0] - b[0]) * 110574.0)

    ways = [e for e in osm["elements"] if e["type"] == "way" and e.get("tags", {}).get("highway") in TAIL_OF and e["tags"].get("area") != "yes"]
    dirt = [w for w in ways if w["tags"].get("surface", "").lower() in UNPAVED_SURFACES or "tracktype" in w["tags"] or w["tags"]["highway"] == "track"]
    hard = {n for w in ways if not any(w is d for d in dirt) for n in (w["nodes"][0], w["nodes"][-1])}
    out = []
    for end in ends:
        begins = [(far(at[n], end), n, w) for w in dirt for n in (w["nodes"][0], w["nodes"][-1]) if n in hard and n in at]
        if not begins or min(begins, key=lambda b: b[0])[0] > TAIL_NEAR_M:
            continue
        _, node, way = min(begins, key=lambda b: b[0])
        name, line, left = way["tags"].get("name"), [node], TAIL_M
        while way is not None and left > 0:
            for n in (way["nodes"] if way["nodes"][0] == line[-1] else way["nodes"][::-1])[1:]:
                if n not in at or left <= 0:
                    break
                left -= far(at[line[-1]], at[n])
                line.append(n)
            way = next((w for w in dirt if w is not way and line[-1] in (w["nodes"][0], w["nodes"][-1]) and w["tags"].get("name") == name and not set(w["nodes"]) - {line[-1]} & set(line)), None)
        out.append({"type": "way", "id": -1 - len(out), "nodes": line, "tags": {"highway": "residential", **({"name": name} if name else {})}})
    return out


KNOWN_M = 30.0  # how near a way a place has to be that somebody names on it


def known_roads(osm: dict, rows: list[dict]) -> dict:
    """The map with the ways that [[surface]] in level.toml speaks of taken as streets, also where the map calls them unpaved: whoever knows the road goes before the tag.
    Only for which streets are built; what each piece is like to ride stays with surface.py, which reads the map as it is. rows: [{from, to}] as "lat,lon"; a way counts when it is the
    nearest to one of the two, or lies on the shortest way between them."""
    def unpaved(t: dict) -> bool:
        return t.get("highway") in RIDE_HIGHWAYS and (t.get("surface", "").lower() in UNPAVED_SURFACES or "tracktype" in t)

    ways = [e for e in osm["elements"] if e["type"] == "way" and e.get("tags", {}).get("highway") in RIDE_HIGHWAYS]
    if not rows or not any(unpaved(w["tags"]) for w in ways):
        return osm
    at = {e["id"]: (e["lat"], e["lon"]) for e in osm["elements"] if e["type"] == "node"}

    def nearest(place: str) -> tuple[set, int | None]:
        """The ways nearest to a place, more than one where they meet, and the node of theirs nearest to it."""
        la, lo = map(float, place.split(","))
        kx, ky = 111320.0 * math.cos(math.radians(la)), 110574.0
        off, node = {}, {}
        for i, w in enumerate(ways):
            xy = [((at[n][1] - lo) * kx, (at[n][0] - la) * ky, n) for n in w["nodes"] if n in at]
            for (x0, y0, _), (x1, y1, _) in zip(xy, xy[1:]):
                dx, dy = x1 - x0, y1 - y0
                t = min(1.0, max(0.0, -(x0 * dx + y0 * dy) / (dx * dx + dy * dy or 1.0)))
                off[i] = min(off.get(i, math.inf), math.hypot(x0 + t * dx, y0 + t * dy))
            if xy:
                node[i] = min(xy, key=lambda p: math.hypot(p[0], p[1]))[2]
        least = min(off.values(), default=math.inf)
        if least > KNOWN_M:
            return set(), None
        return {i for i, d in off.items() if d <= least + 0.5}, node[min(off, key=off.get)]

    roads: dict[int, list] = {}
    for i, w in enumerate(ways):
        line = [n for n in w["nodes"] if n in at]
        for a, b in zip(line, line[1:]):
            d = math.hypot((at[a][1] - at[b][1]) * 111320.0 * math.cos(math.radians(at[a][0])), (at[a][0] - at[b][0]) * 110574.0)
            roads.setdefault(a, []).append((b, d, i))
            roads.setdefault(b, []).append((a, d, i))

    def between(a: int, b: int) -> set:
        """The ways of the shortest way from one node to another."""
        far, back, heap = {a: 0.0}, {}, [(0.0, a)]
        while heap:
            d, n = heapq.heappop(heap)
            if n == b:
                break
            if d > far[n]:
                continue
            for m, l, i in roads.get(n, []):
                if d + l < far.get(m, math.inf):
                    far[m], back[m] = d + l, (n, i)
                    heapq.heappush(heap, (d + l, m))
        out, n = set(), b
        while n in back and n != a:
            n, i = back[n]
            out.add(i)
        return out

    known = set()
    for r in rows:
        (on0, a), (on1, b) = nearest(r["from"]), nearest(r["to"])
        known |= on0 | on1 | (between(a, b) if a is not None and b is not None else set())
    ids = {ways[i]["id"] for i in known if unpaved(ways[i]["tags"])}
    return {**osm, "elements": [{**e, "tags": {k: v for k, v in e["tags"].items() if k not in ("surface", "tracktype")}} if e["type"] == "way" and e["id"] in ids else e for e in osm["elements"]]}


def _parse_height_m(tags: dict) -> float:
    """Estimate building height (m) from OSM height, building:levels, or building type tags."""
    raw_h = tags.get("height") or tags.get("building:height") or ""
    if raw_h:
        m = _NUM_RE.search(str(raw_h))
        if m:
            val = float(m.group(1))
            if "ft" in str(raw_h).lower() or "'" in str(raw_h):
                val *= 0.3048
            if 2.0 <= val <= 350.0:
                return val
    raw_lvl = tags.get("building:levels") or ""
    if raw_lvl:
        m = _NUM_RE.search(str(raw_lvl))
        if m:
            val = float(m.group(1)) * 3.2 + 0.8
            if 2.5 <= val <= 350.0:
                return val
    btype = str(tags.get("building", "yes")).lower()
    if "observatory" in str(tags.get("man_made", "")).lower() or "dome" in str(tags.get("roof:shape", "")).lower():
        return 14.0
    return DEFAULT_HEIGHT_BY_TYPE.get(btype, 6.0)


def extract_osm_buildings(
    osm: dict,
    epsg: int,
    x0: float,
    y0: float,
    *,
    keep_fn: Callable[[float, float], bool] | None = None,
    min_area: float = 15.0,
) -> tuple[np.ndarray, np.ndarray]:
    """Extract OSM building footprints as scene-coordinate (x east, z -north) shapely polygons and height array (m)."""
    ll = {e["id"]: (float(e["lon"]), float(e["lat"])) for e in osm.get("elements", ()) if e["type"] == "node"}
    ways = [
        e for e in osm.get("elements", ())
        if e["type"] == "way" and "building" in e.get("tags", {}) and len(e.get("nodes", ())) >= 4
    ]
    if not ways:
        return np.array([], dtype=object), np.zeros(0, dtype=np.float32)
    nids = sorted({n for w in ways for n in w["nodes"] if n in ll})
    tr = Transformer.from_crs(4326, epsg, always_xy=True)
    xs, ys = tr.transform([ll[n][0] for n in nids], [ll[n][1] for n in nids])
    pos = {n: (float(x - x0), float(-(y - y0))) for n, x, y in zip(nids, xs, ys)}
    polys, heights = [], []
    for w in ways:
        pts = [pos[n] for n in w["nodes"] if n in pos]
        if len(pts) < 4:
            continue
        if pts[0] != pts[-1]:
            pts.append(pts[0])
        p = shapely.make_valid(Polygon(pts))
        if p.is_empty:
            continue
        parts = [g for g in (getattr(p, "geoms", [p])) if g.geom_type == "Polygon" and g.area >= min_area]
        if not parts:
            continue
        h = _parse_height_m(w.get("tags", {}))
        for g in parts:
            c = g.centroid
            if keep_fn is not None and not keep_fn(float(c.x), float(c.y)):
                continue
            polys.append(g)
            heights.append(h)
    if not polys:
        return np.array([], dtype=object), np.zeros(0, dtype=np.float32)
    return np.array(polys, dtype=object), np.array(heights, dtype=np.float32)


def _pad4(b: bytes) -> bytes:
    """Pad bytes to a 4-byte boundary."""
    return b + b"\x00" * (-len(b) % 4)


def pack_scene_buildings(
    polys_scene: np.ndarray,
    heights: np.ndarray,
    ground_fn: Callable[[np.ndarray, np.ndarray], np.ndarray],
    *,
    min_area: float = 15.0,
    min_h: float = 3.0,
    rect_min: float = 0.7,
    box_max_area: float = 1500.0,
    h_q: float = 0.1,
    wd_q: float = 0.5,
    skirt: float = 0.3,
) -> tuple[bytes, dict]:
    """Pack scene-coordinate (x east, z -north) building polygons into BLD1 bytes with dynamic XY quantization."""
    if polys_scene is None or len(polys_scene) == 0:
        header = b"BLD1" + struct.pack("<III", 0, 0, 0) + struct.pack("<fff", 0.3, h_q, wd_q)
        return header, {"boxes": 0, "polygons": 0, "polygon_vertices": 0, "min_area_m2": min_area, "bytes": len(header)}

    # Convert scene (x, z) -> (east, north) = (x, -z) for BLD1 encoding
    parts = np.array([shapely.transform(g, lambda xy: np.column_stack([xy[:, 0], -xy[:, 1]])) for g in polys_scene], dtype=object)
    hgt = np.maximum(np.asarray(heights, dtype=np.float64), min_h)
    area = shapely.area(parts)
    keep = area >= min_area
    parts, hgt, area = parts[keep], hgt[keep], area[keep]
    if len(parts) == 0:
        return pack_scene_buildings(np.array([], dtype=object), np.zeros(0), ground_fn)

    bounds = shapely.bounds(parts)
    max_coord = float(max(bounds[:, 2].max(), bounds[:, 3].max(), 1.0))
    xy_q = max(0.3, math.ceil((max_coord / 64000.0) * 10.0) / 10.0)

    mrr = shapely.minimum_rotated_rectangle(parts)
    marea = np.maximum(shapely.area(mrr), 1e-6)
    rect = area / marea
    good = shapely.get_type_id(mrr) == 3
    rc = np.zeros((len(parts), 5, 2))
    rc[good] = shapely.get_coordinates(mrr[good]).reshape(-1, 5, 2)
    e1, e2 = rc[:, 1] - rc[:, 0], rc[:, 2] - rc[:, 1]
    w, d = np.hypot(*e1.T), np.hypot(*e2.T)
    ang = np.mod(np.arctan2(e1[:, 1], e1[:, 0]), np.pi)
    ctr = rc[:, :4].mean(axis=1)
    inside = (ctr[:, 0] > 0) & (ctr[:, 1] > 0) & (ctr[:, 0] < 65000 * xy_q) & (ctr[:, 1] < 65000 * xy_q)
    is_box = good & (rect >= rect_min) & (area <= box_max_area) & (w < 255 * wd_q) & (d < 255 * wd_q) & (w >= 0.5) & (d >= 0.5) & inside
    is_poly = ~is_box & inside

    u16 = lambda a: np.clip(np.round(a), 0, 65535).astype("<u2")  # noqa: E731
    u8 = lambda a: np.clip(np.round(a), 0, 255).astype("u1")      # noqa: E731

    bi = np.where(is_box)[0]
    if len(bi):
        pts = np.concatenate([ctr[bi, None, :], rc[bi, :4]], axis=1)
        gh = ground_fn(pts[..., 0].ravel(), -pts[..., 1].ravel()).reshape(pts.shape[:2])
        ground_c = gh[:, 0]
        base = np.maximum(gh.min(axis=1) - skirt, 0.0)
        roof = ground_c + hgt[bi]
        bh = np.maximum(roof - base, 1.0)
        key = np.lexsort((ctr[bi, 0] // 100, ctr[bi, 1] // 100, ctr[bi, 0] // 1000, ctr[bi, 1] // 1000))
        ctr_b, base, bh, w_b, d_b, ang_b = ctr[bi][key], base[key], bh[key], w[bi][key], d[bi][key], ang[bi][key]
    else:
        ctr_b = np.zeros((0, 2))
        base = bh = w_b = d_b = ang_b = np.zeros(0)
    nb = len(bi)
    box_arrays = [
        u16(ctr_b[:, 0] / xy_q),
        u16(ctr_b[:, 1] / xy_q),
        u16(base / h_q),
        u16(bh / h_q),
        u8(w_b / wd_q),
        u8(d_b / wd_q),
        u8(ang_b / np.pi * 256),
    ]

    nv, pbase, phgt, verts = [], [], [], []
    for gi in np.where(is_poly)[0]:
        g = Polygon(parts[gi].exterior)
        s = g.simplify(1.0)
        tol = 1.0
        while (s.is_empty or s.geom_type != "Polygon" or len(s.exterior.coords) - 1 > 250) and tol < 8:
            tol *= 2
            s = g.simplify(tol)
        if s.is_empty or s.geom_type != "Polygon" or s.area < min_area * 0.5:
            continue
        c = np.array(s.exterior.coords)[:-1]
        if len(c) < 3 or c.min() < 0 or c.max() > 65000 * xy_q:
            continue
        gv = ground_fn(c[:, 0], -c[:, 1])
        cc = s.centroid
        gc = float(ground_fn(np.array([cc.x]), np.array([-cc.y]))[0])
        b = max(float(gv.min()) - skirt, 0.0)
        nv.append(len(c))
        pbase.append(b)
        phgt.append(max(gc + hgt[gi] - b, 1.0))
        verts.append(c)
    npoly = len(nv)
    nvert = int(sum(nv))
    out = [b"BLD1", struct.pack("<III", nb, npoly, nvert), struct.pack("<fff", xy_q, h_q, wd_q)]
    poly_arrays = [
        u8(nv),
        u16(np.array(pbase) / h_q),
        u16(np.array(phgt) / h_q),
        u16(np.concatenate(verts).ravel() / xy_q) if npoly else np.zeros(0, "<u2"),
    ]
    blob = b"".join(_pad4(x) for x in out) + b"".join(_pad4(a.tobytes()) for a in box_arrays + poly_arrays)
    stats = {
        "boxes": int(nb),
        "polygons": int(npoly),
        "polygon_vertices": nvert,
        "min_area_m2": min_area,
        "xy_q": xy_q,
        "bytes": len(blob),
    }
    return blob, stats
