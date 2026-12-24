"""Spike: from an experiment to a city that the game loads, in one go. Stops at the first step that fails. Pushing it stays a step of its own.

  python spikes/pointcloud/beta.py <experiment> [--over city3] [--ground | --ground-of other] [--roads] [--pictures folder]
                                                                                                  a variant to look at: ?beta=1&city=<experiment>, or in the playground: ?beta=1&play=world
  python spikes/pointcloud/beta.py city3 [--ground]                                               the current run itself: writes the city's own files
  node spikes/pointcloud/variant.mjs --adopt <experiment>                                         the variant becomes the city's own (only if it covers every square)

An experiment is what city.py made with --name <experiment>, for some neighborhoods or for all, and / or solids in <experiment>_solids (city_solids.py --to). Every square it
lacks comes from the current run. What it is and how it did: docs/journal/city/<experiment>.md, whose texts the playground shows. Its files: site/v3/lasercity/try/<experiment>.json (not in git); what did not change is shared with the city's own.

1. city_solids.py for the refitted squares, and flags.py: where they miss   2. to_game.py and to_game.mjs, until no false building stands on a street   3. with --ground: ground.py, the game's streets on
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

from pyproj import Transformer

from city import OUT
from common import RAW, X0, Y0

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


def misses(mixed, squares, whole):
    """What the playground shows of a run: the volume that is off, and the largest places. squares: those to look at anew; the others come from the run `whole`."""
    def read(r):
        d = json.loads((OUT.parent / f"flags_{r}" / "flags.json").read_text()); return d["what"], [p for p in d["places"] if p["cause"] != "deck"]  # decks are built by freeways.py, not by the recipes
    if mixed == whole: what, P = read(whole)
    else:
        run(sys.executable, HERE / "flags.py", mixed, "--squares", *squares); what, P = read(mixed); P += [p for p in read(whole)[1] if p["square"] not in set(squares)]
    P.sort(key=lambda p: -p["volume"]); top = P[:400]; e, n = Transformer.from_crs(4326, 32610, always_xy=True).transform([p["lon"] for p in top], [p["lat"] for p in top])
    return {"off": sum(p["volume"] for p in P), "what": what, "places": [[round(x - X0), round(Y0 - y), p["cause"], p["volume"], p["area"], p["off"]] for x, y, p in zip(e, n, top)]}


def changes(a, b, names):
    """Squares of run b that differ most from run a -> [x, z, share within half a metre before, after]"""
    rows = []
    for n in names:
        s, t = (json.loads((OUT / f"{r}_solids" / n).read_text())["score"] for r in (a, b)); q = json.loads((OUT / b / n).read_text())["box"]; rows.append((abs(t[7] / max(t[5], 1) - s[7] / max(s[5], 1)) * t[5], [round((q[0] + q[2]) / 2), round(-(q[1] + q[3]) / 2), round(s[7] / max(s[5], 1), 4), round(t[7] / max(t[5], 1), 4)]))
    return [r for _, r in sorted(rows, key=lambda r: -r[0])[:12]]


def score(d, names):
    """Share of the measured roof cells within half a metre, recipes and solids together."""
    s = [json.loads((OUT / f"{d}_solids" / n).read_text())["score"] for n in names]; return sum(v[7] for v in s) / max(1, sum(v[5] for v in s))


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf8", errors="replace"); ap = argparse.ArgumentParser(); ap.add_argument("run"); ap.add_argument("--over", default="city3"); ap.add_argument("--pictures"); ap.add_argument("--ground", action="store_true"); ap.add_argument("--ground-of", help="stand on the streets and ground of this experiment: two cities on the same ground can be shown side by side"); ap.add_argument("--roads", action="store_true", help="only freeways and wires are new, for the whole city"); a = ap.parse_args(); name = "" if a.run == a.over else a.run
    if name and not re.fullmatch("[a-z0-9-]{1,40}", name): sys.exit("an experiment is named with small letters, digits and dashes")
    if name: os.environ["LASER_VARIANT"] = name  # to_game.py, to_game.mjs and ground.py then work in a folder of their own
    to = OUT.parent / ("game" + (f"-{name}" if name else "")); to.mkdir(exist_ok=True); (to / "drop.json").unlink(missing_ok=True)  # numbers of false buildings hold for one run only
    own = RAW.parents[1] / ".venv/Scripts/python.exe"; which = a.run  # the project's own Python: its street builder and playwright live there
    if name and a.roads:
        which = a.over; some = every = len(list((OUT / which).glob("*_*.json"))); d = json.loads((ROOT / "site/v3/lasercity/about.json").read_text()); (to / "about.json").write_text(json.dumps({**d, "squares": [every, every], "over": a.over}))
    elif name:
        which, some, every = mix(name, a.over); names = [f.name for f in (OUT / which).glob("*_*.json")]; changed = [n for n in names if not all((OUT / f"{which}{k}" / n).samefile(OUT / f"{a.over}{k}" / n) for k in ("", "_solids"))]; was, now = score(a.over, changed), score(which, changed)
        (to / "about.json").write_text(json.dumps({"squares": [some, every], "over": a.over, "within": [round(was, 4), round(now, 4)], "city": round(score(which, names), 4), "changed": changes(a.over, which, changed), **misses(which, [n[:-5] for n in changed], a.over)})); print(f"{some} of {every} squares refitted; within half a metre there: {was:.2%} -> {now:.2%}", flush=True)
    else:
        names = [f.name for f in (OUT / which).glob("*_*.json")]; (to / "about.json").write_text(json.dumps({"squares": [len(names)] * 2, "city": round(score(which, names), 4), **misses(which, [], which)}))
    clear(which)
    if a.ground or not (OUT.parent / "game" / "ground" / "roads.bin").exists():
        run(own, HERE / "ground.py", which); clear(which)  # it needs the walls that the first round wrote, and moves streets a little
    elif name:
        shutil.rmtree(to / "ground", ignore_errors=True)
        if a.ground_of: shutil.copytree(OUT.parent / f"game-{a.ground_of}" / "ground", to / "ground"); clear(which)
    run("node", HERE / "to_game.mjs"); run("node", "--test", ROOT / "tests_js/game/laser.test.mjs")
    run(own, HERE / "try_beta.py", a.pictures or to, *([name] if name else []))
    if name: print(f"look at it: ?beta=1&city={name}" + ("" if some == every else f"   ({some} of {every} squares: fit the whole city before it becomes the city's own)"))
