"""Fences beside a level's road: ranch wire, boards, chain link and gates, written to fences.json of a finished level.
A step of every build (roadside.py), after the road edge; alone:

    python tools/tracks/fences.py <level folder> [--photos <cache.json>]

The laser does not see wire, and boards look like a hedge in it. So, with the same rules for every road:
- Where street photos look at a side of the road, a fence stands where Mapillary's own recognition sees one in most of them, and nowhere else.
- On a road without photos a rule puts likely ones: wire along long stretches of open, gentle ground, boards in front of some of the houses near the road. That is a guess at how such a
  road looks, not at where its fences are: held against photos of other roads it does not hit the real places better than chance.
- A gate closes a level turnout that lies in the line of a fence.
Which kind: boards near a house, chain link near a large building or tank, wire elsewhere. The numbers come from five roads with photos (docs/journal/city/2026-12-29-fences.md).
Drawn by site/v3/game/render/fence.js. Places are given as in edge.json, so the file belongs to the roads.bin beside it.
"""
from __future__ import annotations

import argparse
import json
import math
import subprocess
import sys
from collections.abc import Callable
from pathlib import Path

import numpy as np

REPO_ROOT = Path(__file__).resolve().parents[2]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from tools.tracks.edge import STEP, _runs, fetch_photos, streets  # noqa: E402

OUT = {"wire": 2.8, "boards": 2.8, "chain": 2.8}  # m beyond the asphalt
E_, SIDE, S, X, Z, TX, TZ, STEEP, COVER, WOOD, HOME, FLOOR, OFF, RISE = range(14)  # columns of fence_places.mjs; from RISE on the ground's height every 2 m

# photos
SEES = 30.0  # m from the camera in which a photo shows a fence well enough to count
SHARE, LEAST, COVERED = 0.5, 2, 0.05  # of the photos that look at a place, how many must show the fence, and how many there must be; from this share of a road looked at, its fences are the photos' alone

# rules
STEEP_MOST, COVER_MOST, WOOD_MOST = 0.4, 0.6, 2  # ground for a wire fence: rise per metre across it, share under brush, trees within 2.5 m
LOW_M, HIGH_M = -1.6, 1.3  # m the ground there may lie under or over the road: a fence far below is hidden, one on a bank hangs over it
WIRE_GAP, WIRE_RUN = 24.0, 36.0  # m: worse ground that a fence crosses, and the shortest fence
HOUSE_M, HOUSE_SHARE, LARGE_M2 = 30.0, 0.3, 250.0  # a house this near may have a fence to the road; how many do; a building this large is no home
GAP, RUN = 10.0, 8.0  # m, for fences seen in photos and in front of houses
BEHIND = 0.6  # m a fence keeps to a house and to other asphalt than its own

# gates
DEEP, GATE_M, GATE_BY, GATE_OFF, GATE_STEEP = 4.0, 4.2, 20.0, 0.7, 0.3  # m of level ground in front of a gate; its width; m to the next fence on that side at most; m it may stand over or under the road; rise per metre behind it: a car drives through


def places(level: Path) -> np.ndarray:
    """What lies beside the streets (fence_places.mjs), a row a place."""
    js = REPO_ROOT / "tools" / "tracks" / "fence_places.mjs"
    got = subprocess.run(["node", str(js), str(level), str(STEP), str(OUT["wire"])], check=True, capture_output=True, text=True, encoding="utf-8").stdout
    return np.array(json.loads(got), float).reshape(-1, RISE + 7)


