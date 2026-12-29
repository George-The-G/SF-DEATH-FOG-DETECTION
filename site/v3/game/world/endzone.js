/* The bottom of a level outside San Francisco: a row of parked cars on the shoulder, one of which you get into to drive back up (modes/drive_up.js), and how far
   somebody is off the road. Worked out from the road and the ground alone, so every new level has its cars with no hand work, and the same ones on every device.
   Nobody pushes uphill (docs/game/DESIGN.md): this is to a level what the bus is to San Francisco. No DOM, no three.js, deterministic (CONTRACTS.md sections 3 and 4).
     world.endZones = endZones(world, routes)        // app.js, before createParking(world, routes, parkedAt(world.endZones))
     offRoad(world, x, z, y) -> metres past the road and its curb, 0 on them. */
import { atan2, cos, sin } from '../core/dmath.js';
import { TICK_HZ } from '../core/const.js';
import { makeRoute } from '../core/routes.js';
import { SIDEWALK_M } from './roads.js';
import { HALF_L, HALF_W, SHAPES } from './parking.js';

const CARS = 5, FEWEST = 2, GAP = 6.6;             // cars in a row, the fewest that still are one, and from one to the next (m)
const OUT = 1.25;                                  // from the road's edge to the middle of a car: all of it is off the road
const LAST = 6, NEAR = 130, FAR = 600, STEP = 3;   // the row ends this far before the finish at the latest, and starts this far before it at the most; where there is no room, further up (m)
const DROP = 1.2, LEVEL = 0.5;                     // the ground beside a car falls by less than this, or a guardrail stands there; a car is this near the height of its road (m)
const SAME_END = 60, AROUND = 14, PAST = 60, THROUGH = 8;       // runs that finish this close together share their cars; what counts as the end zone, round a car and round the finish; a run this near a place goes through it (m)
const LOW = 3.5, CROWN = 1.9;                       // a crown that starts lower than this (m) is in a car's way, and reaches so many times its radius at the most
export const MY_CAR = 0xf2f4f7;                     // the paint of the one you drive
const PAINT = [0.12, 0.83, 0.47, 0.29, 0.66], KINDS = [0, 3, 2, 0, 1]; // what the cars are (parking.js SHAPES) and their paint
const d2 = (a, b) => (a.x - b.x) * (a.x - b.x) + (a.z - b.z) * (a.z - b.z);

/** A car on the shoulder at s metres down the route, side 1 right or -1 left, or null where none can stand. easy: also behind a guardrail or on uneven ground. */
function carAt(world, route, s, side, k, easy) {
  const p = route.at(s, {}), o = {}, c = world.surface(p.x, p.z, p.tx, p.tz, {}); if (c.edge < 0 || c.node >= 0 || world.graph.edgeFlags[c.edge] & 3) return null; // not at a crossing, on a bridge or in a tunnel
  const walk = world.walks ? world.walks.wide(c.edge, c.s, side) : 0, lat = side * (c.halfW + walk + OUT) - c.lat, // behind the sidewalk, if there is one
    x = p.x - c.tz * lat, z = p.z + c.tx * lat, h = atan2(c.tz * side, c.tx * side), co = cos(h), si = sin(h); // it points the way that side drives
  const shape = KINDS[k % KINDS.length], halfL = HALF_L * SHAPES[shape][0], halfW = HALF_W * SHAPES[shape][2], at = (a, b) => world.surface(x + co * a - si * b, z + si * a + co * b, 0, 0, o, c.y);
  for (const a of [-halfL, 0, halfL]) for (const b of [-halfW, halfW]) if (at(a, b).onRoad || (world.walks && o.paved) || (!easy && Math.abs(o.y - c.y) > LEVEL + Math.abs(c.grade) * halfL)) return null;
  for (const a of [-0.65, 0, 0.65]) if (world.collide(x + co * a * halfL, z + si * a * halfL, halfW + 0.1, {}).hits) return null;
  if (!easy) for (const d of [3, 5.5]) { const w = side * (c.halfW + walk + d) - c.lat; if (world.terrain && world.terrain.at(p.x - c.tz * w, p.z + c.tx * w) < c.y - DROP) return null; }
  const f = at(1.7, 0).y, b = at(-1.7, 0).y, l = at(0, -0.8).y, r = at(0, 0.8).y;
  return { edge: c.edge, x, y: (f + b) / 2, z, h, fy: (f - b) / 3.4, ry: (r - l) / 1.6, shape, paint: PAINT[k % PAINT.length], halfL, halfW, s };
}

