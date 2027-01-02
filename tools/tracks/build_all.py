"""One-command generalized AAA track generator (unified pipeline for both SD maps and HD LiDAR).

Runs the exact same road shaping (scale-aware Catmull-Rom spline, turn-adaptive smoothing,
hairpin relief, biharmonic banking), pressed multi-resolution terrain + 50 km vista DEM,
corridor-weighted biome/iNaturalist classification, aerial albedo, and parametric `LTT4` `stand.bin`
regardless of whether the elevation & canopy source is SD (DEM + Meta 1 m CHM + LANDFIRE) or HD (USGS 3DEP LiDAR):

  SD mode (`--sd`, global, ~15 s):
    1. DEM + OSM + LANDFIRE EVT/CH/CC/CBH + Meta 1 m CHM + iNaturalist + Aerial RGB fetch
    2. Scale-aware road shaping + terrain + 50 km vista (`build_track.py`)
    3. Ground albedo + corridor-weighted biome + iNaturalist report (`biome.py`)
    4. Parametric LTT4 `stand.bin` foliage synthesis (`foliage.py`)

  HD LiDAR mode (default, US 3DEP EPT):
    1. DEM + OSM + LANDFIRE + NAIP + iNaturalist + USGS 3DEP EPT LiDAR fetch
    2. Offline LiDAR compression + bare-earth `ground.npz` + `city.bin` + `trees.bin` (`lidar.py`)
    3. Final scale-aware road shaping & terrain using 5 m LiDAR bare-earth ground (`build_track.py`)
    4. Ground albedo + corridor-weighted biome + iNaturalist report (`biome.py`)
    5. Pre-computed parametric LTT4 `stand.bin` (`node tools/tracks/build_stand.mjs`)
    6. No plant over the road (`node tools/tracks/clear_road.mjs`): the build fails when one still touches it
    7. What the full survey shows within 30 to 60 m of the road (`roadside.py`): measured ground, color, walls, brush, poles and wires

Supports `--fetch-only` (network phase) and `--offline` (local sandbox build phase).
"""
from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
import threading
import time
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from microclimate.paths import data_dir  # noqa: E402
from tools.tracks.biome import build_biome  # noqa: E402
from tools.tracks.build_track import build_track, compute_frame, load_track_spec  # noqa: E402
from tools.tracks.foliage import synthesize_foliage  # noqa: E402
from tools.tracks.levels import TRACKS_DIR, descent_faults  # noqa: E402
from tools.tracks.lidar import GROUND_CELL, WOODS_SPACING, compress_track_lidar, fetch_corridor_lidar  # noqa: E402
from tools.tracks.roadside import add_roadside, clear, run_steps  # noqa: E402
from tools.tracks.stops import add_stops  # noqa: E402


class Refused(Exception):
    """This road does not become a level; the message says why."""


STEPS = ("Finding the road and its heights", "Fetching plants and air photos", "Fetching the laser scan", "Working out trees and houses", "Shaping the road and the ground",
         "Planting the trees", "Adding walls, wires, sidewalks and driveways", "Choosing places for checkpoints")  # as the page shows them, in this order; batch.py reads them from the log
STEPS_SD = (*STEPS[:2], *STEPS[4:])


def _say(steps: tuple[str, ...], name: str) -> None:
    """Tell the page which step begins."""
    print(f"[step] {steps.index(name) + 1}/{len(steps)} {name}", flush=True)


def _end_with(pid: int) -> None:
    """Stop this build when the server that started it is gone; it would go on writing into a folder that the next server puts back."""
    def watch() -> None:
        if sys.platform == "win32":
            import ctypes
            k = ctypes.windll.kernel32
            k.OpenProcess.restype, k.WaitForSingleObject.argtypes = ctypes.c_void_p, [ctypes.c_void_p, ctypes.c_uint32]
            h = k.OpenProcess(0x00100000, False, pid)  # SYNCHRONIZE
            if h:
                k.WaitForSingleObject(h, 0xFFFFFFFF)
        else:
            while os.getppid() == pid:
                time.sleep(1)
        os._exit(1)

    threading.Thread(target=watch, daemon=True).start()


def _frame_changed(track_dir: Path, spec: dict) -> bool:
    """Return True if track_dir's existing meta.json does not match the spec's UTM origin/dimensions or route count."""
    meta_p = track_dir / "meta.json"
    if not meta_p.exists():
        return True
    try:
        meta = json.loads(meta_p.read_text(encoding="utf-8"))
        fr = compute_frame(spec)
        if (
            abs(float(meta.get("x0", -1e9)) - float(fr["x0"])) > 1.0
            or abs(float(meta.get("y0", -1e9)) - float(fr["y0"])) > 1.0
            or int(meta.get("nx", -1)) != int(fr["nx"])
            or int(meta.get("ny", -1)) != int(fr["ny"])
        ):
            return True
        old_ids = [r.get("id") for r in (meta.get("routes") or [])]
        new_ids = [r.get("id") for r in spec.get("routes", [])]
        return old_ids != new_ids
    except Exception:
        return True


