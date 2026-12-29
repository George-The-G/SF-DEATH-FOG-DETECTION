"""Which streets of a level have a sidewalk, on which side, and how wide: sidewalks.json, made and drawn by the same code as San Francisco's (site/v3/game/world/walks.js).

From OpenStreetMap: what a street itself says (sidewalk=both, left, right, no, and the longer forms), and sidewalks drawn as ways of their own beside it, which also show how wide they are.
A side nobody says anything about gets none: a country road must not grow a sidewalk. The report names how many streets that is.

    python tools/tracks/sidewalks.py site/v3/game/tracks/<id>
"""
from __future__ import annotations

import argparse
import hashlib
import json
import sys
from pathlib import Path
from typing import Callable

import numpy as np
from scipy.spatial import cKDTree

REPO_ROOT = Path(__file__).resolve().parents[2]
sys.path[:0] = [str(REPO_ROOT), str(REPO_ROOT / "tools" / "game")]
from roadgraph import RIDE_HIGHWAYS  # noqa: E402

from tools.tracks.fences import _scene  # noqa: E402
from tools.tracks.foliage import _read_roads_bin  # noqa: E402
from tools.tracks.pavement import resample  # noqa: E402

STEP = 4.0  # m between the places looked at
ON = 8.0  # m from a street of the level to the street of the map that it is
ASIDE = 7.0  # m beyond the asphalt within which a way of its own is this street's sidewalk
ALIKE = 0.85  # cosine: goes the same way
NARROW, WIDE, USUAL = 1.2, 4.5, 1.5  # m; usual: 5 feet, what most American towns ask for
SHORT = 12.0  # m: a shorter change along a street is a crossing or a gap in the drawing
BEND = 0.4  # m a line may leave the street
HERE, NONE = {"yes", "separate", "both"}, {"no", "none"}


def told(tags: dict) -> list[float | None]:
    """What a street says of its left and right side, along the way it is drawn: 0 none, 1 there is one, 2 there is one drawn on its own, None nothing."""
    out: list[float | None] = [None, None]
    all_ = tags.get("sidewalk")
    if all_ in NONE:
        out = [0, 0]
    elif all_ in ("both", "yes"):
        out = [1, 1]
    elif all_ == "separate":
        out = [2, 2]
    elif all_ in ("left", "right"):
        out = [int(all_ == "left"), int(all_ == "right")]
    for i, side in enumerate(("left", "right")):
        v = tags.get(f"sidewalk:{side}", tags.get("sidewalk:both"))
        if v in NONE:
            out[i] = 0
        elif v in HERE:
            out[i] = 2 if v == "separate" else 1
    return out


def _meters(tags: dict, side: str) -> float | None:
    for k in (f"sidewalk:{side}:width", "sidewalk:both:width", "sidewalk:width"):
        try:
            return float(np.clip(float(tags[k].removesuffix("m").strip()), NARROW, WIDE))
        except (KeyError, ValueError):
            pass
    return None


def _spots(lines: list[tuple[np.ndarray, object]]) -> tuple[cKDTree, np.ndarray, list] | None:
    """Places along lines, with the way they go there and whose they are."""
    at, way, who = [], [], []
    for line, x in lines:
        if len(line) < 2:
            continue
        p = resample(line, 2.0)[1]
        t = np.gradient(p, axis=0)
        at.append(p)
        way.append(t / np.maximum(np.hypot(*t.T), 1e-9)[:, None])
        who += [x] * len(p)
    return (cKDTree(np.concatenate(at)), np.concatenate(way), who) if at else None


def steady(v: list, step: float) -> list:
    """Short changes take the value before them, or after them at the beginning."""
    out, i = list(v), 0
    while i < len(out):
        j = i
        while j < len(out) and out[j] == out[i]:
            j += 1
        if (j - i) * step < SHORT and (i or j < len(out)):
            out[i:j] = [out[i - 1] if i else out[j]] * (j - i)
            if not i:
                continue
        i = j
    return out


def _corners(p: np.ndarray, a: int, b: int) -> list[int]:
    """Places between a and b that a line needs to stay within BEND of the street."""
    d = p[b] - p[a]
    n = np.hypot(*d)
    off = np.abs(d[0] * (p[a:b + 1, 1] - p[a, 1]) - d[1] * (p[a:b + 1, 0] - p[a, 0])) / n if n > 1e-6 else np.hypot(*(p[a:b + 1] - p[a]).T)
    k = int(off.argmax())
    return [a, b] if off[k] <= BEND or not 0 < k < b - a else [*_corners(p, a, a + k)[:-1], *_corners(p, a + k, b)]


