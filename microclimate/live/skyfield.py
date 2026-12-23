"""One sky for the wide view and the city (switch BETA["sky"]): cloud water over 138 km x 138 km at every shown time, observed and forecast -> sky/ in the output folder.

The two scales are each other's boundary conditions:
  wide -> city   the wide field sampled at the city is what the wind brings in; the city's 3D fog, of every hour, is the wind simulation's tracer times that field over the
                 2 km mean of the tracer's own columns (city_volume): it holds the water the wide field has there and the wind simulation decides where between the hills it goes
  both           lie in the same layer of air, from the cloud base to the top (Layer): what cuts the fog in one of them cuts it in the other
  city -> wide   how the simulated fog over the city changes with the wind direction (the 2 km mean of the tracer now, against the one of the usual sea breeze that the
                 measured footprint stands for) scales the forecast inside the city box, and is carried on downwind over the bay (wake)
Between and after the scans the field is moved, not faded: a slow envelope (it hangs on the coast) times a texture carried by the terrain-aware wind of the fog layer
(flowwind.py: round the hills, through the Golden Gate). After the newest scan the envelope relaxes over HOLD_H hours to the forecast: the coast's fog series, lagged with
the wind, times where fog reaches when the coast is foggy (measured, sky_static.png), and decks above the fog from the model's cloud cover.
The page adds everything finer than 480 m, and the texture the forecast cannot know (share "synth" of a frame), from noise that never repeats and moves with the same wind.

sky/index.json     {"schema": 1, x0, y0 (west and NORTH edge, UTM 10N m), cell_m, n, tau_full, layout, "frames": [{t, kind, file, synth, wind: [u, v] m/s of the fog layer, wind_hi, base, top, hi_top}]}
sky/s_<yyyymmddThhmm>_<hash8>.webp   grey, 432 x 288: left 288 x 288 = 255 * sqrt(a / 2) with a = tau / tau_full of the low layer; right, over each other, 144 x 144:
                                     opacity of the high layer (255 = 1) and its height (60 m per step)
Nothing here may fail a build (build.py catches everything), and nothing here touches the 2D tiles, the hourly 3D files or the street wetness."""
import datetime as dt
import hashlib
import io
import json
import math
from pathlib import Path

import numpy as np

from .. import replay, wetness
from . import config as C
from . import flowwind, fogbase, skyobs
from . import fog3d as f3
from . import travel as T
from .skyobs import CELL, N, TAU_FULL, X0, Y0

SCHEMA = 1
HOLD_H = 3.0                 # e-folding time of the observed envelope towards the forecast after the newest scan
TEX_H = 2.5                  # the same for the observed texture
TEX_SIGMA = 5.0              # cells: what is smoother than this is envelope, the rest is texture (about 6 km)
TEX_MAX = 2.5                # largest ratio texture / envelope
LAYER_SPEED = 1.3            # 10 m wind to the wind of the fog layer (as travel.TRAVEL_SPEED_FACTOR)
SPEED_CAP = 2.0              # gap winds of the terrain solution at most this many times the free wind
FOOT_POW = 1.4               # how steeply fog thins from the coast inland, against the measured mean albedo
LAG_CAP_H = 5.0
CONF_FULL = 0.8              # a scan of at least this confidence (night: 0.85) counts alone
REF_DIR = 285.0              # the usual sea breeze: the wind the measured footprint stands for
ANOM_CLIP = (0.35, 2.0)      # the city's change of the flow for another wind direction, at most
WAKE_KM = 9.0                # the city's mark on the flow fades over this distance downwind
HILLS_M = 280.0              # the highest hills of the city: a cloud base up there and the city no longer marks the flow
TAPER_CELLS = 8              # the city box hands over to the wide field over this many cells (about 4 km)
BOX_FLOOR = 0.08             # the 2 km mean of the tracer the wide field is divided by, at least this
AMP_MAX = 4.0
EMPTY = 0.002                # less water than this everywhere over the city: no fog
DEPTH_MIN_M = 180.0          # a fog layer holds its water in at least this depth
BASE_ERR_M = 150.0           # a cloud base from temperature and dew point can be this much too high (about 1 K): so far it gives way to the fog top, beyond that the top does
LIFT_MAX_M = 420.0           # ... and lifts the fog no higher than this: the layer then ends with the city's grid, at 600 m
TILE_DEPTH_M = 60.0          # no spot of the city has its own cloud base nearer to the top than this
CUT_ABOVE_M = 15.0           # the page cuts the city's fog about here above the top (skydeck.js)
HI_SIGMA = 10.0             # cells (4.8 km) over which the height of the high cloud is one
DECK_HEIGHT_M = 900.0        # a forecast cloud deck above the fog layer, and forecast high cloud
CIRRUS_HEIGHT_M = 7000.0
TILE_X0, TILE_Y1 = 540100.0, 4171500.0 + 20 * 811       # west and north edge of the city's 80 m tiles


