"""Build the game's road data: site/v3/game/data/roads.bin, roads.json, routes.json and terrain_*.bin.

    DEATHFOG_DATA=<folder with raw/ and grids/> python tools/game/build_roads.py [--out DIR]

Needs raw/osm_city.json, raw/dem_n38w123.tif, grids/terrain_20m.npy and the shipped buildings, ribbons and routes in site/v3/data.
The file layout is a small header plus typed arrays; site/v3/game/world/roads.js reads it (see ARRAYS there).
"""
from __future__ import annotations

import argparse
import hashlib
import heapq
import json
import math
import struct
import sys
import time
from collections import defaultdict
from pathlib import Path

import numpy as np
import shapely

ROOT = Path(__file__).resolve().parents[2]
sys.path[:0] = [str(ROOT), str(Path(__file__).resolve().parent)]

from microclimate.live.ribbons import read_rib  # noqa: E402
from microclimate.live.roadnet import X0, Y0, make_dem_sampler  # noqa: E402
from microclimate.paths import data_dir  # noqa: E402
from curbs import real_widths  # noqa: E402
from roadgraph import F_MEASURED, F_NOCAR, build_topology  # noqa: E402
from roadshape import arc_len, at_arc, fit_widths, miters, part_levels, shape_roads  # noqa: E402

# @sec: constants
TILE_M = 500.0
XZ_Q, Y_Q, BANK_Q = 0.01, 0.002, 1 / 800
HOME_GAP_M = 16.0
WET_GAP_M = 25.0
SIDE_M = 3.0           # sidewalk width the terrain must stay under
BRIDGE_SIDE_M = 0.8    # and on a bridge, which has only an edge there (site/v3/game/render/roads.js)
UNDER_M = 0.15         # how far the terrain stays below the pavement
DISTRICTS = {"potrero": (12480, -8240, 1200), "ggh": (6900, -7330, 1300)}  # centre x, z and half size of the fine terrain (m)


# @sec: inputs
def load_buildings(path):
    """Footprints from buildings.bin as scene polygons, with height. -> (polygons, height m)."""
    b = path.read_bytes()
    nb, npo, nv = struct.unpack_from("<III", b, 4)
    xq, hq, wq = struct.unpack_from("<fff", b, 16)
    o = 28

    def take(t, n):
        nonlocal o
        a = np.frombuffer(b, t, n, o)
        o += a.nbytes + (-a.nbytes) % 4
        return a

    cx, cn, _, bh = (take("<u2", nb).astype(float) for _ in range(4))
    bw, bd, ba = (take("u1", nb).astype(float) for _ in range(3))
    pn = take("u1", npo).astype(int)
    take("<u2", npo)
    ph = take("<u2", npo).astype(float)
    pv = take("<u2", 2 * nv).reshape(-1, 2) * xq * [1, -1]
    th = ba * np.pi / 256
    c, s, x, z = np.cos(th), np.sin(th), cx * xq, -cn * xq
    q = []
    for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
        u, v = i * bw * wq / 2, j * bd * wq / 2
        q.append(np.column_stack([x + u * c + v * s, z - u * s + v * c]))
    polys = list(shapely.polygons(np.stack(q, 1)))
    k = np.concatenate([[0], np.cumsum(pn)])
    polys += [shapely.make_valid(shapely.Polygon(pv[k[i]:k[i + 1]])) for i in range(npo)]
    return np.array(polys), np.concatenate([bh, ph]) * hq


