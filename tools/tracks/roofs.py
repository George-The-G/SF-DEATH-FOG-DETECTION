"""The color of every roof of a level from the aerial photo: roofs.bin, in the form San Francisco has (site/v3/city/real.js putRoofs), three bytes a building.

A roof has the middle color of the sunlit half of the photo's pixels on it, away from its edges and without trees that hang over it. A roof that lies in the shade or under trees keeps the made-up color.
Runs on a finished level with houses (city.bin):

    python tools/tracks/roofs.py site/v3/game/tracks/<id>
"""
from __future__ import annotations

import argparse
import gzip
import json
import struct
import subprocess
import sys
from pathlib import Path
from typing import Callable

import numpy as np

REPO_ROOT = Path(__file__).resolve().parents[2]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from tools.tracks.driveways import aerial  # noqa: E402
from tools.tracks.features import UNSURE  # noqa: E402
from tools.tracks.near import level_streets  # noqa: E402
from tools.tracks.near_color import balance, to_linear, to_srgb  # noqa: E402
from tools.tracks.pavement import resample  # noqa: E402

STEP = 0.5  # m between the places looked at
EDGE = 1.0  # m: this near its edge a roof is not looked at, because photo and walls differ by as much
LEAST = 12  # places a roof must show
SHADE = 0.045  # linear, as in spikes/pointcloud/photo.py: a darker roof lies in the shade
LEAF = 1.06  # greener than red and blue by this: a tree over the roof


def houses_of(level: Path) -> tuple[list[int], np.ndarray]:
    """How many houses each square of city.bin has, and all their parts: [square, x, z, angle, width, depth, house in its square]."""
    js = """import { readFileSync } from 'node:fs'; import { gunzipSync } from 'node:zlib'; import { COLS, parse } from '%s';
const z = readFileSync(process.argv[1]), b = z[0] === 31 ? gunzipSync(z) : z, squares = [], parts = [];
parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)).squares.forEach((q, i) => { squares.push(q.foot.length); for (let k = 0; k < q.parts.length; k += COLS) parts.push([i, ...q.parts.subarray(k, k + 5), q.parts[k + 8]]); });
console.log(JSON.stringify({ squares, parts }));""" % (REPO_ROOT / "site/v3/city/laser_parts.js").as_uri()
    d = json.loads(subprocess.run(["node", "--input-type=module", "-e", js, str(level / "city.bin")], check=True, capture_output=True, text=True).stdout)
    return d["squares"], np.array(d["parts"], float).reshape(-1, 7)


def places_on(part: np.ndarray) -> np.ndarray:
    """Places on one part of a house, away from its edges."""
    _, x, z, a, w, d, _ = part
    u, v = (np.arange(-m / 2 + EDGE, m / 2 - EDGE + 1e-6, STEP) for m in (w, d))
    u, v = (q.ravel() for q in np.meshgrid(u, v))
    return np.column_stack([x + u * np.cos(a) + v * np.sin(a), z - u * np.sin(a) + v * np.cos(a)])


def roof_color(c: np.ndarray) -> np.ndarray | None:
    """Linear colors of places on one roof -> its color, or None where it can't be seen."""
    c = c[~((c[:, 1] > LEAF * c[:, 0]) & (c[:, 1] > LEAF * c[:, 2]))]
    if len(c) < LEAST:
        return None
    c = c[np.argsort(c.mean(1))]
    v = np.median(c[len(c) // 2:max(len(c) // 2 + 1, len(c) - len(c) // 20)], axis=0)
    return v if v.mean() > SHADE else None


def add_roofs(level: Path, lidar_dir: Path, *, log: Callable[[str], None] = print) -> int:
    """The step of roadside.py: write roofs.bin of a finished level and name it in laser.json; a level without houses gets no file. -> roofs with a color"""
    named = level / "laser.json"
    head = json.loads(named.read_text(encoding="utf-8")) if named.exists() else {}
    had = head.pop("roofs", None)
    squares, parts = houses_of(level) if "city" in head and (level / "city.bin").exists() else ([], np.zeros((0, 7)))
    colors: dict[tuple[int, int], np.ndarray] = {}
    if len(parts):
        meta = json.loads((level / "meta.json").read_text(encoding="utf-8"))
        on = [places_on(p) for p in parts]
        key = np.repeat(parts[:, [0, 6]].astype(int), [len(p) for p in on], axis=0)
        spots = np.concatenate(on)
        road = np.concatenate([resample(np.asarray(s["pts"], float)[:, :2], 5.0)[1] for s in level_streets(level) if "pts" in s and not s["tunnel"]])
        road = road[np.unique((road // 50).astype(int), axis=0, return_index=True)[1]] if len(road) > 20000 else road
        try:
            look = aerial(spots[::4], meta, lidar_dir.parent / f"{meta.get('id', level.resolve().name)}_aerial", log, pad=2.0, who="roof colors")
            seen, gray = look(spots), look(road)
            ok, lit = seen.any(1), gray.any(1)
            if lit.sum() < 20 or not ok.any():
                raise ValueError("no street in the photo")
            all_ = to_linear(np.concatenate([seen[ok], gray[lit]]))
            c = balance(all_, np.ones(len(all_), bool), np.arange(len(all_)) >= ok.sum())[: ok.sum()]
            key = key[ok]
            order = np.lexsort((key[:, 1], key[:, 0]))
            key, c = key[order], c[order]
            first = np.flatnonzero(np.r_[True, (np.diff(key, axis=0) != 0).any(1)])
            for a, b in zip(first, np.r_[first[1:], len(key)]):
                if (v := roof_color(c[a:b])) is not None:
                    colors[int(key[a, 0]), int(key[a, 1])] = v
            log(f"roof colors: {len(colors)} of {sum(squares)} houses")
        except (OSError, RuntimeError, ValueError) as err:
            log(f"roof colors: {UNSURE}the aerial photo could not be read ({err})")
    if colors:
        rows = []
        for s, n in enumerate(squares):
            c = np.zeros((n, 3), "u1")
            for i in range(n):
                if (s, i) in colors:
                    c[i] = np.maximum(to_srgb(colors[s, i]), 1)
            rows.append(struct.pack("<II", s, n) + c.tobytes() + b"\0" * (-n * 3 % 4))
        raw = struct.pack("<4sI", b"DRF1", len(rows)) + b"".join(rows)
        gz = gzip.compress(raw, 9, mtime=0)
        (level / "roofs.bin").write_bytes(gz)
        head["roofs"] = {"file": "roofs.bin", "bytes": len(raw), "gz_bytes": len(gz), "count": len(colors)}
    if had or colors:
        named.write_text(json.dumps(head, indent=1), encoding="utf-8")
    return len(colors)


def main() -> int:
    """Command line."""
    from microclimate.paths import data_dir

    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("level", type=Path)
    a = ap.parse_args()
    tid = json.loads((a.level / "meta.json").read_text(encoding="utf-8")).get("id", a.level.resolve().name)
    add_roofs(a.level, Path(data_dir()) / "raw" / "tracks" / f"{tid}_lidar")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
