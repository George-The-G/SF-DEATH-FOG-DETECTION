/* Save this ride: a ride kept in play, sent as a file and ridden again on another device comes out the same. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRideLog, replayRide, physicsId } from '../../site/v3/game/core/ride.js';
import { cleanInput } from '../../site/v3/game/core/inputlog.js';
import { gameFor } from '../../tools/game/playtest/ride.mjs';
import { createBody as newBody } from '../../site/v3/game/skater/player.js';
import { createBody as realBody } from '../../site/v3/game/skater/player2.js';
import { DRIFT } from '../../site/v3/game/sim/drift.js';

const session = { v: 1, seed: 77, epochMs: 1760000000000, weatherId: 'none', todStartMin: 1290, todRate: 1, density: 1, worldId: '' };
const W = await import('../../site/v3/game/world/index.js'), { readFileSync } = await import('node:fs');
session.worldId = (await W.loadWorld({ base: new URL('../../site/v3/', import.meta.url).href, read: async (u) => { const b = readFileSync(new URL(u)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); } })).worldId;
const thumb = (t) => cleanInput({ steer: Math.round(110 * Math.sin(t / 37)), thr: t % 200 < 60 ? 100 : 0, btn: t % 170 > 110 ? 4 : t % 90 === 0 ? 16 : 0 });
const ride = (g, log, n) => { for (let t = 0; t < n; t++) { const i = thumb(t); log.push(i); g.step(i); g.takeEvents(); } };

test('a saved ride plays again exactly, on a hill and in the open city', async () => {
  for (const about of [{ modeId: 'run', route: { id: 'potrero' }, city: false }, { modeId: 'roam', route: { x: 0, z: 0, h: 0 }, city: true }]) {
    const { game } = await gameFor({ session, ...about }), log = createRideLog(); ride(game, { push() {} }, 200); log.begin(game, about); ride(game, log, 1); log.touch(0, 1, 10.4, 20, 5);
    ride(game, log, 1499); const file = JSON.parse(JSON.stringify(log.file({ made: 'now' }))); assert.equal(file.rides.length, 1); const r = file.rides[0]; assert.equal(r.ticks, 1500); assert.deepEqual(r.touches.slice(1), [0, 1, 10, 20, 5]);
    const again = replayRide((await gameFor(r)).game, r); assert.deepEqual(again, { ok: true, ticks: 1500, apart: -1 }, about.modeId);
    r.runs[1] = -r.runs[1] || 50; r.runs[r.runs.length - 3] = 99; r.checks[r.checks.length - 1] ^= 1; assert.equal(replayRide((await gameFor(r)).game, r).ok, false, 'a changed file is noticed');
  }
});

test('a ride of the new skater is told from the other one’s by its physics, and plays again exactly', async () => {
  const about = { modeId: 'run', route: { id: 'potrero' }, city: false }, id = physicsId(newBody), { F, game } = await gameFor({ session, ...about }, undefined, id), log = createRideLog(); assert.equal(typeof F.createPlayerBody, 'function'); assert.ok(game.mode.body.s.figure);
  log.begin(game, about); ride(game, log, 1500); const r = JSON.parse(JSON.stringify(log.file({ made: 'now' }))).rides[0]; assert.deepEqual(replayRide((await gameFor(r, undefined, id)).game, r), { ok: true, ticks: 1500, apart: -1 });
  assert.equal((await gameFor(r)).game.mode.body.s.figure, undefined);
});

test('only the last minutes are kept, and the ride before this one', async () => {
  const about = { modeId: 'run', route: { id: 'potrero' }, city: false }, { game } = await gameFor({ session: { ...session, density: 0 }, ...about }), log = createRideLog(); log.begin(game, about);
  ride(game, log, 60 * 60 * 5 + 10); let f = log.file(); assert.ok(f.rides[0].ticks > 60 * 60 * 3 && f.rides[0].ticks <= 60 * 60 * 4); assert.ok(replayRide((await gameFor(f.rides[0])).game, f.rides[0]).ok);
  log.changed(); ride(game, log, 400); f = log.file(); assert.equal(f.rides.length, 2); assert.equal(f.rides[1].ticks, 400);
  log.changed(); ride(game, log, 20); log.changed(); f = log.file(); assert.deepEqual(f.rides.slice(1).map((r) => r.ticks), [400], 'a blink is not kept');
  for (let k = 0; k < 6; k++) { game.mode.body.s.slick = k / 6; log.changed(); ride(game, log, 400); } f = log.file(); assert.equal(f.rides.length, 5, 'the last pieces between changes');
  for (const r of f.rides.slice(2)) assert.ok(replayRide((await gameFor(r)).game, r).ok, 'and the wheels chosen on the way replay too');
  log.begin(game, about); ride(game, log, 400); assert.equal(log.file().rides.length, 2);
});

test('the physics number changes with the physics', async () => {
  const { createBody } = await import('../../site/v3/game/sim/rider.js'), a = physicsId(createBody), was = DRIFT.scrub; assert.equal(physicsId(createBody), a); DRIFT.scrub *= 1.01; assert.notEqual(physicsId(createBody), a); DRIFT.scrub = was;
});

test('a saved ride of the realistic skater keeps what the thumb asked of him, also when it came later', async () => {
  const about = { modeId: 'run', route: { id: 'potrero' }, city: false }, id = physicsId(realBody), fresh = async () => { const { F, game } = await gameFor({ session, ...about }, undefined, id); assert.equal(F.createPlayerBody, realBody); return game; };
  const game = await fresh(), log = createRideLog(); log.begin(game, about); for (let t = 0; t < 1500; t++) { const i = cleanInput({ steer: 0, thr: t < 700 && t % 60 < 18 ? 76 : 0, btn: t < 700 && t % 60 < 18 ? 16 : 0, ...(t > 700 ? { intent: { leanTarget: 0.5 * Math.sin(t / 50), heightTarget: 0.4 } } : {}) }); log.push(i); game.step(i); game.takeEvents(); }
  assert.ok(game.mode.body.s.speed > 3); const r = JSON.parse(JSON.stringify(log.file({}))).rides[0]; assert.deepEqual(replayRide(await fresh(), r), { ok: true, ticks: 1500, apart: -1 }); assert.equal(replayRide(await fresh(), { ...r, minds: [] }).ok, false);
});
