"""Spike: today's streets again, by their own builder (tools/game/build_roads.py), with real widths (tools/game/curbs.py). Heights, bridges and
junction tilts are taken from the city as it is, so only the widths differ, and no laser data is needed. Called by widths.mjs, which saves what this reads.

  DEATHFOG_DATA=<folder with raw/ and grids/> python spikes/pointcloud/widths.py <work folder> [x0,z0,x1,z1] [--smooth] [--heights <file of street_heights.py>]      <work>/was/ -> <work>/now/
"""
import json
import struct
import sys
from pathlib import Path

import numpy as np
import shapely
from scipy.spatial import cKDTree

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE.parents[1] / "tools" / "game"), str(HERE.parents[1])]
import build_roads as B  # noqa: E402
import roadshape as R  # noqa: E402

TYPES = {"i4": "<i4", "u4": "<u4", "u2": "<u2", "i2": "<i2", "u1": "u1", "i1": "i1"}


def read_roads(path):
    """roads.bin -> its arrays by name, and the x, z, y, bank of every street."""
    b = path.read_bytes(); n = struct.unpack_from("<I", b, 4)[0]; h = json.loads(b[8:8 + n])
    A = {k: np.frombuffer(b, TYPES[t], c, 8 + n + o) for k, t, o, c in h["arrays"]}; P, d, q = [], 0, 0; N = np.column_stack([A["nodeX"], A["nodeZ"], A["nodeY"]]).astype(int)
    for a, c in zip(A["edgeA"], A["edgePts"].astype(int)):
        s = np.column_stack([A[k][d:d + c - 1] for k in ("dx", "dz", "dy")]).astype(int); xyz = np.vstack([N[a], N[a] + np.cumsum(s, axis=0)]) * [h["xzQ"], h["xzQ"], h["yQ"]]
        P.append(np.column_stack([xyz, A["bank"][q:q + c] * h["bankQ"]])); d += c - 1; q += c
    return A, P


def read_terrain(path):
    b = path.read_bytes(); _, nx, nz, x0, z0, cell = struct.unpack_from("<4sIIfff", b); d = np.frombuffer(b, "<i2", nx * nz, 24).reshape(nz, nx).astype(int); d = d.copy(); d[:, 0] = np.cumsum(d[:, 0])
    return np.cumsum(d, axis=1) / 100


def wall_boxes(path):
    """walls.raw of widths.mjs -> the numbers of the building parts, and their outlines (scene metres)."""
    n, x, z, c, s, a, b = np.fromfile(path, "<f4").reshape(-1, 7).astype(float).T
    return n.astype(int), shapely.polygons(np.stack([np.column_stack([x + u * a * c + v * b * s, z - u * a * s + v * b * c]) for u, v in ((-1, -1), (1, -1), (1, 1), (-1, 1))], 1))


KEEP, SPOT, RAMP, SHIFT = .3, 4., 14., 2.   # m between a kerb and a wall; length looked at together; over which a street bends; furthest it does


