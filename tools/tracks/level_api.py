"""What the level tool (site/v3/overworld_level.js, served by `python tools/preview.py --serve`) asks this computer to do with one level.

view: everything about a level on one page, with one of its roads. roads: every road around it that the map knows. save: its name, checkpoints and named runs, at once, without building. build: another road, or the same one
anew, put on the list of batch.py. move: another top or bottom on streets that are built, at once (ends.py). undo: the last change taken back. lines: every road of every level, to compare with one that somebody asks for. spots: the checkpoints of such a road (site/v3/overworld_inbox.js). source, file, folder: what goes into it (sources.py)."""
from __future__ import annotations

import json
import math
import os
import re
import subprocess
import sys
import tomllib
from contextlib import contextmanager
from pathlib import Path

sys.path[:0] = [str(Path(__file__).resolve().parents[1] / "game")]

import ends  # noqa: E402
import features  # noqa: E402
import sources  # noqa: E402
from batch import ID, REPO_ROOT, _raw, not_building, only_builder, set_online, write_catalog  # noqa: E402
from catalog import dynamic_spec, validate_waypoints  # noqa: E402
from levels import BOTTOM, KEYS, MIN_RUN_M, MOST, ON_ROAD_M, SAME_M, TOP, TRACKS_DIR, all_runs, descent_faults, distances, local_dir, name_faults, of_road, place, read_spec, route_diagnostics, save_spots, scene_of, spec_path, spec_text  # noqa: E402

LINE_M = 15.0  # metres between the points of the road that the page draws


def folder(tid: str, tracks_dir: Path = TRACKS_DIR) -> Path:
    """The folder of a level that is there; raises for any other name."""
    d = tracks_dir / str(tid)
    if not ID.fullmatch(str(tid)) or not (d / "meta.json").exists():
        raise ValueError(f"There is no level {tid}")
    return d


def _spec(tid: str, tracks_dir: Path = TRACKS_DIR, raw_tracks: Path | None = None) -> dict:
    """What the level's level.toml says. A level built here before there was one gets the spec it was built from."""
    p = spec_path(tid, tracks_dir)
    if not p.exists():
        old = (raw_tracks or _raw()) / f"{tid}.toml"
        if not old.exists():
            raise ValueError(f"{tid} has no source/level.toml, so nobody knows where its road is. Build it as a new road.")
        p.parent.mkdir(exist_ok=True)
        p.write_bytes(old.read_bytes())
    return read_spec(p)


def _json(p: Path) -> dict:
    return json.loads(p.read_text(encoding="utf-8"))


def _laser(d: Path) -> bool:
    """Whether a level was built from a laser scan."""
    return (d / "laser.json").exists() and bool(_json(d / "laser.json").get("url"))


def published(tid: str) -> bool:
    """Whether the level is in git, so that taking it away is a matter for a pull request."""
    done = subprocess.run(["git", "ls-files", "--", f"site/v3/game/tracks/{tid}/meta.json"], cwd=REPO_ROOT, capture_output=True, text=True)
    return done.returncode != 0 or bool(done.stdout.strip())


def _line(meta: dict, poly: list) -> list[list[float]]:
    """The built road for the page: [[lat, lon, height, metres down it], ...]."""
    from pyproj import Transformer
    tr = Transformer.from_crs(int(str(meta["crs"]).split(":")[-1]), 4326, always_xy=True)
    out, far, last = [], distances(poly), -math.inf
    for i, (p, s) in enumerate(zip(poly, far)):
        if s - last >= LINE_M or i == len(poly) - 1:
            lo, la = tr.transform(meta["x0"] + p[0], meta["y0"] - p[2])
            out.append([round(la, 6), round(lo, 6), round(p[1], 1), round(s, 1)])
            last = s
    return out


def lines(tracks_dir: Path = TRACKS_DIR) -> list[dict]:
    """Every road of every level as it is built: [{id, name, roads: [{id, name, line: [[lat, lon], ...]}]}]."""
    out = []
    for p in sorted(tracks_dir.glob("*/routes.json")):
        if (p.parent / "meta.json").exists():
            meta = _json(p.parent / "meta.json")
            out.append({"id": p.parent.name, "name": meta.get("name") or p.parent.name, "roads": [{"id": r["id"], "name": r["name"], "line": [q[:2] for q in _line(meta, r["poly"])]} for r in _json(p)["routes"]]})
    return out


