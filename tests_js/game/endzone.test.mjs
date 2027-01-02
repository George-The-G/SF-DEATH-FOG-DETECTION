/* The bottom of a level: parked cars on every generated road, the drive back up, and the note for whoever left the road (world/endzone.js, modes/drive_up.js, ui/offroad.js). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { readFile, readdir } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import { loadWorld, createWorld } from '../../site/v3/game/world/index.js';
import { readyLevel } from '../../site/v3/game/world/level.js';
import { endZones, parkedAt, inEndZone, offRoad, stranded, STRANDED, wayHome, clearTrees } from '../../site/v3/game/world/endzone.js';
import { createParking } from '../../site/v3/game/world/parking.js';
import { createActivities, activitiesAt } from '../../site/v3/game/world/activities.js';
import { makeRoute } from '../../site/v3/game/core/routes.js';
import { createBody } from '../../site/v3/game/sim/rider.js';
import { createScore } from '../../site/v3/game/sim/score.js';
import { createTraffic } from '../../site/v3/game/traffic/cars.js';
import { createNpc } from '../../site/v3/game/npc/skaters.js';
import { createCitySession } from '../../site/v3/game/net/city.js';
import { readStand } from '../../site/v3/game/render/trees.js';
import { outline } from '../../tools/tracks/clear_road.mjs';
import { BTN, TICK_HZ } from '../../site/v3/game/core/const.js';
import { createMessage, driveHint, OFF, WAIT, HINT } from '../../site/v3/game/ui/message.js';
import * as driveUp from '../../site/v3/game/modes/drive_up.js';
import { setUnits } from '../../site/v3/game/core/units.js';
setUnits('metric'); // the words expected here are in metres; units.test.mjs has both

const BASE = new URL('../../site/v3/', import.meta.url), read = async (u) => { const b = await readFile(new URL(u)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
const ids = (await readdir(new URL('game/tracks/', BASE), { withFileTypes: true })).filter((d) => d.isDirectory()).map((d) => d.name).sort(); // every level there is, also the ones made later
const level = async (id) => { const dir = `game/tracks/${id}/`, data = await loadWorld({ base: BASE, dataDir: dir, buildings: `${dir}buildings.bin`, read }), world = createWorld(data); world.endZones = endZones(world, data.routes); return { data, world, routes: data.routes.map(makeRoute) }; };

for (const id of ids) test(`${id}: every run ends at a row of cars that leaves the road free`, async () => {
  const { data, world, routes } = await level(id), o = {}; createParking(world, data.routes, parkedAt(world.endZones)); const moved = existsSync(new URL(`game/tracks/${id}/source/built.json`, BASE)); // where a person put the bottom there may be no room: the level tool says so
  for (const r of routes) {
    const z = world.endZones.find((q) => q.runs.includes(r.id)); assert.ok(z, `${r.id} has no end zone`); assert.ok(z.cars.length >= 3, `${r.id}: ${z.cars.length} cars`);
    const own = routes.find((q) => q.id === z.route); assert.ok(own.length - z.s < (moved ? 600 : 200), `${r.id}: the cars are near the bottom`);
    for (const c of z.cars) for (const a of [-1, 0, 1]) for (const b of [-1, 1]) { const co = Math.cos(c.h), si = Math.sin(c.h); assert.ok(!world.surface(c.x + co * a * c.halfL - si * b * c.halfW, c.z + si * a * c.halfL + co * b * c.halfW, 0, 0, o).onRoad, 'a car stands on the road'); }
    for (let s = own.length - 60; s < own.length; s += 1) { const p = own.at(s, {}); assert.equal(world.meet(p.x, p.z, 0.4, {}).hits, 0, 'something stands in the way of the finish'); }
    const other = z.cars[z.mine ? 0 : 1]; assert.ok(world.meet(other.x, other.z, 0.4, {}).hits > 0, 'the other cars are solid'); assert.equal(world.meet(z.x, z.z, 0.3, {}).hits, 0, 'yours is drawn by the page, which takes it away when you drive it');
    const here = activitiesAt(createActivities({ world, routes }), z.x, z.z); assert.ok(here.some((a) => a.modeId === 'drive_up' && a.level === r.id)); assert.ok(here.every((a) => a.kind === 'up'));
  }
});

for (const id of ids) test(`${id}: no tree stands in the parked cars or hangs into them`, async (t) => {
  const file = new URL(`game/tracks/${id}/stand.bin`, BASE); if (!existsSync(file)) return t.skip('no trees made ahead of time');
  const { world } = await level(id), raw = Buffer.from(await read(file)), b = raw[0] === 0x1f ? gunzipSync(raw) : raw, S = clearTrees(readStand(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)), world.endZones);
  for (const c of world.endZones.flatMap((z) => z.cars)) for (let i = 0; i < S.n; i++) {
    const dx = S.x[i] - c.x, dz = S.z[i] - c.z; if (dx * dx + dz * dz > 900) continue; const co = Math.cos(c.h), si = Math.sin(c.h);
    const far = Math.hypot(Math.max(0, Math.abs(dx * co + dz * si) - c.halfL), Math.max(0, Math.abs(dz * co - dx * si) - c.halfW)), shape = outline({ kind: S.kind[i], h: S.h[i], r: S.r[i], wood: S.wood[i], foot: S.foot ? S.foot[i] : 0, taper: S.taper ? S.taper[i] : 128 });
    shape.forEach((reach, q) => { const y = S.y[i] - 1 + q / 2; if (y + 0.5 > c.y && y < c.y + 1.7) assert.ok(reach <= far, `a tree at ${S.x[i]}, ${S.z[i]} reaches ${(reach - far).toFixed(1)} m into a car`); }); // outline: bands of 0.5 m from 1 m under its foot
  }
});

test('how far off the road: 0 on road and curb, growing past them, and quiet in the end zone', async () => {
  const { world, routes: [r] } = await level('mt-hamilton'), a = r.at(r.length * 0.3, {}), o = {}, half = world.surface(a.x, a.z, a.tx, a.tz, o).halfW, out = (d) => { const x = a.x - a.tz * d, z = a.z + a.tx * d; return offRoad(world, x, z, world.surface(x, z, 0, 0, o).y); };
  assert.equal(out(0), 0); assert.equal(out(half + 2.5), 0); assert.ok(out(half + 5) > 1); assert.ok(out(half + 12) > out(half + 5));
  for (let s = 0; s < r.length; s += 7) { const p = r.at(s, {}); assert.equal(offRoad(world, p.x, p.z, world.surface(p.x, p.z, p.tx, p.tz, o).y), 0, `on the road at ${s} m`); }
  const z = world.endZones[0]; assert.ok(inEndZone(world.endZones, z.x, z.z)); assert.ok(inEndZone(world.endZones, r.end.x, r.end.z)); assert.ok(!inEndZone(world.endZones, a.x, a.z)); assert.ok(!inEndZone(undefined, 0, 0));
});

test('the drive up reaches the top, can be skipped, and carries on after a save', async () => {
  const { data, world, routes: [r] } = await level('jamison-creek'); createParking(world, data.routes, parkedAt(world.endZones));
  const begin = () => createCitySession({ F: { createTraffic, createNpc, createBody, createScore }, data, world, density: 0, seed: 3, weatherId: 'any', epochMs: 0 }).start({ mode: driveUp, route: r }), pr = {}, at = {};
  const drive = (g) => { const b = g.mode.body.s; r.project(b.x, b.z, 0, r.length, pr); r.at(Math.max(0, pr.s - 8 - b.speed * 0.9), at); let e = Math.atan2(at.z - b.z, at.x - b.x) - b.h; e = Math.atan2(Math.sin(e), Math.cos(e)); return { steer: Math.max(-127, Math.min(127, Math.round(e * 317))), thr: b.speed < Math.max(7, 22 - 40 * Math.abs(e)) ? 110 : -60, btn: 0 }; };
  const g = begin(); assert.ok(world.surface(g.mode.body.s.x, g.mode.body.s.z, 0, 0, {}).onRoad); assert.equal(world.meet(g.mode.body.s.x, g.mode.body.s.z, 1, {}).hits, 0, 'it starts clear of the parked cars'); assert.equal(g.mode.body.kind, 'car');
  let k = 0; for (; k < 600; k++) g.step(drive(g)); const kept = JSON.parse(JSON.stringify(g.save())), hash = g.hash(), inputs = []; for (let i = 0; i < 300; i++) { const q = drive(g); inputs.push(q); g.step(q); } const later = g.hash();
  g.load(kept); assert.equal(g.hash(), hash); for (const q of inputs) g.step(q); assert.equal(g.hash(), later);
  for (; !g.mode.done && k < 8 * 3600; k++) g.step(drive(g)); assert.ok(g.mode.done, 'never got there'); const b = g.mode.body.s; assert.ok(Math.hypot(b.x - r.start.x, b.z - r.start.z) < 25);
  const cut = begin(), high = r.at(700, {}); for (let i = 0; i < 5; i++) cut.step({ steer: 0, thr: 0, btn: 0 }); cut.mode.load({ ...cut.mode.save(), own: [400, 1500, 0] }); cut.mode.body.place(high.x, high.z, Math.atan2(-high.tz, -high.tx), 5); cut.step({ steer: 0, thr: 0, btn: 0 });
  assert.match(cut.mode.status.goal, /^7[01]0 m/, 'a short cut up the slope counts'); cut.mode.body.place(r.start.x, r.start.z, 0, 0); cut.step({ steer: 0, thr: 0, btn: 0 }); assert.ok(cut.mode.done, 'at the top it ends, whatever way one came');
  const q = begin(); q.step({ steer: 0, thr: 0, btn: 0 }); assert.equal(q.mode.done, false); assert.ok(q.mode.skip()); assert.ok(q.mode.done); assert.equal(q.mode.skip(), false);
});

test('trees make room for the cars, and only there', () => {
  const zones = [{ cars: [{ x: 0, z: 0, h: 0, halfL: 2.4, halfW: 1 }] }], S = { n: 3, x: new Float32Array([1, 9, 0]), z: new Float32Array([0.5, 0, 6]), rgb: new Uint8Array([1, 1, 1, 2, 2, 2, 3, 3, 3]) }, T = clearTrees(S, zones);
  assert.equal(T.n, 2); assert.deepEqual([...T.x], [9, 0]); assert.deepEqual([...T.rgb], [2, 2, 2, 3, 3, 3]); assert.equal(clearTrees(S, []), S); assert.equal(clearTrees(T, zones), T);
  const below = (y) => clearTrees({ n: 1, x: new Float32Array([0]), z: new Float32Array([6]), y: new Float32Array([y]), h: new Float32Array([10]), r: new Float32Array([5]), foot: new Uint8Array([171]) }, [{ cars: [{ ...zones[0].cars[0], y: 100 }] }]).n;
  assert.deepEqual([100, 96].map(below), [1, 0], 'a crown 6.7 m up arches over, unless the tree stands 4 m down the slope');
  const near = (foot) => clearTrees({ n: 1, x: new Float32Array([0]), z: new Float32Array([3]), h: new Float32Array([8]), r: new Float32Array([2]), foot: new Uint8Array([foot]) }, zones).n; // its trunk is 2 m from the car
  assert.equal(near(20), 0, 'low leaves in a car'); assert.equal(near(150), 1, 'a high crown may arch over');
});

test('a warning waits, goes at once, and starts over after a menu; a hint goes by itself and gives way to a warning', () => {
  const make = () => ({ setAttribute() {}, append() {}, remove() {}, textContent: '' }), note = createMessage({ doc: { createElement: make }, root: { appendChild() {} } }), run = (past, sec) => { for (let t = 0; t < sec; t += 0.1) note.frame(past ? OFF : null, 0.1); };
  note.hint(...driveHint('car', true)); run(0, HINT - 0.5); assert.equal(note.on, true); run(0, 1); assert.equal(note.on, false); assert.equal(driveHint('run', true), null);
  run(2, WAIT - 0.5); assert.equal(note.on, false); run(2, 1); assert.equal(note.on, true); run(0, 0.1); assert.equal(note.on, false);
  run(2, WAIT - 0.5); note.hide(); run(2, WAIT - 0.5); assert.equal(note.on, false);
});

test('a skater who cannot get back up a real bank is put back on the road, and nobody else is', async () => {
  const { createBody } = await import('../../site/v3/game/skater/player2.js'), wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), none = { n: 0, id: [], x: [], z: [], h: [], speed: [], halfL: [], halfW: [] };
  const { world, routes: [r] } = await level('mt-hamilton'); assert.ok(world.terrain.near, 'measured ground');
  /* over the edge at 8 m/s, then he steers and pushes for the road: seconds until he is on it, or null */
  const ride = (at, side, help) => {
    const p = r.at(at, {}), hw = world.surface(p.x, p.z, p.tx, p.tz, {}).halfW, b = createBody(world, 'skater'), k = { x: 0, z: 0, t: 0, tried: false }; b.place(p.x - p.tz * side * hw, p.z + p.tx * side * hw, Math.atan2(p.tz, p.tx) + side * 0.61, 8);
    for (let t = 0; t < 40 * TICK_HZ; t++) {
      const q = b.s, i = { steer: 0, thr: 0, btn: 0 };
      if (t > TICK_HZ) { if (q.onRoad) return t / TICK_HZ; const n = world.nearestRoad(q.x, q.z, 400), e = wrap(Math.atan2(n.z - q.z, n.x - q.x) - (q.speed > 0.5 ? Math.atan2(q.vz, q.vx) : q.h)); i.steer = Math.max(-127, Math.min(127, Math.round(e * 200))); if (q.speed < 5 && t % 60 < 18) { i.thr = 76; i.btn = 16; } }
      if (help && stranded(k, q, i, () => true, () => wayHome(world, q))) i.btn |= BTN.RESPAWN; b.step(i, { tick: t, wetMinute: 0, cars: none }, () => {});
    } return null;
  };
  const places = []; for (let s = 60; s < r.length - 60; s += 480) for (const side of [-1, 1]) places.push([s, side]);
  const alone = places.filter((p) => ride(...p, false) === null), saved = alone.filter((p) => ride(...p, true) === null);
  assert.ok(alone.length > 3, `the bank holds him at ${alone.length} of ${places.length} places`); assert.deepEqual(saved, [], 'but not for good');

  const s = { x: 5, z: 5, onRoad: false, afoot: false }, push = { steer: 0, thr: 76, btn: 0 }, idle = { steer: 0, thr: 0, btn: 0 }, wait = (body, input, may = () => true, move = 0) => { const k = { x: 0, z: 0, t: 0, tried: false }, q = { ...body }; for (let t = 0; t < 10 * TICK_HZ; t++) { q.x += move; if (stranded(k, q, input, may)) return t / TICK_HZ; } return null; };
  assert.ok(Math.abs(wait(s, push) - STRANDED.secs) < 0.1); assert.equal(wait(s, idle), null, 'one who stopped to look stays'); assert.equal(wait({ ...s, afoot: true }, push), null); assert.equal(wait({ ...s, onRoad: true }, push), null);
  assert.equal(wait(s, push, () => false), null, 'nor in an end zone'); assert.equal(wait(s, push, () => true, 0.02), null, 'nor while he gets on');

  /* on a bank: home is up metres above him and far metres away, and comes nearer by `nearer` a second */
  const bank = (up, { nearer = 0, speed = 1, move = 0.02, input = push, far = null } = {}) => { const k = { x: 0, z: 0, t: 0, tried: false }, q = { ...s, speed }; for (let t = 0; t < 30 * TICK_HZ; t++) { q.x += move; if (stranded(k, q, input, () => true, () => ({ up, far: far ? far(t / TICK_HZ) : 100 - nearer * t / TICK_HZ }))) return t / TICK_HZ; } return null; };
  assert.ok(Math.abs(bank(3, { move: 0 }) - STRANDED.bank) < 0.1, 'sooner under a bank'); assert.ok(bank(3) < STRANDED.bank + 0.2, 'slipping about is no better than standing');
  assert.equal(bank(0.5), null, 'on level ground he may go where he likes'); assert.equal(bank(3, { nearer: 1.5 }), null, 'nor one who climbs'); assert.equal(bank(3, { speed: 8, move: 0.13 }), null, 'nor one who rides');
  assert.equal(bank(9, { speed: 8, move: 0.13, nearer: 1 }), null, 'nor one far below who keeps getting nearer');
  assert.equal(bank(9, { speed: 8, move: 0.13, far: (t) => (t < 9 ? 5 + 4 * t : 41 - 1.2 * (t - 9)) }), null, 'nor one who fell far first and then climbs back');
  assert.ok(bank(9, { speed: 8, move: 0.13, far: (t) => 30 + 3 * Math.sin(t) }) < 20, 'going to and fro is not getting nearer'); assert.ok(Math.abs(bank(1.5, { move: 0 }) - STRANDED.secs) < 0.1 && bank(1.5) === null, 'a low bank is no bank');
  assert.ok(Math.abs(bank(9, { speed: 8, move: 0.13 }) - STRANDED.long) < 0.1, 'far below he comes back after a while, riding or not'); assert.equal(bank(9, { input: idle }), null, 'one who looks at the view stays');
});

