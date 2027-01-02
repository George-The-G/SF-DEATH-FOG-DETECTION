"""Builds levels one after another on this computer, and decides which of them are fit to publish.

The Overworld page of `python tools/preview.py --serve` is the way to use it: under "Manage", "Build an ask" puts roads on this list and builds them; the bar over the page shows how that goes (site/v3/overworld_builds.js).
Every road is built and checked by itself. One that fails is put away, the level that was there before comes back, and the next road starts.
Once all are built, the tests of the game that ride every level run once over all of them.
"""
from __future__ import annotations

import contextlib
import json
import os
import re
import shutil
import subprocess
import sys
import threading
import time
import tomllib
from collections.abc import Callable
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]
if str(REPO_ROOT / "tools" / "tracks") not in sys.path:
    sys.path.insert(0, str(REPO_ROOT / "tools" / "tracks"))
import sources  # noqa: E402
from failures import CLAUDE, SILENT, Failed, Failure, explain  # noqa: E402
from features import in_short  # noqa: E402
from levels import TRACKS_DIR, descent_faults, spec_path  # noqa: E402

BUILDING = ".building"  # this file stands in the folder of a level while it is built; the list of levels leaves it out
MAX_FILE_MB = 5  # the repository takes no larger file
TESTS = ("beyond", "endzone", "hilltop", "level_events")
ID = re.compile(r"[a-z0-9][a-z0-9-]{1,63}")


# @sec: what a level must be
def level_faults(track_dir: Path) -> list[str]:
    """Why a built level may not be published; empty when it may."""
    routes = json.loads((track_dir / "routes.json").read_text(encoding="utf-8"))["routes"]
    meta = json.loads((track_dir / "meta.json").read_text(encoding="utf-8"))
    out = descent_faults(routes[0]["poly"])
    if not str((meta.get("ground_albedo") or {}).get("source", "")).startswith("USGS"):
        out.append("Its ground photo is not from USGS, so it may not be published.")
    out += [f"{p.name} is larger than {MAX_FILE_MB} MB." for p in sorted(track_dir.iterdir()) if p.stat().st_size > MAX_FILE_MB * 1024 * 1024]
    return out


def faulty(text: str) -> Failure:
    """What to do about a built level that may not be published."""
    told = explain(text)
    return told if "ask" in told.acts else Failure(text, CLAUDE, ("claude",))


def level_notes(track_dir: Path) -> str:
    """What a level is, in one line."""
    r = json.loads((track_dir / "routes.json").read_text(encoding="utf-8"))["routes"][0]
    kb = sum(p.stat().st_size for p in track_dir.iterdir() if p.is_file()) / 1024
    lack = in_short(track_dir)
    push = f", {r['pushed_m']:.0f} m where a rider has to push" if r.get("pushed_m", 0) >= 20 else ""
    return f"{r['length'] / 1609.344:.1f} mi, {r['drop'] * 3.28084:,.0f} ft drop{push}, {kb / 1024:.1f} MB{lack and f'; {lack}'}"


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


def put_back(track_dir: Path) -> None:
    """Undo a build: the level as it was before, or none. What was said of its sources meanwhile is kept."""
    kept, said = _kept(track_dir), sources.path_of(track_dir)
    said = said.read_bytes() if said.exists() else None
    _aside(track_dir)
    if kept.exists():
        kept.rename(track_dir)
        if said is not None:
            sources.path_of(track_dir).parent.mkdir(exist_ok=True)
            sources.path_of(track_dir).write_bytes(said)


def recover(tracks_dir: Path = TRACKS_DIR) -> None:
    """Undo builds that were cut off, by closing the server for example."""
    with contextlib.suppress(RuntimeError), only_builder():
        names = {p.parent.name for p in tracks_dir.glob(f"*/{BUILDING}")} | {p.name for p in _kept(tracks_dir / "x").parent.glob("*") if p.is_dir()}
        for d in (tracks_dir / n for n in sorted(names)):
            try:
                if _unfinished(d):
                    put_back(d)
            except OSError as ex:
                print(f"{d.name}: its cut-off build could not be undone yet, close what uses its files ({ex})")