def _fields(r: dict) -> dict:
    return {k: r[k] for k in ("id", "name", "of", "from", "to", "a", "b", "length", "drop", "climb_m", "pushed_m") if k in r}


def roads(tid: str, tracks_dir: Path = TRACKS_DIR, raw_tracks: Path | None = None) -> dict:
    """The roads around a level that the generator can build, for the page's map: {built: [[name, [[lat, lon], ..]], ..], more: the same, from the map data it fetched}.
    built are in the level already, as side roads. Dirt and private roads are in neither."""
    from pyproj import Transformer

    from foliage import _read_roads_bin, roads_arrays
    from microclimate.paths import data_dir
    from roadgraph import RIDE_HIGHWAYS, UNPAVED_SURFACES
    d = folder(tid, tracks_dir)
    meta, names = _json(d / "meta.json"), _json(d / "roads.json").get("streets", [])
    tr = Transformer.from_crs(int(str(meta["crs"]).split(":")[-1]), 4326, always_xy=True)
    _, col = roads_arrays((d / "roads.bin").read_bytes())
    built = []
    for (pts, _), street in zip(_read_roads_bin(d / "roads.bin")[0], col["edgeStreet"]):
        some = [*pts[:-1:6], pts[-1]]
        lo, la = tr.transform([meta["x0"] + p[0] for p in some], [meta["y0"] - p[1] for p in some])
        name = names[int(street)] if int(street) < len(names) else ""
        built.append(["" if name == "(unnamed)" else name, [[round(a, 6), round(o, 6)] for a, o in zip(la, lo)]])
    more, osm = [], (raw_tracks or data_dir() / "raw" / "tracks") / f"{tid}_osm.json"
    if osm.exists():
        have = _json(osm)["elements"]
        at = {e["id"]: [round(e["lat"], 6), round(e["lon"], 6)] for e in have if e["type"] == "node"}
        for e in have:
            t = e.get("tags", {})
            if e["type"] == "way" and t.get("highway") in RIDE_HIGHWAYS and t.get("area") != "yes" and t.get("surface", "").lower() not in UNPAVED_SURFACES and "tracktype" not in t:
                line = [at[n] for n in e["nodes"] if n in at]
                if len(line) > 1:
                    more.append([t.get("name", ""), line])
    return {"built": built, "more": more}


def view(tid: str, tracks_dir: Path = TRACKS_DIR, local: Path | None = None, road_id: str = "") -> dict:
    """Everything the page shows about a level. road_id: which of its roads, if not the first."""
    d = folder(tid, tracks_dir)
    meta, doc, spec = _json(d / "meta.json"), _json(d / "routes.json"), _spec(tid, tracks_dir)
    road = next((r for r in doc["routes"] if r["id"] == road_id), doc["routes"][0])
    own = next(r for r in spec["route"] if r["id"] == road["id"])
    _, without = all_runs(spec, doc["routes"], scene_of(meta))
    size = {k: sum(p.stat().st_size for p in d.glob(g) if p.is_file()) for k, g in (("game", "*"), ("list", "source/*"))}
    streets = ends.Streets(d)
    built = ends.as_built(d, streets, doc["routes"])[road["id"]]
    return {
        "moved": ends._as(road) != built, "outside": round(ends.outside(streets, ends._as(road), built)), "gains": features.gains(d), "streets": streets.id, "undo": bool(_steps_of(d).last()),
        "id": tid, "name": spec["track"]["name"], "online": meta.get("online") is True, "waypoints": own["waypoints"], "line": _line(meta, road["poly"]),
        "road": _fields(road), "top": own.get("start_label", ""), "bottom": own.get("end_label", ""), "roads": [_fields(r) for r in doc["routes"]], "lines": [{"id": r["id"], "line": _line(meta, r["poly"])} for r in doc["routes"]], "runs": [_fields(r) for r in doc.get("runs", [])], "without": without,
        "checkpoint": spec.get("checkpoint", []), "run": spec.get("run", []),
        "sources": [{**s, "usable": sources.usable(s)} for s in sources.read(d)["sources"]], "built": sources.read(d)["built"], "report": features.read_report(d), "lidar": _laser(d), "unnamed": name_faults(tid, tracks_dir),
        "found": sources.found(d, local or local_dir(tid)), "folder": str(local or local_dir(tid)), "bytes": size, "published": published(tid),
    }


