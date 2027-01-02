/* What a skate event puts on a level's road (course.json, written by tools/tracks/course.mjs): hay bales in front of guard rails on the outside of corners, water walls with bales where the
   ground falls away without a rail, a bale or two at a post or a trunk, and a start and a finish line as if sprayed by hand. Only for the eye: nobody is stopped by any of it.
   Described by the build rules (build.js). No DOM, no three.js, deterministic.

     file: { v: 1, rows: [[kind, street, side, from, to, out], ...], posts: [[street, side, along, out, bales], ...] }     kind 0 bales, 1 a water wall with bales before it; from, to, along: metres along the street;
                                                                                                    side as world.along counts it; out: metres from the edge of the asphalt to the middle of the bales */
import { cos, PI, sin } from '../core/dmath.js';
import { shoulderOf } from './guard.js';

export const BALE = { long: 0.92, deep: 0.46, high: 0.38, gap: 0.05 }, WALL = { long: 1.83, high: 1.07, deep: 0.61, gap: 0.03 }; // m: a two-string bale on its flat side; a water-filled plastic barrier, 72 x 42 x 24 inches
export const BEHIND = BALE.deep / 2 + 0.04 + WALL.deep / 2; // m from the middle of the bales to the middle of the wall behind them
const STRAW = [0.66, 0.54, 0.3], TWINE = [0.3, 0.2, 0.1], ORANGE = [0.85, 0.2, 0.03], WHITE = [0.82, 0.82, 0.8];
/// 0 to 1, the same for the same place on every device.
const chance = (x, z, k) => { const v = sin(x * 12.9898 + z * 78.233 + k * 37.719) * 43758.5453; return v - Math.floor(v); };

/// A box lying along a-b (its middle line on the ground), from `low` to `high` above that, down to what is drawn under it. way: where its depth points.
const box = (a, b, low, high, deep, way, c) => { const m = (low + high) / 2; return { a: [a[0], a[1] + m, a[2]], b: [b[0], b[1] + m, b[2]], w: deep, d: high - low, way, c }; };
const SF = {}, SAG = 0.25; // m: the drawn shoulder slopes down this much to its outer edge at most
/** What a thing at (x, z), about y high, stands on, as it is drawn: the road with its shoulder, which hides the ground below it, a bridge above all; beyond that the ground. */
export function restsOn(world, x, z, y) {
  const s = world.surface(x, z, 0, 0, SF, y); if (s.onRoad) return s.y; if (s.edge >= 0) { const past = Math.abs(s.lat) - s.halfW; if (past <= (world.graph.edgeFlags[s.edge] & 1 ? 2.5 : shoulderOf(world.road))) return s.y - SAG; }
  const f = world.foot ? world.foot(x, z) : world.terrain ? world.terrain.at(x, z) : y; return f < y ? f : y;
}
/** One thing `size` long and deep with its middle at (x, z), pointing along (tx, tz), lying on what is there: its two ends, and how far the drawn ground lies below it at most, at its corners and its middle. */
function lay(world, x, z, tx, tz, y, { long, deep }) {
  const sf = {}, end = (k) => { const u = x + tx * long / 2 * k, v = z + tz * long / 2 * k; return [u, world.surface(u, v, 0, 0, sf, y).y, v]; }, a = end(-1), b = end(1), my = (a[1] + b[1]) / 2; let sunk = my - restsOn(world, x, z, my);
  for (const [p, n] of [[a, -1], [a, 1], [b, -1], [b, 1]]) sunk = Math.max(sunk, p[1] - restsOn(world, p[0] - tz * deep / 2 * n, p[2] + tx * deep / 2 * n, p[1])); return { a, b, sunk };
}
/// A bale of hay, a little askew as people put them down.
export function bale(world, x, z, tx, tz, y) {
  const t = (chance(x, z, 2) - 0.5) * 0.18, ux = tx * cos(t) - tz * sin(t), uz = tx * sin(t) + tz * cos(t), { a, b, sunk } = lay(world, x, z, ux, uz, y, BALE), way = [-uz, ux], k = 0.82 + 0.36 * chance(x, z, 1), low = -sunk - 0.03;
  const at = (f, o) => [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f + o, a[2] + (b[2] - a[2]) * f], parts = [box(a, b, low, BALE.high, BALE.deep, way, STRAW.map((c) => c * k))];
  for (const f of [0.28, 0.72]) parts.push(box(at(f - 0.01, 0), at(f + 0.01, 0), low, BALE.high + 0.008, BALE.deep + 0.016, way, TWINE));
  const m = (low + BALE.high) / 2; parts.push({ a: at(0.5, m), b: at(0.5, low), w: 0.1, c: STRAW }); return { parts, holds: {}, feet: [at(0.5, low)] };
}
/// One piece of a water wall: wide at the foot, narrow on top. n: orange and white take turns.
export function barrier(world, x, z, tx, tz, y, n) {
  const { a, b, sunk } = lay(world, x, z, tx, tz, y, WALL), way = [-tz, tx], low = -sunk - 0.03, c = n % 2 ? WHITE : ORANGE, mid = (o) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + o, (a[2] + b[2]) / 2];
  return { parts: [box(a, b, low, 0.28, WALL.deep, way, c), box(a, b, 0.27, 0.5, 0.42, way, c), box(a, b, 0.49, WALL.high, 0.26, way, c), { a: mid(0.8), b: mid(low), w: 0.2, c }], holds: {}, feet: [mid(low)] };
}
/** All of it: { bales: [object], walls: [object], rows: [{ kind, x, z, n }] }. The ground is what is drawn (world.foot), so call it when that is there. */
export function layCourse(world, file) {
  if (file.v !== 1) throw new Error(`course.json version ${file.v}`); const g = world.graph, P = {}, bales = [], walls = [], rows = [];
  const line = (e, side, from, to, out, { long, gap }, put) => { const lat = side * (g.edgeHalfW[e] + out), n = Math.max(1, Math.floor((to - from + gap) / (long + gap))), step = (to - from) / n; for (let i = 0; i < n; i++) { world.along(e, from + step * (i + 0.5), lat, P); const k = P.y; put(P.x, P.z, P.tx, P.tz, k, i); } return n; };
  for (const [kind, e, side, from, to, out] of file.rows) {
    const n = line(e, side, from, to, out, BALE, (...p) => bales.push(bale(world, ...p))); if (kind === 1) line(e, side, from, to, out + BEHIND, WALL, (...p) => walls.push(barrier(world, ...p)));
    world.along(e, (from + to) / 2, 0, P); rows.push({ kind, x: P.x, z: P.z, n });
  }
  for (const [e, side, s, out, n] of file.posts) { const r = (n * (BALE.long + BALE.gap)) / 2; line(e, side, s - r, s + r, out, BALE, (...p) => bales.push(bale(world, ...p))); world.along(e, s, 0, P); rows.push({ kind: 2, x: P.x, z: P.z, n }); }
  return { bales, walls, rows };
}