# @sec: junction control
def junction_control(edges, pos, nodes, arms, sig_xy):
    """Signals from mapped signalled crossings, stops from street class. Sets node ctl and, per arm, 0 free, 1 stop, 2 or 3 signal phase."""
    from scipy.spatial import cKDTree

    names = [n for n in nodes if len(arms[n]) >= 3]
    lit = set()
    if names and sig_xy is not None and len(sig_xy):
        P = np.array([pos[n] for n in names])
        r = np.array([nodes[n]["r"] for n in names])
        k_q = min(6, len(names))
        d, ix = cKDTree(P).query(sig_xy, k=k_q, distance_upper_bound=34)
        if k_q == 1:
            d, ix = d[:, None], ix[:, None]
        for dd, ii in zip(d, ix):
            ok = np.isfinite(dd)
            if ok.any():
                k = np.argmin(dd[ok] / r[ii[ok]])
                lit.add(nodes[names[ii[ok][k]]]["grp"])
    mem = defaultdict(list)
    for n in nodes:
        mem[nodes[n]["grp"]].append(n)
    n_sig = n_stop = 0
    for g, ns in mem.items():
        ext = []
        for n in ns:
            nodes[n]["ctl"], nodes[n]["arm"] = 0, [0] * len(arms[n])
            for k, i in enumerate(arms[n]):
                e = edges[i]
                if nodes[e["a"]]["grp"] == nodes[e["b"]]["grp"] and e["arc"][-1] < 45:
                    continue
                xy = e["xy"] if e["a"] == n else e["xy"][::-1]
                p = at_arc(xy, arc_len(xy), np.array([12.0]))[0] - xy[0]
                ext.append((n, k, e, math.atan2(p[1], p[0]), bool(e["lb"] if e["a"] == n else e["lf"])))
        if len(ext) < 3:
            continue
        rank = [-1 if e["flags"] & F_NOCAR else e["cls"] for _, _, e, _, _ in ext]
        top = max(rank)
        if g in lit:
            ax = ext[int(np.argmax([e["hw"] + 10 * q for (_, _, e, _, _), q in zip(ext, rank)]))][3]
            for n, k, e, h, _ in ext:
                nodes[n]["arm"][k] = 2 if abs(math.cos(h - ax)) > 0.7071 else 3
            for n in ns:
                nodes[n]["ctl"] = 2
            n_sig += 1
            continue
        major = [j for j, q in enumerate(rank) if q == top]
        stop = set(range(len(ext))) - set(major)
        if not stop:
            if len(ext) == 3:  # T junction: the stem stops
                c = [(math.cos(ext[i][3] - ext[j][3]), 3 - i - j) for i, j in ((0, 1), (0, 2), (1, 2))]
                stop = {min(c)[1]}
            else:
                stop = set(major)
        for j in stop:
            n, k = ext[j][:2]
            nodes[n]["arm"][k] = 1
            nodes[n]["ctl"] = 1
        n_stop += 1
    return n_sig, n_stop


