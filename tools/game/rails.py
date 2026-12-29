"""Muni's streetcar rails and cable car slots in the streets of San Francisco, for site/v3/game/world/rails.js.

    python tools/game/rails.py <osm_city.json.gz> --cache <folder> [--out site/v3/lasercity]

Data, all open: Muni's routes and stops (data.sf.gov 9exe-acju and i28k-bkz6), the laser survey CA_SanFrancisco_1_B23 (USGS, public domain), streets from the open map (ODbL).
No street is treated by name; which lines are streetcars and which are cable cars is all that is written down here. Steps:
1. The city draws one line for both directions, midway between the two tracks. Where the directions part there is one track each.
2. The survey sees single rails: they are brighter or darker than the pavement. For every 8 m of a line the place is sought where two pairs of rails at the right gauge fit best. Clear evidence moves the tracks there, weak evidence leaves them midway.
3. Left out: what is underground, what lies between two deep cuts, and what has no street along it. A line is underground between the subway's stations and on from the last one to where the survey sees its ramp or a gap in the pavement, or to its first stop after it has turned into another street.
4. Lines that share a track share it here too.
The file holds places in centimetres, no heights and no street numbers. First run: about 3 GB from the survey, 6 minutes; then 2 minutes.
Needs numpy, scipy, pyproj, laspy, lazrs.
"""
import argparse
import concurrent.futures as cf
import gzip
import hashlib
import io
import json
import pickle
import struct
import sys
import time
import urllib.request
from multiprocessing import Pool
from pathlib import Path

import numpy as np
from scipy import ndimage as nd
from scipy.spatial import cKDTree

ROOT = Path(__file__).resolve().parents[2]
sys.path[:0] = [str(ROOT), str(ROOT / "spikes/pointcloud")]
from microclimate.live.roadnet import X0, Y0  # noqa: E402

# line -> (kind as in rails.js, does it ever run in the subway)
LINES = {"F": (0, False), "PH": (1, False), "PM": (1, False), "C": (1, False), "N": (0, True), "T": (0, True), "J": (0, True), "K": (0, True), "M": (0, True), "L": (0, True)}
GAUGE = (1.435, 1.067)  # m between the rails
APART = ((3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8), (2.95, 3.05, 3.15))  # m from track to track, what is tried
USUAL = (3.4, 3.05)  # where the survey says nothing
STEP, NEAR, BIN, HALF = 8.0, 9.0, 0.05, 6.5  # m: along a line, how far from it points are kept, across it, the profile to each side
OFF = np.arange(-1.6, 1.601, BIN)  # how far beside the city's line the tracks may be
STREETS = {"motorway", "trunk", "primary", "secondary", "tertiary", "unclassified", "residential", "living_street", "busway"}


# @sec: data
def fetch(name, url, cache):
    f = cache / name
    if not f.exists():
        f.write_bytes(urllib.request.urlopen(url, timeout=120).read())
    return json.loads(f.read_bytes())


def even(p, d):
    """Points every d metres along a line, with direction: x, z, tx, tz."""
    s = np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))]
    keep = np.r_[True, np.diff(s) > 1e-6]
    p, s = p[keep], s[keep]
    u = np.linspace(0, s[-1], max(2, round(s[-1] / d) + 1))
    q = np.column_stack([np.interp(u, s, p[:, k]) for k in (0, 1)])
    t = np.gradient(q, axis=0)
    return np.column_stack([q, t / np.maximum(np.hypot(*t.T), 1e-9)[:, None]])


def routes(cache):
    from pyproj import Transformer

    tf = Transformer.from_crs(4326, 32610, always_xy=True)
    flat = lambda c: np.column_stack([(q := np.array(tf.transform(*np.array(c)[:, :2].T)))[0] - X0, Y0 - q[1]])  # noqa: E731
    out = {}
    for r in fetch("routes.json", "https://data.sf.gov/resource/9exe-acju.json?$limit=1000", cache):
        if r["route_name"] in LINES and r["pattern_type"] == "F":  # the full route, not a short turn
            out[r["route_name"], r["direction"]] = np.vstack([flat(c) for c in r["shape"]["coordinates"]])
    S = [(subway(r.get("stopname", "")), r["shape"]["coordinates"]) for r in fetch("stops.json", "https://data.sf.gov/resource/i28k-bkz6.json?$limit=5000", cache)]
    return out, {k: flat([c for t, c in S if t == k]) for k in ("platform", "door", "street")}


