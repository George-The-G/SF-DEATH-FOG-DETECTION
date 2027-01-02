"""Unit tests for the generalized California track pipeline (DEM tile math, UTM zone, DFT2 encoding, BLD1 packing)."""
from __future__ import annotations

import json
import struct
import sys
import unittest
from pathlib import Path

try:
    import numpy as np
    from shapely.geometry import Polygon
    import PIL  # noqa: F401  (tools/tracks/catalog.py)
    import pyproj  # noqa: F401  (tools/tracks)
except ImportError as e:  # the map packages are not installed everywhere the tests run
    raise unittest.SkipTest(f"needs the map packages: {e}") from e

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT / "tools" / "game"), str(ROOT / "tools" / "tracks")]

import build_track  # noqa: E402
from build_roads import press_terrain, ribbon_samples, write_terrain  # noqa: E402
from catalog import build_catalog, merge_catalogs_dict, slugify_track_id, validate_waypoints, write_dynamic_spec  # noqa: E402
from dem import needed_tiles, terrarium_decode, tile_name, utm_epsg  # noqa: E402
from osm import pack_scene_buildings  # noqa: E402


def test_utm_epsg_across_california():
    """Auto UTM picks EPSG:32610 west of -120 deg (SF, Mt Hamilton, Big Sur) and EPSG:32611 east (LA, Whitney)."""
    assert utm_epsg(37.77, -122.42) == 32610
    assert utm_epsg(37.34, -121.64) == 32610
    assert utm_epsg(34.05, -118.24) == 32611
    assert utm_epsg(36.58, -118.29) == 32611


def test_usgs_tile_names_and_multi_tile_bbox():
    """USGS 3DEP 1-degree tiles follow NW-corner naming and span degree crossings cleanly."""
    assert tile_name(37.3414, -121.6429) == "n38w122"
    assert tile_name(37.7749, -122.4194) == "n38w123"
    assert needed_tiles((37.32, -121.85, 37.39, -121.62)) == ["n38w122"]
    assert needed_tiles((36.95, -122.05, 37.05, -121.95)) == ["n37w122", "n37w123", "n38w122", "n38w123"]


def test_write_terrain_dft1_and_dft2(tmp_path):
    """write_terrain preserves DFT1 within +-300 m and automatically switches to DFT2 for high mountain elevations."""
    low = np.array([[10.0, 25.5], [12.25, 80.0]], dtype=np.float64)
    p1 = tmp_path / "low.bin"
    write_terrain(p1, low, 0.0, -20.0, 20.0)
    b1 = p1.read_bytes()
    assert b1[:4] == b"DFT1"

    high = np.array([[45.0, 620.5], [480.25, 1335.4]], dtype=np.float64)
    p2 = tmp_path / "high.bin"
    write_terrain(p2, high, 0.0, -20.0, 20.0)
    b2 = p2.read_bytes()
    assert b2[:4] == b"DFT2"
    magic, nx, nz, x0, z0, cell, y_base, y_scale = struct.unpack_from("<4sIIfffff", b2, 0)
    assert (magic, nx, nz, x0, z0, cell) == (b"DFT2", 2, 2, 0.0, -20.0, 20.0)
    d = np.frombuffer(b2, "<i2", offset=32).reshape(nz, nx)
    rec = np.zeros((nz, nx))
    first = 0
    for j in range(nz):
        first += int(d[j, 0])
        v = first
        rec[j, 0] = y_base + v * y_scale
        for i in range(1, nx):
            v += int(d[j, i])
            rec[j, i] = y_base + v * y_scale
    assert np.allclose(rec, high, atol=0.02)


