/* Group runs and races on the real streets: everyone gets down, the pack holds together, tows and slingshots work, and every device agrees. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createDraft, DRAFT, PACK_ID } from '../../site/v3/game/npc/pack.js';
import * as race from '../../site/v3/game/modes/race.js';
import * as group from '../../site/v3/game/modes/group.js';
import { createTraffic } from '../../site/v3/game/traffic/cars.js';
import { createNpc } from '../../site/v3/game/npc/skaters.js';
import { createBody } from '../../site/v3/game/sim/rider.js';
import { createScore } from '../../site/v3/game/sim/score.js';
import { createGame } from '../../site/v3/game/core/game.js';
import { makeSession } from '../../site/v3/game/core/session.js';
import { makeRoute } from '../../site/v3/game/core/routes.js';
import { createLoopback } from '../../site/v3/game/net/loopback.js';
import { BTN, STATE, TICK_HZ } from '../../site/v3/game/core/const.js';
import { rng } from '../../site/v3/game/core/rng.js';
import * as city from '../../site/v3/game/world/index.js';
import { createPath, createRider } from '../../tools/game/playtest/bots.mjs';

const base = new URL('../../site/v3/', import.meta.url).href;
const read = async (u) => { const b = readFileSync(fileURLToPath(u)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); };
const sf = await city.loadWorld({ base, read }), world = city.createWorld(sf);
function make(mode, { id = 'potrero', density = 1, seed = 5 } = {}) {
  const session = makeSession({ seed, density, todStartMin: 1290 }), traffic = createTraffic({ graph: sf.graph, session, world, routes: sf.routes });
  const npc = createNpc({ graph: sf.graph, session, world, traffic, routes: sf.routes }), route = makeRoute(sf.routes.find((r) => r.id === id));
  return createGame({ parts: { world, graph: sf.graph, session, net: createLoopback(), traffic, npc, createBody, createScore }, mode, route });
}
const IDLE = { steer: 0, thr: 0, btn: 0 }, BRAKE = { steer: 0, thr: -127, btn: 0 }; // a bus can still shove someone who stands on the brake
/** A player who drifts the corners. In a group run they hold the pocket instead of going flat out. */
function player(g, keep) {
  const r = g.route, bot = createRider('drifter', createPath(r.px.map((x, i) => ({ x, z: r.pz[i] }))), 1), { m } = { m: g.mode };
  return () => {
    const s = m.body.s, i = bot.next(s); if (!keep) return i;
    const want = m.pack.riders[0].body.s.speed + (m.pack.riders[0].s - 7 - m.status.progress * r.length) * 0.6; i.thr = Math.round(Math.max(-1, Math.min(1, (want - s.speed) * 0.8)) * 127); if (i.btn & BTN.SLIDE) i.thr = Math.max(0, i.thr);
    if (want > s.speed + 1.5 && !(i.btn & BTN.SLIDE)) i.btn |= BTN.BOOST; return i;
  };
}
function ride(g, next, each = () => {}) { let t = 0; while (!g.mode.done && t++ < 200 * TICK_HZ) { g.step(next()); each(); } return g.mode.result; }

test('a race: everyone waits for the start, drifts down and gets a place that matches the road', () => {
  const g = make(race), go = player(g), P = g.mode.pack; let slid = 0;
  for (let t = 0; t < 170; t++) g.step(IDLE); for (const s of g.mode.actors) assert.ok(s.speed < 0.3, 'a false start');
  assert.equal(new Set(g.mode.actors.map((s) => s.id)).size, 5); assert.equal(g.mode.actors[0].id, PACK_ID);
  const r = ride(g, go, () => { for (const s of g.mode.actors) { assert.ok(Number.isFinite(s.x + s.z + s.h)); if (s.state === STATE.SLIDE) slid++; } });
  assert.ok(r, 'did not finish'); assert.ok('SABCD'.includes(r.rank)); const place = 1 + P.riders.filter((q) => q.end).length; assert.equal(r.rows[0][1], `${place} of 6`); assert.equal(r.title, place === 1 ? 'You won' : r.title);
  assert.ok(slid > 300, `${slid} ticks of rival drifting`); for (const q of P.riders) assert.ok(q.s > 0.55 * g.route.length, `${q.name} got only ${Math.round(q.s)} m`);
  for (let t = 0; t < 120; t++) g.step(IDLE);
});

