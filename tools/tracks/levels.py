"""What a level is made of, as files. One folder per level, site/v3/game/tracks/<id>/:

  <files>               what the generator made and the game loads
  source/level.toml     where the road is, where one may drop in and where a ride may end
  source/sources.json   what went into it, with links, licences and dates (sources.py)

Videos, photos and anything large or private stay on this computer, in data/raw/levels/<id>/.

A drop-in ([[start]]) and an end ([[end]]) are places on the road that is built. Every drop-in with every end below it is a run, cut out of the
one road in routes.json, so they can be changed without building anything. Only the standard library is needed here.
"""
from __future__ import annotations

import json
import math
import re
import tomllib
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]
TRACKS_DIR = REPO_ROOT / "site" / "v3" / "game" / "tracks"

SLACK_M = 4.0        # as in tests_js/game/beyond.test.mjs
ON_ROAD_M = 60.0     # a drop-in or an end is this near the road, or it is refused
SAME_M = 40.0        # this near the top or the bottom of the road it is the top or the bottom
MIN_RUN_M = 300.0    # a shorter piece of road is no run
MOST = 8             # drop-ins, and ends, a level may have beside its top and bottom
TOP, BOTTOM = "top", "bottom"
SPOT_ID = re.compile(r"[a-z0-9][a-z0-9-]{0,39}")
KEYS = {
    "track": ("online", "id", "name", "has_ocean"),
    "route": ("id", "name", "color", "start_label", "end_label", "waypoints"),
    "start": ("id", "name", "at", "route"),
    "end": ("id", "name", "at", "route"),
    "run": ("id", "name", "start", "end", "route"),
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
    """A level.toml from what tomllib reads out of one. `online` is written only when it is on."""
    out = ["# Auto-generated Overworld track spec\n"]
    for table, keys in KEYS.items():
        for row in [spec.get(table) or {}] if table == "track" else spec.get(table) or []:
            head = "[track]" if table == "track" else f"\n[[{table}]]"
            out.append(head + "\n" + "".join(f"{k} = {_value(row[k])}\n" for k in keys if k in row and not (k == "online" and row[k] is not True)))
    return "".join(out)


def unknown_keys(raw: dict) -> list[str]:
    """What a level.toml says that it may not: a level has no settings of its own."""
    bad = [k for k in raw if k not in KEYS]
    for table, keys in KEYS.items():
        rows = raw.get(table) or []
        bad += [f"{table}.{k}" for row in ([rows] if isinstance(rows, dict) else rows) for k in row if k not in keys]
    return bad


# @sec: gravity
def descent_faults(poly: list) -> list[str]:
    """Why a road is no descent; empty when it is one. poly is [[x, y, z], ...] from start to finish, y up."""
    ys = [p[1] for p in poly]
    first, last, top, low = ys[0], ys[-1], max(ys), min(ys)
    if last >= first:
        return [f"It ends {last - first:.0f} m above its start. Swap start and finish."]
    far = distances(poly)
    out = []
    if top - first > SLACK_M:
        out.append(f"It climbs {top - first:.0f} m above its start. The highest point is {far[ys.index(top)] / 1000:.1f} km down the road: start there.")
    if last - low > SLACK_M:
        out.append(f"It ends {last - low:.0f} m above its lowest point. The lowest point is {(far[-1] - far[ys.index(low)]) / 1000:.1f} km before the finish: end there.")
    return out


def route_diagnostics(poly: list[list[float]]) -> dict:
    """Measure gravity-first metrics (same physics formula as tests_js/game/levels.test.mjs): length, drop, climb, pushed_m."""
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
        for _ in range(n):
            v2 = min(TOP_V * TOP_V, v2 - 2.0 * (G_ACC * (dy / n) + (ROLL + DRAG_TUCK * v2) * d))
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
    return fallback if not text or re.fullmatch(r"[-\d.,\s]+", text) else text


def of_road(spec: dict, rid: str) -> dict:
    """The spec with the drop-ins, ends and named runs of one road only. Those that name no road (`route`) are on the first."""
    first = spec["route"][0]["id"] if spec.get("route") else rid
    return {**spec, **{k: [r for r in spec.get(k) or [] if (r.get("route") or first) == rid] for k in ("start", "end", "run")}}


def all_runs(spec: dict, routes: list[dict], to_scene) -> tuple[list[dict], list[str]]:
    """The runs of every road of a level, as make_runs gives them for one."""
    known, runs, without = {r["id"] for r in routes}, [], []
    for k in ("start", "end", "run"):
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
    """The runs that the drop-ins and ends of a level give on its built road, beside the whole of it. -> (runs, why some pairs are none).

    spec: { track, start, end, run } as in level.toml; route: that road in routes.json; to_scene(lat, lon) -> (x, z).
    A run: { id, name, of: the road's id, from: {id, name}, to: {id, name}, a, b: metres down the road, length, drop, drop_m, climb_m, pushed_m }."""
    poly, far = route["poly"], distances(route["poly"])
    total, tid = far[-1], prefix or spec["track"]["id"]
    spots = {}
    for kind, own, label, s in (("start", TOP, "start", 0.0), ("end", BOTTOM, "end", total)):
        rows = spec.get(kind) or []
        if len(rows) > MOST:
            raise ValueError(f"A level has at most {MOST} {'drop-ins' if kind == 'start' else 'ends'} beside its own")
        spots[kind] = [{"id": own, "name": _label(route.get(label, ""), own.capitalize()), "s": s}]
        for r in rows:
            rid, name = str(r.get("id", "")), str(r.get("name") or "").strip()
            if not SPOT_ID.fullmatch(rid) or rid in (TOP, BOTTOM) or any(q["id"] == rid for q in spots[kind]):
                raise ValueError(f"Two {kind}s share the name {rid!r}, or it cannot be used")
            try:
                la, lo = (float(v) for v in str(r["at"]).split(","))
            except (KeyError, ValueError):
                raise ValueError(f"{name or rid} has no place") from None
            at, off = place(poly, *to_scene(la, lo), far)
            if off > ON_ROAD_M:
                raise ValueError(f"{name or rid} is {off:.0f} m from the road. Put it on the road.")
            if min(at, total - at) < SAME_M:
                raise ValueError(f"{name or rid} is the {'top' if at < SAME_M else 'bottom'} of the road itself")
            spots[kind].append({"id": rid, "name": name or rid, "s": at})
    named = {}
    for r in spec.get("run") or []:
        key = (r.get("start", TOP), r.get("end", BOTTOM))
        if key[0] not in {q["id"] for q in spots["start"]} or key[1] not in {q["id"] for q in spots["end"]}:
            raise ValueError(f"The run {r.get('name') or r.get('id')} names a drop-in or an end that is not there")
        named[key] = r
    runs, without, ids = [], [], {route["id"]}
    for a in sorted(spots["start"], key=lambda q: q["s"]):
        for b in sorted(spots["end"], key=lambda q: -q["s"]):
            if a["id"] == TOP and b["id"] == BOTTOM:
                continue  # the road itself
            own, title = named.get((a["id"], b["id"]), {}), f"{a['name']} to {b['name']}"
            if b["s"] <= a["s"]:
                continue  # it lies above: nobody expects a run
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
                "from": {"id": a["id"], "name": a["name"]}, "to": {"id": b["id"], "name": b["name"]},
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
    """Write a level's drop-ins and ends, and the runs they give. The road stays as it was built. -> why some pairs are no run."""
    d = tracks_dir / tid
    doc = json.loads((d / "routes.json").read_text(encoding="utf-8"))
    meta = json.loads((d / "meta.json").read_text(encoding="utf-8"))
    runs, without = all_runs(spec, doc["routes"], to_scene or scene_of(meta))
    write_runs(doc, runs)
    (d / "routes.json").write_text(json.dumps(doc, separators=(",", ":")), encoding="utf-8", newline="\n")
    p = spec_path(tid, tracks_dir)
    p.parent.mkdir(exist_ok=True)
    p.write_text(spec_text(spec), encoding="utf-8", newline="\n")
    return without


def write_runs(doc: dict, runs: list[dict]) -> None:
    """Put the runs into what is written to routes.json; a level without any has no such list."""
    doc.pop("runs", None)
    if runs:
        doc["runs"] = runs