/** The line at s metres down a route, from edge to edge of its own asphalt, as somebody with a spray can makes it: [{ q: four corners [x, y, z], c: how white }]. finish: two rows of small, uneven checks; the start is one stroke. */
export function sprayed(world, route, s, finish) {
  const q = route.at(s, {}), u = {}, out = []; let y = world.surface(q.x, q.z, q.tx, q.tz, u).y; const most = (u.halfW || 3) - 0.35, w = finish ? 0.3 : 0.5, n = Math.max(2, Math.round(2 * most / w)), d = finish ? 0.26 : 0.13;
  const p = (l, f) => { const x = q.x - q.tz * l + q.tx * f, z = q.z + q.tx * l + q.tz * f; return [x, world.surface(x, z, q.tx, q.tz, u, y).y, z]; }, r = (i, k, m) => (chance(q.x + i, q.z + k, 5) - 0.5) * m, at = (i) => -most + 2 * most * i / n, sway = (i) => 0.05 * sin(i * 0.7 + chance(q.x, q.z, 3) * 2 * PI);
  for (let k = 0; k < (finish ? 2 : 1); k++) for (let i = 0; i < n; i++) { if (finish && (i + k) % 2) continue; const a = finish ? 0.05 : 0, e = finish ? 0.05 : 0.03;
    out.push({ q: [p(at(i) + r(i, k, a), k * d + sway(i) + r(i, k + 20, e)), p(at(i + 1) + r(i, k + 40, a), k * d + sway(i + 1) + r(i + (finish ? 0 : 1), finish ? k + 60 : k + 20, e)), p(at(i + 1) + r(i, k + 80, a), (k + 1) * d + sway(i + 1) + r(i + (finish ? 0 : 1), finish ? k + 99 : k + 120, e)), p(at(i) + r(i, k + 140, a), (k + 1) * d + sway(i) + r(i, k + 120, e))], c: 0.62 + 0.24 * chance(q.x + i, q.z + k, 7) }); }
  return out;
}
/// How far before the end of a run its finish counts: the same place where modes/hill.js stops the clock.
export const FINISH = 14, START = 1.5;
