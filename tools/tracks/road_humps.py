"""Speed humps on a level's streets: humps.json, a list of places, made and drawn by the same code as San Francisco's (site/v3/game/world/humps.js).

Two sources, and no city list:
- The laser survey, which has enough points on the streets of the runs to show each hump. What it surely shows is a hump, whether the map has it or not.
- OpenStreetMap (traffic_calming). One the survey shows less surely stands where the survey has it. One it does not show, because it is newer or on a side street without points,
  stands where the map has it, as high as they usually are; the report counts it as placed by rule.
Tried on four streets of Berkeley (survey of 2021): 7 of the 9 mapped humps found within 1 m, one more that the map lacks.
Tried on eight levels (52 km of streets): none found where there is none. Humps of 8 cm put into the points of seven of them were found, 72 to 100 % of them. The eighth
has about 4 points a square metre, too few to tell; the log and the report say so for such a road.

    python tools/tracks/road_humps.py site/v3/game/tracks/<id>
"""
from __future__ import annotations

import argparse
import hashlib
import json
import sys
from pathlib import Path
from typing import Callable

import numpy as np

REPO_ROOT = Path(__file__).resolve().parents[2]
sys.path[:0] = [str(REPO_ROOT)]
from tools.game.humps import CELL, CUSHION, HALF, HUMP, LONG, TABLE, find, middle, readable, seen_across  # noqa: E402
from tools.tracks.edge import streets  # noqa: E402
from tools.tracks.features import UNSURE  # noqa: E402
from tools.tracks.fences import _scene  # noqa: E402
from tools.tracks.foliage import _read_roads_bin  # noqa: E402

KINDS = {"hump": HUMP, "bump": HUMP, "table": TABLE, "cushion": CUSHION}  # of the map's names; the others are islands, narrow places and the like
SAME = 12.0  # m along a street within which the map and the survey mean the same one
ON, BESIDE = 4.0, 10.0  # m a mapped one may lie from the middle of a street of the level; one a little farther out is named in the log, because the survey moves streets
USUAL = 0.085  # m, middle of what the survey shows
PIECE, OVER = 300.0, 30.0  # m: a street is looked at in pieces, which overlap
SLOPES = 3.6  # m: both ramps of a table


# @sec: the survey
def grid(line: np.ndarray, pts: np.ndarray, hw: float) -> np.ndarray:
    """Mean height on a grid along a line, as survey() in tools/game/humps.py makes it. pts: rows of x, z, height. hw: what lies farther out is left empty, or in a
    short block find() takes the parked cars' lane for the street."""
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
    ok = (near < HALF) & (np.abs(lat) < hw) & (s > 0) & (s < at[-1])
    nx, nl = int(at[-1] / CELL) + 1, int(2 * HALF / CELL)
    key = np.clip(((lat[ok] + HALF) / CELL).astype(int), 0, nl - 1) * nx + (s[ok] / CELL).astype(int)
    n, total = np.bincount(key, minlength=nx * nl), np.bincount(key, pts[ok, 2], nx * nl)
    return np.where(n, total / np.maximum(n, 1), np.nan).reshape(nl, nx)


def like_humps(p: np.ndarray, s: np.ndarray, pts: np.ndarray, hw: float) -> tuple[list[dict], float]:
    """Everything on a street that has the shape of a hump: [{ s, h, flat, table, fit, wide }], the likeliest first; and how many metres
    of the street have points enough to tell. p, s, hw: the street as streets() gives it."""
    out, told, ends = [], 0.0, [*np.arange(0.0, max(s[-1] - OVER, 1.0), PIECE), s[-1]]
    for a, b in zip(ends, ends[1:]):
        m = (s >= a - OVER) & (s <= a + PIECE + OVER)
        line = p[m]
        if len(line) < 2 or s[m][-1] - s[m][0] < 25:
            continue
        lo, hi = line.min(0) - HALF, line.max(0) + HALF
        near = pts[((pts[:, :2] > lo) & (pts[:, :2] < hi)).all(1)]
        if len(near) < 500:
            continue
        y = grid(line, near, hw)
        lat, mid = middle(y)
        if readable(seen_across(y[np.abs(lat - mid) < 2.75])):
            told += float(b - a)
        out += [{**o, "s": o["s"] + float(s[m][0])} for o in find(y, {HUMP, TABLE})[0]]
    keep: list[dict] = []
    for o in sorted(out, key=lambda o: o["fit"]):
        if all(abs(o["s"] - k["s"]) > 7 for k in keep):
            keep.append(o)
    return keep, told


def sure(o: dict) -> bool:
    """Would this be a hump even if no map said so?"""
    return o["fit"] < 0.09 and 0.045 < o["h"] < 0.12 and o["wide"] > 0.85


