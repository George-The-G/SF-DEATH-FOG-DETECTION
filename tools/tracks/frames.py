"""Build rule for high-voltage lines: every wire ends at an attachment point of a tower.

The laser shows where wires hang, but never all of them, and each one a little differently on the two sides of a tower. So towers are not built round loose wire ends.
A line gets one design from a short list, the one that explains the wires seen in all its spans best; the design says where wires can be held; and each wire runs from one
of these places to the matching place of the next tower. The file names the places and has no coordinates for wire ends, so a loose wire can't be written down.

    towers: [x, z, foot, top, way in degrees, design]          top: height of the highest conductor
    designs: { kind, hold: [[across, above top], ...], peak }   peak: height above top of the earth wire, held by the tip of the tower, or 0
    wires: [tower, place, tower, place, sag]                    place: number in hold, or -1 for the tip
"""
from __future__ import annotations

import itertools
import math
from collections.abc import Callable

import numpy as np
from scipy.optimize import linear_sum_assignment

FAR, UNSEEN = 1.6, 0.3  # m: a wire this far from every place counts as not explained; and what a place that no wire was seen at costs, in m^2
STRAIGHT = 0.8  # cosine: a line goes straight on through a tower
WOOD_H = 27.0  # m: no wooden pole is higher
STEEL_H = 20.0  # m: lines as high as this, and all with two circuits, stand on lattices of steel; the others on wood
ONE_LEG, ON_TIP = 2.6, 1.9  # m: arms up to this half width stand on one pole, and how far the wire on its tip is above the others
HANG = 1.4  # m a wire hangs below its arm, as in power.js
CLEAR = 7.0  # m: least height of a wire above the ground
VERGE, ROOM = 0.5, [w / 4 for w in range(20, 5, -1)]  # m: least room between a foot and a street, and half widths of a steel foot, widest first (power.js draws none wider)


def places(kind: str, w: float, d: float) -> list[tuple[float, float]]:
    """Where a design holds its conductors: across, and above the highest."""
    if kind == "double":  # two circuits, three arms
        return [(s * w, -k * d) for s in (-1, 1) for k in range(3)]
    if kind == "flat":  # one circuit side by side
        return [(-w, 0.0), (0.0, 0.0), (w, 0.0)]
    return [(-w, 0.0), (w, -d), (-w, -2 * d)] if kind == "left" else [(w, 0.0), (-w, -d), (w, -2 * d)]  # one circuit up a single pole


DESIGNS = [("double", w, d) for w in np.arange(2.5, 6.1, 0.5) for d in np.arange(2.5, 5.1, 0.5)]
DESIGNS += [("flat", w, 0.0) for w in np.arange(1.5, 8.1, 0.5)]
DESIGNS += [(k, w, d) for k in ("left", "right") for w in (0.6, 0.9, 1.2) for d in (1.5, 2.0, 2.5, 3.0)]


def _match(seen: np.ndarray, hold: np.ndarray, tip: bool) -> tuple[float, np.ndarray, list[tuple[int, int]]]:
    """Lay a design on the wires seen in a span. -> cost a wire, how far to move the design (across, up), and which wire hangs where"""
    best = (math.inf, np.zeros(2), [])
    for i, k in itertools.product(range(len(seen)), range(len(hold))):
        move = seen[i] - hold[k]
        for _ in range(2):
            far = ((seen[:, None] - hold - move) ** 2).sum(2)
            if tip:  # an earth wire above the middle needs no place
                far = np.column_stack([far, np.where((np.abs(seen[:, 0] - move[0]) < 1.5) & (seen[:, 1] - move[1] > 1.5), 0.5, 99.0)])
            r, c = linear_sum_assignment(np.minimum(far, FAR**2))
            on = [(a, b) for a, b in zip(r, c) if b < len(hold) and far[a, b] < FAR**2]
            if not on:
                break
            cost = float(np.minimum(far, FAR**2)[r, c].sum()) + FAR**2 * (len(seen) - len(r)) + UNSEEN * (len(hold) - len(on))
            if cost < best[0]:
                best = (cost, move, on)
            move = np.mean([seen[a] - hold[b] for a, b in on], axis=0)
    return best


