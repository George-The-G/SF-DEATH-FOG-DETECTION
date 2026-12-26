"""House fronts: one style for every building, by rule from the city's own records (no photos, nothing by hand).

    node spikes/pointcloud/fronts.mjs <dir>;  python spikes/pointcloud/fronts.py <dir>;  node spikes/pointcloud/fronts.mjs <dir> --pack

Records, all from data.sf.gov: the assessor's roll (year, use, stories, construction), building footprints (which parcel a building
stands on), parcels (which lots belong to one building) and the Tall Building Inventory (what the walls are made of, story height).
Writes fronts.bin: for every building two bytes. First the style (0 to 31, STYLES) + 32 x how its ground floor is used
(0 plain, 1 garage, 2 shops); then the side that faces the street (0 to 3: +x, -z, -x, +z in the building's own directions) + 4 x the
corner (0 none, 1 the next side too, 2 the one before, 3 all sides). First all first bytes, then all second ones.
"""
import collections
import csv
import json
import re
import sys
import urllib.parse
import urllib.request
from pathlib import Path

import numpy as np
import shapely
from pyproj import Transformer
from scipy.spatial import cKDTree

X0, Y0, YEAR = 540100, 4171500, 2025
STYLES = ["plain", "victorian", "edwardian", "marina", "sunset", "modern_house", "old_apartment", "mid_apartment", "condo", "warehouse", "masonry_office",
          "concrete_tower", "band_office", "glass_office", "glass_homes", "civic", "church", "shed", "fins", "pyramid", "garage", "store"]  # the order is that of site/v3/city/fronts.js
S = {n: i for i, n in enumerate(STYLES)}
# The two towers no rule can guess: a lattice of white fins over glass, and white quartz panels. By the name in the Tall Building Inventory.
NAMED = {"Salesforce Tower": "fins", "Transamerica Pyramid": "pyramid"}
FLAT_BOTTOM = 3.5  # m: two faces are both fronts when a street is this much farther from the second one, at most


def table(name, select, to, where=None):
    """One data set of data.sf.gov as csv rows, kept on disk."""
    if not to.exists():
        q = {"$select": select, "$limit": "400000", **({"$where": where} if where else {})}
        urllib.request.urlretrieve(f"https://data.sf.gov/resource/{name}.csv?{urllib.parse.urlencode(q)}", to)
    csv.field_size_limit(10 ** 9)
    with open(to, encoding="utf-8") as f:
        return list(csv.DictReader(f))


def num(v):
    try:
        return float(v or 0)
    except ValueError:
        return 0.0


HOUSE = {"D", "DD", "DA", "DF", "TH", "THBM", "PD", "DBM", "XV", "DCON"}
FLATS = {"F", "F2", "FA", "FS", "TIC", "TIF", "DD5", "F5", "A"}
APART = {"A5", "A15", "TIA", "CO", "COS", "RH", "FS5", "FS15", "AC", "TI15", "DA5", "DA15", "ACG", "AG", "A5G", "N2", "RH1"}
CONDO = {"Z", "ZBM", "ZEU", "LZ", "LZBM", "TS", "TSF", "TSU"}
SHOPS = {"C", "CZ", "CD", "C1", "CG", "C1G", "B", "BZ", "FS", "FS5", "FS15", "AC", "ACG", "F2", "CM", "RH1", "HC", "OC", "S"}
OFFICE = {"O", "OZ", "OG", "OC", "OCL", "OCM", "OCH", "OAL", "OAH", "OBM", "OMD", "OZEU", "O35", "OA", "OA5", "OA15"}
HOTEL = {"H1", "H2", "H", "HC", "HG", "M"}
WORK = {"I", "IW", "IZ", "IXG", "IG", "IX", "IDC", "U", "UG", "G", "GG"}
CIVIC = {"E", "EG", "LIBG", "ECG", "EC", "T", "N1", "N1G", "CONG", "POLG", "FIRG", "X"}


