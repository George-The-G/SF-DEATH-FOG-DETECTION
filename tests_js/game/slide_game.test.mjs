/** The new skater as the game's player (site/v3/game/skater/player.js): events, points, saving, every mode on a board, clips. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadWorld, createWorld } from '../../site/v3/game/world/index.js';
import { createGame } from '../../site/v3/game/core/game.js';
import { makeSession } from '../../site/v3/game/core/session.js';
import { makeRoute } from '../../site/v3/game/core/routes.js';
import { createLoopback } from '../../site/v3/game/net/loopback.js';
import { createTraffic } from '../../site/v3/game/traffic/cars.js';
import { createNpc } from '../../site/v3/game/npc/skaters.js';
import { createBody as oldBody } from '../../site/v3/game/sim/rider.js';
import { createScore } from '../../site/v3/game/sim/score.js';
import { T, onHeels } from '../../site/v3/game/sim/tricks.js';
import { STATE, EV, BTN } from '../../site/v3/game/core/const.js';
import { createReel, createFilm } from '../../site/v3/game/core/clip.js';
import * as run from '../../site/v3/game/modes/run.js';
import * as race from '../../site/v3/game/modes/race.js';
import * as group from '../../site/v3/game/modes/group.js';
import * as free from '../../site/v3/game/modes/freeskate.js';
import * as roam from '../../site/v3/game/modes/roam.js';
import { createBody, dress } from '../../site/v3/game/skater/player.js';

const read = async (u) => { const b = readFileSync(fileURLToPath(u)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); };
const sf = await loadWorld({ base: new URL('../../site/v3/', import.meta.url).href, read }), world = createWorld(sf), IDLE = { steer: 0, thr: 0, btn: 0 }, wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const hill = { surface: (x, z, hx, hz, o) => Object.assign(o, { y: 500 - 0.08 * x, nx: 0.0797, ny: 0.9968, nz: 0, onRoad: true, edge: 0, s: x, lat: z * (hx < 0 ? -1 : 1), halfW: 500, tx: hx < 0 ? -1 : 1, tz: 0, node: -1 }), collide: (x, z, r, o) => Object.assign(o, { x, z, nx: 0, nz: 0, hits: 0, wedged: false }), nearestRoad: (x) => ({ x, z: 0, tx: 1, tz: 0 }) };
function play(f, { v = 11, make = createBody, ticks = 260, cars = () => null } = {}) { const b = make(hill, 'skater'), ev = []; b.place(0, 0, 0, v); for (let t = 0; t < ticks; t++) b.step(f(t), { cars: cars(b.s) }, (type, a, c) => ev.push([type, a, c])); return { b, ev, tricks: ev.filter((e) => e[0] === EV.TRICK).map((e) => e[1]), points: ev.filter((e) => e[0] === EV.TRICK).reduce((n, e) => n + e[2], 0) }; }
const slide = (t) => ({ steer: t > 40 && t < 90 ? 110 : 0, thr: 0, btn: t > 44 && t < 90 ? 4 : 0 }), flip = (t) => ({ steer: 0, thr: t < 40 ? 90 : t === 41 ? 110 : 0, btn: t === 40 ? 1 : t === 50 ? 2 : 0 });

test('a slide, a 180, a flip and a push are told and paid as the old skater’s are', () => {
  let a = play(slide); assert.ok(a.tricks.includes(T.HEEL_CHECK) && a.tricks.includes(T.DRIFT)); assert.equal(a.ev[0][0], EV.SLIDE_ON); assert.equal(a.ev.at(-1)[0], EV.SLIDE_OFF); const was = play(slide, { make: oldBody }).points; assert.ok(a.points > 0.5 * was && a.points < 2 * was, `${a.points} for ${was}`);
  a = play((t) => ({ steer: t > 40 && t < 80 ? 127 : 0, thr: 0, btn: t > 44 && t < 80 ? (t === 79 ? 6 : 4) : 0 })); assert.ok(a.tricks.includes(T.SLIDE_180));
  a = play(flip); assert.deepEqual(a.ev.map((e) => e[0]), [EV.JUMP, EV.LAND, EV.TRICK]); assert.deepEqual(a.tricks, [T.KICKFLIP]); assert.equal(a.points, play(flip, { make: oldBody }).points);
  a = play((t) => ({ steer: 0, thr: t > 20 && t < 40 ? 70 : 0, btn: t > 20 && t < 40 ? 16 : 0 }), { v: 0 }); assert.deepEqual(a.ev.map((e) => e[0]), [EV.PUSH]);
});

test('a fall is a bail and pays nothing; a car that only just misses pays once; there is no boost meter', () => {
  let x = 60; const car = (s) => ({ n: 1, id: [3], x: [(x -= 0.15)], z: [s.z], h: [Math.PI], speed: [9], halfL: [2.3], halfW: [0.95] }); let a = play(() => IDLE, { cars: car }); assert.equal(a.ev.filter((e) => e[0] === EV.BAIL).length, 1); assert.equal(a.ev.find((e) => e[0] === EV.BAIL)[2], 4); assert.ok(a.ev.findIndex((e) => e[0] === EV.BAIL) > a.ev.map((e) => e[0]).lastIndexOf(EV.TRICK));
  x = 60; a = play(() => IDLE, { ticks: 230, cars: (s) => ({ ...car(s), z: [s.z + 1.9] }) }); assert.deepEqual(a.tricks, [T.NEAR_MISS]); a.b.addBoost(1); assert.equal(a.b.s.boost, null);
  const b = createBody(hill); b.place(0, 0, 0, 5); b.s.burst = 40; for (let t = 0; t < 40; t++) b.step(IDLE, {}, () => {}); const c = createBody(hill); c.place(0, 0, 0, 5); for (let t = 0; t < 40; t++) c.step(IDLE, {}, () => {}); assert.ok(b.s.speed > c.s.speed + 2);
  const still = createBody(hill); still.place(0, 0, 0, 0); assert.equal(still.block(1), true); still.step(IDLE, {}, () => {}); assert.equal(still.s.state, STATE.BLOCKING); still.block(0); assert.equal(still.s.state, STATE.STOPPED);
});

const parts = (session) => { const traffic = createTraffic({ graph: sf.graph, session, world, routes: sf.routes }); return { world, graph: sf.graph, session, net: createLoopback(), traffic, npc: createNpc({ graph: sf.graph, session, world, traffic, routes: sf.routes }), createBody: oldBody, createPlayerBody: createBody, createScore }; };
const start = (mode, density = 1) => createGame({ parts: parts(makeSession({ seed: 5, density, todStartMin: 1290 })), mode, route: makeRoute(sf.routes[0]) });
/** Follows the street, pushes when slow, slides now and then when fast. */
function driver(g) {
  const q = {}, r = g.route; let at = 0; return (t) => { const s = g.mode.body.s; r.project(s.x, s.z, Math.max(0, at - 5), at + 60, q); at = q.s; r.at(Math.min(r.length, at + 5 + s.speed * 0.8), q); const e = wrap(Math.atan2(q.z - s.z, q.x - s.x) - s.h), push = s.speed < 5 && t % 70 < 20, brake = s.speed > 13 && t % 120 < 45; return { steer: brake ? (t % 240 < 120 ? 120 : -120) : Math.round(Math.max(-1, Math.min(1, e * 2.2)) * 110), thr: push ? 70 : 0, btn: push ? 16 : brake ? 4 : 0 }; };
}

