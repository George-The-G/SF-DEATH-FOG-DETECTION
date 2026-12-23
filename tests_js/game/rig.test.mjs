/** The skater's skeleton and falls: no three.js needed. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRig, stepRig, slideStyle, sideOf, J, JOINTS, BONE, DECK, POSES } from '../../site/v3/game/render/rig.js';
import { startFall, stepFall, FALL } from '../../site/v3/game/render/ragdoll.js';
import { poseName } from '../../site/v3/game/render/entities.js';
import { createBody, STATE, BTN } from '../../site/v3/game/sim/rider.js';

const body = (o = {}) => ({ x: 0, y: 0, z: 0, h: 0, vx: 9, vz: 0, speed: 9, air: 0, lean: 0, pitch: 0, state: STATE.RIDE, trick: 0, kick: 0, tuck: 0, slide: 0, sh: 0, shV: 0, brace: 1, low: 0, stance: 1, ...o });
const settle = (o, n = 120) => { const p = body(o), mem = createRig(); for (let i = 0; i < n; i++) stepRig(mem, p, poseName(p, p.speed), 1 / 60); return mem.j; };
const at = (j, i) => [j[i * 3], j[i * 3 + 1], j[i * 3 + 2]], dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const slides = (style, side, more = {}) => { const slide = side * -1.1; return { state: STATE.SLIDE, style, slide, sh: slide * 0.5, holdT: 40, ...more }; }; // for a goofy rider: side 1 toeside, -1 heelside
/* a wide, dry, straight 8% hill */
const world = { minute: 0, surface: (x, z, hx, hz, o) => Object.assign(o, { y: 100 - 0.08 * x, nx: 0.08, ny: 0.997, nz: 0, onRoad: true, edge: 0, s: x, lat: z, halfW: 500, tx: 1, tz: 0, grade: -0.08, node: -1, wet: 0 }), collide: (x, z, r, o) => Object.assign(o || {}, { hits: 0 }), nearestRoad: () => null, roofAt: () => -1 };
const flick = (i, dir) => (i < 10 ? 0 : i < 35 ? -dir : i < 40 ? dir * ((i - 35) * 0.4 - 1) : dir);

test('both stances and riding switch are the same poses turned round', () => {
  const states = [{}, { tuck: 1 }, { low: 1 }, slides(0, 1), slides(1, 1), slides(1, 1, { holdT: 130 }), slides(2, -1), { state: STATE.AIR, air: 1, grab: 11 }];
  for (const o of states) {
    const goofy = settle(o), regular = settle({ ...o, stance: -1, slide: -(o.slide || 0), sh: -(o.sh || 0) });
    for (let i = 0; i < JOINTS; i++) assert.ok(dist(at(goofy, i), [regular[i * 3], regular[i * 3 + 1], -regular[i * 3 + 2]]) < 1e-3, `joint ${i} mirrored`);
    // switch: a regular rider's shape, carried by the other end of the board
    const swit = settle({ ...o, fakie: true, slide: -(o.slide || 0), sh: -(o.sh || 0) }), other = [0, 2, 1, 3, 5, 4, 6, 8, 7, 10, 9, 12, 11, 14, 13, 16, 15];
    for (let i = 0; i < JOINTS; i++) { const r = at(regular, other[i]); assert.ok(dist(at(swit, i), [-r[0], r[1], -r[2]]) < 0.03, `joint ${i} switch ${dist(at(swit, i), [-r[0], r[1], -r[2]])}`); }
  }
});

test('toeside and heelside are right in each stance', () => {
  assert.equal(sideOf(body({ slide: 1 })), -1); assert.equal(sideOf(body({ slide: -1 })), 1);
  assert.equal(sideOf(body({ slide: 1, stance: -1 })), 1); assert.equal(sideOf(body({ slide: 1, fakie: true })), 1); assert.equal(sideOf({ slide: 1 }), -1, 'goofy when nothing is said');
  for (const [side, up] of [[1, -1], [-1, 1]]) { // goofy toes point to -z: the hips hang to the uphill edge
    const j = settle(slides(2, side)); const down = Math.min(j[J.HANDN * 3 + 1], j[J.HANDT * 3 + 1]), h = j[J.HANDN * 3 + 1] === down ? J.HANDN : J.HANDT;
    assert.ok(j[h * 3 + 2] * up > 0.3, 'the hand on the road is on the uphill side');
  }
});

