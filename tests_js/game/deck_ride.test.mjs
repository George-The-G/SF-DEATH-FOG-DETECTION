/* The deck's shape and the weights under it, in the ride (site/v3/game/skater/deck_ride.js): what is kept, that ready-made boards know nothing of it, and that each part pulls the way the models say. */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as W from '../../site/v3/game/skater/workshop.js';
import { mountBoard, PRESETS } from '../../site/v3/game/skater/hardware.js';
import { createBody } from '../../site/v3/game/skater/player2.js';
import { sagOf, holdOf, twistOf, springOf, TAKEN } from '../../site/v3/game/skater/deck_ride.js';
import { USED } from '../../site/v3/game/skater/warm_wheels.js';
import { partsOf, whole } from '../../tools/gear-lab/mass.mjs';
import { stance } from '../../tools/gear-lab/stance.mjs';

const near = (a, b, tol, say) => assert.ok(Math.abs(a - b) <= tol, `${say}: ${a} against ${b}`), LB = 0.45359237, G = 9.81, SHAPES = ['none', 'single', 'double'];
const hill = (grade) => ({ minute: 0,
  surface(x, z, dx, dz, o) { const ny = 1 / Math.sqrt(1 + grade * grade); return Object.assign(o, { y: x * grade, nx: -grade * ny, ny, nz: 0, wet: 0, onRoad: true, edge: 0, node: 0 }); },
  collide(x, z, r, o) { return Object.assign(o, { x, z, nx: 0, nz: 0, hits: 0, wedged: false }); }, nearestRoad: (x) => ({ x, z: 0, tx: 1, tz: 0, edge: 0 }) });
const made = (shape, o = {}) => W.cleanBuild({ ...W.freshBuild(shape), ...o }), mounted = (b, lb) => mountBoard(W.specOf(b, lb)), hung = (lb, behind, below = 30) => ({ weights: [{ lb, behind, below }] });

test('weights are kept in the packed numbers, none to all of them, and boards packed before them still load', () => {
  for (let n = 0; n <= W.MOST_WEIGHTS; n++) {
    const b = made('single', { concave: 18, contour: 'w', rocker: 8, rockAt: 2, micro: 5, dropLen: 12, weights: Array.from({ length: n }, (_, i) => ({ lb: 1 + i, behind: 4 + 5 * i, below: 30 })) }), own = JSON.parse(JSON.stringify(W.packOwn({ build: b, lb: 180 })));
    assert.ok(W.soundOwn(own)); const back = W.unpack(own.slice(2)); assert.deepEqual(back.weights, b.weights); assert.deepEqual({ ...W.specOf(back), name: '' }, { ...W.specOf(b), name: '' });
  }
  const full = W.pack(made('double', { rocker: 12, ...hung(3, 4) })); assert.equal(W.KEPT.at(-1), W.PACKED);
  for (const n of W.KEPT.slice(0, -1)) { const own = [180, 1, ...full.slice(0, n)]; assert.equal(W.soundOwn(own), false, `${n} numbers: loads from a saved ride, but nobody sends it any more`); const b = W.unpack(own.slice(2)); assert.equal(b.flex, 0); if (n < W.KEPT[3]) { assert.deepEqual(b.weights, []); assert.equal(b.rocker, W.cleanBuild({}).rocker); } else assert.deepEqual(b.weights, W.unpack(full).weights); assert.deepEqual(W.cleanBuild(b), b); }
  assert.equal(W.soundOwn([180, 1, ...full.slice(0, W.PACKED - 1)]), false);
});

test('a ready-made board has none of it', () => { for (const k in PRESETS) { const hw = mountBoard(PRESETS[k]); assert.equal(hw.ride, null); assert.ok(!('ride' in PRESETS[k].deck)); } });

test('rocker leaves both trucks at one angle; a drop lowers a foot only where it is', () => {
  const at = (o) => mounted(made('none', { micro: 0, flush: 0, concave: 10, rocker: 0, ...o })), flat = at({}), bent = at({ rocker: 15, rockF: 24, rockR: 24 }); assert.equal(bent.front.theta, flat.front.theta); assert.equal(bent.rear.theta, flat.rear.theta);
  assert.ok(bent.deck.dropHeight > 0.003); assert.ok(at({ rocker: -10 }).deck.dropHeight < 0);
  const b = made('none', { micro: 8, rocker: 0, dropLen: 10, dropAt: 8 }), high = W.specOf(b).deck.ride.high; assert.ok(high[0] < high[1] - 0.0025, `only his front foot stands in it: ${high}`);
  const ride = mounted(b).ride, on = ride.tick(900, 0, 1); assert.ok(on.armF < 0 && on.armR > 0, 'the front truck feels the lower foot'); assert.ok(Math.abs(on.armF) < 0.008);
});

