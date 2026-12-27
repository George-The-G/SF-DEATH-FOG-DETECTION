"""Street topology for the game: OpenStreetMap ways to one clean, connected graph.

Fixes what makes the viewer's road build hard to play on: pieces cut off at bridges, streets that cross without a
junction, dead ends that stop on another street, and stubs a few metres long. Every edge runs node centre to node centre.
Coordinates here are scene metres (x east, z minus north).
"""
from __future__ import annotations

import json
import math
import re
from collections import defaultdict

import numpy as np
from shapely import STRtree
from shapely.geometry import LineString, Point

from microclimate.live.roadnet import RIDE_HIGHWAYS, X0, Y0, way_layer

# @sec: constants
F_BRIDGE, F_TUNNEL, F_NOCAR = 1, 2, 4
F_MEASURED = 8  # in roads.bin only: its width comes from the city's curb records (curbs.py), so cars park on the road (site/v3/game/world/parking.js)
STUB_M = 6.0        # edges shorter than this between two junctions are collapsed
LANE_M, PARK_M = 3.2, 2.3
CLASS = {"living_street": 0, "residential": 0, "unclassified": 0, "service": 0, "tertiary": 1, "tertiary_link": 1, "secondary": 2,
         "secondary_link": 2, "primary": 3, "primary_link": 3, "trunk": 4, "trunk_link": 4, "motorway_link": 4}
SPEED_MPH = {0: 25, 1: 25, 2: 25, 3: 30, 4: 35}
ALLEY = re.compile(r"\b(Alley|Lane|Place|Row|Path|Walk)$")


# @sec: tags
def _int(v, default):
    """First whole number in an OSM tag, else default."""
    m = re.match(r"\s*(\d+)", str(v or ""))
    return int(m.group(1)) if m else default


