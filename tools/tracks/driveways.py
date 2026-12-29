"""Where driveways cross the sidewalks of a level: driveways.json, so that the curb is low there (site/v3/game/world/walks.js).

The open map has hardly any and street photos show few, but the aerial photo does: a pale paved strip from the street to the house, through a garden that is green, brown or dark.
For every house at a street with a sidewalk the photo is looked at between the curb and the house, and the place along its front that is most surely paved all the way is its driveway.
Shops, places close to a junction, walls close to the sidewalk and yards that are paved on beyond the strip have none, because there everything is pale.
A house whose strip lies under trees, in the shade or is not there gets none: nothing is made up. Runs after sidewalks.py:

    python tools/tracks/driveways.py site/v3/game/tracks/<id>
"""
from __future__ import annotations

import argparse
import concurrent.futures as cf
import hashlib
import json
import sys
from pathlib import Path
from typing import Callable

import numpy as np
from PIL import Image
from scipy import ndimage as nd
from scipy.spatial import cKDTree

REPO_ROOT = Path(__file__).resolve().parents[2]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from tools.tracks.biome import _fetch_aerial_tile  # noqa: E402
from tools.tracks.features import UNSURE  # noqa: E402
from tools.tracks.fences import _scene  # noqa: E402
from tools.tracks.near import level_streets  # noqa: E402
from tools.tracks.pavement import resample  # noqa: E402

PIXEL, PIECE = 0.3, 300.0  # m: one pixel, half of what the photo resolves; side of a piece that is asked for
FINE = 0.25  # m between the places looked at
HOUSE = 25.0  # m from the curb: a house farther back has a drive, not a driveway
FLOOR = (60.0, 700.0)  # m2: smaller is a shed, larger no home
PALE, GRAY, GREEN = 105, 0.27, 1.02  # paved ground in the photo: this light (of 255), no more colorful than this, no greener than red by this
SURE = 0.65  # share of the strip that must look so: 15 of 17 houses above it, looked at one by one, have their driveway there
HALF = 0.5  # and of its half next to the house: near the street the real sidewalk or the edge of the road can lie in it
WIDE = 3.25  # m: a strip narrower than a car is a path
LEAST, MOST = 2.8, 6.5  # m of lowered curb, from one car to two and a half
PLAZA = 12.0  # m: paved wider than this it is a yard or a parking lot, with no saying where one drives in
APART = 5.0  # m from the sidewalk to the wall, one car: closer to the street a pale strip is the sidewalk of a shopping street
CORNER = 12.0  # m from a junction: there the side street and the corner itself are pale
BESIDE, OPEN = 3.0, 0.5  # within so many m on each side of a driveway less than this share is paved: a garden, a hedge, a wall; else it is a forecourt or parking bays
NO_HOME = {"commercial", "retail", "office", "industrial", "warehouse", "supermarket", "kiosk", "hotel", "motel", "hospital", "school", "kindergarten", "college", "university", "church", "chapel", "cathedral", "civic", "public", "government", "fire_station", "train_station", "transportation", "parking", "service", "roof", "shed", "greenhouse"}
DEEP = 4.0  # m beyond the sidewalk within which the width at the curb is measured


def paved(rgb: np.ndarray) -> np.ndarray:
    """Which places look like concrete or pavers; False where there is no photo."""
    c = np.nan_to_num(rgb.astype(float))
    top = c.max(-1)
    return (top > PALE) & (top - c.min(-1) < GRAY * top) & (c[..., 1] <= GREEN * c[..., 0])


def curbs(streets: list[dict]) -> np.ndarray:
    """Places along every curb that has a sidewalk: [x, z, x and z away from the street, width of the sidewalk]."""
    out = []
    for s in streets:
        if "pts" not in s or s["bridge"] or s["tunnel"] or not any(s.get("walk", ())):
            continue
        p = resample(np.asarray(s["pts"], float)[:, :2], 1.0)[1]
        t = np.gradient(p, axis=0)
        t /= np.maximum(np.hypot(*t.T), 1e-9)[:, None]
        for side, w in zip((-1, 1), s["walk"]):
            if w:
                n = np.column_stack([-t[:, 1], t[:, 0]]) * side
                out.append(np.column_stack([p + n * s["hw"], n, np.full(len(p), w)]))
    return np.concatenate(out) if out else np.zeros((0, 5))


def is_home(tags: dict) -> bool:
    """Could people live there, and drive in from the street?"""
    return tags.get("building", "no") not in NO_HOME | {"no"} and not tags.keys() & {"shop", "office", "amenity", "tourism"}