test('every mode on a board plays through with him, scores, and saved half way it goes on the same', () => {
  for (const mode of [run, race, group, free, roam]) {
    const g = start(mode), go = driver(g); let other = null, kept = [], slid = 0; const long = mode === free || mode === roam ? 3600 : 60 * 200;
    for (let t = 0; t < long && !g.mode.done; t++) { const i = go(t); if (t === 1500) { other = start(mode); other.load(JSON.parse(JSON.stringify(g.save()))); assert.equal(other.hash(), g.hash(), mode.meta.id); } if (t >= 1500 && t < 2100) kept.push(i); g.step(i); const s = g.mode.body.s; assert.ok(Number.isFinite(s.x + s.z + s.speed + g.mode.status.speed)); if (s.state === STATE.SLIDE) slid++; if (t === 2099) { for (const k of kept) other.step(k); assert.equal(other.hash(), g.hash(), `${mode.meta.id} after`); } }
    if (long > 3600) assert.ok(g.mode.done, `${mode.meta.id} not finished`); assert.ok(slid > 30, mode.meta.id); if (g.mode.score) assert.ok(g.mode.score.total + g.mode.score.pending > 300, `${mode.meta.id}: ${g.mode.score.total}`);
  }
});

/* clips stay in the browser: the ones saved on beta on 2026-12-26 have 41 numbers a tick, in this order. New numbers only ever go after them */
test('a clip saved before grabs and the tilting deck still shows him right', () => {
  const old = Float32Array.from({ length: 41 }, (_, i) => i + 1), p = dress({ state: 0, air: 0, figure: old }), list = [p.bank, p.astray, p.deep, p.near, p.pop, p.push, p.risk, p.turn, p.free.off, p.free.down, p.free.hold, ...p.free.at, p.free.trunk, 1, p.free.hip, ...p.free.feet.flat(), ...p.free.hands.flat(), ...p.deckAt];
  list[14] = 15; assert.deepEqual(list, [...old]); assert.equal(p.grab, 0); assert.equal(p.tilt, 0); // the 15th only says that there is a height for the hips
  const b = createBody(hill); b.place(0, 0, 0, 8); b.s.figure.forEach((v, i) => assert.ok(Number.isFinite(v), `number ${i}`)); assert.ok(b.s.figure.length > 41);
});
test('a clip keeps the new body: feet, hands and board come back as they were', () => {
  const b = createBody(hill), film = { filming: true, worth: 1, subject(o) { Object.assign(o, { id: 9, x: b.s.x + 4, y: b.s.y, z: 0, h: 0, state: 0 }); return true; } }, none = { near: (x, z, r, o) => { o.length = 0; return o; }, view() {} }, g = { tick: 0, mode: { film, body: b }, parts: { npc: none, crowd: null, net: { peers: (t, o) => { o.length = 0; } }, traffic: none } }, reel = createReel(), was = [];
  b.place(0, 0, 0, 8); for (let t = 0; t < 260; t++) { b.step(flip(t), {}, () => {}); g.tick++; reel.tick(g, () => ({ kind: 'skater', color: 1, deck: 1, place: '', outfit: { hat: 7, kit: { helmet: 'full' }, style: { loose: 0.7 } } })); was.push({ deck: Float32Array.from(b.s.deckAt), foot: [...b.s.free.feet[1]], hip: b.s.free.hip, air: b.s.air }); }
  film.filming = false; const clip = reel.tick(g), plain = createFilm(clip).at(60).me; assert.equal(plain.deckAt, undefined); const f = createFilm(clip, dress);
  for (const t of [10, 55, 60, 64, 200, 58]) { const me = f.at(t).me, w = was[t]; for (let i = 0; i < 7; i++) assert.ok(Math.abs(me.deckAt[i] - w.deck[i]) < 1e-5); for (let i = 0; i < 6; i++) assert.ok(Math.abs(me.free.feet[1][i] - w.foot[i]) < 1e-5); assert.ok(Math.abs(me.air - w.air * 0.85) < 1e-5); assert.equal(typeof me.body, 'function'); assert.equal(me.hat, 7); assert.equal(me.kit.helmet, 'full'); assert.equal(me.body.style.loose, 0.7); }
});