def way_attrs(t: dict) -> dict:
    """Class, lanes each way, speed, width and flags of one OSM way, in the direction the way is drawn."""
    hw = t["highway"]
    cls, link = CLASS[hw], hw.endswith("_link")
    ow = t.get("oneway", "no")
    one = ow in ("yes", "1", "true", "-1") or t.get("junction") in ("roundabout", "circular") or (link and ow != "no")
    n = _int(t.get("lanes"), 0)
    if one:
        f = n or (1 if link or cls < 2 else 2)
        b = 0
    else:
        n = n or (4 if cls >= 3 else 2)
        f = _int(t.get("lanes:forward"), 0)
        b = _int(t.get("lanes:backward"), 0)
        if not f and not b:
            f = max(1, (n + 1) // 2)
            b = max(1, n // 2)
        f, b = f or max(1, n - b), b or max(1, n - f)
    f, b = min(f, 5), min(b, 5)
    if ow == "-1":
        f, b = 0, f
    lanes = f + b
    alley = bool(ALLEY.search(t.get("name", ""))) and cls == 0
    if link:
        w = lanes * 3.6 + 1.2
    elif hw == "living_street" or alley:
        w = 6.6
    elif one and cls >= 1:
        w = lanes * LANE_M + PARK_M + 1.1
    else:
        w = lanes * LANE_M + 2 * PARK_M
    lay = way_layer(t)
    fl = F_BRIDGE if t.get("bridge", "no") != "no" else F_TUNNEL if t.get("tunnel", "no") not in ("no", "building_passage") else 0
    if t.get("motor_vehicle") in ("no", "private") or t.get("access") in ("no", "private"):
        fl |= F_NOCAR
    return {"cls": cls, "lf": f, "lb": b, "mph": min(45, _int(t.get("maxspeed"), SPEED_MPH[cls])), "w": min(24.0, w),
            "flags": fl, "layer": lay, "name": t.get("name", "") or "(unnamed)"}


UNPAVED_SURFACES = {"unpaved", "dirt", "gravel", "fine_gravel", "ground", "earth", "mud", "sand", "grass", "rock", "woodchips", "pebblestone"}


def load_osm(path, land=None, *, x0=X0, y0=Y0, epsg=32610, include_highways=RIDE_HIGHWAYS, paved_only=False):
    """Read the OSM extract. -> (segments, node positions, set of OSM nodes that carry a signalled crossing)."""
    from pyproj import Transformer

    ll, ways, sig = {}, [], []
    for e in json.loads(path.read_text(encoding="utf-8"))["elements"]:
        t = e.get("tags", {})
        if e["type"] == "node":
            ll[e["id"]] = (e["lon"], e["lat"])
        elif t.get("highway") in include_highways and t.get("area") != "yes":
            if paved_only and (t.get("surface", "").lower() in UNPAVED_SURFACES or "tracktype" in t):
                continue
            ways.append((e["id"], e["nodes"], t))
        elif t.get("footway") == "crossing" or t.get("highway") == "footway":
            if t.get("crossing:signals") in ("yes", "separate", "yes/no") or t.get("crossing") in ("traffic_signals", "pedestrian_signals"):
                sig.extend(e["nodes"])
    ids = sorted({n for _, ns, _ in ways for n in ns if n in ll})
    if not ids:
        return [], {}, set()
    x, y = Transformer.from_crs(4326, epsg, always_xy=True).transform([ll[n][0] for n in ids], [ll[n][1] for n in ids])
    x, y = np.asarray(x), np.asarray(y)
    ok = land(x, y) if land is not None else np.ones(len(x), dtype=bool)
    pos = {n: (float(a - x0), float(-(b - y0))) for n, a, b in zip(ids, x, y)}
    dry = dict(zip(ids, ok.tolist()))
    segs, seen = [], set()
    for _, ns, t in sorted(ways):
        at = way_attrs(t)
        ns = [n for n in ns if n in pos]
        for a, b in zip(ns, ns[1:]):
            k = (min(a, b), max(a, b))
            if a == b or k in seen or not (dry[a] or dry[b]):
                continue
            seen.add(k)
            segs.append({"a": a, "b": b, "xy": np.array([pos[a], pos[b]]), **at})
    return segs, pos, set(sig) & set(pos)


# @sec: graph edits
def flip(e: dict) -> dict:
    """The same edge drawn the other way."""
    return {**e, "a": e["b"], "b": e["a"], "xy": e["xy"][::-1], "lf": e["lb"], "lb": e["lf"]}


def length(xy) -> float:
    """Length of a polyline."""
    return float(np.hypot(*np.diff(xy, axis=0).T).sum())


def incident(edges):
    """node -> list of edge indices (a loop is listed twice)."""
    inc = defaultdict(list)
    for i, e in enumerate(edges):
        inc[e["a"]].append(i)
        inc[e["b"]].append(i)
    return inc


def _same_road(p, q):
    return all(p[k] == q[k] for k in ("cls", "lf", "lb", "name", "flags", "layer"))


def chain(edges):
    """Join edges that meet at a plain two-way node and carry the same road."""
    inc = incident(edges)
    alive = [True] * len(edges)
    for n in list(inc):
        ids = inc[n]
        if len(ids) != 2 or ids[0] == ids[1]:
            continue
        i, j = ids
        p, q = edges[i], edges[j]
        p = p if p["b"] == n else flip(p)
        q = q if q["a"] == n else flip(q)
        if p["a"] == q["b"] or not _same_road(p, q):
            continue
        lp, lq = length(p["xy"]), length(q["xy"])
        m = {**p, "b": q["b"], "xy": np.vstack([p["xy"], q["xy"][1:]]), "w": (p["w"] * lp + q["w"] * lq) / max(lp + lq, 1e-6), "mph": max(p["mph"], q["mph"])}
        edges[i] = m
        alive[j] = False
        inc[m["b"]] = [i if k == j else k for k in inc[m["b"]]]
        inc[n] = []
    return [e for e, a in zip(edges, alive) if a]


def split_at(edges, cuts, pos):
    """cuts: edge index -> list of (distance along, node id). Splits each edge there."""
    out = []
    for i, e in enumerate(edges):
        if i not in cuts:
            out.append(e)
            continue
        xy = e["xy"]
        arc = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(xy, axis=0).T))])
        prev_s, prev_n = 0.0, e["a"]
        for s, n in sorted(cuts[i]) + [(float(arc[-1]), e["b"])]:
            if n == prev_n:
                continue
            mid = xy[(arc > prev_s + 1e-3) & (arc < s - 1e-3)]
            out.append({**e, "a": prev_n, "b": n, "xy": np.vstack([[pos[prev_n]], mid, [pos[n]]])})
            prev_s, prev_n = s, n
    return out


