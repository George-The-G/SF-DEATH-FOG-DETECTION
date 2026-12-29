/* Which air photo tiles a view of the Overworld in 3D needs, and in which order (overworld_sharp.js draws them). No DOM, no three.js. */
export const DEEPEST = 16, ROOT = 11; // the finest tiles there are, about 1.9 m a pixel; what the coarse picture under them is made of

/** The tiles for a view, nearest first, at most `most`: { z, x, y, d }. see(z, x, y) -> how far off a tile is in m, or -1 out of sight; metres(z) -> of a pixel of a tile; pixel: metres that a pixel of the screen covers, 1 m from the camera; loose: how many of them a pixel of a tile may cover. */
export function tilesFor({ roots, see, metres, pixel, loose = 1.2, most = 48, root = ROOT, deepest = DEEPEST }) {
  for (let k = loose; ; k *= 1.3) {
    const out = [], go = (z, x, y) => {
      const d = see(z, x, y); if (d < 0) return;
      if (z < deepest && metres(z) > k * pixel * Math.max(d, 1)) { for (let i = 0; i < 4; i++) go(z + 1, x * 2 + (i & 1), y * 2 + (i >> 1)); return; }
      if (z > root) out.push({ z, x, y, d });
    };
    for (const [x, y] of roots) go(root, x, y);
    if (out.length <= most) return out.sort((a, b) => a.d - b.d);
  }
}
export const keyOf = (z, x, y) => `${z}/${x}/${y}`;
/** The order to ask in: for a fine tile that has nothing under it yet first the one three steps coarser, which covers 64 like it. */
export function asking(tiles, has) {
  const coarse = new Map(), fine = []; for (const t of tiles) { const up = t.z - 3; if (up > ROOT) { const x = t.x >> 3, y = t.y >> 3, k = keyOf(up, x, y); if (!coarse.has(k)) coarse.set(k, { z: up, x, y }); } fine.push(t); }
  return [...coarse.values(), ...fine].filter((t) => !has(keyOf(t.z, t.x, t.y)));
}
