/* The clothes of a skater with a kit, cut from cloth (cloth.js): hoodie with its hood and strings, T-shirt, open jacket, trousers, shorts. Race leathers stay as they are: nothing on them moves.
   Part of entities.js, which draws the body underneath a little slimmer. One mesh a skater. The few nearest are worked out, the others wear theirs still.
   Lengths in metres of the usual figure (K = 1). Drawing only. */
import { J } from './rig.js';
import { createCloth, gust, RING } from './cloth.js';

const { sqrt, cos, sin, PI, min, max, exp, abs } = Math;
/* How a piece is cut. Rows from where it is sewn on to the hem: [place along the body, half as wide as the cloth, half as deep, the body's half width and depth there, how far a point may leave its place (0: sewn on), how much it hangs free].
   The place: 0, 1, 2 are hips, waist and chest, or hip, knee, ankle, or shoulder, elbow, hand; between them the bend is rounded.
   rib: rows at the hem, as drawn, that are knitted tight and darker. gsm: kg a square metre. hold: how much it keeps its shape. vent: how much air gets in at the hem. */
const body = (rows, o) => ({ on: 'body', cols: 22, rows, hold: 60, vent: 0.25, ...o }), limb = (on, rows, o) => ({ on, cols: 11, rows, hold: 60, vent: 0.2, ...o });
const NECK = [[2.66, 0.07, 0.07, 0.05, 0.05, 0, 0], [2.56, 0.12, 0.085, 0.09, 0.06, 0, 0], [2.42, 0.182, 0.11, 0.15, 0.09, 0, 0], [2.2, 0.222, 0.135, 0.185, 0.115, 0.02, 0]];
const CUTS = {
  hoodie: [
    body([...NECK, [1.9, 0.236, 0.152, 0.19, 0.12, 0.05, 0], [1.6, 0.236, 0.158, 0.185, 0.118, 0.08, 0], [1.3, 0.232, 0.162, 0.175, 0.115, 0.1, 0], [1.0, 0.23, 0.166, 0.165, 0.112, 0.12, 0], [0.7, 0.23, 0.168, 0.165, 0.112, 0.13, 0], [0.4, 0.23, 0.168, 0.178, 0.128, 0.13, 0], [0.1, 0.228, 0.166, 0.186, 0.14, 0.12, 0], [-0.18, 0.222, 0.162, 0.19, 0.142, 0.1, 0], [-0.42, 0.2, 0.152, 0.188, 0.14, 0.04, 0], [-0.66, 0.196, 0.148, 0.184, 0.136, 0.035, 0]], { gsm: 0.32, hold: 55, vent: 0.35, rib: 2 }),
    ...['armN', 'armT'].map((a) => limb(a, [[-0.12, 0.085, 0.085, 0.06, 0.06, 0, 0], [0.12, 0.085, 0.085, 0.058, 0.058, 0.02, 0], [0.38, 0.084, 0.084, 0.055, 0.055, 0.05, 0], [0.64, 0.082, 0.082, 0.052, 0.052, 0.06, 0], [0.9, 0.08, 0.08, 0.05, 0.05, 0.065, 0], [1.12, 0.078, 0.078, 0.048, 0.048, 0.065, 0], [1.36, 0.075, 0.075, 0.046, 0.046, 0.065, 0], [1.6, 0.071, 0.071, 0.043, 0.043, 0.06, 0], [1.82, 0.06, 0.06, 0.04, 0.04, 0.04, 0], [1.97, 0.046, 0.046, 0.038, 0.038, 0.025, 0]], { gsm: 0.32, hold: 70, vent: 0.05, rib: 2 })),
    { on: 'hood', cols: 13, rows: [[0.078, 0.045, 0], [0.115, 0.005, 0.02], [0.15, -0.05, 0.05], [0.178, -0.105, 0.08], [0.205, -0.075, 0.1], [0.205, -0.005, 0.13], [0.185, 0.055, 0.17]], gsm: 0.3, hold: 45, vent: 0 },
  ],
  tee: [
    body([...NECK, [1.9, 0.232, 0.15, 0.19, 0.12, 0.05, 0], [1.6, 0.232, 0.155, 0.185, 0.118, 0.1, 0], [1.3, 0.23, 0.158, 0.175, 0.115, 0.13, 0], [1.0, 0.23, 0.162, 0.165, 0.112, 0.16, 0], [0.7, 0.232, 0.166, 0.165, 0.112, 0.19, 0], [0.4, 0.234, 0.17, 0.178, 0.128, 0.21, 0.05], [0.1, 0.237, 0.174, 0.186, 0.14, 0.23, 0.1], [-0.2, 0.24, 0.178, 0.19, 0.142, 0.25, 0.2], [-0.5, 0.244, 0.182, 0.188, 0.14, 0.27, 0.3], [-0.78, 0.248, 0.186, 0.175, 0.118, 0.28, 0.4]], { gsm: 0.16, hold: 22, vent: 0.5 }),
    ...['armN', 'armT'].map((a) => limb(a, [[-0.12, 0.085, 0.085, 0.06, 0.06, 0, 0], [0.1, 0.09, 0.09, 0.058, 0.058, 0.02, 0], [0.3, 0.094, 0.094, 0.056, 0.056, 0.05, 0], [0.5, 0.098, 0.098, 0.054, 0.054, 0.08, 0.1], [0.72, 0.102, 0.102, 0.052, 0.052, 0.1, 0.2]], { gsm: 0.16, hold: 25, vent: 0.5 })),
  ],
  open: [
    body([...NECK, [1.9, 0.24, 0.158, 0.19, 0.12, 0.08, 0], [1.6, 0.242, 0.164, 0.185, 0.118, 0.16, 0.1], [1.3, 0.243, 0.17, 0.175, 0.115, 0.24, 0.2], [1.0, 0.245, 0.176, 0.165, 0.112, 0.32, 0.3], [0.7, 0.247, 0.18, 0.165, 0.112, 0.4, 0.4], [0.4, 0.25, 0.184, 0.17, 0.115, 0.46, 0.45], [0.1, 0.252, 0.188, 0.175, 0.118, 0.5, 0.5], [-0.2, 0.255, 0.192, 0.178, 0.12, 0.54, 0.55], [-0.5, 0.258, 0.196, 0.178, 0.12, 0.58, 0.6], [-0.8, 0.26, 0.2, 0.175, 0.118, 0.62, 0.65]], { gsm: 0.15, hold: 9, vent: 0.45, gap: 0.42, cols: 23 }),
    ...['armN', 'armT'].map((a) => limb(a, [[-0.12, 0.088, 0.088, 0.06, 0.06, 0, 0], [0.12, 0.09, 0.09, 0.058, 0.058, 0.02, 0], [0.38, 0.09, 0.09, 0.055, 0.055, 0.05, 0], [0.64, 0.088, 0.088, 0.052, 0.052, 0.065, 0], [0.9, 0.086, 0.086, 0.05, 0.05, 0.07, 0], [1.12, 0.084, 0.084, 0.048, 0.048, 0.07, 0], [1.36, 0.08, 0.08, 0.046, 0.046, 0.07, 0], [1.6, 0.075, 0.075, 0.043, 0.043, 0.065, 0], [1.82, 0.066, 0.066, 0.04, 0.04, 0.05, 0], [1.97, 0.055, 0.055, 0.038, 0.038, 0.03, 0]], { gsm: 0.15, hold: 40, vent: 0.1 })),
  ],
  long: ['legN', 'legT'].map((l) => limb(l, [[-0.1, 0.088, 0.088, 0.075, 0.075, 0, 0], [0.08, 0.1, 0.1, 0.082, 0.082, 0.015, 0], [0.28, 0.104, 0.104, 0.08, 0.08, 0.02, 0], [0.48, 0.103, 0.103, 0.076, 0.076, 0.04, 0], [0.68, 0.1, 0.1, 0.072, 0.072, 0.065, 0], [0.88, 0.097, 0.097, 0.068, 0.068, 0.07, 0], [1.08, 0.095, 0.095, 0.064, 0.064, 0.075, 0], [1.28, 0.094, 0.094, 0.062, 0.062, 0.08, 0], [1.48, 0.094, 0.094, 0.058, 0.058, 0.09, 0], [1.68, 0.094, 0.094, 0.053, 0.053, 0.1, 0.05], [1.86, 0.095, 0.095, 0.05, 0.05, 0.1, 0.1], [2.0, 0.096, 0.096, 0.05, 0.05, 0.1, 0.15]], { cols: 12, gsm: 0.27, hold: 55, vent: 0.35 })),
  shorts: ['legN', 'legT'].map((l) => limb(l, [[-0.1, 0.088, 0.088, 0.075, 0.075, 0, 0], [0.08, 0.1, 0.1, 0.082, 0.082, 0.02, 0], [0.28, 0.108, 0.108, 0.08, 0.08, 0.025, 0], [0.48, 0.116, 0.116, 0.076, 0.076, 0.08, 0], [0.68, 0.119, 0.119, 0.072, 0.072, 0.1, 0.1], [0.88, 0.122, 0.122, 0.068, 0.068, 0.13, 0.2], [1.08, 0.125, 0.125, 0.066, 0.066, 0.14, 0.25]], { cols: 12, gsm: 0.17, hold: 25, vent: 0.5 })),
};
/** Which clothes are cloth. */
export const CLOTH = Object.keys(CUTS);
const BONES = { body: null, armN: [J.SHN, J.ELBN, J.HANDN], armT: [J.SHT, J.ELBT, J.HANDT], legN: [J.HIPN, J.KNEEN, J.ANKN], legT: [J.HIPT, J.KNEET, J.ANKT] };
/* standing straight with the arms a little out: what the threads are measured on */
const STRAIGHT = (() => { const j = new Float64Array(51), put = (i, x, y, z) => { j[i * 3] = x; j[i * 3 + 1] = y; j[i * 3 + 2] = z; }; put(J.HIPS, 0, 0.95, 0); put(J.CHEST, 0, 1.43, 0); put(J.HEAD, 0, 1.63, 0); for (const [s, sh, el, ha, hi, kn, an, to] of [[1, J.SHN, J.ELBN, J.HANDN, J.HIPN, J.KNEEN, J.ANKN, J.TOEN], [-1, J.SHT, J.ELBT, J.HANDT, J.HIPT, J.KNEET, J.ANKT, J.TOET]]) { put(sh, 0.19 * s, 1.43, 0); put(el, 0.3 * s, 1.16, 0); put(ha, 0.4 * s, 0.9, 0); put(hi, 0.1 * s, 0.95, 0); put(kn, 0.1 * s, 0.51, 0); put(an, 0.1 * s, 0.075, 0); put(to, 0.1 * s, 0.03, 0.1); } return j; })();

