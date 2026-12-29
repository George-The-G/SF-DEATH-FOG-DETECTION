/* Sidewalks one can ride on (game/world/walks.js): the file of driveways, the shape at a kerb and a driveway, and what a skater feels there. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadWorld, createWorld } from '../../site/v3/game/world/index.js';
import { APRON, FLARE, LIP, USUAL, createWalks, listWidths, parseDriveways, parseWidths, walkWidth, widthsOf } from '../../site/v3/game/world/walks.js';
import { KERB_M, MOST_W } from '../../site/v3/game/world/roads.js';
import { createRails } from '../../site/v3/game/world/rails.js';
import { parkedOn } from '../../site/v3/game/world/parking.js';
import { createBody } from '../../site/v3/game/skater/player2.js';
import { createVehicle } from '../../site/v3/game/sim/vehicle.js';
import { BTN, STATE } from '../../site/v3/game/core/const.js';

const base = new URL('../../site/v3/', import.meta.url), read = async (u) => { const b = readFileSync(new URL(u)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
const data = await loadWorld({ base, read }), plain = createWorld(data), g = data.graph, P = {}, Q = {}, CELL = 64;

/// The file for driveways [x, z, length], as tools/game/driveways.py writes it.
function file(list) {
  const cells = new Map(); for (const [x, z, l] of list) { const i = Math.floor(x / CELL), j = Math.floor(z / CELL), k = `${i},${j}`; if (!cells.has(k)) cells.set(k, { i, j, l: [] }); cells.get(k).l.push([(x - i * CELL) * 4, (z - j * CELL) * 4, l * 10]); }
  const all = [...cells.values()], rows = all.flatMap((c) => c.l), n = 8 + all.length * 6, v = new DataView(new ArrayBuffer(n + rows.length * 3)); v.setUint32(0, 0x57444653, true); v.setUint32(4, all.length, true);
  all.forEach((c, k) => { v.setInt16(8 + k * 6, c.i, true); v.setInt16(10 + k * 6, c.j, true); v.setUint16(12 + k * 6, c.l.length, true); }); for (const a of [0, 1, 2]) rows.forEach((r, k) => v.setUint8(n + a * rows.length + k, r[a])); return v.buffer;
}
/// A long flat street with a full sidewalk on its right, and a driveway in the middle of it.
let e = 0; const wide = createWalks(createWorld(data));
for (; e < g.nEdges; e++) { const L = g.edgeLen[e]; if (g.edgeFlags[e] & 3 || L < 150 || Math.abs(g.py[g.polyOff[e + 1] - 1] - g.py[g.polyOff[e]]) / L > 0.004) continue; let ok = true; for (let s = L / 2 - 40; ok && s < L / 2 + 40; s += 2) ok = wide.wide(e, s, 1) > 2.9; if (ok) break; }
const hw = g.edgeHalfW[e], mid = g.edgeLen[e] / 2, spot = (s, lat) => { plain.road.along(e, s, lat, P); return P; }, D = { ...spot(mid, hw) }, world = createWorld(data), walks = createWalks(world, parseDriveways(file([[D.x, D.z, 4]])));
const under = (s, past, w = world) => { spot(s, hw + past); return { ...w.surface(P.x, P.z, P.tx, P.tz, {}) }; };

test('the file of driveways comes back as written, and a broken one is refused', () => {
  const d = parseDriveways(file([[-100.5, 30.25, 3.5], [900, -700, 12]])); assert.equal(d.x.length, 2);
  assert.ok(Math.abs(d.x[0] + 100.5) <= 0.25 && Math.abs(d.z[0] - 30.25) <= 0.25 && Math.abs(d.len[0] - 3.5) < 0.06 && Math.abs(d.z[1] + 700) <= 0.25);
  assert.throws(() => parseDriveways(new ArrayBuffer(16)), /bad/); assert.throws(() => parseDriveways(file([[1, 1, 3]]).slice(0, -1)), /short/);
});

test('a driveway cuts the kerb it lies on, on its own side only', () => {
  const c = walks.cutsOf(e); assert.equal(c.length, 1); assert.ok(c[0].side === 1 && Math.abs(c[0].s - mid) < 0.4 && Math.abs(c[0].half - 2) < 0.01);
  const s = c[0].s, h = c[0].half; assert.equal(walks.cutAt(e, s, 1), 1); assert.equal(walks.cutAt(e, s, -1), 0); assert.ok(Math.abs(walks.cutAt(e, s + h + FLARE / 2, 1) - 0.5) < 1e-6); assert.equal(walks.cutAt(e, s + h + FLARE, 1), 0);
});

test('the sidewalk is a kerb higher, a driveway a ramp up to it, and the street stays as it is', () => {
  const s = walks.cutsOf(e)[0].s; for (const past of [0.3, 1, 2.5]) { const u = under(s + 12, past), v = under(s + 12, past, plain); assert.ok(u.paved && !u.onRoad && u.kerb === 0); assert.ok(Math.abs(u.y - v.y - KERB_M) < 1e-6 && Math.abs(u.lift - KERB_M) < 1e-6); assert.ok(!v.paved && v.kerb === KERB_M); }
  const low = under(s, 0.01), half = under(s, APRON / 2); assert.ok(Math.abs(low.lift - LIP) < 0.002); assert.ok(Math.abs(half.lift - (KERB_M + LIP) / 2) < 0.005); assert.ok(half.ny < low.ny + 1e-9 && half.ny < under(s, 2).ny); assert.ok(Math.abs(under(s, 2).lift - KERB_M) < 1e-6);
  for (const past of [-3, -0.5]) assert.deepEqual({ ...under(s, past), kerb: 0 }, { ...under(s, past, plain), kerb: 0 }); const far = under(s + 12, 5); assert.ok(!far.paved && far.lift === 0);
});

/// Ride from a place beside the kerb: past = m behind it, turn = rad off the way of the street.
function ride(w, s, past, turn, speed, ticks, input = () => 0) {
  const b = createBody(w, 'skater'); spot(s, hw + past); b.place(P.x, P.z, Math.atan2(P.tz, P.tx) + turn, speed); let fell = false; const from = b.s.speed;
  for (let t = 0; t < ticks; t++) { b.step({ steer: 0, thr: 0, btn: input(t) }, { emit() {} }); if (b.s.state === STATE.BAIL) fell = true; } const u = w.surface(b.s.x, b.s.z, 0, 0, {}, b.s.y); return { lost: from - b.s.speed, fell, u, b };
}
const Q90 = Math.PI / 2;

test('a sidewalk rolls like the street; before, it was as slow as grass', () => {
  const now = ride(world, mid - 30, 1.5, 0, 6, 90), street = ride(world, mid - 30, -2, 0, 6, 90), old = ride(plain, mid - 30, 1.5, 0, 6, 90);
  assert.ok(now.u.paved && !now.u.onRoad && !now.fell); assert.ok(Math.abs(now.lost - street.lost) < 0.1, `${now.lost} ${street.lost}`); assert.ok(old.lost > now.lost + 1.5);
});

test('straight into a kerb costs speed, a driveway hardly any, off a kerb none, and nobody falls', () => {
  const s = walks.cutsOf(e)[0].s, up = ride(world, s + 15, -0.5, Q90, 4, 20), ramp = ride(world, s, -0.5, Q90, 4, 20), off = ride(world, s + 15, 0.5, -Q90, 4, 20);
  assert.ok(up.u.paved && !up.u.onRoad && ramp.u.paved && !ramp.u.onRoad && off.u.onRoad); assert.ok(up.lost > 1.2 && up.lost < 2.2, `${up.lost}`); assert.ok(ramp.lost < 0.4, `${ramp.lost}`); assert.ok(off.lost < 0.2, `${off.lost}`); assert.ok(!up.fell && !ramp.fell && !off.fell);
});

test('his knees take up a driveway\'s ramp and a kerb, and the world says how steep the ramp is that way', () => {
  const s = walks.cutsOf(e)[0].s, look = (at, past, turn) => { spot(at, hw + past); const h = Math.atan2(P.tz, P.tx) + turn, u = { bump: 0 }; world.surface(P.x, P.z, Math.cos(h), Math.sin(h), u); return u.bump; };
  const steep = look(s, APRON / 2, Q90); assert.ok(steep > 0.03, `${steep}`); assert.ok(Math.abs(look(s, APRON / 2, -Q90) + steep) < 1e-6); assert.ok(Math.abs(look(s, APRON / 2, 0)) < 1e-6); for (const [at, past] of [[s + 15, 0.5], [s, 2.5], [s, -1]]) assert.equal(Math.abs(look(at, past, Q90)), 0);
  const low = (at, turn) => { const b = createBody(world, 'skater'), l = []; spot(at, hw - 0.5); b.place(P.x, P.z, Math.atan2(P.tz, P.tx) + turn, 5); for (let t = 0; t < 30; t++) { b.step({ steer: 0, thr: 0, btn: 0 }, { emit() {} }); l.push(b.sim.bio.s.hCom); } return l; };
  const street = low(s, 0), into = (l) => Math.max(...l.map((v, i) => street[i] - v)); for (const [what, d] of [['ramp', into(low(s, Q90))], ['kerb', into(low(s + 15, Q90))]]) assert.ok(d > 0.01 && d < 0.12, `${what} ${d}`);
});

test('an ollie clears the kerb and keeps the speed', () => {
  const s = walks.cutsOf(e)[0].s + 15, hop = ride(world, s, -3, Q90, 5, 60, (t) => (t < 8 ? BTN.JUMP : 0)), bump = ride(world, s, -3, Q90, 5, 60);
  assert.ok(!hop.fell && hop.lost < 0.6 && bump.lost > 1.3, `${hop.lost} ${bump.lost}`);
});

test('nobody parks across a driveway of the list, and the cars are there otherwise', () => {
  const L = g.edgeLen[e], all = []; for (let s = 20; s < L - 20; s += 12) { spot(s, hw); all.push([P.x, P.z, 4]); } const w = createWorld(data); createWalks(w, parseDriveways(file(all))); const c = w.walks.cutsOf(e).filter((o) => o.side === 1); assert.equal(c.length, all.length);
  const both = { l: true, r: true }, hits = (cars) => cars.filter((q) => { const r = w.road.at(q.x, q.z, 0, 0, q.y); return r.lat > 0 && c.some((o) => Math.abs(o.s - r.s) < o.half + q.halfL - 0.05) && Math.abs(r.lat) < hw + 1.5; }).length;
  assert.equal(hits(parkedOn(w, e, both)), 0); let n = 0; for (let k = 0; k < 40; k++) n += parkedOn(world, e + k, both).length; assert.ok(n > 20, `${n} cars`);
});

test('a sidewalk never hangs over the lower roadway of two on a slope, and both keep an edge for the wall between them', () => {
  let near = 0; const road = plain.road; for (let k = 0; k < g.nEdges; k++) { if (g.edgeFlags[k] & 3) continue; for (let s = 4; s < g.edgeLen[k]; s += 12) for (const o of [-1, 1]) {
    road.along(k, s, o * (g.edgeHalfW[k] + 3), P); if (!road.twin(P.x, P.z, P.tx, P.tz, P.y)) continue; const y = P.y, w = walkWidth(g, road)(k, s, o, 3); near++; if (!w) continue; // 0: a junction, or a street on the same level
    road.along(k, s, o * (g.edgeHalfW[k] + w * 0.9), P); assert.ok(w <= 0.13 || !road.twin(P.x, P.z, P.tx, P.tz, P.y), `street ${k} at ${s}: ${w}`);
  } } assert.ok(near > 200, `${near} places`);
});

test('the wall between two roadways stops him on the upper one and on the lower one, and is nowhere else', () => {
  let up = 0, low = 0, free = 0, miss = 0; const H = {}, r = 0.35; for (let k = 0; k < g.nEdges; k++) for (const o of [-1, 1]) for (let s = 4; s < g.edgeLen[k]; s += 16) {
    const f = world.walks.fence(k, s, o); if (!f) { if (free < 2000 && world.walks.wide(k, s, o) > 2.9) { free++; world.road.along(k, s, o * (g.edgeHalfW[k] + 1.5), P); const a = world.walks.houses(P.x, P.z, r, {}), b = world.collide(P.x, P.z, r, {}, P.y); assert.equal(a.hits, b.hits, `${k} ${s}`); } continue; }
    if (f > 0) up++; else low++; const w = world.walks.wide(k, s, o), lat = g.edgeHalfW[k] + w - 0.05; world.road.along(k, s, o * lat, P); const y = P.y; world.collide(P.x, P.z, r, H, y); const at = world.road.at(H.x, H.z, 0, 0, y);
    if (!(H.hits > 0 && Math.abs(at.lat) < lat - 0.3)) miss++; // in a hairpin the other end of the same street may be meant
  } assert.ok(miss <= (up + low) * 0.01, `${miss} missed`); assert.ok(up > 60 && low > 60 && free > 1000, `${up} ${low} ${free}`);
});

test('a sidewalk with a track of Muni on it is level with the street, eases back to its kerb, and only there', () => {
  const p = []; for (let s = mid - 12; s <= mid + 12; s += 4) { spot(s, hw + 1.5); p.push([P.x, P.z]); } const w = createWorld(data), k = createWalks(w), before = [mid, mid + 15, mid + 40].map((s) => under(s, 1.5, w).lift); createRails(w, [{ kind: 0, p }]);
  assert.ok(Math.abs(before[0] - KERB_M) < 1e-6); const at = (s) => under(s, 1.5, w), r = at(mid); assert.equal(r.lift, 0); assert.ok(r.paved && !r.onRoad);
  const rising = [13, 15, 17, 19].map((d) => at(mid + d).lift); for (let i = 1; i < rising.length; i++) assert.ok(rising[i] >= rising[i - 1] && rising[i] - rising[i - 1] < 0.05); assert.ok(rising[1] > 0 && rising[1] < KERB_M, `${rising}`);
  assert.ok(Math.abs(at(mid + 25).lift - KERB_M) < 1e-6); spot(mid, -hw - 1.5); const other = w.surface(P.x, P.z, P.tx, P.tz, {}).lift; assert.ok(Math.abs(other - plainWalk(mid)) < 1e-6);
  const b = k.bends(e); assert.ok(b.length >= 4 && b.every((s) => Math.abs(s - mid) < 24), `${b}`); assert.deepEqual(walks.bends(e), []);
});
function plainWalk(s) { const w = createWorld(data); createWalks(w); spot(s, -hw - 1.5); return w.surface(P.x, P.z, P.tx, P.tz, {}).lift; }

test('walls push the same way whoever looked at the street first', () => {
  const at = []; for (let k = 0; k < g.nEdges; k++) for (const o of [-1, 1]) for (let s = 4; s < g.edgeLen[k]; s += 24) if (world.walks.fence(k, s, o)) { plain.road.along(k, s, o * (g.edgeHalfW[k] + world.walks.wide(k, s, o) - 0.05), P); at.push([P.x, P.z, P.y]); }
  const [a, b] = [at, [...at].reverse()].map((l) => { const w = createWorld(data), m = new Map(); createWalks(w); for (const q of l) { const h = w.collide(q[0], q[1], 0.35, {}, q[2]); m.set(q, `${h.x} ${h.z}`); } return m; }); assert.ok(at.length > 60); for (const q of at) assert.equal(a.get(q), b.get(q));
});

test('a car rolls off a kerb on its springs, that is no jump', () => {
  for (const kind of ['car', 'bus']) { const v = createVehicle(world, kind); let jumps = 0; spot(walks.cutsOf(e)[0].s + 15, hw + 2); v.place(P.x, P.z, Math.atan2(P.tz, P.tx) - Q90, 3); for (let t = 0; t < 90; t++) v.step({ steer: 0, thr: 30, btn: 0 }, { emit: (k) => { if (k === 'jump') jumps++; } }, (k) => { if (k === 'jump') jumps++; }); assert.ok(world.surface(v.s.x, v.s.z, 0, 0, {}).onRoad, kind); assert.equal(jumps, 0, kind); }
});

/// A world whose sidewalks go by a list.
const listed = (list) => { const w = createWorld(data); listWidths(w, list); createWalks(w); return w; }, line = (left, right) => { const a = { ...spot(mid - 20, 1) }, b = { ...spot(mid + 20, 1) }; return [a.x, a.z, b.x, b.z, left, right]; };

test("a sidewalk is as wide as the town's list says, on each side its own, whichever way the line is drawn", () => {
  const l = line(2, 5), back = [l[2], l[3], l[0], l[1], 5, 2]; for (const lines of [[l], [back], [line(2, null), line(null, 5)]]) { const w = listed(widthsOf({ lines })); assert.ok(Math.abs(w.walks.fullAt(e, -1) - 2) < 1e-6 && Math.abs(w.walks.fullAt(e, 1) - 5) < 1e-6); }
  const w = listed(widthsOf({ lines: [l] })), a = under(mid, 4.8, w), b = under(mid, 5.8, w); assert.ok(a.paved && Math.abs(a.lift - KERB_M) < 1e-6); assert.ok(!b.paved);
  const y = { ...spot(mid, hw + 4.8) }.y; assert.ok(Math.abs(a.y - KERB_M - y) < 0.05, 'and level with the street up to its edge');
  assert.equal(listed(widthsOf({ lines: [line(40, 0.2)] })).walks.fullAt(e, -1), Math.fround(MOST_W));
});

test('where the list is silent a sidewalk is as wide as usual for its street; where it says there is none, there is none', () => {
  assert.ok(Math.abs(listed(null).walks.fullAt(e, 1) - USUAL[g.edgeClass[e]]) < 1e-6);
  const w = listed(widthsOf({ lines: [line(3, 0)], rest: 0 })); assert.equal(w.walks.fullAt(e, 1), 0); assert.equal(w.walks.wide(e, mid, 1), 0); const o = under(mid, 0.2, w); assert.ok(!o.paved && o.lift === 0);
  let none = 0; for (let k = 0; k < g.nEdges; k++) if (k !== e && g.edgeStreet[k] !== g.edgeStreet[e] && w.walks.fullAt(k, 1) === 0) none++; assert.ok(none > g.nEdges / 2);
});

test('the file of widths comes back as written, and a broken one is refused', () => {
  const v = new DataView(new ArrayBuffer(8 + 2 * 18)); v.setUint32(0, 0x57534653, true); v.setUint32(4, 2, true); [10, -20, 30, 40, 50, 60, 70, 80].forEach((q, i) => v.setInt32(8 + i * 4, q, true)); [37, 0, 255, 21].forEach((q, i) => v.setUint8(40 + i, q));
  const l = parseWidths(v.buffer); assert.deepEqual([...l.p], [1, 3, 5, 7, -2, 4, 6, 8]); assert.deepEqual([...l.w[0], ...l.w[1]], [37, 0, 255, 21]);
  assert.throws(() => parseWidths(v.buffer.slice(0, 40))); assert.throws(() => parseWidths(new ArrayBuffer(3)));
});

test('with rest given, a street no line speaks of gets that, even if other parts of the same road have a sidewalk; a long one goes by most of its length', () => {
  const names = new Map(); for (let k = 0; k < g.nEdges; k++) if (!(g.edgeFlags[k] & 3) && g.edgeStreet[k]) { const l = names.get(g.edgeStreet[k]); if (l) l.push(k); else names.set(g.edgeStreet[k], [k]); }
  const own = [...names.values()].find((l) => l.length > 8 && l.every((k) => g.edgeLen[k] > 60)), piece = (k, a, b) => { const l = []; for (let q = 0; q < 8; q++) { const u = { ...plain.road.along(k, g.edgeLen[k] * (a + (b - a) * q / 8), 0, {}) }, v = { ...plain.road.along(k, g.edgeLen[k] * (a + (b - a) * (q + 1) / 8), 0, {}) }; l.push([u.x, u.z, v.x, v.z, 2, 2]); } return l; };
  const lines = [...own.slice(0, 5).flatMap((k) => piece(k, 0, 1)), ...piece(own[6], 0, 0.35)], w = listed(widthsOf({ lines, rest: 0 })).walks, free = listed(widthsOf({ lines })).walks;
  for (const side of [-1, 1]) { for (const k of own.slice(0, 5)) assert.equal(w.fullAt(k, side), 2); for (const k of own.slice(6)) assert.equal(w.fullAt(k, side), 0, `street ${k}`); assert.equal(free.fullAt(own[7], side), 2, 'without rest it takes that of the same road'); }
});

test('a level with sidewalks.json has a kerb where the list says so, for rider, checker and server alike, under a name of its own', async () => {
  const { readyLevel } = await import('../../site/v3/game/world/level.js');
  const base = new URL('../../site/v3/', import.meta.url), dir = 'game/tracks/jamison-creek/', read = async (u) => { const b = readFileSync(new URL(u)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); }, enc = (o) => new TextEncoder().encode(JSON.stringify(o)).buffer;
  const bare = await loadWorld({ base, dataDir: dir, buildings: null, read }), g = bare.graph, plain = readyLevel({ createWorld }, bare).world, r = plain.nearestRoad(bare.routes[0].poly[200][0], bare.routes[0].poly[200][2], 30), P = {};
  const lines = []; for (let p = g.polyOff[r.edge]; p < g.polyOff[r.edge + 1] - 1; p++) lines.push([g.px[p], g.pz[p], g.px[p + 1], g.pz[p + 1], 0, 1.5]); // on the right only
  let cut = null; const list = async (u) => { const s = String(u); if (s.endsWith('/driveways.json')) return enc({ v: 1, id: 'def', cuts: [cut] }); if (s.endsWith('/sidewalks.json')) return enc({ v: 1, id: 'abc', lines, rest: 0 }); const b = await read(u); return s.endsWith(`${dir}roads.json`) ? enc({ ...JSON.parse(new TextDecoder().decode(b)), sidewalks: 'sidewalks.json', ...(cut ? { driveways: 'driveways.json' } : {}) }) : b; };
  const data = await loadWorld({ base, dataDir: dir, buildings: null, read: list, keep: false }), world = readyLevel({ createWorld }, data).world, s = g.edgeLen[r.edge] / 2; // drawn is off, as on the server
  assert.equal(world.walks.fullAt(r.edge, 1), 1.5); assert.equal(world.walks.fullAt(r.edge, -1), 0);
  const lift = (w, side) => { plain.road.along(r.edge, s, side * (g.edgeHalfW[r.edge] + 0.8), P); return w.surface(P.x, P.z, 0, 0, {}, P.y).lift || 0; };
  assert.ok(lift(world, 1) > 0.05 && lift(world, -1) === 0 && lift(plain, 1) === 0, `${lift(world, 1)} ${lift(world, -1)}`);
  assert.match(data.worldId, /-walks\.abc/); assert.ok(!/walks/.test(bare.worldId));
  plain.road.along(r.edge, s, g.edgeHalfW[r.edge], P); cut = [P.x, P.z, 4]; // and with a driveway there the curb is low, for 4 m
  const own = await loadWorld({ base, dataDir: dir, buildings: null, read: list, keep: false }), open = readyLevel({ createWorld }, own).world, edge = (w, at) => { plain.road.along(r.edge, at, g.edgeHalfW[r.edge] + 0.1, P); return w.surface(P.x, P.z, 0, 0, {}, P.y).lift || 0; };
  assert.ok(edge(open, s) < 0.04 && edge(world, s) > 0.05 && edge(open, s + 5) > 0.05 && edge(open, s - 5) > 0.05, `${edge(open, s)} ${edge(world, s)} ${edge(open, s + 5)}`); assert.match(own.worldId, /-walks\.abc\.def/);
});

test('what is drawn as sidewalk is ridden as sidewalk, also a wide one behind a narrower street', () => {
  const lines = []; for (let k = 0; k < g.nEdges; k++) { if (g.edgeFlags[k] & 3) continue; const a = { ...plain.road.along(k, 0, 0, {}) }, b = { ...plain.road.along(k, g.edgeLen[k], 0, {}) }; const w = k % 2 ? 5.5 : 1.5; lines.push([a.x, a.z, b.x, b.z, w, w]); }
  const w = listed(widthsOf({ lines })); assert.ok(!w.widthList); let n = 0, bad = 0;
  for (let k = 0; k < g.nEdges; k += 3) if (!(g.edgeFlags[k] & 3)) for (const side of [-1, 1]) for (let s = 2; s < g.edgeLen[k] - 2; s += 9) { const wd = w.walks.wide(k, s, side); for (let o = 0.3; o < wd - 0.1; o += 0.8) { w.road.along(k, s, side * (g.edgeHalfW[k] + o), P); const u = w.surface(P.x, P.z, 0, 0, {}, P.y); n++; if (!u.onRoad && !u.paved) bad++; } }
  assert.ok(n > 5000 && bad <= n * 1e-4, `${bad} of ${n}`);
});
