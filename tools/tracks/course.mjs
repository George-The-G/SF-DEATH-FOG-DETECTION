/* Where a skate event puts bales and water walls on a level's road: course.json (format: site/v3/game/world/course.js).

     node tools/tracks/course.mjs <level folder> [--dry]

   George's rules (2027-01-02): bales only in corners, in front of guard rails; a water wall with bales where the ground falls away and no rail stands; one or two bales at a single post or trunk
   somebody could hit while cornering; nothing on straights.
   How: down every road a good rider's speed is worked out. In each corner he then loses it, at some angles and speeds, and slides straight on. What he meets on the outside decides. */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadCity } from '../../server/relay/world.mjs';
import { BALE, BEHIND, WALL } from '../../site/v3/game/world/course.js';
import { fenceLines } from '../../site/v3/game/world/fence.js';
import { placeLamps } from '../../site/v3/game/world/lamps.js';
import { createSigns } from '../../site/v3/game/world/signs.js';

const G = 9.81, TRACKS = fileURLToPath(new URL('../../site/v3/game/tracks/', import.meta.url));
export const RULE = {
  roll: 0.045, tuck: 0.00075, grip: 0.62, brake: 0.45, slide: 0.5, soil: 0.6, // what slows a rider (REAL in sim/body.js), the most g in a corner, and g lost braking, sliding on asphalt and off it
  push: 0.25, turn: 0.35, near: 8, // a corner: this much g sideways, and this far round in all (rad); m between two stretches that are one corner
  early: 6, late: 15,               // m before a corner where he may lose it, and behind it where he may still leave the road
  hurt: 5, rail: 3, cliff: 3, past: 8,       // m/s into something that throws him off (RIDER.wall), and into a rail, which he also gets caught in when he only grazes it; a fall of this many m within so many m of the asphalt is a cliff
  pad: 2, join: 8, least: 4, straight: 120,        // m added at both ends of a row, the gap that is closed, and the shortest row; a street whose bend is wider than this (m) is a straight, and no row stands there
  far: 3, thick: 0.25, apart: 12, // m beyond the asphalt a post may stand; one thicker than this (half, m) gets two bales; m between two posts that each get some
};
const json = (dir, f) => (existsSync(join(dir, f)) ? JSON.parse(readFileSync(join(dir, f), 'utf8')) : null);