def subway(name):
    """What the city's name of a stop says: a platform ("Powell Station Inbound", "Yerba Buena/Moscone Station"), a stop at a station's door, which names a corner ("West Portal Station E-FS"), or one in the street. None: no stop for passengers, or BART's."""
    w = name.split()
    if "BART" in name.upper() or "Not a public" in name:
        return None
    if "Station" not in w:
        return "street"
    return "platform" if w[-1] in ("Station", "Inbound", "Outbound", "OB") else "door"


def streets(src):
    from pyproj import Transformer

    tf = Transformer.from_crs(4326, 32610, always_xy=True)
    el = json.loads(gzip.decompress(Path(src).read_bytes()))["elements"]
    at = {e["id"]: (e["lon"], e["lat"]) for e in el if e["type"] == "node"}
    rows = []
    for e in el:
        t = e.get("tags", {})
        if e["type"] == "way" and t.get("highway", "").removesuffix("_link") in STREETS and t.get("tunnel", "no") == "no":
            p = np.array([at[n] for n in e["nodes"] if n in at])
            if len(p) > 1:
                x, y = tf.transform(*p.T)
                rows.append(even(np.column_stack([x - X0, Y0 - y]), 4))
    return np.vstack(rows)


# @sec: survey
def _load(a):
    from fetch import get
    from pyproj import Transformer
    import laspy

    key, f, line = a
    for wait in range(6):
        try:
            raw = get(f"ept-data/{key}.laz")
            break
        except Exception:  # noqa: BLE001  a broken download: once more
            time.sleep(1 + wait)
    p = laspy.read(io.BytesIO(raw))
    m = np.asarray(p.classification) == 2
    x, y = Transformer.from_crs(3857, 32610, always_xy=True).transform(np.asarray(p.x)[m], np.asarray(p.y)[m])
    q = np.column_stack([x - X0, Y0 - y, np.asarray(p.z)[m], np.asarray(p.intensity)[m]]).astype("f4")
    near = np.isfinite(line.query(q[:, :2], distance_upper_bound=NEAR)[0]) if len(q) else []
    np.save(f.with_suffix(".tmp.npy"), q[near])
    f.with_suffix(".tmp.npy").rename(f)


