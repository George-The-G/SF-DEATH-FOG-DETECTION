/* Wheels that warm up and lose their skin (site/v3/game/skater/warm_wheels.js): against the gear bench's heat flow, what warms them, how long the skin lasts, and that a saved ride keeps it. */
import { WEAR } from '../../site/v3/game/skater/wheel_wear.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as W from '../../site/v3/game/skater/workshop.js';
import { mountBoard, PRESETS } from '../../site/v3/game/skater/hardware.js';
import { useWheel, skinGrip, freshUsed, USED, SKIN, WARM } from '../../site/v3/game/skater/warm_wheels.js';
import { mount, slide } from '../../site/v3/game/open/rides.js';
import { BTN } from '../../site/v3/game/core/const.js';
import { physicsId } from '../../site/v3/game/core/ride.js';
import { createBody } from '../../site/v3/game/skater/player2.js';
import { gameFor } from '../../tools/game/playtest/ride.mjs';
import { build } from '../../tools/gear-lab/summary.mjs';
import { ride } from '../../tools/gear-lab/warm.mjs';
import { WHEELS } from '../../tools/gear-lab/reference.mjs';

const near = (a, b, tol, say) => assert.ok(Math.abs(a - b) <= tol, `${say}: ${a} against ${b}`);
const made = (shape, o = {}) => { const b = W.freshBuild(shape); Object.assign(b.wheels, o); return b; }, wheelOf = (o) => mountBoard(W.specOf(made('single', o))).wheel;

test('only boards from the workshop have such wheels', () => { for (const k in PRESETS) { const w = mountBoard(PRESETS[k]).wheel; assert.ok(!w.layers && !w.skin); } assert.ok(wheelOf({}).layers); assert.equal(wheelOf({ skin: 'mold' }).skin, true); assert.equal(wheelOf({ skin: 'stone' }).skin, false); });

test('the three layers warm and cool as the bench works it out, in a slide and after it', () => {
  const b = build(WHEELS.usual), rows = ride(b, [{ secs: 1.5, V: 10, deg: 45, Fz: 233 }, { secs: 5, V: 10, deg: 0, Fz: 233 }], { first: 3e-5, dt: 0.004 });
  const round = 2 * Math.PI * b.w.R, q = { ...wheelOf({}).layers, ring: round * b.w.patch, round, inner: 0, lossy: 0, c2: 1 / (WARM.heat * 0.0118) }, warm = [0], core = [0], used = freshUsed(), at = {};
  for (let i = 0; i < rows.length - 1; i++) { const r = rows[i]; for (let k = 0; k < 12; k++) useWheel(q, used, warm, core, 0, { power: r.warm / WARM.share, util: 9, roll: 10, v: r.V, n: 233, h: 0.05 / 12, fine: 0, skin: false }); at[(Math.round(rows[i + 1].t * 20) / 20).toFixed(2)] = [warm[0], rows[i + 1].T0 - 20]; }
  for (const t of ['1.00', '1.45', '3.50', '5.50']) near(at[t][0], at[t][1], 3, `after ${t} s`);
});

/** n slides in a row from 14 m/s on the same wheels: how hard each slows him (g). */
const row = (o, n) => { const b = mount({ build: made('single', o), lb: 200 }, 0.06, 14), bs = b.sim.s; return { b, g: Array.from({ length: n }, (_, i) => { const f = 14 / Math.max(1, bs.speed); bs.vx *= f; bs.vz *= f; bs.speed = 14; return slide(null, { side: i % 2 ? -1 : 1, px: 95, up: 0 }, b).slowG; }) }; };

test('slides in a row get weaker, sooner on urethane of low rebound; new skin holds more and is gone after some of them', () => {
  const pace = WEAR.pace; WEAR.pace = 0; // the warmth by itself: worn round lips hold more, which hides a third of it
  const lively = row({ reb: 90 }, 6), dead = row({ reb: 50 }, 6), skin = row({ skin: 'mold' }, 6), bare = row({}, 6), fade = (q) => 1 - (q.g[4] + q.g[5]) / (q.g[0] + q.g[1]);
  assert.ok(fade(lively) > 0.02 && fade(dead) > 1.5 * fade(lively) && fade(dead) < 0.25, `${fade(lively)} ${fade(dead)}`);
  assert.ok(skin.g[0] > 1.05 * bare.g[0], 'the first slide'); near(skin.g[5], bare.g[5], 0.02, 'the sixth'); assert.ok(Math.min(...skin.b.sim.board.used.slice(4, 8)) > 0.6); assert.deepEqual([...bare.b.sim.board.used.slice(4, 8)], [0, 0, 0, 0]); WEAR.pace = pace;
});

test('skin: more grip while it is there, uneven while it goes, none when it is gone; carving leaves it on', () => {
  const u = freshUsed(), all = (worn) => { u[4] = worn; return Array.from({ length: 24 }, (_, k) => { u[8] = k / 24 * 2 * Math.PI; return skinGrip(u, 0, 2); }); }, span = (a) => Math.max(...a) - Math.min(...a);
  near(all(0)[0], 1 + SKIN.grip, 1e-12, 'new'); near(span(all(0)), 0, 1e-12, 'even when new'); assert.ok(span(all(0.5)) > 0.8 * SKIN.grip); assert.ok(all(0.5).every((v) => v >= 1 && v <= 1 + SKIN.grip)); near(span(all(1)), 0, 0, 'gone'); assert.equal(all(1)[0], 1);
  const b = mount({ build: made('single', { skin: 'mold' }), lb: 200 }, 0.02, 8); for (let k = 0; k < 300; k++) b.step({ steer: Math.round(60 * Math.sin(k / 30)), thr: 0, btn: 0 }, {}, () => {}); assert.ok(Math.max(...b.sim.board.used.slice(4, 8)) < 0.02);
});

