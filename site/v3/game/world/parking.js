/* Parked cars: where they stand, what bumps into them, and how they are knocked about. No DOM, no three.js, deterministic (CONTRACTS.md sections 3 and 4).
   Where: worked out from a street's number the first time anybody comes near, so it is the same on every device. Some neighbourhoods, streets and sides are full and others
     nearly empty; cars stand in uneven rows broken by driveways (the city's own where world.walks has them, made up elsewhere), and now and then one is in the driveway, nose to the house.
     Streets with their real width from the city's curb records (MEASURED) have the cars on the road along the kerb, on both sides, one or none: whatever leaves room for the
     traffic and a clear way down the middle (kerbs). On the others they stand past the road edge.
   Knocked: a car somebody ran into is "loose". Loose cars slide, spin, hop, bounce off houses and set off the cars they hit. They come to rest where they end up; traffic waits
     behind them; and once nobody is near they are gone and the street is as it was. Only the loose ones are saved with a ride.
   world.parking exists where cars are solid (createParking); without it nothing here runs. */
import { sin, cos, atan2, clamp, wrap } from '../core/dmath.js';
import { hashInt, hashNum, HASH0 } from '../core/hash.js';
import { DT, SLOW_EVERY } from '../core/const.js';
import { lanesOn } from '../traffic/network.js';

export const HALF_L = 2.15 * 1.15, HALF_W = 0.9 * 1.15;  // m, half the plain car as drawn (render/dress.js CAR_SCALE)
const SHAPES = [[1, 1, 1], [0.87, 1, 0.96], [1.05, 1.14, 1.04], [1.1, 1.32, 1.05]], SHARE = [0.52, 0.72, 0.93]; // saloon, small, tall, van: length, height, width
const OUT = 1.1, ROOF = 1.5;                            // m a car's middle stands past the road edge; m above the road from which one goes over it, as with moving cars
const KEEP = 6, LOT = 7.6, CUT = 1.9;                   // m kept free by a junction, from one house to the next, and half a driveway's width
const ROOM = 0.3;                                       // m a parked car keeps from a driveway of the city's list (world.walks)
const DRIVE_AT = 2.8;                                   // m past the road edge where a car in a driveway begins: people on foot pass in front of it (npc/crowd.js KERB)
const CELL = 32, REACH = 14, LEVEL = 3;                 // look-up squares, how far from a street its cars can be, and what counts as another level (m)
const GRIP = 6.5, SPIN_GRIP = 5, G = 9.8, R = 0.95;     // m/s2 and rad/s2 a sliding car loses; radius of the three circles a loose car meets things with
const MOST = 40, REST = 25 * 60, LONG = 90 * 60;        // loose cars at most; ticks at rest before one may go, and may go though the player is only 25 m away
const ROW = 17;                                         // numbers saved for each loose car

export const MEASURED = 8;                              // graph.edgeFlags bit, from tools/game/build_roads.py --curbs
const IN = 1.15, STRIP = 2.4;                           // m from the kerb to a car's middle on a measured street, and the width it takes there at most
const CLEAR = 9.7, WIDE = 11;                           // m left free beside cars on one side; and between two rows, or on a run
const BUS = 1.45;                                       // m half a bus, and a hand's width

const NONE = [];

/** Which kerbs of a measured street have cars: { l, r } (left and right along the edge) (none where there is no room), or null where they stand past the edge, for lack of a measured width. run: a hill run goes down it. */
export function kerbs(g, e, run = false) {
  if (!(g.edgeFlags[e] & MEASURED)) return null; const w = 2 * g.edgeHalfW[e], L = lanesOn(w, g.edgeLanesF[e], g.edgeLanesB[e], true), traffic = (L.f + L.b - 1) * L.w / 2 + BUS;
  const fits = w / 2 - STRIP >= traffic, n = !fits ? 0 : !run && w - 2 * STRIP >= WIDE ? 2 : w - STRIP >= (run ? WIDE : CLEAR) ? 1 : 0; if (n !== 1) return { l: n > 0, r: n > 0 };
  const a = g.polyOff[e], b = g.polyOff[e + 1] - 1, dx = g.px[b] - g.px[a], dz = g.pz[b] - g.pz[a], ahead = (Math.abs(dx) > Math.abs(dz) ? dx : dz) > 0, r = (hash(g.edgeStreet[e], 5, 60) < 0.5) === ahead; return { l: !r, r }; // the same side all along a street
}

