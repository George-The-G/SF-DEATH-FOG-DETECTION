"""Tests for tools/tracks/batch.py: many levels built one after another, each checked by itself. No network and no map packages."""
from __future__ import annotations

import json
import sys
import tempfile
import threading
import tomllib
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools" / "tracks"))
import batch  # noqa: E402
import levels  # noqa: E402
import sources  # noqa: E402

DOWN = [[0, 100, 0], [50, 101, 0], [500, 20, 0]]


def write_level(d: Path, poly=DOWN, source="USGS NAIP Plus", **meta) -> None:
    d.mkdir(parents=True, exist_ok=True)
    (d / "routes.json").write_text(json.dumps({"routes": [{"id": "r", "length": 500, "drop": 80, "pushed_m": 0, "poly": poly}]}))
    (d / "meta.json").write_text(json.dumps({"id": d.name, "ground_albedo": {"source": source}, **meta}))


class Rules(unittest.TestCase):
    def test_only_a_descent_passes(self):
        self.assertEqual(batch.descent_faults(DOWN), [])
        self.assertIn("Swap", batch.descent_faults(DOWN[::-1])[0])
        self.assertIn("above its start", batch.descent_faults([[0, 50, 0], [50, 60, 0], [500, 10, 0]])[0])
        self.assertIn("0.1 km before the finish", batch.descent_faults([[0, 50, 0], [300, 10, 0], [400, 20, 0]])[0])

    def test_reasons_are_plain(self):
        self.assertIn("United States", batch.reason("Traceback (most recent call last):\n  x\nRuntimeError: USGS has no aerial photo here\n"))
        self.assertEqual(batch.reason("tools.tracks.x.Refused: It ends 5 m above its start.\n"), "It ends 5 m above its start.")
        self.assertEqual(batch.reason("__main__.Refused: It climbs.\n"), "It climbs.")
        self.assertEqual(batch.reason("KeyError: 'x'\n"), "KeyError: 'x'")
        self.assertTrue(batch.reason(""))

    def test_online_is_written_once(self):
        text = '# a\n[track]\nid = "x"\n\n[[route]]\nid = "r"\n'
        on = batch.spec_online(batch.spec_online(text, True), True)
        self.assertIs(tomllib.loads(on)["track"]["online"], True)
        off = batch.spec_online(on, False)
        self.assertIs(tomllib.loads(off)["track"]["online"], False)
        self.assertEqual(off.count("online"), 1)
        self.assertEqual(levels.spec_text(tomllib.loads(off)).count("online = false"), 1, "and kept when the level is saved")

    def test_online_of_a_level(self):
        with tempfile.TemporaryDirectory() as t:
            t = Path(t)
            write_level(t / "hill")
            spec = levels.spec_path("hill", t)
            spec.parent.mkdir()
            spec.write_text('[track]\nid = "hill"\n')
            self.assertFalse(batch.is_online("hill", t))
            batch.set_online("hill", True, tracks_dir=t)
            self.assertTrue(batch.is_online("hill", t))
            self.assertTrue(tomllib.loads(spec.read_text())["track"]["online"])
            with self.assertRaises(ValueError):
                batch.set_online("../hill", True, tracks_dir=t)

    def test_every_level_there_is_may_be_published(self):
        cat = json.loads((batch.TRACKS_DIR / "catalog.json").read_text(encoding="utf-8"))["tracks"]
        for t in cat:
            meta = json.loads((batch.TRACKS_DIR / t["id"] / "meta.json").read_text(encoding="utf-8"))
            self.assertEqual(batch.level_faults(batch.TRACKS_DIR / t["id"]), [], t["id"])
            self.assertIs(t["online"], meta.get("online") is True, t["id"])
            spec = levels.spec_path(t["id"])
            self.assertIs(tomllib.loads(spec.read_text(encoding="utf-8"))["track"].get("online") is True, t["online"], t["id"])


