/* High-voltage lines of a level (power.json, measured in the laser survey by tools/tracks/towers.py): lattice towers, tall poles, and wires with their real sag. Scenery only: nothing hits them.
   They are few and seen from far away, so all of them are drawn at once: two meshes and one set of lines. */
import { VIEW_EX } from './scale.js';
import { strands, carried } from '../world/power.js';

const STEEL = [0.42, 0.45, 0.47], DARK = [0.27, 0.29, 0.3], WOOD = [0.24, 0.18, 0.13], WIRE = 0x23282c, HANG = 1.6; // m a conductor hangs below its arm

export function createPowerView({ THREE, scene, world, file }) {
  const group = new THREE.Group(), pos = [], col = [], idx = [], sf = {}; group.name = 'power'; scene.add(group);
  /// A square bar from a to b, w wide (at b: w2).
  const bar = (a, b, w, c, w2 = w) => {
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d) || 1, up = Math.abs(d[1]) / l > 0.9 ? [1, 0, 0] : [0, 1, 0];
    const cross = (p, q) => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]], unit = (p) => { const m = Math.hypot(...p) || 1; return p.map((v) => v / m); };
    const s = unit(cross(d, up)), t = unit(cross(s, d)), base = pos.length / 3;
    for (const [p, r] of [[a, w / 2], [b, w2 / 2]]) for (const [m, n] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { pos.push(p[0] + (s[0] * m + t[0] * n) * r, (p[1] + (s[1] * m + t[1] * n) * r) * VIEW_EX, p[2] + (s[2] * m + t[2] * n) * r); const k = 0.9 + 0.14 * m * n; col.push(c[0] * k, c[1] * k, c[2] * k); }
    for (let k = 0; k < 4; k++) { const n = (k + 1) % 4; idx.push(base + k, base + n, base + 4 + k, base + n, base + 4 + n, base + 4 + k); }
  };
  file.towers.forEach(([x, z, foot, top, deg, , lattice], k) => {
    const a = deg * Math.PI / 180, lx = Math.cos(a), lz = Math.sin(a), at = (al, side, y) => [x + lx * al - lz * side, y, z + lz * al + lx * side], ground = (al, side) => { const p = at(al, side, 0); return Math.min(foot, world.surface(p[0], p[2], 0, 0, sf, foot).y) - 0.4; };
    const hold = carried(file, k), tip = Math.max(top, ...hold.map(([, y]) => y)) + HANG, arms = []; // wires of nearly one height share an arm
    for (const [s, y] of hold.sort((p, q) => q[1] - p[1])) { const r = arms.find((m) => Math.abs(m.y - y - HANG) < 2.2); if (r) { r.lo = Math.min(r.lo, s); r.hi = Math.max(r.hi, s); } else arms.push({ y: y + HANG, lo: Math.min(s, 0), hi: Math.max(s, 0) }); }
    if (lattice) {
      const H = tip - foot, foot2 = Math.min(5, 1.6 + H * 0.1), neck = 0.8, waist = foot + H * 0.6, half = (y) => (y < waist ? foot2 + (neck - foot2) * (y - foot) / (waist - foot) : neck - 0.35 * (y - waist) / (tip - waist)), corner = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
      const lv = [foot]; for (let y = foot; y < tip - 1.2;) { y = Math.min(tip, y + Math.max(1.8, half(y) * 1.9)); lv.push(y); } lv[lv.length - 1] = tip;
      for (const [m, n] of corner) { const w = half(waist); bar(at(m * foot2, n * foot2, ground(m * foot2, n * foot2)), at(m * w, n * w, waist), 0.26, STEEL, 0.2); bar(at(m * w, n * w, waist), at(m * half(tip), n * half(tip), tip), 0.2, STEEL, 0.14); }
      for (let i = 1; i < lv.length; i++) { const y0 = lv[i - 1], y1 = lv[i], r0 = half(y0), r1 = half(y1); for (let c = 0; c < 4; c++) { const p = corner[c], q = corner[(c + 1) % 4]; bar(at(p[0] * r0, p[1] * r0, y0), at(q[0] * r1, q[1] * r1, y1), 0.1, DARK); bar(at(q[0] * r0, q[1] * r0, y0), at(p[0] * r1, p[1] * r1, y1), 0.1, DARK); bar(at(p[0] * r1, p[1] * r1, y1), at(q[0] * r1, q[1] * r1, y1), 0.1, STEEL); } }
      for (const { y, lo, hi } of arms) for (const s of [lo, hi]) if (Math.abs(s) > 1.2) for (const al of [-0.55, 0.55]) { const e = at(0, s, y); bar(at(al, 0, y), e, 0.16, STEEL, 0.1); bar(at(al, 0, y + 1.7), e, 0.12, DARK, 0.08); bar(at(al, s / 2, y), at(al / 2, s / 2, y + 0.85), 0.08, DARK); }
    } else { // one pole, or two if the arm is wide
      const wide = Math.max(0, ...arms.map((m) => m.hi - m.lo)), mid = arms.length ? (Math.min(...arms.map((m) => m.lo)) + Math.max(...arms.map((m) => m.hi))) / 2 : 0, legs = wide > 6 ? [mid - wide / 4, mid + wide / 4] : [Math.abs(mid) < 1 ? 0 : mid];
      for (const s of legs) bar(at(0, s, ground(0, s)), at(0, s, tip + 0.4), 0.42, WOOD, 0.28);
      for (const { y, lo, hi } of arms) bar(at(0, Math.min(lo, ...legs) - 0.4, y), at(0, Math.max(hi, ...legs) + 0.4, y), 0.24, WOOD);
    }
    for (const [s, y] of hold) bar(at(0, s, y + HANG), at(0, s, y), 0.14, DARK); // the insulator
  });
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); geo.setIndex(idx); geo.computeVertexNormals();
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), towers = new THREE.Mesh(geo, mat); towers.name = 'power-towers'; group.add(towers);
  const seg = []; for (const s of strands(file)) for (let i = 1; i < s.length; i++) for (const [x, y, z] of [s[i - 1], s[i]]) seg.push(x, y * VIEW_EX, z);
  const wgeo = new THREE.BufferGeometry(); wgeo.setAttribute('position', new THREE.Float32BufferAttribute(seg, 3));
  const wmat = new THREE.LineBasicMaterial({ color: WIRE, transparent: true, opacity: 0.8 }), lines = new THREE.LineSegments(wgeo, wmat); lines.name = 'power-wires'; group.add(lines);
  return { group, triangles: idx.length / 3, dispose() { scene.remove(group); geo.dispose(); mat.dispose(); wgeo.dispose(); wmat.dispose(); } };
}