test('his strength is a number of his own: ordinary until it is set, felt in the slide, and saved with the ride', () => {
  const ride = (k) => { const b = createBody(hill, 'skater'); b.place(0, 0, 0, 11); assert.equal(b.s.strength, 1); if (k) b.s.strength = k; for (let t = 0; t < 60; t++) b.step(slide(t), {}); return b; }, weak = ride(0.5), strong = ride(2);
  assert.ok(Math.abs(weak.rider.slider.s.slide) < Math.abs(strong.rider.slider.s.slide) - 0.03); assert.equal(ride().hash(), ride(1).hash());
  const c = createBody(hill, 'skater'); c.load(weak.save()); assert.equal(c.s.strength, 0.5); assert.equal(c.rider.opt.body, 0.5); for (let t = 60; t < 120; t++) for (const b of [weak, c]) b.step(slide(t), {}); assert.equal(weak.hash(), c.hash());
});

test('a stalefish does not go along onto the toes: straight from a slide on the heels into one on the toes, he takes the melon', () => {
  for (const stance of [1, -1]) for (const v of [6, 7]) {
    const b = createBody(hill, 'skater'); b.s.stance = stance; b.place(0, 0, 0, v); let stale = 0, toes = 0, wrong = 0;
    for (let t = 0; t < 200; t++) { b.step({ steer: t < 20 ? 0 : (t < 50 ? 127 : -127) * stance, thr: t < 42 ? 100 : 0, btn: t > 35 ? BTN.HOLD | 3 | (t > 50 ? BTN.SLIDE : 0) : 0 }, {}); const q = b.rider; if (!q.m.grab) continue; if (onHeels(q.s, stance)) stale += q.m.grab === T.STALE; else { toes++; wrong += q.m.grab !== T.MELON; } }
    assert.ok(stale > 5 && toes > 10, `${stance} ${v}: ${stale} on the heels, ${toes} on the toes`); assert.ok(wrong <= 1, `${wrong} ticks of a stalefish on the toes`);
  }
});
