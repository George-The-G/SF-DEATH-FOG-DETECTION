/* The body with weight and the reflexes of a fall (skater/tumble.js, skater/reflex.js), on the made-up falls of the falls playground. */
import test from 'node:test'; import assert from 'node:assert/strict';
import { createTumble, PARTS } from '../../site/v3/game/skater/tumble.js'; import { createReflex, SAYS, SEES } from '../../site/v3/game/skater/reflex.js';
import { KIND, makeFall, ride } from '../../spikes/playgrounds/falls/falls.js'; import { mindOf } from '../../site/v3/game/skater/fall_net.js'; import TRAINED from '../../site/v3/game/skater/fall_weights.js';

const body = createTumble(), reflex = createReflex(body);
test('he stays in one piece in every kind of fall, and ends on the road', () => {
  for (const kind of KIND) for (let seed = 1; seed <= 3; seed++) {
    let gap = 0, fast = 0; ride(body, reflex, makeFall(seed, kind), null, 240, (b) => { gap = Math.max(gap, b.gap()); for (let i = 0; i < PARTS * 3; i++) fast = Math.max(fast, Math.abs(b.V[i])); });
    assert.ok(gap < 0.03, `${kind} ${seed}: joints apart by ${gap}`); assert.ok(fast < 40, `${kind} ${seed}: ${fast} m/s`); const g = body.planes[0], h = body.P[1] + (g.nx * body.P[0] + g.nz * body.P[2]) / g.ny; assert.ok(h > -0.05 && h < 1.3, `${kind} ${seed}: hips ${h} m over the road`);
  }
});
test('his reflexes hurt him far less than falling limp, and spare his head', () => {
  const run = (limp) => { let cost = 0, head = 0, n = 0; for (const kind of KIND) for (let seed = 500; seed < 504; seed++) { const r = (limp ? limped : (f) => ride(body, reflex, f))(makeFall(seed, kind)); cost += Math.log(1 + r.cost); head += r.bang > 1500 ? 1 : 0; n++; } return { cost: cost / n, head: head / n }; };
  const limped = (f) => { const act = reflex.act; reflex.act = () => body.firm.fill(0); try { return ride(body, reflex, f); } finally { reflex.act = act; } };
  const limp = run(true), fights = run(false); assert.ok(fights.cost < limp.cost - 1, `${fights.cost} against ${limp.cost}`); assert.ok(fights.head < limp.head * 0.6, `head knocked ${fights.head} against ${limp.head}`);
});
test('the same fall is the same fall again, after any other', () => {
  const mind = mindOf(TRAINED), once = (n, kind) => { ride(body, reflex, makeFall(n, kind), mind, 120); return Array.from(body.P); }, a = once(7, 'high side'); once(8, 'backwards'); assert.deepEqual(once(7, 'high side'), a);
});
test('picked up in the middle he falls on exactly as he would have', () => {
  const see = new Float64Array(SEES), say = new Float64Array(SAYS), mind = mindOf(TRAINED), f = makeFall(7, 'high side'); let a, b, was; ride(body, reflex, f, mind, 90, (B, k) => { if (k === 41) { a = B.save(); b = reflex.save(); } }); was = Array.from(body.P); ride(body, reflex, makeFall(9, 'low side'), mind, 50);
  const g = body.planes[0], at = makeFall(7, 'high side'), n = Math.sqrt(1 + at.slope ** 2 + at.side ** 2); g.nx = at.slope / n; g.ny = 1 / n; g.nz = at.side / n; body.load(a); reflex.load(b); for (let k = 42; k < 90; k++) { if (k % 2 === 0) { reflex.sense(see); mind(see, say); } reflex.act(say); body.step(); } assert.deepEqual(Array.from(body.P), was);
});
const plain = { stance: 1, slope: 0.08, side: 0, crooked: 0, pitch: 0.4, arms: 0.5, v: 12, low: 0.6, toes: 1, across: 1, trip: 0.8, up: 1 }, road = (y, x, z) => { const g = body.planes[0]; return y + (g.nx * x + g.nz * z) / g.ny; };
test('sliding on his front his shoes slide along on the road', () => { let on = 0, n = 0; ride(body, reflex, plain, null, 110, (b, k) => { if (k < 60) return; n++; if (b.hit[17] + b.hit[18] > 5) on++; }); assert.ok(on > n * 0.8, `${on} of ${n} ticks`); assert.ok(road(body.spots[0 * 3 + 1], body.spots[0], body.spots[2]) > 0.25, 'head up'); });
test('damage adds up to a point where he goes limp, and one bad knock on the head is enough', () => {
  reflex.start(); body.hit.fill(0); body.rub.fill(0); reflex.feel(); assert.equal(reflex.m.hurt, 0); body.hit[9] = 2000; reflex.feel(); assert.equal(reflex.m.hurt, 0, 'gloves take that'); body.hit[1] = 4000; reflex.feel(); const once = reflex.m.hurt; assert.ok(once > 5 && once < 40); reflex.feel(); assert.ok(Math.abs(reflex.m.hurt - 2 * once) < 1e-9);
  ride(body, reflex, plain, null, 60, (b, k, r) => { if (k === 20) b.hit[0] = 5000; if (k === 45) assert.ok(r.m.hurt >= 100 && r.m.gone === 1 && b.firm.every((f) => f < 0.05), 'limp'); });
});
test('steered he goes that way, whichever way that is', () => { const go = (x, z) => { const act = reflex.act; reflex.act = (say) => { act(say); reflex.steer(x, z); }; try { ride(body, reflex, plain, null, 110); return [body.P[0], body.P[2]]; } finally { reflex.act = act; } }, none = go(0, 0), left = go(0, -1), right = go(0, 1), back = go(-1, 0); assert.ok(left[1] < none[1] - 1 && right[1] > none[1] + 1 && back[0] < none[0] - 1, JSON.stringify({ none, left, right, back })); });
test('the network fits what he feels and says', () => { const say = new Float64Array(SAYS); mindOf(TRAINED)(new Float64Array(SEES), say); for (const v of say) assert.ok(Number.isFinite(v) && Math.abs(v) <= 1); });