def run_build(spec: Path, lidar: bool, force: bool, log: Path) -> int:
    """Run build_all.py for one road; everything it prints goes to `log`."""
    cmd = [sys.executable, "-u", str(REPO_ROOT / "tools" / "tracks" / "build_all.py"), str(spec), *(["--force"] if force else []), *([] if lidar else ["--sd"])]
    with open(log, "w", encoding="utf-8") as f:
        return subprocess.run(cmd, cwd=str(REPO_ROOT), stdout=f, stderr=subprocess.STDOUT, env={**os.environ, "PYTHONIOENCODING": "utf-8", "DEATHFOG_SERVER": str(os.getpid())}).returncode


def build_level(spec_text: str | Callable[[], str], tid: str, *, lidar: bool, force: bool = False, tracks_dir: Path = TRACKS_DIR, raw: Path | None = None, run=run_build, pause: float = 30, wait: bool = False, keep: bool = False) -> str:
    """Build one level and check it. Returns what it is in one line; raises RuntimeError with the reason, everything being as before.
    spec_text: its level.toml, or what makes it once this build has its turn and nobody else can change the level.
    keep: leave the level that was there before beside it, for put_back, until the caller has tested the new one."""
    raw = raw or _raw()
    raw.mkdir(parents=True, exist_ok=True)
    track_dir, spec, log, kept = tracks_dir / tid, spec_path(tid, tracks_dir), raw / f"{tid}_build.log", _kept(tracks_dir / tid)
    with only_builder(wait):
        if _unfinished(track_dir):
            put_back(track_dir)
        text = spec_text() if callable(spec_text) else spec_text
        _aside(kept)
        kept.parent.mkdir(parents=True, exist_ok=True)
        if track_dir.exists():
            shutil.copytree(track_dir, kept)
        track_dir.mkdir(parents=True, exist_ok=True)
        (track_dir / BUILDING).touch()
        try:
            spec.parent.mkdir(exist_ok=True)
            spec.write_text(text, encoding="utf-8", newline="\n")
            for again in (True, False):
                if run(spec, lidar, force, log) == 0:
                    break
                told = explain(log.read_text(encoding="utf-8", errors="replace"))
                if not again or not told.why.endswith(SILENT):
                    raise Failed(told)
                with open(log, "a", encoding="utf-8") as f:
                    f.write("\n[step] 0/0 A map server did not answer. Trying once more in half a minute\n")
                time.sleep(pause)
            faults = level_faults(track_dir)
            if faults:
                raise Failed(faulty(" ".join(faults)))
            (track_dir / "preview.jpg").unlink(missing_ok=True)
            notes = level_notes(track_dir)
            sources.record(track_dir, raw)
            (track_dir / BUILDING).unlink()
        except BaseException:
            put_back(track_dir)
            raise
        if not keep:
            shutil.rmtree(kept, ignore_errors=True)
        return notes


# @sec: online play: on for every level (build_track.py), unless it is switched off
def spec_online(text: str, on: bool) -> str:
    """The text of a .toml with `online` set under [track]."""
    head, sep, rest = text.partition("[track]\n")
    if not sep:
        raise ValueError("No [track] in the level's .toml")
    end = re.search(r"^\[", rest, re.M)
    cut = end.start() if end else len(rest)
    track, after = re.sub(r"^online\s*=.*\n", "", rest[:cut], flags=re.M), rest[cut:]
    return f"{head}{sep}online = {'true' if on else 'false'}\n{track}{after}"


def not_building(tid: str, tracks_dir: Path = TRACKS_DIR) -> None:
    """Raise while this level is being built: what is changed now would be lost."""
    if (tracks_dir / tid / BUILDING).exists():
        raise ValueError("This level is being built. Wait until it is done.")


def set_online(tid: str, on: bool, *, tracks_dir: Path = TRACKS_DIR) -> None:
    """Switch online play of one level on or off: in its .toml, so a new build keeps it, and in meta.json, which the game reads. The list of levels takes it from there."""
    meta_p = tracks_dir / tid / "meta.json"
    if not ID.fullmatch(tid) or not meta_p.exists():
        raise ValueError(f"There is no level {tid}")
    not_building(tid, tracks_dir)
    p = spec_path(tid, tracks_dir)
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


STEP = re.compile(r"^\[step\] (\d+)/(\d+) (.+)$", re.M)  # what build_all.py prints at the start of each step


