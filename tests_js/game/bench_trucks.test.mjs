// The gear bench's trucks and bushings in the ride of workshop boards: site/v3/game/skater/bench_trucks.js, benchMount in hardware.js. Guide: tools/gear-lab/README.md, "The truck table the game rides on".
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PRESETS, mountBoard, truckSteer, bushingTorque, bushingSlope, duroModulus } from '../../site/v3/game/skater/hardware.js';
import { BENCH_T, LEANS, curve, cupGive, stiffOf, along } from '../../site/v3/game/skater/bench_trucks.js';
import * as W from '../../site/v3/game/skater/workshop.js';
import { gameCopy } from '../../tools/gear-lab/live_trucks.mjs';
import { stackOf, leanCurve } from '../../tools/gear-lab/bushing.mjs';
import { truckOf, sweep, fromStack } from '../../tools/gear-lab/truck.mjs';

const DEG = Math.PI / 180, SHAPES = ['none', 'single', 'double'], ENDS = ['front', 'rear'], SIDES = ['bs', 'rs'], near = (a, b, tol, m) => assert.ok(Math.abs(a - b) <= tol, `${m}: ${a} against ${b}`);
const but = (shape, put, lb = 200) => { const b = W.freshBuild(shape); put(b); return mountBoard(W.specOf(b, lb)); }, bushings = (o) => (b) => { for (const e of ENDS) for (const s of SIDES) Object.assign(b[e][s], o); }, trucks = (o) => (b) => { for (const e of ENDS) Object.assign(b[e], o); };
/** The durometer at which the bench's own law has the stiffness the game takes. */
const benchDuro = (a) => { const E = stiffOf(a); return (E * 0.137505 * 254 - 0.0981 * 56) / (0.0981 * 7.62336 + E * 0.137505 * 2.54); };

test('the game\'s table is the bench\'s', () => { assert.equal(readFileSync(new URL('../../site/v3/game/skater/bench_trucks_table.js', import.meta.url), 'utf8'), gameCopy()); assert.equal(BENCH_T.share, 1); });

test('ready-made boards know nothing of it', () => { for (const k in PRESETS) { const hw = mountBoard(PRESETS[k]); for (const e of ENDS) { assert.equal(hw[e].bush.K, undefined); assert.equal(hw[e].sag, undefined); assert.equal(truckSteer(hw[e], 0.1, 300).delta, truckSteer(hw[e], 0.1).delta); } } });

test('the push-back is the bench\'s, on boards nobody made it from', () => {
  let seed = 5, sum = 0, n = 0; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, u = (a, b) => a + rnd() * (b - a), pick = (a) => a[Math.floor(rnd() * a.length)];
  for (let i = 0; i < 60; i++) { const t = structuredClone(W.freshBuild(pick(SHAPES))[pick(ENDS)]);
    Object.assign(t, { gap: u(3, 11), seat: pick(['cb', 'chamfer', 'flat']), seatDepth: u(0, 5), nut: u(0, 12), angle: u(15, 55) }); for (const s of SIDES) Object.assign(t[s], { duro: u(74, 96), shape: pick(['cone', 'barrel', 'fatcone', 'chubby', 'eliminator']), dia: u(22, 27), high: u(12, 18), washer: pick(['small_flat', 'large_flat', 'cup', 'large_cup']), cupH: u(1, 8), wall: u(0, 40) });
    const c = Math.cos(t.angle * DEG), F = 460 * (c * (t.piv + t.offset) - Math.sin(t.angle * DEG) * t.rake) / t.piv, at = LEANS.map((d) => Math.max(1, d)).filter((d) => d <= 14), as = structuredClone(t); for (const s of SIDES) as[s].duro = benchDuro(t[s].duro);
    const L = leanCurve(stackOf(as), F, at.map((d) => Math.atan(Math.tan(d * DEG) / c) / DEG)), got = curve(t, 460).K; at.forEach((d, j) => { const q = Math.tan(d * DEG) / c, want = L[j].M / (Math.cos(d * DEG) ** 2 * c * (1 + q * q)) / (d * DEG); sum += Math.abs(got[j] / want - 1); n++; }); }
  assert.ok(sum / n < 0.04, `off by ${(100 * sum / n).toFixed(1)} % on average`);
});

