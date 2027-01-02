"""The roads of San Francisco in the level tool, like those of a level (level_api.py): another top or bottom, checkpoints, names.

All of the city's streets are built, so nothing here ever needs a build: a change is a few lines of data. What a person decided is kept in site/v3/game/data/source/level.toml, as [[checkpoint]] and,
for a road whose top or bottom was moved or renamed, [[route]] with its two ends. From that come, for the page and the online server:
    game/data/runs.js   the runs between the checkpoints
    game/data/ends.js   the roads that are not as the city was built, as they are now (site/v3/game/world/ends.js lays them over the built ones)
The roads' ids never change, so best scores stay."""
from __future__ import annotations

import json
import re
import subprocess
import tempfile
from functools import lru_cache
from pathlib import Path

import ends
from batch import REPO_ROOT, only_builder
from level_api import Steps, _fields, _line, _taken, _to_ll, cars_say, fit_road, gone_say
from levels import all_runs, distances, read_spec, route_diagnostics, scene_of, spec_text

SF = "sf"
V3 = REPO_ROOT / "site" / "v3"
DATA = V3 / "game" / "data"
FILES = ("source/level.toml", "runs.js", "ends.js")  # all that a change writes
KIND = re.compile(r" (Street|Avenue|Boulevard|Drive|Way|Road|Lane|Court|Terrace|Place)$")
LABEL = re.compile(r"^(Start|Finish|Bus stop): ")


@lru_cache(maxsize=1)
def _built(_sign: tuple) -> tuple:
    with tempfile.TemporaryDirectory() as t:
        about = json.loads(subprocess.run(["node", str(REPO_ROOT / "tools" / "tracks" / "streets.mjs"), t], check=True, capture_output=True, text=True, encoding="utf-8").stdout)
        return ends.Streets(Path(t)), json.loads((Path(t) / "routes.json").read_text(encoding="utf-8"))["routes"], json.loads((Path(t) / "roads.json").read_text(encoding="utf-8"))["streets"], about["city"]


def _mark(v3: Path = V3) -> tuple:
    """Changes when the city is built anew or another one is played."""
    return tuple((p.name, p.stat().st_mtime_ns) for p in sorted([*(v3 / "lasercity").glob("ground.*.bin"), v3 / "city" / "cities.js", v3 / "city" / "sets.js"]) if p.exists())


_steps: dict[Path, Steps] = {}


def _steps_of(data: Path) -> Steps:
    return _steps.setdefault(data.resolve(), Steps(data, FILES, _mark))