def _chains(mid: np.ndarray, spans: list[tuple[int, int]]) -> list[list[tuple[int, int, int]]]:
    """Spans that go straight on through their towers are one line. -> [[(span, from, to), ...] in a row]"""
    at: dict[int, list[int]] = {}
    for k, ab in enumerate(spans):
        for t in ab:
            at.setdefault(t, []).append(k)
    on: dict[tuple[int, int], int] = {}

    def out(k: int, t: int) -> np.ndarray:
        d = mid[sum(spans[k]) - t] - mid[t]
        return d / max(1e-6, np.linalg.norm(d))

    for t, ks in at.items():
        used: set[int] = set()
        for c, i, j in sorted((float(out(i, t) @ out(j, t)), i, j) for i, j in itertools.combinations(ks, 2)):
            if c < -STRAIGHT and i not in used and j not in used:
                on[i, t], on[j, t] = j, i
                used |= {i, j}
    left, rows = set(range(len(spans))), []
    for k0 in range(len(spans)):
        if k0 not in left:
            continue
        k, t, back = k0, spans[k0][0], {k0}
        while (k, t) in on and on[k, t] not in back:  # go to its beginning
            k = on[k, t]
            back.add(k)
            t = sum(spans[k]) - t
        row = []
        while k is not None and k in left:
            left.discard(k)
            to = sum(spans[k]) - t
            row.append((k, t, to))
            k, t = on.get((k, to)), to
        rows.append(row)
    return rows


def strands(file: dict) -> np.ndarray:
    """Points along all wires of a file, about 5 m apart: x, z, y. Drawn the same way by strands() in site/v3/game/world/power.js."""
    out = [np.zeros((0, 3))]

    def end(t: list, place: int) -> np.ndarray:
        design = file["designs"][t[5]]
        side, up = design["hold"][place] if place >= 0 else (0.0, HANG + design["peak"])
        a = math.radians(t[4])
        return np.array([t[0] - math.sin(a) * side, t[1] + math.cos(a) * side, t[3] + up])

    for i, p, j, q, sag in file["wires"]:
        a, b = end(file["towers"][i], p), end(file["towers"][j], q)
        u = np.linspace(0, 1, max(2, int(np.linalg.norm(b - a) / 5)))[:, None]
        out.append(a + (b - a) * u - np.array([0, 0, 4 * sag]) * u * (1 - u))
    return np.concatenate(out)


def within(file: dict, lo: tuple[float, float], hi: tuple[float, float]) -> dict:
    """Leave out towers that do not stand between lo and hi (x, z), their wires, and towers that then hold none: a line ends at its last tower on the level's ground."""
    on = [lo[0] <= t[0] <= hi[0] and lo[1] <= t[1] <= hi[1] for t in file["towers"]]
    wires = [w for w in file["wires"] if on[w[0]] and on[w[2]]]
    number = {t: n for n, t in enumerate(sorted({t for w in wires for t in (w[0], w[2])}))}
    used = {d: n for n, d in enumerate(sorted({file["towers"][t][5] for t in number}))}
    towers = [[*file["towers"][t][:5], used[file["towers"][t][5]]] for t in number]
    return {**file, "towers": towers, "designs": [file["designs"][d] for d in used], "wires": [[number[i], p, number[j], q, sag] for i, p, j, q, sag in wires]}


