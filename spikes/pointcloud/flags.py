"""Spike: where the algorithm fails, and why. Compares everything standing in a square with everything that was built, not only roofs, gathers what is off
into places, and names the likely cause from measured facts alone. The causes with the most lost volume say which new method is worth writing next.

python spikes/pointcloud/flags.py <run> [--worst 60] [--workers 8]    the worst squares by score, or every square when --worst 0; --squares: these
-> flags.json (places, worst first), flags.png (the largest places of each cause: measured, built, difference)
"""
import argparse
import json
from collections import defaultdict
from concurrent.futures import ProcessPoolExecutor

import numpy as np
import shapely
from PIL import Image, ImageDraw
from pyproj import Transformer
from scipy import ndimage as nd

import grids
from city import OUT, PRICE, head, points
from common import X0, Y0, footprints
from measure import paint
from pack import at_price, pieces
from solids import STEP, solid

OFF, AREA, C, PAD = 1.5, 25, .5, 30     # a place: at least 25 m2 that is off by over 1.5 m
WHAT = {"deck": "bridge or freeway deck: no method yet", "leaves": "dense tree or bush taken for something solid", "unmapped": "something standing that no outline covers",
        "no shape": "building that got no shape at all", "outline": "strip along the edge of an outline: map and laser disagree", "too high": "built higher than measured: yard, setback or hole missed",
        "curved": "steep or curved roof", "rough": "broken surface: machines, frames or cranes on a roof", "stepped": "flat part that the recipe skipped"}


def shaped(run, name, T, gnd, box):
    """Height map of everything built in a square: the recipes T, and the solids of city_solids.py where a building has them."""
    f = OUT / f"{run}_solids" / f"{name}.json"; D = {int(i): d for i, d in json.loads(f.read_text())["solids"].items()} if f.exists() else {}
    P = pieces([t for t in T if not D.get(int(t["id"]), {}).get("only")]); z = paint(P, gnd, box, C) if len(P) else gnd.copy()
    for d in D.values():
        L = np.array(d["S"], float); r = np.hypot(L[:, 2], L[:, 3]).max(); a = np.floor(L[:, :2].min(0) - r - 2 * box[:2]).astype(int); q = int(np.ceil(np.ptp(L[:, :2], axis=0).max() + 2 * r)) + 2; i, j = np.clip(a, 0, len(z)); s = np.s_[i:max(i, a[0] + q), j:max(j, a[1] + q)]; w = z[s]
        if not w.size: continue
        y = np.zeros((max(w.shape),) * 2)      # heights over the foot of the building; solid() wants a square picture
        for k in L: k = k.copy(); k[:2] -= 2 * box[:2] + [i, j]; solid(k * STEP, y, y, y, y, True)
        y = y[:w.shape[0], :w.shape[1]]; z[s] = np.where(y > 0, np.maximum(w, y + d["base"]), w)
    return z


def outlines(fp, box, n):
    """Which cells lie inside a building outline, and whose (index + 1)."""
    own = np.zeros((n, n), "i4"); a = (np.arange(n) + .5) * C
    for k, r in enumerate(fp, 1):
        i0, j0 = np.clip(((r.min(0) - box[:2]) / C).astype(int) - 1, 0, n); i1, j1 = np.clip(((r.max(0) - box[:2]) / C).astype(int) + 2, 0, n)
        if i0 >= i1 or j0 >= j1: continue
        X, Y = np.meshgrid(box[0] + a[i0:i1], box[1] + a[j0:j1], indexing="ij"); own[i0:i1, j0:j1][shapely.contains_xy(shapely.make_valid(shapely.Polygon(r)), X, Y)] = k
    return own


def cause(f):
    """Named from facts only, most telling first."""
    if f["deck"] > .3: return "deck"
    if f["edge"] > .6: return "outline"
    if f["inside"] < .3: return "leaves" if f["leaf"] > .15 else "unmapped"
    if f["blank"] > .6: return "no shape"
    if f["mean"] > 0: return "too high"
    if f["rough"] > .5: return "rough"
    return "curved" if f["slope"] > .35 else "stepped"


