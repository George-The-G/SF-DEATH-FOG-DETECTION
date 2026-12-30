/* The clothes of a skater with a kit, cut from cloth (cloth.js): hoodie with its hood, T-shirt, open jacket, trousers, shorts. Race leathers stay as they are: nothing on them moves.
   Part of entities.js, which draws the body underneath a little slimmer. One mesh a skater. Only you and the few nearest wear it; the others, and everybody on a phone that is too slow for it, are drawn in the stiff clothes that are part of the body.

   Every garment is one piece of cloth, as sewn: a tube round the body with holes for the arms, and a sleeve whose first ring is the edge of that hole; trousers are a tube round the hips that parts into two legs.
   So there is no place where one part pokes through another, and a pull on a sleeve goes into the shoulder. All of it is woven from squares about as large as `gap`.
   Lengths in metres of the usual figure (K = 1). Drawing only. */
import { J } from './rig.js';
import { createCloth, gust, LIMB } from './cloth.js';

const { sqrt, cos, sin, PI, min, max, exp, abs, round, atan2 } = Math, hypot = (x, y, z = 0) => sqrt(x * x + y * y + z * z); // several times faster than Math.hypot

// @sec: the cuts
/* Rows from where it is sewn on down to the hem: [place along the body, half as wide as the cloth, half as deep, how far a point may leave its place (0: sewn on), how much it hangs free]; what lies between is filled in.
   The place: 0, 1, 2 are hips, waist and chest, or hip, knee, ankle, or shoulder, elbow, hand; between them the bend is rounded.
   gsm: kg a square metre. hold: how much it keeps its shape. vent: how much air gets in at the hem. more: how much longer the cloth is than what it covers, which is what gathers in folds. rib: metres at the hem that are knitted tight and darker. */
const NECK = [[2.5, 0.09, 0.082, 0, 0], [2.45, 0.125, 0.094, 0, 0], [2.4, 0.18, 0.11, 0.02, 0], [2.22, 0.208, 0.128, 0.04, 0], [1.95, 0.212, 0.142, 0.07, 0]];
const SLEEVE = (w, cuff, o) => ({ rows: [[0.3, w, w, 0.1, 0], [1, w * 0.93, w * 0.93, 0.12, 0], [1.6, w * 0.82, w * 0.82, 0.12, 0], [1.93, cuff, cuff, 0.05, 0]], ...o });
const CUTS = {
  hoodie: { gsm: 0.32, hold: 14, vent: 0.1, rib: 0.05, body: [...NECK, [1.5, 0.207, 0.146, 0.1, 0], [1, 0.203, 0.148, 0.13, 0], [0.4, 0.21, 0.156, 0.14, 0], [-0.1, 0.214, 0.164, 0.13, 0], [-0.42, 0.21, 0.162, 0.1, 0], [-0.62, 0.202, 0.154, 0.06, 0]], more: 1.05, sleeve: SLEEVE(0.078, 0.066, { more: 1.12 }), hood: true },
  tee: { gsm: 0.17, hold: 8, vent: 0.2, body: [...NECK, [1.5, 0.208, 0.146, 0.13, 0], [1, 0.206, 0.15, 0.17, 0], [0.4, 0.214, 0.16, 0.2, 0.05], [-0.1, 0.222, 0.17, 0.22, 0.12], [-0.7, 0.228, 0.176, 0.25, 0.3]], more: 1.03, sleeve: { rows: [[0.3, 0.088, 0.088, 0.08, 0], [0.74, 0.094, 0.094, 0.1, 0.15]], more: 1 } },
  open: { gsm: 0.17, hold: 4, vent: 0.25, front: 0.42, body: [...NECK, [1.5, 0.214, 0.152, 0.2, 0.15], [1, 0.216, 0.16, 0.36, 0.3], [0.4, 0.224, 0.17, 0.48, 0.45], [-0.1, 0.23, 0.178, 0.56, 0.55], [-0.75, 0.236, 0.184, 0.64, 0.65]], more: 1.03, sleeve: SLEEVE(0.082, 0.07, { more: 1.12 }) },
  long: { gsm: 0.3, hold: 14, vent: 0.15, hips: [[0.45, 0.178, 0.133, 0, 0], [0.3, 0.183, 0.138, 0.015, 0], [0, 0.186, 0.141, 0.02, 0], [-0.32, 0.184, 0.14, 0.04, 0]], more: 1.03, leg: { rows: [[0.3, 0.095, 0.095, 0.05, 0], [0.7, 0.092, 0.092, 0.11, 0], [1.1, 0.086, 0.086, 0.12, 0], [1.6, 0.084, 0.084, 0.09, 0.05], [1.98, 0.086, 0.086, 0.06, 0.12]], more: 1.08 } },
  shorts: { gsm: 0.18, hold: 9, vent: 0.25, hips: [[0.45, 0.178, 0.133, 0, 0], [0.3, 0.183, 0.138, 0.015, 0], [0, 0.186, 0.141, 0.02, 0], [-0.32, 0.184, 0.14, 0.04, 0]], more: 1.02, leg: { rows: [[0.3, 0.1, 0.1, 0.06, 0], [0.7, 0.112, 0.116, 0.13, 0.12], [0.95, 0.12, 0.12, 0.15, 0.28]], more: 1 } },
};
/** What the clothes are made of. weight: times the gsm of the cut. firm, dull, lump, grip: see cloth.js. hold: times the cut's own. bulk: metres it is thick, drawn on the outside and at every hem. smooth: 0..1 how much small creases are evened out in the drawing. */
export const FABRICS = {
  medium: { weight: 1, firm: 0, dull: 1.6, lump: 1, grip: 1, hold: 1, bulk: 0, smooth: 0.5 },
  heavy: { weight: 1.8, firm: 0.25, dull: 2.6, lump: 1.3, grip: 0.6, hold: 1.1, bulk: 0.009, smooth: 0.65 },
  extra: { weight: 2.8, firm: 0.5, dull: 3.6, lump: 1.6, grip: 0.42, hold: 1.25, bulk: 0.018, smooth: 0.8 },
};
/* a hood lies on the back below the neck, open to the front: [how far from the neck, up from the seam, how far a point may leave its place] */
const HOOD = [[0.082, 0.045, 0], [0.12, 0.012, 0.04], [0.152, -0.035, 0.07], [0.178, -0.085, 0.08], [0.2, -0.085, 0.09], [0.208, -0.03, 0.12], [0.2, 0.03, 0.15], [0.185, 0.08, 0.18]];
const SWAY = 0.25; // of its radius: how far a wall of a sleeve or a leg may slip round it
/** Which clothes are cloth. */
export const CLOTH = Object.keys(CUTS);

