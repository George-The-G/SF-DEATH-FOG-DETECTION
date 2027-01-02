"""Whether the level tool on this computer is the newest one, for the page to say so (site/v3/overworld_builds.js).

Two things can be old: the files of this checkout, when the branch that feeds beta has newer ones, and the running program, when the files changed after it was started.
Only looks: it fetches that branch from GitHub, as `git fetch` does, and changes no file."""
from __future__ import annotations

import os
import subprocess
import sys
import threading
import time
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]
sys.path[:0] = [p for p in [str(REPO_ROOT / "tools")] if p not in sys.path]
from release import SIDE_BRANCH  # noqa: E402

PARTS = ("tools/tracks", "tools/preview.py", "site/v3/request.html", ":(glob)site/v3/overworld*")  # what the tool is made of
EVERY = 1800  # seconds between two looks at GitHub
QUIET = {"GIT_TERMINAL_PROMPT": "0", "GCM_INTERACTIVE": "never"}  # never ask for a password: there is nobody to type it

_lock = threading.Lock()
_now: dict = {"behind": 0, "what": [], "checked": False}
_begun, _asked = time.time(), 0.0


def git(*args: str, root: Path = REPO_ROOT, env: dict | None = None, data: bytes | None = None, timeout: int = 120) -> str:
    """Run git and give what it says; raises CalledProcessError when it fails."""
    return subprocess.run(["git", *args], cwd=root, env={**os.environ, **QUIET, **(env or {})}, input=data, capture_output=True, check=True, timeout=timeout).stdout.decode("utf-8", "replace").strip()


def fetch(root: Path = REPO_ROOT) -> str:
    """Get the branch that feeds beta. -> its newest commit"""
    git("fetch", "--quiet", "origin", f"+refs/heads/{SIDE_BRANCH}:refs/remotes/origin/{SIDE_BRANCH}", root=root)
    return git("rev-parse", f"refs/remotes/origin/{SIDE_BRANCH}", root=root)


def behind(root: Path = REPO_ROOT) -> dict:
    """The changes to the tool that beta's branch has and this checkout lacks: how many, and the newest few in words."""
    rows = git("log", "--no-merges", "--format=%s", f"HEAD..{fetch(root)}", "--", *PARTS, root=root).splitlines()
    return {"behind": len(rows), "what": rows[:5], "checked": True}


def _look() -> None:
    try:
        new = behind()
    except (OSError, subprocess.SubprocessError):
        new = {**_now, "checked": False}  # no signal: asked again later
    with _lock:
        _now.update(new)


def _changed_since(t: float) -> bool:
    return any(p.stat().st_mtime > t for p in [*(REPO_ROOT / "tools" / "tracks").glob("*.py"), REPO_ROOT / "tools" / "preview.py"])


def begin() -> None:
    """The program starts: what it has in memory is as old as this moment."""
    global _begun
    _begun = time.time()


def state() -> dict:
    """{behind, what, checked, restart}: what the page says. GitHub is asked beside it, so the answer of a first call comes with a later one."""
    global _asked
    with _lock:
        if time.time() - _asked > EVERY:
            _asked = time.time()
            threading.Thread(target=_look, daemon=True).start()
        return {**_now, "restart": _changed_since(_begun)}
