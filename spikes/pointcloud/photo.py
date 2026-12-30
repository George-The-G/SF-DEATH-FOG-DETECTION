"""From the level generator to San Francisco: real roof colors, real ground colors, true cliffs and measured bushes for one part of the city, as a variant for the playground.

    python spikes/pointcloud/photo.py <variant> --over widths --box 6080,-8240,7360,-6320 --cache <folder for downloads>

The steps are those of the generated roads (tools/tracks: near, near_color, brush) with a city's rules on top. General rules only; the box is the one thing that is chosen.
1. The public laser survey and the aerial photo of the box (USGS, public domain; its near infrared tells plants from cars and fences).
2. Roofs: the sunlit color of every building's own roof. Three bytes a building.
3. Ground: the photo without houses, streets, trees and shadows, whose places are filled in from round them, at 1 m a pixel.
4. Cliffs: the ground within 30 m of a street, divided only where the city's 10 m ground is more than ERROR_M (1 m) off, so ordinary blocks stay as they are.
5. Bushes: the survey's low plants, only those somebody can see from a street over the houses.
Writes site/v3/lasercity/try/<variant>.json (photo.mjs names and packs the files); what did not change is shared with the city it is laid over.
"""
import argparse
import concurrent.futures as cf
import io
import json
import struct
import subprocess
import sys
import tempfile
import time
import urllib.parse
import urllib.request
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as nd
from scipy.spatial import cKDTree

ROOT = Path(__file__).resolve().parents[2]
sys.path[:0] = [str(ROOT)]
from tools.tracks import brush, near  # noqa: E402
from tools.tracks.near_color import balance, fill, to_linear, to_srgb, wide  # noqa: E402

X0, Y0, EPSG = 540100, 4171500, 32610
SURVEY = "https://s3-us-west-2.amazonaws.com/usgs-lidar-public/CA_SanFrancisco_1_B23"
PHOTO = "https://imagery.nationalmap.gov/arcgis/rest/services/USGSNAIPPlus/ImageServer/exportImage"
PX = 0.5              # m a pixel while working
SPECK_M2 = 25.0
SHADE = 0.045           # linear; a darker roof lies in the shade of trees or of a hill and keeps its made-up color
GROUND_PX = 1.0       # and in the finished picture of the ground
PLANT = 0.12          # vegetation index from which a pixel is a plant
STAIR_ERROR_M = 0.3   # the same under a public stairway: a landing on it is level, and grass must not come through
ERROR_M = 1.0         # a 10 m cell of ground is divided when it is further off than this
SIDE = 3.0            # m of sidewalk that the game lays beside a street (SIDE in site/v3/game/world/roads.js)
BESIDE = (SIDE + 0.4, SIDE + 1.2)  # m from the street: the ground may fall, and may rise. It runs straight between points up to 1.8 m apart, so a bank any nearer stood above the sidewalk's back edge
SEEN_M, EYE_M = 40.0, 3.0  # a bush counts when a camera this high over the middle of a street, this near, sees it


# @sec: sources
def survey(box, cache):
    """Points of the box: x, z from its corner, height, class."""
    kept = cache / "points.npy"
    if kept.exists():
        return np.load(kept, mmap_mode="r")
    import laspy
    from pyproj import Transformer

    from tools.tracks.lidar import _walk_ept_squares
    from tools.tracks.pavement import _get, depth_for

    ept = json.loads(_get(f"{SURVEY}/ept.json"))
    root = ept["bounds"]
    fwd, back = (Transformer.from_crs(a, b, always_xy=True) for a, b in ((EPSG, 3857), (3857, EPSG)))
    c = np.array([fwd.transform(X0 + x, Y0 - z) for x in box[::2] for z in box[1::2]])
    keys = list(_walk_ept_squares(SURVEY, root, [(*c.min(0), *c.max(0), depth_for(root[3] - root[0], ept["span"], 0.35))]))

    def grab(k):
        las = laspy.read(io.BytesIO(_get(f"{SURVEY}/ept-data/{k}.laz")))
        cls = np.asarray(las.classification)
        ux, uy = back.transform(np.asarray(las.x), np.asarray(las.y))
        x, z = ux - X0 - box[0], Y0 - uy - box[1]
        ok = (x >= 0) & (z >= 0) & (x < box[2] - box[0]) & (z < box[3] - box[1]) & ~np.isin(cls, (7, 18))
        return np.column_stack([x[ok], z[ok], np.asarray(las.z)[ok], cls[ok]]).astype("f4")

    with cf.ThreadPoolExecutor(8) as pool:
        pts = np.concatenate(list(pool.map(grab, keys)))
    np.save(kept, pts)
    return pts


