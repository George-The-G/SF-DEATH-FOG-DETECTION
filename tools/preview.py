#!/usr/bin/env python3
"""Standard local preview server and headless Playwright verifier for site/v3/.

Replaces ad-hoc viewer_scripts/ screenshot runners with a single deterministic CLI.

Usage:
    python tools/preview.py --serve [--port 8130]
    python tools/preview.py --check ["?beta=1&night=2026-10-01"] [--phone] [--out artifacts/preview]
"""
from __future__ import annotations

import argparse
import contextlib
import json
import ipaddress
import re
import socket
import sys
import threading
from functools import lru_cache, partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

ROOT = Path(__file__).resolve().parent.parent
V3_DIR = ROOT / "site" / "v3"
LOCAL = ("localhost", "127.0.0.1", "::1")
NAMES = {socket.gethostname().lower(), f"{socket.gethostname().lower()}.local"}  # what this computer is called at home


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
    home: bool = False  # devices in the home network may use it too

    def parse_request(self) -> bool:
        """Nobody from outside the house gets anything, not even a picture, and with --home no website whose name was made to point here."""
        if not super().parse_request():
            return False
        if not self._at_home() or (self.home and not self._from_here()):
            self.send_error(403)
            return False
        return True

    def log_message(self, fmt, *args):
        if not self.quiet:
            super().log_message(fmt, *args)

    def end_headers(self) -> None:
        """A browser asks for every file anew (a short "not changed" if it is the same). Without this it goes on using old scripts for hours, also after a reload."""
        if not any(h.lower().startswith(b"cache-control:") for h in getattr(self, "_headers_buffer", [])):
            self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def _send_json(self, code: int, payload: dict) -> None:
        raw = json.dumps(payload).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(raw)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(raw)

    def _from_here(self) -> bool:
        """Whether the address asked for is this computer's own. A website whose name was made to point here could otherwise read what the API gives.
        With --home also by its address in the home network or its name, for a device of that network."""
        try:
            host = urlsplit(f"//{self.headers.get('Host') or ''}").hostname
        except ValueError:
            return False
        return host in LOCAL or (self.home and self._at_home() and (host in NAMES or host == self.connection.getsockname()[0]))

    def _at_home(self) -> bool:
        """Whether who asks is in this house: an address that no one on the internet has."""
        return ipaddress.ip_address(self.client_address[0]).is_private

    def _own_page(self) -> bool:
        """Whether a page of this server asks, and not another website that is open in the same browser. Browsers name the page in Origin, and no page can change that."""
        origin = self.headers.get("Origin")
        try:
            if urlsplit(f"//{self.headers.get('Host') or ''}").hostname in LOCAL:  # on this computer a tool without a page may ask too
                return urlsplit(origin or "http://localhost").hostname in LOCAL
            return bool(origin) and origin == f"http://{self.headers.get('Host')}"
        except ValueError:
            return False

    def do_GET(self):
        path = self.path.split("?", 1)[0]
        if self.enable_api and path.startswith("/api/") and not self._from_here():
            self._send_json(403, {"ok": False, "error": "Only from this computer's own page"})
            return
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
        if self.enable_api and path in ("/api/level", "/api/level-roads", "/api/level-file", "/api/level-lines"):
            q = {k: v[0] for k, v in parse_qs(urlsplit(self.path).query).items()}
            try:
                sys.path.insert(0, str(ROOT / "tools" / "tracks"))
                import city
                import level_api

                if path == "/api/level":
                    self._send_json(200, {"ok": True, **(city.view if q.get("id") == city.SF else level_api.view)(q.get("id", ""), road_id=q.get("road", ""))})
                elif path == "/api/level-lines":
                    self._send_json(200, {"ok": True, "levels": level_api.lines()})
                elif path == "/api/level-roads":
                    self._send_json(200, {"ok": True, **(city.roads if q.get("id") == city.SF else level_api.roads)(q.get("id", ""))})
                else:
                    self._send_file(level_api.file(q.get("id", ""), q.get("file", "")))
            except Exception as ex:
                self._send_json(400, {"ok": False, "error": str(ex)})
            return
        super().do_GET()

    def _send_file(self, p: Path) -> None:
        """A file of this computer, or the part of it that was asked for: a video is looked at in parts."""
        size = p.stat().st_size
        m = re.fullmatch(r"bytes=(\d+)-(\d*)", self.headers.get("Range") or "")
        a, b = (int(m[1]), min(size - 1, int(m[2] or size - 1))) if m else (0, size - 1)
        if a > b:
            self.send_error(416)
            return
        self.send_response(206 if m else 200)
        self.send_header("Content-Type", self.guess_type(str(p)))
        self.send_header("Accept-Ranges", "bytes")
        if m:
            self.send_header("Content-Range", f"bytes {a}-{b}/{size}")
        self.send_header("Content-Length", str(b - a + 1))
        self.end_headers()
        with contextlib.suppress(ConnectionError), open(p, "rb") as f:
            f.seek(a)
            left = b - a + 1
            while left > 0 and (part := f.read(min(left, 1 << 20))):
                self.wfile.write(part)
                left -= len(part)

    def do_POST(self):
        path = self.path.split("?", 1)[0]
        if not self.enable_api or path not in ("/api/build-track", "/api/delete-track", "/api/batch", "/api/online", "/api/level"):
            self._send_json(404, {"ok": False, "error": "Not found"})
            return
        # any website could otherwise post here while the preview runs: JSON makes the browser ask first, and the page must be a local one
        if not self._from_here() or not self._own_page() or "application/json" not in (self.headers.get("Content-Type") or ""):
            self._send_json(403, {"ok": False, "error": "Only from this computer's own page"})
            return
        try:
            import shutil

            n = int(self.headers.get("Content-Length", "0"))
            body = json.loads(self.rfile.read(n).decode("utf-8"))
            sys.path.insert(0, str(ROOT))
            sys.path.insert(0, str(ROOT / "tools" / "tracks"))
            import city
            import level_api
            from batch import build_level, only_builder, set_online, write_catalog
            from catalog import dynamic_spec, slugify_track_id, validate_waypoints

            tracks_dir = V3_DIR / "game" / "tracks"

            if path == "/api/batch":
                batch, act, tid = _batch(), body.get("do"), str(body.get("id") or "")
                if act == "add":
                    pts = validate_waypoints(body.get("waypoints", []))
                    name = str(body.get("name") or "").strip()[:80] or "Custom Hill"
                    new = slugify_track_id(name, pts)
                    spec, asked = level_api.new_level(new, name, pts, body)
                    batch.add(new, name, spec, bool(body.get("lidar")), asked)
                elif act in ("remove", "retry"):
                    getattr(batch, act)(tid)
                elif act == "start":
                    batch.start()
                else:
                    raise ValueError("Unknown step")
                self._send_json(200, batch.view())
                return

            if path == "/api/level":
                tid, act = str(body.get("id") or ""), body.get("do")
                if tid == city.SF:
                    out = city.change(act, body)
                elif act == "save":
                    out = level_api.save(tid, body)
                elif act == "move":
                    out = level_api.move(tid, body)
                elif act == "undo":
                    out = level_api.undo(tid)
                elif act == "build":
                    out = level_api.build(tid, body, _batch())
                elif act == "spots":
                    out = {"ok": True, "say": level_api.put_spots(tid, level_api.asked_for(body, [], False), road_id=str(body.get("road") or ""))}
                elif act == "folder":
                    out = level_api.open_folder(tid)
                elif act == "source":
                    out = level_api.source(tid, {**body, "do": body.get("step")})
                else:
                    raise ValueError("Unknown step")
                self._send_json(200, out)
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
                if level_api.published(tid):
                    raise ValueError("This level is published. It can only be taken away with a pull request.")
                with only_builder():
                    if (tracks_dir / tid).is_dir():
                        shutil.rmtree(tracks_dir / tid)
                    _batch().remove(tid)
                    write_catalog()
                self._send_json(200, {"ok": True, "deleted": tid})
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
        """The file for an address. super() reads the address (%2e, "..", backslashes) and keeps it inside `directory`; the fallback goes on from that, never from the address as it was sent."""
        primary = Path(super().translate_path(path))
        if not primary.exists() and self.fallback_dir is not None:
            rel = primary.relative_to(self.directory)
            if len(rel.parts) > 1 and rel.parts[0] in ("live", "live_beta", "replay"):
                alt, top = (self.fallback_dir / rel).resolve(), (self.fallback_dir / rel.parts[0]).resolve()
                if alt.is_relative_to(top) and alt.exists():
                    return str(alt)
        return str(primary)

    def list_directory(self, path):
        """What is in a folder is nobody else's business."""
        if self.home:
            self.send_error(404)
            return None
        return super().list_directory(path)


