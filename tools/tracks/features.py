"""The one list of what the generator puts beside a level's road, and what each build got of it.

STEPS is run from top to bottom by every build (roadside.py), on every road. Whoever adds something to a level adds a line here; nothing beside the road is made anywhere else.
CITY says for each kind of file San Francisco has which step gives the same to every other place, or why there is none yet. tests/test_features.py fails when the game reads a file
that neither list knows, so that no improvement stays in one place without anybody noticing.

After a build, source/report.json in the level's folder says for each step what came from measurements of the place, what was put there by a rule, and what is missing and why.
Nothing here needs more than Python itself.
"""
from __future__ import annotations

import gzip
import importlib
import json
import struct
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path

LASER = "The laser survey"
PHOTOS = "Street photos (Mapillary)"


# @sec: what a step made, read from its file
def _len(v: float) -> str:
    return f"{v / 1000:.1f} km" if v >= 1000 else f"{v:.0f} m"


def _many(n: int, one: str, more: str = "") -> str:
    return f"{n:,} {one if n == 1 else more or one + 's'}" if n else ""


def _and(*parts: str) -> str:
    return ", ".join(p for p in parts if p)


def _json(p: Path):
    return json.loads(p.read_text(encoding="utf-8"))


def _barriers(f: Path) -> tuple[str, str]:
    return _many(len(_json(f)), "low wall"), ""


def _brush(f: Path) -> tuple[str, str]:
    return _many(struct.unpack_from("<4sII", gzip.decompress(f.read_bytes()))[2], "bush", "bushes"), ""


def _power(f: Path) -> tuple[str, str]:
    d = _json(f)
    return _and(_many(len(d["towers"]), "tower"), _many(len(d["wires"]), "wire")), ""


def _overhead(f: Path) -> tuple[str, str]:
    d = _json(f)
    said = d.get("said", 0)  # poles only photos or the map know: their height and wires are by rule
    own = _many(len(d["poles"]) - said, "wooden pole")
    return _and(own and own + " with wires", _many(said, "wooden pole") and _many(said, "wooden pole") + " from street photos or the open map"), "height and wires of those from photos" if said else ""


def _paint(f: Path) -> tuple[str, str]:
    looked = [p for lines in _json(f).values() for p in lines if p[2] >= 0]  # from, to, center line (0 none), edge lines (1 yes)
    m, e = (sum(p[1] - p[0] for p in looked if p[k] > 0) for k in (2, 3))
    text = _and(f"{_len(m)} of center line" if m else "", f"{_len(e)} with edge lines" if e else "")
    return text or ("seen to have no lines" if looked else ""), ""


def _edge(f: Path) -> tuple[str, str]:
    d = _json(f)
    m = sum(c[3] - c[2] for c in d["curbs"])
    return _and(f"{_len(m)} of curb" if m else "", _many(len(d["turnouts"]), "turnout")), _many(len(d["posts"]), "marker post")


def _fences(f: Path) -> tuple[str, str]:
    d = _json(f)
    line, gate = [q for q in d["fences"] if q[0] != "gate"], [q for q in d["fences"] if q[0] == "gate"]
    m, own = sum(q[4] - q[3] for q in line), sum(len(q) == 7 for q in gate)  # a mapped or seen gate also has its angle
    text = f"{_len(m)} of fence" if m else ""
    return _and("" if d.get("by_rule", True) else text, _many(own, "gate")), _and(text if d.get("by_rule", True) else "", _many(len(gate) - own, "gate"))


def _sidewalks(f: Path) -> tuple[str, str]:
    return f"{_len(_json(f)['meters']['known'])} of street side with a sidewalk", ""


def _driveways(f: Path) -> tuple[str, str]:
    return _many(len(_json(f)["cuts"]), "driveway"), ""


def _roofs(f: Path) -> tuple[str, str]:
    return _many(_json(f.parent / "laser.json")["roofs"]["count"], "roof with its own color", "roofs with their own color"), ""


def _surface(f: Path) -> tuple[str, str]:
    m = {k: sum(b - a for q in _json(f)["streets"].values() for a, b, kind in q if kind == k) for k in ("dirt", "bad")}
    return _and(f"{_len(m['dirt'])} of dirt" if m["dirt"] else "", f"{_len(m['bad'])} of bad pavement" if m["bad"] else ""), ""


