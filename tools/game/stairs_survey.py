"""How the public stairways really lie: their place, width and landings, measured in the city's laser survey (USGS CA_SanFrancisco_1_B23, public domain, about 40 ground points on a square metre).

    python tools/game/stairs_survey.py <osm_city.json.gz> <out.json> [--cache <folder>]      (the city: about 5 minutes, 4 GB read)

The map draws a stairway as one line, often a metre or two beside it, and seldom says how wide it is. One rule for all of them:
1. A line is cut into parts at its corners (TURN), and every part is looked at in strips along it.
2. The steps of one stairway lie level from side to side. So the strips that rise and rest together with the middle one, within SAME, are the stairway; the ground beside it does not follow. That gives the width and how far the map's line is off.
3. The height along it is the middle of those strips; straight slopes and level landings are what is left when it is simplified to within KNOT.
What cannot be told (under a house or a tree, too few points, wider than WIDEST) stays as the map has it and lies on the game's hill, as before.
stairs.py puts the result into the game's file.
"""
import argparse
import concurrent.futures as cf
import gzip
import io
import json
import multiprocessing as mp
import sys
import time
import urllib.request
import warnings
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
sys.path[:0] = [str(ROOT), str(ROOT / "tools/game")]
import stairs  # noqa: E402

SURVEY = "https://s3-us-west-2.amazonaws.com/usgs-lidar-public/CA_SanFrancisco_1_B23"
BESIDE, DS, DL = 6.0, 0.25, 0.2      # m looked at on each side of the line, along and across
TURN = 40                            # degrees: a corner, not a bend
SAME, OFF = 0.03, 2.5                # m: strips of one stairway differ by less; the line may be this far off
LEVEL, EVEN, BROAD = 0.4, 0.08, 5.0  # m: a part that rises less is a landing; its strips may differ by EVEN, and it is at most this wide
NARROW, WIDEST = 1.0, 9.0            # m
WALL = 0.9                           # m: a height that jumps by more from one strip to the next is a wall, not steps
KNOT = 0.08                          # m
WOBBLE = 0.25                        # a height that goes back and forth by more than this share is no stairway but bushes and walls
PLAIN = 1.2                          # m, half the width where nothing says it (HALF in world/stairs.js)


def get(url):
    for k in range(6):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "stairs-survey"}), timeout=120) as r:
                return r.read()
        except Exception:
            if k == 5:
                raise
            time.sleep(1 + k)


# --- points ---------------------------------------------------------------------------------------------------------
def mask(lines, reach=7):
    """Square metres near a stairway. -> corner, [x, z]"""
    s = []
    for p in lines:
        for a, b in zip(p, p[1:]):
            s.append(a + (b - a) * np.linspace(0, 1, int(np.hypot(*(b - a)) / 0.7) + 2)[:, None])
    s = np.concatenate(s)
    lo = np.floor(s.min(0)) - 10
    m = np.zeros((np.ceil(s.max(0)) - lo + 10).astype(int), bool)
    q = (s - lo).astype(int)
    for dx in range(-reach, reach + 1):
        for dz in range(-reach, reach + 1):
            if dx * dx + dz * dz <= reach * reach + 1:
                m[q[:, 0] + dx, q[:, 1] + dz] = True
    return lo, m


def nodes(lines):
    """The survey's files that touch a stairway."""
    from pyproj import Transformer

    f = Transformer.from_crs(32610, 3857, always_xy=True)
    box = []
    for p in lines:
        lo, hi = p.min(0) - BESIDE, p.max(0) + BESIDE
        c = np.array([f.transform(stairs.X0 + x, stairs.Y0 - z) for x in (lo[0], hi[0]) for z in (lo[1], hi[1])])
        box.append([*c.min(0), *c.max(0)])
    box = np.array(box)
    root = json.loads(get(f"{SURVEY}/ept.json"))["bounds"]
    out, pages, seen = [], ["0-0-0-0"], set()
    with cf.ThreadPoolExecutor(32) as pool:
        while pages:
            more = []
            for h in pool.map(lambda p: json.loads(get(f"{SURVEY}/ept-hierarchy/{p}.json")), pages):
                for k, n in h.items():
                    d, a, b, _ = map(int, k.split("-"))
                    s = (root[3] - root[0]) / 2**d
                    x, y = root[0] + a * s, root[1] + b * s
                    if not ((box[:, 2] >= x) & (box[:, 0] <= x + s) & (box[:, 3] >= y) & (box[:, 1] <= y + s)).any():
                        continue
                    if n == -1 and k not in seen:
                        seen.add(k)
                        more.append(k)
                    elif n > 0:
                        out.append(k)
            pages = more
    return sorted(out)


