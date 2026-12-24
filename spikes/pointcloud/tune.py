"""Spike: what fine-tuning finished recipes (polish() in fit.py) brings, on places that were tuned on and on new ones.

  python spikes/pointcloud/tune.py [square of city.py's test ... | new] [--price P] [--workers N]

Same squares before (price 1) and after, with the usual score. new: eight places that nobody tuned on.
"""
import argparse
import time
from concurrent.futures import ProcessPoolExecutor

import numpy as np

import fit
from pack import at_price, pack

NEW = {"richmond": (37.7800, -122.4780), "mission": (37.7590, -122.4150), "excelsior": (37.7240, -122.4300), "north beach": (37.8005, -122.4080), "portola": (37.7270, -122.4080), "marina": (37.8010, -122.4370), "west portal": (37.7400, -122.4680), "dogpatch": (37.7600, -122.3900)}

def job(a):
    import city, grids
    name, (lat, lon), price = a; base = city.PRICE; x, y = city.Transformer.from_crs(4326, 32610, always_xy=True).transform(lon, lat); x, y = round(x - city.X0), round(y - city.Y0); box = np.array([x - 250., y - 250, x + 250, y + 250])
    fp = {b["id"]: b for b in city.footprints(box)}; ends = np.concatenate([np.array([box[:2], box[2:]]), *(b["ring"] for b in fp.values())]); lo, hi = np.floor(ends.min(0) - 5), ends.max(0) + 5
    side = float(np.ceil((hi - lo).max())); wide = np.array([*lo, *(lo + side)]); g = grids.make(*city.points(wide), wide); g["cell"] = float(g["cell"]); fit.one.g = g; seen = []
    grow = fit.grow; fit.grow = lambda H, W, *r: (seen.append((H, W)), grow(H, W, *r))[1]; old, new, t = [], [], [0, 0]
    for b in fp.values():
        t0 = time.time(); r = fit.one(b, False); t1 = time.time()
        if not r: continue
        old.append(r)
        new.append({**r, "tree": fit.polish(fit.prune(r["tree"], price)[1], *seen[-1], price)} if "tree" in r else r); t[0] += t1 - t0; t[1] += time.time() - t1
    loss = lambda raw: sum(fit.prune(r["tree"], city.PRICE)[0] for r in raw if "tree" in r)
    before = city.score(old, fp, g); city.PRICE = price; after = city.score(new, fp, g); city.PRICE = base; return name, before, after, loss(old), loss(new), t


if __name__ == "__main__":
    import city
    ap = argparse.ArgumentParser(); ap.add_argument("squares", nargs="*"); ap.add_argument("--workers", type=int, default=4); ap.add_argument("--price", type=float, default=1); a = ap.parse_args(); S = [0] * 6
    with ProcessPoolExecutor(a.workers) as ex:
        for n, o, w, lo, ln, t in ex.map(job, [(k, v, a.price) for k, v in (NEW if a.squares == ["new"] else city.TEST).items() if a.squares in ([], ["new"]) or k in a.squares]):
            p = lambda s: f"{s['good'] / s['cells']:.2%} good, {s['bad_3m'] / s['cells']:.2%} off by 3 m, {s['bytes']} B"; print(f"{n:16} {p(o)}  ->  {p(w)}   loss {ln / lo - 1:+.1%}, time {t[0]:.0f} s + {t[1]:.0f} s", flush=True)
            S = [x + y for x, y in zip(S, (o["good"], w["good"], o["cells"], w["cells"], o["bytes"], w["bytes"]))]
    print(f"all: {S[0] / S[2]:.2%} in {S[4]} B  ->  {S[1] / S[3]:.2%} in {S[5]} B")
