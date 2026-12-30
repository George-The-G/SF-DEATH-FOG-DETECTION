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
def round_bends(xy, r, step_deg=9.0, off=0.0):
    """Replace each bend by an arc of radius r (smaller where the neighbours leave no room), in steps of about step_deg.
    off: a slight bend gets a wider arc, as wide as stays this near (m) to its corner."""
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
        wide = max(r, off / (1 / math.cos(th_c / 2) - 1))
        t = min(wide * math.tan(th_c / 2), (0.49 if i > 1 else 0.9) * lu, (0.49 if i < n - 2 else 0.9) * lv)
        rr = t / math.tan(th_c / 2)
        sg = 1 if th > 0 else -1
        c = p - u * t + np.array([-u[1], u[0]]) * rr * sg
        k = max(1, math.ceil(abs(th) / math.radians(step_deg)))
        s0 = p - u * t - c
        for q in range(k + 1):
            f = th * q / k
            out.append(c + np.array([s0[0] * math.cos(f) - s0[1] * math.sin(f), s0[0] * math.sin(f) + s0[1] * math.cos(f)]))
    out.append(xy[-1])
    out = np.array(out)
    ok = np.concatenate([[True], np.hypot(*np.diff(out, axis=0).T) > 0.05])
    ok[-1] = True
    return out[ok]


def _centripetal_catmull_rom(xy, *, step_m=1.5):
    """Interpolate raw OSM vertices with a centripetal (alpha=0.5) Catmull-Rom spline + straight-chord tangent clamping.

    Scale-aware by construction: spans between distant OSM vertices on wide sweepers curve continuously across the full
    chord (no straight flats between rounded joints), while tight micro-features keep their native local scale and
    collinear straightaways remain straight without ringing.
    """
    xy = np.asarray(xy, dtype=np.float64)
    # Deduplicate near-identical consecutive points without simplifying away true curve/micro-feature vertices
    keep = np.concatenate([[True], np.hypot(*np.diff(xy, axis=0).T) > 0.35])
    keep[-1] = True
    p = xy[keep]
    m = len(p)
    if m < 3:
        return p

    # Chord lengths and unit chord tangents
    dp = np.diff(p, axis=0)
    ch = np.maximum(np.hypot(dp[:, 0], dp[:, 1]), 1e-6)
    u = dp / ch[:, None]
    # Centripetal knot increments dt_k = |P_{k+1} - P_k|^0.5 (Yuksel 2011: loop/cusp-free)
    dt = np.sqrt(ch)

    # Compute smooth per-vertex tangents (dP/dt) using centripetal Catmull-Rom, damped on collinear straightaways
    T = np.zeros_like(p)
    T[0] = (p[1] - p[0]) / dt[0]
    T[-1] = (p[-1] - p[-2]) / dt[-1]
    for k in range(1, m - 1):
        dt0, dt1 = dt[k - 1], dt[k]
        # Exact centripetal Catmull-Rom derivative at knot t_k
        d0 = (p[k] - p[k - 1]) / dt0
        d1 = (p[k + 1] - p[k]) / dt1
        cr = (dt1 * d0 + dt0 * d1) / (dt0 + dt1)
        # Check if either side is a long collinear straightaway -> prevent cubic ringing on straights
        ang_k = math.acos(max(-1.0, min(1.0, float(u[k - 1] @ u[k]))))
        if ang_k < math.radians(1.8):
            # Straight through vertex: align strictly with chord average
            avg = u[k - 1] + u[k]
            al = math.hypot(*avg)
            avg = avg / max(al, 1e-6)
            T[k] = avg * float(cr @ avg)
        else:
            T[k] = cr

    # Evaluate each Hermite cubic span P_k -> P_{k+1} smoothly at <= step_m resolution
    out = [p[0]]
    for k in range(m - 1):
        dtk = dt[k]
        L_est = float(ch[k])
        # Suppress overshoot on a long straight span flanked by two straight vertices
        a0 = math.acos(max(-1.0, min(1.0, float(u[k - 1] @ u[k])))) if k > 0 else 0.0
        a1 = math.acos(max(-1.0, min(1.0, float(u[k] @ u[k + 1])))) if k < m - 2 else 0.0
        t0 = T[k] * dtk
        t1 = T[k + 1] * dtk
        if L_est > 25.0 and a0 < math.radians(2.0) and a1 < math.radians(2.0):
            # Pure straightaway: linear segment, zero wiggle
            out.append(p[k + 1])
            continue
        # Clamp tangent magnitudes to avoid overshooting when a very long chord meets a very short chord
        t0_len, t1_len = math.hypot(*t0), math.hypot(*t1)
        max_t = 1.65 * L_est
        if t0_len > max_t:
            t0 = t0 * (max_t / t0_len)
        if t1_len > max_t:
            t1 = t1 * (max_t / t1_len)
        # Number of samples adapts to both span length and local turn angle
        n_sub = max(2, int(math.ceil(L_est / step_m)), int(math.ceil(max(a0, a1) / math.radians(2.2))))
        tau = np.linspace(0.0, 1.0, n_sub + 1)[1:]
        t2 = tau * tau
        t3 = t2 * tau
        h00 = 2 * t3 - 3 * t2 + 1
        h10 = t3 - 2 * t2 + tau
        h01 = -2 * t3 + 3 * t2
        h11 = t3 - t2
        seg = (
            h00[:, None] * p[k]
            + h10[:, None] * t0
            + h01[:, None] * p[k + 1]
            + h11[:, None] * t1
        )
        out.extend(seg)
    return np.asarray(out, dtype=np.float64)


