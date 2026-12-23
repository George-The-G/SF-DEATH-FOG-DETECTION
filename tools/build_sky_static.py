"""Build microclimate/live/sky_static.png, the fixed fields of the one sky (skyobs.py, skyfield.py; layout in skyobs.load_static):
  bg      clear-sky reflectance of the ground in the red band at three times of day: the 12th percentile over many days
  foot    how often and how thickly fog covers a cell when the coast has fog (mean albedo off Ocean Beach above 0.35): the measured reach of the fog
  ground  terrain height in steps of 4 m, from site/v3/data/terrain_wide.bin
It also prints the quantiles behind BTD_K / BTD_A of skyobs.py: night brightness temperature differences against the red-band albedo of the next morning.
Reads about 170 day/night scans from the public GOES-18 bucket (about 1 GB of ranges, several minutes) and keeps them in --cache, so a second run is quick.

usage: python tools/build_sky_static.py --cache <folder> [--from 2026-07-02] [--to 2026-12-21] [--every 4]"""
import argparse
import datetime as dt
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
from microclimate import wide  # noqa: E402
from microclimate.live import goes, skyobs  # noqa: E402

DAY = tuple((int(h), int(h % 1 * 60)) for h in skyobs.BG_UTC_H)      # UTC (hour, minute): morning, noon, afternoon
NIGHT = (11, 30)                                           # the end of the night
COAST = (slice(120, 160), slice(100, 140))                 # cells off Ocean Beach
HIGH_M = 2000.0


def fetch(cache, days, workers=12):
    """{(time, band): grid} of all wanted scans, from the cache or the bucket."""
    sampler, out = skyobs.Sampler(), {}

    def one(t):
        f = cache / f"{t:%Y%m%dT%H%M}.npz"
        if f.exists():
            with np.load(f) as z:
                return t, {k: z[k] for k in z.files}
        try:
            keys = skyobs.scan_keys(t)
            want = ("C07", "C13", "HT") if (t.hour, t.minute) == NIGHT else ("C02", "C13", "HT")
            g = {b: sampler(skyobs.read_band(keys[b], "HT" if b == "HT" else "CMI", sampler.box), 0.0) for b in want}
        except Exception as e:  # noqa: BLE001
            print(f"{t:%Y-%m-%d %H:%M} skipped: {e!r:.100}")
            return t, None
        np.savez_compressed(f, **g)
        return t, g

    times = [d + dt.timedelta(hours=h, minutes=m) for d in days for h, m in (*DAY, NIGHT)]
    with ThreadPoolExecutor(workers) as ex:
        for t, g in ex.map(one, times):
            if g is not None:
                out[t] = g
    return out


def reflectance(t, c02):
    return c02 / max(np.sin(np.radians(goes._sun_elevation(t.timestamp(), -122.45, 37.75))), 0.15)


def background(scans):
    out = []
    for h, m in DAY:
        r = [reflectance(t, g["C02"]) for t, g in scans.items() if (t.hour, t.minute) == (h, m) and goes._sun_elevation(t.timestamp(), -122.45, 37.75) > 8]
        out.append(np.percentile(np.stack(r), 12, axis=0))
    return np.stack(out)


def albedo(t, g, bg):
    if (t.hour, t.minute) == NIGHT:
        return np.interp(g["C13"] - g["C07"], skyobs.BTD_K, skyobs.BTD_A)
    b = bg[DAY.index((t.hour, t.minute))]
    return np.clip((reflectance(t, g["C02"]) - b) / (skyobs.A_FULL - b), 0.0, 0.95)


def footprint(scans, bg):
    from scipy.ndimage import gaussian_filter
    sel = []
    for t, g in scans.items():
        a = np.where(g["HT"] > HIGH_M, np.nan, albedo(t, g, bg))
        c = a[COAST]
        if np.isfinite(c).mean() > 0.8 and np.nanmean(c) > 0.35:
            sel.append(np.where(np.isnan(a), np.nan, (a > 0.2).astype(float)))
    print("fog scenes:", len(sel))
    return gaussian_filter(np.nan_to_num(np.nanmean(np.stack(sel), axis=0)), 1.0)


def match_night(scans, bg):
    """Quantiles of the night signal and of the albedo of the same cells the next morning (no high cloud in either)."""
    day, night = [], []
    for t, g in scans.items():
        u = t.replace(hour=DAY[0][0], minute=DAY[0][1])
        if (t.hour, t.minute) == NIGHT and u in scans:
            m = (g["HT"] < 1800) & (scans[u]["HT"] < 1800)
            day.append(albedo(u, scans[u], bg)[m])
            night.append((g["C13"] - g["C07"])[m])
    q = (5, 10, 25, 50, 60, 70, 80, 90, 95, 99)
    print("quantiles %  ", q)
    print("T13 - T07, K ", np.round(np.percentile(np.concatenate(night), q), 2))
    print("albedo       ", np.round(np.percentile(np.concatenate(day), q), 2))


def ground():
    """Mean terrain height of every cell, m (the terrain file is finer than the grid)."""
    spec, h = wide.decode((ROOT / "site/v3/data/terrain_wide.bin").read_bytes())
    xs, ys = skyobs.axes()
    k = max(1, round(skyobs.CELL / spec["cell"]))
    off = (np.arange(k) + 0.5) / k * skyobs.CELL - skyobs.CELL / 2
    c = np.clip(((xs[:, None] + off - spec["x0"]) // spec["cell"]).astype(int), 0, spec["nx"] - 1)
    r = np.clip(((spec["y0"] - ys[:, None] - off) // spec["cell"]).astype(int), 0, spec["ny"] - 1)
    return np.nan_to_num(h)[r[:, None, :, None], c[None, :, None, :]].mean(axis=(2, 3))


def main():
    from PIL import Image
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--cache", type=Path, required=True)
    ap.add_argument("--from", dest="a", type=dt.date.fromisoformat, default=dt.date(2026, 7, 2))
    ap.add_argument("--to", dest="b", type=dt.date.fromisoformat, default=dt.date(2026, 12, 21))
    ap.add_argument("--every", type=int, default=4, help="days between samples")
    ap.add_argument("--out", type=Path, default=ROOT / "microclimate/live/sky_static.png")
    o = ap.parse_args()
    o.cache.mkdir(parents=True, exist_ok=True)
    d0 = dt.datetime.combine(o.a, dt.time(), dt.timezone.utc)
    days = [d0 + dt.timedelta(days=k) for k in range(0, (o.b - o.a).days, o.every)]
    scans = fetch(o.cache, days)
    bg = background(scans)
    match_night(scans, bg)
    u8 = lambda a, s: np.clip(np.rint(a * s), 0, 255).astype(np.uint8)  # noqa: E731
    Image.fromarray(np.concatenate([*u8(bg, 1000), u8(footprint(scans, bg), 255), u8(ground(), 0.25)]), "L").save(o.out, optimize=True)
    print("wrote", o.out, o.out.stat().st_size, "bytes")


if __name__ == "__main__":
    main()
