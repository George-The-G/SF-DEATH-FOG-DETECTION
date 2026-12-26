"""Road shape for the game: bend rounding, level junction pads, smooth height profiles, bridges, tunnels and widths.

Every junction is a flat (possibly tilted) pad. Streets leave a pad at its height and tilt, so nothing steps. Junctions
closer together than their pads share one pad. Heights are true metres; plan coordinates are scene metres (z is minus north).
"""
from __future__ import annotations

import math
from collections import defaultdict

import numpy as np
import shapely
from scipy.linalg import solveh_banded
from shapely import STRtree
from shapely.geometry import LineString

from microclimate.live.roadnet import _line_intersect_2d, _simplify_xy_2d

from roadgraph import F_BRIDGE, F_TUNNEL, incident

# @sec: constants
PAD_MAX_R = 17.0      # largest junction radius (m)
PAD_GRADE = 0.10      # steepest junction tilt
GROUP_M = 46.0        # widest group of junctions that may share one pad (m)
STEP_M = 2.5          # spacing of the height solve
SMOOTH_M = 9.0        # length over which grade changes are eased
MAX_GRADE = 0.33      # steepest street the solve leaves alone (SF's steepest is about 0.31 to 0.41 for short stretches)
MAX_BANK = 0.035      # steepest cross slope between pads
CLEAR_M = 5.0         # height between a bridge or tunnel and the street it crosses
SIDEWALK_M = 1.6      # least gap kept between kerb and building


def arc_len(xy):
    """Distance along a polyline at each point."""
    return np.concatenate([[0.0], np.cumsum(np.hypot(*np.diff(xy, axis=0).T))])


def at_arc(xy, arc, s):
    """Points at distances s along a polyline."""
    return np.column_stack([np.interp(s, arc, xy[:, 0]), np.interp(s, arc, xy[:, 1])])


# @sec: plan shape
def round_bends(xy, r):
    """Replace each bend by an arc of radius r (smaller where the neighbours leave no room), in steps of about 9 degrees."""
    xy = _simplify_xy_2d(xy, 0.25)
    keep = np.concatenate([[True], np.hypot(*np.diff(xy, axis=0).T) > 0.3])
    if len(xy) > 2 and not keep[-1]:
        keep[-1] = True
        keep[-2] = len(xy) == 2 or False
    xy = xy[keep] if keep.sum() >= 2 else xy[[0, -1]]
    n = len(xy)
    if n < 3:
        return xy
    out = [xy[0]]
    for i in range(1, n - 1):
        a, p, b = xy[i - 1], xy[i], xy[i + 1]
        u, v = p - a, b - p
        lu, lv = math.hypot(*u), math.hypot(*v)
        u, v = u / lu, v / lv
        th = math.atan2(u[0] * v[1] - u[1] * v[0], float(u @ v))
        if abs(th) < math.radians(3):
            out.append(p)
            continue
        th_c = min(abs(th), math.radians(170))
        t = min(r * math.tan(th_c / 2), (0.49 if i > 1 else 0.9) * lu, (0.49 if i < n - 2 else 0.9) * lv)
        rr = t / math.tan(th_c / 2)
        sg = 1 if th > 0 else -1
        c = p - u * t + np.array([-u[1], u[0]]) * rr * sg
        k = max(1, math.ceil(abs(th) / math.radians(9)))
        s0 = p - u * t - c
        for q in range(k + 1):
            f = th * q / k
            out.append(c + np.array([s0[0] * math.cos(f) - s0[1] * math.sin(f), s0[0] * math.sin(f) + s0[1] * math.cos(f)]))
    out.append(xy[-1])
    out = np.array(out)
    ok = np.concatenate([[True], np.hypot(*np.diff(out, axis=0).T) > 0.05])
    ok[-1] = True
    return out[ok]


def miters(xy):
    """Sideways vector at each point (to the right in the x, z plane), stretched at bends so the kerbs stay parallel."""
    d = np.diff(xy, axis=0)
    d /= np.maximum(np.hypot(*d.T), 1e-9)[:, None]
    n = np.column_stack([-d[:, 1], d[:, 0]])
    m = np.empty_like(xy)
    m[0], m[-1] = n[0], n[-1]
    s = n[:-1] + n[1:]
    m[1:-1] = 2 * s / np.maximum((s * s).sum(1), 0.5)[:, None]
    return m