def off_streets(file: dict, streets: list[tuple[np.ndarray, float]]) -> dict:
    """A steel tower beside a street gets half the width its foot has room for, as the last number of its row: the laser shows where its middle is, never how wide it stands.
    streets: (points of the middle line, half width). One too close for even the narrowest keeps none, and the build check names it."""
    A, B = (np.concatenate([p[k] for p, _ in streets] or [np.zeros((0, 2))]) for k in (slice(None, -1), slice(1, None)))
    half = np.concatenate([np.full(len(p) - 1, hw) for p, hw in streets] or [np.zeros(0)])
    d = B - A

    def free(q: np.ndarray) -> bool:
        u = np.clip(((q - A) * d).sum(1) / np.maximum(1e-9, (d * d).sum(1)), 0, 1)[:, None]
        return bool((np.linalg.norm(A + d * u - q, axis=1) > half + VERGE).all())

    towers = []
    for t in file["towers"]:
        row, a = list(t), math.radians(t[4])
        if len(d) and file["designs"][t[5]]["kind"] == "lattice":
            legs = np.array([[m * math.cos(a) - n * math.sin(a), m * math.sin(a) + n * math.cos(a)] for m in (-1, 1) for n in (-1, 1)])
            room = next((w for w in ROOM if all(free(np.array(t[:2]) + leg * w) for leg in legs)), None)
            if room and room < ROOM[0]:
                row.append(room)
        towers.append(row)
    return {**file, "towers": towers}


