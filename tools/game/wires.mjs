/* The overhead wires of a San Francisco variant, held at both ends by the build rules (docs/BUILD_RULES.md): a wire names two holds, on a pole, a crossarm, a house or another wire,
   and has no coordinates of its own. Reads the measured poles and wires (spikes/pointcloud/poles) and the tracks (tools/game/rails.py), writes "LPN2" (site/v3/city/poles.js).

     node tools/game/wires.mjs <variant> [--from poles.<hash>.bin]     site/v3/lasercity/try/<variant>.json gets POLES and POLES_BYTES of the new file; --from: the measured file, if the variant names a finished one
     node tools/game/wires.mjs <variant> --check                       only looks for faults, exit code 1 if there are any

   1. No pole stands on a street, a track or in a house, and none stands twice.
   2. Wires along a row of poles end on the pole or on a crossarm; where the measured arm is missing, the pole gets one.
   3. A line to a house ends at the pole and at that house's wall. If there is no wall, it is left out.
   4. A wire across the street goes from a pole or a house to a pole or a house. What hangs over the lanes hangs from it.
   5. Streetcars: the contact wire follows the track. Measured hangers are kept where they cross it, gaps get new ones, bends get pull-offs to the outside.
   6. Trolley buses: a line that ends at a junction goes on to the one across it, or is tied to a pole or a house ahead. */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { gunzipSync, gzipSync } from 'node:zlib';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { KIND, ADDED, endOf, parseHeld, parsePoles } from '../../site/v3/city/poles.js';
import { loadLaser, loadLaserGround } from '../../site/v3/city/laser.js';
import { loadWorld, createWorld } from '../../site/v3/game/world/index.js';
import { createWalks } from '../../site/v3/game/world/walks.js';
import { createRails } from '../../site/v3/game/world/rails.js';
import { ROOT, faults, linkFaults } from '../../site/v3/game/world/build.js';

const SITE = new URL('../../site/v3/', import.meta.url);
const ASIDE = 8, TWICE = 1.2;             // m: how far a pole steps aside; two poles nearer than this are one
const FACE = 0.1, SNAP = 0.35, JOIN = 0.5; // m: beside the middle of a pole, still on it; a wire nearer than SNAP is on the pole itself; an arm holds wires this much above or below it
const OVER = 5.7, SPAN = 36, BOW = 0.3, REACH = 26, ALONG = 5, EDGE = 1.6; // m: contact wire over the track (the middle value measured); longest piece of it; how far it may leave the middle of the track; how far a hanger looks for a support, to the side too; what a pole keeps from the middle of a track
const NAMES = Object.keys(KIND), JUMP = 60;                          // m: across a junction from line to line
const hyp = Math.hypot, tenth = (v) => Math.round(v * 10) / 10; // as the file keeps places

// @sec: places
/// Things kept by place: put(x, z, v), near(x, z, r) -> [v].
function places(cell = 8) {
  const m = new Map(), key = (i, j) => i * 100003 + j;
  return { put(x, z, v) { const k = key(Math.floor(x / cell), Math.floor(z / cell)), l = m.get(k); if (l) l.push([x, z, v]); else m.set(k, [[x, z, v]]); }, near(x, z, r) { const out = []; for (let i = Math.floor((x - r) / cell); i <= Math.floor((x + r) / cell); i++) for (let j = Math.floor((z - r) / cell); j <= Math.floor((z + r) / cell); j++) for (const [u, v, o] of m.get(key(i, j)) || []) if (hyp(u - x, v - z) <= r) out.push(o); return out; } };
}

/** A world to ask: is a place free for a pole, where is the wall of a house. */
export function surveyor(world, tracks) {
  const s = {}, h = {}, on = places(16); for (const t of tracks) for (let i = 1; i < t.p.length; i++) { const [a, b] = [t.p[i - 1], t.p[i]], n = Math.max(1, Math.ceil(hyp(b[0] - a[0], b[1] - a[1]) / 2)); for (let q = 0; q < n; q++) { const x = a[0] + (b[0] - a[0]) * q / n, z = a[1] + (b[1] - a[1]) * q / n; on.put(x, z, [x, z]); } }
  const roof = (x, z) => { let r = world.roofAt(x, z); for (const [a, b] of [[0.6, 0], [-0.6, 0], [0, 0.6], [0, -0.6]]) r = Math.max(r, world.roofAt(x + a, z + b)); return r; };
  return {
    track: (x, z, dx, dz, last) => { const u = world.surface(x, z, dx, dz, s, last), y = u.y - (u.lift || 0); return Math.abs(y - last) > 1 ? last : y; }, // the height it lies at, beside `last`: under a bridge it stays there
    ground: (x, z) => world.surface(x, z, 0, 0, s).y, roof, wall: (x, z, r = 0.1) => world.collide(x, z, r, h).hits > 0, street: (x, z) => world.surface(x, z, 0, 0, s).onRoad,
    free: (x, z) => !world.surface(x, z, 0, 0, s).onRoad && !s.steps && !world.collide(x, z, 0.2, h).hits && !on.near(x, z, EDGE).length,
    /// Where a rule puts a pole there is no driveway or curb ramp either. One that was measured there stays.
    clear(x, z) { if (!this.free(x, z)) return false; world.surface(x, z, 0, 0, s); const e = s.edge, W = world.walks; if (e < 0 || !W || Math.abs(s.lat) - world.graph.edgeHalfW[e] > 3.5) return true; for (const d of [-0.4, 0, 0.4]) if (W.cutAt(e, s.s + d, s.lat < 0 ? -1 : 1) > 0) return false; return true; },
    /// Is a wire at height y in the ground there? The ground is the one under it: a street on a bridge above does not count.
    buried: (x, y, z) => world.surface(x, z, 0, 0, s, y - OVER).y > y,
    /// The nearest wall within r of a place that is high enough: [x, z] on its face, or null.
    face(x, z, y, r) { for (let d = 0; d <= r; d += 0.2) for (let k = 0; k < (d ? 24 : 1); k++) { const u = x + d * Math.cos(k * Math.PI / 12), v = z + d * Math.sin(k * Math.PI / 12); if (world.collide(u, v, 0.1, h).hits && roof(u, v) > y + 0.1) return [u, v]; } return null; },
  };
}

