"""Low walls and concrete barriers beside a level's own road, found in the laser survey.

Along each run the points are looked at in strips across the road: a barrier is a narrow ridge, 0.35 to 1.25 m high, that stands beside flat
asphalt, falls away behind, keeps its height from one half metre to the next and throws the laser back brighter than plants do. Checked against
street photos of lower Tuna Canyon (docs/journal/city/2026-12-28-true-ground.md). Runs on a finished level folder:

    python tools/tracks/barriers.py site/v3/game/tracks/<id> [--out FOLDER]

Writes barriers.json and names it in roads.json ("barriers"); drawn by site/v3/game/render/barriers.js, which also leaves out the steel rail there.
"""
from __future__ import annotations

import argparse
import json
import sys
import warnings
from pathlib import Path
from typing import Callable

import numpy as np
from scipy.signal import medfilt
from scipy.spatial import cKDTree

ROOT = Path(__file__).resolve().parents[2]
sys.path[:0] = [str(ROOT)]
from tools.tracks.near import level_streets  # noqa: E402
from tools.tracks.near_color import REACH_M, SPACING_M  # noqa: E402
from tools.tracks.pavement import road_points  # noqa: E402

STEP_M = 0.5          # places along the run
BIN_M = 0.15          # and across it
MARGIN = 14           # bins kept on the other side of the middle
SIDE_M = 8.0          # looked at to each side
LOW_M, HIGH_M = 0.35, 1.25
WIDE_M = 0.95         # nothing wider is a barrier
LENGTH_M = 8.0        # nothing shorter
GAP_M = 3.0           # a hole up to here is bridged
BRIGHT = 1.05         # echo of its top against the asphalt's median: concrete and stone 1.1 to 1.25, steel rail 1.0, plants 0.6 to 1.0
JITTER_M = 0.09       # most change of height from one place to the next (median)
WHITE = 1.18          # higher ones: white concrete barriers are brighter than this, tan parapets are not
STONE_M = 0.62        # up to this height it is one of the old stone walls
CLEAR_M = 0.35        # it stands at least this far outside the game's asphalt, which is wider than some real roads


def ridges(top: np.ndarray, low: np.ndarray) -> list[tuple[int, float, float, float]]:
    """Heights per place and per bin away from the road's middle -> (place, distance, height, width) of the highest ridge at each place."""
    out = []
    for y in range(len(top)):
        t, b, best = top[y], low[y], None
        for e in range(MARGIN - 8, MARGIN + 44):
            if not np.isfinite(t[e]):
                continue
            inner, flat = b[max(0, e - 14):e - 4], t[max(0, e - 14):e - 5]
            if np.isfinite(inner).sum() < 5 or np.isfinite(flat).sum() < 5:
                continue
            road = np.nanmedian(inner)
            rise = t[e] - road
            behind = b[e + 3:e + 9]
            if not LOW_M < rise < HIGH_M or np.nanmax(np.abs(flat - road)) > 0.28 or t[e] < np.nanmax(t[max(0, e - 2):e + 3]) - 1e-6:
                continue
            if np.isfinite(behind).sum() < 2 or t[e] - np.nanmin(behind) < 0.45 or not np.isfinite(t[e + 3:e + 9]).any() or t[e] - np.nanmedian(t[e + 3:e + 9]) < 0.25:
                continue
            wide = (t[max(0, e - 5):e + 6] > road + rise * 0.6).sum() * BIN_M
            if wide <= WIDE_M and (best is None or rise > best[2]):
                best = (y, (e - MARGIN + 0.5) * BIN_M, float(rise), float(wide))
        if best:
            out.append(best)
    return out


