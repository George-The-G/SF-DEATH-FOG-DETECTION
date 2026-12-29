"""The list of what went into a level: source/sources.json in its folder, in git and public, so it names sources and never holds them.

What the generator downloads by itself is written here after every build (record). Videos, photos and recordings of riders are added by hand in the level
tool: the file lies in data/raw/levels/<id>/ on this computer and only its name, who made it and whether they agreed go into the list.

What somebody saw at the place is kind "seen", written into the list by hand: gates: [[lat, lon, lat, lon], ...], the two ends of each (tools/tracks/fences.py).

An entry: id, kind, name, use (George's switch), changed (when it was last added or switched), and as far as known url, license, credit, taken, fetched, how
(what fetches it again), bytes, sha256, local (the file's name in the folder on this computer), items (photos: [[image id, date, lat, lon, sequence], ..], only
those used in the built level), and for what somebody filmed or recorded: filmed_by, permission (yes, no, unknown), camera, lens,
clips [{from, to, note}] in seconds, cover [{box: [x0, y0, x1, y1], from, to}] in shares of the picture, for titles that are to be masked."""
from __future__ import annotations

import datetime
import hashlib
import json
import re
from pathlib import Path

VERSION = 1
AUTO = ("laser", "elevation", "map", "aerial", "plants", "canopy")            # written by record(); always used
OWN = {"video": (".mp4", ".mov", ".mkv", ".webm", ".m4v", ".avi", ".insv", ".360"), "photos": (".jpg", ".jpeg", ".png", ".heic", ".webp", ".dng"), "gps": (".gpx", ".csv", ".fit", ".tcx", ".kml", ".vbo")}
PERMISSION = ("yes", "no", "unknown")
TEXT = ("name", "url", "license", "credit", "taken", "filmed_by", "camera", "lens", "note")
MAX_KB = 200


def path_of(track_dir: Path) -> Path:
    """Where a level keeps its list."""
    return track_dir / "source" / "sources.json"


def read(track_dir: Path) -> dict:
    """The list, empty when there is none yet."""
    p = path_of(track_dir)
    return json.loads(p.read_text(encoding="utf-8")) if p.exists() else {"version": VERSION, "built": "", "sources": []}


def write(track_dir: Path, doc: dict) -> None:
    """Keep the list, one source a line so that a change is easy to see in git."""
    rows = ",\n".join("  " + json.dumps(s, ensure_ascii=False) for s in doc["sources"])
    text = f'{{\n "version": {VERSION},\n "built": {json.dumps(doc.get("built", ""))},\n "sources": [\n{rows}\n ]\n}}\n'
    if len(text.encode()) > MAX_KB * 1024:
        raise ValueError(f"The list of sources would be larger than {MAX_KB} KB. List only the photos that are used.")
    p = path_of(track_dir)
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(text, encoding="utf-8", newline="\n")


def now() -> str:
    return datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def usable(s: dict) -> bool:
    """May the generator read this source? What somebody filmed or recorded needs their yes."""
    return s.get("use") is True and (s["kind"] in (*AUTO, "seen") or s.get("permission") == "yes" or (s["kind"] == "photos" and bool(s.get("license"))))


# @sec: what the generator fetched
def _day(p: Path) -> str:
    return datetime.date.fromtimestamp(p.stat().st_mtime).isoformat() if p.exists() else ""


def record(track_dir: Path, raw_tracks: Path, built: str | None = None) -> dict:
    """Write what the last build used, and leave what was added by hand as it is. built: when, if not now."""
    tid = track_dir.name
    meta = json.loads((track_dir / "meta.json").read_text(encoding="utf-8"))
    laser_p, spec = track_dir / "laser.json", f"site/v3/game/tracks/{tid}/source/level.toml"
    laser = json.loads(laser_p.read_text(encoding="utf-8")) if laser_p.exists() else {}
    doc = read(track_dir)
    was = {s["id"]: s for s in doc["sources"]}
    usgs = "Public domain, U.S. Geological Survey"
    new = []

    def add(kind: str, name: str, how: str, cache: Path, **more) -> None:
        old = was.get(kind, {})
        size = sum(f.stat().st_size for f in cache.rglob("*") if f.is_file()) if cache.is_dir() else cache.stat().st_size if cache.exists() else old.get("bytes", 0)
        row = {"id": kind, "kind": kind, "name": name, "use": True, **more, "fetched": _day(cache) or old.get("fetched", ""), "how": how, "bytes": size}
        new.append({k: v for k, v in row.items() if v not in ("", 0, None)})

    if laser.get("url"):
        add("laser", f"Laser survey {laser['source']}", f"python tools/tracks/lidar.py {spec} --fetch-only", raw_tracks / f"{tid}_lidar", url=laser["url"], license=usgs)
    if laser.get("source_type") == "canopy-sd":
        add("canopy", "Tree heights from satellite, Meta and World Resources Institute", f"python tools/tracks/foliage.py {spec} --fetch-only", raw_tracks / f"{tid}_chm.tif", url="https://registry.opendata.aws/dataforgood-fb-forests/", license="CC BY 4.0", credit="Meta and World Resources Institute")
    fetch = f"python tools/tracks/build_track.py {spec} --fetch-only"
    add("elevation", "Heights of the land, 3DEP 1/3 arc-second", fetch, raw_tracks / "none", url="https://www.usgs.gov/3d-elevation-program", license=usgs)
    add("map", "Roads and houses, OpenStreetMap", fetch, raw_tracks / f"{tid}_osm.json", url="https://www.openstreetmap.org/copyright", license="ODbL 1.0", credit="© OpenStreetMap contributors")
    biome = f"python tools/tracks/biome.py {spec} --fetch-only"
    add("aerial", f"Aerial photo, {(meta.get('ground_albedo') or {}).get('source') or 'source not known'}", biome, raw_tracks / f"{tid}_naip.jpg", url="https://imagery.nationalmap.gov/arcgis/rest/services/USGSNAIPPlus/ImageServer", license=usgs)
    add("plants", "Kinds of plants, LANDFIRE 2025 and sightings on iNaturalist", biome, raw_tracks / f"{tid}_evt.tif", url="https://landfire.gov", license="LANDFIRE: public domain. iNaturalist: counts and places only, no photos")
    doc["sources"] = new + [s for s in doc["sources"] if s["kind"] not in AUTO]
    doc["built"] = built or now()
    write(track_dir, doc)
    return doc


