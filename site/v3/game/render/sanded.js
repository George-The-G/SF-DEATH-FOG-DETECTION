/* The surface of a wheel that slides have sanded: one small picture that repeats, used both as bumps and as light and dark. Fine roads and coarse ones share it, only the size of its grains on the wheel and the
   strength of the bumps differ (render/board.js), so it is made once and loaded from nowhere. Drawing only.
     sandedMap(THREE)                 the picture
     sandedUv(geometry, line, n, mm)  lays it round something turned on a lathe from `line` (mm) in n steps, one picture every `mm` */
const N = 128;
/** mm of wheel that one picture covers: the coarser the road, the bigger its grains. */
export const TILE = (coarse) => 7 + 15 * coarse;

/** Heights 0 to 1, N by N, that go on over the edges: pits torn out by stones, scratches along the axle, which is the way a sliding wheel is dragged, and a little grain. */
export function sandedHeights() {
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, h = new Float32Array(N * N).fill(1), wrap = (v) => ((v % N) + N) % N;
  const cut = (x, y, rx, ry, deep) => { for (let j = -Math.ceil(ry); j <= ry; j++) for (let i = -Math.ceil(rx); i <= rx; i++) { const d = (i / rx) ** 2 + (j / ry) ** 2; if (d < 1) { const k = wrap(y + j) * N + wrap(x + i); h[k] = Math.min(h[k], 1 - deep * (1 - d)); } } };
  for (let n = 0; n < 260; n++) cut(Math.floor(rnd() * N), Math.floor(rnd() * N), 2 + 4 * rnd() ** 2, 2 + 5 * rnd() ** 2, 0.3 + 0.6 * rnd());
  for (let n = 0; n < 90; n++) cut(Math.floor(rnd() * N), Math.floor(rnd() * N), 1 + rnd(), 8 + 18 * rnd(), 0.2 + 0.35 * rnd());
  for (let k = 0; k < h.length; k++) h[k] = Math.max(0, h[k] - 0.12 * rnd()); return h;
}
export function sandedMap(T) {
  const h = sandedHeights(), px = new Uint8Array(N * N * 4); for (let k = 0; k < h.length; k++) { px[4 * k] = px[4 * k + 1] = px[4 * k + 2] = Math.round(150 + 105 * h[k]); px[4 * k + 3] = 255; }
  const t = new T.DataTexture(px, N, N); t.wrapS = t.wrapT = T.RepeatWrapping; t.magFilter = T.LinearFilter; t.minFilter = T.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
}
export function sandedUv(g, line, n, mm) {
  const uv = g.attributes.uv, R = Math.max(...line.map((q) => q[0])), round = Math.max(1, Math.round(2 * Math.PI * R / mm)); let far = 0; const along = line.map((q, i) => (far += i ? Math.hypot(q[0] - line[i - 1][0], q[1] - line[i - 1][1]) : 0) / mm); // whole pictures round it, so that no seam shows
  for (let i = 0; i <= n; i++) for (let j = 0; j < line.length; j++) uv.setXY(i * line.length + j, i / n * round, along[j]); uv.needsUpdate = true;
}