test('the loaded deck steepens both trucks: more when soft, heavy or pressed hard; concave holds it straight', () => {
  const by = (o, lb = 200) => mounted(made('none', o), lb).ride.steeper[0]; for (const s of SHAPES) { const [f, r] = mounted(made(s)).ride.steeper; assert.ok(f > 0 && r > 0 && f < 0.04 && r < 0.04, `${s}: ${f} ${r}`); }
  assert.ok(by({ stiff: 20 }) > by({ stiff: 90 })); assert.ok(by({}, 260) > by({}, 140)); assert.ok(by({ concave: 0 }) > 1.5 * by({ concave: 25 }));
  const hw = mounted(made('none')), { ride } = hw, st = hw.front.theta, one = ride.tick(900, 0, 1).front.theta, two = ride.tick(1800, 0, 2).front; assert.ok(two.theta > one); near(two.tanTheta, Math.tan(two.theta), 1e-9, 'one angle'); assert.equal(hw.front.theta, st, 'the mounted truck itself stays');
  near(ride.tick(0, 0, 0).front.theta, st - ride.steeper[0], 1e-12, 'in the air it is straight');
  const c = { stiff: 60, wb: 23, concave: 13, width: 9 }; assert.ok(sagOf({ ...c, wb: 99 }, 0, 0.26, 0) === sagOf({ ...c, wb: 28 }, 0, 0.26, 0), 'held at the edge');
});

test('the shape under his feet sets how hard they turn the board, and braking takes its share', () => {
  for (const k of [0, 1]) { assert.ok(holdOf('radial', 25, k).hold > holdOf('radial', 0, k).hold + 0.15); assert.ok(holdOf('tub', 20, k).hold > holdOf('radial', 20, k).hold); }
  const turns = (o, N, side) => [...mounted(made('none', o)).ride.turns(N / 2, N / 2, side)], flat = { concave: 0 }, deep = { concave: 20, contour: 'tub' };
  assert.ok(turns(deep, 800, 0)[0] > 1.2 * turns(flat, 800, 0)[0]); assert.ok(turns(deep, 800, 560)[0] > 1.5 * turns(flat, 800, 560)[0], 'most of all in a slide');
  assert.deepEqual(turns(flat, 800, 800 * TAKEN.most), turns(flat, 800, 800 * 3)); for (const N of [0, 50, 2000]) for (const s of [-3000, 0, 3000]) assert.ok(turns(flat, N, s).every((v) => Number.isFinite(v) && v >= 0));
});

test('weights: the board is heavier, slower to swing round, and heavier at the end they hang on, as the mass model has it', () => {
  for (const s of SHAPES) {
    const bare = made(s), a = mounted(bare); for (const [lb, behind] of [[3, 4], [2, 12], [4, 9]]) {
      const b = made(s, hung(lb, behind)), c = mounted(b), w = W.weightsOf(b)[0]; near(c.ride.kg, lb * LB, 1e-9, 'kg'); near(c.boardMass ?? c.mass, (a.boardMass ?? a.mass) + lb * LB, 1e-9, 'board'); assert.ok(c.ride.spin > a.ride.spin); assert.ok(c.ride.roll > 0 && c.ride.roll < 0.02);
      const m = c.ride.tick(900, 0, 1), n = a.ride.tick(900, 0, 1); near(m.pull - n.pull, lb * LB * (b.wb / 2 - w.behind) * 0.0254, 1e-6, `pull ${s} ${behind}`); near(m.shareF + m.shareR, lb * LB, 1e-9, 'both trucks carry it'); assert.equal(Math.sign(m.onFront - n.onFront), Math.sign(b.wb / 2 - w.behind));
    }
  }
  assert.ok(mounted(made('single')).ride.tick(900, 0, 1).pull < -0.005, 'the tail is longer than the nose'); near(mounted(made('double')).ride.tick(900, 0, 1).pull, 0, 0.02, 'two kicks');
  const b = made('none'), w = { lb: 3, behind: 4, below: 30 }, of = (weights) => whole(partsOf(b, { weights }).parts), here = mounted(made('none', hung(3, 4))).ride, bare = mounted(b).ride; near(here.kg, of([w]).kg - of([]).kg, 1e-6, 'kg'); near(here.spin - bare.spin, of([w]).spin - of([]).spin, 0.01, 'to swing round');
});

