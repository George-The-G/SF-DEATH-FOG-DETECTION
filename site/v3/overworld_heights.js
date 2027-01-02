/* The numbers behind the map over real hills (overworld_relief.js): the map's square, heights out of the colours of a tile, and the roads and names out of the topographic map. No page and no three.js. */
export const SIDE = 256; // points along a tile
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// @sec: numbers
/** The map's square, 0 to 1 from west to east and from north to south. */
export const mercX = (lon) => (lon + 180) / 360, mercY = (lat) => (1 - Math.asinh(Math.tan(clamp(lat, -85, 85) * Math.PI / 180)) / Math.PI) / 2;
export const lonOf = (x) => x * 360 - 180, latOf = (y) => 180 / Math.PI * Math.atan(Math.sinh(Math.PI * (1 - 2 * y)));
/** Heights in metres out of the colours of a tile. */
export function metresOf(px) { const h = new Float32Array(px.length / 4); for (let i = 0; i < h.length; i++) h[i] = Math.max(-90, px[i * 4] * 256 + px[i * 4 + 1] + px[i * 4 + 2] / 256 - 32768); return h; }
/** The height at u, v (0 to 1) of a tile, between its points. */
export function between(h, u, v, n = SIDE) {
  const x = clamp(u * n - 0.5, 0, n - 1), y = clamp(v * n - 0.5, 0, n - 1), i = Math.min(n - 2, Math.floor(x)), j = Math.min(n - 2, Math.floor(y)), a = x - i, b = y - j, k = j * n + i;
  return (h[k] * (1 - a) + h[k + 1] * a) * (1 - b) + (h[k + n] * (1 - a) + h[k + n + 1] * a) * b;
}
// @sec: roads and names out of the topographic map
/** The mean around each point of a square picture, r points to each side. */
function blurred(a, n, r) {
  const mid = new Float32Array(a.length), out = new Float32Array(a.length); for (const [from, to, step, line] of [[a, mid, 1, n], [mid, out, n, 1]]) for (let j = 0; j < n; j++) { let sum = 0, many = 0; const o = j * line; for (let i = -r; i < n; i++) { if (i + r < n) { sum += from[o + (i + r) * step]; many++; } if (i - r - 1 >= 0) { sum -= from[o + (i - r - 1) * step]; many--; } if (i >= 0) to[o + i * step] = sum / many; } }
  return out;
}
/** What is drawn on that map and no colour of the land: darker than what is right around it. Not its contour lines, which are orange, as the hills are here themselves. -> for each point [how much of a road or a letter it is, how near one is, 0, 255] */
export function inkOf(px, n = SIDE) {
  const light = new Float32Array(n * n), ink = new Float32Array(n * n), out = new Uint8Array(n * n * 4); for (let i = 0; i < light.length; i++) { const r = px[i * 4], g = px[i * 4 + 1], b = px[i * 4 + 2]; light[i] = (Math.min(r, g, b) + (r + g + b) / 3) / 510; }
  const round = blurred(light, n, 7); for (let i = 0; i < light.length; i++) ink[i] = smoothstep(0.1, 0.32, round[i] - light[i]) * (1 - smoothstep(10, 34, px[i * 4 + 1] - px[i * 4 + 2]));
  const near = blurred(ink, n, 2); for (let i = 0; i < light.length; i++) { out[i * 4] = ink[i] * 255; out[i * 4 + 1] = Math.min(255, near[i] * 700); out[i * 4 + 3] = 255; } return out;
}

// @sec: contour lines
/** Contour lines every `feet`, every fifth a stronger one, out of the colours of a tile of heights. -> how strong one is at each of n by n points, 0 to 255 */
export function contoursOf(px, n, feet) {
  const m = metresOf(px), h = new Float32Array((n + 1) * (n + 1)), out = new Uint8Array(n * n), step = feet * 0.3048; for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) h[j * (n + 1) + i] = between(m, (i + 0.5) / n, (j + 0.5) / n) / step;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const k = j * (n + 1) + i, a = h[k], slope = Math.hypot(h[k + 1] - a, h[k + n + 1] - a); if (slope < 1e-4 || a < 0.02) continue; const near = Math.round(a), off = Math.abs(a - near) / slope, strong = near % 5 === 0; // off: how many points to the line
    out[j * n + i] = (strong ? 120 : 62) * clamp((strong ? 1.5 : 1.15) - off, 0, 1) * clamp(1.6 - slope * 2.5, 0, 1); // on a cliff they would run together
  } return out;
}