def lay(found: list[dict], mapped: list[tuple[float, int]]) -> list[dict]:
    """The humps of one street. mapped: (m along it, kind) from the map. -> [{ s, kind, len, h, rule }]"""
    out, taken = [], set()
    for o in sorted(found, key=lambda o: o["s"]):
        near = [i for i, (m, _) in enumerate(mapped) if abs(m - o["s"]) < SAME and i not in taken]
        if not near and not sure(o):
            continue
        kind = TABLE if o["table"] else HUMP
        if near:
            i = min(near, key=lambda i: abs(mapped[i][0] - o["s"]))
            taken.add(i)
            kind = CUSHION if mapped[i][1] == CUSHION else kind
        out.append({"s": o["s"], "kind": kind, "len": o["flat"] + SLOPES if kind == TABLE else LONG, "h": float(np.clip(o["top"] if kind == CUSHION else o["h"], 0.05, 0.11)), "rule": False})
    out += [{"s": m, "kind": k, "len": 3.0 + SLOPES if k == TABLE else LONG, "h": USUAL, "rule": True} for i, (m, k) in enumerate(mapped) if i not in taken]
    return sorted(out, key=lambda q: q["s"])


# @sec: the step
def _along(line: np.ndarray, q: np.ndarray) -> tuple[float, float]:
    """(distance, how far along) of a point beside a line."""
    step = np.diff(line, axis=0)
    size = np.maximum(np.hypot(*step.T), 1e-9)
    t = np.clip(((q - line[:-1]) * step).sum(1) / size**2, 0, 1)
    d = np.hypot(*(line[:-1] + step * t[:, None] - q).T)
    k = int(d.argmin())
    return float(d[k]), float(size[:k].sum() + t[k] * size[k])


def add_humps(level: Path, lidar_dir: Path, *, log: Callable[[str], None] = print) -> list[list]:
    """The step of roadside.py: write humps.json of a finished level and name it in roads.json; a level without humps gets no file."""
    tid, scene = json.loads((level / "meta.json").read_text(encoding="utf-8")).get("id", level.resolve().name), _scene(level)
    cache, points = lidar_dir.parent / f"{tid}_osm.json", lidar_dir / "road_points.npz"
    osm = json.loads(cache.read_text(encoding="utf-8")) if cache.exists() else {"elements": []}
    known = {q["id"]: (scene(q["lat"], q["lon"]), KINDS[q["tags"]["traffic_calming"]]) for q in osm["elements"] if q["type"] == "node" and q.get("tags", {}).get("traffic_calming") in KINDS}
    lines = [xy for xy, _ in _read_roads_bin(level / "roads.bin")[0]]
    mapped: dict[int, list[tuple[float, int]]] = {}
    beside = []
    for q, kind in known.values():
        (d, s), e = min((_along(xy, q), e) for e, xy in enumerate(lines))
        if d < ON:
            mapped.setdefault(e, []).append((s, kind))
        elif d < BESIDE:
            beside.append(f"{d:.1f} m at x {q[0]:.0f}, z {q[1]:.0f}")
    if beside:
        log(f"humps: {len(beside)} on the map left out, too far from the middle of the nearest street: {'; '.join(beside)}")
    pts = None
    if points.exists():
        with np.load(points) as z:
            pts = z["pts"][:, :3].astype(np.float64)
    on_run = {st["e"]: st for st in streets(level)} if pts is not None else {}
    out, told = [], 0.0
    for e in sorted({*mapped, *on_run}):
        found, m = like_humps(on_run[e]["p"], on_run[e]["s"], pts, on_run[e]["hw"]) if e in on_run else ([], 0.0)
        told += m
        line = lines[e]
        at = np.r_[0, np.cumsum(np.hypot(*np.diff(line, axis=0).T))]
        for q in lay(found, mapped.get(e, [])):
            x, z = (float(np.interp(q["s"], at, line[:, c])) for c in (0, 1))
            out.append([round(x * 100), round(z * 100), q["kind"], 3 if q["kind"] == CUSHION else 1, round(q["len"] * 10), round(q["h"] * 1000), int(q["rule"])])
    head = json.loads((level / "roads.json").read_text(encoding="utf-8"))
    had = head.pop("humps", None)
    if out:
        text = json.dumps(out, separators=(",", ":"))
        (level / "humps.json").write_text(json.dumps({"v": 1, "id": hashlib.sha256(text.encode()).hexdigest()[:10], "humps": out}, separators=(",", ":")) + "\n", encoding="utf-8")  # id: part of the world's name, because they change the ride
        head["humps"] = "humps.json"
    if out or had:
        (level / "roads.json").write_text(json.dumps(head, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
    rule, whole = sum(q[-1] for q in out), sum(float(st["s"][-1]) for st in on_run.values())
    if pts is None:
        log(f"humps: {UNSURE}no laser points of the road, so only humps on the open map are here")
    elif told < whole * 0.9:
        log(f"humps: {UNSURE}too few laser points on {(whole - told) / 1000:.1f} of {whole / 1000:.1f} km of street to show humps, so only those on the open map are sure to be here")
    log(f"humps: {len(out) - rule} measured, {rule} only on the map; the map has {sum(map(len, mapped.values()))} on streets of the level")
    return out


def main() -> int:
    """Command line."""
    from microclimate.paths import data_dir

    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("level", type=Path)
    a = ap.parse_args()
    tid = json.loads((a.level / "meta.json").read_text(encoding="utf-8")).get("id", a.level.resolve().name)
    add_humps(a.level, Path(data_dir()) / "raw" / "tracks" / f"{tid}_lidar")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