// @sec: the rules
/** measured: parsePoles() of the survey's file. tracks: [{ kind, p: [[x, z]], y: [m] }]. look: surveyor(). -> { poles, holds, links, stats } as parseHeld() has it, before rounding. */
export function hang(measured, tracks, look) {
  const N = { twice: 0, aside: 0, nowhere: 0, arms: 0, topped: 0, houses: 0, noHouse: 0, hangers: 0, added: 0, bends: 0, newPoles: 0, fixed: 0, noSupport: 0, joined: 0, tied: 0, idle: 0, offTrack: 0 };
  const P = [], at = measured.poles.map(() => -1), by = places(), was = places(), holds = [], links = [];
  const stand = (x, z, top, steel, angle, arms, seen) => { const p = { i: P.length, x, z, top, steel, angle, arms, seen, row: [], used: 0 }; P.push(p); by.put(x, z, p); return p; };
  // 1. poles
  measured.poles.forEach(([x, z, top, steel, angle, arms, seen], i) => {
    was.put(x, z, i); let u = tenth(x), v = tenth(z); if (!(seen ? look.free(u, v) : look.clear(u, v))) { let ok = false; for (let d = 0.3; d <= ASIDE && !ok; d += 0.3) for (let k = 0; k < 24 && !ok; k++) { u = tenth(x + d * Math.cos(k * Math.PI / 12)); v = tenth(z + d * Math.sin(k * Math.PI / 12)); ok = look.clear(u, v); } if (!ok) { N.nowhere++; return; } N.aside++; }
    const same = by.near(u, v, TWICE)[0]; if (same) { N.twice++; same.top = Math.max(same.top, top); if (!steel && same.steel) Object.assign(same, { steel: 0, angle }); at[i] = same.i; return; } // its wires bring their arms along
    at[i] = stand(u, v, Math.max(top, look.ground(u, v) + 5), steel, angle, [], seen).i;
  });
  const arms = measured.poles.map((p) => p[5]);
  // 2. wires along the rows
  for (const w of measured.wires) if (w[9] !== undefined) {
    const a = at[w[9]], b = at[w[10]]; if (a < 0 || b < 0 || a === b) continue; const l = { a, b, oa: w[11], ob: w[12], ya: w[1], yb: w[4], sag: w[6], kind: w[7], seen: w[8] }; links.push(l); P[a].row.push([l, 'a', w[9]]); P[b].row.push([l, 'b', w[10]]);
  }
  for (const p of P) {
    const out = []; for (const e of p.row) { const [l, k] = e, off = l['o' + k]; p.used++; const y = l['y' + k]; if (y > p.top - 0.1) { p.top = Math.min(p.top + 2, y + 0.1); l['y' + k] = Math.min(y, p.top - 0.1); N.topped++; } if (Math.abs(off) <= SNAP || (l.kind === KIND.cable && Math.abs(off) <= 0.8)) l['o' + k] = Math.sign(off) * FACE; else out.push(e); }
    out.sort((e, f) => f[0]['y' + f[1]] - e[0]['y' + e[1]]); const old = [...new Set(p.row.map((e) => e[2]))].flatMap((i) => arms[i]); // the highest first; a measured arm keeps its height
    for (const [l, k] of out) {
      const y = l['y' + k], off = Math.abs(l['o' + k]); let arm = p.arms.find((r) => Math.abs(r[0] - y) <= JOIN); if (!arm) { const m = old.find((r) => Math.abs(r[0] - y) <= JOIN && !p.arms.some((q) => Math.abs(q[0] - r[0]) < JOIN)); arm = [Math.min(p.top - 0.1, m ? m[0] : y), m ? m[1] : 0]; if (!m) N.arms++; p.arms.push(arm); }
      arm[1] = Math.max(arm[1], off + 0.12); l['y' + k] = arm[0];
    }
  }
  // two wires of a span never share a place at a pole
  for (const p of P) { p.top = tenth(p.top); for (const r of p.arms) r[0] = tenth(r[0]); } for (const l of links) { l.ya = tenth(l.ya); l.yb = tenth(l.yb); l.oa = tenth(l.oa); l.ob = tenth(l.ob); }
  const taken = new Set(), full = new Set(); for (const l of links) for (const [k, o] of [['a', 'b'], ['b', 'a']]) {
    const p = P[l[k]], arm = p.arms.find((r) => r[0] === l['y' + k] && Math.abs(l['o' + k]) > FACE), key = () => `${l[k]},${l[o]},${Math.round(l['o' + k] * 10)},${Math.round((p.top - l['y' + k]) * 10)}`;
    for (let n = 0; taken.has(key()); n++) { if (n > 12) { full.add(l); break; } if (arm) { l['o' + k] += Math.sign(l['o' + k]) * 0.2; arm[1] = Math.max(arm[1], Math.abs(l['o' + k]) + 0.12); } else l['y' + k] -= 0.2; } taken.add(key());
  }
  N.full = full.size; links.splice(0, links.length, ...links.filter((l) => !full.has(l)));
  const hold = (x, y, z, on) => { holds.push([x, y, z, on]); return -holds.length; }, wire = (a, b, kind, seen, ya, yb, sag = 0) => links.push({ a, b, oa: 0, ob: 0, ya, yb, sag, kind, seen });
  const onPole = (p, y) => { p.used++; return Math.min(y, p.top - 0.1); };
  // 3. lines to houses
  const nearest = (x, z, r) => by.near(x, z, r).sort((p, q) => hyp(p.x - x, p.z - z) - hyp(q.x - x, q.z - z))[0];
  for (const w of measured.wires) if (w[7] === KIND.drop) {
    let e = [w[0], w[1], w[2]], f = [w[3], w[4], w[5]]; const d = ([x, , z]) => { const p = nearest(x, z, 4); return p ? hyp(p.x - x, p.z - z) : 9; }; if (d(f) < d(e)) [e, f] = [f, e]; const p = nearest(e[0], e[2], 4); if (!p) { N.noHouse++; continue; }
    const y = f[1], L = hyp(f[0] - p.x, f[2] - p.z) || 1, ux = (f[0] - p.x) / L, uz = (f[2] - p.z) / L; let c = null;
    for (let s = 1; s <= L + 3 && !c; s += 0.2) { const x = p.x + ux * s, z = p.z + uz * s; if (look.wall(x, z) && look.roof(x, z) > look.ground(p.x, p.z) + 2.5) c = [x, z]; } // the first wall on the way, as the line sees it
    const q = nearest(f[0], f[2], 3); // a wire over a roof ends under the eaves
    if (c) { wire(p.i, hold(c[0], Math.min(y, look.roof(...c) - 0.2), c[1], 0), KIND.drop, w[8], onPole(p, e[1]), 0, w[6]); N.houses++; } else if (q && q !== p) wire(p.i, q.i, KIND.drop, w[8], onPole(p, e[1]), onPole(q, y), w[6]); else N.noHouse++;
  }
  // 4. what crosses the street
  /** Something beside a place that can hold a wire at height y, in the direction n: { p: pole } or { c: [x, z] on a wall }, or null. */
  const support = (x, z, y, [nx, nz], along = ALONG, reach = REACH, beside = true) => {
    let wall = null, spot = null; for (let d = EDGE; d <= reach && !wall; d += 0.4) { const u = tenth(x + nx * d), v = tenth(z + nz * d); if (look.wall(u, v)) { if (look.roof(u, v) > y + 0.4) wall = [d, u, v]; break; } if (!spot && look.clear(u, v)) spot = [d, u, v]; }
    if (!spot && beside) for (const o of [1.5, -1.5, 3, -3, 4.5, -4.5]) { for (let d = EDGE; d <= Math.min(reach, 18) && !spot; d += 0.4) { const u = tenth(x + nx * d - nz * o), v = tenth(z + nz * d + nx * o); if (look.wall(u, v)) break; if (look.clear(u, v)) spot = [d, u, v]; } if (spot) break; } // beside a driveway
    let best = null, least = Infinity; for (const p of by.near(x, z, reach)) { const u = p.x - x, v = p.z - z, d = u * nx + v * nz, s = Math.abs(u * nz - v * nx); if (d < EDGE || s > along || s > d || (wall && d > wall[0] + 0.3)) continue; const c = d + s * 1.5; if (c < least) { least = c; best = p; } }
    if (best && (!spot || least < spot[0] + 8)) return { p: best };
    if (spot && spot[0] <= 18) { const [d, u, v] = spot, far = [tenth(x + nx * (d + 0.4)), tenth(z + nz * (d + 0.4))], [px, pz] = look.clear(...far) ? far : [u, v], there = by.near(px, pz, TWICE)[0]; if (there) return { p: there }; N.newPoles++; return { p: stand(px, pz, Math.max(look.ground(px, pz) + 8, y + 1), 1, 0, [], false) }; }
    return best ? { p: best } : wall ? { c: [wall[1], wall[2]] } : null;
  };
  const tie = (s, h, y, seen) => { // from a support to a hold, a little higher at the support
    const [x, z] = s.p ? [s.p.x, s.p.z] : s.c, d = hyp(x - holds[-1 - h][0], z - holds[-1 - h][2]), up = y + Math.min(1.4, Math.max(0.3, d * 0.12)); if (s.p) { if (s.p.top < up + 0.1) s.p.top = tenth(up + 0.15); wire(s.p.i, h, KIND.span, seen, onPole(s.p, up), 0); } else { N.houses++; wire(hold(x, Math.min(up, look.roof(x, z) - 0.2), z, 0), h, KIND.span, seen, 0, 0); }
  };
  /** A hanger: items [{ x, y, z }] over the lanes, n: across the street, ends: supports that are known. -> the holds in the order of items, or null where nothing can hold it. */
  const hanger = (items, n, ends, seen) => {
    const o = items.map((q, i) => [q.x * n[0] + q.z * n[1], i]).sort((a, b) => a[0] - b[0]), first = items[o[0][1]], last = items[o.at(-1)[1]], A = ends[0] || support(first.x, first.z, first.y, [-n[0], -n[1]]), B = ends[1] || support(last.x, last.z, last.y, n); if (!A && !B) { N.noSupport++; return null; }
    const out = []; for (const [, i] of o) out[i] = hold(items[i].x, items[i].y, items[i].z, 1); if (A) tie(A, out[o[0][1]], first.y, seen); if (B) tie(B, out[o.at(-1)[1]], last.y, seen); for (let k = 1; k < o.length; k++) wire(out[o[k - 1][1]], out[o[k][1]], KIND.span, seen, 0, 0); N.hangers++; if (!seen) N.added++; return out;
  };
  // the measured hangers as chains: [{ ends: [pole or undefined, ...], pts }]
  const dm = (x, y, z) => `${Math.round(x * 10)},${Math.round(y * 10)},${Math.round(z * 10)}`, spots = new Map(), add = (k, v) => { const l = spots.get(k); if (l) l.push(v); else spots.set(k, [v]); };
  const S = measured.wires.filter((w) => w[7] === KIND.span), C = measured.wires.filter((w) => w[7] === KIND.contact), poleHere = (x, z) => was.near(x, z, 0.8)[0]; S.forEach((w, i) => { add(dm(w[0], w[1], w[2]), i); add(dm(w[3], w[4], w[5]), i); });
  const had = new Set(), chains = []; S.forEach((w, i) => {
    if (had.has(i)) return; had.add(i); const pts = [[w[0], w[1], w[2]], [w[3], w[4], w[5]]]; const grow = (front) => { for (;;) { const e = front ? pts[0] : pts.at(-1); if (poleHere(e[0], e[2]) !== undefined) return; const next = (spots.get(dm(...e)) || []).find((k) => !had.has(k)); if (next === undefined) return; had.add(next); const v = S[next], a = [v[0], v[1], v[2]], b = [v[3], v[4], v[5]], f = dm(...a) === dm(...e) ? b : a; if (front) pts.unshift(f); else pts.push(f); } }; grow(true); grow(false);
    const ends = [pts[0], pts.at(-1)].map((e) => poleHere(e[0], e[2])); chains.push({ pts, ends: ends.map((k) => (k === undefined || at[k] < 0 ? null : { p: P[at[k]] })), mid: pts.slice(ends[0] === undefined ? 0 : 1, ends[1] === undefined ? undefined : -1), seen: w[8] });
  });
  // the tracks, metre by metre
  const runs = tracks.filter((t) => t.kind === 0).flatMap((t) => { const out = []; let a = 0; for (let i = 0; i < t.p.length; i++) if (i === t.p.length - 1 || (t.house && t.house[i])) { if (i > a) out.push({ p: t.p.slice(a, i + 1), y: t.y.slice(a, i + 1), off: (t.off || []).slice(a, i) }); a = i + 1; } for (const o of out) { while (o.off[0]) for (const l of [o.p, o.y, o.off]) l.shift(); while (o.off.at(-1)) for (const l of [o.p, o.y, o.off]) l.pop(); } return out.filter((o) => o.p.length > 1); }); // the wire ends at a house, and where the track's last pieces lie on a bank
  const T = runs.map((t) => { const x = [], z = [], y = [], gap = []; for (let i = 0; i + 1 < t.p.length; i++) { const [a, b] = [t.p[i], t.p[i + 1]], n = Math.max(1, Math.round(hyp(b[0] - a[0], b[1] - a[1]))); for (let q = 0; q < n; q++) { x.push(a[0] + (b[0] - a[0]) * q / n); z.push(a[1] + (b[1] - a[1]) * q / n); y.push(q ? look.track(x.at(-1), z.at(-1), b[0] - a[0], b[1] - a[1], y.at(-1)) : t.y[i]); gap.push(!!t.off[i]); } }
    for (let i = 0; i < gap.length; i++) if (gap[i]) { let j = i; while (gap[j]) j++; const l = i ? y[i - 1] : y[j], r = j < y.length ? y[j] : l; for (let q = i; q < j; q++) y[q] = l === undefined ? y[q] : l + (r - l) * (q - i + 1) / (j - i + 1); i = j; } // beside a bridge the ground falls away under a track, the wire goes straight on
    // a track has points only where it bends, the street under it rises and falls between them
    return { x, z, y, n: x.length, at: [] }; }), rail = places(16);
  T.forEach((t, k) => { for (let i = 0; i < t.n; i++) rail.put(t.x[i], t.z[i], [k, i]); });
  const way = (t, i) => { const a = Math.max(0, i - 2), b = Math.min(t.n - 1, i + 2), u = t.x[b] - t.x[a], v = t.z[b] - t.z[a], l = hyp(u, v) || 1; return [u / l, v / l]; };
  /// The tracks that a line from a to b crosses: [{ k, i, x, y, z }], one place of each.
  const crossed = (a, b) => { const u = b[0] - a[0], v = b[1] - a[1], L = hyp(u, v), n = [u / L, v / L], best = new Map(); for (const [k, i] of rail.near((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, L / 2 + 1)) { const t = T[k], px = t.x[i] - a[0], pz = t.z[i] - a[1], d = px * n[0] + pz * n[1], off = Math.abs(px * n[1] - pz * n[0]), [tx, tz] = way(t, i); if (d < 1 || d > L - 1 || off > 0.6 || Math.abs(tx * n[0] + tz * n[1]) > 0.6) continue; const o = best.get(k); if (!o || off < o.off) best.set(k, { k, i, off, x: t.x[i], y: t.y[i] + OVER, z: t.z[i] }); } return [...best.values()]; };
  const over = (list, out) => list.forEach((c, i) => { if (out) T[c.k].at.push([c.i, out[i]]); });
  // trolley buses run under two wires side by side, streetcars under one; one that is over no track was a mistake of the measuring
  const middle = places(4); C.forEach((w, i) => middle.put((w[0] + w[3]) / 2, (w[2] + w[5]) / 2, i)); const two = C.map((w, i) => { const x = (w[0] + w[3]) / 2, z = (w[2] + w[5]) / 2, l = hyp(w[3] - w[0], w[5] - w[2]) || 1; return middle.near(x, z, 1.1).some((k) => { if (k === i) return false; const v = C[k], m = hyp(v[3] - v[0], v[5] - v[2]) || 1; return Math.abs((w[3] - w[0]) * (v[3] - v[0]) + (w[5] - w[2]) * (v[5] - v[2])) / l / m > 0.95; }); });
  const bus = new Map(), knot = places(4), busWires = []; C.forEach((w, i) => { if (!two[i]) { N.offTrack++; return; } const ks = [[w[0], w[1], w[2]], [w[3], w[4], w[5]]].map((e) => { const k = dm(...e); if (!bus.has(k)) { const q = { x: e[0], y: e[1], z: e[2], h: 0, to: [] }; bus.set(k, q); knot.put(q.x, q.z, q); } return bus.get(k); }); busWires.push({ a: ks[0], b: ks[1], sag: w[6], seen: w[8] }); });
  for (const c of chains) {
    const near = new Set(); for (let i = 1; i < c.pts.length; i++) { const [a, b] = [c.pts[i - 1], c.pts[i]], L = hyp(b[0] - a[0], b[2] - a[2]) || 1; for (const q of knot.near((a[0] + b[0]) / 2, (a[2] + b[2]) / 2, L / 2 + 0.5)) if (!q.h && Math.abs((q.x - a[0]) * (b[2] - a[2]) - (q.z - a[2]) * (b[0] - a[0])) / L < 0.5 && (q.x - a[0]) * (b[0] - a[0]) + (q.z - a[2]) * (b[2] - a[2]) > -0.5 * L && Math.abs(q.y - a[1] - (b[1] - a[1]) / 2) < 2.5) near.add(q); }
    const A = c.pts[0], B = c.pts.at(-1), L = hyp(B[0] - A[0], B[2] - A[2]); if (L < 1) continue; const n = [(B[0] - A[0]) / L, (B[2] - A[2]) / L], place = (e, k) => (c.ends[k] ? [c.ends[k].p.x, c.ends[k].p.z] : [e[0], e[2]]), cars = crossed(place(A, 0), place(B, 1)).filter((q) => !T[q.k].at.some(([i]) => Math.abs(i - q.i) < 8)), items = [...near, ...cars]; if (!items.length) continue;
    const out = hanger(items, n, c.ends, c.seen); if (!out) continue; let k = 0; for (const q of near) q.h = out[k++]; over(cars, out.slice(k));
  }
  // 5. streetcars: fill in along the track
  T.forEach((t, k) => {
    if (t.n < 12) return; const others = (i) => rail.near(t.x[i], t.z[i], 2.5).some(([q]) => q !== k && T[q].n > t.n); t.open = [0, t.n - 1].map(others); // it runs into another track there
    const put = (i, bend) => {
      if (t.at.some(([j]) => Math.abs(j - i) < 4)) return false; const [tx, tz] = way(t, i), here = { x: t.x[i], y: t.y[i] + OVER, z: t.z[i] };
      if (bend) { // the wire pulls inwards, so what holds it stands outside
        const s = support(here.x, here.z, here.y, bend, REACH * 0.5, REACH) || support(here.x, here.z, here.y, [-bend[0], -bend[1]]); if (!s) { N.noSupport++; return false; } const h = hold(here.x, here.y, here.z, 1); tie(s, h, here.y, false); t.at.push([i, h]); N.bends++; return true;
      }
      const n = [-tz, tx], list = [{ k, i, ...here }, ...crossed([here.x - n[0] * 12, here.z - n[1] * 12], [here.x + n[0] * 12, here.z + n[1] * 12]).filter((q) => q.k !== k && Math.abs(q.y - here.y) < 1 && !T[q.k].at.some(([j]) => Math.abs(j - q.i) < 12))]; const out = hanger(list, n, [], false); over(list, out); return !!out;
    };
    const split = (a, b) => {
      if (b - a < 5) return; let far = 0, m = a; const u = t.x[b] - t.x[a], v = t.z[b] - t.z[a], L = hyp(u, v) || 1; for (let i = a + 1; i < b; i++) { const d = Math.abs((t.x[i] - t.x[a]) * v - (t.z[i] - t.z[a]) * u) / L; if (d > far) { far = d; m = i; } }
      if (far > BOW) { const [p, q] = [way(t, Math.max(a, m - 6)), way(t, Math.min(b, m + 6))], turn = p[0] * q[1] - p[1] * q[0]; m = Math.min(b - 2, Math.max(a + 2, m)); const [tx, tz] = way(t, m), side = turn > 0 ? 1 : -1; put(m, Math.abs(turn) > 0.12 ? [tz * side, -tx * side] : null); } else if (b - a > SPAN) { const c = Math.round((a + b) / 2); m = c; for (const d of [0, 5, -5, 10, -10]) if (c + d > a + 4 && c + d < b - 4 && put(c + d, null)) { m = c + d; break; } } else return;
      split(a, m); split(m, b);
    };
    if (!t.open[0]) put(1, null); if (!t.open[1]) put(t.n - 2, null); const fixed = [0, ...t.at.map(([i]) => i).sort((a, b) => a - b), t.n - 1]; for (let q = 1; q < fixed.length; q++) split(fixed[q - 1], fixed[q]);
  });
  T.forEach((t, k) => {
    t.at.sort((a, b) => a[0] - b[0]); for (let q = 1; q < t.at.length; q++) { const [[i, a], [j, b]] = [t.at[q - 1], t.at[q]]; if (j - i > 90) { N.noSupport++; continue; } wire(a, b, KIND.contact, false, 0, 0, j - i > 15 ? 0.1 : 0); }
    if (t.open) [0, t.n - 1].forEach((i, e) => { if (!t.open[e] || !t.at.length) return; const mine = e ? t.at.at(-1) : t.at[0], [tx, tz] = way(t, i), s = e ? 1 : -1; let best = 0, D = 45; const [mx, , mz] = holds[-1 - mine[1]]; for (const [q] of rail.near(t.x[i], t.z[i], 2.5)) if (q !== k) for (const [, h] of T[q].at) { const [x, , z] = holds[-1 - h], d = hyp(x - mx, z - mz); if (((x - mx) * tx + (z - mz) * tz) * s < d * 0.6 || d >= D || d < 0.5) continue; D = d; best = h; } if (best) wire(mine[1], best, KIND.contact, false, 0, 0); });
  });
  // 6. trolley buses
  const dir = (q) => { const o = q.to[0]; const l = hyp(q.x - o.x, q.z - o.z) || 1; return [(q.x - o.x) / l, (q.z - o.z) / l]; }, pairs = new Set();
  for (const { a, b } of busWires) { a.to.push(b); b.to.push(a); }
  for (const q of bus.values()) if (!q.h) { const [a, b] = q.to; if (q.to.length === 2 && a !== b && hyp(a.x - b.x, a.z - b.z) < 75) { a.to[a.to.indexOf(q)] = b; b.to[b.to.indexOf(q)] = a; } else for (const o of q.to) o.to.splice(o.to.indexOf(q), 1); q.to = []; N.fixed++; } // its hanger found nothing to hang from
  const seenWire = new Set(busWires.filter((w) => w.seen).flatMap(({ a, b }) => [`${a.h}>${b.h}`, `${b.h}>${a.h}`])); const cat = (a, b, seen) => { const k = a.h > b.h ? `${a.h}>${b.h}` : `${b.h}>${a.h}`; if (a.h === b.h || pairs.has(k)) return; pairs.add(k); wire(a.h, b.h, KIND.contact, seen, 0, 0, hyp(a.x - b.x, a.z - b.z) > 15 ? 0.1 : 0); };
  for (const q of bus.values()) for (const o of q.to) cat(q, o, seenWire.has(`${q.h}>${o.h}`));
  const ends = [...bus.values()].filter((q) => q.h && q.to.length === 1), open = places(16), want = []; for (const q of ends) { q.u = dir(q); open.put(q.x, q.z, q); }
  for (const q of ends) for (const o of open.near(q.x, q.z, JUMP)) { if (o === q || o === q.to[0]) continue; const d = hyp(o.x - q.x, o.z - q.z), u = [(o.x - q.x) / d, (o.z - q.z) / d], a = u[0] * q.u[0] + u[1] * q.u[1], b = -(u[0] * o.u[0] + u[1] * o.u[1]); if (d < 1 || a < 0.9 || b < 0.9 || Math.abs(o.y - q.y) > d * 0.25 + 1) continue; want.push([d * (3 - a - b), q, o]); }
  want.sort((a, b) => a[0] - b[0]); for (const [, a, b] of want) if (!a.done && !b.done) { a.done = b.done = true; cat(a, b, false); N.joined++; }
  for (const q of ends) if (!q.done) { const s = support(q.x, q.z, q.y, q.u, ALONG, REACH, false); if (s) { tie(s, q.h, q.y, false); N.tied++; } }
  // steel poles that hold nothing any more were Muni's
  const same = holds.map((_, i) => i), root = (i) => { while (same[i] !== i) i = same[i]; return i; }; for (const l of links) if (l.kind === KIND.span && l.a < 0 && l.b < 0) same[root(-1 - l.a)] = root(-1 - l.b);
  const once = new Set(), again = (l) => { if (l.kind !== KIND.drop && l.kind !== KIND.span) return false; const k = l.a < l.b ? `${l.a},${l.b}` : `${l.b},${l.a}`; return once.has(k) || !once.add(k); };
  const met = new Set(), whole = links.filter((l) => { // a contact wire never runs along its own hanger, and only once from a hold to another hanger
    if (again(l)) return false; if (l.kind !== KIND.contact) return true; const [a, b] = [root(-1 - l.a), root(-1 - l.b)], k = [`${l.a}>${b}`, `${l.b}>${a}`]; if (a === b || k.some((q) => met.has(q))) return false; k.forEach((q) => met.add(q)); return true;
  });
  const stay = P.filter((p) => p.used || !p.steel || (N.idle++, false)); return { P: stay, holds, links: whole, stats: N, wires: C.length };
}

// @sec: file
export function pack({ P, holds, links }) {
  const cell = (x) => Math.floor(x / 100), order = [...P].sort((a, b) => cell(a.x) - cell(b.x) || a.z - b.z), no = new Map(order.map((p, k) => [p.i, k])), top = order.map((p) => Math.round(p.top * 10)), h = holds.map((v, i) => [i, ...v]).sort((a, b) => cell(a[1]) - cell(b[1]) || a[3] - b[3]), hn = new Map(h.map(([i], k) => [-1 - i, -1 - k]));
  const col = (rows, run, out) => { if (rows.length) for (let c = 0; c < rows[0].length; c++) { let last = 0; for (const r of rows) { const v = Math.round(r[c]); if (!Number.isFinite(v)) throw new Error('not a number'); out.push(c < run ? v - last : v); last = v; } } }, A = order.flatMap((p, k) => p.arms.map(([y, half]) => [k, top[k] - y * 10, half * 10]));
  const ref = (v) => (v < 0 ? hn.get(v) : no.get(v)), down = (v, y) => (v < 0 ? 0 : top[no.get(v)] - y * 10), W = links.map((l) => [ref(l.a), ref(l.b), l.oa * 10, l.ob * 10, down(l.a, l.ya), down(l.b, l.yb), l.sag * 100, l.kind + (l.seen ? 0 : ADDED)]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const out = [0x324e504c, order.length, A.length, h.length, W.length]; col(order.map((p) => [p.x * 10, p.z * 10, p.top * 10, (p.steel ? 1 : 0) + (p.seen ? 0 : ADDED), ((Math.round(p.angle * 180 / Math.PI) % 360) + 360) % 360]), 3, out); col(A, 1, out); col(h.map(([, x, y, z, on]) => [x * 10, z * 10, y * 10, on]), 3, out); col(W, 1, out); return Buffer.from(Int32Array.from(out).buffer);
}

// @sec: check
/** What is wrong with a finished file, by the build rules (game/world/build.js): sentences. */
export function checkWires(N, look) {
  const wrong = [], G = (x, z, up) => Math.min(look.ground(x, z), up), chain = N.holds.map((_, i) => i), root = (i) => { while (chain[i] !== i) i = chain[i] = chain[chain[i]]; return i; }, WOOD = [0, 0, 0], point = (l, k) => endOf(N, l[k], l[2 + k], l[4 + k]);
  for (const l of N.links) if (l[7] % 8 === KIND.span && l[0] < 0 && l[1] < 0) chain[root(-1 - l[0])] = root(-1 - l[1]);
  const shaft = (p, foot) => ({ a: [p[0], foot, p[1]], b: [p[0], p[2], p[1]], w: 0.3, w2: 0.25, c: WOOD }), objects = N.poles.map((p) => { const foot = G(p[0], p[1], p[2] - 4) - ROOT; return { parts: [shaft(p, foot), ...p[5].map(([y, half]) => ({ a: [p[0] - Math.sin(p[4]) * half, y, p[1] - Math.cos(p[4]) * half], b: [p[0] + Math.sin(p[4]) * half, y, p[1] + Math.cos(p[4]) * half], w: 0.12, c: WOOD }))], holds: {}, feet: [[p[0], foot, p[1]]] }; });
  const base = objects.length, hung = new Map(), ofHold = (h) => { const i = -1 - h, r = root(i); if (!hung.has(r)) { hung.set(r, objects.length); objects.push({ parts: [], holds: {}, feet: [], used: new Set() }); } return hung.get(r); };
  const house = (o, [x, y, z]) => { const foot = [x, G(x, z, y) - ROOT, z]; o.parts.push({ a: foot, b: [x, y, z], w: 0.3, c: WOOD }); o.feet.push(foot); }; // the wall, which reaches the ground by a rule of its own
  N.holds.forEach((h, i) => { if (h[3] === 0) { if (!look.face(h[0], h[2], h[1], 0.5)) wrong.push(`hold ${i} at ${h[0]}, ${h[2]} is on no wall`); house(objects[ofHold(-1 - i)], h); } objects[ofHold(-1 - i)].holds[`h${i}`] = [h[0], h[1], h[2]]; });
  const rest = []; for (const [i, l] of N.links.entries()) {
    const [a, b] = [point(l, 0), point(l, 1)], n = Math.ceil(hyp(b[0] - a[0], b[2] - a[2]) / 3); for (let q = 1; q < n; q++) { const f = q / n, x = a[0] + (b[0] - a[0]) * f, y = a[1] + (b[1] - a[1]) * f - 4 * l[6] * f * (1 - f), z = a[2] + (b[2] - a[2]) * f; if (look.buried(x, y, z)) { wrong.push(`${NAMES[l[7] % 8]} ${i} is in the ground at ${x.toFixed(0)}, ${z.toFixed(0)}`); break; } }
    if (l[7] % 8 === KIND.span && (l[0] < 0 || l[1] < 0)) { const o = objects[ofHold(l[0] < 0 ? l[0] : l[1])]; o.parts.push({ a, b, w: 0.05, c: WOOD }); for (const e of [l[0], l[1]]) if (e >= 0 && !o.used.has(e)) { o.used.add(e); o.parts.push(objects[e].parts[0]); o.feet.push(objects[e].feet[0]); } } // a hanger is what holds it, and the wires across
    else { const name = (e, k, p) => { if (e < 0) return [ofHold(e), `h${-1 - e}`]; const n = `${l[2 + k]}/${l[4 + k]}`; objects[e].holds[n] = p; return [e, n]; }; rest.push({ from: name(l[0], 0, a), to: name(l[1], 1, b) }); }
  }
  objects.forEach((o, i) => { const f = faults(o, (x, z) => (i < base ? G(x, z, N.poles[i][2] - 4) : Math.min(...o.feet.filter((q) => hyp(q[0] - x, q[2] - z) < 0.01).map((q) => q[1] + ROOT), look.ground(x, z)))); if (f.length) wrong.push(`${i < base ? `pole ${i} at ${N.poles[i].slice(0, 2)}` : `hanger at ${o.parts[0] ? o.parts[0].b.map((v) => v.toFixed(0)) : '?'}`}: ${f[0]}`); });
  wrong.push(...linkFaults(rest, objects)); const by = places(); N.poles.forEach((p, i) => { if (look.street(p[0], p[1])) wrong.push(`pole ${i} at ${p[0]}, ${p[1]} stands on a street`); if (!p[6] && !look.clear(p[0], p[1])) wrong.push(`pole ${i} at ${p[0]}, ${p[1]} stands in a driveway, on steps or on a track`); if (by.near(p[0], p[1], TWICE - 0.2).length) wrong.push(`pole ${i} at ${p[0]}, ${p[1]} stands twice`); by.put(p[0], p[1], i); }); return wrong;
}

// @sec: command
const cut = (b) => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), open = (p) => { const b = readFileSync(new URL(p, SITE)); return b[0] === 0x1f ? gunzipSync(b) : b; };
/** The world of a variant, its tracks with heights, and who to ask about it. */
export async function siteOf(name) {
  const get = async (p) => cut(readFileSync(new URL(p, SITE))), land = await loadLaserGround(get, name), data = await loadWorld({ base: 'c|', read: async (u) => { const p = u.split('|')[1]; return land.get(p) || get(p); } }), L = await loadLaser(get, name), world = createWorld({ ...data, graph: Object.assign(Object.create(Object.getPrototypeOf(data.graph)), data.graph, { passages: L.passages }), walls: L.walls() });
  world.brush = world.barriers = null; if (L.drives) createWalks(world, await L.drives()); const R = L.rails ? createRails(world, await L.rails()) : null, tracks = R ? [...new Set(R.of(0, data.graph.nEdges).map((q) => q.t))] : []; return { world, tracks, look: surveyor(world, tracks), poles: L.poles };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [name, ...rest] = process.argv.slice(2), from = rest.indexOf('--from'), { tracks, look, poles } = await siteOf(name), json = new URL(`lasercity/try/${name}.json`, SITE);
  let file = poles[0]; if (!rest.includes('--check')) {
    const seen = cut(open(from < 0 ? poles[0] : [`lasercity/try/${rest[from + 1]}`, `lasercity/${rest[from + 1]}`].find((f) => existsSync(new URL(f, SITE))))); if (new Int32Array(seen, 0, 1)[0] === 0x324e504c) throw new Error('this file is finished already: name the measured one with --from'); if (!tracks.length) throw new Error('the variant has no RAILS (tools/game/rails.py)');
    const t0 = Date.now(), made = hang(parsePoles(seen), tracks, look), raw = pack(made); file = `lasercity/try/poles.${createHash('sha1').update(raw).digest('hex').slice(0, 10)}.bin`; const z = gzipSync(raw, { level: 9 }); writeFileSync(new URL(file, SITE), z);
    writeFileSync(json, JSON.stringify({ ...JSON.parse(readFileSync(json)), POLES: file, POLES_BYTES: raw.length })); console.log(file, `${(z.length / 1e6).toFixed(2)} MB, ${made.P.length} poles, ${made.links.length} wires, ${made.holds.length} holds, ${Date.now() - t0} ms`); console.log(JSON.stringify(made.stats));
  }
  const N = parseHeld(cut(open(file))), wrong = checkWires(N, look), kinds = {}; for (const w of wrong) { const k = w.replace(/-?\d+(\.\d+)?/g, '#').replace(/#(,#)*/g, '#'); (kinds[k] ||= []).push(w); } console.log(`${wrong.length} faults in ${N.links.length} wires`); for (const [k, l] of Object.entries(kinds)) console.log(l.length, k, '|', l.slice(0, 2).join(' | ')); if (wrong.length) process.exit(1);
}
