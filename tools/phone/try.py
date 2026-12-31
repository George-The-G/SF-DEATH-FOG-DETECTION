"""Runs one test of the phone's page on this computer, in Edge with the graphics card, against a store kept in memory:
    .venv/Scripts/python.exe tools/phone/try.py playground_pages/phone out.json '{"q": "track=old-san-marcos&...", "seconds": 30}' [--slow 4] [--profile p.cpuprofile] [--heap h.heapprofile] [--shot s.png] [--code path=file]
--slow: the page's code that many times slower, about as a phone; --profile: what the code was busy with, for tools/phone/dips.mjs; --heap: what memory the code asked for, thrown away again or not (a .heapprofile)."""
import argparse, functools, http.server, json, sys, threading, time
from pathlib import Path
from playwright.sync_api import sync_playwright

STORE = """window.__store = %s; window.claude = { use: async () => { const S = window.__store, snap = (p) => ({ id: p.split('/').pop(), exists: p in S, data: () => S[p] });
  const doc = (p) => ({ get: async () => snap(p), set: async (v) => { S[p] = JSON.parse(JSON.stringify(v)); }, update: async (v) => { Object.assign(S[p], v); } });
  const of = (c, w) => ({ where: (k, o, v) => of(c, (d) => v.includes(d[k])), get: async () => ({ docs: Object.keys(S).filter((p) => p.startsWith(c + '/') && (!w || w(S[p]))).map(snap) }) }); return { doc, collection: (c) => of(c) }; } };"""


class Quiet(http.server.SimpleHTTPRequestHandler):
    """Static files without a line for each."""
    def log_message(self, *a): pass
    def copyfile(self, a, b):
        try: super().copyfile(a, b)
        except ConnectionError: pass


def main():
    a = argparse.ArgumentParser(); a.add_argument("dir"); a.add_argument("out"); a.add_argument("spec")
    a.add_argument("--slow", type=float, default=1); a.add_argument("--profile"); a.add_argument("--heap"); a.add_argument("--shot"); a.add_argument("--code", action="append", default=[]); a.add_argument("--size", default="440x796"); a = a.parse_args()
    spec = json.loads(a.spec); store = {"jobs/a": {"n": 1, "state": "new", "spec": {**spec, "rest": 5, "anywhere": True}}}
    for i, c in enumerate(a.code):
        path, file = c.split("=", 1); store[f"code/{i}"] = {"path": path, "text": Path(file).read_text(encoding="utf8")}; store["jobs/a"]["spec"].setdefault("code", []).append(str(i))
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Quiet, directory=a.dir)); threading.Thread(target=srv.serve_forever, daemon=True).start()
    with sync_playwright() as p:
        b = p.chromium.launch(channel="msedge", args=["--use-angle=d3d11", "--enable-unsafe-webgpu", "--mute-audio"]); w, h = map(int, a.size.split("x"))
        c = b.new_context(viewport={"width": w, "height": h}, device_scale_factor=3, has_touch=True, is_mobile=True); pg = c.new_page(); pg.on("console", lambda m: m.type == "error" and print("console:", m.text[:300], file=sys.stderr))
        pg.add_init_script("if (window === top) {" + STORE % json.dumps(store) + "}"); cdp = c.new_cdp_session(pg)
        if a.slow > 1: cdp.send("Emulation.setCPUThrottlingRate", {"rate": a.slow})
        pg.goto(f"http://127.0.0.1:{srv.server_port}/index.html"); pg.click("#start"); t0 = time.time(); on = False
        while time.time() - t0 < spec.get("limit", 600) + 30:
            time.sleep(1); j = pg.evaluate("window.__store['jobs/a']"); f = next((f for f in pg.frames if "/site/" in f.url), None)
            if f and not on and f.evaluate("!!window.__phone?.rec?.rows.length"):
                on = True
                if a.profile: cdp.send("Profiler.enable"); cdp.send("Profiler.setSamplingInterval", {"interval": 200}); cdp.send("Profiler.start"); f.evaluate("window.__phone.zero = performance.now()")
                if a.heap: cdp.send("HeapProfiler.enable"); cdp.send("HeapProfiler.startSampling", {"samplingInterval": 8192, "includeObjectsCollectedByMajorGC": True, "includeObjectsCollectedByMinorGC": True})
                if a.shot: time.sleep(4); pg.screenshot(path=a.shot)
            if j["state"] in ("done", "failed"): break
        if a.profile and on: Path(a.profile).write_text(json.dumps(cdp.send("Profiler.stop")["profile"]))
        if a.heap and on: Path(a.heap).write_text(json.dumps(cdp.send("HeapProfiler.stopSampling")["profile"]))
        S = pg.evaluate("window.__store"); b.close()
    if j["state"] != "done": print(j); return 1
    R = S["results/a"]; R["rows"] = json.loads("".join(S[f"results/a-{k}"]["part"] for k in range(R["parts"]))); Path(a.out).write_text(json.dumps(R)); print(json.dumps({k: v for k, v in R.items() if k not in ("rows", "spec")}, indent=1)[:3500]); return 0


if __name__ == "__main__": sys.exit(main())
