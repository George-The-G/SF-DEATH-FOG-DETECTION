/* What edges a level's road (edge.json, written by tools/tracks/edge.py): asphalt curbs, marker posts and gravel turnouts. No DOM, no three.js, deterministic.
   A curb stops the wheels and a post stops the rider, unless they jump over it. Turnouts are only drawn (render/edge.js): the ground there is the level's own, and rides like any ground off the road. */

import { thin } from './endzone.js';
import { ROOT } from './build.js';
import { cos, sin } from '../core/dmath.js';

/// A minor street with measured curbs or a sidewalk along this share of its two sides is one of a town: it has no marker posts, no guard rails (render/roads.js) and no white edge lines (TOWN in tools/tracks/paint.py), whose bright strip is its gutter.
export const TOWN = 0.3;
export const CURB_LAT = 0.05, CURB_W = 0.3; // m: a curb's road side beyond the edge of the asphalt, and its width at the foot
export const POST_OUT = 0.9, POST_H = 1.1, POST_R = 0.06; // m: a post beyond the edge, its height and half its width
export const STEP = 3;
const ROOMY = 1.5; // m round a parked car that stay free of posts and curbs
const CELL = 16, HOP = 0.15; // m: between the points of a curb, of the lookup grid, and how far off the ground a rider clears a curb
const WHITE = [0.82, 0.82, 0.78], RED = [0.68, 0.06, 0.02];
/// A marker post as an object of the build rules (build.js), standing at x, y, z: a flat white paddle with a red reflector. foot: the lowest ground there, which can lie under the shoulder at y.
export const post = ({ x, y, z, foot = y }) => ({ feet: [[x, Math.min(y, foot) - ROOT, z]], parts: [{ a: [x, Math.min(y, foot) - ROOT, z], b: [x, y + POST_H - 0.05, z], w: 0.09, c: WHITE }, { a: [x, y + POST_H - 0.27, z], b: [x, y + POST_H - 0.13, z], w: 0.1, c: RED }], holds: {} });
/// The lowest ground under a post and behind a curb: what is drawn there (world.foot, near and far) or the level's own ground, which both can lie below the road's shoulder.
const under = (x, z, y, world) => { const g = (world.foot || world.terrain.at)(x, z); return g < y ? g : y; };
export const postFoot = (p, world) => under(p.x, p.z, p.y, world);
export const curbBack = (p, world) => under(p.x - p.tz * p.side * (CURB_W + 0.08), p.z + p.tx * p.side * (CURB_W + 0.08), p.y - 1.6 * p.h, world) - 0.1; // m, the height at which the back of a curb ends
const EDGE_ID = '-edge1'; // part of the world's id: everyone online must have the same edges

/// Is a place within ROOMY of a parked car's outline? What stands beside the road (posts, curbs, fences) is left out there.
export function roomy(world) {
  const cars = (world.endZones || []).flatMap((q) => q.cars).map((c) => ({ ...c, co: cos(c.h), si: sin(c.h) }));
  return ({ x, z }) => cars.some((c) => {
    const dx = x - c.x, dz = z - c.z, u = Math.max(0, Math.abs(dx * c.co + dz * c.si) - c.halfL), v = Math.max(0, Math.abs(dz * c.co - dx * c.si) - c.halfW); return u * u + v * v < ROOMY * ROOMY;
  });
}

/** Give the world its edges: world.edge = { curbs: [{ x, y, z, tx, tz, side, h }][], posts: [{ x, y, z, tx, tz, side }], turnouts }, and world.meet() that knows them. file: edge.json, or null.
    Returns what to add to the world's id. Comes after world.endZones and createParking (parking.js), whose meet() it extends:
    beside the parked cars there is no post and no curb, wherever a checkpoint is put. */
