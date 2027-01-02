"""The preview server (tools/preview.py) hands out files of the site and nothing else."""
from __future__ import annotations

import socket
import sys
import threading
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
import preview  # noqa: E402

UP = ("/live/../../../data/secret.csv", "/live/../secret.csv", "/live/%2e%2e/%2e%2e/%2E%2E/data/secret.csv", "/live/..%2f..%2f../data/secret.csv", "/live/..\\..\\..\\data\\secret.csv", "/live/..%5c..%5c..%5cdata%5csecret.csv",
      "/live_beta/../../../data/secret.csv", "/replay/x/../../../../data/secret.csv", "/../../../data/secret.csv", "/%2e%2e/%2e%2e/%2e%2e/data/secret.csv", "/live//../../../data/secret.csv", "/live/../../../data/", "/live/../../../data", "/live/link/secret.csv")


def test_nothing_outside_the_site_is_read(tmp_path):
    """A worktree takes the weather files from the main checkout. An address with ".." must not get from there to the rest of the disk."""
    main, here = tmp_path / "site" / "v3", tmp_path / "_worktrees" / "wt_x" / "site" / "v3"
    for d in (main / "live", main / "replay" / "x", main / "live_beta", here, tmp_path / "data"):
        d.mkdir(parents=True)
    (tmp_path / "data" / "secret.csv").write_text("SECRET")
    (tmp_path / "site" / "secret.csv").write_text("SECRET")
    (main / "secret.csv").write_text("SECRET")
    (main / "live" / "status.json").write_text("{}")
    try:
        (main / "live" / "link").symlink_to(tmp_path / "data", target_is_directory=True)
    except OSError:  # Windows allows it only to some
        pass
    made = preview._make_handler(here, quiet=True, enable_api=True)

    class H(made.func):
        fallback_dir = main
    srv = ThreadingHTTPServer(("127.0.0.1", 0), partial(H, **made.keywords))
    threading.Thread(target=srv.serve_forever, daemon=True).start()

    def get(path: str, method: str = "GET") -> tuple[int, bytes]:
        with socket.create_connection(("127.0.0.1", srv.server_address[1]), timeout=20) as s:  # as it is: http.client and browsers tidy an address up
            s.sendall(f"{method} {path} HTTP/1.0\r\nHost: localhost\r\n\r\n".encode())
            raw = b"".join(iter(lambda: s.recv(65536), b""))
        return int(raw.split()[1]), raw
    try:
        assert get("/live/status.json")[0] == 200 and get("/live/status.json?x=../..")[0] == 200
        for path in UP:
            for method in ("GET", "HEAD"):
                status, raw = get(path, method)
                assert status == 404 and b"SECRET" not in raw and b"secret.csv</a>" not in raw, (method, path, status)
    finally:
        srv.shutdown()
        srv.server_close()


def test_only_its_own_page_may_post() -> None:
    """A page of another program on this computer, on another port, could otherwise send a level out."""
    import json
    import urllib.error
    import urllib.request

    srv = ThreadingHTTPServer(("127.0.0.1", 0), preview._make_handler(preview.V3_DIR, quiet=True, enable_api=True))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    port = srv.server_address[1]

    def post(origin: str | None, host: str = f"127.0.0.1:{port}") -> int:
        head = {"Content-Type": "application/json", "Host": host, **({} if origin is None else {"Origin": origin})}
        req = urllib.request.Request(f"http://127.0.0.1:{port}/api/level", data=json.dumps({"id": "nowhere", "do": "nothing"}).encode(), headers=head)
        try:
            return urllib.request.urlopen(req, timeout=20).status
        except urllib.error.HTTPError as e:
            return e.code
    try:
        assert post(f"http://127.0.0.1:{port}") == 400, "let in, then told that there is no such step"
        assert post(f"http://localhost:{port}", f"localhost:{port}") == 400
        for other in (f"http://127.0.0.1:{port + 1}", "http://127.0.0.1", f"http://localhost:{port}", f"https://127.0.0.1:{port}", "https://example.com", "null", ""):
            assert post(other) == 403, other
        assert post(f"http://example.com:{port}", f"example.com:{port}") == 403
    finally:
        srv.shutdown()
        srv.server_close()