def _taken(spec: dict, body: dict) -> dict:
    """The spec with the name, checkpoints and runs that the page sent."""
    spec = {**spec, "track": dict(spec["track"]), "route": [dict(r) for r in spec["route"]]}
    name = " ".join(str(body.get("name") or "").split())[:80]
    if name and name != spec["track"]["name"]:
        for r in spec["route"]:
            r["name"] = name if r["name"] == spec["track"]["name"] else r["name"]
        spec["track"]["name"] = name
    if spec["route"] and "top" in body:  # what the top and the bottom of the road are called
        r = next((q for q in spec["route"] if q["id"] == body.get("road")), spec["route"][0])
        for k, v in (("start_label", body["top"]), ("end_label", body.get("bottom"))):
            r[k] = " ".join(str(v or "").split())[:60]
            if not r[k]:
                del r[k]
    for k, keys in ((k, KEYS[k]) for k in ("checkpoint", "run")):
        if k in body:
            had = {(r["id"], r.get("name"), r.get("at")) for r in spec.get(k) or [] if r.get("found") is True}  # still found by itself: neither renamed nor moved
            spec[k] = [{**{q: str(r[q])[:80] for q in keys if r.get(q) and q != "found"}, **({"found": True} if (r.get("id"), r.get("name"), r.get("at")) in had else {})} for r in body[k]]
    return spec


def save(tid: str, body: dict, tracks_dir: Path = TRACKS_DIR) -> dict:
    """Name, checkpoints and named runs, without building."""
    d = folder(tid, tracks_dir)
    with only_builder():
        not_building(tid, tracks_dir)
        old = _spec(tid, tracks_dir)
        spec = _taken(old, body)
        doc, meta = _json(d / "routes.json"), _json(d / "meta.json")
        by_id = {r["id"]: r for r in spec["route"]}
        for r in doc["routes"]:
            own = by_id.get(r["id"])
            if own:
                r.update(start=own.get("start_label", own["waypoints"][0]), end=own.get("end_label", own["waypoints"][-1]))
        all_runs(spec, doc["routes"], scene_of(meta))  # refuses before anything is written
        with _steps_of(d).step(str(body.get("road") or doc["routes"][0]["id"])):
            names = {r["id"]: r["name"] for r in spec["route"]}
            for r in [*doc["routes"], *meta.get("routes", [])]:
                r["name"] = names.get(r["id"], r["name"])
            meta["name"] = spec["track"]["name"]
            (d / "routes.json").write_text(json.dumps(doc, separators=(",", ":")), encoding="utf-8", newline="\n")
            (d / "meta.json").write_text(json.dumps(meta, indent=1), encoding="utf-8", newline="\n")
            save_spots(tid, spec, tracks_dir)
        write_catalog(tracks_dir)
    return {"ok": True}


# @sec: changes without a build, and back
SMALL = ("source/level.toml", "routes.json", "meta.json", "roads.json", ends.KEPT)  # all that such a change writes
BACK = 30  # so many steps back
CHANGED = "The files have changed since then in another way, so your last change can't be taken back"


def _plain(name: str, data: bytes | None):
    """What a file says, without the switch for online play and without how its lines end: neither is a change that undo would lose."""
    if data is None:
        return None
    text = data.decode("utf-8").replace("\r\n", "\n")
    if name == "meta.json":
        return {k: v for k, v in json.loads(text).items() if k != "online"}
    return re.sub(r"^online\s*=.*\n", "", text, flags=re.M) if name.endswith(".toml") else text