def _purge_stale_outputs(track_dir: Path, lidar_dir: Path) -> None:
    """Remove frame-bound compiled outputs & stale LiDAR ground/traits while keeping reusable EPSG:3857 EPT .laz tiles."""
    for fn in ("city.bin", "trees.bin", "stand.bin", "laser.json", "preview.jpg"):
        (track_dir / fn).unlink(missing_ok=True)
    for p in track_dir.glob("terrain_p*.bin"):
        p.unlink(missing_ok=True)
    for fn in ("ground.npz", "tree_traits.bin"):
        (lidar_dir / fn).unlink(missing_ok=True)


def _check_descent(track_dir: Path) -> None:
    """Gravity first: stop before the long part of the build when the road is no descent."""
    faults = descent_faults(json.loads((track_dir / "routes.json").read_text(encoding="utf-8"))["routes"][0]["poly"])
    if faults:
        raise Refused(" ".join(faults))


def _clear_road(track_dir: Path) -> None:
    """Keep the trees of a built level off its road; raises CalledProcessError when one still touches it."""
    subprocess.run(["node", str(REPO_ROOT / "tools" / "tracks" / "clear_road.mjs"), str(track_dir)], check=True)


def _first_stops(tid: str, track_dir: Path) -> None:
    """Checkpoints for a level that was built for the first time. Later builds keep those it has, also if somebody took them all away. A level is as good without, so this never stops a build."""
    if track_dir.resolve() != (TRACKS_DIR / tid).resolve():
        return
    try:
        print("\n".join(f"[{tid}] checkpoints: {m}" for m in add_stops(tid)), flush=True)
    except (OSError, ValueError, KeyError, subprocess.CalledProcessError) as e:
        print(f"[{tid}] no checkpoints: {e}", flush=True)