def read(job):
    keys, lo, m = job
    import laspy
    from pyproj import Transformer

    back = Transformer.from_crs(3857, 32610, always_xy=True)

    def one(k):
        las = laspy.read(io.BytesIO(get(f"{SURVEY}/ept-data/{k}.laz")))
        ok = np.isin(np.asarray(las.classification), (2, 17))
        x, y = back.transform(np.asarray(las.x)[ok], np.asarray(las.y)[ok])
        x, z = x - stairs.X0, stairs.Y0 - y
        a, b = (x - lo[0]).astype(int), (z - lo[1]).astype(int)
        g = (x > lo[0]) & (z > lo[1]) & (a < m.shape[0]) & (b < m.shape[1])
        g[g] = m[a[g], b[g]]
        return np.column_stack([x[g], z[g], np.asarray(las.z)[ok][g]]).astype("f4")

    with cf.ThreadPoolExecutor(12) as t:
        return np.concatenate(list(t.map(one, keys)))


def survey(lines, cache):
    kept = cache / "stairs_points.npy"
    if not kept.exists():
        lo, m = mask(lines)
        keys = nodes(lines)
        with mp.Pool(4) as pool:
            np.save(kept, np.concatenate(pool.map(read, [(keys[i::120], lo, m) for i in range(120)], 1)))
    return np.load(kept)


class Near:
    """Points by squares of 4 m."""

    def __init__(self, p, cell=4.0):
        self.cell, self.lo = cell, p[:, :2].min(0)
        c = ((p[:, :2] - self.lo) / cell).astype(int)
        self.w = c[:, 1].max() + 1
        k = c[:, 0] * self.w + c[:, 1]
        o = np.argsort(k, kind="stable")
        self.p, self.k = p[o].astype(float), k[o]

    def box(self, lo, hi):
        a, b = (np.floor((np.array(v) - self.lo) / self.cell).astype(int) for v in (lo, hi))
        out = [self.p[slice(*np.searchsorted(self.k, [i * self.w + max(0, a[1]), i * self.w + min(self.w - 1, b[1]) + 1]))] for i in range(max(0, a[0]), b[0] + 1)]
        return np.concatenate(out) if out else self.p[:0]


# --- shape ----------------------------------------------------------------------------------------------------------
def simple(p, tol, up=False):
    """Douglas-Peucker: which of the points to keep. up: only heights count, p is [along, height]."""
    keep, todo = {0, len(p) - 1}, [(0, len(p) - 1)]
    while todo:
        a, b = todo.pop()
        if b - a < 2:
            continue
        d, q = p[b] - p[a], p[a + 1 : b] - p[a]
        l2 = d @ d
        t = np.clip(q @ d / l2, 0, 1)[:, None] if l2 else 0
        e = abs(q[:, 1] - q[:, 0] * d[1] / d[0]) if up else np.hypot(*(q - t * d).T)
        i = int(e.argmax())
        if e[i] > tol:
            i += a + 1
            keep.add(i)
            todo += [(a, i), (i, b)]
    return sorted(keep)


def parts(p):
    """The line cut at its corners: [points]. Points closer than 1 m are drawing noise."""
    p = p[simple(p, 0.4)]
    out, a = [], 0
    for i in range(1, len(p) - 1):
        u, v = p[i] - p[i - 1], p[i + 1] - p[i]
        if abs(np.degrees(np.arctan2(u[0] * v[1] - u[1] * v[0], u @ v))) > TURN:
            out.append(p[a : i + 1])
            a = i
    return out + [p[a:]]


