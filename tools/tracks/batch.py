"""Builds levels one after another on this computer, and decides which of them are fit to publish.

The Overworld page of `python tools/preview.py --serve` is the way to use it: "New road" adds roads to the list, "Build all" builds them.
Every road is built and checked by itself. One that fails is put away, the level that was there before comes back, and the next road starts.
Once all are built, the tests of the game that ride every level run once over all of them.
"""
from __future__ import annotations

import contextlib
import json
import math
import os
import re
import shutil
import subprocess
import sys
import threading
import time
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]
TRACKS_DIR = REPO_ROOT / "site" / "v3" / "game" / "tracks"
BUILDING = ".building"  # this file stands in the folder of a level while it is built; the list of levels leaves it out
SLACK_M = 4.0  # as in tests_js/game/beyond.test.mjs
MAX_FILE_MB = 5  # the repository takes no larger file
TESTS = ("beyond", "endzone", "hilltop", "level_events")
ID = re.compile(r"[a-z0-9][a-z0-9-]{1,63}")


# @sec: what a level must be
def descent_faults(poly: list) -> list[str]:
    """Why a road is no descent; empty when it is one. poly is [[x, y, z], ...] from start to finish, y up."""
    ys = [p[1] for p in poly]
    first, last, top, low = ys[0], ys[-1], max(ys), min(ys)
    if last >= first:
        return [f"It ends {last - first:.0f} m above its start. Swap start and finish."]
    far = [0.0]
    for (x0, _, z0), (x1, _, z1) in zip(poly, poly[1:]):
        far.append(far[-1] + math.hypot(x1 - x0, z1 - z0))
    out = []
    if top - first > SLACK_M:
        out.append(f"It climbs {top - first:.0f} m above its start. The highest point is {far[ys.index(top)] / 1000:.1f} km down the road: start there.")
    if last - low > SLACK_M:
        out.append(f"It ends {last - low:.0f} m above its lowest point. The lowest point is {(far[-1] - far[ys.index(low)]) / 1000:.1f} km before the finish: end there.")
    return out


def level_faults(track_dir: Path) -> list[str]:
    """Why a built level may not be published; empty when it may."""
    routes = json.loads((track_dir / "routes.json").read_text(encoding="utf-8"))["routes"]
    meta = json.loads((track_dir / "meta.json").read_text(encoding="utf-8"))
    out = descent_faults(routes[0]["poly"])
    if not str((meta.get("ground_albedo") or {}).get("source", "")).startswith("USGS"):
        out.append("Its ground photo is not from USGS, so it may not be published.")
    out += [f"{p.name} is larger than {MAX_FILE_MB} MB." for p in sorted(track_dir.iterdir()) if p.stat().st_size > MAX_FILE_MB * 1024 * 1024]
    return out


def level_notes(track_dir: Path) -> str:
    """What a level is, in one line."""
    r = json.loads((track_dir / "routes.json").read_text(encoding="utf-8"))["routes"][0]
    kb = sum(p.stat().st_size for p in track_dir.iterdir() if p.is_file()) / 1024
    push = f", {r['pushed_m']:.0f} m where a rider has to push" if r.get("pushed_m", 0) >= 20 else ""
    return f"{r['length'] / 1609.344:.1f} mi, {r['drop'] * 3.28084:,.0f} ft drop{push}, {kb / 1024:.1f} MB"


SILENT = "did not answer, twice. Try again later."
PLAIN = (
    ("USGS has no aerial photo", "USGS has no aerial photo of this area. Photos may only be used where USGS has them, which is the United States."),
    ("No public USGS 3DEP EPT dataset", "USGS has no laser scan of this road. Build it without the laser scan."),
    ("Overpass fetch failed", f"The OpenStreetMap server {SILENT}"),
    ("No drivable OSM roads", "There is no paved road here on OpenStreetMap."),
    ("No connected street path", "No road on OpenStreetMap connects start and finish."),
    ("clear_road.mjs", "A tree still stands in the road."),
)


