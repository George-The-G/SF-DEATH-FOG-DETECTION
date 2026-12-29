/* The high-voltage lines round a level (power.json, measured by tools/tracks/towers.py, designs by tools/tracks/frames.py): their towers, built by the rules in build.js, and the wires
   between them. No DOM, no three.js. Drawn by render/power.js; nothing collides with them.
     towers: [x, z, foot, top, way in degrees, design, half its foot where a street leaves no room for a wider one], designs: { kind, hold: [[across, above top], ...], peak }, wires: [tower, place, tower, place, sag], metres; place -1 is the tip */

import { sin, cos, PI } from '../core/dmath.js';
import { thin } from './endzone.js';
import { ROOT } from './build.js';

const PIECE = 14; // m of wire taken as one straight piece
const ROUND = 20, SLIM = 8; // m round a tower in which a tree at least half as high as the tower, and more than SLIM times as high as its crown's radius, is a false one
const BASE = 6, BESIDE = 4, UNDER = 2.5; // m round a tower, beside a wire and below it in which a treetop is a mistake: the ground under real lines is kept clear, and the tree finder takes wires for crowns

const STEEL = [0.42, 0.45, 0.47], DARK = [0.27, 0.29, 0.3], WOOD = [0.24, 0.18, 0.13], HANG = 1.4; // m a wire hangs below its arm

/// One tower as an object of the build rules. Its holds are the places of its design, by number, and -1 the tip. ground(x, z, y): height of the ground there, looked for from y.
export function tower([x, z, foot, top, deg, , room = 5], { kind, hold, peak }, ground) {
  const a = deg * PI / 180, lx = cos(a), lz = sin(a), at = (al, side, y) => [x + lx * al - lz * side, y, z + lz * al + lx * side], down = (al, side) => { const p = at(al, side, 0); const f = at(al, side, Math.min(foot, ground(p[0], p[2], foot)) - ROOT); feet.push(f); return f; }, feet = [];
  const parts = [], bar = (p, q, w, c, w2 = w) => parts.push({ a: p, b: q, w, w2, c }), holds = {}, levels = [...new Set(hold.map(([, up]) => up).filter((up) => up <= 0))].sort((p, q) => q - p), arm = top + HANG, tip = Math.max(arm + (peak || 0.3), ...hold.map(([, up]) => top + up)); // a place above the arms is the tip of a single pole
  hold.forEach(([side, up], k) => { holds[k] = at(0, side, top + up); });
  if (kind === 'lattice') {
    const H = tip - foot, wide = Math.min(room, 5, 1.6 + H * 0.1), low = arm + levels.at(-1), neck = Math.min(0.8, 0.45 * Math.max(...hold.map(([s]) => Math.abs(s)))), waist = Math.max(foot + H * 0.3, Math.min(foot + H * 0.6, low - 1.5));
    const half = (y) => (y < waist ? wide + (neck - wide) * (y - foot) / (waist - foot) : y < arm ? neck : neck * Math.max(0, (tip - y) / (tip - arm))), corner = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    const legs = corner.map(([m, n]) => [down(m * wide, n * wide), at(m * neck, n * neck, waist), at(m * neck, n * neck, arm), at(0, 0, tip)]);
    for (const [p, q, r, s] of legs) { bar(p, q, 0.26, STEEL, 0.2); bar(q, r, 0.2, STEEL, 0.16); bar(r, s, 0.16, STEEL, 0.1); }
    const lv = [foot]; for (const [from, to] of [[foot, waist], [waist, arm]]) { let y = from; while (y < to - 0.01) { let n = y + Math.max(1.6, half(y) * 1.9); if (to - n < 1) n = to; y = n; lv.push(y); } }
    for (let i = 1; i < lv.length; i++) { const y0 = lv[i - 1], y1 = lv[i], r0 = half(y0), r1 = half(y1); for (let c = 0; c < 4; c++) { const p = corner[c], q = corner[(c + 1) % 4]; bar(at(p[0] * r0, p[1] * r0, y0), at(q[0] * r1, q[1] * r1, y1), 0.1, DARK); bar(at(q[0] * r0, q[1] * r0, y0), at(p[0] * r1, p[1] * r1, y1), 0.1, DARK); bar(at(p[0] * r1, p[1] * r1, y1), at(q[0] * r1, q[1] * r1, y1), 0.1, STEEL); } }
    for (const up of levels) for (const m of [-1, 1]) { // an arm on each side, as long as the longest that holds a wire at this height
      const y = arm + up, end = Math.max(...hold.filter(([, u]) => u === up).map(([s]) => Math.abs(s))), e = at(0, m * end, y), rise = Math.min(1.5, up === 0 ? (tip - arm) * 0.6 : 1.5), r = half(y + rise);
      for (const al of [-1, 1]) { bar(at(al * neck, m * neck, y), e, 0.15, STEEL, 0.1); bar(at(al * r, m * r, y + rise), e, 0.12, DARK, 0.08); }
      const u = 0.5, s = m * (neck + (end - neck) * u); bar(at(-neck * (1 - u), s, y), at(neck * (1 - u), s, y), 0.08, DARK);
      if (hold.some(([p, q]) => q === up && p === 0)) for (const al of [-1, 1]) bar(at(al * neck, -m * neck, y), at(al * neck, m * neck, y), 0.12, STEEL); // the middle wire hangs in the body
    }
    if (hold.some(([s]) => s === 0)) bar(at(-neck, 0, arm), at(neck, 0, arm), 0.12, STEEL);
  } else {
    const wide = Math.max(...hold.map(([s]) => Math.abs(s))), legs = kind === 'frame' && wide > 2.6 ? [-wide / 2, wide / 2] : [0]; // two legs under a wide arm
    for (const s of legs) bar(down(0, s), at(0, s, tip), 0.42, WOOD, 0.28);
    for (const up of levels) { const s = hold.filter(([, u]) => u === up).map(([p]) => p), y = arm + up; bar(at(0, Math.min(...s, ...legs) - 0.3, y), at(0, Math.max(...s, ...legs) + 0.3, y), 0.24, WOOD); }
    if (legs.length > 1) { const y = arm - 1, l = Math.min(6, (top - foot) * 0.35), [p, q] = legs; bar(at(0, p, y), at(0, q, y - l), 0.16, WOOD); bar(at(0, q, y), at(0, p, y - l), 0.16, WOOD); }
  }
  hold.forEach(([side, up], k) => up <= 0 && bar(at(0, side, arm + up), holds[k], 0.14, DARK)); // the insulators
  if (peak) holds[-1] = at(0, 0, tip);
  return { parts, holds, feet };
}