test('a race left alone is lost: the front three get to the bottom of every hill and stop there, and the last two hang back', () => {
  for (const def of sf.routes) {
    const g = make(race, { id: def.id, density: 0 }); const front = g.mode.pack.riders.slice(0, 3), back = g.mode.pack.riders.slice(3); let t = 0; while (t++ < 420 * TICK_HZ && !front.every((r) => r.end)) g.step(BRAKE);
    for (const r of back) { assert.equal(r.lifts, 0, `${def.id}: ${r.name} was stuck`); if (!g.mode.done) assert.ok(r.s < Math.max(...front.map((q) => q.s))); }
    for (const r of front) { assert.ok(r.end, `${def.id}: ${r.name} stopped at ${Math.round(r.s)} of ${Math.round(g.route.length)} m`); assert.equal(r.lifts, 0, `${def.id}: ${r.name} was stuck`); }
    if (!g.mode.done) assert.equal(g.mode.status.goal, '6th of 6'); for (let k = 0; k < 600; k++) g.step(IDLE); for (const r of front) assert.ok(r.body.s.speed < 0.5, 'rolling on past the finish');
  }
});

test('a group run: holding the pocket builds the pack and pays more than leaving it', () => {
  const a = make(group), ra = ride(a, player(a, true)), b = make(group), rb = ride(b, player(b, false)); assert.ok(ra && rb);
  const share = (r) => parseInt(r.rows[0][1], 10), pts = (r) => r.rows[1][1]; assert.ok(share(ra) > 60, `${share(ra)}% in the pack`); assert.ok(share(ra) > share(rb)); assert.ok(pts(ra) > 2 * pts(rb), `${pts(ra)} in the pack, ${pts(rb)} alone`);
});

test('the crew waits for a player who stays behind, and slides when they slide', () => {
  const g = make(group, { density: 0 }); for (let t = 0; t < 30 * TICK_HZ; t++) g.step(IDLE);
  const far = g.mode.pack.riders[0].s; assert.ok(far > 20 && far < 90, `leader ${Math.round(far)} m away`); for (const s of g.mode.actors) assert.ok(s.speed < 3);
  const h = make(group, { density: 0 }), go = player(h, true); let mine = 0, both = 0;
  for (let t = 0; t < 40 * TICK_HZ; t++) { const i = go(); if (t > 600 && t % 240 < 70) { i.btn |= BTN.SLIDE; i.steer = i.steer || 40; } h.step(i); if (h.mode.body.s.state === STATE.SLIDE && h.mode.body.s.holdT > 40) { mine++; if (h.mode.actors.filter((s) => s.state === STATE.SLIDE).length >= 2) both++; } }
  assert.ok(mine > 60 && both > 0.4 * mine, `${both} of ${mine} ticks together`);
});

test('holding a crossing for the crew pays as they come through', () => {
  const g = make(group, { id: 'ggh-green', density: 3 }), P = g.mode.pack, seen = new Set(); let node = -1; for (let t = 0; t < 300; t++) g.step(IDLE);
  for (let t = 0; t < 100 * TICK_HZ && !g.mode.done && !g.mode.block.stats.let; t++) { // stand in each junction the leader is coming to until the last of them is through
    const lead = P.riders[0].s, j = P.juncs.find((k) => k[1] > lead + 25 && !seen.has(k[0])), last = Math.min(...P.riders.map((r) => r.s)), at = P.juncs.find((k) => k[0] === node);
    if (j && (!at || last > at[2] + 8)) { const a = g.route.at((j[1] + j[2]) / 2, {}); g.mode.body.place(a.x + a.tz * 3, a.z - a.tx * 3, 0, 0); node = j[0]; seen.add(node); }
    g.step(IDLE);
  }
  assert.ok(g.mode.block.stats.let > 0, `nobody let through at ${seen.size} crossings`); assert.ok(g.mode.score.total >= 500);
});