class OneLevel(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.dir = Path(tmp.name)
        self.addCleanup(setattr, batch, "REPO_ROOT", batch.REPO_ROOT)
        batch.REPO_ROOT = self.dir / "repo"  # its lock and kept levels

    def build(self, run, **k):
        return batch.build_level("[track]\nnew = 1\n", "hill", lidar=False, tracks_dir=self.dir / "tracks", raw=self.dir / "raw", run=run, **k)

    def test_a_good_one_stays(self):
        self.build(lambda *a: write_level(self.dir / "tracks" / "hill") or 0)
        self.assertEqual(sorted(p.name for p in (self.dir / "tracks" / "hill").iterdir()), ["meta.json", "routes.json", "source"])
        self.assertEqual({s["kind"] for s in sources.read(self.dir / "tracks" / "hill")["sources"]}, {"elevation", "map", "aerial", "plants"})
        self.assertFalse((self.dir / "repo" / "artifacts" / "levels_before" / "hill").exists())

    def test_a_failed_new_one_leaves_nothing(self):
        for run in (lambda s, l, f, log: write_level(self.dir / "tracks" / "hill") or log.write_text("ValueError: no\n") and 1, lambda *a: write_level(self.dir / "tracks" / "hill", DOWN[::-1]) or 0,
                    lambda *a: write_level(self.dir / "tracks" / "hill", source="Esri") or 0):
            with self.assertRaises(RuntimeError):
                self.build(run)
            self.assertFalse((self.dir / "tracks" / "hill").exists())

    def test_a_silent_server_is_asked_once_more(self):
        tries = []

        def run(s, l, f, log):
            tries.append(1)
            write_level(self.dir / "tracks" / "hill")
            log.write_text("TimeoutError: The read operation timed out\n")
            return 1 if len(tries) < 2 else 0
        self.build(run, pause=0)
        self.assertEqual(len(tries), 2)
        with self.assertRaisesRegex(RuntimeError, "did not answer"):
            self.build(lambda s, l, f, log: log.write_text("TimeoutError: timed out\n") and 1, pause=0)
        self.assertEqual(len(tries), 2)

    def test_a_failed_rebuild_brings_the_old_one_back(self):
        write_level(self.dir / "tracks" / "hill", online=True)
        spec = levels.spec_path("hill", self.dir / "tracks")
        spec.parent.mkdir()
        spec.write_text("old")

        def said_meanwhile(*a):
            sources.write(self.dir / "tracks" / "hill", {"sources": [{"id": "a", "kind": "video"}]})
            return write_level(self.dir / "tracks" / "hill", DOWN[::-1]) or 0
        with self.assertRaises(RuntimeError):
            self.build(said_meanwhile, force=True)
        self.assertTrue(batch.is_online("hill", self.dir / "tracks"))
        self.assertEqual(spec.read_text(), "old")
        self.assertEqual(sources.read(self.dir / "tracks" / "hill")["sources"][0]["id"], "a")

    def test_a_build_cut_off_is_undone(self):
        write_level(self.dir / "tracks" / "hill", online=True)
        kept = batch._kept(self.dir / "tracks" / "hill")
        for live_folder in (True, False):  # cut off while building, or while undoing it
            write_level(kept, online=True)
            batch._aside(self.dir / "tracks" / "hill")
            if live_folder:
                write_level(self.dir / "tracks" / "hill")
                (self.dir / "tracks" / "hill" / batch.BUILDING).touch()
            batch.recover(self.dir / "tracks")
            self.assertTrue(batch.is_online("hill", self.dir / "tracks"))
            self.assertFalse((self.dir / "tracks" / "hill" / batch.BUILDING).exists())

    @unittest.skipUnless(sys.platform == "win32", "only Windows keeps open files in place")
    def test_a_file_in_use_loses_nothing(self):
        write_level(self.dir / "tracks" / "hill", online=True)
        (self.dir / "raw").mkdir()
        held = []

        def run(*a):
            held.append(open(self.dir / "tracks" / "hill" / "meta.json"))
            return write_level(self.dir / "tracks" / "hill", DOWN[::-1]) or 0
        with self.assertRaises(PermissionError):
            self.build(run, force=True)
        held[0].close()
        batch.recover(self.dir / "tracks")
        self.assertTrue(batch.is_online("hill", self.dir / "tracks"))

    def test_one_build_at_a_time(self):
        with batch.only_builder(), self.assertRaisesRegex(RuntimeError, "Another level"):
            self.build(lambda *a: 0)

    def test_the_batch_waits_for_another_build(self):
        with batch.only_builder():
            t = threading.Thread(target=lambda: self.build(lambda *a: write_level(self.dir / "tracks" / "hill") or 0, wait=True))
            t.start()
            t.join(0.3)
            self.assertTrue(t.is_alive())
        t.join(10)
        self.assertTrue((self.dir / "tracks" / "hill" / "meta.json").exists())


class Many(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.dir = Path(tmp.name)

    def batch(self, build, tests=lambda: []):
        def made(j):
            say = build(j)
            write_level(self.dir / j["id"])
            return say
        b = batch.Batch(self.dir / "list.json", build=made, tests=tests, finish=lambda: None, tracks_dir=self.dir)
        for i in ("one", "two", "three"):
            b.add(i, i.title(), "spec", True)
        return b

    def run_all(self, b):
        b.start()
        b.thread.join(20)
        return {j["id"]: (j["state"], j["say"]) for j in b.jobs}

    def test_a_failure_does_not_stop_the_rest(self):
        def build(j):
            if j["id"] == "two":
                raise RuntimeError("It ends above its start.")
            return "1.0 mi"
        out = self.run_all(self.batch(build))
        self.assertEqual([out[i][0] for i in ("one", "two", "three")], ["ready", "failed", "ready"])
        self.assertEqual(out["two"][1], "It ends above its start.")
        self.assertEqual({j["id"]: j["state"] for j in batch.Batch(self.dir / "list.json", tracks_dir=self.dir).jobs}, {i: q[0] for i, q in out.items()})

    def test_a_level_the_game_cannot_play_is_taken_out(self):
        out = self.run_all(self.batch(lambda j: "ok", lambda: ["two: every run ends at a row of cars"] if (self.dir / "two").exists() else []))
        self.assertEqual([out[i][0] for i in ("one", "two", "three")], ["ready", "failed", "ready"])
        self.assertFalse((self.dir / "two").exists())

    def test_a_failure_nobody_is_blamed_for_holds_all_back(self):
        answers = [["a race stays a race"], []]
        b = self.batch(lambda j: "ok", lambda: answers.pop(0))
        self.assertEqual({q[0] for q in self.run_all(b).values()}, {"built"})
        self.assertIn("Do not publish", b.problem)
        self.assertEqual({q[0] for q in self.run_all(b).values()}, {"ready"})
        self.assertEqual(b.problem, "")

    def test_the_list(self):
        b = self.batch(lambda j: "ok")
        b.add("one", "One", "spec", False)
        self.assertEqual([j["id"] for j in b.jobs], ["two", "three", "one"])
        b.remove("two")
        self.run_all(b)
        with self.assertRaisesRegex(ValueError, "already a level"):
            b.add("one", "One", "spec", False)
        with self.assertRaisesRegex(ValueError, "no road waiting"):
            b.start()


if __name__ == "__main__":
    unittest.main()
