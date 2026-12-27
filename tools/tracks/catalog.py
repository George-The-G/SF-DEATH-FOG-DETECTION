"""Track catalog generator, route WGS84 projection, preview thumbnail renderer, & dynamic TOML spec builder.

Usage:
    python tools/tracks/catalog.py [--tracks-dir site/v3/game/tracks] [--out site/v3/game/tracks/catalog.json]
"""
from __future__ import annotations

import argparse
import hashlib
import json
import math
import re
import struct
import sys
import time
import tomllib
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from pyproj import Transformer

REPO_ROOT = Path(__file__).resolve().parents[2]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from microclimate.paths import data_dir  # noqa: E402


# @sec: spec validation & deterministic track id
def slugify_track_id(name: str, waypoints: list[tuple[float, float]]) -> str:
    """Create a safe, deterministic URL slug from track name + rounded start/end coordinates."""
    base = re.sub(r"[^a-z0-9]+", "-", (name or "custom-road").lower()).strip("-")[:32] or "custom-road"
    sig = "|".join(f"{la:.4f},{lo:.4f}" for la, lo in waypoints)
    h = hashlib.sha1(sig.encode("utf-8")).hexdigest()[:6]
    return f"{base}-{h}"


def validate_waypoints(raw_waypoints: list[str]) -> list[tuple[float, float]]:
    """Validate 'lat,lon' waypoint strings and enforce reasonable world-drop bounds (<= 45 km span)."""
    if not isinstance(raw_waypoints, list) or len(raw_waypoints) < 2 or len(raw_waypoints) > 12:
        raise ValueError("Expected 2 to 12 'lat,lon' waypoints")
    pts: list[tuple[float, float]] = []
    for w in raw_waypoints:
        parts = [p.strip() for p in str(w).split(",")]
        if len(parts) != 2:
            raise ValueError(f"Invalid coordinate: {w!r}")
        la, lo = float(parts[0]), float(parts[1])
        if not (-85.0 <= la <= 85.0 and -180.0 <= lo <= 180.0):
            raise ValueError(f"Out-of-range coordinate: {la},{lo}")
        pts.append((la, lo))
    span_km = 0.0
    for (a0, o0), (a1, o1) in zip(pts, pts[1:]):
        k = math.cos(math.radians(0.5 * (a0 + a1))) * 111.32
        span_km += math.hypot((o1 - o0) * k, (a1 - a0) * 110.57)
    if span_km < 0.15:
        raise ValueError("Start and finish are too close together (< 150 m)")
    if span_km > 45.0:
        raise ValueError(f"Route span ({span_km:.1f} km) exceeds 45 km single-track limit")
    return pts


def dynamic_spec(
    *,
    track_id: str,
    name: str,
    waypoints: list[tuple[float, float]],
    has_ocean: bool = False,
    online: bool = False,
) -> str:
    """The text of a safe TOML track spec for tools/tracks/build_track.py / build_all.py."""
    safe_name = re.sub(r'["\\\r\n]+', " ", name).strip()[:80] or track_id
    wp_lines = "\n".join(f'  "{la:.5f},{lo:.5f}",' for la, lo in waypoints)
    return f"""# Auto-generated Overworld track spec
[track]
{"online = true" + chr(10) if online else ""}id = "{track_id}"
name = "{safe_name}"
corridor_m = 1600
road_corridor_m = 450
fine_corridor_m = 400
fine_patch_m = 2000
terrain_cell_m = 20.0
fine_cell_m = 10.0
view_ex = 1.0
min_elev_m = -100.0
has_ocean = {"true" if has_ocean else "false"}
include_buildings = true
paved_only = true

[shaping]
max_grade = 0.24
max_bank = 0.055
pad_grade = 0.12
smooth_m = 14.0
bend_extra_r = 3.5
press_down_m = 18.0
press_up_m = 8.0
under_m = 0.15

[dressing]
lamps = false
parked_cars = false
wires = false
trees = true
sidewalks = false
guardrails = true

[[route]]
id = "{track_id}-run"
name = "{safe_name}"
color = "#5ef2ff"
waypoints = [
{wp_lines}
]
"""


def write_dynamic_spec(out_toml: Path, **spec) -> Path:
    """Write dynamic_spec(**spec) to a file."""
    out_toml.parent.mkdir(parents=True, exist_ok=True)
    out_toml.write_text(dynamic_spec(**spec), encoding="utf-8")
    return out_toml


# @sec: route WGS84 projection & thumbnail rendering
def _read_dft_grid(path: Path) -> tuple[float, float, float, np.ndarray]:
    """Decode DFT1/DFT2 terrain_city.bin into (x0, z0, cell, h[nz, nx])."""
    buf = path.read_bytes()
    magic = buf[:4]
    if magic not in (b"DFT1", b"DFT2"):
        raise ValueError(f"Unsupported terrain format: {magic!r}")
    v2 = magic == b"DFT2"
    if v2:
        _, nx, nz, x0, z0, cell, y_base, y_scale = struct.unpack_from("<4sIIfffff", buf, 0)
        off = 32
    else:
        _, nx, nz, x0, z0, cell = struct.unpack_from("<4sIIfff", buf, 0)
        y_base, y_scale, off = 0.0, 0.01, 24
    d = np.frombuffer(buf, "<i2", count=nx * nz, offset=off).reshape(nz, nx)
    h = np.empty((nz, nx), dtype=np.float32)
    first = 0
    for j in range(nz):
        first += int(d[j, 0])
        h[j, :] = y_base + (first + np.cumsum(np.concatenate(([0], d[j, 1:].astype(np.int64))))) * y_scale
    return float(x0), float(z0), float(cell), h