// @sec: the body
/* the limbs cloth touches: [joint, joint, radius at each, metres it starts before the first joint and goes on after the second]. A little more than what is drawn of him under clothes. The trunk and the shoulders are flatter than round and are worked out below */
const TRUNK0 = 0, TRUNK1 = 1, YOKE = 2, HEAD = 3, THIGHN = 4, THIGHT = 5, SHINN = 6, SHINT = 7, ARMN = 8, ARMT = 9, FOREN = 10, FORET = 11, FOOTN = 12, FOOTT = 13, LIMBS = 14, bit = (...b) => b.reduce((s, x) => s | (1 << x), 0);
const ROUND = [[THIGHN, J.HIPN, J.KNEEN, 0.082, 0.064], [THIGHT, J.HIPT, J.KNEET, 0.082, 0.064], [SHINN, J.KNEEN, J.ANKN, 0.062, 0.05], [SHINT, J.KNEET, J.ANKT, 0.062, 0.05], [ARMN, J.SHN, J.ELBN, 0.056, 0.05], [ARMT, J.SHT, J.ELBT, 0.056, 0.05], [FOREN, J.ELBN, J.HANDN, 0.046, 0.058], [FORET, J.ELBT, J.HANDT, 0.046, 0.058], [FOOTN, J.ANKN, J.TOEN, 0.08, 0.064], [FOOTT, J.ANKT, J.TOET, 0.08, 0.064]];
/* standing straight with the arms out: what the threads are measured on */
const STRAIGHT = (() => { const j = new Float64Array(51), put = (i, x, y, z) => { j[i * 3] = x; j[i * 3 + 1] = y; j[i * 3 + 2] = z; }; put(J.HIPS, 0, 0.95, 0); put(J.CHEST, 0, 1.43, 0); put(J.HEAD, 0, 1.63, 0); for (const [s, sh, el, ha, hi, kn, an, to] of [[1, J.SHN, J.ELBN, J.HANDN, J.HIPN, J.KNEEN, J.ANKN, J.TOEN], [-1, J.SHT, J.ELBT, J.HANDT, J.HIPT, J.KNEET, J.ANKT, J.TOET]]) { put(sh, 0.19 * s, 1.43, 0); put(el, 0.4 * s, 1.23, 0); put(ha, 0.6 * s, 1.034, 0); put(hi, 0.1 * s, 0.95, 0); put(kn, 0.115 * s, 0.51, 0); put(an, 0.13 * s, 0.075, 0); put(to, 0.13 * s, 0.03, 0.1); } return j; })();

