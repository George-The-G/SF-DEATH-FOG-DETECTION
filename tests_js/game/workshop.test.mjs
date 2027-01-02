/* The board workshop: its sums against the geometry itself, what is kept, and that an own board rides. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { mountBoard, truckSteer, PRESETS, SOLES } from '../../site/v3/game/skater/hardware.js';
import * as W from '../../site/v3/game/skater/workshop.js';
import { createGarage, MOST } from '../../site/v3/game/open/garage.js';
import { createBody } from '../../site/v3/game/skater/player2.js';
import { newThumb as createHand } from '../../site/v3/game/ui/hand.js';

const DEG = Math.PI / 180, near = (a, b, tol, say) => assert.ok(Math.abs(a - b) <= tol, `${say}: ${a} against ${b}`);
const hill = (grade) => ({ minute: 0,
  surface(x, z, dx, dz, o) { const ny = 1 / Math.sqrt(1 + grade * grade); return Object.assign(o, { y: x * grade, nx: -grade * ny, ny, nz: 0, wet: 0, onRoad: true, edge: 0, node: 0 }); },
  collide(x, z, r, o) { return Object.assign(o, { x, z, nx: 0, nz: 0, hits: 0, wedged: false }); }, nearestRoad: (x) => ({ x, z: 0, tx: 1, tz: 0, edge: 0 }) });
function lots(seed) { let s = seed; return () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; }; }
function anyBuild(rnd) { const b = W.freshBuild('none'); let n = 0; /* every number the ride knows, anywhere on its slider; from none to all of the weights */
  const any = (o, list) => { for (const f of list) if (!f.soon) { n++; const v = f.list ? Math.floor(rnd() * f.list.length) : f.min + rnd() * (f.max - f.min); o[f.key] = f.list ? f.list[v][0] : Number.isInteger(f.min) && Number.isInteger(f.max) ? Math.round(v) : v; } return o; };
  any(b, W.DECK); for (const e of [b.front, b.rear]) { any(e, [...W.TRUCK.filter((f) => f.key !== 'height'), ...W.MEASURES, ...W.STACK]); any(e.bs, W.BUSHING); any(e.rs, W.BUSHING); } any(b.wheels, W.WHEELS); any(b, [W.SETS]); for (const q of b.worn) any(q, W.WORN); b.weights = Array.from({ length: W.MOST_WEIGHTS }, () => any({}, W.WEIGHT));
  assert.equal(n, W.PACKED); b.weights.length = Math.floor(rnd() * (W.MOST_WEIGHTS + 1)); return W.cleanBuild(W.unpack(W.pack(b))); }

/* A truck in space: the hanger turns about a tilted line until its axle lies level under a deck that leans by phi. Returns the axle's steer and where the soles stand over the axle, seen along the board. */
function inSpace(angle, rake, high, phi) {
  const c = Math.cos(angle), s = Math.sin(angle), n = [s, 0, -c], y = [0, 1, 0], u = [c, 0, s], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const about = (v, a) => { const w = cross(u, v), k = Math.cos(a), q = Math.sin(a); return v.map((_, i) => v[i] * k + w[i] * q); }, roll = (v) => [v[0], v[1] * Math.cos(phi) - v[2] * Math.sin(phi), v[1] * Math.sin(phi) + v[2] * Math.cos(phi)];
  let lo = -1.2, hi = 1.2; const tilt = (a) => roll(about(y, a))[2], up = tilt(hi) > tilt(lo);
  for (let i = 0; i < 80; i++) { const m = (lo + hi) / 2; if ((tilt(m) > 0) === up) hi = m; else lo = m; }
  const ax = roll(about(y, lo)), P = about(n, lo).map((v) => v * rake), S = [n[0] * rake, 0, n[2] * rake + high], D = roll(S.map((v, i) => v - P[i]));
  return { steer: Math.abs(Math.atan2(ax[0], ax[1])), side: D[1], up: D[2] };
}

test('steer and lever arm agree with the truck worked out in space', () => {
  for (const [angle, rake] of [[50, 0], [55, 12], [20, 6], [44, -4], [35, 15]]) {
    const b = W.freshBuild('none'); Object.assign(b.front, { angle, rake }); const spec = W.specOf(b); spec.deck.ride = null; /* the truck by itself, on a deck that doesn't bend */ const hw = mountBoard(spec), T = { ...hw.front, sag: null } /* and on bushings that don't give; what they do to the turn: bench_trucks.test.mjs */, high = T.rideHeight + SOLES - hw.deck.dropHeight;
    for (const lean of [3, 10, 20]) near(truckSteer(T, lean * DEG).delta, inSpace(angle * DEG, rake * 0.001, high, lean * DEG).steer, 0.3 * DEG, `steer ${angle} at ${lean}`);
    const h = 1e-3, p = inSpace(angle * DEG, rake * 0.001, high, h), m = inSpace(angle * DEG, rake * 0.001, high, -h), o = inSpace(angle * DEG, rake * 0.001, high, 0);
    near(Math.abs(p.side - m.side) / (2 * h), T.leverArm, 1e-5, `side ${angle}/${rake}`); near(-(p.up + m.up - 2 * o.up) / (h * h), T.leverArm, 1e-4, `drop ${angle}/${rake}`);
  }
});

test('the turn follows wheelbase over the two tangents, and rake leaves it alone', () => {
  const b = W.freshBuild('none'); b.front.angle = b.rear.angle = 45; const f = W.facts(b), wb = f.axles * 0.0254, t = Math.sin(10 * DEG);
  near(f.turn(10), wb / (2 * t), 0.05 * wb / (2 * t), '45/45, less what soft bushings give'); b.front.rake = b.rear.rake = 0; const g = W.facts(b), k = g.axles * 0.0254 / (2 * t); near(g.turn(10), k, 0.07 * k, 'no rake');
  b.front.angle = 55; assert.ok(W.facts(b).turn(10) < g.turn(10)); b.wb += 4; assert.ok(W.facts(b).axles > g.axles + 3);
});

test('weight, diameter, rebound and hardness reach the bushings', () => {
  const b = W.freshBuild('none'), k = (c) => mountBoard(W.specOf(c)).front.bush, was = k(b);
  const but = (key, v) => { const c = structuredClone(b); c.front.bs[key] = c.front.rs[key] = v; return k(c); };
  assert.ok(but('dia', 27).k1 > 1.3 * was.k1 && but('dia', 27).maxLeanRad < was.maxLeanRad); assert.ok(but('duro', 95).k1 > was.k1); assert.ok(but('reb', 90).dampRet < but('reb', 30).dampRet);
  assert.ok(W.facts(b, 130).hold > W.facts(b, 250).hold); for (const shape of ['none', 'single', 'double']) { const c = W.freshBuild(shape); assert.ok(W.bushingsFor(c, 250).front.bs.duro > W.bushingsFor(c, 140).front.bs.duro, shape); }
  const T = { ...b.front }; T.bpa = W.withHeight(T, 60); near(W.heightOf(T), 60, 0.02, 'ride height');
  const R = structuredClone(b); R.front.riser = 2; const [f0, r0] = W.facts(b).heights, [f1, r1] = W.facts(R).heights; near(f1 - f0, 6.35, 1e-6, 'a quarter inch riser'); near(r1, r0, 1e-9, 'the back stays');
  near(mountBoard(W.specOf(R)).front.leverArm - mountBoard(W.specOf(b)).front.leverArm, 0.00635, 1e-9, 'its lever arm');
});

