"""What the level tool (site/v3/overworld_level.js, served by `python tools/preview.py --serve`) asks this computer to do with one level.

view: everything about a level on one page. save: its name, drop-ins, ends and named runs, at once, without building. build: another road, or the same one
anew, put on the list of batch.py. source, file, folder: what goes into it (sources.py)."""
from __future__ import annotations

import json
import math
import os
import subprocess
import sys
from pathlib import Path

import sources
from batch import ID, REPO_ROOT, not_building, only_builder, write_catalog
from catalog import validate_waypoints
from levels import SAME_M, TRACKS_DIR, distances, local_dir, main_route, make_runs, read_spec, save_spots, scene_of, spec_path, spec_text

LINE_M = 15.0  # metres between the points of the road that the page draws


def folder(tid: str, tracks_dir: Path = TRACKS_DIR) -> Path:
    """The folder of a level that is there; raises for any other name."""
    d = tracks_dir / str(tid)
    if not ID.fullmatch(str(tid)) or not (d / "meta.json").exists():
        raise ValueError(f"There is no level {tid}")
    return d


def _json(p: Path) -> dict:
    return json.loads(p.read_text(encoding="utf-8"))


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


def _fields(r: dict) -> dict:
    return {k: r[k] for k in ("id", "name", "of", "from", "to", "a", "b", "length", "drop", "climb_m", "pushed_m") if k in r}


def view(tid: str, tracks_dir: Path = TRACKS_DIR, local: Path | None = None) -> dict:
    """Everything the page shows about a level."""
    d = folder(tid, tracks_dir)
    meta, doc, spec = _json(d / "meta.json"), _json(d / "routes.json"), read_spec(spec_path(tid, tracks_dir))
    road = main_route(doc["routes"])
    own = next(r for r in spec["route"] if r["id"] == road["id"])
    _, without = make_runs(spec, road, scene_of(meta))
    size = {k: sum(p.stat().st_size for p in d.glob(g) if p.is_file()) for k, g in (("game", "*"), ("list", "source/*"))}
    return {
        "id": tid, "name": spec["track"]["name"], "online": meta.get("online") is True, "waypoints": own["waypoints"], "line": _line(meta, road["poly"]),
        "road": _fields(road), "top": own.get("start_label", ""), "bottom": own.get("end_label", ""), "others": [_fields(r) for r in doc["routes"] if r is not road], "runs": [_fields(r) for r in doc.get("runs", [])], "without": without,
        "start": spec.get("start", []), "end": spec.get("end", []), "run": spec.get("run", []),
        "sources": [{**s, "usable": sources.usable(s)} for s in sources.read(d)["sources"]], "built": sources.read(d)["built"], "lidar": bool(_json(d / "laser.json").get("url")) if (d / "laser.json").exists() else False,
        "found": sources.found(d, local or local_dir(tid)), "folder": str(local or local_dir(tid)), "bytes": size, "published": published(tid),
    }


def _taken(spec: dict, body: dict) -> dict:
    """The spec with the name, drop-ins, ends and runs that the page sent."""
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
    for k, keys in (("start", ("id", "name", "at")), ("end", ("id", "name", "at")), ("run", ("id", "name", "start", "end"))):
        if k in body:
            spec[k] = [{q: str(r[q])[:80] for q in keys if r.get(q)} for r in body[k]]
    return spec


def save(tid: str, body: dict, tracks_dir: Path = TRACKS_DIR) -> dict:
    """Name, drop-ins, ends and named runs, without building."""
    d = folder(tid, tracks_dir)
    with only_builder():
        not_building(tid, tracks_dir)
        old = read_spec(spec_path(tid, tracks_dir))
        spec = _taken(old, body)
        doc, meta = _json(d / "routes.json"), _json(d / "meta.json")
        by_id = {r["id"]: r for r in spec["route"]}
        for r in doc["routes"]:
            own = by_id.get(r["id"])
            if own:
                r.update(start=own.get("start_label", own["waypoints"][0]), end=own.get("end_label", own["waypoints"][-1]))
        make_runs(spec, main_route(doc["routes"]), scene_of(meta))  # refuses before anything is written
        names = {r["id"]: r["name"] for r in spec["route"]}
        for r in [*doc["routes"], *meta.get("routes", [])]:
            r["name"] = names.get(r["id"], r["name"])
        meta["name"] = spec["track"]["name"]
        (d / "routes.json").write_text(json.dumps(doc, separators=(",", ":")), encoding="utf-8", newline="\n")
        (d / "meta.json").write_text(json.dumps(meta, indent=1), encoding="utf-8", newline="\n")
        save_spots(tid, spec, tracks_dir)
        write_catalog(tracks_dir)
    return {"ok": True}


def _metres(a: str, b: str) -> float:
    (la0, lo0), (la1, lo1) = ([float(v) for v in q.split(",")] for q in (a, b))
    return math.hypot((lo1 - lo0) * 111320 * math.cos(math.radians(la0)), (la1 - la0) * 110574)


def another_road(spec: dict, route_id: str, ways: list[str], keep: bool) -> dict:
    """The spec with another road for route_id. When its top or bottom moves it is another run with bests of its own, so it gets another id.
    keep: the road as it was stays one of the runs, under the id it had."""
    spec = {**spec, "route": [dict(r) for r in spec["route"]], **{k: [dict(r) for r in spec.get(k, [])] for k in ("start", "end", "run")}}
    r = next(q for q in spec["route"] if q["id"] == route_id)
    was, r["waypoints"] = r["waypoints"], ways
    labels = {"start": r.get("start_label"), "end": r.get("end_label")}
    moved = {"start": _metres(was[0], ways[0]) > SAME_M, "end": _metres(was[-1], ways[-1]) > SAME_M}
    if not any(moved.values()):
        return spec
    used = {q["id"] for q in [*spec["route"], *spec["run"]]}
    r["id"] = next(i for i in (f"{spec['track']['id']}-road{n}" for n in range(2, 999)) if i not in used)
    if not keep:
        return spec
    run = {"id": route_id}  # named after its two ends, as the whole road has the name
    for kind, at, old in (("start", was[0], "top"), ("end", was[-1], "bottom")):
        if not moved[kind]:
            continue
        ids = {q["id"] for q in spec[kind]}
        sid = next(i for i in (f"first-{old}", *(f"first-{old}-{n}" for n in range(2, 99))) if i not in ids)
        spec[kind].append({"id": sid, "name": labels[kind] or f"First {old}", "at": at})
        r.pop(f"{kind}_label", None)  # the name goes with the place
        run[kind] = sid
        for q in spec["run"]:
            q[kind] = sid if q.get(kind, old) == old else q[kind]
    spec["run"].append(run)
    return spec


def build(tid: str, body: dict, batch, tracks_dir: Path = TRACKS_DIR) -> dict:
    """Put the level on the list to be built anew, with another road if one is given, and begin."""
    d = folder(tid, tracks_dir)
    spec = _taken(read_spec(spec_path(tid, tracks_dir)), body)
    if body.get("waypoints"):
        ways = [f"{la:.5f},{lo:.5f}" for la, lo in validate_waypoints(body["waypoints"])]
        spec = another_road(spec, main_route(_json(d / "routes.json")["routes"])["id"], ways, body.get("keep") is not False)
    batch.add(tid, spec["track"]["name"], spec_text(spec), body.get("lidar") is not False, again=True)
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