def main(argv: list[str] | None = None) -> int:
    """Run all fetch and/or offline build stages for one or more track specs (SD or HD LiDAR)."""
    ap = argparse.ArgumentParser(description="Build complete AAA skate track(s) from .toml spec(s) using SD maps or HD LiDAR.")
    ap.add_argument("specs", nargs="+", help="Path(s) to track .toml spec file(s)")
    ap.add_argument("--sd", action="store_true", help="Use fast global SD source (DEM + Meta 1m CHM + LANDFIRE + iNat) instead of HD LiDAR")
    ap.add_argument("--out", type=Path, default=None, help="Override output directory (single-spec builds)")
    ap.add_argument("--force", action="store_true", help="Force overwrite existing foliage/rasters and refresh track frame")
    ap.add_argument("--fetch-only", action="store_true", help="Only download inputs (DEM, OSM, LANDFIRE, NAIP, iNat, and CHM or LiDAR)")
    ap.add_argument("--offline", action="store_true", help="Run all offline compression/build stages from cached data")
    ap.add_argument("--workers", type=int, default=8, help="Parallel workers for LiDAR compression")
    ap.add_argument("--spacing", type=float, default=WOODS_SPACING, help="Metres between laser points in the wooded corridor")
    ap.add_argument("--maxdepth", type=int, default=None, help="EPT depth for the wooded corridor, instead of --spacing")
    ap.add_argument("--building-depth", type=int, default=None, help="EPT max depth for building squares")
    ap.add_argument("--solid-over", type=float, default=400.0, help="Tapered solid residual threshold")
    args = ap.parse_args(argv)
    if os.environ.get("DEATHFOG_SERVER"):
        _end_with(int(os.environ["DEATHFOG_SERVER"]))

    do_fetch = not args.offline
    do_build = not args.fetch_only
    raw_tracks = Path(data_dir()) / "raw" / "tracks"

    for sp in args.specs:
        t0 = time.time()
        spec_path = Path(sp)
        spec = load_track_spec(spec_path)
        tid = spec["track"]["id"]
        track_dir = args.out if (args.out is not None and len(args.specs) == 1) else (REPO_ROOT / "site" / "v3" / "game" / "tracks" / tid)
        lidar_dir = raw_tracks / f"{tid}_lidar"
        osm_path = raw_tracks / f"{tid}_osm.json"
        mode_tag = "SD" if args.sd else "HD LiDAR"
        changed = _frame_changed(track_dir, spec) or args.force
        first = not (track_dir / "source" / "report.json").exists()  # written at the end of every build
        print(f"\n================ [{tid}] {spec['track']['name']} ({mode_tag}) ================", flush=True)

        if args.sd:
            if changed and do_build:
                _purge_stale_outputs(track_dir, lidar_dir)
            if do_fetch:
                _say(STEPS_SD, STEPS[0])
                build_track(spec, out_dir=track_dir, fetch_only=True, download_dem=True, force_osm=changed)
                if do_build:
                    build_track(spec, out_dir=track_dir, download_dem=False, use_lidar_ground=False)
                    _check_descent(track_dir)
                _say(STEPS_SD, STEPS[1])
                build_biome(spec_path, track_dir=track_dir, fetch_only=True, force=changed)
                synthesize_foliage(spec_path, track_dir=track_dir, fetch_only=True, force=changed)
            if do_build:
                _say(STEPS_SD, STEPS[4])
                if not do_fetch:
                    build_track(spec, out_dir=track_dir, download_dem=False, use_lidar_ground=False)
                build_biome(spec_path, track_dir=track_dir, fetch_only=False)
                _say(STEPS_SD, STEPS[5])
                synthesize_foliage(spec_path, track_dir=track_dir, offline=True, force=True)
                clear(track_dir)
                _say(STEPS_SD, STEPS[6])
                run_steps(track_dir, lidar_dir, skipped="Built without the laser survey", log=lambda m: print(f"[{tid}] {m}", flush=True))
                if (track_dir / "stand.bin").exists():
                    _clear_road(track_dir)
                _say(STEPS_SD, STEPS[7])
                if first:
                    _first_stops(tid, track_dir)
                print(f"[{tid}] COMPLETE ({mode_tag}) in {time.time() - t0:.1f}s -> {track_dir}", flush=True)
            continue

        # HD LiDAR mode: always establish current spec's exact frame & routes BEFORE LiDAR fetch/compression
        if changed:
            _purge_stale_outputs(track_dir, lidar_dir)
        if do_fetch:
            _say(STEPS, STEPS[0])
            build_track(spec, out_dir=track_dir, fetch_only=True, download_dem=True, force_osm=changed)
            # Always write fresh meta.json + routes.json for the current spec before corridor_squares() runs
            build_track(spec, out_dir=track_dir, download_dem=False, use_lidar_ground=False)
            _check_descent(track_dir)
            _say(STEPS, STEPS[1])
            build_biome(spec_path, track_dir=track_dir, fetch_only=True, force=changed)
            _say(STEPS, STEPS[2])
            fetch_corridor_lidar(
                track_dir,
                lidar_dir,
                spacing_m=args.spacing,
                maxdepth=args.maxdepth,
                building_depth=args.building_depth,
                osm_path=osm_path,
                workers=max(12, args.workers),
            )
            if not do_build:  # keeps the points on and beside the road for a later --offline build
                build_track(spec, out_dir=track_dir, download_dem=False)

        if do_build:
            # 1. Ensure meta.json & routes.json match the current spec (without reading any stale ground.npz)
            if _frame_changed(track_dir, spec) or not (track_dir / "routes.json").exists():
                build_track(spec, out_dir=track_dir, download_dem=False, use_lidar_ground=False)
            _say(STEPS, STEPS[3])
            compress_track_lidar(
                track_dir,
                lidar_dir,
                osm_path=osm_path,
                fit_buildings=True,
                fit_solids=True,
                solid_over=args.solid_over,
                ground_cell=GROUND_CELL,
                workers=args.workers,
            )
            _say(STEPS, STEPS[4])
            # 2. Rebuild roads & terrain using the newly aligned 5 m LiDAR bare-earth ground
            build_track(spec, out_dir=track_dir, download_dem=False, use_lidar_ground=True, download_survey=do_fetch)
            # 3. Export ground_albedo.jpg & merge corridor-weighted biome summary into meta.json
            build_biome(spec_path, track_dir=track_dir, fetch_only=False)
            _say(STEPS, STEPS[5])
            # 4. Pre-compute LTT4 parametric stand.bin via Node
            traits_file = lidar_dir / "tree_traits.bin"
            cmd = ["node", str(REPO_ROOT / "tools" / "tracks" / "build_stand.mjs"), tid, str(traits_file), str(track_dir)]
            subprocess.run(cmd, check=True)
            # 5. Take every plant off the road
            _clear_road(track_dir)
            _say(STEPS, STEPS[6])
            # 6. What the full survey shows beside the road: ground, color, walls, brush, poles and wires
            add_roadside(track_dir, lidar_dir, download=do_fetch, log=lambda m: print(f"[{tid}] {m}", flush=True))
            _say(STEPS, STEPS[7])
            if first:
                _first_stops(tid, track_dir)
            print(f"[{tid}] COMPLETE ({mode_tag}) in {time.time() - t0:.1f}s -> {track_dir}", flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