# @sec: widths
def fit_widths(edges, walls, log=print):
    """Set e['hw'], the half width, from its width (measured, or by the street's class), narrowed where buildings stand closer."""
    tree = STRtree(walls)
    pts, own = [], []
    for i, e in enumerate(edges):
        arc = arc_len(e["xy"])
        s = np.arange(min(9, arc[-1] / 2), max(arc[-1] - 8, arc[-1] / 2 + 0.1), 6.0)
        q = at_arc(e["xy"], arc, s)
        pts.append(q)
        own.append(np.full(len(q), i))
    pts, own = np.vstack(pts), np.concatenate(own)
    from shapely import points

    (src, _), d = tree.query_nearest(points(pts), max_distance=30, return_distance=True, all_matches=False)
    gap = np.full(len(pts), 30.0)
    gap[src] = d
    n_cut = 0
    order = np.argsort(own, kind="stable")
    parts = np.split(gap[order], np.cumsum(np.bincount(own, minlength=len(edges)))[:-1])
    for e, g in zip(edges, parts):
        want = e["w"] / 2
        if e["flags"] & 3 or not len(g):
            e["hw"] = want
            continue
        # a measured curb is right where a wall says otherwise for a few metres (a bay window, a parked truck); only a long one counts
        room = float(np.percentile(g, 40)) - 0.3 if e.get("curb") else float(np.percentile(g, 8)) - SIDEWALK_M
        least = max(2.3, 1.35 * (e["lf"] + e["lb"]))
        e["hw"] = max(least, min(want, room))
        n_cut += e["hw"] < want - 0.05
    log(f"widths: {n_cut} of {len(edges)} streets narrowed to clear buildings")
    return n_cut


def part_levels(edges, dem, log=print):
    """Narrow side-by-side roadways that sit at different heights (split-level streets) so their pavements do not overlap."""
    lines = [LineString(e["xy"]) for e in edges]
    tree = STRtree(lines)
    n = 0
    room = {}
    for i, e in enumerate(edges):
        if e["flags"] & 3:
            continue
        L = lines[i].length
        near = [j for j in tree.query(lines[i], predicate="dwithin", distance=e["hw"] + 9).tolist() if j != i and not edges[j]["flags"] & 3]
        if not near:
            continue
        s = np.arange(3.0, L, 5.0)
        p = at_arc(e["xy"], arc_len(e["xy"]), s)
        pts = shapely.points(p)
        for j in near:
            o = edges[j]
            q = shapely.get_coordinates(shapely.line_interpolate_point(lines[j], shapely.line_locate_point(lines[j], pts)))
            d = np.hypot(*(p - q).T)
            k = (d > 4.8) & (d < e["hw"] + o["hw"] + 0.4)
            if not k.any():
                continue
            k[k] = np.abs(dem(p[k, 0], p[k, 1]) - dem(q[k, 0], q[k, 1])) > 0.7
            t = p[1:] - p[:-1] if len(p) > 1 else np.zeros((0, 2))
            if not k.any() or not len(t):
                continue
            t = np.vstack([t, t[-1:]])
            across = np.abs(((p - q) * t).sum(1)) / np.maximum(np.hypot(*t.T) * d, 1e-6)
            k &= across < 0.35  # beside us, not ahead of us
            if k.sum() >= 2:
                room[i] = min(room.get(i, 99.0), float((d[k] * e["hw"] / (e["hw"] + o["hw"])).min()) - 0.2)
    for i, r in room.items():
        if r < edges[i]["hw"]:
            edges[i]["hw"] = max(2.3, r)
            n += 1
    log(f"split-level streets narrowed: {n}")
    return n