test('a race board from the workshop is the race board', () => {
  const a = mountBoard(PRESETS.ryan_zm1), b = mountBoard(W.specOf(W.freshBuild('none')));
  near(a.wheelbaseAxle, b.wheelbaseAxle, 0.002, 'wheelbase'); near(a.front.bush.k1, b.front.bush.k1, 0.25 * a.front.bush.k1, 'front bushings: the bench has them a fifth firmer'); assert.ok(b.rear.bush.k1 < a.rear.bush.k1, 'and the flat back truck looser: its hanger leans less for the same deck');
});

test('packing, damaged saves and names', () => {
  const rnd = lots(7); for (let i = 0; i < 40; i++) { const b = anyBuild(rnd); assert.deepEqual(W.pack(W.unpack(W.pack(b))), W.pack(b)); assert.deepEqual(W.specOf({ ...W.unpack(W.pack(b)), concave: b.concave, name: b.name }), W.specOf(b)); assert.deepEqual(W.cleanBuild(b), b); }
  for (const bad of [null, 5, 'x', [], { shape: 'boat', front: 3, rear: { bs: { duro: NaN, dia: 1e9 } }, wheels: { dia: '9' }, name: ' <b>\n ' }]) { const c = W.cleanBuild(bad); assert.ok(W.pack(c).every(Number.isFinite)); assert.ok(!/[<>\n]/.test(c.name)); }
  assert.equal(typeof W.freshBuild('toString'), 'object');
  assert.equal(createGarage({ boards: [{ id: '../x' }, null, 4], on: 'b9', lb: 'fat', bench: {} }).on, '');
});

test('the garage: new, save, save as new, undo, delete, reload', () => {
  let n = 0; const g = createGarage(null, () => n++); assert.equal(g.own, null); assert.equal(g.save(), false);
  g.begin('double'); assert.equal(g.on, 'bench'); assert.ok(g.dirty); g.bench.build.front.angle = 47; assert.ok(g.save()); assert.equal(g.riding.front.angle, 47); assert.ok(!g.dirty);
  g.tune('b1'); assert.ok(!g.dirty); g.bench.build.front.angle = 40; assert.ok(g.dirty); assert.equal(g.boards[0].front.angle, 47); g.back(); assert.ok(!g.dirty);
  g.bench.build.rear.angle = 30; g.save(true); assert.equal(g.boards.length, 2); assert.notEqual(g.boards[0].name, g.boards[1].name); assert.equal(g.boards[0].rear.angle, 44);
  g.setWeight(240); const again = createGarage(JSON.parse(JSON.stringify(g.data))); assert.deepEqual(again.data, g.data); assert.equal(again.own.lb, 240);
  g.remove('b2'); assert.equal(g.on, ''); assert.equal(g.own.build, null); while (!g.full) { g.begin('none'); g.save(); } g.begin('none'); assert.equal(g.save(), false); assert.equal(g.boards.length, MOST); assert.ok(g.bench && n);
});

test('a ride on an own board is saved and goes on the same; older saves still load', () => {
  const run = (b, n, from = 0) => { for (let k = from; k < from + n; k++) b.step({ steer: k % 90 < 45 ? 60 : -60, thr: 0, btn: 0 }, {}, () => {}); }, w = hill(-0.08);
  const a = createBody(w); a.setPreset('ryan_zm1', { build: W.freshBuild('double'), lb: 220 }); a.place(0, 0, 0, 8); run(a, 120); const kept = a.save();
  const b = createBody(w); b.place(0, 0, 0, 3); b.load(kept); assert.equal(b.boardKey, a.boardKey); run(a, 120, 120); run(b, 120, 120); assert.equal(a.hash(), b.hash());
  const c = createBody(w); c.setPreset('freeride'); c.place(0, 0, 0, 8); const plain = c.save(); assert.ok(plain.length < kept.length); b.load(plain); assert.equal(b.s.preset, 'freeride'); assert.equal(b.boardKey, c.boardKey);
  assert.throws(() => b.load(plain.subarray(1)));
});

test('no weight is too much: kept as given, with muscles and bushings to match', () => {
  const g = createGarage(null); for (const lb of [90, 280, 350, 480, 900]) { g.setWeight(lb); assert.equal(createGarage(JSON.parse(JSON.stringify(g.data))).lb, lb); }
  const b = W.freshBuild('single'), hold = W.facts(b).hold; for (const lb of [280, 350, 420]) near(W.facts(W.bushingsFor(b, lb), lb).hold, hold, 0.06 * hold, `bushings for ${lb}`);
  for (const lb of [60, 350, 9999]) { const c = createBody(hill(-0.08)); c.setPreset(null, { build: W.bushingsFor(b, lb), lb }); c.place(0, 0, 0, 10); for (let k = 0; k < 240; k++) c.step({ steer: k % 80 < 40 ? 90 : -90, thr: 0, btn: 0 }, {}, () => {}); assert.ok(Number.isFinite(c.s.x + c.s.speed + c.s.lean), `${lb} lb`); }
});

test('every board the workshop makes is taken from somebody else, through JSON; anything outside its limits is not', () => {
  const rnd = lots(11), sent = (m) => JSON.parse(JSON.stringify(W.packOwn(m)));
  for (let i = 0; i < 3000; i++) {
    const b = anyBuild(rnd), F = W.DECK.filter((f) => !f.soon && !f.list); for (let k = 0; k < 3; k++) { const f = F[Math.floor(rnd() * F.length)]; W.setDeck(b, f.key, f.min + rnd() * (f.max - f.min)); }
    const own = sent({ build: b, lb: 60 + 900 * rnd() }); assert.ok(W.soundOwn(own), JSON.stringify(own)); assert.deepEqual(W.packOwn({ build: W.unpack(own.slice(2)), lb: own[0] }), own);
    const at = 2 + Math.floor(rnd() * W.PACKED); for (const v of [1e7, -1e7, null, '1']) { const bad = [...own]; bad[at] = v; assert.equal(W.soundOwn(bad), false, `${at}: ${v}`); }
  }
  assert.ok(W.soundOwn(sent({ lb: 9999 }))); assert.equal(W.packOwn(null), null); assert.equal(W.packOwn({ build: null, lb: null }), null); for (const a of [null, [], [59, 0, ...new Array(W.PACKED).fill(0)], [0, 0, ...new Array(W.PACKED).fill(0)], [200, 0, 1, ...new Array(W.PACKED - 1).fill(0)]]) assert.equal(W.soundOwn(a), false);
});

test('whatever is built, the ride stays numbers', () => {
  const rnd = lots(3); for (let i = 0; i < 30; i++) {
    const b = createBody(hill(-0.12)); b.setPreset(null, { build: anyBuild(rnd), lb: 130 + 140 * rnd() }); b.place(0, 0, 0, 12);
    for (let k = 0; k < 240; k++) b.step({ steer: Math.round(120 * Math.sin(k / 20)), thr: k < 80 ? 127 : 0, btn: 0 }, {}, () => {});
    assert.ok([b.s.x, b.s.y, b.s.z, b.s.speed].every(Number.isFinite), `board ${i}`);
  }
});

test('after a fast slide a new board of every shape calms down under him', () => {
  for (const shape of ['none', 'single', 'double']) for (const d of [1, -1]) {
    const b = createBody(hill(-0.05)); b.setPreset(null, { build: W.freshBuild(shape), lb: 200 }); b.place(0, 0, 0, 19); const th = createHand(); let most = 0, late = 0;
    th.stance = 1; th.size(390, 844, 590, 1); th.down(1, 195, 690, 0);
    for (let k = 1; k < 330; k++) {
      const t = k * 1000 / 60, x = t < 500 ? 0 : t < 620 ? 100 * d * (t - 500) / 120 : t < 1000 ? 100 * d : 100 * d * Math.max(0, 1 - (t - 1000) / 300);
      th.feel(b.s.air > 0, b.s.on); th.move(1, 195 + x, 690, t); const i = th.read(t); b.step({ steer: i.steer, thr: i.thr, btn: i.btn, intent: th.intent(t, b.s.speed) }, {}, () => {});
      most = Math.max(most, Math.abs(b.s.slide)); if (t > 4300) late = Math.max(late, Math.abs(b.sim.bio.s.balanceErr));
    }
    assert.ok(most > 0.5, `${shape} slid ${most}`); assert.ok(late < 0.7, `${shape} still ${late} off balance`);
  }
});