/** 0..1 from three whole numbers. */
const hash = (a, b, c) => { let h = Math.imul(a ^ 0x9e3779b9, 2246822519) ^ Math.imul(b + 1, 3266489917) ^ Math.imul(c + 7, 668265263); h = Math.imul(h ^ (h >>> 15), 2246822519); return ((h ^ (h >>> 13)) >>> 0) / 4294967296; };
/** A slow wave over the city, 0..1: how full a neighbourhood is. */
function area(x, z) {
  const u = x / 420, v = z / 420, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, p = a * a * (3 - 2 * a), q = b * b * (3 - 2 * b);
  return (hash(i, j, 91) * (1 - p) + hash(i + 1, j, 91) * p) * (1 - q) + (hash(i, j + 1, 91) * (1 - p) + hash(i + 1, j + 1, 91) * p) * q;
}

/** Do two parked cars stand in each other, or closer than 0.3 m? */
function clash(a, b) {
  const dx = b.x - a.x, dz = b.z - a.z; if (dx * dx + dz * dz > 49 || Math.abs(a.y - b.y) > LEVEL) return false;
  for (const [h, l, o] of [[a.h, a.halfL, a], [a.h + 1.5707963267948966, a.halfW, a], [b.h, b.halfL, b], [b.h + 1.5707963267948966, b.halfW, b]]) {
    const c = cos(h), n = sin(h), q = o === a ? b : a, wide = Math.abs(cos(q.h) * c + sin(q.h) * n) * q.halfL + Math.abs(cos(q.h) * n - sin(q.h) * c) * q.halfW; if (Math.abs(dx * c + dz * n) > l + wide + 0.3) return false;
  }
  return true;
}

/** Half the width that is free to ride at a place: sf = world.surface() there. */
export const freeHalf = (world, sf) => { const f = world.graph && world.graph.edgeFree; return (f && sf.edge >= 0 ? f[sf.edge] : sf.halfW) || 4; };