def give_way(edges, hard, log=print):
    """Where a real wall stands in a street, the street goes round it, up to SHIFT, and is narrower for what is left. hard: outlines of those parts."""
    if not len(hard): return
    tree, moved, thin = shapely.STRtree(hard), 0, 0
    for e in edges:
        if not e.get("curb") or e.get("keep"): continue
        line = shapely.LineString(e["xy"]); hit = tree.query(line, predicate="dwithin", distance=e["w"] / 2 + KEEP); L = line.length
        if not len(hit) or L < 8: continue
        q = np.vstack([shapely.get_coordinates(shapely.segmentize(hard[i], .5)) for i in hit]); s = shapely.line_locate_point(line, shapely.points(q)); arc = R.arc_len(e["xy"]); f, t = R.at_arc(e["xy"], arc, s), R.at_arc(e["xy"], arc, np.minimum(s + .5, L)) - R.at_arc(e["xy"], arc, np.maximum(s - .5, 0))
        t /= np.maximum(np.hypot(*t.T), 1e-9)[:, None]; lat = (q - f)[:, 1] * t[:, 0] - (q - f)[:, 0] * t[:, 1]; far = np.hypot(*(q - f).T); on = (np.abs(np.abs(lat) - far) < .3) & (far < 14); s, lat = s[on], lat[on]
        n = max(1, int(np.ceil(L / SPOT))); k = np.minimum((s / L * n).astype(int), n - 1); mid = (np.arange(n) + .5) * L / n; right, left = np.full(n, 99.), np.full(n, 99.)
        for j in np.unique(k):      # a wall across the middle belongs to the side it is mostly on
            a = lat[k == j]; side = right if a.sum() > 0 else left; a = a if a.sum() > 0 else -a; side[j] = max(0., a.min())
        most = np.minimum(SHIFT, .2 * np.minimum(mid, L - mid)); hw = e["w"] / 2; least = max(2.3, 1.35 * (e["lf"] + e["lb"]))
        while hw > least and (np.minimum(right, 99) + np.minimum(left, 99) < 2 * (hw + KEEP)).any() | (hw + KEEP - np.minimum(right, left) > most).any(): hw -= .1
        go = np.where(right < hw + KEEP, right - hw - KEEP, 0.) + np.where(left < hw + KEEP, hw + KEEP - left, 0.); go = np.clip(go, -most, most)
        if hw < e["w"] / 2 - .05: thin += 1; e["w"] = float(2 * hw)
        if np.abs(go).max() < .05: continue
        x = np.linspace(0, L, max(3, int(L / 3) + 1)); d = np.abs(x[:, None] - mid); w = np.cos(np.clip(d / RAMP, 0, 1) * np.pi / 2) ** 2; up, down = (w * np.maximum(go, 0)).max(1), (w * np.maximum(-go, 0)).max(1); off = (up - down) * np.minimum(1, np.minimum(x, L - x) / 6)
        p = R.at_arc(e["xy"], arc, x); t = R.at_arc(e["xy"], arc, np.minimum(x + .5, L)) - R.at_arc(e["xy"], arc, np.maximum(x - .5, 0)); t /= np.maximum(np.hypot(*t.T), 1e-9)[:, None]; e["xy"] = p + np.column_stack([-t[:, 1], t[:, 0]]) * off[:, None]; moved += 1
    log(f"streets that go round a wall: {moved}, narrower for one: {thin}")


STEP = .3                       # m between two parts of one street that meet where it bends


def no_steps(edges, height, today, log=print):
    """On a tight bend a wide street reaches itself, higher up or further down the hill. It is only as wide as leaves no step there, but not narrower than today. height(e, share of its length), today(e): half its width."""
    n = 0
    for e in edges:
        if not e.get("curb") or e.get("keep"): continue
        line = shapely.LineString(e["xy"]); L = line.length; hw = first = e["w"] / 2; least = today(e)
        if L < 8 or hw <= least: continue
        x = np.linspace(0, L, max(3, int(L) + 1)); arc = R.arc_len(e["xy"]); p = R.at_arc(e["xy"], arc, x); t = R.at_arc(e["xy"], arc, np.minimum(x + .5, L)) - R.at_arc(e["xy"], arc, np.maximum(x - .5, 0)); t /= np.maximum(np.hypot(*t.T), 1e-9)[:, None]; side = np.column_stack([-t[:, 1], t[:, 0]]); z = height(e, x / L)
        while hw > least and max(np.abs(height(e, shapely.line_locate_point(line, shapely.points(p + k * hw * side)) / L) - z).max() for k in (-1, 1)) > STEP: hw = max(least, hw - .2)
        if hw < first: e["w"] = float(2 * hw); n += 1
    log(f"streets kept narrower on a tight bend: {n}")


EDGE, STEP_M, EASE_M, TILT = 60., 1.5, 3., .18     # m over which measured heights begin inside their box; between two heights of a street; over which its slope is eased; steepest junction there
FAR = 5.     # m; where the survey's ground lies further from today's street, it is another level