def smooth_plan_spline(xy, hw, bend_extra_r=3.5, *, step_m=1.5, max_deg=2.0, max_off=1.6, measured=False):
    """Scale-aware C2 highway spline: centripetal Catmull-Rom + turn-scale curvature regularization + hairpin relief."""
    xy = np.asarray(xy, dtype=np.float64)
    if len(xy) < 3:
        return xy
    # A measured road keeps its real bends: only what would fold the asphalt over itself is opened
    r_min = hw + 1.0 if measured else max(hw * 2.15, hw + 3.8)

    # 1. Interpolate raw OSM vertices directly with a centripetal Catmull-Rom spline (turns whole curves, not just joints!)
    base = _centripetal_catmull_rom(xy, step_m=step_m)
    arc = arc_len(base)
    L = float(arc[-1])
    if L < 5.0:
        return base
    n = max(4, int(math.ceil(L / step_m)))
    s = np.linspace(0.0, L, n + 1)
    h = s[1] - s[0]
    p = at_arc(base, arc, s)
    if n < 5:
        return p

    # 2. Scale-aware turn regularization: identify each contiguous same-sign bend and smooth proportional to its turn length.
    # Large sweeping bends smooth over 15-24 m for pure clothoid-arc feel; genuine short micro-features keep 4-6 m scale!
    out = p.copy()
    dp = np.gradient(out, h, axis=0)
    ddp = np.gradient(dp, h, axis=0)
    spd = np.maximum(np.hypot(dp[:, 0], dp[:, 1]), 1e-4)
    kappa = (dp[:, 0] * ddp[:, 1] - dp[:, 1] * ddp[:, 0]) / (spd ** 3)

    # Label contiguous same-sign turn zones (|kappa| > 0.0025 => R < 400 m)
    sign_k = np.where(np.abs(kappa) > 0.0025, np.sign(kappa), 0.0)
    i = 2
    while i < len(out) - 2:
        if sign_k[i] == 0.0:
            i += 1
            continue
        sg = sign_k[i]
        j = i
        while j < len(out) - 2 and (sign_k[j] == sg or (j + 2 < len(out) - 2 and sign_k[j] == 0.0 and sign_k[j + 1] == sg)):
            j += 1
        turn_len = (j - i) * h
        # Smoothing length scales cleanly with the size of the turn (4 m for micro-bends up to 24 m for big canyon sweepers)
        sm_len = max(4.0, min(24.0, 0.30 * turn_len))
        # Expand window gently into tangent transitions so entry/exit blends like a clothoid
        pad = max(2, int(round(min(12.0, 0.25 * turn_len) / h)))
        a = max(2, i - pad)
        b = min(len(out) - 2, j + pad)
        if b - a >= 3:
            lam = (sm_len / h) ** 4
            sx = _smooth(out[a:b, 0], out[a - 2, 0], out[a - 1, 0], out[b, 0], out[b + 1, 0], h, lam)
            sy = _smooth(out[a:b, 1], out[a - 2, 1], out[a - 1, 1], out[b, 1], out[b + 1, 1], h, lam)
            # Keep lateral deviation from raw OSM centerline bounded (<= max_off) so the road stays on its real LiDAR bed
            dx, dy = sx - p[a:b, 0], sy - p[a:b, 1]
            dev = np.hypot(dx, dy)
            cap = np.where(dev > max_off, max_off / np.maximum(dev, 1e-6), 1.0)
            out[a:b, 0] = p[a:b, 0] + dx * cap
            out[a:b, 1] = p[a:b, 1] + dy * cap
        i = j

    # Gentle global micro-polish (4.5 m) to erase any residual stitch seam between turn windows
    lam_g = ((2.0 if measured else 4.5) / h) ** 4  # 4.5 m pulls a hairpin of 7 m radius 1 m inward
    out[2:-2, 0] = _smooth(out[2:-2, 0], p[0, 0], p[1, 0], p[-2, 0], p[-1, 0], h, lam_g)
    out[2:-2, 1] = _smooth(out[2:-2, 1], p[0, 1], p[1, 1], p[-2, 1], p[-1, 1], h, lam_g)

    # 3. Iteratively relieve merged tight-hairpin intervals until curvature radius R >= r_min everywhere.
    # For U-turn hairpins, pulling purely inward can shrink parallel-leg radius, so nudge apex outward along bend normal before smoothing.
    for it in range(6):
        d1 = np.diff(out, axis=0)
        seg_l = np.maximum(np.hypot(d1[:, 0], d1[:, 1]), 1e-6)
        u = d1 / seg_l[:, None]
        cross = u[:-1, 0] * u[1:, 1] - u[:-1, 1] * u[1:, 0]
        ang = np.arccos(np.clip((u[:-1] * u[1:]).sum(1), -1.0, 1.0))
        r_loc = 0.5 * (seg_l[:-1] + seg_l[1:]) / np.maximum(ang, 1e-6)
        tight = np.zeros(len(out), dtype=bool)
        tight[1:-1] = (r_loc < r_min) & (ang > math.radians(1.0))
        if not tight.any():
            break
        for k0 in np.flatnonzero(tight):
            if k0 < 3 or k0 > len(out) - 4:
                continue
            sg = 1.0 if cross[k0 - 1] >= 0 else -1.0
            nx, nz = u[k0 - 1, 1] * sg, -u[k0 - 1, 0] * sg
            push = min(0.85, 0.25 * (r_min - r_loc[k0 - 1]))
            out[k0, 0] += nx * push
            out[k0, 1] += nz * push
        pad = max(4, int(round(16.0 / h)))
        idx = np.flatnonzero(tight)
        spans = []
        for k0 in idx:
            a, b = max(2, int(k0) - pad), min(len(out) - 2, int(k0) + pad + 1)
            if spans and a <= spans[-1][1]:
                spans[-1] = (spans[-1][0], max(spans[-1][1], b))
            else:
                spans.append((a, b))
        lam = ((2.0 * 1.3 ** it if measured else 9.5 * 1.25 ** it) / h) ** 4
        for a, b in spans:
            if b - a < 2:
                continue
            out[a:b, 0] = _smooth(out[a:b, 0], out[a - 2, 0], out[a - 1, 0], out[b, 0], out[b + 1, 0], h, lam)
            out[a:b, 1] = _smooth(out[a:b, 1], out[a - 2, 1], out[a - 1, 1], out[b, 1], out[b + 1, 1], h, lam)

    out[0], out[-1] = xy[0], xy[-1]
    ok = np.concatenate([[True], np.hypot(*np.diff(out, axis=0).T) > 0.15])
    ok[-1] = True
    out = out[ok]

    # 4. Multi-pass Catmull-Rom subdivision wherever chord bend angle still exceeds max_deg -> visually seamless curves
    rad_lim = math.radians(max_deg)
    for _ in range(3):
        if len(out) < 3 or max_deg <= 0:
            break
        d = np.diff(out, axis=0)
        l = np.maximum(np.hypot(d[:, 0], d[:, 1]), 1e-6)
        u = d / l[:, None]
        ang = np.arccos(np.clip((u[:-1] * u[1:]).sum(1), -1.0, 1.0))
        if ang.max() <= rad_lim:
            break
        pts = [out[0]]
        for i in range(len(out) - 1):
            p0 = out[max(0, i - 1)]
            p1 = out[i]
            p2 = out[i + 1]
            p3 = out[min(len(out) - 1, i + 2)]
            need_sub = l[i] > 0.45 and ((i > 0 and ang[i - 1] > rad_lim) or (i < len(ang) and ang[i] > rad_lim))
            if need_sub:
                pts.append(0.5625 * (p1 + p2) - 0.0625 * (p0 + p3))
            pts.append(p2)
        out = np.asarray(pts, dtype=np.float64)
    return out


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
    if walls is None or len(walls) == 0:
        for e in edges:
            e["hw"] = e["w"] / 2
        log(f"widths: 0 of {len(edges)} streets narrowed (no building footprints)")
        return 0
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
        n_cut += int(e["hw"] < want - 0.05)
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
def fit_pads(edges, pos, R, grp, arms, dem, *, pad_grade=PAD_GRADE, min_elev=0.6):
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
        if m > pad_grade:
            gr *= pad_grade / m
        planes[g] = np.array([c[0], c[1], max(min_elev, float((w * h).sum() / w.sum())), gr[0], gr[1]])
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