# ------------------------------------------------------------------ grids
def tile_index():
    """(row, col) of the city tile's cell centres in the wide grid (fractional)."""
    xs = TILE_X0 + replay.FOG_CELL * (np.arange(replay.FOG_W) + 0.5)
    ys = TILE_Y1 - replay.FOG_CELL * (np.arange(replay.FOG_H) + 0.5)
    return np.meshgrid((Y0 + CELL * N - ys) / CELL - 0.5, (xs - X0) / CELL - 0.5, indexing="ij")


def _at(a, rc, order=1):
    from scipy.ndimage import map_coordinates
    return map_coordinates(a, rc, order=order, mode="nearest").astype(np.float32)


class CityBox:
    """The city's place in the wide grid: mean of a tile field per wide cell, and the weight (1 inside, 0 at the edge and outside)."""

    def __init__(self):
        xs, ys = skyobs.axes()
        self.r = (TILE_Y1 - ys) / replay.FOG_CELL - 0.5
        self.c = (xs - TILE_X0) / replay.FOG_CELL - 0.5
        self.RC = np.meshgrid(self.r, self.c, indexing="ij")
        d = lambda v, n: np.minimum(v + 0.5, n - 0.5 - v) * replay.FOG_CELL / CELL       # noqa: E731   cells of the wide grid to the nearer edge
        e = np.minimum(*np.meshgrid(d(self.r, replay.FOG_H), d(self.c, replay.FOG_W), indexing="ij"))
        t = np.clip(e / TAPER_CELLS, 0.0, 1.0)
        self.inside = e > 0
        self.weight = (t * t * (3 - 2 * t)).astype(np.float32)

    def mean(self, tile):
        """2 km box mean of a tile field, on the wide grid (edge values outside)."""
        return _at(T.box_mean(tile).astype(np.float32), self.RC)


# ------------------------------------------------------------------ the forcing, at any time
class Forcing:
    """Time series of the build (F of forcing.build), read at any unix time."""

    def __init__(self, F, t0):
        self.F, self.t0u, self.ser, self.s = F, t0.timestamp(), F["ser"], np.asarray(F["s_series"], float)
        self.n, self.step = len(self.s), C.STEP_MIN * 60.0
        r = np.radians(np.asarray(self.ser["wind_dir"], float))
        self._sin, self._cos = np.sin(r), np.cos(r)
        self.speed = np.asarray(self.ser["wind_speed_10m"], float)
        self.k = np.arange(self.n)
        self.layer = lambda t: (0.0, max(self.top(t), DEPTH_MIN_M))             # run() puts the cloud base in (Layer.at)

    def i(self, t):
        return float(np.clip((t - self.t0u) / self.step, 0, self.n - 1))

    def series(self, a, t):
        return float(np.interp(self.i(t), self.k, np.asarray(a, float)))

    def wind(self, t):
        """(speed m/s of the fog layer, direction from): means over an hour, so the layer does not jump with every gust of the model."""
        w = slice(max(0, int(self.i(t)) - 3), min(self.n, int(self.i(t)) + 4))
        return max(float(self.speed[w].mean()) * LAYER_SPEED, 0.5), math.degrees(math.atan2(self._sin[w].mean(), self._cos[w].mean())) % 360.0

    def top(self, t):
        return self.series(self.F["fog_top"], t)