/** One outfit as a net. joints: 17 x 3 numbers, may be changed at will; mid: the middle of the back, 3 numbers. side: 1 or -1, on which side of the shoulder line the chest is (the stance). gap: metres between threads. fabric: one of FABRICS. */
export function cutOutfit(top, legs, side = 1, gap = 0.034, fabric = 'medium') {
  if (!CUTS[top] && !CUTS[legs]) return null;
  const stuff = FABRICS[fabric] || FABRICS.medium, joints = STRAIGHT.slice(), mid = new Float64Array([0, 1.19, 0]), V = [], quads = [], rings = [], hue = [], band = [], more = []; // V: what each point is; rings: rows of a tube, worked out once a picture
  const j3 = (i, k) => joints[3 * i + k];

  /* a place along two bones, the corner rounded; and the way it goes on there: out[0..2], out[3..5] */
  let W = 0.22; const bone = new Float64Array(9), bones = (a, b, c) => { for (let k = 0; k < 3; k++) { bone[k] = j3(a, k); bone[3 + k] = b < 0 ? mid[k] : j3(b, k); bone[6 + k] = j3(c, k); } W = b < 0 ? 0.22 : 0.09; };
  const along = (t, o) => {
    const p = bone; for (let k = 0; k < 3; k++) {
      if (t <= 1 - W || t >= 1 + W) { const i = t < 1 ? 0 : 3; o[3 + k] = p[i + 3 + k] - p[i + k]; o[k] = p[i + k] + o[3 + k] * (t < 1 ? t : t - 1); }
      else { const u = (t - 1 + W) / (2 * W), b = p[3 + k], a = b - (b - p[k]) * W, c = b + (p[6 + k] - b) * W; o[k] = a * (1 - u) * (1 - u) + 2 * b * u * (1 - u) + c * u * u; o[3 + k] = (b - a) * (1 - u) + (c - b) * u; }
    }
    const l = hypot(o[3], o[4], o[5]) || 1; o[3] /= l; o[4] /= l; o[5] /= l;
  };
  /* o[6..8]: across, made square to the way, from what is there; o[9..11]: the third way */
  const square = (o) => {
    const d = o[6] * o[3] + o[7] * o[4] + o[8] * o[5]; let x = o[6] - o[3] * d, y = o[7] - o[4] * d, z = o[8] - o[5] * d, l = hypot(x, y, z); if (l < 0.02) { x = o[4]; y = -o[3]; z = 0; if (hypot(x, y) < 0.1) { x = 0; y = o[5]; z = -o[4]; } l = hypot(x, y, z); }
    x /= l; y /= l; z /= l; o[6] = x; o[7] = y; o[8] = z; o[9] = o[4] * z - o[5] * y; o[10] = o[5] * x - o[3] * z; o[11] = o[3] * y - o[4] * x;
  };
  const trunkAt = (t, o) => { along(t, o); const s = min(1, max(0, t / 2)); for (let k = 0; k < 3; k++) o[6 + k] = (j3(J.HIPN, k) - j3(J.HIPT, k)) * (1 - s) * 1.9 + (j3(J.SHN, k) - j3(J.SHT, k)) * s; square(o); };
  /* a limb's sense of round comes from the trunk, turned the shortest way from how the limb leaves it when he stands straight; so nothing is remembered and nothing flips */
  const LIMBS4 = [[J.SHN, J.ELBN, J.HANDN, 2], [J.SHT, J.ELBT, J.HANDT, 2], [J.HIPN, J.KNEEN, J.ANKN, 0], [J.HIPT, J.KNEET, J.ANKT, 0]], F = new Float64Array(12), rest4 = LIMBS4.map(() => new Float64Array(3)), start = LIMBS4.map(() => new Float64Array(3));
  function limbStart(which, first) {
    const [a, b, , t] = LIMBS4[which], q = start[which], r = rest4[which]; bones(J.HIPS, -1, J.CHEST); trunkAt(t, F); let x = j3(b, 0) - j3(a, 0), y = j3(b, 1) - j3(a, 1), z = j3(b, 2) - j3(a, 2); const l = hypot(x, y, z) || 1, in3 = [(x * F[6] + y * F[7] + z * F[8]) / l, (x * F[3] + y * F[4] + z * F[5]) / l, (x * F[9] + y * F[10] + z * F[11]) / l]; if (first) r.set(in3);
    // v = the trunk's front turned by the rotation r -> in3
    const cx = r[1] * in3[2] - r[2] * in3[1], cy = r[2] * in3[0] - r[0] * in3[2], cz = r[0] * in3[1] - r[1] * in3[0], c = r[0] * in3[0] + r[1] * in3[1] + r[2] * in3[2], k = 1 / max(0.05, 1 + c), v = [cy + cx * cz * k, -cx + cy * cz * k, c + cz * cz * k]; // third column
    x = F[6] * v[0] + F[3] * v[1] + F[9] * v[2]; y = F[7] * v[0] + F[4] * v[1] + F[10] * v[2]; z = F[8] * v[0] + F[5] * v[1] + F[11] * v[2]; q[0] = x; q[1] = y; q[2] = z;
  }
  function ringsAt() {
    let on = -2; const o1 = new Float64Array(12); for (let i = 0; i < 4; i++) limbStart(i, false);
    for (const g of rings) { if (g.on !== on) { on = g.on; if (on < 0) bones(J.HIPS, -1, J.CHEST); else { const [a, b, c] = LIMBS4[on]; bones(a, b, c); o1.set(start[on], 6); } } if (on < 0) trunkAt(g.t, g.o); else { along(g.t, g.o); g.o.set(o1.subarray(6, 9), 6); square(g.o); o1.set(g.o.subarray(6, 9), 6); } }
  }
  for (let i = 0; i < 4; i++) limbStart(i, true);

  const ring = (on, t) => { const g = { on, t, o: new Float64Array(12) }; rings.push(g); return g; };
  const point = (p, group, dark = 1, len = 1) => { V.push(p); hue.push(group); band.push(dark); more.push(len); return V.length - 1; };
  const between = (rows, t) => { let i = 0; const down = rows[0][0] > rows[1][0]; while (i + 2 < rows.length && (down ? t < rows[i + 1][0] : t > rows[i + 1][0])) i++; const a = rows[i], b = rows[i + 1], u = min(1, max(0, (t - a[0]) / (b[0] - a[0]))), s = u * u * (3 - 2 * u); return a.map((x, k) => (k ? x + (b[k] - x) * s : t)); };
  /* places along a cut, about a thread's gap apart as the cloth runs */
  const spread = (rows, unit, step) => { const at = [0], n0 = 200, t0 = rows[0][0], t1 = rows[rows.length - 1][0], w = (u) => between(rows, t0 + (t1 - t0) * u); let l = 0, was = w(0); for (let i = 1; i <= n0; i++) { const p = w(i / n0); l += hypot((p[0] - was[0]) * unit, p[1] - was[1]); at.push(l); was = p; } const n = max(2, round(l / step)), out = []; for (let r = 0, i = 0; r <= n; r++) { while (i < n0 - 1 && at[i + 1] < (l * r) / n) i++; out.push(w((i + ((l * r) / n - at[i]) / (at[i + 1] - at[i] || 1)) / n0)); } return out; };
  const cell = (a, b, c, d) => { if (a >= 0 && b >= 0 && c >= 0 && d >= 0) quads.push(a, b, c, d); };
  const bends = [], wide4 = [], column = (list, round) => { const at = (i) => list[round ? i % list.length : i] ?? -1, whole = (i, k) => { for (let q = 0; q <= k; q++) if (at(i + q) < 0) return false; return true; }; for (let i = 0; i < list.length; i++) { if (whole(i, 2)) bends.push(at(i), at(i + 2)); if (whole(i, 4)) wide4.push(at(i), at(i + 4)); } }; // round: the list closes on itself
  const LONG = (cut) => cut.more ?? 1;

  /* a tube round the trunk; returns grid[r][c], -1 in the holes for the arms, whose edges go to `holes` */
  function trunk(cut, sheet, layer, group, touch, holes) {
    const gapAt = cut.front, C = gapAt ? 2 * round((1.0 / gap) / 2) + 1 : 4 * round(1.12 / gap / 4), rows = spread(sheet, 0.24, gap), hemAt = rows[rows.length - 1][0];
    const angle = Array.from({ length: C }, (_, c) => (gapAt ? side * (PI / 2) + gapAt + (c / (C - 1)) * (2 * PI - 2 * gapAt) : (c / C) * 2 * PI)), near = (a) => { let b = 0, best = 9; angle.forEach((x, c) => { const d = abs(atan2(sin(x - a), cos(x - a))); if (d < best) { best = d; b = c; } }); return b; };
    const R0 = holes ? rows.findIndex((r) => r[0] < 2.26) : 0, R1 = holes ? rows.findIndex((r) => r[0] < 1.6) : 0, wide = holes ? max(1, round(0.055 / gap)) : 0, mids = [near(0), near(PI)], inHole = (r, c) => holes && r > R0 && r < R1 && mids.some((m) => { let d = abs(c - m); if (!gapAt) d = min(d, C - d); return d < wide; });
    const grid = rows.map(([t, a, d, far, fly], r) => { const g = ring(-1, t); return angle.map((x, c) => { if (inHole(r, c)) return -1; const edge = gapAt ? min(1, abs(c / (C - 1) - 0.5) * 2.2) : 1; return point({ g, a: cos(x) * a, b: sin(x) * d, far: far * (gapAt ? 0.45 + 0.55 * edge : 1), fly: min(1, fly * (gapAt ? 0.35 + 1.1 * edge * edge : 1)), cut, layer, own: t > 0.9 ? TRUNK1 : TRUNK0, touch }, group, cut.rib && (t - hemAt) * 0.24 < cut.rib ? 0.8 : 1, LONG(cut)); }); });
    for (let r = 0; r + 1 < grid.length; r++) for (let c = 0; c < (gapAt ? C - 1 : C); c++) { const e = (c + 1) % C; if (holes && r >= R0 && r < R1 && mids.some((m) => { const d = gapAt ? c - m : ((c - m + C + (C >> 1)) % C) - (C >> 1); return d >= -wide && d < wide; })) continue; cell(grid[r][c], grid[r + 1][c], grid[r + 1][e], grid[r][e]); }
    for (let c = 0; c < C; c++) column(grid.map((r) => r[c])); for (const r of grid) column(r, !gapAt);
    if (holes) mids.forEach((m) => { const e = (c) => (c + C) % C, loop = []; for (let c = m - wide; c < m + wide; c++) loop.push(grid[R0][e(c)]); for (let r = R0; r < R1; r++) loop.push(grid[r][e(m + wide)]); for (let c = m + wide; c > m - wide; c--) loop.push(grid[R1][e(c)]); for (let r = R1; r > R0; r--) loop.push(grid[r][e(m - wide)]); holes.push(loop); });
    return grid;
  }
  /* a sleeve or a leg: its first ring is the edge it is sewn to (loop, points that exist), then it turns into a round tube within a few rows */
  function limb(which, cut, part, loop, unit, layer, group, own2, touch) {
    fillHomes(); const [a, b, c] = LIMBS4[which], N = loop.length, rows = spread(part.rows, unit, gap), first = ring(which, part.rows[0][0]); ringsAt(); const o = first.o, lie = loop.map((i) => { const x = T0[3 * i] - o[0], y = T0[3 * i + 1] - o[1], z = T0[3 * i + 2] - o[2]; return atan2(x * o[9] + y * o[10] + z * o[11], x * o[6] + y * o[7] + z * o[8]); });
    let sum = 0; for (let i = 0; i < N; i++) { const d = lie[(i + 1) % N] - lie[i]; sum += atan2(sin(d), cos(d)); } const way = sum > 0 ? 1 : -1; let sx = 0, sy = 0; lie.forEach((x, i) => { const d = x - (way * 2 * PI * i) / N; sx += cos(d); sy += sin(d); }); const from = atan2(sy, sx);
    const hemAt = rows[rows.length - 1][0]; let was = loop; const grid = [loop]; rows.forEach(([t, A, D, far, fly], r) => {
      const g = r ? ring(which, t) : first, blend = max(0, 1 - (r + 1) / 5), now = loop.map((l, i) => { const x = from + (way * 2 * PI * i) / N; return point({ g, a: cos(x) * A, b: sin(x) * D, sewn: blend > 0 ? l : -1, blend: blend * blend, far, fly, cut, layer, own: t > 1 ? own2[1] : own2[0], touch: touch | bit(...own2) }, group, cut.rib && (hemAt - t) * unit < cut.rib ? 0.8 : 1, part.more); });
      for (let i = 0; i < N; i++) { const e = (i + 1) % N; cell(was[i], now[i], now[e], was[e]); } grid.push(now); was = now;
    });
    for (let i = 0; i < N; i++) column(grid.map((r) => r[i])); for (const r of grid.slice(1)) column(r, true);
  }
  let T0 = null; const fillHomes = () => { ringsAt(); T0 = new Float64Array(3 * V.length); homes(T0); };
  function homes(T) {
    for (let i = 0, k = 0; i < V.length; i++, k += 3) {
      const p = V[i], o = p.g.o; let x, y, z; if (p.c !== undefined) { x = o[0] + o[6] * p.a + o[9] * p.b + o[3] * p.c; y = o[1] + o[7] * p.a + o[10] * p.b + o[4] * p.c; z = o[2] + o[8] * p.a + o[11] * p.b + o[5] * p.c; } else { x = o[0] + o[6] * p.a + o[9] * p.b; y = o[1] + o[7] * p.a + o[10] * p.b; z = o[2] + o[8] * p.a + o[11] * p.b; }
      if (p.sewn >= 0) { const s = 3 * p.sewn, b = p.blend; x += (T[s] - x) * b; y += (T[s + 1] - y) * b; z += (T[s + 2] - z) * b; } T[k] = x; T[k + 1] = y; T[k + 2] = z;
    }
  }

  /* A shirt drapes: from the chest down every column follows the cut, and where a leg is in the way it goes on along the leg, as cloth lies over a lap. Because it starts at the chest it is always on the side of the leg where the belly is, however far the legs are pulled up, and no cloth is lost: it is as long as before. */
  const LEGROOM = 0.034, legs4 = [[J.HIPN, J.KNEEN, 0.082, 0.064], [J.HIPT, J.KNEET, 0.082, 0.064], [J.KNEEN, J.ANKN, 0.064, 0.05], [J.KNEET, J.ANKT, 0.064, 0.05]], hang = { grid: null, from: 0, round: true }, Q = new Float64Array(3), D = new Float64Array(3); let raw = null, moved = null;
  /* Q out of the legs, straight away from the bone; in: a point on the side it has to end up on, or null. D: the way along the leg that was in the way. true when there was one */
  function clear(inside) {
    let any = false; for (let turn = 0; turn < 3; turn++) { let now = false; for (const [a, b, r0, r1] of legs4) {
      const ax = j3(a, 0), ay = j3(a, 1), az = j3(a, 2), bx = j3(b, 0) - ax, by = j3(b, 1) - ay, bz = j3(b, 2) - az, u = min(1, max(0, ((Q[0] - ax) * bx + (Q[1] - ay) * by + (Q[2] - az) * bz) / (bx * bx + by * by + bz * bz + 1e-9))), cx = ax + bx * u, cy = ay + by * u, cz = az + bz * u, r = r0 + (r1 - r0) * u + LEGROOM; let x = Q[0] - cx, y = Q[1] - cy, z = Q[2] - cz, l = hypot(x, y, z); if (l >= r - 1e-6) continue;
      if (inside) { x = inside[0] - cx; y = inside[1] - cy; z = inside[2] - cz; l = hypot(x, y, z); } if (l < 1e-6) { x = 0; y = l = 1; z = 0; } Q[0] = cx + (x / l) * r; Q[1] = cy + (y / l) * r; Q[2] = cz + (z / l) * r; const n = hypot(bx, by, bz) || 1; D[0] = bx / n; D[1] = by / n; D[2] = bz / n; now = any = true;
    } if (!now) break; } return any;
  }
  /* the threads of a shirt too: where one lies across a leg, both its ends go to the side of the row above it */
  function across(T, i, j, h) {
    let any = false; const k = 3 * i, l = 3 * j; for (const [a, b, r0, r1] of legs4) {
      const ax = j3(a, 0), ay = j3(a, 1), az = j3(a, 2), ux = j3(b, 0) - ax, uy = j3(b, 1) - ay, uz = j3(b, 2) - az, far = 0.5 * hypot(ux, uy, uz) + r0 + LEGROOM + 2 * gap, fx = T[k] - ax - 0.5 * ux, fy = T[k + 1] - ay - 0.5 * uy, fz = T[k + 2] - az - 0.5 * uz; if (fx * fx + fy * fy + fz * fz > far * far) continue; const vx = T[l] - T[k], vy = T[l + 1] - T[k + 1], vz = T[l + 2] - T[k + 2], wx = T[k] - ax, wy = T[k + 1] - ay, wz = T[k + 2] - az, A = ux * ux + uy * uy + uz * uz + 1e-9, B = ux * vx + uy * vy + uz * vz, C = vx * vx + vy * vy + vz * vz + 1e-9, D1 = ux * wx + uy * wy + uz * wz, E = vx * wx + vy * wy + vz * wz, den = A * C - B * B; let t = den > 1e-9 ? min(1, max(0, (B * D1 - A * E) / den)) : 0; const s = min(1, max(0, (D1 + t * B) / A)); t = min(1, max(0, (s * B - E) / C));
      const cx = ax + ux * s, cy = ay + uy * s, cz = az + uz * s, r = r0 + (r1 - r0) * s + LEGROOM * 0.8; let x = T[k] + vx * t - cx, y = T[k + 1] + vy * t - cy, z = T[k + 2] + vz * t - cz; const d = hypot(x, y, z); if (d >= r) continue;
      const q = (ux * (T[3 * h] - cx) + uy * (T[3 * h + 1] - cy) + uz * (T[3 * h + 2] - cz)) / A; let gx = T[3 * h] - cx - ux * q, gy = T[3 * h + 1] - cy - uy * q, gz = T[3 * h + 2] - cz - uz * q; const g = hypot(gx, gy, gz); if (g < 1e-6) continue; gx /= g; gy /= g; gz /= g; const on = x * gx + y * gy + z * gz, side = sqrt(max(0, d * d - on * on)), go = sqrt(max(0, r * r - side * side)) - on, w = (1 - t) * (1 - t) + t * t, p = (go * (1 - t)) / w, o = (go * t) / w;
      T[k] += gx * p; T[k + 1] += gy * p; T[k + 2] += gz * p; T[l] += gx * o; T[l + 1] += gy * o; T[l + 2] += gz * o; moved[i] = moved[j] = 1; any = true;
    } return any;
  }
  function drape(T) {
    const { grid, from, round: ring } = hang; if (!grid) return; raw ||= new Float64Array(T.length); moved ||= new Uint8Array(V.length); raw.set(T); moved.fill(0); let any = false; const C = grid[0].length;
    for (let c = 0; c < C; c++) {
      let on = false; for (let r = 0; r < grid.length; r++) {
        const i = grid[r][c]; if (i < 0) continue; const k = 3 * i, o = V[i].g.o; if (r <= from) { for (let q = 0; q < 3; q++) Q[q] = T[k + q]; if (clear(o)) { T[k] = Q[0]; T[k + 1] = Q[1]; T[k + 2] = Q[2]; moved[i] = 1; on = any = true; } else on = false; continue; }
        const h = 3 * grid[r - 1][c], dx = raw[k] - raw[h], dy = raw[k + 1] - raw[h + 1], dz = raw[k + 2] - raw[h + 2], L = hypot(dx, dy, dz); Q[0] = T[h] + dx; Q[1] = T[h + 1] + dy; Q[2] = T[h + 2] + dz;
        if (clear(null)) { on = true; const l = hypot(Q[0] - T[h], Q[1] - T[h + 1], Q[2] - T[h + 2]); if (l < 0.7 * L) { const go = L - l; Q[0] += D[0] * go; Q[1] += D[1] * go; Q[2] += D[2] * go; clear(null); } } if (on) { T[k] = Q[0]; T[k + 1] = Q[1]; T[k + 2] = Q[2]; moved[i] = 1; any = true; }
      }
    }
    if (!any) return; const next = (r, c) => grid[r][ring ? (c + 1) % C : c + 1] ?? -1;
    for (let turn = 0; turn < 3; turn++) {
      raw.set(T); for (let r = 1; r < grid.length; r++) for (let c = 0; c < C; c++) { // neighbours even out what each column did by itself
        const i = grid[r][c], a = grid[r][ring ? (c + C - 1) % C : max(0, c - 1)], b = grid[r][ring ? (c + 1) % C : min(C - 1, c + 1)]; if (i < 0 || a < 0 || b < 0 || !(moved[i] || moved[a] || moved[b])) continue; for (let q = 0; q < 3; q++) Q[q] = 0.5 * raw[3 * i + q] + 0.25 * (raw[3 * a + q] + raw[3 * b + q]); clear(null); for (let q = 0; q < 3; q++) T[3 * i + q] = Q[q]; moved[i] = 1;
      }
      for (let r = from + 1; r < grid.length; r++) for (let c = 0; c < C; c++) { const i = grid[r][c], h = grid[r - 1][c], j = next(r, c); if (i < 0 || h < 0) continue; if (j >= 0) across(T, i, j, h); if (r > from + 1 && grid[r - 2][c] >= 0) across(T, i, h, grid[r - 2][c]); }
    }
  }

  /* Where a knee or an elbow is folded, the cloth before it and the cloth after it press against each other: a plane through the joint, half way between the two bones, that neither crosses. planes: 7 numbers for each sleeve and leg: a point, the way to the upper side, and how far from the plane cloth keeps on its own side */
  const planes = new Float64Array(28), CREASE = 0.004; function fold() {
    for (let i = 0; i < 4; i++) {
      const [a, b, c] = LIMBS4[i], B = [j3(b, 0), j3(b, 1), j3(b, 2)], u = [0, 1, 2].map((k) => j3(a, k) - B[k]), v = [0, 1, 2].map((k) => j3(c, k) - B[k]), lu = hypot(...u) || 1, lv = hypot(...v) || 1, d = (u[0] * v[0] + u[1] * v[1] + u[2] * v[2]) / (lu * lv), m = u.map((x, k) => x / lu - v[k] / lv), lm = hypot(...m), o = 7 * i, w = min(1, max(0, (d + 0.7) / 0.5));
      for (let k = 0; k < 3; k++) { planes[o + k] = B[k]; planes[o + 3 + k] = m[k] / (lm || 1); } planes[o + 6] = lm > 0.05 ? CREASE - 0.09 * (1 - w) : -9; // it comes in from far away, so that nothing jumps when a joint begins to fold
    }
  }
  const halfOf = (p) => (p.g.on >= 0 ? (p.g.t < 1 ? p.g.on + 1 : -p.g.on - 1) : 0);
  function crease(T) { for (let i = 0; i < V.length; i++) { const h = halfOf(V[i]); if (!h) continue; const o = 7 * (abs(h) - 1), k = 3 * i, s = h > 0 ? 1 : -1, d = s * ((T[k] - planes[o]) * planes[o + 3] + (T[k + 1] - planes[o + 1]) * planes[o + 4] + (T[k + 2] - planes[o + 2]) * planes[o + 5]) - planes[o + 6]; if (d < 0) for (let q = 0; q < 3; q++) T[k + q] -= s * d * planes[o + 3 + q]; } }

  /* Where he bends, the rows of a shirt crowd together at the belly and would cross each other: there they are spread evenly, and the cloth that is too much falls into a fold by itself */
  function spreadOut(T) {
    const { grid, from } = hang; if (!grid) return; for (let turn = 0; turn < 4; turn++) for (let r = from; r + 1 < grid.length; r++) for (const c of grid[r].keys()) {
      const i = 3 * grid[r][c], a = 3 * grid[r - 1][c], b = 3 * grid[r + 1][c]; if (i < 0 || a < 0 || b < 0) continue; const w = 0.5 * min(1, max(0, (0.7 - hypot(T[b] - T[a], T[b + 1] - T[a + 1], T[b + 2] - T[a + 2]) / (2 * gap)) / 0.4)); if (w > 0) for (let q = 0; q < 3; q++) T[i + q] += (0.5 * (T[a + q] + T[b + q]) - T[i + q]) * w;
    }
  }

  const P = CUTS[legs], S = CUTS[top], AT = bit(TRUNK0, TRUNK1), LEGS4 = bit(THIGHN, THIGHT), ARMS4 = bit(ARMN, ARMT, FOREN, FORET);
  if (P) {
    const grid = trunk(P, P.hips, 0, 1, AT | LEGS4, null), last = grid[grid.length - 1], C = last.length, seam = max(1, round(0.07 / gap)), front = C / 4, back = (3 * C) / 4, g = ring(-1, P.hips[P.hips.length - 1][0] - 0.12), deep = P.hips[P.hips.length - 1][2];
    const mids = Array.from({ length: seam }, (_, i) => point({ g, a: 0, b: deep * (1 - (2 * (i + 1)) / (seam + 1)) * 0.92, far: 0.06, fly: 0, cut: P, layer: 0, own: TRUNK0, touch: AT | LEGS4 }, 1)); // the seam between the legs, front to back
    const N = []; for (let c = -front; c <= front; c++) N.push(last[(c + C) % C]); const Tt = []; for (let c = front; c <= back; c++) Tt.push(last[c]);
    limb(2, P, P.leg, [...N, ...mids], 0.44, 0, 1, [THIGHN, SHINN], AT | bit(THIGHT, SHINT, FOOTT, FOOTN)); limb(3, P, P.leg, [...Tt, ...mids.slice().reverse()], 0.44, 0, 1, [THIGHT, SHINT], AT | bit(THIGHN, SHINN, FOOTN, FOOTT));
  }
  if (S) {
    const holes = [], grid = trunk(S, S.body, 1, 0, AT | LEGS4 | ARMS4 | bit(YOKE, SHINN, SHINT), holes); hang.grid = grid; hang.from = grid.findIndex((r, i) => V[r.find((x) => x >= 0)].g.t < 1.5 && i > 0); hang.round = !S.front; holes.forEach((loop, i) => limb(i, S, S.sleeve, loop, 0.285, 1, 0, i ? [ARMT, FORET] : [ARMN, FOREN], AT | LEGS4));
    if (S.hood) { // lies on the back below the neck
      const n0 = grid[0].length, half = round((2.05 / (2 * PI)) * n0), C = 2 * half + 1, back = (side * -PI) / 2, neck = Array.from({ length: C }, (_, c) => (((c - half) * side + round((back / (2 * PI)) * n0)) % n0 + n0) % n0), g = ring(-1, 2.5); // its first row is the edge of the neck
      const rows = HOOD.map(([ro, h, far], r) => (r ? Array.from({ length: C }, (_, c) => { const a = ((c - half) / n0) * 2 * PI, b = max(0, cos(a * 0.75)), w = 0.55 + 0.45 * b; return point({ g, a: sin(a) * ro * (1 + 0.036 * r * (1 - b)), b: -side * (cos(a) * ro * w + 0.012), c: h * (h < 0 ? b : 0.4 + 0.6 * b) + 0.03 * (1 - b) + 0.02, far: far * (0.5 + 0.5 * cos(a / 2.6)), fly: min(0.4, r / 12), cut: { gsm: 0.5, hold: 90, vent: 0 }, layer: 2, own: YOKE, touch: AT | bit(HEAD, YOKE, ARMN, ARMT) }, 0); }) : neck.map((c) => grid[0][c])));
      for (let r = 0; r + 1 < rows.length; r++) for (let c = 0; c + 1 < C; c++) { const q = [rows[r][c], rows[r + 1][c], rows[r + 1][c + 1], rows[r][c + 1]]; quads.push(...(side < 0 ? q : q.reverse())); } for (let c = 0; c < C; c++) column(rows.map((r) => r[c])); rows.forEach((r) => column(r));
    }
  }

  const n = V.length, get = (f) => Float64Array.from(V, f), net = { n, quads: Int32Array.from(quads), bends, wide: wide4, gsm: get((p) => p.cut.gsm * stuff.weight), hold: get((p) => p.cut.hold * stuff.hold), vent: get((p) => p.cut.vent), loose: get((p) => p.far), free: get((p) => p.fly), layer: get((p) => p.layer), own: Int8Array.from(V, (p) => p.own), planes, half: Int8Array.from(V, halfOf), solid: bit(FOOTN, FOOTT, HEAD), bone: [0, 0, 0, 0, 3, 4, 3, 4, 1, 2, 1, 2, 0, 0], tube: Int8Array.from(V, (p) => p.g.on), snug: get((p) => (p.layer || !S ? 0 : p.g.on < 0 ? 0.012 : p.g.t < (legs === 'shorts' ? 0.6 : 0.95) ? 0.014 + 0.04 * max(0, p.g.t - 0.5) : 0)), sway: get((p) => (p.c !== undefined ? 0 : p.g.on >= 0 ? (p.g.on > 1 && p.g.t > 1.4 ? 0 : SWAY * hypot(p.a, p.b)) : p.cut.front ? 0 : 0.35 * hypot(p.a, p.b))), place: get((p) => p.g.t * (p.g.on < 0 ? 0.24 : p.g.on < 2 ? 0.285 : 0.44)), touch: Int32Array.from(V, (p) => p.touch) };
  /* the limbs of the moment */
  function limbsAt(B) {
    const put = (b, p, q, r0, r1, before = 0, after = 0) => { const o = b * LIMB, d = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], l = hypot(...d) || 1; for (let k = 0; k < 3; k++) { B[o + k] = p[k] - (d[k] / l) * before; B[o + 3 + k] = q[k] + (d[k] / l) * after; } B[o + 6] = r0; B[o + 7] = r1; B[o + 8] = B[o + 9] = B[o + 10] = 0; B[o + 11] = 1; };
    const at = (i) => [j3(i, 0), j3(i, 1), j3(i, 2)]; for (const [b, i, j, r0, r1] of ROUND) { const from = at(i); if (b >= FOOTN) from[1] -= 0.012; const more = b >= FOOTN ? 0.004 + max(0, gap - 0.034) : 0; /* wide threads would cut the corner of a heel */ put(b, from, at(j), r0 + more, r1 + more, b >= FOOTN ? 0.03 : 0, b === FOREN || b === FORET ? 0.1 : 0); } const hips = at(J.HIPS), chest = at(J.CHEST), head = at(J.HEAD), shN = at(J.SHN), shT = at(J.SHT);
    put(TRUNK0, hips, mid, 0.182, 0.17, 0.02, 0.02); put(TRUNK1, mid, chest, 0.17, 0.178, 0.02, 0); bones(J.HIPS, -1, J.CHEST); [[TRUNK0, 0.4, 1.34], [TRUNK1, 1.5, 1.5]].forEach(([b, t, flat]) => { trunkAt(t, F); const o = b * LIMB; B[o + 8] = F[9]; B[o + 9] = F[10]; B[o + 10] = F[11]; B[o + 11] = flat; });
    put(YOKE, shN.map((x, k) => x * 0.86 + shT[k] * 0.14), shT.map((x, k) => x * 0.86 + shN[k] * 0.14), 0.066, 0.066); head[1] += 0.045; put(HEAD, chest, head, 0.066, 0.155); const h = HEAD * LIMB; for (let k = 0; k < 3; k++) B[h + k] = head[k] - (head[k] - chest[k]) * 0.05;
  }
  const fill = (T, B) => { ringsAt(); homes(T); fold(); crease(T); spreadOut(T); drape(T); limbsAt(B); };
  joints.set(STRAIGHT); const cloth = createCloth(net, LIMBS, fill, { ...stuff, gap, stretch: (i, j) => (V[i].g !== V[j].g ? max(more[i], more[j]) : 1.02) });
  /* the hems of thick cloth: every edge with cloth on one side only. edge: faces between the outside and the inside of the hem, and from there back to the cloth, on points of their own from n on. rim: for each of those the point of the cloth it goes with, and the one next to it in the row behind, or -1 when it is itself in that row, where the inside ends just under the cloth */
  const rim = [], edge = []; if (stuff.bulk) {
    const seen = new Map(); for (let q = 0; q < quads.length; q += 4) for (let k = 0; k < 4; k++) { const a = quads[q + k], b = quads[q + ((k + 1) & 3)], key = min(a, b) * n + max(a, b); seen.set(key, seen.has(key) ? null : [a, b, quads[q + ((k + 3) & 3)], quads[q + ((k + 2) & 3)]]); }
    const inner = new Map(), put = (i, back) => { const key = back < 0 ? -1 - i : i; let r = inner.get(key); if (r === undefined) { inner.set(key, r = n + rim.length / 2); rim.push(i, back); } return r; };
    for (const e of seen.values()) if (e) { const [a, b, a1, b1] = e, p = put(a, a1), q = put(b, b1); edge.push(b, a, p, q, q, p, put(a1, -1), put(b1, -1)); }
  }
  return { cloth, stuff, puff: net.loose.map((l) => stuff.bulk * min(1, l / 0.05)), rim: Int32Array.from(rim), edge, joints, mid, side, top, legs, hue: Uint8Array.from(hue), band: Float32Array.from(band) };
}

