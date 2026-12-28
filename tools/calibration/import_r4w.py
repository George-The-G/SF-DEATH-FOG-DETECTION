"""Import and project r4wrun.com telemetry JSON runs into a Death Fog track's exact UTM scene coordinates.

Usage:
    python tools/calibration/import_r4w.py --track san-jose-r4w --out data/calibration/metcalf_runs.json <raw_json_files...>
"""
from __future__ import annotations

import argparse
import json
import math
import sys
from pathlib import Path

import numpy as np
from pyproj import Transformer

ROOT = Path(__file__).resolve().parents[2]
sys.path[:0] = [str(ROOT)]


def _route_projection(poly: np.ndarray, pts_xz: np.ndarray) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Project scene (x, z) points onto the track route polyline -> (s_m, signed_lat_m, dist_m)."""
    seg = np.diff(poly, axis=0)
    seg_len = np.maximum(np.hypot(seg[:, 0], seg[:, 1]), 1e-9)
    arc = np.concatenate([[0.0], np.cumsum(seg_len)])
    tx = seg[:, 0] / seg_len
    tz = seg[:, 1] / seg_len

    n = len(pts_xz)
    s_out = np.zeros(n, dtype=np.float64)
    lat_out = np.zeros(n, dtype=np.float64)
    dist_out = np.zeros(n, dtype=np.float64)
    for i in range(n):
        px, pz = pts_xz[i, 0], pts_xz[i, 1]
        wx = px - poly[:-1, 0]
        wz = pz - poly[:-1, 1]
        t = np.clip((wx * seg[:, 0] + wz * seg[:, 1]) / (seg_len * seg_len), 0.0, 1.0)
        ex = poly[:-1, 0] + t * seg[:, 0] - px
        ez = poly[:-1, 1] + t * seg[:, 1] - pz
        d2 = ex * ex + ez * ez
        k = int(np.argmin(d2))
        s_out[i] = arc[k] + t[k] * seg_len[k]
        # Signed lateral offset: positive to the right of travel (tx, tz) -> right normal (-tz, tx)
        lat_out[i] = -(ex[k] * (-tz[k]) + ez[k] * tx[k])
        dist_out[i] = math.sqrt(float(d2[k]))
    return s_out, lat_out, dist_out


def convert_run(raw_path: Path, meta: dict, route_poly_xyz: np.ndarray) -> dict:
    """Project one r4wrun JSON activity into track scene coordinates (x=east, z=-north, y=up) and compute alignment stats."""
    raw = json.loads(raw_path.read_text(encoding="utf-8"))
    epsg = int(str(meta["crs"]).split(":")[-1])
    x0, y0 = float(meta["x0"]), float(meta["y0"])
    tr = Transformer.from_crs(4326, epsg, always_xy=True)

    samples = raw["samples"]
    lons = np.array([float(p["lng"]) for p in samples], dtype=np.float64)
    lats = np.array([float(p["lat"]) for p in samples], dtype=np.float64)
    ux, uy = tr.transform(lons, lats)
    sx = ux - x0
    sz = -(uy - y0)  # Death Fog convention: z = minus north

    poly_xz = route_poly_xyz[:, [0, 2]]
    s_arc, lat_m, dist_m = _route_projection(poly_xz, np.column_stack([sx, sz]))

    # Compute smoothed heading from scene trajectory (rad, +x=east, +z=south)
    t_ms = np.array([float(p["t"]) for p in samples], dtype=np.float64)
    vx = np.gradient(sx, t_ms / 1000.0)
    vz = np.gradient(sz, t_ms / 1000.0)
    h_rad = np.arctan2(vz, vx)

    # Trim leading/trailing stationary segments (speed > 2.5 m/s) to mark active downhill window
    speed_ms = np.array([float(p.get("speed") or 0.0) / 3.6 for p in samples], dtype=np.float64)
    moving = np.nonzero(speed_ms > 2.5)[0]
    active_i0 = int(moving[0]) if len(moving) else 0
    active_i1 = int(moving[-1]) if len(moving) else len(samples) - 1

    out_samples = []
    for i, p in enumerate(samples):
        out_samples.append({
            "t": round(float(p["t"]) / 1000.0, 4),
            "x": round(float(sx[i]), 3),
            "z": round(float(sz[i]), 3),
            "alt": round(float(p.get("alt") or 0.0), 2),
            "s": round(float(s_arc[i]), 2),
            "lat": round(float(lat_m[i]), 3),
            "h": round(float(h_rad[i]), 4),
            "speed": round(float(speed_ms[i]), 3),
            "lonG": round(float(p.get("lonG") or 0.0), 4),
            "latG": round(float(p.get("latG") or 0.0), 4),
            "slipDeg": round(float(p.get("slipDeg") or 0.0), 2),
            "tiltDeg": round(float(p.get("tiltDeg") or 0.0), 2),
        })

    # Alignment diagnostics over active run segment
    sl = slice(active_i0, active_i1 + 1)
    road_y = np.interp(s_arc[sl], np.concatenate([[0.0], np.cumsum(np.hypot(*np.diff(poly_xz, axis=0).T))]), route_poly_xyz[:, 1])
    gps_alt = np.array([float(p.get("alt") or 0.0) for p in samples[sl]], dtype=np.float64)
    alt_bias = float(np.median(gps_alt - road_y))
    alt_rmse = float(np.sqrt(np.mean((gps_alt - alt_bias - road_y) ** 2)))

    return {
        "id": raw_path.stem.replace("r4w_", ""),
        "startTime": raw.get("startTime"),
        "sensors": raw.get("sensors"),
        "fusion": raw.get("fusion"),
        "slide": raw.get("slide"),
        "deckTilt": raw.get("deckTilt"),
        "activeWindow": [active_i0, active_i1],
        "alignment": {
            "medianLatErrM": round(float(np.median(dist_m[sl])), 2),
            "p95LatErrM": round(float(np.percentile(dist_m[sl], 95)), 2),
            "maxLatErrM": round(float(np.max(dist_m[sl])), 2),
            "altBiasM": round(alt_bias, 2),
            "altDetrendedRmseM": round(alt_rmse, 2),
            "activeDurS": round(float((t_ms[active_i1] - t_ms[active_i0]) / 1000.0), 2),
            "maxSpeedMs": round(float(np.max(speed_ms[sl])), 2),
        },
        "samples": out_samples,
    }


def main(argv: list[str] | None = None) -> int:
    """Project one or more r4wrun JSON runs into a track's scene frame."""
    ap = argparse.ArgumentParser(description="Project r4wrun telemetry JSONs into a Death Fog track frame.")
    ap.add_argument("--track", required=True, help="Track ID under site/v3/game/tracks/<id>")
    ap.add_argument("--out", type=Path, required=True, help="Output benchmark JSON path")
    ap.add_argument("inputs", nargs="+", type=Path, help="Input r4wrun activity JSON files")
    args = ap.parse_args(argv)

    tdir = ROOT / "site" / "v3" / "game" / "tracks" / args.track
    meta = json.loads((tdir / "meta.json").read_text(encoding="utf-8"))
    routes = json.loads((tdir / "routes.json").read_text(encoding="utf-8"))["routes"]
    poly = np.asarray(routes[0]["poly"], dtype=np.float64)

    runs = [convert_run(p, meta, poly) for p in args.inputs]
    out_obj = {
        "track": args.track,
        "crs": meta["crs"],
        "origin": [meta["x0"], meta["y0"]],
        "routeLengthM": routes[0].get("length"),
        "runs": runs,
    }
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(out_obj, separators=(",", ":")), encoding="utf-8")
    for r in runs:
        print(f"Run {r['id']}: {len(r['samples'])} samples | align={r['alignment']}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