test('rebound is felt: dead bushings swallow a lean, lively ones give it back', () => {
  const ride = (reb) => { const b = createBody(hill(-0.03)), q = W.freshBuild('none'), out = []; for (const e of ['front', 'rear']) for (const s of ['bs', 'rs']) q[e][s].reb = reb; b.setPreset(null, { build: q, lb: 200 }); b.place(0, 0, 0, 5);
    for (let k = 0; k < 330; k++) { b.step({ steer: Math.floor(k / 40) % 2 ? 60 : -60, thr: 0, btn: 0 }, {}, () => {}); out.push(b.sim.board.s.tilt); } return out; };
  const a = ride(20), b = ride(95), off = Math.sqrt(a.reduce((n, v, i) => n + (v - b[i]) ** 2, 0) / a.length) / DEG; assert.ok(off > 0.2, `${off} degrees apart`);
});

test('the picture is told what is in hand, and a tap on it takes a part in hand', async () => {
  const { createBench } = await import('../../site/v3/game/open/bench.js'), garage = createGarage(null), bench = createBench({ garage, redraw() {} }), press = (d) => bench.click({ dataset: d });
  assert.equal(bench.at, null); press({ do: 'new' }); assert.deepEqual(bench.at, { shapes: true }); bench.tap({ shape: 'single' }); assert.equal(garage.riding.shape, 'single'); assert.equal(bench.at.part, 'deck', 'the wheelbase comes first'); assert.ok(bench.html().indexOf('data-b="wb"') < bench.html().indexOf('data-b="length"')); assert.equal(bench.at.key, null); press({ do: 'part', v: 'trucks' });
  press({ b: 'angle', at: 'front', by: '-1' }); assert.deepEqual([bench.at.key, bench.at.end, bench.at.say], ['angle', 'front', '49°']); press({ do: 'part', v: 'ride' }); press({ b: 'lean', at: 'trial', by: '1' }); assert.equal(bench.at.key, 'lean'); assert.equal(bench.at.lean, 10.5); assert.match(bench.at.say, /^\d+\.\d ft$/); assert.equal(bench.at.was.front.angle, 50); assert.equal(bench.at.turns.length, 2);
  bench.tap({ part: 'bushings', end: 'rear' }); assert.deepEqual([bench.at.part, bench.at.end, bench.at.key], ['bushings', 'rear', null]); press({ b: 'dia', at: 'rear.rs', by: '1' }); assert.deepEqual([bench.at.key, bench.at.side], ['dia', 'rs']); press({ do: 'part', v: 'wheels' }); press({ b: 'dia', at: 'wheels', by: '1' }); assert.equal(bench.at.key, 'wheel');
  press({ do: 'part', v: 'deck' }); press({ b: 'riser', at: 'rear', by: '1' }); assert.deepEqual([bench.at.end, bench.at.say], ['rear', '⅛ in']); press({ do: 'save' }); assert.equal(bench.at, null); bench.tap({ part: 'wheels', end: 'front' }); assert.equal(bench.at.part, 'wheels', 'a tap on the board that is ridden opens it');
});

test('length and wheelbase are set by themselves: a longer deck has a longer nose and tail, and neither moves the other', () => {
  for (const shape of ['none', 'single', 'double']) {
    const b = W.freshBuild(shape), L = b.length, wb = b.wb, was = W.beyond(b); let last = null;
    for (const to of [28, 30, 33, 34.5, 36, 39, 42]) { W.setDeck(b, 'length', to); assert.equal(b.wb, wb, `${shape} ${to}`); near(b.length, Math.max(to, W.shortest(b)), 0.25, `${shape} ${to}`); assert.ok(b.length >= W.shortest(b) - 1e-9);
      const q = W.beyond(b); near(q.nose + q.tail + b.wb * 25.4, b.length * 25.4, 0.01, 'adds up'); assert.ok(q.nose >= 79.99 && q.tail >= 79.99, 'wood round both baseplates'); if (last) assert.ok(q.nose >= last.nose && q.tail >= last.tail); last = q; }
    assert.ok(last.nose > was.nose && last.tail > was.tail); W.setDeck(b, 'length', L); assert.deepEqual(W.beyond(b), was, 'there and back');
    for (const to of [15, 20, 24, 28]) { W.setDeck(b, 'wb', to); assert.equal(b.length, L); assert.ok(W.shortest(b) <= L + 1e-9 && b.wb <= to); assert.deepEqual(W.cleanBuild(b), b); }
    const f = W.deckFields(b), max = f.find((q) => q.key === 'wb').max; assert.equal(b.wb, max, 'as far as the wood reaches'); W.setDeck(b, 'length', 42); W.setDeck(b, 'wb', 28); assert.equal(b.wb, 28);
  }
});

test('the baseplate angle leaves ride height alone, there and back, on every truck', async () => {
  for (const shape of ['none', 'single', 'double']) for (const e of ['front', 'rear']) { const b = W.freshBuild(shape), h = W.facts(b).heights[e === 'front' ? 0 : 1]; for (let a = 10; a <= 60; a++) { W.setAngle(b[e], a); assert.equal(b[e].angle, a); near(W.facts(b).heights[e === 'front' ? 0 : 1], h, 0.03 * (a - 9), `${shape} ${e} ${a}`); } }
  const { createBench } = await import('../../site/v3/game/open/bench.js'), garage = createGarage(null), bench = createBench({ garage, redraw() {} }), q = () => garage.bench.build, put = (b, at, v) => bench.input({ dataset: { b, at }, value: String(v) }, true); bench.click({ dataset: { do: 'new' } }); bench.tap({ shape: 'single' });
  const h = W.heightOf(q().front), rear = structuredClone(q().rear); for (const a of [60, 10, 33, 47, 12, 50]) { put('angle', 'front', a); near(W.heightOf(q().front), h, 0.01, `at ${a}`); } assert.deepEqual(q().rear, rear); put('height', 'front', 70); put('angle', 'front', 30); near(W.heightOf(q().front), 70, 0.01, 'the height he chose');
  put('bpa', 'front', 5); const low = W.heightOf(q().front); put('angle', 'front', 20); near(W.heightOf(q().front), low, 0.02, 'no room: the angle stops, not the height');
});

