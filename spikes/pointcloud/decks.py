"""Spike: bridges, freeways, ramps and footbridges as ribbons. The street map gives the centre line of every bridge; the laser points marked as deck
give the height, the tilt and where the deck ends on both sides. Stacked decks are told apart by following the line with a limited slope.

python spikes/pointcloud/decks.py all            every bridge of the city -> decks.json
python spikes/pointcloud/decks.py <square name of city.py's test set | i_j> [out.png]
"""
import json
import sys

import numpy as np
from pyproj import Transformer
from scipy import ndimage as nd
from scipy.spatial import cKDTree

from common import RAW, X0, Y0

STEP, REACH, DZ, NEAR = 5., 16., .5, .35     # m between cross-sections; how far to look sideways; height bins; a point on the deck is this close to it


def lines(ground=False):
    """Every bridge of the street map, as points every STEP metres: id, layer, line, kind. ground: the freeways and ramps that are on no bridge and in no tunnel."""
    if ground in lines.all: return lines.all[ground]
    e = json.load(open(RAW / "osm_city.json", encoding="utf8"))["elements"]; tf = Transformer.from_crs(4326, 32610, always_xy=True); at_ = {n["id"]: (n["lon"], n["lat"]) for n in e if n["type"] == "node"}; out = []
    for w in e:
        t = w.get("tags", {})
        if w["type"] != "way" or "highway" not in t or (t.get("bridge") in (None, "no")) != ground or (ground and (t["highway"] not in ("motorway", "motorway_link") or t.get("tunnel", "no") != "no")): continue
        ids = [k for k in w["nodes"] if k in at_]; q = [at_[k] for k in ids]
        if len(q) < 2: continue
        x, y = tf.transform(*zip(*q)); p = np.column_stack([x, y]) - (X0, Y0); s = np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))]
        if s[-1] < 3: continue
        at = np.linspace(0, s[-1], max(2, int(round(s[-1] / STEP)) + 1)); lanes = str(t.get("lanes", "")); lanes = int(lanes) if lanes.isdigit() else 0; layer = t.get("layer", ""); out.append({"id": w["id"], "n": list(zip(ids, s / s[-1] * (len(at) - 1))), "layer": int(layer) if layer.lstrip("-").isdigit() else int(not ground), "kind": t["highway"], "lanes": lanes, "both": t.get("oneway") not in ("yes", "-1") and not t["highway"].startswith("motorway"), "p": np.column_stack([np.interp(at, s, p[:, k]) for k in (0, 1)])})
    lines.all[ground] = out; return out


lines.all = {}


def normals(p):
    d = np.gradient(p, axis=0); d /= np.maximum(np.hypot(*d.T), 1e-6)[:, None]; return d, np.column_stack([-d[:, 1], d[:, 0]])


def heights(p, pts, tree):
    """Height of the deck along a line: at every station the crowded heights close to the line, joined by the path that climbs the least."""
    near = tree.query_ball_point(p, 4.); lo = pts[:, 2].min() - 1; nz = int((pts[:, 2].max() - lo) / DZ) + 3; V = np.zeros((len(p), nz))
    for i, k in enumerate(near):
        if k: c = np.bincount(((pts[k, 2] - lo) / DZ).astype(int), minlength=nz)[:nz]; V[i] = np.minimum(c, 40) + .5 * np.r_[c[1:], 0].clip(0, 40)
    if V.max() < 5: return None
    jump = max(1, int(np.ceil(np.median(np.hypot(*np.diff(p, axis=0).T)) * .12 / DZ))); cost, back = V[0].copy(), np.zeros((len(p), nz), int)
    for i in range(1, len(p)):
        best = np.full(nz, -1e9); arg = np.zeros(nz, int)
        for s in range(-jump, jump + 1):
            c = np.roll(cost, s) - 3 * abs(s); c[:max(0, s)] = -1e9
            if s < 0: c[s:] = -1e9
            m = c > best; best[m] = c[m]; arg[m] = (np.arange(nz) - s)[m]
        cost = best + V[i]; back[i] = arg
    k = np.zeros(len(p), int); k[-1] = int(cost.argmax())
    for i in range(len(p) - 1, 0, -1): k[i - 1] = back[i, k[i]]
    z = np.full(len(p), np.nan)
    for i, q in enumerate(near):
        if q: h = pts[q, 2]; h = h[np.abs(h - lo - (k[i] + .5) * DZ) < 1]; z[i] = np.median(h) if len(h) > 4 else np.nan
    ok = np.isfinite(z)
    return None if ok.sum() < 2 else np.interp(np.arange(len(p)), np.where(ok)[0], z[ok])