def style(use, year, height, area, stories, made, wide):
    """The rule. height: of the building as the laser saw it, m; area: ground covered, m2; made: walls in the Tall Building Inventory; wide: width of the front, m."""
    tall, old = height > 42, 0 < year < 1941
    if made is not None:  # a tower with a record of its own
        homes = use in APART | CONDO or made["homes"]
        if made["walls"] == "glass": return "glass_homes" if homes else "glass_office"
        if year and year < 1941: return "masonry_office"
        if homes: return "glass_homes" if year >= 1998 else "mid_apartment"
        return "band_office" if made["walls"] == "mixed" else "concrete_tower"
    if use == "W": return "church"
    if use in {"PL", "PLG"}: return "garage" if height > 6 else "shed"
    if area < 28 and height < 5: return "shed"
    if use in OFFICE | HOTEL | {"B"} or (tall and use not in APART | CONDO):
        if height < 9: return "store"
        if not year: return "concrete_tower" if tall else "band_office"
        if old: return "masonry_office"
        if use in HOTEL and year < 1998: return "mid_apartment" if not tall else "concrete_tower"
        return "glass_office" if year >= 1988 else "concrete_tower" if tall or year < 1965 else "band_office"
    if use in WORK: return "warehouse" if height > 4.5 else "shed"
    if use in CIVIC: return "civic" if height > 7 or old else "modern_house"
    if use in {"C", "CZ", "CD", "C1", "CG", "C1G", "S", "CM"}: return "store" if height < 9 else ("masonry_office" if old and height > 16 else "edwardian" if old else "condo")
    if use in CONDO and use.startswith("LZ") and old: return "warehouse"
    homes = use in HOUSE | FLATS | APART | CONDO
    if homes and (height > 15.5 or (use in APART and wide > 12) or (use in CONDO and area > 420)):
        if tall and year >= 1995: return "glass_homes"
        return "old_apartment" if old else "condo" if year >= 1985 else "mid_apartment"
    if homes or (not use and 5 < height < 13 and 45 < area < 260):
        if not year: return "sunset" if height < 8.5 else "edwardian"
        if year <= 1900: return "victorian"
        if year < 1920: return "edwardian" if height > 6.5 or use not in HOUSE else "marina"
        if year < 1936: return "marina"
        if year < 1962: return "sunset"
        return "modern_house" if area < 260 else "condo"
    if tall: return "concrete_tower"
    if area > 900 and height < 14: return "warehouse"
    return "civic" if area > 700 else "plain"