def survey(R, cache):
    """Ground points of the survey near the lines: x, z, height, brightness."""
    done = cache / "points.npy"
    if done.exists():
        return np.load(done)
    from fetch import get, node_box
    from pyproj import Transformer

    line = np.vstack([even(p, 3)[:, :2] for p in R.values()])
    sq = np.unique((line // 25).astype(int), axis=0) * 25.0 + 12.5
    want = cKDTree(np.column_stack(Transformer.from_crs(32610, 3857, always_xy=True).transform(X0 + sq[:, 0], Y0 - sq[:, 1])))
    root, nodes, pages = json.loads(get("ept.json"))["bounds"], [], ["0-0-0-0"]
    with cf.ThreadPoolExecutor(24) as pool:
        while pages:
            more = []
            for h in pool.map(lambda p: json.loads(get(f"ept-hierarchy/{p}.json")), pages):
                for k, n in h.items():
                    b = node_box(root, tuple(map(int, k.split("-"))))
                    if want.query(((b[0] + b[2]) / 2, (b[1] + b[3]) / 2))[0] <= (b[2] - b[0]) * 0.71 + 36:
                        (more if n == -1 else nodes).append(k) if n else None
            pages = more
    parts = cache / "points"
    parts.mkdir(exist_ok=True)
    files, tree = [parts / f"{k}.npy" for k in nodes], cKDTree(line)
    print(len(nodes), "pieces of the survey", flush=True)
    with Pool(16) as pool:
        for _ in pool.imap_unordered(_load, [(k, f, tree) for k, f in zip(nodes, files) if not f.exists()], chunksize=4):
            pass
    np.save(done, np.vstack([np.load(f) for f in files]))
    return np.load(done)


# @sec: measure
def profile(q, x, z, tx, tz):
    """Brightness across the line, for some small turns of it: how far each 5 cm differs from its surroundings, in standard errors. None: too few points."""
    u, v = (q[:, 0] - x) * tx + (q[:, 1] - z) * tz, -(q[:, 0] - x) * tz + (q[:, 1] - z) * tx
    m, n = abs(u) < STEP, round(2 * HALF / BIN)
    if m.sum() < 4000:
        return None
    u, v, b = u[m], v[m], np.clip(q[m, 3], *np.percentile(q[m, 3], [1, 99]))
    out = []
    for turn in np.linspace(-0.03, 0.03, 13):
        k = ((v - turn * u + HALF) / BIN).astype(int)
        ok = (k >= 0) & (k < n)
        c = np.bincount(k[ok], minlength=n)
        few = c < 8
        p = np.bincount(k[ok], b[ok], n) / np.maximum(c, 1)
        p[few] = np.median(p[~few]) if (~few).any() else 0
        out.append(np.where(few, 0, (p - nd.median_filter(p, 15, mode="nearest")) * np.sqrt(np.maximum(c, 1)) / b.std()))
    return nd.uniform_filter1d(np.array(out), 2, axis=1)


def fit(pr, places):
    """How well rails at these places across fit, for every offset: the weakest of them count most, so that a painted line is no track."""
    v = np.stack([pr[:, ((OFF + k + HALF) / BIN).astype(int)] for k in places])
    best = np.full(v.shape[1:], -9.0)
    for sign in (1, -1):
        s = np.sort(np.clip(sign * v, -6, 6), axis=0)
        best = np.maximum(best, s[0] + s[1] + (0.5 * s[2] if len(places) > 2 else 0))
    return best.max(0)


def follow(m):
    """The offsets that fit best while they change by at most 0.15 m every 8 m."""
    cost, back = m[0], np.zeros(m.shape, int)
    k = np.arange(m.shape[1])
    for i in range(1, len(m)):
        c = np.stack([np.where((k - d >= 0) & (k - d < len(k)), np.roll(cost, d) - 0.15 * abs(d), -1e9) for d in range(-3, 4)])
        a = c.argmax(0)
        back[i], cost = k - (a - 3), c.max(0) + m[i]
    p = [int(cost.argmax())]
    for i in range(len(m) - 1, 0, -1):
        p.append(int(back[i, p[-1]]))
    return np.array(p[::-1])


def measure(key):
    """One line -> stations every 8 m, offset, distance between the tracks, one track only, how deep the line lies under its surroundings (m)."""
    kind = LINES[key[0]][0]
    g, r = GAUGE[kind], even(R[key], STEP)
    back = R.get((key[0], "O" if key[1] == "I" else "I"))
    alone = cKDTree(even(back, 1)[:, :2]).query(r[:, :2])[0] > 3 if back is not None else np.ones(len(r), bool)
    pairs = lambda d, w: [-d / 2 - w / 2, -d / 2 + w / 2, d / 2 - w / 2, d / 2 + w / 2]  # noqa: E731
    E, N, dip = np.zeros((len(r), len(APART[kind]), len(OFF))), np.zeros(len(r)), np.full(len(r), np.nan)
    for i, (x, z, tx, tz) in enumerate(r):
        q = P[T.query_ball_point((x, z), np.hypot(STEP, NEAR))]
        u, v = (q[:, 0] - x) * tx + (q[:, 1] - z) * tz, -(q[:, 0] - x) * tz + (q[:, 1] - z) * tx
        mid, rim = (q[(abs(u) < 4) & m, 2] for m in (abs(v) < 2.6, abs(v) > 5.5))
        if len(mid) > 60 and len(rim) > 60:
            dip[i] = np.median(mid) - np.median(rim)
        pr = profile(q, x, z, tx, tz)
        if pr is None:
            continue
        N[i] = np.mean([fit(pr, [-w / 2, w / 2] if alone[i] else pairs(USUAL[kind], w)).max() for w in (g - 0.3, g + 0.3)])  # what chance gives: a gauge that no track has
        for k, d in enumerate(APART[kind]):
            E[i, k] = fit(pr, [-g / 2, g / 2] if alone[i] else pairs(d, g))
    d = nd.uniform_filter1d(E.max(2), 9, axis=0).argmax(1)
    M = E[np.arange(len(r)), d]
    o = follow(M)
    sure = np.clip((M[np.arange(len(r)), o] - N) / 3, 0, 1)
    ease = lambda v, usual: (nd.gaussian_filter1d(sure * v, 5) + 0.15 * usual) / (nd.gaussian_filter1d(sure, 5) + 0.15)  # noqa: E731
    return key, r, ease(OFF[o], 0), ease(np.array(APART[kind])[d], USUAL[kind]), alone, dip, sure


# @sec: rules
def runs(m):
    """[from, to) of every stretch where m holds."""
    e = np.flatnonzero(np.diff(np.r_[0, m.astype(int), 0]))
    return e.reshape(-1, 2)


def shown(r, dip, street, dives):
    """Which stations of a line lie in a street and not under it."""
    d, k = street.query(r[:, :2], k=12, distance_upper_bound=26)
    ok = np.isfinite(d)
    along = (ok & (abs((STREET[np.where(ok, k, 0), 2:] * r[:, None, 2:]).sum(2)) > 0.94)).any(1)
    for a, b in runs(~along):
        if (b - a) * STEP <= 60 and a and b < len(r):
            along[a:b] = True  # a turn at a junction
    keep = along.copy()
    deep = np.flatnonzero(dip < -2.5)
    for a, b in zip(deep[:-1], deep[1:]):
        if (b - a) * STEP < 900:
            keep[a : b + 1] = False
    cut = np.nan_to_num(dip, nan=0) < -0.7
    if dives:
        line = cKDTree(r[:, :2])
        at = {k: np.array([i for d, i in zip(*line.query(q)) if d < (18 if k == "platform" else 40)], int) for k, q in STATIONS.items()}
        deck = at["platform"]
        if len(deck):
            lo, hi = deck.min(), deck.max()
            mark = cut.copy()
            for a, b in runs(np.isnan(dip)):
                mark[a:b] |= b - a > 1  # no pavement for 16 m: the ramp's walls
            for end, way in ((lo, -1), (hi, 1)):
                door = [i for i in at["door"] if 0 < (i - end) * way * STEP < 1200]
                if door:  # the tunnel's mouth is at a station's door
                    i = max(door, key=lambda i: (i - end) * way)
                else:
                    turned = [i for i in at["street"] if (i - end) * way > 0 and abs((r[i, 2:] * r[end, 2:]).sum()) < 0.87]
                    last, i = min(turned, key=lambda i: (i - end) * way, default=len(r) - 1 if way > 0 else 0), end
                    while i != last and not mark[i]:
                        i += way
                    while i != last and mark[i]:
                        i += way
                lo, hi = min(lo, i), max(hi, i)
            keep[lo : hi + 1] = False
    keep &= ~cut
    for a, b in runs(~keep):
        if (b - a) <= 2 and a and b < len(r):
            keep[a:b] = True
    for a, b in runs(keep):
        if (b - a) * STEP < 60:
            keep[a:b] = False
    return keep


def beside(p, o):
    t = np.gradient(p, axis=0)
    t /= np.maximum(np.hypot(*t.T), 1e-9)[:, None]
    return np.column_stack([p[:, 0] - t[:, 1] * o, p[:, 1] + t[:, 0] * o])


def fewer(p, e=0.03):
    """Only the points a line needs to stay within e metres."""
    if len(p) < 3:
        return p
    a, d = p[0], p[-1] - p[0]
    n = abs((p[:, 0] - a[0]) * d[1] - (p[:, 1] - a[1]) * d[0]) / max(np.hypot(*d), 1e-9)
    i = int(n.argmax())
    return p[[0, -1]] if n[i] < e else np.vstack([fewer(p[: i + 1], e)[:-1], fewer(p[i:], e)])


def pack(tracks):
    out = []
    for kind, p in tracks:
        q = np.round(p * 100).astype(int)
        out += [len(q), kind, *np.vstack([q[:1], np.diff(q, axis=0)]).ravel().tolist()]
    return struct.pack(f"<4si{len(out)}i", b"SFRL", len(tracks), *out)


def tracks(M):
    """Measured lines -> [(kind, points)], each piece of track once."""
    out, laid = [], [[], []]
    for line in LINES:
        kind = LINES[line][0]
        for key in ((line, "I"), (line, "O")):
            if key not in M:
                continue
            _, r, o, apart, alone, dip, _ = M[key]
            keep, fine = shown(r, dip, TREE, LINES[line][1]), even(R[key], 1)
            k = np.linspace(0, len(r) - 1, len(fine))
            at = lambda v: np.interp(k, np.arange(len(r)), v)  # noqa: B023, E731
            p = nd.gaussian_filter1d(fine[:, :2], 3, axis=0, mode="nearest")
            here, one = keep[k.round().astype(int)], alone[k.round().astype(int)]
            for side in (0, -1, 1):
                if side and key[1] == "O":
                    continue  # both tracks came with the way in
                t = nd.gaussian_filter1d(beside(p, at(o) + side * at(apart) / 2), 2.5, axis=0, mode="nearest")  # the inner track of a tight bend is round too
                m = here & (one if side == 0 else ~one)
                if laid[kind]:
                    near = cKDTree(np.vstack(laid[kind])).query(t)[0] < 2
                    m &= ~nd.binary_opening(near, iterations=12)  # a track that is there already; a crossing is not one
                new = [t[max(0, a - 1) : b + 1] for a, b in runs(m) if b - a > 30]
                out += [(kind, fewer(q)) for q in new]
                laid[kind] += new
    return out


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("src")
    ap.add_argument("--cache", type=Path, required=True)
    ap.add_argument("--out", type=Path, default=ROOT / "site/v3/lasercity")
    a = ap.parse_args()
    a.cache.mkdir(parents=True, exist_ok=True)
    R, STATIONS = routes(a.cache)
    STREET = streets(a.src)
    TREE = cKDTree(STREET[:, :2])
    kept = a.cache / "measured.pkl"  # delete it after a change to the measuring
    if not kept.exists():
        P = survey(R, a.cache)
        T = cKDTree(P[:, :2])
        with Pool(4) as pool:
            kept.write_bytes(pickle.dumps({m[0]: m for m in pool.imap_unordered(measure, sorted(R))}))
    M = pickle.loads(kept.read_bytes())
    L = tracks(M)
    raw = pack(L)
    z = gzip.compress(raw, 9, mtime=0)
    f = a.out / f"rails.{hashlib.sha1(raw).hexdigest()[:10]}.bin"
    f.write_bytes(z)
    km = [sum(np.hypot(*np.diff(p, axis=0).T).sum() for k, p in L if k == kind) / 1000 for kind in (0, 1)]
    clear = np.concatenate([m[6][shown(m[1], m[5], TREE, LINES[k[0]][1])] for k, m in M.items() if k[1] == "I"])
    print(f"{f.name}: {len(L)} tracks, {sum(len(p) for _, p in L)} points, {km[0]:.1f} km for streetcars, {km[1]:.1f} km for cable cars, {len(z) / 1e3:.0f} kB ({len(raw)} unpacked)")
    print(f"rails seen clearly on {np.mean(clear > 0.5):.0%} of the way")
