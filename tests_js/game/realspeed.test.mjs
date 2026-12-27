/* Real speeds: on for everyone who skates. A ride saved before them plays again as it was ridden. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createBody as player } from '../../site/v3/game/skater/player.js';
import { createBody as rival } from '../../site/v3/game/sim/rider.js';
import { createMe } from '../../site/v3/game/open/me.js';
import { createRideLog, replayRide, physicsId } from '../../site/v3/game/core/ride.js';
import { cleanInput } from '../../site/v3/game/core/inputlog.js';
import { gameFor } from '../../tools/game/playtest/ride.mjs';
import { loadWorld, createWorld } from '../../site/v3/game/world/index.js';
import { readFileSync } from 'node:fs';

const base = new URL('../../site/v3/', import.meta.url).href, read = async (u) => { const b = readFileSync(new URL(u)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); };
/* a straight street without end that falls by `grade` */
const hill = (grade, real) => { const l = Math.hypot(1, grade); return { real, minute: 0, surface: (x, z, a, b, o = {}) => Object.assign(o, { y: 5000 - grade * x, nx: grade / l, ny: 1 / l, nz: 0, onRoad: true, edge: 0, s: x, lat: z, halfW: 500, tx: 1, tz: 0, grade: -grade, node: -1, wet: 0 }),
  collide: (x, z, r, o = {}) => Object.assign(o, { hit: false }), nearestRoad: () => null, roofAt: () => -1 }; };
const mph = (make, grade, real, thr, secs) => { const b = make(hill(grade, real), 'skater'); b.place(0, 0, 0, 8); for (let t = 0; t < secs * 60; t++) b.step({ steer: 0, thr, btn: 0 }, { tick: t, wetMinute: 0, cars: null }, () => {}); return b.s.speed * 2.237; };

test('real speeds: faster in a tuck, a little upright, for the player and the pack alike', () => {
  for (const make of [player, rival]) {
    assert.ok(mph(make, 0.06, true, 100, 25) > mph(make, 0.06, false, 100, 25) + 4, 'tucked on 6%');
    const up = mph(make, 0.06, true, 0, 60) - mph(make, 0.06, false, 0, 60); assert.ok(up > 0.3 && up < 6, `upright on 6%: ${up}`);
  }
  const v = mph(player, 0.06, true, 100, 25); assert.ok(v > 35 && v < 50, `${v}`);
});

test('a world without real speeds rides as before them', () => {
  for (const make of [player, rival]) { const plain = (w) => { const b = make(w, 'skater'); b.place(0, 0, 0, 9); for (let t = 0; t < 600; t++) b.step({ steer: (t * 7) % 200 - 100, thr: t % 120, btn: t % 90 > 70 ? 4 : 0 }, { tick: t, wetMinute: 0, cars: null }, () => {}); return b.hash(); }; const w = hill(0.08); delete w.real; assert.equal(plain(w), plain(hill(0.08, false))); assert.notEqual(plain(w), plain(hill(0.08, true))); }
});

test('every world has real speeds, and a star from a best of either physics stays', async () => {
  assert.equal(createWorld(await loadWorld({ base, read })).real, true);
  const m = new Map(), s = { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) }, me = createMe({ storage: s });
  m.set('deathfog.best.run.potrero', '{"rank":"S"}'); assert.equal(me.rank('run', 'potrero'), 'S'); m.set('deathfog.best.real.run.potrero', '{"rank":"C"}'); assert.equal(me.rank('run', 'potrero'), 'S');
  m.set('deathfog.best.real.run.ggh-red', '{"rank":"B"}'); assert.equal(me.rank('run', 'ggh-red'), 'B');
});

test('a ride plays again with the physics it was ridden with, also when the switch moved on the way', async () => {
  const { worldId } = await loadWorld({ base, read });
  const session = { v: 1, seed: 77, epochMs: 1760000000000, weatherId: 'none', todStartMin: 1290, todRate: 1, density: 1, worldId }, about = { modeId: 'race', route: { id: 'potrero' }, city: false }, id = physicsId(player);
  const { game } = await gameFor({ session, ...about }, undefined, id), log = createRideLog(), world = game.parts.world, go = (n) => { for (let t = 0; t < n; t++) { const i = cleanInput({ steer: Math.round(60 * Math.sin(t / 40)), thr: 100, btn: 0 }); log.push(i); game.step(i); game.takeEvents(); } };
  world.real = false; assert.equal('real' in game.save(), false); log.begin(game, about); go(600); world.real = true; log.changed(); go(600); world.real = false; log.changed(); go(600);
  const rides = JSON.parse(JSON.stringify(log.file())).rides; assert.deepEqual(rides.map((r) => r.start.real), [undefined, 1, undefined]);
  for (const r of rides) { const again = (await gameFor(r, undefined, id)).game; again.parts.world.real = !r.start.real; assert.deepEqual(replayRide(again, r), { ok: true, ticks: 600, apart: -1 }); assert.equal(again.parts.world.real, !!r.start.real); }
});
