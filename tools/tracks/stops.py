"""Checkpoints for the roads that have none, where cars can really park: at a curb in a town, in a pull off beside a mountain road.

    python tools/tracks/stops.py <level id> ...   the roads of these levels that have no checkpoint yet
    python tools/tracks/stops.py sf               the runs of San Francisco
    python tools/tracks/stops.py --all            San Francisco and every level

The places come from tools/tracks/stops.mjs, which asks the game's own code; nothing is placed by hand. They are written as [[checkpoint]] into level.toml, like those made under Manage, and
can be moved, renamed or deleted there. A road that has checkpoints is left alone, so running this again changes nothing. A new level gets them at the end of its first build (build_all.py).
San Francisco has site/v3/game/data/source/level.toml too; its runs go to site/v3/game/data/runs.js, because its measured streets have their routes.json in a packed file.
After its streets or that level.toml changed, run `stops.py sf` again.
"""
from __future__ import annotations

import argparse
import json
import re
import subprocess
import sys
from pathlib import Path

if __package__ in (None, ""):
    sys.path.insert(0, str(Path(__file__).resolve().parent.parent.parent))

from tools.tracks.levels import (
    MIN_RUN_M,
    REPO_ROOT,
    TRACKS_DIR,
    all_runs,
    cut,
    descent_faults,
    distances,
    read_spec,
    route_diagnostics,
    save_spots,
    scene_of,
    spec_path,
    spec_text,
)

SF = "sf"
SF_DATA = REPO_ROOT / "site" / "v3" / "game" / "data"
MANY = ((4000.0, 3), (2000.0, 2), (700.0, 1))  # how many a road of this length gets, at most
WINDOW = 0.5     # how far from its even share of the road a place may be, as a share of the way from one to the next
SHARED_M = 45.0   # places of two roads this near each other are one place
PUSH_MORE_M = 10.0  # from a place to the end nobody pushes this much further than on the whole road
LEAST_FALL = 0.02  # and it falls at least this much on average
KIND = re.compile(r" (Street|Avenue|Boulevard|Drive|Way|Road|Lane|Court|Terrace|Place)$")


def name_of(spot: dict) -> str:
    """The corner it is at, as people say it: "10th & Moraga". Away from any named crossing, how far down the road."""
    if spot["on"] and spot["cross"]:
        return f"{KIND.sub('', spot['on'])} & {KIND.sub('', spot['cross'])}"
    return f"Pull off at {spot['s'] / 1000:.1f} km"


def pick(spots: list[dict], length: float, taken: list[dict]) -> list[dict]:
    """The places that become checkpoints, spread over the road. taken: those of other roads; one that both pass is used by both."""
    n = next((k for least, k in MANY if length >= least), 0)
    share, out = length / (n + 1), []
    for i in range(1, n + 1):
        def cost(q: dict, at: float = share * i) -> float:
            shared = any((q["x"] - t["x"]) ** 2 + (q["z"] - t["z"]) ** 2 < SHARED_M**2 for t in taken)
            return abs(q["s"] - at) / share + 0.05 * (5 - q["cars"]) + 1.5 * abs(q["grade"]) + (0 if q["cross"] else 0.05) - (0.6 if shared else 0)
        fit = [q for q in spots if abs(q["s"] - share * i) <= WINDOW * share and q["s"] >= MIN_RUN_M and length - q["s"] >= MIN_RUN_M and all(abs(q["s"] - o["s"]) >= MIN_RUN_M for o in out)]
        if fit:
            out.append(min(fit, key=cost))
    return out


def worth_it(poly: list, s: float, far: list[float]) -> bool:
    """Does it go down all the way from s metres down a road to its end, without more pushing than the whole road asks for? A long flat end is no run."""
    below = cut(poly, s, far[-1], far)
    d = route_diagnostics(below)
    return not descent_faults(below) and d["pushed_m"] <= route_diagnostics(poly)["pushed_m"] + PUSH_MORE_M and d["drop_m"] >= LEAST_FALL * d["length_m"]


def look(place: str) -> list[dict]:
    """The roads of a place and where cars can park on them, from stops.mjs."""
    return json.loads(subprocess.run(["node", str(REPO_ROOT / "tools" / "tracks" / "stops.mjs"), place], check=True, capture_output=True, text=True, encoding="utf-8").stdout)