/** The cars parked on edge e, kerb = kerbs(): [{ x, y, z, h, fy, ry, shape, paint, halfL, halfW }], true metres. h: the way it points; fy, ry: how steeply the ground rises ahead of it and to its right. paint: 0..1. */
export function parkedOn(world, e, kerb = null, bays = world.bays) {
  const g = world.graph, len = g.edgeLen[e], half = g.edgeHalfW[e], cars = []; if (g.edgeFlags[e] & 3) return cars; // bridges and tunnels stay bare
  const s0 = g.nodeR[g.edgeA[e]] + KEEP, s1 = len - g.nodeR[g.edgeB[e]] - KEEP; if (s1 - s0 < 6) return cars;
  const p = {}, sf = {}, hit = {}, oneWay = !g.edgeLanesB[e], y0 = {};
  /** Nothing of a car may stand on a street, in a house or at a bus stop. own: it stands on this street, but not on a crossing or another one. */
  const fits = (x, z, y, h, hl, hw, own) => {
    if (bays && bays.some((b) => (x - b.x) * (x - b.x) + (z - b.z) * (z - b.z) < b.r * b.r)) return false; const c = cos(h), n = sin(h);
    for (const a of [-1, 0, 1]) for (const b of [-1, 1]) { world.surface(x + c * a * hl - n * b * (hw - 0.15), z + n * a * hl + c * b * (hw - 0.15), 0, 0, sf); if (sf.onRoad && Math.abs(sf.y - y) < LEVEL && !(own && sf.edge === e && sf.node < 0)) return false; }
    for (const a of [-0.65, 0, 0.65]) if (world.collide(x + c * a * hl, z + n * a * hl, hw + 0.1, hit).hits) return false; return true;
  };
  const add = (x, z, y, h, k, i, own = false) => {
    const t = hash(e, i, k + 30), shape = t < SHARE[0] ? 0 : t < SHARE[1] ? 1 : t < SHARE[2] ? 2 : 3, hl = HALF_L * SHAPES[shape][0], hw = HALF_W * SHAPES[shape][2]; if (!fits(x, z, y, h, hl, hw, own)) return 0;
    if (own) { world.surface(x, z, 0, 0, sf); if (Math.abs(sf.lat) - hw < half - STRIP) return 0; } // a street that curls back on itself
    const c = cos(h), n = sin(h), at = (dx, dz) => world.surface(x + dx, z + dz, 0, 0, y0, y).y, a = at(c * 1.7, n * 1.7), b = at(-c * 1.7, -n * 1.7), l = at(n * 0.8, -c * 0.8), r = at(-n * 0.8, c * 0.8), fy = (a - b) / 3.4, ry = (r - l) / 1.6, mid = (a + b) / 2;
    if (Math.abs(fy) > 0.4 || Math.abs(ry) > 0.4 || Math.abs((l + r) / 2 - mid) > 0.25) return 0; // broken ground
    const c1 = { x, y: mid, z, h, fy, ry, shape, paint: hash(e, i, k + 2), halfL: hl, halfW: hw }; if (cars.some((q) => clash(q, c1))) return 0; cars.push(c1); return hl;
  };
  world.road.along(e, len / 2, 0, p); const near = area(p.x, p.z), street = hash(e, 0, 20);
  for (const side of [-1, 1]) {
    const k = side < 0 ? 0 : 1, full = clamp(1.62 * (0.4 * near + 0.35 * street + 0.25 * hash(e, k, 21)) - (g.edgeClass[e] > 2 ? 0.12 : 0) - 0.06, 0.05, 0.94), cuts = []; // full: how taken this side is
    for (let i = g.homeOff ? g.homeOff[e] : 0, n = g.homeOff ? g.homeOff[e + 1] : 0; i < n; i++) if (g.homeSide[i] === side) cuts.push([g.homeS[i], CUT]); // traffic drives in and out here
    const real = world.walks && world.walks.real ? world.walks.cutsOf(e).filter((o) => o.side === side) : null; // where the city knows the driveways, those; elsewhere made up, about four in ten houses
    if (real) for (const o of real) cuts.push([o.s, o.half + ROOM]);
    if (g.edgeClass[e] < 3) for (let i = 0, s = real ? 0 : s0 + 2 + LOT * hash(e, k, 22); real ? i < real.length : s < s1 - 2; s += LOT, i++) {
      if (real ? real[i].half > 3 || real[i].s < s0 || real[i].s > s1 : hash(e, i, k + 24) > 0.42) continue; const at = real ? real[i].s : s + 2 * hash(e, i, k + 26) - 1; if (!real) { if (cuts.some((c) => Math.abs(c[0] - at) < 2 * CUT)) continue; cuts.push([at, CUT]); }
      if (hash(e, i, k + 28) > 0.8) continue; world.road.along(e, at, side * (half + DRIVE_AT + HALF_L * 1.1 + 0.7 * hash(e, i, k + 32)), p); // someone is at home
      const x = p.x, z = p.z, y = world.surface(x, z, 0, 0, sf).y, into = atan2(p.tx * side, -p.tz * side); if (Math.abs(y - p.y) > 2.5) continue; // yards far above or below the street are no driveway
      let house = false; for (let d = HALF_L; d < 11 && !house; d += 1.2) house = world.collide(x + cos(into) * d, z + sin(into) * d, 0.8, hit).hits > 0;
      if (house) add(x, z, y, wrap(into + (hash(e, i, k + 34) < 0.25 ? 3.141592653589793 : 0) + 0.06 * (hash(e, i, k + 36) - 0.5)), k, 1000 + i);
    }
    if (kerb && !(side < 0 ? kerb.l : kerb.r)) continue;
    for (let i = 0, s = s0 + 3 * hash(e, k, 23); s <= s1 && i < 120; i++) {
      if (hash(e, i, k + 40) > full) { s += 3 + 11 * hash(e, i, k + 42) * hash(e, i, k + 44); continue; } // room to park
      const at = s + HALF_L; if (at > s1) break; const c = cuts.find((q) => Math.abs(q[0] - at) < q[1] + HALF_L); if (c) { s = Math.max(s + 0.5, c[0] + c[1]); continue; }
      world.road.along(e, at, side * (kerb ? half - IN - 0.1 * hash(e, i, k + 46) : half + OUT + 0.2 * hash(e, i, k + 46)), p); const way = oneWay ? 1 : side, hl = add(p.x, p.z, p.y, wrap(atan2(p.tz * way, p.tx * way) + (kerb ? 0.03 : 0.07) * (hash(e, i, k + 48) - 0.5)), k, i, !!kerb);
      s += (hl ? HALF_L + hl : 4) + 0.6 + 1.5 * hash(e, i, k + 50) * hash(e, i, k + 52);
    }
  }
  return cars;
}