def aerial(box, cache, bands, name):
    """The aerial photo of the box at PX, 0 to 255. bands: 0 red, 1 green, 2 blue, 3 near infrared."""
    kept = cache / f"{name}.png"
    if not kept.exists():
        step, w, h = 320, int((box[2] - box[0]) / PX), int((box[3] - box[1]) / PX)
        im = Image.new("RGB", (w, h))

        def grab(q):
            x, z = q
            x1, z1 = min(x + step, box[2]), min(z + step, box[3])
            u = urllib.parse.urlencode({"bbox": f"{X0 + x},{Y0 - z1},{X0 + x1},{Y0 - z}", "bboxSR": EPSG, "imageSR": EPSG, "size": f"{int((x1 - x) / PX)},{int((z1 - z) / PX)}", "bandIds": bands, "format": "png", "f": "image"})
            for k in range(6):
                try:
                    return q, Image.open(io.BytesIO(urllib.request.urlopen(f"{PHOTO}?{u}", timeout=90).read())).convert("RGB")
                except OSError:  # the photo server has bad minutes
                    time.sleep(2 + k)
            raise RuntimeError("the aerial photo did not come")

        with cf.ThreadPoolExecutor(5) as pool:
            for (x, z), t in pool.map(grab, [(x, z) for z in np.arange(box[1], box[3], step) for x in np.arange(box[0], box[2], step)]):
                im.paste(t, (int((x - box[0]) / PX), int((z - box[1]) / PX)))
        im.save(kept)
    return np.asarray(Image.open(kept)).astype("f4")


def rasters(pts, shape, cache):
    """Per pixel: mean height of the bare ground (gaps filled), top of what stands there, whether ground was seen."""
    kept = cache / "rasters.npz"
    if kept.exists():
        r = np.load(kept)
        return r["ground"], r["top"], r["seen"]
    n = shape[0] * shape[1]
    many, total, top = np.zeros(n), np.zeros(n), np.full(n, -1e9, "f4")
    for a in range(0, len(pts), 20_000_000):
        p = np.asarray(pts[a:a + 20_000_000])
        c = np.minimum((p[:, 1] / PX).astype(int), shape[0] - 1) * shape[1] + np.minimum((p[:, 0] / PX).astype(int), shape[1] - 1)
        g = p[:, 3] == 2
        many += np.bincount(c[g], minlength=n)
        total += np.bincount(c[g], p[g, 2], minlength=n)
        np.maximum.at(top, c, p[:, 2])
    ground = near.fill_gaps(total.reshape(shape), many.reshape(shape)).astype("f4")
    top = np.maximum(top.reshape(shape), ground)
    np.savez(kept, ground=ground, top=top, seen=many.reshape(shape) > 0)
    return ground, top, many.reshape(shape) > 0


