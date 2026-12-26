"""Real street widths from the city's own curb lines (DataSF "Curbs and Islands", emxt-b6yg, public domain).

    DEATHFOG_DATA=<folder> python tools/game/curbs.py        fetches them into raw/sf_curbs.json.gz (2 MB)

How a street gets its width: every 4 m a line is drawn across it, left and right, to the first curb that runs along the street. The
middle value of a block counts, so driveways, bulb-outs and corners do not. A median island is not a curb of the street, unless the
map has a roadway of its own on its other side. The curb file lies about 1.6 m beside the map (another datum) and the buildings 0.4 m:
both offsets are measured over the whole city, and the curbs are laid where the buildings are. Then a street's line is moved to the
middle between its curbs.
"""
from __future__ import annotations

import gzip
import json
import sys
import urllib.request
from collections import defaultdict
from pathlib import Path

import numpy as np
import shapely

ROOT = Path(__file__).resolve().parents[2]
sys.path[:0] = [str(ROOT), str(Path(__file__).resolve().parent)]

from microclimate.live.roadnet import X0, Y0  # noqa: E402
from roadshape import arc_len, at_arc  # noqa: E402

# @sec: constants
URL = "https://data.sf.gov/resource/emxt-b6yg.geojson?$limit=50000"
STEP_M, FAR_M = 4.0, 26.0     # spacing of the lines across a street, and how far they look to each side
ALONG = 0.94                  # a curb this parallel (cosine) belongs to the street; corners and driveways are not
LEAST_W, MOST_W = 5.0, 30.0   # curb to curb; anything else is a misreading
MOVE_M = 2.5                  # furthest a street's line is moved to its middle
SHARE = 0.3                   # least share of a block's lines that must find both curbs


# @sec: file
def fetch(path):
    """Download the curb lines and keep them as short integer lists: { "c": curbs, "i": islands }, scene centimetres, each line x, z, dx, dz, ..."""
    from pyproj import Transformer

    tf = Transformer.from_crs(4326, 32610, always_xy=True)
    with urllib.request.urlopen(URL, timeout=300) as r:
        feats = json.load(r)["features"]
    out = {"c": [], "i": []}
    for f in feats:
        g = f["geometry"]
        if not g:
            continue
        for ln in [g["coordinates"]] if g["type"] == "LineString" else g["coordinates"]:
            a = np.array(ln, float)[:, :2]
            x, y = tf.transform(a[:, 0], a[:, 1])
            p = shapely.get_coordinates(shapely.simplify(shapely.linestrings(np.column_stack([x - X0, Y0 - y])), 0.05))
            q = np.round(p * 100).astype(int)
            out["i" if f["properties"].get("layer") == "ISLANDS" else "c"].append(np.vstack([q[:1], np.diff(q, axis=0)]).ravel().tolist())
    path.write_bytes(gzip.compress(json.dumps(out, separators=(",", ":")).encode(), 9))
    return {k: len(v) for k, v in out.items()}


def load(path):
    """-> (curb lines, island lines), each a list of (n, 2) arrays in scene metres."""
    d = json.loads(gzip.decompress(Path(path).read_bytes()))
    return tuple([np.cumsum(np.array(v).reshape(-1, 2), axis=0) / 100 for v in d[k]] for k in "ci")


# @sec: measuring
def _pieces(lines):
    """Straight pieces of polylines. -> (starts, ends, number of the line)."""
    a, b = np.vstack([p[:-1] for p in lines]), np.vstack([p[1:] for p in lines])
    own = np.repeat(np.arange(len(lines)), [len(p) - 1 for p in lines])
    k = np.hypot(*(b - a).T) > 0.02
    return a[k], b[k], own[k]


def _cast(P, N, own, pieces, skip_own=False, along=0.0):
    """Distance from each point P along N to the nearest piece that runs along the street, inf where there is none within FAR_M."""
    a, b, o = pieces
    tree = shapely.STRtree(shapely.linestrings(np.stack([a, b], 1)))
    r, s = tree.query(shapely.linestrings(np.stack([P, P + N * FAR_M], 1)), predicate="intersects")
    d, n = b[s] - a[s], N[r]
    den = n[:, 0] * d[:, 1] - n[:, 1] * d[:, 0]
    k = np.abs(den) > along * np.hypot(*d.T)
    k &= np.abs(den) > 1e-9
    if skip_own:
        k &= o[s] != own[r]
    r, s, d, den = r[k], s[k], d[k], den[k]
    w = a[s] - P[r]
    out = np.full(len(P), np.inf)
    np.minimum.at(out, r, (w[:, 0] * d[:, 1] - w[:, 1] * d[:, 0]) / den)
    return out