def test_pack_scene_buildings_empty_and_large_span():
    """pack_scene_buildings emits a valid BLD1 header when empty and scales xy_q for tracks wider than 19.5 km."""
    empty_blob, empty_stats = pack_scene_buildings(np.array([], dtype=object), np.zeros(0), lambda x, z: np.zeros_like(x))
    assert empty_blob[:4] == b"BLD1" and len(empty_blob) == 28
    assert empty_stats["boxes"] == 0 and empty_stats["polygons"] == 0

    # Building at x = 25,000 m (> 19.5 km default uint16 limit at 0.3 m)
    poly = Polygon([(25000, -500), (25020, -500), (25020, -515), (25000, -515), (25000, -500)])
    blob, stats = pack_scene_buildings(np.array([poly], dtype=object), np.array([12.0]), lambda x, z: np.full_like(x, 1280.0))
    assert blob[:4] == b"BLD1"
    assert stats["boxes"] == 1
    assert stats["xy_q"] > 0.3


def test_terrarium_decode_and_catalog_helpers(tmp_path):
    """Terrarium RGB elevation decodes cleanly and Overworld catalog/waypoint validators enforce safe bounds."""
    rgb = np.array([[[128, 0, 0], [145, 69, 0]]], dtype=np.uint8)
    elev = terrarium_decode(rgb)
    assert abs(float(elev[0, 0]) - 0.0) < 0.01
    assert abs(float(elev[0, 1]) - 4421.0) < 0.01

    pts = validate_waypoints(["46.5287,10.4532", "46.5400,10.4200"])
    tid = slugify_track_id("Stelvio Pass!", pts)
    assert tid.startswith("stelvio-pass-")
    spec_p = write_dynamic_spec(tmp_path / f"{tid}.toml", track_id=tid, name="Stelvio Pass", waypoints=pts)
    assert "46.52870,10.45320" in spec_p.read_text(encoding="utf-8")

    # Reject spans > 45 km or < 150 m
    import pytest
    with pytest.raises(ValueError):
        validate_waypoints(["37.0000,-122.0000", "38.5000,-122.0000"])
    with pytest.raises(ValueError):
        validate_waypoints(["37.0000,-122.0000", "37.0001,-122.0001"])

    tracks_dir = ROOT / "site" / "v3" / "game" / "tracks"
    cat = build_catalog(tracks_dir)
    ids = {t["id"] for t in cat["tracks"]}
    assert "mt-hamilton" in ids
    mh = next(t for t in cat["tracks"] if t["id"] == "mt-hamilton")
    assert mh["start_ll"] and mh["end_ll"] and len(mh["path_ll"]) >= 10
    merged = merge_catalogs_dict(cat, {"tracks": [{"id": tid, "name": "Stelvio Pass", "routes": []}]})
    assert tid in {t["id"] for t in merged["tracks"]}


def test_sd_foliage_quadkeys_inat_and_ltt4_pack():
    """Meta CHM quadkeys, iNaturalist redwood signal parsing, and pure-Python LTT4 stand packing work cleanly."""
    from biome import KINDS, parse_inat_signals
    from foliage import LTT4_MAGIC, needed_chm_quadkeys, pack_stand_ltt4

    assert "redwood" in KINDS
    qks = needed_chm_quadkeys((37.13, -122.20, 37.16, -122.15))
    assert qks == ["023010232"]

    sig = parse_inat_signals({"species": [
        {"count": 39, "scientific": "Sequoia sempervirens", "common": "coast redwood"},
        {"count": 18, "scientific": "Arbutus menziesii", "common": "Pacific madrone"},
    ]})
    assert sig["redwood"] == 39 and sig["madrone_tanoak"] == 18 and len(sig["top"]) == 2

    blob = pack_stand_ltt4(
        np.array([100.5, 220.25], dtype=np.float32),
        np.array([450.2, 310.8], dtype=np.float32),
        np.array([-500.0, -750.5], dtype=np.float32),
        np.array([42.0, 18.5], dtype=np.float32),
        np.array([5.2, 3.4], dtype=np.float32),
        np.array([KINDS.index("redwood"), KINDS.index("conifer")], dtype=np.uint8),
        np.array([1, 1], dtype=np.uint8),
        np.array([3, 2], dtype=np.uint8),
        np.array([0.38, 0.20], dtype=np.float32),
        np.array([0.35, 0.45], dtype=np.float32),
        np.array([[38, 72, 42], [44, 78, 48]], dtype=np.uint8),
    )
    magic, n = struct.unpack_from("<II", blob, 0)
    assert magic == LTT4_MAGIC and n == 2 and len(blob) == 24 + 2 * 14


