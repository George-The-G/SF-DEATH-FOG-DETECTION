"""tools/tracks/roadside.py: which steps run on which land, and a rebuilt level starts clean."""
import json
import unittest

try:
    import pytest

    from tools.tracks import roadside
except ImportError as e:  # the release check has neither pytest nor the map packages
    raise unittest.SkipTest(f"needs pytest and the map packages: {e}") from e

STEPS = ("add_near_ground", "add_near_color", "add_barriers", "add_brush", "add_power", "add_overhead", "add_paint", "add_edge")


@pytest.fixture
def level(tmp_path, monkeypatch):
    """A level with an older build's roadside in it, and steps that only note their names."""
    ran = []
    for s in STEPS:
        monkeypatch.setattr(roadside, s, lambda lv, pts, *, log, s=s: ran.append(s))
    lv = tmp_path / "road"
    lv.mkdir()
    (lv / "roads.json").write_text(json.dumps({"streets": [], **roadside.FILES}))
    for f in (*roadside.FILES.values(), roadside.COLOR):
        (lv / f).write_bytes(b"old")

    def build(style, **kw):
        (lv / "meta.json").write_text(json.dumps({"id": "road", "near_color": {}, "biome": {"under": {"style": style}}}))
        return roadside.add_roadside(lv, tmp_path, log=lambda m: None, **kw)
    return lv, build, ran


def test_dry_hills_get_every_step_in_order(level):
    lv, build, ran = level
    assert build("california_dry") and ran == list(STEPS)


@pytest.mark.parametrize("style", ["redwood_forest", "coastal_moist", None])
def test_other_land_goes_without_brush(level, style):
    lv, build, ran = level
    assert build(style) and ran == ["add_near_ground", "add_near_color", "add_barriers", "add_power", "add_overhead", "add_paint", "add_edge"]


def test_without_the_survey_an_offline_build_keeps_the_coarse_ground(level):
    lv, build, ran = level
    assert not build("california_dry", download=False) and not ran
    assert sorted(f.name for f in lv.iterdir()) == ["meta.json", "roads.json"]
    assert json.loads((lv / "roads.json").read_text()) == {"streets": []}
    assert "near_color" not in json.loads((lv / "meta.json").read_text())
