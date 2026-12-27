#!/usr/bin/env python3
"""Standard local preview server and headless Playwright verifier for site/v3/.

Replaces ad-hoc viewer_scripts/ screenshot runners with a single deterministic CLI.

Usage:
    python tools/preview.py --serve [--port 8130]
    python tools/preview.py --check ["?beta=1&night=2026-10-01"] [--phone] [--out artifacts/preview]
"""
from __future__ import annotations

import argparse
import json
import sys
import threading
from functools import lru_cache, partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parent.parent
V3_DIR = ROOT / "site" / "v3"


def _main_v3_dir() -> Path | None:
    """When running inside `_worktrees/wt_*`, return the parent checkout's `site/v3/` for live-data fallback."""
    if ROOT.parent.name == "_worktrees":
        cand = ROOT.parent.parent / "site" / "v3"
        if cand.exists():
            return cand
    return None


@lru_cache(maxsize=1)
def _batch():
    """The one list of roads to build (tools/tracks/batch.py)."""
    sys.path.insert(0, str(ROOT / "tools" / "tracks"))
    from batch import Batch

    return Batch()


class WorktreeFallbackHandler(SimpleHTTPRequestHandler):
    """Static file handler that falls back to the main checkout's `site/v3/` for gitignored live assets and handles local Overworld APIs."""

    fallback_dir: Path | None = None
    quiet: bool = False
    enable_api: bool = False

    def log_message(self, fmt, *args):
        if not self.quiet:
            super().log_message(fmt, *args)

    def _send_json(self, code: int, payload: dict) -> None:
        raw = json.dumps(payload).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(raw)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(raw)

    def do_GET(self):
        path = self.path.split("?", 1)[0]
        if self.enable_api and path == "/api/catalog":
            sys.path.insert(0, str(ROOT / "tools" / "tracks"))
            from catalog import build_catalog

            tracks_dir = V3_DIR / "game" / "tracks"
            tracks_dir.mkdir(parents=True, exist_ok=True)
            self._send_json(200, build_catalog(tracks_dir))
            return
        if self.enable_api and path == "/api/batch":
            self._send_json(200, _batch().view())
            return
        super().do_GET()

    def do_POST(self):
        path = self.path.split("?", 1)[0]
        if not self.enable_api or path not in ("/api/build-track", "/api/update-track", "/api/delete-track", "/api/batch", "/api/online"):
            self._send_json(404, {"ok": False, "error": "Not found"})
            return
        # any website could otherwise post here while the preview runs: JSON makes the browser ask first, and the page must be a local one
        host = urlsplit(self.headers.get("Origin") or "http://localhost").hostname
        if host not in ("localhost", "127.0.0.1", "::1") or "application/json" not in (self.headers.get("Content-Type") or ""):
            self._send_json(403, {"ok": False, "error": "Only from this computer's own page"})
            return
        try:
            import re
            import shutil

            n = int(self.headers.get("Content-Length", "0"))
            body = json.loads(self.rfile.read(n).decode("utf-8"))
            sys.path.insert(0, str(ROOT))
            sys.path.insert(0, str(ROOT / "tools" / "tracks"))
            from batch import build_level, is_online, not_building, only_builder, set_online, write_catalog
            from catalog import dynamic_spec, slugify_track_id, validate_waypoints, write_dynamic_spec
            from microclimate.paths import data_dir

            tracks_dir = V3_DIR / "game" / "tracks"
            raw_tracks = Path(data_dir()) / "raw" / "tracks"

            if path == "/api/batch":
                batch, act, tid = _batch(), body.get("do"), str(body.get("id") or "")
                if act == "add":
                    pts = validate_waypoints(body.get("waypoints", []))
                    name = str(body.get("name") or "").strip()[:80] or "Custom Hill"
                    batch.add(slugify_track_id(name, pts), name, [f"{a:.5f},{b:.5f}" for a, b in pts], bool(body.get("lidar")))
                elif act in ("remove", "retry"):
                    getattr(batch, act)(tid)
                elif act == "start":
                    batch.start()
                else:
                    raise ValueError("Unknown step")
                self._send_json(200, batch.view())
                return

            if path == "/api/online":
                set_online(str(body.get("id") or ""), body.get("online") is True)
                write_catalog()
                self._send_json(200, {"ok": True})
                return

            if path == "/api/delete-track":
                tid = str(body.get("id") or "").strip()
                if not re.fullmatch(r"[a-z0-9][a-z0-9-]{1,63}", tid):
                    raise ValueError("Invalid track id")
                if (ROOT / "tracks" / f"{tid}.toml").exists():
                    raise ValueError("Cannot delete built-in curated track")
                with only_builder():
                    if (tracks_dir / tid).is_dir():
                        shutil.rmtree(tracks_dir / tid)
                    (raw_tracks / f"{tid}.toml").unlink(missing_ok=True)
                    _batch().remove(tid)
                    write_catalog()
                self._send_json(200, {"ok": True, "deleted": tid})
                return

            if path == "/api/update-track":
                tid = str(body.get("id") or "").strip()
                if not re.fullmatch(r"[a-z0-9][a-z0-9-]{1,63}", tid):
                    raise ValueError("Invalid track id")
                tdir = tracks_dir / tid
                if not (tdir / "meta.json").is_dir() and not (tdir / "meta.json").exists():
                    raise ValueError(f"Track {tid} not found")
                name = re.sub(r'["\\\r\n]+', " ", str(body.get("name") or tid)).strip()[:80] or tid
                toml_p = raw_tracks / f"{tid}.toml"
                old_wps = None
                for cand_toml in (toml_p, ROOT / "tracks" / f"{tid}.toml"):
                    if cand_toml.exists():
                        import tomllib
                        sp = tomllib.loads(cand_toml.read_text(encoding="utf-8"))
                        old_wps = (sp.get("route") or [{}])[0].get("waypoints")
                        if old_wps:
                            break
                new_raw = body.get("waypoints")
                pts = validate_waypoints(new_raw) if new_raw else None
                wps_changed = bool(pts and (not old_wps or [f"{a:.5f},{b:.5f}" for a, b in pts] != [f"{float(x.split(',')[0]):.5f},{float(x.split(',')[1]):.5f}" for x in old_wps]))

                if not wps_changed and not body.get("rebuild"):
                    # Fast in-place rename across meta.json, routes.json, and .toml
                    not_building(tid)
                    meta = json.loads((tdir / "meta.json").read_text(encoding="utf-8"))
                    meta["name"] = name
                    if meta.get("routes"):
                        meta["routes"][0]["name"] = name
                    (tdir / "meta.json").write_text(json.dumps(meta, indent=1), encoding="utf-8")
                    rp = tdir / "routes.json"
                    if rp.exists():
                        rj = json.loads(rp.read_text(encoding="utf-8"))
                        if rj.get("routes"):
                            rj["routes"][0]["name"] = name
                        rp.write_text(json.dumps(rj, separators=(",", ":")), encoding="utf-8")
                    if pts:
                        write_dynamic_spec(toml_p, track_id=tid, name=name, waypoints=pts, has_ocean=bool(body.get("ocean")), online=is_online(tid))
                    elif toml_p.exists() and old_wps:
                        write_dynamic_spec(toml_p, track_id=tid, name=name, waypoints=validate_waypoints(old_wps), has_ocean=bool(meta.get("has_ocean")), online=is_online(tid))
                    write_catalog()
                    self._send_json(200, {"ok": True, "status": "ready", "id": tid, "renamed": True})
                    return

                # Waypoints changed or rebuild requested: rebuild in-place with same id (force frame/cache refresh)
                if not pts:
                    pts = validate_waypoints(old_wps or [])
                build_level(dynamic_spec(track_id=tid, name=name, waypoints=pts, has_ocean=bool(body.get("ocean")), online=is_online(tid)), tid, lidar=bool(body.get("lidar")), force=True)
                write_catalog()
                self._send_json(200, {"ok": True, "status": "ready", "id": tid})
                return

            pts = validate_waypoints(body.get("waypoints", []))
            name = str(body.get("name") or "Custom Hill").strip() or "Custom Hill"
            tid = slugify_track_id(name, pts)
            if not (tracks_dir / tid / "meta.json").exists():
                build_level(dynamic_spec(track_id=tid, name=name, waypoints=pts, has_ocean=bool(body.get("ocean"))), tid, lidar=bool(body.get("lidar")))
            write_catalog()
            self._send_json(200, {"ok": True, "status": "ready", "id": tid})
        except Exception as ex:
            self._send_json(400, {"ok": False, "error": str(ex)})

    def translate_path(self, path: str) -> str:
        primary = Path(super().translate_path(path))
        if not primary.exists() and self.fallback_dir is not None:
            rel = path.split("?", 1)[0].split("#", 1)[0].lstrip("/")
            if rel.startswith(("live/", "live_beta/", "replay/")):
                alt = self.fallback_dir / rel
                if alt.exists():
                    return str(alt)
        return str(primary)


