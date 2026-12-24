"""Spike: the game's streets and ground again, by its own builder (tools/game/build_roads.py), on the heights of the laser. Same streets, same routes; other heights.

  DEATHFOG_DATA=<data folder> <the project's own python> spikes/pointcloud/ground.py <run>      -> data/spikes/pointcloud/game/ground/ (roads.bin, terrain_*.bin, ...)

Widths: where a building of the laser city stands close, the builder makes the street narrower, as it does with today's buildings (walls.raw of to_game.mjs).
On the ground: the 10 m ground grid of a city run. Near the edge of the scan it fades into the elevation map the game uses today. Bridges: the measured decks (decks.py).
"""
import json
import os
import sys
from pathlib import Path

import numpy as np
import shapely
from scipy import ndimage as nd
from scipy.spatial import cKDTree

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE.parents[1] / "tools" / "game"), str(HERE.parents[1])]
import build_roads as B  # noqa: E402
import roadshape as R  # noqa: E402

FADE, SEA = 12, .3      # cells of 10 m over which laser and map mix at the edge of the scan; below this the laser saw water


def grid(run, data):
    """Ground heights every 10 m, [east, north], NaN where the scan has none."""
    G = np.full((1912, 1912), np.nan)
    for f in (data / "city" / run).glob("*_*.json"):
        d = json.loads(f.read_text()); i, j = int(d["box"][0] // 10), int(d["box"][1] // 10); g = np.array(d["ground"]) / 10
        if i >= 0 and j >= 0: g = g[:G.shape[0] - i, :G.shape[1] - j]; G[i:i + g.shape[0], j:j + g.shape[1]] = g
    G[G < SEA] = np.nan; return G


def main(run):
    data = Path(B.data_dir()) / "spikes" / "pointcloud"; G = grid(run, data); have = np.isfinite(G); H = np.where(have, G, 0); mix = np.clip(nd.distance_transform_edt(nd.binary_closing(have, iterations=3) | have) / FADE, 0, 1) * have
    old_sampler, load, line = B.make_dem_sampler, np.load, R.profile

    def make(path):
        base = old_sampler(path)
        def sample(x, y):
            i, j = (np.clip((np.asarray(v, float) - o) / 10, 0, n - 1.001) for v, o, n in ((x, B.X0, G.shape[0]), (y, B.Y0, G.shape[1]))); p, q = i.astype(int), j.astype(int); u, v = i - p, j - q
            at = lambda M: (M[p, q] * (1 - u) + M[p + 1, q] * u) * (1 - v) + (M[p, q + 1] * (1 - u) + M[p + 1, q + 1] * u) * v
            w = np.where(np.minimum(np.minimum(have[p, q], have[p + 1, q]), np.minimum(have[p, q + 1], have[p + 1, q + 1])), at(mix), 0); return at(H) * w + base(x, y) * (1 - w)
        return sample

    def land(path, *a, **k):     # the 20 m ground of the whole city, which the builder presses under the streets
        t = load(path, *a, **k)
        if "terrain_20m" not in str(path): return t
        t = t.astype(float); n = min(t.shape[0], 956), min(t.shape[1], 956); s = np.s_[:n[0], :n[1]]; w = (mix[::2, ::2][s]) * (t[s] > .5); t[s] = H[::2, ::2][s] * w + t[s] * (1 - w); return t

    P = []
    for w in json.loads((data / "decks.json").read_text()):
        if w["kind"].startswith("motorway") or w["kind"] in ("footway", "cycleway", "path", "steps", "pedestrian"): continue     # a freeway above a street bridge is not its deck
        s = np.array(w["s"]); t = np.r_[0, np.cumsum(np.hypot(*np.diff(s[:, :2], axis=0).T))]; at = np.linspace(0, t[-1], max(2, int(t[-1] / 2) + 1)); P.append(np.column_stack([np.interp(at, t, s[:, k]) for k in range(3)]))
    P = np.concatenate(P); P = P[np.isfinite(P).all(1)]; tree = cKDTree(P[:, :2]); used = [0, 0, 0]; fit = R.fit_pads

    def fit_pads(edges, pos, rad, grp, arms, dem):
        """A junction at the end of a bridge lies as high as the measured deck there, not as the mix of dam and low ground around it."""
        planes = fit(edges, pos, rad, grp, arms, dem); by = {}
        for e in edges:
            if not e["flags"] & 1: continue
            for n in (e["a"], e["b"]):
                x, z = pos[n]; d, k = tree.query([x, -z]); pl = planes[grp[n]]
                if d < 6 and (pl is None or abs(P[k, 2] - R.plane_y(pl, x, z)) < 7): by.setdefault(grp[n], {})[n] = (x, z, P[k, 2])
        for g, m in by.items():
            v = np.array(list(m.values())); used[2] += 1
            if planes[g] is None: planes[g] = np.array([*v.mean(0), 0., 0.])
            else: planes[g][2] += np.mean([y - R.plane_y(planes[g], x, z) for x, z, y in v])
        return planes


    def profile(e, La, Ra, Rb, pa, pb, t_fn, bump=None):
        """A bridge follows its measured deck instead of a straight line between its ends."""
        if e["flags"] & 1:
            ends = np.array([R.plane_y(p, *e["xy"][k]) for p, k in ((pa, 0), (pb, -1))]); arc = e["arc"]; used[1] += 1
            def deck(p):
                k = np.array([min((c for c in q if abs(P[c, 2] - ends.mean()) < 15), key=lambda c: np.hypot(P[c, 0] - x, P[c, 1] + z), default=-1) for q, (x, z) in zip(tree.query_ball_point(np.column_stack([p[:, 0], -p[:, 1]]), 7.), p)]); ok = k >= 0; s = np.linspace(arc[0], arc[-1], len(p))
                if not ok.any(): return np.interp(s, [arc[0], arc[-1]], ends)
                return np.interp(s, np.r_[arc[0] - 1e-6, s[ok], arc[-1] + 1e-6], np.r_[P[k[ok][0], 2] if ok[0] else ends[0], P[k[ok], 2], P[k[ok][-1], 2] if ok[-1] else ends[1]])
            used[0] += 1; return line({**e, "flags": e["flags"] & ~1}, La, Ra, Rb, pa, pb, deck, bump)
        return line(e, La, Ra, Rb, pa, pb, t_fn, bump)

    work = "game" + (f"-{os.environ['LASER_VARIANT']}" if os.environ.get("LASER_VARIANT") else ""); F = np.fromfile(data / work / "walls.raw", "<f4").reshape(-1, 6).astype(float); x, z, c, s, w, h = F.T; widths = B.fit_widths
    walls = shapely.polygons(np.stack([np.column_stack([x + u * w * c + v * h * s, z - u * w * s + v * h * c]) for u, v in ((-1, -1), (1, -1), (1, 1), (-1, 1))], 1))

    out = data / work / "ground"; B.fit_widths = lambda edges, today, **k: widths(edges, walls, **k); B.make_dem_sampler, np.load, R.profile, R.fit_pads, sys.argv = make, land, profile, fit_pads, ["build_roads.py", "--out", str(out)]
    B.main(); print("bridge profiles from measured decks:", used[0], "of", used[1], "| junctions at bridge ends set by the deck:", used[2])


if __name__ == "__main__": main(sys.argv[1])