def profile(e, La, Ra, Rb, pa, pb, t_fn, bump=None, *, smooth_m=SMOOTH_M, max_grade=MAX_GRADE, min_elev=0.6):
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
        t = np.maximum(t_fn(p), min_elev)
    if bump is not None:
        t = t + bump(s)
    worst = 0.0
    for k in range(5):
        lam = (smooth_m * 1.6 ** k / h) ** 4
        y[1:-1] = _smooth(t[1:-1], y0, ya, yb, y3, h, lam)
        worst = float(np.abs(np.diff(y) / h).max())
        if worst <= max_grade:
            break
    return s, y, worst


def apart(s, least=0.4):
    """Sorted places along a street without those that nearly touch the one before: rounded to centimetres, so short a piece points anywhere. Both ends stay."""
    keep = [s[0]]
    for v in s[1:-1]:
        if v - keep[-1] >= least and s[-1] - v >= least:
            keep.append(v)
    return np.array([*keep, s[-1]])


def thin(cols, tol, *, max_seg_m=250.0, max_dy_m=math.inf, max_deg=0.0):
    """Fewest points that keep every column within its tolerance (and optional bend angle cap) when joined by straight lines."""
    n = len(cols)
    keep = np.zeros(n, bool)
    keep[[0, -1]] = True
    st = [(0, n - 1)]
    s = cols[:, 0]
    rad_lim = math.radians(max_deg) if max_deg > 0 else 0.0
    while st:
        a, b = st.pop()
        if b - a < 2:
            continue
        t = ((s[a + 1:b] - s[a]) / max(s[b] - s[a], 1e-9))[:, None]
        err = (np.abs(cols[a + 1:b, 1:] - cols[a, 1:] - t * (cols[b, 1:] - cols[a, 1:])) / tol).max(1)
        k = int(err.argmax())
        dy_over = cols.shape[1] > 3 and abs(float(cols[b, 3] - cols[a, 3])) > max_dy_m
        ang_over = False
        if rad_lim > 0 and b - a >= 2:
            # Check total chord turn across [a..b] by comparing tangent near a and near b
            da = cols[a + 1, 1:3] - cols[a, 1:3]
            db = cols[b, 1:3] - cols[b - 1, 1:3]
            la, lb = math.hypot(*da), math.hypot(*db)
            if la > 1e-4 and lb > 1e-4:
                ang = math.acos(max(-1.0, min(1.0, float((da[0] * db[0] + da[1] * db[1]) / (la * lb)))))
                ang_over = ang > rad_lim
        if err[k] > 1 or s[b] - s[a] > max_seg_m or dy_over or ang_over:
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