class City:
    """The city as it is now. built: its roads as they were built; routes: {id: road} with the changes; spec: what was decided, with every road."""

    def __init__(self, data: Path = DATA):
        self.data = data
        self.streets, self.built, self.names, self.city = _built(_mark())
        self.meta = {**json.loads((V3 / "data" / "meta.json").read_text(encoding="utf-8")), "crs": "EPSG:32610"}
        self.to_scene = scene_of(self.meta)
        p = data / "source" / "level.toml"
        said = read_spec(p) if p.exists() else {"track": {"id": SF, "name": "San Francisco"}}
        own = {r["id"]: r for r in said.get("route") or []}
        self.spec = {**said, "route": [{"id": r["id"], "name": r["name"], "waypoints": [], **own.get(r["id"], {})} for r in self.built]}
        self.routes = self.laid(self.spec)

    def corner(self, e: int, s: float) -> str:
        """The corner nearest to a place on a street, as people say it: "10th & Moraga"."""
        def name(k: int) -> str:
            n = self.names[k] if k < len(self.names) else ""
            return "" if n.startswith("(") else n
        on, st = name(self.streets.street[e]), self.streets
        for n in sorted({st.a[e], st.b[e]}, key=lambda n: s if n == st.a[e] else st.length(e) - s):
            for k, (a, b) in enumerate(zip(st.a, st.b)):
                if n in (a, b) and (cross := name(st.street[k])) and cross != on:
                    return " & ".join(KIND.sub("", q) for q in (on, cross) if q)
        return KIND.sub("", on) or "Here"

    def laid(self, spec: dict, known: dict | None = None) -> dict[str, dict]:
        """The roads as the spec says. known: {id: {edges, s0, s1, poly}} of those that are worked out already."""
        out, kept = {}, known if known is not None else _kept(self.data, self.streets.id)
        for r in self.built:
            own = next(q for q in spec["route"] if q["id"] == r["id"])
            ways, new = own["waypoints"], dict(r)
            if ways:
                new.update(kept.get(r["id"]) or ends.moved(self.streets, r, *(self.to_scene(*(float(v) for v in w.split(","))) for w in ways)))
            for k, label, edge, s in (("start", "start_label", 0, "s0"), ("end", "end_label", -1, "s1")):
                was = (r["edges"][edge][0], r[s])
                here = (new["edges"][edge][0], new[s])
                word, name = LABEL.match(r[k]), LABEL.sub("", r[k])
                if own.get(label):
                    name = own[label]
                elif here[0] != was[0] or abs(here[1] - was[1]) > 20:
                    name = self.corner(*here)
                if name != LABEL.sub("", r[k]):
                    new[k] = f"{word.group(0) if word and word.group(1) != 'Bus stop' else 'Finish: ' if word else ''}{name}"
                    new["name"] = new["name"].replace(LABEL.sub("", r[k]), name)
            if new["poly"] is not r["poly"]:
                sums = route_diagnostics(new["poly"])
                new.update(length=sums["length_m"], drop=sums["drop_m"], **{k: sums[k] for k in ("drop_m", "climb_m", "pushed_m")})
            out[r["id"]] = new
        return out

    def runs(self, spec: dict, routes: dict) -> tuple[list[dict], list[str]]:
        # the first road's id in place of the city's, so that every run's id begins with that of its road
        rows = list(routes.values())
        runs, without = all_runs({**spec, "track": {**spec["track"], "id": rows[0]["id"]}}, rows, self.to_scene)
        named = {q["id"] for q in spec.get("run") or [] if q.get("name")}
        for r in runs:  # "Sunset District: 10th & Moraga to 9th & Judah"
            if r["id"] not in named:
                r["name"] = f"{r['name'].split(': ')[0]}: {r['from']['name']} to {r['to']['name']}"
        return runs, without

    def write(self, spec: dict, known: dict | None = None) -> list[str]:
        """Write what was decided and what follows from it. -> why some pairs of checkpoints are no run"""
        routes = self.laid(spec, known)
        runs, without = self.runs(spec, routes)  # refuses before anything is written
        said = {k: v for k, v in spec.items() if k != "route"}
        built = {r["id"]: r for r in self.built}
        rows = [{k: v for k, v in r.items() if k != "name"} for r in spec["route"] if r["waypoints"] or r.get("start_label") or r.get("end_label")]
        if rows:
            said["route"] = rows
        (self.data / "source").mkdir(exist_ok=True)
        _put(self.data / "source" / "level.toml", spec_text(said))
        lines = ",\n".join("  " + _js(r) for r in runs)
        _put(self.data / "runs.js", f"/* San Francisco's runs from and to its checkpoints, as `runs` in a level's routes.json. Written by tools/tracks/city.py from source/level.toml. */\nexport const RUNS = [\n{lines},\n];\n")
        other = [self.over(routes[i], built[i]) for i in built if routes[i] != built[i]]
        lines = "".join(f"\n  {json.dumps(r.pop('id'))}: {_js(r)}," for r in other)
        _put(self.data / "ends.js", f"/* San Francisco's roads whose top or bottom was moved or renamed after the city was built (world/ends.js). Written by tools/tracks/city.py from source/level.toml. */\n"
             f"export const ENDS = {{ city: {json.dumps(self.city)}, edges: {len(self.streets.lines)}, made: {json.dumps(self.streets.id)}, roads: {{{lines}{chr(10) if lines else ''}}} }};\n")
        self.spec, self.routes = spec, routes
        return without

    def over(self, r: dict, was: dict) -> dict:
        """What of a road is not as it was built."""
        out = {"id": r["id"], **{k: r[k] for k in ("name", "start", "end") if r[k] != was[k]}}
        if r["poly"] is was["poly"]:
            return out
        far, streets, st, k, upto = distances(r["poly"]), [], [], 0, []
        total = 0.0
        for i, (e, d) in enumerate(r["edges"]):
            L = self.streets.length(e)
            lo = r["s0"] if i == 0 else (0.0 if d > 0 else L)
            hi = r["s1"] if i == len(r["edges"]) - 1 else (L if d > 0 else 0.0)
            total += abs(hi - lo)
            upto.append(total)
        for s in far:  # the street that each point is on, for the flight along the road
            while k < len(upto) - 1 and s > upto[k] + 0.5:
                k += 1
            n = self.names[self.streets.street[r["edges"][k][0]]]
            n = "" if n.startswith("(") else n
            if n not in streets:
                streets.append(n)
            st.append(streets.index(n))
        return {**out, **{k: r[k] for k in ("edges", "s0", "s1", "length", "drop", "drop_m", "climb_m", "pushed_m")}, "poly": [[round(v, 2) for v in p] for p in r["poly"]], "st": st, "streets": streets}