test('stand-up is tall, squat is low with both hands off the road, glove-down has one hand on it', () => {
  for (const side of [1, -1]) {
    const low = (j) => Math.min(j[J.HANDN * 3 + 1], j[J.HANDT * 3 + 1]), hips = (j) => j[J.HIPS * 3 + 1];
    const stand = settle(slides(0, side)), squat = settle(slides(1, side)), grab = settle(slides(1, side, { holdT: 130 })), glove = settle(slides(2, side, { holdT: 90 }));
    assert.ok(hips(stand) > 0.75); assert.ok(hips(squat) < 0.6 && low(squat) > 0.4, `squat ${hips(squat)}, hand ${low(squat)}`);
    const rail = [grab[J.HANDN * 3 + 1], grab[J.HANDT * 3 + 1]].indexOf(low(grab)) ? J.HANDT : J.HANDN;
    assert.ok(Math.abs(low(grab) - DECK) < 0.08 && Math.abs(grab[rail * 3 + 2]) < 0.2, `hand on the rail, ${at(grab, rail)}`);
    assert.ok(low(glove) < 0.08, `glove ${low(glove)}`);
  }
});

test('feet stay on the deck and bones keep their length through every pose and a whole spin', () => {
  const check = (j, what) => {
    for (const [a, b, L] of [[J.HIPN, J.KNEEN, BONE.thigh], [J.KNEEN, J.ANKN, BONE.shin], [J.HIPT, J.KNEET, BONE.thigh], [J.KNEET, J.ANKT, BONE.shin], [J.HIPS, J.CHEST, BONE.spine], [J.SHN, J.ELBN, BONE.upper], [J.ELBT, J.HANDT, BONE.fore]]) assert.ok(Math.abs(dist(at(j, a), at(j, b)) - L) < 0.03, `${what}: bone ${a}-${b} is ${dist(at(j, a), at(j, b))}`);
  };
  for (const o of [{}, { tuck: 1 }, { low: 1 }, { light: 1 }, slides(0, 1), slides(0, -1), slides(1, 1), slides(1, -1), slides(2, 1), slides(2, -1)]) {
    const j = settle(o); check(j, JSON.stringify(o)); for (const f of [J.ANKN, J.ANKT]) { assert.ok(j[f * 3 + 1] > DECK && j[f * 3 + 1] < DECK + 0.24, 'on the deck'); assert.ok(Math.abs(j[f * 3]) < 0.4 && Math.abs(j[f * 3 + 2]) < 0.13, `within the board ${at(j, f)}`); }
  }
  assert.ok(Object.keys(POSES).length <= 25);
});

test('driven by the real physics nothing jumps, through a check, a 180 and a 360, and the physics is not touched', () => {
  for (const [until, off] of [[90, 200], [60, 46], [95, 46]]) for (const d of [1, -1]) for (const stance of [1, -1]) {
    const b = createBody(world, 'skater'), mem = createRig(); b.place(0, 0, 0, 10); let last = null, worst = 0, who = '';
    for (let i = 0; i < 170; i++) {
      b.step({ steer: Math.round((i < until ? flick(i, d) : 0) * 127), thr: 0, btn: i >= 38 && i < Math.min(off, until) ? BTN.SLIDE : 0 }, { tick: i, wetMinute: 0 }); b.s.stance = stance;
      const h = b.hash(); stepRig(mem, b.s, poseName(b.s, b.s.speed), 1 / 60); assert.equal(b.hash(), h);
      assert.ok(mem.j.every(Number.isFinite)); if (last) for (const k of [J.HIPS, J.CHEST, J.KNEEN, J.KNEET, J.HANDN, J.HANDT]) { const v = dist(at(mem.j, k), at(last, k)) * 60; if (v > worst) { worst = v; who = `joint ${k}, tick ${i}, until ${until}, side ${d}, stance ${stance}`; } }
      last = Float32Array.from(mem.j);
    }
    assert.ok(worst < 14, `a joint moved at ${worst.toFixed(1)} m/s against the board: ${who}`);
  }
});

test('coming into a slide the body rises first and the head turns less than the board', () => {
  const b = createBody(world, 'skater'), mem = createRig(); b.place(0, 0, 0, 10); let coil = 9, rise = 0; const face = [];
  for (let i = 0; i < 80; i++) {
    b.step({ steer: Math.round(flick(i, 1) * 127), thr: 0, btn: i >= 38 ? BTN.SLIDE : 0 }, { tick: i, wetMinute: 0 }); stepRig(mem, b.s, poseName(b.s, b.s.speed), 1 / 60);
    const hip = mem.j[J.HIPS * 3 + 1]; if (i > 25 && i < 40) coil = Math.min(coil, hip); if (i > 40 && i < 62) rise = Math.max(rise, hip); if (i > 45 && !b.s.turned) face.push(Math.abs(mem.face + b.s.slide)); // once the board has gone past broadside the head has to come round too
  }
  assert.ok(rise > coil + 0.12, `coil ${coil}, rise ${rise}`); assert.ok(Math.max(...face) < 0.6, `eyes off the road by ${Math.max(...face)}`);
});

