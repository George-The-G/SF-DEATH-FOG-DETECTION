"""Measure a level's own road from the laser survey: where the asphalt lies, how high it is and how it tilts.

The map's line of a road is up to a few metres beside the asphalt, and the corridor's ground (`lidar.py`) is thinned for trees. A road
shaped from those two takes ditches and cut slopes for camber, and dips for its profile. So the points within REACH_M of the routes
are read at the survey's full density, and every STEP_M along the road:
  1. the asphalt is found by its darkness (between two brighter verges) and the line is moved to its middle;
  2. a plane is fitted to the points on it, which gives height and cross slope.
`survey_roads()` moves the edges and returns a `Survey`, whose `wrap(dem)` answers with that plane on the road and with the terrain
beside it, so roadshape.py and the terrain need to know nothing about it.
"""
from __future__ import annotations

import concurrent.futures as cf
import hashlib
import io
import json
import math
import time
import urllib.request
from pathlib import Path
from typing import Callable

import numpy as np
from pyproj import Transformer
from scipy import ndimage as nd
from scipy.spatial import cKDTree

UA = {"User-Agent": "deathfog-lidar-track/0.1"}
REACH_M = 15.0        # points kept to each side of the road
SPACING_M = 0.3       # the survey is read down to this distance between points
STEP_M = 2.0          # distance between measured places along the road
FIND_M = 5.0          # furthest the asphalt is looked for beside the map's line
FIND_BEND_M = 9.0     # the same in a hairpin, whose inside the map's line often cuts
WIDER_M = 3.0         # the asphalt of a hairpin is up to this much wider to each side than the road elsewhere
WIDER_R_M = 30.0      # it starts to widen in bends tighter than this
ROUNDS = 8            # in tight bends the line is looked for again from the better one until it stays, at most this often
PLANE_HALF_M = 2.8    # half width and half length of the piece of road a plane is fitted to
MIN_POINTS = 25       # fewer points than this measure nothing
MAX_ROUGH_M = 0.08    # a rougher piece (rms) is no road surface
MAX_GAP_M = 60.0      # a longer stretch without measurement keeps the terrain
END_M = 40.0          # a side road follows the moved junction over this length


def depth_for(cube_m: float, span: float, spacing_m: float) -> int:
    """Octree depth at which a point cloud's points are spacing_m apart. It differs per survey, by the size of its cube."""
    return max(0, math.ceil(math.log2(cube_m / (span * spacing_m))))


# @sec: points
def _get(url: str) -> bytes:
    """One file, tried again when the connection drops."""
    for k in range(6):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=120) as r:
                return r.read()
        except Exception:
            if k == 5:
                raise
            time.sleep(1 + k)
    raise AssertionError


def resample(xy: np.ndarray, step: float) -> tuple[np.ndarray, np.ndarray]:
    """Points about every step metres along a line. -> (distance along it, points)."""
    a = np.concatenate([[0.0], np.cumsum(np.hypot(*np.diff(xy, axis=0).T))])
    s = np.linspace(0.0, a[-1], max(2, int(round(a[-1] / step)) + 1))
    return s, np.column_stack([np.interp(s, a, xy[:, 0]), np.interp(s, a, xy[:, 1])])