def junctions(streets: list[dict]) -> np.ndarray:
    """Where three or more streets meet, and where one ends: x, z. A place where only two pieces of one street join is none."""
    ends = np.array([p[:2] for s in streets if "pts" in s for p in (s["pts"][0], s["pts"][-1])], float).reshape(-1, 2)
    return np.array([s["node"][:2] for s in streets if "node" in s and (np.hypot(*(ends - s["node"][:2]).T) < 1.0).sum() != 2], float).reshape(-1, 2)


def find_driveways(curb: np.ndarray, houses: list[np.ndarray], photo: Callable[[np.ndarray], np.ndarray], corners: np.ndarray = np.zeros((0, 2))) -> tuple[list[list[float]], int]:
    """curb: as curbs() gives it; houses: their outlines; photo: places -> their colors; corners: junctions(). -> [[x, z on the curb, width]] and how many houses were looked at."""
    if not len(curb):
        return [], 0
    tree, found, looked = cKDTree(curb[:, :2]), [], 0
    for h in houses:
        x, z = h.T
        if not FLOOR[0] < abs(x @ np.roll(z, 1) - z @ np.roll(x, 1)) / 2 < FLOOR[1]:
            continue
        wall = resample(np.vstack([h, h[:1]]), FINE)[1]
        d, k = tree.query(wall)
        if d.min() > HOUSE:
            continue
        o, n, walk = curb[k[d.argmin()], :2], curb[k[d.argmin()], 2:4], curb[k[d.argmin()], 4]
        u = np.array([-n[1], n[0]])
        s, back = (wall - o) @ u, (wall - o) @ n
        at = np.arange(s.min() - 3 - BESIDE, s.max() + 3 + BESIDE, FINE)
        near = np.abs(s[None] - at[:, None]) < 0.5
        front = np.where(near.any(1), np.where(near, back, np.inf).min(1), back.min())
        deep = np.arange(1.0, HOUSE, FINE)
        between = (deep > walk + 1) & (deep < front[:, None] - 0.5)
        between &= between.sum(1, keepdims=True) * FINE >= 1.5
        if not between.any():
            continue
        looked += 1
        ok = paved(photo(o + at[:, None, None] * u + deep[None, :, None] * n))
        share = (ok & between).sum(1) / np.maximum(between.sum(1), 1)
        inner = between & (deep > (walk + front[:, None]) / 2)
        sure = np.where((front - walk < APART) | ((ok & inner).sum(1) < HALF * inner.sum(1)), 0, share)
        strip = nd.uniform_filter1d(sure, int(WIDE / FINE), mode="constant")
        i = int(strip.argmax())
        if strip[i] < SURE:
            continue
        mouth = between & (deep < walk + 1 + DEEP)
        on = (ok & mouth).sum(1) / np.maximum(mouth.sum(1), 1) > 0.8
        a = b = i
        while a > 0 and on[a - 1]:
            a -= 1
        while b < len(on) - 1 and on[b + 1]:
            b += 1
        k, by = int(BESIDE / FINE), nd.uniform_filter1d(share, int(1 / FINE), mode="nearest")
        if (b - a) * FINE > PLAZA or max(by[max(0, a - k):a + 1].min(), by[b:b + k + 1].min()) >= OPEN:
            continue
        c = o + u * (at[a] + at[b]) / 2
        d, k = tree.query(c)
        if len(corners) and np.hypot(*(corners - curb[k, :2]).T).min() < CORNER:
            continue
        if d < 2:  # on a bend the curb leaves the straight line through o
            found.append([*curb[k, :2], float(np.clip((b - a) * FINE, LEAST, MOST)), strip[i]])
    out: list[list[float]] = []
    for q in sorted(found, key=lambda q: -q[3]):  # two houses at one driveway
        if all(np.hypot(q[0] - r[0], q[1] - r[1]) > (q[2] + r[2]) / 2 for r in out):
            out.append([round(float(v), 1) for v in q[:3]])
    return sorted(out), looked