/** The end zone of one run: { route, x, y, z, h, s, back, side, cars, mine }. cars as in world/parking.js, plus s, how far down the run; back: s from the finish, the same for every run that ends there; mine: the index of the one you get into, which stands at x, y, z. null only where a road has no shoulder at all. */
export function endZone(world, route) {
  const L = route.length, rowAt = (s, side, n, easy) => { const cars = []; for (let k = 0; k < n; k++) { const c = carAt(world, route, s - (n - 1 - k) * GAP, side, k, easy); if (!c) return null; cars.push(c); } return cars; };
  for (const [reach, easy, least] of [[NEAR, false, CARS - 1], [FAR, false, CARS - 1], [FAR, false, FEWEST], [FAR, true, FEWEST], [FAR, true, 1]]) {
    for (let n = CARS; n >= least; n--) for (let s = L - LAST; s - (n - 1) * GAP > Math.max(L * 0.5, L - reach); s -= STEP) for (const side of [-1, 1]) { // the left side first: those cars point up the road already
      const cars = rowAt(s, side, n, easy); if (!cars) continue; const mine = n >> 1, q = cars[mine]; return { route: route.id, x: q.x, y: q.y, z: q.z, h: q.h, s: q.s, back: L - q.s, side, cars, mine };
    }
  }
  return null;
}

/** The end zones of a level's runs, one for all that finish at the same place: each as endZone() gives it, plus runs: their ids, end: { x, z }, and on: does the road go on below, as at a checkpoint? */
export function endZones(world, routes) {
  const out = [], runs = routes.map((q) => (q.at ? q : makeRoute(q))); for (const r of runs) {
    const has = out.find((q) => d2(q.end, r.end) < SAME_END * SAME_END); if (has) { has.runs.push(r.id); continue; }
    const q = endZone(world, r); if (q) out.push({ ...q, runs: [r.id], end: r.end });
  }
  for (const q of out) q.on = runs.some((r) => goesOn(r, q.end)); // skated past by whoever goes on down the road
  return out;
}
/** Does this run go on for more than PAST metres after it came through a place? */
function goesOn(r, at) { for (let s = 0, p = {}; s < r.length - PAST; s += 5) if (d2(r.at(s, p), at) < THROUGH * THROUGH) return true; return false; }
/** The solid ones, for createParking: every car but the one that is yours to take. */
export const parkedAt = (zones) => zones.flatMap((q) => q.cars.filter((_, k) => k !== q.mine));
/** Is (x, z) in an end zone: beside its cars, or about the finish where the road ends there? Where it goes on, who runs off it just below is helped back like anywhere else. run: only where this run ends, as a longer one goes past the cars of the checkpoints on its way. */
export const inEndZone = (zones, x, z, run) => (zones || []).some((q) => (!run || q.runs.includes(run)) && ((!q.on && d2(q.end, { x, z }) < PAST * PAST) || q.cars.some((c) => d2(c, { x, z }) < AROUND * AROUND)));

/** How far (x, z) is past the road and its curb, in metres: 0 on them. The curb is the flat strip beside every street that is as high as the road (roads.js). y: the body's ground height, which tells a bridge from what is under it. */
export function offRoad(world, x, z, y) {
  const f = world.surface(x, z, 0, 0, offRoad.at, y); if (f.onRoad) return 0;
  const r = world.nearestRoad(x, z, 400); if (!r) return 400; const dx = x - r.x, dz = z - r.z;
  const flat = (world.walks && f.edge === r.edge && world.walks.fullAt(r.edge, f.lat < 0 ? -1 : 1)) || SIDEWALK_M;
  return Math.max(0, Math.sqrt(dx * dx + dz * dz) - world.graph.edgeHalfW[r.edge] - flat);
}
offRoad.at = {};

