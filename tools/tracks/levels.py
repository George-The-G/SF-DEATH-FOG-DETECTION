"""What a level is made of, as files. One folder per level, site/v3/game/tracks/<id>/:

  <files>               what the generator made and the game loads
  source/level.toml     where the road is, and its checkpoints
  source/sources.json   what went into it, with links, licences and dates (sources.py)

Videos, photos and anything large or private stay on this computer, in data/raw/levels/<id>/.

A checkpoint ([[checkpoint]]) is a place on the road that is built, with parked cars beside it: one may drop in there, end a ride there, and drive up to it from below. The top and the
bottom of the road are checkpoints too. Each with every one below it is a run, cut out of the one road in routes.json, so they can be changed without building anything.
Only the standard library is needed here.
"""
from __future__ import annotations

import json
import math
import re
import sys
import tomllib
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]
TRACKS_DIR = REPO_ROOT / "site" / "v3" / "game" / "tracks"

SLACK_M = 4.0        # as in tests_js/game/beyond.test.mjs
ON_ROAD_M = 60.0     # a checkpoint is this near the road, or it is refused
SAME_M = 40.0        # this near the top or the bottom of the road it is the top or the bottom
MIN_RUN_M = 300.0    # a shorter piece of road is no run
MOST = 6             # checkpoints a road may have beside its top and bottom
TOP, BOTTOM = "top", "bottom"
SPOT_ID = re.compile(r"[a-z0-9][a-z0-9-]{0,39}")
KEYS = {
    "track": ("online", "closed", "id", "name", "has_ocean"),
    "route": ("id", "name", "color", "start_label", "end_label", "ends_at", "waypoints"),  # ends_at: the checkpoint that is the bottom for most who ride it; the map offers the run from the top to there first
    "checkpoint": ("id", "name", "at", "route", "found"),  # found: picked by stops.py, not by a person; the game sets no marker there
    "run": ("id", "name", "start", "end", "route"),
    "surface": ("kind", "from", "to"),  # where the road is bad pavement or dirt, from someone who knows it (surface.py)
}  # all a level.toml may say, in the order it is written


# @sec: files
def spec_path(tid: str, tracks_dir: Path = TRACKS_DIR) -> Path:
    """The file that says where a level's road is."""
    return tracks_dir / tid / "source" / "level.toml"


def local_dir(tid: str) -> Path:
    """The folder on this computer for a level's videos, photos and other files that are never published."""
    from microclimate.paths import data_dir
    return Path(data_dir()) / "raw" / "levels" / tid


def _value(v) -> str:
    if isinstance(v, bool):
        return "true" if v else "false"
    if isinstance(v, list):
        return "[\n" + "".join(f"  {json.dumps(str(q), ensure_ascii=False)},\n" for q in v) + "]"
    return json.dumps(re.sub(r'["\\\x00-\x1f\x7f]+', " ", str(v)).strip(), ensure_ascii=False)


def spec_text(spec: dict) -> str:
    """A level.toml from what tomllib reads out of one. `closed` (to traffic) is written only when true."""
    out = ["# Auto-generated Overworld track spec\n"]
    for table, keys in KEYS.items():
        for row in [spec.get(table) or {}] if table == "track" else spec.get(table) or []:
            head = "[track]" if table == "track" else f"\n[[{table}]]"
            out.append(head + "\n" + "".join(f"{k} = {_value(row[k])}\n" for k in keys if k in row and not (k == "closed" and row[k] is not True)))
    return "".join(out)


def unknown_keys(raw: dict) -> list[str]:
    """What a level.toml says that it may not: a level has no settings of its own."""
    bad = [k for k in raw if k not in KEYS]
    for table, keys in KEYS.items():
        rows = raw.get(table) or []
        bad += [f"{table}.{k}" for row in ([rows] if isinstance(rows, dict) else rows) for k in row if k not in keys]
    return bad


# @sec: nicknames. Players are not told where a spot is (George, 2026-12-31): a level, its roads and its checkpoints go by what riders call them
ROAD_WORDS = re.compile(r"\b(road|rd|street|st|avenue|ave|boulevard|blvd|drive|dr|lane|ln|highway|hwy|parkway|pkwy|route)\b|\b(highway|hwy)\s*\d+|\b(ca|us|sr|i)[- ]?\d+\b", re.I)


def _words(name: str) -> str:
    return " ".join("mount" if w == "mt" else w for w in name.lower().replace(".", " ").split())


def gives_away(name: str, streets: list[str]) -> bool:
    """Whether a name is that of the real road: see name_faults."""
    n = _words(name)
    if ROAD_WORDS.search(name):
        return True
    return any(n == _words(s) or (" " in n and f" {n} " in f" {_words(ROAD_WORDS.sub(' ', s))} ") for s in streets)


