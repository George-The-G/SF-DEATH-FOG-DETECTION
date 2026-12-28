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