def join_crossings(edges, pos):
    """Add a junction where two streets on the same level cross without one."""
    lines = [LineString(e["xy"]) for e in edges]
    tree = STRtree(lines)
    I, J = tree.query(lines, predicate="crosses")
    cuts, n_new = defaultdict(list), 0
    for i, j in zip(I.tolist(), J.tolist()):
        a, b = edges[i], edges[j]
        if i >= j or a["layer"] != b["layer"] or (a["flags"] ^ b["flags"]) & 3:
            continue
        hit = lines[i].intersection(lines[j])
        for p in getattr(hit, "geoms", [hit]):
            if p.geom_type != "Point":
                continue
            si, sj = lines[i].project(p), lines[j].project(p)
            if min(math.hypot(p.x - pos[n][0], p.y - pos[n][1]) for n in {a["a"], a["b"], b["a"], b["b"]}) < 1.0 and {a["a"], a["b"]} & {b["a"], b["b"]}:
                continue
            nid = f"x{n_new}"
            n_new += 1
            pos[nid] = (p.x, p.y)
            cuts[i].append((si, nid))
            cuts[j].append((sj, nid))
    return split_at(edges, cuts, pos), n_new


def join_dead_ends(edges, pos):
    """Connect a dead end that already stops on another street's pavement (its end is within that street's half width + 1 m)."""
    inc = incident(edges)
    lines = [LineString(e["xy"]) for e in edges]
    tree = STRtree(lines)
    cuts, moved, n_join = defaultdict(list), {}, 0
    for n, ids in inc.items():
        if len(ids) != 1:
            continue
        me = edges[ids[0]]
        p = Point(pos[n])
        best = None
        for j in tree.query(p.buffer(14)).tolist():
            o = edges[j]
            if j == ids[0] or n in (o["a"], o["b"]) or o["layer"] != me["layer"] or {o["a"], o["b"]} & {me["a"], me["b"]}:
                continue
            d = lines[j].distance(p)
            if d <= o["w"] / 2 + 1.0 and (best is None or d < best[0]):
                best = (d, j)
        if best:
            j = best[1]
            s, L = lines[j].project(p), lines[j].length
            o = edges[j]
            if s < STUB_M or s > L - STUB_M:
                moved[n] = o["a"] if s < STUB_M else o["b"]
            else:
                q = lines[j].interpolate(s)
                pos[n] = (q.x, q.y)
                cuts[j].append((s, n))
            n_join += 1
    edges = split_at(edges, cuts, pos)
    return relabel(edges, moved, pos), n_join


def relabel(edges, to, pos):
    """Replace node ids by a map, drop edges that vanish, and pin polylines to their nodes."""
    def root(n):
        seen = set()
        while n in to and n not in seen:
            seen.add(n)
            n = to[n]
        return min(seen, key=str) if n in seen else n  # two ends pointing at each other settle on one of them

    out = []
    for e in edges:
        a, b = root(e["a"]), root(e["b"])
        xy = e["xy"].copy()
        xy[0], xy[-1] = pos[a], pos[b]
        if a == b and length(xy) < 25:
            continue
        out.append({**e, "a": a, "b": b, "xy": xy})
    return out


def collapse_stubs(edges, pos):
    """Merge the two ends of every edge shorter than STUB_M, unless one end is a dead end (then the stub is dropped)."""
    inc = incident(edges)
    to, drop, touched = {}, set(), set()
    for i in sorted(range(len(edges)), key=lambda k: length(edges[k]["xy"])):
        e = edges[i]
        if length(e["xy"]) >= STUB_M:
            break
        a, b = e["a"], e["b"]
        if len(inc[a]) == 1 or len(inc[b]) == 1:
            drop.add(i)
            continue
        if a in touched or b in touched:
            continue
        touched |= {a, b}
        wa, wb = len(inc[a]), len(inc[b])
        pos[a] = tuple((wa * np.array(pos[a]) + wb * np.array(pos[b])) / (wa + wb))
        to[b] = a
    n = len(to) + len(drop)
    return relabel([e for i, e in enumerate(edges) if i not in drop], to, pos), n


def split_loops(edges, pos):
    """Give an edge that starts and ends at the same node, or doubles another edge exactly, a node in the middle."""
    cuts, seen = {}, set()
    for i, e in enumerate(edges):
        if e["a"] == e["b"]:
            L = length(e["xy"])
            ln = LineString(e["xy"])
            ids = [(L / 3, f"l{i}a"), (2 * L / 3, f"l{i}b")]
            for s, n in ids:
                q = ln.interpolate(s)
                pos[n] = (q.x, q.y)
            cuts[i] = ids
    return split_at(edges, cuts, pos)


