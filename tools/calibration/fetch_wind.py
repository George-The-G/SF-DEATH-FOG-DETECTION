"""Fetch historical hourly weather (wind speed, direction, gusts, temperature, surface pressure)
from Open-Meteo Archive API for each r4wrun calibration run's exact timestamp and coordinates,
converting meteorological wind into Death Fog scene coordinates (windX=east, windZ=south, m/s)
and computing air density rho (kg/m^3) plus rider-height (1.2 m) boundary-layer scaling.

Usage:
    python tools/calibration/fetch_wind.py
"""
from __future__ import annotations

import json
import math
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
MAIN_ROOT = ROOT.parents[1] if "_worktrees" in ROOT.parts else ROOT
CAL_DIR = MAIN_ROOT / "data" / "calibration"

R_AIR = 287.058  # J/(kg*K) specific gas constant for dry air

SPOTS = {
    "san-jose-r4w": {"lat": 37.2333, "lon": -121.7419, "file": "metcalf_runs.json", "z0": 0.10},
    "hwy35-skyline-r4w": {"lat": 37.4860, "lon": -122.3630, "file": "hwy35_runs.json", "z0": 0.15},
}


def fetch_hourly(lat: float, lon: float, date_iso: str) -> dict:
    """Query Open-Meteo Archive API (UTC) for one day at (lat, lon)."""
    url = (
        f"https://archive-api.open-meteo.com/v1/archive"
        f"?latitude={lat:.4f}&longitude={lon:.4f}"
        f"&start_date={date_iso}&end_date={date_iso}"
        f"&hourly=temperature_2m,surface_pressure,wind_speed_10m,wind_direction_10m,wind_gusts_10m"
        f"&wind_speed_unit=ms&timezone=UTC"
    )
    req = urllib.request.Request(url, headers={"User-Agent": "DeathFog-SimCalibration/1.0"})
    with urllib.request.urlopen(req, timeout=25) as resp:
        return json.loads(resp.read().decode("utf-8"))


def met_wind_to_scene(speed_ms: float, from_deg: float) -> tuple[float, float]:
    """Convert meteorological wind (speed m/s, degrees FROM north clockwise) into Death Fog scene vector
    where air MOVES toward (windX = +east, windZ = +south = -north)."""
    to_rad = math.radians((from_deg + 180.0) % 360.0)
    wx = speed_ms * math.sin(to_rad)   # +east
    wz = -speed_ms * math.cos(to_rad)  # +south (-north)
    return wx, wz


def main() -> int:
    out: dict = {"source": "Open-Meteo ERA5/IFS Archive API (UTC)", "runs": {}}
    cache: dict[tuple[str, str], dict] = {}

    for track_id, spec in SPOTS.items():
        path = CAL_DIR / spec["file"]
        if not path.exists():
            continue
        data = json.loads(path.read_text(encoding="utf-8"))
        # Log-law reduction from 10m open-field anemometer height to 1.2m skater corridor height
        z0 = spec["z0"]
        height_scale = math.log(1.2 / z0) / math.log(10.0 / z0)

        for run in data["runs"]:
            st = run.get("startTime")
            if not st:
                continue
            date_iso = st[:10]
            hour = int(st[11:13])
            minute = int(st[14:16])
            key = (track_id, date_iso)
            if key not in cache:
                cache[key] = fetch_hourly(spec["lat"], spec["lon"], date_iso)
            h = cache[key]["hourly"]
            h1 = min(23, hour + 1)
            f = minute / 60.0

            def interp(field: str) -> float:
                v0 = float(h[field][hour])
                v1 = float(h[field][h1])
                return v0 + (v1 - v0) * f

            # Circular interpolation for wind direction
            d0, d1 = float(h["wind_direction_10m"][hour]), float(h["wind_direction_10m"][h1])
            dd = ((d1 - d0 + 540.0) % 360.0) - 180.0
            wdir = (d0 + dd * f) % 360.0

            w10 = interp("wind_speed_10m")
            gust10 = interp("wind_gusts_10m")
            temp_c = interp("temperature_2m")
            press_hpa = interp("surface_pressure")
            rho = (press_hpa * 100.0) / (R_AIR * (temp_c + 273.15))

            w_rider = w10 * height_scale
            wx, wz = met_wind_to_scene(w_rider, wdir)

            # Compute headwind/tailwind projection along average run heading
            s0, s1 = run["samples"][run["activeWindow"][0]], run["samples"][run["activeWindow"][1]]
            dx, dz = s1["x"] - s0["x"], s1["z"] - s0["z"]
            dist = math.hypot(dx, dz) or 1.0
            tx, tz = dx / dist, dz / dist
            tailwind_ms = wx * tx + wz * tz       # + pushes rider faster downhill
            crosswind_ms = -wx * tz + wz * tx     # + pushes rider to the right

            rec = {
                "track": track_id,
                "startTime": st,
                "tempC": round(temp_c, 2),
                "pressureHpa": round(press_hpa, 1),
                "rhoAir": round(rho, 4),
                "wind10mMs": round(w10, 2),
                "gust10mMs": round(gust10, 2),
                "windFromDeg": round(wdir, 1),
                "heightScale": round(height_scale, 3),
                "windRiderMs": round(w_rider, 2),
                "windX": round(wx, 3),
                "windZ": round(wz, 3),
                "avgTailwindMs": round(tailwind_ms, 2),
                "avgCrosswindMs": round(crosswind_ms, 2),
            }
            out["runs"][run["id"]] = rec
            print(
                f"{track_id:18s} {run['id']} ({st}): "
                f"T={rec['tempC']}C P={rec['pressureHpa']}hPa rho={rec['rhoAir']} | "
                f"10m={rec['wind10mMs']}m/s (gust {rec['gust10mMs']}) from {rec['windFromDeg']}deg -> "
                f"rider={rec['windRiderMs']}m/s (tail={rec['avgTailwindMs']:+.2f}, cross={rec['avgCrosswindMs']:+.2f} m/s)"
            )

    out_path = CAL_DIR / "historic_wind.json"
    out_path.write_text(json.dumps(out, indent=2), encoding="utf-8")
    print(f"Saved -> {out_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