def name_faults(tid: str, tracks_dir: Path = TRACKS_DIR) -> list[str]:
    """The names of a level that give away the real road: one with "Road", "Hwy" and the like or a highway number, one of a street of the level,
    or two words or more of such a street ("Tuna Canyon", "San Marcos"). One word alone is a nickname ("Metcalf", "Skyline").
    Looks at level.toml and at what players load (meta.json, routes.json, the list of levels)."""
    def load(p: Path) -> dict:
        return json.loads(p.read_text(encoding="utf-8")) if p.exists() else {}

    d = tracks_dir / tid
    spec = tomllib.loads(spec_path(tid, tracks_dir).read_text(encoding="utf-8"))
    listed = next((t for t in load(tracks_dir / "catalog.json").get("tracks", []) if t.get("id") == tid), {})
    rows = [spec.get("track", {}), load(d / "meta.json"), listed]
    rows += [q for table in ("route", "checkpoint", "run") for q in spec.get(table, [])]
    rows += load(d / "routes.json").get("routes", []) + listed.get("routes", [])
    names = [str(q.get(k) or "") for q in rows for k in ("name", "start_label", "end_label", "start", "end")]
    streets = load(d / "roads.json").get("streets") or []
    return list(dict.fromkeys(n for n in names if n and gives_away(n, streets)))


# @sec: gravity
def _feet(m: float) -> str:
    return f"{round(m / 0.3048, -1 if m > 30 else 0):,.0f} ft"


def descent_faults(poly: list) -> list[str]:
    """Why a road is no descent; empty when it is one. poly is [[x, y, z], ...] from start to finish, y up."""
    ys = [p[1] for p in poly]
    first, last, top, low = ys[0], ys[-1], max(ys), min(ys)
    if last >= first:
        return [f"It ends {_feet(last - first)} above its start. Swap the top and the bottom."]
    far = distances(poly)
    out = []
    if top - first > SLACK_M:
        out.append(f"It climbs to {_feet(top - first)} above its start. Its highest point is {_feet(far[ys.index(top)])} down the road: start there.")
    if last - low > SLACK_M:
        out.append(f"It ends {_feet(last - low)} above its lowest point, which is {_feet(far[-1] - far[ys.index(low)])} before the bottom: end there.")
    return out


def route_diagnostics(poly: list[list[float]], slow=None) -> dict:
    """Measure gravity-first metrics (same physics formula as tests_js/game/levels.test.mjs): length, drop, climb, pushed_m.
    slow(x, z): how much more than good pavement the ground there slows a rider, m/s2 (surface.py); without it, all of it is good pavement."""
    G_ACC, ROLL, DRAG_TUCK, PUSH_V, TOP_V = 9.81, 0.06, 0.0018, 4.0, 25.0
    v2 = PUSH_V * PUSH_V
    pushed_m = total_len = climb_m = max_grade = 0.0
    ys = [p[1] for p in poly]
    for (x0, y0, z0), (x1, y1, z1) in zip(poly, poly[1:]):
        L = math.hypot(x1 - x0, z1 - z0)
        if L < 1e-6:
            continue
        total_len += L
        dy = y1 - y0
        if dy > 0:
            climb_m += dy
        if L >= 0.5:
            max_grade = max(max_grade, abs(dy) / L)
        n = max(1, math.ceil(L))
        d = L / n
        roll = ROLL + (slow((x0 + x1) / 2, (z0 + z1) / 2) if slow else 0.0)
        for _ in range(n):
            v2 = min(TOP_V * TOP_V, v2 - 2.0 * (G_ACC * (dy / n) + (roll + DRAG_TUCK * v2) * d))
            if v2 <= 0.0:
                v2 = 0.0
                pushed_m += d
    return {
        "length_m": round(total_len, 1),
        "start_m": round(ys[0], 1),
        "end_m": round(ys[-1], 1),
        "drop_m": round(ys[0] - ys[-1], 1),
        "climb_m": round(climb_m, 1),
        "max_grade": round(max_grade, 3),
        "pushed_m": round(pushed_m, 1),
    }


# @sec: runs on a road
def distances(poly: list) -> list[float]:
    """Metres down the road at each of its points."""
    far = [0.0]
    for (x0, _, z0), (x1, _, z1) in zip(poly, poly[1:]):
        far.append(far[-1] + math.hypot(x1 - x0, z1 - z0))
    return far