def _js(v) -> str:
    return json.dumps(v, ensure_ascii=False, separators=(",", ":"))


def _put(p: Path, text: str) -> None:
    p.write_text(text, encoding="utf-8", newline="\n")


def _kept(data: Path, made: str) -> dict:
    """The moved roads of ends.js, if they lie on these streets."""
    p = data / "ends.js"
    text = p.read_text(encoding="utf-8") if p.exists() else ""
    if f'made: "{made}"' not in text:
        return {}
    rows = {json.loads(a): json.loads(b) for a, b in re.findall(r'^  ("[^"]+"): (\{.*\}),$', text, re.M)}
    return {i: {k: r[k] for k in ("edges", "s0", "s1", "poly")} for i, r in rows.items() if "poly" in r}


def view(_id: str = SF, road_id: str = "", data: Path = DATA) -> dict:
    """What the page shows, as level_api.view. city: it has no build, no sources and no switch."""
    c = City(data)
    roads = list(c.routes.values())
    road = c.routes.get(road_id) or roads[0]
    was = next(r for r in c.built if r["id"] == road["id"])
    runs, without = c.runs(c.spec, c.routes)
    line = _line(c.meta, road["poly"])
    return {
        "city": True, "id": SF, "name": c.spec["track"]["name"], "online": True, "published": True, "waypoints": [",".join(map(str, line[k][:2])) for k in (0, -1)], "line": line,
        "road": _fields(road), "top": LABEL.sub("", road["start"]), "bottom": LABEL.sub("", road["end"]), "roads": [_fields(r) for r in roads], "lines": [{"id": r["id"], "line": _line(c.meta, r["poly"])} for r in roads],
        "runs": [_fields(r) for r in runs], "without": without, "checkpoint": c.spec.get("checkpoint", []), "run": c.spec.get("run", []),
        "moved": ends._as(road) != ends._as(was), "outside": 0, "gains": [], "streets": c.streets.id, "undo": bool(_steps_of(data).last()), "sources": [], "found": [], "report": [], "unnamed": [], "built": "", "bytes": {"game": 0, "list": 0}, "folder": "", "lidar": True,
    }


def roads(_id: str = SF) -> dict:
    """No other roads on the flat map: the map itself shows the streets, and all of them are built."""
    return {"built": [], "more": []}


def change(act: str, body: dict, data: Path = DATA) -> dict:
    """save, move or undo, as in level_api.py."""
    with only_builder():
        if act == "undo":
            return {"ok": True, "road": _steps_of(data).undo()}
        c, gone = City(data), []
        if act == "save":
            spec = _taken(c.spec, body)
            for r, built in zip(spec["route"], c.built):  # a name that is the place's own anyway is not kept
                for k, label in (("start", "start_label"), ("end", "end_label")):
                    if r.get(label) and r[label] == LABEL.sub("", c.routes[r["id"]][k]) and not next(q for q in c.spec["route"] if q["id"] == r["id"]).get(label):
                        del r[label]
            known = None
        elif act == "move":
            road = c.routes.get(str(body.get("road")))
            if not road:
                raise ValueError("This road is not there")
            was = next(r for r in c.built if r["id"] == road["id"])

            def at(k: str):
                return c.to_scene(*(float(v) for v in str(body[k]).split(","))) if body.get(k) else None
            try:
                new = {k: was[k] for k in ("edges", "s0", "s1", "poly")} if body.get("back") is True else ends.moved(c.streets, road, at("top"), at("bottom"))
            except ends.NotBuilt as e:
                raise ValueError(f"{e}.".replace("is built", "is")) from None
            spec, gone = fit_road(c.spec, road["id"], new["poly"], c.to_scene)
            own, to_ll = next(r for r in spec["route"] if r["id"] == road["id"]), _to_ll(c.meta)
            own["waypoints"] = [] if ends._as(new) == ends._as(was) else ["{:.6f},{:.6f}".format(*to_ll(new["poly"][k][0], new["poly"][k][2])) for k in (0, -1)]
            known = {**_kept(data, c.streets.id), road["id"]: new}
        else:
            raise ValueError("San Francisco has no such step")
        with _steps_of(data).step(road["id"] if act == "move" else str(body.get("road") or c.built[0]["id"])):
            c.write(spec, known)
        say = [gone_say(gone), cars_say(SF, road["id"]) if act == "move" and body.get("bottom") and data == DATA else ""]
    return {"ok": True, "say": " ".join(filter(None, say))}