test('the turn and the cup\'s give are those of the truck in space', () => {
  const b = W.freshBuild('single').front, give = (t) => { const T = truckOf(t), o = { load: 460, bushings: fromStack(stackOf(t).force) }, s = (side) => sweep(T, { ...o, side, leans: [0] })[0].steer; return (s(-100) - s(100)) / 200; };
  for (const o of [{}, { cupDuro: 80 }, { cupDia: 15 }, { cupDepth: 8 }, { piv: 42 }, { piv: 60 }, { offset: 6 }, { rake: 8 }]) { const t = { ...b, ...o }, want = give({ ...t, cupDuro: benchDuro(t.cupDuro) }); near(cupGive({ ...t }) / want, 1, 0.2, `give with ${JSON.stringify(o)}`); }
  for (const lb of [150, 200, 300]) for (const duro of [78, 88]) { const mk = (d) => { const q = structuredClone(b); q.pivot = q.guide = 'ball'; q.bs.duro = q.rs.duro = d; return q; }, t = mk(duro), as = mk(benchDuro(duro)), N = lb * 2.3, turn = (d) => sweep(truckOf(as), { load: N, bushings: fromStack(stackOf(as).force), leans: [d * DEG] })[0].steer;
    const z = curve(t, N).z; for (const d of [2, 6, 10]) { const line = t.angle * DEG + Math.atan(z[d / 2] / t.piv); near(Math.atan(Math.sin(d * DEG) * Math.tan(line)) / turn(d), 1, 0.015, `turn at ${d} degrees, ${lb} lb, ${duro}A`); } }
});

test('a truck on a usual cup and one on bearings of the same geometry lean and turn the same', () => {
  for (const e of ENDS) { const t = W.specOf(W.freshBuild('single'))[e], ball = structuredClone(t), at = (q) => { const s = W.specOf(W.freshBuild('single')); s[e] = q; return mountBoard(s)[e]; }; ball.bench.ball = true; const a = at(t), b = at(ball); assert.deepEqual(a.bush, b.bush); for (const push of [0, 300]) near(truckSteer(a, 0.08, push).delta, truckSteer(b, 0.08, push).delta, 1e-9, e); }
});

test('the kick board one starts from keeps its trucks, near enough; ride height and angle stay what is set', () => {
  const hw = but('single', () => {}); for (const e of ENDS) near(truckSteer(hw[e], 0.1).delta / Math.atan(Math.sin(0.1) * hw[e].tanTheta), 1, 0.01, e);
  const b = W.freshBuild('single'), h = W.heightOf(b.front); W.setAngle(b.front, 35); near(W.heightOf(b.front), h, 0.02, 'height');
});

test('every setting does what the bench says it does, and what stays small there stays small', () => {
  const K = (put, deg = 10, e = 'front') => but('single', put)[e].bush.K[deg / 2], was = K(() => {});
  assert.ok(K(bushings({ duro: 95 })) > 1.3 * was); assert.ok(K(bushings({ high: 18 })) < 0.85 * was); assert.ok(K(bushings({ high: 11 })) > 1.2 * was); assert.ok(K(bushings({ dia: 27 })) > 1.25 * was); assert.ok(K(bushings({ shape: 'cone' })) < 0.8 * was);
  assert.ok(K(trucks({ seat: 'flat' })) < K(trucks({ seat: 'cb' }))); assert.ok(K(trucks({ seat: 'cb', seatDepth: 5 }), 18) > 1.1 * K(trucks({ seat: 'cb', seatDepth: 0 }), 18));
  const cup = (o) => bushings({ washer: 'large_cup', ...o }); assert.ok(K(cup({ wall: 0 }), 18) > 1.05 * K(cup({ wall: 35 }), 18)); near(K(cup({ cupH: 7 })) / K(cup({ cupH: 2 })), 1, 0.03, 'cup height is nothing to speak of');
  assert.ok(K(trucks({ nut: 10 }), 2) / K(trucks({ nut: 0 }), 2) > K(trucks({ nut: 10 }), 18) / K(trucks({ nut: 0 }), 18), 'the nut firms up the middle most');
  assert.ok(K((b) => { for (const e of ENDS) b[e].angle = 55; }) > 1.2 * K((b) => { for (const e of ENDS) b[e].angle = 40; }), 'a steeper truck works its bushings harder');
  const sag = (put, lb) => but('single', put, lb).front.sag[2]; assert.ok(sag(() => {}, 300) < sag(() => {}, 150)); assert.ok(sag(bushings({ duro: 75 })) < sag(() => {}) - 0.5 * DEG); assert.ok(sag(trucks({ piv: 35 })) < sag(trucks({ piv: 55 })));
  const out = (o) => but('single', trucks(o)).front.give; assert.ok(out({ cupDuro: 78 }) > 0 && out({ cupDuro: 97 }) < 0 && out({ cupDepth: 8 }) > 0 && out({ cupDia: 15 }) > 0 && out({ piv: 40 }) > 0); assert.equal(but('none', trucks({ cupDuro: 75 })).front.give, 0, 'bearings have no cup');
  const room = (o) => but('single', bushings(o)).front.bush.maxLeanRad; assert.ok(room({ high: 11 }) < room({}) && room({}) < room({ high: 17 }));
});