def reason(log: str) -> str:
    """Why a build failed, from what it printed."""
    lines = [q.strip() for q in log.splitlines() if q.strip()]
    errors = [q for q in lines if re.match(r"[\w.]*(Error|Exception|Refused)\b", q)]
    last = errors[-1] if errors else (lines[-1] if lines else "It stopped without a word")
    if last.split(":")[0].endswith("Refused"):
        return last.split(":", 1)[1].strip()
    if re.search(r"timed out|Timeout|URLError|ConnectionError|Connection(Reset|Aborted)|RemoteDisconnected|IncompleteRead|HTTP Error (429|5\d\d)", last):
        return f"A server with map data {SILENT}"
    return next((say for key, say in PLAIN if key in last), last[:300])


# @sec: one level
@contextlib.contextmanager
def only_builder(wait: bool = False):
    """One build at a time, also between two servers. The system frees the lock when a server is stopped. `wait` for the other one, or raise at once."""
    p = REPO_ROOT / "artifacts" / "level_build.lock"
    p.parent.mkdir(parents=True, exist_ok=True)
    f = open(p, "a+b")
    try:
        while True:
            try:
                if os.name == "nt":
                    import msvcrt
                    f.seek(0)
                    msvcrt.locking(f.fileno(), msvcrt.LK_NBLCK, 1)
                else:
                    import fcntl
                    fcntl.flock(f, fcntl.LOCK_EX | fcntl.LOCK_NB)
                break
            except OSError:
                if not wait:
                    raise RuntimeError("Another level is being built or tested. Wait until it is done.") from None
                time.sleep(2)
        yield
    finally:
        f.close()


def _raw() -> Path:
    if str(REPO_ROOT) not in sys.path:
        sys.path.insert(0, str(REPO_ROOT))
    from microclimate.paths import data_dir
    return Path(data_dir()) / "raw" / "tracks"


def write_catalog(tracks_dir: Path = TRACKS_DIR) -> dict:
    """Write the list of levels from their folders."""
    if str(REPO_ROOT / "tools" / "tracks") not in sys.path:
        sys.path.insert(0, str(REPO_ROOT / "tools" / "tracks"))
    from catalog import build_catalog
    cat = build_catalog(tracks_dir)
    (tracks_dir / "catalog.json").write_text(json.dumps(cat, indent=1), encoding="utf-8", newline="\n")
    return cat


def _kept(track_dir: Path) -> Path:
    return REPO_ROOT / "artifacts" / "levels_before" / track_dir.name


def _aside(p: Path) -> None:
    """Take a folder away in one step, then delete it. While one of its files is open elsewhere Windows refuses, and nothing is lost."""
    if not p.exists():
        return
    bin_ = REPO_ROOT / "artifacts" / "levels_bin"
    bin_.mkdir(parents=True, exist_ok=True)
    to = bin_ / f"{p.name}-{time.time_ns()}"
    for left in range(9, -1, -1):
        try:
            p.rename(to)
            break
        except PermissionError:
            if not left:
                raise
            time.sleep(0.3)
    shutil.rmtree(to, ignore_errors=True)


def _unfinished(track_dir: Path) -> bool:
    """Whether a build of this level was cut off, or undoing it was."""
    return (track_dir / BUILDING).exists() or (_kept(track_dir).exists() and not track_dir.exists())


def put_back(track_dir: Path, raw: Path) -> None:
    """Undo a build: the level and its .toml as they were before, or none."""
    kept, spec = _kept(track_dir), raw / f"{track_dir.name}.toml"
    old = kept.with_name(f"{track_dir.name}.toml")
    if old.exists():
        shutil.copyfile(old, spec)
    else:
        spec.unlink(missing_ok=True)
    _aside(track_dir)
    if kept.exists():
        kept.rename(track_dir)