ISLAND_M = 1000               # an unconnected piece this long is worth skating,
BAY_E, BAY_N = 14000, -12000  # if it lies in the bay, east of this x and north of this z: Treasure Island and Yerba Buena Island


def main_component(edges, pos, *, keep_bay_islands=True, keep_points=None):
    """Keep the largest connected piece (or components touching keep_points), plus optional SF bay islands. -> (edges, pieces dropped, nodes dropped, extra pieces kept)."""
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import connected_components

    ids = {n: i for i, n in enumerate(incident(edges))}
    if not ids:
        return [], 0, 0, 0
    a = [ids[e["a"]] for e in edges]
    b = [ids[e["b"]] for e in edges]
    nc, lab = connected_components(coo_matrix((np.ones(len(a)), (a, b)), shape=(len(ids),) * 2), directed=False)
    size, long = np.bincount(lab), np.zeros(nc)
    for e, k in zip(edges, a):
        long[lab[k]] += length(e["xy"])
    P = np.array([pos[n] for n in ids])
    keep = {int(size.argmax())}
    if keep_points:
        for px, pz in keep_points:
            nearest = int(np.argmin((P[:, 0] - px) ** 2 + (P[:, 1] - pz) ** 2))
            keep.add(int(lab[nearest]))
    if keep_bay_islands:
        for k in np.flatnonzero(long > ISLAND_M):
            x, z = P[lab == k].mean(0)
            if x > BAY_E and z < BAY_N:
                keep.add(int(k))
    return [e for e, k in zip(edges, a) if lab[k] in keep], nc - len(keep), int(len(ids) - sum(size[k] for k in keep)), len(keep) - 1


def close_traps(edges):
    """Mark edges a car could enter and never leave (or never reach) as closed to traffic. -> number marked."""
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import connected_components

    ids = {n: i for i, n in enumerate(incident(edges))}
    if not ids:
        return 0
    src, dst = [], []
    for e in edges:
        if e["flags"] & F_NOCAR:
            continue
        if e["lf"]:
            src.append(ids[e["a"]]); dst.append(ids[e["b"]])
        if e["lb"]:
            src.append(ids[e["b"]]); dst.append(ids[e["a"]])
    if not src:
        return 0
    _, lab = connected_components(coo_matrix((np.ones(len(src)), (src, dst)), shape=(len(ids),) * 2), directed=True, connection="strong")
    big = int(np.bincount(lab).argmax())
    n = 0
    for e in edges:
        if not e["flags"] & F_NOCAR and (lab[ids[e["a"]]] != big or lab[ids[e["b"]]] != big):
            e["flags"] |= F_NOCAR
            n += 1
    return n


# @sec: build
def build_topology(osm_path, land=None, log=print, *, x0=X0, y0=Y0, epsg=32610, include_highways=RIDE_HIGHWAYS, paved_only=False, keep_bay_islands=True, keep_points=None):
    """OSM extract to the clean edge list. -> (edges, positions, signalled OSM nodes, stats)."""
    segs, pos, sig = load_osm(osm_path, land, x0=x0, y0=y0, epsg=epsg, include_highways=include_highways, paved_only=paved_only)
    sig_xy = np.array([pos[n] for n in sorted(sig)]) if sig else np.zeros((0, 2), dtype=float)
    edges = chain(segs)
    edges, n_cross = join_crossings(edges, pos)
    edges, n_dead = join_dead_ends(edges, pos)
    n_stub = 0
    for _ in range(12):
        edges, k = collapse_stubs(chain(edges), pos)
        n_stub += k
        if not k:
            break
    edges = split_loops(chain(edges), pos)
    edges, n_isl, n_isl_nodes, n_isl_kept = main_component(edges, pos, keep_bay_islands=keep_bay_islands, keep_points=keep_points)
    edges = [flip(e) if e["lf"] == 0 else e for e in edges]  # one-way always runs A to B
    n_trap = close_traps(edges)
    st = {"crossings_joined": n_cross, "dead_ends_joined": n_dead, "stubs_collapsed": n_stub, "islands_dropped": n_isl, "islands_kept": n_isl_kept,
          "island_nodes_dropped": n_isl_nodes, "edges_closed_as_traps": n_trap, "edges": len(edges), "nodes": len(incident(edges)),
          "km": round(sum(length(e["xy"]) for e in edges) / 1000, 1)}
    log(json.dumps(st))
    return edges, pos, sig_xy, st