/// Speed, bend (1/m, + toward (-tz, tx)) at each metre of a route.
export function ride(world, route, R = RULE) {
  const n = Math.floor(route.length) + 1, X = [], Z = [], Y = [], v = new Float64Array(n), k = new Float64Array(n), q = {}, u = {}; let y;
  for (let i = 0; i < n; i++) { route.at(i, q); X.push(q.x); Z.push(q.z); Y.push(y = world.surface(q.x, q.z, q.tx, q.tz, u, y).y); }
  for (let i = 0; i < n; i++) { const a = Math.max(0, i - 8), b = Math.min(n - 1, i + 8), m = (a + b) >> 1, ax = X[m] - X[a], az = Z[m] - Z[a], bx = X[b] - X[m], bz = Z[b] - Z[m], la = Math.hypot(ax, az) || 1, lb = Math.hypot(bx, bz) || 1; k[i] = (ax * bz - az * bx) / (la * lb) / ((la + lb) / 2); }
  v[0] = 4; for (let i = 1; i < n; i++) { const a = Math.max(0, i - 6), b = Math.min(n - 1, i + 6), slope = (Y[a] - Y[b]) / (b - a), on = v[i - 1] ** 2; v[i] = Math.min(Math.sqrt(R.grip * G / Math.max(1e-4, Math.abs(k[i]))), Math.sqrt(Math.max(9, on + 2 * (G * slope - R.roll - R.tuck * on)))); }
  for (let i = n - 2; i >= 0; i--) v[i] = Math.min(v[i], Math.sqrt(v[i + 1] ** 2 + 2 * R.brake * G)); return { v, k, n };
}
/// The corners: [{ a, b (m), way: +1 or -1 as the bend }].
export function corners({ v, k, n }, R = RULE) {
  const out = []; for (let i = 0; i < n; i++) { if (Math.abs(k[i]) * v[i] ** 2 < R.push * G) continue; const way = Math.sign(k[i]), l = out.at(-1); if (l && l.way === way && i - l.b <= R.near) l.b = i; else out.push({ a: i, b: i, way }); }
  return out.filter((c) => { let t = 0; for (let i = c.a; i <= c.b; i++) t += k[i]; return Math.abs(t) >= R.turn; });
}
/// Distance from (x, z) to the nearest of many lines, through a grid.
function nearLines(lines, r) {
  const cell = 8, m = new Map(), key = (i, j) => i * 65536 + j; for (const l of lines) for (let i = 0; i + 1 < l.length; i++) { const a = l[i], b = l[i + 1]; for (let u = Math.floor((Math.min(a[0], b[0]) - r) / cell); u <= Math.floor((Math.max(a[0], b[0]) + r) / cell); u++) for (let w = Math.floor((Math.min(a[1], b[1]) - r) / cell); w <= Math.floor((Math.max(a[1], b[1]) + r) / cell); w++) { const k = key(u, w); if (!m.has(k)) m.set(k, []); m.get(k).push([a, b]); } }
  return (x, z) => (m.get(key(Math.floor(x / cell), Math.floor(z / cell))) || []).some(([a, b]) => { const dx = b[0] - a[0], dz = b[1] - a[1], t = Math.min(1, Math.max(0, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(a[0] + dx * t - x, a[1] + dz * t - z) < r; });
}
/// What stands on a level: near(x, z): is a guard rail, wall or concrete barrier there; fence(x, z): a fence or gate, which nobody puts bales before and which holds nobody back at a cliff; posts: [[x, z, half its thickness]].
export function standing(world, data, dir) {
  const lines = [], light = [], posts = (world.edge?.posts || []).map((p) => [p.x, p.z, 0.06]); if (world.guard) for (let e = 0; e < world.graph.nEdges; e++) for (const { pts } of world.guard.runs(e)) lines.push(pts.map((p) => [p.x, p.z]));
  for (const b of data.barriers || []) lines.push(b.pts.map(([x, z]) => [x, z])); if (data.fences) for (const { line } of fenceLines(world, data.fences)) light.push(line.map((p) => [p.x, p.z]));
  for (const p of json(dir, 'overhead.json')?.poles || []) posts.push([p[0], p[1], 0.16]); const lamps = json(dir, 'lamps.json'), signs = json(dir, 'signs.json');
  if (lamps) for (const p of placeLamps(world, lamps)) posts.push([p.x, p.z, 0.1]); if (signs) for (const p of createSigns(world, signs).near(0, 0, 1e5)) posts.push([p.x, p.z, 0.06]); return { near: nearLines(lines, 1), fence: nearLines(light, 1), posts };
}
/// He loses it at (x, z) going h at v. -> null, or { kind: 'rail' | 'cliff' | 'post', x, z: where he leaves the asphalt, o: the post [x, z, half] }
function lose(world, S, x, z, h, v, R) {
  const dx = Math.cos(h), dz = Math.sin(h), u = {}, o = {}, D = 0.3; let e2 = v * v, off = null, y; world.surface(x, z, dx, dz, u); if (!u.onRoad) return null; y = u.y;
  for (let d = 0; d < 80 && e2 > R.hurt ** 2; d += D) {
    const nx = x + dx * D, nz = z + dz * D, sp = Math.sqrt(e2); if (off || u.halfW - Math.abs(u.lat) < 1.5) {
      for (const p of S.posts) { const ax = p[0] - nx, az = p[1] - nz; if (ax * ax + az * az < (0.4 + p[2]) ** 2) return { kind: 'post', ...(off || { x, z }), o: p }; }
      world.hard.push(x, z, nx, nz, 0.35, o, y); if (!o.hits) world.collide(nx, nz, 0.35, o, y);
      if (o.hits && !S.near(o.x, o.z) && (S.fence(o.x, o.z) || world.collide(nx, nz, 0.4, {}, y).hits)) { if (world.collide(nx, nz, 0.4, {}, y).hits) return null; } // through a fence; a house ends it
      else if (o.hits) { const into = -(dx * o.nx + dz * o.nz) * sp; const rail = S.near(o.x, o.z); if (into < (rail ? R.rail : R.hurt)) return null; const at = off || { x, z }; return rail ? { kind: 'rail', ...at } : { kind: 'post', ...at, o: [o.x - o.nx * 0.6, o.z - o.nz * 0.6, 0.3] }; }
    }
    world.surface(nx, nz, dx, dz, u, y); if (!off && !u.onRoad) off = { x, z, y, d }; else if (off && u.onRoad) off = null;
    if (off) { if (off.y - u.y > R.cliff) return { kind: 'cliff', x: off.x, z: off.z }; if (d - off.d > R.past) return null; }
    e2 -= 2 * D * G * ((off ? R.soil : R.slide) + Math.max(-0.5, Math.min(0.5, (u.y - y) / D))); x = nx; z = nz; y = u.y;
  } return null;
}
/// The plan of a level: { v, rows, posts }. stats: gets what was found.
export function plan(city, dir, R = RULE, stats = {}) {
  const { world, data } = city, g = world.graph, S = standing(world, data, dir), found = { rail: new Map(), cliff: new Map() }, singles = []; let length = 0, bends = 0;
  for (const r of [...city.routes.values()].filter((q) => !q.of)) {
    const V = ride(world, r, R), C = corners(V, R), q = {}, u = {}; length += r.length; bends += C.length;
    for (const c of C) for (let s = Math.max(0, c.a - R.early); s <= Math.min(c.b, r.length); s += 1.5) {
      r.at(s, q); world.surface(q.x, q.z, q.tx, q.tz, u); const h = Math.atan2(q.tz, q.tx), w = Math.max(0, Math.min(2, u.halfW - 1));
      for (const turn of [-0.12, 0, 0.12]) for (const l of [-w, 0, w]) for (const f of [1, 1.15]) {
        const hit = lose(world, S, q.x - q.tz * l, q.z + q.tx * l, h + turn, V.v[Math.floor(s)] * f, R); if (!hit) continue; const m = r.project(hit.x, hit.z, c.a - 10, c.b + 90), lat = (hit.x - r.at(m.s, {}).x) * -m.tz + (hit.z - r.at(m.s, {}).z) * m.tx;
        if (m.s > c.b + R.late || lat * c.way > 0) continue; // on a straight again, or on the inside
        const n = world.road.nearest(hit.x, hit.z, 20); if (!n) continue; const a = world.along(n.edge, n.s, 1, {}), side = (a.x - n.x) * (hit.x - n.x) + (a.z - n.z) * (hit.z - n.z) > 0 ? 1 : -1;
        if (hit.kind === 'post') { if (!singles.some((p) => Math.hypot(p[0] - hit.o[0], p[1] - hit.o[1]) < 0.9)) singles.push([...hit.o, n.edge, side]); continue; }
        const key = `${n.edge}:${side}`, map = found[hit.kind]; if (!map.has(key)) map.set(key, []); map.get(key).push(n.s);
      } }
  }
  const o = {}, sf = {}, P = {}, rows = [], posts = [], two = (v) => Math.round(v * 100) / 100;
  /// How far out a row can stand: clear of what is hard, on ground that has not fallen away yet.
  const fit = (e, side, from, to, kind) => { let out = BALE.deep / 2 + 0.06; const back = kind ? BEHIND + WALL.deep / 2 : BALE.deep / 2;
    for (let s = from; s <= to; s += 0.5) for (;; out -= 0.05) { if (out < -1.3) return null; const lat = side * (g.edgeHalfW[e] + out); world.along(e, s, lat, P); const y = world.surface(P.x, P.z, 0, 0, sf, P.y).y; if (world.hard.push(P.x, P.z, P.x, P.z, BALE.deep / 2, o, y).hits) continue; world.along(e, s, lat + side * back, P); if (y - world.surface(P.x, P.z, 0, 0, sf, y).y > 0.3) continue; if (kind) { world.along(e, s, lat + side * BEHIND, P); if (world.hard.push(P.x, P.z, P.x, P.z, WALL.deep / 2, o, y).hits) continue; } break; } return out; };
  const open = (e, side, s) => { world.along(e, s, side * (g.edgeHalfW[e] + 1.2), P); return world.surface(P.x, P.z, 0, 0, sf, P.y).onRoad; }; // another street joins: nothing in its mouth
  const bent = (e, s) => { const L = g.edgeLen[e], a = Math.max(0, s - 12), b = Math.min(L, s + 12), q = [a, (a + b) / 2, b].map((v) => { const o = world.along(e, v, 0, {}); return [o.x, o.z]; }), ax = q[1][0] - q[0][0], az = q[1][1] - q[0][1], bx = q[2][0] - q[1][0], bz = q[2][1] - q[1][1]; return Math.abs(Math.atan2(ax * bz - az * bx, ax * bx + az * bz)) * 2 / (b - a) >= 1 / R.straight; };
  const curved = (e, s) => bent(e, s) || (bent(e, Math.max(0, s - 2)) && bent(e, Math.min(g.edgeLen[e], s + 2))); // not broken by one even metre
  const railed = (e, side, s) => { if (rows.some((r) => r[1] === e && r[2] === side && s > r[3] - 0.6 && s < r[4] + 0.6)) return true; for (const d of [0.5, 1.2]) { world.along(e, s, side * (g.edgeHalfW[e] + d), P); if (S.near(P.x, P.z)) return true; } return false; }; // a rail stands there: no water wall
  for (const kind of [0, 1]) for (const [key, list] of [...found[kind ? 'cliff' : 'rail']].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
    const [e, side] = key.split(':').map(Number), parts = []; for (const s of list.sort((a, b) => a - b)) { const l = parts.at(-1); if (l && s - l[1] <= R.join) l[1] = s; else parts.push([s, s]); }
    for (const [a, b] of parts) { let from = null; const end = Math.min(g.edgeLen[e] - 0.5, b + R.pad); const close = (to) => { if (from !== null && to - from >= R.least) { const out = fit(e, side, from, to, kind); if (out !== null) rows.push([kind, e, side, two(from), two(to), two(out)]); else stats.noRoom = (stats.noRoom || 0) + 1; } from = null; };
      for (let s = Math.max(0.5, a - R.pad); s <= end; s += 0.5) { const taken = open(e, side, s) || !curved(e, s) || (kind === 1 && railed(e, side, s)); if (taken) close(s - 0.5); else if (from === null) from = s; if (s + 0.5 > end) close(s); } } }
  for (const [x, z, half, e, side] of singles) { const n = world.road.nearest(x, z, 20); if (!n || n.edge !== e) continue; const d = Math.hypot(x - n.x, z - n.z) - g.edgeHalfW[e]; if (d > R.far || d < 0) continue;
    if (rows.some((r) => r[1] === e && r[2] === side && n.s > r[3] - 0.5 && n.s < r[4] + 0.5)) continue; const out = d - half - BALE.deep / 2 - 0.08; if (out < -0.1) { stats.tight = (stats.tight || 0) + 1; continue; }
    const many = half > R.thick ? 2 : 1; if (posts.some((p) => p[0] === e && p[1] === side && Math.abs(p[2] - n.s) < R.apart)) continue; posts.push([e, side, two(n.s), two(out), many]); }
  Object.assign(stats, { length, corners: bends, rails: rows.filter((r) => !r[0]).length, cliffs: rows.filter((r) => r[0]).length, posts: posts.length }); return { v: 1, rows, posts };
}

if (process.argv[1] && import.meta.url.endsWith(basename(process.argv[1])) && process.argv[2]) {
  const dir = resolve(process.argv[2]), stats = {}, t0 = performance.now(), file = plan(await loadCity({ level: relative(TRACKS, dir).replaceAll('\\', '/') }) /* a level built somewhere else too */, dir, RULE, stats), text = JSON.stringify(file);
  if (!process.argv.includes('--dry')) writeFileSync(join(dir, 'course.json'), text);
  const m = (k) => Math.round(file.rows.filter((r) => r[0] === k).reduce((a, r) => a + r[4] - r[3], 0)), bales = file.rows.reduce((a, r) => a + Math.floor((r[4] - r[3] + BALE.gap) / (BALE.long + BALE.gap)), 0) + file.posts.reduce((a, p) => a + p[4], 0);
  console.log(JSON.stringify({ id: basename(dir), ...stats, length: Math.round(stats.length), bales, railM: m(0), wallM: m(1), bytes: text.length, ms: Math.round(performance.now() - t0) }));
}
