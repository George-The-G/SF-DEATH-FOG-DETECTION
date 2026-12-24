"""Spike: tries the page of this checkout in a real browser. The normal page must ask for nothing of the laser city, beta must fall back without its file or when it cannot draw it, and a skater must get
going at three places, at desktop and at phone size.    python spikes/pointcloud/try_beta.py <folder for pictures> [named variant]      (needs playwright and Edge)"""
import functools
import http.server
import json
import sys
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from playwright.sync_api import sync_playwright

SITE = Path(__file__).resolve().parents[2] / "site" / "v3"
PLACES = [(9400, -7300), (9800, -9200), (12250, -11500)]
FRAMES = """async()=>{const n=[];let a;await new Promise(o=>{let l=0,m=0;const f=(s)=>{if(l)n.push(s-l);l=s;if(m===20)a={...__n};if(++m<81)requestAnimationFrame(f);else o()};requestAnimationFrame(f)});
n.sort((x,y)=>x-y);return {ms:+n[40].toFixed(1),draws:Math.round((__n.c-a.c)/60),triangles:Math.round((__n.t-a.t)/60),mb:Math.round(performance.memory.usedJSHeapSize/1e6)}}"""
COUNT = """(()=>{const g=WebGL2RenderingContext.prototype;window.__n={c:0,t:0};for(const k of ['drawArrays','drawElements','drawArraysInstanced','drawElementsInstanced']){const f=g[k];g[k]=function(...a){__n.c++;
const n=k.startsWith('drawA')?a[2]:a[1],i=k==='drawElementsInstanced'?a[4]:k==='drawArraysInstanced'?a[3]:1;if(a[0]===4)__n.t+=n/3*i;return f.apply(this,a)}}})()"""


def visit(port, query, size=(1200, 750), phone=False, block=None, skate=None):
    """One visit in its own browser -> what was asked for, how long it took, errors, and what skating was like."""
    with sync_playwright() as p:
        b = p.chromium.launch(channel="msedge", args=["--use-angle=d3d11", "--ignore-gpu-blocklist", "--enable-gpu", "--enable-precise-memory-info"])
        c = b.new_context(viewport=dict(zip(("width", "height"), size)), device_scale_factor=2 if phone else 1, has_touch=phone, is_mobile=phone); g = c.new_page(); asked, wrong, out = [], [], []
        g.on("request", lambda r: asked.append(r.url.split(f":{port}/")[-1].split("?")[0])); g.on("pageerror", lambda e: wrong.append(str(e)[:200])); g.add_init_script(COUNT)
        if phone: c.new_cdp_session(g).send("Emulation.setCPUThrottlingRate", {"rate": 4})
        if block == "undrawable": g.route("**/city/laser.js*", lambda r: r.fulfill(status=200, content_type="text/javascript", body=(SITE / "city" / "laser.js").read_text(encoding="utf8").replace("build: (o) => build(", "build: (o) => { throw new Error('try_beta'); }, spare: (o) => build(", 1)))
        elif block: g.route("**/lasercity/*", lambda r: r.fulfill(status=404) if block == "missing" else r.fulfill(status=200, body=b"no city"))
        t = time.time(); g.goto(f"http://127.0.0.1:{port}/?{query}"); g.wait_for_function("window.__ready===true", timeout=40000); g.wait_for_function("window.__dbg.city&&window.__dbg.city.city", timeout=60000); awake = round(time.time() - t, 1)
        for i, (x, z) in enumerate(PLACES if skate else []):
            g.evaluate("([x,z])=>{const D=window.__dbg;D.controls.target.set(x,60,z);D.camera.position.set(x+90,300,z+200)}", [x, z]); g.wait_for_timeout(1200); g.evaluate("()=>window.__dbg.city.dropIn()"); g.wait_for_function("window.__dbg.city.state==='street'", timeout=40000); g.wait_for_timeout(2000)
            g.keyboard.down("ArrowUp"); g.wait_for_timeout(3000); out.append(g.evaluate(FRAMES)); g.screenshot(path=f"{skate}_{i}.png"); g.keyboard.up("ArrowUp"); g.evaluate("()=>window.__dbg.city.leave()"); g.wait_for_function("window.__dbg.city.state==='above'", timeout=30000)
        world = g.evaluate("window.__dbg.city.city.session.worldId"); b.close()
    return {"laser": sorted({u for u in asked if "laser" in u}), "today": "data/buildings.bin" in asked, "world": world, "awake": awake, "wrong": wrong, "skate": out}


def safely(port, name, job):
    try: return visit(port, *job)
    except Exception as e: tb = e.__traceback__.tb_next; return {"failed": f"line {tb.tb_lineno}: {str(e)[:200]}"}


if __name__ == "__main__":
    to = Path(sys.argv[1]); name = sys.argv[2] if len(sys.argv) > 2 else ""; H = functools.partial(type("Quiet", (http.server.SimpleHTTPRequestHandler,), {"log_message": lambda *a: None, "extensions_map": {**http.server.SimpleHTTPRequestHandler.extensions_map, ".js": "text/javascript", ".mjs": "text/javascript", ".json": "application/json", ".css": "text/css", ".svg": "image/svg+xml"}}), directory=str(SITE)); s = type("Many", (http.server.ThreadingHTTPServer,), {"request_queue_size": 256})(("127.0.0.1", 0), H); threading.Thread(target=s.serve_forever, daemon=True).start(); q = "live=0"; b = "beta=1&live=0"
    jobs = {"normal page": (q,), "beta, laser off": (b + "&feat=-lasercity",), "beta, file missing": (b, (1200, 750), False, "missing"), "beta, file broken": (b, (1200, 750), False, "broken"), "beta, cannot draw": (b, (1200, 750), False, "undrawable"), "beta, desktop": (b, (1200, 750), False, None, to / "beta_desktop"), "beta, phone size": (b, (390, 844), True, None, to / "beta_phone")}
    if name: jobs = {k: (j[0] + f"&city={name}", *j[1:3], None, to / f"{name}_{k.split()[1]}") for k, j in jobs.items() if k in ("beta, desktop", "beta, phone size")}  # a variant: only what it can change
    with ThreadPoolExecutor(3) as ex: R = dict(zip(jobs, ex.map(lambda n: safely(s.server_port, n, jobs[n]), jobs)))
    bad = []
    for n, r in R.items():
        if "failed" in r: bad.append(f"{n}: {r['failed']}"); continue
        laser = n in ("beta, desktop", "beta, phone size"); print(f"{n:20} ready to skate {r['awake']} s, laser files {len(r['laser'])}, today's file {r['today']}, world {r['world']}", *[json.dumps(k) for k in r["skate"]], sep="  ")
        if r["wrong"]: bad.append(f"{n}: {r['wrong'][:2]}")
        if laser != r["world"].endswith("-laser" + (f"-{name}" if name else "")) or laser == r["today"]: bad.append(f"{n}: wrong city")
        if ("-land" in r["world"]) != (laser or n == "beta, cannot draw"): bad.append(f"{n}: wrong ground")
        if n in ("normal page", "beta, laser off") and r["laser"]: bad.append(f"{n}: asked for {r['laser']}")
    sys.exit("; ".join(bad) if bad else None)