def place(poly: list, x: float, z: float, far: list[float] | None = None) -> tuple[float, float]:
    """The nearest point of a road: (metres down it, metres away from it)."""
    far = far or distances(poly)
    best = (0.0, math.inf)
    for i, ((x0, _, z0), (x1, _, z1)) in enumerate(zip(poly, poly[1:])):
        dx, dz = x1 - x0, z1 - z0
        l2 = dx * dx + dz * dz
        t = 0.0 if l2 < 1e-9 else min(1.0, max(0.0, ((x - x0) * dx + (z - z0) * dz) / l2))
        d = math.hypot(x0 + dx * t - x, z0 + dz * t - z)
        if d < best[1]:
            best = (far[i] + t * math.sqrt(l2), d)
    return best


def cut(poly: list, a: float, b: float, far: list[float] | None = None) -> list:
    """The piece of a road between a and b metres down it."""
    far = far or distances(poly)

    def at(s: float) -> list[float]:
        i = next((k for k in range(len(far) - 1) if far[k + 1] >= s), len(far) - 2)
        t = (s - far[i]) / max(1e-9, far[i + 1] - far[i])
        return [p + (q - p) * t for p, q in zip(poly[i], poly[i + 1])]
    return [at(a), *(p for p, s in zip(poly, far) if a + 0.01 < s < b - 0.01), at(b)]


def _label(text: str, fallback: str) -> str:
    """A name for the top or the bottom of a road; one that is only its coordinates is none."""
    return fallback if not text or re.fullmatch(r"[-\d.,\s]+", text) else re.sub(r"^(Start|Finish|Bus stop): ", "", text)


def ends_of(route: dict, total: float) -> dict[str, tuple[float, str]]:
    """The top and the bottom of a built road: {id: (metres down it, name)}."""
    return {TOP: (0.0, _label(route.get("start", ""), "Top")), BOTTOM: (total, _label(route.get("end", ""), "Bottom"))}


def of_road(spec: dict, rid: str) -> dict:
    """The spec with the checkpoints and named runs of one road only. Those that name no road (`route`) are on the first."""
    first = spec["route"][0]["id"] if spec.get("route") else rid
    return {**spec, **{k: [r for r in spec.get(k) or [] if (r.get("route") or first) == rid] for k in ("checkpoint", "run")}}


def all_runs(spec: dict, routes: list[dict], to_scene) -> tuple[list[dict], list[str]]:
    """The runs of every road of a level, as make_runs gives them for one."""
    known, runs, without = {r["id"] for r in routes}, [], []
    for k in ("checkpoint", "run"):
        for r in spec.get(k) or []:
            if r.get("route") and r["route"] not in known:
                raise ValueError(f"{r.get('name') or r.get('id')} is on a road that is not there")
    for n, r in enumerate(routes):
        more, why = make_runs(of_road(spec, r["id"]), r, to_scene, spec["track"]["id"] if n == 0 else r["id"])
        runs += more
        without += why
    ids = [r["id"] for r in [*routes, *runs]]
    if len(set(ids)) < len(ids):
        raise ValueError(f"Two runs share the id {next(i for i in ids if ids.count(i) > 1)}")
    return runs, without


