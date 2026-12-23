"""Spike: is an object without a map outline a building or a tree? Learned, not set by hand: buildings of the city map are the examples of one kind,
what stands in squares that are nearly all park the examples of the other. Whole squares are held back for the test.

python spikes/pointcloud/kinds.py      -> kinds.json (weights), and marks on squares that were not learned from"""
import json
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
import shapely
from scipy import ndimage as nd

FILE = Path(__file__).with_name("kinds.json")
NAMES = ["leaf", "rough", "gap", "bumps", "height", "area"]


def layers(g):
    """What the judgment looks at, per cell: pulses that split, steep cells, first return above last, unevenness against the surroundings."""
    C = float(g["cell"]); s3 = nd.median_filter(g["solid"], 3)
    return {"leaf": (g["leaf"] > .3).astype("f4"), "rough": nd.uniform_filter((nd.generic_gradient_magnitude(s3, nd.sobel) / 8 / C > 1).astype("f4"), 9),
            "gap": np.clip(g["top"] - g["solid"], 0, 5), "bumps": np.clip(np.abs(s3 - nd.uniform_filter(s3, 9)), 0, 3), "h": g["solid"] - g["gnd"]}


def facts(L, s, m):
    return [*(float(L[k][s][m].mean()) for k in ("leaf", "rough", "gap", "bumps")), float(np.log(max(1., np.median(L["h"][s][m])))), float(np.log(m.sum() / 16))]


def chance(f, w=None):
    """Chance that an object is a building."""
    w = w or json.loads(FILE.read_text()); return 1 / (1 + np.exp(-((np.asarray(f) - w["mean"]) / w["std"] @ np.array(w["w"]) + w["b"])))


def examples(job):
    name, park = job; import grids
    from city import points
    from common import footprints
    from download import SQ
    i, j = map(int, name.split("_")); box = np.array([i, j, i + 1, j + 1.]) * SQ; g = grids.make(*points(box), box); g["cell"] = float(g["cell"]); C = g["cell"]; L = layers(g); n = len(g["gnd"]); a = (np.arange(n) + .5) * C; X, Y = [], []; mapped = np.zeros((n, n), bool)
    for f in footprints(box, 40):
        r = f["ring"]; i0, j0 = np.clip(((r.min(0) - box[:2]) / C).astype(int), 0, n); i1, j1 = np.clip(((r.max(0) - box[:2]) / C).astype(int) + 1, 0, n)
        if i1 - i0 < 4 or j1 - j0 < 4: continue
        s = np.s_[i0:i1, j0:j1]; u, v = np.meshgrid(box[0] + a[i0:i1], box[1] + a[j0:j1], indexing="ij"); m = shapely.contains_xy(shapely.make_valid(shapely.Polygon(r)), u, v); mapped[s] |= m
        if not park and m.sum() * C * C > 40 and np.median(L["h"][s][m]) > 2.5: X.append(facts(L, s, m)); Y.append(1)
    if park:
        lab, _ = nd.label(nd.binary_opening((L["h"] > 2.5) & ~nd.binary_dilation(mapped, iterations=8) & ~nd.binary_dilation(g["deck"], iterations=8), iterations=6))
        for k, s in enumerate(nd.find_objects(lab), 1):
            m = lab[s] == k
            if m.sum() * C * C > 40: X.append(facts(L, s, m)); Y.append(0)
    return name, X, Y


def main():
    from city import OUT, head
    sc = {f.stem: head(f)["score"] for f in (OUT / "main").glob("*.json")}; r = np.random.default_rng(1)
    park = sorted((n for n in sc if sc[n]["buildings"] < 25 and sc[n]["trees"] > 500), key=lambda n: -sc[n]["trees"])[:40]
    tall = sorted((n for n in sc if sc[n]["buildings"] > 25), key=lambda n: -sc[n]["pieces"] / sc[n]["buildings"])[:24]; town = tall + list(r.choice([n for n in sc if sc[n]["buildings"] > 100 and n not in tall], 16, replace=False))
    with ProcessPoolExecutor(9) as ex: R = list(ex.map(examples, [(n, True) for n in park] + [(n, False) for n in town]))
    hold = {n for k, n in enumerate(park) if k % 4 == 0} | {n for k, n in enumerate(town) if k % 4 == 0}; get = lambda t: (np.array([x for n, X, _ in R if (n in hold) == t for x in X]), np.array([y for n, _, Y in R if (n in hold) == t for y in Y]))
    (X, Y), (Xt, Yt) = get(False), get(True); mean, std = X.mean(0), X.std(0); Z = np.column_stack([(X - mean) / std, np.ones(len(X))]); c = np.where(Y == 1, .5 / Y.mean(), .5 / (1 - Y.mean())); w = np.zeros(Z.shape[1])
    for _ in range(30): p = 1 / (1 + np.exp(-Z @ w)); w += np.linalg.solve((Z * (c * p * (1 - p))[:, None]).T @ Z + np.eye(len(w)), Z.T @ (c * (Y - p)) - w)
    q = {"names": NAMES, "mean": mean.tolist(), "std": std.tolist(), "w": w[:-1].tolist(), "b": float(w[-1])}; p = chance(Xt, q); print(len(park), "park squares,", len(town), "town squares;", int(Y.sum()), "buildings and", int((1 - Y).sum()), "trees learned from"); print({k: round(v, 2) for k, v in zip(NAMES, w)})
    for t in (.3, .5, .7, .9): print(f"limit {t}: keeps {(p[Yt == 1] > t).mean():.1%} of {int(Yt.sum())} unseen buildings, takes {(p[Yt == 0] > t).mean():.1%} of {int((1 - Yt).sum())} unseen tree objects for buildings")
    old = 1 - (Xt[:, 0] + Xt[:, 1] > np.where(Xt[:, 5] < np.log(300), .45, .6)); print(f"rule set by hand: keeps {old[Yt == 1].mean():.1%}, takes {old[Yt == 0].mean():.1%}"); FILE.write_text(json.dumps(q, indent=1))


if __name__ == "__main__":
    main()