test('style from the physics wins, and without it a held low slide sinks to a hand on the road', () => {
  assert.equal(slideStyle(body({ style: 1, holdT: 10 })).squat, 1); assert.equal(slideStyle(body({ style: 2 })).glove, 1); assert.equal(slideStyle(body({ style: 0 })).stand, 1);
  assert.ok(slideStyle(body({ holdT: 10 })).stand > 0.9); assert.ok(slideStyle(body({ holdT: 100 })).glove > 0.9); assert.ok(slideStyle(body({ holdT: 100, thrown: 8 })).stand > 0.9);
});

test('a slide held too long looks caught out, a thrown spin does not, and a caught one sinks and spreads', () => {
  for (const side of [1, -1]) {
    const o = slides(0, side, { slideV: side * -0.6, holdT: 150 }), plain = settle(o), late = settle({ ...o, creep: 0.6, spun: false, letGo: false }), thrown = settle({ ...o, creep: 0.6, spun: true }), held = settle({ ...o, hung: true });
    const facing = (j) => Math.atan2(j[J.SHN * 3] - j[J.SHT * 3], j[J.SHN * 3 + 2] - j[J.SHT * 3 + 2]), wide = (j) => dist(at(j, J.HANDN), at(j, J.HANDT));
    assert.ok(Math.abs(facing(late) - facing(plain)) > 0.2, 'shoulders left behind'); for (let i = 0; i < JOINTS; i++) assert.ok(dist(at(thrown, i), at(plain, i)) < 1e-4);
    assert.ok(late[J.HIPS * 3 + 1] > plain[J.HIPS * 3 + 1], 'stiff legs'); assert.ok(held[J.HIPS * 3 + 1] < plain[J.HIPS * 3 + 1] - 0.08 && wide(held) > wide(plain) + 0.1, `held: ${held[J.HIPS * 3 + 1]}, hands ${wide(held)} apart`);
  }
});

/* where the weight is, from the joints: [along the board, up, across] */
const MASS = [[J.HIPS, 14], [J.CHEST, 28], [J.HEAD, 8], [J.HIPN, 5], [J.HIPT, 5], [J.KNEEN, 9], [J.KNEET, 9], [J.ANKN, 4], [J.ANKT, 4], [J.ELBN, 4], [J.ELBT, 4], [J.HANDN, 3], [J.HANDT, 3]];
const weight = (j) => { const c = [0, 0, 0]; for (const [i, m] of MASS) for (let k = 0; k < 3; k++) c[k] += j[i * 3 + k] * m / 100; return c; };
const yaw = (j, a, t) => Math.atan2(Math.abs(j[t * 3 + 2] - j[a * 3 + 2]), j[t * 3] - j[a * 3]) * 180 / Math.PI; // of a foot, off the nose

test('the weight stays over the board and on the front foot, in either stance and in switch', () => {
  for (const stance of [1, -1]) for (const fakie of [false, true]) for (const [what, o, off] of [['ride', {}, 0.06], ['tuck', { tuck: 1 }, 0.09], ['low', { low: 1 }, 0.09], ['tall', { airbrake: 1 }, 0.06], ['heel', slides(0, -1), 0.14], ['toe', slides(0, 1), 0.14], ['heel squat', slides(1, -1), 0.14], ['toe squat', slides(1, 1), 0.14]]) {
    const flip = stance * (fakie ? -1 : 1), c = weight(settle({ ...o, stance, fakie, slide: (o.slide || 0) * flip, sh: (o.sh || 0) * flip })), ahead = c[0] * (fakie ? -1 : 1);
    assert.ok(Math.abs(c[2]) < off, `${what}: ${c[2].toFixed(3)} off the side`); assert.ok(ahead > -0.02 && ahead < 0.16, `${what}: ${ahead.toFixed(3)} ahead of the middle`);
  }
});

