"""Speed humps, cushions and tables of San Francisco, for site/v3/game/world/humps.js.

    python3 tools/game/humps.py --cache <folder> [--out site/v3/lasercity] [--report <file.json>]

Two sources, no hand edits:
  1. SFMTA "Mid-Block Traffic Calming Areas", data.sf.gov/d/abhw-ffzx (public domain): on which block, of which kind, how many, when they were built. Not where on the block.
  2. The USGS laser survey of spring 2023 (public domain): about 40 points per square meter of street show every hump that stood then.
A block from before the survey gets the humps the survey shows; where it shows none, there is none. A block built after it gets the listed number, spread evenly.
They are kept by place, so a new build of the streets needs no new file. The first run downloads about 1,100 blocks (20 minutes); --cache keeps what it needed of them.
Also writes humps.json beside the cache: [x, z, direction, half length, half width], for street heights that must leave the humps out.
"""

import argparse
import concurrent.futures as cf
import functools
import gzip
import hashlib
import io
import json
import struct
import sys
import urllib.request
from collections import Counter, OrderedDict
from multiprocessing import Pool
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
X0, Y0 = 540100, 4171500
LIST = "https://data.sf.gov/resource/abhw-ffzx.json?$limit=50000"
SURVEY = "https://s3-us-west-2.amazonaws.com/usgs-lidar-public/CA_SanFrancisco_1_B23"
SEEN = 2023 * 12 + 3  # month of the survey: 9 in 10 humps built until March 2023 are in it, hardly any built from May on
CELL, HALF = 0.25, 11  # m: grid along and across a block, and how far to each side
HUMP, CUSHION, TABLE = 0, 1, 2
LONG = 4.3  # m, with its soft ends; the survey's middle one is half as high 1.3 m from its top
ENDS = 10  # m at both ends of a block, where the crossing's own shape would be taken for a hump


# @sec: sources
def kind_of(name):
    """-> (kind, pieces) of a name in the city's list, or None for signs, islands and lines."""
    n = str(name)
    if "Cushion" in n:
        return CUSHION, int(n[0]) if n[0].isdigit() else 3
    if "Table" in n or "Raised Crosswalk" in n:
        return TABLE, 1
    return (HUMP, 1) if "Hump" in n or "Bump" in n else None


def blocks(cache):
    """The city's list by block: number -> (line in the game's metres, its entries)."""
    from pyproj import Transformer

    kept = cache / "list.json"
    if not kept.exists():
        kept.write_bytes(urllib.request.urlopen(LIST, timeout=120).read())
    tf, out = Transformer.from_crs(4326, 32610, always_xy=True), OrderedDict()
    for r in json.loads(kept.read_text()):
        if r.get("current_status") != "Complete" or "shape" not in r or not kind_of(r.get("tc_measure")):
            continue
        p = np.array(r["shape"]["coordinates"])[:, :2]
        x, y = tf.transform(p[:, 0], p[:, 1])
        out.setdefault(r["cnn"], (np.column_stack([x - X0, Y0 - y]), []))[1].append(r)
    return out