def _make_handler(directory: Path, *, quiet: bool = False, enable_api: bool = False):
    fallback = _main_v3_dir() if directory.resolve() == V3_DIR.resolve() else None
    is_quiet = quiet
    api_on = enable_api

    class _BoundHandler(WorktreeFallbackHandler):
        fallback_dir = fallback
        quiet = is_quiet
        enable_api = api_on

    return partial(_BoundHandler, directory=str(directory))


def start_server(port: int = 0, directory: Path | None = None) -> tuple[ThreadingHTTPServer, int]:
    """Start a background HTTP server serving `site/v3/` (or `directory`) and return (server, bound_port)."""
    target = directory or V3_DIR
    srv = ThreadingHTTPServer(("127.0.0.1", port), _make_handler(target, quiet=True))
    bound_port = srv.server_address[1]
    t = threading.Thread(target=srv.serve_forever, daemon=True)
    t.start()
    return srv, bound_port


def run_check(query: str, out_dir: Path, phone: bool = False, wait_ms: int = 3500) -> int:
    """Render `site/v3/` with the given query string in headless Edge, save screenshot, and report console/page errors."""
    from playwright.sync_api import sync_playwright

    out_dir.mkdir(parents=True, exist_ok=True)
    srv, port = start_server(0)
    q = query if query.startswith("?") or not query else f"?{query}"
    url = f"http://127.0.0.1:{port}/{q}"
    errors: list[dict] = []
    kind = "phone" if phone else "desktop"
    shot_path = out_dir / f"preview_{kind}.png"

    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(
                channel="msedge",
                args=["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"],
            )
            viewport = {"width": 390, "height": 844} if phone else {"width": 1440, "height": 900}
            ctx = browser.new_context(
                viewport=viewport,
                device_scale_factor=2 if phone else 1,
                has_touch=phone,
                is_mobile=phone,
            )
            page = ctx.new_page()
            page.on(
                "console",
                lambda m: errors.append({"type": m.type, "text": m.text[:250]})
                if m.type == "error" and "bus" not in m.text.lower() and "ERR_FAILED" not in m.text
                else None,
            )
            page.on("pageerror", lambda e: errors.append({"type": "pageerror", "text": str(e)[:300]}))
            page.goto(url, wait_until="load")
            page.wait_for_function("window.__ready", timeout=120000)
            page.wait_for_timeout(wait_ms)
            page.screenshot(path=str(shot_path))
            browser.close()
    finally:
        srv.shutdown()

    summary = {"url": url, "kind": kind, "screenshot": str(shot_path), "errors": errors, "ok": len(errors) == 0}
    print(json.dumps(summary, indent=2))
    return 0 if summary["ok"] else 1