def main(out):
    P = np.fromfile(out / "parts.f64").reshape(-1, 9)
    n = int(P[:, 8].max()) + 1
    ident = P[:, 8].astype(int)
    size = P[:, 3] * P[:, 4]
    top = P[:, 5] + np.maximum(P[:, 6], 0)
    area = np.bincount(ident, size, n)
    cx, cz = np.bincount(ident, size * P[:, 0], n) / area, np.bincount(ident, size * P[:, 1], n) / area
    big = np.lexsort((-size, ident))
    big = big[np.r_[True, np.diff(ident[big]) > 0]]  # the largest part of every building
    height = np.zeros(n)
    np.maximum.at(height, ident[size > 0.08 * area[ident]], top[size > 0.08 * area[ident]])
    first = np.searchsorted(ident, np.arange(n))  # its first part: laser.js takes the building's directions from it
    print(n, "buildings")

    tf = Transformer.from_crs(4326, 32610, always_xy=True)
    metres = lambda g: shapely.transform(g, lambda p: (lambda e, m: np.column_stack([e - X0, Y0 - m]))(*tf.transform(p[:, 0], p[:, 1])))
    foot = [f for f in table("ynuv-fyni", "area_id,mblr,p2010_name,hgt_mediancm,shape", out / "foot.csv") if f["shape"]]
    shape = metres(shapely.from_wkt([f["shape"] for f in foot]))
    at = shapely.points(P[big, 0], P[big, 1])
    tree = shapely.STRtree(shape)
    whose = np.full(n, -1)
    who, which = tree.query(at, predicate="within")
    whose[who] = which
    lost = np.where(whose < 0)[0]
    (i, j), d = tree.query_nearest(at[lost], max_distance=4, return_distance=True, all_matches=False)
    whose[lost[i]] = j
    print(f"on a known footprint: {(whose >= 0).mean():.1%}")

    roll = table("wv5m-vpq2", "parcel_number,block,lot,use_code,property_class_code,year_property_built,number_of_stories,number_of_units,construction_type,lot_frontage,property_area,the_geom", out / "roll.csv", f"closed_roll_year={YEAR}")
    base = {p["blklot"]: p["mapblklot"] for p in table("acdm-wktn", "blklot,mapblklot,active", out / "parc.csv")}
    lots = collections.defaultdict(list)
    for r in roll:
        for key in {r["parcel_number"], base.get(r["parcel_number"], r["parcel_number"])}:
            lots[key].append(r)
    vacant = re.compile(r"^(V|UWL|TDR|PZ|GZ)")

    def record(rows):
        """Use, year and stories of a parcel. Of many owners in one building the most common one counts."""
        rows = [r for r in rows if not vacant.match(r["property_class_code"])] or []
        if not rows: return "", 0, 0, False
        years = [int(num(r["year_property_built"])) for r in rows if 1840 < num(r["year_property_built"]) <= YEAR]
        uses = collections.Counter(r["property_class_code"] for r in rows)
        return uses.most_common(1)[0][0], (collections.Counter(years).most_common(1)[0][0] if years else 0), max(num(r["number_of_stories"]) for r in rows), any(u in SHOPS for u in uses)

    # towers: what the inventory says
    with urllib.request.urlopen("https://data.sf.gov/resource/5kya-mfst.json?$limit=500") if not (out / "tall.json").exists() else open(out / "tall.json", "rb") as f:
        tall = json.load(f)
    outline = metres(shapely.from_geojson([json.dumps(t["polygon"]) for t in tall]))
    made = {}
    who, which = shapely.STRtree(outline).query(at, predicate="within")
    for b, k in zip(who, which):
        t, w = tall[k], (tall[k].get("facade_material") or "").lower()
        stone = re.search(r"concrete|stone|granite|garnite|terra|brick|precast|gfrc|ceramic|marble|stud", w)
        walls = "mixed" if stone and "glass" in w or w == "aluminum" else "stone" if stone or not w else "glass"
        if height[b] > 30: made[b] = {"walls": walls, "homes": "Resid" in (t.get("occupancy") or "") and "Without" not in t["occupancy"], "year": int(num((t.get("date") or "")[:4])), "name": re.split(r" \[", t.get("name") or "")[0]}
    print(len(made), "buildings in the Tall Building Inventory of", len(tall))

    # the side that faces the street: from the middle of each side, how far to the next street in front of it, with no other wall between
    st = np.fromfile(out / "streets.f64").reshape(-1, 5)
    long = np.hypot(st[:, 2] - st[:, 0], st[:, 3] - st[:, 1])
    k = np.maximum(1, np.ceil(long / 3)).astype(int)
    s = np.repeat(np.arange(len(st)), k)
    t = (np.arange(len(s)) - np.repeat(np.r_[0, np.cumsum(k)[:-1]], k) + .5) / k[s]
    dots = np.column_stack([st[s, 0] + t * (st[s, 2] - st[s, 0]), st[s, 1] + t * (st[s, 3] - st[s, 1])])
    streets = cKDTree(dots)
    ang = P[first, 2]
    co, si = np.cos(ang), np.sin(ang)
    dx, dz = P[:, 0] - P[first[ident], 0], P[:, 1] - P[first[ident], 1]
    # the whole building in its own directions: u along +x, w along +z of its boxes
    u, w = dx * co[ident] - dz * si[ident], dx * si[ident] + dz * co[ident]
    lo, hi = np.full((n, 2), 1e9), np.full((n, 2), -1e9)
    turn = np.abs(np.sin(P[:, 2] - ang[ident])) > .7
    hw, hd = np.where(turn, P[:, 4], P[:, 3]) / 2, np.where(turn, P[:, 3], P[:, 4]) / 2
    for c, v, h in ((0, u, hw), (1, w, hd)):
        np.minimum.at(lo[:, c], ident, v - h)
        np.maximum.at(hi[:, c], ident, v + h)
    mu, mw = (lo[:, 0] + hi[:, 0]) / 2, (lo[:, 1] + hi[:, 1]) / 2
    far = np.full((n, 4), 1e3)
    X, Z = np.column_stack([co, -si]), np.column_stack([si, co])  # +x and +z of a box in the scene
    side = [(X, hi[:, 0], mw, 0), (-Z, -lo[:, 1], mu, 1), (-X, -lo[:, 0], mw, 0), (Z, hi[:, 1], mu, 1)]
    o = np.column_stack([P[first, 0], P[first, 1]])
    walls = shapely.STRtree(at)
    for q, (out_, reach, mid, along) in enumerate(side):
        face = o + out_ * reach[:, None] + (Z if along == 0 else X) * mid[:, None]
        for step in (4, 9, 15):  # look straight ahead
            d, _ = streets.query(face + out_ * step)
            far[:, q] = np.minimum(far[:, q], np.where(d < step + 3, d + step, 1e3))
    best = far.argmin(1)
    near = far[np.arange(n), best]
    sure = near < 60
    second = {1: far[np.arange(n), (best + 1) % 4], 2: far[np.arange(n), (best + 3) % 4]}
    corner = np.where((second[1] < near + FLAT_BOTTOM + 4) & (second[1] <= second[2]), 1, np.where(second[2] < near + FLAT_BOTTOM + 4, 2, 0))
    wide = np.where(best % 2 == 0, hi[:, 1] - lo[:, 1], hi[:, 0] - lo[:, 0])
    print(f"faces a street: {sure.mean():.1%}, on a corner {(corner[sure] > 0).mean():.1%}")

    one, two, count, dated = np.zeros(n, np.uint8), np.zeros(n, np.uint8), collections.Counter(), 0
    cache = {}
    for b in range(n):
        f = foot[whose[b]] if whose[b] >= 0 else None
        key = f["mblr"][2:] if f else ""
        if key not in cache: cache[key] = record(lots.get(key, []))
        use, year, stories, shops = cache[key]
        m = made.get(b)
        if m and m["year"] > 1840: year = m["year"]
        dated += year > 0
        name = NAMED.get(m["name"]) if m and height[b] > 200 else None
        k = name or style(use, year, height[b], area[b], stories, m, wide[b])
        count[k] += 1
        ground = 2 if shops or k in ("store", "masonry_office") else 1 if k in ("marina", "sunset", "modern_house") or (k in ("edwardian", "mid_apartment") and b % 3 == 0) else 0
        all_round = height[b] > 26 or k in ("shed", "warehouse", "garage", "civic") or not sure[b]
        one[b] = S[k] + 32 * ground
        two[b] = best[b] + 4 * (3 if all_round else corner[b])
    (out / "fronts.bin").write_bytes(one.tobytes() + two.tobytes())
    print(f"with a year: {dated / n:.1%}")
    for k, v in count.most_common(): print(f"{k:16}{v:7}  {v / n:.1%}")
    print("named:", [made[b]["name"] for b in made if made[b]["name"] in NAMED and height[b] > 200])


if __name__ == "__main__":
    main(Path(sys.argv[1]))
