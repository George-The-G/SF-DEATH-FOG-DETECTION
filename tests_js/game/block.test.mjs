/* Intersection blocking: when the hand goes up, what it does to traffic, and every scoring rule of CONTRACTS.md section 8. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createGame } from '../../site/v3/game/core/game.js';
import { createEventQueue } from '../../site/v3/game/core/events.js';
import { makeSession } from '../../site/v3/game/core/session.js';
import { makeRoute } from '../../site/v3/game/core/routes.js';
import { TICK_HZ, STATE, NET, EV, KIND, EVENT_DELAY, BTN } from '../../site/v3/game/core/const.js';
import { createTraffic } from '../../site/v3/game/traffic/cars.js';
import { createBody } from '../../site/v3/game/sim/rider.js';
import { createScore } from '../../site/v3/game/sim/score.js';
import { createPlayer, fillStatus, hashFields } from '../../site/v3/game/modes/util.js';
import { createBlock, multiplier, PALM, FINGER } from '../../site/v3/game/modes/block.js';
import * as stub from '../../site/v3/game/stubs/sim.js';
import * as grid from '../../site/v3/game/stubs/world.js';
import * as city from '../../site/v3/game/world/index.js';

const town = await grid.loadWorld(), NODE = 4 * 9 + 4, X = town.graph.nodeX[NODE], Z = town.graph.nodeZ[NODE];
const IDLE = { steer: 0, thr: 0, btn: 0 }, PUSH = { steer: 0, thr: 127, btn: 0 };

/// A skating mode with blocking and nothing else: how any mode wires it in.
const skate = { meta: { id: 'block-test' }, create(ctx) {
  const p = createPlayer(ctx, 'skater'), block = createBlock(ctx, p), status = {};
  return { body: p.body, score: p.score, block, status, actors: [], done: false, start() { p.body.place(X, Z, 0, 0); },
    step(tick, input) { p.step(tick, input); block.step(tick, input); fillStatus(status, p); block.fill(status); },
    save: () => ({ ...p.save(), block: block.save() }), load(o) { p.load(o); block.load(o.block); }, hash: () => hashFields(block.hash(p.hash())) };
} };
/// One relay for several devices: everyone gets every event at the same tick.
function hub() {
  const all = []; let seq = 0;
  return (player) => { const q = createEventQueue(), fns = []; let now = 0; all.push(q);
    return { player, send(type, payload = {}) { const e = { seq: seq++, tick: now + EVENT_DELAY, from: player, type, payload: { ...payload } }; sent.push(e); for (const o of all) o.push({ ...e }); },
      onOrdered(fn) { fns.push(fn); return () => {}; }, step(t) { now = t; q.drain(t, (e) => fns.forEach((f) => f(e))); }, save: () => q.save(), load: (o) => q.load(o), pose() {}, peers: (t, out) => { out.length = 0; return out; } }; };
}
let sent = [];
/// NPC skaters on rails: each runs in a straight line and starts when told.
function rails() {
  const L = [];
  return { list: L, add(o) { L.push({ id: L.length, speed: 8, h: 0, state: STATE.RIDE, ...o }); return L.length - 1; }, get n() { return L.length; },
    step() { for (const o of L) { o.x += Math.cos(o.h) * o.speed * 0.1; o.z += Math.sin(o.h) * o.speed * 0.1; } }, view(i, a, out) { return Object.assign(out, L[i]); },
    near(x, z, r, out) { out.length = 0; L.forEach((o, i) => { if (Math.hypot(o.x - x, o.z - z) < r) out.push(i); }); return out; }, save: () => Float64Array.from(L.flatMap((o) => [o.x, o.z])), load(a) { L.forEach((o, i) => { o.x = a[2 * i]; o.z = a[2 * i + 1]; }); }, hash: () => 0 };
}
function device({ relay = hub(), net = relay(0), seed = 1, density = 2, npc = rails(), traffic: T = createTraffic } = {}) {
  const world = grid.createWorld(town), session = makeSession({ seed, density }), traffic = T({ graph: town.graph, session, world });
  const g = createGame({ parts: { world, graph: town.graph, session, net, traffic, npc, createBody, createScore }, mode: skate, route: makeRoute(grid.gridRoutes[0]) }); g.log = []; g.relay = relay;
  g.run = (n, input = IDLE, each) => { for (let k = 0; k < n; k++) { g.step(input); for (const e of g.takeEvents()) g.log.push(e); if (each && each(k)) return true; } return false; };
  g.of = (type) => g.log.filter((e) => e.type === type); return g;
}
const total = (h) => h.cars + h.waymos;
/// Stand there until cars wait. want(held) picks which.
const standing = (o = {}, want = (h) => total(h) > 0) => { for (let seed = o.seed || 1; seed < 40; seed++) { const g = device({ ...o, npc: rails(), net: undefined, seed }), h = {}; if (g.run(40 * TICK_HZ, IDLE, () => g.mode.block.gesture && want(g.parts.traffic.heldAt(NODE, h)))) return g; } throw new Error('no such queue'); };
/// Send an NPC through along x, back turned to its start 25 m out, and let it go 25 m past.
const pass = (g, o = {}) => { const v = o.speed || 8, i = g.parts.npc.add({ x: X - 25, z: Z + 2, ...o }); g.run(Math.ceil(50 / v * TICK_HZ)); g.parts.npc.list[i].x = -1e5; return i; };

test('the hand goes up by itself: only at a standstill, only in a junction, only with a car coming', () => {
  const g = standing(), on = g.of(EV.BLOCK_ON); assert.ok(on.length >= 1); assert.equal(on[0].a, NODE); assert.equal(g.mode.body.s.state, STATE.BLOCKING); assert.ok(on[0].tick >= 17);
  const empty = device({ density: 0 }); empty.run(600); assert.equal(empty.of(EV.BLOCK_ON).length, 0, 'nobody coming');
  const street = device(); street.mode.body.place(X + 40, Z, 0, 0); street.run(1800); assert.equal(street.of(EV.BLOCK_ON).length, 0, 'mid-street');
  const turning = device(); turning.run(900, { steer: 60, thr: 0, btn: 0 }); assert.equal(turning.of(EV.BLOCK_ON).length, 0, 'turning on the spot');
});
test('palm for a driver, finger for a Waymo, and it follows the nearest car', () => {
  const seen = new Set(); let checked = 0;
  for (let seed = 1; seed < 6; seed++) { const g = device({ seed }); let since = 0, was = -1;
    g.run(3600, IDLE, () => { const b = g.mode.block.gesture; if (!b) { was = -1; return false; } const c = g.parts.traffic.approaching(NODE); if (!c) { was = -1; return false; } since = c.kind === was ? since + 1 : 0; was = c.kind; if (since > 45) { assert.equal(b, c.kind === KIND.WAYMO ? FINGER : PALM); assert.equal(g.mode.body.s.gesture, b); seen.add(b); checked++; } return false; }); }
  assert.deepEqual([...seen].sort(), [PALM, FINGER]); assert.ok(checked > 500);
});
test('pushing off lowers the hand and frees the junction', () => {
  sent = []; const g = standing(), on = sent.filter((e) => e.type === NET.BLOCK_ON).pop().payload; assert.deepEqual([on.x, on.z], [g.mode.body.s.x, g.mode.body.s.z], 'drivers are told where the blocker stands'); sent = []; g.run(20, PUSH); assert.equal(g.mode.block.gesture, 0); assert.equal(g.of(EV.BLOCK_OFF).length, 1);
  g.run(300, PUSH); g.mode.body.place(X + 50, Z, 0, 0); g.run(60); assert.ok(sent.some((e) => e.type === NET.BLOCK_OFF)); assert.ok(sent.some((e) => e.type === NET.VACATE)); assert.equal(g.parts.traffic.junctions.people().length, 0);
});
test('blocking alone scores nothing', () => { const g = standing(); g.run(3600); assert.equal(g.mode.score.total, 0); assert.equal(g.of(EV.BLOCK_SCORE).length, 0); });
test('a skater through a held junction pays 500, a Waymo held adds 1, each one after adds a half, up to 5', () => {
  const plain = standing({ density: 1 }, (h) => h.cars > 0 && h.waymos === 0); pass(plain, { speed: 20 }); const a = plain.of(EV.BLOCK_SCORE); assert.deepEqual(a.map((q) => [q.a, q.b]), [[500, 1]]); assert.equal(plain.mode.score.total, 500);
  const w = standing({}, (h) => h.waymos > 0); for (let k = 0; k < 9; k++) pass(w); const e = w.of(EV.BLOCK_SCORE); assert.equal(e.length, 9); assert.deepEqual(e.map((q) => q.b), [2, 2.5, 3, 3.5, 4, 4.5, 5, 5, 5]); assert.deepEqual(e.map((q) => q.a), e.map((q) => 500 * q.b));
  assert.equal(w.mode.score.total, e.reduce((q, r) => q + r.a, 0)); assert.equal(multiplier(1, 0), 1); assert.equal(multiplier(3, 0), 2); assert.equal(multiplier(1, 3), 2);
});
test('no points: too slow, turned back, fell, on a bus, came by respawn, inside before the hand went up, or no car held', () => {
  const g = standing({}, (h) => h.waymos > 0), none = (what) => { assert.equal(g.of(EV.BLOCK_SCORE).length, 0, what); assert.equal(g.mode.score.total, 0, what); }, { npc } = g.parts;
  pass(g, { speed: 2.5 }); none('slow'); pass(g, { state: STATE.BAIL }); none('fell'); pass(g, { riding: true }); none('bus');
  const back = npc.add({ x: X - 25, z: Z + 2 }); g.run(180); npc.list[back].h = Math.PI; g.run(300); npc.list[back].x = -1e5; none('turned back');
  const hop = npc.add({ x: X - 25, z: Z + 2, speed: 0 }); g.run(30); npc.list[hop].x = X; npc.list[hop].speed = 8; g.run(200); npc.list[hop].x = -1e5; none('respawn');
  pass(g); assert.equal(g.of(EV.BLOCK_SCORE).length, 1, 'and a good one still pays');
  const quiet = device({ density: 0 }); pass(quiet); assert.equal(quiet.mode.score.total, 0);
  const early = device({ seed: g.parts.session.seed }); early.parts.npc.add({ x: X - 5, z: Z + 2, speed: 0 }); early.run(40 * TICK_HZ, IDLE, () => early.mode.block.gesture && total(early.parts.traffic.heldAt(NODE)) > 0); early.parts.npc.list[0].speed = 8; early.run(200); assert.equal(early.mode.score.total, 0, 'inside already');
});
test('a hand in the air with no car waiting pays nobody', () => {
  const g = device({ density: 0 }); g.mode.body.place(X - 50, Z + 2, 0, 0); g.parts.traffic.occupy(1e6, NODE, true); g.run(60); sent = [];
  g.mode.body.place(X - 30, Z + 2, 0, 9); g.run(600, PUSH, () => g.mode.body.s.x > X + 30); g.run(20); assert.ok(sent.some((e) => e.type === NET.PASS)); assert.equal(g.mode.score.total, 0);
});
test('a car that gives up waiting while the skater is still riding through counts as held, one that left before does not', () => {
  const run = (from, until) => { let step = 0; // one scripted driver at the line between two traffic steps
    const g = device({ traffic: (o) => { const T = createTraffic({ ...o, session: { ...o.session, density: 0 } }), go = T.step; T.step = (e) => { step++; go(e); }; T.heldAt = (n, out = {}) => { out.cars = step >= from && step < until ? 1 : 0; out.waymos = 0; return out; }; T.approaching = () => ({ id: 0, kind: KIND.CAR, edge: 0, dist: 1, eta: 1, x: X, z: Z + 9 }); return T; } });
    g.run(120); g.parts.npc.add({ x: X - 16, z: Z + 2 }); g.run(300); return g.of(EV.BLOCK_SCORE).length; }; // inside from about step 31 to 50
  assert.equal(run(5, 40), 1); assert.equal(run(40, 45), 1); assert.equal(run(5, 28), 0); assert.equal(run(60, 90), 0);
});
test('the same skater counts once in 20 s', () => {
  const g = standing({}, (h) => h.waymos > 0), i = pass(g), o = g.parts.npc.list[i], again = () => { o.x = X - 25; g.run(400); o.x = -1e5; return g.of(EV.BLOCK_SCORE).length; };
  assert.equal(again(), 1); g.run(1200); assert.equal(again(), 2);
});

/// Two players on two devices: A stands in the junction, B rides through it.
function pair(seed) { const h = hub(), a = device({ net: h(0), seed }), b = device({ net: h(1), seed }); b.mode.body.place(X - 60, Z + 2, 0, 0); b.both = (n, inB = IDLE, each) => { for (let k = 0; k < n; k++) { a.run(1); b.run(1, inB); if (each && each()) return true; } return false; }; return [a, b]; }
test('two players: the blocker is paid 500 and up, the passer 150, on the word of the same event', () => {
  let done = 0;
  for (let seed = 1; seed < 30 && done < 3; seed++) {
    const [a, b] = pair(seed); if (!b.both(1500, IDLE, () => a.mode.block.gesture === FINGER && a.parts.traffic.heldAt(NODE).waymos > 0)) continue;
    b.mode.body.place(X - 30, Z + 2, 0, 9); if (!b.both(600, PUSH, () => b.mode.body.s.x > X + 30)) continue; b.both(20); done++;
    const s = a.of(EV.BLOCK_SCORE), p = b.of(EV.PASS_SCORE); assert.equal(s.length, 1); assert.equal(p.length, 1); assert.equal(p[0].a, 150); assert.equal(s[0].tick, p[0].tick); assert.equal(a.mode.block.stats.points, s[0].a); assert.equal(b.mode.block.stats.points, 150); assert.equal(b.of(EV.BLOCK_SCORE).length + a.of(EV.PASS_SCORE).length, 0);
    assert.equal(a.parts.traffic.hash(), b.parts.traffic.hash());
  }
  assert.equal(done, 3);
});
test('a made-up pass is ignored unless the rules hold', () => {
  const g = standing({}, (h) => h.waymos > 0), t = g.tick, say = (payload, from = 5) => { const n = g.relay(from); n.step(g.tick); n.send(NET.PASS, payload); g.run(20); };
  for (const bad of [{ node: NODE, at: 0 }, { node: NODE, at: t + 1e4 }, { node: NODE }, { node: -1, at: t }, { node: 1e9, at: t }, { node: NODE + 2, at: t }, { node: NODE, at: NaN }]) say(bad);
  for (const from of [0, 'x', null]) say({ node: NODE, at: t }, from); for (let k = 0; k < 20; k++) say({ node: NODE, player: 100 + k, at: t }, 0); // the blocker posing as others
  assert.equal(g.mode.score.total, 0); for (let k = 0; k < 20; k++) say({ node: NODE, player: 200 + k, at: t }); assert.equal(g.of(EV.BLOCK_SCORE).length, 1, 'one device is one passer');
});
test('an NPC can block for the player', () => {
  const g = device({ seed: 3 }); g.mode.body.place(X - 50, Z + 2, 0, 0); g.parts.traffic.occupy(1e6, NODE, true); assert.ok(g.run(1800, IDLE, () => total(g.parts.traffic.heldAt(NODE)) > 0));
  g.mode.body.place(X - 30, Z + 2, 0, 9); g.run(600, PUSH, () => g.mode.body.s.x > X + 30); g.run(20); assert.equal(g.of(EV.PASS_SCORE).length, 1); assert.equal(g.mode.score.total, 150);
});
test('riding toward a junction tells traffic about a second ahead, once, and lets go after', () => {
  sent = []; const g = device({ density: 0 }); g.mode.body.place(X - 40, Z + 2, 0, 9); g.run(600, PUSH, () => g.mode.body.s.x > X + 30); g.run(20);
  const near = sent.filter((e) => e.payload.node === NODE); assert.deepEqual(near.map((e) => e.type), [NET.OCCUPY, NET.VACATE]); assert.ok(sent.length < 8, `${sent.length} events`);
});
test('same inputs, same result, also from a save in the middle of a block', () => {
  const play = (g, from, to) => { for (let t = from; t < to; t++) g.run(1, t % 1500 > 1440 ? PUSH : t % 700 === 5 ? { steer: 0, thr: 0, btn: BTN.JUMP } : IDLE); }, fresh = () => { const g = device({ seed: 2 }); for (let k = 0; k < 6; k++) g.parts.npc.add({ x: X - 60 - 70 * k, z: Z + 2 }); return g; };
  const a = fresh(), b = fresh(); play(a, 0, 1000); play(b, 0, 1000); assert.equal(a.hash(), b.hash()); assert.ok(a.of(EV.BLOCK_ON).length > 0);
  const c = fresh(); c.load(JSON.parse(JSON.stringify(a.save()))); assert.equal(c.hash(), a.hash()); play(a, 1000, 3200); play(c, 1000, 3200); assert.equal(c.hash(), a.hash()); assert.equal(c.mode.score.total, a.mode.score.total);
});
test('stand-in traffic leaves blocking off', () => { const g = device({ traffic: stub.createTraffic }); g.run(600); assert.equal(g.of(EV.BLOCK_ON).length, 0); assert.equal(typeof g.hash(), 'number'); });

test('the real Potrero run: a stop at each crossing blocks real traffic and pays for a skater', async () => {
  const base = new URL('../../site/v3/', import.meta.url).href, read = async (u) => { const b = readFileSync(fileURLToPath(u)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); };
  const sf = await city.loadWorld({ base, read }), world = city.createWorld(sf), session = makeSession({ seed: 7, density: 2 }), npc = rails(), traffic = createTraffic({ graph: sf.graph, session, world, routes: sf.routes });
  const g = createGame({ parts: { world, graph: sf.graph, session, net: hub()(0), traffic, npc, createBody, createScore }, mode: skate, route: makeRoute(sf.routes[0]) }); let up = 0, paid = 0, tries = 0;
  for (const [e, dir] of sf.routes[0].edges.slice(0, -1)) {
    const n = dir > 0 ? sf.graph.edgeB[e] : sf.graph.edgeA[e], a = {}; world.along(e, dir > 0 ? sf.graph.edgeLen[e] - 30 : 30, 2 * dir, a); const h = Math.atan2(a.tz * dir, a.tx * dir);
    g.mode.body.place(sf.graph.nodeX[n], sf.graph.nodeZ[n], 0, 0); let k = 0; for (; k < 3600 && !(g.mode.block.gesture && total(traffic.heldAt(n)) > 0); k++) g.step(IDLE); if (k === 3600) continue; up++;
    const i = npc.add({ x: a.x, z: a.z, h, speed: 10 }); g.takeEvents(); for (let t = 0; t < 480; t++) g.step(IDLE); tries++; if (g.takeEvents().some((q) => q.type === EV.BLOCK_SCORE)) paid++; npc.list[i].x = -1e6;
  }
  assert.ok(up >= 4, `${up} crossings blocked`); assert.ok(paid >= up - 1, `${paid} of ${tries} paid`); // a driver may give up just before the skater arrives
});