def recover(tracks_dir: Path = TRACKS_DIR, raw: Path | None = None) -> None:
    """Undo builds that were cut off, by closing the server for example."""
    with contextlib.suppress(RuntimeError), only_builder():
        names = {p.parent.name for p in tracks_dir.glob(f"*/{BUILDING}")} | {p.name for p in _kept(tracks_dir / "x").parent.glob("*") if p.is_dir()}
        for d in (tracks_dir / n for n in sorted(names)):
            try:
                if _unfinished(d):
                    put_back(d, raw or _raw())
            except OSError as ex:
                print(f"{d.name}: its cut-off build could not be undone yet, close what uses its files ({ex})")


def run_build(spec: Path, lidar: bool, force: bool, log: Path) -> int:
    """Run build_all.py for one road; everything it prints goes to `log`."""
    cmd = [sys.executable, "-u", str(REPO_ROOT / "tools" / "tracks" / "build_all.py"), str(spec), *(["--force"] if force else []), *(["--spacing", "2.4"] if lidar else ["--sd"])]
    with open(log, "w", encoding="utf-8") as f:
        return subprocess.run(cmd, cwd=str(REPO_ROOT), stdout=f, stderr=subprocess.STDOUT, env={**os.environ, "PYTHONIOENCODING": "utf-8", "DEATHFOG_SERVER": str(os.getpid())}).returncode


def build_level(spec_text: str, tid: str, *, lidar: bool, force: bool = False, tracks_dir: Path = TRACKS_DIR, raw: Path | None = None, run=run_build, pause: float = 30, wait: bool = False) -> str:
    """Build one level and check it. Returns what it is in one line; raises RuntimeError with the reason, everything being as before."""
    raw = raw or _raw()
    raw.mkdir(parents=True, exist_ok=True)
    track_dir, spec, log, kept = tracks_dir / tid, raw / f"{tid}.toml", raw / f"{tid}_build.log", _kept(tracks_dir / tid)
    with only_builder(wait):
        if _unfinished(track_dir):
            put_back(track_dir, raw)
        _aside(kept)
        kept.parent.mkdir(parents=True, exist_ok=True)
        old = kept.with_name(f"{tid}.toml")
        old.unlink(missing_ok=True)
        if spec.exists():
            shutil.copyfile(spec, old)
        if track_dir.exists():
            shutil.copytree(track_dir, kept)
        track_dir.mkdir(parents=True, exist_ok=True)
        (track_dir / BUILDING).touch()
        try:
            spec.write_text(spec_text, encoding="utf-8")
            for again in (True, False):
                if run(spec, lidar, force, log) == 0:
                    break
                why = reason(log.read_text(encoding="utf-8", errors="replace"))
                if not again or not why.endswith(SILENT):
                    raise RuntimeError(why)
                time.sleep(pause)
            faults = level_faults(track_dir)
            if faults:
                raise RuntimeError(" ".join(faults))
            (track_dir / "preview.jpg").unlink(missing_ok=True)
            notes = level_notes(track_dir)
            (track_dir / BUILDING).unlink()
        except BaseException:
            put_back(track_dir, raw)
            raise
        shutil.rmtree(kept, ignore_errors=True)
        return notes


# @sec: online play, chosen for each level
def spec_online(text: str, on: bool) -> str:
    """The text of a .toml with `online` set under [track]."""
    head, sep, rest = text.partition("[track]\n")
    if not sep:
        raise ValueError("No [track] in the level's .toml")
    end = re.search(r"^\[", rest, re.M)
    cut = end.start() if end else len(rest)
    track, after = re.sub(r"^online\s*=.*\n", "", rest[:cut], flags=re.M), rest[cut:]
    return f"{head}{sep}{'online = true' + chr(10) if on else ''}{track}{after}"


