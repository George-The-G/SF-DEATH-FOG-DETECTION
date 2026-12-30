"""live_ci/stamp_version.py: the viewer's scripts and styles get a content-hash address (cache-busting)."""
import json
import os
import re
import shutil
import sys
import tempfile
import unittest
from unittest import mock

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, "..")
sys.path.insert(0, os.path.join(ROOT, "live_ci"))
import stamp_version  # noqa: E402


class TestStamp(unittest.TestCase):
    def setUp(self):
        self.d = tempfile.mkdtemp()
        self.v3 = os.path.join(self.d, "v3")
        shutil.copytree(os.path.join(ROOT, "site", "v3"), self.v3, ignore=lambda d, names: [n for n in names if os.path.basename(d) == "v3" and n in ("data", "live", "live_beta", "replay", "replay_mock", "tools")])

    def tearDown(self):
        shutil.rmtree(self.d, ignore_errors=True)

    def read(self, name):
        with open(os.path.join(self.v3, name), encoding="utf-8") as f:
            return f.read()

    def test_every_script_and_style_is_stamped(self):
        v = stamp_version.stamp(self.v3)
        idx, app, bx = self.read("index.html"), self.read("app.js"), self.read("beta_ui.js")
        for ref in ('href="style.css?v=%s"', 'href="ui/tokens.css?v=%s"', 'href="ui/bare.css?v=%s"', 'src="app.js?v=%s"', 'src="about.js?v=%s"'):
            self.assertIn(ref % v, idx)
        for m in ("fog", "city/join", "icons", "beta_ui"):
            self.assertIn("'./%s.js?v=%s'" % (m, v), app)
        self.assertIn("new URL('beta_ui.css?v=%s'" % v, bx)
        self.assertNotIn("'./fog.js'", app)

    def test_version_file_names_the_stamp_and_the_commit(self):
        with mock.patch.dict(os.environ, {"DEATHFOG_COMMIT": "cc01bec4c979dcd2ce92 2026-12-23T10:07:47+00:00"}):
            v = stamp_version.stamp(self.v3)
        self.assertEqual(json.loads(self.read("version.json")), {"version": v, "commit": "cc01bec4c9", "changed": "2026-12-23T10:07:47+00:00"})
        with mock.patch.dict(os.environ, {"DEATHFOG_COMMIT": ""}):
            self.assertEqual(stamp_version.stamp(self.v3), v)      # version.json itself does not change the version

    def test_the_whole_game_is_stamped_with_one_address_per_file(self):
        v = stamp_version.stamp(self.v3)
        self.assertIn('src="game/main.js?v=%s"' % v, self.read("game.html"))
        self.assertIn("'../../sky.js?v=%s'" % v, self.read("game/render/sky.js"))
        self.assertIn("'game/data/roads.bin?v=%s'" % v, self.read("game/world/roads.js"))
        for n in ("terrain_potrero", "terrain_ggh"):      # the map and the game must ask for the same address, or both fetch it
            self.assertIn("'game/data/%s.bin?v=%s'" % (n, v), self.read("city/ground.js"))
            self.assertIn('"%s.bin?v=%s"' % (n, v), self.read("game/data/roads.json"))
        json.loads(self.read("game/data/roads.json"))
        bare = re.compile(r"""(?:from|import\()\s*['"]\.{1,2}/[^'"?]+['"]|['"]game/data/[^'"?]+['"]""")
        for n in stamp_version.files(self.v3):
            if n.endswith(".js"):
                self.assertIsNone(bare.search(self.read(n)), n)

    def test_a_change_deep_in_the_game_changes_the_version(self):
        v1 = stamp_version.stamp(self.v3)
        with open(os.path.join(self.v3, "game", "data", "roads.json"), "a", encoding="utf-8") as f:
            f.write("\n")
        v2 = stamp_version.stamp(self.v3)
        self.assertNotEqual(v1, v2)
        self.assertNotIn(v1, self.read("game/world/roads.js"))

    def test_webgpu_is_stamped_but_not_asked_for_ahead(self):
        v1 = stamp_version.stamp(self.v3)
        self.assertIn('src="gpu/map.js?v=%s"' % v1, self.read("game.html"))
        self.assertIn("'./bridge.js?v=%s'" % v1, self.read("gpu/renderer.js"))
        self.assertIn("new URL(me.src).search", self.read("gpu/map.js"))      # three.js gets the version map.js came with
        code = json.loads(self.read("game/tracks/files.json"))["code"]
        self.assertEqual([c for c in code if c.startswith("gpu/")], ["gpu/index.js?v=" + v1])
        self.assertIn(r"if (!window.__gpu || !/\/three@/.test(u))", self.read("game.html"))      # a page with WebGPU has a three.js of its own
        with open(os.path.join(self.v3, "gpu", "wgsl.js"), "a", encoding="utf-8") as f:
            f.write("\n// changed\n")
        self.assertNotEqual(stamp_version.stamp(self.v3), v1)

    def test_idempotent_and_follows_content(self):
        v1 = stamp_version.stamp(self.v3)
        before = {n: self.read(n) for n in ("index.html", "app.js", "beta_ui.js")}
        self.assertEqual(stamp_version.stamp(self.v3), v1)
        self.assertEqual(before, {n: self.read(n) for n in before})
        with open(os.path.join(self.v3, "fog.js"), "a", encoding="utf-8") as f:
            f.write("\n// changed\n")
        v2 = stamp_version.stamp(self.v3)
        self.assertNotEqual(v1, v2)
        self.assertIn("'./fog.js?v=%s'" % v2, self.read("app.js"))
        self.assertNotIn(v1, self.read("app.js"))

    def test_a_level_names_its_files_and_scripts_ahead(self):
        v = stamp_version.stamp(self.v3)
        have, page = json.loads(self.read("game/tracks/files.json")), self.read("game.html")
        self.assertEqual(have["v"], v)
        self.assertIn("game/main.js?v=" + v, have["code"])
        self.assertTrue(any(c.startswith("https://") and c.endswith("three.module.js") for c in have["code"]))
        for deep in ("game/world/near.js", "game/modes/run.js", "clouds/anywhere.js", "held.js"):      # also those that wire.js names
            self.assertIn("%s?v=%s" % (deep, v), page)
        self.assertNotIn("game/stubs/", page)
        for level, names in have["roads"].items():
            self.assertIn("meta.json", names, level)
            self.assertNotIn("preview.jpg", names)
            for n, (size, _) in names.items():
                self.assertEqual(os.path.getsize(os.path.join(self.v3, "game", "tracks", level, n)), size)
        self.assertEqual(stamp_version.stamp(self.v3), v)
        self.assertEqual(self.read("game.html"), page)

    def test_repository_files_are_unstamped(self):
        for n in ("index.html", "app.js", "beta_ui.js"):
            with open(os.path.join(ROOT, "site", "v3", n), encoding="utf-8") as f:
                self.assertNotIn("?v=", f.read().replace("'?v=' +", ""), n)


if __name__ == "__main__":
    unittest.main()