# @sec: junction pads
def pad_radii(edges, pos):
    """Radius that covers the whole crossing at each node, from where neighbouring kerbs meet."""
    arms = defaultdict(list)
    for i, e in enumerate(edges):
        for n, xy in ((e["a"], e["xy"]), (e["b"], e["xy"][::-1])):
            arc = arc_len(xy)
            p = at_arc(xy, arc, np.array([min(9.0, arc[-1])]))[0]
            d = p - xy[0]
            arms[n].append((math.atan2(d[1], d[0]), d / max(math.hypot(*d), 1e-9), e["hw"], i))
    R = {}
    for n, A in arms.items():
        A.sort(key=lambda t: (t[0], t[3]))
        hw = max(a[2] for a in A)
        r = hw + 1.0
        if len(A) >= 3:
            for k in range(len(A)):
                (_, d1, h1, _), (_, d2, h2, _) = A[k], A[(k + 1) % len(A)]
                if d1 @ d2 < -0.985:
                    continue
                hit = _line_intersect_2d(np.array([-d1[1], d1[0]]) * h1, d1, np.array([d2[1], -d2[0]]) * h2, d2)
                t = max(hit) if hit else PAD_MAX_R
                if hit is None or t < 0:
                    continue
                r = max(r, math.hypot(t, hw) + 0.8)
        R[n] = min(r, PAD_MAX_R)
    return R, {n: [a[3] for a in A] for n, A in arms.items()}


def group_nodes(edges, pos, R):
    """Junctions whose pads touch share one plane. -> node -> group id (smallest member order)."""
    L = np.array([arc_len(e["xy"])[-1] for e in edges])
    box = {n: [*pos[n], *pos[n]] for n in R}
    par = {n: n for n in R}

    def f(n):
        while par[n] != n:
            n = par[n]
        return n

    for i in np.argsort(L, kind="stable"):
        e = edges[i]
        if L[i] > 40:
            break
        if L[i] > 1.15 * (R[e["a"]] + R[e["b"]]) or e["flags"] & 3:
            continue
        a, b = f(e["a"]), f(e["b"])
        if a == b:
            continue
        p, q = box[a], box[b]
        u = [min(p[0], q[0]), min(p[1], q[1]), max(p[2], q[2]), max(p[3], q[3])]
        if math.hypot(u[2] - u[0], u[3] - u[1]) > GROUP_M:
            continue
        par[b] = a
        box[a] = u
    return {n: f(n) for n in R}


# @sec: heights
def fit_pads(edges, pos, R, grp, arms, dem):
    """Plane (x, z, y0, gx, gz) for each group, fitted to the ground under its streets. None where every street is a bridge or tunnel."""
    mem = defaultdict(list)
    for n, g in grp.items():
        mem[g].append(n)
    keys, P, W, own = [], [], [], []
    for g, ns in mem.items():
        k = len(keys)
        keys.append(g)
        for n in ns:
            ground = [i for i in arms[n] if not edges[i]["flags"] & 3]
            if not ground:
                continue
            P.append(pos[n]); W.append(2.0); own.append(k)
            for i in ground:
                e = edges[i]
                xy = e["xy"] if e["a"] == n else e["xy"][::-1]
                arc = arc_len(xy)
                for s in (0.35 * R[n], 0.7 * R[n], R[n]):
                    if s < arc[-1]:
                        P.append(at_arc(xy, arc, np.array([s]))[0]); W.append(1.0); own.append(k)
    P, W, own = np.array(P), np.array(W), np.array(own)
    y = dem(P[:, 0], P[:, 1])
    planes = {}
    order = np.argsort(own, kind="stable")
    cnt = np.bincount(own, minlength=len(keys))
    for k, idx in enumerate(np.split(order, np.cumsum(cnt)[:-1])):
        g = keys[k]
        if not len(idx):
            planes[g] = None
            continue
        p, w, h = P[idx], W[idx], y[idx]
        c = (p * w[:, None]).sum(0) / w.sum()
        q = p - c
        A = (q * w[:, None]).T @ q + np.eye(2) * 40.0
        gr = np.linalg.solve(A, (q * (w * h)[:, None]).sum(0))
        m = math.hypot(*gr)
        if m > PAD_GRADE:
            gr *= PAD_GRADE / m
        planes[g] = np.array([c[0], c[1], max(0.6, float((w * h).sum() / w.sum())), gr[0], gr[1]])
    return planes