class Steps:
    """The last changes in one folder, while the server runs. A step is taken back only while every file is still as that step left it: a git pull, another agent or a build may have written there since.
    files: all that a change writes; streets(): changes when what the roads lie on is built anew."""

    def __init__(self, d: Path, files: tuple, streets):
        self.d, self.files, self.streets, self.rows = d, files, streets, []

    def _now(self) -> dict:
        return {f: (self.d / f).read_bytes() if (self.d / f).exists() else None for f in self.files}

    def _put(self, files: dict) -> None:
        for f, data in files.items():
            if data is None:
                (self.d / f).unlink(missing_ok=True)
            else:
                (self.d / f).write_bytes(data)

    def last(self) -> dict | None:
        """The step that can be taken back: the newest, unless something else has written there since. Only looks, as the page asks for it also while a step is being written."""
        if not self.rows:
            return None
        now, row = self._now(), self.rows[-1]
        return row if row["streets"] == self.streets() and all(_plain(f, now[f]) == _plain(f, row["after"][f]) for f in self.files) else None

    @contextmanager
    def step(self, road: str):
        """Around what writes the files. If that fails they are as before."""
        before = self._now()
        try:
            yield
        except BaseException:
            self._put(before)
            raise
        self.rows.append({"road": road, "streets": self.streets(), "before": before, "after": self._now()})
        del self.rows[:-BACK]

    def undo(self) -> str:
        """Take the last step back. -> the road that it was about"""
        if not (row := self.last()):
            raise ValueError(CHANGED if self.rows else "There is nothing to take back")
        self._put(row["before"])
        self.rows.pop()
        return row["road"]


_steps: dict[Path, Steps] = {}


def _steps_of(d: Path) -> Steps:
    def streets() -> tuple:
        now = (d / "roads.bin").stat()
        return now.st_mtime_ns, now.st_size
    return _steps.setdefault(d.resolve(), Steps(d, SMALL, streets))


def undo(tid: str, tracks_dir: Path = TRACKS_DIR) -> dict:
    """Take back the last change that needed no build. -> {ok, road: the one it was about}"""
    d = folder(tid, tracks_dir)
    with only_builder():
        not_building(tid, tracks_dir)
        online = _json(d / "meta.json").get("online")  # the switch is no such change
        road = _steps_of(d).undo()
        (d / "preview.jpg").unlink(missing_ok=True)
        if online is not None and _json(d / "meta.json").get("online") != online:
            set_online(tid, online, tracks_dir=tracks_dir)
        write_catalog(tracks_dir)
    return {"ok": True, "road": road}


def fit_road(spec: dict, rid: str, poly: list, to_scene) -> tuple[dict, list[dict]]:
    """A road got another top or bottom: refuses what is no road, and takes the checkpoints off it that it has passed, or that have become its top or bottom. -> (the spec, those checkpoints)"""
    along, gone = distances(poly), []
    if along[-1] < MIN_RUN_M:
        raise ValueError(f"Only {along[-1] / 0.3048:,.0f} ft would be left. A road needs {MIN_RUN_M / 0.3048:,.0f} ft.")
    if faults := descent_faults(poly):
        raise ValueError(faults[0])
    mine = of_road(spec, rid)
    for q in mine.get("checkpoint", []):
        s, off = place(poly, *to_scene(*(float(v) for v in q["at"].split(","))), along)
        if off > ON_ROAD_M or min(s, along[-1] - s) < SAME_M:
            gone.append(q)
    ids = {q["id"] for q in gone}
    named = mine.get("run", [])
    return {**spec, "route": [dict(r) for r in spec["route"]], "checkpoint": [q for q in spec.get("checkpoint", []) if q not in gone],
            "run": [r for r in spec.get("run", []) if r not in named or not {r.get("start"), r.get("end")} & ids]}, gone


def gone_say(gone: list[dict]) -> str:
    one = len(gone) == 1
    return f"{', '.join(q['name'] for q in gone)} {'is' if one else 'are'} no longer on the road, so {'it is' if one else 'they are'} gone. Undo brings {'it' if one else 'them'} back." if gone else ""


CARS_M = 130  # parked cars further than this from the finish are worth a word (NEAR in site/v3/game/world/endzone.js)