test('a ride kept half way goes on the same with its warm, half worn wheels; one kept before starts them cold; no two lengths of kept rides are alike', () => {
  const at = () => mount({ build: made('double', { skin: 'mold' }), lb: 200 }, 0.06, 14), go = (b, a, z) => { for (let k = a; k < z; k++) b.step({ steer: Math.round(127 * Math.sin(k / 25)), thr: 0, btn: 0 }, {}, () => {}); return b.hash(); };
  const one = at(); one.sim.board.used.set([5, 6, 7, 8, 0.2, 0.3, 0.4, 0.5, 1]); go(one, 0, 90); const kept = one.save(), on = at(); on.load(kept); assert.deepEqual([...on.sim.board.used], [...one.sim.board.used]); assert.equal(go(on, 90, 200), go(one, 90, 200));
  const before = kept.slice(0, kept.length - USED - 3 - (W.PACKED - W.KEPT[3])); before[before.length - 2] = 0.001; before[before.length - 1] = 0; const two = at(); two.load(before); assert.equal(two.sim.bio.flex.z, 0.001); assert.deepEqual([...two.sim.board.used], Array(USED).fill(0)); // its board had no surface yet
  const ends = W.KEPT.flatMap((n, i) => [n + 2 + USED + 3, ...(i < 8 ? [n + 2 + 82 + 3] : []), ...(i < 7 ? [n + 2 + 33 + 3] : []), ...(i < 6 ? [n + 2 + 9] : []), ...(i < 5 ? [n + 2] : []), ...(i < 4 ? [n] : [])]); assert.equal(new Set(ends).size, ends.length); assert.throws(() => at().load(kept.slice(0, kept.length - 4)));
  /* one kept while a wheel had a single flat (18 numbers a wheel) keeps its wear, flat and all */
  const E = USED - 10 >> 2, strips = Array.from({ length: 82 }, (_, k) => (k < 9 ? one.sim.board.used[k] : k === 81 ? 0 : 1e-4 * (k + 1))), at7 = kept.length - USED - 5 - (W.PACKED - W.KEPT[7]), older = Float64Array.from([...kept.slice(0, at7), kept.at(-USED - 5), 0, ...strips, 0, 0, 0]);
  const three = at(); three.load(older); for (let i = 0; i < 4; i++) { assert.deepEqual([...three.sim.board.used.slice(9 + i * E, 9 + i * E + 18)], strips.slice(9 + i * 18, 27 + i * 18)); assert.ok([...three.sim.board.used.slice(27 + i * E, 9 + (i + 1) * E)].every((v) => v === 0)); }
});

const WORN = [5, 6, 7, 8, 0.7, 0.6, 0.5, 0.4, 1];
test('a Reset keeps the wheels as they are, in a run, among others and roaming; a new run has new ones', async () => {
  const W0 = await import('../../site/v3/game/world/index.js'), { readFileSync } = await import('node:fs'), world = await W0.loadWorld({ base: new URL('../../site/v3/', import.meta.url).href, read: async (u) => { const b = readFileSync(new URL(u)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); } });
  const session = { v: 1, seed: 77, epochMs: 1760000000000, weatherId: 'none', todStartMin: 1290, todRate: 1, density: 1, worldId: world.worldId }, start = async (modeId) => { const { game } = await gameFor({ session, modeId, route: { id: 'potrero' }, city: false }, undefined, physicsId(createBody)); game.mode.body.setPreset(null, { build: made('double', { skin: 'mold' }), lb: 200 }); return game; };
  for (const id of ['run', 'group', 'race', 'film_friend', 'roam', 'freeskate']) {
    const g = await start(id), used = g.mode.body.sim.board.used; assert.deepEqual([...used], Array(USED).fill(0), id); for (let i = 0; i < 400; i++) g.step({ steer: 0, thr: 0, btn: 0 }); used.set(WORN);
    g.step({ steer: 0, thr: 0, btn: BTN.RESPAWN }); for (let i = 0; i < 4; i++) { assert.ok(used[4 + i] >= WORN[4 + i], `${id}: skin does not grow back`); near(used[i], WORN[i], 0.2, `${id}: the warmth inside`); }
  }
});

test('other wheels are new and cold; another deck, other trucks or another weight keep the old ones', () => {
  const b = mount({ build: made('double', { skin: 'mold' }), lb: 200 }, 0, 5), { used, s } = b.sim.board, wear = () => { used.set(WORN); s.tFL = 30; s.cRR = 9; }, deck = made('double', { skin: 'mold' }); deck.flex = 30; deck.front.angle += 3;
  const all = [...WORN, ...Array(USED - WORN.length).fill(0)]; deck.worn = deck.worn.map((q, i) => ({ ...q, skin: WORN[4 + i] })); // as the garage keeps them
  wear(); b.setPreset(null, { build: deck, lb: 200 }); b.setPreset(null, { build: deck, lb: 150 }); assert.deepEqual([...used], all); assert.equal(s.tFL, 30);
  for (const o of [{ skin: 'stone' }, { skin: 'mold', duro: 84 }]) { wear(); b.setPreset(null, { build: made('double', o), lb: 200 }); assert.deepEqual([...used], Array(USED).fill(0)); assert.deepEqual([s.tFL, s.cRR], [0, 0]); b.setPreset(null, { build: deck, lb: 200 }); }
  wear(); b.setPreset(null, { build: { ...deck, sets: 2, worn: W.newWheels() }, lb: 200 }); assert.deepEqual([...used], Array(USED).fill(0), 'a new set of the same wheels'); assert.equal(s.tFL, 0);
});