def _make_handler(directory: Path, *, quiet: bool = False, enable_api: bool = False, home: bool = False):
    fallback = _main_v3_dir() if directory.resolve() == V3_DIR.resolve() else None
    is_quiet = quiet
    api_on, at_home = enable_api, home

    class _BoundHandler(WorktreeFallbackHandler):
        fallback_dir = fallback
        quiet = is_quiet
        enable_api = api_on
        home = at_home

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


def home_address() -> str:
    """This computer's address in the home network. Nothing is sent: it only asks which way out it would take."""
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
        try:
            s.connect(("192.0.2.1", 9))
            return s.getsockname()[0]
        except OSError:
            return socket.gethostname()


def main(argv: list[str]) -> int:
    parser = argparse.ArgumentParser(description="Serve or headless-verify site/v3/ locally.")
    parser.add_argument("--serve", action="store_true", help="Run a local static HTTP server on site/v3/ (or --root) until Ctrl+C.")
    parser.add_argument("--port", type=int, default=8130, help="Port for --serve (default: 8130).")
    parser.add_argument("--home", action="store_true", help="With --serve: phones and other computers in the home network may use it too, the level tool included.")
    parser.add_argument("--root", default=str(V3_DIR), help="Directory to serve with --serve (default: site/v3/).")
    parser.add_argument("--check", nargs="?", const="?beta=1&night=2026-10-01", help="Headless Playwright verification for query string.")
    parser.add_argument("--phone", action="store_true", help="Use 390x844 dsf2 mobile viewport for --check.")
    parser.add_argument("--out", default=str(ROOT / "artifacts" / "preview"), help="Output directory for --check screenshots.")
    args = parser.parse_args(argv)

    if args.serve:
        serve_dir = Path(args.root).resolve()
        srv = ThreadingHTTPServer(("0.0.0.0" if args.home else "127.0.0.1", args.port), _make_handler(serve_dir, quiet=False, enable_api=True, home=args.home))
        sys.path.insert(0, str(ROOT / "tools" / "tracks"))
        from batch import recover

        recover()
        print(f"Serving {serve_dir} at http://127.0.0.1:{args.port}/ (beta: http://127.0.0.1:{args.port}/?beta=1, overworld: http://127.0.0.1:{args.port}/overworld.html?beta=1)")
        if args.home:
            print(f"In the home network: http://{home_address()}:{args.port}/overworld.html?beta=1")
        try:
            srv.serve_forever()
        except KeyboardInterrupt:
            pass
        return 0

    query = args.check if args.check is not None else "?beta=1&night=2026-10-01"
    return run_check(query, Path(args.out), phone=args.phone)


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
