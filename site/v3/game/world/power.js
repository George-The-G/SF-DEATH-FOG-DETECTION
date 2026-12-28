/* The high-voltage lines round a level (power.json, measured by tools/tracks/towers.py): where their towers and wires are. No DOM, no three.js. Drawn by render/power.js; nothing collides with them.
     towers: [x, z, foot, top, way in degrees, half its width, lattice or pole], wires: [tower, tower, to its side, height, to the other's side, height, sag], metres */

import { thin } from './endzone.js';

const PIECE = 14; // m of wire taken as one straight piece
const BASE = 6, BESIDE = 4, UNDER = 2.5; // m round a tower, beside a wire and below it in which a treetop is a mistake: the ground under real lines is kept clear, and the tree finder takes wires for crowns

/// The wires in the level's metres: [[x, y, z], ...] each. The ends are on the arms of the two towers.
export function strands({ towers, wires }) {
  const end = (t, side, y) => { const a = t[4] * Math.PI / 180; return [t[0] - Math.sin(a) * side, y, t[1] + Math.cos(a) * side]; };
  return wires.map(([i, j, si, yi, sj, yj, sag]) => {
    const a = end(towers[i], si, yi), b = end(towers[j], sj, yj), n = Math.max(2, Math.ceil(Math.hypot(b[0] - a[0], b[2] - a[2]) / PIECE)), out = [];
    for (let k = 0; k <= n; k++) { const u = k / n; out.push([a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u - 4 * sag * u * (1 - u), a[2] + (b[2] - a[2]) * u]); }
    return out;
  });
}

/// What a tower carries: [[side, height], ...], each place once.
export function carried({ towers, wires }, k) {
  const out = [], add = (s, y) => { if (!out.some(([a, b]) => Math.abs(a - s) < 1 && Math.abs(b - y) < 1)) out.push([s, y]); };
  for (const [i, j, si, yi, sj, yj] of wires) { if (i === k) add(si, yi); if (j === k) add(sj, yj); }
  return out.filter(([, y]) => y > towers[k][2] + 4);
}

/// A level's trees without those that would reach into a wire or stand in a tower. S: as clearTrees (endzone.js) has it.
export function clearLines(S, world, file) {
  if (!S || !file) return S;
  const grid = new Map(), key = (i, j) => i * 65536 + j, C = 8, sf = {}, put = (x, z, o) => { const k = key(Math.floor(x / C), Math.floor(z / C)), l = grid.get(k); if (l) l.push(o); else grid.set(k, [o]); };
  for (const s of strands(file)) for (let i = 1; i < s.length; i++) { const a = s[i - 1], b = s[i]; for (let k = 0; k < 4; k++) { const u = k / 4; put(a[0] + (b[0] - a[0]) * u, a[2] + (b[2] - a[2]) * u, [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u, BESIDE]); } }
  for (const [x, z, foot] of file.towers) put(x, z, [x, foot + 4, z, BASE]);
  return thin(S, (i) => {
    const x = S.x[i], z = S.z[i], a = Math.floor(x / C), b = Math.floor(z / C); let top = null;
    for (let p = a - 1; p <= a + 1; p++) for (let q = b - 1; q <= b + 1; q++) for (const [u, y, v, r] of grid.get(key(p, q)) || []) { if ((x - u) ** 2 + (z - v) ** 2 > r * r) continue; if (top === null) top = world.surface(x, z, 0, 0, sf).y + S.h[i]; if (top > y - UNDER) return false; }
    return true;
  });
}