def cars_say(place: str, rid: str) -> str:
    """What to say when the game finds no room for the cars near the bottom of a road, which one drives back up. place: a level's folder, or "sf"."""
    try:
        out = json.loads(subprocess.run(["node", str(REPO_ROOT / "tools" / "tracks" / "cars.mjs"), place], check=True, capture_output=True, text=True, encoding="utf-8", timeout=30).stdout)
    except (OSError, subprocess.SubprocessError, ValueError):
        return ""  # the move holds without it
    if rid not in out or (out[rid] is not None and out[rid] <= CARS_M):
        return ""
    return "No cars can park near this bottom, so there is none to drive back up." if out[rid] is None else f"No cars can park near this bottom: they stand {round(out[rid] / 0.3048, -1):,.0f} ft before it."


def move(tid: str, body: dict, tracks_dir: Path = TRACKS_DIR) -> dict:
    """Another top or bottom for a road, on streets that are built: {road, top: "lat,lon", bottom: "lat,lon"}, either or both, or {road, back: true} for the road as the last build laid it.
    Nothing is built, and every run keeps its id, so that best scores stay. -> {ok, say}, or {ok, build: True, say} and nothing changed where the level has no street there."""
    d = folder(tid, tracks_dir)
    with only_builder():
        not_building(tid, tracks_dir)
        spec, doc, meta = _spec(tid, tracks_dir), _json(d / "routes.json"), _json(d / "meta.json")
        route = next((r for r in doc["routes"] if r["id"] == str(body.get("road") or doc["routes"][0]["id"])), None)
        own = next((r for r in spec["route"] if route and r["id"] == route["id"]), None)
        if not own:
            raise ValueError("This road is not there")
        to_scene, streets = scene_of(meta), ends.Streets(d)
        built = ends.as_built(d, streets, doc["routes"])

        def at(k: str):
            return to_scene(*(float(v) for v in str(body[k]).split(","))) if body.get(k) else None
        try:
            new = ends.moved(streets, {**route, **built[route["id"]]}) if body.get("back") is True else ends.moved(streets, route, at("top"), at("bottom"))
        except ends.NotBuilt as e:
            return {"ok": True, "build": True, "say": f"{e}."}
        spec, gone = fit_road(spec, route["id"], new["poly"], to_scene)
        ids = {q["id"] for q in gone}
        own = next(r for r in spec["route"] if r["id"] == route["id"])
        if own.get("ends_at") in ids:
            del own["ends_at"]
        own["waypoints"] = ends.waypoints(streets, new, _to_ll(meta))
        sums = route_diagnostics(new["poly"])
        route.update(new, start=own.get("start_label", own["waypoints"][0]), end=own.get("end_label", own["waypoints"][-1]), length=sums["length_m"], drop=sums["drop_m"], **{k: sums[k] for k in ("drop_m", "climb_m", "pushed_m")})
        all_runs(spec, doc["routes"], to_scene)  # refuses before anything is written
        with _steps_of(d).step(route["id"]):
            for r in meta.get("routes", []):
                if r["id"] == route["id"]:
                    r.update({k: route[k] for k in ("length", "drop", "climb_m", "pushed_m") if k in r})
            ends.keep_built(d, streets, built, doc["routes"])
            (d / "routes.json").write_text(json.dumps(doc, separators=(",", ":")), encoding="utf-8", newline="\n")
            (d / "meta.json").write_text(json.dumps(meta, indent=1), encoding="utf-8", newline="\n")
            save_spots(tid, spec, tracks_dir)
        (d / "preview.jpg").unlink(missing_ok=True)  # it shows the road
        write_catalog(tracks_dir)
        say = [gone_say(gone), cars_say(str(d), route["id"]) if body.get("bottom") else ""]
    return {"ok": True, "say": " ".join(filter(None, say))}


def _to_ll(meta: dict):
    """to_ll(x, z) -> (lat, lon) of a built level."""
    from pyproj import Transformer
    tr = Transformer.from_crs(int(str(meta["crs"]).split(":")[-1]), 4326, always_xy=True)
    return lambda x, z: tr.transform(meta["x0"] + x, meta["y0"] - z)[::-1]


def _metres(a: str, b: str) -> float:
    (la0, lo0), (la1, lo1) = ([float(v) for v in q.split(",")] for q in (a, b))
    return math.hypot((lo1 - lo0) * 111320 * math.cos(math.radians(la0)), (la1 - la0) * 110574)