test('rocker is a curve with a place and two reaches; the trucks stay level and as high, wherever it runs', async () => {
  const { deckLine, MOUNT } = await import('../../site/v3/game/skater/deck_line.js'), IN = 25.4, L = (o) => { const b = { ...W.freshBuild('none'), micro: 0, ...o }; return { b, l: deckLine(W.lineOf(b)), inner: (b.wb * IN) / 2 }; };
  { const { l, inner } = L({ rocker: 10 }); near(l.at(0), -10, 1e-9, 'deepest in the middle'); near(l.at(inner + 20), 0, 1e-9, 'flat at the trucks'); near(l.at(90), l.at(-90), 1e-9, 'the same both ways'); }
  { const { l } = L({ rocker: 10, rockAt: 3, rockF: 5, rockR: 9 }); near(l.at(3 * IN), -10, 1e-6, 'where it was put'); assert.ok(l.at(3 * IN + 60) > l.at(3 * IN - 60) + 1, 'directional'); }
  { const { l } = L({ rocker: -10 }); near(l.at(0), 10, 1e-9, 'camber'); }
  for (const rocker of [-15, 6, 20]) for (const flush of [0, 8]) for (const at of [-4, 0, 6]) for (const reach of [[24, 24], [6, 20]]) {
    const { b, l, inner } = L({ rocker, flush, rockAt: at, rockF: reach[0], rockR: reach[1] }), mid = inner + MOUNT.mid; assert.ok(Math.abs(l.at(0)) < 40);
    for (const s of [1, -1]) for (let x = MOUNT.from; x <= MOUNT.to; x += 5) assert.ok(l.at(s * (inner + x)) + 5.5 - (flush - 5.5) > 0.3, `the mount leaves wood: ${rocker} ${flush} ${at} ${reach} ${x}`); assert.ok(Math.abs(l.at(mid)) < 12);
    assert.deepEqual(W.facts(b).heights, W.facts({ ...b, rocker: 0 }).heights); const { deck, ...rest } = W.specOf(b), { deck: flat, ...same } = W.specOf({ ...b, rocker: 0 }); assert.deepEqual(rest, same); assert.deepEqual({ ...deck, ride: 0, dropHeight: 0 }, { ...flat, ride: 0, dropHeight: 0 }, 'only how high he stands differs');
  }
});

test('a micro drop has a place and a length, stays between the trucks, and boards from before have it all the way', async () => {
  const { deckLine } = await import('../../site/v3/game/skater/deck_line.js'), b = { ...W.freshBuild('single'), micro: 8, dropLen: 10, dropAt: 3 }, l = deckLine(W.lineOf(b)); assert.deepEqual(l.edges.map((e) => Math.round(e / 2.54) / 10), [8, -2]); near(l.at(3 * 25.4), -8, 1e-9, 'in it'); near(l.at(9 * 25.4), 0, 1e-9, 'ahead of it'); near(l.at(-3 * 25.4), 0, 1e-9, 'behind it');
  const short = { ...b, dropLen: 22, wb: 17 }; assert.ok(W.lineOf(short).dropLen <= 15.5 && W.lineOf(short).dropAt === 0); assert.equal(short.dropLen, 22, 'what he set is kept');
  for (const shape of ['none', 'single', 'double']) { const old = { ...W.freshBuild(shape), wb: 22, length: 38, rocker: 6, micro: 4 }; for (const k of ['rockAt', 'rockF', 'rockR', 'dropLen', 'dropAt']) delete old[k]; const c = W.cleanBuild(old); assert.deepEqual([c.dropLen, c.dropAt, c.rockAt, c.rockF, c.rockR], [20.5, 0, 0, 10.5, 10.5]); assert.deepEqual([c.wb, c.length], [22, 38]); assert.deepEqual(W.cleanBuild(c), c); }
});

test('every setting says what it is; measured effects belong to a setting there is', async () => {
  const { EFFECTS } = await import('../../site/v3/game/open/effects.js'), { TABS } = await import('../../site/v3/game/open/gear.js'), { createBench } = await import('../../site/v3/game/open/bench.js');
  const all = { deck: W.DECK, truck: W.TRUCK, measure: W.MEASURES, stack: W.STACK, bushing: W.BUSHING, wheels: W.WHEELS, weights: W.WEIGHT, gear: TABS.flatMap((t) => t.rows) }; for (const k in all) if (k !== 'gear') for (const f of all[k]) assert.ok(f.say.length > 10, `${k}.${f.key}`);
  for (const r of TABS[2].rows) assert.ok(r.say, r.key);
  for (const k in EFFECTS) { const [of, key, side] = k.split('.'); assert.ok(k === 'weight' || all[of]?.some((f) => f.key === key), k); assert.ok(!side || (of === 'bushing' && ['bs', 'rs'].includes(side)), k); assert.ok(EFFECTS[k].length <= 160 && !/[<>]/.test(EFFECTS[k]), k); }
  const garage = createGarage(null), bench = createBench({ garage, redraw() {} }); assert.ok(!bench.html().includes('data-b="lb"'), 'the weight is on the Skater tab'); assert.ok(bench.weight().includes('data-b="lb"')); EFFECTS['bushing.duro.rs'] = 'only here'; EFFECTS['deck.length'] = 'on the deck';
  try { bench.click({ dataset: { do: 'new' } }); bench.tap({ shape: 'double' }); bench.click({ dataset: { do: 'part', v: 'bushings' } }); assert.equal(bench.html().split('only here').length, 2); bench.click({ dataset: { do: 'part', v: 'deck' } }); assert.ok(bench.html().includes('on the deck')); } finally { delete EFFECTS['bushing.duro.rs']; delete EFFECTS['deck.length']; }
});

test('a board saved with a deck too short for its trucks grows once, and then its length goes by steps', async () => {
  const { createBench } = await import('../../site/v3/game/open/bench.js'), old = { ...W.freshBuild('single'), name: 'Old', length: 30, wb: 24 }, garage = createGarage({ boards: [{ id: 'b1', ...old }], on: 'b1' }), bench = createBench({ garage, redraw() {} }), q = () => garage.bench.build;
  assert.equal(garage.boards[0].wb, 24); bench.click({ dataset: { do: 'tune', v: 'b1' } }); const L = q().length; assert.equal(L, 31.75); assert.ok(!garage.dirty);
  const go = (b, by) => bench.click({ dataset: { b, at: '', by } }); go('stiff', '1'); assert.equal(q().length, L); assert.equal(q().wb, 24);
  for (const [by, want] of [['1', L + 0.25], ['-1', L], ['-1', L], ['1', L + 0.25]]) { go('length', by); near(q().length, want, 0.001, `length after ${by}`); assert.equal(q().wb, 24); }
  for (const shape of ['none', 'single', 'double']) { const b = W.cleanBuild({ ...W.freshBuild(shape), length: 28, wb: 20, holesF: 3, holesR: 1 }); assert.equal(b.wb, 22); assert.ok(!('holesF' in b)); assert.ok(W.shortest(b) <= b.length + 0.021); assert.deepEqual(W.cleanBuild(b), b); }
});

test('what no ride knows yet is kept and drawn, says so, and changes nothing in the ride', async () => {
  const { createBench } = await import('../../site/v3/game/open/bench.js'), garage = createGarage(null), bench = createBench({ garage, redraw() {} }); bench.click({ dataset: { do: 'new' } }); bench.tap({ shape: 'none' });
  const go = (b, at, by = '1') => bench.click({ dataset: { b, at, by } }), q = () => garage.bench.build, was = W.pack(q()); bench.click({ dataset: { b: 'skin', at: 'wheels', v: 'mold' } }); assert.equal(q().wheels.skin, 'mold'); assert.notDeepEqual(W.pack(q()), was); assert.ok(garage.dirty); go('rocker', ''); assert.notDeepEqual(W.pack(q()), was);
  bench.click({ dataset: { do: 'part', v: 'deck' } }); const deck = bench.html(); assert.equal(deck.split('Not in the ride yet').length - 1, W.DECK.filter((f) => f.soon).length); bench.click({ dataset: { do: 'part', v: 'ride' } }); const all = deck + bench.html(); assert.match(bench.html(), /and when you skate/); for (const f of W.DECK) assert.ok(all.includes(`data-b="${f.key}"`), f.key);
  bench.click({ dataset: { do: 'part', v: 'trucks' } }); for (const f of [...W.TRUCK.slice(0, 4), ...W.MEASURES]) assert.ok(bench.html().includes(`data-b="${f.key}"`), f.key); bench.click({ dataset: { do: 'part', v: 'wheels' } }); assert.ok(!bench.html().includes('data-b="disc"'), 'a small core has no room for spokes'); bench.click({ dataset: { do: 'core', v: 'race' } }); assert.deepEqual([q().wheels.coreDia, q().wheels.coreW, q().wheels.face], [46, 44, 'valley']); for (const f of W.WHEELS) assert.ok(bench.html().includes(`data-b="${f.key}"`), f.key);
  bench.click({ dataset: { do: 'part', v: 'bushings' } }); const pick = (v) => bench.click({ dataset: { b: 'washer', at: 'front.bs', v } }); pick('cup'); assert.ok(bench.html().includes('data-b="cupH" data-at="front.bs"')); pick('large_flat'); assert.ok(!bench.html().includes('data-b="cupH" data-at="front.bs"'));
  bench.click({ dataset: { b: 'lip', at: 'wheels', v: 'round' } }); assert.equal(q().wheels.lipR, 9); go('patch', 'wheels'); assert.ok(q().wheels.width >= q().wheels.patch);
  const old = { ...W.freshBuild('single'), footF: 4, footR: 4 }, low = structuredClone(old); low.micro = 4; low.flush = 3; const deckAt = (b) => W.facts(b).hw.deck.deckHeight; near(deckAt(old) - deckAt(low), 0.007, 1e-9, 'a drop and a flush mount lower him, when he stands in the drop');
});