def _humps(f: Path) -> tuple[str, str]:
    rule = sum(q[-1] for q in _json(f)["humps"])
    return _many(len(_json(f)["humps"]) - rule, "speed hump"), _many(rule, "speed hump")


def _signs(f: Path) -> tuple[str, str]:
    stops, lights, rule = _json(f)["placed"]
    return _and(_many(stops, "stop sign"), _many(lights - rule, "traffic light")), _many(rule, "traffic light")


def _lamps(f: Path) -> tuple[str, str]:
    return _many(_json(f)["placed"], "street lamp"), ""


# @sec: the list
@dataclass(frozen=True)
class Step:
    """One thing the generator makes on every road."""

    id: str
    name: str
    run: str  # "module:function" in tools/tracks: function(level, lidar_dir, log=)
    key: str  # what roads.json (or meta.json, laser.json) calls its file
    file: str
    source: str  # where it comes from
    without: str  # what a place gets that lacks this source
    tell: Callable[[Path], tuple[str, str]]  # its file -> (from measurements, by rule), in words
    photos: bool = False  # does it need street photos?
    laser: bool = True  # does it need the laser survey? One that does not also runs in a build without it

    def add(self) -> Callable:
        """The function that makes it."""
        mod, fn = self.run.split(":")
        return getattr(importlib.import_module(f"tools.tracks.{mod}"), fn)


STEPS = (  # in the order they need each other
    Step("sidewalks", "Sidewalks", "sidewalks:add_sidewalks", "sidewalks", "sidewalks.json", "The open map", "None", _sidewalks, laser=False),  # first: the ground is laid down beside them
    Step("driveways", "Driveways through the sidewalks", "driveways:add_driveways", "driveways", "driveways.json", "The aerial photo (USGS), at houses of the open map", "None", _driveways, laser=False),
    Step("near", "Shape of the ground beside the road", "near:add_near_ground", "near", "terrain_near.bin", LASER, "The coarse ground of the level", lambda f: ("ground measured every meter or so", "")),
    Step("color", "Color of that ground", "near_color:add_near_color", "near_color", "near_color.webp", "The aerial photo (USGS)", "The coarse aerial photo", lambda f: ("colors from the aerial photo", "")),
    Step("roofs", "Roof colors", "roofs:add_roofs", "roofs", "roofs.bin", "The aerial photo (USGS), on the houses of the laser survey", "Made-up colors", _roofs),
    Step("barriers", "Low walls and concrete barriers", "barriers:add_barriers", "barriers", "barriers.json", LASER, "None", _barriers),
    Step("brush", "Bushes", "brush:add_brush", "brush", "brush.bin", LASER, "None", _brush),
    Step("power", "High-voltage lines", "towers:add_power", "power", "power.json", LASER, "None", _power),
    Step("overhead", "Wooden poles and wires", "overhead:add_overhead", "overhead", "overhead.json", f"{LASER}, {PHOTOS[0].lower()}{PHOTOS[1:]}, the open map", "Only those whose wires the survey shows", _overhead, photos=True),  # after power: it leaves out what that has found
    Step("edge", "Curbs, marker posts and turnouts", "edge:add_edge", "edge", "edge.json", f"{PHOTOS}, {LASER[0].lower()}{LASER[1:]}, the rule for marker posts", "No curbs, but posts and turnouts", _edge, photos=True),
    Step("paint", "Lane paint", "paint:add_paint", "paint", "paint.json", LASER, "The lines usual for that kind of street", _paint),  # after edge: a gutter looks like an edge line
    Step("fences", "Fences and gates", "fences:add_fences", "fences", "fences.json", f"{PHOTOS}, the open map's gates", "Likely ones by rule", _fences, photos=True),
    Step("surface", "Dirt and bad pavement", "surface:add_surface", "surface", "surface.json", "The open map, and people who know the road", "Good pavement all the way", _surface, laser=False),
    Step("humps", "Speed humps", "road_humps:add_humps", "humps", "humps.json", f"{LASER}, the open map", "Those the open map has, as high as they usually are", _humps, laser=False),
    Step("signs", "Stop signs and traffic lights", "road_signs:add_signs", "signs", "signs.json", f"The open map, {PHOTOS[0].lower()}{PHOTOS[1:]}", "None", _signs, laser=False),
    Step("lamps", "Street lamps", "lamps:add_lamps", "lamps", "lamps.json", f"The open map, {PHOTOS[0].lower()}{PHOTOS[1:]}", "None", _lamps, laser=False),
)

