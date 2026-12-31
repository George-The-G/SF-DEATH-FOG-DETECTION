/* Falls with weight in the game (skater/fallen.js): they end, he gets up, and the same inputs give the same fall wherever they are played again. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createBody, createFaller, dress } from '../../site/v3/game/skater/player2.js';
import { FALL_AT, MORE } from '../../site/v3/game/skater/player.js';
import { createTumble, PARTS } from '../../site/v3/game/skater/tumble.js';
import { FALLEN } from '../../site/v3/game/skater/fallen.js';
import { MOVE } from '../../site/v3/game/skater/rider.js';
import { FIGURE, LYING } from '../../site/v3/game/net/protocol.js';
import { BTN, EV, STATE } from '../../site/v3/game/core/const.js';
import { physicsId, createRideLog, replayRide } from '../../site/v3/game/core/ride.js';
import { cleanInput } from '../../site/v3/game/core/inputlog.js';
import { gameFor } from '../../tools/game/playtest/ride.mjs';
import { labOn } from './online_lab.mjs';
import { loadCity } from '../../server/relay/world.mjs';
import { LEVEL_ROOM } from '../../server/relay/city.mjs';
import { checkRun } from '../../server/relay/check.mjs';
import { TOGETHER } from '../../site/v3/game/open/gear.js';
import { createPath, createRider, onNewSkater } from '../../tools/game/playtest/bots.mjs';

/** A straight street down +x, with a wall across it at `wall`. */
const street = (grade = -0.06, wall = Infinity) => ({ minute: 0,
  surface: (x, z, a, b, o = {}) => { const n = 1 / Math.sqrt(1 + grade * grade); return Object.assign(o, { y: x * grade, nx: -grade * n, ny: n, nz: 0, onRoad: true, edge: 0, s: x, lat: z, halfW: 500, tx: 1, tz: 0, grade, node: -1, wet: 0 }); },
  collide: (x, z, r, o = {}) => Object.assign(o, { x: Math.min(x, wall - r), z, nx: x > wall - r ? -1 : 0, nz: 0, hits: x > wall - r ? 1 : 0, hit: x > wall - r, wedged: false }), nearestRoad: (x) => ({ x, z: 0, tx: 1, tz: 0, edge: 0 }), roofAt: () => -1 });
const NONE = { steer: 0, thr: 0, btn: 0 }, step = (b, n, i = NONE, seen = () => {}) => { for (let k = 0; k < n; k++) b.step(i, { cars: [] }, (e, a, c) => seen(e, a, c)); };
const thrown = (why, v = 9, world = street()) => { const b = createFaller(world); b.place(0, 0, 0, v); step(b, 20); b.fall(why); return b; };
const down = (b, i = NONE) => { let n = 0; while (b.rider.m.move === MOVE.FALL && n < FALLEN.longest + 2) { step(b, 1, i); n++; } return n; };

test('every kind of fall ends, he gets up, and nothing of it stays in the drawing or in what is saved', () => {
  for (const v of [2, 6, 13]) for (let why = 1; why < 8; why++) {
    const b = thrown(why, v), len = createFaller(street()).save().length; assert.equal(b.s.state, STATE.BAIL); step(b, 1); assert.ok(b.save().length > len); assert.ok(b.s.figure[FALL_AT] === 1);
    const n = down(b); assert.ok(n > 20 && n < FALLEN.longest, `${why} at ${v}: ${n} ticks`); let last = 1, big = 0; for (let k = 0; k < 200 && (b.rider.m.move === MOVE.UP || last); k++) { step(b, 1); const w = b.s.figure[FALL_AT]; big = Math.max(big, last - w); last = w; }
    assert.ok(big < 0.1, 'he gets up bit by bit'); assert.equal(b.rider.m.move, MOVE.RIDE); assert.ok(b.s.figure.every(Number.isFinite)); step(b, 1); assert.ok(b.s.figure.slice(FALL_AT).every((x) => x === 0)); assert.equal(b.save().length, len); assert.equal(dress(b.s).fallen, null);
  }
});
test('the older falls are as they were without the switch, and the numbers sent to others are where the network looks for them', () => {
  const b = createBody(street()); b.place(0, 0, 0, 9); step(b, 20); b.fall(4); step(b, 10); assert.equal(b.s.figure[FALL_AT], 0); assert.equal(b.save().length, createBody(street()).save().length); assert.deepEqual([FALL_AT, MORE], [LYING, FIGURE]);
  assert.notEqual(physicsId(createBody), physicsId(createFaller), 'a kept ride tells which of the two rode it');
});
test('a fall taken up in the middle goes on exactly the same', () => {
  for (const at of [3, 25, 90, 260]) { const a = thrown(4), b = createFaller(street()); step(a, at); b.load(a.save()); const i = { steer: 80, thr: -40, btn: 0 }; for (let k = 0; k < 40; k++) { step(a, 7, i); step(b, 7, i); assert.equal(a.hash(), b.hash(), `${at} + ${k * 7}`); } assert.deepEqual([...a.s.figure], [...b.s.figure]); }
});
test('a second fall carries nothing over from the first, and one gone through limp ends the same after a load', () => {
const a = thrown(4); down(a); const used = a.rider.opt.fallen.body, other = createTumble(), q = Array.from({ length: PARTS * 4 }, (_, i) => (i % 4 ? 0 : 1)); for (const t of [used, other]) t.place(q, 0, 1, 0, 3); assert.deepEqual([...used.save()], [...other.save()]);
  for (let k = 0; k < 14; k++) { const x = thrown(1 + (k % 7), 3 + k), y = createFaller(street()), limp = { steer: 0, thr: 0, btn: BTN.GRAB }; step(x, 20 + 3 * k); step(x, 10, limp); y.load(x.save()); down(x, limp); down(y, limp); assert.equal(x.rider.m.how, y.rider.m.how); assert.equal(x.hash(), y.hash()); }
});
test('the thumb steers him, and a second finger lets him go limp, but not one that was held when he fell', () => {
  const to = [-127, 127].map((steer) => { const b = thrown(1, 11); down(b, { steer, thr: 0, btn: 0 }); return b.s.z; }); assert.ok(to[1] - to[0] > 2, `${to}`);
  const hurt = (btn, late) => { let sum = 0; for (let why = 1; why < 8; why++) { const b = thrown(why, 10); if (late) step(b, 1); step(b, 200, { steer: 0, thr: 0, btn }); sum += b.s.hurt; } return sum; }; const own = hurt(0, true), limp = hurt(BTN.HOLD, true); assert.ok(limp > own * 1.3, `${limp} against ${own}`); assert.equal(hurt(BTN.HOLD, false), hurt(0, false));
});
test('out cold he lies there longer', () => { const long = [0, 150].map((hurt) => { const b = thrown(2, 5); b.rider.opt.fallen.reflex.m.hurt = hurt; return down(b); }); assert.ok(long[1] - long[0] > 60, `${long}`); });
test('a wall stops him, and he never ends up behind it', () => {
  for (const v of [5, 9, 14]) { const b = thrown(4, v, street(-0.06, 2.5 + v * 0.4)); let far = 0; for (let k = 0; k < 500; k++) { step(b, 1); far = Math.max(far, b.s.x); } assert.ok(far <= 2.5 + v * 0.4 && far > 1 + v * 0.4, `${v}: ${far}`); }
  const b = createFaller(street(-0.06, 30)); b.place(0, 0, 0, 12); let bail = 0; step(b, 400, NONE, (e) => { if (e === EV.BAIL) bail++; }); assert.equal(bail, 1, 'and riding into one is a fall like any other'); assert.ok(b.s.x < 30);
});