def seen(F: np.ndarray, photos: list[dict]) -> tuple[np.ndarray, np.ndarray]:
    """How many photos look at each place, and how many of them show a fence in its direction."""
    look, yes = np.zeros(len(F)), np.zeros(len(F))
    for q in photos:
        near = np.flatnonzero(np.hypot(F[:, X] - q["x"], F[:, Z] - q["z"]) < SEES)
        if not len(near):
            continue
        v = F[near][:, [X, Z]] - [q["x"], q["z"]]
        c = math.radians(q["look"])
        ahead, right = v @ [math.sin(c), -math.cos(c)], v @ [math.cos(c), math.sin(c)]
        to = np.degrees(np.arctan2(right, ahead))
        can = np.ones(len(near), bool) if q["round"] else (ahead > 4) & (np.abs(to) < 35)
        hit = np.zeros(len(near), bool)
        for shape in q["fences"]:
            x = np.array(shape, float).reshape(-1, 2)[:, 0] - 0.5
            if len(x) < 3:
                continue
            a = x * 360 if q["round"] else np.degrees(np.arctan(x * 1.4))
            if np.ptp(a) < 200:  # wider: it is cut by the picture's edge, behind the camera
                hit |= (to >= a.min() - 1) & (to <= a.max() + 1)
        look[near] += can
        yes[near] += can & hit
    return look, yes


def chance(x: float, z: float) -> float:
    """0 to 1, always the same for the same place."""
    v = math.sin(x * 12.9898 + z * 78.233) * 43758.5453
    return v - math.floor(v)