def refine(p, z, pts, tree):
    """The levels of network.py are steps of half a metre: the real height and tilt at every station, from the points close to its level. -> z, tilt"""
    z, tilt = z.copy(), np.zeros(len(z)); d, nor = normals(p)
    for i, q in enumerate(tree.query_ball_point(p, 5.)):
        q = np.array(q, int); q = q[np.abs(pts[q, 2] - z[i]) < 1.2]; o = (pts[q, :2] - p[i]) @ nor[i] if len(q) else q
        if len(q) < 20 or np.ptp(o) < 3: continue
        A = np.polyfit(o, pts[q, 2], 1); m = np.abs(pts[q, 2] - np.polyval(A, o)) < .3
        if m.sum() > 15 and np.ptp(o[m]) > 3: A = np.polyfit(o[m], pts[q[m], 2], 1); z[i], tilt[i] = A[1], np.clip(A[0], -.12, .12)
    return z, tilt


def ribbons(pts, box, level=None):
    """level: {id: heights} for the freeways, which network.py finds for the whole city. -> list of {id, kind, p: stations, z, tilt, l, r}: the deck runs from l to r metres left of the line, z + tilt * offset high."""
    tree = cKDTree(pts[:, :2]); W = []
    for w in lines():
        p = w["p"]; q = (p[:, 0] > box[0] - 5) & (p[:, 0] < box[2] + 5) & (p[:, 1] > box[1] - 5) & (p[:, 1] < box[3] + 5)
        if q.sum() < 2: continue
        a, b = np.where(q)[0][[0, -1]]; p = p[a:b + 1]; free = level is not None and w["id"] in level; z = level[w["id"]][a:b + 1].copy() if free else heights(p, pts, tree)
        lean = np.zeros(len(p))
        if free: z, lean = refine(p, z, pts, tree)
        if z is not None: W.append({**w, "p": p, "z": z, "lean": lean, "from": a, "free": free})
    # every deck point goes to the closest line whose height fits; so two carriageways on one deck share it at the middle
    best, who, sta, off = np.full(len(pts), 1e9), np.full(len(pts), -1), np.zeros(len(pts), int), np.zeros(len(pts))
    for n, w in enumerate(W):
        d, nor = normals(w["p"]); k = np.unique(np.concatenate([np.asarray(q, int) for q in tree.query_ball_point(w["p"], REACH)])); dist, i = cKDTree(w["p"]).query(pts[k, :2]); rel = pts[k, :2] - w["p"][i]; al, si = (rel * d[i]).sum(1), (rel * nor[i]).sum(1)
        fit = (np.abs(al) <= STEP) & (np.abs(pts[k, 2] - w["z"][i] - w["lean"][i] * si) < .4 + (.04 if w["free"] else .08) * np.abs(si)) & (np.abs(si) < best[k]); k, i, si = k[fit], i[fit], si[fit]; best[k], who[k], sta[k], off[k] = np.abs(si), n, i, si
    out = []
    for n, w in enumerate(W):
        m = who == n; w.update(l=np.full(len(w["p"]), np.nan), r=np.full(len(w["p"]), np.nan), tilt=np.zeros(len(w["p"])))
        for i in range(len(w["p"])):
            k = np.where(m & (np.abs(sta - i) <= 1))[0]
            if len(k) < 12: continue
            o = off[k]; h = np.histogram(o, np.arange(-REACH, REACH + .1, .5))[0] > 0; c = int(np.clip((np.median(o) + REACH) / .5, 0, len(h) - 1)); a = b = c
            while a > 1 and (h[a - 1] or h[a - 2]): a -= 1                       # outwards until a gap of a metre
            while b < len(h) - 2 and (h[b + 1] or h[b + 2]): b += 1
            w["l"][i], w["r"][i] = a * .5 - REACH, (b + 1) * .5 - REACH; q = (o > w["l"][i]) & (o < w["r"][i])
            if q.sum() > 12 and np.ptp(o[q]) > 3: A = np.polyfit(o[q], pts[k[q], 2], 1); w["tilt"][i] = np.clip(A[0], -.12, .12)
            w["z"][i] = np.median(pts[k[q], 2] - w["tilt"][i] * o[q])
            if w["free"]:     # an upper deck begins where this one seems to end: its edge was not seen
                q = np.array(tree.query_ball_point(w["p"][i], REACH), int); rel = pts[q, :2] - w["p"][i]; d, nor = normals(w["p"]); s = rel @ nor[i]; q = (np.abs(rel @ d[i]) < STEP) & (pts[q, 2] > w["z"][i] + 3)
                if any((q & (np.abs(s - w[c][i]) < 1.5)).sum() > 5 for c in "lr"): w["l"][i] = w["r"][i] = np.nan
        if w["free"]: out.append(w); continue
        ok = np.isfinite(w["l"]) & np.isfinite(w["z"])
        if ok.sum() < 2: continue
        x = np.arange(len(ok))
        for f in ("l", "r", "tilt", "z"):
            v = np.interp(x, x[ok], w[f][ok]); w[f] = np.array([np.median(v[max(0, i - 2):i + 3]) for i in x]) if len(x) > 4 and f != "z" else v
        out.append(w)
    return out