/** One outfit as a net. joints: 17 x 3 numbers, may be changed at will; mid: the middle of the back, 3 numbers. side: 1 or -1, on which side of the shoulder line the chest is (the stance). */
export function cutOutfit(top, legs, side = 1) {
  const joints = STRAIGHT.slice(), mid = new Float64Array([0, 1.19, 0]), S = { p: new Float64Array(9) }, t3 = new Float64Array(6);
  const make = (cut, k) => {
    const hood = cut.on === 'hood', open = !!cut.gap, p = { ...cut, sheet: cut.rows, rows: cut.rows.length, closed: !hood && !open, group: k, legs: cut.on === 'body', rings: hood ? null : new Float64Array(cut.rows.length * RING), away: hood ? new Float64Array(3 * cut.rows.length * cut.cols) : null, ref: new Float64Array([1, 0, 0]) };
    p.angle = Array.from({ length: cut.cols }, (_, c) => (hood ? (c / (cut.cols - 1) - 0.5) * 4.1 : open ? side * (PI / 2) + cut.gap + (c / (cut.cols - 1)) * (2 * PI - 2 * cut.gap) : (c / cut.cols) * 2 * PI));
    /* the middle seam of an open jacket's back hangs quietly, its two fronts fly */
    const edge = p.angle.map((_, c) => (open ? min(1, abs(c / (cut.cols - 1) - 0.5) * 2.2) : 1)); p.loose = (r, c) => (hood ? cut.rows[r][2] * (0.5 + 0.5 * cos(p.angle[c] / 2.6)) : cut.rows[r][5] * (0.45 + 0.55 * edge[c])); p.free = (r, c) => (hood ? min(1, r / 4) : cut.rows[r][6] * (open ? 0.35 + 1.1 * edge[c] ** 2 : 1)); if (open) { const f = p.free; p.free = (r, c) => min(1, f(r, c)); }
    return p;
  };
  const pieces = [...(CUTS[top] || []).map((c) => make(c, 0)), ...(CUTS[legs] || []).map((c) => make(c, 1))]; if (!pieces.length) return null;
  /* a place along two bones, the corner rounded; and the way it goes on there */
  const along = (t) => {
    const p = S.p, W = 0.22, d = (i, j, k) => p[3 * i + k] - p[3 * j + k]; for (let k = 0; k < 3; k++) {
      if (t <= 1 - W || t >= 1 + W) { const i = t < 1 ? 0 : 1; t3[k] = p[3 * i + k] + d(i + 1, i, k) * (t - i); t3[3 + k] = d(i + 1, i, k); }
      else { const u = (t - 1 + W) / (2 * W), a = p[3 + k] - d(1, 0, k) * W, b = p[3 + k], c = p[3 + k] + d(2, 1, k) * W; t3[k] = a * (1 - u) * (1 - u) + 2 * b * u * (1 - u) + c * u * u; t3[3 + k] = (b - a) * (1 - u) + (c - b) * u; }
    }
    const l = sqrt(t3[3] ** 2 + t3[4] ** 2 + t3[5] ** 2) || 1; t3[3] /= l; t3[4] /= l; t3[5] /= l;
  };
  /* u made square to the way w, of length 1; keeps the old one where there is nothing to go by */
  const square = (u, w) => { const d = u[0] * w[3] + u[1] * w[4] + u[2] * w[5]; let x = u[0] - w[3] * d, y = u[1] - w[4] * d, z = u[2] - w[5] * d, l = sqrt(x * x + y * y + z * z); if (l < 0.05) { x = w[4]; y = -w[3]; z = 0; if (x * x + y * y < 0.01) { x = 0; y = w[5]; z = -w[4]; } l = sqrt(x * x + y * y + z * z); } u[0] = x / l; u[1] = y / l; u[2] = z / l; };
  const u = new Float64Array(3), j3 = (i, k) => joints[3 * i + k];
  function rings(p) {
    const B = BONES[p.on], R = p.rings; for (let k = 0; k < 3; k++) { S.p[k] = B ? j3(B[0], k) : j3(J.HIPS, k); S.p[3 + k] = B ? j3(B[1], k) : mid[k]; S.p[6 + k] = B ? j3(B[2], k) : j3(J.CHEST, k); }
    if (B) { along(p.sheet[0][0]); square(p.ref, t3); u.set(p.ref); }
    p.sheet.forEach(([t, A, D, bA, bD], r) => {
      along(t); if (!B) { const s = min(1, max(0, t / 2)); for (let k = 0; k < 3; k++) u[k] = (j3(J.HIPN, k) - j3(J.HIPT, k)) * (1 - s) * 1.9 + (j3(J.SHN, k) - j3(J.SHT, k)) * s; } square(u, t3); // the limbs carry their own sense of round along, so that nothing ever flips
      const q = r * RING, wx = t3[3], wy = t3[4], wz = t3[5]; R[q] = t3[0]; R[q + 1] = t3[1]; R[q + 2] = t3[2]; R[q + 3] = u[0]; R[q + 4] = u[1]; R[q + 5] = u[2]; R[q + 6] = wy * u[2] - wz * u[1]; R[q + 7] = wz * u[0] - wx * u[2]; R[q + 8] = wx * u[1] - wy * u[0]; R[q + 9] = wx; R[q + 10] = wy; R[q + 11] = wz; R[q + 12] = A; R[q + 13] = D; R[q + 14] = bA; R[q + 15] = bD;
    });
  }
  const hoodAt = (p, T) => { // lies on the back below the neck, open to the front: down from the seam, round, and up again to its edge
    for (let k = 0; k < 3; k++) { S.p[k] = j3(J.HIPS, k); S.p[3 + k] = mid[k]; S.p[6 + k] = j3(J.CHEST, k); u[k] = j3(J.SHN, k) - j3(J.SHT, k); } along(2.5); square(u, t3); const wx = t3[3], wy = t3[4], wz = t3[5], bx = -side * (wy * u[2] - wz * u[1]), by = -side * (wz * u[0] - wx * u[2]), bz = -side * (wx * u[1] - wy * u[0]);
    p.sheet.forEach(([ro, h], r) => { for (let c = 0; c < p.cols; c++) { const a = p.angle[c], back = max(0, cos(a * 0.75)), g = r ? 0.55 + 0.45 * back : 1, x = sin(a) * ro * (1 + 0.12 * r * (1 - back) * 0.3), y = cos(a) * ro * g + (r ? 0.012 : 0), up = h * (h < 0 ? back : 0.4 + 0.6 * back) + 0.03 * (1 - back), i = 3 * (p.at + r * p.cols + c), q = 3 * (r * p.cols + c), ox = u[0] * sin(a) + bx * cos(a), oy = u[1] * sin(a) + by * cos(a), oz = u[2] * sin(a) + bz * cos(a);
      T[i] = t3[0] + u[0] * x + bx * y + wx * up; T[i + 1] = t3[1] + u[1] * x + by * y + wy * up; T[i + 2] = t3[2] + u[2] * x + bz * y + wz * up; p.away[q] = ox; p.away[q + 1] = oy; p.away[q + 2] = oz; } });
  };
  const fill = (T) => { for (const p of pieces) { if (p.on === 'hood') { hoodAt(p, T); continue; } rings(p); const R = p.rings; for (let r = 0, i = 3 * p.at; r < p.rows; r++) { const q = r * RING; for (let c = 0; c < p.cols; c++, i += 3) { const a = cos(p.angle[c]) * R[q + 12], b = sin(p.angle[c]) * R[q + 13]; T[i] = R[q] + R[q + 3] * a + R[q + 6] * b; T[i + 1] = R[q + 1] + R[q + 4] * a + R[q + 7] * b; T[i + 2] = R[q + 2] + R[q + 5] * a + R[q + 8] * b; } } } };
  const cloth = createCloth(pieces, fill);
  /* the net's own idea of out, once, against the middle of each ring */
  for (const p of pieces) { const i = 3 * (p.at + (p.rows >> 1) * p.cols + (p.cols >> 1)), q = (p.rows >> 1) * RING, W = p.away, m = 3 * ((p.rows >> 1) * p.cols + (p.cols >> 1)), d = [0, 1, 2].reduce((n, k) => n + cloth.normal[i + k] * (W ? W[m + k] : cloth.X[i + k] - p.rings[q + k]), 0); p.flip = d < 0; } cloth.reset();
  return { cloth, joints, mid, side, top, legs };
}