def scan(job):
    """One square -> its flagged places, and small pictures of the largest."""
    run, name = job; d = json.load(open(OUT / run / f"{name}.json")); box = np.array(d["box"]); big = box + [-PAD, -PAD, PAD, PAD]
    g = grids.make(*points(big), big); half = lambda k: g[k][::2, ::2]; gnd = half("gnd"); z = shaped(run, name, at_price(d["programs"], PRICE), gnd, big)
    ids = {t["id"] for t in d["programs"]}; near = [b for b in footprints(big, 400) if (b["ring"].max(0) > big[:2]).all() and (b["ring"].min(0) < big[2:]).all()]; move = {t["id"]: t["move"] for t in d["programs"] if "move" in t}; near = [{**b, "ring": b["ring"] + move.get(b["id"], 0)} for b in near]; mine = [b["ring"] for b in near if b["id"] in ids]; n = len(gnd)
    other = outlines([b["ring"] for b in near if b["id"] not in ids], big, n) > 0       # belongs to the square next door
    own = outlines(mine, big, n); ins = own > 0; ring = ins & ~nd.binary_erosion(ins, iterations=3) | ~ins & nd.binary_dilation(ins, iterations=3)
    h = np.maximum(nd.median_filter(half("solid"), 3), gnd); e = z - h; sm = nd.gaussian_filter(h, 1); slope = np.hypot(*np.gradient(sm, C)); rough = np.abs(h - nd.median_filter(h, 7)) > .4
    a = np.arange(n) * C; inner = (a >= PAD) & (a < n * C - PAD); inbox = inner[:, None] & inner[None]
    ok = nd.binary_dilation(g["seen"], iterations=2)[::2, ::2] & (half("leaf") < .25) & ~other & (inbox | ins); ok = nd.binary_closing(ok, iterations=1) & ~other
    lab, k = nd.label(nd.binary_opening(ok & (np.abs(e) > OFF))); back = Transformer.from_crs(32610, 4326, always_xy=True); out, pics = [], []
    miss = np.where(ok & (np.abs(e) > OFF), np.abs(e), 0) * C * C; left = miss.copy()
    for i, s in enumerate(nd.find_objects(lab), 1):
        m = lab[s] == i; area = m.sum() * C * C
        if area < AREA: continue
        left[s][m] = 0
        q = np.argwhere(m).mean(0) + [s[0].start, s[1].start]; av = lambda x: float(x[s][m].mean()); x, y = big[:2] + q * C
        f = {"deck": av(half("deck")), "inside": av(ins), "leaf": av(half("leaf")), "blank": av((z - gnd < .5) & ins), "edge": av(ring), "mean": av(e), "rough": av(rough), "slope": float(np.median(slope[s][m]))}
        lon, lat = back.transform(x + X0, y + Y0); c = cause(f)
        out.append({"square": name, "cause": c, "volume": round(float(np.abs(e[s][m]).sum() * C * C)), "area": round(float(area)), "off": round(f["mean"], 1), "lat": round(lat, 6), "lon": round(lon, 6), "facts": {a: round(b, 2) for a, b in f.items()}, "at": [int(v) for v in q]})
    best = {}
    for f in sorted(out, key=lambda f: -f["volume"]): best.setdefault(f["cause"], f)
    for c, f in best.items():
        i, j = (int(np.clip(v, 60, n - 60)) for v in f["at"]); s = np.s_[i - 60:i + 60, j - 60:j + 60]; top = max(6, np.percentile((h - gnd)[s], 99.5)); show = lambda v: np.repeat((np.sqrt(((v - gnd)[s] / top).clip(0, 1)) * 255).astype("u1")[..., None], 3, 2)
        D = np.full((120, 120, 3), 235, "u1"); D[e[s] > OFF] = (225, 70, 50); D[e[s] < -OFF] = (50, 90, 225); D[~ok[s]] = (190, 205, 180); pics.append((f, np.flipud(np.concatenate([show(h), show(z), D], 0).transpose(1, 0, 2))))
    core = ring if ring.any() else ins; return name, out, pics, np.array([miss.sum(), left[core].sum(), left[ins & ~core].sum(), left[~ins & ~core].sum()])


def main():
    a = argparse.ArgumentParser(); a.add_argument("run"); a.add_argument("--worst", type=int, default=60); a.add_argument("--workers", type=int, default=8); a.add_argument("--squares", nargs="*", help="only these"); a = a.parse_args(); D = OUT / a.run
    sc = {f.stem: head(f)["score"] for f in D.glob("*.json") if "_" in f.stem or (a.run != "main" and f.stem != "from")}; bad = lambda s: s["cells"] - s["good"]; names = a.squares or sorted(sc, key=lambda n: -bad(sc[n]))[:a.worst or None]
    flags, pics, lost = [], [], 0
    with ProcessPoolExecutor(min(a.workers, len(names))) as ex:
        for n, f, p, t in ex.map(scan, [(a.run, n) for n in names]): flags += f; pics += p; lost = lost + t
    flags.sort(key=lambda f: -f["volume"]); by = defaultdict(list)
    for f in flags: by[f["cause"]].append(f)
    to = OUT.parent / f"flags_{a.run}"; to.mkdir(exist_ok=True); (to / "flags.json").write_text(json.dumps({"what": WHAT, "squares": len(names), "places": flags}, indent=0))
    print(f"{len(names)} squares, {len(flags)} places; share of the volume that is off by over {OFF} m:")
    for c, fs in sorted(by.items(), key=lambda t: -sum(f["volume"] for f in t[1])): print(f"{sum(f['volume'] for f in fs)/lost[0]:6.1%} {len(fs):6} places  {c:9} {WHAT[c]}   e.g. {[(f['lat'], f['lon']) for f in fs[:2]]}")
    for v, t in zip(lost[1:], ("thin or small, along the edges of outlines", "thin or small, inside buildings", "thin or small, outside buildings: walls, poles, cars, bushes")): print(f"{v/lost[0]:6.1%}   {t}")
    order = sorted(by, key=lambda c: -sum(f["volume"] for f in by[c])); W = Image.new("RGB", (3 * 370, 24 + 144 * len(order)), "white"); q = ImageDraw.Draw(W)
    for r, c in enumerate(order):
        q.text((4, 6 + r * 144), f"{c}: {WHAT[c]}", fill="black")
        for k, (f, im) in enumerate(sorted((p for p in pics if p[0]["cause"] == c), key=lambda p: -p[0]["volume"])[:3]): W.paste(Image.fromarray(im.copy()), (k * 370, 22 + r * 144))
    W.save(to / "flags.png")


if __name__ == "__main__":
    main()