test('no setting that says it is not in the ride yet changes the ride, at either end of its slider', async () => {
  const { createBench } = await import('../../site/v3/game/open/bench.js');
  for (const wide of [28, 44, 65, 75]) {
    const garage = createGarage(null), bench = createBench({ garage, redraw() {} }); bench.click({ dataset: { do: 'new' } }); bench.tap({ shape: 'double' }); const q = () => garage.bench.build, put = (b, at, value) => bench.input({ dataset: { b, at }, value: String(value) }, true);
    put('patch', 'wheels', wide); assert.equal(q().wheels.patch, wide); const was = W.pack(q()), lists = [['', W.DECK], ['wheels', W.WHEELS], ...['front', 'rear'].flatMap((e) => [[e, W.MEASURES], [`${e}.bs`, W.BUSHING], [`${e}.rs`, W.BUSHING]])]; let n = 0;
    for (const [at, list] of lists) for (const f of list) if (f.soon) { for (const v of f.list ? f.list.map((x) => x[0]) : [f.min, f.max]) { if (f.list) bench.click({ dataset: { b: f.key, at, v } }); else put(f.key, at, v); assert.deepEqual(W.pack(q()), was, `${at} ${f.key} ${v}`); n++; } }
    assert.equal(n > 0, lists.some(([, list]) => list.some((f) => f.soon))); assert.ok(q().wheels.width >= wide); // none is left since the wheels' surface came in
  }
  const garage = createGarage(null), bench = createBench({ garage, redraw() {} }); bench.click({ dataset: { do: 'new' } }); bench.tap({ shape: 'double' }); const w = () => garage.bench.build.wheels, put = (b, v) => bench.input({ dataset: { b, at: 'wheels' }, value: String(v) }, true);
  put('patch', 65); put('width', 70); put('patch', 75); assert.equal(w().width, 75); put('patch', 40); assert.equal(w().width, 45); put('patch', 65); assert.equal(w().width, 70, 'there and back is where it was');
});

test('weights under the deck: put on, moved, kept, taken off, and the ride knows them', async () => {
  const { createBench } = await import('../../site/v3/game/open/bench.js'), garage = createGarage(null), bench = createBench({ garage, redraw() {} }), DO = (d, v) => bench.click({ dataset: { do: d, v } }), put = (b, i, value) => bench.input({ dataset: { b, at: `weights.${i}` }, value: String(value) }, true), q = () => garage.bench.build;
  DO('new'); bench.tap({ shape: 'none' }); DO('part', 'deck'); assert.deepEqual(q().weights, []); const was = W.pack(q()), spec = W.specOf(q()), rider = garage.lb; assert.ok(!garage.data.bench.was.weights.length);
  for (let i = 0; i < 4; i++) DO('load'); assert.equal(bench.at.key, 'behind'); assert.equal(bench.at.side, '3'); DO('load'); assert.equal(q().weights.length, W.MOST_WEIGHTS); assert.doesNotMatch(bench.html(), /Not in the ride yet/); DO('unload', '3'); DO('unload', '2');
  put('lb', 0, 6); assert.equal(bench.at.key, 'heavy'); assert.equal(bench.at.say, '6 lb'); assert.equal(garage.lb, rider, 'not his own weight'); put('below', 0, 1); assert.ok(q().weights[0].below >= W.plateOf(6) / 2, 'never inside the wood'); put('behind', 1, 10); put('behind', 0, 12.25);
  assert.notDeepEqual(W.pack(q()), was); assert.notDeepEqual(W.specOf(q()), spec); assert.deepEqual(W.specOf({ ...q(), weights: [] }), spec); assert.deepEqual(W.unpack(W.pack(q())).weights, q().weights); const before = W.weightsOf(q()); garage.save(); const kept = createGarage(JSON.parse(JSON.stringify(garage.data))).boards[0]; assert.deepEqual(kept.weights.map((w) => w.behind), [12.25, 10]); assert.deepEqual(W.weightsOf(kept), before);
  const far = W.cleanBuild({ ...kept, weights: [{ lb: 3, behind: 30, below: 30 }] }), short = structuredClone(far), end = W.weightsOf(far)[0].behind; W.setDeck(short, 'length', 28); assert.ok(W.weightsOf(short)[0].behind < end); W.setDeck(short, 'length', far.length); near(W.weightsOf(short)[0].behind, end, 0.26, 'there and back');
  for (const bad of [null, 7, 'x', [null, 3, { lb: 'x' }], { length: 9 }]) assert.ok(W.cleanBuild({ ...kept, weights: bad }).weights.every((w) => Number.isFinite(w.lb + w.behind + w.below))); const old = structuredClone(kept); delete old.weights; assert.deepEqual(W.cleanBuild(old).weights, []);
});

test('a new weight goes where there is room, clear of the trucks', async () => {
  const { createBench } = await import('../../site/v3/game/open/bench.js'), garage = createGarage(null), bench = createBench({ garage, redraw() {} }), DO = (d, v) => bench.click({ dataset: { do: d, v } }), at = () => garage.bench.build.weights.map((w) => w.behind);
  DO('new'); bench.tap({ shape: 'double' }); DO('part', 'deck'); DO('load'); bench.input({ dataset: { b: 'behind', at: 'weights.0' }, value: '-2' }, true); DO('load'); assert.deepEqual(at(), [-2, 4]); DO('load'); assert.deepEqual(at(), [-2, 4, 9]); DO('unload', '0'); DO('unload', '0'); DO('load'); assert.deepEqual(at(), [9, 4]);
});

test('the truck drawn is the truck ridden, and a reverse kingpin one: axle, bushings, pivot in that order, the pivot up at the plate', async () => {
  const { truckPoints } = await import('../../site/v3/game/skater/truck_points.js');
  const near = (a, b, what) => assert.ok(Math.abs(a - b) < 1e-6, `${what}: ${a} is not ${b}`);
  for (const shape of ['none', 'single', 'double']) for (const angle of [20, 35, 50, 60]) for (const more of [{}, { rake: 6, offset: -5, riser: 3 }, { piv: 25, cupDepth: 12, kpo: 10 }]) {
    const b = W.freshBuild(shape); Object.assign(b.front, { angle }, more); Object.assign(b.rear, { angle }, more); const board = mountBoard(W.specOf(b, 160));
    for (const e of ['front', 'rear']) {
      const p = truckPoints(b[e]), m = board[e];
      near(p.axle[0], m.dxAxle * 1000, 'axle, outward'); near(p.axle[1], m.rideHeight * 1000, 'axle, below the deck');
      assert.ok(p.foot[0] < p.tip[0] && p.tip[0] > p.hub[0], 'the pivot is on the outside of the bushings'); assert.ok(p.tip[1] < p.hub[1] && p.hub[1] < p.nut[1], 'the pivot is up, the nut is down');
      near(p.out[0] * p.down[0] + p.out[1] * p.down[1], 0, 'kingpin square to the pivot line');
    }
  }
});