def find_barriers(line: np.ndarray, pts: np.ndarray) -> list[dict]:
    """line: x, z, height every STEP_M; pts: x, z, height, brightness, class. -> dicts of kind, side, first and last place, distance per place, height, width."""
    tan = np.gradient(line[:, :2], axis=0)
    tan /= np.maximum(np.hypot(*tan.T), 1e-9)[:, None]
    dist, k = cKDTree(line[:, :2]).query(pts[:, :2], distance_upper_bound=SIDE_M + 1)
    near = np.isfinite(dist)
    p, k = pts[near], k[near]
    lat = -(p[:, 0] - line[k, 0]) * tan[k, 1] + (p[:, 1] - line[k, 1]) * tan[k, 0]
    h = p[:, 2] - line[k, 2]
    road = (np.abs(lat) < 1.5) & (np.abs(h) < 0.12)
    asphalt = float(np.median(p[road, 3])) if road.any() else 1.0
    n, nb = len(line), int(round(2 * SIDE_M / BIN_M)) + 1
    found = []
    for side in (-1, 1):
        a = lat * side
        b = np.floor(a / BIN_M).astype(int) + MARGIN
        m = (b >= 0) & (b < nb) & (h > -4) & (h < 1.6)
        top, low = np.full((n, nb), -np.inf), np.full((n, nb), np.inf)
        np.maximum.at(top, (k[m], b[m]), h[m])
        np.minimum.at(low, (k[m], b[m]), h[m])
        for g in (top, low):
            g[~np.isfinite(g)] = np.nan
        with warnings.catch_warnings():
            warnings.simplefilter("ignore")
            top, low = (np.nanmedian(np.stack([np.pad(g, ((2, 2), (0, 0)), constant_values=np.nan)[s:s + n] for s in range(5)]), 0) for g in (top, low))
            R = ridges(top, low)
        runs, cur = [], []
        for r in R:
            if cur and (r[0] - cur[-1][0] > GAP_M / STEP_M or abs(r[1] - cur[-1][1]) > 0.5 + 0.12 * (r[0] - cur[-1][0])):
                runs.append(np.array(cur))
                cur = []
            cur.append(r)
        if cur:
            runs.append(np.array(cur))
        for r in runs:
            y0, y1 = int(r[0, 0]), int(r[-1, 0])
            if (y1 - y0) * STEP_M < LENGTH_M or len(r) / (y1 - y0 + 1) < 0.55:
                continue
            at = np.arange(y0, y1 + 1)
            d, height = np.interp(at, r[:, 0], medfilt(r[:, 1], 5)), np.interp(at, r[:, 0], medfilt(r[:, 2], 5))
            m = (k >= y0) & (k <= y1)
            q = k[m] - y0
            crest = (np.abs(a[m] - d[q]) < 0.3) & (h[m] > 0.6 * height[q]) & (h[m] < height[q] + 0.2)
            bright = float(np.median(p[m, 3][crest])) / asphalt if crest.any() else 0.0
            if np.median(d) < 0:
                continue  # beyond the middle: found again from the other side
            if bright < BRIGHT or np.median(np.abs(np.diff(r[:, 2]))) > JITTER_M:
                continue
            H, W = float(np.median(height)), float(np.median(r[:, 3]))
            found.append({"kind": "stone" if H < STONE_M else "krail" if bright > WHITE else "parapet", "side": side, "at": (y0, y1), "d": d, "h": H, "w": W, "bright": bright})
    return found


def beside_streets(xz: np.ndarray, out: np.ndarray, streets: list[dict]) -> tuple[np.ndarray, np.ndarray]:
    """Move points out of the game's asphalt along `out`. -> (points, height of the nearest street's edge)."""
    S = [s for s in streets if "pts" in s and not s["tunnel"]]
    q = [np.asarray(s["pts"], float) for s in S]
    lines = [np.column_stack([np.interp(t, a, p[:, c]) for c in range(4)]) for p in q for a in [np.r_[0, np.cumsum(np.hypot(*np.diff(p[:, :2], axis=0).T))]] for t in [np.linspace(0, a[-1], max(2, int(a[-1] / 0.4)))]]
    P, hw = np.concatenate(lines), np.concatenate([np.full(len(v), s["hw"]) for v, s in zip(lines, S)])
    tan = np.concatenate([np.gradient(v[:, :2], axis=0) for v in lines])
    tan /= np.maximum(np.hypot(*tan.T), 1e-9)[:, None]
    tree, xz = cKDTree(P[:, :2]), xz.copy()
    for _ in range(4):
        d, k = tree.query(xz)
        xz += out * np.maximum(hw[k] + CLEAR_M - d, 0)[:, None]
    d, k = tree.query(xz)
    side = (xz[:, 0] - P[k, 0]) * -tan[k, 1] + (xz[:, 1] - P[k, 1]) * tan[k, 0]
    return xz, P[k, 2] + np.clip(side, -hw[k], hw[k]) * P[k, 3]