def not_building(tid: str, tracks_dir: Path = TRACKS_DIR) -> None:
    """Raise while this level is being built: what is changed now would be lost."""
    if (tracks_dir / tid / BUILDING).exists():
        raise ValueError("This level is being built. Wait until it is done.")


def set_online(tid: str, on: bool, *, tracks_dir: Path = TRACKS_DIR, raw: Path | None = None, specs: Path = REPO_ROOT / "tracks") -> None:
    """Switch online play of one level on or off: in its .toml, so a new build keeps it, and in meta.json, which the game reads. The list of levels takes it from there."""
    meta_p = tracks_dir / tid / "meta.json"
    if not ID.fullmatch(tid) or not meta_p.exists():
        raise ValueError(f"There is no level {tid}")
    not_building(tid, tracks_dir)
    for p in ((raw or _raw()) / f"{tid}.toml", specs / f"{tid}.toml"):
        if p.exists():
            p.write_text(spec_online(p.read_text(encoding="utf-8"), on), encoding="utf-8", newline="\n")
    meta = json.loads(meta_p.read_text(encoding="utf-8"))
    meta["online"] = bool(on)
    meta_p.write_text(json.dumps(meta, indent=1), encoding="utf-8", newline="\n")


def is_online(tid: str, tracks_dir: Path = TRACKS_DIR) -> bool:
    """Whether the player chose online play for a level that is already there."""
    p = tracks_dir / tid / "meta.json"
    return p.exists() and json.loads(p.read_text(encoding="utf-8")).get("online") is True


# @sec: many levels
def run_tests() -> list[str]:
    """Ride every level in the list with the game's own tests. Returns the names of those that fail, each with its reason."""
    done = subprocess.run(["node", "--test", "--test-reporter=tap", *(f"tests_js/game/{t}.test.mjs" for t in TESTS)], cwd=str(REPO_ROOT), capture_output=True, text=True, encoding="utf-8", errors="replace")
    if done.returncode == 0:
        return []
    out, name = [], None
    for line in done.stdout.splitlines():
        m = re.match(r"\s*not ok \d+ - (.*)", line)
        if m:
            name = m[1]
            if not name.endswith(".mjs"):
                out.append(name)
        elif name and out and out[-1] == name and (e := re.match(r"\s*error: (.+)", line)) and e[1].strip("'\" ") not in ("|-", ">-"):
            out[-1] = f"{name}: {e[1].strip(chr(39) + chr(34))}"
            name = None
    return out or [(done.stderr or done.stdout).strip()[-300:] or "The tests did not run"]


