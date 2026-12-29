/* Sidewalks one can ride on: how wide they are, how high, and where a driveway cuts through the kerb. One shape for riding (world.surface) and drawing (render/roads.js). No DOM, no three.js, deterministic.
   Width: what the town's own list says (sidewalkWidths); where that is silent, as on the rest of the same street, or as usual for its type. A sidewalk never takes more than there is room; two streets that share the room meet in the middle.
   Height: a kerb above the street. At a driveway or a corner ramp the kerb goes down to a lip and the pavement rises behind it, over the apron; to both sides it comes up again over the flare.
   Driveways are kept by place, not by street number, so a new build of the streets needs no new file: each finds the kerb it lies on when somebody first comes near.
   world.walks exists only where createWalks() was called. Without it the sidewalk is ridden at the height of the street, and drawn a kerb higher (surface().kerb). */
import { PI, atan2 } from '../core/dmath.js';
import { KERB_M, MOST_W } from './roads.js';
import { GAUGE } from './rails.js';

export const APRON = 1.1, FLARE = 0.5, LIP = 0.012;     // m: depth of a driveway's slope, length of its sloping sides, what is left of the kerb there
const BRIDGE_W = 0.8, EDGE = 0.4;                       // m: sidewalk on a bridge; behind the pavement its height is lost over this much
const EASE = 6;                                        // m: along the kerb, from its full height to none where a track begins
const CELL = 64, ON_KERB = 3.5, STEP = 2;               // m: squares of the file, how far off our kerb a driveway may lie, how close widths are kept

// @sec: file
/** Driveways and corner ramps: "SFDW", u32 squares; per square i16 x, i16 z (in 64 m), u16 count; then all x, all z (u8, a quarter of a metre), all lengths (u8, a tenth of a metre). Written by tools/game/driveways.py. -> { cells: Map, x, z, len } */
export function parseDriveways(buffer) {
  const v = new DataView(buffer); if (v.getUint32(0, true) !== 0x57444653) throw new Error('bad driveways file');
  const n = v.getUint32(4, true), cells = new Map(); let all = 0; for (let i = 0; i < n; i++) all += v.getUint16(8 + i * 6 + 4, true);
  const b = new Uint8Array(buffer, 8 + n * 6), x = new Float32Array(all), z = new Float32Array(all), len = new Float32Array(all); if (b.length < all * 3) throw new Error('driveways file cut short');
  for (let i = 0, k = 0; i < n; i++) { const cx = v.getInt16(8 + i * 6, true), cz = v.getInt16(10 + i * 6, true), m = v.getUint16(12 + i * 6, true); cells.set(cx * 65536 + cz, [k, k + m]); for (const e = k + m; k < e; k++) { x[k] = cx * CELL + b[k] / 4 + 0.125; z[k] = cz * CELL + b[all + k] / 4 + 0.125; len[k] = b[2 * all + k] / 10; } }
  return { cells, x, z, len };
}

// @sec: list of widths
export const LEAST_W = 0.9;                             // m: narrower ones are taken as this, those over MOST_W as that
export const USUAL = [3.7, 3.7, 3, 3.7, 3];             // m by type of street (graph.edgeClass: 0 residential to 4 motorway), about the middle of what San Francisco's list says of each
const PIECE = 64, NONE = 255, OFF = 6;                              // m: squares of the look-up, how far a line of the list may lie beside the middle of our street

/** The town's list: "SFSW", u32 how many; pieces of the middle lines of its streets: all ax, az, bx, bz (i32, dm), then the width to the left and to the right of each on its way from a to b (u8, dm; 0 unknown, 255 no sidewalk there). Written by tools/game/sidewalks.py. */
export function parseWidths(buffer) {
  const v = new DataView(buffer); if (buffer.byteLength < 8 || v.getUint32(0, true) !== 0x57534653) throw new Error('bad sidewalk widths'); const n = v.getUint32(4, true); if (buffer.byteLength < 8 + n * 18) throw new Error('sidewalk widths cut short');
  const p = new Float64Array(n * 4); for (let i = 0; i < n * 4; i++) p[(i % n) * 4 + Math.floor(i / n)] = v.getInt32(8 + i * 4, true) / 10; return { n, p, w: [new Uint8Array(buffer, 8 + n * 16, n), new Uint8Array(buffer, 8 + n * 17, n)] };
}