test('nothing of a truck but its bolts comes up through its baseplate, on the boards one starts from and on odd ones', { skip: !process.env.THREE_PATH && 'THREE_PATH not set' }, async () => {
  const T = await import(process.env.THREE_PATH), { createBoard } = await import('../../site/v3/game/render/board.js'), rnd = lots(7);
  const builds = [...['none', 'single', 'double'].map(W.freshBuild), ...Object.entries(W.SHAPE_OF).map(([k, shape]) => W.buildOf(PRESETS[k], shape)), ...Array.from({ length: 12 }, () => anyBuild(rnd))];
  for (const b of builds) {
    const all = createBoard(T); all.set(b, { deck: 1, wheels: 2, trucks: 3 }); all.group.updateMatrixWorld(true); const v = new T.Vector3(); let worst = -Infinity, n = 0;
    all.group.traverse((o) => { const d = o.userData; if (!o.isMesh || d.bolt || (d.part !== 'trucks' && d.part !== 'bushings')) return; n++; const p = o.geometry.attributes.position; for (let i = 0; i < p.count; i++) worst = Math.max(worst, v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld).y * 1000 - (b.flush - 5.5 - b[d.end].riser * 3.175)); });
    assert.ok(n > 20); assert.ok(worst < 0, `${b.shape}: ${worst} mm above the plate`);
  }
});

test('own boards have the kingpin where trucks have it; a saved one is brought up to date once, unless its rider had moved it', () => {
  for (const s of ['none', 'single', 'double']) { const b = W.freshBuild(s), old = structuredClone(b); delete old.v; old.front.kpo = old.rear.kpo = 26; assert.equal(b.front.kpo, 3);
    assert.deepEqual(W.cleanBuild(old), W.cleanBuild(b)); old.front.kpo = 30; const mine = W.cleanBuild(old); assert.deepEqual([mine.front.kpo, mine.rear.kpo], [30, 3]);
    mine.front.kpo = 26; assert.equal(W.cleanBuild(JSON.parse(JSON.stringify(mine))).front.kpo, 26, 'chosen since: it stays'); near(W.facts(b).axles, W.facts({ ...b, front: { ...b.front, kpo: 26 }, rear: { ...b.rear, kpo: 26 } }).axles - 46 / 25.4, 0.01, 'axle to axle'); }
  const g = createGarage({ boards: [{ id: 'b1', ...W.freshBuild('single'), v: undefined, front: { ...W.freshBuild('single').front, kpo: 26 } }], on: 'b1' }); assert.equal(g.riding.front.kpo, 3);
});

test('the holes are where makers drill them: inches of wood past the last bolts at each end, and between the trucks', () => {
  const PAST = 2.126, IN = 25.4, want = { none: [[2.5, 4], [2.5, 4], [19, 23.2]], single: [[1.6, 2.6], [5, 5.7], [22, 25.2]], double: [[4.2, 7], [4.2, 7], [16, 26]] };
  for (const s in want) { const b = W.freshBuild(s), q = W.beyond(b), got = [q.nose / IN - PAST, q.tail / IN - PAST, b.wb]; got.forEach((v, i) => assert.ok(v >= want[s][i][0] && v <= want[s][i][1], `${s} ${i}: ${v}`)); near(q.nose + q.tail + b.wb * IN, b.length * IN, 0.01, 'adds up'); }
});

test('axle to axle is the holes plus what each truck reaches past them, once, and the turn follows from it', () => {
  for (const s of ['none', 'single', 'double']) { const b = W.freshBuild(s), f = W.facts(b), far = structuredClone(b); near(f.hw.wheelbaseAxle, b.wb * 0.0254 + f.hw.front.dxAxle + f.hw.rear.dxAxle, 1e-9, s); far.wb += 2; const g = W.facts(far); near(g.axles - f.axles, 2, 1e-6, 'two inches between the holes'); near(g.turn(10) / f.turn(10), g.axles / f.axles, 0.01, 'and the turn wider by the same share, but for the longer deck bending a little more'); }
});

test('a saved board with the old holes gets the new ones once; one whose rider chose his own keeps it', () => {
  for (const [s, length, wb] of [['single', 35.75, 24.5], ['double', 37.75, 26.5]]) { const b = W.freshBuild(s), old = { ...structuredClone(b), length, wb, v: 2 }, now = W.cleanBuild(old); assert.deepEqual([now.wb, now.length], [b.wb, b.length]); assert.deepEqual(W.cleanBuild(now), now); assert.equal(W.cleanBuild({ ...old, wb: 23 }).wb, 23); const back = W.cleanBuild({ ...b, length: 42, wb }); assert.equal(back.wb, wb, 'chosen since: it stays'); }
});

test('rocker leaves the trucks on flat mounts: the wood under a baseplate stays level, and the angles ridden stay true', { skip: !process.env.THREE_PATH && 'THREE_PATH not set' }, async () => {
  const T = await import(process.env.THREE_PATH), { createBoard } = await import('../../site/v3/game/render/board.js');
  const under = (rocker) => { const b = W.freshBuild('none'); b.rocker = rocker; b.micro = 0; b.concave = 0; const all = createBoard(T); all.set(b, { deck: 1, wheels: 2, trucks: 3 }); const p = all.group.children.find((o) => o.isMesh && o.userData.part === 'deck').geometry.attributes.position, h = b.wb * 0.0127, y = []; let mid = 1; for (let i = 0; i < p.count; i++) { const x = Math.abs(p.getX(i)); if (x >= h - 0.012 && x <= h + 0.066) y.push(p.getY(i)); if (x < 0.02) mid = Math.min(mid, p.getY(i)); } return { low: Math.min(...y), mid, hw: W.facts(b).hw }; };
  const flat = under(0); for (const r of [20, -15]) { const q = under(r); near(q.low, flat.low, 1e-6, 'level at the trucks'); near(flat.mid - q.mid, r / 1000, 0.001, 'bent in the middle'); assert.equal(q.hw.front.tanTheta, flat.hw.front.tanTheta); assert.equal(q.hw.rear.tanTheta, flat.hw.rear.tanTheta); }
});

test('a board from its saved numbers keeps the kind of pivot its trucks have', () => {
  for (const k of ['none', 'single', 'double']) { const b = W.freshBuild(k), c = W.unpack(W.pack(b));
    for (const e of ['front', 'rear']) { assert.equal(b[e].pivot, k === 'none' ? 'ball' : undefined, k); assert.equal(c[e].pivot, b[e].pivot, k); assert.equal(c[e].guide, b[e].guide, k); } }
});

test('the truck page credits who measured the trucks, with links', async () => {
  const { createBench } = await import('../../site/v3/game/open/bench.js'), bench = createBench({ garage: createGarage(null), redraw() {} }); bench.click({ dataset: { do: 'new' } }); bench.tap({ shape: 'single' });
  bench.click({ dataset: { do: 'part', v: 'trucks' } }); const html = bench.html(); assert.match(html, /href="https:\/\/riot-mfg\.com\/riot-truck-database\/" target="_blank" rel="noopener">Riot Truck Database</); assert.match(html, /href="https:\/\/nelsonlongboards\.com\/[^"]+" target="_blank" rel="noopener">Nelson Longboards</);
});