def aerial(places: np.ndarray, meta: dict, keep: Path, log: Callable[[str], None], pad: float = HOUSE + 5, who: str = "driveways") -> Callable[[np.ndarray], np.ndarray]:
    """The photo up to pad meters around these places, in pieces that are kept on disk; black where one can't be had. -> places -> their colors."""
    x0, y0, epsg, n = float(meta["x0"]), float(meta["y0"]), int(str(meta["crs"]).split(":")[-1]), int(PIECE / PIXEL)
    want = sorted({(int(np.floor(x)), int(np.floor(z))) for dx in (-pad, pad) for dz in (-pad, pad) for x, z in (places + (dx, dz)) / PIECE})
    keep.mkdir(parents=True, exist_ok=True)

    def piece(q: tuple[int, int]) -> np.ndarray | None:
        f = keep / f"{x0 + q[0] * PIECE:.0f}_{y0 - q[1] * PIECE:.0f}_{n}.png"
        if not f.exists():
            e, top = x0 + q[0] * PIECE, y0 - q[1] * PIECE
            part = f.with_suffix(".part")
            try:
                _fetch_aerial_tile(e, top - PIECE, e + PIECE, top, epsg, n, n).save(part, format="PNG")
            except (OSError, RuntimeError):
                return None
            part.replace(f)
        return np.asarray(Image.open(f).convert("RGB"))

    log(f"{who}: aerial photo in {len(want)} pieces")
    with cf.ThreadPoolExecutor(3) as pool:  # the server fails when it is asked for much at a time
        have = dict(zip(want, pool.map(piece, want)))
        for q in [q for q in want if have[q] is None]:  # once more, one by one
            have[q] = piece(q)
    have = {q: v for q, v in have.items() if v is not None}
    if len(have) < 0.9 * len(want):
        raise RuntimeError(f"the server sent {len(have)} of {len(want)} pieces")
    if len(have) < len(want):
        log(f"{who}: {len(want) - len(have)} pieces are missing; what lies there is left out")

    def look(p: np.ndarray) -> np.ndarray:
        at = np.floor(p / PIECE).astype(int)
        px = ((p - at * PIECE) / PIXEL).astype(int).clip(0, n - 1)
        out = np.zeros((*p.shape[:-1], 3), np.uint8)
        for q in {tuple(v) for v in at.reshape(-1, 2).tolist()} & have.keys():
            on = (at == q).all(-1)
            out[on] = have[q][px[on][:, 1], px[on][:, 0]]
        return out

    return look


def add_driveways(level: Path, lidar_dir: Path, *, log: Callable[[str], None] = print) -> list[list[float]]:
    """The step of roadside.py: write driveways.json of a finished level and name it in roads.json; a level without any gets no file."""
    meta, scene = json.loads((level / "meta.json").read_text(encoding="utf-8")), _scene(level)
    tid = meta.get("id", level.resolve().name)
    head = json.loads((level / "roads.json").read_text(encoding="utf-8"))
    had = head.pop("driveways", None)
    streets = level_streets(level) if "sidewalks" in head else []
    curb = curbs(streets)
    got: list[list[float]] = []
    if len(curb):
        cache = lidar_dir.parent / f"{tid}_osm.json"
        osm = json.loads(cache.read_text(encoding="utf-8")) if cache.exists() else {"elements": []}
        at = {q["id"]: scene(q["lat"], q["lon"]) for q in osm["elements"] if q["type"] == "node" and "lat" in q}
        houses = [np.array([at[n] for n in w["nodes"][:-1] if n in at], float) for w in osm["elements"] if w["type"] == "way" and is_home(w.get("tags", {}))]
        try:
            got, looked = find_driveways(curb, [h for h in houses if len(h) > 2], aerial(curb[::10, :2], meta, lidar_dir.parent / f"{tid}_aerial", log), junctions(streets))
            log(f"driveways: {len(got)} at {looked} houses beside a sidewalk; the others show none that is sure")
        except (OSError, RuntimeError, ValueError) as err:
            log(f"driveways: {UNSURE}the aerial photo could not be read ({err})")
    if got:
        (level / "driveways.json").write_text(json.dumps({"v": 1, "id": hashlib.sha256(json.dumps(got).encode()).hexdigest()[:10], "cuts": got}, separators=(",", ":")) + "\n", encoding="utf-8")
        head["driveways"] = "driveways.json"
    if had or got:
        (level / "roads.json").write_text(json.dumps(head, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
    return got


def main() -> int:
    """Command line."""
    from microclimate.paths import data_dir

    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("level", type=Path)
    a = ap.parse_args()
    tid = json.loads((a.level / "meta.json").read_text(encoding="utf-8")).get("id", a.level.resolve().name)
    add_driveways(a.level, Path(data_dir()) / "raw" / "tracks" / f"{tid}_lidar")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