class Layer:
    """The layer of air the low cloud lies in, the same for the wide field and the city: at(t) = (base, top) in m, tile_base(t) = the base of every city tile.

    The base comes from temperature and dew point (fogbase.py), the top from soundings, satellite and the model. The two can contradict each other, most of all on a
    winter day when a low, cold layer of air has cloud high above it. Such a cloud is where the air is saturated: not at the ground."""

    def __init__(self, fc, fb=None, amps=None):
        self.fc, self.fb, self.amps, self._raw = fc, fb, amps, {}

    def _hour(self, f):
        if f not in self._raw:
            b = self.fb.raw(f, self.amps[f])
            land = np.asarray(self.fb.T["ground_m"]) > 1.0
            self._raw[f] = (b, float(np.median(b[land] if land.any() else b)))
        return self._raw[f]

    def _pair(self, t):
        h = float(np.clip((t - self.fc.t0u) / (C.OUT_STEP_MIN * 60.0), 0, len(self.amps) - 1))
        f = min(int(h), max(len(self.amps) - 2, 0))
        return self._hour(f), self._hour(min(f + 1, len(self.amps) - 1)), h - f

    def raw(self, t):
        if self.fb is None:
            return None
        a, b, u = self._pair(t)
        return (1.0 - u) * a[1] + u * b[1]

    def at(self, t):
        top, raw = float(self.fc.top(t)), self.raw(t)
        base = 0.0 if raw is None else max(0.0, min(raw, top - DEPTH_MIN_M), min(raw - BASE_ERR_M, LIFT_MAX_M))
        return base, max(top, base + DEPTH_MIN_M)

    def tile_base(self, t):
        """[H, W], or None without a cloud base."""
        if self.fb is None:
            return None
        base, top = self.at(t)
        a, b, u = self._pair(t)
        return np.minimum((1.0 - u) * a[0] + u * b[0] + (base - self.raw(t)), top - TILE_DEPTH_M).astype(np.float32)