test('the turn is the one the ride itself makes', async () => {
  const { turnAt, mostLean, loadOf } = await import('../../site/v3/game/skater/turning.js'), rad = Math.PI / 180;
  for (const shape of ['double', 'single', 'none']) {
    const b = W.freshBuild(shape), f = W.facts(b, 200), slow = turnAt(b, 200, { lean: 10 * rad }); assert.ok(slow.holds); assert.ok(Math.abs(slow.radius / f.turn(10) - 1) < 0.05, `${shape}: standing it is the plain circle of its axles`);
    const at = (front, deg = 1.5) => turnAt(b, 200, { lean: deg * rad, v: 8, front }); assert.ok(at(0.7).radius > at(0.5).radius && at(0.5).radius > at(0.3).radius, `${shape}: more weight in front turns wider at speed`); assert.deepEqual(at(0.5), at(0.5));
    const out = at(0.3, 8); assert.ok(!out.holds && out.radius === Infinity && out.gives); const most = mostLean(b, 200, { lean: 8 * rad, v: 8, front: 0.3 }) / rad; assert.ok(most > 1 && most < 8); assert.ok(at(0.3, most).holds); for (const [lb, mph, front, deg] of [[120, 18, 0.6, 8], [200, 18, 0.6, 6], [260, 25, 0.5, 10]]) { const how = { v: mph * 0.44704, front }, m = mostLean(b, lb, { ...how, lean: deg * rad }); assert.ok(turnAt(b, lb, { ...how, lean: m }).holds); assert.ok(!turnAt(b, lb, { ...how, lean: m + 0.5 * rad }).holds, `${shape} ${lb} lb: ${m / rad} is the last that holds`); } let tight = Infinity, gone = false; for (let d = 1; d <= 6; d += 0.5) { const q = at(0.6, d); if (!q.holds) gone = true; else { assert.ok(!gone && q.radius < tight, `${shape} ${d}: more lean, a tighter turn, until it lets go`); tight = q.radius; } }
  }
  const { mount } = await import('../../site/v3/game/open/rides.js'); for (const [v, near1] of [[4, 0.04], [8, 0.05], [14, 0.08]]) { // he rides a held lean; the same lean and speed give the same turn
    const build = W.freshBuild('double'), m = mount({ build, lb: 200, gear: {} }, 0, v), o = m.sim.s; let lean = 0, turn = 0, fast = 0; for (let i = 0; i < 180; i++) { m.step({ steer: 64, thr: 0, btn: 0 }, {}, () => {}); if (i >= 120) { lean += (o.phiF + o.phiR) / 120; turn += Math.abs(o.r) / 60; fast += o.speed / 60; } }
    const r = turnAt(build, 200, { lean: Math.abs(lean), v: fast, front: 0.6 }).radius; assert.ok(Math.abs(r / (fast / turn) - 1) < near1, `${v} m/s: drawn ${r}, ridden ${fast / turn}`); }
  const b = W.freshBuild('single'), { hw } = W.facts(b), on = (footF, footR, front) => loadOf({ ...b, footF, footR }, hw, front); assert.ok(Math.abs(on(0, 0, 1) - on(0, 0, 0)) < 1); assert.ok(on(6, 2, 0.5) < on(2, 2, 0.5), 'the front foot further back takes weight off the front truck'); assert.ok(on(2, 6, 0.5) > on(2, 2, 0.5));
});

test('what a change does is shown before and after, and only what one would notice', async () => {
  const { createBench } = await import('../../site/v3/game/open/bench.js'), garage = createGarage(null), got = { '24': { lean: 7, slow: 0.33, wobble: 55 } }, tryout = { off: false, of: (b) => got[b.wb] ?? null, end() {} }, bench = createBench({ garage, redraw() {}, tryout }), at = (k) => bench.strip().split('<button').find((q) => q.includes(`data-v="${k}"`));
  assert.equal(bench.strip(), ''); assert.equal(bench.tabs(), ''); bench.click({ dataset: { do: 'new' } }); bench.tap({ shape: 'single' }); assert.ok(bench.called); assert.equal(bench.tabs().split('data-do="part"').length, 6);
  assert.ok(!bench.strip().includes('was ')); assert.match(at('wobble'), /55 mph/); bench.input({ dataset: { b: 'wb', at: '' }, value: '20' }, true); assert.match(at('turn'), /was \d/); assert.match(at('lean'), /…/, 'still being ridden');
  got['20'] = { lean: 7.3, slow: 0.4, wobble: 100 }; assert.ok(!at('lean').includes('was ')); assert.match(at('slide'), /was 68 ft/); assert.match(at('wobble'), /Never.*was 55 mph/); assert.ok(!/NaN|undefined|Infinity/.test(bench.strip()));
  bench.click({ dataset: { do: 'ride1', v: 'slide' } }); assert.equal(bench.at.part, 'ride'); assert.equal(bench.asked(), 'slide'); assert.equal(bench.asked(), ''); const put = (b, v) => bench.input({ dataset: { b, at: 'trial' }, value: String(v) }, true);
  put('mph', 18); put('lean', 1.5); put('front', 70); assert.match(bench.html(), /With the usual 60% in front: \d/); put('lean', 12); assert.match(bench.html(), /wheels let go\. It holds up to \d/); assert.equal(bench.at.say, 'Lets go'); assert.ok(!/NaN|undefined|Infinity/.test(bench.html()));
  bench.click({ dataset: { do: 'part', v: 'trucks' } }); assert.ok(!bench.strip().includes('Lets go'), 'the small one keeps to its own slow turn');
});

test('the background rides: the newest board only, and none without a worker', async () => {
  const { createTryout } = await import('../../site/v3/game/open/tryout.js'), sent = []; let done = 0, w = null; const pause = (ms) => new Promise((ok) => setTimeout(ok, ms)), T = createTryout({ done: () => done++, make: () => (w = { postMessage: (q) => sent.push(q), terminate() {} }) }), b = (wb) => ({ ...W.freshBuild('single'), wb });
  assert.equal(T.of(b(20), 200), null); assert.equal(T.of(b(21), 200), null); await pause(230); assert.equal(sent.length, 1); assert.equal(sent[0].build.wb, 21); T.of(b(22), 200); T.of(b(23), 200); await pause(230); assert.equal(sent.length, 1, 'one at a time'); w.onmessage({ data: { key: sent[0].key, got: { lean: 7 } } }); assert.equal(done, 1); assert.deepEqual(T.of({ ...b(21), name: 'x' }, 200), { lean: 7 }); assert.equal(sent.length, 2); assert.equal(sent[1].build.wb, 23); w.onmessage({ data: { key: sent[1].key, got: null } }); assert.equal(T.of(b(23), 200), false, 'a ride that failed is not waited for'); assert.equal(T.of(b(21), 200, 'now', { skill: 0 }), null, 'another rider rides it anew'); T.end();
  let told = 0; const none = createTryout({ done: () => told++, make() { throw new Error('no'); } }); none.of(b(20), 200); await pause(230); assert.ok(none.off); assert.equal(told, 1, 'the page hears of it'); assert.equal(none.of(b(20), 200), false);
});