def find_fences(F: np.ndarray, road: list[dict], look: np.ndarray, yes: np.ndarray, turnouts: list[list]) -> list[list]:
    """F: rows of places(); road: streets() of edge.py; look, yes: seen(). -> [[kind, street, side, from, to, metres beyond the asphalt], ...]"""
    out, by_rule = [], not len(look) or (look >= LEAST).mean() < COVERED
    for st in road:
        for side in (-1, 1):
            m = np.flatnonzero((F[:, E_] == st["e"]) & (F[:, SIDE] == side))
            f, s = F[m], F[m, S]
            on = np.interp(s, st["s"], st["free"].astype(float)) > 0.99
            open_ = [(t[2], t[2] + (len(t[3]) - 1) * t[4]) for t in turnouts if t[0] == st["e"] and t[1] == side]
            for a, b in open_:  # a turnout stays open
                on &= (s < a - 1) | (s > b + 1)
            on &= (f[:, OFF] > OUT["wire"] - BEHIND) & (f[:, HOME] > BEHIND)
            watched, shown = look[m] >= LEAST, (look[m] >= LEAST) & (yes[m] >= SHARE * np.maximum(look[m], 1))
            home, large = f[:, HOME] < HOUSE_M, f[:, FLOOR] > LARGE_M2
            house, field = (home, ~home) if by_rule else (np.zeros(len(f), bool),) * 2
            row = [(a, b) for a, b in _runs(house & ~large & ~watched & on, GAP, RUN) if chance(*f[(a + b) // 2, [X, Z]]) < HOUSE_SHARE]
            fronts = np.zeros(len(f), bool)
            for a, b in row:
                fronts[a:b + 1] = True
            flat = field & ~watched & (np.abs(f[:, STEEP]) < STEEP_MOST) & (f[:, COVER] < COVER_MOST) & (f[:, WOOD] <= WOOD_MOST) & _level(f, OUT["wire"], LOW_M, HIGH_M)
            kinds = {"boards": (shown & home & ~large | fronts, GAP, RUN), "chain": (shown & home & large, GAP, RUN)}
            wild = np.zeros(len(f), bool)
            for a, b in _runs(flat, WIRE_GAP, WIRE_RUN):  # worse ground between good ground is crossed, but not a cliff
                wild[a:b + 1] = (np.abs(f[a:b + 1, STEEP]) < 2 * STEEP_MOST) & _level(f[a:b + 1], OUT["wire"], 1.5 * LOW_M, 1.5 * HIGH_M)
            kinds["wire"] = (shown & ~home | wild & ~home & ~watched, GAP, RUN)
            taken = np.zeros(len(f), bool)
            for kind, (want, gap, least) in kinds.items():
                for a, b in _runs(want & on & ~taken, gap, least):
                    for u, v in _split(on & ~taken, a, b):
                        if (v - u) * STEP >= least:
                            out.append([kind, st["e"], side, round(float(s[u]), 1), round(float(s[v]), 1), OUT[kind]])
                            taken[u:v + 1] = True
        for e, side, start, wide, step in turnouts:
            if e != st["e"] or not any(o[1] == e and o[2] == side and o[3] < start + (len(wide) - 1) * step + GATE_BY and o[4] > start - GATE_BY for o in out if o[0] != "gate"):
                continue
            mid = start + int(np.argmax(wide)) * step
            near = np.flatnonzero((F[:, E_] == e) & (F[:, SIDE] == side) & (np.abs(F[:, S] - mid) <= GATE_M / 2 + 1))
            if not len(near) or (look[near].max() >= LEAST and not (yes[near] >= SHARE * look[near]).any()):
                continue  # photos look there and show nothing
            f = F[near]
            back = max(wide) / 10
            while back >= DEEP and not (_level(f, back, -GATE_OFF, GATE_OFF).all() and (np.abs(_rise(f, back + 3) - _rise(f, back)) < 3 * GATE_STEEP).all()):
                back -= 0.5
            if back >= DEEP:
                out.append(["gate", e, side, round(mid - GATE_M / 2, 1), round(mid + GATE_M / 2, 1), round(back, 1)])
    return out


def _rise(f: np.ndarray, out: float) -> np.ndarray:
    """How much higher than the edge of the asphalt the ground is out metres beyond it."""
    H = np.column_stack([np.zeros(len(f)), f[:, RISE:]])
    k = min(int(out / 2), H.shape[1] - 2)
    return H[:, k] + (H[:, k + 1] - H[:, k]) * (out / 2 - k)


def _level(f: np.ndarray, out: float, low: float, high: float) -> np.ndarray:
    """Is the ground there no lower and no higher than this, seen from the road?"""
    r = _rise(f, out)
    return (r > low) & (r < high)


def _split(ok: np.ndarray, a: int, b: int) -> list[tuple[int, int]]:
    """The parts of a..b that are ok."""
    v = np.flatnonzero(np.diff(np.r_[False, ok[a:b + 1], False].astype(int)))
    return [(a + int(p), a + int(q) - 1) for p, q in zip(v[::2], v[1::2])]


def add_fences(level: Path, lidar_dir: Path, *, photos: Path | None = None, log: Callable[[str], None] = print) -> list[list]:
    """The step of roadside.py: write fences.json of a finished level and name it in roads.json."""
    tid = json.loads((level / "meta.json").read_text(encoding="utf-8")).get("id", level.resolve().name)
    try:
        shots = fetch_photos(level, photos or lidar_dir.parent / f"{tid}_photos.json", log)
    except (RuntimeError, ImportError) as err:
        log(f"fences: {err}; by rule alone")
        shots = []
    head = json.loads((level / "roads.json").read_text(encoding="utf-8"))
    edge = json.loads((level / head["edge"]).read_text(encoding="utf-8")) if "edge" in head else {"turnouts": []}
    F = places(level)
    look, yes = seen(F, shots)
    got = find_fences(F, streets(level), look, yes, edge["turnouts"])
    (level / "fences.json").write_text(json.dumps({"v": 1, "fences": got}, separators=(",", ":")) + "\n", encoding="utf-8")
    if head.get("fences") != "fences.json":
        head["fences"] = "fences.json"
        (level / "roads.json").write_text(json.dumps(head, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
    subprocess.run(["node", str(REPO_ROOT / "tools" / "tracks" / "check_build.mjs"), str(level)], check=True)  # the build rules
    for kind in ("wire", "boards", "chain"):
        some = [f[4] - f[3] for f in got if f[0] == kind]
        log(f"fences: {kind:6s} {len(some):3d}, {sum(some):.0f} m")
    log(f"fences: {sum(f[0] == 'gate' for f in got)} gates; photos look at {np.mean(look >= LEAST) * 100:.0f} % of the places")
    return got


def main() -> int:
    """Command line."""
    from microclimate.paths import data_dir

    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("level", type=Path)
    ap.add_argument("--photos", type=Path)
    a = ap.parse_args()
    add_fences(a.level, Path(data_dir()) / "raw" / "tracks" / f"{a.level.resolve().name}_lidar", photos=a.photos)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