def grade(R, pts):
    """Share of deck points that lie on a ribbon (within NEAR), and share of ribbon area that no deck point supports."""
    on = np.zeros(len(pts), bool); tree = cKDTree(pts[:, :2]); empty = area = 0
    for w in R:
        p, (d, nor) = w["p"], normals(w["p"]); k = np.unique(np.concatenate([np.asarray(q, int) for q in tree.query_ball_point(p, REACH + 2)])); i = cKDTree(p).query(pts[k, :2])[1]; rel = pts[k, :2] - p[i]; si, al = (rel * nor[i]).sum(1), (rel * d[i]).sum(1); f = np.clip(i + al / STEP, 0, len(p) - 1); at = lambda v: np.interp(f, np.arange(len(p)), v)
        q = (np.abs(al) <= STEP) & (si > at(w["l"]) - .3) & (si < at(w["r"]) + .3) & (np.abs(pts[k, 2] - at(w["z"]) - at(w["tilt"]) * si) < NEAR); on[k[q]] = True
        for i in range(len(p)): o = np.arange(w["l"][i] + .5, w["r"][i], 1.); c = p[i] + nor[i] * o[:, None]; area += len(o); empty += int((tree.query(c)[0] > 1.).sum()) if len(o) else 0
    return on, empty / max(1, area)


def thin(q):
    """Which stations to keep: only those where the line, height, edges or tilt bend."""
    keep = [0]
    while keep[-1] < len(q) - 1:
        a = keep[-1]; b = a + 1
        while b + 1 < len(q) and (np.abs(q[a + 1:b + 1] - q[a] - (q[b + 1] - q[a]) * (np.arange(1, b - a + 1) / (b + 1 - a))[:, None]) < (.3, .3, .15, .5, .5, .2, .2)[:q.shape[1]]).all(): b += 1
        keep.append(b)
    return keep


def pack(R):
    """Bytes: only stations where the line, height or edges really bend are kept; 0.1 m steps."""
    import brotli
    out, kept = [], 0
    for w in R:
        q = np.column_stack([w["p"], w["z"], w["l"], w["r"], w["tilt"] * 10]); keep = thin(q); v = np.round(q[keep] * 10).astype("i4"); v[1:] -= v[:-1].copy(); out.append(v); kept += len(keep)
    if not out: return 0, 0
    v = np.concatenate(out); u = ((v << 1) ^ (v >> 31)).astype("<u4").T; return len(brotli.compress(b"".join((u >> s & 255).astype("u1").tobytes() for s in (0, 8, 16)), quality=11)), kept