# @sec: the city as it is
def city_now(over, box, tmp):
    """What the game has there: { parts: rows of square, x, z, angle, w, d, height, rise, kind, building; squares; streets; trees }, its ground files in tmp."""
    subprocess.run(["node", str(ROOT / "spikes/pointcloud/photo.mjs"), "read", over, str(tmp), ",".join(map(str, box))], check=True)
    d = json.loads((tmp / "now.json").read_text())
    return {"parts": np.array(d["parts"]), "squares": d["squares"], "trees": np.array(d["trees"]).reshape(-1, 3), "streets": near.level_streets(tmp / "game" / "data", widths[0] if (widths := list(tmp.glob("walks.bin"))) else None)}


def outlines(parts, box, shape):
    """Number of the building part (from 1) over each pixel, 0 none; taller parts on top."""
    im = Image.new("I", (shape[1], shape[0]))
    dr = ImageDraw.Draw(im)
    for k in np.argsort(parts[:, 6]):
        _, x, z, a, w, d = parts[k, :6]
        c, s = np.cos(a), np.sin(a)
        dr.polygon([((x + u * w / 2 * c + v * d / 2 * s - box[0]) / PX, (z - u * w / 2 * s + v * d / 2 * c - box[1]) / PX) for u, v in ((-1, -1), (1, -1), (1, 1), (-1, 1))], fill=int(k) + 1)
    return np.array(im)


def paved(streets, box, shape):
    im = Image.new("L", (shape[1], shape[0]))
    dr = ImageDraw.Draw(im)
    for s in streets:
        if "node" in s:
            x, z, r = (s["node"][0] - box[0]) / PX, (s["node"][1] - box[1]) / PX, s["r"] / PX
            dr.ellipse((x - r, z - r, x + r, z + r), fill=1)
        elif not s["tunnel"]:
            p = (np.array(s["pts"])[:, :2] - box[:2]) / PX
            if (p.max(0) > -99).all() and p[:, 0].min() < shape[1] + 99 and p[:, 1].min() < shape[0] + 99:
                dr.line([tuple(v) for v in p], fill=1, width=int(round(2 * s["hw"] / PX)), joint="curve")
    return np.array(im) > 0


def shift_of(photo, height):
    """How far (rows, columns) the photo lies beside the survey: where the edges of roofs fit best."""
    a, b = (nd.gaussian_gradient_magnitude(v, 1.5) for v in (height, photo))
    a, b = a - nd.gaussian_filter(a, 20), b - nd.gaussian_filter(b, 20)
    f = np.fft.fftshift(np.fft.irfft2(np.fft.rfft2(b) * np.conj(np.fft.rfft2(a)), s=a.shape))
    mj, mi = a.shape[0] // 2, a.shape[1] // 2
    w = f[mj - 12:mj + 13, mi - 12:mi + 13]
    j, i = np.unravel_index(w.argmax(), w.shape)
    return int(j) - 12, int(i) - 12


