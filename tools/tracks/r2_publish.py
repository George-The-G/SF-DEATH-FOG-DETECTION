"""Build an arbitrary Overworld track and publish its compiled 1-5 MB bundle to Cloudflare R2.

Called by `.github/workflows/build-track.yml` (or locally with R2 env vars).
Never bloats git: raw DEM/LiDAR tiles live in a temp directory and are discarded after upload.
"""
from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
import tempfile
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]
sys.path[:0] = [str(REPO_ROOT), str(REPO_ROOT / "live_ci"), str(REPO_ROOT / "tools" / "tracks")]

from catalog import build_catalog, merge_catalogs_dict, slugify_track_id, validate_waypoints, write_dynamic_spec  # noqa: E402
from r2_sync import make_client, sync  # noqa: E402


def publish_track(
    *,
    name: str,
    waypoints_raw: list[str],
    track_id: str | None = None,
    lidar: bool = False,
    has_ocean: bool = False,
    r2_public_url: str = "",
) -> dict:
    """Build a track in a clean temp directory, upload compiled assets to R2 `tracks/<id>/`, and update `tracks/catalog.json`."""
    pts = validate_waypoints(waypoints_raw)
    tid = track_id or slugify_track_id(name, pts)
    r2_public_url = (r2_public_url or os.environ.get("R2_PUBLIC_URL", "")).rstrip("/")

    with tempfile.TemporaryDirectory(prefix=f"df-track-{tid}-") as tmp:
        tmp_p = Path(tmp)
        spec_path = tmp_p / f"{tid}.toml"
        out_dir = tmp_p / "out" / tid
        write_dynamic_spec(spec_path, track_id=tid, name=name, waypoints=pts, has_ocean=has_ocean)

        if lidar:
            subprocess.run(
                [sys.executable, str(REPO_ROOT / "tools" / "tracks" / "build_all.py"), str(spec_path), "--spacing", "2.4"],
                cwd=str(REPO_ROOT),
                check=True,
            )
            # build_all writes into site/v3/game/tracks/<tid> by default; copy to out_dir if needed
            built = REPO_ROOT / "site" / "v3" / "game" / "tracks" / tid
            if built.exists() and not out_dir.exists():
                import shutil
                shutil.copytree(built, out_dir)
                shutil.rmtree(built)
        else:
            subprocess.run(
                [sys.executable, str(REPO_ROOT / "tools" / "tracks" / "build_all.py"), str(spec_path), "--sd", "--out", str(out_dir)],
                cwd=str(REPO_ROOT),
                check=True,
            )

        local_cat = build_catalog(out_dir.parent, base_url=f"{r2_public_url}/tracks" if r2_public_url else "")
        client = make_client(os.environ)
        bucket = os.environ.get("R2_BUCKET", "")
        if client is None or not bucket:
            print("r2_publish: R2 secrets missing; built track locally without upload")
            return {"id": tid, "uploaded": False, "catalog": local_cat}

        sync(out_dir, f"tracks/{tid}/", client, bucket)
        existing = {"version": 1, "tracks": []}
        try:
            obj = client.get_object(Bucket=bucket, Key="tracks/catalog.json")
            existing = json.loads(obj["Body"].read().decode("utf-8"))
        except Exception:
            pass
        merged = merge_catalogs_dict(existing, local_cat)
        client.put_object(
            Bucket=bucket,
            Key="tracks/catalog.json",
            Body=json.dumps(merged, indent=1).encode("utf-8"),
            ContentType="application/json",
            CacheControl="public, max-age=60",
        )
        return {"id": tid, "uploaded": True, "tracks": len(merged["tracks"])}


def main(argv: list[str] | None = None) -> int:
    """CLI entry point for building and publishing a single Overworld track to R2."""
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--name", required=True)
    ap.add_argument("--waypoints", nargs="+", required=True)
    ap.add_argument("--id", default=None)
    ap.add_argument("--lidar", action="store_true")
    ap.add_argument("--ocean", action="store_true")
    args = ap.parse_args(argv)
    res = publish_track(name=args.name, waypoints_raw=args.waypoints, track_id=args.id, lidar=args.lidar, has_ocean=args.ocean)
    print(json.dumps(res, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