def along(p, q):
    """Points q beside the line p: metres along it and to its right (the way the game counts), and distance."""
    best = np.full(len(q), 1e9)
    s, lat, at = np.zeros(len(q)), np.zeros(len(q)), 0.0
    last = len(p) - 2
    for i in range(last + 1):
        d = p[i + 1] - p[i]
        ln = np.hypot(*d)
        d = d / ln
        r = q - p[i]
        t = r @ d
        side = r @ np.array([-d[1], d[0]])
        c = np.clip(t, None if i == 0 else 0, None if i == last else ln)
        e = np.hypot(t - c, side)
        k = e < best
        best[k], s[k], lat[k] = e[k], at + c[k], np.where(e[k] > abs(side[k]) + 1e-9, np.copysign(e[k], side[k]), side[k])
        at += ln
    return s, lat, at


def strips(p, q, length=None, ends=0.0):
    """Middle heights in cells along and across. -> [along][across]"""
    s, lat, total = along(p, q[:, :2])
    n, m = max(2, int(round((total + 2 * ends) / DS))), int(2 * BESIDE / DL)
    k = (s >= -ends) & (s < total + ends) & (abs(lat) < BESIDE)
    i = np.minimum(n - 1, ((s[k] + ends) / (total + 2 * ends) * n).astype(int)) * m + ((lat[k] + BESIDE) / DL).astype(int)
    c = np.bincount(i, minlength=n * m)
    with np.errstate(invalid="ignore", divide="ignore"):
        return (np.bincount(i, q[k, 2], n * m) / c).reshape(n, m), total


def nanmed(a, axis):
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        return np.nanmedian(a, axis=axis)


def band(z, want=0.0):
    """The strips of one stairway: (left, right) in metres beside the line, or None."""
    n, m = z.shape
    best = None
    some = np.isfinite(z).mean(0)
    k = max(1, int(1 / DS))
    for c in range(int((BESIDE - OFF) / DL), int((BESIDE + OFF) / DL)):
        mid = nanmed(z[:, c - 1 : c + 2], 1)
        if np.isfinite(mid).mean() < 0.4:
            continue
        ends = nanmed(mid[:k], 0), nanmed(mid[-k:], 0)
        level = abs(ends[1] - ends[0]) < LEVEL and nanmed(abs(mid - np.nanmean(mid)), 0) < LEVEL / 2
        rise = np.abs(np.convolve(np.nan_to_num(np.diff(mid)), np.ones(k), "same")) > 0.15 * k * DS
        rise = np.r_[rise, rise[-1:]]                       # on level ground at its foot everything is even: only the climbs tell
        r = nanmed(abs(z - mid[:, None])[slice(None) if level or rise.sum() < 2 * k else rise], 0)
        ok = (r < (EVEN if level else SAME)) & (some > 0.3)
        if level:
            ok[: max(0, c - int(BROAD / 2 / DL))] = ok[c + int(BROAD / 2 / DL) :] = False
        if not ok[c]:
            continue
        a = b = c
        while a > 0 and ok[a - 1]:
            a -= 1
        while b < m - 1 and ok[b + 1]:
            b += 1
        lo, hi = a * DL - BESIDE, (b + 1) * DL - BESIDE
        w = hi - lo
        if w < NARROW - 0.01:
            continue
        off = max(0, lo - want, want - hi)       # how far the line lies outside of it
        score = min(w, 4) - 2 * off - 0.2 * abs((lo + hi) / 2 - want)
        if best is None or score > best[0]:
            best = (score, lo, hi)
    return best and best[1:]


def shift(p, by):
    """The line moved to its right, by[i] m at point i."""
    d = np.diff(p, axis=0)
    n = np.column_stack([-d[:, 1], d[:, 0]]) / np.hypot(*d.T)[:, None]
    v = np.vstack([n[:1], n[:-1] + n[1:], n[-1:]])
    v[1:-1] /= (v[1:-1] ** 2).sum(1)[:, None] / 2
    return p + v * np.broadcast_to(by, len(p))[:, None]


