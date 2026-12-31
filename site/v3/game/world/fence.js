/* Fences beside a level's road (fences.json, written by tools/tracks/fences.py): ranch wire on steel posts, boards, chain link, and pipe gates. No DOM, no three.js, deterministic.
   Each is described by the build rules (build.js): its posts are objects with holds, its wires and rails are links between them, so nothing hangs in the air. They stop a rider like the walls (hard.js).

     file: { v: 1, fences: [[kind, street, side, from, to, out, turn?], ...] }     side -1 left, 1 right; from and to: metres along the street; out: metres beyond the edge of its asphalt; turn: degrees a gate is turned from the street's way, to its right */
import { ROOT } from './build.js';
import { roomy } from './edge.js';
import { cos, hypot, PI, sin } from '../core/dmath.js';

export const KINDS = ['wire', 'boards', 'chain', 'gate'];
const BAY = { wire: 3, boards: 2.4, chain: 3 }, WOOD_EVERY = 6; // m between posts; a wire fence has a wooden post every so many steel ones
const WIRES = [0.35, 0.6, 0.85, 1.12], BOARD_H = 1.8, BOARD_W = 0.15, CHAIN_H = 1.8, GATE_H = 1.15;
/// m, how high each is.
export const TOP = { wire: WIRES.at(-1), boards: BOARD_H, chain: CHAIN_H, gate: GATE_H };
const STEEL = [0.05, 0.075, 0.05], TIP = [0.62, 0.62, 0.58], WOOD = [0.16, 0.125, 0.09], PLANK = [0.2, 0.125, 0.075], ZINC = [0.34, 0.35, 0.35], PIPE = [0.3, 0.31, 0.3];
/// 0 to 1, the same for the same place on every device.
const chance = (x, z, k) => { const v = sin(x * 12.9898 + z * 78.233 + k * 37.719) * 43758.5453; return v - Math.floor(v); };
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t], shade = (c, k) => [c[0] * k, c[1] * k, c[2] * k];

/// One post at p ({ x, y, z, foot }: the ground, and the lowest ground drawn there): h high, w wide, with a hold at every height of at. tip: colour of its last 12 cm.
export function fencePost(p, h, w, c, at, tip = null) {
  const x = p.x, z = p.z, a = [x, Math.min(p.y, p.foot) - ROOT, z], parts = [{ a, b: [x, p.y + h, z], w, c }], holds = {};
  if (tip) parts.push({ a: [x, p.y + h - 0.12, z], b: [x, p.y + h + 0.005, z], w: w * 1.15, c: tip });
  at.forEach((y, i) => { holds[i] = [x, p.y + y, z]; }); return { parts, holds, feet: [a] };
}
/// A gate of pipes between two wooden posts, a and b as for fencePost.
export function gate(a, b) {
  const A = fencePost(a, 1.45, 0.17, WOOD, []), B = fencePost(b, 1.45, 0.17, WOOD, []), parts = [...A.parts, ...B.parts], at = (t, y) => { const q = mix([a.x, a.y, a.z], [b.x, b.y, b.z], t); q[1] += y; return q; }, bar = (p, q) => parts.push({ a: p, b: q, w: 0.045, c: PIPE });
  for (const y of [0.3, 0.52, 0.74, 0.95, GATE_H]) bar(at(0.015, y), at(0.985, y)); // hinged on one post, chained to the other
  for (const t of [0.03, 0.5, 0.97]) bar(at(t, 0.3), at(t, GATE_H)); bar(at(0.03, 0.3), at(0.5, GATE_H)); return { parts, holds: {}, feet: [...A.feet, ...B.feet] };
}

/** One fence along places { x, y, z, foot } a bay apart. ground(x, z): the lowest ground drawn there, for what reaches down between two posts.
    -> { objects, links: [{ from, to, w, c }], sheets: [[a, b, c, d]] } (sheets: the netting between two posts, as four corners) */