/** Seconds a skater who tries to go on may stand still beside a level's road before he is put back, metres that still count as standing, and seconds after which it is said (ui/message.js SAVED).
    down: metres the road lies over him from where it is a bank he has to climb: then `bank` seconds are enough, and moving slower than `slow` (m/s) without coming nearer the road is no better than standing.
    deep, long: so far under the road (m) he is put back after so many seconds without getting nearer the road than he has been since he turned back, moving or not; who cuts through between two arms of a bend is down before that. */
export const STRANDED = { secs: 3, room: 2, say: 1, down: 2, bank: 2, slow: 4, deep: 4, long: 12 };
/** What the way back is like: { far, up }, metres to the middle of the nearest road and up to it. */
export function wayHome(world, s) { const r = world.nearestRoad(s.x, s.z, 400); return r ? { far: Math.sqrt(d2(r, s)), up: r.y - s.y } : null; }
/** Once a tick: true when he has stood off the road that long, or got nowhere on the bank under it. k: his own { x, z, t, tried }, the rest is kept in it. may(): may he be put back here, asked only when he is off the asphalt. home(): wayHome() of him.
    The strip beside the road counts as off: that is where a bank stops him. Somebody who asks for nothing has stopped to look, and stays.
    The answer goes into the input as an ordinary press of Reset, so that a replay and the online server see the same ride. */
export function stranded(k, s, input, may, home = () => null) {
  const eager = Math.abs(input.thr) > 40 || Math.abs(input.steer) > 40 || !!input.btn, start = (far) => { k.x = s.x; k.z = s.z; k.far = far; k.t = 0; k.tried = false; return false; }, forget = () => { k.off = 0; k.best = -Infinity; k.turned = false; };
  if (k.off === undefined) forget();
  if (s.onRoad || s.afoot || !may()) { forget(); return start(Infinity); }
  const h = home(), bank = !!h && h.up > STRANDED.down, moved = (s.x - k.x) * (s.x - k.x) + (s.z - k.z) * (s.z - k.z) > STRANDED.room * STRANDED.room;
  if (!h || !(h.up > STRANDED.deep)) forget(); else {
    if (h.far < k.best - STRANDED.room) { k.off = 0; k.best = h.far; k.turned = true; } else if (!k.turned && !(h.far <= k.best)) k.best = h.far; // on his way down first, then nearer and nearer
    if (eager || k.off) k.off++;
  }
  if (k.off > STRANDED.long * TICK_HZ && eager) { forget(); start(Infinity); return true; }
  if (moved && !(bank && s.speed < STRANDED.slow && h.far > k.far - STRANDED.room)) return start(h ? h.far : Infinity);
  k.t++; if (eager) k.tried = true;
  if (!k.tried || k.t < (bank ? STRANDED.bank : STRANDED.secs) * TICK_HZ) return false;
  start(Infinity); return true;
}

/** A level's standing trees (render/trees.js readStand) without those in the way of a parked car: a trunk within `room` metres of one, or a crown that hangs lower than LOW and would reach into it. High branches may arch over. The same object where there are none. */
export function clearTrees(S, zones, room = 1.2) {
  const cars = zones.flatMap((q) => q.cars); if (!S || !cars.length) return S;
  const inCar = (x, z, by) => cars.some((c) => { const dx = x - c.x, dz = z - c.z, co = cos(c.h), si = sin(c.h); return Math.abs(dx * co + dz * si) < c.halfL + by && Math.abs(dz * co - dx * si) < c.halfW + by; });
  const roomOf = (i) => (S.foot && S.foot[i] / 255 * S.h[i] < LOW ? Math.max(room, S.r[i] * CROWN) : room); // foot: the share of its height at which the crown starts
  return thin(S, (i) => !inCar(S.x[i], S.z[i], roomOf(i)));
}
/// The trees that stay: those for which stays(i) is true.
export function thin(S, stays) {
  const keep = []; for (let i = 0; i < S.n; i++) if (stays(i)) keep.push(i); if (keep.length === S.n) return S;
  const out = { n: keep.length }; for (const k in S) { if (k === 'n') continue; const w = k === 'rgb' ? 3 : 1, a = out[k] = new S[k].constructor(keep.length * w); keep.forEach((i, j) => { for (let c = 0; c < w; c++) a[j * w + c] = S[k][i * w + c]; }); }
  return out;
}