const W = await import('../../site/v3/game/world/index.js'), session = { v: 1, seed: 77, epochMs: 1760000000000, weatherId: 'none', todStartMin: 1290, todRate: 1, density: 1, worldId: '' };
test('a saved ride in the city with falls in it plays again exactly', async () => {
  session.worldId = (await W.loadWorld({ base: new URL('../../site/v3/', import.meta.url).href, read: async (u) => { const b = readFileSync(new URL(u)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); } })).worldId;
  const about = { modeId: 'run', route: { id: 'potrero' }, city: false }, id = physicsId(createFaller), fresh = async () => { const { F, game } = await gameFor({ session, ...about }, undefined, id); assert.equal(F.createPlayerBody, createFaller); return game; };
  const game = await fresh(), log = createRideLog(); log.begin(game, about); let fell = 0, was = 0;
  for (let t = 0; t < 2400; t++) { const push = t % 60 < 18, i = cleanInput({ steer: t % 900 > 420 ? 110 : 0, thr: push ? 76 : 0, btn: push ? 16 : 0 }); log.push(i); game.step(i); game.takeEvents(); const s = game.mode.body.s.state === STATE.BAIL; if (s && !was) fell++; was = s; }
  assert.ok(fell > 0, 'he did fall'); const r = JSON.parse(JSON.stringify(log.file({}))).rides[0]; assert.deepEqual(replayRide(await fresh(), r), { ok: true, ticks: r.ticks, apart: -1 });
});
test('online a run with a fall in it is confirmed, and the others see him lie there', { timeout: 300000 }, async () => {
  const level = 'jamison-creek', open = (o = {}) => loadCity({ level, walls: false, ...o }), city = await open(), whole = await open({ walls: true }), route = [...city.routes.values()].reduce((a, r) => (r.length < a.length ? r : a)), modeOf = (id) => city.F.modes.find((m) => m.meta.id === id), jobs = [];
  const L = labOn({ city, load: (o) => open({ walls: true, ...o }), mode: modeOf('roam'), route })({ more: { todStartMin: LEVEL_ROOM.todStartMin }, limit: LEVEL_ROOM.limit, checker: { check: async (job) => { jobs.push(structuredClone(job)); return checkRun(whole, job); } } }), kind = { newSkater: true, sim2: true, falls: true };
  const a = await L.join('Ann', kind), b = await L.join('Bo', kind); await L.run(2); const bot = onNewSkater(createRider('drifter', createPath(route.px.map((x, i) => ({ x, z: route.pz[i] }))), 1)); a.online.parts.world.real = true; a.begin(modeOf('run')); Object.assign(a.game.mode.body.s, TOGETHER, { kit: null }); a.game.mode.body.setPreset(null);
  let fell = 0, seen = 0; a.drive = (g) => { const s = g.mode.body.s; if (s.state === STATE.BAIL) fell++; return !fell && s.speed > 7 ? { steer: 127, thr: 0, btn: 0 } : bot.next(s); };
  for (let i = 0; i < 9000 && !a.results.length; i++) { await L.run(seen > 3 ? 1 : 0.2); const s = a.game.mode.body.s; if (seen < 4 && i % 3 === 0) b.game.mode.put(s.x + 6, s.z, 0, 0); const p = b.online.net.peers(b.game.tick, [])[0]; if (p?.figure?.[FALL_AT] > 0.5) { seen++; assert.ok(p.figure[FALL_AT + 2] > 2 && dress(p).fallen); } }
  assert.ok(fell > 30, 'he fell'); assert.ok(seen > 3, 'and Bo saw it'); assert.equal(a.results[0]?.checked, true, a.results[0]?.why); assert.equal(jobs[0].skater, 3); assert.equal(checkRun(whole, { ...structuredClone(jobs[0]), skater: 2 }).ok, false);
});
