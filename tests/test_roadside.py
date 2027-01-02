"""tools/tracks/roadside.py: every step runs on every land, and a rebuilt level starts clean."""
import json
import unittest

try:
    import pytest

    from tools.tracks import features, roadside
except ImportError as e:  # the release check has neither pytest nor the map packages
    raise unittest.SkipTest(f"needs pytest and the map packages: {e}") from e

STEPS = ("sidewalks", "driveways", "near", "color", "roofs", "barriers", "brush", "power", "overhead", "edge", "paint", "fences", "surface", "humps", "signs", "lamps", "course")


@pytest.fixture
def level(tmp_path, monkeypatch):
    """A level with an older build's roadside in it, and steps that only note their names."""
    ran = []
    monkeypatch.setattr(features.Step, "add", lambda step: lambda lv, pts, *, log: ran.append(step.id))
    lv = tmp_path / "road"
    lv.mkdir()
    (lv / "roads.json").write_text(json.dumps({"streets": [], **roadside.FILES}))
    for f in (q.file for q in features.STEPS):
        (lv / f).write_bytes(b"old")

    def build(style, **kw):
        (lv / "meta.json").write_text(json.dumps({"id": "road", "near_color": {}, "biome": {"under": {"style": style}}}))
        return roadside.add_roadside(lv, tmp_path, log=lambda m: None, **kw)
    return lv, build, ran


@pytest.mark.parametrize("style", ["california_dry", "redwood_forest", "coastal_moist", None])
def test_every_land_gets_every_step_in_order(level, style):
    lv, build, ran = level
    assert build(style) and ran == list(STEPS)


def test_without_the_survey_an_offline_build_keeps_the_coarse_ground(level):
    lv, build, ran = level
    assert not build("california_dry", download=False) and ran == ["sidewalks", "driveways", "surface", "humps", "signs", "lamps", "course"], "those need no survey"
    assert sorted(f.name for f in lv.iterdir()) == ["meta.json", "roads.json", "source"]
    assert json.loads((lv / "roads.json").read_text()) == {"streets": []}
    assert "near_color" not in json.loads((lv / "meta.json").read_text())