def askew(p, q, ln):
    """How far each point of a long line lies beside the stairway: looked at in pieces of 6 m, a few wrong ones don't matter."""
    z, _ = strips(p, q)
    n = int(ln // 6)
    at = np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))] / ln
    got = [((i + 0.5) / n, band(z[int(i / n * len(z)) : int((i + 1) / n * len(z))])) for i in range(n)]
    got = [(t, (b[0] + b[1]) / 2) for t, b in got if b and b[1] - b[0] < WIDEST]
    if len(got) < 3:
        return None
    t, v = np.array(got).T
    a = np.stack([np.interp(t, at, row) for row in np.eye(len(at))], 1)
    even = np.diff(np.eye(len(at)), axis=0) * 0.15       # where nothing is seen the line keeps its shape
    w, by = np.ones(len(t)), None
    for _ in range(30):
        by = np.linalg.lstsq(np.vstack([a * w[:, None], even]), np.r_[v * w, np.zeros(len(even))], rcond=None)[0]
        w = 1 / np.sqrt(np.maximum(abs(a @ by - v), 0.05))
    return np.clip(by, -OFF, OFF) if np.median(abs(a @ by - v)) < 0.3 else None


def steady(h):
    """The nearest heights that never go down (pool adjacent violators)."""
    out = []
    for v in h:
        out.append([v, 1])
        while len(out) > 1 and out[-2][0] > out[-1][0]:
            (a, m), (b, n) = out[-2:]
            out[-2:] = [[(a * m + b * n) / (m + n), m + n]]
    return np.concatenate([np.full(n, v) for v, n in out])


def move(m, end, to):
    """The end of a part goes to a place on its own line."""
    p = np.array(m["p"])
    i, j = (0, 1) if end == 0 else (-1, -2)
    d = (p[i] - p[j]) / np.hypot(*(p[i] - p[j]))
    by = (to - p[i]) @ d
    if by < 0.8 - np.hypot(*(p[i] - p[j])) or by > 6:
        return
    p[i] += by * d
    m["p"] = p.round(2).tolist()
    if "h" in m:
        h = np.array(m["h"])
        if end == 0:
            h[:, 0] += by
        total = np.hypot(*np.diff(p, axis=0).T).sum()
        y = np.interp([0, total], h[:, 0], h[:, 1])
        h = h[(h[:, 0] > 0.05) & (h[:, 0] < total - 0.05)]
        m["h"] = np.vstack([[0, y[0]], h, [total, y[1]]]).round(2).tolist()


def joints(out):
    """A stairway that ends on another one stops at its edge. -> the ways in the order in which the game lays them: what others end on comes first, and they take its height."""
    ids, own = list(out), []
    for k in ids:
        own += [(k, np.array(m["p"]), m.get("half", PLAIN)) for m in out[k]]
    lo, hi = (np.array([f(p, 0) - 3 for _, p, _ in own]) if f is np.min else np.array([f(p, 0) + 3 for _, p, _ in own]) for f in (np.min, np.max))
    on = {k: [] for k in ids}
    for k in ids:
        for m, end in ((out[k][0], 0), (out[k][-1], 1)):
            p = np.array(m["p"])
            e, u = (p[0], p[0] - p[1]) if end == 0 else (p[-1], p[-1] - p[-2])
            for i in np.flatnonzero(((lo <= e) & (hi >= e)).all(1)):
                j, q, half = own[i]
                if j == k:
                    continue
                s, lat, total = along(q, e[None])
                if abs(lat[0]) > half + 0.3 or not 0.8 < s[0] < total - 0.8:
                    continue
                on[k].append(j)
                g = int(np.searchsorted(np.cumsum(np.hypot(*np.diff(q, axis=0).T)), s[0]).clip(0, len(q) - 2))
                v = (q[g + 1] - q[g]) / np.hypot(*(q[g + 1] - q[g]))
                u = u / np.hypot(*u)
                sine = u[0] * -v[1] + u[1] * v[0]             # how fast it goes to the right of the other one
                if abs(sine) > 0.5:
                    move(m, end, e - u * (lat[0] + np.sign(sine) * half) / sine)
                break
    order, seen = [], set()

    def visit(k):
        if k not in seen:
            seen.add(k)
            for j in on[k]:
                visit(j)
            order.append(k)

    for k in ids:
        visit(k)
    return {k: out[k] for k in order}