test('a tap on a warning at the top puts you back; a swipe, a button, a passenger and the other messages do not', () => {
  let el, asked = 0, ride = false; const on = {};
  const make = () => ({ setAttribute() {}, append() {}, remove() {}, getBoundingClientRect: () => ({ bottom: 120 }), textContent: '', hidden: false });
  const win = { addEventListener(n, f) { on[n] = f; }, removeEventListener(n) { delete on[n]; } };
  const note = createMessage({ doc: { createElement: (t) => { const e = make(); if (t === 'div') el = e; return e; } }, root: { appendChild() {} }, win, onReset: () => asked++, may: () => !ride });
  const touch = ({ dx = 0, ms = 100, y = 40, button = false } = {}) => { const e = { pointerId: 1, clientX: 50, clientY: y, timeStamp: 0, target: { closest: () => button || null } }; on.pointerdown(e); on.pointerup({ ...e, clientX: 50 + dx, timeStamp: ms }); };
  note.frame(OFF, WAIT); assert.match(el.className, /\bwarn\b.*\btap\b/); touch(); assert.equal(asked, 1);
  touch({ dx: 90 }); touch({ ms: 2000 }); touch({ y: 300 }); touch({ button: true }); assert.equal(asked, 1);
  ride = true; note.frame(OFF, 0.1); assert.doesNotMatch(el.className, /\btap\b/); touch(); assert.equal(asked, 1);
  ride = false; note.hide(); note.hint('Hit traffic', 'W to drive'); note.frame(null, 0.1); assert.doesNotMatch(el.className, /\b(tap|warn)\b/); touch(); assert.equal(asked, 1);
  note.destroy(); assert.deepEqual(Object.keys(on), []);
});