class Batch:
    """The list of roads to build. It is kept in a file, so it survives closing the page and the server."""

    def __init__(self, path: Path | None = None, build=None, tests=run_tests, finish=write_catalog, tracks_dir: Path = TRACKS_DIR):
        self.path = path or REPO_ROOT / "artifacts" / "level_batch.json"
        self.build, self.tests, self.finish, self.tracks_dir = build or build_job, tests, finish, tracks_dir
        self.lock, self.thread, self.testing, self.problem = threading.RLock(), None, False, ""
        self.jobs: list[dict] = []
        if self.path.exists():
            with contextlib.suppress(ValueError):
                self.jobs = json.loads(self.path.read_text(encoding="utf-8"))
        for j in self.jobs:
            if j["state"] == "building":
                j["state"] = "waiting"  # the server was closed meanwhile

    def _save(self) -> None:
        self.path.parent.mkdir(parents=True, exist_ok=True)
        tmp = self.path.with_suffix(".part")
        tmp.write_text(json.dumps(self.jobs, indent=1), encoding="utf-8")
        tmp.replace(self.path)

    @property
    def running(self) -> bool:
        return bool(self.thread and self.thread.is_alive())

    def view(self) -> dict:
        """What the page shows."""
        with self.lock:
            return {"ok": True, "running": self.running, "testing": self.testing, "problem": self.problem, "jobs": [dict(j) for j in self.jobs]}

    def add(self, tid: str, name: str, waypoints: list[str], lidar: bool) -> None:
        """Put a road at the end of the list; the same road again takes the place of its earlier try."""
        with self.lock:
            was = next((j for j in self.jobs if j["id"] == tid), None)
            if was and was["state"] == "building":
                raise ValueError(f"{name} is being built")
            if (self.tracks_dir / tid / "meta.json").exists():
                raise ValueError(f"{name} is already a level. Choose Edit on it to build it anew.")
            self.jobs = [j for j in self.jobs if j["id"] != tid] + [{"id": tid, "name": name, "waypoints": waypoints, "lidar": bool(lidar), "state": "waiting", "say": ""}]
            self._save()

    def remove(self, tid: str) -> None:
        """Take a road off the list. A level that is built stays."""
        with self.lock:
            if any(j["id"] == tid and j["state"] == "building" for j in self.jobs):
                raise ValueError("This road is being built")
            self.jobs = [j for j in self.jobs if j["id"] != tid]
            self._save()

    def retry(self, tid: str) -> None:
        """Let a road that failed wait for the next build."""
        with self.lock:
            for j in self.jobs:
                if j["id"] == tid and j["state"] == "failed":
                    j.update(state="waiting", say="")
            self._save()

    def start(self) -> None:
        """Build every waiting road, one after another, away from the page, then test what is built."""
        with self.lock:
            if self.running:
                return
            if not any(j["state"] in ("waiting", "built") for j in self.jobs):
                raise ValueError("There is no road waiting to be built")
            self.problem = ""
            self.thread = threading.Thread(target=self._run, daemon=True)
            self.thread.start()

    def _set(self, j: dict, state: str, say: str = "") -> None:
        with self.lock:
            j.update(state=state, say=say)
            self._save()

    def _run(self) -> None:
        def waiting() -> dict | None:
            with self.lock:
                return next((q for q in self.jobs if q["state"] == "waiting"), None)

        try:
            while True:  # roads may be added while it runs
                j = waiting()
                if not j:
                    self._check()
                    if waiting():
                        continue
                    break
                self._set(j, "building")
                t0 = time.time()
                try:
                    say = self.build(j)
                    self.finish()
                    self._set(j, "built", f"{say}, built in {max(1, round((time.time() - t0) / 60))} min")
                except Exception as ex:
                    self._set(j, "failed", str(ex) or type(ex).__name__)
        except Exception as ex:  # the page shows it, or the list would only stop
            self.problem = f"The batch stopped: {ex}"
            for j in self.jobs:
                if j["state"] == "building":
                    self._set(j, "failed", str(ex))

    def _check(self) -> None:
        """Test all levels together. A new one that fails is taken out and the others are tested again."""
        while built := [j for j in self.jobs if j["state"] == "built"]:
            self.testing = True
            try:
                with only_builder(wait=True):
                    bad = self.tests()
            finally:
                self.testing = False
            blamed = {j["id"]: q for j in built for q in bad if re.search(rf"(?<![\w-]){re.escape(j['id'])}(?![\w-])", q)}
            for j in built:
                if j["id"] in blamed:
                    _aside(self.tracks_dir / j["id"])
                    self._set(j, "failed", f"It was built, but the game's test fails: {blamed[j['id']]}")
            if blamed:
                self.finish()
                continue
            if bad:
                self.problem = f"Do not publish yet. A test of all levels fails, and it does not say which level is to blame: {bad[0]}"
                return
            for j in built:
                self._set(j, "ready", j["say"])


def build_job(j: dict) -> str:
    """Build one road of the list."""
    sys.path.insert(0, str(REPO_ROOT / "tools" / "tracks"))
    from catalog import dynamic_spec, validate_waypoints
    return build_level(dynamic_spec(track_id=j["id"], name=j["name"], waypoints=validate_waypoints(j["waypoints"])), j["id"], lidar=j["lidar"], wait=True)