test('a ride on such a board is the same twice, and goes on the same from where it was saved', () => {
  const build = made('single', { concave: 20, contour: 'tub', rocker: 12, rockAt: 3, micro: 6, dropLen: 11, dropAt: 2, weights: [{ lb: 3, behind: 4, below: 30 }, { lb: 1, behind: 14, below: 20 }] });
  const start = () => { const b = createBody(hill(-0.12)); b.setPreset(null, { build, lb: 210 }); b.place(0, 0, 0, 11); return b; }, go = (b, from, to) => { for (let k = from; k < to; k++) b.step({ steer: Math.round(120 * Math.sin(k / 17)), thr: k % 90 < 40 ? 100 : -40, btn: 0 }, {}, () => {}); return [b.s.x, b.s.y, b.s.z, b.s.speed, b.sim.s.h, b.sim.s.r]; };
  const one = start(), a = go(one, 0, 300), two = start(); assert.deepEqual(go(two, 0, 300), a); assert.ok(a.every(Number.isFinite));
  const half = start(); go(half, 0, 150); const kept = half.save(), on = createBody(hill(-0.12)); on.load(kept); assert.deepEqual(go(on, 150, 300), go(half, 150, 300)); assert.equal(on.hash(), half.hash());
});

test('twist: as the deck model says, softer when plain, long or narrow, and a ready-made board keeps its own', () => {
  for (const [stiff, wb, width] of [[0, 17, 9.25], [0, 26, 10.5], [10, 21, 8], [25, 26, 9.25], [50, 21, 10.5], [100, 17, 8]]) { const m = stance({ shape: 'none', length: wb + 13, width, wb, stiff, concave: 12 }, { feet: false }).torsion; near(twistOf({ stiff, wb, width }), m, 0.07 * m, `${stiff} %, ${wb} in, ${width} in wide`); }
  const b = made('double'); assert.equal(mounted(b).deck.torsionStiff, twistOf(b)); assert.equal(mountBoard(PRESETS.cruiser).deck.torsionStiff, PRESETS.cruiser.deck.torsionStiff);
});