# @sec: what is added by hand
def found(track_dir: Path, local: Path) -> list[dict]:
    """Files in the level's folder on this computer that are not in the list yet: [{file, kind, bytes}]."""
    have = {s.get("local") for s in read(track_dir)["sources"]}
    out = []
    for p in sorted(local.iterdir()) if local.is_dir() else []:
        kind = next((k for k, ends in OWN.items() if p.suffix.lower() in ends), None)
        if p.is_file() and kind and p.name not in have:
            out.append({"file": p.name, "kind": kind, "bytes": p.stat().st_size})
    return out


def _clean(row: dict, given: dict) -> dict:
    """Take over what the tool may set, checked."""
    for k in TEXT:
        if k in given:
            row[k] = re.sub(r"[\x00-\x1f\x7f]+", " ", str(given[k] or "")).strip()[:300]
    if row.get("url") and not re.match(r"https?://", row["url"]):
        raise ValueError("A link starts with https://")
    if "permission" in given:
        if given["permission"] not in PERMISSION:
            raise ValueError("Permission is yes, no or unknown")
        row["permission"] = given["permission"]
    if "use" in given:
        row["use"] = given["use"] is True
    for k in ("clips", "cover"):
        if k in given:
            rows = [{q: r[q] for q in ("from", "to", "note", "box") if q in r} for r in given[k]]
            for r in rows:
                if not 0 <= float(r.get("from", 0)) < float(r.get("to", 1e9)):
                    raise ValueError("A piece of a video ends after it begins")
                if k == "cover" and not (len(r.get("box", ())) == 4 and 0 <= r["box"][0] < r["box"][2] <= 1 and 0 <= r["box"][1] < r["box"][3] <= 1):
                    raise ValueError("A covered part is [left, top, right, bottom] in shares of the picture")
            row[k] = rows
    return {k: v for k, v in row.items() if v not in ("", [], None)}


def add(track_dir: Path, local: Path, given: dict) -> dict:
    """Put a file of the level's folder on this computer, or a link, into the list."""
    doc, kind, file = read(track_dir), given.get("kind"), str(given.get("file") or "")
    if kind not in OWN:
        raise ValueError("A source is a video, photos or a recording")
    row = {"id": "", "kind": kind, "name": "", "use": True, "permission": "unknown"}
    if file:
        p = local / file
        if Path(file).name != file or not p.is_file():
            raise ValueError(f"{file} is not in the level's folder on this computer")
        if any(s.get("local") == file for s in doc["sources"]):
            raise ValueError(f"{file} is in the list already")
        with open(p, "rb") as f:
            row.update(local=file, bytes=p.stat().st_size, sha256=hashlib.file_digest(f, "sha256").hexdigest())
    elif not given.get("url"):
        raise ValueError("Choose a file or give a link")
    row = _clean(row, given)
    row["name"] = row.get("name") or (Path(file).stem if file else row["url"])
    base = re.sub(r"[^a-z0-9]+", "-", row["name"].lower()).strip("-")[:32] or kind
    ids = {s["id"] for s in doc["sources"]} | set(AUTO)
    row["id"] = next(i for i in (base, *(f"{base}-{n}" for n in range(2, 999))) if i not in ids)
    row["changed"] = now()
    doc["sources"].append(row)
    write(track_dir, doc)
    return row


def change(track_dir: Path, sid: str, given: dict) -> dict:
    """Change what is said of a source that was added by hand."""
    doc = read(track_dir)
    i = next((k for k, s in enumerate(doc["sources"]) if s["id"] == sid), None)
    if i is None:
        raise ValueError("This source is not in the list any more")
    if doc["sources"][i]["kind"] in AUTO:
        raise ValueError("Every level is built from this one")
    row = _clean({**doc["sources"][i]}, given)
    row.setdefault("name", sid)
    if usable(row) != usable(doc["sources"][i]) or any(k in given for k in ("clips", "cover")):
        row["changed"] = now()
    doc["sources"][i] = row
    write(track_dir, doc)
    return row


def remove(track_dir: Path, sid: str) -> None:
    """Take a source off the list. Its file stays on this computer."""
    doc = read(track_dir)
    doc["sources"] = [s for s in doc["sources"] if s["id"] != sid or s["kind"] in AUTO]
    write(track_dir, doc)
