"""Spike: from an experiment to a city that the game loads, in one go. Stops at the first step that fails. Pushing it stays a step of its own.

  python spikes/pointcloud/beta.py <experiment> [--over city3] [--ground] [--pictures folder]     a variant to look at: ?beta=1&city=<experiment>
  python spikes/pointcloud/beta.py city3 [--ground]                                               the current run itself: writes the city's own files
  node spikes/pointcloud/variant.mjs --adopt <experiment>                                         the variant becomes the city's own (only if it covers every square)

An experiment is what city.py made with --name <experiment>, for some neighborhoods or for all, and / or solids in <experiment>_solids (city_solids.py --to). Every square it
lacks comes from the current run. Its files: site/v3/lasercity/try/<experiment>.json (not in git); what did not change is shared with the city's own.

1. city_solids.py for the refitted squares   2. to_game.py and to_game.mjs, until no false building stands on a street   3. with --ground: ground.py, the game's streets on
the laser's heights and between its buildings (about once per city run; else the current ones stay)   4. the tests of the laser city   5. try_beta.py: a real browser, and skating
"""
import argparse
import json
import os
import re
import shutil
import subprocess
import sys
import time
from pathlib import Path

from city import OUT
from common import RAW

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]


def run(*cmd):
    t = time.time(); r = subprocess.run([str(c) for c in cmd], cwd=ROOT, capture_output=True, text=True, encoding="utf8", errors="replace"); print(f"--- {Path(cmd[1]).name} ({time.time() - t:.0f} s)\n" + "\n".join(r.stdout.strip().splitlines()[-14:]), flush=True)
    if r.returncode: sys.exit(f"STOPPED: {(r.stderr or r.stdout)[-1500:]}")
    return r.stdout


def clear(city):
    """Leave out what stands on a street and is no building, until nothing does."""
    for _ in range(4):
        run(sys.executable, HERE / "to_game.py", city)
        if "found on a street now 0" in run("node", HERE / "to_game.mjs", "--dry"): return
    sys.exit("STOPPED: still false buildings on streets after four rounds")


def mix(name, base):
    """The current run with the experiment's squares in place of its own, as links -> name of the mixed run, squares refitted, squares in all."""
    own, own_solids = OUT / name, OUT / f"{name}_solids"; new = {f.name for f in own.glob("*_*.json")}
    if new: run(sys.executable, HERE / "city_solids.py", name)
    fresh = {f.name for f in own_solids.glob("*_*.json")}; every = [f.name for f in (OUT / base).glob("*_*.json")]
    if not new | fresh: sys.exit(f"STOPPED: no squares in {own} or {own_solids}")
    if new - set(every): print("squares that the current run lacks, left out:", sorted(new - set(every)))
    to = OUT / f"mix-{name}"
    for d in (to, OUT / f"mix-{name}_solids"): shutil.rmtree(d, ignore_errors=True); d.mkdir()
    for f in every:
        os.link((own if f in new else OUT / base) / f, to / f); s = (own_solids if f in fresh else OUT / f"{base}_solids") / f
        if s.exists(): os.link(s, OUT / f"mix-{name}_solids" / f)
    (to / "from.json").write_text(json.dumps({Path(f).stem: name if f in new else base for f in every})); return to.name, len((new | fresh) & set(every)), len(every)


def score(d, names):
    """Share of the measured roof cells within half a metre, recipes and solids together."""
    s = [json.loads((OUT / f"{d}_solids" / n).read_text())["score"] for n in names]; return sum(v[7] for v in s) / max(1, sum(v[5] for v in s))


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf8", errors="replace"); ap = argparse.ArgumentParser(); ap.add_argument("run"); ap.add_argument("--over", default="city3"); ap.add_argument("--pictures"); ap.add_argument("--ground", action="store_true"); a = ap.parse_args(); name = "" if a.run == a.over else a.run
    if name and not re.fullmatch("[a-z0-9-]{1,40}", name): sys.exit("an experiment is named with small letters, digits and dashes")
    if name: os.environ["LASER_VARIANT"] = name  # to_game.py, to_game.mjs and ground.py then work in a folder of their own
    to = OUT.parent / ("game" + (f"-{name}" if name else "")); to.mkdir(exist_ok=True); (to / "drop.json").unlink(missing_ok=True)  # numbers of false buildings hold for one run only
    own = RAW.parents[1] / ".venv/Scripts/python.exe"; which = a.run  # the project's own Python: its street builder and playwright live there
    if name:
        which, some, every = mix(name, a.over); names = [f.name for f in (OUT / which).glob("*_*.json")]; changed = [n for n in names if not all((OUT / f"{which}{k}" / n).samefile(OUT / f"{a.over}{k}" / n) for k in ("", "_solids"))]; was, now = score(a.over, changed), score(which, changed)
        (to / "about.json").write_text(json.dumps({"squares": [some, every], "over": a.over, "within": [round(was, 4), round(now, 4)]})); print(f"{some} of {every} squares refitted; within half a metre there: {was:.2%} -> {now:.2%}", flush=True)
    clear(which)
    if a.ground or not (OUT.parent / "game" / "ground" / "roads.bin").exists():
        run(own, HERE / "ground.py", which); clear(which)  # it needs the walls that the first round wrote, and moves streets a little
    elif name: shutil.rmtree(to / "ground", ignore_errors=True)
    run("node", HERE / "to_game.mjs"); run("node", "--test", ROOT / "tests_js/game/laser.test.mjs")
    run(own, HERE / "try_beta.py", a.pictures or to, *([name] if name else []))
    if name: print(f"look at it: ?beta=1&city={name}" + ("" if some == every else f"   ({some} of {every} squares: fit the whole city before it becomes the city's own)"))