def main(argv: list[str]) -> int:
    parser = argparse.ArgumentParser(description="Serve or headless-verify site/v3/ locally.")
    parser.add_argument("--serve", action="store_true", help="Run a local static HTTP server on site/v3/ (or --root) until Ctrl+C.")
    parser.add_argument("--port", type=int, default=8130, help="Port for --serve (default: 8130).")
    parser.add_argument("--root", default=str(V3_DIR), help="Directory to serve with --serve (default: site/v3/).")
    parser.add_argument("--check", nargs="?", const="?beta=1&night=2026-10-01", help="Headless Playwright verification for query string.")
    parser.add_argument("--phone", action="store_true", help="Use 390x844 dsf2 mobile viewport for --check.")
    parser.add_argument("--out", default=str(ROOT / "artifacts" / "preview"), help="Output directory for --check screenshots.")
    args = parser.parse_args(argv)

    if args.serve:
        serve_dir = Path(args.root).resolve()
        srv = ThreadingHTTPServer(("127.0.0.1", args.port), _make_handler(serve_dir, quiet=False, enable_api=True))
        sys.path.insert(0, str(ROOT / "tools" / "tracks"))
        from batch import recover

        recover()
        print(f"Serving {serve_dir} at http://127.0.0.1:{args.port}/ (beta: http://127.0.0.1:{args.port}/?beta=1, overworld: http://127.0.0.1:{args.port}/overworld.html?beta=1)")
        try:
            srv.serve_forever()
        except KeyboardInterrupt:
            pass
        return 0

    query = args.check if args.check is not None else "?beta=1&night=2026-10-01"
    return run_check(query, Path(args.out), phone=args.phone)


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