test('push-back is odd in the lean, has the slope it says, and takes energy out', () => {
  for (const s of SHAPES) { const b = but(s, () => {}).front.bush; for (const d of [1, 5, 9, 15]) { const p = d * DEG, h = 1e-5; near(bushingTorque(b, p, 0), -bushingTorque(b, -p, 0), 1e-9, 'odd'); near((bushingTorque(b, p + h, 0) - bushingTorque(b, p - h, 0)) / (2 * h) / bushingSlope(b, p), 1, 1e-3, `slope at ${d}`); assert.ok(bushingTorque(b, p, 1) > bushingTorque(b, p, 0)); } }
  const o = [0, 0]; assert.equal(along([1, 2, 3], 0, o)[0], 1); for (const a of [70, 85, 100]) near(stiffOf(a) / stiffOf(85) / duroModulus(a), 1, 0.03, 'the rules\' own law for hardness');
});

test('whatever is built, its trucks push back with sane numbers', () => {
  for (const lb of [60, 200, 900]) for (const duro of [70, 100]) for (const high of [10, 22]) for (const dia of [20, 28]) for (const seat of ['cb', 'flat']) for (const shape of ['cone', 'chubby', 'eliminator']) for (const nut of [0, 16]) for (const gap of [2, 14]) {
    const hw = but('double', (b) => { bushings({ duro, high, dia, shape, washer: 'cup' })(b); trucks({ seat, nut, gap, piv: 22, cupDuro: 75, cupDepth: 6 })(b); }, lb); for (const e of ENDS) { const t = hw[e], all = [...t.bush.K, ...t.sag, t.give, t.bush.maxLeanRad, t.bush.lost]; assert.ok(all.every(Number.isFinite)); assert.ok(t.bush.K.every((k) => k > 1 && k < 4000), `${t.bush.K}`); assert.ok(t.sag.every((v) => v > -0.22 && v < 0.11), `${t.sag}`); } }
});

test('a hard corner on a soft cup runs wider than on a hard one, though the deck leans the same', () => {
  const deg = (cupDuro, push) => truckSteer(but('single', trucks({ cupDuro })).front, 3 * DEG, push).delta / DEG; near(deg(75, 0), deg(97, 0), 1e-9, 'no force, no difference'); assert.ok(deg(97, 400) - deg(75, 400) > 0.12); near(deg(75, 400), -truckSteer(but('single', trucks({ cupDuro: 75 })).front, -3 * DEG, -400).delta / DEG, 1e-9, 'left as right');
});

test('boards saved before these were ridden load, and get what an old board had', () => {
  const b = W.freshBuild('single'), all = W.pack(b); for (const n of W.KEPT) { const q = W.unpack(all.slice(0, n)); for (const e of ENDS) { for (const k of ['seatDepth', 'piv', 'cupDepth', 'cupDia', 'cupDuro']) assert.equal(q[e][k], b[e][k], `${n} ${k}`); for (const s of SIDES) for (const k of ['high', 'cupH', 'wall']) assert.equal(q[e][s][k], b[e][s][k], `${n} ${k}`); } }
  const tall = W.freshBuild('single'); tall.front.tall = 'tall'; tall.front.kpb = 25; const q = W.unpack(W.pack(tall).slice(0, W.KEPT[0])); assert.equal(q.front.bs.high, W.HIGH.tall); assert.equal(q.rear.bs.high, W.HIGH.standard); assert.ok(q.front.piv < 40, 'a short truck has a short pivot');
});
