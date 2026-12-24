"""Spike: solids (solids.py) for every building in a city run whose recipe leaves a large error. By rule, nobody picks buildings.

  python spikes/pointcloud/city_solids.py <run> [square ...] [--over 400] [--workers 10] [--to solids]

A building with a loss over --over gets three answers: its recipe as it is, the recipe with solids on top, and solids alone. The cheapest wins, loss and bytes
counted together at the price that the recipes are cut to (1 loss a byte), so a solid stays only where it earns its place. Only solids that add are used: all of
them can be drawn by one bent mesh. Heights count from the foot of the recipe, places are whole half metres from the corner of the site.

Writes data/spikes/pointcloud/city/<run>_solids/<square>.json: {"solids": {id: {"only": solids replace the recipe, "base", "S": [[11 whole numbers], ...]}}, "score"}.
Finished squares are kept, so it can be stopped and started again; delete the folder after a change of rules.
"""
import argparse
import json
import time
from concurrent.futures import ProcessPoolExecutor, as_completed

import numpy as np
import shapely

import grids
from city import OUT, PRICE, points
from common import footprints
from measure import paint
from pack import at_price, pack, pieces
from solids import C, CUT, FAR, describe, settle

PAD, MOST, COST = 4, 64, 10      # metres round a building, solids at most, bytes a solid


def cost(z, h, W):
    e = np.abs(z - h); return float(((np.minimum(e, CUT) + FAR * np.minimum(e, 60)) * W).sum())


def square(job):
    run, name, over, last = job; t0 = time.time(); d = json.load(open(OUT / run / f"{name}.json")); box = np.array(d["box"]); T = {t["id"]: t for t in at_price(d["programs"], PRICE)}
    F = [{**b, "ring": b["ring"] + T[b["id"]].get("move", 0)} for b in footprints(box) if b["id"] in T]; to = OUT / f"{run}_{last}" / f"{name}.json"; out = {}; tot = np.zeros(8)     # tried, changed, solids, loss before, after, cells, good before, after
    if F:
        ends = np.concatenate([b["ring"] for b in F]); lo, hi = np.floor(np.minimum(ends.min(0), box[:2]) - PAD - 1), np.maximum(ends.max(0), box[2:]) + PAD + 1; big = np.array([*lo, *(lo + np.ceil((hi - lo).max()))]); g = grids.make(*points(big), big)
        G = {k: g[k][::2, ::2] for k in ("gnd", "solid", "leaf", "deck", "seen")}
        for b in F:
            t = T[b["id"]]; r = b["ring"]; i0, j0 = np.floor((r.min(0) - lo - PAD) / C).astype(int); i1, j1 = np.ceil((r.max(0) - lo + PAD) / C).astype(int); s = np.s_[i0:i1, j0:j1]; at = lo + np.array([i0, j0]) * C; shape = G["gnd"][s].shape
            X, Y = np.meshgrid(at[0] + (np.arange(shape[0]) + .5) * C, at[1] + (np.arange(shape[1]) + .5) * C, indexing="ij"); ins = shapely.contains_xy(shapely.make_valid(shapely.Polygon(r)), X, Y)
            h = np.where(ins, np.maximum(G["solid"][s] - t["base"], 0), 0).astype(float); W = np.where(ins, np.where(G["leaf"][s] > .35, .1, 1), .5); P = pieces([{**t, "base": 0}]); q = max(shape); z = paint(P, np.zeros((q, q)), np.array([*at, *(at + q * C)]), C)[:shape[0], :shape[1]].copy() if len(P) else np.zeros(shape)
            m = ins & (G["leaf"][s] < .25) & G["seen"][s]; good = lambda z: int((np.abs(z - h)[m] < .5).sum()); c0 = cost(z, h, W * ins); tot += [0, 0, 0, c0, c0, m.sum(), good(z), good(z)]
            if c0 < over or (ins & G["deck"][s]).sum() > 2: continue      # under a bridge the laser saw the road, not this roof
            tot[0] += 1; best = (cost(z, h, W) + len(pack([t])), None, z)
            for only, z0, size in ((False, z, len(pack([t]))), (True, np.zeros(shape), 0)):
                got = list(describe(h, ins, z0, want=(MOST,), tries=400, cuts=False, W=W))
                if not got: continue
                L, y = settle(got[-1][0], h, W, z0); v = cost(y, h, W) + size + COST * len(L)
                if L and v < best[0]: best = (v, only, y, L)
            if best[1] is None: continue
            L = np.array(best[3]).astype(int); L[:, :2] += np.round(at / C).astype(int); out[b["id"]] = {"only": best[1], "base": t["base"], "S": L.tolist()}; tot += [0, 1, len(L), 0, cost(best[2], h, W * ins) - c0, 0, 0, good(best[2]) - good(z)]
    tmp = to.with_suffix(".part"); tmp.write_text(json.dumps({"solids": out, "score": tot.tolist(), "seconds": time.time() - t0})); tmp.replace(to); return tot, time.time() - t0


if __name__ == "__main__":
    a = argparse.ArgumentParser(); a.add_argument("run"); a.add_argument("square", nargs="*"); a.add_argument("--over", type=float, default=400); a.add_argument("--workers", type=int, default=10); a.add_argument("--to", default="solids", help="another name for a trial"); a = a.parse_args(); D = OUT / f"{a.run}_{a.to}"; D.mkdir(exist_ok=True)
    fresh = lambda f: f.exists() and f.stat().st_mtime >= (OUT / a.run / f.name).stat().st_mtime  # not older than the recipes it was fitted on
    names = a.square or [f.stem for f in sorted((OUT / a.run).glob("*_*.json"), key=lambda f: -f.stat().st_size)]; done = [np.array(json.load(open(D / f"{n}.json"))["score"]) for n in names if fresh(D / f"{n}.json")]; todo = [n for n in names if not fresh(D / f"{n}.json")]; t0 = time.time(); print(len(names), "squares,", len(done), "done already", flush=True)
    with ProcessPoolExecutor(min(a.workers, max(1, len(todo)))) as ex:
        fs = {ex.submit(square, (a.run, n, a.over, a.to)): n for n in todo}
        for k, f in enumerate(as_completed(fs), 1):
            r, s = f.result(); done.append(r)
            if a.square: print(fs[f], r.round().astype(int).tolist(), f"{s:.0f} s", flush=True)
            elif k % 25 == 0: print(f"{k}/{len(todo)}, {(time.time() - t0) / 60:.1f} min", flush=True)
    n, c, k, l0, l1, m, g0, g1 = np.sum(done, 0); print(f"{n:.0f} buildings tried, {c:.0f} changed, {k:.0f} solids; loss {l0:.0f} -> {l1:.0f} ({l1 / l0 - 1:+.1%}); within half a metre {g0 / m:.2%} -> {g1 / m:.2%}")