/** The same from a level's own JSON: { lines: [[ax, az, bx, bz, left, right], ...], rest }, all in metres; left and right: null unknown, 0 no sidewalk there. rest: what streets have that no line speaks of; left out: as usual for their type, 0: none. */
export function widthsOf({ lines, rest = null }) {
  const n = lines.length, dm = (w) => (w === null || w === undefined ? 0 : w > 0 ? Math.min(250, Math.max(1, Math.round(w * 10))) : NONE);
  return { n, rest, p: Float64Array.from(lines.flatMap((l) => l.slice(0, 4))), w: [4, 5].map((k) => Uint8Array.from(lines, (l) => dm(l[k]))) };
}

/** Give a world its list, before createWalks(). */
export const listWidths = (world, list) => { world.widthList = list; };

/** How wide the sidewalk of each street wants to be: of(e, side), and around the corner of a junction, in the direction (dx, dz) from its middle: corner(n, dx, dz). */
export function sidewalkWidths(g, road, list = null) {
  const own = ownWidths(g, road, list), P = {};
  const arms = new Map(), around = (n) => { let l = arms.get(n); if (l) return l; arms.set(n, l = []); for (let k = g.nodeOff[n]; k < g.nodeOff[n + 1]; k++) { const e = g.nodeEdge[k], a = g.edgeA[e] === n, L = g.edgeLen[e], r = Math.min(9, L); road.along(e, a ? r : L - r, 0, P); l.push([atan2(P.z - g.nodeZ[n], P.x - g.nodeX[n]), own[e * 2 + (a ? 1 : 0)], own[e * 2 + (a ? 0 : 1)]]); } l.sort((p, q) => p[0] - q[0]); return l; }; // angle, width on its far side (growing angle) and on its near side
  return {
    own, of: (e, side) => own[e * 2 + (side > 0 ? 1 : 0)],
    corner(n, dx, dz) { const l = around(n), T = 2 * PI; if (!l.length) return USUAL[0]; const h = atan2(dz, dx); let i = l.length - 1; for (let k = 0; k < l.length; k++) if (l[k][0] <= h) i = k; if (h < l[0][0]) i = l.length - 1; const a = l[i], b = l[(i + 1) % l.length], gap = ((b[0] - a[0]) % T + T) % T || T, f = (((h - a[0]) % T + T) % T) / gap; return a[1] && b[2] && a[1] + (b[2] - a[1]) * Math.min(1, f); },
  };
}