def _across(edges, use, step):
    """Lines across the streets, away from the corners. -> (points, unit vectors to the right, edge of each)."""
    P, N, own = [], [], []
    for i in use:
        xy = edges[i]["xy"]
        arc = arc_len(xy)
        L = arc[-1]
        if L < 16:
            continue
        cut = min(12.0, 0.3 * L)
        s = np.arange(cut, L - cut + 0.1, step)
        t = at_arc(xy, arc, np.minimum(s + 1, L)) - at_arc(xy, arc, np.maximum(s - 1, 0))
        t /= np.maximum(np.hypot(*t.T), 1e-9)[:, None]
        P.append(at_arc(xy, arc, s))
        N.append(np.column_stack([-t[:, 1], t[:, 0]]))
        own.append(np.full(len(s), i))
    return np.vstack(P), np.vstack(N), np.concatenate(own)


def _measure(edges, curbs, islands, use):
    """-> edge -> (room to the left, to the right, share of lines that found both, unit vector to the right)."""
    P, N, own = _across(edges, use, STEP_M)
    kerb, isle, road = _pieces(curbs), _pieces(islands), _pieces([e["xy"] for e in edges])
    side = []
    for sg in (-1, 1):
        c, i, r = (_cast(P, sg * N, own, q, q is road, k) for q, k in ((kerb, ALONG), (isle, 0.5), (road, 0.7)))
        side.append(np.where(r < c, np.where(i < r, i, r / 2), c))  # another roadway before the curb: up to the island between them, or half way
    return _by_street(side, N, own)


def _by_street(side, N, own):
    """The middle value of a street's lines on either side."""
    ok = np.isfinite(side[0]) & np.isfinite(side[1])
    out = {}
    for i, idx in zip(*_groups(own)):
        k = idx[ok[idx]]
        if len(k) >= max(2, SHARE * len(idx)):
            out[i] = (float(np.median(side[0][k])), float(np.median(side[1][k])), len(k) / len(idx), N[k].mean(0))
    return out


def _groups(own):
    """Numbers that occur, and where each one does."""
    u, at = np.unique(own, return_index=True)
    return u.tolist(), np.split(np.arange(len(own)), at[1:])


def datum_shift(found):
    """The offset (x, z) of the curb file against the map: what moves most streets to the middle between their curbs."""
    off = np.array([(r - l) / 2 for l, r, _, _ in found.values()])
    n = np.array([v[3] for v in found.values()])
    v = np.zeros(2)
    for _ in range(30):
        w = 1 / np.maximum(np.abs(off - n @ v), 0.2)
        v = np.linalg.solve((n * w[:, None]).T @ n, (n * w[:, None]).T @ off)
    return v


def house_shift(edges, use, walls):
    """The same offset for the buildings: fronts stand as far from the street on one side as on the other, taken over the whole city."""
    P, N, own = _across(edges, use, 3 * STEP_M)
    near = shapely.STRtree(walls).query(shapely.linestrings(np.stack([P - N * FAR_M, P + N * FAR_M], 1)), predicate="intersects")[1]
    rings = [shapely.get_coordinates(p) for p in shapely.get_exterior_ring(shapely.get_parts(walls[np.unique(near)]))]
    q = _pieces([r for r in rings if len(r) > 1])
    return datum_shift(_by_street([_cast(P, sg * N, own, q, along=0.98) for sg in (-1, 1)], N, own))