/// All towers of a level, as objects of the build rules, and its wires as links between their holds.
export function lines(file, ground) {
  if (file.v !== 2) throw new Error(`power.json version ${file.v}`);
  return { objects: file.towers.map((t) => tower(t, file.designs[t[5]], ground)), links: file.wires.map(([i, p, j, q, sag]) => ({ from: [i, p], to: [j, q], sag })) };
}

/// The wires in the level's metres: [[x, y, z], ...] each, from the hold of one tower to that of the other.
export function strands(file, { objects, links } = lines(file, (x, z, y) => y)) {
  return links.map(({ from, to, sag }) => {
    const a = objects[from[0]].holds[from[1]], b = objects[to[0]].holds[to[1]], n = Math.max(2, Math.ceil(Math.sqrt((b[0] - a[0]) * (b[0] - a[0]) + (b[2] - a[2]) * (b[2] - a[2])) / PIECE)), out = [];
    for (let k = 0; k <= n; k++) { const u = k / n; out.push([a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u - 4 * sag * u * (1 - u), a[2] + (b[2] - a[2]) * u]); }
    return out;
  });
}

/// A level's trees without those that would reach into a wire or stand in a tower. S: as clearTrees (endzone.js) has it.
export function clearLines(S, world, file) {
  if (!S || !file) return S;
  const grid = new Map(), key = (i, j) => i * 65536 + j, C = 8, sf = {}, put = (x, z, o) => { const k = key(Math.floor(x / C), Math.floor(z / C)), l = grid.get(k); if (l) l.push(o); else grid.set(k, [o]); };
  for (const s of strands(file)) for (let i = 1; i < s.length; i++) { const a = s[i - 1], b = s[i]; for (let k = 0; k < 4; k++) { const u = k / 4; put(a[0] + (b[0] - a[0]) * u, a[2] + (b[2] - a[2]) * u, [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u, BESIDE]); } }
  for (const [x, z, foot] of file.towers) put(x, z, [x, foot + 4, z, BASE]);
  const needle = (x, z, h, r) => h > SLIM * r && file.towers.some((t) => h >= (t[3] - t[2]) / 2 && (x - t[0]) * (x - t[0]) + (z - t[1]) * (z - t[1]) < ROUND * ROUND); // a needle about as high as the tower: a piece of the tower or its wires, taken for a tree
  return thin(S, (i) => {
    const x = S.x[i], z = S.z[i]; if (needle(x, z, S.h[i], S.r ? S.r[i] : Infinity)) return false; const a = Math.floor(x / C), b = Math.floor(z / C); let top = null;
    for (let p = a - 1; p <= a + 1; p++) for (let q = b - 1; q <= b + 1; q++) for (const [u, y, v, r] of grid.get(key(p, q)) || []) { if ((x - u) * (x - u) + (z - v) * (z - v) > r * r) continue; if (top === null) top = world.surface(x, z, 0, 0, sf).y + S.h[i]; if (top > y - UNDER) return false; }
    return true;
  });
}