/// The numbers alone, so that nothing of the list or the look-up is kept.
function ownWidths(g, road, list) {
  const rest = list && typeof list.rest === 'number' ? list.rest : null; // given: a street has a sidewalk only where the list says so, not because another part of the same road has one
  const own = new Float32Array(g.nEdges * 2).fill(-1), P = {}, cells = new Map(), key = (x, z) => Math.floor(x / PIECE) * 65536 + Math.floor(z / PIECE);
  if (list) for (let i = 0; i < list.n; i++) { const [ax, az, bx, bz] = list.p.subarray(i * 4, i * 4 + 4), k = Math.max(1, Math.ceil(Math.sqrt((bx - ax) * (bx - ax) + (bz - az) * (bz - az)) / (PIECE / 2))); let last = null; for (let q = 0; q <= k; q++) { const c = key(ax + (bx - ax) * q / k, az + (bz - az) * q / k); if (c === last) continue; last = c; const l = cells.get(c); if (l) l.push(i); else cells.set(c, [i]); } }
  /// What the list says beside a point of a street, out: [left, right], -1 unknown. The nearest line that says something about a side counts, because a block may have a line for each.
  const at = (e, s, out) => {
    road.along(e, s, 0, P); const near = [OFF, OFF]; out[0] = out[1] = -1;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const k of cells.get(key(P.x + i * PIECE, P.z + j * PIECE)) || []) {
      const [ax, az, bx, bz] = list.p.subarray(k * 4, k * 4 + 4), dx = bx - ax, dz = bz - az, L = Math.sqrt(dx * dx + dz * dz) || 1, turn = (dx * P.tx + dz * P.tz) / L; if (Math.abs(turn) < 0.9) continue; const t = ((P.x - ax) * dx + (P.z - az) * dz) / (L * L); if (t < -0.05 || t > 1.05) continue;
      const d = Math.abs((P.x - ax) * dz - (P.z - az) * dx) / L; for (const q of [0, 1]) { const w = list.w[turn > 0 ? q : 1 - q][k]; if (w && d < near[q]) { near[q] = d; out[q] = w === NONE ? 0 : w / 10; } }
    }
  };
  const same = new Map(), W = [0, 0]; if (list) for (let e = 0; e < g.nEdges; e++) { if (g.edgeFlags[e] & 3) continue; const L = g.edgeLen[e], got = [[], []]; for (const f of [0.5, 0.25, 0.75]) { at(e, L * f, W); for (const q of [0, 1]) if (W[q] >= 0 || rest !== null) got[q].push(W[q] < 0 ? rest : W[q]); if (rest === null && got[0].length && got[1].length) break; }
    if (rest !== null) for (const l of got) l.sort((a, b) => a - b).shift(); // what most of it has
    for (const q of [0, 1]) if (got[q].length) { const w = own[e * 2 + q] = got[q][0] && Math.min(MOST_W, Math.max(LEAST_W, got[q][0])), n = g.edgeStreet ? g.edgeStreet[e] : 0; if (n) { const l = same.get(n); if (l) l.push(w); else same.set(n, [w]); } } }
  for (const l of same.values()) l.sort((a, b) => a - b);
  for (let e = 0; e < g.nEdges; e++) for (const q of [0, 1]) if (own[e * 2 + q] < 0) { const l = g.edgeStreet && same.get(g.edgeStreet[e]); own[e * 2 + q] = rest !== null ? rest : l && l.length > 2 ? l[l.length >> 1] : USUAL[Math.min(4, g.edgeClass ? g.edgeClass[e] : 0)]; }
  return own;
}

/** The driveways of a level's own JSON: { cuts: [[x, z, width], ...] }, in metres, each on the curb (tools/tracks/driveways.py), as parseDriveways() gives a town's. */
export function drivesOf({ cuts }) {
  const at = (v) => Math.floor(v / CELL), key = (c) => at(c[0]) * 65536 + at(c[1]), l = cuts.slice().sort((a, b) => key(a) - key(b)), cells = new Map(), col = (k) => Float32Array.from(l, (c) => c[k]);
  l.forEach((c, k) => { const q = cells.get(key(c)); if (q) q[1] = k + 1; else cells.set(key(c), [k, k + 1]); });
  return { cells, x: col(0), z: col(1), len: col(2) };
}

// @sec: width
/** How high the kerb is on a strip this wide, 0 to 1: a crack between two roadways is paved over, a median has its kerb. */
export const PARAPET = 0.9, WALL_W = 0.2; // m: how far the wall between two roadways goes on above the upper one, and how thick it is
export const rise = (w) => Math.min(1, Math.max(0, (w - 0.25) / 0.35));

/** Is no street at a place, at about this height? */
export const isFree = (road) => (x, z, y) => { const r = road.at(x, z, 0, 0, y); return !(r.onRoad && Math.abs(r.y - y) < 1.6); };