export function createEdge(world, file) {
  world.edge = null; if (!file) return '';
  if (file.v !== 1) throw new Error(`edge.json version ${file.v}`);
  const g = world.graph, P = {}, grid = new Map(), key = (i, j) => i * 65536 + j;
  const put = (x, z, o) => { const k = key(Math.floor(x / CELL), Math.floor(z / CELL)), l = grid.get(k); if (l) { if (l.at(-1) !== o) l.push(o); } else grid.set(k, [o]); };
  const at = (e, s, side, out) => { world.along(e, s, side * (g.edgeHalfW[e] + out), P); return { x: P.x, y: P.y, z: P.z, tx: P.tx, tz: P.tz, side }; };

  const parked = roomy(world), share = new Map(); for (const [e, , from, to] of file.curbs) share.set(e, (share.get(e) || 0) + (to - from) / (2 * g.edgeLen[e]));
  const paved = (e) => (world.walks ? [-1, 1].filter((side) => world.walks.fullAt(e, side) > 0).length / 2 : 0); // a sidewalk has a curb of its own, which the file leaves out
  const town = (e) => g.edgeClass[e] === 0 && (share.get(e) || 0) + paved(e) >= TOWN;

  const curbs = file.curbs.flatMap(([e, side, from, to, cm]) => {
    const n = Math.max(1, Math.ceil((to - from) / STEP)), line = [];
    for (let i = 0; i <= n; i++) line.push({ ...at(e, from + (to - from) * i / n, side, CURB_LAT), h: cm / 100 });
    const left = [[line[0]]]; // the stretches between the cars
    for (let i = 0; i < n; i++) {
      const a = line[i], b = line[i + 1]; if (parked(a) || parked(b) || parked({ x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 })) { left.push([b]); continue; }
      const o = { a, b, y: (a.y + b.y) / 2 }; put(a.x, a.z, o); put(b.x, b.z, o); left.at(-1).push(b);
    }
    return left.filter((l) => l.length > 1);
  });
  const posts = file.posts.flatMap(([e, side, s]) => { const p = at(e, s, side, POST_OUT); if (town(e) || parked(p)) return []; p.y = world.surface(p.x, p.z, 0, 0, {}, p.y).y; put(p.x, p.z, p); return [p]; });
  world.edge = { curbs, posts, turnouts: file.turnouts, town };

  const before = world.meet || ((x, z, r, out, y) => world.collide(x, z, r, out, y));
  /// Push the circle at out off one thing whose nearest point is (qx, qz) and which reaches wide around it.
  const push = (out, qx, qz, wide) => {
    const dx = out.x - qx, dz = out.z - qz, d = Math.sqrt(dx * dx + dz * dz); if (d >= wide || d < 1e-6) return;
    const nx = dx / d, nz = dz / d; out.x = qx + nx * wide; out.z = qz + nz * wide; out.hits++;
    let mx = out.nx + nx, mz = out.nz + nz; const m = Math.sqrt(mx * mx + mz * mz); if (m > 1e-9) { mx /= m; mz /= m; } out.nx = mx; out.nz = mz;
  };
  world.meet = (x, z, r, out = {}, y = undefined, up = 0) => {
    before(x, z, r, out, y, up); if (out.wedged || up > POST_H) return out;
    const i = Math.floor(out.x / CELL), j = Math.floor(out.z / CELL);
    for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) for (const o of grid.get(key(a, b)) || []) {
      if (y === y && y !== undefined && Math.abs(o.y - y) > 1.6) continue; // a road above or below
      if (!o.a) { push(out, o.x, o.z, r + POST_R); continue; }
      if (up > HOP) continue;
      const lx = o.b.x - o.a.x, lz = o.b.z - o.a.z, t = Math.min(1, Math.max(0, ((out.x - o.a.x) * lx + (out.z - o.a.z) * lz) / (lx * lx + lz * lz || 1)));
      push(out, o.a.x + lx * t + -o.a.tz * o.a.side * CURB_W / 2, o.a.z + lz * t + o.a.tx * o.a.side * CURB_W / 2, CURB_W / 2 + Math.min(r, 0.12)); // the wheels meet it, not the shoulders
    }
    return out;
  };
  return EDGE_ID;
}

/// A level's trees without those that would stand in a turnout: cars pull out there. S: as clearTrees (endzone.js) has it.
export function clearTurnouts(S, world) {
  const E = world.edge, g = world.graph, P = {}; if (!S || !E || !E.turnouts.length) return S;
  const open = new Map(), key = (i, j) => i * 65536 + j, R = 1.5; // every place of a turnout, in squares of its own size
  for (const [e, side, from, wide, step] of E.turnouts) for (let i = 0; i < wide.length; i++) for (let a = 0; a <= step; a += 1) for (let out = 0; out < wide[i] / 10 - 0.5; out += 1) {
    world.along(e, Math.min(g.edgeLen[e], from + i * step + a), side * (g.edgeHalfW[e] + out), P); open.set(key(Math.floor(P.x / R), Math.floor(P.z / R)), true);
  }
  return thin(S, (i) => !open.has(key(Math.floor(S.x[i] / R), Math.floor(S.z[i] / R))));
}