def roads_of(j: dict) -> list[dict]:
    """The roads of a new level that was asked for, to change them on the page for asking: [{name, top, bottom, ways: ["lat,lon", ..], spots: [{name, at}]}]. None for a level that is there already: that is changed under Manage."""
    if "spec" not in j:
        return []
    try:
        routes = tomllib.loads(j["spec"]).get("route", [])
    except tomllib.TOMLDecodeError:
        return []  # a list from before, which the page can still show
    asked = {tuple(a["waypoints"]): a for a in j.get("asked", [])}
    return [{"name": r["name"], "ways": r["waypoints"], **{k: a.get(k) or d for k, d in (("top", ""), ("bottom", ""), ("spots", []))}} for r in routes for a in [asked.get(tuple(r["waypoints"]), {})]]


class Batch:
    """The list of roads to build. It is kept in a file, so it survives closing the page and the server."""

    def __init__(self, path: Path | None = None, build=None, tests=run_tests, finish=write_catalog, tracks_dir: Path = TRACKS_DIR, raw: Path | None = None):
        self.path = path or REPO_ROOT / "artifacts" / "level_batch.json"
        self.build, self.tests, self.finish, self.tracks_dir = build or build_job, tests, finish, tracks_dir
        self.lock, self.thread, self.testing, self.problem = threading.RLock(), None, False, ""
        self.raw = raw  # where the builds write what they do
        self.jobs: list[dict] = []
        if self.path.exists():
            with contextlib.suppress(ValueError):
                self.jobs = json.loads(self.path.read_text(encoding="utf-8"))
        for j in self.jobs:
            if j["state"] == "building":
                j.update(state="waiting", cut=True)  # the server was closed meanwhile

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
            jobs = [{**{k: v for k, v in j.items() if k not in ("spec", "asked", "changes")}, **({"roads": r} if j["state"] != "building" and (r := roads_of(j)) else {})} for j in self.jobs]
            running, testing, problem = self.running, self.testing, self.problem
        for j in jobs:
            if j["state"] == "building":
                j["step"] = self._step(j)
        return {"ok": True, "now": time.time(), "running": running, "testing": testing, "problem": problem, "took": self.took(), "jobs": jobs}

    def _log(self, tid: str) -> Path:
        self.raw = self.raw or _raw()
        return self.raw / f"{tid}_build.log"

    def _step(self, j: dict) -> dict | None:
        """The step a build is on: {at, of, say}, from what it has written since it began. The tests of the game are the last step."""
        p = self._log(j["id"])
        if not p.exists() or p.stat().st_mtime < j.get("began", 0) - 1:
            return None
        rows = STEP.findall(p.read_text(encoding="utf-8", errors="replace"))
        return {"at": int(rows[-1][0]), "of": int(rows[-1][1]) + 1, "say": rows[-1][2].strip()} if rows else None

    def took(self) -> list[int]:
        """How long builds on this computer took: [shortest, longest] in minutes, or none when there was no build yet."""
        secs = [float(m[1]) for p in self._log("x").parent.glob("*_build.log") if (m := re.search(r"COMPLETE .* in ([\d.]+)s", p.read_text(encoding="utf-8", errors="replace")))]
        return [max(1, round(f(secs) / 60)) for f in (min, max)] if secs else []

    def add(self, tid: str, name: str, spec: str, lidar: bool, asked: list[dict] | None = None) -> None:
        """Put a road at the end of the list; the same road again takes the place of its earlier try. spec: its level.toml. asked: the checkpoints somebody wants on its roads (level_api.asked_for)."""
        with self.lock:
            was = next((j for j in self.jobs if j["id"] == tid), None)
            if was and was["state"] == "building":
                raise ValueError(f"{name} is being built")
            if (self.tracks_dir / tid / "meta.json").exists():
                raise ValueError(f"{name} is already a level. Choose Manage on it to build it anew.")
            self.jobs = [j for j in self.jobs if j["id"] != tid] + [{"id": tid, "name": name, "spec": spec, "again": False, "lidar": bool(lidar), "state": "waiting", "say": "", **({"asked": asked} if asked else {})}]
            self._save()

    def add_again(self, tid: str, name: str, change: dict | None, lidar: bool) -> None:
        """Put a level on the list to be built anew. change: what is to be different about its roads (level_api.changed), or None.
        Only the changes are kept here, and those of a job that still waits stay: the level.toml is read when the build begins, so what is saved until then is in it."""
        with self.lock:
            was = next((j for j in self.jobs if j["id"] == tid), None)
            if was and was["state"] == "building":
                raise ValueError(f"{name} is being built")
            changes = [c for c in was.get("changes", []) if c != change] if was and was["state"] == "waiting" else []
            if change and "road" in change:  # the page shows the road as it is built, so a later change of it takes the place of an earlier one
                changes = [c for c in changes if c.get("road") != change["road"]]
            self.jobs = [j for j in self.jobs if j["id"] != tid] + [{"id": tid, "name": name, "changes": [*changes, *([change] if change else [])], "again": True, "lidar": bool(lidar), "state": "waiting", "say": ""}]
            self._save()

    def remove(self, tid: str) -> None:
        """Take a road off the list. A level that is built stays."""
        with self.lock:
            if any(j["id"] == tid and j["state"] == "building" for j in self.jobs):
                raise ValueError("This road is being built")
            self.jobs = [j for j in self.jobs if j["id"] != tid]
            self._save()

    def retry(self, tid: str, lidar: bool | None = None) -> None:
        """Build a road that failed once more, without the laser scan if lidar is False."""
        with self.lock:
            for j in self.jobs:
                if j["id"] == tid and j["state"] == "failed":
                    self._forget(j)
                    j.update(state="waiting", say="", **({} if lidar is None else {"lidar": lidar}))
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

    @staticmethod
    def _forget(j: dict) -> None:
        for k in ("do", "acts", "detail", "cut", "began", "ended"):
            j.pop(k, None)

    def _set(self, j: dict, state: str, say: str = "", told: Failure | None = None) -> None:
        with self.lock:
            if state == "building":
                self._forget(j)
                j["began"] = time.time()
            elif state in ("failed", "ready"):
                j["ended"] = time.time()
            j.update(state=state, say=say, **(told.row() if told else {}))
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
                    told = ex.told if isinstance(ex, Failed) else explain(f"{type(ex).__name__}: {ex}")
                    self._set(j, "failed", told.why, told)
        except Exception as ex:  # the page shows it, or the list would only stop
            told = explain(f"{type(ex).__name__}: {ex}")
            self.problem = f"Building stopped. {told.why} {told.do}"
            for j in self.jobs:
                if j["state"] == "building":
                    self._set(j, "failed", told.why, told)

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
                    put_back(self.tracks_dir / j["id"])
                    self._set(j, "failed", f"It was built, but the game's own test ride on it fails.{' The level is as it was before.' if j.get('again') else ''}", Failure("", CLAUDE, ("claude",), blamed[j["id"]]))
            if blamed:
                self.finish()
                continue
            if bad:
                self.problem = f"Do not send anything to beta yet: a test ride over all levels fails, and it does not say which level is to blame. {CLAUDE} ({bad[0]})"
                return
            for j in built:
                shutil.rmtree(_kept(self.tracks_dir / j["id"]), ignore_errors=True)
                self._set(j, "ready", j["say"])


def build_job(j: dict) -> str:
    """Build one road of the list, then put the checkpoints on it that were asked for. The level is as good without them, so they never fail a build."""
    notes = _build_job(j)
    for a in [*j.get("asked", []), *(c["asked"] for c in j.get("changes", []) if "asked" in c)]:
        from level_api import put_spots
        try:
            say = put_spots(j["id"], a)
        except (OSError, ValueError, KeyError, RuntimeError) as ex:
            say = f"the checkpoints that were asked for are not on it: {ex}"
        notes += f"; {say}" if say else ""
    return notes


def _build_job(j: dict) -> str:
    if "changes" in j:
        from level_api import changed
        return build_level(lambda: changed(j["id"], j["changes"]), j["id"], lidar=j["lidar"], force=True, wait=True, keep=True)
    if "spec" not in j:  # a list kept by the version before
        from catalog import dynamic_spec, validate_waypoints
        j["spec"] = dynamic_spec(track_id=j["id"], name=j["name"], waypoints=validate_waypoints(j["waypoints"]))
    return build_level(j["spec"], j["id"], lidar=j["lidar"], force=bool(j.get("again")), wait=True, keep=True)