test('below a checkpoint one is helped back onto the road, at the end of the road one is not', async () => {
  const { world, routes } = await level('cowtown-024520'), by = (id) => routes.find((r) => r.id === `cowtown-024520-${id}`), stop = by('top-stop-yylv'), full = by('run');
  const at = stop.end; assert.ok(!inEndZone(world.endZones, at.x, at.z, stop.id)); assert.ok(inEndZone(world.endZones, full.end.x, full.end.z, full.id));
  for (const c of world.endZones.find((z) => z.runs.includes(stop.id)).cars) assert.ok(inEndZone(world.endZones, c.x, c.z, stop.id));
});

for (const id of ids) test(`${id}: no parked car stands on a sidewalk`, async () => {
  const data = await loadWorld({ base: BASE, dataDir: `game/tracks/${id}/`, buildings: null, read }), { world } = readyLevel({ createWorld }, data), o = {};
  for (const c of world.endZones.flatMap((z) => z.cars)) for (const a of [-1, 0, 1]) for (const b of [-1, 0, 1]) { const co = Math.cos(c.h), si = Math.sin(c.h); world.surface(c.x + co * a * c.halfL - si * b * c.halfW, c.z + si * a * c.halfL + co * b * c.halfW, 0, 0, o, c.y); assert.ok(!o.onRoad && !(world.walks && o.paved), `${c.x}, ${c.z}`); }
});
