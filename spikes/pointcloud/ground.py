"""Spike: the game's streets and ground again, by its own builder (tools/game/build_roads.py), on the heights of the laser. Same streets, same routes; other heights.

  DEATHFOG_DATA=<data folder> <the project's own python> spikes/pointcloud/ground.py <run>      -> data/spikes/pointcloud/game/ground/ (roads.bin, terrain_*.bin, ...)

Widths: where a building of the laser city stands close, the builder makes the street narrower, as it does with today's buildings (walls.raw of to_game.mjs).
Crossings: the ground gives way to a freeway in a cut, and a street under a freeway's bridge lies at least ROOM below it, eased in by the builder's own smoothing.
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
DEEP = 12.0              # m: under more ground than this a freeway is in a tunnel, and the hill stays
HIDDEN = 8.0             # m round a deck where the ground model still shows its bank
ROOM = 5.0               # m from a street up to the freeway bridge over it: 4.3 m for a truck, and the bridge itself


def spread(w, beyond=0.):
    """Points all over a ribbon of decks.py, about 2 m apart -> [east, north, height]"""
    s = np.array(w["s"], float); t = np.r_[0, np.cumsum(np.hypot(*np.diff(s[:, :2], axis=0).T))]; at = np.linspace(0, t[-1], max(2, int(t[-1] / 2) + 1)); d = np.gradient(s[:, :2], axis=0); d /= np.maximum(np.hypot(*d.T), 1e-9)[:, None]
    c, l, r, tilt, nx, ny = (np.column_stack([np.interp(at, t, s[:, k]) for k in range(3)]), *(np.interp(at, t, v) for v in (s[:, 3], s[:, 4], s[:, 5], -d[:, 1], d[:, 0])))
    return np.concatenate([np.column_stack([c[:, 0] + nx * o, c[:, 1] + ny * o, c[:, 2] + tilt * o]) for f in np.linspace(0, 1, max(3, int(np.max(r - l) / 2) + 1)) for o in [l - beyond + (r - l + 2 * beyond) * f]])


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
    P = np.concatenate(P); P = P[np.isfinite(P).all(1)]; tree = cKDTree(P[:, :2]); used = [0, 0, 0, 0]; fit, press = R.fit_pads, B.press_terrain
    free = [w for w in json.loads((data / "decks.json").read_text()) if w["kind"].startswith("motorway") and len(w["s"]) > 1]; above = [spread(w) for w in free]; crossed = shapely.STRtree([shapely.LineString(np.array(w["s"])[:, :2]) for w in free])
    ground = np.concatenate([spread(w, 2.) for w in json.loads((data / "freeways.json").read_text()) if len(w["s"]) > 1]); ground = np.column_stack([ground[:, 0], -ground[:, 1], ground[:, 2]])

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
        over = [] if e["flags"] & 2 else [k for k in crossed.query(shapely.LineString(np.column_stack([e["xy"][:, 0], -e["xy"][:, 1]])), predicate="intersects")]
        if over:
            Q = np.concatenate([above[k] for k in over]); near = cKDTree(Q[:, :2])
            seen_fn = t_fn
            def t_fn(p):
                """No laser reaches the ground under a deck: what the ground model shows there is the freeway's bank carried across. The street runs on straight from one side to the other."""
                y = seen_fn(p); d, k = near.query(np.column_stack([p[:, 0], -p[:, 1]])); hid = (d < HIDDEN) & (abs(Q[k, 2] - y - 6) < 9); s = np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))]
                return np.minimum(y, np.interp(s, s[~hid], y[~hid])) if hid.any() and (~hid).sum() > 1 else y
            def lid(p): d, k = near.query(np.column_stack([p[:, 0], -p[:, 1]])); room = Q[k, 2] - t_fn(p); return np.where((d < 5) & (room > 1) & (room < 12), Q[k, 2] - ROOM, np.inf)  # closer than 1 m the two meet: a ramp comes down here
            got = line(e, La, Ra, Rb, pa, pb, t_fn, bump); press_by = 0.; at = R.at_arc(e["xy"], e["arc"], got[0]); top = lid(at)
            for _ in range(6):  # the builder smooths what it is given, so ask for a little more each time until the street really lies that low
                over = got[1] - top; over = np.where(np.isfinite(over), np.maximum(over, 0), 0)
                if over[1:-1].max(initial=0) < .1: break
                press_by = press_by + nd.maximum_filter1d(over, 3); got = line(e, La, Ra, Rb, pa, pb, lambda p: t_fn(p) - press_by, bump); used[3] += _ == 0
            return got
        return line(e, La, Ra, Rb, pa, pb, t_fn, bump)

    def dig(h, x0, z0, cell, streets):
        """The ground lies under the streets, as the builder does it, and then under the freeways: no corner goes deeper than the freeway beside it."""
        f, bad, tot = press(h, x0, z0, cell, streets); nz, nx = f.shape; fx, fz = (ground[:, 0] - x0) / cell, (ground[:, 1] - z0) / cell; ok = (fx >= 0) & (fz >= 0) & (fx < nx - 1) & (fz < nz - 1)
        fx, fz, y = fx[ok], fz[ok], ground[ok, 2] - B.UNDER_M; i, j = fx.astype(int), fz.astype(int); u, v = fx - i, fz - j; lo = u + v <= 1; f = f.ravel()
        idx = np.stack([np.where(lo, j * nx + i, (j + 1) * nx + i + 1), j * nx + i + 1, (j + 1) * nx + i]); w = np.stack([np.where(lo, 1 - u - v, u + v - 1), np.where(lo, u, 1 - v), np.where(lo, v, 1 - u)]); cut = (f[idx] * w).sum(0) - y < DEEP; idx, w, y = idx[:, cut], w[:, cut], y[cut]; least = np.full(len(f), np.inf)
        for k in range(3): np.minimum.at(least, idx[k], y)
        for step in range(40):
            over = (f[idx] * w).sum(0) - y; bad = over > .004
            if not bad.any(): break
            for k in range(3): np.minimum.at(f, idx[k, bad], np.maximum(np.minimum(f[idx[k, bad]], least[idx[k, bad]]) if step > 30 else f[idx[k, bad]] - over[bad] * w[k, bad] / (w[:, bad] ** 2).sum(0), np.minimum(f[idx[k, bad]], least[idx[k, bad]])))
        return f.reshape(nz, nx), int(((f[idx] * w).sum(0) - y > B.UNDER_M).sum()), tot

    work = "game" + (f"-{os.environ['LASER_VARIANT']}" if os.environ.get("LASER_VARIANT") else ""); F = np.fromfile(data / work / "walls.raw", "<f4").reshape(-1, 6).astype(float); x, z, c, s, w, h = F.T; widths, curbs = B.fit_widths, B.real_widths
    walls = shapely.polygons(np.stack([np.column_stack([x + u * w * c + v * h * s, z - u * w * s + v * h * c]) for u, v in ((-1, -1), (1, -1), (1, 1), (-1, 1))], 1))

    out = data / work / "ground"; B.fit_widths = lambda edges, today, **k: widths(edges, walls, **k); B.real_widths = lambda edges, pos, path, today, box=None: curbs(edges, pos, path, walls, box); B.make_dem_sampler, np.load, R.profile, R.fit_pads, B.press_terrain, sys.argv = make, land, profile, fit_pads, dig, ["build_roads.py", "--out", str(out)]
    B.main(); print("bridge profiles from measured decks:", used[0], "of", used[1], "| junctions at bridge ends set by the deck:", used[2], "| streets lowered under a freeway bridge:", used[3])


if __name__ == "__main__": main(sys.argv[1])