# San Francisco's own files (NAME_BYTES in site/v3/city/): the id of the step that does the same for every other place, or "base:" what the rest of the build does for it,
# or "open:" what is still to be done, or "only:" why no other place can have it. An "only:" needs George's yes (one pipeline for all places, 2026-12-29).
CITY = {
    "BYTES": "base: buildings, lidar.py",
    "TREES": "base: trees, lidar.py and build_stand.mjs",
    "STAND": "base: trees, build_stand.mjs",
    "ROADS": "open: freeway bridges and footbridges over the road, from the open map and the laser survey",
    "GROUND": "base: ground, build_track.py",
    "PATCH": "near",
    "NEAR": "near",
    "PHOTO": "color",
    "ROOFS": "roofs",
    "BUSHES": "brush",
    "WIRES": "overhead",
    "POLES": "overhead",
    "SIGNS": "signs",
    "HUMPS": "humps",
    "WALKS": "sidewalks",
    "DRIVES": "driveways",
    "STAIRS": "open: public stairways from the open map and the laser survey",
    "RAILS": "open: rails in the street from the open map",
}


# @sec: the report
REPORT = "source/report.json"
UNSURE = "cannot tell: "  # a step that logs this and why says that its source was too poor to find everything: nothing found is then not "None found here"


def row(step: Step, level: Path, named: dict, photos: int | None, said: list[str]) -> dict:
    """What one step gave this level. photos: how many street photos the build could read, None: they could not be asked for."""
    real, rule = step.tell(level / step.file) if named.get(step.key) and (level / step.file).exists() else ("", "")
    out = {"id": step.id, "name": step.name, "source": step.source, "real": real, "rule": rule}
    if step.photos and not photos:
        out["missing"] = f"{'No street photos of this road' if photos == 0 else 'Street photos could not be read'}. Instead: {step.without}"
    elif not real and not rule:
        out["missing"] = "None found here"
    unsure = next((m.split(UNSURE, 1)[1] for m in said if UNSURE in m), "")
    if unsure:
        out["missing"] = f"Cannot tell: {unsure}"
    if said:
        out["said"] = said[-1]
    return out


def write_report(level: Path, lidar_dir: Path, said: dict[str, list[str]] | None = None, skipped: str = "") -> dict:
    """Write what the last build gave the level. said: what each step printed. skipped: why the steps that need the laser survey did not run."""
    cache = lidar_dir.parent / f"{_json(level / 'meta.json').get('id', level.name)}_photos.json"
    photos = len(_json(cache)) if cache.exists() else None
    named = {k: v for f in ("laser.json", "meta.json", "roads.json") if (level / f).exists() for k, v in _json(level / f).items()}
    rows = [
        {"id": s.id, "name": s.name, "source": s.source, "real": "", "rule": "", "missing": f"{skipped}. Instead: {s.without}"} if skipped and s.laser else row(s, level, named, photos, (said or {}).get(s.id, []))
        for s in STEPS
    ]
    doc = {"v": 1, "steps": rows}
    p = level / REPORT
    p.parent.mkdir(exist_ok=True)
    p.write_text('{\n "v": 1,\n "steps": [\n' + ",\n".join("  " + json.dumps(r, ensure_ascii=False) for r in rows) + "\n ]\n}\n", encoding="utf-8", newline="\n")
    return doc


def read_report(level: Path) -> list[dict]:
    """The rows of the last build, and one for each step that is newer than it; none for a level from before there was a report."""
    p = level / REPORT
    if not p.exists():
        return []
    had = {r["id"]: r for r in _json(p)["steps"]}
    return [had.get(s.id) or {"id": s.id, "name": s.name, "source": s.source, "real": "", "rule": "", "missing": "New in the generator. Build this level anew to get it"} for s in STEPS]


def in_short(level: Path) -> str:
    """What a build lacked for want of a source, in a few words, or nothing."""
    lack = [r["name"] for r in read_report(level) if not r.get("missing", "None found").startswith("None found")]
    return f"without its own source: {', '.join(n[0].lower() + n[1:] for n in lack)}" if lack else ""
