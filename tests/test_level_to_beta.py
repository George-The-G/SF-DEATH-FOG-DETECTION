"""Tests for tools/tracks/to_beta.py and newest.py: what "Ready for beta" sends, against a repository in a temporary folder and a made-up gh. Nothing goes to GitHub.
Plain unittest, so that GitHub's own job runs it too: it has no packages."""
from __future__ import annotations

import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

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


class Hub:
    """Stands in for gh."""

    def __init__(self) -> None:
        self.asked, self.open = [], []

    def __call__(self, *a: str, root: Path) -> str:
        self.asked.append(a)
        if a[:2] == ("pr", "list"):
            return json.dumps([{"url": "https://github.com/stranger/pull/9", "isCrossRepository": True}, *({"url": u, "isCrossRepository": False} for u in self.open)])
        if a[:2] == ("pr", "create"):
            self.open.append("https://github.com/x/y/pull/1")
            return self.open[-1]
        return json.dumps({"state": "OPEN"})


class ReadyForBeta(unittest.TestCase):
    def fresh(self) -> Path:
        """A new checkout whose origin is a folder, with one level on beta."""
        tmp = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)  # git leaves read-only files
        self.addCleanup(tmp.cleanup)
        tmp_path = self.tmp = Path(tmp.name)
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
        (tmp_path / "private_names.txt").write_text("# made up\nZorblat Quux\nWüllner\n", encoding="utf-8")
        held = mock.patch.object(to_beta, "private_file", lambda: tmp_path / "private_names.txt")
        held.start()
        self.addCleanup(held.stop)
        return root

    def test_only_the_level_goes_and_the_checkout_stays(self) -> None:
        here = self.fresh()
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

    def test_a_second_version_goes_on_top_of_the_first(self) -> None:
        here = self.fresh()
        hub = Hub()
        for ground in (b"1", b"2"):
            write(here, "new-hill", "New Hill", ground)
            to_beta.send("new-hill", to_beta.look("new-hill", here)["tree"], here, hub)
        assert sum(a[:2] == ("pr", "create") for a in hub.asked) == 1, "the open pull request gets it"
        git(here, "fetch", "-q", "origin", "level/new-hill")
        assert git(here, "show", f"FETCH_HEAD:{AT}/new-hill/ground.bin") == "2" and git(here, "show", f"FETCH_HEAD~1:{AT}/new-hill/ground.bin") == "1"

    def test_what_is_not_sent(self) -> None:
        here = self.fresh()
        def no(tid: str) -> str:
            with self.assertRaises(to_beta.NotSent) as e:
                to_beta.look(tid, here)
            return str(e.exception)
        assert "already" in no("old-hill")
        assert "no level" in no("../old-hill") and "no level" in no("nowhere")
        write(here, "new-hill", "New Hill")
        (here / AT / "new-hill" / "ride.mp4").write_bytes(b"x")
        assert "ride.mp4" in no("new-hill")
        (here / AT / "new-hill" / "ride.mp4").unlink()
        (here / AT / "new-hill" / "roads.json").write_text(json.dumps({"streets": ["New Hill Road"]}))
        assert "nickname" in no("new-hill")

    def test_odd_letters_do_not_hide_a_file(self) -> None:
        for name in ["räd ride.mp4", "it's ü.csv", "a b.mov", "big ü.bin"]:
            with self.subTest(name=name):
                here = self.fresh()
                write(here, "new-hill", "New Hill")
                (here / AT / "new-hill" / name).write_bytes(b"x" * (to_beta.MAX_FILE_MB * 1024 * 1024 + 1 if name.startswith("big") else 9))
                with self.assertRaisesRegex(to_beta.NotSent, "don't belong"):
                    to_beta.look("new-hill", here)

    def test_a_path_with_a_quote_is_read_as_it_is(self) -> None:
        """Windows has no such file name, so the tree is made by hand."""
        here = self.fresh()
        blob = newest.git("hash-object", "-w", "--stdin", root=here, data=b"x")
        tree = newest.git("mktree", "-z", root=here, data=f'100644 blob {blob}\ta"b\tü.csv\0'.encode())
        top = newest.git("mktree", "-z", root=here, data=f"040000 tree {tree}\tsite\0".encode())
        assert list(to_beta._files(here, top, "site")) == ['site/a"b\tü.csv']

    def test_files_of_a_new_kind_and_all_about_his_sources_are_shown(self) -> None:
        here = self.fresh()
        write(here, "new-hill", "New Hill")
        d = here / AT / "new-hill"
        for f in ("IMG_2034.jpg", "racebox-ride.json", "terrain_p7.bin"):
            (d / f).write_text("{}")
        write(here, "old-hill", "Old Hill")
        (here / AT / "old-hill" / "terrain_p0.bin").write_text("x")
        git(here, "add", f"{AT}/old-hill")
        git(here, "commit", "-qm", "ground")
        git(here, "push", "-q", "origin", f"HEAD:refs/heads/{to_beta.SIDE_BRANCH}")
        (d / "source" / "sources.json").write_text(json.dumps({"sources": [{"id": "a", "kind": "video", "name": "Ride", "filmed_by": "Somebody", "local": "GX01.mp4", "note": "from the gate"}, {"id": "b", "kind": "laser", "name": "Scan"}]}))
        seen = to_beta.look("new-hill", here)
        assert seen["extra"] == ["IMG_2034.jpg", "racebox-ride.json", "source/sources.json"]
        assert seen["sources"] == ["Ride (made by: Somebody; file name: GX01.mp4; note: from the gate)"]

    def test_a_private_name_stops_it(self) -> None:
        for text in ["with zorblat quux", "ZORBLAT-QUUX", "zorblatquux", "W\\u00fcllner", "wüllner's"]:
            with self.subTest(text=text):
                here = self.fresh()
                write(here, "new-hill", "New Hill")
                (here / AT / "new-hill" / "lamps.json").write_text(f'{{"a": "{text}"}}', encoding="utf-8")
                with self.assertRaisesRegex(to_beta.NotSent, "private list.*lamps.json") as e:
                    to_beta.look("new-hill", here)
                assert "orblat" not in str(e.exception).lower()

    def test_a_private_name_in_the_address_or_the_list_of_levels_stops_it(self) -> None:
        here = self.fresh()
        write(here, "zorblat-quux-1", "New Hill")
        with self.assertRaisesRegex(to_beta.NotSent, "address"):
            to_beta.look("zorblat-quux-1", here)
        write(here, "new-hill", "New Hill")
        cat = here / AT / "catalog.json"
        rows = json.loads(cat.read_text())
        rows["tracks"][-1]["by"] = "Zorblat Quux"
        cat.write_text(json.dumps(rows))
        with self.assertRaisesRegex(to_beta.NotSent, "list of levels"):
            to_beta.look("new-hill", here)

    def test_without_the_private_list_nothing_is_sent(self) -> None:
        for text in [None, "", "# only a remark\n"]:
            with self.subTest(text=text):
                here = self.fresh()
                write(here, "new-hill", "New Hill")
                p = to_beta.private_file()
                p.unlink()
                if text is not None:
                    p.write_text(text)
                with self.assertRaisesRegex(to_beta.NotSent, "missing"):
                    to_beta.look("new-hill", here)

    def test_names_of_strangers_call_nobody(self) -> None:
        here = self.fresh()
        write(here, "new-hill", "@some`body fixes #12")
        hub = Hub()
        to_beta.send("new-hill", to_beta.look("new-hill", here)["tree"], here, hub)
        create = next(a for a in hub.asked if a[:2] == ("pr", "create"))
        assert create[create.index("--title") + 1] == "Ready for review: level somebody fixes 12"
        body = create[create.index("--body") + 1]
        assert body.count("`@somebody fixes #12`") == body.count("@somebody") > 1
        git(here, "fetch", "-q", "origin", "level/new-hill")
        assert "@" not in git(here, "log", "-1", "--format=%B", "FETCH_HEAD")

    def test_what_changed_since_he_looked_is_not_sent(self) -> None:
        here = self.fresh()
        write(here, "new-hill", "New Hill")
        tree = to_beta.look("new-hill", here)["tree"]
        write(here, "new-hill", "New Hill", b"other")
        with self.assertRaisesRegex(to_beta.NotSent, "changed since"):
            to_beta.send("new-hill", tree, here, Hub())

    def test_a_level_changed_on_beta_meanwhile_is_not_undone(self) -> None:
        here = self.fresh()
        tmp_path = self.tmp
        there = tmp_path / "there"
        git(tmp_path, "clone", "-q", "-b", to_beta.SIDE_BRANCH, str(tmp_path / "far.git"), str(there))
        write(there, "old-hill", "Old Hill", b"theirs")
        git(there, "-c", "user.name=T", "-c", "user.email=t@example.com", "commit", "-qam", "tool change")
        git(there, "push", "-q")
        write(here, "old-hill", "Old Hill", b"mine")
        with self.assertRaisesRegex(to_beta.NotSent, "undo that"):
            to_beta.look("old-hill", here)

    def test_an_old_tool_is_noticed(self) -> None:
        here = self.fresh()
        assert newest.behind(here)["behind"] == 0
        (here / "tools" / "tracks").mkdir(parents=True)
        (here / "tools" / "tracks" / "x.py").write_text("1")
        git(here, "add", "tools")
        git(here, "commit", "-qm", "A better builder")
        git(here, "push", "-q", "origin", f"HEAD:refs/heads/{to_beta.SIDE_BRANCH}")
        git(here, "reset", "-q", "--hard", "HEAD~1")
        assert newest.behind(here) == {"behind": 1, "what": ["A better builder"], "checked": True}


if __name__ == "__main__":
    unittest.main()