const ride = (b, v, grade, steer, ticks, each) => { const p = createBody(hill(-grade)); p.setPreset(null, { build: b, lb: 200 }); p.place(0, 0, 0, v); for (let k = 0; k < ticks; k++) { p.step({ steer: Math.round(127 * steer(k)), thr: 0, btn: 0 }, {}, () => {}); each(p, k); } return p; };
test('flex: 200 lb in the middle press the deck down by what it says, less with his feet by the trucks', () => {
  const at = (half) => (200 * LB * G) / springOf({ flex: 40, wb: 26 }, half).k; assert.equal(springOf({ flex: 0, wb: 26 }, 0.2), null); near(at(0), 0.04, 1e-6, 'both feet in the middle'); assert.ok(at(0.26) < 0.4 * at(0.1), 'wide stance'); assert.ok(springOf({ flex: 40, wb: 26 }, 0.2).k > 1.9 * springOf({ flex: 80, wb: 26 }, 0.2).k);
});
test('flex: it settles where the spring says, sinks deeper in a turn, lifts him as the turn ends, and a stiff deck does nothing of it', () => {
  const b = made('double', { flex: 40 }), k = springOf(b, W.feetOf(b).half).k; const p = ride(b, 5, 0.03, () => 0, 240, () => {}); near(p.sim.bio.flex.z, (200 * LB * G) / k, 0.05 * (200 * LB * G) / k, 'standing');
  const swing = (flex) => { let low = 9, high = 0, most = 0; ride(made('double', { flex }), 5.5, 0.05, (k) => (Math.floor(k / 66) % 2 ? -0.75 : 0.75), 528, (p, k) => { if (k < 132) return; const h = p.sim.bio.s.hCom - p.sim.bio.flex.z; low = Math.min(low, h); high = Math.max(high, h); most = Math.max(most, p.sim.bio.flex.z); }); return [high - low, most]; };
  const soft = swing(40), stiff = swing(0); assert.ok(soft[0] > stiff[0] + 0.015, `${soft} ${stiff}`); assert.ok(soft[1] > 1.1 * (200 * LB * G) / k); assert.equal(stiff[1], 0);
});
test('camber: on a flexy deck he comes up further out of a carve, less with rocker; a stiff deck and the spring do not care', () => {
  const rise = (o) => { let low = 9, high = 0; ride(made('single', o), 5.5, 0.05, (k) => (Math.floor(k / 66) % 2 ? -0.75 : 0.75), 528, (p, k) => { const q = p.sim.s, f = 5.5 / Math.max(1, q.speed); q.vx *= f; q.vz *= f; /* all at one speed: quick weaves pump some of them faster */ if (k < 132) return; const h = p.sim.bio.s.hCom - p.sim.bio.flex.z; low = Math.min(low, h); high = Math.max(high, h); }); return high - low; };
  const flat = rise({ flex: 35 }), arched = rise({ flex: 35, rocker: -12 }), hangs = rise({ flex: 35, rocker: 10 }); assert.ok(arched > 1.3 * flat && hangs < 0.75 * flat, `${arched} ${flat} ${hangs}`); near(rise({ rocker: -12 }), rise({}), 0.004, 'stiff');
  const spring = (rocker) => mountBoard(W.specOf(made('single', { flex: 35, rocker }), 200)).ride.spring; assert.equal(spring(-12).k, spring(0).k); assert.equal(spring(0).arch, 0); assert.ok(spring(-12).arch > 0 && spring(10).arch < 0);
  const beam = springOf({ flex: 40, wb: 26 }, 0, 0.04); near(beam.arch, 200 * LB * G, 1e-6, '200 lb in the middle press 40 mm of camber flat on a deck of 40 mm flex');
});
test('bottom: a low soft deck under a heavy rider touches the road between the trucks; camber, or a stiffer deck, keeps it off', () => {
  const low = (o, lb = 270) => { const b = made('none', { flex: 60, flush: 8, micro: 8, footF: 4, footR: 4, ...o }), p = createBody(hill(-0.05)); let on = 0, most = 0, deep = 0; p.setPreset(null, { build: b, lb }); p.place(0, 0, 0, 5.5);
    for (let k = 0; k < 528; k++) { const s = p.sim.s, f = 5.5 / Math.max(1, s.speed); s.vx *= f; s.vz *= f; p.step({ steer: Math.floor(k / 65) % 2 ? -114 : 114, thr: 0, btn: 0 }, {}, () => {}); if (k < 130) continue; const { ride } = p.sim.hw, N = ride.road; if (N > 0) on++; most = Math.max(most, N); deep = Math.max(deep, ride.spring.over * p.sim.bio.flex.z - ride.room(0.5 * (s.phiF + s.phiR))); }
    return [on, most / (lb * LB * G), deep]; };
  const hangs = low({ rocker: 10 }), arched = low({ rocker: -12 }); assert.ok(hangs[0] > 20 && hangs[1] < 1 && hangs[2] < 0.006, `${hangs}`); assert.equal(arched[0], 0); assert.equal(low({ rocker: 10, flex: 30 })[0], 0); assert.equal(low({ rocker: 10 }, 160)[0], 0);
  const room = (o) => mounted(made('none', o)).ride.room; near(room({ rocker: -12 })(0) - room({})(0), 0.012, 0.002, 'camber is that much more room'); assert.ok(room({})(0.3) < room({})(0) && room({})(0.02) === room({})(0), 'a lean takes some, the concave gives a little back');
  /* the spring and the road against a beam on two trucks held up in the middle */
  const q = springOf({ flex: 40, wb: 26 }, 0.2), z = 0.05, R = q.stop * (q.over * z - 0.03), F = q.k * z + q.over * R; near(F * q.over / q.k - R * (0.04 / (200 * LB * G)), 0.03, 1e-9, 'the middle stands on the road');
});

test('flex: a ride kept in the middle of a turn goes on to the last digit, one kept before decks could flex still loads', () => {
  const b = made('double', { flex: 45 }), steer = (k) => Math.sin(k / 20), go = (p, from, to) => { for (let k = from; k < to; k++) p.step({ steer: Math.round(100 * steer(k)), thr: 0, btn: 0 }, {}, () => {}); }, start = () => { const p = createBody(hill(-0.05)); p.setPreset(null, { build: b, lb: 180 }); p.place(0, 0, 0, 6); return p; };
  const one = start(); go(one, 0, 90); const kept = one.save(); go(one, 90, 200); const on = createBody(hill(-0.05)); on.load(kept); go(on, 90, 200); assert.equal(on.hash(), one.hash());
  const old = kept.slice(0, kept.length - 2 - USED - 3 - (W.PACKED - W.KEPT[3])), two = createBody(hill(-0.05)); two.load(old); assert.equal(two.sim.bio.flex.z, 0); go(two, 0, 30); assert.ok(Number.isFinite(two.s.x));
});
