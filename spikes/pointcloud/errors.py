"""Spike: picture of where a square is wrong. left: measured heights, middle: built heights, right: difference (red: built too high, blue: too low).

python spikes/pointcloud/errors.py <name of run> <square> <out.png>"""
import json
import sys

import numpy as np
from PIL import Image, ImageDraw

import grids
from city import OUT, PRICE, points
from common import footprints
from measure import paint
from pack import at_price, pieces

d = json.load(open(OUT / sys.argv[1] / f"{sys.argv[2]}.json")); box = np.array(d["box"]); big = box + [-20, -20, 20, 20]
g = grids.make(*points(big), big); gnd = g["gnd"][::2, ::2]; h = np.maximum(g["solid"][::2, ::2], gnd); P = pieces(at_price(d["programs"], PRICE)); z = paint(P, gnd, big, .5)
top = np.percentile(h - gnd, 99.5); show = lambda a: np.repeat(((a - gnd) / top * 255).clip(0, 255).astype("u1")[..., None], 3, 2)
e = z - h; D = np.full(e.shape + (3,), 235, "u1"); D[e > .5] = (255, 180, 170); D[e > 3] = (210, 30, 20); D[e < -.5] = (170, 190, 255); D[e < -3] = (20, 50, 210); D[g["leaf"][::2, ::2] > .25] //= 2
n = len(e); im = Image.new("RGB", (n * 3, n))
for k, a in enumerate((show(h), show(z), D)):
    t = Image.fromarray(np.flipud(a.transpose(1, 0, 2)).copy()); q = ImageDraw.Draw(t)
    if k != 1:
        for b in footprints(box): q.line([((x - big[0]) * 2, n - (y - big[1]) * 2) for x, y in b["ring"]], fill=(0, 150, 0) if k else (255, 200, 0))
    im.paste(t, (k * n, 0))
im.resize((2100, 700)).save(sys.argv[3]); own = {}
print("pieces", len(P), "ids over 3 m off:")