test('the front foot stands at 45 degrees; the back one is straight across for heels and turns to 25 on the toes', () => {
  const near = (a, b, what) => assert.ok(Math.abs(a - b) < 3, `${what}: ${a.toFixed(1)}, not ${b}`);
  for (const o of [{}, { tuck: 1 }, { low: 1 }, slides(0, 1), slides(0, -1), slides(1, 1), slides(2, -1)]) near(yaw(settle(o), J.ANKN, J.TOEN), 45, 'front');
  near(yaw(settle(slides(0, -1)), J.ANKT, J.TOET), 90, 'heelside'); near(yaw(settle(slides(0, 1, { slide: -1.4 })), J.ANKT, J.TOET), 25, 'toeside, right round');
  const some = yaw(settle(slides(0, 1, { slide: -0.42 })), J.ANKT, J.TOET); assert.ok(some > 38 && some < 50, `toeside, just open: ${some}`);
  const sw = settle(slides(0, -1, { slide: -1.1, fakie: true })); near(180 - yaw(sw, J.ANKT, J.TOET), 45, 'the tail foot leads in switch'); near(yaw(sw, J.ANKN, J.TOEN), 90, 'and the nose foot goes across');
});

test('the knees take a bump: the board moves, the hips and head hardly do', () => {
  const mem = createRig(); let lo = 9, hi = -9, bl = 9, bh = -9;
  for (let i = 0; i < 240; i++) { const y = i < 60 ? 0 : 0.05 * Math.sin((i - 60) / 60 * 2 * Math.PI * 2.5), p = body({ y }); stepRig(mem, p, 'ride', 1 / 60); if (i > 120) { const h = y + mem.j[J.HEAD * 3 + 1]; lo = Math.min(lo, h); hi = Math.max(hi, h); bl = Math.min(bl, y); bh = Math.max(bh, y); } }
  assert.ok(hi - lo < (bh - bl) * 0.6, `head moved ${(hi - lo).toFixed(3)} for a board that moved ${(bh - bl).toFixed(3)}`);
});

test('arms are quiet when riding, and out in a T to brake on the wind', () => {
  const ride = settle({}), t = settle({ airbrake: 1 }), some = settle({ airbrake: 0.5 }), wide = (j) => dist(at(j, J.HANDN), at(j, J.HANDT)), hand = (j) => (j[J.HANDN * 3 + 1] + j[J.HANDT * 3 + 1]) / 2;
  assert.ok(wide(ride) < 0.75 && hand(ride) < ride[J.CHEST * 3 + 1] - 0.3); assert.ok(wide(t) > 1.35 && Math.abs(hand(t) - t[J.CHEST * 3 + 1]) < 0.12, `${wide(t)} wide`);
  assert.ok(wide(some) > wide(ride) + 0.1 && wide(some) < wide(t) - 0.1); assert.ok(t[J.HEAD * 3 + 1] > ride[J.HEAD * 3 + 1] + 0.04, 'taller');
});

test('a fall stays near the simulated body, above the road, with whole bones, whoever falls', () => {
  const K = 1.06, ground = (x) => -0.12 * x;
  for (let seed = 0; seed < 12; seed++) for (const fps of [60, 24]) {
    const v = 2 + seed * 1.6, j = Float32Array.from(settle(seed % 2 ? slides(0, 1) : {}), (c) => c * K), sim = { x: 0, z: 0, vx: v, vz: 0 }, f = startFall(j, { x: v, y: 0, z: 0 }, K, seed); let upright = 0, flat = 9;
    for (let t = 0; t < 1.05; t += 1 / fps) {
      sim.vx = Math.max(0, sim.vx - 7 / fps); sim.x += sim.vx / fps; stepFall(f, sim, j, ground, 1 / fps);
      assert.ok(f.at.every(Number.isFinite)); assert.ok(Math.hypot(f.at[0] - sim.x, f.at[2] - sim.z) <= FALL.leash * K + 0.01);
      for (let i = 0; i < JOINTS; i++) assert.ok(f.at[i * 3 + 1] > ground(f.at[i * 3]) - 0.12, `joint ${i} under the road by ${ground(f.at[i * 3]) - f.at[i * 3 + 1]}`);
      const high = f.at[J.HEAD * 3 + 1] - ground(f.at[J.HEAD * 3]); if (t < 0.15) upright = high; else flat = Math.min(flat, high);
    }
    assert.ok(upright > 1, `still up at first, ${upright}`); assert.ok(flat < 0.6, `down in the end, ${flat}`);
    assert.ok(Math.abs(dist(at(f.at, J.HIPN), at(f.at, J.KNEEN)) - BONE.thigh * K) < 0.08);
  }
});