def test_multitile_dem_ignores_misaligned_lidar_ground(tmp_path):
    """MultiTileDEM rejects a stale LiDAR ground.npz whose UTM origin does not match the current track frame."""
    import rasterio
    from rasterio.transform import from_origin
    from dem import MultiTileDEM

    tif = tmp_path / "dem.tif"
    arr = np.full((16, 16), 900.0, dtype=np.float32)
    with rasterio.open(
        tif, "w", driver="GTiff", height=16, width=16, count=1, dtype="float32",
        crs="EPSG:4326", transform=from_origin(-121.70, 37.38, 0.01, 0.01),
    ) as ds:
        ds.write(arr, 1)
    stale_gnd = tmp_path / "ground.npz"
    np.savez_compressed(
        stale_gnd,
        x0=np.float64(0.0), y0=np.float64(0.0), cell=np.float64(5.0),
        utm_x0=np.float64(600000.0), utm_y0=np.float64(4120000.0), epsg=np.int32(32610),
        z=np.full((40, 40), 45.0, dtype=np.float32),
    )
    dem_bad = MultiTileDEM([tif], (37.31, -121.68, 37.36, -121.62), 32610, 616300.0, 4129980.0, lidar_ground=stale_gnd)
    assert dem_bad._lidar is None
    dem_ok = MultiTileDEM([tif], (37.31, -121.68, 37.36, -121.62), 32610, 600000.0, 4120000.0, lidar_ground=stale_gnd)
    assert dem_ok._lidar is not None


def test_ground_is_kept_under_a_bridge_but_not_pulled_up_to_it():
    """A mapped bridge has no street samples of its own: the ground is only held below its deck, a creek under it stays, and streets are met as without it."""
    def street(x0, x1, flags):
        x = np.linspace(x0, x1, 9)
        return {"flags": flags, "a": x0, "b": x1, "hw": 3.5, "pts": np.column_stack([x, np.full(9, 104.0), np.full(9, 50.0), np.zeros(9)])}

    edges, nodes = [street(20, 80, 0), street(120, 180, 1)], {}
    P, B = ribbon_samples(edges, nodes, {}), ribbon_samples(edges, nodes, {}, bridges=True)
    assert P[:, 0].max() < 90 and B[:, 0].min() > 110

    hump, creek = np.full((21, 21), 50.5), np.full((21, 21), 44.0)
    at = lambda f: f[9:12, 13:17]  # the grid points around the bridge
    old, bad, _ = press_terrain(hump, 0.0, 0.0, 10.0, P)
    assert bad == 0 and at(old).max() > 50  # the fault: above the deck, and not counted
    new, bad, n = press_terrain(hump, 0.0, 0.0, 10.0, P, below=B)
    assert bad == 0 and n == len(P) + len(B) and at(new)[1].max() < 50
    assert at(new).min() > 50 - 0.15 - 1e-6  # and dug no deeper than that
    assert np.array_equal(new[:, :10], old[:, :10])
    low, bad, _ = press_terrain(creek, 0.0, 0.0, 10.0, P, below=B)
    assert bad == 0 and np.array_equal(at(low), at(creek))