export { IN, ROOM, SHAPES };
export const PARKED_ID = '-cars'; // at the end of session.worldId where cars are solid: the same ride goes another way there

/** Which streets can have a car near a place: (x, z) -> their numbers, in order. In two plain arrays, 2 MB for the whole city. */
function edgeCells(g) {
  const each = (fn) => { for (let e = 0; e < g.nEdges; e++) if (!(g.edgeFlags[e] & 3)) for (let q = g.polyOff[e]; q < g.polyOff[e + 1] - 1; q++) {
    const m = g.edgeHalfW[e] + REACH; fn(e, Math.floor((Math.min(g.px[q], g.px[q + 1]) - m) / CELL), Math.floor((Math.max(g.px[q], g.px[q + 1]) + m) / CELL), Math.floor((Math.min(g.pz[q], g.pz[q + 1]) - m) / CELL), Math.floor((Math.max(g.pz[q], g.pz[q + 1]) + m) / CELL));
  } };
  let i0 = Infinity, i1 = -Infinity, j0 = Infinity, j1 = -Infinity; each((e, a, b, c, d) => { i0 = Math.min(i0, a); i1 = Math.max(i1, b); j0 = Math.min(j0, c); j1 = Math.max(j1, d); }); if (i1 < i0) return () => NONE;
  const w = i1 - i0 + 1, n = w * (j1 - j0 + 1), go = new Uint32Array(n + 1), last = new Int32Array(n);
  const walk = (put) => { last.fill(-1); each((e, a, b, c, d) => { for (let j = c; j <= d; j++) for (let i = a; i <= b; i++) { const k = (j - j0) * w + i - i0; if (last[k] !== e) { last[k] = e; put(k, e); } } }); };
  walk((k) => { go[k + 1]++; }); for (let k = 0; k < n; k++) go[k + 1] += go[k]; const items = new (g.nEdges > 65535 ? Uint32Array : Uint16Array)(go[n]), fill = go.slice(); walk((k, e) => { items[fill[k]++] = e; });
  return (x, z) => { const i = Math.floor(x / CELL), j = Math.floor(z / CELL); if (!(i >= i0 && i <= i1 && j >= j0 && j <= j1)) return NONE; const k = (j - j0) * w + i - i0; return items.subarray(go[k], go[k + 1]); };
}

/** The street of each run on which its end zone will stand: going back up from the finish, the first with a kerb where cars park. Told from the streets alone: a server that has no houses and no driveways, and so
    cannot tell the very place, must send its traffic and skaters the same way (server/relay/city.mjs). */
function lastKerbs(g, routes) {
  const out = new Set(); for (const r of routes || []) for (let k = (r.edges || []).length - 1; k >= 0; k--) { const q = kerbs(g, r.edges[k][0]); if (q && (q.l || q.r)) { out.add(r.edges[k][0]); break; } } return out;
}

/** Make the cars of this world solid: sets world.parking, and world.meet(x, z, r, out, y, up), which is world.collide with the parked cars. up: how high above the road (m).
    graph.edgeFree: half of each street's width that parked cars leave free. routes = loadWorld().routes, the runs.
    only: just these cars, each as parkedOn() gives it plus its edge, in place of the city's rule: a level's (world/endzone.js).
    zones: or beside the city's own cars those of these end zones, which come first. The one that is the player's to take is not solid, and nobody else parks there. */
