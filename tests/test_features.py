"""tools/tracks/features.py: an improvement made for one place must reach every place, and every build says what it got."""
import gzip
import json
import re
import struct
import unittest
from pathlib import Path

from tools.tracks import features

ROOT = Path(__file__).resolve().parents[1]
TRACKS = ROOT / "site/v3/game/tracks"
HOW = "Add it to tools/tracks/features.py: a step in STEPS that makes it on every road, or a line in CITY that says why not yet."


class OnePipeline(unittest.TestCase):
    def test_every_file_of_san_francisco_is_known(self):
        """A new kind of file for the city alone fails here until somebody says how other places get the same."""
        read = set()
        for p in (ROOT / "site/v3/city").glob("*.js"):  # every file of the city's code: a list may move to a file of its own
            read |= set(re.findall(r"\b([A-Z][A-Z0-9_]*_BYTES|BYTES)\b", p.read_text(encoding="utf-8")))
        self.assertIn("TREES_BYTES", read)
        new = {k.removesuffix("_BYTES") for k in read} - set(features.CITY)
        self.assertEqual(new, set(), f"San Francisco has something no other place gets. {HOW}")
        ids = {s.id for s in features.STEPS}
        for k, v in features.CITY.items():
            self.assertTrue(v in ids or re.match(r"(base|open|only): \w", v), f"{k}: {v}")

    def test_every_file_a_level_can_have_is_made_by_a_step(self):
        """What the game reads for a level (world/index.js) is made by the generator, on every road."""
        js = (ROOT / "site/v3/game/world/index.js").read_text(encoding="utf-8")
        keys = set(re.findall(r"\b(?:text|picture)\('(\w+)'", js)) | set(re.findall(r"dir \+ m\.(\w+)\)", js))
        self.assertGreater(len(keys), 7)
        self.assertEqual(keys - {s.key for s in features.STEPS}, set(), f"The game reads a file of a level that no step makes. {HOW}")

    def test_steps_exist_and_are_told_apart(self):
        for s in features.STEPS:
            mod, fn = s.run.split(":")
            self.assertIn(f"\ndef {fn}(", (ROOT / "tools/tracks" / f"{mod}.py").read_text(encoding="utf-8"), s.id)
        for k in ("id", "key", "file", "name"):
            self.assertEqual(len({getattr(s, k) for s in features.STEPS}), len(features.STEPS), k)

    def test_no_road_is_named_in_the_generator(self):
        """One generator, no exceptions for single roads: no level's id in its code (its comments and texts may name one)."""
        ids = [p.name for p in TRACKS.iterdir() if p.is_dir()]
        for p in sorted((ROOT / "tools/tracks").glob("*.py")):
            code = re.sub(r'"""[\s\S]*?"""|#.*|help="[^"]*"', "", p.read_text(encoding="utf-8"))
            for i in ids:
                self.assertNotIn(i, code, p.name)


class Report(unittest.TestCase):
    def setUp(self):
        import tempfile

        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.dir = Path(tmp.name)
        self.level, self.lidar = self.dir / "road", self.dir / "raw" / "road_lidar"
        self.level.mkdir()
        self.lidar.mkdir(parents=True)
        files = {"edge": {"curbs": [[0, 1, 0, 30, 15]], "posts": [[0, 1, 5]] * 3, "turnouts": []}, "fences": {"by_rule": True, "fences": [["wire", 0, 1, 0, 40, 2.8], ["gate", 0, 1, 50, 54, 3, 10]]}, "barriers": []}
        for k, v in files.items():
            (self.level / f"{k}.json").write_text(json.dumps(v))
        (self.level / "brush.bin").write_bytes(gzip.compress(struct.pack("<4sIIff", b"DFB1", 1, 1200, 64, 0.1)))
        (self.level / "meta.json").write_text(json.dumps({"id": "road"}))
        (self.level / "roads.json").write_text(json.dumps({**{k: f"{k}.json" for k in files}, "brush": "brush.bin"}))

    def rows(self, photos=None, **kw):
        if photos is not None:
            (self.dir / "raw/road_photos.json").write_text(json.dumps([{}] * photos))
        features.write_report(self.level, self.lidar, **kw)
        return {r["id"]: r for r in features.read_report(self.level)}

    def test_measured_ruled_and_missing_are_told_apart(self):
        r = self.rows(photos=5)
        self.assertEqual((r["edge"]["real"], r["edge"]["rule"]), ("30 m of curb", "3 marker posts"))
        self.assertEqual((r["fences"]["real"], r["fences"]["rule"]), ("1 gate", "40 m of fence"))
        self.assertEqual(r["brush"]["real"], "1,200 bushes")
        self.assertEqual(r["barriers"]["missing"], "None found here")
        self.assertNotIn("missing", r["edge"])
        self.assertEqual(features.in_short(self.level), "")

    def test_no_photos_and_photos_that_could_not_be_read_differ(self):
        self.assertIn("could not be read", self.rows()["edge"]["missing"])
        self.assertIn("No street photos", self.rows(photos=0)["edge"]["missing"])
        self.assertIn("curbs, marker posts and turnouts", features.in_short(self.level))

    def test_a_source_too_poor_to_tell_is_not_nothing_found(self):
        r = self.rows(said={"humps": [f"humps: {features.UNSURE}too few points", "humps: 0 measured"]})["humps"]
        self.assertEqual((r["missing"], r["said"]), ("Cannot tell: too few points", "humps: 0 measured"))
        self.assertIn("speed humps", features.in_short(self.level))

    def test_a_build_without_the_survey_says_so(self):
        (self.level / "surface.json").write_text(json.dumps({"v": 1, "streets": {"0": [[0, 1195, "dirt"], [1195, 1300, "bad"]]}}))
        (self.level / "roads.json").write_text(json.dumps({"surface": "surface.json"}))
        r = self.rows(skipped="Built without the laser survey")
        self.assertEqual(r.pop("surface")["real"], "1.2 km of dirt, 105 m of bad pavement", "that step needs no survey")
        self.assertEqual({q for q, v in r.items() if "Built without" in v["missing"]}, {s.id for s in features.STEPS if s.laser})

    def test_a_step_newer_than_the_build_asks_for_a_new_one(self):
        self.rows()
        p = self.level / features.REPORT
        d = json.loads(p.read_text())
        p.write_text(json.dumps({**d, "steps": d["steps"][:-1]}))
        self.assertIn("anew", features.read_report(self.level)[-1]["missing"])


def test_lane_paint_tells_measured_lines_from_a_road_nobody_could_look_at(tmp_path):
    f, tell = tmp_path / "paint.json", next(s for s in features.STEPS if s.id == "paint").tell
    for lines, words in ([[0, 100, 0, 1]], "100 m with edge lines"), ([[0, 100, 2, 0]], "100 m of center line"), ([[0, 100, 0, 0]], "seen to have no lines"), ([[0, 100, -1, -1]], ""):
        f.write_text(json.dumps({"0": lines}))
        assert tell(f) == (words, "")
