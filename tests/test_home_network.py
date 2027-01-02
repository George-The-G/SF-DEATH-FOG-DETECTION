"""The level tool in the home network (tools/preview.py --home): who may use it and who may not."""
from __future__ import annotations

import http.client
import sys
import threading
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
import preview  # noqa: E402


@pytest.fixture
def ask():
    servers = []

    def start(home: bool, client: str = "192.168.1.20", own: str = "192.168.1.5"):
        made = preview._make_handler(preview.V3_DIR, quiet=True, enable_api=True, home=home)

        class H(made.func):
            def setup(self):  # as if a phone at `client` asked this computer at `own`
                super().setup()
                self.client_address = (client, 50000)
                real = self.connection

                class Conn:
                    def getsockname(self):
                        return (own, 8149)

                    def __getattr__(self, k):
                        return getattr(real, k)
                self.connection = Conn()

        srv = ThreadingHTTPServer(("127.0.0.1", 0), partial(H, **made.keywords))
        threading.Thread(target=srv.serve_forever, daemon=True).start()
        servers.append(srv)

        def go(host: str, origin: str | None = None, method: str = "POST", path: str = "/api/level", kind: str = "application/json") -> int:
            c = http.client.HTTPConnection("127.0.0.1", srv.server_address[1], timeout=20)
            c.request(method, path, body="{}" if method == "POST" else None, headers={"Host": host, "Content-Type": kind, **({"Origin": origin} if origin else {})})
            status = c.getresponse().status
            c.close()
            return status
        return go
    yield start
    for s in servers:
        s.shutdown()
        s.server_close()


PHONE = "192.168.1.5:8149"
OK = 400  # let in; an empty order is then refused as such


def test_a_phone_at_home_may_use_it(ask):
    go = ask(True)
    assert go(PHONE, f"http://{PHONE}") == OK and go(PHONE, method="GET", path="/api/batch") == 200
    name = sorted(preview.NAMES)[0]
    assert go(f"{name}:8149", f"http://{name}:8149") == OK


def test_another_website_may_not(ask):
    go = ask(True)
    for origin in (None, "null", "https://evil.example", "http://192.168.1.5", "http://192.168.1.5:80", "http://192.168.1.1", "http://localhost:8149", f"https://{PHONE}"):
        assert go(PHONE, origin) == 403, origin
    assert go(PHONE, f"http://{PHONE}", kind="text/plain") == 403
    for host in ("evil.example", "evil.example:8149", "192.168.1.5.evil.example", "192.168.1.6:8149"):  # a name made to point here
        assert go(host, f"http://{host}") == 403 and go(host, method="GET", path="/api/batch") == 403, host


def test_nobody_from_the_internet(ask):
    go = ask(True, client="8.8.8.8")
    assert go(PHONE, f"http://{PHONE}") == 403 and go(PHONE, method="GET", path="/overworld.html") == 403 and go("localhost", method="GET", path="/api/batch") == 403


def test_off_unless_asked_for(ask):
    go = ask(False)
    assert go(PHONE, f"http://{PHONE}") == 403 and go(PHONE, method="GET", path="/api/batch") == 403
    assert go("localhost:8149", "http://localhost:8149") == OK