def make_runs(spec: dict, route: dict, to_scene, prefix: str = "") -> tuple[list[dict], list[str]]:
    """The runs that the checkpoints of a level give on its built road, beside the whole of it. -> (runs, why some pairs are none).

    spec: { track, checkpoint, run } as in level.toml; route: that road in routes.json; to_scene(lat, lon) -> (x, z).
    A run: { id, name, of: the road's id, from: {id, name}, to: {id, name}, a, b: metres down the road, length, drop, drop_m, climb_m, pushed_m }."""
    poly, far = route["poly"], distances(route["poly"])
    total, tid, rows = far[-1], prefix or spec["track"]["id"], spec.get("checkpoint") or []
    if len(rows) > MOST:
        raise ValueError(f"A road has at most {MOST} checkpoints beside its top and bottom")
    spots = [{"id": i, "name": name, "s": s} for i, (s, name) in ends_of(route, total).items()]
    for r in rows:
        rid, name = str(r.get("id", "")), str(r.get("name") or "").strip()
        if not SPOT_ID.fullmatch(rid) or any(q["id"] == rid for q in spots):
            raise ValueError(f"Two checkpoints share the id {rid!r}, or it cannot be used")
        try:
            la, lo = (float(v) for v in str(r["at"]).split(","))
        except (KeyError, ValueError):
            raise ValueError(f"{name or rid} has no place") from None
        at, off = place(poly, *to_scene(la, lo), far)
        if off > ON_ROAD_M:
            raise ValueError(f"{name or rid} is {off:.0f} m from the road. Put it on the road.")
        if min(at, total - at) < SAME_M:
            raise ValueError(f"{name or rid} is the {'top' if at < SAME_M else 'bottom'} of the road itself")
        spots.append({"id": rid, "name": name or rid, "s": at, **({"found": True} if r.get("found") is True else {})})
    spots.sort(key=lambda q: q["s"])
    road = next((r for r in spec.get("route") or [] if r["id"] == route["id"]), {})
    named = {}
    for r in spec.get("run") or []:
        key = (r.get("start", TOP), r.get("end", BOTTOM))
        if not {*key} <= {q["id"] for q in spots}:
            raise ValueError(f"The run {r.get('name') or r.get('id')} names a checkpoint that is not there")
        named[key] = r
    runs, without, ids, at = [], [], {route["id"]}, {q["id"]: q for q in spots}
    for (a, b), r in named.items():
        if at[a]["s"] >= at[b]["s"]:  # its best scores wait for it under its id
            without.append(f"{r.get('name') or 'A run kept from before'}: {at[a]['name']} is below {at[b]['name']} now")
    for n, a in enumerate(spots):
        for b in reversed(spots[n + 1:]):
            if a["id"] == TOP and b["id"] == BOTTOM:
                continue  # the road itself
            own, title = named.get((a["id"], b["id"]), {}), f"{a['name']} to {b['name']}"
            if b["s"] - a["s"] < MIN_RUN_M:
                without.append(f"{title}: only {b['s'] - a['s']:.0f} m")
                continue
            piece = cut(poly, a["s"], b["s"], far)
            faults = descent_faults(piece)
            if faults:
                without.append(f"{title}: {faults[0]}")
                continue
            rid = own.get("id") or f"{tid}-{a['id']}-{b['id']}"
            if rid in ids:
                raise ValueError(f"Two runs share the id {rid}")
            ids.add(rid)
            d = route_diagnostics(piece)
            runs.append({
                "id": rid, "name": own.get("name") or f"{route['name']}: {title}", "of": route["id"],
                "from": {k: v for k, v in a.items() if k != "s"}, "to": {k: v for k, v in b.items() if k != "s"},
                **({"first": True} if a["id"] == TOP and b["id"] == road.get("ends_at") else {}),
                "a": round(a["s"], 1), "b": round(b["s"], 1),
                "length": d["length_m"], "drop": d["drop_m"], "drop_m": d["drop_m"], "climb_m": d["climb_m"], "pushed_m": d["pushed_m"],
            })
    return runs, without


def scene_of(meta: dict):
    """to_scene(lat, lon) -> (x, z) of a built level, from its meta.json."""
    from pyproj import Transformer
    tr = Transformer.from_crs(4326, int(str(meta["crs"]).split(":")[-1]), always_xy=True)

    def to_scene(la: float, lo: float) -> tuple[float, float]:
        x, y = tr.transform(lo, la)
        return float(x - meta["x0"]), float(meta["y0"] - y)
    return to_scene


def read_spec(path: Path) -> dict:
    """A level.toml as it is, refused when it says more than a place."""
    raw = tomllib.loads(Path(path).read_text(encoding="utf-8"))
    if bad := unknown_keys(raw):
        raise ValueError(f"{path}: a level has no settings of its own ({', '.join(bad)}). What a level looks like is set for all of them, in tools/tracks/build_track.py")
    return raw


def save_spots(tid: str, spec: dict, tracks_dir: Path = TRACKS_DIR, to_scene=None) -> list[str]:
    """Write a level's checkpoints, and the runs they give. The road stays as it was built. -> why some pairs are no run."""
    d = tracks_dir / tid
    doc = json.loads((d / "routes.json").read_text(encoding="utf-8"))
    meta = json.loads((d / "meta.json").read_text(encoding="utf-8"))
    runs, without = all_runs(spec, doc["routes"], to_scene or scene_of(meta))
    write_runs(doc, runs)
    (d / "routes.json").write_text(json.dumps(doc, separators=(",", ":")), encoding="utf-8", newline="\n")
    if (d / "surface.json").exists():
        if str(REPO_ROOT) not in sys.path:
            sys.path.append(str(REPO_ROOT))
        from tools.tracks.surface import count_pushing  # needs the map packages
        count_pushing(d)
    p = spec_path(tid, tracks_dir)
    p.parent.mkdir(exist_ok=True)
    p.write_text(spec_text(spec), encoding="utf-8", newline="\n")
    return without


def write_runs(doc: dict, runs: list[dict]) -> None:
    """Put the runs into what is written to routes.json; a level without any has no such list."""
    doc.pop("runs", None)
    if runs:
        doc["runs"] = runs