def fit(raw: dict, ground: Callable[[float, float], float]) -> dict:
    """Towers and wires as measured (find_lines in towers.py) -> the file, by the rule above."""
    T = raw["towers"]
    if not T:
        return {"v": 2, "towers": [], "designs": [], "wires": []}
    mid = np.array([t[:2] for t in T], float)
    way = np.radians([t[4] for t in T])
    arm = np.column_stack([-np.sin(way), np.cos(way)])
    ends: dict[tuple[int, int], list[list[float]]] = {}
    for i, j, si, yi, sj, yj, sag, seen in raw["wires"]:
        ends.setdefault((min(i, j), max(i, j)), []).append([si, yi, sj, yj, sag, seen] if i < j else [sj, yj, si, yi, sag, seen])
    spans = list(ends)

    def turn(t: int, d: np.ndarray) -> float:
        """+1 if a tower's own left and right are those of someone who walks along d."""
        return 1.0 if arm[t] @ [-d[1], d[0]] > 0 else -1.0

    # each line picks its design
    lines = []
    for row in _chains(mid, spans):
        cuts = []
        for k, a, b in row:
            d = mid[b] - mid[a]
            m = np.array([e for e in ends[spans[k]] if e[5]], float)
            if len(m):
                A, B = (m[:, [0, 1]], m[:, [2, 3]]) if a < b else (m[:, [2, 3]], m[:, [0, 1]])
                cuts.append((k, (A * [turn(a, d), 1] + B * [turn(b, d), 1]) / 2))
        best = (math.inf, ("flat", 3.0, 0.0), {})
        steel = np.median([T[t][3] - T[t][2] for _, a, b in row for t in (a, b)]) >= STEEL_H
        for kind, w, d in DESIGNS if cuts else []:
            if steel and kind in ("left", "right"):  # only a single wooden pole has its wires in a zigzag
                continue
            hold, cost, got = np.array(places(kind, w, d)), 0.0, {}
            for k, seen in cuts:
                c, _, got[k] = _match(seen, hold, kind == "double")
                cost += c
                if cost >= best[0]:
                    break
            if cost < best[0]:
                best = (cost, (kind, float(w), float(d)), got)
        lines.append({"row": row, "design": best[1], "on": best[2], "cost": best[0] / max(1, sum(len(s) for _, s in cuts))})

    # a tower where lines meet is built for the one with the most wires, then for the longest
    owner: dict[int, tuple] = {}
    for n, line in enumerate(lines):
        long = sum(float(np.linalg.norm(mid[b] - mid[a])) for _, a, b in line["row"])
        for k, a, b in line["row"]:
            for t in (a, b):
                rank = (len(places(*line["design"])), long, n)
                owner[t] = max(owner.get(t, rank), rank)
    flip = {}
    for line in lines:
        for k, a, b in line["row"]:
            for t in (a, b):
                flip[k, t] = turn(t, mid[b] - mid[a])

    # where the wires seen put it: middle and height
    new, tops = mid.copy(), np.zeros(len(T))
    for t in range(len(T)):
        off, up = [], []
        for line in lines:
            hold = np.array(places(*line["design"]))
            for k, a, b in line["row"]:
                if t in (a, b) and line["on"].get(k):
                    m = [e for e in ends[spans[k]] if e[5]]
                    c = 0 if t == spans[k][0] else 2
                    off.append(np.mean([m[i][c] - hold[h][0] * flip[k, t] for i, h in line["on"][k]]))
                    up.append(np.mean([m[i][c + 1] - hold[h][1] for i, h in line["on"][k]]))
        if off:
            new[t] = mid[t] + arm[t] * float(np.clip(np.median(off), -8, 8))
        tops[t] = np.median(up) if up else T[t][3]

    foot = np.array([ground(*p) for p in new])
    designs: list[dict] = []
    number = np.zeros(len(T), int)
    for t in range(len(T)):
        n = owner[t][2]
        kind, w, d = lines[n]["design"]
        chain = {x for _, a, b in lines[n]["row"] for x in (a, b)}
        high = float(np.median([tops[x] - foot[x] for x in chain]))
        steel = kind == "double" or (kind == "flat" and high >= STEEL_H) or tops[t] - foot[t] > WOOD_H
        hold = [[round(a, 2), round(b, 2)] for a, b in places(kind, w, d)]
        if not steel and kind == "flat" and w <= ONE_LEG:  # one pole stands in the middle: that wire is held by its tip, not inside it
            hold[1][1] = ON_TIP
        one = {"kind": "lattice" if steel else "frame" if kind == "flat" else "pole", "hold": hold, "peak": round(max(2.5, d * 0.9), 2) if steel else 0}
        if one not in designs:
            designs.append(one)
        number[t] = designs.index(one)
        tops[t] = max(tops[t], foot[t] + CLEAR + 2 - min(y for _, y in hold))

    wires = []
    for line in lines:
        for k, a, b in line["row"]:
            d = new[b] - new[a]
            far = float(np.linalg.norm(d))
            A, B = (designs[number[t]] for t in (a, b))
            P, Q = (np.array([[s * flip[k, t], y] for s, y in D["hold"]]) for t, D in ((a, A), (b, B)))
            pairs = [(int(i), int(j)) for i, j in zip(*linear_sum_assignment(((P[:, None] - Q) ** 2).sum(2)))]
            m = [e for e in ends[spans[k]] if e[5]]
            typical = float(np.median([e[4] for e in ends[spans[k]]]))
            sag = typical
            if line["on"].get(k):  # the middle of the span stays where the laser saw it
                hold = np.array(places(*line["design"]))
                low = np.median([(m[i][1] + m[i][3]) / 2 - m[i][4] - hold[h][1] for i, h in line["on"][k]])
                sag = float(np.clip((tops[a] + tops[b]) / 2 - low, 0.6 * typical, 1.6 * typical))
            u = np.linspace(0, 1, max(3, int(far / 10)))[1:-1]  # and no wire comes near the ground
            floor = np.array([ground(*(new[a] + d * x)) for x in u])
            for i, j in pairs:
                room = (tops[a] + P[i, 1]) * (1 - u) + (tops[b] + Q[j, 1]) * u - floor - CLEAR
                sag = max(0.0, min(sag, float((room / (4 * u * (1 - u))).min())))
            wires += [[a, i, b, j, round(sag, 2)] for i, j in pairs]
            if A["peak"] and B["peak"]:
                wires.append([a, -1, b, -1, round(sag * 0.85, 2)])
    towers = [[round(float(new[t][0]), 1), round(float(new[t][1]), 1), round(float(foot[t]), 1), round(float(tops[t]), 1), T[t][4], int(number[t])] for t in range(len(T))]
    fit.lines = [(line["design"], round(line["cost"], 2), [r[1] for r in line["row"]] + [line["row"][-1][2]]) for line in lines]  # for looking into it
    return {"v": 2, "towers": towers, "designs": designs, "wires": wires}