def test_no_level_has_settings_of_its_own(tmp_path):
    """George, 2026-12-28: one generator for the levels, no hand-made exceptions. A level's file says which road it is, nothing else."""
    import tomllib

    import pytest
    from build_track import DEFAULT_DRESSING, DEFAULT_SHAPING, DEFAULT_TRACK, load_track_spec

    files = sorted((ROOT / "site" / "v3" / "game" / "tracks").glob("*/source/level.toml"))
    assert files
    fresh = write_dynamic_spec(tmp_path / "x.toml", track_id="x", name="X", waypoints=[(37.0, -122.0), (37.01, -122.01)])
    for f in [*files, fresh]:
        spec = load_track_spec(f)
        assert spec["shaping"] == DEFAULT_SHAPING and spec["dressing"] == DEFAULT_DRESSING
        assert {k: spec["track"][k] for k in DEFAULT_TRACK if k != "has_ocean"} == {k: v for k, v in DEFAULT_TRACK.items() if k != "has_ocean"}
    for f in files:  # and what is built is that
        assert tomllib.loads(f.read_text(encoding="utf-8"))["track"]["id"] == f.parents[1].name
        meta = json.loads((f.parents[1] / "meta.json").read_text(encoding="utf-8"))
        assert (meta["shaping"], meta["dressing"], meta["cell_m"]) == (DEFAULT_SHAPING, DEFAULT_DRESSING, DEFAULT_TRACK["terrain_cell_m"]), f"{f.parents[1].name}: built with other settings"
    for extra in ("[shaping]\nmax_grade = 0.2\n", "[dressing]\nlamps = true\n"):
        fresh.write_text(fresh.read_text(encoding="utf-8") + extra, encoding="utf-8")
        with pytest.raises(ValueError, match="no settings of its own"):
            load_track_spec(fresh)


def test_only_the_tiles_of_the_last_fetch_are_used(tmp_path):
    """A finer build's tiles, left in the folder, gave Metcalf half as many trees again."""
    import pytest

    from tools.tracks.lidar import compress_track_lidar

    lid, trk = tmp_path / "lidar", tmp_path / "track"
    (lid / "tiles").mkdir(parents=True), trk.mkdir()
    (lid / "tiles" / "9-0-0-0.laz").write_bytes(b"left over")
    for p, d in ((trk / "meta.json", {"crs": "EPSG:32610", "x0": 0, "y0": 0}), (trk / "routes.json", {"routes": [{"poly": [[0, 0, 0], [9, 0, 9]]}]}), (lid / "source.json", {"name": "x"}), (lid / "ept.json", {"bounds": [0, 0, 0, 1, 1, 1]}), (lid / "nodes.json", {"1-0-0-0": 5})):
        p.write_text(json.dumps(d), encoding="utf-8")
    with pytest.raises(FileNotFoundError, match="listed in"):
        compress_track_lidar(trk, lid, workers=1, log=lambda *_: None)


def test_a_level_remembers_its_first_zero_point(tmp_path):
    """Saved rides from before clips named their zero point count from the first one, however often the level is built again."""
    meta = tmp_path / "meta.json"
    assert build_track.first_zero(meta, 1000, 5000) == {}  # a new level
    meta.write_text(json.dumps({"x0": 1000.0, "y0": 5000.0}), encoding="utf-8")
    assert build_track.first_zero(meta, 1000, 5000) == {}
    moved = build_track.first_zero(meta, 600, 4600)
    assert moved == {"first_zero": [1000.0, 5000.0]}
    meta.write_text(json.dumps({"x0": 600.0, "y0": 4600.0, **moved}), encoding="utf-8")
    assert build_track.first_zero(meta, 600, 4600) == moved
    assert build_track.first_zero(meta, 200, 4200) == moved
    assert build_track.first_zero(meta, 1000, 5000) == {}


def _street(name, a, b, xy):
    return {"name": name, "a": a, "b": b, "xy": np.array(xy, dtype=float), "cls": 1, "flags": 0}


def test_a_run_does_not_start_on_a_stub_of_another_road():
    """A start snapped a few metres up a side street moves to the junction; a longer first piece, or one that goes straight on, stays."""
    pos = {0: (0, 100), 1: (0, 0), 2: (500, 0)}
    solve = lambda side, start, xy: build_track.solve_route_on_graph([_street(side, 0, 1, xy), _street("Main", 1, 2, [(0, 0), (500, 0)])], pos, [start, (400, 2)])
    north, west = [(0, 100), (0, 0)], [(-100, 0), (0, 0)]
    assert solve("Side", (1, 7), north) == ([[1, 1]], 0.0, 400.0)
    assert solve("", (1, 7), north)[0] == [[1, 1]]
    assert solve("Side", (1, 60), north) == ([[0, 1], [1, 1]], 40.0, 400.0)  # 60 m of it are part of the ride
    assert solve("Main", (1, 9), north)[0] == [[0, 1], [1, 1]]  # the same road, round a corner
    pos[0] = (-100, 0)
    assert solve("Side", (-7, 1), west)[0] == [[0, 1], [1, 1]]  # no turn