export function buildFence(kind, line, ground) {
  if (kind === 'gate') return { objects: [gate(line[0], line.at(-1))], links: [], sheets: [] };
  const objects = [], links = [], sheets = [], last = line.length - 1, rail = (i, k, w, c) => links.push({ from: [i, k], to: [i + 1, k], w, c });
  line.forEach((p, i) => {
    const end = i === 0 || i === last, r = chance(p.x, p.z, 1);
    if (kind === 'wire') objects.push(end || i % WOOD_EVERY === 0 ? fencePost(p, 1.28 + 0.12 * r, 0.12 + 0.03 * r, shade(WOOD, 0.8 + 0.5 * r), WIRES) : fencePost(p, 1.27, 0.045, STEEL, WIRES, TIP));
    else if (kind === 'chain') objects.push(fencePost(p, CHAIN_H + 0.04, end ? 0.075 : 0.055, ZINC, [CHAIN_H, 0.06]));
    else objects.push(fencePost(p, BOARD_H - 0.05, 0.1, shade(WOOD, 0.9), [0.4, BOARD_H - 0.35]));
    if (end && i === last) return; const q = line[i + 1];
    if (kind === 'wire') WIRES.forEach((_, k) => rail(i, k, 0.012, ZINC));
    else if (kind === 'chain') { rail(i, 0, 0.04, ZINC); const foot = (o) => Math.min(o.y, o.foot) - 0.05; sheets.push([[p.x, foot(p), p.z], [q.x, foot(q), q.z], [q.x, q.y + CHAIN_H, q.z], [p.x, p.y + CHAIN_H, p.z]]); }
    else {
      rail(i, 0, 0.07, WOOD); rail(i, 1, 0.07, WOOD);
      const l = hypot(q.x - p.x, q.z - p.z) || 1, n = Math.max(1, Math.round(l / BOARD_W)), ux = (q.x - p.x) / l, uz = (q.z - p.z) / l;
      for (let k = 0; k < n; k++) { // boards nailed to the side of the rails that faces the road; each goes into the ground under it
        const t = (k + 0.5) / n, x = p.x + (q.x - p.x) * t + uz * 0.062 * p.side, z = p.z + (q.z - p.z) * t - ux * 0.062 * p.side, top = p.y + (q.y - p.y) * t + BOARD_H, v = chance(x, z, 2), g = ground(x, z);
        objects[i].parts.push({ a: [x, Math.min(top - BOARD_H, g) - 0.05, z], b: [x, top - 0.03 * v, z], w: l / n - 0.008, d: 0.02, way: [ux, uz], c: shade(PLANK, 0.72 + 0.5 * v) });
      }
    }
  });
  return { objects, links, sheets };
}

/** All fences of a level: [{ kind, line, objects, links, sheets }]. The ground is what is drawn (world.foot), so call it when that is there. */
export function createFences(world, file) {
  const low = (x, z) => { const y = (world.foot || world.terrain.at)(x, z); return y === y ? y : world.terrain.at(x, z); };
  return fenceLines(world, file).map(({ kind, line }) => { for (const p of line) p.foot = low(p.x, p.z); return { kind, line, ...buildFence(kind, line, low) }; });
}
/** Where they stand: [{ kind, line: [{ x, y, z, side }] }], posts a bay apart. After world.endZones: beside a parked car there is no fence. */
export function fenceLines(world, file) {
  const g = world.graph, P = {}, sf = {}, parked = roomy(world), out = [], stand = (x, z, near, side) => ({ x, z, y: world.surface(x, z, 0, 0, sf, near).y, side });
  for (const [kind, e, side, from, to, off, turn = 0] of file.fences) {
    if (!KINDS.includes(kind)) continue; // of a newer version
    const at = (s) => { world.along(e, s, side * (g.edgeHalfW[e] + off), P); return stand(P.x, P.z, P.y, side); };
    let lines;
    if (kind === 'gate') { // as wide in a bend as on a straight
      const m = at((from + to) / 2), w = (to - from) / 2, { y } = P, co = cos(turn * PI / 180), si = sin(turn * PI / 180), tx = P.tx * co - P.tz * si, tz = P.tz * co + P.tx * si, l = [-w, w].map((d) => stand(m.x + tx * d, m.z + tz * d, y, side)); lines = [...l, m].some(parked) ? [] : [l];
    } else {
      // posts a bay apart on the ground, not along the street: on the inside of a bend the fence is shorter
      const fine = []; for (let k = 0, n = Math.max(1, Math.ceil((to - from) / 0.5)); k <= n; k++) { world.along(e, from + (to - from) * k / n, side * (g.edgeHalfW[e] + off), P); fine.push([P.x, P.z, from + (to - from) * k / n]); }
      const far = [0]; for (let k = 1; k < fine.length; k++) far.push(far[k - 1] + hypot(fine[k][0] - fine[k - 1][0], fine[k][1] - fine[k - 1][1]));
      const n = Math.max(1, Math.round(far.at(-1) / BAY[kind])); lines = [[]]; let k = 0;
      for (let i = 0; i <= n; i++) { const d = far.at(-1) * i / n; while (k < far.length - 2 && far[k + 1] < d) k++; const p = at(fine[k][2] + (fine[k + 1][2] - fine[k][2]) * Math.min(1, (d - far[k]) / (far[k + 1] - far[k] || 1))); if (parked(p)) { if (lines.at(-1).length) lines.push([]); } else lines.at(-1).push(p); }
    }
    for (const line of lines) if (line.length > 1) out.push({ kind, line });
  }
  return out;
}