def measured(path):
    """Heights of street_heights.py (a file, one box) or of city_points.py (a folder, the whole city) -> laser(x, z): height (nan: not seen) and how much it counts, 0 on the edge of the box and outside."""
    if Path(path).is_dir():     # city_points.py: the whole city
        from city_points import Ground
        all_of_it = Ground(path); return lambda x, z: (all_of_it.at(x, z), np.ones(np.broadcast(x, z).shape))
    f = np.load(path); G, box, c = f["heights"].astype(float), f["box"], float(f["cell"]); h, w = G.shape

    def laser(x, z):
        x, z = np.asarray(x, float), np.asarray(z, float); u, v = np.clip((x - box[0]) / c - .5, 0, w - 1.001), np.clip((z - box[1]) / c - .5, 0, h - 1.001); i, j = u.astype(int), v.astype(int); u, v = u - i, v - j
        y = (G[j, i] * (1 - u) + G[j, i + 1] * u) * (1 - v) + (G[j + 1, i] * (1 - u) + G[j + 1, i + 1] * u) * v; k = np.clip(np.minimum.reduce([x - box[0], box[2] - x, z - box[1], box[3] - z]) / EDGE, 0, 1); return y, k * k * (3 - 2 * k)
    return laser


def main(work, box, smooth=False, heights=None):
    """smooth: every bend of the city as wide as it can be without leaving its place (round_bends, off). heights: file of street_heights.py, for streets on the survey itself."""
    laser = measured(heights) if heights else None
    was, now = work / "was", work / "now"; A, pts = read_roads(was / "roads.bin"); nx = A["nodeX"] * .01; nz = A["nodeZ"] * .01; tree = cKDTree(np.column_stack([nx, nz]))
    raw = np.fromfile(was / "heights.raw", "<f4"); x0, z0, cell, w, h = raw[:5]; w, h = int(w), int(h); H = raw[5:].reshape(h, w).astype(float); g = np.column_stack([A["nodeGx"], A["nodeGz"]]) * 1e-5
    ends = {}
    for i, (a, b) in enumerate(zip(A["edgeA"].tolist(), A["edgeB"].tolist())): ends.setdefault((a, b), []).append(i)
    old_of, twin, touched = {}, {}, set()     # node -> its number today; street -> its number today; nodes near a change

    def height(x, y0):
        """Today's streets, sidewalks and ground, from the grid that widths.mjs saved (builder's coordinates)."""
        i, j = np.clip((np.asarray(x, float) - B.X0 - x0) / cell, 0, w - 1.001), np.clip((B.Y0 - np.asarray(y0, float) - z0) / cell, 0, h - 1.001); p, q = i.astype(int), j.astype(int); u, v = i - p, j - q
        y = (H[q, p] * (1 - u) + H[q, p + 1] * u) * (1 - v) + (H[q + 1, p] * (1 - u) + H[q + 1, p + 1] * u) * v
        if not laser: return y
        t, k = laser(np.asarray(x, float) - B.X0, B.Y0 - np.asarray(y0, float)); return np.where(np.isfinite(t) & (np.abs(t - y) < FAR), y + (t - y) * k, y)

    widths, real, fit, line, shape, ribbon, press = B.fit_widths, B.real_widths, R.fit_pads, R.profile, B.shape_roads, B.ribbon_samples, B.press_terrain
    ids, walls = wall_boxes(was / "walls.raw"); seen = work / "overroad.json"; hard = np.zeros(0, object)
    if seen.exists():       # what the laser says about the parts of buildings on a street (overroad.py): the ones it saw pavement under are no walls
        seen = json.loads(seen.read_text()); is_open = np.array([seen.get(str(n), {}).get("open", False) for n in ids]); hard = walls[np.array([str(n) in seen for n in ids]) & ~is_open]; walls = walls[~is_open]
    runs = {e for r in json.loads((was / "routes.json").read_text())["routes"] for e, _ in r["edges"]}

    def real_widths(edges, pos, path, today, box=None, **k):
        """Before anything moves: which street is which today."""
        ids = {n for e in edges for n in (e["a"], e["b"])}; names = list(ids); d, i = tree.query([pos[n] for n in names]); assert d.max() < .02 and len(names) == len(nx), "the map data is not the one of today's streets"; old_of.update(zip(names, i.tolist()))
        for e in edges:
            c = ends[old_of[e["a"]], old_of[e["b"]]]; mid = R.at_arc(e["xy"], R.arc_len(e["xy"]), np.array([R.arc_len(e["xy"])[-1] / 2]))[0]
            twin[id(e)] = min(c, key=lambda i: shapely.LineString(pts[i][:, :2]).distance(shapely.Point(mid)))
        at = {n: tuple(p) for n, p in pos.items()}; st = real(edges, pos, path, walls, box, **k); wider(edges); give_way(edges, hard); no_steps(edges, height_of, lambda e: float(A["edgeHalfW"][twin[id(e)]]) * .01); touched.update(n for n in ids if np.hypot(pos[n][0] - at[n][0], pos[n][1] - at[n][1]) > .005); touched.update(n for e in edges if smooth or e.get("curb") or laser and not A["edgeFlags"][twin[id(e)]] & 3 for n in (e["a"], e["b"])); return st

    def height_of(e, share):
        q = pts[twin[id(e)]]; arc = R.arc_len(q[:, :2]); return np.interp(share * arc[-1], arc, q[:, 2])

    def wider(edges):
        """No street of a run gets narrower than it is."""
        n = 0
        for e in edges:
            i = twin[id(e)]
            if i in runs and e.get("curb") and e["w"] < A["edgeHalfW"][i] * .02: e["w"], e["keep"] = float(A["edgeHalfW"][i]) * .02, True; n += 1
        print("streets of runs that stay as wide as today", n)

    def fit_widths(edges, today, **k):
        new = widths(edges, walls, **k)
        for e in edges:
            if not e.get("curb"): e["hw"] = A["edgeHalfW"][twin[id(e)]] * .01
            elif e.get("keep"): e["hw"] = e["w"] / 2
        return new

    def fit_pads(edges, pos, rad, grp, arms, dem, **more):
        """A junction keeps its height and tilt; where wider streets make two into one, the plane nearest to both."""
        mem = {}
        for n, k in grp.items(): mem.setdefault(k, []).append(n)
        out = {}; seen_pads = fit(edges, pos, rad, grp, arms, dem, **{**more, "pad_grade": TILT}) if laser else {}
        for k, ns in mem.items():
            m = np.mean([(nx[old_of[n]], nz[old_of[n]]) for n in ns], 0); on = laser(*m)[1] if laser else 0
            q = np.array([(nx[o] + u, nz[o] + v, A["nodeY"][o] * .002 + g[o] @ (u, v)) for n in ns for o in [old_of[n]] for u, v in ((0, 0), (4, 0), (-4, 0), (0, 4), (0, -4))]); m = q.mean(0); gr = np.linalg.lstsq(q[:, :2] - m[:2], q[:, 2] - m[2], rcond=None)[0]; t = np.hypot(*gr); out[k] = np.array([*m, *(gr * min(1, R.PAD_GRADE / max(t, 1e-9)))])
            if on > 0 and seen_pads.get(k) is not None: p = seen_pads[k]; out[k] = np.array([p[0], p[1], p[2] * on + R.plane_y(out[k], p[0], p[1]) * (1 - on), *(p[3:5] * on + out[k][3:5] * (1 - on))])
        return out

    def profile(e, La, Ra, Rb, pa, pb, t_fn, bump=None, **k):
        """The heights this street has today, eased into the larger junctions."""
        q = pts[twin[id(e)]]; arc = R.arc_len(q[:, :2])

        def today(p): return np.interp(np.linspace(Ra, e["arc"][-1] - Rb, len(p)) / e["arc"][-1] * arc[-1], arc, q[:, 2])

        def seen(p):
            y = today(p); t, on = laser(p[:, 0], p[:, 1]); d = t - y; ok = np.isfinite(d) & (np.abs(d) < FAR); return y + np.interp(np.arange(len(p)), np.flatnonzero(ok), d[ok]) * on if ok.any() else y
        close = laser and not e["flags"] & 3 and laser(*e["xy"].T)[1].max() > 0
        if not close: return line({**e, "flags": e["flags"] & ~3}, La, Ra, Rb, pa, pb, today, bump, **k)
        step, R.STEP_M = R.STEP_M, STEP_M
        try: return line(e, La, Ra, Rb, pa, pb, seen, bump, **{**k, "smooth_m": EASE_M})
        finally: R.STEP_M = step

    def shape_roads(edges, pos, dem, **k):
        for e in edges:     # the builder's rule for split-level streets has narrowed these already
            if not e.get("curb"): e["hw"] = A["edgeHalfW"][twin[id(e)]] * .01
            elif e.get("keep"): e["hw"] = e["w"] / 2
        nodes, arms, *rest = shape(edges, pos, dem, smooth_bends=smooth, **k); kept = 0
        for n, d in nodes.items():
            if n in touched: continue
            o = old_of[n]; d.update(r=A["nodeR"][o] * .01, y=A["nodeY"][o] * .002, plane=np.array([nx[o], nz[o], A["nodeY"][o] * .002, *g[o]]))
        for e in edges:
            if e["a"] not in touched and e["b"] not in touched: e["pts"] = pts[twin[id(e)]]; kept += 1
        grown = np.array([d["r"] for n, d in nodes.items() if n in touched]); print("streets as today", kept, "of", len(edges), "| junction radius now", np.percentile(grown, [50, 95, 100]).round(1)); return (nodes, arms, *rest)

    def ribbon_samples(edges, nodes, pos, box=None):
        """Only around what changed: the ground is pressed under the rest already."""
        return ribbon([e for e in edges if e["a"] in touched or e["b"] in touched], {n: d for n, d in nodes.items() if n in touched}, pos, box)

    def press_terrain(h, x0, z0, cell, P):
        """On today's ground. It gives way to the wider streets and is raised to them only within reach of a street, never over a freeway's cut."""
        name = "terrain_city" if cell == 20 else next(f"terrain_{k}" for k, (cx, cz, r) in B.DISTRICTS.items() if (cx - r, cz - r) == (x0, z0)); t = read_terrain(was / f"{name}.bin"); assert t.shape == h.shape, name; near = np.zeros(t.shape, bool)
        i, j = np.round((P[:, 0] - x0) / cell).astype(int), np.round((P[:, 1] - z0) / cell).astype(int); ok = (i > 0) & (j > 0) & (i < t.shape[1] - 1) & (j < t.shape[0] - 1)
        for a in (-1, 0, 1):
            for b in (-1, 0, 1): near[j[ok] + a, i[ok] + b] = True
        if not near.any(): return t, 0, 0
        f, bad, tot = press(t, x0, z0, cell, P); f = np.where(near, np.clip(f, t - 8, t + (4 if laser else .5)), t); return f, bad, tot

    B.make_dem_sampler = lambda path: height
    B.real_widths, B.fit_widths, B.shape_roads, B.ribbon_samples, B.press_terrain, R.fit_pads, R.profile = real_widths, fit_widths, shape_roads, ribbon_samples, press_terrain, fit_pads, profile
    R.find_spans = lambda edges: []     # bridges have their room already
    sys.argv = ["build_roads.py", "--curbs", "--out", str(now), *(["--box", box] if box else [])]; B.main()


if __name__ == "__main__":
    import argparse
    ap = argparse.ArgumentParser(); ap.add_argument("work", type=Path); ap.add_argument("box", nargs="?"); ap.add_argument("--smooth", action="store_true"); ap.add_argument("--heights"); a = ap.parse_args(); main(a.work, a.box, a.smooth, a.heights)