test('where his feet stand on his own board: in the ride, in the picture, and no further than he has practised', async () => {
  const { LEGS } = await import('../../site/v3/game/skater/biomech.js'), { STYLE } = await import('../../site/v3/game/render/pose.js'), { J } = await import('../../site/v3/game/render/rig.js'), P2 = await import('../../site/v3/game/skater/player2.js'), { mount } = await import('../../site/v3/game/open/rides.js');
  assert.equal(W.STAND.usual, LEGS.at); assert.equal(STYLE.feet, LEGS.at);
  for (const shape of ['none', 'single', 'double']) for (const wb of [15, 19.75, 24, 28]) for (const footF of [-4, 2, 10]) for (const footR of [-4, 1, 10]) {
    const b = { ...W.freshBuild(shape), wb, footF, footR }, { half, mid } = W.feetOf(b), out = W.STAND.off + 1e-9; for (const x of [half + mid, half - mid]) assert.ok(Math.abs(x - LEGS.at) <= out, `${shape} ${wb} ${footF} ${footR}: ${x}`);
    const [f, r] = W.footIn(b), F = W.footFields(b); near(f, Math.min(F[0].max, Math.max(F[0].min, footF)), 1e-9); near(half + mid, (wb / 2 - f) * 0.0254, 1e-9); near(half - mid, (wb / 2 - r) * 0.0254, 1e-9); assert.deepEqual(W.unpack(W.pack(b)).footF, footF, 'what he set is kept');
  }
  const seen = (feet, fakie) => { // where the drawn feet are, along the deck
    const build = { ...W.freshBuild('double'), ...(feet && { footF: feet[0], footR: feet[1] }) }, b = mount({ build, lb: 200, gear: {} }, 0.03, 8), p = {}, mem = { j: new Float32Array(51) }; if (!feet) b.setPreset('cruiser'); if (fakie) { b.sim.s.psi = Math.PI; b.sim.s.fakie = true; }
    for (let k = 0; k < 40; k++) { b.step({ steer: 0, thr: 0, btn: 0 }, {}, () => {}); const { ownFree, ownBody, ownStyle, ownDeck, ownBio } = p; Object.assign(p, b.s, { ownFree, ownBody, ownStyle, ownDeck, ownBio }); P2.dress(p); p.body(mem, p, 1 / 60, p.slide || 0); }
    return [0, 1].map((i) => (mem.j[(J.ANKN + i) * 3] + mem.j[(J.TOEN + i) * 3]) / 2).concat(b.sim.hw.feet ? [b.sim.hw.feet.half, b.sim.hw.feet.mid] : [LEGS.at, 0]);
  };
  for (const fakie of [false, true]) { const at = seen(null, fakie); for (const feet of [[2, 1], [0, 5], [5, 0]]) { const q = seen(feet, fakie); near(q[0] - at[0], q[2] + q[3] - LEGS.at, 0.012, `${feet} nose foot`); near(q[1] - at[1], q[3] - q[2] + LEGS.at, 0.012, `${feet} tail foot`); } }
  const ride = (footF, footR) => { const m = mount({ build: { ...W.freshBuild('double'), footF, footR }, lb: 200, gear: {} }, 0.03, 9); for (let k = 0; k < 90; k++) m.step({ steer: 60, thr: 0, btn: 0 }, {}, () => {}); return m.sim.s.h; }; assert.notEqual(ride(0, 4), ride(4, 0));
});

test('no foot jumps to its place on his own board after a push, an ollie or a stop, or when he steps off', async () => {
  const P2 = await import('../../site/v3/game/skater/player2.js'), { J } = await import('../../site/v3/game/render/rig.js'), { BTN } = await import('../../site/v3/game/core/const.js'), { AFOOT } = await import('../../site/v3/game/skater/rider.js'), { mount } = await import('../../site/v3/game/open/rides.js');
  const DO = { push: (k) => ({ steer: 0, thr: k > 30 && k < 150 ? 110 : 0, btn: k > 30 && k < 150 && k % 45 < 12 ? BTN.GRAB : 0 }), ollie: (k) => ({ steer: 0, thr: k >= 40 && k < 52 ? 100 : 0, btn: k >= 40 && k < 52 ? BTN.JUMP : 0 }), stop: () => ({ steer: 0, thr: -100, btn: 0 }), off: (k) => ({ steer: 0, thr: 0, btn: k === 40 || k === 120 ? AFOOT : 0 }) }, U = W.freshBuild('double').wb / 2 - 0.26 / 0.0254;
  /* the most a foot moves along the board in a frame in which he goes from one thing to another, cm, by what that was */
  const jumps = (feet, what, v) => { const b = mount({ build: { ...W.freshBuild('double'), footF: feet[0], footR: feet[1] }, lb: 200, gear: {} }, what === 'stop' || !v ? 0 : 0.03, v), p = {}, mem = { j: new Float32Array(51) }, top = {}; let old = null, was = '';
    for (let k = 0; k < 200; k++) { b.step(DO[what](k), {}, () => {}); const { ownFree, ownBody, ownStyle, ownDeck, ownBio } = p; Object.assign(p, b.s, { ownFree, ownBody, ownStyle, ownDeck, ownBio }); P2.dress(p); p.body(mem, p, 1 / 60, p.slide || 0); const now = `${b.rider.m.move}.${b.rider.m.foot}`;
      if (old && k > 5 && now !== was) top[`${was}>${now}`] = Math.max(top[`${was}>${now}`] || 0, ...[J.ANKN, J.ANKT, J.TOEN, J.TOET].map((a) => 100 * Math.abs(mem.j[a * 3] - old[a * 3]))); old = Float32Array.from(mem.j); was = now; } return top; };
  for (const [what, v] of [['push', 3], ['ollie', 7], ['stop', 1], ['off', 0]]) { const usual = jumps([U, U], what, v); assert.ok(Object.keys(usual).length, what); for (const feet of [[0, 5], [5, 0]]) { const q = jumps(feet, what, v); for (const k in q) assert.ok(q[k] < (usual[k] ?? 0) + 1.5, `${what} ${feet} ${k}: ${q[k]} cm, usual ${usual[k]}`); } }
});

test('moving the core moves the wheel and nothing else: the core stays at the end of the hanger, and no part of a truck changes', { skip: !process.env.THREE_PATH && 'THREE_PATH is not set' }, async () => {
  const T = await import(process.env.THREE_PATH), { createBoard } = await import('../../site/v3/game/render/board.js');
  for (const s of ['none', 'single', 'double']) {
    const look = (core) => { const b = W.freshBuild(s); b.wheels.core = core; const all = createBoard(T); all.set(b, { deck: 1, wheels: 2, trucks: 3 }); all.group.updateMatrixWorld(true); const v = new T.Vector3(), trucks = [];
      all.group.traverse((o) => { if (!o.isMesh || (o.userData.part !== 'trucks' && o.userData.part !== 'bushings')) return; const p = o.geometry.attributes.position; for (let i = 0; i < p.count; i++) trucks.push(...v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld).toArray().map((q) => Math.round(q * 1e6))); });
      const z = (key) => all.measure(key).lines[0].map((p) => p.z * 1000), { hw } = W.facts(b); return { trucks, core: z('core'), wheel: z('wheelW'), track: hw.front.trackWidth * 1000, hw: { ...hw.front, trackWidth: 0 }, hanger: b.front.hanger / 2 }; };
    const mid = look(0); for (const core of [-100, -50, 50, 100]) { const q = look(core); assert.deepEqual(q.trucks, mid.trucks, `${s} ${core}: the truck as drawn`); assert.deepEqual(q.hw, mid.hw, `${s} ${core}: the truck as ridden`);
      near(Math.min(...q.core), q.hanger, 1.01, `${s} ${core}: the core at the hanger's end`); near((q.wheel[0] + q.wheel[1]) / 2, q.track / 2, 1e-3, `${s} ${core}: the wheel where the ride has it`); assert.ok(core > 0 ? q.track > mid.track : q.track < mid.track, 'offset stands wider'); }
  }
});
