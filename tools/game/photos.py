"""Real street photos of a place in San Francisco beside the same view of the game, as one small sheet.

    python tools/game/photos.py <x>,<z>[,<x>,<z> ...] [--city ground] [--n 2] [--within 45] [--out sheet.jpg]
    python tools/game/photos.py --list <x>,<z> [--within 60]      only words: what Mapillary recognized around it, no picture

x, z are the game's metres. Several places go into one sheet, a row each: photo, then the game from the same spot, with the same lens and heading, at true heights.
Photos are Mapillary's (CC BY-SA 4.0), chosen by how near they stand, how well the place is in the middle, how sharp and how new they are; round ones are cut to the wanted view.
The key comes from MAPILLARY_TOKEN, or is added on the way where the environment does that. The game's half needs node, Playwright and THREE_DIR = an unpacked three@0.160.0; without --city it is left out.
A sheet is for looking and comparing. Keep it out of the repository: people and cars are in the photos.
"""

from __future__ import annotations

import argparse
import collections
import io
import json
import math
import os
import subprocess
import sys
import tempfile
import time
import urllib.parse
import urllib.request
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from pyproj import Transformer

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
from microclimate.live.roadnet import X0, Y0

API, W, H, LENS = (
    "https://graph.mapillary.com",
    480,
    360,
    75.0,
)  # size of one picture on the sheet; degrees across, cut from a round photo
FIELDS = "id,geometry,compass_angle,computed_geometry,computed_rotation,camera_parameters,camera_type,captured_at,quality_score,sequence,width,height,thumb_1024_url,thumb_2048_url"
TO, BACK = (
    Transformer.from_crs(4326, 32610, always_xy=True),
    Transformer.from_crs(32610, 4326, always_xy=True),
)


def ask(path: str, **q) -> list[dict]:
    key = os.environ.get("MAPILLARY_TOKEN")
    req = urllib.request.Request(
        f"{API}/{path}?{urllib.parse.urlencode(q)}",
        headers={
            "User-Agent": "street-photos/1.0",
            **({"Authorization": f"OAuth {key}"} if key else {}),
        },
    )
    last = None
    for wait in (0, 1, 3):
        time.sleep(wait)
        try:
            with urllib.request.urlopen(req, timeout=40) as r:
                return json.load(r).get("data", [])
        except (OSError, ValueError) as err:
            last = err
    raise SystemExit(f"Mapillary: {last}")


def box(x: float, z: float, r: float) -> str:
    lon, lat = BACK.transform(x + X0, Y0 - z)
    a, b = r / (111320 * math.cos(math.radians(lat))), r / 110540
    return f"{lon - a:.6f},{lat - b:.6f},{lon + a:.6f},{lat + b:.6f}"


def spot(g: dict) -> tuple[float, float]:
    x, y = TO.transform(*g["coordinates"])
    return x - X0, Y0 - y


def turn(v: list[float]) -> np.ndarray:
    """Mapillary's computed_rotation -> matrix from (east, north, up) to the camera's (right, down, ahead)."""
    a = np.array(v, float)
    t = np.linalg.norm(a)
    if t < 1e-9:
        return np.eye(3)
    k = a / t
    K = np.array([[0, -k[2], k[1]], [k[2], 0, -k[0]], [-k[1], k[0], 0]])
    return np.eye(3) + math.sin(t) * K + (1 - math.cos(t)) * K @ K


def choose(x: float, z: float, within: float, n: int) -> list[dict]:
    """The best photos that look at a place: one per drive and per side it is seen from."""
    out = []
    for p in ask("images", fields=FIELDS, bbox=box(x, z, within), limit=2000):
        if not (
            p.get("computed_geometry")
            and p.get("computed_rotation")
            and p.get("thumb_1024_url")
        ):
            continue
        px, pz = spot(p["computed_geometry"])
        d = math.hypot(x - px, z - pz)
        if not 4 < d <= within:
            continue
        want, R, ball = (
            math.degrees(math.atan2(x - px, pz - z)) % 360,
            turn(p["computed_rotation"]),
            p.get("camera_type") in ("spherical", "equirectangular"),
        )
        f = (p.get("camera_parameters") or [0.85])[0] or 0.85
        lens = (
            LENS
            if ball
            else math.degrees(
                2 * math.atan(0.5 * p["width"] / max(p["width"], p["height"]) / f)
            )
        )
        if not ball and p["width"] < p["height"]:
            continue
        ahead = R[2]  # the camera's axis in the world
        look = want if ball else math.degrees(math.atan2(ahead[0], ahead[1])) % 360
        off = abs((look - want + 180) % 360 - 180)
        if off > lens * 0.35:
            continue
        if ball and not p.get(
            "compass_angle"
        ):  # without a compass the heading of a round photo is often plainly wrong
            continue
        gx, gz = spot(p["geometry"]) if p.get("geometry") else (px, pz)
        moved, swung = (
            math.hypot(gx - px, gz - pz),
            0 if ball else abs((p.get("compass_angle", look) - look + 180) % 360 - 180),
        )
        if (
            moved > 12 or swung > 30
        ):  # the phone and Mapillary's own reckoning disagree: one of them is wrong
            continue
        years = (time.time() - p["captured_at"] / 1000) / 3.156e7
        score = (
            abs(d - 16) / 14
            + off / 25
            + years / 12
            + moved / 8
            + swung / 30
            - 1.5 * (p.get("quality_score") or 0.5)
        )
        out.append(
            {
                "p": p,
                "x": px,
                "z": pz,
                "d": d,
                "look": look,
                "tilt": 0.0
                if ball
                else math.degrees(math.asin(max(-1, min(1, ahead[2])))),
                "lens": lens,
                "ball": ball,
                "R": R,
                "from": round(want / 60) % 6,
                "score": score,
                "tx": x,
                "tz": z,
            }
        )
    out.sort(key=lambda o: o["score"])
    best, seen, sides = [], set(), set()
    for strict in (True, False):  # first from different sides
        for o in out:
            if (
                len(best) < n
                and o["p"]["sequence"] not in seen
                and not (strict and o["from"] in sides)
            ):
                best.append(o)
                seen.add(o["p"]["sequence"])
                sides.add(o["from"])
    return best