def another_road(spec: dict, route_id: str, ways: list[str], keep: bool) -> dict:
    """The spec with another road for route_id. When its top or bottom moves it is another run with bests of its own, so it gets another id.
    keep: the road as it was stays one of the runs, under the id it had."""
    spec = {**spec, "route": [dict(r) for r in spec["route"]], **{k: [dict(r) for r in spec.get(k, [])] for k in ("checkpoint", "run")}}
    r = next(q for q in spec["route"] if q["id"] == route_id)
    was, r["waypoints"] = r["waypoints"], ways
    labels = {"start": r.get("start_label"), "end": r.get("end_label")}
    moved = {"start": _metres(was[0], ways[0]) > SAME_M, "end": _metres(was[-1], ways[-1]) > SAME_M}
    if not any(moved.values()):
        return spec
    first = spec["route"][0] is r
    used = {q["id"] for q in [*spec["route"], *spec["run"]]}
    r["id"] = next(i for i in (f"{spec['track']['id']}-road{n}" for n in range(2, 999)) if i not in used)
    for q in [*spec["checkpoint"], *spec["run"]]:
        if q.get("route") == route_id:
            q["route"] = r["id"]
    on = {} if first else {"route": r["id"]}
    if not keep:
        return spec
    run = {"id": route_id, **on}  # named after its two ends, as the whole road has the name
    for kind, at, old in (("start", was[0], "top"), ("end", was[-1], "bottom")):
        if not moved[kind]:
            continue
        ids = {q["id"] for q in spec["checkpoint"]}
        sid = next(i for i in (f"first-{old}", *(f"first-{old}-{n}" for n in range(2, 99))) if i not in ids)
        spec["checkpoint"].append({"id": sid, "name": labels[kind] or f"First {old}", "at": at, **on})
        r.pop(f"{kind}_label", None)  # the name goes with the place
        run[kind] = sid
        for q in [q for q in spec["run"] if (q.get("route") or spec["route"][0]["id"]) == r["id"]]:
            q[kind] = sid if q.get(kind, old) == old else q[kind]
    spec["run"].append(run)
    return spec


# @sec: what others asked for (site/v3/overworld_ask.js). Strangers wrote it, so all of it is cleaned here
MOST_TOGETHER = 20  # roads beside the first in a new level
APART_M = 120.0  # two checkpoints nearer to each other than this are one


def _words(v, most: int) -> str:
    return " ".join("".join(c if c.isprintable() else " " for c in str(v or "")).split())[:most].strip()


def asked_for(body: dict, ways: list[str], instead: bool) -> dict:
    """The names and checkpoints that were asked for on the road through `ways`, to be put on it once it is built. instead: they replace those the first build chose by itself."""
    spots = []
    for q in (body.get("spots") or [])[: MOST + 2]:
        la, lo = (float(v) for v in str(q["at"]).split(","))
        if not (abs(la) <= 85 and abs(lo) <= 180):
            raise ValueError("A checkpoint is nowhere on earth")
        spots.append({"name": _words(q.get("name"), 60) or "Checkpoint", "at": f"{la:.5f},{lo:.5f}"})
    return {"waypoints": ways, "top": _words(body.get("top"), 60), "bottom": _words(body.get("bottom"), 60), "spots": spots, "instead": instead}


