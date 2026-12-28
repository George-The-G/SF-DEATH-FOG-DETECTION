/* What a rider sees of the road ahead: how tight it bends, where the corners are, and how fast each can be taken. */

/** The road every metre: s, x, z, y, heading h, curve (1/m, + bends right) over about 12 m, slope. */
export function lookAt(course) {
  const { poly, arc } = course, L = arc[arc.length - 1], n = Math.floor(L), rows = [];
  let j = 0;
  for (let i = 0; i <= n; i++) {
    while (j < arc.length - 2 && arc[j + 1] < i) j++;
    const f = (i - arc[j]) / Math.max(1e-6, arc[j + 1] - arc[j]), a = poly[j], b = poly[j + 1];
    rows.push({ s: i, x: a[0] + (b[0] - a[0]) * f, y: a[1] + (b[1] - a[1]) * f, z: a[2] + (b[2] - a[2]) * f, curve: 0, h: 0, slope: 0 });
  }
  const at = (i) => rows[Math.max(0, Math.min(n, i))], W = 6;
  for (let i = 0; i <= n; i++) {
    const p = at(i - W), q = at(i), r = at(i + W), h0 = Math.atan2(q.z - p.z, q.x - p.x), h1 = Math.atan2(r.z - q.z, r.x - q.x), turn = Math.atan2(Math.sin(h1 - h0), Math.cos(h1 - h0));
    q.curve = i < W || i > n - W ? 0 : turn / W; q.h = Math.atan2(r.z - p.z, r.x - p.x); q.slope = (r.y - p.y) / Math.max(1, r.s - p.s);
  }
  return rows;
}

/** Corners: stretches bending the same way tighter than `least`, with the tightest metre (`apex`) and the angle turned. */
export function cornersOf(road, least = 1 / 70) {
  const out = [];
  for (let i = 0; i < road.length; i++) {
    const side = Math.sign(road[i].curve);
    if (Math.abs(road[i].curve) < least) continue;
    let k = i, apex = i, turn = 0;
    while (k < road.length && road[k].curve * side >= least) { turn += Math.abs(road[k].curve); if (Math.abs(road[k].curve) > Math.abs(road[apex].curve)) apex = k; k++; }
    if (turn > 0.25) out.push({ s0: i, s1: k - 1, apex, side, curve: Math.abs(road[apex].curve), turn });
    i = k;
  }
  return out;
}

/** The way through that bends least while staying within `room` m of the middle: wide in, close to the inside, wide out, and straight through
    small wiggles. Returns, for every metre, `lat` (+ right) and the bend of that path in `curve`. */
export function smoothest(road, room, middle = 0) {
  const D = 3, C = road.filter((_, i) => i % D === 0), n = C.length, o = new Float64Array(n), nx = C.map((q) => -Math.sin(q.h)), nz = C.map((q) => Math.cos(q.h)), x = (i) => C[i].x + nx[i] * o[i], z = (i) => C[i].z + nz[i] * o[i];
  const bx = (i) => (i < 1 || i > n - 2 ? 0 : x(i - 1) - 2 * x(i) + x(i + 1)), bz = (i) => (i < 1 || i > n - 2 ? 0 : z(i - 1) - 2 * z(i) + z(i + 1));
  for (let k = 0; k < 1200; k++) for (let j = 1; j < n - 1; j++) {
    const i = k % 2 ? n - 1 - j : j, g = nx[i] * (bx(i - 1) - 2 * bx(i) + bx(i + 1)) + nz[i] * (bz(i - 1) - 2 * bz(i) + bz(i + 1)) + 0.0004 * (o[i] - middle);
    o[i] = Math.max(middle - room, Math.min(middle + room, o[i] - 1.5 * g / 6));
  }
  const px = C.map((_, i) => x(i)), pz = C.map((_, i) => z(i)), W = 2, bend = C.map((_, i) => {
    if (i < W || i >= n - W) return 0;
    const a = Math.atan2(pz[i] - pz[i - W], px[i] - px[i - W]), b = Math.atan2(pz[i + W] - pz[i], px[i + W] - px[i]);
    return Math.atan2(Math.sin(b - a), Math.cos(b - a)) / Math.max(1, Math.hypot(px[i + W] - px[i - W], pz[i + W] - pz[i - W]) / 2);
  });
  const mix = (a, i) => { const j = Math.min(n - 1, Math.floor(i / D)), k = Math.min(n - 1, j + 1), f = i / D - j; return a[j] + (a[k] - a[j]) * f; };
  return { lat: road.map((_, i) => mix(o, i)), curve: road.map((_, i) => mix(bend, i)) };
}
