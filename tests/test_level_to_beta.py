"""Tests for tools/tracks/to_beta.py and newest.py: what "Ready for beta" sends, against a repository in a temporary folder and a made-up gh. Nothing goes to GitHub."""
from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools" / "tracks"))
import newest  # noqa: E402
import to_beta  # noqa: E402

AT = "site/v3/game/tracks"


def git(root: Path, *a: str) -> str:
    return subprocess.run(["git", *a], cwd=root, check=True, capture_output=True, text=True).stdout.strip()


def write(root: Path, tid: str, name: str, ground: bytes = b"x" * 1000) -> None:
    d = root / AT / tid / "source"
    d.mkdir(parents=True, exist_ok=True)
    (d.parent / "meta.json").write_text(json.dumps({"id": tid}))
    (d.parent / "ground.bin").write_bytes(ground)
    (d / "level.toml").write_text(f'[track]\nid = "{tid}"\nname = "{name}"\n\n[[route]]\nid = "r"\nname = "{name}"\nwaypoints = ["1,2", "3,4"]\n')
    cat = root / AT / "catalog.json"
    rows = json.loads(cat.read_text())["tracks"] if cat.exists() else []
    cat.write_text(json.dumps({"tracks": [*(r for r in rows if r["id"] != tid), {"id": tid, "name": name}]}))


@pytest.fixture
def here(tmp_path: Path) -> Path:
    """A checkout whose origin is a folder, with one level on beta."""
    far, root = tmp_path / "far.git", tmp_path / "here"
    git(tmp_path, "init", "-q", "--bare", str(far))
    git(tmp_path, "init", "-q", str(root))
    for k, v in (("user.name", "T"), ("user.email", "t@example.com"), ("commit.gpgsign", "false"), ("core.autocrlf", "false")):
        git(root, "config", k, v)
    write(root, "old-hill", "Old Hill")
    (root / ".gitignore").write_text("artifacts/\n")
    git(root, "add", "-A")
    git(root, "commit", "-qm", "beta")
    git(root, "remote", "add", "origin", str(far))
    git(root, "push", "-q", "origin", f"HEAD:refs/heads/{to_beta.SIDE_BRANCH}")
    to_beta._states.clear()
    return root


class Hub:
    """Stands in for gh."""

    def __init__(self) -> None:
        self.asked, self.open = [], []

    def __call__(self, *a: str, root: Path) -> str:
        self.asked.append(a)
        if a[:2] == ("pr", "list"):
            return json.dumps([{"url": u} for u in self.open])
        if a[:2] == ("pr", "create"):
            self.open.append("https://github.com/x/y/pull/1")
            return self.open[-1]
        return json.dumps({"state": "OPEN"})


def test_only_the_level_goes_and_the_checkout_stays(here: Path) -> None:
    write(here, "new-hill", "New Hill")
    (here / "private.txt").write_text("mine")
    git(here, "add", "private.txt")
    before, hub = (git(here, "status", "--porcelain"), git(here, "rev-parse", "HEAD")), Hub()
    seen = to_beta.look("new-hill", here)
    assert seen["new"] and seen["names"] == ["New Hill"] and seen["files"] == 4 and not hub.asked
    assert "level/new-hill" not in git(here, "ls-remote", "origin"), "looking sends nothing"
    out = to_beta.send("new-hill", seen["tree"], here, hub)
    assert out["url"].endswith("/pull/1") and out["sent"][0]["id"] == "new-hill"
    files = git(here, "diff", "--name-only", f"origin/{to_beta.SIDE_BRANCH}", git(here, "ls-remote", "origin", "refs/heads/level/new-hill").split()[0]).splitlines()
    assert files == [f"{AT}/catalog.json", *(f"{AT}/new-hill/{f}" for f in ("ground.bin", "meta.json", "source/level.toml"))]
    assert before == (git(here, "status", "--porcelain"), git(here, "rev-parse", "HEAD")), "nothing here moved"
    create = next(a for a in hub.asked if a[:2] == ("pr", "create"))
    assert create[create.index("--base") + 1] == to_beta.SIDE_BRANCH and "Ready for review" in create[create.index("--title") + 1]
    assert not any("merge" in a for a in hub.asked)


def test_a_second_version_goes_on_top_of_the_first(here: Path) -> None:
    hub = Hub()
    for ground in (b"1", b"2"):
        write(here, "new-hill", "New Hill", ground)
        to_beta.send("new-hill", to_beta.look("new-hill", here)["tree"], here, hub)
    assert sum(a[:2] == ("pr", "create") for a in hub.asked) == 1, "the open pull request gets it"
    git(here, "fetch", "-q", "origin", "level/new-hill")
    assert git(here, "show", f"FETCH_HEAD:{AT}/new-hill/ground.bin") == "2" and git(here, "show", f"FETCH_HEAD~1:{AT}/new-hill/ground.bin") == "1"


def test_what_is_not_sent(here: Path) -> None:
    def no(tid: str) -> str:
        with pytest.raises(to_beta.NotSent) as e:
            to_beta.look(tid, here)
        return str(e.value)
    assert "already" in no("old-hill")
    assert "no level" in no("../old-hill") and "no level" in no("nowhere")
    write(here, "new-hill", "New Hill")
    (here / AT / "new-hill" / "ride.mp4").write_bytes(b"x")
    assert "ride.mp4" in no("new-hill")
    (here / AT / "new-hill" / "ride.mp4").unlink()
    (here / AT / "new-hill" / "roads.json").write_text(json.dumps({"streets": ["New Hill Road"]}))
    assert "nickname" in no("new-hill")


def test_what_changed_since_he_looked_is_not_sent(here: Path) -> None:
    write(here, "new-hill", "New Hill")
    tree = to_beta.look("new-hill", here)["tree"]
    write(here, "new-hill", "New Hill", b"other")
    with pytest.raises(to_beta.NotSent, match="changed since"):
        to_beta.send("new-hill", tree, here, Hub())


def test_a_level_changed_on_beta_meanwhile_is_not_undone(here: Path, tmp_path: Path) -> None:
    there = tmp_path / "there"
    git(tmp_path, "clone", "-q", "-b", to_beta.SIDE_BRANCH, str(tmp_path / "far.git"), str(there))
    write(there, "old-hill", "Old Hill", b"theirs")
    git(there, "-c", "user.name=T", "-c", "user.email=t@example.com", "commit", "-qam", "tool change")
    git(there, "push", "-q")
    write(here, "old-hill", "Old Hill", b"mine")
    with pytest.raises(to_beta.NotSent, match="undo that"):
        to_beta.look("old-hill", here)


def test_an_old_tool_is_noticed(here: Path) -> None:
    assert newest.behind(here)["behind"] == 0
    (here / "tools" / "tracks").mkdir(parents=True)
    (here / "tools" / "tracks" / "x.py").write_text("1")
    git(here, "add", "tools")
    git(here, "commit", "-qm", "A better builder")
    git(here, "push", "-q", "origin", f"HEAD:refs/heads/{to_beta.SIDE_BRANCH}")
    git(here, "reset", "-q", "--hard", "HEAD~1")
    assert newest.behind(here) == {"behind": 1, "what": ["A better builder"], "checked": True}
