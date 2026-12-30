/* What lies on the street goes into his knees: a bump (out.bump of world.surface, skater/street.js) and a kerb's knock. Plain street changes nothing. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createBody } from '../../site/v3/game/skater/player2.js';

const H = 0.08, L = 1.85, AT = 20; // a hump 8 cm high and 3.7 m long, across a flat, endless street
/** told: whether the world says that the hump is one (bump), or passes it off as the street's own shape. */
const street = (h, told = true) => ({ surface(x, z, hx, hz, out) {
  const a = (x - AT) / L, on = Math.abs(a) < 1, k = on ? 1 - a * a : 0, g = on ? (-4 * a * k * h) / L : 0, l = Math.hypot(1, g);
  Object.assign(out, { y: h * k * k, nx: -g / l, ny: 1 / l, nz: 0, onRoad: true, paved: true, offRoad: false, halfW: 6, lat: z, edge: 0, node: -1, tx: 1, tz: 0, grade: g, wet: 0, lift: 0 }); if (told && 'bump' in out) out.bump += g * hx; return out;
}, collide(x, z, r, out) { out.x = x; out.z = z; out.hits = 0; return out; }, nearestRoad: (x, z) => ({ x, z: 0, tx: 1, tz: 0, d: Math.abs(z) }) });
const ride = (world, v, steer = 0) => { const b = createBody(world, 'skater'), R = []; b.place(2, 0, 0, v); for (let t = 0; t < 60 * 45 / v; t++) { b.step({ steer: t > 20 ? steer : 0, thr: 0, btn: 0 }, {}, () => {}); R.push([b.s.x, b.sim.bio.s.hCom, b.s.z, b.s.speed, b.s.state, b.sim.bio.s.legForceN]); } return R; };

test('his knees take up a hump and come back', () => {
  for (const v of [4, 8, 14, 20]) {
    const A = ride(street(H), v), B = ride(street(0), v), near = A.map((r, i) => [r[0] - AT, r[1] - B[i][1]]).filter(([a]) => Math.abs(a) < 6), d = near.map((r) => r[1]), lo = Math.min(...d), hi = Math.max(...d);
    assert.ok(lo < -0.01 && lo > -0.12, `${v} m/s: in by ${lo.toFixed(3)}`); assert.ok(hi - lo > 0.03 && hi < 0.08, `${v} m/s: out by ${hi.toFixed(3)}`);
    assert.ok(near.find((r) => r[1] === lo)[0] < near.find((r) => r[1] === hi)[0], 'in first, then out');
    assert.ok(Math.abs(A.at(-1)[1] - B.at(-1)[1]) < 0.005, 'and then he stands as before'); assert.ok(A.every((r) => r[4] === B[0][4]), 'he stays up'); const legs = Math.max(...A.map((r) => r[5])) / B.at(-1)[5]; assert.ok(legs < 1.2 + 0.038 * v, `${v} m/s: his legs push ${legs.toFixed(2)} times as hard, a jerk`);
  }
});

test('a bend of the street itself is not a bump: he rides it as one body', () => {
  const A = ride(street(H, false), 8), B = ride(street(0), 8); assert.ok(A.every((r, i) => Math.abs(r[1] - B[i][1]) < 0.02), "his legs give 2 cm at most (TENSE.road), nothing like the 8 cm of the bend");
});

test('a saved ride goes on the same in the middle of a hump', () => {
  const w = street(H), a = createBody(w, 'skater'), go = (b) => b.step({ steer: 20, thr: 0, btn: 0 }, {}, () => {}); a.place(10, 0, 0, 10); while (a.s.x < AT + 0.5) go(a);
  const b = createBody(w, 'skater'); b.load(a.save()); for (let t = 0; t < 60; t++) { go(a); go(b); assert.equal(b.s.x, a.s.x); assert.equal(b.sim.bio.s.hCom, a.sim.bio.s.hCom); }
});