def even(xz: np.ndarray, base: np.ndarray, away: np.ndarray, step: float = 1.5) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """The same line with points `step` apart and `away` square to it. Pushed to the inside of a bend, its points crowd together or even turn back."""
    keep = [0]
    ahead = np.gradient(xz, axis=0)
    way = np.column_stack([away[:, 1], -away[:, 0]])
    way *= np.sign((way * ahead).sum()) or 1.0
    for i in range(1, len(xz)):
        d = xz[i] - xz[keep[-1]]
        if np.hypot(*d) >= 0.5 and d @ way[i] > 0:
            keep.append(i)
    p, y = xz[keep], base[keep]
    a = np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))]
    t = np.linspace(0, a[-1], max(2, int(round(a[-1] / step)) + 1))
    p = np.column_stack([np.interp(t, a, p[:, 0]), np.interp(t, a, p[:, 1])])
    p[1:-1] = (p[:-2] + 2 * p[1:-1] + p[2:]) / 4
    tan = np.gradient(p, axis=0)
    out = np.column_stack([-tan[:, 1], tan[:, 0]]) / np.maximum(np.hypot(*tan.T), 1e-9)[:, None]
    return p, np.interp(t, a, y), out * (1.0 if (out.mean(0) @ away.mean(0)) > 0 else -1.0)


def add_barriers(level: Path, lidar_dir: Path, *, out: Path | None = None, log: Callable[[str], None] = print) -> list[dict]:
    """Find the barriers beside a finished level's runs and write them into it, or into out."""
    meta = json.loads((level / "meta.json").read_text(encoding="utf-8"))
    polys = [np.asarray(r["poly"], float) for r in json.loads((level / "routes.json").read_text(encoding="utf-8"))["routes"]]
    pts = road_points([p[:, [0, 2]] for p in polys], int(str(meta["crs"]).split(":")[-1]), float(meta["x0"]), float(meta["y0"]), lidar_dir, reach=REACH_M, spacing=SPACING_M, cache="near_all.npz", every=True, log=log)
    if pts is None or not len(pts):
        raise RuntimeError("No survey points near this road")
    streets, all_, seen = level_streets(level), [], None
    for p in sorted(polys, key=len, reverse=True):
        a = np.r_[0, np.cumsum(np.hypot(*np.diff(p[:, [0, 2]], axis=0).T))]
        t = np.arange(0, a[-1], STEP_M)
        line = np.column_stack([np.interp(t, a, p[:, c]) for c in (0, 2, 1)])
        for b in find_barriers(line, pts):
            y = np.arange(b["at"][0], b["at"][1] + 1)
            tan = np.gradient(line[:, :2], axis=0)[y]
            tan /= np.maximum(np.hypot(*tan.T), 1e-9)[:, None]
            away = np.column_stack([-tan[:, 1], tan[:, 0]]) * b["side"]
            xz = line[y, :2] + away * b["d"][:, None]
            if seen is not None and np.median(seen.query(line[y, :2])[0]) < 2:
                continue  # two runs share this road
            if all_ and np.median(cKDTree(np.concatenate([q["real"] for q in all_])).query(xz)[0]) < 1.5:
                continue  # a barrier in the middle of the road is found from both sides
            real = xz
            xz, base = beside_streets(xz, away, streets)
            xz, base, away = even(xz, base, away)
            if np.hypot(*np.diff(xz, axis=0).T).sum() < LENGTH_M / 2:
                continue
            all_.append({"kind": b["kind"], "h": round(b["h"], 2), "w": round(b["w"], 2), "pts": np.round(np.column_stack([xz, base]), 2).tolist(), "out": np.round(away, 3).tolist(), "real": real})
            log(f"  {b['kind']:8s} {t[y[0]]:6.0f} to {t[y[-1]]:6.0f} m, {'right' if b['side'] > 0 else 'left':5s} {np.median(b['d']):.1f} m from the middle, {b['h']:.2f} m high, brightness {b['bright']:.2f}")
        seen = cKDTree(line[:, :2])
    for b in all_:
        del b["real"]
    to = out or level
    (to / "barriers.json").write_text(json.dumps(all_, separators=(",", ":")), encoding="utf-8")
    head = json.loads((to / "roads.json").read_text(encoding="utf-8"))
    head["barriers"] = "barriers.json"
    (to / "roads.json").write_text(json.dumps(head, separators=(",", ":")), encoding="utf-8")
    log(f"barriers: {len(all_)}")
    return all_


def main(argv: list[str] | None = None) -> int:
    """Command line."""
    from microclimate.paths import data_dir

    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("level", type=Path, help="folder of a built level")
    ap.add_argument("--out", type=Path, help="write there instead of changing the level")
    a = ap.parse_args(argv)
    tid = json.loads((a.level / "meta.json").read_text(encoding="utf-8"))["id"]
    add_barriers(a.level, Path(data_dir()) / "raw" / "tracks" / f"{tid}_lidar", out=a.out)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