# @sec: home bases
def home_bases(edges, polys, height):
    """Where trips start and end: one kerb point per building front, at most every HOME_GAP_M on each side. -> per edge list of (s, side, kind)."""
    use = [i for i, e in enumerate(edges) if not e["flags"] & 7 and e["cls"] <= 3 and e["arc"][-1] > 30]
    if not use or polys is None or len(polys) == 0:
        return [[] for _ in edges]
    tree = shapely.STRtree([shapely.LineString(edges[i]["xy"]) for i in use])
    area = shapely.area(polys)
    ctr = shapely.centroid(polys)
    (src, hit), _ = tree.query_nearest(ctr, max_distance=45, return_distance=True, all_matches=False)
    slot = {}
    for b, k in zip(src.tolist(), hit.tolist()):
        if area[b] < 45:
            continue
        i = use[k]
        e = edges[i]
        L = e["arc"][-1]
        s = float(shapely.line_locate_point(tree.geometries[k], ctr[b]))
        if s < 14 or s > L - 14:
            continue
        p = at_arc(e["xy"], e["arc"], np.array([s, min(L, s + 1)]))
        t = p[1] - p[0]
        c = shapely.get_coordinates(ctr[b])[0] - p[0]
        side = 1 if t[0] * c[1] - t[1] * c[0] > 0 else -1
        com = area[b] > 700 or (e["cls"] >= 2 and (area[b] > 260 or height[b] > 13))
        slot.setdefault((i, side, int(s // HOME_GAP_M)), (s, side, int(com)))
    out = [[] for _ in edges]
    for (i, _, _), v in sorted(slot.items()):
        out[i].append(v)
    return [sorted(v)[:255] for v in out]


# @sec: terrain
def ribbon_samples(edges, nodes, pos, box=None, *, bridges=False):
    """Points on every street and sidewalk with the pavement height there. -> (x, z, y). bridges: those on the bridges instead, which are left out otherwise."""
    tunnel = {n for e in edges if e["flags"] & 2 for n in (e["a"], e["b"])} if bridges else ()
    side = BRIDGE_SIDE_M if bridges else SIDE_M
    P = []
    for e in edges:
        if e["flags"] & 3 != (1 if bridges else 0):
            continue
        q = e["pts"]
        if box and (q[:, 0].max() < box[0] or q[:, 0].min() > box[2] or q[:, 1].max() < box[1] or q[:, 1].min() > box[3]):
            continue
        arc = arc_len(q[:, :2])
        m = miters(q[:, :2])
        s = np.linspace(0, arc[-1], max(2, math.ceil(arc[-1] / 3) + 1))
        w = e["hw"] + side + 0.3
        c = [np.interp(s, arc, v) for v in (q[:, 0], q[:, 1], q[:, 2], q[:, 3], m[:, 0], m[:, 1])]
        for f in np.linspace(-w, w, max(5, 2 * math.ceil(w / 3) + 1)):
            P.append(np.column_stack([c[0] + f * c[4], c[1] + f * c[5], c[2] + f * c[3]]))
    a = np.arange(12) * math.pi / 6
    for n, d in nodes.items():
        if bool(d["span"]) != bridges or n in tunnel:
            continue
        for rr in (0.5 * d["r"], d["r"] + side):
            x, z = pos[n][0] + rr * np.cos(a), pos[n][1] + rr * np.sin(a)
            p = d["plane"]
            P.append(np.column_stack([x, z, p[2] + p[3] * (x - p[0]) + p[4] * (z - p[1])]))
    return np.vstack(P) if P else np.zeros((0, 3), dtype=float)


def press_terrain(h, x0, z0, cell, P, *, down_lim=8.0, up_lim=3.0, under_m=UNDER_M, below=None):
    """Move the ground to just under the streets. h[j, i] at x0 + i*cell, z0 + j*cell, cells split (i+1, j) to (i, j+1).
    below: points the ground is only kept under, however far (bridges)."""
    nz, nx = h.shape
    n_meet = 0 if P is None else len(P)
    if below is not None and len(below):
        P = np.vstack([P, below]) if n_meet else below
    if P is None or len(P) == 0:
        return h.astype(float).copy(), 0, 0
    fx, fz = (P[:, 0] - x0) / cell, (P[:, 1] - z0) / cell
    ok = (fx >= 0) & (fz >= 0) & (fx < nx - 1) & (fz < nz - 1)
    if not ok.any():
        return h.astype(float).copy(), 0, 0
    fx, fz, y, meet = fx[ok], fz[ok], P[ok, 2] - under_m, np.arange(len(P))[ok] < n_meet
    i, j = fx.astype(int), fz.astype(int)
    u, v = fx - i, fz - j
    lo = u + v <= 1
    a = np.where(lo, j * nx + i, (j + 1) * nx + i + 1)
    b, d = j * nx + i + 1, (j + 1) * nx + i
    wa, wb, wd = np.where(lo, 1 - u - v, u + v - 1), np.where(lo, u, 1 - v), np.where(lo, v, 1 - u)
    idx, w = np.stack([a, b, d]), np.stack([wa, wb, wd])
    sq = (w * w).sum(0)
    f = h.ravel().astype(float).copy()
    base = f.copy()
    for _ in range(10):  # meet the streets from both sides, gently
        r = np.clip(y - (f[idx] * w).sum(0), -4, 4)[meet]
        num, den = np.zeros(len(f)), np.full(len(f), 0.15)
        for k in range(3):
            np.add.at(num, idx[k][meet], w[k][meet] * r)
            np.add.at(den, idx[k][meet], w[k][meet])
        f = base + np.clip(f + num / den - base, -down_lim, up_lim)
    for k in range(60):  # then never above them
        over = (f[idx] * w).sum(0) - y
        bad = over > 0.004
        if not bad.any():
            break
        full = k > 45
        deck = bad & ~meet  # a bridge: only the corners that stand above it, and no farther than to it, or a hillside beside it becomes a pit
        if deck.any():
            c, yd = f[idx[:, deck]], y[deck]
            wd = w[:, deck] * (c > yd)
            c = np.where(c > yd, yd if full else np.maximum(yd, c - over[deck] * wd / (wd * wd).sum(0)), c)
            bad &= meet
        for q in range(3):
            np.minimum.at(f, idx[q, bad], f[idx[q, bad]] - (over[bad] if full else over[bad] * w[q, bad] / sq[bad]))
        if deck.any():
            np.minimum.at(f, idx[:, deck], c)
    over = (f[idx] * w).sum(0) - y
    return f.reshape(nz, nx), int((over > under_m).sum()), len(y)


def write_terrain(path, h, x0, z0, cell, *, fmt="auto"):
    """Write terrain binary: DFT1 (int16 cm deltas within +-300 m) or DFT2 (unlimited elevation with float32 y_base & y_scale)."""
    h = np.asarray(h, dtype=np.float64)
    use_dft1 = fmt == "DFT1" or (fmt == "auto" and float(h.min()) >= -300.0 and float(h.max()) <= 300.0 and abs(float(h[0, 0])) <= 300.0)
    if use_dft1:
        q = np.round(np.clip(h, -300, 300) * 100).astype(np.int32)
        d = np.diff(q, axis=1, prepend=0)
        d[:, 0] = np.diff(q[:, 0], prepend=0)
        assert np.abs(d).max() < 32768
        path.write_bytes(struct.pack("<4sIIfff", b"DFT1", h.shape[1], h.shape[0], x0, z0, cell) + d.astype("<i2").tobytes())
        return
    y_base = float(h[0, 0])
    y_scale = 0.01
    while True:
        q = np.round((h - y_base) / y_scale).astype(np.int32)
        d = np.diff(q, axis=1, prepend=0)
        d[:, 0] = np.diff(q[:, 0], prepend=0)
        if int(np.abs(d).max()) < 32767:
            break
        y_scale *= 2.0
    path.write_bytes(struct.pack("<4sIIfffff", b"DFT2", h.shape[1], h.shape[0], x0, z0, cell, y_base, y_scale) + d.astype("<i2").tobytes())


# @sec: routes
def run_columns(src, rib):
    """Weather columns of each run, on both sides of its street, for the wetness figures people read. -> {run id: [columns in each 20 m of the run]}."""
    R, out = read_rib(rib), {}
    for r in json.loads(src.read_text())["routes"]:
        k = np.flatnonzero((R["mask"] >> r["index"] & 1 == 1) & (R["cls"] == 0))
        p, s = np.array(r["poly"], float)[:, [0, 2]], np.array(r["s"], float)
        q = R["pos"].reshape(-1, 3)[k][:, [0, 2]].astype(float)
        a, d = p[:-1], np.diff(p, axis=0)
        L2 = (d * d).sum(1)
        L2[L2 == 0] = 1
        t = np.clip(((q[:, None] - a) * d).sum(2) / L2, 0, 1)
        near = ((q[:, None] - a - t[..., None] * d) ** 2).sum(2).argmin(1)
        i = np.arange(len(k))
        arc = np.floor((s[near] + t[i, near] * np.diff(s)[near]) / 20).astype(int)
        out[r["id"]] = [k[arc == b].tolist() for b in range(arc.max() + 1)]
    return out


def match_routes(edges, nodes, pos, src):
    """Lay the six runs of routes.json on the graph. -> list of routes, each an ordered list of [edge, +1 or -1]."""
    lines = [shapely.LineString(e["pts"][:, :2]) for e in edges]
    tree = shapely.STRtree(lines)
    adj = defaultdict(list)
    for i, e in enumerate(edges):
        adj[e["a"]].append((i, e["b"], 1))
        adj[e["b"]].append((i, e["a"], -1))
    out = []
    for r in json.loads(src.read_text())["routes"]:
        ln = shapely.LineString([(p[0], p[2]) for p in r["poly"]])

        def cost(i):
            q = shapely.points(at_arc(edges[i]["pts"][:, :2], arc_len(edges[i]["pts"][:, :2]), np.linspace(0, lines[i].length, 5)))
            return lines[i].length * (1 + 0.6 * float(shapely.distance(ln, q).mean()))

        def snap(p):
            q = shapely.Point(p)
            c = [int(i) for i in tree.query(q.buffer(25))]
            return min(c, key=lambda i: lines[i].distance(q) + 0.3 * float(np.mean([ln.distance(shapely.Point(v)) for v in edges[i]["pts"][[0, -1], :2]])))

        p0, p1 = (r["poly"][0][0], r["poly"][0][2]), (r["poly"][-1][0], r["poly"][-1][2])
        e0, e1 = snap(p0), snap(p1)
        s0, s1 = lines[e0].project(shapely.Point(p0)), lines[e1].project(shapely.Point(p1))
        dist, prev, q, tick = {}, {}, [], 2
        for i, n, d in ((e0, edges[e0]["b"], 1), (e0, edges[e0]["a"], -1)):
            c = (lines[e0].length - s0 if d > 0 else s0) * (cost(e0) / lines[e0].length)
            heapq.heappush(q, (c, len(q), n, None, [i, d]))
        while q:
            c, _, n, frm, via = heapq.heappop(q)
            if n in dist:
                continue
            dist[n], prev[n] = c, (frm, via)
            if c > 30000:
                break
            for i, m, d in adj[n]:
                if m not in dist and i != e1:
                    heapq.heappush(q, (c + cost(i), tick, m, n, [i, d]))
                    tick += 1
        ends = [(dist.get(edges[e1]["a"], 1e9) + s1, edges[e1]["a"], 1), (dist.get(edges[e1]["b"], 1e9) + lines[e1].length - s1, edges[e1]["b"], -1)]
        _, n, d1 = min(ends, key=lambda t: t[0])
        path = [[e1, d1]]
        while n is not None:
            n, via = prev[n]
            path.append(via)
        path.reverse()
        # drop a first or last piece that is only the far side of a junction
        if len(path) > 1 and (lines[path[0][0]].length - s0 if path[0][1] > 0 else s0) < 3:
            path = path[1:]
            s0 = 0.0 if path[0][1] > 0 else lines[path[0][0]].length
        if len(path) > 1 and (s1 if path[-1][1] > 0 else lines[path[-1][0]].length - s1) < 3:
            path = path[:-1]
            s1 = lines[path[-1][0]].length if path[-1][1] > 0 else 0.0
        ys = [np.interp(s, arc_len(edges[i]["pts"][:, :2]), edges[i]["pts"][:, 2]) for i, s in ((path[0][0], s0), (path[-1][0], s1))]
        L = sum(lines[i].length for i, _ in path) - (s0 if path[0][1] > 0 else lines[path[0][0]].length - s0) - (lines[path[-1][0]].length - s1 if path[-1][1] > 0 else s1)
        off = max(ln.distance(shapely.Point(v)) for i, _ in path[1:-1] for v in edges[i]["pts"][:, :2]) if len(path) > 2 else 0
        line = []
        for k, (i, d) in enumerate(path):
            q = edges[i]["pts"][:, :3]
            a = arc_len(q[:, :2])
            lo, hi = 0.0, a[-1]
            if k == 0:
                lo, hi = (s0, hi) if d > 0 else (lo, s0)
            if k == len(path) - 1:
                lo, hi = (lo, s1) if d > 0 else (s1, hi)
            s = np.unique(np.concatenate([[lo], a[(a > lo) & (a < hi)], [hi]]))
            v = np.column_stack([np.interp(s, a, q[:, c]) for c in range(3)])
            line += (v if d > 0 else v[::-1]).tolist()
        poly = [[round(v, 2) for v in (p[0], p[2], p[1])] for p in line]
        out.append({"poly": poly, "zone": r["zone"], "drop_m": round(float(ys[0] - ys[1]), 1), "id": r["id"], "name": r["name"], "color": r["color"], "district": r["zone"], "edges": path, "s0": round(float(s0), 2), "s1": round(float(s1), 2),
                    "start": r["start"]["label"], "end": r["end"]["label"], "length": round(float(L), 1), "drop": round(float(ys[0] - ys[1]), 1)})
        print(r["id"], len(path), "edges", round(L), "m, was", r["length_m"], "; furthest from the old line", round(off, 1), "m")
    return out


# @sec: pack
def pack(edges, nodes, pos, arms, homes, wet_xy, passages):
    """Sort by tile, quantise and write the arrays. -> (bytes, new edge order, header, streets)."""
    from scipy.spatial import cKDTree

    mid = np.array([e["pts"][len(e["pts"]) // 2, :2] for e in edges])
    tk = np.floor(mid / TILE_M).astype(int)
    order = np.lexsort((mid[:, 0], tk[:, 0], tk[:, 1]))
    new = {int(o): k for k, o in enumerate(order)}
    E = [edges[i] for i in order]
    nid = {}
    for e in E:
        for n in (e["a"], e["b"]):
            nid.setdefault(n, len(nid))
    N = list(nid)
    streets = sorted({e["name"] for e in E})
    st = {s: k for k, s in enumerate(streets)}
    A = []

    def add(name, dtype, v):
        v = np.asarray(v)
        i = np.iinfo(dtype)
        assert len(v) == 0 or (v.min() >= i.min and v.max() <= i.max), (name, v.min(), v.max())
        A.append((name, dtype, v.astype(dtype)))

    grp = {}
    for n in N:
        grp.setdefault(nodes[n]["grp"], len(grp))
    NX = np.array([[round(pos[n][0] / XZ_Q), round(pos[n][1] / XZ_Q), round(nodes[n]["y"] / Y_Q)] for n in N])
    for k, c in enumerate(("nodeX", "nodeZ", "nodeY")):
        add(c, "<i4", NX[:, k])
    add("nodeR", "<u2", [round(nodes[n]["r"] * 100) for n in N])
    add("nodeGx", "<i2", [round(nodes[n]["plane"][3] * 1e5) for n in N])
    add("nodeGz", "<i2", [round(nodes[n]["plane"][4] * 1e5) for n in N])
    add("nodeGroup", "<u2", [grp[nodes[n]["grp"]] for n in N])
    add("nodeCtl", "u1", [nodes[n]["ctl"] for n in N])
    add("nodeDeg", "u1", [len(arms[n]) for n in N])
    # arms are sorted by angle in (x, z); counter-clockwise seen from above (north up) is the reverse of that
    add("nodeEdge", "<u2", [new[i] for n in N for i in arms[n][::-1]])
    add("nodeArm", "u1", [a for n in N for a in nodes[n]["arm"][::-1]])
    add("edgeA", "<u2", [nid[e["a"]] for e in E])
    add("edgeB", "<u2", [nid[e["b"]] for e in E])
    add("edgeHalfW", "<u2", [round(e["hw"] * 100) for e in E])
    add("edgeClass", "u1", [e["cls"] for e in E])
    add("edgeLanes", "u1", [e["lf"] | e["lb"] << 4 for e in E])
    add("edgeMph", "u1", [e["mph"] for e in E])
    add("edgeStreet", "<u2", [st[e["name"]] for e in E])
    add("edgeFlags", "u1", [e["flags"] | (F_MEASURED if e.get("curb") else 0) for e in E])
    add("edgePts", "<u2", [len(e["pts"]) for e in E])
    max_bank_abs = max((float(np.abs(e["pts"][:, 3]).max()) for e in E if len(e["pts"])), default=0.0)
    bank_q = BANK_Q if max_bank_abs <= 127.0 * BANK_Q else max_bank_abs / 127.0
    D, B = [], []
    for e in E:
        q = np.column_stack([np.round(e["pts"][:, :2] / XZ_Q), np.round(e["pts"][:, 2] / Y_Q)]).astype(int)
        q[0], q[-1] = NX[nid[e["a"]]], NX[nid[e["b"]]]
        D.append(np.diff(q, axis=0))
        B.append(np.round(e["pts"][:, 3] / bank_q).astype(int))
    D = np.vstack(D)
    for k, c in enumerate(("dx", "dz", "dy")):
        add(c, "<i2", D[:, k])
    add("bank", "i1", np.clip(np.concatenate(B), -127, 127))
    H = [homes[i] for i in order]
    add("homeN", "u1", [len(h) for h in H])
    add("homeS", "u1", [round(255 * s / e["arc"][-1]) for h, e in zip(H, E) for s, _, _ in h])
    add("homeBits", "u1", [(1 if side > 0 else 0) | kind << 1 for h in H for _, side, kind in h])
    if wet_xy is not None and len(wet_xy):
        Q = []
        for e in E:
            L = e["arc"][-1]
            Q.append(at_arc(e["xy"], e["arc"], np.linspace(0, L, max(2, math.floor(L / WET_GAP_M + 0.5) + 1))))
        add("wetN", "u1", [len(q) for q in Q])
        _, w = cKDTree(wet_xy).query(np.vstack(Q))
        for k, c in enumerate(("wet0", "wet1", "wet2")):
            add(c, "u1", w >> 8 * k & 255)
        n_wet = len(wet_xy)
    else:
        add("wetN", "u1", [0] * len(E))
        for c in ("wet0", "wet1", "wet2"):
            add(c, "u1", np.zeros(0, dtype="u1"))
        n_wet = 0
    add("passages", "<u4", passages)
    tiles = []
    for t, k in zip(map(tuple, tk[order].tolist()), range(len(E))):
        if tiles and tuple(tiles[-1][:2]) == t:
            tiles[-1][3] += 1
        else:
            tiles.append([*t, k, 1])
    head = {"v": 1, "xzQ": XZ_Q, "yQ": Y_Q, "bankQ": bank_q, "tileM": TILE_M, "nWet": n_wet, "arrays": []}
    body = b""
    for name, dt, v in A:
        body += b"\0" * (-len(body) % 4)
        head["arrays"].append([name, dt[-2:], len(body), len(v)])
        body += v.tobytes()
    h = json.dumps(head, separators=(",", ":")).encode()
    h += b" " * (-len(h) % 4)
    return struct.pack("<4sI", b"DFR1", len(h)) + h + body, new, {**head, "tiles": tiles}, streets


# @sec: command
def main():
    """Build everything and print what changed."""
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--out", type=Path, default=ROOT / "site" / "v3" / "game" / "data")
    ap.add_argument("--curbs", action="store_true", help="real widths from raw/sf_curbs.json.gz (tools/game/curbs.py) instead of the street's class")
    ap.add_argument("--box", type=lambda s: [float(v) for v in s.split(",")], help="with --curbs: only streets inside x0,z0,x1,z1 (scene metres)")
    a = ap.parse_args()
    out = a.out
    out.mkdir(parents=True, exist_ok=True)
    t0 = time.time()
    dd, sd = data_dir(), ROOT / "site" / "v3" / "data"
    ter = np.load(dd / "grids" / "terrain_20m.npy").astype(float)
    d = make_dem_sampler(dd / "raw" / "dem_n38w123.tif")

    def dem(x, z):
        return d(np.asarray(x) + X0, Y0 - np.asarray(z))

    def land(x, y):
        i, j = np.floor((x - X0) / 20).astype(int), np.floor((y - Y0) / 20).astype(int)
        ok = (i >= 0) & (j >= 0) & (i < ter.shape[0]) & (j < ter.shape[1])
        ok[ok] = ter[i[ok], j[ok]] > 0.5
        return ok

    polys, height = load_buildings(sd / "buildings.bin")
    edges, pos, sig, st1 = build_topology(dd / "raw" / "osm_city.json", land)
    if a.curbs:
        st1 = {**st1, "curbs": real_widths(edges, pos, dd / "raw" / "sf_curbs.json.gz", polys, a.box)}
    cut = fit_widths(edges, polys)
    part_levels(edges, dem)
    nodes, arms, st2, _ = shape_roads(edges, pos, dem)
    n_sig, n_stop = junction_control(edges, pos, nodes, arms, sig)
    homes = home_bases(edges, polys, height)
    print("signals", n_sig, "stop junctions", n_stop, "home bases", sum(map(len, homes)), round(time.time() - t0, 1), "s")

    mid = [shapely.LineString(e["xy"]) for e in edges if not e["flags"] & 3]
    passages = np.unique(shapely.STRtree(polys).query(mid, predicate="dwithin", distance=1.3)[1])
    print("buildings standing on a street's middle, made passable:", len(passages))
    wet = []
    for p in (sd / "ribbons.bin", sd.parent / "live" / "ribbons_city.bin"):
        wet.append(read_rib(p)["pos"].reshape(-1, 3)[:, [0, 2]])
    blob, new, head, streets = pack(edges, nodes, pos, arms, homes, np.vstack(wet), passages)
    (out / "roads.bin").write_bytes(blob)
    routes = match_routes(edges, nodes, pos, sd / "routes.json")
    cols = run_columns(sd / "routes.json", sd / "ribbons.bin")
    for r in routes:
        r["wetCols"] = cols[r["id"]]
        r["edges"] = [[new[i], k] for i, k in r["edges"]]
    (out / "routes.json").write_text(json.dumps({"routes": routes}, separators=(",", ":")))

    for n, dn in nodes.items():
        dn["span"] = all(edges[i]["flags"] & 3 for i in arms[n])
    h = ter[:, ::-1].T  # j now runs with z (north to south)
    z0 = -20.0 * (ter.shape[1] - 1)
    H, bad, tot = press_terrain(h, 0.0, z0, 20.0, ribbon_samples(edges, nodes, pos))
    write_terrain(out / "terrain_city.bin", H, 0.0, z0, 20.0)
    dist = {}
    print("terrain city: points above the pavement", bad, "of", tot)
    for name, (cx, cz, r) in DISTRICTS.items():
        a, b = cx - r, cz - r
        g = np.arange(0, 2 * r + 1, 10.0)
        X, Z = np.meshgrid(a + g, b + g)
        f = dem(X.ravel(), Z.ravel()).reshape(X.shape)
        F, bad, tot = press_terrain(f, a, b, 10.0, ribbon_samples(edges, nodes, pos, (a - 30, b - 30, a + 2 * r + 30, b + 2 * r + 30)))
        write_terrain(out / f"terrain_{name}.bin", F, a, b, 10.0)
        print("terrain", name, ": points above the pavement", bad, "of", tot)
        dist[name] = {"terrain": f"terrain_{name}.bin", "x0": a, "z0": b, "size": 2 * r}
    hh = hashlib.sha256()
    for f in ("roads.bin", "routes.json", "terrain_city.bin", *(v["terrain"] for v in dist.values())):
        hh.update((out / f).read_bytes())
    hh.update((sd / "buildings.bin").read_bytes())
    stats = {**st1, **st2, "streets_narrowed": cut, "signals": n_sig, "stop_junctions": n_stop, "homes": sum(map(len, homes))}
    (out / "roads.json").write_text(json.dumps({"worldId": hh.hexdigest()[:16], "bytes": len(blob), "tiles": head["tiles"], "districts": dist, "streets": streets, "stats": stats}, separators=(",", ":")))
    print("done", round(time.time() - t0, 1), "s")


if __name__ == "__main__":
    main()