def picture(o: dict) -> Image.Image:
    with urllib.request.urlopen(
        o["p"]["thumb_2048_url" if o["ball"] else "thumb_1024_url"], timeout=60
    ) as r:
        im = Image.open(io.BytesIO(r.read())).convert("RGB")
    if not o["ball"]:
        return im.resize((W, round(W * im.height / im.width)))
    a, f = math.radians(o["look"]), 0.5 * W / math.tan(math.radians(LENS / 2))
    right, ahead = (
        np.array([math.cos(a), -math.sin(a), 0]),
        np.array([math.sin(a), math.cos(a), 0]),
    )
    u, v = np.meshgrid(np.arange(W) + 0.5 - W / 2, np.arange(H) + 0.5 - H / 2)
    d = (u[..., None] * right - v[..., None] * np.array([0, 0, 1]) + f * ahead) @ o[
        "R"
    ].T
    d /= np.linalg.norm(d, axis=-1, keepdims=True)
    i = ((np.arctan2(d[..., 0], d[..., 2]) / (2 * math.pi) + 0.5) * im.width).astype(
        int
    ) % im.width
    j = np.clip(
        ((np.arcsin(np.clip(d[..., 1], -1, 1)) / math.pi + 0.5) * im.height).astype(
            int
        ),
        0,
        im.height - 1,
    )
    return Image.fromarray(np.asarray(im)[j, i])


def main() -> None:
    ap = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    ap.add_argument("places")
    ap.add_argument("--list", action="store_true")
    ap.add_argument(
        "--city",
        help="variant of the city to draw beside the photos, e.g. widths or ground",
    )
    ap.add_argument("--n", type=int, default=2)
    ap.add_argument("--within", type=float, default=45)
    ap.add_argument("--out", default="photos.jpg")
    a = ap.parse_args()
    v = [float(q) for q in a.places.split(",")]
    places = list(zip(v[::2], v[1::2]))
    if a.list:
        for x, z in places:
            seen = [
                f
                for f in ask(
                    "map_features",
                    fields="id,object_value,geometry",
                    bbox=box(x, z, a.within),
                    limit=2000,
                )
                if f.get("geometry")
            ]
            print(
                f"{x:.0f},{z:.0f}:",
                ", ".join(
                    f"{k.split('--', 1)[-1]} {c}"
                    for k, c in collections.Counter(
                        f["object_value"] for f in seen
                    ).most_common(15)
                )
                or "nothing recognized",
            )
        return
    rows = []
    for x, z in places:
        found = choose(x, z, a.within, a.n)
        if not found:
            print(f"{x:.0f},{z:.0f}: no photo looks there within {a.within:.0f} m")
        rows += found
    if not rows:
        return
    pics = []
    for o in rows:
        pics.append(picture(o))
    game = []
    if a.city:
        with tempfile.TemporaryDirectory() as tmp:
            job = [
                {
                    "x": o["x"],
                    "z": o["z"],
                    "look": o["look"],
                    "tilt": o["tilt"],
                    "lens": o["lens"],
                    "w": W,
                    "h": p.height,
                    "out": f"{tmp}/{i}.png",
                }
                for i, (o, p) in enumerate(zip(rows, pics))
            ]
            subprocess.run(
                ["node", str(Path(__file__).with_name("same_view.cjs")), a.city],
                input=json.dumps(job),
                text=True,
                check=True,
            )
            game = [Image.open(j["out"]).convert("RGB") for j in job]
    tall = [p.height + 16 for p in pics]
    sheet = Image.new("RGB", (W * (2 if game else 1), sum(tall)), "#0a0f1e")
    pen, y = ImageDraw.Draw(sheet), 0
    for i, (o, p) in enumerate(zip(rows, pics)):
        when = time.strftime("%Y-%m", time.gmtime(o["p"]["captured_at"] / 1000))
        text = f"{o['tx']:.0f},{o['tz']:.0f}  {when}  {o['d']:.0f} m away, looking {o['look']:.0f}"
        pen.text((4, y + 2), text, fill="white")
        sheet.paste(p, (0, y + 16))
        if game:
            sheet.paste(game[i], (W, y + 16))
        print(text, f"https://www.mapillary.com/app/?pKey={o['p']['id']}")
        y += tall[i]
    sheet.save(a.out, quality=85)
    print(a.out, sheet.size)


if __name__ == "__main__":
    main()