def shape_roads(edges, pos, dem, log=print, *, max_grade=MAX_GRADE, max_bank=MAX_BANK, pad_grade=PAD_GRADE, smooth_m=SMOOTH_M, bend_extra_r=3.5, min_elev=0.6, smooth_plan=False, smooth_bends=False, true_bank=False, bank_smooth_m=38.0):
    """Fill in each edge's final polyline: e['pts'] = rows of x, z, y, bank, and node pads. -> (node data, stats).

    smooth_bends: every bend as wide as stays within 0.4 m of its corner, in fine steps. For streets whose line is fitted to real curbs: smooth_plan pulls their bends off them."""
    for e in edges:
        e["xy"] = smooth_plan_spline(e["xy"], e["hw"], bend_extra_r, max_off=0.2 if e.get("true_line") else 1.6, measured=bool(e.get("true_line"))) if smooth_plan else round_bends(e["xy"], e["hw"] + bend_extra_r, 3.0, 0.4) if smooth_bends else round_bends(e["xy"], e["hw"] + bend_extra_r)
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
    planes = fit_pads(edges, pos, R, grp, arms, dem, pad_grade=pad_grade, min_elev=min_elev)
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

        prof[i] = profile(e, 0, R[e["a"]], R[e["b"]], planes[grp[e["a"]]], planes[grp[e["b"]]], t_fn, f if b else None,
                          smooth_m=smooth_m, max_grade=max_grade, min_elev=min_elev)

    for i in range(len(edges)):
        if not same[i]:
            solve(i)

    by_group = defaultdict(set)
    for i, e in enumerate(edges):
        by_group[grp[e["a"]]].add(i)
        by_group[grp[e["b"]]].add(i)
    for _ in range(14):  # short steep links: give the slope more room by shrinking the pads and easing them toward each other
        bad = [i for i in prof if prof[i][2] > max_grade + 0.005]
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
            if smooth_bends:
                s = apart(s)
            p = at_arc(e["xy"], e["arc"], s)
            y = plane_y(pa, p[:, 0], p[:, 1])
            m = miters(p)
            bank = m @ pa[3:5]
            must = np.ones(len(s), bool)
        else:
            ps, py, w = prof[i]
            worst = max(worst, w)
            steep += w > max_grade + 0.02
            s = np.unique(np.concatenate([e["arc"], ps]).round(4))
            s = s[np.concatenate([[True], np.diff(s) > 0.02])]
            s[-1] = L
            if smooth_bends:
                s = apart(s)
            p = at_arc(e["xy"], e["arc"], s)
            y = np.interp(s, ps, py)
            m = miters(p)
            in_a, in_b = s <= ra + 1e-3, s >= L - rb - 1e-3
            y[in_a] = plane_y(pa, p[in_a, 0], p[in_a, 1])
            y[in_b] = plane_y(pb, p[in_b, 0], p[in_b, 1])
            hw = e["hw"]
            measured = bool(e.get("true_line"))  # the survey's own camber: kept up to what roads are built with, and hardly smoothed
            bank_cap, bank_sm = (max(max_bank, 0.18), min(float(bank_smooth_m), 6.0)) if measured else (max_bank, float(bank_smooth_m))
            if e["flags"] & 3:
                raw = np.zeros(len(s))
            elif true_bank or measured:
                # Sample cross-slope across multiple interior stencils strictly inside [-0.6*hw, +0.6*hw] and take the
                # elementwise median so an uphill roadcut cliff or culvert grazing one edge never contaminates asphalt camber.
                d_step = max(0.8, 0.28 * hw)
                offs = (-0.32 * hw, -0.10 * hw, 0.10 * hw, 0.32 * hw)
                stencils = np.stack([
                    (dem(p[:, 0] + m[:, 0] * (c + 0.5 * d_step), p[:, 1] + m[:, 1] * (c + 0.5 * d_step))
                     - dem(p[:, 0] + m[:, 0] * (c - 0.5 * d_step), p[:, 1] + m[:, 1] * (c - 0.5 * d_step))) / d_step
                    for c in offs
                ], axis=0)
                raw = np.clip(np.median(stencils, axis=0), -bank_cap, bank_cap)
                if len(s) >= 6:
                    s_uni = np.linspace(s[0], s[-1], max(6, int(math.ceil(L / 2.0)) + 1))
                    h_b = s_uni[1] - s_uni[0]
                    r_uni = np.interp(s_uni, s, raw)
                    lam_b = (max(4.0, bank_sm) / h_b) ** 4
                    b_sm = r_uni.copy()
                    b_sm[1:-1] = _smooth(r_uni[1:-1], r_uni[0], r_uni[0], r_uni[-1], r_uni[-1], h_b, lam_b)
                    raw = np.clip(np.interp(s, s_uni, b_sm), -bank_cap, bank_cap)
            else:
                raw = np.clip((dem(p[:, 0] + m[:, 0] * hw, p[:, 1] + m[:, 1] * hw) - dem(p[:, 0] - m[:, 0] * hw, p[:, 1] - m[:, 1] * hw)) / (2 * hw), -max_bank, max_bank)
                if smooth_plan and len(s) >= 6:
                    # Smooth cross-slope aggressively along s so roadcuts/culverts never twist the road into lane bumps,
                    # and gently blend inward superelevation on tight hairpins so inside lanes never go violently off-camber.
                    s_uni = np.linspace(s[0], s[-1], max(6, int(math.ceil(L / 2.0)) + 1))
                    h_b = s_uni[1] - s_uni[0]
                    r_uni = np.interp(s_uni, s, raw)
                    # Estimate signed plan curvature kappa (>0 bends right in x,z -> right-side bank should tilt down = negative)
                    p_uni = np.column_stack([np.interp(s_uni, s, p[:, 0]), np.interp(s_uni, s, p[:, 1])])
                    dp = np.gradient(p_uni, h_b, axis=0)
                    ddp = np.gradient(dp, h_b, axis=0)
                    spd = np.maximum(np.hypot(dp[:, 0], dp[:, 1]), 1e-4)
                    kappa = (dp[:, 0] * ddp[:, 1] - dp[:, 1] * ddp[:, 0]) / (spd ** 3)
                    # On sharp bends (R < 35 m), prefer gentle natural inward superelevation (-sign(kappa)) over noisy hillside tilt
                    bend_w = np.clip((np.abs(kappa) - 0.012) / 0.04, 0.0, 0.90)
                    super_bank = np.clip(-kappa * 0.90, -max_bank * 0.85, max_bank * 0.85)
                    target_b = r_uni * (1.0 - bend_w) + super_bank * bend_w
                    lam_b = (38.0 / h_b) ** 4
                    b_sm = target_b.copy()
                    b_sm[1:-1] = _smooth(target_b[1:-1], target_b[0], target_b[0], target_b[-1], target_b[-1], h_b, lam_b)
                    raw = np.clip(np.interp(s, s_uni, b_sm), -max_bank, max_bank)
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
        tol = np.array([0.015, 0.015, 0.01, 0.006 / e["hw"]]) if smooth_plan else np.array([0.05, 0.05, 0.02, 0.02 / e["hw"]])
        cols = np.column_stack([s, p, y, bank])
        if smooth_bends and same[i]:
            cols = cols[thin(cols, tol, max_deg=3.0)]
        if not same[i]:
            cut = [0, *np.nonzero(must)[0].tolist(), len(s) - 1]
            keep = must.copy()
            for a, b in zip(cut, cut[1:]):
                if b > a:
                    keep[a:b + 1] |= thin(cols[a:b + 1], tol, max_dy_m=55.0 if smooth_plan else math.inf, max_deg=2.2 if smooth_plan else 3.0 if smooth_bends else 0.0)
            cols = cols[keep]
        e["pts"] = cols[:, 1:]
        n_pt += len(cols)
    nodes = {n: {"r": R[n], "grp": grp[n], "y": float(plane_y(planes[grp[n]], *pos[n])), "plane": planes[grp[n]]} for n in grp}
    st = {"points": n_pt, "pad_groups": len(planes), "steepest": round(worst, 3), "streets_over_35pct": int(steep),
          "level_crossings": len(spans), "headroom_min_before": round(min(gaps0, default=0), 1), "headroom_min": round(min(gaps, default=0), 1),
          "headroom_short": int(sum(g < CLEAR_M - 0.6 for g in gaps))}
    log(str(st))
    return nodes, arms, st, [(spans[k], round(g, 1)) for k, g in enumerate(gaps)]