/** The rule for the width of a sidewalk: widthAt(e, s, side, full) beside a point of a kerb, as far as another street leaves room, and where that is less than both need, half of what is between the two kerbs, so that they meet in the middle. The same where the other roadway lies higher or lower on the slope: between them stands the wall. 0: no kerb here, the pavement goes on. */
export function walkWidth(g, road) {
  const P = {}, free = isFree(road);
  /// Is this stretch of a street the only one that can matter around here? Saves most of the looking.
  const alone = (e, x, z) => {
    const { x0, z0, nx, nz } = road.grid, i = Math.floor((x - x0) / 16), j = Math.floor((z - z0) / 16); return i >= 0 && j >= 0 && i < nx && j < nz && road.grid.only(j * nx + i, e) < 45;
  };
  /// Half the room up to a roadway on another level, or full.
  const beside = (e, x, z, y, ux, uz, full) => {
    if (g.edgeFlags[e] & 3) return full; const tx = P.tx, tz = P.tz, there = (d) => road.twin(x + ux * d, z + uz * d, tx, tz, y); let lo = 0, hi = 0; for (let d = 0.3; d < full * 2 + 0.3; d += 0.9) { const at = Math.min(d, full * 2); if (there(at)) { hi = at; break; } lo = at; }
    if (!hi) return full; for (let i = 0; i < 5; i++) { const m = (lo + hi) / 2; if (there(m)) hi = m; else lo = m; } return Math.min(full, Math.max(0.12, hi / 2)); // never without an edge: the wall hangs from it
  };
  return (e, s, side, full) => {
    const hw = g.edgeHalfW[e]; road.along(e, s, side * hw, P); const x = P.x, z = P.z, y = P.y; road.along(e, s, side * (hw + 1), P); const ux = P.x - x, uz = P.z - z; if (alone(e, x, z) && alone(e, x + ux * full * 2.7, z + uz * full * 2.7)) return full;
    const half = beside(e, x, z, y, ux, uz, full), open = (d) => free(x + ux * d, z + uz * d, y);
    if (!open(0.12) && !open(0.45)) return 0; // a junction may bulge a hand's width past the kerb
    const most = full * 2.7; let lo = 0.45, hi = 0; if (!open(lo)) { lo = 0.12; hi = 0.45; } else for (let d = 0.9; d < most + 0.9; d += 0.9) { const at = Math.min(d, most); if (!open(at)) { hi = at; break; } lo = at; }
    if (!hi) return half;
    for (let i = 0; i < 5; i++) { const m = (lo + hi) / 2; if (open(m)) lo = m; else hi = m; }
    open(hi + 0.05); const r = road.last; // a street over there has a sidewalk of its own to meet; the round edge of a junction has none on this side
    return r.edge >= 0 && Math.abs(r.lat) <= g.edgeHalfW[r.edge] ? Math.min(half, hi / 2 + 0.03) : Math.min(half, hi + 0.03);
  };
}