def test_a_via_point_past_the_end_keeps_the_road():
    """The last road stays in the route when the junction nearest to a point on the way lies past the end; the same behind the start."""
    pos = {0: (0, 100), 1: (0, 0), 2: (500, 0)}
    edges = [_street("Side", 0, 1, [(0, 100), (0, 0)]), _street("Main", 1, 2, [(0, 0), (500, 0)])]
    assert build_track.solve_route_on_graph(edges, pos, [(1, 80), (300, 2), (400, 2)]) == ([[0, 1], [1, 1]], 20.0, 400.0)
    assert build_track.solve_route_on_graph(edges, pos, [(100, 2), (10, 0), (400, 2)]) == ([[1, 1]], 100.0, 400.0)


def test_palms_only_where_palms_were_recorded(tmp_path, monkeypatch):
    """Slim trees on built-up land become palms near a recorded palm and nowhere else."""
    import biome

    s = object.__new__(biome.BiomeSampler)
    s.x0, s.y0, s.crs = 585000.0, 4116000.0, "EPSG:32610"
    monkeypatch.setattr(s, "family_at", lambda x, y: ["urban"] * len(x))
    monkeypatch.setattr(s, "sample_canopy_srgb", lambda x, y, r, f: np.zeros((len(x), 3)))
    x = np.concatenate([np.arange(0, 400.0, 2), np.arange(3000, 3400.0, 2)])
    n = len(x)
    lon, lat = biome.transform_coords("EPSG:32610", "EPSG:4326", [585200.0], [4116000.0])
    palms = lambda at: s.classify_trees(x, np.zeros(n), np.full(n, 12.0), np.full(n, 2.0), np.zeros(n), np.zeros(n), inat_signals=biome.parse_inat_signals({"species": [{"count": 9, "scientific": "Petasites palmatus", "common": "palmate coltsfoot"}], "palms": at}))[0] == biome.KIND_ID["palm"]
    near = palms([[lat[0], lon[0]]])
    assert near[: n // 2].sum() > 20 and not near[n // 2 :].any()
    assert not palms([]).any()

    # palms are asked for by themselves, also for a report downloaded before that; hidden and rough places do not count
    asked = []

    def get(url, **_):
        asked.append(url)
        rows = [{"location": "37.2,-122.0", "positional_accuracy": 8}, {"location": "37.2,-122.1", "obscured": True}, {"location": "37.2,-122.2", "positional_accuracy": 9000}, {"location": "37.3,-122.0"}]
        return json.dumps({"results": rows}).encode()

    monkeypatch.setattr(biome, "_http_get", get)
    old = tmp_path / "x_inat.json"
    old.write_text(json.dumps({"bbox": [37, -122, 37.1, -121.9], "species": []}))
    for _ in range(2):
        assert biome.fetch_inat_species((37, -122, 37.1, -121.9), old, log=lambda *_: None)["palms"] == [[37.2, -122.0], [37.3, -122.0]]
    assert len(asked) == 1 and "taxon_id=48867" in asked[0]


def test_the_overworld_page_writes_the_file_and_command_the_generator_takes(tmp_path, monkeypatch):
    """The page's .toml button and the command it shows (site/v3/game/tracks/registry.js) agree with dynamic_spec and build_all.py."""
    import shutil
    import subprocess

    import build_all
    import pytest

    if not shutil.which("node"):
        pytest.skip("needs node")
    ways = [(37.2081, -122.0156), (-3.000004, 100.0)]
    names = ["Montevina Road", ' Say "hi"\\\n there ', "x" * 100, "Ünïcode 🛹 " * 12, '"', ""]
    js = f"""import {{ trackSpec, buildCommand }} from {json.dumps((ROOT / "site/v3/game/tracks/registry.js").as_uri())};
console.log(JSON.stringify([{json.dumps(names)}.map((name) => trackSpec({{ id: "a-road", name, waypoints: {json.dumps(ways)} }})), [true, false].map((l) => buildCommand("a-road", l))]));"""
    out = subprocess.run(["node", "--input-type=module", "-"], input=js, capture_output=True, encoding="utf-8", check=True).stdout
    specs, commands = json.loads(out)
    for name, text in zip(names, specs):
        assert text == write_dynamic_spec(tmp_path / "y.toml", track_id="a-road", name=name, waypoints=ways).read_text(encoding="utf-8")

    at = tmp_path / "site" / "v3" / "game" / "tracks" / "a-road" / "source"
    at.mkdir(parents=True)
    (at / "level.toml").write_text(specs[0], encoding="utf-8")
    monkeypatch.chdir(tmp_path)
    seen = []

    class Enough(Exception):
        """Stops before anything is downloaded."""

    def stop(track_dir, spec):
        seen.append(spec["track"]["name"])
        raise Enough

    monkeypatch.setattr(build_all, "_frame_changed", stop)
    for command in commands:
        build, catalog = command.split("\n")
        assert (ROOT / build.split()[1]).is_file() and (ROOT / catalog.split()[1]).is_file()
        with pytest.raises(Enough):
            build_all.main(build.split()[2:])
    assert seen == ["Montevina Road"] * 2 and ["--sd" in c for c in commands] == [False, True]


def test_a_run_that_begins_where_the_asphalt_does_has_dirt_beyond_it() -> None:
    from osm import dirt_tails

    nodes = [{"type": "node", "id": i, "lat": 37.2 + i * 0.001, "lon": -122.0} for i in range(8)]  # 110 m apart, 3 = where the asphalt ends
    way = lambda i, ns, **t: {"type": "way", "id": i, "nodes": ns, "tags": {"highway": "residential", "name": "Hill Road", **t}}  # noqa: E731
    osm = {"elements": [*nodes, way(20, [0, 1, 2, 3]), way(21, [4, 3], surface="gravel"), way(22, [4, 5, 6, 7], highway="track")]}
    (tail,) = dirt_tails(osm, [(37.2031, -122.0), (37.2, -122.0)])
    assert tail["nodes"] == [3, 4, 5, 6] and tail["tags"] == {"highway": "residential", "name": "Hill Road"}
    assert not dirt_tails(osm, [(37.2015, -122.0)]), "only at the ends of a run"
    assert not dirt_tails({"elements": [*nodes, way(20, [0, 1, 2, 3])]}, [(37.203, -122.0)])


def test_a_road_somebody_knows_is_built_although_the_map_calls_it_unpaved() -> None:
    from osm import known_roads

    nodes = [{"type": "node", "id": i, "lat": 37.2 + i * 0.001, "lon": -122.0 + (i > 3) * 0.01} for i in range(8)]
    way = lambda i, ns, **t: {"type": "way", "id": i, "nodes": ns, "tags": {"highway": "unclassified", **t}}  # noqa: E731
    osm = {"elements": [*nodes, way(20, [0, 1, 2, 3], surface="unpaved"), way(21, [4, 5], surface="gravel"), way(22, [0, 6], highway="track", surface="dirt")]}
    tags = lambda o: {e["id"]: e["tags"].get("surface") for e in o["elements"] if e["type"] == "way"}  # noqa: E731
    assert tags(known_roads(osm, [{"kind": "good", "from": "37.2005,-122.0001", "to": "37.2025,-122.0"}])) == {20: None, 21: "gravel", 22: "dirt"}
    assert tags(osm)[20] == "unpaved", "the map itself stays: surface.py reads it"
    assert known_roads(osm, []) is osm and tags(known_roads(osm, [{"from": "37.3,-122.0", "to": "37.3,-122.0"}])) == tags(osm)
