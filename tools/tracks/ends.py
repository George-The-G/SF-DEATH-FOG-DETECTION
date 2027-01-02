"""Move the top or the bottom of a road that is built, without building anything.

A level holds more streets than its own road: roads.bin has every street within some hundred metres of it, with heights and junctions. So a top or a bottom may go anywhere on these streets,
down the road or up a side road; the road is then another way over the same streets, and only routes.json (with what names it) changes. Where no street is built, the level has to be built.

as_built: how the roads were when the level was built, kept in source/built.json from the first move on. Laser detail beside the road (near.py and the other steps) lies along that road only,
so the page can say how many metres of the road lie outside it. The file names the roads.bin it belongs to; after another build it no longer counts.
"""
from __future__ import annotations

import hashlib
import heapq
import json
import math
from pathlib import Path

import numpy as np

ON_STREET_M = 25.0  # an end is this near a built street, or it is not on it
OWN_ROAD_M = 12.0  # and where the road itself is this near, that is the street meant
KEPT = "source/built.json"
STAY = 0.05  # what a metre of the road as it is counts, against a metre of another street: a way back to it is taken at once, and then it is followed
NO_CARS = 4  # bit of a street's flags


class NotBuilt(ValueError):
    """There is no street in the level where the end should go."""


class Streets:
    """The streets of a built level (roads.bin): lines[e] = its points as x, z, height; far[e] = metres along it at each; a, b: the junctions at its ends."""

    def __init__(self, level: Path):
        from foliage import roads_arrays
        buf = (level / "roads.bin").read_bytes()
        head, c = roads_arrays(buf)
        self.id = hashlib.sha256(buf).hexdigest()[:16]
        self.a, self.b, self.flags = (c[k].astype(int).tolist() for k in ("edgeA", "edgeB", "edgeFlags"))
        self.street, self.cls = c["edgeStreet"].astype(int).tolist(), c["edgeClass"].astype(int).tolist()
        self.lines, self.far, d = [], [], 0
        for a, n in zip(self.a, c["edgePts"].astype(int)):
            step = np.column_stack([c[k][d:d + n - 1].astype(np.int64) for k in ("dx", "dz", "dy")])
            d += n - 1
            first = np.array([[int(c[k][a]) for k in ("nodeX", "nodeZ", "nodeY")]])
            p = np.concatenate([first, first + np.cumsum(step, axis=0)]) * np.array([head["xzQ"], head["xzQ"], head["yQ"]])
            self.lines.append(p)
            self.far.append(np.concatenate([[0.0], np.cumsum(np.hypot(*np.diff(p[:, :2], axis=0).T))]))

    def length(self, e: int) -> float:
        return float(self.far[e][-1])

    def nearest(self, x: float, z: float, among=None) -> tuple[int, float, float]:
        """The street nearest to a place: (which, metres along it, metres away from it)."""
        best = (-1, 0.0, math.inf)
        for e in range(len(self.lines)) if among is None else among:
            p = self.lines[e][:, :2]
            q, v = p[:-1], np.diff(p, axis=0)
            l2 = np.maximum((v**2).sum(1), 1e-12)
            t = np.clip(((np.array([x, z]) - q) * v).sum(1) / l2, 0, 1)
            off = np.hypot(*(q + v * t[:, None] - [x, z]).T)
            i = int(off.argmin())
            if off[i] < best[2]:
                best = (e, float(self.far[e][i] + t[i] * math.sqrt(l2[i])), float(off[i]))
        return best

    def way(self, top: tuple[int, float], bottom: tuple[int, float], own: set[int]) -> list[list[int]]:
        """The shortest way from one place to another, [[street, 1 or -1], ...]. own: the streets of the road as it is, which it keeps to."""
        (e0, s0), (e1, s1) = top, bottom

        def cost(e: int, m: float) -> float:
            return m * (STAY if e in own else 4.0 if self.flags[e] & NO_CARS else 1.0)
        arms: dict[int, list] = {}
        for e, (a, b) in enumerate(zip(self.a, self.b)):
            arms.setdefault(a, []).append((e, 1, b))
            arms.setdefault(b, []).append((e, -1, a))
        best: dict[int, float] = {}
        came: dict[int, tuple] = {}
        heap: list = []
        for d, n, m in ((1, self.b[e0], self.length(e0) - s0), (-1, self.a[e0], s0)):
            heapq.heappush(heap, (cost(e0, m), n, None, e0, d))
        ends = {self.a[e1]: (1, s1), self.b[e1]: (-1, self.length(e1) - s1)}
        found = (cost(e0, abs(s1 - s0)), None, 1 if s1 >= s0 else -1) if e0 == e1 else (math.inf, None, 1)
        while heap:
            c, n, was, e, d = heapq.heappop(heap)
            if n in best or c >= found[0]:
                continue
            best[n], came[n] = c, (was, e, d)
            if self.a[e1] == self.b[e1] == n:  # a loop: either way round
                for d1, m in ((1, s1), (-1, self.length(e1) - s1)):
                    if c + cost(e1, m) < found[0]:
                        found = (c + cost(e1, m), n, d1)
            elif n in ends and not (e == e1 and e0 != e1) and c + cost(e1, ends[n][1]) < found[0]:
                found = (c + cost(e1, ends[n][1]), n, ends[n][0])
            for e2, d2, n2 in arms[n]:
                if n2 not in best and e2 not in (e0, e1):
                    heapq.heappush(heap, (c + cost(e2, self.length(e2)), n2, n, e2, d2))
        if found[0] == math.inf:
            raise NotBuilt("No street in this level leads from there to the other end")
        path, n = [[e1, found[2]]], found[1]
        while n is not None:
            n, e, d = came[n]
            path.append([e, d])
        return path[::-1]


