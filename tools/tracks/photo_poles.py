"""Wooden poles that the laser survey shows no wires of, from street photos and the open map; a part of overhead.py.

An airborne survey with few points loses thin wires, and overhead.py finds poles by their wires. Mapillary recognizes utility poles in street photos, OpenStreetMap has some.
Both only say about where: a photo's pole is off by up to 5 m. So a pole stands on the upright row of laser points near that place, or else where the photo has it, but beside the road.
Its height and its wires come by rule: poles on one side of a street that follow each other as real ones do carry wires from one to the next.
"""
from __future__ import annotations

import json
from pathlib import Path
from typing import Callable

import numpy as np
from pyproj import Transformer
from scipy.spatial import cKDTree

from tools.tracks import overhead as laser
from tools.tracks.edge import streets
from tools.tracks.road_signs import SINCE, in_squares, squares_beside

KIND = "object--support--utility-pole"
PHOTOS = 10  # as many must show it: what fewer do is as often a burnt tree or a fence post (39 poles of Mount Hamilton Road, looked at one by one)
OUT_M = 16.0  # m from the middle of a run's street within which poles are looked for
OFF_M = 5.0  # m a photo's pole may be off
SEEN = 0.6  # share of a post's height with points in it that makes it surely one: a place taken at random has less
ONE_M = 18.0  # m along a street within which two on one side are the same pole seen twice: photos err most along the way they look
PAST_M = 2.0  # m beyond the end of a street that still count as beside it; what is farther on belongs to the next one
APART_M = 75.0  # m between poles that still share a wire
TOP_M, LOWER_M = 10.0, 2.2  # m: usual height of the upper wires, and how far below hangs the telephone cable
SIDE_M = 0.9  # m from the pole to the wires on its crossarm
SAG = 0.0008  # as BRIDGE_SAG


def known(level: Path, meta: dict, runs: np.ndarray, raw: Path, log: Callable[[str], None]) -> list[tuple[float, float, bool]]:
    """Every place a pole is said to be: (x, z, from the map?)."""
    to, back = Transformer.from_crs(4326, meta["crs"], always_xy=True), Transformer.from_crs(meta["crs"], 4326, always_xy=True)
    tid, x0, y0 = meta.get("id", level.resolve().name), meta["x0"], meta["y0"]

    def scene(lon: float, lat: float) -> tuple[float, float]:
        x, y = to.transform(lon, lat)
        return x - x0, y0 - y

    osm, cache, squares = raw / f"{tid}_osm.json", raw / f"{tid}_poles.json", [list(q) for q in squares_beside(runs, OUT_M + OFF_M)]
    out = [(*scene(q["lon"], q["lat"]), True) for q in json.loads(osm.read_text(encoding="utf-8"))["elements"] if q["type"] == "node" and q.get("tags", {}).get("power") == "pole"] if osm.exists() else []
    kept = json.loads(cache.read_text(encoding="utf-8")) if cache.exists() else {}
    if kept.get("squares") != squares or any("photos" not in f for f in kept["poles"]):
        try:
            kept = {"squares": squares, "poles": in_squares([tuple(q) for q in squares], KIND, lambda x, z: back.transform(x + x0, y0 - z), ",images")}
            for f in kept["poles"]:
                f["photos"] = len(f.pop("images", {}).get("data", []))
        except (OSError, ValueError) as err:
            log(f"overhead: street photos could not be read ({err}); poles from the survey and the map alone")
            return out
        cache.parent.mkdir(parents=True, exist_ok=True)
        cache.write_text(json.dumps(kept), encoding="utf-8")
    return out + [(*scene(*f["geometry"]["coordinates"]), False) for f in sorted(kept["poles"], key=lambda f: f["id"]) if f["photos"] >= PHOTOS and (f.get("last_seen_at") or "") >= SINCE]


def stand(said: list[tuple[float, float, bool]], street: dict, post: Callable[[np.ndarray], tuple[np.ndarray, float] | None], taken: np.ndarray) -> list[dict]:
    """The poles of one street of a run: [{ s along it, side: metres to the right, sure }]. street: as streets() in edge.py gives it; post: finds the upright row of points near a place; taken: places
    of the poles that the survey found with their wires."""
    tree, hw = cKDTree(street["p"]), street["hw"] + laser.CLEAR_M
    old = cKDTree(taken) if len(taken) else None
    tries = []
    for x, z, mapped in said:
        q = np.array([x, z])
        if tree.query(q)[0] > OUT_M or (old and old.query(q)[0] < ONE_M):
            continue
        hit = post(q)
        sure = hit is not None and hit[1] >= SEEN
        q = hit[0] if sure else q
        d, k = tree.query(q)
        past = abs((q - street["p"][k]) @ np.array([street["r"][k][1], -street["r"][k][0]])) if k in (0, len(street["p"]) - 1) else 0.0
        if d <= OUT_M and past < PAST_M and street["near"][k]:
            side = float((q - street["p"][k]) @ street["r"][k])
            if sure and abs(side) < street["hw"] - 1:
                sure, side = False, 0.0  # a truck, or a branch over the road
            tries.append({"s": float(street["s"][k]), "side": side, "sure": sure, "backed": sure or mapped, "rank": (not sure, not mapped, -(hit[1] if hit else 0))})
    out: list[dict] = []
    for t in sorted(tries, key=lambda t: t["rank"]):
        if abs(t["side"]) < hw:  # it cannot be on the road: beside it, on the side it is on or, where that is not clear, on that of the nearest pole
            near = min(out, key=lambda o: abs(o["s"] - t["s"]), default=None)
            way = np.sign(near["side"]) if near and abs(t["side"]) < OFF_M / 2 else np.sign(t["side"])
            t["side"] = float(way or 1) * hw
        if all(abs(o["s"] - t["s"]) >= ONE_M or o["side"] * t["side"] < 0 and o["sure"] and t["sure"] for o in out):
            out.append(t)
    return sorted(out, key=lambda t: t["s"])