def road_points(lines: list[np.ndarray], epsg: int, x0: float, y0: float, lidar_dir: Path, *, download: bool = True, log: Callable[[str], None] = print) -> np.ndarray | None:
    """Ground points near the lines at full density, cached in lidar_dir. -> rows of x, z, height, brightness; None without a survey."""
    src_p = lidar_dir / "source.json"
    if not src_p.exists():
        return None
    base = json.loads(src_p.read_text(encoding="utf-8"))["base"]
    dense = np.concatenate([resample(xy, 3.0)[1] for xy in lines])
    key = hashlib.sha256(json.dumps([base, epsg, x0, y0, REACH_M, SPACING_M]).encode() + np.round(dense, 1).tobytes()).hexdigest()[:16]
    cache = lidar_dir / "road_points.npz"
    if cache.exists():
        with np.load(cache) as z:
            if str(z["key"]) == key:
                return z["pts"].astype(np.float64)
    if not download:
        log("road survey: the points near this road are not here yet; run once with downloads allowed. The road keeps the coarse ground")
        return None
    import laspy

    from tools.tracks.lidar import _walk_ept_squares

    ept = json.loads(_get(f"{base}/ept.json"))
    root = ept["bounds"]
    depth = depth_for(root[3] - root[0], ept["span"], SPACING_M)
    fwd, back = Transformer.from_crs(epsg, 3857, always_xy=True), Transformer.from_crs(3857, epsg, always_xy=True)
    at = np.concatenate([resample(xy, 20.0)[1] for xy in lines])
    mx, my = fwd.transform(x0 + at[:, 0], y0 - at[:, 1])
    half = (REACH_M + 11.0) * 1.4  # web mercator metres are longer than real ones: 1.4 is enough up to 44 degrees north
    keys = list(_walk_ept_squares(base, root, [(x - half, y - half, x + half, y + half, depth) for x, y in zip(mx, my)]))
    tree = cKDTree(dense)

    def grab(k: str) -> np.ndarray:
        las = laspy.read(io.BytesIO(_get(f"{base}/ept-data/{k}.laz")))
        g = np.asarray(las.classification) == 2
        ux, uy = back.transform(np.asarray(las.x)[g], np.asarray(las.y)[g])
        x, z = ux - x0, y0 - uy
        near = np.isfinite(tree.query(np.column_stack([x, z]), distance_upper_bound=REACH_M)[0]) if len(x) else np.zeros(0, bool)
        return np.column_stack([x, z, np.asarray(las.z)[g], np.asarray(las.intensity)[g]])[near]

    with cf.ThreadPoolExecutor(8) as pool:
        pts = np.concatenate(list(pool.map(grab, keys)) or [np.zeros((0, 4))])
    np.savez_compressed(cache, key=key, pts=pts)
    log(f"road survey: {len(pts):,} ground points within {REACH_M:.0f} m of the road ({len(keys)} files, depth {depth})")
    return pts


# @sec: finding the asphalt
def _normals(p: np.ndarray) -> np.ndarray:
    """Unit vectors to the right of the way the line goes."""
    t = np.gradient(p, axis=0)
    t /= np.maximum(np.hypot(t[:, 0], t[:, 1]), 1e-9)[:, None]
    return np.column_stack([-t[:, 1], t[:, 0]])


