"""Which lines are painted on a level's own road, read from the brightness of the laser's echo.

Paint throws the laser back brighter than asphalt. Along each run the echo is averaged on strips of 5 m by 10 cm; a center line is a bright stripe near
the middle that is not there a metre to either side, an edge line a ridge where the asphalt ends. Known limit:
brightness is all there is, so bright new dashes are taken for a double line. The spacing of dashes does not show in the points, and the edge lines are no
scale for the center line (tried: it made 2.9 km of Mount Hamilton's double line dashed, against the photos). Checked against street photos of three roads
(docs/journal/city/2026-12-28-true-ground.md). Runs on a finished level folder:

    python tools/tracks/paint.py site/v3/game/tracks/<id> [--out FOLDER]

Writes paint.json and names it in roads.json ("paint"): {street: [[from, to, center, edges], ...]}, metres along the street; center 0 none, 1 dashed,
2 double; edges 0 or 1; both -1 where no run goes, which keeps the lines of the street's class. Drawn by site/v3/game/render/roads.js, where streets that are not in it keep the lines their class has.
"""
from __future__ import annotations

import argparse
import json
import sys
import warnings
from pathlib import Path
from typing import Callable

import numpy as np
from scipy import ndimage as nd
from scipy.spatial import cKDTree

ROOT = Path(__file__).resolve().parents[2]
sys.path[:0] = [str(ROOT)]
from tools.tracks.foliage import _read_roads_bin, roads_arrays  # noqa: E402
from tools.tracks.near import level_streets  # noqa: E402
from tools.tracks.near_color import REACH_M, SPACING_M  # noqa: E402
from tools.tracks.pavement import resample, road_points  # noqa: E402

ALONG_M, ACROSS_M = 5.0, 0.1  # one strip
SIDE_M = 6.0
DOUBLE = 0.045        # center stripe over the asphalt beside it (share of the asphalt's brightness): a double solid line at least this
DASHED = 0.012        # a dashed one at least this, over a long stretch
EDGE = 0.045          # ridge at the edge of the asphalt
CENTER_M, DASH_M, EDGE_M = 250.0, 1000.0, 1000.0  # stretches over which each is decided: worn paint is faint
TOWN = 0.3            # as TOWN in site/v3/game/world/edge.js: on a minor street with curbs along this share of its sides, and none but edge lines, the bright strip is the gutter
SHORT_M = 100.0       # no change of paint for less than this


def strips(line: np.ndarray, pts: np.ndarray) -> np.ndarray:
    """Brightness of the ground along a line, by strip and distance to its right, as a share of the asphalt's."""
    q = resample(line, 0.5)[1]
    d, k = cKDTree(q).query(pts[:, :2], distance_upper_bound=SIDE_M)
    ok = np.isfinite(d)
    p, k = pts[ok], k[ok]
    t = np.gradient(q, axis=0)
    t /= np.maximum(np.hypot(*t.T), 1e-9)[:, None]
    lat = ((p[:, :2] - q[k]) * np.column_stack([-t[:, 1], t[:, 0]])[k]).sum(1)
    shape = (int(len(q) * 0.5 / ALONG_M) + 1, int(round(2 * SIDE_M / ACROSS_M)))
    at = (np.minimum((k * 0.5 / ALONG_M).astype(int), shape[0] - 1), np.clip(((lat + SIDE_M) / ACROSS_M).astype(int), 0, shape[1] - 1))
    n, total = np.zeros(shape), np.zeros(shape)
    np.add.at(n, at, 1)
    np.add.at(total, at, p[:, 3])
    n, total = (nd.gaussian_filter(a, (0.7, 0.6)) for a in (n, total))
    m = np.where(n > 0.1, total / np.maximum(n, 1e-6), np.nan)
    x = np.abs(offsets(shape[1]))
    return m / np.nanmedian(m[:, (x > 0.7) & (x < 1.9)], axis=1)[:, None]


def offsets(n: int) -> np.ndarray:
    """Middle of each bin across the road."""
    return (np.arange(n) + 0.5) * ACROSS_M - SIDE_M