def put_spots(tid: str, asked: dict, tracks_dir: Path = TRACKS_DIR, road_id: str = "") -> str:
    """Put checkpoints that were asked for on a road that is built: those that fit, down the road. -> in words, which did not. road_id: which road, else the one through the waypoints."""
    d = folder(tid, tracks_dir)
    spec, meta, doc = _spec(tid, tracks_dir), _json(d / "meta.json"), _json(d / "routes.json")
    own = next((r for r in reversed(spec["route"]) if (r["id"] == road_id if road_id else r["waypoints"] == asked["waypoints"])), None)
    if not own:
        raise ValueError("The road that was asked for is not in this level")
    poly = next(r["poly"] for r in doc["routes"] if r["id"] == own["id"])
    far, to_scene, first = distances(poly), scene_of(meta), spec["route"][0]["id"]
    rows, mine = spec.get("checkpoint") or [], of_road(spec, own["id"])["checkpoint"]
    others = [r for r in rows if r not in mine]
    fit, no = [], []
    for q in asked["spots"]:
        s, off = place(poly, *to_scene(*(float(v) for v in q["at"].split(","))), far)
        if off > ON_ROAD_M:
            no.append(f"{q['name']} is {off:.0f} m from the road")
        elif min(s, far[-1] - s) < SAME_M:
            no.append(f"{q['name']} is the {'top' if s < SAME_M else 'bottom'} itself")
        else:
            fit.append((s, q))
    if asked["instead"] and fit:
        mine = []
    taken = [place(poly, *to_scene(*(float(v) for v in r["at"].split(","))), far)[0] for r in mine]
    ids, new = {r["id"] for r in rows} | {TOP, BOTTOM}, []
    for s, q in sorted(fit, key=lambda p: p[0]):
        if any(abs(s - t) < APART_M for t in taken):
            no.append(f"{q['name']} is where a checkpoint is already")
        elif len(mine) + len(new) >= MOST:
            no.append(f"no room for {q['name']}, a road has at most {MOST}")
        else:
            base = re.sub(r"[^a-z0-9]+", "-", q["name"].lower()).strip("-")[:32].strip("-") or "stop"
            sid = next(i for i in (base, *(f"{base}-{n}" for n in range(2, 999))) if i not in ids)
            ids.add(sid)
            taken.append(s)
            new.append({"id": sid, "name": q["name"], "at": q["at"], **({} if own["id"] == first else {"route": own["id"]})})
    change = {"road": own["id"], "checkpoint": [*others, *mine, *new], "top": own.get("start_label", ""), "bottom": own.get("end_label", "")}
    if len(mine) < len(of_road(spec, own["id"])["checkpoint"]):  # a named run between places that went goes too
        left = {TOP, BOTTOM, *(r["id"] for r in change["checkpoint"])}
        change["run"] = [r for r in spec.get("run") or [] if {r.get("start", TOP), r.get("end", BOTTOM)} <= left]
    if not road_id:
        change.update({k: asked[k] for k in ("top", "bottom") if asked[k]})
    if new or not road_id:
        save(tid, change, tracks_dir)
    return f"{len(new)} of {len(asked['spots'])} checkpoints added{': ' + '; '.join(no) if no else ''}" if asked["spots"] else ""


def with_road(spec: dict, name: str, ways: list[str]) -> dict:
    """The spec with one more road."""
    used = {q["id"] for q in [*spec["route"], *spec.get("run", [])]}
    rid = next(i for i in (f"{spec['track']['id']}-road{n}" for n in range(2, 999)) if i not in used)
    return {**spec, "route": [*spec["route"], {"id": rid, "name": name, "color": spec["route"][0].get("color", "#5ef2ff"), "waypoints": ways}]}


def new_level(tid: str, name: str, pts: list, body: dict) -> tuple[str, list[dict]]:
    """The level.toml of a road that is not there yet, and of more roads in the same level (`more`), with the checkpoints asked for on them. body["level"]: the level's own name, if it is not that of its first road."""
    text, asked = dynamic_spec(track_id=tid, name=name, waypoints=pts), []
    spec = tomllib.loads(text)
    own = _words(body.get("level"), 80)
    if own:
        spec["track"]["name"] = own
    if "spots" in body:
        asked.append(asked_for(body, spec["route"][0]["waypoints"], True))
    if len(body.get("more") or []) > MOST_TOGETHER:
        raise ValueError(f"A level takes at most {MOST_TOGETHER + 1} roads at once. Make some of them a level of their own.")
    for m in body.get("more") or []:
        ways = [f"{la:.5f},{lo:.5f}" for la, lo in validate_waypoints(m["waypoints"])]
        spec = with_road(spec, _words(m.get("name"), 80) or "Another road", ways)
        asked.append(asked_for(m, ways, True))
    return spec_text(spec) if body.get("more") or own else text, asked


