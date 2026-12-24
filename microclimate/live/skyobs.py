"""What the satellite sees, for the one sky of the page (skyfield.py): cloud water on a 480 m grid over 138 km x 138 km, from single GOES-18 scans.
By day the red band (ABI band 2, 0.5 km): reflectance over the clear-sky background -> albedo -> optical depth tau (two-stream, tau = 2A / (g (1 - A)), g = 0.15).
By night the 10.3 - 3.9 um brightness temperature difference (2 km): water droplets emit less at 3.9 um; mapped to the same albedo by quantile matching of night
scans with the next morning's red band (44 fog scenes of July-December 2026, tools/build_sky_static.py). Low and high cloud are split by the 2 km cloud height.
Only the crop is read (HTTP ranges, dsr.RangeFile): about 5 MB per scan. Scans are kept in one file so the next run fetches only the new ones.
Fields of a scan (uint8 [N, N], row 0 = north): low = 100 * tau / TAU_FULL (0..2.55), conf = 255 * confidence of low, hi = 255 * opacity of high cloud, hitop = height / 60 m."""
import datetime as dt
import io
import os
import time
from concurrent.futures import ThreadPoolExecutor, wait
from pathlib import Path

import numpy as np

from . import config as C
from . import goes

SCHEMA = 2                   # 1: scans could be stored without their cloud height, see load()
CELL, N, X0, Y0 = 480.0, 288, 468100.0, 4111500.0      # UTM 10N, west and south edge
TAU_FULL = 22.0              # optical depth of "full" coastal fog: the unit of the low field (a = tau / TAU_FULL)
G_TERM = 0.15                # 1 - asymmetry factor of cloud droplets
A_FULL = 0.80                # reflectance of an optically infinite deck in band 2
A_NOISE = 0.05               # albedo below this is background noise
BTD_K = (0.6, 0.78, 1.44, 2.2, 2.91, 3.4, 4.3)         # night: T(10.3) - T(3.9), K
BTD_A = (0.0, 0.06, 0.22, 0.49, 0.68, 0.75, 0.82)      # ... and the albedo of the same clouds
BG_UTC_H = (16.5, 19.5, 22.5)                           # times of day of the clear-sky backgrounds
LOW_H_M = 400.0              # height used for the parallax of the low layer
T_WARM_K = 286.0            # what a pixel without high cloud looks like at 10.3 um
HI_LO_M, HI_HI_M = 1500.0, 2100.0                      # the cloud height at which a pixel goes over from the low to the high layer
PROD_CMI, PROD_HT = "ABI-L2-CMIPC", "ABI-L2-ACHA2KMC"
STEP_MIN, DENSE_H, HOURLY_H = 10, 6, 24                # scans every 10 min for the last 6 h, hourly back to 24 h
DEADLINE_S, HANG_S, WORKERS = 60.0, 20.0, 12              # the beta build has 300 s in all and needs about 130 without this
MATCH_S = 200.0              # a scan stands for a wanted time within this many seconds


def axes():
    """Cell centres: xs west to east, ys north to south (UTM 10N, m)."""
    return X0 + CELL * (np.arange(N) + 0.5), Y0 + CELL * (N - np.arange(N) - 0.5)


def lonlat():
    from pyproj import Transformer
    xs, ys = axes()
    X, Y = np.meshgrid(xs, ys)
    return Transformer.from_crs(32610, 4326, always_xy=True).transform(X, Y)


def load_static(path=None):
    """dict(bg [3, N, N] clear-sky reflectance, bg_utc_h [3], foot [N, N] mean albedo when the coast is foggy, ground [N, N] m), from sky_static.png:
    a grey picture of five N x N fields under each other (1000 * bg at BG_UTC_H, 255 * foot, ground / 4 m)."""
    from PIL import Image
    a = np.asarray(Image.open(path or Path(__file__).with_name("sky_static.png")))
    if a.shape != (5 * N, N) or a.dtype != np.uint8:
        raise ValueError("sky_static.png does not fit this code")
    a = a.reshape(5, N, N).astype(np.float32)
    return dict(bg=a[:3] / 1000.0, bg_utc_h=np.array(BG_UTC_H, np.float32), foot=a[3] / 255.0, ground=a[4] * 4.0)


