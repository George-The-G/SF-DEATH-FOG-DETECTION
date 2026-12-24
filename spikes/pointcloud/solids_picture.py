"""Spike: measured, recipe and solids side by side, seen from the south-east at 35 degrees. python solids_picture.py <out.png> [name ...]"""
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFont

from landmarks import OUT, PLACES

E = 2     # points per cell and axis


def view(h, r, size, scale):
    """Every cell's top and walls as points, nearest last."""
    n = len(h); m = slice(n // 2 - r, n // 2 + r); z = np.repeat(np.repeat(h[m, m], E, 0), E, 1).astype(float); gx, gy = np.gradient(z, .5 / E); k = np.sqrt(gx ** 2 + gy ** 2 + 1); light = np.clip((-gx * .45 - gy * -.35 + .82) / k, 0, 1)
    i, j = np.indices(z.shape); a, b = (i * .5 / E - r * .5), (j * .5 / E - r * .5); u, d = (a + b) * .7071, (b - a) * .7071; im = np.full((size, size), 255.); o = np.argsort(-d.ravel()); u, d, z, light = (v.ravel()[o] for v in (u, d, z, light))
    x = (size / 2 + u * scale).astype(int); y1 = size * .8 - (z * .82 + d * .57) * scale; y0 = size * .8 - d * .57 * scale; bands = np.array_split(np.arange(len(x)), 400)
    for q in bands:
        for t in range(int((y0[q] - y1[q]).max()) + 2):
            y = (y1[q] + t).astype(int); ok = (y <= y0[q] + 1) & (y >= 0) & (y < size) & (x[q] >= 0) & (x[q] < size); w = q[ok]; im[y[ok], x[w]] = (60 + 185 * light[w]) if t < 2 else 105 + 25 * light[w]
    return Image.fromarray(im.astype("u1"))


if __name__ == "__main__":
    out, names = sys.argv[1], sys.argv[2:] or list(PLACES); T = 420; W = Image.new("L", (T * 3 + 20, (T + 30) * len(names) + 34), 255); d = ImageDraw.Draw(W); f = ImageFont.truetype("arial.ttf", 20)
    for k, t in enumerate(("laser", "beta today", "new solids")): d.text((k * T + 14, 6), t, fill=0, font=f)
    for r, name in enumerate(names):
        q = np.load(OUT.parent / f"solids_{name.replace(' ', '_').replace('.', '')}.npz"); I = np.argwhere(q["h"] > 2); half = int(min(250, np.abs(I - 256).max() + 6)); s = min(T * .95 / (half * 1.45), T * .74 / (q["h"].max() * .82 + half * .4)); y = 34 + r * (T + 30); best = q["recipe_solids"] if name == "Grace Cathedral" else q["solids"]; d.text((14, y), name, fill=90, font=f)
        for k, z in enumerate((q["h"], q["own"], best)): W.paste(view(np.where(z > 1, z, 0), half, T, s), (k * T, y + 26))
    W.save(out)