def square(job):
    """One square of the city run, with the levels of the freeways -> its ribbons, and how much they explain; of a freeway only {id, station: left and right edge}."""
    from city import points
    from download import SQ
    q, level = job; box = np.array([q[0], q[1], q[0] + 1, q[1] + 1.]) * SQ
    if not any(((w["p"] > box[:2] - 5) & (w["p"] < box[2:] + 5)).all(1).any() for w in lines()): return q, [], {}, np.zeros((0, 3))
    big = box + [-20, -20, 20, 20]; xyz, att = points(big); pts = xyz[att[:, 0] == 17].astype("f8")
    if len(pts) < 50: return q, [], {}, np.zeros((0, 3))
    R = ribbons(pts, box, level); ins = ((pts[:, :2] >= box[:2]) & (pts[:, :2] < box[2:])).all(1); out = []; free = {}
    for w in R:
        if w["free"]:
            for i, (p, l, r) in enumerate(zip(w["p"], w["l"], w["r"])):
                if (p >= box[:2]).all() and (p < box[2:]).all() and np.isfinite(l + r): free[w["id"], w["from"] + i] = float(l), float(r)
        else: out.append({**{k: w[k] for k in ("id", "kind", "lanes", "both")}, "s": np.column_stack([w["p"], w["z"], w["l"], w["r"], w["tilt"] * 10])})
    return q, out, free, pts[ins]


def inside(v):
    """Points a metre apart all over a ribbon."""
    _, n = normals(v[:, :2]); out = [np.zeros((0, 3))]
    for a, b, p, q in zip(v[:-1], v[1:], n[:-1], n[1:]):
        for t in np.arange(0, 1, 1 / max(1, np.hypot(*(b[:2] - a[:2])))):
            c, m = a + (b - a) * t, p + (q - p) * t; o = np.arange(c[3] + .5, c[4], 1.); out.append(np.column_stack([c[0] + m[0] * o, c[1] + m[1] * o, c[2] + c[5] / 10 * o]))
    return np.concatenate(out)


def walls(W):
    """Adds to every station whether the deck really ends there: 1 left, 2 right, 3 both. Where another ribbon goes on at the same height, the road goes on."""
    P = [inside(w["s"]) for w in W]; who = np.repeat(np.arange(len(P)), [len(p) for p in P]); P = np.concatenate(P); tree = cKDTree(P[:, :2])
    for n, w in enumerate(W):
        v = w["s"]; _, nor = normals(v[:, :2]); end = np.zeros((len(v), 2), int)
        for k, (c, side) in enumerate(((3, -1.3), (4, 1.3))):
            o = v[:, c] + side; near = tree.query_ball_point(v[:, :2] + nor * o[:, None], 1.6); z = v[:, 2] + v[:, 5] / 10 * o
            end[:, k] = [not any(who[q] != n and abs(P[q, 2] - z[i]) < 1.2 for q in near[i]) for i in range(len(v))]
        if len(v) > 4: end = nd.median_filter(end, (5, 1), mode="nearest")     # no wall of a single station, no hole either
        v = v.copy()
        for k, (c, side) in enumerate(((3, -1), (4, 1))):     # an open edge reaches over to its neighbor, so that no gap runs along the road
            o = v[:, c]; e = np.column_stack([v[:, :2] + nor * o[:, None], v[:, 2] + v[:, 5] / 10 * o]); more = np.zeros(len(v))
            for i, near in enumerate(tree.query_ball_point(e[:, :2], 3.)):
                near = [q for q in near if who[q] != n and abs(P[q, 2] - e[i, 2]) < 1.2]
                if near and not end[i, k]: more[i] = min(2.5, np.hypot(*(P[near, :2] - e[i, :2]).T).min())     # the points of a ribbon stop half a meter inside its edge, so the two overlap a little
            v[:, c] += side * more
        v = np.column_stack([v, end[:, 0] + 2 * end[:, 1]]); w["s"] = np.round(v[thin(v)], 1).tolist()
    return P