def span_pads(edges, pos, grp, planes):
    """Level pads for junctions in the middle of a bridge or tunnel, spaced evenly in height between its two ends."""
    un = [g for g, p in planes.items() if p is None]
    ix = {g: k for k, g in enumerate(un)}
    if not un:
        return
    A, b, c = np.zeros((len(un),) * 2), np.zeros(len(un)), np.zeros((len(un), 3))
    for n, g in grp.items():
        if g in ix:
            c[ix[g]] += [*pos[n], 1]
    for e in edges:
        ga, gb = grp[e["a"]], grp[e["b"]]
        w = 1 / max(arc_len(e["xy"])[-1], 1)
        for p, q, nq in ((ga, gb, e["b"]), (gb, ga, e["a"])):
            if p in ix and p != q:
                A[ix[p], ix[p]] += w
                if q in ix:
                    A[ix[p], ix[q]] -= w
                else:
                    b[ix[p]] += w * plane_y(planes[q], *pos[nq])
    y = np.linalg.solve(A + np.eye(len(un)) * 1e-12, b)
    for g, k in ix.items():
        planes[g] = np.array([c[k, 0] / c[k, 2], c[k, 1] / c[k, 2], y[k], 0.0, 0.0])


def plane_y(p, x, z):
    """Pad height at (x, z)."""
    return p[2] + p[3] * (x - p[0]) + p[4] * (z - p[1])


def _smooth(t, y0, y1, y_1, y_2, h, lam):
    """Heights nearest to t with small curvature; the two points at each end are fixed. t has the free points only."""
    n = len(t)
    D = np.zeros((3, n))
    D[2] = 1 + 6 * lam
    D[1, 1:] = -4 * lam
    D[0, 2:] = lam
    r = t.copy()
    r[0] += lam * (4 * y1 - y0)
    r[-1] += lam * (4 * y_1 - y_2)
    if n > 1:
        r[1] -= lam * y1
        r[-2] -= lam * y_1
    return solveh_banded(D, r)


def profile(e, La, Ra, Rb, pa, pb, t_fn, bump=None):
    """Heights and cross slopes along one edge. -> (s, xy, y, bank, worst grade)."""
    xy, arc = e["xy"], e["arc"]
    L = arc[-1]
    n = max(3, math.ceil((L - Ra - Rb) / STEP_M))
    s = np.linspace(Ra, L - Rb, n + 1)
    p = at_arc(xy, arc, s)
    h = s[1] - s[0]
    y = np.empty(n + 1)
    ya, yb = plane_y(pa, *p[0]), plane_y(pb, *p[-1])
    y[0], y[-1] = ya, yb
    qa = at_arc(xy, arc, np.array([max(0, Ra - h), min(L, L - Rb + h)]))
    y0 = ya + (plane_y(pa, *qa[0]) - ya) * h / max(min(h, Ra), 1e-6)
    y3 = yb + (plane_y(pb, *qa[1]) - yb) * h / max(min(h, Rb), 1e-6)
    if e["flags"] & 3:
        t = np.interp(s, [s[0], s[-1]], [ya, yb])
    else:
        t = np.maximum(t_fn(p), 0.6)
    if bump is not None:
        t = t + bump(s)
    worst = 0.0
    for k in range(5):
        lam = (SMOOTH_M * 1.6 ** k / h) ** 4
        y[1:-1] = _smooth(t[1:-1], y0, ya, yb, y3, h, lam)
        worst = float(np.abs(np.diff(y) / h).max())
        if worst <= MAX_GRADE:
            break
    return s, y, worst


def thin(cols, tol):
    """Fewest points that keep every column within its tolerance when joined by straight lines over distance (column 0)."""
    n = len(cols)
    keep = np.zeros(n, bool)
    keep[[0, -1]] = True
    st = [(0, n - 1)]
    s = cols[:, 0]
    while st:
        a, b = st.pop()
        if b - a < 2:
            continue
        t = ((s[a + 1:b] - s[a]) / max(s[b] - s[a], 1e-9))[:, None]
        err = (np.abs(cols[a + 1:b, 1:] - cols[a, 1:] - t * (cols[b, 1:] - cols[a, 1:])) / tol).max(1)
        k = int(err.argmax())
        if err[k] > 1 or s[b] - s[a] > 250:
            if err[k] <= 1:
                k = (b - a) // 2 - 1
            keep[a + 1 + k] = True
            st += [(a, a + 1 + k), (a + 1 + k, b)]
    return keep