def suggest(found: list[dict], spec: dict, meta: dict, roads: list[dict]) -> dict:
    """The spec with checkpoints on every road that has none. found: look(); roads: those of routes.json."""
    from pyproj import Transformer
    back = Transformer.from_crs(int(str(meta["crs"]).split(":")[-1]), 4326, always_xy=True)
    first, rows = spec["route"][0]["id"], list(spec.get("checkpoint") or [])
    has = {r.get("route") or first for r in rows}
    ids = {r["id"] for r in rows}
    found = sorted((r for r in found if r["road"] not in has), key=lambda r: -r["length"])
    for road in found:  # from each place it must go down to the end of the road
        poly = next(r["poly"] for r in roads if r["id"] == road["road"])
        far = distances(poly)
        road["spots"] = [q for q in road["spots"] if q["s"] < far[-1] and worth_it(poly, q["s"], far)]
    picked: dict[str, list[dict]] = {}
    for _ in range(2):  # the second time every road knows the places of all others
        for road in found:
            picked[road["road"]] = pick(road["spots"], road["length"], [q for r, all_ in picked.items() if r != road["road"] for q in all_])
    for road in found:
        names = set()
        for q in picked[road["road"]]:
            name = name_of(q)
            if name in names:
                name = f"{name}, {q['s'] / 1000:.1f} km"
            names.add(name)
            sid = base = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")[:36]
            k = 2
            while sid in ids:
                sid, k = f"{base}-{k}", k + 1
            ids.add(sid)
            lon, lat = back.transform(meta["x0"] + q["x"], meta["y0"] - q["z"])
            rows.append({"id": sid, "name": name, "at": f"{lat:.6f},{lon:.6f}", **({} if road["road"] == first else {"route": road["road"]}), "found": True})
    return {**spec, "checkpoint": rows}


def add_sf() -> list[str]:
    """San Francisco: its checkpoints are kept in game/data/source/level.toml like a level's, its runs in game/data/runs.js. Its roads are those that are played, so the runs are worked out on them."""
    p = SF_DATA / "source" / "level.toml"
    old = read_spec(p) if p.exists() else {"track": {"id": SF, "name": "San Francisco"}}
    meta = {**json.loads((SF_DATA.parent.parent / "data" / "meta.json").read_text(encoding="utf-8")), "crs": "EPSG:32610"}
    found = look(SF)
    roads = [r["def"] for r in found]
    spec = {**old, "route": [{"id": r["id"], "name": r["name"], "waypoints": []} for r in roads]}
    spec = suggest(found, spec, meta, roads)
    # the first road's id in place of the city's, so that every run's id begins with that of its road
    runs, without = all_runs({**spec, "track": {**spec["track"], "id": roads[0]["id"]}}, roads, scene_of(meta))
    for r in runs:  # "Sunset District: 10th & Moraga to 9th & Judah"
        r["name"] = f"{r['name'].split(': ')[0]}: {r['from']['name']} to {r['to']['name']}"
    p.parent.mkdir(exist_ok=True)
    p.write_text(spec_text({k: spec[k] for k in ("track", "checkpoint")}), encoding="utf-8", newline="\n")
    rows = ",\n".join("  " + json.dumps(r, ensure_ascii=False, separators=(",", ":")) for r in runs)
    (SF_DATA / "runs.js").write_text(f"/* San Francisco's runs from and to its checkpoints, as `runs` in a level's routes.json. Written by tools/tracks/stops.py from source/level.toml. */\nexport const RUNS = [\n{rows},\n];\n", encoding="utf-8", newline="\n")
    return told(SF, spec, without)


def told(place: str, spec: dict, without: list[str]) -> list[str]:
    return [f"{place}: {', '.join(r['name'] for r in spec['checkpoint'])}", *(f"  no run {w}" for w in without)]


def add_stops(place: str, tracks_dir: Path = TRACKS_DIR) -> list[str]:
    """Checkpoints for one place, written. -> what to tell"""
    if place == SF:
        return add_sf()
    old = read_spec(spec_path(place, tracks_dir))
    meta, doc = (json.loads((tracks_dir / place / f).read_text(encoding="utf-8")) for f in ("meta.json", "routes.json"))
    spec = suggest(look(place), old, meta, doc["routes"])
    if spec["checkpoint"] == (old.get("checkpoint") or []):
        return [f"{place}: nothing new"]
    return told(place, spec, save_spots(place, spec, tracks_dir))


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("places", nargs="*")
    ap.add_argument("--all", action="store_true")
    args = ap.parse_args(argv)
    places = [SF, *sorted(p.parent.parent.name for p in TRACKS_DIR.glob("*/source/level.toml"))] if args.all else args.places
    for p in places:
        print("\n".join(add_stops(p)), flush=True)
    if any(p != SF for p in places):
        from tools.tracks.batch import write_catalog
        write_catalog(TRACKS_DIR)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