def find_walks(streets: list[tuple[np.ndarray, float]], osm: dict, at: Callable[[dict], np.ndarray]) -> dict:
    """streets: (line, half width) of the level; at: a point of the map -> x, z. -> { lines: [[ax, az, bx, bz, left, right]], rest: 0 } and how many metres of side are { known, none, silent }"""
    P = {q["id"]: at(q) for q in osm["elements"] if q["type"] == "node" and "lat" in q}
    ways = [(np.array([P[n] for n in w["nodes"] if n in P]).reshape(-1, 2), w["tags"]) for w in osm["elements"] if w["type"] == "way" and "highway" in w.get("tags", {})]
    roads, own = _spots([w for w in ways if w[1]["highway"] in RIDE_HIGHWAYS]), _spots([w for w in ways if w[1].get("footway") == "sidewalk"])
    out, meters = [], {"known": 0.0, "none": 0.0, "silent": 0.0}
    for line, hw in streets:
        p = resample(line, STEP)[1]
        if len(p) < 2 or roads is None:
            continue
        t = np.gradient(p, axis=0)
        t /= np.maximum(np.hypot(*t.T), 1e-9)[:, None]
        step = float(np.hypot(*np.diff(line, axis=0).T).sum()) / (len(p) - 1)
        sides: list[list] = [[], []]
        for q, u in zip(p, t):
            says, tags, turned = [None, None], {}, False
            near = sorted((float(np.hypot(*(roads[0].data[i] - q))), i) for i in roads[0].query_ball_point(q, ON) if abs(roads[1][i] @ u) > ALIKE)
            if near:
                i = near[0][1]
                tags, turned = roads[2][i], roads[1][i] @ u < 0
                says = told(tags)[::-1] if turned else told(tags)
            drawn = [None, None]
            for i in own[0].query_ball_point(q, hw + ASIDE) if own and says != [0, 0] else []:
                v = own[0].data[i] - q
                along, right = v @ u, v @ [-u[1], u[0]]
                if abs(own[1][i] @ u) > ALIKE and abs(along) < 3 and abs(right) > 1.5:
                    k = int(right > 0)
                    drawn[k] = min(drawn[k] or 99, abs(right))
            for k in (0, 1):
                name = ("left", "right")[1 - k if turned else k]
                if drawn[k] is not None and says[k] != 0:  # its middle is known, so its width is too, if it begins at the curb
                    w = 2 * (drawn[k] - hw)
                    sides[k].append(_meters(tags, name) or (round(w * 2) / 2 if NARROW <= w <= WIDE else USUAL))
                else:
                    sides[k].append(None if says[k] is None else 0 if says[k] == 0 else _meters(tags, name) or USUAL)
        for k in (0, 1):
            seen = [w for w in sides[k] if w]
            mid = float(np.median(seen)) if seen else 0  # one width a side: what a drawing shows from place to place is mostly the drawer's hand
            sides[k] = steady([mid if w else w for w in sides[k]], step)
            for w in sides[k]:  # each place stands for its share of the street
                meters["silent" if w is None else "known" if w else "none"] += step * (len(p) - 1) / len(p)
        cut = [0, *(i for i in range(1, len(p)) if (sides[0][i], sides[1][i]) != (sides[0][i - 1], sides[1][i - 1])), len(p) - 1]
        for a, b in zip(cut, cut[1:]):
            pair = [sides[0][a] or 0, sides[1][a] or 0]
            if b > a and any(pair):
                c = _corners(p, a, b)
                out += [[*(round(float(v), 1) for v in (*p[i], *p[j])), *(round(w, 1) for w in pair)] for i, j in zip(c, c[1:])]
    return {"v": 1, "lines": out, "rest": 0, "meters": {k: round(v) for k, v in meters.items()}}


def add_sidewalks(level: Path, lidar_dir: Path, *, log: Callable[[str], None] = print) -> dict:
    """The step of roadside.py: write sidewalks.json of a finished level and name it in roads.json; a level without sidewalks gets no file."""
    tid, scene = json.loads((level / "meta.json").read_text(encoding="utf-8")).get("id", level.resolve().name), _scene(level)
    cache = lidar_dir.parent / f"{tid}_osm.json"
    osm = json.loads(cache.read_text(encoding="utf-8")) if cache.exists() else {"elements": []}
    got = find_walks(_read_roads_bin(level / "roads.bin")[0], osm, lambda q: scene(q["lat"], q["lon"]))
    head = json.loads((level / "roads.json").read_text(encoding="utf-8"))
    had = head.pop("sidewalks", None)
    if got["lines"]:
        got["id"] = hashlib.sha256(json.dumps(got["lines"]).encode()).hexdigest()[:10]  # part of the world's name, because a kerb changes the ride
        (level / "sidewalks.json").write_text(json.dumps(got, separators=(",", ":")) + "\n", encoding="utf-8")
        head["sidewalks"] = "sidewalks.json"
    if had or got["lines"]:
        (level / "roads.json").write_text(json.dumps(head, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
    m = got["meters"]
    log(f"sidewalks: {m['known']} m of street side have one, {m['none']} m have none, the map says nothing of {m['silent']} m, which get none")
    return got


def main() -> int:
    """Command line."""
    from microclimate.paths import data_dir

    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("level", type=Path)
    a = ap.parse_args()
    tid = json.loads((a.level / "meta.json").read_text(encoding="utf-8")).get("id", a.level.resolve().name)
    add_sidewalks(a.level, Path(data_dir()) / "raw" / "tracks" / f"{tid}_lidar")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