def find_spans(edges):
    """Places where a bridge or tunnel passes over or under another street. -> [(upper edge, s, lower edge, s)]."""
    lines = [LineString(e["xy"]) for e in edges]
    tree = STRtree(lines)
    special = [i for i, e in enumerate(edges) if e["flags"] & 3 or e["layer"]]
    out = []
    for i in special:
        for j in tree.query(lines[i], predicate="crosses").tolist():
            if j in special and j < i:
                continue
            a, b = edges[i], edges[j]
            if {a["a"], a["b"]} & {b["a"], b["b"]} or a["layer"] == b["layer"]:
                continue
            hit = lines[i].intersection(lines[j])
            for p in getattr(hit, "geoms", [hit]):
                if p.geom_type == "Point":
                    u, v = (i, j) if a["layer"] > b["layer"] else (j, i)
                    out.append((u, lines[u].project(p), v, lines[v].project(p)))
    return out


def shape_roads(edges, pos, dem, log=print):
    """Fill in each edge's final polyline: e['pts'] = rows of x, z, y, bank, and node pads. -> (node data, stats)."""
    for e in edges:
        e["xy"] = round_bends(e["xy"], e["hw"] + 3.5)
    R, arms = pad_radii(edges, pos)
    grp = group_nodes(edges, pos, R)
    for e in edges:
        e["arc"] = arc_len(e["xy"])
    same = [grp[e["a"]] == grp[e["b"]] and e["arc"][-1] <= 1.15 * (R[e["a"]] + R[e["b"]]) for e in edges]
    for _ in range(6):  # pads of different groups must not meet along a street
        for e, sm in zip(edges, same):
            if not sm:
                k = 0.8 * e["arc"][-1] / (R[e["a"]] + R[e["b"]])
                if k < 1:
                    R[e["a"]] *= k
                    R[e["b"]] *= k
    planes = fit_pads(edges, pos, R, grp, arms, dem)
    span_pads(edges, pos, grp, planes)

    def t_fn(p):
        return dem(p[:, 0], p[:, 1])

    spans = find_spans(edges)
    bumps = defaultdict(list)
    prof = {}

    def solve(i):
        e = edges[i]
        b = bumps.get(i)

        def f(s):
            v = np.zeros(len(s))
            for c, amt, w in b:
                v += amt * 0.5 * (1 + np.cos(np.pi * np.clip((s - c) / w, -1, 1)))
            return v

        prof[i] = profile(e, 0, R[e["a"]], R[e["b"]], planes[grp[e["a"]]], planes[grp[e["b"]]], t_fn, f if b else None)

    for i in range(len(edges)):
        if not same[i]:
            solve(i)

    by_group = defaultdict(set)
    for i, e in enumerate(edges):
        by_group[grp[e["a"]]].add(i)
        by_group[grp[e["b"]]].add(i)
    for _ in range(14):  # short steep links: give the slope more room by shrinking the pads and easing them toward each other
        bad = [i for i in prof if prof[i][2] > MAX_GRADE + 0.005]
        if not bad:
            break
        todo = set()
        for i in bad:
            e = edges[i]
            ga, gb = grp[e["a"]], grp[e["b"]]
            for n in (e["a"], e["b"]):
                R[n] = max(0.88 * R[n], min(R[n], 3.0))
            if ga != gb:
                L = e["arc"][-1]
                d = prof[i][1][-1] - prof[i][1][0]
                over = abs(d) - 0.30 * (L - R[e["a"]] - R[e["b"]])
                if over > 0:
                    mv = math.copysign(min(0.25, over * 0.3), d)
                    planes[ga][2] += mv
                    planes[gb][2] -= mv
                for g in (ga, gb):
                    planes[g][3:5] *= 0.97
            todo |= by_group[ga] | by_group[gb]
        for i in todo:
            if not same[i]:
                solve(i)

    def y_at(i, s):
        if same[i]:
            return plane_y(planes[grp[edges[i]["a"]]], *at_arc(edges[i]["xy"], edges[i]["arc"], np.array([s]))[0])
        return float(np.interp(s, prof[i][0], prof[i][1]))

    gaps0 = [y_at(u, su) - y_at(v, sv) for u, su, v, sv in spans]
    for _ in range(12):  # lift bridges and lower what passes under until every crossing has headroom
        todo = set()
        for u, su, v, sv in spans:
            lack = CLEAR_M - (y_at(u, su) - y_at(v, sv))
            if lack < 0.1:
                continue
            for i, s, sg in ((u, su, 1), (v, sv, -1)):
                if same[i]:
                    continue
                L = edges[i]["arc"][-1]
                w = max(12.0, min(s - R[edges[i]["a"]], L - R[edges[i]["b"]] - s, 90.0))
                bumps[i].append((s, sg * lack * 0.6, w))
                todo.add(i)
        for i in todo:
            solve(i)
    gaps = [y_at(u, su) - y_at(v, sv) for u, su, v, sv in spans]

    n_pt, steep, worst = 0, 0, 0.0
    for i, e in enumerate(edges):
        ra, rb, L = R[e["a"]], R[e["b"]], e["arc"][-1]
        pa, pb = planes[grp[e["a"]]], planes[grp[e["b"]]]
        if same[i]:
            s = np.unique(np.concatenate([e["arc"], [min(ra, L / 2)]]))
            p = at_arc(e["xy"], e["arc"], s)
            y = plane_y(pa, p[:, 0], p[:, 1])
            m = miters(p)
            bank = m @ pa[3:5]
            must = np.ones(len(s), bool)
        else:
            ps, py, w = prof[i]
            worst = max(worst, w)
            steep += w > MAX_GRADE + 0.02
            s = np.unique(np.concatenate([e["arc"], ps]).round(4))
            s = s[np.concatenate([[True], np.diff(s) > 0.02])]
            s[-1] = L
            p = at_arc(e["xy"], e["arc"], s)
            y = np.interp(s, ps, py)
            m = miters(p)
            in_a, in_b = s <= ra + 1e-3, s >= L - rb - 1e-3
            y[in_a] = plane_y(pa, p[in_a, 0], p[in_a, 1])
            y[in_b] = plane_y(pb, p[in_b, 0], p[in_b, 1])
            hw = e["hw"]
            if e["flags"] & 3:
                raw = np.zeros(len(s))
            else:
                raw = np.clip((dem(p[:, 0] + m[:, 0] * hw, p[:, 1] + m[:, 1] * hw) - dem(p[:, 0] - m[:, 0] * hw, p[:, 1] - m[:, 1] * hw)) / (2 * hw), -MAX_BANK, MAX_BANK)
            ka, kb = np.clip((s - ra) / 14, 0, 1), np.clip((L - rb - s) / 14, 0, 1)
            ka, kb = ka * ka * (3 - 2 * ka), kb * kb * (3 - 2 * kb)
            ga, gb = m @ pa[3:5], m @ pb[3:5]
            f = np.clip((s - ra) / max(L - ra - rb, 1e-6), 0, 1)
            pad = ga * (1 - f) + gb * f
            k = np.minimum(ka, kb)
            bank = pad * (1 - k) + raw * k
            bank[in_a], bank[in_b] = ga[in_a], gb[in_b]
            must = np.zeros(len(s), bool)
            must[np.searchsorted(s, ra - 0.02).clip(0, len(s) - 1)] = True
            must[np.searchsorted(s, L - rb - 0.02).clip(0, len(s) - 1)] = True
        tol = np.array([0.05, 0.05, 0.02, 0.02 / e["hw"]])
        cols = np.column_stack([s, p, y, bank])
        if not same[i]:
            cut = [0, *np.nonzero(must)[0].tolist(), len(s) - 1]
            keep = must.copy()
            for a, b in zip(cut, cut[1:]):
                if b > a:
                    keep[a:b + 1] |= thin(cols[a:b + 1], tol)
            cols = cols[keep]
        e["pts"] = cols[:, 1:]
        n_pt += len(cols)
    nodes = {n: {"r": R[n], "grp": grp[n], "y": float(plane_y(planes[grp[n]], *pos[n])), "plane": planes[grp[n]]} for n in grp}
    st = {"points": n_pt, "pad_groups": len(planes), "steepest": round(worst, 3), "streets_over_35pct": int(steep),
          "level_crossings": len(spans), "headroom_min_before": round(min(gaps0, default=0), 1), "headroom_min": round(min(gaps, default=0), 1),
          "headroom_short": int(sum(g < CLEAR_M - 0.6 for g in gaps))}
    log(str(st))
    return nodes, arms, st, [(spans[k], round(g, 1)) for k, g in enumerate(gaps)]
