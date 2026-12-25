"""Spike: real species for the measured trees. Joins San Francisco's street tree list to the trees of the laser city.

    curl -L 'https://data.sfgov.org/resource/tkzw-k3nq.csv?$limit=400000&$select=treeid,species,latitude,longitude' -o trees.csv
    python spikes/pointcloud/tree_kinds.py trees.csv

List: "San Francisco Street Tree Inventory", San Francisco Public Works, public domain (PDDL). Street trees only: the trees of parks and gardens
are not in it and keep the kind that game/render/trees.js guesses. Writes site/v3/lasercity/kinds.<hash>.bin, a byte per tree in the order of the trees
file (255 = unknown), and site/v3/city/tree_kinds.js, which says for which trees file it is. Run it again whenever that file changes."""
import collections
import csv
import gzip
import hashlib
import re
import struct
import sys
from pathlib import Path

import numpy as np
from pyproj import Transformer
from scipy.spatial import cKDTree

X0, Y0 = 540100, 4171500  # as in common.py
SITE = Path(__file__).resolve().parents[2] / "site" / "v3"
KINDS = ["broad", "airy", "gum", "cypress", "conifer", "column", "palm", "plum", "bush"]  # as KINDS in game/render/trees.js
REACH = 6.0  # m between the listed trunk and the middle of the measured crown
GENUS = {
    "airy": "platanus patanus ginkgo ulmus acer liquidambar fraxinus jacaranda pistacia tilia betula robinia celtis zelkova gleditsia liriodendron carpinus koelreuteria aesculus alnus salix albizia sophora styphnolobium juglans "
            "parrotia fagus cassia acacia maytenus agonis geijera schinus lagerstroemia chitalpa cercis nyssa morus metasequoia populus",
    "gum": "eucalyptus",
    "cypress": "pinus cedrus",
    "conifer": "sequoia sequoiadendron araucaria picea pseudotsuga calocedrus cryptomeria casuarina",
    "column": "juniperus thuja chamaecyparis cupressocyparis taxus",
    "palm": "washingtonia phoenix syagrus trachycarpus cordyline chamaerops brahea archontophoenix arecastrum howea dypsis jubaea rhopalostylis palm yucca dracaena dicksonia musa",
    "plum": "prunus malus tibochina cotinus",
    "bush": "callistemon leptospermum ceanothus dodonaea rhaphiolepis photinia cotoneaster nerium brugmansia shrub pyracantha heteromeles rhamnus",
    "broad": "magnolia tristaniopsis pittosporum metrosideros lophostemon ficus arbutus pyrus olea corymbia eriobotrya ligustrum melaleuca laurus quercus lagunaria myoporum crataegus crateagus podocarpus afrocarpus lyonothamnus ceratonia "
             "syzygium ilex cupaniopsis hymenosporum citrus cinnamomum persea elaeocarpus hakea grevillea ceiba umbellularia tristania psidium brachychiton cornus azara quillaja banksia",
}
OF = {g: k for k, names in GENUS.items() for g in names.split()}


def kind(species):
    s = species.lower()
    if "italian cypress" in s or "lombardy" in s: return "column"
    if s.startswith("cupressus"): return "cypress"
    if s.startswith("prunus") and re.search("laurel|lyonii|ilicif|caroliniana", s): return "broad"
    if s.startswith(("corymbia maculata", "corymbia citriodora")): return "gum"
    return OF.get(re.split(r"[ :]", s, maxsplit=1)[0])


def measured(path):
    """The trees file (parseTrees in city/laser.js): east, north, height, radius."""
    raw = gzip.decompress(path.read_bytes()); magic, ns = struct.unpack_from("<II", raw); assert magic == 0x3152544C
    head = [struct.unpack_from("<iiI", raw, 8 + i * 12) for i in range(ns)]; n = sum(h[2] for h in head); rows = np.frombuffer(raw, "u1", n * 5, 8 + ns * 12).reshape(5, n).astype("i8"); out = np.zeros((n, 4)); a = 0
    for x0, y0, k in head:
        s = slice(a, a + k); a += k; out[s, 1] = y0 + np.cumsum(rows[0, s] | rows[1, s] << 8) / 2; out[s, 0] = x0 + (rows[2, s] | (rows[3, s] & 3) << 8) / 2; out[s, 2] = rows[4, s] / 2; out[s, 3] = (rows[3, s] >> 2) / 2
    return out


def main(listed):
    name = re.search(r"TREES = '([^']+)'", (SITE / "city" / "laser_files.js").read_text())[1]; T = measured(SITE / name)
    rows = [(float(r["longitude"]), float(r["latitude"]), kind(r["species"]), r["species"]) for r in csv.DictReader(open(listed, encoding="utf8")) if r["latitude"]]
    lost = collections.Counter(s.split(" ::")[0] for *_, k, s in rows if not k); rows = [r for r in rows if r[2]]
    x, y = Transformer.from_crs(4326, 32610, always_xy=True).transform([r[0] for r in rows], [r[1] for r in rows]); P = np.column_stack([x, y]) - (X0, Y0)
    # nearest pairs first, each tree once
    tree = cKDTree(T[:, :2]); d, j = tree.query(P, k=6, distance_upper_bound=REACH); pairs = sorted((d[i, q], i, int(j[i, q])) for i, q in zip(*np.where(np.isfinite(d))))
    out = np.full(len(T), 255, "u1"); used = set(); near = []
    for dist, i, t in pairs:
        if i in used or out[t] != 255: continue
        used.add(i); out[t] = KINDS.index(rows[i][2]); near.append(dist)
    print(f"{len(rows)} listed trees, {len(used)} found among {len(T)} measured ones, half of them within {np.median(near):.1f} m"); print("no kind for:", lost.most_common(12)); print({k: int((out == i).sum()) for i, k in enumerate(KINDS)})
    for dx, dy in ((40, 0), (0, 40), (-40, 25)): print(f"by chance, list moved by {dx}, {dy} m: {np.isfinite(tree.query(P + (dx, dy), distance_upper_bound=REACH)[0]).mean():.0%} have one near; in place: {np.isfinite(d[:, 0]).mean():.0%}")
    raw = out.tobytes(); f = f"kinds.{hashlib.sha1(raw).hexdigest()[:10]}.bin"
    for old in (SITE / "lasercity").glob("kinds.*.bin"): old.unlink()
    (SITE / "lasercity" / f).write_bytes(gzip.compress(raw, 9, mtime=0))
    (SITE / "city" / "tree_kinds.js").write_text(f"/* Written by spikes/pointcloud/tree_kinds.py. KINDS_FOR: the trees file it belongs to; with any other one the kinds are guessed. */\nexport const KINDS = 'lasercity/{f}', KINDS_BYTES = {len(raw)}, KINDS_FOR = '{name}';\n", newline="\n")


if __name__ == "__main__":
    main(sys.argv[1])