export function createParking(world, routes = [], only = null, zones = null) {
  const g = world.graph, raw = new Map(), made = new Map(), sf = {}, box = {}, wall = {}; let bays = null, told = '', loose = [], version = 0, ticks = 0;
  const runs = new Set((routes || []).flatMap((r) => (r.edges || []).map(([e]) => e))); g.edgeFree = Float32Array.from(g.edgeHalfW);
  for (let e = 0; e < g.nEdges; e++) { const k = kerbs(g, e, runs.has(e)); if (k && (k.l || k.r)) g.edgeFree[e] -= STRIP; }
  if (zones) for (const e of lastKerbs(g, routes)) if (g.edgeFree[e] === g.edgeHalfW[e]) g.edgeFree[e] -= STRIP;
  const own = new Map(); for (const q of zones || []) q.cars.forEach((c, k) => { if (!own.has(c.edge)) own.set(c.edge, []); own.get(c.edge).push({ ...c, mine: k === q.mine }); });
  /** The city's cars of street e where the ones of an end zone stand on it too. */
  const beside = (e, l) => { const z = own.get(e); return z ? [...z.filter((c) => !c.mine), ...l.filter((c) => !z.some((q) => clash(q, c)))] : l; };
  let cells = null; const about = (x, z) => (cells ||= edgeCells(g))(x, z); // made when somebody first asks: a relay never does
  /** Bus stops are known once the city runs (npc/crowd.js): then the streets are laid out anew without cars there. */
  function fresh() {
    if (world.bays === bays) return; bays = world.bays; const now = JSON.stringify(bays || []); if (now !== told) { told = now; raw.clear(); made.clear(); version++; }
  }
  const all = (e) => { let l = raw.get(e); if (!l) raw.set(e, l = only ? only.filter((c) => c.edge === e) : beside(e, parkedOn(world, e, kerbs(g, e, runs.has(e)) || undefined))); return l; };
  const on = (e) => { fresh(); let l = made.get(e); if (!l) { made.set(e, l = all(e).filter((c) => !about(c.x, c.z).some((o) => o < e && all(o).some((q) => clash(q, c))))); l.forEach((c, i) => { c.key = e * 128 + i; c.gone = loose.some((q) => q.key === c.key); }); } return l; };
  const store = (key) => on(Math.floor(key / 128))[key % 128];

  // @sec: touching
  /** The car nearest to a circle, out: { car, gap, nx, nz }; gap below 0 overlaps, n points from the car to the circle. skip: a loose car that does not count. */
  function closest(x, z, r, y, out, skip = null) {
    out.car = null; out.gap = 1e9; const l = about(x, z);
    const look = (c) => {
      const dx = x - c.x, dz = z - c.z, far = c.halfL + c.halfW + r + 0.5; if (dx > far || dx < -far || dz > far || dz < -far || (y === y && y !== undefined && Math.abs(c.y - y) > LEVEL)) return;
      const co = cos(c.h), si = sin(c.h), a = dx * co + dz * si, b = -dx * si + dz * co, ea = a - clamp(a, -c.halfL, c.halfL), eb = b - clamp(b, -c.halfW, c.halfW), d = Math.sqrt(ea * ea + eb * eb); let la, lb, gap;
      if (d > 1e-6) { la = ea / d; lb = eb / d; gap = d - r; } else { const pa = c.halfL - Math.abs(a), pb = c.halfW - Math.abs(b); if (pa < pb) { la = a < 0 ? -1 : 1; lb = 0; gap = -pa - r; } else { la = 0; lb = b < 0 ? -1 : 1; gap = -pb - r; } }
      if (gap >= out.gap) return; out.car = c; out.gap = gap; out.nx = la * co - lb * si; out.nz = la * si + lb * co;
    };
    for (const e of l) for (const c of on(e)) if (!c.gone) look(c);
    for (const c of loose) if (c !== skip && c.up < 1) look(c); return out;
  }
  world.meet = (x, z, r, out = {}, y = undefined, up = 0) => {
    world.collide(x, z, r, out); if (up > ROOF) return out;
    for (let k = 0; k < 4; k++) {
      closest(out.x, out.z, r, y, box); if (!box.car || box.gap > -1e-7) return out;
      out.x -= box.nx * box.gap; out.z -= box.nz * box.gap; let nx = out.nx + box.nx, nz = out.nz + box.nz; out.hits++; const n = Math.sqrt(nx * nx + nz * nz); if (n > 1e-9) { nx /= n; nz /= n; } out.nx = nx; out.nz = nz;
      world.collide(out.x, out.z, r, wall); if (wall.wedged) break; if (wall.hits) { out.x = wall.x; out.z = wall.z; out.nx += wall.nx; out.nz += wall.nz; const m = Math.sqrt(out.nx * out.nx + out.nz * out.nz); if (m > 1e-9) { out.nx /= m; out.nz /= m; } }
    }
    out.wedged = true; return out; // between a car and a house, with no room
  };

  // @sec: loose cars
  function put(c) { if (loose.length >= MOST) { let old = 0; for (let i = 1; i < loose.length; i++) if (loose[i].rest > loose[old].rest) old = i; drop(old); } loose.push(c); version++; return c; }
  function drop(i) { const c = loose[i]; loose.splice(i, 1); if (c.key >= 0) { const s = store(c.key); if (s) s.gone = false; } version++; }
  const row = (o) => ({ key: -1, id: -1, kind: 0, x: 0, y: 0, z: 0, h: 0, vx: 0, vz: 0, w: 0, up: 0, vy: 0, tip: 0, tipV: 0, awake: 1, rest: 0, side: 0, ...o });
  const outfit = (c) => { const s = c.key >= 0 ? store(c.key) : null; c.halfL = s ? s.halfL : 2.4; c.halfW = s ? s.halfW : 1; c.shape = s ? s.shape : 0; c.paint = s ? s.paint : 0; c.x0 = c.x; c.y0 = c.y; c.z0 = c.z; c.h0 = c.h; c.up0 = c.up; c.tip0 = c.tip; return c; };
  /** The loose car that a car now is. */
  const free = (c) => { if (c.awake !== undefined) return c; c.gone = true; return put(outfit(row({ key: c.key, x: c.x, y: c.y, z: c.z, h: c.h }))); };
  /** Push car c: dvx, dvz m/s more, from a hit on its side facing (nx, nz). */
  function hit(c, dvx, dvz, nx, nz, spin, hop) { if (api.fixed) return c; c = free(c); c.vx += dvx; c.vz += dvz; c.w = clamp(c.w + spin, -7, 7); if (hop > c.vy) c.vy = hop; if (hop > 0) c.tipV = clamp(-spin * 0.5, -1.6, 1.6); c.awake = 1; c.rest = 0; return c; }

  function slide(c) {
    c.x0 = c.x; c.y0 = c.y; c.z0 = c.z; c.h0 = c.h; c.up0 = c.up; c.tip0 = c.tip; if (!c.awake) { c.rest++; return; }
    if (c.up > 0 || c.vy > 0) { c.vy -= G * DT; c.up += c.vy * DT; c.tip += c.tipV * DT; if (c.up <= 0) { c.up = 0; c.vy = c.vy < -2.5 ? -c.vy * 0.28 : 0; c.tipV *= -0.3; } }
    const v = Math.sqrt(c.vx * c.vx + c.vz * c.vz);
    if (c.up <= 0) { const k = v > GRIP * DT ? 1 - (GRIP * DT) / v : 0; c.vx *= k; c.vz *= k; c.w -= clamp(c.w, -SPIN_GRIP * DT, SPIN_GRIP * DT); c.tip *= 0.86; if (Math.abs(c.tip) < 0.004) c.tip = 0; }
    c.x += c.vx * DT; c.z += c.vz * DT; c.h = wrap(c.h + c.w * DT);
    for (let k = -1; k <= 1; k++) { // houses, then other cars
      const a = k * (c.halfL - R), co = cos(c.h), si = sin(c.h), x = c.x + co * a, z = c.z + si * a; world.collide(x, z, R, wall);
      if (wall.hits) { if (!wall.wedged) { c.x += wall.x - x; c.z += wall.z - z; } const n = c.vx * wall.nx + c.vz * wall.nz; if (n < 0) { c.vx -= 1.25 * n * wall.nx; c.vz -= 1.25 * n * wall.nz; c.w = clamp(c.w + 0.12 * n * (co * wall.nz - si * wall.nx) * -k, -7, 7); } if (wall.wedged) { c.vx = c.vz = 0; } }
      if (c.up > ROOF) continue; closest(c.x + co * a, c.z + si * a, R, c.y, box, c); if (!box.car || box.gap >= 0) continue;
      const o = box.car, nx = box.nx, nz = box.nz, n = (c.vx - (o.vx || 0)) * nx + (c.vz - (o.vz || 0)) * nz, back = Math.min(0.25, -box.gap); c.x += nx * back; c.z += nz * back; if (n >= 0) continue;
      c.vx -= nx * n * 0.6; c.vz -= nz * n * 0.6; c.w *= 0.8; if (n < -1) hit(o, nx * n * 0.55, nz * n * 0.55, nx, nz, clamp((k || 1) * n * 0.12, -2, 2), n < -8 ? 1.2 : 0);
    }
    world.surface(c.x, c.z, 0, 0, sf, c.y); c.y = sf.y; if (c.up <= 0 && c.vy <= 0 && c.vx * c.vx + c.vz * c.vz < 0.01 && Math.abs(c.w) < 0.05 && c.tip === 0) { c.vx = c.vz = c.w = c.vy = c.tipV = 0; c.awake = c.side = 0; }
  }

  const api = {
    /** With others online: solid, but nobody can move them, because a knocked car is only on one's own device. */ fixed: false,
    on, closest, get loose() { return loose; }, /** Goes up when a car leaves its place or is back in it. */ get version() { fresh(); return version; },
    /** What a driver runs into. body: { x, z, vx, vz, y } of the one who drives, (nx, nz) from car to driver, rel: how fast they met. through: it is knocked out of the way; otherwise only shoved, share of rel. */
    hit(c, body, nx, nz, rel, through, share) { // returns the loose car it now is
      const v = Math.sqrt(body.vx * body.vx + body.vz * body.vz) || 1, tx = body.vx / v, tz = body.vz / v, off = (c.x - body.x) * -tz + (c.z - body.z) * tx, side = off < 0 ? -1 : 1; // off: to the right of the driver's way
      if (api.fixed) return c; if (!through) return hit(c, -nx * rel * share, -nz * rel * share, nx, nz, side * Math.min(1.2, rel * 0.08), 0);
      const k = Math.min(rel, 26); c = hit(c, 0, 0, nx, nz, side * (1 + k * 0.16), 1.6 + k * 0.13); c.side = side; c.vx = body.vx * 1.12 - tz * side * k * 0.42; c.vz = body.vz * 1.12 + tx * side * k * 0.42; // thrown ahead and to the side it was on
      return c;
    },
    /** Move a car out of a driver's way, d metres along (nx, nz). */
    shift(c, nx, nz, d) { if (api.fixed) return; c = free(c); c.x += nx * d; c.z += nz * d; c.awake = 1; c.rest = 0; },
    /** A car of the traffic, just taken off its lane: { id, kind, x, y, z, h, speed }. */
    adopt: (q) => put(outfit(row({ id: q.id, kind: q.kind, x: q.x, y: q.y, z: q.z, h: q.h, vx: cos(q.h) * q.speed, vz: sin(q.h) * q.speed }))),
    /** One tick (60 Hz). at: where the player is. */
    step(at) {
      ticks++; for (let i = 0; i < loose.length; i++) slide(loose[i]); if (ticks % SLOW_EVERY) return;
      for (let i = loose.length - 1; i >= 0; i--) { const c = loose[i]; if (c.awake) continue; const d = (c.x - at.x) * (c.x - at.x) + (c.z - at.z) * (c.z - at.z); if (d > 160 * 160 || (c.rest > REST && d > 70 * 70) || (c.rest > LONG && d > 25 * 25)) drop(i); }
    },
    /** What stands in the way of traffic: calls fn(x, z, y, h, halfL, halfW) for every loose car. */
    wrecks(fn) { for (const c of loose) fn(c.x, c.z, c.y, c.h, c.halfL, c.halfW); },
    hash() { let h = hashInt(HASH0, loose.length); for (const c of loose) for (const v of [c.key, c.x, c.z, c.h, c.vx, c.vz, c.up]) h = hashNum(h, v); return h; },
    clear() { while (loose.length) drop(loose.length - 1); },
    save() { const o = [ticks % SLOW_EVERY, loose.length]; for (const c of loose) o.push(c.key, c.id, c.kind, c.x, c.y, c.z, c.h, c.vx, c.vz, c.w, c.up, c.vy, c.tip, c.tipV, c.awake, c.rest, c.side); return o; },
    load(o) {
      api.clear(); ticks = o[0]; for (let i = 0, a = 2; i < o[1]; i++, a += ROW) { const [key, id, kind, x, y, z, h, vx, vz, w, up, vy, tip, tipV, awake, rest, side] = o.slice(a, a + ROW), c = outfit(row({ key, id, kind, x, y, z, h, vx, vz, w, up, vy, tip, tipV, awake, rest, side })); if (key >= 0) { const s = store(key); if (s) s.gone = true; } loose.push(c); }
      version++;
    },
  };
  world.parking = api; return api;
}
