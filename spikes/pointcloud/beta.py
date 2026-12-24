"""Spike: a finished city run -> the beta version of the game, made and tried in one go. Stops at the first step that fails. Pushing it stays a step of its own.

  python spikes/pointcloud/beta.py <run> [--pictures folder]

1. to_game.py and to_game.mjs, until no false building stands on a street   2. with --ground: ground.py, the game's streets on the laser's
heights and between its buildings (once per city run)   3. the tests of the laser city   4. try_beta.py: a real browser, the normal page and beta, and skating
"""
import argparse
import subprocess
import sys
import time
from pathlib import Path

from common import RAW
from to_game import TO

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]


def run(*cmd):
    t = time.time(); r = subprocess.run([str(c) for c in cmd], cwd=ROOT, capture_output=True, text=True, encoding="utf8", errors="replace"); print(f"--- {Path(cmd[1]).name} ({time.time() - t:.0f} s)\n" + "\n".join(r.stdout.strip().splitlines()[-14:]), flush=True)
    if r.returncode: sys.exit(f"STOPPED: {r.stderr[-1500:]}")
    return r.stdout


def clear(city):
    """Leave out what stands on a street and is no building, until nothing does."""
    for _ in range(4):
        run(sys.executable, HERE / "to_game.py", city)
        if "found on a street now 0" in run("node", HERE / "to_game.mjs", "--dry"): return
    sys.exit("STOPPED: still false buildings on streets after four rounds")


if __name__ == "__main__":
    ap = argparse.ArgumentParser(); ap.add_argument("run"); ap.add_argument("--pictures", default=str(TO)); ap.add_argument("--ground", action="store_true"); a = ap.parse_args()
    (TO / "drop.json").unlink(missing_ok=True)  # numbers of false buildings hold for one run only
    own = RAW.parents[1] / ".venv/Scripts/python.exe"  # the project's own Python: its street builder and playwright live there
    clear(a.run)
    if a.ground or not (TO / "ground" / "roads.bin").exists():
        run(own, HERE / "ground.py", a.run); clear(a.run)  # it needs the walls that the first round wrote, and moves streets a little
    run("node", HERE / "to_game.mjs"); run("node", "--test", ROOT / "tests_js/game/laser.test.mjs")
    run(own, HERE / "try_beta.py", a.pictures)