# ------------------------------------------------------------------ physics of one scan
def tau_of_albedo(a):
    a = np.clip(a, 0.0, 0.94)
    return 2.0 * a / (G_TERM * (1.0 - a))


def albedo_of_tau(tau):
    g = 0.5 * G_TERM * np.asarray(tau, float)
    return g / (1.0 + g)


def _smooth(a, b, x):
    t = np.clip((np.asarray(x, np.float32) - a) / (b - a), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def background(st, t):
    """Clear-sky reflectance at the time of day of t (linear between the three calibration hours, held outside them)."""
    h = (t.hour + t.minute / 60.0)
    h = h if h > 8 else h + 24.0
    k = st["bg_utc_h"]
    i = int(np.clip(np.searchsorted(k, h) - 1, 0, len(k) - 2))
    w = float(np.clip((h - k[i]) / (k[i + 1] - k[i]), 0.0, 1.0))
    return (1 - w) * st["bg"][i] + w * st["bg"][i + 1]


def derive(st, t, el, c02=None, c07=None, c13=None, ht=None):
    """The fields of one scan from the gridded bands: c02 reflectance factor, c07 / c13 brightness temperatures (K), ht cloud height (m, 0 = none); None = not read.
    el = sun elevation (deg). -> dict(low (in TAU_FULL), conf 0..1, hi 0..1, hitop m), float32. Twilight and anything under high cloud has no confidence."""
    from scipy.ndimage import gaussian_filter
    z = np.zeros((N, N), np.float32)
    day, night = float(_smooth(4.0, 10.0, el)), float(_smooth(-2.0, -8.0, el))
    a_day = a_night = z
    if c02 is not None and day > 0:
        bg = background(st, t)
        a = (c02 / max(np.sin(np.radians(el)), 0.07) - bg) / (A_FULL - bg)
        a_day = np.clip((a - A_NOISE) / (1.0 - A_NOISE), 0.0, 0.94)
    if c07 is not None and c13 is not None and night > 0:
        a_night = np.interp(c13 - c07, BTD_K, BTD_A).astype(np.float32)
    day, night = (0.0 if a_day is z else day), (0.0 if a_night is z else night)
    a = a_day if day >= night else a_night
    hi, top = z, z
    if ht is not None and c13 is not None:   # a retrieved height alone is not trusted (broken cloud and coast lines give false ones): high cloud must also look cold
        m = (ht > 50).astype(np.float32)
        top = gaussian_filter(ht * m, 1.5) / np.maximum(gaussian_filter(m, 1.5), 1e-3) * (m > 0)
        t_top = T_WARM_K - 6.5e-3 * np.maximum(top, 3000.0)
        hi = _smooth(HI_LO_M, HI_HI_M, top) * np.clip((T_WARM_K - 4.0 - c13) / (T_WARM_K - 4.0 - t_top), 0.0, 1.0)      # emissivity of the high cloud
        if a_night is not z:                 # water droplets seen by night: a cold low deck (valley fog), not high cloud
            hi = hi * (1.0 - _smooth(1.0, 2.0, c13 - c07))
        hi = gaussian_filter(hi.astype(np.float32), 0.7)
        a = np.clip((a - 0.5 * hi) / (1.0 - 0.5 * hi), 0.0, 0.94)            # what thin high cloud adds to the brightness is not fog
    conf = np.maximum(day, 0.85 * night) * (1.0 - _smooth(0.12, 0.45, gaussian_filter(hi, 1.0)))
    return dict(low=np.clip(tau_of_albedo(a) / TAU_FULL, 0.0, 2.55).astype(np.float32), conf=np.clip(conf, 0.0, 1.0).astype(np.float32),
                hi=np.clip(hi, 0.0, 1.0).astype(np.float32), hitop=np.where(hi > 0.02, top, 0.0).astype(np.float32))


# ------------------------------------------------------------------ reading a scan
def read_band(key, var, box):
    """Crop of one band by HTTP ranges -> (array float32 with NaN for fill, x, y, nav)."""
    import h5py

    from . import dsr
    with h5py.File(dsr.RangeFile(C.GOES_BUCKET + key, block=131072), "r") as h:
        nav, x, y = goes.Nav(h["goes_imager_projection"]), goes._axis(h, "x"), goes._axis(h, "y")
        gx, gy = nav.xy(np.array([box[0], box[2], box[0], box[2]]), np.array([box[1], box[1], box[3], box[3]]))
        c0, c1 = np.searchsorted(x, [gx.min(), gx.max()])
        r0, r1 = np.searchsorted(-y, [-gy.max(), -gy.min()])
        d = h[var]
        raw = d[r0:r1 + 1, c0:c1 + 1]
        at = {k: float(np.ravel(d.attrs[k])[0]) for k in ("scale_factor", "add_offset", "_FillValue") if k in d.attrs}
        a = np.where(raw == at.get("_FillValue", 65535), np.nan, raw.astype(np.float32) * at.get("scale_factor", 1.0) + at.get("add_offset", 0.0))
        return a, x[c0:c1 + 1], y[r0:r1 + 1], nav


class Sampler:
    """Ground grid -> band pixels, with the cloud standing height_m above the ground (parallax)."""

    def __init__(self):
        self.lon, self.lat = lonlat()
        self.box = (self.lon.min() - 0.12, self.lat.min() - 0.12, self.lon.max() + 0.12, self.lat.max() + 0.12)

    def __call__(self, band, height_m, order=1):
        from scipy.ndimage import map_coordinates
        a, x, y, nav = band
        de, dn = goes.parallax_shift_m(height_m, self.lon, self.lat, np.degrees(nav.lam0))
        la = self.lat - dn / 111320.0
        gx, gy = nav.xy(self.lon - de / (111320.0 * np.cos(np.radians(self.lat))), la)
        fc, fr = np.interp(gx, x, np.arange(len(x))), np.interp(-gy, -y, np.arange(len(y)))
        return map_coordinates(np.nan_to_num(a), [fr, fc], order=order, mode="nearest").astype(np.float32)


def scan_keys(t, lister=None):
    """{'C02', 'C07', 'C13', 'HT': key} of the scans nearest to t (each within MATCH_S)."""
    lister = lister or goes._list_keys
    out = {}
    cmi, ht = list(lister(PROD_CMI, t)), list(lister(PROD_HT, t))
    for ch in ("C02", "C07", "C13", "HT"):
        ks = ht if ch == "HT" else [k for k in cmi if f"M6{ch}_" in k]
        if ks:
            k = min(ks, key=lambda k: abs((goes._scan_start(k) - t).total_seconds()))
            if abs((goes._scan_start(k) - t).total_seconds()) <= MATCH_S:
                out[ch] = k
    return out


def read_scan(st, sampler, t, keys, read=read_band):
    """One scan -> uint8 fields. The low layer is sampled with its own parallax, the high one with its retrieved height."""
    el = goes._sun_elevation(t.timestamp(), -122.45, 37.75)
    want = ["HT", "C13"] + (["C02"] if el > 4 else []) + (["C07"] if el < -2 else [])
    if any(k not in keys for k in want):   # above all HT, which is uploaded about a minute after the bands: without it high cloud would count as low. The next build tries again
        raise ValueError(f"not complete yet: have {sorted(k for k in want if k in keys)}")
    B = {k: read(keys[k], "HT" if k == "HT" else "CMI", sampler.box) for k in want}
    g = {k.lower(): sampler(B[k], LOW_H_M) for k in B}
    f = derive(st, t, el, **g)
    if f["hi"].max() > 0.05:            # high cloud: look it up again where it really stands
        top = np.maximum(f["hitop"], 0.0)
        h = np.where(top > 0, top, float(np.median(top[top > 0])))
        for _ in range(2):
            h = np.maximum(sampler(B["HT"], h), LOW_H_M)
        f2 = derive(st, t, el, **{k.lower(): sampler(B[k], h) for k in B})
        f["hi"], f["hitop"] = f2["hi"], f2["hitop"]
    return pack(f)


def pack(f):
    q = lambda a, s: np.clip(np.rint(np.asarray(a) * s), 0, 255).astype(np.uint8)  # noqa: E731
    return dict(low=q(f["low"], 100.0), conf=q(f["conf"], 255.0), hi=q(f["hi"], 255.0), hitop=q(f["hitop"], 1.0 / 60.0))


# ------------------------------------------------------------------ the store: one file
def load(path):
    """{t (unix s, the wanted time): fields} or {}. A store of schema 1 may hold scans read without their cloud height: those have no high cloud at all and are left out, to be read again."""
    try:
        with np.load(path, allow_pickle=False) as z:
            schema = int(z["schema"])
            if schema not in (1, SCHEMA):
                return {}
            t, fs = z["t"], {k: z[k] for k in ("low", "conf", "hi", "hitop")}
            if any(v.shape != (len(t), N, N) for v in fs.values()):
                return {}
            return {int(u): {k: v[i] for k, v in fs.items()} for i, u in enumerate(t) if schema == SCHEMA or fs["hi"][i].any()}
    except Exception:  # noqa: BLE001
        return {}


def save(path, scans):
    ts = sorted(scans)
    buf = io.BytesIO()
    np.savez_compressed(buf, schema=np.int64(SCHEMA), t=np.array(ts, np.int64),
                        **{k: np.stack([scans[t][k] for t in ts]) if ts else np.zeros((0, N, N), np.uint8) for k in ("low", "conf", "hi", "hitop")})
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(path.name + ".tmp")
    tmp.write_bytes(buf.getvalue())
    os.replace(tmp, path)


def wanted(now, t0=None):
    """Unix times a run wants, newest first: every STEP_MIN minutes for the last DENSE_H hours, then on the hour back to HOURLY_H (not before t0)."""
    s = STEP_MIN * 60
    n0 = int(now.timestamp()) // s * s
    dense = [n0 - k * s for k in range(DENSE_H * 60 // STEP_MIN + 1)]
    h = dense[-1] // 3600 * 3600
    lo = max(now.timestamp() - HOURLY_H * 3600, t0.timestamp() if t0 is not None else 0)
    return dense + [u for u in range(h if h < dense[-1] else h - 3600, int(lo) - 1, -3600)]


def update(path, now, t0=None, st=None, log=print, deadline_s=None, lister=None, read=read_band, workers=WORKERS):
    """Fetch the wanted scans the store does not have (newest first, in parallel, no new one after deadline_s), drop the ones no longer wanted, save. -> (scans, info)."""
    t_run = time.monotonic()
    deadline_s = DEADLINE_S if deadline_s is None else deadline_s
    st = st or load_static()
    want = wanted(now, t0)
    have = load(path)
    scans = {t: have[t] for t in want if t in have}
    todo = [t for t in want if t not in scans]
    info = dict(wanted=len(want), carried=len(scans), new=0, errors=[])
    if todo:
        sampler = Sampler()

        def one(u):
            if time.monotonic() - t_run > deadline_s:
                return u, None, "deadline"
            t = dt.datetime.fromtimestamp(u, tz=dt.timezone.utc)
            try:
                return u, read_scan(st, sampler, t, scan_keys(t, lister), read), None
            except Exception as e:  # noqa: BLE001
                return u, None, repr(e)[:120]
        ex = ThreadPoolExecutor(workers)
        try:
            fs = [ex.submit(one, u) for u in todo]
            wait(fs, timeout=max(deadline_s, 0.0) + HANG_S)          # a hanging read must not hold the build
            for f in fs:
                if not f.done():
                    continue
                u, r, err = f.result()
                if r is not None:
                    scans[u] = r
                    info["new"] += 1
                elif len(info["errors"]) < 6:
                    info["errors"].append(f"{dt.datetime.fromtimestamp(u, tz=dt.timezone.utc):%d %H:%M}Z {err}")
        finally:
            ex.shutdown(wait=False, cancel_futures=True)
    if info["new"] or len(scans) != len(have):
        save(path, scans)
    info.update(scans=len(scans), newest_iso=dt.datetime.fromtimestamp(max(scans), tz=dt.timezone.utc).isoformat() if scans else None, seconds=round(time.monotonic() - t_run, 1),
                bytes=Path(path).stat().st_size if Path(path).exists() else 0)
    log(f"sky scans: {info}")
    return scans, info