def _frame(p: np.ndarray, pts: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """Nearest place on the line and distance to its right, for each point."""
    k = cKDTree(p).query(pts[:, :2])[1]
    return k, ((pts[:, :2] - p[k]) * _normals(p)[k]).sum(1)


def _sums(v: np.ndarray, m: np.ndarray) -> np.ndarray:
    """Sum of v under the window m, sliding across the road."""
    return nd.correlate1d(v, m.astype(float), axis=1, mode="constant")


def _wider(p: np.ndarray) -> np.ndarray:
    """How much wider than elsewhere the asphalt may be at each place, to each side: more in tighter bends."""
    q = nd.gaussian_filter1d(p, 2.0, axis=0, mode="nearest")
    t = np.gradient(q, axis=0)
    turn = np.abs(np.gradient(np.unwrap(np.arctan2(t[:, 1], t[:, 0])))) / np.maximum(np.hypot(t[:, 0], t[:, 1]), 0.5 * STEP_M)
    turn = nd.gaussian_filter1d(nd.maximum_filter1d(turn, 7), 2.0, mode="nearest")  # it widens before the bend begins
    return WIDER_M * np.clip(turn * WIDER_R_M - 1.0, 0.0, 1.0)


def find_middle(p: np.ndarray, pts: np.ndarray, half_w: float) -> np.ndarray:
    """How far right of the line the middle of the asphalt lies, for each place: one smooth path through all of them.

    Asphalt is flat across, darker than the verges, and has bright paint in its middle. Flatness decides where dark brush grows beside the road.
    Hairpins are wider than the road: there wider strips are tried too, or the line would settle at the inner edge."""
    cell, reach = 0.5, FIND_BEND_M + half_w + WIDER_M + 2.0
    n_l = 2 * int(round(reach / cell)) + 1
    k, lat = _frame(p, pts)
    j = np.rint((lat + reach) / cell).astype(int)
    ok = (j >= 0) & (j < n_l)
    k, j, q = k[ok], j[ok], pts[ok]
    r = _normals(p)[k]
    lo, hi = np.percentile(q[:, 3], [5, 95]) if len(q) else (0.0, 1.0)
    dark = 1.0 - np.clip((q[:, 3] - lo) / max(hi - lo, 1e-9), 0, 1)

    def grid(v):
        g = np.zeros((len(p), n_l))
        np.add.at(g, (k, j), v)
        return g

    n0 = grid(np.ones(len(q)))
    n, v = nd.gaussian_filter1d(n0, 2.0, axis=0), nd.gaussian_filter1d(grid(dark), 2.0, axis=0)
    shade = np.where(n > 0.15, v / np.maximum(n, 1e-9), np.nan)
    shade = np.where(np.isfinite(shade), shade, np.nanmean(shade) if np.isfinite(shade).any() else 0.0)
    def strip(w):
        x = np.arange(-round((w + 1.6) / cell), round((w + 1.6) / cell) + 1) * cell
        lane, verge, paint = (np.abs(x) > 0.6) & (np.abs(x) < w - 0.3), np.abs(x) > w + 0.3, np.abs(x) < 0.3
        return nd.correlate1d(shade, lane / lane.sum() - 0.7 * verge / verge.sum() - 0.3 * paint / paint.sum(), axis=1, mode="nearest")

    score, wider = strip(half_w), _wider(p)
    for extra in np.arange(cell, WIDER_M + 0.01, cell):
        if (at := wider >= extra).any():
            score[at] = np.maximum(score[at], strip(half_w + extra)[at])
    # how far the ground is from a plane, from sums over the points of each place (its grade taken out first)
    d = q[:, :2] - p[k]
    base = nd.median_filter(np.array([np.median(c) if len(c) else np.nan for c in np.split(q[np.argsort(k, kind="stable"), 2], np.cumsum(np.bincount(k, minlength=len(p)))[:-1])]), 5, mode="nearest")
    base = _bridge(base, len(p))
    grade = np.gradient(nd.gaussian_filter1d(base, 3.0), STEP_M)
    al = d[:, 0] * r[:, 1] - d[:, 1] * r[:, 0]
    h = q[:, 2] - base[k] - grade[k] * al
    at = (np.arange(n_l) - n_l // 2) * cell
    m = np.abs(np.arange(-round(half_w / cell), round(half_w / cell) + 1) * cell) < half_w - 0.4
    lt = at[j]
    s1, sx, sa, sh, sxx, saa, sxa, sxh, sah, shh = (_sums(grid(w), m) for w in (np.ones(len(q)), lt, al, h, lt * lt, al * al, lt * al, lt * h, al * h, h * h))
    c = np.maximum(s1, 1)
    vx, va, vxa = sxx / c - (sx / c) ** 2 + 1e-6, saa / c - (sa / c) ** 2 + 1e-6, sxa / c - sx * sa / c ** 2
    vxh, vah, vh = sxh / c - sx * sh / c ** 2, sah / c - sa * sh / c ** 2, shh / c - (sh / c) ** 2
    # a plane, not only a line across: on the outside of a hairpin one place sees a long piece of the road, with its own grade
    rough = np.sqrt(np.maximum(vh - (vxh ** 2 * va - 2 * vxh * vah * vxa + vah ** 2 * vx) / np.maximum(vx * va - vxa ** 2, 1e-9), 0))
    rough = np.where((s1 >= 12) & (vx > 0.5), np.minimum(rough, 0.3), 0.15)
    offs = np.arange(-round(FIND_BEND_M / cell), round(FIND_BEND_M / cell) + 1)
    S = (score - 4.0 * rough)[:, offs + n_l // 2] - 0.01 * np.abs(offs * cell)  # when in doubt, the map
    S[np.abs(offs * cell) > (FIND_M + (FIND_BEND_M - FIND_M) * wider / WIDER_M)[:, None]] = -10.0
    # best path along the road: the middle moves sideways slowly, but from a line that cuts a hairpin it swings out fast
    best, came = S[0].copy(), np.zeros((len(p), len(offs)), int)
    step = np.abs(offs[:, None] - offs[None, :])
    hop = 0.12 * step ** 2 + np.where(step > 2, 1e6, 0.0)
    swing = 0.12 * np.minimum(step, step ** 2) / 4 + np.where(step > 6, 1e6, 0.0)
    for i in range(1, len(p)):
        c = best[None, :] - (hop + (swing - hop) * (wider[i] / WIDER_M) if wider[i] < WIDER_M - 1e-6 else swing)
        came[i] = c.argmax(1)
        best = c.max(1) + S[i]
    path = np.empty(len(p), int)
    path[-1] = best.argmax()
    for i in range(len(p) - 1, 0, -1):
        path[i - 1] = came[i, path[i]]
    return nd.gaussian_filter1d(offs[path] * cell, 6.0 / STEP_M, mode="nearest")


def settle(p: np.ndarray, pts: np.ndarray, half_w: float) -> np.ndarray:
    """The line moved to the middle of the asphalt. Twice, as a bend's normals point slightly off at first; in tight bends on until it stays,
    for a hairpin can lie far outside the map's line."""
    for k in range(ROUNDS):
        off = find_middle(p, pts, half_w)
        tight = np.clip(_wider(p) * 3.0 / WIDER_M, 0.0, 1.0)
        if k >= 2:
            off *= tight
        if k >= 3 and np.abs(off).max() < 0.3:
            break
        p = p + _normals(p) * off[:, None]
        # a dent at the top of a hairpin sees too little of the road to leave by itself; smoothed so that the bend itself does not shrink
        g = nd.gaussian_filter1d(p, 1.5, axis=0, mode="nearest")
        p[1:-1] += tight[1:-1, None] * (2 * g - nd.gaussian_filter1d(g, 1.5, axis=0, mode="nearest") - p)[1:-1]
        p = resample(p, STEP_M)[1]
    return p


# @sec: height and cross slope
def fit_planes(p: np.ndarray, pts: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """Height of the road at each place and its slope to the right, not-a-number where the points show no road surface."""
    y, bank = np.full(len(p), np.nan), np.full(len(p), np.nan)
    if not len(pts):
        return y, bank
    r = _normals(p)
    near = cKDTree(pts[:, :2]).query_ball_point(p, PLANE_HALF_M * 1.5)
    for i, idx in enumerate(near):
        q = pts[idx]
        d = q[:, :2] - p[i]
        lat, along = d @ r[i], d[:, 0] * r[i, 1] - d[:, 1] * r[i, 0]
        ok = (np.abs(lat) < PLANE_HALF_M) & (np.abs(along) < PLANE_HALF_M)
        for _ in range(3):
            if ok.sum() < MIN_POINTS or np.ptp(lat[ok]) < 1.4 * PLANE_HALF_M:
                break
            M = np.column_stack([np.ones(len(lat)), lat, along])
            c = np.linalg.lstsq(M[ok], q[ok, 2], rcond=None)[0]
            res = q[:, 2] - M @ c
            rough = float(np.sqrt(np.mean(res[ok] ** 2)))
            if rough < MAX_ROUGH_M:
                y[i], bank[i] = c[0], c[1]
            ok &= np.abs(res) < max(0.05, 2.5 * rough)
    return y, bank


def _bridge(v: np.ndarray, longest: int) -> np.ndarray:
    """Fill short gaps with a straight line; longer ones stay empty."""
    have = np.isfinite(v)
    if have.sum() < 2:
        return np.full(len(v), np.nan)
    i = np.arange(len(v))
    out = np.interp(i, i[have], v[have])
    lab, n = nd.label(~have)
    for g in range(1, n + 1):
        m = lab == g
        if m.sum() > longest:
            out[m] = np.nan
    return out


class Survey:
    """The measured road, as places on its middle with height and cross slope."""

    def __init__(self, p: np.ndarray, r: np.ndarray, y: np.ndarray, bank: np.ndarray):
        """Keep the places that were measured."""
        ok = np.isfinite(y) & np.isfinite(bank)
        self.p, self.r, self.y, self.bank = p[ok], r[ok], y[ok], bank[ok]
        self.tree = cKDTree(self.p) if ok.any() else None

    def wrap(self, dem: Callable, half_w: float = 4.2, fade_m: float = 4.0) -> Callable:
        """dem with the measured road laid over it: its plane within half_w of the middle, back to the terrain over fade_m."""
        if self.tree is None:
            return dem

        def f(x, z):
            x, z = np.asarray(x, float), np.asarray(z, float)
            out = np.array(dem(x, z), float)
            q = np.column_stack([x.ravel(), z.ravel()])
            d, k = self.tree.query(q, k=min(2, len(self.p)), distance_upper_bound=half_w + fade_m)
            d, k = d.reshape(len(q), -1), k.reshape(len(q), -1)
            hit = np.nonzero(np.isfinite(d[:, 0]))[0]
            if not len(hit):
                return out
            w = np.where(np.isfinite(d[hit]), 1.0 / np.maximum(d[hit], 1e-3) ** 2, 0.0)
            k = np.where(np.isfinite(d[hit]), k[hit], 0)
            off = q[hit, None] - self.p[k]
            lat = (off * self.r[k]).sum(2)
            # between two places: the share of each by how far along the road the point is, so heights run on without steps
            t = np.column_stack([self.r[k[:, 0], 1], -self.r[k[:, 0], 0]])
            al = np.abs((off * t[:, None]).sum(2))
            w = np.where(w > 0, np.roll(al, 1, axis=1) if al.shape[1] > 1 else 1.0, 0.0) + 1e-9 * (w > 0)
            road = ((self.y[k] + lat * self.bank[k]) * w).sum(1) / w.sum(1)
            m = np.clip((half_w + fade_m - np.abs((lat * w).sum(1) / w.sum(1))) / fade_m, 0, 1)
            # past the last measured place the road runs out into the terrain
            m *= np.clip((half_w + fade_m - np.min(al, axis=1)) / fade_m, 0, 1)
            m = m * m * (3 - 2 * m)
            o = out.ravel()
            o[hit] = road * m + o[hit] * (1 - m)
            return o.reshape(out.shape)

        return f


# @sec: the roads of a level
def _ease(s: np.ndarray, L: float) -> tuple[np.ndarray, np.ndarray]:
    """Shares of a move at the start and at the end of a line, falling off smoothly along it."""
    w = min(END_M, max(L, 1e-6))
    a, b = np.clip(1 - s / w, 0, 1), np.clip(1 - (L - s) / w, 0, 1)
    return a * a * (3 - 2 * a), b * b * (3 - 2 * b)


def survey_roads(edges: list[dict], pos: dict, route_edges: set[int], pts: np.ndarray | None, *, log: Callable[[str], None] = print) -> Survey | None:
    """Move the route's edges onto the asphalt, with their junctions and the ends of the side roads there, and measure it."""
    if pts is None or len(pts) < 1000:
        return None
    ride = [i for i in sorted(route_edges) if not edges[i]["flags"] & 3 and len(edges[i]["xy"]) > 1]
    moved, at_node = {}, {}
    for i in ride:
        e = edges[i]
        _, p0 = resample(np.asarray(e["xy"], float), STEP_M)
        p = settle(p0, pts, min(e["hw"], 3.6))
        moved[i] = [p0, p]
        for n, d in ((e["a"], p[0] - p0[0]), (e["b"], p[-1] - p0[-1])):
            at_node.setdefault(n, []).append(d)
    shift = {n: np.mean(d, axis=0) for n, d in at_node.items()}
    for i, e in enumerate(edges):
        da, db = shift.get(e["a"]), shift.get(e["b"])
        if i in moved:
            p0, p = moved[i]
            da, db = da - (p[0] - p0[0]), db - (p[-1] - p0[-1])
        elif da is None and db is None:
            continue
        else:
            p = resample(np.asarray(e["xy"], float), 4.0)[1]
        s = np.concatenate([[0.0], np.cumsum(np.hypot(*np.diff(p, axis=0).T))])
        a, b = _ease(s, s[-1])
        zero = np.zeros(2)
        q = p + a[:, None] * (zero if da is None else da) + b[:, None] * (zero if db is None else db)
        if i in moved:
            moved[i].append(q)
            q = q[np.unique(np.concatenate([np.arange(0, len(q), 3), [len(q) - 1]]))]
            e["true_line"] = True  # roadshape.py rounds no more off this one than its steps
        e["xy"] = q
    for n, d in shift.items():
        pos[n] = np.asarray(pos[n], float) + d
    P, R, Y, B = [], [], [], []
    for i in moved:
        p = moved[i][2]
        y, bank = fit_planes(p, pts)
        P.append(p), R.append(_normals(p)), Y.append(_bridge(y, int(MAX_GAP_M / STEP_M))), B.append(_bridge(bank, int(MAX_GAP_M / STEP_M)))
        far = cKDTree(resample(moved[i][0], 0.25)[1]).query(p)[0]
        log(f"road survey: edge {i}, {len(p) * STEP_M:.0f} m, {100 * np.isfinite(y).mean():.0f} % measured, line moved {np.median(far):.1f} m (at most {far.max():.1f})")
    if not P:
        return None
    return Survey(np.concatenate(P), np.concatenate(R), np.concatenate(Y), np.concatenate(B))