def _as(route: dict) -> dict:
    return {k: route[k] for k in ("edges", "s0", "s1")}


def as_built(level: Path, streets: Streets, routes: list[dict]) -> dict[str, dict]:
    """{id of a road: {edges, s0, s1}} as the last build laid it."""
    p = level / KEPT
    kept = json.loads(p.read_text(encoding="utf-8")) if p.exists() else {}
    return {r["id"]: kept["roads"].get(r["id"]) or _as(r) for r in routes} if kept.get("streets") == streets.id else {r["id"]: _as(r) for r in routes}


def pieces(streets: Streets, way: dict) -> dict[int, tuple[float, float]]:
    """Which part of which street a road takes: {street: (from, to)}, metres along it."""
    out, last = {}, len(way["edges"]) - 1
    for k, (e, d) in enumerate(way["edges"]):
        lo, hi = 0.0, streets.length(e)
        if k == 0:
            lo, hi = (way["s0"], hi) if d > 0 else (lo, way["s0"])
        if k == last:
            lo, hi = (lo, way["s1"]) if d > 0 else (way["s1"], hi)
        out[e] = (min(lo, out.get(e, (lo,))[0]), max(hi, out.get(e, (0, hi))[1]))
    return out


def outside(streets: Streets, way: dict, built: dict) -> float:
    """How many metres of a road lie on streets that the last build did not measure as its road."""
    had, total = pieces(streets, built), 0.0
    for e, (lo, hi) in pieces(streets, way).items():
        a, b = had.get(e, (0.0, 0.0))
        total += (hi - lo) - max(0.0, min(hi, b) - max(lo, a))
    return total