def survey(job):
    """Mean ground height of the survey on a grid along a block, kept as <cache>/<block>.npz."""
    import laspy
    from pyproj import Transformer

    from tools.tracks import lidar
    from tools.tracks.pavement import _get, depth_for

    if not hasattr(lidar._http_get, "cache_info"):
        lidar._http_get = functools.lru_cache(4000)(lidar._http_get)  # neighbours share the pages of the index
    number, line, out = job
    if out.exists():
        return
    fwd, back = (Transformer.from_crs(a, b, always_xy=True) for a, b in ((32610, 3857), (3857, 32610)))
    ept = json.loads(lidar._http_get(f"{SURVEY}/ept.json"))
    root, deep, squares = ept["bounds"], depth_for(ept["bounds"][3] - ept["bounds"][0], ept["span"], 0.35), []
    for a, b in zip(line[:-1], line[1:]):
        n = max(1, int(np.hypot(*(b - a)) // 25))
        for t in range(n):
            q = np.array([a + (b - a) * t / n, a + (b - a) * (t + 1) / n])
            x, y = fwd.transform(X0 + q[:, 0], Y0 - q[:, 1])
            squares.append((min(x) - 15, min(y) - 15, max(x) + 15, max(y) + 15, deep))

    def grab(k):
        las = laspy.read(io.BytesIO(_get(f"{SURVEY}/ept-data/{k}.laz")))
        ok = np.asarray(las.classification) == 2
        x, y = back.transform(np.asarray(las.x)[ok], np.asarray(las.y)[ok])
        return np.column_stack([x - X0, Y0 - y, np.asarray(las.z)[ok]])

    with cf.ThreadPoolExecutor(8) as pool:
        pts = np.concatenate(list(pool.map(grab, lidar._walk_ept_squares(SURVEY, root, squares))))
    step = np.diff(line, axis=0)
    size = np.hypot(*step.T)
    at = np.r_[0, np.cumsum(size)]
    near, s, lat = np.full(len(pts), 1e9), np.zeros(len(pts)), np.zeros(len(pts))
    for k in np.flatnonzero(size > 1e-6):
        u, w = step[k] / size[k], pts[:, :2] - line[k]
        c = np.clip(w @ u, 0, size[k])
        d = np.hypot(*(w - c[:, None] * u).T)
        m = d < near
        near[m], s[m], lat[m] = d[m], at[k] + c[m], (w[:, 1] * u[0] - w[:, 0] * u[1])[m]
    ok = (near < HALF) & (s > 0) & (s < at[-1])
    nx, nl = int(at[-1] / CELL) + 1, int(2 * HALF / CELL)
    key = np.clip(((lat[ok] + HALF) / CELL).astype(int), 0, nl - 1) * nx + (s[ok] / CELL).astype(int)
    n, total = np.bincount(key, minlength=nx * nl), np.bincount(key, pts[ok, 2], nx * nl)
    np.savez_compressed(out, y=np.where(n, total / np.maximum(n, 1), np.nan).reshape(nl, nx).astype("f4"), S=at)


# @sec: find
def shape(a, kind, flat=0.0):
    """Height of a hump, 0 to 1, a metres from its middle: the same as along() in world/humps.js."""
    d = np.abs(a)
    if kind == TABLE:
        t = np.clip((flat / 2 + 1.8 - d) / 1.8, 0, 1)
        return t * t * (3 - 2 * t)
    top, half = LONG / 2 / 1.1765, LONG / 2
    return np.where(d < 0.85 * top, 1 - (d / top) ** 2, 0.2775 * (np.clip(half - d, 0, None) / (0.3265 * top)) ** 2)


def middle(y):
    """Where the street's even part lies across the grid (m beside the line): cars and kerbs make the rest rough."""
    from scipy import ndimage as nd

    lat = (np.arange(len(y)) + 0.5) * CELL - HALF
    seen = np.isfinite(y)
    bend = np.abs(y[:, 8:-8] - (y[:, :-16] + y[:, 16:]) / 2)
    rough = np.array([np.median(r[np.isfinite(r)]) if np.isfinite(r).sum() > 20 else 9 for r in bend])
    k = nd.uniform_filter1d(rough + 0.05 * (seen.mean(1) < 0.4), int(5 / CELL))
    return lat, lat[np.argmin(np.where(np.abs(lat) < 6, k, 9) + 0.0003 * np.abs(lat))]


def seen_across(band):
    """Which places along a block have enough points across them to give its height there."""
    return np.isfinite(band).sum(0) >= 7


def readable(seen):
    """Is enough of a block seen to look for humps? seen: as seen_across() says it."""
    return seen.sum() >= len(seen) * 0.6


def find(y, kinds):
    """Everything on a block that has the shape of a hump: [{ s, h, flat, fit, wide }]."""
    from scipy import ndimage as nd

    lat, mid = middle(y)
    band = y[np.abs(lat - mid) < 2.75]
    R, nx, out = 28, band.shape[1], []  # 7 m to each side
    a = np.arange(-R, R + 1) * CELL
    tries = [(HUMP, 0.0)] + ([(TABLE, f) for f in (1.5, 2.5, 3.5, 4.5)] if TABLE in kinds else [])
    solve = []
    for kind, flat in tries:
        M = np.column_stack([shape(a, kind, flat), np.ones_like(a), a, a * a])
        solve.append((kind, flat, M, np.linalg.pinv(M)))
    seen = np.isfinite(band)
    filled, prof, side = np.where(seen, band, 0.0), np.zeros(nx), np.zeros(band.shape)
    many, near = seen.sum(0), lambda v: nd.uniform_filter1d(v, 2 * R + 1, axis=1, mode="nearest")
    share = np.maximum(near(seen.astype(float)), 1e-6)
    for _ in range(12):  # the street's profile and, slowly changing, how much higher each row lies than it: so a gap behind a car is no step
        prof = np.sum(np.where(seen, filled - side, 0), 0) / np.maximum(many, 1)
        side = near(np.where(seen, filled - prof, 0)) / share
    level = np.where(seen, filled - side, np.nan)
    ok = seen_across(band)
    if not readable(ok):
        return [], mid
    prof = np.interp(np.arange(nx), np.flatnonzero(ok), prof[ok])
    for i in range(max(R, int(ENDS / CELL)), nx - max(R, int(ENDS / CELL))):
        w, best = prof[i - R : i + R + 1], None
        for kind, flat, M, inv in solve:
            c = inv @ w
            rest = np.sqrt(np.mean((w - M @ c) ** 2))
            if best is None or rest / max(c[0], 1e-3) < best["fit"]:
                best = dict(i=i, s=(i + 0.5) * CELL, h=float(c[0]), flat=flat, table=kind == TABLE, fit=float(rest / max(c[0], 1e-3)))
        if best["h"] > 0.03 and best["fit"] < 0.2:
            out.append(best)
    keep = []
    for o in sorted(out, key=lambda o: o["fit"]):
        if all(abs(o["s"] - k["s"]) > 7 for k in keep):
            here = level[:, o["i"] - 2 : o["i"] + 3]
            base = (level[:, o["i"] - 20 : o["i"] - 11], level[:, o["i"] + 12 : o["i"] + 21])
            rise = np.array([np.mean(h[np.isfinite(h)]) - np.mean([np.mean(q[np.isfinite(q)]) for q in b]) if np.isfinite(h).any() and all(np.isfinite(q).any() for q in b) else np.nan for h, *b in zip(here, *base)])
            rise = rise[np.isfinite(rise)]
            o["wide"] = float(np.mean(rise > 0.02)) if len(rise) else 0.0  # how much of the street's width is raised
            o["top"] = float(np.percentile(rise, 80)) if len(rise) else o["h"]
            if o["wide"] > 0.5:
                keep.append(o)
    return keep, mid


def month(r):
    """Month it was built, counted from year 0; None where the list has no year."""
    y, m = str(r.get("install_yr")), str(r.get("install_mo"))
    return int(y) * 12 + (int(m) if m.isdigit() and int(m) else 6) if y.isdigit() and int(y) > 1900 else None


def lay(line, rows, y):
    """The humps of one block, and in words where they come from."""
    many = lambda rs: sum(max(1, int(r["units"])) if str(r.get("units")).isdigit() else 1 for r in rs)
    kinds = {kind_of(r["tc_measure"])[0] for r in rows}
    found, mid = find(y, kinds) if y is not None else ([], 0.0)
    old, new = [r for r in rows if (month(r) or 0) <= SEEN], [r for r in rows if (month(r) or 0) > SEEN]
    sure = lambda o: o["fit"] < 0.09 and 0.045 < o["h"] < 0.12 and o["wide"] > 0.85
    found.sort(key=lambda o: o["fit"])
    seen = [o for k, o in enumerate(found) if k < many(rows) or sure(o)]
    L = float(np.hypot(*np.diff(line, axis=0).T).sum())
    if new and len(seen) < many(new):
        kind, parts = kind_of(new[-1]["tc_measure"])
        n = many(new)
        return [dict(s=L * f, kind=kind, parts=parts, h=(0.081, 0.075, 0.075)[kind], flat=3.0) for f in SPREAD.get(n, [(i + 0.6) / (n + 0.2) for i in range(n)])], "spread", mid
    if not seen:
        return [], "not in the survey", mid
    main = kind_of(max(rows, key=lambda r: month(r) or 0)["tc_measure"])
    out = []
    for o in seen:
        kind, parts = main
        if o["table"] and TABLE in kinds:
            kind, parts = TABLE, 1
        elif kind == TABLE:
            kind, parts = HUMP, 1
        out.append(dict(s=o["s"], kind=kind, parts=parts, h=float(np.clip(o["top"] if kind == CUSHION else o["h"], 0.05, 0.11)), flat=o["flat"], fit=o["fit"]))
    return out, "survey", mid


SPREAD = {1: [0.5], 2: [0.33, 0.67], 3: [0.24, 0.55, 0.85]}  # where the survey has the humps of a block (middle values), as a share of its length


# @sec: write
def pack(humps):
    return struct.pack("<4sI", b"SFHU", len(humps)) + b"".join(struct.pack("<iiBBBB", round(q["x"] * 100), round(q["z"] * 100), q["kind"], q["parts"], round(q["len"] * 10), round(q["h"] * 500)) for q in humps)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--cache", type=Path, required=True)
    ap.add_argument("--out", type=Path, default=ROOT / "site/v3/lasercity")
    ap.add_argument("--report", type=Path)
    a = ap.parse_args()
    a.cache.mkdir(parents=True, exist_ok=True)
    B = blocks(a.cache)
    with Pool(5) as pool:
        list(pool.imap_unordered(survey, [(k, line, a.cache / f"{k}.npz") for k, (line, _) in B.items() if not (a.cache / f"{k}.npz").exists()]))
        got = pool.starmap(block, [(k, line, rows, a.cache / f"{k}.npz") for k, (line, rows) in B.items()], chunksize=8)
    humps = [h for hs, _ in got for h in hs]
    raw = pack(humps)
    z = gzip.compress(raw, 9, mtime=0)
    a.out.mkdir(parents=True, exist_ok=True)
    f = a.out / f"humps.{hashlib.sha1(raw).hexdigest()[:10]}.bin"
    f.write_bytes(z)
    (a.cache / "humps.json").write_text(json.dumps([[round(q["x"], 2), round(q["z"], 2), round(q["dir"], 4), q["len"] / 2, 6.5] for q in humps]))
    if a.report:
        a.report.write_text(json.dumps([dict(w, humps=hs) for hs, w in got]))
    print(f"{f.name}: {len(humps)} humps on {sum(1 for hs, _ in got if hs)} of {len(B)} blocks, {len(z) / 1e3:.0f} kB ({len(raw)} unpacked)")
    print("kinds:", Counter(("hump", "cushion", "table")[q["kind"]] for q in humps), "| from:", Counter(w["how"] for _, w in got))


def block(number, line, rows, grid):
    """One block, its humps placed in the game's metres."""
    hs, how, mid = lay(line, rows, np.load(grid)["y"].astype(float) if grid.exists() else None)
    at = np.r_[0, np.cumsum(np.hypot(*np.diff(line, axis=0).T))]
    out = []
    for q in sorted(hs, key=lambda q: q["s"]):
        k = min(int(np.searchsorted(at, q["s"], side="right")) - 1, len(line) - 2)
        u = (line[k + 1] - line[k]) / (at[k + 1] - at[k])
        p = line[k] + u * (q["s"] - at[k]) + mid * np.array([-u[1], u[0]])
        out.append(dict(q, x=float(p[0]), z=float(p[1]), dir=float(np.arctan2(u[1], u[0])), len=round(q["flat"] + 3.6, 1) if q["kind"] == TABLE else LONG))
    return out, dict(block=number, street=rows[0]["streetname"], how=how, long=float(at[-1]), listed=[[r["tc_measure"], r.get("units"), r.get("install_yr"), r.get("install_mo")] for r in rows])


if __name__ == "__main__":
    main()