def scores(m: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """How much a center line and edge lines stand out, for each strip."""
    x = offsets(m.shape[1])

    def top(c: float) -> np.ndarray:
        return np.nanmax(m[:, np.abs(x - c) < 0.5], axis=1)

    center = top(0.0) - (top(1.15) + top(-1.15)) / 2
    edges = []
    for a in (m, m[:, ::-1]):
        best = np.full(len(a), -np.inf)
        first = int(np.argmax(x > 1.7))
        for i in range(first + 2, first + 22):
            inside, outside = np.nanmean(a[:, i - 5:i - 2], axis=1), np.nanmean(a[:, i + 3:i + 6], axis=1)
            best = np.fmax(best, a[:, i] - np.maximum(inside, outside))
        edges.append(np.where(np.isfinite(best), best, np.nan))
    return center, np.nanmean(edges, axis=0)


def running(v: np.ndarray, metres: float) -> np.ndarray:
    """Median over a stretch around each strip."""
    h = int(metres / ALONG_M / 2)
    return np.array([np.nanmedian(v[max(0, i - h):i + h + 1]) if np.isfinite(v[max(0, i - h):i + h + 1]).any() else 0.0 for i in range(len(v))])


def lines_on(line: np.ndarray, pts: np.ndarray) -> np.ndarray:
    """(center, edges) for each strip along a run."""
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")  # strips without points
        c, e = scores(strips(line, pts))
        near, far = running(c, CENTER_M), running(c, DASH_M)
        edges = (running(e, EDGE_M) >= EDGE).astype(int)
        center = np.where(near >= DOUBLE, 2, np.where((far >= DASHED) & (near >= DASHED / 2), 1, 0))
    out = np.column_stack([center, edges])
    for c in (0, 1):  # a short stretch takes over what comes before it
        cut = np.flatnonzero(np.diff(out[:, c])) + 1
        for a, b in zip(np.r_[0, cut], np.r_[cut, len(out)]):
            if a and (b - a) * ALONG_M < SHORT_M:
                out[a:b, c] = out[a - 1, c]
    return out


def gutters(found: dict[str, list], level: Path) -> None:
    """Take back edge lines that are the concrete beside a town's street. Reads what edge.py found, which ran before."""
    f = level / "edge.json"
    if not f.exists():
        return
    minor, streets, curb = roads_arrays((level / "roads.bin").read_bytes())[1]["edgeClass"], _read_roads_bin(level / "roads.bin")[0], json.loads(f.read_text(encoding="utf-8"))["curbs"]
    listed = (level / "roads.json").exists() and "sidewalks" in json.loads((level / "roads.json").read_text(encoding="utf-8"))
    walk = [sum(w > 0 for w in s["walk"]) for s in level_streets(level) if "pts" in s] if listed else [0] * len(minor)  # sides with a sidewalk: they have a curb, which edge.py leaves out
    for e, parts in found.items():
        long = float(np.hypot(*np.diff(streets[int(e)][0], axis=0).T).sum())
        if minor[int(e)] == 0 and sum(c[3] - c[2] for c in curb if c[0] == int(e)) + walk[int(e)] * long >= TOWN * 2 * long and not any(p[2] > 0 for p in parts):
            for p in parts:
                p[3] = min(p[3], 0)


def rows(t: np.ndarray, v: np.ndarray) -> list[list]:
    """[[from, to, center, edges], ...] of a street without holes. t: metres of its places; v: what is there. Each place stands for the way to the next one, so the last has none."""
    v = v[:-1]
    cut = np.r_[0, np.flatnonzero((np.diff(v, axis=0) != 0).any(1)) + 1, len(v)]
    return [[round(float(t[i]), 1), round(float(t[j]), 1), *map(int, v[i])] for i, j in zip(cut, cut[1:])]


def add_paint(level: Path, lidar_dir: Path, *, out: Path | None = None, log: Callable[[str], None] = print) -> dict:
    """Read the paint on a finished level's runs and write it into the level, or into out."""
    meta = json.loads((level / "meta.json").read_text(encoding="utf-8"))
    runs = [np.asarray(r["poly"], float)[:, [0, 2]] for r in json.loads((level / "routes.json").read_text(encoding="utf-8"))["routes"]]
    pts = road_points(runs, int(str(meta["crs"]).split(":")[-1]), float(meta["x0"]), float(meta["y0"]), lidar_dir, reach=REACH_M, spacing=SPACING_M, cache="near_all.npz", every=True, log=log)
    if pts is None or not len(pts):
        raise RuntimeError("No survey points near this road")
    pts = pts[pts[:, 4] == 2]
    where, what = [], []
    for r in sorted(runs, key=len, reverse=True):
        v = lines_on(r, pts)
        q = resample(r, 0.5)[1]
        k = np.minimum((np.arange(len(q)) * 0.5 / ALONG_M).astype(int), len(v) - 1)
        if where:  # two runs share this road: the longer one has it
            new = cKDTree(np.concatenate(where)).query(q)[0] > 2
            q, k = q[new], k[new]
        where.append(q)
        what.append(v[k])
    tree, what = cKDTree(np.concatenate(where)), np.concatenate(what)
    found: dict[str, list] = {}
    for n, s in enumerate(level_streets(level)):
        if "node" in s or s["tunnel"]:
            continue
        p = np.asarray(s["pts"], float)[:, :2]
        a = np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))]
        t = np.linspace(0, a[-1], max(2, int(a[-1] / ALONG_M) + 1))
        d, k = tree.query(np.column_stack([np.interp(t, a, p[:, c]) for c in (0, 1)]))
        on = d < 2
        if on.sum() * ALONG_M < SHORT_M and on.mean() < 0.8:  # only crosses a run
            continue
        v = np.where(on[:, None], what[k], -1)  # a run may cover only a part of a street
        found[str(n)] = rows(t, v)
    gutters(found, level)
    to = out or level
    (to / "paint.json").write_text(json.dumps(found, separators=(",", ":")), encoding="utf-8")
    head = json.loads((to / "roads.json").read_text(encoding="utf-8"))
    head["paint"] = "paint.json"
    (to / "roads.json").write_text(json.dumps(head, separators=(",", ":")), encoding="utf-8")
    parts = [p for l in found.values() for p in l]
    total = lambda ok: sum(b - a for a, b, c, e in parts if c >= 0 and ok(c, e))  # noqa: E731
    log(f"paint: {total(lambda c, e: True):.0f} m of road, center double {total(lambda c, e: c == 2):.0f} m, dashed {total(lambda c, e: c == 1):.0f} m, none {total(lambda c, e: c == 0):.0f} m; edge lines on {total(lambda c, e: e == 1):.0f} m")
    return found


def main(argv: list[str] | None = None) -> int:
    """Command line."""
    from microclimate.paths import data_dir

    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("level", type=Path, help="folder of a built level")
    ap.add_argument("--out", type=Path, help="write there instead of changing the level")
    a = ap.parse_args(argv)
    tid = json.loads((a.level / "meta.json").read_text(encoding="utf-8"))["id"]
    add_paint(a.level, Path(data_dir()) / "raw" / "tracks" / f"{tid}_lidar", out=a.out)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