class Mover:
    """The terrain-aware wind on the wide grid and the paths of the air: back(t, t_src) = the (row, col) from which the air at time t came at time t_src (either order)."""

    def __init__(self, ground, fc, step_s=600.0):
        self.flow, self.fc, self.step = flowwind.Flow(ground), fc, step_s
        self.rc = np.stack(np.meshgrid(np.arange(N, dtype=np.float32), np.arange(N, dtype=np.float32), indexing="ij"))
        self._uv = {}

    def uv(self, t):
        k = int(t // 3600)
        if k not in self._uv:
            sp, d = self.fc.wind(k * 3600 + 1800)
            u, v = self.flow.wind(sp, d, 100.0 * max(2, round(self.fc.layer(k * 3600 + 1800)[1] / 100.0)))      # few distinct tops: each one is a solve
            m = np.maximum(np.hypot(u, v) / (SPEED_CAP * sp), 1.0)
            self._uv[k] = (u / m, v / m)
        return self._uv[k]

    def back(self, t, t_src, rc=None):
        rc = self.rc if rc is None else rc
        left = t - t_src
        while abs(left) > 1.0:
            dt_s = math.copysign(min(abs(left), self.step), left)
            u, v = self.uv(t_src + left - 0.5 * dt_s)
            um, vm = _at(u, rc), _at(v, rc)                                     # midpoint rule
            half = np.stack([rc[0] + vm * dt_s * 0.5 / CELL, rc[1] - um * dt_s * 0.5 / CELL])
            um, vm = _at(u, half), _at(v, half)
            rc = np.stack([rc[0] + vm * dt_s / CELL, rc[1] - um * dt_s / CELL])
            left -= dt_s
        return rc


# ------------------------------------------------------------------ the forecast (what to expect without a scan)
class Prior:
    """low(t): the coast's fog series carried inland, thinned as measured, times what the wind simulation says this wind direction changes. high(t): decks and cirrus."""

    def __init__(self, st, fc, mover, box, tracer_dir=None):
        """tracer_dir(dir) -> tile field [H, W] of the wind simulation's tracer for a wind direction, or None without one."""
        self.fc, self.mover, self.box, self.tracer = fc, mover, box, tracer_dir
        from scipy.ndimage import gaussian_filter, median_filter
        foot = gaussian_filter(median_filter(st["foot"], 5), 1.2)                # without the salt ponds and single bright roofs
        coast = float(np.median(foot[120:160, 104:140]))                         # off Ocean Beach
        self.foot = np.clip(foot / coast, 0.0, 1.15) ** FOOT_POW
        self.xs, self.ys = skyobs.axes()
        self._lag, self._wake = {}, {}
        self.ref = None if tracer_dir is None else np.maximum(box.mean(tracer_dir(REF_DIR)), BOX_FLOOR)

    def lag(self, t):
        """Hours the fog front needs to a cell: distance downwind of the coast line at Ocean Beach (0 west of it) over the wind."""
        k = int(t // 10800)
        if k not in self._lag:
            sp, d = self.fc.wind(k * 10800 + 5400)
            r = math.radians(d)
            X, Y = np.meshgrid(self.xs - 541500.0, self.ys - 4179500.0)
            self._lag[k] = np.clip((-math.sin(r) * X - math.cos(r) * Y) / max(sp, wetness.WIND_LAG_MIN) / 3600.0, 0.0, LAG_CAP_H).astype(np.float32)
        return self._lag[k]

    def anomaly(self, t):
        """[N, N]: the city's simulated fog for the wind of this hour over the one of the usual wind, carried downwind and back to 1 over WAKE_KM; 1 upwind."""
        k = int(t // 3600)
        if k not in self._wake:
            from scipy.ndimage import gaussian_filter
            tm = k * 3600 + 1800
            r = np.clip(np.maximum(self.box.mean(self.tracer(self.fc.wind(tm)[1])), BOX_FLOOR) / self.ref, *ANOM_CLIP)
            below = float(np.clip(1.0 - self.fc.layer(tm)[0] / HILLS_M, 0.0, 1.0))  # cloud over the hill tops passes: what the hills hold back is the part of it below them
            inside = np.exp(np.log(r) * self.box.weight * below)
            u, v = self.mover.uv(tm)
            dt_s = 3.0 * CELL / (float(np.median(np.hypot(u, v))) + 0.1)          # three cells a step
            rc = self.mover.rc
            src = np.stack([rc[0] + v * dt_s / CELL, rc[1] - u * dt_s / CELL])
            keep, w = math.exp(-3.0 * CELL / (WAKE_KM * 1000.0)), self.box.weight
            q = inside.astype(np.float32)
            for _ in range(16):
                carried = 1.0 + gaussian_filter(_at(q, src) - 1.0, 0.8) * keep
                q = (inside * w + carried * (1.0 - w)).astype(np.float32)
            self._wake[k] = q
        return self._wake[k]

    def low(self, t):
        i = self.fc.i(t) - self.lag(t) * 3600.0 / self.fc.step
        a = np.interp(i, self.fc.k, self.fc.s) * self.foot
        return (a if self.tracer is None else a * self.anomaly(t)).astype(np.float32)

    def high(self, t):
        """(opacity, height m): cloud cover of the model that the fog series does not explain."""
        cl = self.fc.series(self.fc.ser["cloud_cover_low"], t) / 100.0
        cc = self.fc.series(self.fc.ser["cloud_cover"], t) / 100.0 if "cloud_cover" in self.fc.ser else cl
        deck, cirrus = 0.8 * max(0.0, cl - self.fc.series(self.fc.s, t)), 0.35 * max(0.0, cc - cl)
        return max(deck, cirrus), (DECK_HEIGHT_M if deck >= cirrus else CIRRUS_HEIGHT_M)


# ------------------------------------------------------------------ the cycle
def split(a):
    """Field -> (envelope, texture = field / envelope)."""
    from scipy.ndimage import gaussian_filter
    e = gaussian_filter(a, TEX_SIGMA, mode="nearest")
    return e, np.clip(a / np.maximum(e, 0.02), 0.0, TEX_MAX).astype(np.float32)


def shift_of(a, b, max_cells=60):
    """(rows, cols) by which picture b is displaced against a (phase correlation); (0, 0) when there is nothing to follow."""
    a, b = a - a.mean(), b - b.mean()
    if a.std() < 0.02 or b.std() < 0.02:
        return 0.0, 0.0
    w = np.hanning(N)[:, None] * np.hanning(N)[None, :]
    f = np.fft.rfft2(b * w) * np.conj(np.fft.rfft2(a * w))
    k = np.hypot(np.fft.fftfreq(N)[:, None], np.fft.rfftfreq(N)[None, :])
    r = np.fft.irfft2(f / (np.abs(f) + 1e-6 * np.abs(f).max()) * np.exp(-((k / 0.08) ** 2)), (N, N))
    r = np.fft.fftshift(r)[N // 2 - max_cells:N // 2 + max_cells + 1, N // 2 - max_cells:N // 2 + max_cells + 1]
    i, j = np.unravel_index(int(np.argmax(r)), r.shape)
    return float(i - max_cells), float(j - max_cells)


class Sky:
    """low(t), high(t), at any time of the window, from the scans (skyobs.update) and the forecast."""

    def __init__(self, scans, prior, mover, now):
        self.prior, self.mover = prior, mover
        self.ts = [t for t in sorted(scans) if t <= now.timestamp() + 60]
        self.env, self.tex, self.known, self.hi, self.hitop = {}, {}, {}, {}, {}
        prev = None
        for t in self.ts:                       # one scan after the other: what a scan cannot see (twilight, under high cloud) is what was expected there
            s = scans[t]
            c = np.clip(s["conf"].astype(np.float32) / 255.0 / CONF_FULL, 0.0, 1.0)      # a clear night is clear: no share of the forecast where the scan sees well enough
            a = s["low"].astype(np.float32) / 100.0
            if c.min() < 0.98:
                e, x, _, known = self._from(prev, t) if prev is not None else (prior.low(t), 1.0, 0.0, 0.0)
                a = c * a + (1.0 - c) * e * x
            else:
                known = 0.0
            self.env[t], self.tex[t] = split(a)
            self.known[t] = float(np.mean(np.maximum(c, known)))                   # share of the field that rests on satellite data
            self.hi[t] = s["hi"].astype(np.float32) / 255.0
            self.hitop[t] = s["hitop"].astype(np.float32) * 60.0
            prev = t
        self._drift()

    def _drift(self):
        """Wind of the high cloud from its motion between scans 10 to 20 minutes apart (median of the last pairs), cells per second."""
        v = []
        for a, b in zip(self.ts[:-1], self.ts[1:]):
            if 0 < b - a <= 1300 and self.hi[a].mean() > 0.02 and self.hi[b].mean() > 0.02:
                r, c = shift_of(self.hi[a], self.hi[b])
                if r or c:
                    v.append((r / (b - a), c / (b - a)))
        self.hi_rc = tuple(np.median(np.array(v[-8:]), axis=0)) if len(v) >= 2 else (0.0, 0.0)

    def _from(self, k, t):
        """The scan of time k carried to t (either way) -> (envelope, texture, age weight 0 = fresh .. 1 = only forecast, known)."""
        age = abs(t - k) / 3600.0
        w, x = math.exp(-age / HOLD_H), math.exp(-age / TEX_H)
        e = self.env[k]
        if w < 0.995:
            e = e * w + self.prior.low(t) * (1.0 - w)
        tex = 1.0
        if x > 0.03:
            rc = self.mover.back(t, k)
            out = (rc[0] < 0) | (rc[1] < 0) | (rc[0] > N - 1) | (rc[1] > N - 1)
            tex = 1.0 + np.where(out, 0.0, _at(self.tex[k], rc, order=3) - 1.0).clip(-1.0, TEX_MAX) * x
        return e, tex, 1.0 - w, self.known[k] * w

    def neighbours(self, t):
        a = [k for k in self.ts if k <= t]
        b = [k for k in self.ts if k > t]
        return (a[-1] if a else None), (b[0] if b else None)

    def low(self, t):
        """-> (field in TAU_FULL [N, N], kind, synth = share of the texture that is not known, k = share of the field that is observed)."""
        p, q = self.neighbours(t)
        if p is None and q is None:
            return self.prior.low(t), "forecast", 1.0, 0.0
        if p is not None and q is not None:
            f = (t - p) / (q - p)
            f = f * f * (3 - 2 * f)
            (ea, xa, _, ka), (eb, xb, _, kb) = self._from(p, t), self._from(q, t)
            a = (ea * (1 - f) + eb * f) * (xa * (1 - f) + xb * f)
            gap = min(t - p, q - t) / 3600.0
            known = ka * (1 - f) + kb * f
        else:
            k = p if p is not None else q
            e, x, _, known = self._from(k, t)
            a, gap = e * x, abs(t - k) / 3600.0
        kind = "observed" if gap * 60 <= skyobs.STEP_MIN else ("interpolated" if p is not None and q is not None else "forecast")
        return np.clip(a, 0.0, 2.0).astype(np.float32), kind, float(np.clip(1.0 - math.exp(-gap / TEX_H) * min(1.0, known * 1.2), 0.0, 1.0)), float(known)

    def high(self, t):
        """-> (opacity, height m) [N, N]."""
        from scipy.ndimage import gaussian_filter
        p, q = self.neighbours(t)
        o0, h0 = self.prior.high(t)

        def carried(k):
            d = t - k
            rc = np.stack([self.mover.rc[0] - self.hi_rc[0] * d, self.mover.rc[1] - self.hi_rc[1] * d])
            return _at(self.hi[k], rc), _at(self.hitop[k], rc)
        if p is not None and q is not None:
            f = (t - p) / (q - p)
            (oa, ha), (ob, hb) = carried(p), carried(q)
            o, h = oa * (1 - f) + ob * f, np.maximum(ha, hb)
        elif p is not None or q is not None:
            k = p if p is not None else q
            w = math.exp(-abs(t - k) / 3600.0 / HOLD_H)
            o, h = carried(k)
            o = o * w + o0 * (1 - w)
        else:
            w, o, h = 0.0, np.full((N, N), o0, np.float32), np.zeros((N, N), np.float32)
        # one smooth height for a cloud and its surroundings: a jump would show as a ring or an edge. Away from all high cloud it is the mean height of what there is
        g = lambda a: gaussian_filter(np.asarray(a, np.float32), HI_SIGMA)      # noqa: E731
        w = o * (h > 500.0)
        mean = float((w * h).sum() + 1.0 * h0) / float(w.sum() + 1.0)
        return o.astype(np.float32), ((g(w * h) + 0.02 * mean) / (g(w) + 0.02)).astype(np.float32)


# ------------------------------------------------------------------ files
def encode(low, hi, hitop):
    """-> WebP bytes of one frame (layout in the module text)."""
    from PIL import Image
    half = lambda a: a.reshape(N // 2, 2, N // 2, 2).mean(axis=(1, 3))      # noqa: E731
    o = half(hi)
    img = np.zeros((N, N + N // 2), np.uint8)
    img[:, :N] = np.clip(np.rint(255.0 * np.sqrt(np.clip(low, 0, 2) / 2.0)), 0, 255)
    img[:N // 2, N:] = np.clip(np.rint(255.0 * o), 0, 255)
    img[N // 2:, N:] = np.clip(np.rint(half(hitop) / 60.0), 0, 255)
    bio = io.BytesIO()
    Image.fromarray(img, "L").save(bio, format="WEBP", quality=86, method=3)
    return bio.getvalue()


class Result:
    """The city's share of the sky: city_volume(...), the 3D fog of the city at any time, for the hourly files and the 5-minute frames."""

    def __init__(self, sky, layer):
        self.sky, self.layer, self.rc = sky, layer, tile_index()
        self.failed = None                                                       # why outputs.write could not use it

    def city_volume(self, t, T3, rows):
        """(fog [24, H, W], 1 = full fog, base m, top m, kind, share observed) at t. T3: the 3D tracer of the wind simulation; rows: its wind directions now (fog3d.dir_rows).
        The 2 km mean of a column's water is the wide field's there; within the 2 km the wind simulation shares it out."""
        a, kind, _, known = self.sky.low(t)
        base, top = self.layer.at(t)
        here = _at(a, self.rc, order=3)
        if here.max() < EMPTY:
            return np.zeros(np.asarray(T3["fluid"]).shape, np.float32), base, top, kind, known
        z, tb = np.asarray(T3["z_m"], float), self.layer.tile_base(t)
        w3 = f3.lid_weight(z, top, C.LID_MARGIN_M, C.LID_FADE_M) * (np.asarray(T3["fluid"]) > 0) if tb is None else \
            fogbase.weight3d(tb, z, T3["fluid"]) * f3.lid_weight(z, top, C.LID_MARGIN_M, C.LID_FADE_M)
        c = f3.volume(T3, rows, f3.band_weights(top), np.ones(w3.shape[1:], np.float32))
        c += max(0.0, 1.0 - sum(w for _, w in rows))                             # wind directions that were not simulated (off the land): the wide field as it is
        c *= w3
        ceil = min(top, f3.NZ * f3.DZ)                                           # the city's grid ends at 600 m; above it the page shows the wide field
        inside = np.clip((ceil + CUT_ABOVE_M - (z - 0.5 * f3.DZ)) / f3.DZ, 0.0, 1.0)
        col = np.tensordot(inside, c, axes=1) * f3.DZ / max(ceil - base, TILE_DEPTH_M)
        amp = np.clip(here / np.maximum(T.box_mean(col), BOX_FLOOR), 0.0, AMP_MAX)
        return c * amp.astype(np.float32), base, top, kind, known


def run(out, F, t0, now, tracer_dir, n_hours, log=print, scans=None, st=None, fb=None, amps=None, update=skyobs.update):
    """Build sky/ in the output folder `out`. tracer_dir(dir) -> tracer tile [H, W] of the wind simulation for a wind direction, or None; n_hours = hourly frames of the
    build; fb: fogbase.FogBase or None, amps: the hourly fog amps for its urban lift. scans given = no download. -> (Result, info for status.json)."""
    out = Path(out) / C.SKY_DIR
    out.mkdir(parents=True, exist_ok=True)
    st = st or skyobs.load_static()
    if scans is None:
        scans, oinfo = update(out / C.SKY_OBS_FILE, now, t0, st, log)
    else:
        oinfo = dict(scans=len(scans), given=True)
    fc = Forcing(F, t0)
    layer = Layer(fc, fb, amps)
    fc.layer = layer.at
    box, mover = CityBox(), Mover(st["ground"], fc)
    prior = Prior(st, fc, mover, box, tracer_dir)
    sky = Sky(scans, prior, mover, now)
    win = T.window(now.timestamp())
    res = Result(sky, layer)
    hours = [t0.timestamp() + 3600.0 * k for k in range(n_hours)]
    times = sorted(set([float(t) for t in win] + [h for h in hours if h < win[0] or h > win[-1]]))
    frames, keep, total = [], {"index.json", C.SKY_OBS_FILE}, 0
    for t in times:
        low, kind, synth, known = sky.low(t)
        hi, hitop = sky.high(t)
        data = encode(low, hi, hitop)
        ts = dt.datetime.fromtimestamp(int(t), tz=dt.timezone.utc)
        name = f"s_{ts:%Y%m%dT%H%M}_{hashlib.sha1(data).hexdigest()[:8]}.webp"
        (out / name).write_bytes(data)
        keep.add(name)
        total += len(data)
        sp, d = fc.wind(t)
        base, top = layer.at(t)
        r = math.radians(d)
        frames.append(dict(t=ts.isoformat(), kind=kind, file=name, synth=round(synth, 2), seen=round(known, 2), wind=[round(-math.sin(r) * sp, 2), round(-math.cos(r) * sp, 2)],
                           wind_hi=[round(sky.hi_rc[1] * CELL, 1), round(-sky.hi_rc[0] * CELL, 1)], top=round(top), base=round(base)))
    for f in out.iterdir():
        if f.name not in keep:
            f.unlink()
    idx = dict(schema=SCHEMA, x0=X0, y0=Y0 + CELL * N, cell_m=CELL, n=N, tau_full=TAU_FULL, row0="north", generated_iso=now.isoformat(),
               layout="grey 432 x 288: low 255 sqrt(a / 2) | high opacity over height / 60 m (144 x 144)", observed_until=oinfo.get("newest_iso"), frames=frames)
    (out / "index.json").write_text(json.dumps(idx, separators=(",", ":")))
    info = dict(applied=True, obs=oinfo, frames=len(frames), bytes=total, solves=mover.flow._unit.cache_info().currsize,
                kinds={k: sum(f["kind"] == k for f in frames) for k in ("observed", "interpolated", "forecast")})
    log(f"sky: {info}")
    return res, info