def render_track_preview(track_dir: Path, meta: dict, routes: list[dict], *, force: bool = False) -> str | None:
    """Render a compact 480x270 preview.jpg combining ground_albedo.jpg, terrain hillshade, and primary route."""
    out_p = track_dir / "preview.jpg"
    if out_p.exists() and not force:
        return out_p.name
    terr_p = track_dir / "terrain_city.bin"
    if not terr_p.exists():
        return None
    try:
        x0, z0, cell, h = _read_dft_grid(terr_p)
        nz, nx = h.shape
        w_m = max(1.0, (nx - 1) * cell)
        d_m = max(1.0, (nz - 1) * cell)

        gy, gx = np.gradient(h, cell)
        nx_v, ny_v, nz_v = -gx, -gy, np.ones_like(gx)
        nlen = np.sqrt(nx_v * nx_v + ny_v * ny_v + nz_v * nz_v)
        shade = np.clip((nx_v * -0.55 + ny_v * 0.45 + nz_v * 0.7) / np.maximum(nlen, 1e-4), 0.25, 1.15)
        shade_img = Image.fromarray(np.clip(shade * 220.0, 0, 255).astype(np.uint8), mode="L")

        alb_p = track_dir / "ground_albedo.jpg"
        W, H = 480, 270
        if alb_p.exists():
            alb = Image.open(alb_p).convert("RGB").resize((W, H), Image.Resampling.BILINEAR)
            sh = shade_img.resize((W, H), Image.Resampling.BILINEAR)
            arr = np.asarray(alb, dtype=np.float32) * (0.45 + 0.65 * (np.asarray(sh, dtype=np.float32)[..., None] / 255.0))
            canvas = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8))
        else:
            sh = shade_img.resize((W, H), Image.Resampling.BILINEAR)
            g = np.asarray(sh, dtype=np.float32)
            rgb = np.stack([g * 0.42, g * 0.50, g * 0.58], axis=-1)
            canvas = Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8))

        if routes and routes[0].get("poly"):
            poly = routes[0]["poly"]
            draw = ImageDraw.Draw(canvas)
            pts = []
            for p in poly:
                u = (float(p[0]) - x0) / w_m
                v = 1.0 - (float(p[2]) - z0) / d_m
                pts.append((u * W, v * H))
            if len(pts) >= 2:
                draw.line(pts, fill=(9, 15, 30), width=6)
                draw.line(pts, fill=(94, 242, 255), width=3)
                sx, sy = pts[0]
                ex, ey = pts[-1]
                draw.ellipse((sx - 5, sy - 5, sx + 5, sy + 5), fill=(94, 242, 255), outline=(9, 15, 30))
                draw.ellipse((ex - 5, ey - 5, ex + 5, ey + 5), fill=(242, 194, 48), outline=(9, 15, 30))

        canvas.save(out_p, format="JPEG", quality=82, optimize=True)
        return out_p.name
    except Exception:
        return None


def _route_wgs84(meta: dict, poly: list, max_pts: int = 38) -> list[list[float]]:
    """Convert a track route's scene [x, y, z] poly into simplified WGS84 [[lat, lon], ...]."""
    crs = str(meta.get("crs") or "")
    if not crs or not poly:
        return []
    epsg = int(crs.split(":")[-1])
    x0, y0 = float(meta["x0"]), float(meta["y0"])
    tr = Transformer.from_crs(epsg, 4326, always_xy=True)
    n = len(poly)
    if n <= max_pts:
        idxs = list(range(n))
    else:
        idxs = sorted({0, n - 1, *(int(round(i * (n - 1) / (max_pts - 1))) for i in range(max_pts))})
    ux = [x0 + float(poly[i][0]) for i in idxs]
    uy = [y0 - float(poly[i][2]) for i in idxs]
    lons, lats = tr.transform(ux, uy)
    return [[round(float(la), 5), round(float(lo), 5)] for la, lo in zip(lats, lons)]


def _find_spec_waypoints(tid: str) -> tuple[list[str] | None, bool]:
    """Return (waypoints, editable) if a track has a matching .toml spec in data/raw/tracks/ or tracks/."""
    raw_toml = Path(data_dir()) / "raw" / "tracks" / f"{tid}.toml"
    repo_toml = REPO_ROOT / "tracks" / f"{tid}.toml"
    for p, editable in ((raw_toml, True), (repo_toml, False)):
        if p.exists():
            try:
                spec = tomllib.loads(p.read_text(encoding="utf-8"))
                routes = spec.get("route") or []
                if routes and routes[0].get("waypoints"):
                    return list(routes[0]["waypoints"]), editable
            except Exception:
                pass
    return None, False


