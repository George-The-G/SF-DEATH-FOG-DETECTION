/** The mass part of the gear test bench (tools/gear-lab/mass.mjs): sums against textbook bodies, the deck against the deck model's own count, wheels against makers' scales, and what a weight under the deck must do by plain mechanics. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { partsOf, whole, handling, wheelMass, deckMass, pivotOf, truckPoints, roomFor, SCALE, GRIP } from '../../tools/gear-lab/mass.mjs';
import { deckOf, onTrucks } from '../../tools/gear-lab/deck.mjs';
import { freshBuild } from '../../site/v3/game/skater/workshop.js';
import { tabulate, read } from '../../tools/gear-lab/table.mjs';

const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} against ${b}`), LB = 0.45359237;
const race = freshBuild('none'), even = { ...freshBuild('single'), shape: 'none' }; even.rear = structuredClone(even.front);

test('mass: bodies add up as the books say', () => {
  const two = whole([{ kg: 1, at: [1, 0, 0], own: [0, 0, 0] }, { kg: 3, at: [-1, 0, 0.2], own: [0, 0, 0] }]);
  near(two.kg, 4, 1e-12, 'kg'); near(two.at[0], -0.5, 1e-12, 'middle'); near(two.spin, 1 * 1.5 ** 2 + 3 * 0.5 ** 2, 1e-12, 'two weights on a stick'); near(two.P, 1 * 1.5 * -0.15 + 3 * -0.5 * 0.05, 1e-12, 'product');
  const L = 0.9, rod = whole(Array.from({ length: 900 }, (_, i) => ({ kg: 2 / 900, at: [-L / 2 + (i + 0.5) * L / 900, 0, 0], own: [0, 0, 0] })));
  near(rod.spin, 2 * L * L / 12, 1e-6, 'a rod about its middle'); near(pivotOf(rod, -L / 2), L / 6, 1e-6, 'a rod struck at one end pivots two thirds along');
});

test('mass: the deck weighs what the deck model counts, wheels what makers\' scales say', () => {
  for (const b of [race, { ...race, shape: 'single', length: 36, concave: 16, rocker: 8 }]) { const d = deckOf(b), m = deckMass(d), on = onTrucks(b); near(m.bare / on.mass, 1, 0.005, 'deck kg'); near((m.own[2] + m.kg * m.at[0] ** 2) * m.bare / m.kg / on.spin, 1, 0.005, 'deck turning'); assert.ok(m.kg - m.bare > 0.08 && m.kg - m.bare < 0.25, 'grip tape'); }
  for (const w of SCALE) near(wheelMass(w).kg / w.kg, 1, 0.1, w.name);
  const w = wheelMass({ dia: 72, width: 52, coreDia: 40 }); assert.ok(w.spin > 0.5 * w.kg * 0.036 ** 2 && w.spin < w.kg * 0.036 ** 2, 'a wheel is harder to spin than a solid disc, easier than a hoop'); assert.ok(GRIP > 0);
});

test('mass: a truck as the live game weighs it, and a scale replaces the guess', () => {
  const kg = (p, k) => p.parts.filter((q) => q.name.startsWith(k) && /baseplate|kingpin|hanger|axle/.test(q.name)).reduce((n, q) => n + q.kg, 0), p = partsOf(even);
  near(kg(p, 'front'), 0.3 + even.front.hanger / 1000, 0.04, 'a 165 mm truck'); near(kg(p, 'front'), kg(p, 'rear'), 1e-9, 'alike');
  const q = partsOf(even, { weighed: { truck: [0.5, 0.4], deck: 2, wheel: 0.25 } }); near(kg(q, 'front'), 0.5, 1e-9, 'front on the scale'); near(kg(q, 'rear'), 0.4, 1e-9, 'rear on the scale'); near(q.parts[0].kg, 2, 1e-9, 'deck on the scale');
  near(q.parts.filter((x) => /front (wheel|bearings)/.test(x.name)).reduce((n, x) => n + x.kg, 0), 0.5, 1e-9, 'two wheels on the scale');
});

test('mass: a board with like trucks is balanced, and the truck\'s turning point lies on its pivot line over the axle', () => {
  const h = handling(even); near(h.ahead, 0, 0.01, 'middle'); near(h.ownFront, 0.5, 1e-4, 'half on each axle'); near(h.cross, 0, 1e-6, 'no cross');
  const flat = truckPoints({ angle: 45, rake: 0, offset: 0 }, 0.3); near(flat.turns[1], flat.axle[1], 1e-12, 'axle on the line'); const raked = truckPoints({ angle: 45, rake: 10, offset: 0 }, 0.3); near(raked.turns[1] - raked.axle[1], 0.01 * Math.SQRT2, 1e-9, 'rake puts the axle below the line');
  assert.ok(h.kg > 3 && h.kg < 6 && h.high > 40 && h.high < 110, `a board of ${h.kg} kg, ${h.high} mm up`);
});

test('mass: a weight under the deck does what mechanics says', () => {
  const bare = handling(race), at = (w) => handling(race, { weights: [w] }), w = { lb: 3, behind: 6, below: 20 }, a = at(w), d0 = bare.parts, m = 3 * LB;
  near(a.kg - bare.kg, m, 1e-9, 'kg'); const x = a.parts.at(-1).at, c0 = bare.body.at;
  near(a.body.at[0], (bare.kg * c0[0] + m * x[0]) / a.kg, 1e-9, 'middle'); near(a.spin, bare.spin + a.parts.at(-1).own[2] + (bare.kg * m / a.kg) * (x[0] - c0[0]) ** 2, 1e-9, 'turning, by the parallel axes');
  assert.ok(at({ ...w, below: 60 }).tips < bare.tips && at({ ...w, below: 60 }).weightsOver[0] < 0, 'hung below the line it rights the deck'); assert.ok(at({ ...w, below: 2, thick: 4 }).tips > bare.tips, 'tight under the deck it tips it');
  assert.ok(at({ ...w, behind: 3 }).ownFront > a.ownFront && at({ ...w, behind: 16 }).ownFront < bare.ownFront, 'it loads the end it sits at'); assert.ok(at({ ...w, behind: 3 }).spin > a.spin && at({ ...w, behind: 10 }).spin < a.spin, 'further out it is harder to swing');
  near(a.faster, 50 * m / (200 * LB + bare.kg), 1e-9, 'top speed goes with the root of the weight'); assert.ok(a.chatter < bare.chatter && a.frontLight > bare.frontLight && d0.length + 1 === a.parts.length);
  near(at({ kg: 1, x: 100, below: 10 }).parts.at(-1).at[0], 0.1, 1e-12, 'placed in mm'); near(at({ ...w, lb: 0 }).kg, bare.kg, 1e-12, 'no weight, no part');
});

test('mass: a weight that can\'t sit there is called out, and what hangs on a guess comes with its range', () => {
  const at = (w) => handling(race, { weights: [{ lb: 3, ...w }] }), [lo, hi] = roomFor(race), why = (w) => at(w).misfits.join();
  assert.equal(why({ behind: 6, gap: 0 }), ''); assert.match(why({ behind: -2 }), /front baseplate/); assert.match(why({ behind: 19 }), /rear baseplate/); assert.match(why({ behind: -8 }), /past the deck/); assert.match(why({ behind: 6, below: 5 }), /in the wood/); assert.match(why({ behind: 6, below: 90 }), /on the road/);
  assert.equal(why({ behind: lo + 0.01 }), ''); assert.equal(why({ behind: hi - 0.01 }), ''); assert.notEqual(why({ behind: lo - 0.01 }), ''); assert.notEqual(why({ behind: hi + 0.01 }), '');
  const a = at({ behind: 4, gap: 10 }), bare = handling(race), LBS = 200 * LB; near(at({ behind: 4, gap: 0 }).parts.at(-1).at[2] - a.parts.at(-1).at[2], 0.01, 1e-12, 'a spacer of 10 mm'); near(a.shake[0], bare.kg / a.kg, 1e-12, 'bare shake'); assert.ok(a.shake[1] > a.shake[0] && a.shake[1] < 1, 'with feet on, the weight counts for less');
  assert.ok(a.knockRange[0] > a.knock && a.knock > a.knockRange[1] && bare.knockRange[0] > a.knockRange[0] && bare.knockRange[1] > a.knockRange[1], 'more of the rider on the board moves the still point back; the weight moves it back either way');
  near(a.shift, a.pull / 9.81 / (LBS + a.kg) * 1000, 1e-9, 'shift'); assert.ok(a.pull > 0 && at({ behind: 15 }).pull < 0 && a.shift > 0.5 && a.shift < 4, `pulls its own end ahead, like a shift of ${a.shift} mm`);
  assert.ok(a.riderTips > 30 * a.tips && a.riderTips < 60, `the rider tips the deck with ${a.riderTips} Nm/rad`);
});

test('mass: its table reads back', () => {
  const t = tabulate({ model: 'board mass', axes: [{ name: 'lb', unit: 'lb', values: [0, 2, 4] }, { name: 'behind', unit: 'in', values: [2, 10, 18] }], units: { kg: 'kg', spin: 'kg m2' } }, (lb, behind) => { const h = handling(race, { weights: lb ? [{ lb, behind }] : [] }); return { kg: h.kg, spin: h.spin }; });
  near(read(t, 'kg')(4, 10), handling(race, { weights: [{ lb: 4, behind: 10 }] }).kg, 1e-5, 'kg'); near(read(t, 'spin')(2, 18), handling(race, { weights: [{ lb: 2, behind: 18 }] }).spin, 1e-6, 'spin');
});