# @sec: colors
def roof_colors(col, part, parts, crown):
    """Linear color of each building's roof: the middle of its sunlit half. Keyed by (square, building)."""
    ok = (part > 0) & ~crown & (nd.minimum_filter(part, 3) == nd.maximum_filter(part, 3))
    k = part[ok] - 1
    key = parts[k, 0].astype(int) * 100000 + parts[k, 9].astype(int)
    c = col[ok]
    order = np.lexsort((c.mean(-1), key))
    key, c = key[order], c[order]
    first = np.flatnonzero(np.r_[True, np.diff(key) > 0])
    out = {}
    for a, b in zip(first, np.r_[first[1:], len(key)]):
        if b - a >= 12:
            v = np.median(c[a + (b - a) // 2:max(a + 1, b - (b - a) // 20)], axis=0)
            if v.mean() > SHADE:
                out[int(key[a])] = v
    return out


def ground_color(col, seen):
    """The ground's own colors, linear, at GROUND_PX; what is hidden is filled in from round it."""
    light = col.mean(-1)
    usual = float(np.median(light[seen]))
    here = wide(np.where(seen, light, 0), 20) / np.maximum(wide(seen.astype("f4"), 20), 1e-3)
    seen = seen & (light > 0.55 * np.maximum(here, 0.8 * usual))  # not in a shadow, also where a whole yard lies in one
    no, _ = nd.label(nd.binary_opening(seen, iterations=1))
    size = np.bincount(no.ravel())
    size[0] = 0
    seen = size[no] * PX * PX > SPECK_M2  # a lone speck is a car or a wall and would color all that is filled in round it
    out = fill(col, seen)
    k = int(GROUND_PX / PX)
    return out.reshape(out.shape[0] // k, k, out.shape[1] // k, k, 3).mean((1, 3)), seen.mean()


# @sec: shape and plants
_whole = near.beside_roads


def _tile(q):
    near.EDGE_M, near.RISE_M = BESIDE
    return _whole(*q)


def beside_roads(X, Z, H, streets):
    """near.beside_roads() for a city's many streets: the same, a piece of ground at a time, each with the streets near it."""
    n, jobs, out = 128, [], (np.empty(X.shape), np.empty(X.shape))
    boxes = []
    for s in streets:
        p = np.array([s["node"][:2]] if "node" in s else s["pts"])[:, :2]
        r = s["r"] if "node" in s else s["hw"]
        boxes.append((*(p.min(0) - r - 16), *(p.max(0) + r + 16)))
    B = np.array(boxes)
    for j in range(0, X.shape[0], n):
        for i in range(0, X.shape[1], n):
            w = np.s_[j:j + n, i:i + n]
            x, z = X[w], Z[w]
            k = np.flatnonzero((B[:, 0] < x.max()) & (B[:, 2] > x.min()) & (B[:, 1] < z.max()) & (B[:, 3] > z.min()))
            jobs.append((w, (x, z, H[w], [streets[q] for q in k])))
    with cf.ProcessPoolExecutor() as pool:
        for (w, _), (a, b) in zip(jobs, pool.map(_tile, [q for _, q in jobs])):
            out[0][w], out[1][w] = a, b
    return out


def cliffs(pts, now, box, tmp, error=ERROR_M, stairs=()):
    """-> (terrain_near.bin before gzip, the 10 m ground file whose corners it moved, its name, numbers)"""
    near.EDGE_M, near.RISE_M = BESIDE  # a city's street has a sidewalk, which has to lie on its ground
    near.ERROR_M = error
    lines = []
    for s in now["streets"]:
        if "node" in s or s["tunnel"]:
            continue
        p = near.resample(np.array(s["pts"])[:, :2], 4.0)[1]
        p = p[(p[:, 0] > box[0] + 32) & (p[:, 0] < box[2] - 32) & (p[:, 1] > box[1] + 32) & (p[:, 1] < box[3] - 32)]
        if len(p) > 1:
            lines.append(p)
    climbs = []                                      # public stairways are ridden too, some far from any street
    for p in stairs:
        p = near.resample(np.array(p), 1.0)[1]
        p = p[(p[:, 0] > box[0] + 32) & (p[:, 0] < box[2] - 32) & (p[:, 1] > box[1] + 32) & (p[:, 1] < box[3] - 32)]
        if len(p) > 1:
            climbs.append(p)
    lines += climbs
    head = json.loads((tmp / "game/data/roads.json").read_text())["districts"]
    names = {d["terrain"]: near.read_terrain(tmp / "game/data" / d["terrain"]) for d in head.values()}
    mid = ((box[0] + box[2]) / 2, (box[1] + box[3]) / 2)
    hits = [n for n, (x0, z0, c, h) in names.items() if x0 < mid[0] < x0 + c * h.shape[1] and z0 < mid[1] < z0 + c * h.shape[0]]
    if not hits:
        raise SystemExit("this part of the city has no 10 m ground (terrain_<district>.bin) to divide yet")
    name = hits[0]
    x0, z0, cell, h = names[name]

    def own(X, Z):
        fx, fz = (X - x0) / cell, (Z - z0) / cell
        i, j = np.floor(fx).astype(int), np.floor(fz).astype(int)
        return near.triangle(h[j, i], h[j, i + 1], h[j + 1, i], h[j + 1, i + 1], fx - i, fz - j)

    pts = np.asarray(pts[::3])  # still 7 for each point of the 1.25 m grid
    g = pts[:, 3] == 2
    q = np.column_stack([pts[g, 0] + box[0], pts[g, 1] + box[1], pts[g, 2]])
    near.beside_roads = beside_roads
    near.turnouts = lambda *_a, **_k: []  # nobody parks a pickup car here
    G = near.build_ground(q, lines, now["streets"], own)
    # where the city's ground is right already it stays as it is, corners too
    P = near.PARTS
    base = own(*np.meshgrid(G["x"], G["z"]))
    off = np.abs(G["H"] - base)
    nz, nx = G["near"].shape
    J, I = np.meshgrid(np.arange(nz) * P, np.arange(nx) * P, indexing="ij")
    k = np.arange(P + 1)
    far = off[(J[..., None, None] + k[:, None]), (I[..., None, None] + k)].max((2, 3))
    strict = np.zeros((nz, nx), bool)
    for p in climbs:
        c = np.floor((p[None] + 1.5 * np.array([[-1, -1], [-1, 1], [1, -1], [1, 1]])[:, None] - [G["x"][0], G["z"][0]]) / cell).astype(int).reshape(-1, 2)
        strict[c[:, 1].clip(0, nz - 1), c[:, 0].clip(0, nx - 1)] = True
    fine = min(error, STAIR_ERROR_M)
    far = far > np.where(strict, fine, error)
    wrong = G["near"] & far
    G["near"] = wrong
    inside = nd.minimum_filter(np.pad(wrong, 1), 2, origin=0)[1:, 1:]
    corner = G["H"][::P, ::P]
    corner[~inside] = base[::P, ::P][~inside]
    i, j = round((G["x"][0] - x0) / cell), round((G["z"][0] - z0) / cell)
    H = h.copy()
    H[j:j + nz + 1, i:i + nx + 1][inside] = corner[inside]
    near.write_terrain(tmp / "moved.bin", H, x0, z0, cell)
    parts = near.choose_parts(G, error)
    if climbs:
        parts = np.where(strict, near.choose_parts(G, fine), parts)
    n = {p: int((parts == p).sum()) for p in (1, 2, 4, 8)}
    return near.pack_near(G, parts), (tmp / "moved.bin").read_bytes(), name, {"cells": int(nz * nx), "wrong": int(wrong.sum()), "parts": n, "triangles": 2 * sum(p * p * v for p, v in n.items())}


def seen_from_street(b, now, box, roof_top, ground):
    """Which bushes a camera on a street sees over the houses."""
    eyes = np.concatenate([np.array(near.resample(np.array(s["pts"])[:, :2], 5.0)[1]) for s in now["streets"] if "pts" in s and not s["tunnel"]])
    pad = SEEN_M
    eyes = eyes[(eyes[:, 0] > box[0] - pad) & (eyes[:, 0] < box[2] + pad) & (eyes[:, 1] > box[1] - pad) & (eyes[:, 1] < box[3] + pad)]
    shape = ground.shape

    def at(a, x, z):
        return a[np.clip(((z - box[1]) / PX).astype(int), 0, shape[0] - 1), np.clip(((x - box[0]) / PX).astype(int), 0, shape[1] - 1)]

    d, k = cKDTree(eyes).query(b[:, :2], 14, distance_upper_bound=SEEN_M)
    ok = np.zeros(len(b), bool)
    for c in range(k.shape[1]):
        m = np.isfinite(d[:, c]) & ~ok
        if not m.any():
            continue
        e, q = eyes[k[m, c]], b[m]
        y0, y1 = at(ground, e[:, 0], e[:, 1]) + EYE_M, q[:, 2] + q[:, 4]
        t = np.linspace(0.02, 0.98, 60)
        x, z, y = (u[:, None] + (v - u)[:, None] * t for u, v in ((e[:, 0], q[:, 0]), (e[:, 1], q[:, 1]), (y0, y1)))
        ok[np.flatnonzero(m)[(at(roof_top, x, z) < y).all(1)]] = True
    return ok


def free_of_streets(b, now, tile=200.0, reach=30.0):
    """brush.clear_of() a square at a time: each asks only the streets and trees near it. The sidewalk stays free."""
    streets = []
    for s in now["streets"]:
        q = np.array([s["node"]]) if "node" in s else np.asarray(s["pts"], float)
        pad = reach + (s["r"] if "node" in s else s["hw"])
        streets.append((q[:, 0].min() - pad, q[:, 1].min() - pad, q[:, 0].max() + pad, q[:, 1].max() + pad, s if "node" in s else {**s, "hw": s["hw"] + max(s.get("walk", (SIDE,)))}))
    out, sq = [], np.floor(b[:, :2] / tile).astype(int)
    for i, j in np.unique(sq, axis=0):
        x0, z0 = i * tile, j * tile
        part = b[(sq == (i, j)).all(1)]
        t = now["trees"]
        t = t[(t[:, 0] > x0 - 2) & (t[:, 0] < x0 + tile + 2) & (t[:, 1] > z0 - 2) & (t[:, 1] < z0 + tile + 2)]
        out.append(brush.clear_of(part, [s for u0, v0, u1, v1, s in streets if u0 < x0 + tile and u1 > x0 and v0 < z0 + tile and v1 > z0], t))
    return np.concatenate(out)


def bushes(pts, now, box, plant, roof, roof_top, ground):
    """Low plants of the survey that can be seen from a street: rows for brush.pack()."""
    rng = np.random.default_rng(3)
    p = np.asarray(pts[np.sort(rng.choice(len(pts), len(pts) // 6, replace=False))])  # the roads' steps are made for a sixth of this survey's density
    j, i = (np.minimum((p[:, c] / PX).astype(int), ground.shape[1 - c] - 1) for c in (1, 0))
    keep = (p[:, 3] == 2) | (plant[j, i] & ~roof[j, i])  # a car or a fence is no bush
    p = p[keep]
    q = np.column_stack([p[:, 0] + box[0], p[:, 1] + box[1], p[:, 2], np.zeros(len(p)), p[:, 3]]).astype(float)
    lines = [near.resample(np.array(s["pts"])[:, :2], 2.0)[1] for s in now["streets"] if "pts" in s and not s["tunnel"]]
    b = brush.find_brush(q, np.concatenate(lines))
    b = b[(b[:, 0] > box[0] + 1) & (b[:, 0] < box[2] - 1) & (b[:, 1] > box[1] + 1) & (b[:, 1] < box[3] - 1)]
    every = len(b)
    b = b[seen_from_street(b, now, box, roof_top, ground)]
    b = free_of_streets(b, now)
    return b, every


def main():
    a = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    a.add_argument("name")
    a.add_argument("--over", default="widths")
    a.add_argument("--box", default="6080,-8240,7360,-6320", help="x0,z0,x1,z1 in scene metres, multiples of 40")
    a.add_argument("--error", type=float, default=ERROR_M, help="m the ground beside the streets may be off before its 10 m cell is divided")
    a.add_argument("--stairs", type=Path, help="what tools/game/stairs_survey.py measured: the ground under these is made to fit as well")
    a.add_argument("--near", type=Path, help="ground beside the streets made before (city_near.py, the whole city) instead of the box's own")
    a.add_argument("--cache", type=Path, required=True)
    a = a.parse_args()
    box = tuple(float(v) for v in a.box.split(","))
    a.cache.mkdir(parents=True, exist_ok=True)
    tmp = Path(tempfile.mkdtemp())
    shape = int((box[3] - box[1]) / PX), int((box[2] - box[0]) / PX)
    t0 = time.time()

    def say(*v):
        print(f"{time.time() - t0:5.0f} s", *v, flush=True)

    pts = survey(box, a.cache)
    ground, top, _ = rasters(pts, shape, a.cache)
    rgb, nir = aerial(box, a.cache, "0,1,2", "rgb"), aerial(box, a.cache, "3,0,1", "nir")
    now = city_now(a.over, box, tmp)
    say(f"{len(pts) / 1e6:.0f} M points, {len(now['parts'])} building parts")
    part, road = outlines(now["parts"], box, shape), paved(now["streets"], box, shape)
    roof = part > 0
    dj, di = shift_of(rgb.mean(-1), np.where(roof, np.clip(top - ground, 0, 20), 0))
    rgb, nir = (np.roll(v, (-dj, -di), (0, 1)) for v in (rgb, nir))
    say(f"the photo lies {di * PX} m east and {dj * PX} m south of the survey: moved back")
    plant = nd.gaussian_filter((nir[..., 0] - nir[..., 1]) / (nir[..., 0] + nir[..., 1] + 1), 0.7) > PLANT
    crown = nd.maximum_filter(((top - ground) > 3.0) & ~roof, 3)
    wide_road = nd.maximum_filter(road, int(2 * SIDE / PX) + 1)
    col = balance(to_linear(rgb), np.ones(shape, bool), road & ~crown)
    colors = roof_colors(col, part, now["parts"], roof & plant)
    seen = ~nd.maximum_filter(roof, 5) & ~wide_road & ~crown
    sheet, share = ground_color(col, seen)
    say(f"{len(colors)} roofs have a color; {share:.0%} of the box is ground that the photo shows")
    if a.near:  # it brings its own corners, so the 10 m ground file stays as it is
        blob, patch, info = a.near.read_bytes(), "terrain_ggh.bin", "from " + a.near.name
        moved = (tmp / "game/data" / patch).read_bytes()
    else:
        blob, moved, patch, info = cliffs(pts, now, box, tmp, a.error, [m["p"] for v in json.loads(a.stairs.read_text()).values() for m in v] if a.stairs else ())
    say(f"cliffs: {info}")
    b, every = bushes(pts, now, box, plant, roof, np.where(roof, top, -1e9), ground)
    say(f"bushes: {every} beside streets, {len(b)} of them seen from one")
    (tmp / "out").mkdir()
    out = tmp / "out"
    rows = []
    for s, n in now["squares"]:
        c = np.zeros((n, 3), "u1")
        for i in range(n):
            if s * 100000 + i in colors:
                c[i] = np.maximum(to_srgb(colors[s * 100000 + i]), 1)
        rows.append(struct.pack("<II", s, n) + c.tobytes() + b"\0" * (-n * 3 % 4))
    (out / "roofs").write_bytes(struct.pack("<4sI", b"DRF1", len(rows)) + b"".join(rows))
    (out / "near").write_bytes(blob)
    (out / "patch").write_bytes(moved)
    brush.SQUARE_M = 120.0  # a level is one road, a city has bushes all round: larger squares, fewer drawing steps
    (out / "bushes").write_bytes(brush.pack(b))
    Image.fromarray(to_srgb(sheet)).save(out / "photo.webp", quality=84, method=6)
    (out / "about.json").write_text(json.dumps({"patch": f"game/data/{patch}", "photoBox": [box[0], box[1], box[2] - box[0], box[3] - box[1]], "squares": [len(now["squares"]), 528]}))
    print(subprocess.run(["node", str(ROOT / "spikes/pointcloud/photo.mjs"), "write", a.name, a.over, str(out)], check=True, capture_output=True, text=True).stdout)


if __name__ == "__main__":
    main()