SLAB = 1.8        # from the road down to where a building may reach: the deck is 1.4 m thick


def trim(n, h, depth=0):
    """A roof piece n and the deck points over it, as (u, v in cells, highest allowed roof): cuts away exactly what stands in the road and lowers that part."""
    if n["t"] == 0 or not len(h): return n
    a0, a1, b0, b1 = n["r"]; top = n["a"] + max(0, n["b"]); h = h[(h[:, 0] > a0 - 2) & (h[:, 0] < a1 + 2) & (h[:, 1] > b0 - 2) & (h[:, 1] < b1 + 2) & (h[:, 2] < top)]
    if not len(h): return n
    lo, hi = np.floor(h[:, :2].min(0) - 2), np.ceil(h[:, :2].max(0) + 2); size = max(1, (a1 - a0) * (b1 - b0))
    ways = [(gain, x, int(p)) for gain, x, p in (((lo[0] - a0) * (b1 - b0), 0, lo[0]), ((a1 - hi[0]) * (b1 - b0), 0, hi[0]), ((lo[1] - b0) * (a1 - a0), 1, lo[1]), ((b1 - hi[1]) * (a1 - a0), 1, hi[1])) if (a0 + 1 < p < a1 - 1 if x == 0 else b0 + 1 < p < b1 - 1)]
    if not ways and depth < 7 and len(h) * 4 < .6 * size and max(a1 - a0, b1 - b0) > 16: x = int(b1 - b0 > a1 - a0); ways = [(1, x, (b0 + b1) // 2 if x else (a0 + a1) // 2)]    # a road across a corner: halve and look again
    if not ways:
        flat = float(np.floor((h[:, 2].min()) * 10) / 10); return {"r": n["r"], "t": 1 if flat >= 2.5 else 0, "a": flat, "b": 0}
    _, x, p = max(ways); keep = n["t"] == 1 or (n["t"] == 2 and x == 0) or (n["t"] == 3 and x == 1); part = {"t": n["t"], "a": n["a"], "b": n["b"]} if keep else {"t": 1, "a": round(n["a"] + max(0, n["b"]) / 2, 1), "b": 0}
    return {"r": n["r"], "x": x, "p": p, "k": [trim({**part, "r": r}, h, depth + 1) for r in (((a0, p, b0, b1), (p, a1, b0, b1)) if x == 0 else ((a0, a1, b0, p), (a0, a1, p, b1)))]}


def clear(trees, P, tree):
    """No building stands in a road deck: the last word after fitting, whatever the points said. P: points all over the decks, tree: cKDTree of them."""
    from fit import S
    def walk(n, h): return {**n, "k": [walk(k, h) for k in n["k"]]} if "k" in n else trim(n, h)
    out = []
    for t in trees:
        n = np.array(t["n"]) * S; c, s = np.cos(t["ang"]), np.sin(t["ang"]); m = np.array(t["lo"]) + n / 2; k = tree.query_ball_point((m[0] * c - m[1] * s, m[0] * s + m[1] * c), np.hypot(*n) / 2 + 2)
        if k: q = P[k]; h = np.column_stack([(q[:, 0] * c + q[:, 1] * s - t["lo"][0]) / S, (-q[:, 0] * s + q[:, 1] * c - t["lo"][1]) / S, q[:, 2] - SLAB - t["base"]]); t = {**t, "tree": walk(t["tree"], h)}
        out.append(t)
    return out


def touching(rows, P, tree):
    """Which buildings still reach into a deck: rows as pack.pieces() gives them."""
    bad = {}
    for x, y, an, w, d, base, a, b, t, i in rows:
        k = tree.query_ball_point((x, y), np.hypot(w, d) / 2)
        if not k: continue
        q = P[k]; c, s = np.cos(an), np.sin(an); u, v = (q[:, 0] - x) * c + (q[:, 1] - y) * s, -(q[:, 0] - x) * s + (q[:, 1] - y) * c; n = int(((np.abs(u) < w / 2) & (np.abs(v) < d / 2) & (base + a + max(0, b) > q[:, 2] - 1.4)).sum())
        if n: bad[int(i)] = bad.get(int(i), 0) + n
    return bad


def whole(workers=6):
    import freeways
    from concurrent.futures import ProcessPoolExecutor
    from download import SQ, squares
    from network import levels, ways
    out = RAW.parent / "spikes" / "pointcloud"; Z = levels(workers); every = squares()
    with ProcessPoolExecutor(workers) as ex: rows = list(ex.map(square, [(q, Z) for q in every], chunksize=4))
    n = {w["id"]: k for k, w in enumerate(ways())}; D, G = freeways.build(Z, {(n[k], i): v for r in rows for (k, i), v in r[2].items()}, sorted({(int(a), int(b)) for w in ways() for a, b in np.floor(w["p"] / SQ)}), workers)
    W = [w for r in rows for w in r[1]] + D; walls(W); G = freeways.done(G); (out / "decks.json").write_text(json.dumps(W, separators=(",", ":"))); (out / "freeways.json").write_text(json.dumps(G, separators=(",", ":")))
    P = np.concatenate([inside(np.array(w["s"])) for w in W]); tree = cKDTree(P[:, :2]); pts = np.concatenate([r[3] for r in rows]); on = np.array([any(abs(P[q, 2] - z) < NEAR for q in k) for k, z in zip(tree.query_ball_point(pts[::50, :2], .8), pts[::50, 2])])
    print("edges that carry a wall:", f"{np.mean([(s[6] % 2 + s[6] // 2) / 2 for w in W for s in w['s']]):.0%}"); print(f"{len(W)} decks, {len(G)} ribbons on the ground; {on.mean():.1%} of {len(pts):,} deck points (every 50th looked at) within {NEAR} m of a deck")


def main():
    from city import TEST, points
    if sys.argv[1] == "all": return whole()
    from download import SQ
    name = sys.argv[1]
    if name in TEST: x, y = Transformer.from_crs(4326, 32610, always_xy=True).transform(*TEST[name][::-1]); x, y = round(x - X0), round(y - Y0); box = np.array([x - 250, y - 250, x + 250, y + 250.])
    else: i, j = map(int, name.split("_")); box = np.array([i, j, i + 1, j + 1.]) * SQ
    xyz, att = points(box); pts = xyz[att[:, 0] == 17].astype("f8"); print(len(pts), "deck points")
    if len(pts) < 50: return
    R = ribbons(pts, box); on, empty = grade(R, pts); size, kept = pack(R); print(f"{len(R)} ribbons, {sum(np.hypot(*np.diff(w['p'], axis=0).T).sum() for w in R)/1000:.1f} km; {on.mean():.1%} of deck points within {NEAR} m of a ribbon; {empty:.1%} of the ribbon area has no point under it; {size} bytes, {kept} stations")
    if len(sys.argv) > 2:
        from PIL import Image, ImageDraw
        im = Image.new("RGB", (1000, 1000), "white"); q = ImageDraw.Draw(im); T = lambda c: [((a - box[0]) * 2, 1000 - (b - box[1]) * 2) for a, b in c]
        for w in sorted(R, key=lambda w: w["z"].mean()): _, nor = normals(w["p"]); h = int(np.clip((w["z"].mean() - pts[:, 2].min()) / np.ptp(pts[:, 2]) * 150, 0, 150)); q.polygon(T(np.r_[w["p"] + nor * w["l"][:, None], (w["p"] + nor * w["r"][:, None])[::-1]]), fill=(90 + h, 100 + h, 130 + h // 2), outline="black")
        for a, b in T(pts[~on, :2]): q.point((a, b), fill="red")
        im.save(sys.argv[2])


if __name__ == "__main__":
    main()