// @sec: height
/** Give a world sidewalks one can ride on. drives = parseDriveways(), or null for kerbs without driveways. */
export function createWalks(world, drives = null) {
  const g = world.graph, road = world.road, widthAt = walkWidth(g, road), wants = sidewalkWidths(g, road, world.widthList), widths = new Map(), cuts = new Map(), P = {}, none = [];
  /** The driveways of a street: [{ s, half, side }] along it, those that touch made one. side: -1 left, 1 right of the way from A to B. */
  function cutsOf(e) {
    let l = cuts.get(e); if (l) return l; cuts.set(e, l = none); if (!drives || g.edgeFlags[e] & 3) return l;
    const reach = g.edgeHalfW[e] + ON_KERB, seen = new Set(), found = []; for (let p = g.polyOff[e]; p < g.polyOff[e + 1] - 1; p++) {
      const x0 = Math.min(g.px[p], g.px[p + 1]) - reach, x1 = Math.max(g.px[p], g.px[p + 1]) + reach, z0 = Math.min(g.pz[p], g.pz[p + 1]) - reach, z1 = Math.max(g.pz[p], g.pz[p + 1]) + reach;
      for (let i = Math.floor(x0 / CELL); i <= Math.floor(x1 / CELL); i++) for (let j = Math.floor(z0 / CELL); j <= Math.floor(z1 / CELL); j++) { const c = drives.cells.get(i * 65536 + j); if (!c || seen.has(c)) continue; seen.add(c);
        for (let k = c[0]; k < c[1]; k++) { const at = onKerb(k); if (at && at[0] === e) found.push({ s: at[1], half: Math.min(6, drives.len[k] / 2), side: at[2] }); } }
    }
    found.sort((a, b) => a.side - b.side || a.s - b.s); const out = [];
    for (const c of found) { const o = out[out.length - 1]; if (o && o.side === c.side && c.s - c.half - FLARE < o.s + o.half + FLARE) { const a = o.s - o.half, b = Math.max(o.s + o.half, c.s + c.half); o.s = (a + b) / 2; o.half = (b - a) / 2; } else out.push({ ...c }); }
    cuts.set(e, out); return out;
  }
  const spots = new Map();
  /** The kerb a driveway lies on: [street, s, side], the nearest one of those around, or null. */
  function onKerb(k) {
    if (spots.has(k)) return spots.get(k); const x = drives.x[k], z = drives.z[k], { x0, z0, nx, nz } = road.grid, i = Math.floor((x - x0) / 16), j = Math.floor((z - z0) / 16); let best = ON_KERB, out = null;
    if (i >= 0 && j >= 0 && i < nx && j < nz) road.grid.each(j * nx + i, (p, e) => {
      if (g.edgeFlags[e] & 3) return; const dx = g.px[p + 1] - g.px[p], dz = g.pz[p + 1] - g.pz[p], L = Math.sqrt(dx * dx + dz * dz) || 1, t = ((x - g.px[p]) * dx + (z - g.pz[p]) * dz) / (L * L); if (t < -0.2 || t > 1.2) return;
      const lat = ((z - g.pz[p]) * dx - (x - g.px[p]) * dz) / L, d = Math.abs(Math.abs(lat) - g.edgeHalfW[e]); if (d < best) { best = d; out = [e, g.ps[p] + Math.min(1, Math.max(0, t)) * L, lat < 0 ? -1 : 1]; }
    });
    spots.set(k, out); return out;
  }
  delete world.widthList; road.beside(wants.own); // the ground keeps the street's height as far as its sidewalk goes
  /** How wide it is where nothing is in the way; 0: this side of the street has none. */
  const fullAt = (e, side) => (g.edgeFlags[e] & 1 && wants.of(e, side) ? BRIDGE_W : wants.of(e, side));
  /** Width at s, from places every 2 m that are looked at when first needed. */
  function wide(e, s, side) {
    const key = e * 2 + (side > 0 ? 1 : 0), len = g.edgeLen[e], n = Math.max(1, Math.ceil(len / STEP)), full = fullAt(e, side); if (!full) return 0; let w = widths.get(key); if (!w) widths.set(key, w = new Float32Array(n + 1).fill(-1));
    const f = Math.min(n, Math.max(0, s / len * n)), a = Math.floor(f), b = Math.min(n, a + 1); for (const i of [a, b]) if (w[i] < 0) w[i] = widthAt(e, len * i / n, side, full); return w[a] + (w[b] - w[a]) * (f - a);
  }
  /** How much the kerb is cut at s, 0 to 1. */
  const cutAt = (e, s, side) => { let c = 0; for (const o of cutsOf(e)) if (o.side === side) { const d = Math.abs(s - o.s) - o.half; if (d < FLARE) c = Math.max(c, d <= 0 ? 1 : 1 - d / FLARE); } return c; };
  /** Height above the street, d metres behind the kerb: up = rise(width), cut = cutAt(). */
  const heightAt = (d, up, cut) => { const low = KERB_M * (1 - cut) + LIP * cut; return up * (d >= APRON ? KERB_M : low + (KERB_M - low) * d / APRON); };
  const fences = new Map(), houses = world.collide, V = {}, near = 0.4;
  /** The wall between two roadways on different levels, at s: 1 this street is the upper one and the wall stands PARAPET higher than it, -1 it is the lower one, 0 none. Photos show such a wall at Broadway, Geary and 14th Avenue. */
  function fence(e, s, side) {
    const key = e * 2 + (side > 0 ? 1 : 0), len = g.edgeLen[e], n = Math.max(1, Math.ceil(len / STEP)); let l = fences.get(key);
    if (!l) { fences.set(key, l = new Int8Array(n + 1)); if (!(g.edgeFlags[e] & 3)) {
      for (let i = 0; i <= n; i++) { const w = wide(e, len * i / n, side); if (!(w > 0) || w >= fullAt(e, side)) continue; const hw = g.edgeHalfW[e]; road.along(e, len * i / n, side * (hw + w), V); if (road.at(V.x, V.z, 0, 0, V.y).onRoad) continue; /* another street joins here */ road.along(e, len * i / n, side * hw, V); l[i] = -road.twin(V.x - V.tz * side * (2 * w + near), V.z + V.tx * side * (2 * w + near), V.tx, V.tz, V.y); }
      for (let i = 0; i <= n;) { let j = i; while (j <= n && l[j] === l[i]) j++; if (l[i] && j - i < 4) l.fill(0, i, j); i = j; } // no stumps
    } }
    const f = Math.min(n, Math.max(0, s / len * n)), a = l[Math.floor(f)], b = l[Math.min(n, Math.ceil(f))]; return a === b ? a : 0;
  }
  const level = new Map(), HALF = GAUGE[0] / 2 + 0.1;
  /** How much of its kerb a sidewalk has at s because of tracks, 0 to 1, from places every 2 m: none where a rail of the city runs along the strip or crosses it. A narrow strip between two roadways counts as a whole, so that both halves are level. null: no track near this street. */
  function levels(e, side) {
    const key = e * 2 + (side > 0 ? 1 : 0); let l = level.get(key); if (l !== undefined) return l; const hw = g.edgeHalfW[e], len = g.edgeLen[e], n = Math.max(1, Math.ceil(len / STEP)), full = fullAt(e, side); l = null;
    for (let i = 0; i <= n; i++) { road.along(e, len * i / n, side * hw, V); if (world.rails.dist(V.x, V.z, 2 * full + HALF) === Infinity) continue; const w = wide(e, len * i / n, side); if (!(w > 0)) continue; const both = w < full - 0.05, half = both ? w : w / 2; road.along(e, len * i / n, side * (hw + half), V); if (world.rails.dist(V.x, V.z, half + HALF) < Infinity) (l || (l = new Float32Array(n + 1).fill(1)))[i] = 0; }
    if (l) { const k = len / n / EASE; for (let i = 1; i <= n; i++) l[i] = Math.min(l[i], l[i - 1] + k); for (let i = n - 1; i >= 0; i--) l[i] = Math.min(l[i], l[i + 1] + k); } level.set(key, l); return l;
  }
  const F = [];
  /// The sidewalk of a street that is not the nearest one: a wide one reaches behind a corner, or behind a narrower street. d: how far behind the nearest kerb.
  const reached = (x, z, y, out) => {
    road.flanks(x, z, y, F); let best = 0; for (let i = 0; i < F.length; i += 4) { const e = F[i], s = F[i + 1], side = F[i + 2], d = F[i + 3], w = g.edgeFlags[e] & 2 ? 0 : wide(e, s, side); if (!(w > 0) || d > w) continue; out.on = true; best = Math.max(best, heightAt(d, walks.raised(e, s, side, w), cutAt(e, s, side))); }
    if (out.on) { out.y = best; out.slope = 0; } return out;
  };
  const walks = {
    houses, fence,
    /** How high the kerb is at s, 0 to 1, where the sidewalk is w wide: rise(w), and none where a track of Muni runs (rails.js). */
    raised(e, s, side, w) { const l = world.rails && side && levels(e, side); if (!l) return rise(w); const n = l.length - 1, f = Math.min(n, Math.max(0, s / g.edgeLen[e] * n)), a = Math.floor(f), b = Math.min(n, a + 1); return rise(w) * (l[a] + (l[b] - l[a]) * (f - a)); },
    /** The same at the round corner of a junction, by the distance to the track. */
    corner(x, z) { return world.rails ? Math.min(1, Math.max(0, world.rails.dist(x, z, HALF + 1 + EASE) - HALF - 1) / EASE) : 1; },
    /** The places along a street where that begins or ends to change: drawing needs a corner there. */
    bends(e) { const out = new Set(); if (world.rails) for (const side of [-1, 1]) { const l = levels(e, side); if (l) for (let i = 1; i + 1 < l.length; i++) if (Math.abs(l[i - 1] + l[i + 1] - 2 * l[i]) > 1e-4) out.add(g.edgeLen[e] * i / (l.length - 1)); } return [...out].sort((a, b) => a - b); },
    real: !!drives, // are these the city's driveways?
    cutsOf, cutAt, heightAt, wide, fullAt, cornerWidth: wants.corner,
    /** The sidewalk under a point (x, z) beside a street: what road.at() said of it goes in, y: the street's height there. out: { on, y, slope } above the street (m), rising away from it. */
    at(e, s, side, d, out, x, z, y) { own(e, s, side, d, out, x, z); return out.on || d <= 0 || y === undefined ? out : reached(x, z, y, out); },
  };
  /// The same for the nearest street alone.
  function own(e, s, side, d, out, x, z) {
      out.on = false; out.y = out.slope = 0; if (g.edgeFlags[e] & 2 || d <= 0) return out; let most = fullAt(e, side); if (!side && x !== undefined && !(g.edgeFlags[e] & 1)) { const n = s * 2 < g.edgeLen[e] ? g.edgeA[e] : g.edgeB[e]; most = wants.corner(n, x - g.nodeX[n], z - g.nodeZ[n]); } if (!most || d >= most + EDGE) return out;
      const w = side ? wide(e, s, side) : most, up = side && w > 0 ? walks.raised(e, s, side, w) : x === undefined ? 1 : walks.corner(x, z), cut = side ? cutAt(e, s, side) : 0; // no width: the round corner of a junction, which has its kerb
      if (d > most) { out.y = heightAt(most, up, cut) * (1 - (d - most) / EDGE); return out; } out.on = true; out.y = heightAt(d, up, cut); if (d < APRON) out.slope = up * (KERB_M - LIP) * cut / APRON; return out;
  }
  // the wall is solid from both sides
  world.collide = (x, z, r, out = {}, y = undefined) => {
    houses(x, z, r, out, y); const o = road.at(out.x, out.z, 0, 0, y); if (!o.found || o.edge < 0) return out;
    const { edge, s, lat } = o /* copied: fence() asks road.at() again, which answers in the same object */, side = lat < 0 ? -1 : 1; if (!fence(edge, s, side)) return out; const over = (side * lat - g.edgeHalfW[edge]) - (wide(edge, s, side) - WALL_W - r); if (over <= 0) return out;
    road.along(edge, s, 0, V); const nx = V.tz * side, nz = -V.tx * side; out.x += nx * over; out.z += nz * over; out.nx += nx; out.nz += nz; out.hits++; const l = Math.sqrt(out.nx * out.nx + out.nz * out.nz) || 1; out.nx /= l; out.nz /= l; return out;
  };
  world.walks = walks; return walks;
}