test('traffic counts each of the crew, and only their own player can move them', () => {
  const g = make(group), J = g.parts.traffic.junctions, at = (who) => J.people().find((p) => p.who === who)?.node, say = (type, from, player, node) => J.event({ type, from, payload: { node, player } });
  const seen = new Set(), go = player(g, true); for (let t = 0; t < 30 * TICK_HZ; t++) { g.step(go()); for (const p of J.people()) if (p.who >= PACK_ID) seen.add(p.who); } assert.equal(seen.size, 5, 'cars know about the whole crew');
  say('OCCUPY', 3, PACK_ID + 16 * 3 + 2, 5); assert.equal(at(PACK_ID + 50), 5); assert.equal(at(3), undefined);
  say('OCCUPY', 4, PACK_ID + 50, 7); assert.equal(at(PACK_ID + 50), 5); assert.equal(at(4), 7, 'counted as the sender instead'); say('VACATE', 4, PACK_ID + 50, 5); assert.equal(at(PACK_ID + 50), 5);
  say('OCCUPY', 4, 3, 8); assert.equal(at(3), undefined); say('BLOCK_ON', 3, PACK_ID + 50, 9); assert.equal(at(3), 9, 'crew cannot block'); say('VACATE', 3, PACK_ID + 50, 5); assert.equal(at(PACK_ID + 50), undefined);
});

test('a tow needs someone close in front, fills the boost and ends in a slingshot', () => {
  const s = { x: 0, z: 0, h: 0, vx: 10, vz: 0, speed: 10, state: STATE.RIDE, boost: 0, burst: 0 }, o = { ...s, x: 4 }, d = createDraft();
  for (let t = 0; t < DRAFT.ready; t++) assert.equal(d.step(s, [s, o]), false); assert.ok(d.ready && d.amount > 0.5 && s.boost > 0.02 && s.vx > 10.5);
  o.z = 3; assert.equal(d.step(s, [o]), true); assert.equal(s.burst, DRAFT.sling); assert.equal(d.step(s, [o]), false);
  for (const bad of [{ x: 20 }, { x: -4 }, { z: 2.5 }, { h: 3 }, { speed: 1 }, { state: STATE.BAIL }]) { const e = createDraft(); for (let t = 0; t < 30; t++) e.step(s, [{ ...s, x: 4, z: 0, ...bad }]); assert.equal(e.amount, 0, JSON.stringify(bad)); }
});

for (const mode of [race, group]) test(`${mode.meta.id}: two devices agree, and a late joiner carries on the same`, () => {
  const r = rng(3, 99, 0), ins = []; let i = { ...IDLE }, left = 0; for (let t = 0; t < 2400; t++) { if (left-- <= 0) { left = r.int(50); i = { steer: r.int(255) - 127, thr: r.int(200) - 60, btn: r.int(8) === 0 ? BTN.RESPAWN : r.int(32) }; } ins.push(i); }
  const a = make(mode, { density: 2 }), b = make(mode, { density: 2 }); for (let t = 0; t < 1200; t++) { a.step(ins[t]); b.step(ins[t]); if (t % 50 === 0) assert.equal(a.hash(), b.hash(), `tick ${t}`); }
  const c = make(mode, { density: 2 }); c.load(JSON.parse(JSON.stringify(a.save()))); assert.equal(c.hash(), a.hash());
  for (let t = 1200; t < 2400; t++) { a.step(ins[t]); c.step(ins[t]); if (t % 50 === 0) assert.equal(c.hash(), a.hash(), `tick ${t}`); } assert.equal(c.hash(), a.hash());
});
