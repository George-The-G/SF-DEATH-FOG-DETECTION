/* Wheels that warm up and lose their skin (site/v3/game/skater/warm_wheels.js): against the gear bench's heat flow, what warms them, how long the skin lasts, and that a saved ride keeps it. */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as W from '../../site/v3/game/skater/workshop.js';
import { mountBoard, PRESETS } from '../../site/v3/game/skater/hardware.js';
import { useWheel, skinGrip, freshUsed, USED, SKIN, WARM } from '../../site/v3/game/skater/warm_wheels.js';
import { mount, slide } from '../../site/v3/game/open/rides.js';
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
  const lively = row({ reb: 90 }, 6), dead = row({ reb: 50 }, 6), skin = row({ skin: 'mold' }, 6), bare = row({}, 6), fade = (q) => 1 - (q.g[4] + q.g[5]) / (q.g[0] + q.g[1]);
  assert.ok(fade(lively) > 0.02 && fade(dead) > 1.5 * fade(lively) && fade(dead) < 0.25, `${fade(lively)} ${fade(dead)}`);
  assert.ok(skin.g[0] > 1.05 * bare.g[0], 'the first slide'); near(skin.g[5], bare.g[5], 0.02, 'the sixth'); assert.ok(Math.min(...skin.b.sim.board.used.slice(4, 8)) > 0.6); assert.deepEqual([...bare.b.sim.board.used.slice(4, 8)], [0, 0, 0, 0]);
});

test('skin: more grip while it is there, uneven while it goes, none when it is gone; carving leaves it on', () => {
  const u = freshUsed(), all = (worn) => { u[4] = worn; return Array.from({ length: 24 }, (_, k) => { u[8] = k / 24 * 2 * Math.PI; return skinGrip(u, 0, 2); }); }, span = (a) => Math.max(...a) - Math.min(...a);
  near(all(0)[0], 1 + SKIN.grip, 1e-12, 'new'); near(span(all(0)), 0, 1e-12, 'even when new'); assert.ok(span(all(0.5)) > 0.8 * SKIN.grip); assert.ok(all(0.5).every((v) => v >= 1 && v <= 1 + SKIN.grip)); near(span(all(1)), 0, 0, 'gone'); assert.equal(all(1)[0], 1);
  const b = mount({ build: made('single', { skin: 'mold' }), lb: 200 }, 0.02, 8); for (let k = 0; k < 300; k++) b.step({ steer: Math.round(60 * Math.sin(k / 30)), thr: 0, btn: 0 }, {}, () => {}); assert.ok(Math.max(...b.sim.board.used.slice(4, 8)) < 0.02);
});

test('a ride kept half way goes on the same with its warm, half worn wheels; one kept before starts them cold; no two lengths of kept rides are alike', () => {
  const at = () => mount({ build: made('double', { skin: 'mold' }), lb: 200 }, 0.06, 14), go = (b, a, z) => { for (let k = a; k < z; k++) b.step({ steer: Math.round(127 * Math.sin(k / 25)), thr: 0, btn: 0 }, {}, () => {}); return b.hash(); };
  const one = at(); one.sim.board.used.set([5, 6, 7, 8, 0.2, 0.3, 0.4, 0.5, 1]); go(one, 0, 90); const kept = one.save(), on = at(); on.load(kept); assert.deepEqual([...on.sim.board.used], [...one.sim.board.used]); assert.equal(go(on, 90, 200), go(one, 90, 200));
  const before = kept.slice(0, kept.length - USED - 3 - 18); before[before.length - 2] = 0.001; before[before.length - 1] = 0; const two = at(); two.load(before); assert.equal(two.sim.bio.flex.z, 0.001); assert.deepEqual([...two.sim.board.used], Array(USED).fill(0)); // its board had no surface yet
  const ends = W.KEPT.flatMap((n, i) => [n + 2 + USED + 3, ...(i < 6 ? [n + 2 + 9] : []), ...(i < 5 ? [n + 2] : []), ...(i < 4 ? [n] : [])]); assert.equal(new Set(ends).size, ends.length); assert.throws(() => at().load(kept.slice(0, kept.length - 4)));
  const bare = at(); bare.load(kept); bare.place(0, 0, 0, 5); const now = bare.sim.board.used; assert.deepEqual([...now.slice(0, 4), ...now.slice(4, 8), now[8]], [0, 0, 0, 0, ...one.sim.board.used.slice(4, 8).map((_, i) => kept[kept.length - 3 - USED + 4 + i]), 0], 'a new run starts cold, on the wheels as they were');
});