// @sec: drawing
const REACH = 24, FINE = 0.034, COARSE = 0.046; // how far away clothes are worked out (m); metres between threads: yours, and everybody else's
/* a slow phone gets less: how many wear cloth, how fine yours is, how many steps a picture at most (5 is all of them at 60 pictures a second). It goes down one when the clothes usually take longer than the budget, and stays there. At the last one everybody is back in the stiff clothes that are part of the body */
const LEVELS = [{ near: 3, mine: FINE, most: 14 }, { near: 2, mine: COARSE, most: 4 }, { near: 1, mine: COARSE, most: 3 }, { near: 0, mine: COARSE, most: 3 }], WARM = 90, SPAN = 60;
const ME = new Set(['me', 'you']); // you, riding and on the skater page: always among those in cloth, and in the fine weave

/** budget: ms a picture the clothes may take: the median of a second counts, so a hiccup doesn't, and cutting new clothes is left out. Giving cloth up altogether takes half as much again; level: where in LEVELS it starts. */
export function createGarments({ THREE, group, material, budget = 3, level = 0, now = () => performance.now() }) {
  const all = new Map(), wind = { x: 0, y: 0, z: 0 }, felt = { x: 0, y: 0, z: 0 }, still = { wx: 1.6, wz: 0.8, rain: 0 }, ink = new THREE.Color(), tint = [new Float32Array(3), new Float32Array(3)]; let clock = 0, busy = 0, air = null, wet = 0, spent = 0, pics = 0; const took = [], order = [];
  function build(o, top, legs, side, gap, fabric) {
    drop(o); const suit = cutOutfit(top, legs, side, gap, fabric), { n, quads } = suit.cloth, all4 = [...quads, ...suit.edge], N = n + suit.rim.length / 2, index = []; for (let q = 0; q < all4.length; q += 4) index.push(all4[q], all4[q + 1], all4[q + 2], all4[q], all4[q + 2], all4[q + 3]);
    const g = new THREE.BufferGeometry(), at = () => { const a = new THREE.BufferAttribute(new Float32Array(3 * N), 3); a.setUsage(THREE.DynamicDrawUsage); return a; }; g.setAttribute('position', at()); g.setAttribute('normal', at()); g.setAttribute('color', at()); g.setAttribute('behind', new THREE.BufferAttribute(Float32Array.from({ length: N }, (_, i) => suit.hue[i < n ? i : suit.rim[2 * (i - n)]] * 0.03), 1)); g.setIndex(index); const mesh = new THREE.Mesh(g, material()); mesh.frustumCulled = false; mesh.name = 'clothes'; group.add(mesh); Object.assign(o, { suit, mesh, key: `${top} ${legs} ${side} ${gap} ${fabric}`, fresh: true, mean: new Float32Array(3 * n), count: new Uint8Array(n) }); for (const i of quads) o.count[i]++;
  }
  function drop(o) { if (o.mesh) { group.remove(o.mesh); o.mesh.geometry.dispose(); o.mesh = null; } }
  /* points, which way they face, and how deep in a fold they lie, which is where cloth is dark */
  function draw(o) {
    const { cloth, hue, band, rim, puff, stuff } = o.suit, { bulk, smooth } = stuff, { X, normal: M, quads, n, sink, cover } = cloth, Z = o.mesh.geometry.attributes.position.array, g = o.mesh.geometry.attributes, Q = g.color.array, S = o.mean.fill(0); g.normal.array.set(M);
    for (let q = 0; q < quads.length; q += 4) { const a = 3 * quads[q], b = 3 * quads[q + 1], c = 3 * quads[q + 2], d = 3 * quads[q + 3]; for (let k = 0; k < 3; k++) { const s = X[a + k] + X[b + k] + X[c + k] + X[d + k]; S[a + k] += s; S[b + k] += s; S[c + k] += s; S[d + k] += s; } }
    for (let i = 0, k = 0; i < n; i++, k += 3) { const w = 1 / (4 * (o.count[i] || 1)), even = o.count[i] === 4 ? smooth : 0, thick = puff[i] * (1 - cover[i]); for (let q = 0; q < 3; q++) Z[k + q] = X[k + q] + (S[k + q] * w - X[k + q]) * even + M[k + q] * thick; cloth.outside(i, Z); for (let q = 0; q < 3; q++) Z[k + q] += sink[k + q]; const cup = (S[k] * w - X[k]) * M[k] + (S[k + 1] * w - X[k + 1]) * M[k + 1] + (S[k + 2] * w - X[k + 2]) * M[k + 2], deep = max(0.5, min(1.1, 1 - 55 * (cup + 0.0015))) * band[i], c = tint[hue[i]]; Q[k] = c[0] * deep; Q[k + 1] = c[1] * deep; Q[k + 2] = c[2] * deep; }
    for (let r = 0, k = 3 * n; r < rim.length; r += 2, k += 3) { // the inside of a hem: as far in as the cloth is thick, facing away from the row behind it
      const i = 3 * rim[r], j = 3 * rim[r + 1], N1 = g.normal.array; if (j < 0) { for (let q = 0; q < 3; q++) { Z[k + q] = Z[i + q] - M[i + q] * 0.35 * bulk; Q[k + q] = Q[i + q] * 0.72; N1[k + q] = -M[i + q]; } continue; }
      const x = X[i] - X[j], y = X[i + 1] - X[j + 1], z = X[i + 2] - X[j + 2], l = 1 / (hypot(x, y, z) || 1); for (let q = 0; q < 3; q++) { Z[k + q] = Z[i + q] - M[i + q] * bulk; Q[k + q] = Q[i + q] * 0.72; } N1[k] = x * l; N1[k + 1] = y * l; N1[k + 2] = z * l;
    }
    g.position.needsUpdate = g.normal.needsUpdate = g.color.needsUpdate = true;
  }
  return {
    /** The weather he stands in: { wx, wz, rain } as fx.setWeather takes it, read every picture; null for a light breeze. */
    setAir(w) { air = w || null; },
    begin(dt) {
      if (busy && ++pics > WARM && took.push(spent) >= SPAN) { took.sort((a, b) => a - b); if (took[SPAN >> 1] > budget * (level === LEVELS.length - 2 ? 1.5 : 1) && level < LEVELS.length - 1) { level++; pics = 0; } took.length = 0; }
      /* who wears cloth in this picture: you, then the nearest. Somebody who has it on keeps it until another is clearly nearer, or it would change to and fro */
      order.length = 0; for (const [id, o] of all) { if (clock - o.asked < 0.3) { o.rank = ME.has(id) ? -1 : o.away * (o.on ? 0.6 : 1); order.push(o); } else o.on = false; } order.sort((a, b) => a.rank - b.rank); let places = LEVELS[level].near; for (const o of order) { const was = o.on; o.on = places > 0 && o.away < REACH * REACH * (was ? 1.2 : 1); if (o.on) places--; }
      clock += dt; busy = 0; spent = 0; const w = air || still; gust(w, clock, wind); const soak = min(1, (w.rain || 0) / 2.5); wet += (soak - wet) * (1 - exp(-dt / 6)); for (const o of all.values()) if (o.mesh) o.mesh.visible = false;
    },
    /** Does he wear cloth in this picture? If not he is drawn in the stiff clothes, which cost nothing here. Ask once a picture, before wear; away: metres from the camera, squared. */
    takes(id, kit, away) {
      if (kit.top === 'suit' || (!CUTS[kit.top] && !CUTS[kit.legs])) return false; let o = all.get(id); if (!o) { all.set(id, o = { seen: -9, vy: 0, y: 0, on: false }); let n = 0; for (const x of all.values()) if (x.on) n++; o.on = away < REACH * REACH && n < LEVELS[level].near; } o.asked = clock; o.away = away; return o.on;
    },
    /** For whom takes said yes. kit.top, kit.legs, kit.fabric; w: his joints in the scene; mid: the middle of his back (Vector3); p: x, z and vx, vz; y: the road under him; away: metres from the camera, squared. true when he wears cloth. */
    wear(id, kit, w, mid, side, K, p, y, dt, away, topHex, legHex, fresh) {
      const top = CUTS[kit.top] ? kit.top : '', legs = kit.top !== 'suit' && CUTS[kit.legs] ? kit.legs : ''; if (!top && !legs) return false; const { mine, most } = LEVELS[level], o = all.get(id), gap = ME.has(id) ? mine : COARSE; const fabric = FABRICS[kit.fabric] ? kit.fabric : 'medium'; if (o.key !== `${top} ${legs} ${side} ${gap} ${fabric}`) build(o, top, legs, side, gap, fabric); const t0 = now();
      const { joints, cloth } = o.suit; for (let i = 0; i < 51; i += 3) { joints[i] = (w[i] - p.x) / K; joints[i + 1] = (w[i + 1] - y) / K; joints[i + 2] = (w[i + 2] - p.z) / K; } o.suit.mid[0] = (mid.x - p.x) / K; o.suit.mid[1] = (mid.y - y) / K; o.suit.mid[2] = (mid.z - p.z) / K;
      [topHex, legHex].forEach((hex, i) => { ink.setHex(hex); const k = 1 - 0.35 * wet; tint[i][0] = ink.r * k; tint[i][1] = ink.g * k; tint[i][2] = ink.b * k; });
      const new1 = fresh || o.fresh || clock - o.seen > 0.1 + dt; o.seen = clock; busy++;
      if (new1) { cloth.reset(); o.vy = 0; o.y = y; o.fresh = false; } const vy = dt > 0 ? max(-15, min(15, (y - o.y) / dt)) : o.vy, was = o.vy; o.vy += (vy - o.vy) * (1 - exp(-dt / 0.09)); o.y = y;
      felt.x = wind.x - (p.vx || 0); felt.y = wind.y - o.vy; felt.z = wind.z - (p.vz || 0);
      cloth.step(dt, felt, { gravity: max(0, min(35, 9.81 + (dt > 0 ? (o.vy - was) / dt : 0))), wet, floor: 0.012, most });
      o.mesh.visible = true; o.mesh.position.set(p.x, y, p.z); o.mesh.scale.setScalar(K); draw(o); spent += now() - t0; return true;
    },
    /** Those not seen for a while are given back. */
    tidy() { for (const [id, o] of all) { if (clock - o.seen > 3 && o.mesh) { drop(o); o.key = ''; } if (clock - o.asked > 3) { drop(o); all.delete(id); } } },
    /** For tests and playgrounds. */
    of: (id) => all.get(id)?.suit, get wind() { return wind; }, get wet() { return wet; }, get level() { return level; },
    dispose() { for (const o of all.values()) drop(o); all.clear(); },
  };
}