/* drawn twice as fine as it is worked out: a curve through the points. grid: rows x cols, wrap: closed round */
const fine = (p) => ({ R: 2 * p.rows - 1, C: p.closed ? 2 * p.cols : 2 * p.cols - 1 });
const NEAR = 3, REACH = 24; // how many are worked out, and how far away (m)

export function createGarments({ THREE, group, material }) {
  const all = new Map(), wind = { x: 0, y: 0, z: 0 }, felt = { x: 0, y: 0, z: 0 }, still = { wx: 1.6, wz: 0.8, rain: 0 }, ink = new THREE.Color(), tint = [new Float32Array(3), new Float32Array(3)], thighs = new Float64Array(12), head = new Float64Array(4); let clock = 0, busy = 0, air = null, wet = 0;
  function build(o, top, legs, side) {
    drop(o); const suit = cutOutfit(top, legs, side); let n = 0; const index = []; for (const p of suit.cloth.pieces) { const { R, C } = p.fine = fine(p); p.from = n; for (let r = 0; r + 1 < R; r++) for (let c = 0; c < (p.closed ? C : C - 1); c++) { const a = n + r * C + c, b = n + r * C + ((c + 1) % C); if (p.flip) index.push(a, b, a + C, b, b + C, a + C); else index.push(a, a + C, b, b, a + C, b + C); } n += R * C; }
    const g = new THREE.BufferGeometry(), at = (size) => { const a = new THREE.BufferAttribute(new Float32Array(size * n), size); a.setUsage(THREE.DynamicDrawUsage); return a; }; g.setAttribute('position', at(3)); g.setAttribute('normal', at(3)); g.setAttribute('color', at(3)); g.setIndex(index); const mesh = new THREE.Mesh(g, material()); mesh.frustumCulled = false; mesh.name = 'clothes'; group.add(mesh); Object.assign(o, { suit, mesh, key: `${top} ${legs} ${side}`, fresh: true });
  }
  function drop(o) { if (o.mesh) { group.remove(o.mesh); o.mesh.geometry.dispose(); o.mesh = null; } }
  /* points, which way they face, and how deep in a fold they lie, which is where cloth is dark */
  function draw(o) {
    const { X, pieces } = o.suit.cloth, g = o.mesh.geometry.attributes, P = g.position.array, M = g.normal.array, Q = g.color.array;
    for (const p of pieces) {
      const { R, C } = p.fine, r0 = p.rows, c0 = p.cols, from = 3 * p.from, wrap = p.closed, col = (c) => (wrap ? (c + c0) % c0 : c < 0 ? 0 : c >= c0 ? c0 - 1 : c), hue = tint[p.group];
      for (let r = 0; r < r0; r++) for (let c = 0; c < C; c++) { const o1 = from + 3 * (2 * r * C + c), a = 3 * (p.at + r * c0); if (!(c & 1)) { const i = a + 3 * (c >> 1); P[o1] = X[i]; P[o1 + 1] = X[i + 1]; P[o1 + 2] = X[i + 2]; continue; } const h = c >> 1, i0 = a + 3 * col(h - 1), i1 = a + 3 * h, i2 = a + 3 * col(h + 1), i3 = a + 3 * col(h + 2); for (let k = 0; k < 3; k++) P[o1 + k] = (9 * (X[i1 + k] + X[i2 + k]) - X[i0 + k] - X[i3 + k]) / 16; }
      const w = 3 * C; for (let r = 1; r < R; r += 2) for (let c = 0; c < C; c++) { const o1 = from + r * w + 3 * c, b = o1 - w, d = o1 + w, a = r > 2 ? b - 2 * w : b, e = r + 3 < R ? d + 2 * w : d; for (let k = 0; k < 3; k++) P[o1 + k] = (9 * (P[b + k] + P[d + k]) - P[a + k] - P[e + k]) / 16; }
      for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) {
        const i = from + r * w + 3 * c, a = r ? i - w : i, b = r + 1 < R ? i + w : i, d = c ? i - 3 : wrap ? i + w - 3 : i, e = c + 1 < C ? i + 3 : wrap ? i - w + 3 : i, ax = P[b] - P[a], ay = P[b + 1] - P[a + 1], az = P[b + 2] - P[a + 2], bx = P[e] - P[d], by = P[e + 1] - P[d + 1], bz = P[e + 2] - P[d + 2]; let x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx; const l = (p.flip ? -1 : 1) / (sqrt(x * x + y * y + z * z) || 1e-9); x *= l; y *= l; z *= l; M[i] = x; M[i + 1] = y; M[i + 2] = z;
        const band = p.rib && r > R - 1 - p.rib ? 0.8 : 1, cup = ((P[d] + P[e]) / 2 - P[i]) * x + ((P[d + 1] + P[e + 1]) / 2 - P[i + 1]) * y + ((P[d + 2] + P[e + 2]) / 2 - P[i + 2]) * z, deep = max(0.55, min(1.12, 1 - 60 * (cup + 0.0015))) * band; Q[i] = hue[0] * deep; Q[i + 1] = hue[1] * deep; Q[i + 2] = hue[2] * deep;
      }
    }
    g.position.needsUpdate = g.normal.needsUpdate = g.color.needsUpdate = true;
  }
  return {
    /** The weather he stands in: { wx, wz, rain } as fx.setWeather takes it, read every picture; null for a light breeze. */
    setAir(w) { air = w || null; },
    begin(dt) { clock += dt; busy = 0; const w = air || still; gust(w, clock, wind); const soak = min(1, (w.rain || 0) / 2.5); wet += (soak - wet) * (1 - exp(-dt / 6)); for (const o of all.values()) if (o.mesh) o.mesh.visible = false; },
    /** kit.top, kit.legs; w: his joints in the scene; mid: the middle of his back (Vector3); p: x, z and vx, vz; y: the road under him; away: metres from the camera, squared. true when he wears cloth. */
    wear(id, kit, w, mid, side, K, p, y, dt, away, topHex, legHex, fresh) {
      const top = CUTS[kit.top] ? kit.top : '', legs = kit.top !== 'suit' && CUTS[kit.legs] ? kit.legs : ''; if (!top && !legs) return false;
      let o = all.get(id); if (!o) all.set(id, o = { seen: 0, vy: 0, y }); if (o.key !== `${top} ${legs} ${side}`) build(o, top, legs, side);
      const { joints, cloth } = o.suit; for (let i = 0; i < 51; i += 3) { joints[i] = (w[i] - p.x) / K; joints[i + 1] = (w[i + 1] - y) / K; joints[i + 2] = (w[i + 2] - p.z) / K; } o.suit.mid[0] = (mid.x - p.x) / K; o.suit.mid[1] = (mid.y - y) / K; o.suit.mid[2] = (mid.z - p.z) / K;
      [topHex, legHex].forEach((hex, i) => { ink.setHex(hex); const k = 1 - 0.35 * wet; tint[i][0] = ink.r * k; tint[i][1] = ink.g * k; tint[i][2] = ink.b * k; });
      const new1 = fresh || o.fresh || clock - o.seen > 0.5; o.seen = clock; if (away > REACH * REACH || busy >= NEAR) { cloth.lay(); o.fresh = true; }
      else {
        busy++; if (new1) { cloth.reset(); o.vy = 0; o.y = y; o.fresh = false; } const vy = dt > 0 ? max(-15, min(15, (y - o.y) / dt)) : o.vy, was = o.vy; o.vy += (vy - o.vy) * (1 - exp(-dt / 0.09)); o.y = y;
        felt.x = wind.x - (p.vx || 0); felt.y = wind.y - o.vy; felt.z = wind.z - (p.vz || 0); [J.HIPN, J.KNEEN, J.HIPT, J.KNEET].forEach((i, k) => { for (let c = 0; c < 3; c++) thighs[3 * k + c] = joints[3 * i + c]; });
        for (let c = 0; c < 3; c++) head[c] = joints[3 * J.HEAD + c]; head[1] += 0.045; head[3] = 0.16;
        cloth.step(dt, felt, { gravity: max(0, min(35, 9.81 + (dt > 0 ? (o.vy - was) / dt : 0))), wet, thighs, head, floor: 0.012 });
      }
      o.mesh.visible = true; o.mesh.position.set(p.x, y, p.z); o.mesh.scale.setScalar(K); draw(o); return true;
    },
    /** Those not seen for a while are given back. */
    tidy() { for (const [id, o] of all) if (clock - o.seen > 3) { drop(o); all.delete(id); } },
    /** For tests and playgrounds. */
    of: (id) => all.get(id)?.suit, get wind() { return wind; }, get wet() { return wet; },
    dispose() { for (const o of all.values()) drop(o); all.clear(); },
  };
}