def moved(streets: Streets, route: dict, top: tuple[float, float] | None = None, bottom: tuple[float, float] | None = None) -> dict:
    """The road with another top or bottom (x, z), as {edges, s0, s1, poly}. An end that is not named stays exactly where it is. Raises NotBuilt where there is no street."""
    from build_track import route_poly
    own = [e for e, _ in route["edges"]]

    def put(at, stays):
        if at is None:
            return stays
        e, s, off = streets.nearest(*at, among=own)
        if off > OWN_ROAD_M:
            e, s, off = streets.nearest(*at)
        if off > ON_STREET_M:
            raise NotBuilt(f"No street is built there. The nearest one is {off / 0.3048:,.0f} ft away")
        return e, s
    t, b = put(top, (own[0], route["s0"])), put(bottom, (own[-1], route["s1"]))
    edges = streets.way(t, b, set(own))
    s0, s1 = round(t[1], 2), round(b[1], 2)
    # an end right at a junction leaves a street of no length behind
    while len(edges) > 1 and abs((streets.length(edges[0][0]) if edges[0][1] > 0 else 0.0) - s0) < 0.5:
        edges = edges[1:]
        s0 = 0.0 if edges[0][1] > 0 else round(streets.length(edges[0][0]), 2)
    while len(edges) > 1 and abs(s1 - (0.0 if edges[-1][1] > 0 else streets.length(edges[-1][0]))) < 0.5:
        edges = edges[:-1]
        s1 = round(streets.length(edges[-1][0]), 2) if edges[-1][1] > 0 else 0.0
    return {"edges": edges, "s0": s0, "s1": s1, "poly": route_poly([streets.lines[e] for e, _ in edges], [d for _, d in edges], s0, s1)}


def waypoints(streets: Streets, way: dict, to_ll, most: int = 12) -> list[str]:
    """Points ("lat,lon") that lead the generator over the same streets when it builds this road: both ends, and as many junctions between them as it takes."""
    from build_track import solve_route_on_graph
    edges = [{"xy": p[:, :2], "a": a, "b": b, "cls": c, "flags": f} for p, a, b, c, f in zip(streets.lines, streets.a, streets.b, streets.cls, streets.flags)]
    pos = {n: p for e, (a, b) in enumerate(zip(streets.a, streets.b)) for n, p in ((a, tuple(streets.lines[e][0, :2])), (b, tuple(streets.lines[e][-1, :2])))}
    via = [pos[streets.b[e] if d > 0 else streets.a[e]] for e, d in way["edges"][:-1]]
    ends = [(way["poly"][k][0], way["poly"][k][2]) for k in (0, -1)]
    want, n, points = [e for e, _ in way["edges"]], 0, [ends[0], ends[1]]
    while True:
        points = [ends[0], *(via[round((i + 1) * (len(via) + 1) / (n + 1)) - 1] for i in range(n)), ends[1]]
        try:
            if [e for e, _ in solve_route_on_graph(edges, pos, points)[0]] == want:
                break
        except ValueError:
            pass
        n += 1
        if n > min(len(via), most - 2):  # as near as it gets
            break
    return [f"{la:.6f},{lo:.6f}" for la, lo in (to_ll(x, z) for x, z in points)]


def keep_built(level: Path, streets: Streets, built: dict[str, dict], routes: list[dict]) -> None:
    """Remember how the roads were built, and give the level the worldId of its roads as they are now, by which a page and the online server know that they ride the same. Built ones have that of the build."""
    p, head = level / KEPT, json.loads((level / "roads.json").read_text(encoding="utf-8"))
    kept = json.loads(p.read_text(encoding="utf-8")) if p.exists() else {}
    world = kept["world"] if kept.get("streets") == streets.id and kept.get("now") == head["worldId"] else head["worldId"]
    now = {r["id"]: _as(r) for r in routes}
    head["worldId"] = world if now == built else hashlib.sha256((world + json.dumps(now, sort_keys=True)).encode()).hexdigest()[:16]
    (level / "roads.json").write_text(json.dumps(head, separators=(",", ":")), encoding="utf-8", newline="\n")
    if now == built:
        p.unlink(missing_ok=True)
    else:
        p.write_text(json.dumps({"streets": streets.id, "world": world, "now": head["worldId"], "roads": built}, separators=(",", ":")) + "\n", encoding="utf-8", newline="\n")