def corners(made):
    """Two parts that meet at a corner: the flatter one covers the corner, the other ends at its edge, so that nothing is missing and nothing lies double."""
    half = [m.get("half", PLAIN) for m in made]

    def steep(m, end):
        h = m.get("h")
        if not h:
            return 0.2
        s = [q[0] for q in h]
        at = [0, 1.5] if end == 0 else [s[-1] - 1.5, s[-1]]
        return abs(np.subtract(*np.interp(at, s, [q[1] for q in h])))

    for i in range(len(made) - 1):
        a, b = made[i], made[i + 1]
        p, q = np.array(a["p"][-2:]), np.array(b["p"][:2])
        u, v = p[1] - p[0], q[1] - q[0]
        cross = u[0] * v[1] - u[1] * v[0]
        u, v, sine = u / np.hypot(*u), v / np.hypot(*v), abs(cross) / np.hypot(*u) / np.hypot(*v)
        if sine < 0.5:                                      # it turns back on itself: no common corner
            continue
        x = p[0] + (p[1] - p[0]) * ((q[0][0] - p[0][0]) * (q[1] - q[0])[1] - (q[0][1] - p[0][1]) * (q[1] - q[0])[0]) / cross
        first = steep(a, 1) <= steep(b, 0)
        move(a, 1, x + u * (half[i + 1] if first else -half[i + 1]))
        move(b, 0, x + v * (half[i] if first else -half[i]))
    return made


def measure(p, near):
    """One part: { p: its true middle line, half, h: [[s, height]] } or None."""
    ln = np.hypot(*np.diff(p, axis=0).T).sum()
    if ln < 1:
        return None
    q = near.box(p.min(0) - BESIDE - 2, p.max(0) + BESIDE + 2)
    if len(q) < 50:
        return None
    if ln > 18 and (by := askew(p, q, ln)) is not None:
        p = shift(p, by)
    z, _ = strips(p, q)
    b = band(z)
    if not b or b[1] - b[0] > WIDEST:
        return None
    p = shift(p, (b[0] + b[1]) / 2)
    half = (b[1] - b[0]) / 2
    z, ln = strips(p, q)
    m = z.shape[1] // 2
    r = max(1, int((half - 0.1) / DL))
    h = nanmed(z[:, m - r : m + r], 1)
    ok = np.isfinite(h)
    if ok.mean() < 0.5:
        return None
    s = (np.arange(len(h)) + 0.5) / len(h) * ln
    h = np.interp(s, s[ok], h[ok])
    s[0], s[-1] = 0, ln
    way = np.sign(h[-1] - h[0]) or 1.0
    back = np.maximum(0, -way * np.diff(h)).sum() / max(0.5, abs(np.diff(h)).sum())
    if (abs(h[-1] - h[0]) > 1 and back > WOBBLE) or abs(np.diff(h)).max() > WALL:
        return None
    if abs(h[-1] - h[0]) > 1 and back < 0.15:
        h = way * steady(way * h)                          # single wrong points, mostly under trees
    k = simple(np.column_stack([s, h]), KNOT, True)
    return {"p": p.round(2).tolist(), "half": round(max(half, NARROW / 2 + DL / 2), 2), "h": [[round(float(s[i]), 2), round(float(h[i]), 2)] for i in k], "seen": round(float(ok.mean()), 2), "back": round(float(back), 2)}


def lines(src):
    elements = json.loads(gzip.decompress(Path(src).read_bytes()))["elements"]
    return stairs.ways(elements)


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("src")
    ap.add_argument("out", type=Path)
    ap.add_argument("--cache", type=Path, default=Path("."))
    a = ap.parse_args()
    ways = lines(a.src)
    near = Near(survey([w["p"] for w in ways], a.cache))
    out = {}
    for w in ways:
        out[w["id"]] = corners([{**(measure(p, near) or {"p": p.round(2).tolist()}), "map": p.round(2).tolist()} for p in parts(w["p"])])
    out = joints(out)
    a.out.write_text(json.dumps(out, separators=(",", ":")))
    n = [m for v in out.values() for m in v]
    k = [m for m in n if "half" in m]
    print(f"{len(ways)} stairways, {len(n)} parts, {len(k)} measured; middle width {2 * np.median([m['half'] for m in k]):.1f} m")