def string(poles: list[dict], ground: Callable[[np.ndarray], np.ndarray]) -> dict:
    """Wires between them. poles: [{ xz, side, street, s }]. -> { poles, wires } as hang() in overhead.py gives them."""
    for p in poles:
        p["foot"] = float(np.ravel(ground(p["xz"]))[0])
        p["high"] = p["foot"] + TOP_M
    ends, spans = [[] for _ in poles], []
    for side in (-1, 1):
        row = sorted((i for i, p in enumerate(poles) if p["side"] * side > 0), key=lambda i: (poles[i]["street"], poles[i]["s"]))
        for i, j in zip(row, row[1:]):
            a, b = poles[i], poles[j]
            L = float(np.hypot(*(b["xz"] - a["xz"])))
            if a["street"] != b["street"] or not 1 < L < APART_M:
                continue
            t, sag = np.linspace(0, 1, 20), SAG * L * L / 4
            low = a["high"] + (b["high"] - a["high"]) * t - LOWER_M - 4 * sag * t * (1 - t)
            if (low - np.ravel(ground(a["xz"] + (b["xz"] - a["xz"]) * t[:, None]))).min() < laser.LOW_M:
                continue  # the ground rises between them
            d = (b["xz"] - a["xz"]) / L
            n = np.array([-d[1], d[0]])
            for off, down in ((SIDE_M, 0.0), (-SIDE_M, 0.0), (0.0, LOWER_M)):
                spans.append((i, j, n * off, a["high"] - down, b["high"] - down, sag))
                ends[i].append((n * off, a["high"] - down))
                ends[j].append((n * off, b["high"] - down))
    rigs = [laser.crossarms(p, e) for p, e in zip(poles, ends)]
    return {
        "poles": [[round(float(p["xz"][0]), 2), round(float(p["xz"][1]), 2), round(p["high"] + 0.3, 2), 0, round(r["turn"], 3), [[round(h, 2), round(w, 2)] for h, w in r["arms"]], 0] for p, r in zip(poles, rigs)],
        "wires": [[round(float(v), 2) for v in (*laser.fasten(poles[i], rigs[i], off, y0), *laser.fasten(poles[j], rigs[j], off, y1), sag)] for i, j, off, y0, y1, sag in spans],
    }


def add_known(net: dict, level: Path, meta: dict, pts: np.ndarray, aside: laser.Aside, raw: Path, log: Callable[[str], None]) -> dict:
    """The survey's poles and wires, and those only photos or the map know. "said" counts the latter."""
    rows = streets(level)
    said = known(level, meta, np.concatenate([s["p"][s["near"]] for s in rows]), raw, log) if rows else []
    if not said:
        return net
    ground = laser.Ground(pts)
    p = pts[pts[:, 4] != 2]
    up = p[:, 2] - ground(p[:, :2])
    high = p[(up > 1.5) & (up < laser.POLE_M[1])][:, :3]
    tree = cKDTree(high[:, :2]) if len(high) else None

    def post(q: np.ndarray) -> tuple[np.ndarray, float] | None:
        foot = float(ground(q)[0])
        found = [f for top in (13.0, 11.0, 9.0, 7.5) if tree and (f := laser.find_post(q, high, tree, ground, OFF_M, foot + top))]
        return max(found, key=lambda f: f[1], default=None)

    poles: list[dict] = []
    for st in rows:
        for t in stand(said, st, post, np.array([[q[0], q[1]] for q in net["poles"] + [[*o["xz"]] for o in poles]]).reshape(-1, 2)):
            x = np.array([np.interp(t["s"], st["s"], st[k][:, c]) for k in ("p", "r") for c in (0, 1)])
            xz = aside(x[:2] + x[2:] * t["side"])
            if not aside.paved(xz):
                poles.append({**t, "xz": xz, "street": st["e"]})
    more = string(poles, ground)
    keep = [bool(q["backed"] or p[5]) for q, p in zip(poles, more["poles"])]  # one that nothing but photos shows and that carries no wire is as often a tree
    poles, more["poles"] = [q for q, k in zip(poles, keep) if k], [p for p, k in zip(more["poles"], keep) if k]
    log(f"overhead: {len(poles)} poles only in street photos or on the map, {sum(q['sure'] for q in poles)} of them also in the survey; {len(more['wires'])} wires between them by rule")
    return {"poles": net["poles"] + more["poles"], "wires": net["wires"] + more["wires"], "said": len(poles)}