def _center(edges, pos, off, log):
    """Move junctions so that every measured street runs along its middle. off: edge -> (metres to the right, unit vector). -> nodes moved"""
    from scipy.sparse import coo_matrix, identity
    from scipy.sparse.linalg import spsolve

    ids, rows, cols, val, b = {}, [], [], [], []
    for i, (o, n) in off.items():
        for q in (edges[i]["a"], edges[i]["b"]):
            k = ids.setdefault(q, len(ids))
            rows += [len(b)] * 2
            cols += [2 * k, 2 * k + 1]
            val += [n[0], n[1]]
            b.append(o)
    A = coo_matrix((val, (rows, cols)), shape=(len(b), 2 * len(ids))).tocsr()
    d = spsolve((A.T @ A + 0.05 * identity(2 * len(ids))).tocsc(), A.T @ np.array(b)).reshape(-1, 2)
    d *= np.minimum(1, MOVE_M / np.maximum(np.hypot(*d.T), 1e-9))[:, None]
    for e in edges:
        da, db = (d[ids[q]] if q in ids else np.zeros(2) for q in (e["a"], e["b"]))
        if da.any() or db.any():
            f = (arc_len(e["xy"]) / max(arc_len(e["xy"])[-1], 1e-9))[:, None]
            e["xy"] = e["xy"] + da * (1 - f) + db * f
    for q, k in ids.items():
        pos[q] = (pos[q][0] + d[k][0], pos[q][1] + d[k][1])
    log(f"junctions moved to the middle of their streets: {len(ids)}, middle value {np.median(np.hypot(*d.T)):.2f} m, most {np.hypot(*d.T).max():.2f} m")
    return ids


# @sec: widths
def real_widths(edges, pos, path, walls, box=None, log=print):
    """Set e['w'] from the curbs, and move the streets to the middle between them. box: only streets whose middle lies in (x0, z0, x1, z1). -> stats"""
    curbs, islands = load(path)
    ground = [i for i, e in enumerate(edges) if not e["flags"] & 3]
    v = datum_shift({i: q for i, q in _measure(edges, curbs, islands, ground).items() if q[2] > 0.8})
    to = house_shift(edges, ground, walls)
    curbs, islands = [p - v + to for p in curbs], [p - v + to for p in islands]
    mid = {i: at_arc(edges[i]["xy"], arc_len(edges[i]["xy"]), np.array([arc_len(edges[i]["xy"])[-1] / 2]))[0] for i in ground}
    use = [i for i in ground if box is None or (box[0] <= mid[i][0] <= box[2] and box[1] <= mid[i][1] <= box[3])]
    found = {i: q for i, q in _measure(edges, curbs, islands, use).items() if LEAST_W <= q[0] + q[1] <= MOST_W}
    _center(edges, pos, {i: ((r - l) / 2, n) for i, (l, r, _, n) in found.items()}, log)
    was = np.array([edges[i]["w"] for i in found])
    for i, (l, r, _, _) in found.items():
        edges[i]["w"], edges[i]["curb"] = l + r, 1
    # a piece too short to measure, or without curbs in the file, is as wide as the same street next to it
    at = defaultdict(list)
    for i in use:
        for q in (edges[i]["a"], edges[i]["b"]):
            at[q].append(i)
    todo, filled = [i for i in use if i not in found], 0
    for _ in range(4):
        got = {}
        for i in todo:
            e = edges[i]
            near = [edges[j]["w"] for q in (e["a"], e["b"]) for j in at[q] if edges[j].get("curb") and e["name"] != "(unnamed)" and all(edges[j][k] == e[k] for k in ("name", "lf", "lb"))]
            if near:
                got[i] = float(np.mean(near))
        for i, w in got.items():
            edges[i]["w"], edges[i]["curb"] = w, 2
        filled += len(got)
        todo = [i for i in todo if i not in got]
    now = np.array([edges[i]["w"] for i in found])
    st = {"curb_shift": [round(float(c), 2) for c in v], "house_shift": [round(float(c), 2) for c in to], "streets": len(use), "measured": len(found), "from_neighbour": filled, "by_class": len(todo),
          "width_before": round(float(np.median(was)), 1), "width_now": round(float(np.median(now)), 1), "over_2m_off_before": round(float((np.abs(now - was) > 2).mean()), 2)}
    log("curbs: " + json.dumps(st))
    return st


if __name__ == "__main__":
    from microclimate.paths import data_dir

    to = data_dir() / "raw" / "sf_curbs.json.gz"
    print(fetch(to), to, to.stat().st_size, "bytes")