# @sec: catalog generation
def build_catalog(tracks_dir: Path, *, base_url: str = "", refresh_previews: bool = False) -> dict:
    """Scan built track subdirectories under tracks_dir and assemble an Overworld catalog JSON."""
    entries = []
    for sub in sorted(Path(tracks_dir).iterdir()):
        if not sub.is_dir():
            continue
        meta_p = sub / "meta.json"
        if not meta_p.exists() or (sub / ".building").exists():  # half built (batch.py)
            continue
        meta = json.loads(meta_p.read_text(encoding="utf-8"))
        laser = json.loads((sub / "laser.json").read_text(encoding="utf-8")) if (sub / "laser.json").exists() else None
        routes_path = sub / "routes.json"
        full_routes = json.loads(routes_path.read_text(encoding="utf-8")).get("routes", []) if routes_path.exists() else []
        sig_route = max(full_routes, key=lambda r: (r.get("drop", 0), r.get("length", 0))) if full_routes else None
        preview_file = render_track_preview(sub, meta, [sig_route] if sig_route else full_routes, force=refresh_previews)
        total_bytes = sum(p.stat().st_size for p in sub.iterdir() if p.is_file())

        routes = []
        for r in full_routes:
            routes.append({
                "id": r.get("id"),
                "name": r.get("name"),
                "color": r.get("color", "#5ef2ff"),
                "length": r.get("length", 0),
                "drop": r.get("drop", 0),
                "climb_m": r.get("climb_m", 0),
                "pushed_m": r.get("pushed_m", 0),
            })
        if not routes and meta.get("routes"):
            routes = meta["routes"]

        path_ll = _route_wgs84(meta, sig_route.get("poly", [])) if sig_route else []
        tid = meta["id"]
        spec_wps, editable = _find_spec_waypoints(tid)
        if not editable and tid.startswith("custom-"):
            editable = True
        start_ll = path_ll[0] if path_ll else ([float(meta["lat"]), float(meta["lon"])] if meta.get("lat") is not None else None)
        end_ll = path_ll[-1] if path_ll else start_ll
        if not spec_wps and start_ll and end_ll:
            spec_wps = [f"{start_ll[0]:.5f},{start_ll[1]:.5f}", f"{end_ll[0]:.5f},{end_ll[1]:.5f}"]

        entry = {
            "id": tid,
            "name": meta.get("name", tid),
            "lat": meta.get("lat"),
            "lon": meta.get("lon"),
            "start_ll": start_ll,
            "end_ll": end_ll,
            "path_ll": path_ll,
            "waypoints": spec_wps,
            "editable": editable,
            "online": meta.get("online") is True,
            "min_elev_m": meta.get("min_elev_m"),
            "max_elev_m": meta.get("max_elev_m"),
            "has_ocean": bool(meta.get("has_ocean", False)),
            "has_buildings": bool(meta.get("has_buildings", False)),
            "view_ex": meta.get("view_ex", 1.0),
            "dominant_biome": (meta.get("biome") or {}).get("dominant", "oak"),
            "tier": "lidar-hd" if (laser and (laser.get("city") or (laser.get("trees") and laser.get("source_type") != "canopy-sd"))) else "dem-osm",
            "trees_count": ((laser or {}).get("trees") or {}).get("count", 0),
            "buildings_count": ((meta.get("buildings") or {}).get("boxes", 0) + (meta.get("buildings") or {}).get("polygons", 0)),
            "total_kb": round(total_bytes / 1024.0, 1),
            "preview": preview_file,
            "routes": routes,
        }
        if base_url:
            entry["baseUrl"] = f"{base_url.rstrip('/')}/{tid}/"
        entries.append(entry)

    return {
        "version": 1,
        "generated_iso": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "tracks": entries,
    }


def merge_catalogs_dict(existing: dict, incoming: dict) -> dict:
    """Merge two catalog dicts by track id, preserving existing entries and updating matching ids."""
    by_id: dict[str, dict] = {}
    for src in (existing, incoming):
        for t in (src or {}).get("tracks", []):
            tid = t.get("id")
            if tid:
                by_id[tid] = {**by_id.get(tid, {}), **t}
    return {
        "version": 1,
        "generated_iso": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "tracks": list(by_id.values()),
    }


def main(argv: list[str] | None = None) -> int:
    """Write catalog.json from all built tracks inside --tracks-dir."""
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--tracks-dir", type=Path, default=REPO_ROOT / "site" / "v3" / "game" / "tracks")
    ap.add_argument("--out", type=Path, default=None)
    ap.add_argument("--base-url", default="", help="Optional public R2 base URL prefix for hosted tracks")
    ap.add_argument("--refresh-previews", action="store_true", help="Force regenerate preview.jpg thumbnails")
    args = ap.parse_args(argv)
    cat = build_catalog(args.tracks_dir, base_url=args.base_url, refresh_previews=args.refresh_previews)
    out = args.out or (args.tracks_dir / "catalog.json")
    out.write_text(json.dumps(cat, indent=1), encoding="utf-8")
    print(f"wrote {out} ({len(cat['tracks'])} tracks)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