def without_road(spec: dict, rid: str) -> dict:
    """The spec without one of its roads and what is on it."""
    if len(spec["route"]) < 2 or rid not in {r["id"] for r in spec["route"]}:
        raise ValueError("A level needs a road")
    first, left = spec["route"][0]["id"], [r for r in spec["route"] if r["id"] != rid]
    out = {**spec, "route": left}
    for k in ("checkpoint", "run"):  # what named no road was on the first one, which may be another now
        out[k] = [{**q, "route": q.get("route") or first} for q in spec.get(k, []) if (q.get("route") or first) != rid]
        out[k] = [{a: b for a, b in q.items() if a != "route" or b != left[0]["id"]} for q in out[k]]
    return out


def changed(tid: str, changes: list[dict], tracks_dir: Path = TRACKS_DIR) -> str:
    """The level.toml as it is now, with these changes to its roads: {add: name, waypoints}, {road: id, waypoints, keep} or {road: id, drop: True}."""
    spec = _spec(tid, tracks_dir)
    for c in changes:
        if "add" in c:
            spec = with_road(spec, c["add"], c["waypoints"])
        else:
            spec = without_road(spec, c["road"]) if c.get("drop") else another_road(spec, c["road"], c["waypoints"], c["keep"])
    for r in spec["route"]:
        if len(of_road(spec, r["id"])["checkpoint"]) > MOST:
            raise ValueError(f"A road has at most {MOST} checkpoints beside its top and bottom, and today's top and bottom would be more of them. Remove some first, or do not keep today's run.")
    return spec_text(spec)


def build(tid: str, body: dict, batch, tracks_dir: Path = TRACKS_DIR) -> dict:
    """Put the level on the list to be built anew, with another line for one of its roads, one road more or one less, and begin."""
    folder(tid, tracks_dir)
    spec, change = _spec(tid, tracks_dir), None
    if body.get("waypoints"):
        ways = [f"{la:.5f},{lo:.5f}" for la, lo in validate_waypoints(body["waypoints"])]
        if body.get("add"):
            change = {"add": " ".join(str(body["add"]).split())[:80] or "Another road", "waypoints": ways}
        else:
            change = {"road": str(body.get("road") or spec["route"][0]["id"]), "waypoints": ways, "keep": body.get("keep") is not False}
    elif body.get("drop"):
        change = {"road": str(body["drop"]), "drop": True}
    if change and "waypoints" in change and "spots" in body:
        change["asked"] = asked_for(body, change["waypoints"], "add" in change)
    if change and "road" in change and change["road"] not in {r["id"] for r in spec["route"]}:
        raise ValueError("This road is not there")
    if change and "road" in change and body.get("wait") is True and any(j["id"] == tid and j["state"] in ("waiting", "building") and any(c.get("road") == change["road"] for c in j.get("changes", [])) for j in batch.jobs):
        raise ValueError("Another change of this road is on the list already. Build that first, or make this one another road in the level.")
    changed(tid, [change] if change else [], tracks_dir)  # refuses what can't be done before it is on the list
    batch.add_again(tid, spec["track"]["name"], change, body["lidar"] is not False if "lidar" in body else _laser(folder(tid, tracks_dir)))
    if body.get("wait") is not True:
        batch.start()
    return batch.view()


def source(tid: str, body: dict, tracks_dir: Path = TRACKS_DIR, local: Path | None = None) -> dict:
    """Add, change or remove a source."""
    d, act = folder(tid, tracks_dir), body.get("do")
    not_building(tid, tracks_dir)
    if act == "add":
        return {"ok": True, "source": sources.add(d, local or local_dir(tid), body)}
    if act == "change":
        return {"ok": True, "source": sources.change(d, str(body.get("source")), body)}
    if act == "remove":
        sources.remove(d, str(body.get("source")))
        return {"ok": True}
    raise ValueError("Unknown step")


def file(tid: str, name: str) -> Path:
    """A file of the level's folder on this computer, for the page to show."""
    folder(tid)
    p = local_dir(tid) / name
    if Path(name).name != name or not p.is_file():
        raise ValueError("There is no such file")
    return p


def open_folder(tid: str) -> dict:
    """Make the level's folder on this computer and show it."""
    folder(tid)
    p = local_dir(tid)
    p.mkdir(parents=True, exist_ok=True)
    if sys.platform == "win32":
        os.startfile(p)  # noqa: S606
    return {"ok": True, "folder": str(p), "shown": sys.platform == "win32"}
