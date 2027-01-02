/* Wheels that wear down (site/v3/game/skater/wheel_wear.js): what is left of one at each depth, what wears it, flat spots and how they stay, the bare core, and who keeps the mm (open/garage.js). */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as W from '../../site/v3/game/skater/workshop.js';
import { mountBoard, wornWheel, PRESETS, compileWheel } from '../../site/v3/game/skater/hardware.js';
import { WALL, sectionOf, profileOf, deepest, kindOf, outline, lowered, loadOn, STRIP, EACH, IN, OUT, DEPTH, STOPPED, TURN, flatsOf, FLATS, wearWheel, THANE, slidShare } from '../../site/v3/game/skater/wheel_wear.js';
import { urethaneMu } from '../../site/v3/game/skater/board_sim.js';
import { WORN_AT } from '../../site/v3/game/skater/warm_wheels.js';
import { createGarage } from '../../site/v3/game/open/garage.js';
import { BTN } from '../../site/v3/game/core/const.js';
import { newThumb } from '../../site/v3/game/ui/hand.js';
import { mount } from '../../site/v3/game/open/rides.js';

const MM = 0.001, made = (o = {}, worn = {}) => { const b = W.freshBuild('single'); Object.assign(b.wheels, o); for (const q of b.worn) Object.assign(q, worn); return b; };
/** One slide from v m/s, begun after 0.4 s and held to 2.6 s. back: the thumb pulls down as well, which brings the board nearly square. */
function slide(b, { v = 14, side = 1, back = false } = {}) {
  const bs = b.sim.s, th = newThumb(), f = v / Math.max(1, bs.speed); bs.vx *= f; bs.vz *= f; bs.speed = v; th.stance = 1; th.size(390, 844, 590, 1); th.down(1, 195, 690, 0); let peak = 0, stopped = 0;
  for (let k = 1; k < 260; k++) {
    const t = k * 1000 / 60, out = Math.min(1, Math.max(0, (t - 400) / 90)); if (t < 2600) th.move(1, 195 + side * 100 * out, 690 + (back ? 60 : 0) * out, t); else if (t < 2620) th.up(1, t);
    th.feel(b.s.air > 0, b.s.on); const i = th.read(t); b.step({ steer: i.steer, thr: i.thr, btn: i.btn, intent: th.intent(t, bs.speed) }, {}, () => {});
    peak = Math.max(peak, Math.abs(bs.slide) * 180 / Math.PI); if ([0, 1, 2, 3].some((j) => b.sim.board.used[WORN_AT + j * EACH + STOPPED])) stopped++;
  }
  return { peak, stopped: stopped / 60 };
}
const at = (build, v = 14) => mount({ build, lb: 200 }, 0.07, v), off = (q, k) => q[k] + W.STRIP_KEYS.slice(k === 'in' ? 0 : 6, k === 'in' ? 6 : 12).reduce((n, i) => n + q[i], 0) / 6, // mm gone on the inner or the outer half
  total = (b, k) => b.sim.board.worn.reduce((n, q) => n + (k === 'flat' ? q.flat : off(q, k)), 0);

test('round lips wear into a wider contact, then a sharp, undercut edge on an ever smaller wheel, then the core', () => {
  const b = made({ lip: 'round', ...W.lipped({ patch: 44, lip: 'round' }) }), S = sectionOf(b.wheels), P = (mm) => profileOf(S, mm * MM, mm * MM), most = deepest(S) / MM, wide = [0, 2, 4, 6, 8].map((d) => P(d).wide);
  for (let i = 1; i < 4; i++) assert.ok(wide[i] > wide[i - 1], `wider at step ${i}`); assert.ok(P(0).wide / MM > 43 && P(0).thin === 0);
  const late = P(most - 6); assert.ok(late.wide < P(9).wide && late.radius < P(9).radius, 'narrower again past the lips'); assert.equal(P(12).lipR, 0); assert.ok(P(12).thin > 0.1); assert.equal(P(most).core, 1);
  const kinds = [0, 3, 11, S.R / MM - S.rc / MM - 3, S.R / MM - S.rc / MM - 0.8, most].map((d) => kindOf(S, P(d))); assert.deepEqual(kinds, ['new', 'lips', 'sharp', 'thin', 'core', 'cored']);
  const spec = W.specOf(b), grip = (mm) => wornWheel(mountBoard(spec).spec, mm * MM, mm * MM); const lippy = grip(11), fresh = grip(0); assert.ok(Math.abs(lippy.muPeak / fresh.muPeak - 1) < 0.08 && lippy.muSlideBase > fresh.muSlideBase && lippy.muSlideBase < 1.15 * fresh.muSlideBase, 'lippy: holds a little more in a slide, as solved (tools/gear-lab/lips_lab.mjs worn)'); assert.ok(grip(most).muPeak < 0.5 * grip(0).muPeak && grip(most).muSlideBase < 0.6 * grip(0).muSlideBase, 'cored: hardly any');
  for (const mm of [0, 5, 12, most]) for (const [r, x] of outline(S, mm * MM, mm * MM)) assert.ok(r <= S.R / MM - Math.min(mm, most) + 1e-6 && Math.abs(x) <= S.half / MM + 1e-9 && r > 0);
});

test('slides wear the wheels, carving hardly does, softer urethane goes sooner, and the mm carry over into the next run', () => {
  const b = at(made()), soft = at(made({ duro: 74 })), carve = at(made()); for (let i = 0; i < 2; i++) { slide(b, { side: i ? -1 : 1 }); slide(soft, { side: i ? -1 : 1 }); } for (let k = 0; k < 520; k++) carve.step({ steer: Math.round(50 * Math.sin(k / 40)), thr: 0, btn: 0 }, {}, () => {});
  const all = total(b, 'in') + total(b, 'out'); assert.ok(all / 8 > 0.05 && all / 8 < 1, `${all / 8} mm`); assert.ok(total(soft, 'in') > 1.05 * total(b, 'in')); assert.ok(total(carve, 'in') + total(carve, 'out') < 0.2 * all);
  const worn = b.sim.board.worn, heat = b.sim.board.used[0]; b.place(0, 0, 0, 10); assert.deepEqual(b.sim.board.worn, worn); assert.equal(b.sim.board.used[0], heat, 'and as warm');
});

test('near 90 degrees the wheels stop and get flat spots; with a flat they stop at an angle at which round ones roll', () => {
  const round = at(made()), r1 = slide(round); assert.equal(r1.stopped, 0, 'an ordinary slide'); assert.equal(total(round, 'flat'), 0);
  const square = at(made()), r2 = slide(square, { back: true }); assert.ok(r2.peak > 70, `${r2.peak}`); assert.ok(r2.stopped > 0.5); assert.ok(total(square, 'flat') > 0.3, `${total(square, 'flat')}`);
  const flat = at(made({}, { flat: 2 }), 11), r3 = slide(flat, { v: 11 }), same = at(made(), 11), r4 = slide(same, { v: 11 }); assert.ok(r3.stopped > 0.5 && r4.stopped === 0, `${r3.stopped} ${r4.stopped}`); assert.ok(r3.peak < 65); assert.ok(total(flat, 'flat') > 8, 'and get flatter');
});

test('a flat goes only as the rest of the wheel comes down to it, and lets the axle down once each turn', () => {
  const b = at(made({}, { flat: 0.3 }), 18), was = b.sim.board.worn; slide(b, { v: 18 }); const now = b.sim.board.worn;
  for (let i = 0; i < 4; i++) { const gone = (off(now[i], 'in') + off(now[i], 'out')) / 2, less = was[i].flat - now[i].flat; assert.ok(gone > 0.01); assert.ok(less > 0.5 * gone && less < 2 * gone || now[i].flat === 0, `wheel ${i}: ${less} of ${gone}`); }
  const f = 1 * MM, r = 36 * MM, n = 4000, one = Array.from({ length: n }, (_, k) => lowered([[f, 0]], r, -Math.PI + k * 2 * Math.PI / n, 2 * Math.PI / n)); const mean = one.reduce((p, v) => p + v, 0) / n; assert.ok(Math.max(...one) > 0.99 * f && Math.min(...one) === 0); assert.ok(Math.abs(mean - lowered([[f, 0]], r, 0.3, 2 * Math.PI)) < 1e-7);
  const smooth = at(made(), 12), lumpy = at(made({}, { flat: 2 }), 12); for (let k = 0; k < 600; k++) for (const q of [smooth, lumpy]) q.step({ steer: 0, thr: 0, btn: 0 }, {}, () => {}); assert.ok(lumpy.s.speed < smooth.s.speed, 'and rolls slower');
});

test('cored wheels hardly slow him and still ride in whole numbers; one side can be worn more than the other', () => {
  const S = sectionOf(made().wheels), most = deepest(S) / MM, lost = (o) => { const b = at(made({}, o)); slide(b); assert.ok([b.s.x, b.s.z, b.s.speed].every(Number.isFinite)); return b.s.speed; }; assert.ok(lost({ in: most, out: most }) > lost({}) + 1);
  const b = at(made()); for (const i of [0, 2]) b.sim.board.used[WORN_AT + i * EACH + IN] = b.sim.board.used[WORN_AT + i * EACH + OUT] = 6 * MM; const w = b.sim.board.wheels; assert.ok(w[0].radius < w[1].radius - 5 * MM); slide(b); assert.ok(Number.isFinite(b.s.speed));
});

test('a ride saved half way goes on to the last digit, flats and all; the board\'s numbers and what it says it wears agree', () => {
  const b = at(made({}, { in: 3, out: 2, flat: 1 })); slide(b, { back: true }); const kept = b.save(), on = at(made()); on.load(kept); assert.equal(on.hash(), b.hash()); slide(b); slide(on); assert.equal(on.hash(), b.hash());
  const again = at({ ...made(), worn: b.wear.worn }); assert.ok(again.sim.board.worn.every((q, i) => Math.abs(q.in - b.wear.worn[i].in) < 1e-9)); assert.ok(W.soundOwn(JSON.parse(JSON.stringify(again.own))));
});

test('the lip that leads goes first: which way he slides cones the wheels; a core nearer the board wears the inner side first; what is worn no longer carries', () => {
  const go = (sides, core) => { const b = at(made(core)); for (let i = 0; i < 12; i++) slide(b, { side: sides[i % 2] }); return b.sim.board.worn.map((q) => off(q, 'out') - off(q, 'in')); }, one = go([1, 1]), other = go([-1, -1]), both = go([1, -1]); // + the outer side is worn more
  for (let i = 0; i < 4; i++) { const way = i & 1 ? -1 : 1; assert.ok(way * (one[i] - other[i]) > 0.2, `wheel ${i} leads with the other lip: ${one[i]} ${other[i]}`); assert.ok(both[i] > Math.min(one[i], other[i]) && both[i] < Math.max(one[i], other[i]), `wheel ${i}: ${both[i]}`); }
  const mean = (l) => l.reduce((n, v) => n + v, 0) / 4; assert.ok(mean(both) < mean(go([1, -1], { core: 0 })) - 0.05, 'core in the middle: evener');
  const S = sectionOf(made().wheels), used = new Float64Array(EACH), share = new Float64Array(12), lead = (mm) => { used[STRIP] = used[STRIP + 1] = mm * MM; loadOn(S, used, 0, 80, 250, -0.9, 0, share); return share[0] + share[1]; }; const fresh = lead(0); assert.ok(lead(1) < fresh, `${fresh} ${lead(1)}`); assert.ok(Math.abs(share.reduce((n, v) => n + v, 0) - 1) < 1e-9);
});

test('every kind of lip one can pick has a side wall of its own', () => { for (const [lip] of W.WHEELS.find((f) => f.key === 'lip').list) assert.ok(WALL[lip] > 0, lip); assert.equal(sectionOf(made({ lip: 'thin_square' }).wheels).wall, WALL.thin_square); });

test('a wheel can have several flats: one that stops away from a flat starts another, near it the same one goes deeper; each keeps its place in a ride and on the board', () => {
  const S = sectionOf(made().wheels), p = profileOf(S, 0, 0), used = new Float64Array(EACH), stop = (turn, o = {}) => { used[TURN] = turn; used[STOPPED] = 0; for (let k = 0; k < 60; k++) wearWheel(used, 0, S, p, { rub: 3000, share: new Float64Array(12).fill(1 / 12), slides: true, mu: 0.5, roll: 0.01, v: 10, n: 230, mass: 0.15, warm: 0, duro: 78, fine: 0, h: 1 / 240, ...o }); used[STOPPED] = 0; };
  stop(0.5); stop(2.5); stop(-2); let L = flatsOf(used, 0); assert.deepEqual(L.map((f) => f[1]).sort((a, b) => a - b), [-2, 0.5, 2.5]); assert.ok(L.every(([f]) => f > 0.01 * MM)); const was = L.find((f) => f[1] === 2.5)[0];
  stop(2.55); L = flatsOf(used, 0); assert.equal(L.length, 3); assert.ok(L[0][0] > 1.8 * was && L[0][1] === 2.5, 'settles on the one it has');
  for (const a of [-1, 1.5, 3.1]) stop(a); assert.equal(flatsOf(used, 0).length, FLATS, 'no more than it has room for');
  const b = at(made({}, { flat: 1.5, flat2: 0.8, at2: 120, flat3: 0.5, at3: -100 })), f = b.sim.board.flats[1]; assert.equal(f.length, 3); assert.ok(Math.abs(f[1][1] - 120 * Math.PI / 180) < 1e-9); slide(b); const on = at(made()); on.load(b.save()); assert.deepEqual(on.sim.board.flats, b.sim.board.flats);
  const again = at({ ...made(), worn: b.wear.worn }); b.sim.board.worn.forEach((q, i) => W.FLAT_KEYS.forEach((k) => assert.ok(Math.abs(q[k] - again.sim.board.worn[i][k]) < 1e-6, k))); assert.equal(W.flatsIn(b.sim.board.worn[0]).length, 3);
});

test('ready-made boards do not wear', () => { for (const p in PRESETS) { const b = mount({ preset: p }, 0.07, 14); slide(b); assert.equal(b.wear, null); assert.equal(b.s.rolls, null); assert.ok([...b.sim.board.used].every((v) => v === 0)); } });

test('the garage keeps the wear with the wheels it happened to, and puts on new ones', () => {
  const g = createGarage(null); g.begin('single'); g.save(); g.begin('double'); g.save(); assert.notEqual(g.boards[0].sets, g.boards[1].sets); g.ride('b1');
  const b = mount({ build: g.riding, lb: 200 }, 0.07, 14); slide(b); const gone = off(b.wear.worn[0], 'in'); assert.ok(gone > 0); assert.ok(g.wear(b.wear)); assert.ok(!g.wear(b.wear), 'no news the second time'); assert.ok(Math.abs(off(g.boards[0].worn[0], 'in') - gone) < 1e-3); assert.equal(off(g.boards[1].worn[0], 'in'), 0);
  const key = b.boardKey, heat = b.sim.board.used[0]; b.setPreset(null, g.own); assert.equal(b.boardKey, key); assert.equal(b.sim.board.used[0], heat, 'the board he is on already is not mounted anew');
  g.tune('b1'); assert.ok(!g.dirty, 'wear is no change of his'); g.reshoe(); assert.equal(off(g.boards[0].worn[0], 'in'), 0); assert.ok(!g.wear(b.wear), 'the old wheels are gone'); b.setPreset(null, g.own); assert.equal(off(b.wear.worn[0], 'in'), 0); assert.notEqual(b.boardKey, key);
  slide(b); g.wear(b.wear); const deck = W.cleanBuild(g.bench.build); deck.flush = 3; g.put(deck); assert.ok(off(g.bench.build.worn[0], 'in') > 0, 'another deck, the same wheels'); const wheels = W.cleanBuild(g.bench.build); wheels.wheels.duro += 3; g.put(wheels); assert.equal(off(g.bench.build.worn[0], 'in'), 0, 'other wheels are new'); g.back(); assert.ok(off(g.bench.build.worn[0], 'in') > 0);
  const on = createGarage(JSON.parse(JSON.stringify(g.data))); assert.deepEqual(on.boards.map((q) => q.worn), g.boards.map((q) => q.worn)); const old = JSON.parse(JSON.stringify(g.data)); old.bench = null; for (const q of old.boards) { delete q.sets; delete q.worn; } const all = createGarage(old).boards; assert.equal(new Set(all.map((q) => q.sets)).size, 2); assert.equal(all[0].worn[0].in, 0);
});

test('Reset keeps the wear and the flats; so does another deck or truck; other wheels are new ones', () => {
  const g = createGarage(null, () => {}); g.begin('single'); g.save(); const id = g.boards[0].id; g.ride(id);
  const b = mount(g.own, 0.07, 14); for (let n = 0; n < 3; n++) { slide(b, { back: true, side: n % 2 ? -1 : 1 }); }
  const mm = () => b.wear.worn.map((q) => [off(q, 'in'), off(q, 'out'), q.flat, q.skin]), close = (a, c, why) => a.forEach((q, i) => q.forEach((v, k) => assert.ok(Math.abs(v - c[i][k]) < 1e-3, `${why}: wheel ${i}, ${k}`)));
  const was = mm(); assert.ok(was.some((q) => q[0] > 0) && was.some((q) => q[2] > 0), 'worn, with a flat');
  const heat = () => [...b.sim.board.used.slice(0, 4)], warm = heat(); assert.ok(warm.some((v) => v > 0.1));
  b.place(0, 0, 0, 0); close(mm(), was, 'Reset'); assert.deepEqual(heat(), warm);
  const next = (change) => { g.wear(b.wear); g.tune(id); const q = JSON.parse(JSON.stringify(g.bench.build)); change(q); g.put(q); g.save(); g.ride(id); b.setPreset(null, g.own); };
  next((q) => { q.width += 0.25; }); close(mm(), was, 'another deck');
  next((q) => { q.front.angle -= 2; }); close(mm(), was, 'another truck'); assert.deepEqual(heat(), warm, 'as warm on the new board');
  next((q) => { q.wheels.duro += 3; }); assert.ok(mm().flat().every((v) => v === 0), 'other wheels: new'); assert.ok(heat().every((v) => v === 0), 'and cold');
});

test('close to the core every mm less holds less and lets go sooner, until it is worse than a new wheel; as good as new before that', () => {
  const b = made({ lip: 'round', ...W.lipped({ patch: 44, lip: 'round' }) }), S = sectionOf(b.wheels), ring = (S.R - S.rc) / MM, spec = mountBoard(W.specOf(b)).spec, left = (mm) => wornWheel(spec, (ring - mm) * MM, (ring - mm) * MM), fresh = left(ring);
  const row = [6, 5, 4, 3, 2, 1, 0].map(left); for (let i = 1; i < row.length; i++) for (const k of ['muPeak', 'muSlideBase', 'alphaPeakRad']) assert.ok(row[i][k] < row[i - 1][k], `${k} at step ${i}`);
  assert.ok(left(8).muSlideBase > fresh.muSlideBase, 'lippy still holds'); assert.ok(left(2).muSlideBase < fresh.muSlideBase && left(2).muPeak < 0.85 * fresh.muPeak, '2 mm: icier than new');
  const ride = (mm) => { const c = made({ lip: 'round', ...W.lipped({ patch: 44, lip: 'round' }) }, { in: ring - mm, out: ring - mm }), r = at(c); slide(r); return r.sim.s.speed; }; assert.ok(ride(1.5) > ride(8) + 2, 'a slide slows him less');
});

test('a road leaves its grain in the wheels: fine ones nearly smooth, broken ones coarse, the newest wear counts, and it stays with the board', async () => {
  const { street } = await import('../../site/v3/animations/street.js'), { createBody } = await import('../../site/v3/game/skater/player2.js');
  const on = (kind, build = made()) => { const b = createBody(street(kind, 0.05)); b.setPreset(null, { build, lb: 200 }); b.place(0, 0, 0, 14); b.s.stance = 1; return b; }, grit = (b) => b.wear.worn.reduce((n, q) => n + q.grit, 0) / 4;
  const good = on('good'), bad = on('bad'); assert.equal(grit(good), 0); for (let n = 0; n < 3; n++) { slide(good); slide(bad); } assert.ok(grit(good) > 0.05 && grit(good) < 0.23, `${grit(good)}`); assert.ok(grit(bad) > 2 * grit(good), `${grit(bad)}`);
  const was = grit(bad), next = on('good', { ...made(), worn: bad.wear.worn }); assert.ok(Math.abs(grit(next) - was) < 1e-3); for (let n = 0; n < 6; n++) slide(next); assert.ok(grit(next) < was - 0.05, 'a fine road smooths it again');
});

test('boards kept before sets had numbers: the one on the bench never wears a saved one, unless they still share wheels', () => {
  const old = (o = {}) => { const b = made(o); delete b.sets; delete b.worn; return b; }, worn = (n) => W.newWheels().map((q) => ({ ...q, in: n, out: n }));
  const load = (bench) => createGarage(JSON.parse(JSON.stringify({ boards: [{ id: 'b1', ...old() }, { id: 'b2', ...old() }], on: 'bench', bench }))), rides = (g) => g.wear({ set: g.riding.sets, worn: worn(4) });
  for (const [name, bench, shares] of [['a new one', { build: old(), of: null, was: old() }, false], ['a copy with other wheels', { build: old({ duro: 84 }), of: 'b1', was: old() }, false], ['a copy with the same wheels', { build: old(), of: 'b1', was: old() }, true]]) {
    const g = load(bench); assert.notEqual(g.boards[0].sets, g.boards[1].sets); rides(g); assert.equal(g.bench.build.worn[0].in, 4, name); assert.deepEqual(g.boards.map((b) => b.worn[0].in), [shares ? 4 : 0, 0], name); assert.equal(g.bench.was.worn[0].in, bench.of && !shares ? 0 : 4, name);
    const again = createGarage(JSON.parse(JSON.stringify(g.data))); assert.deepEqual([...again.boards, again.bench.build, again.bench.was].map((b) => b.sets), [...g.boards, g.bench.build, g.bench.was].map((b) => b.sets), `${name}: the numbers stay`);
  }
});

test('urethane is counted once: nothing is left on the road while the board is in the air or he is off it', () => {
  const b = at(made()); slide(b); const sum = () => b.s.rolls.shed.reduce((n, v) => n + v, 0), was = sum(); assert.ok(was > 0);
  b.sim.board.shed.fill(1e-9); b.place(0, 0, 0, 0); const now = sum(); for (let k = 0; k < 30; k++) b.step({ steer: 0, thr: 0, btn: 0 }, {}, () => {}); assert.ok(sum() - now < 1e-12, 'standing with a foot down');
  let last = sum(), up = 0; const j = at(made()); slide(j, { v: 14 }); last = j.s.rolls.shed[0];
  for (let k = 0; k < 90; k++) { const before = [...j.sim.board.used], s0 = j.s.rolls.shed.reduce((n, v) => n + v, 0); j.step({ steer: 0, thr: 0, btn: k === 5 ? BTN.JUMP : 0 }, {}, () => {}); const wore = j.sim.board.used.some((v, i) => i >= WORN_AT && ((i - WORN_AT) % EACH < 3 || (i - WORN_AT) % EACH > 5) && v !== before[i]); if (!wore) { up++; assert.equal(j.s.rolls.shed.reduce((n, v) => n + v, 0), s0, `tick ${k}`); } } assert.ok(up > 0 && last > 0);
});

/** Runs f with the review's changes (docs/game/URETHANE.md) off but for those given: what the ride was before them. */
const only = (o, f) => { const was = { ...THANE }; try { return f(Object.assign(THANE, { scrub: 0, fresh: 0, holds: 0 }, o)); } finally { Object.assign(THANE, was); } };
test('a carve he grips: with scrub it leaves no line and hardly wears, a slide leaves and wears as before', () => {
  assert.deepEqual(THANE, { scrub: 1, fresh: 0, holds: 1 }, 'as George chose, 2027-01-02'); assert.ok(slidShare(0.6) < 0.06 && slidShare(1) < 0.15 && slidShare(6) === 1); let was = 0; for (let u = 0.1; u < 8; u += 0.1) { assert.ok(slidShare(u) >= was); was = slidShare(u); }
  const carve = () => { const b = at(made(), 11); let most = 0; for (let k = 0; k < 180; k++) { b.step({ steer: 90, thr: 0, btn: 0 }, {}, () => {}); const s = b.sim.s; most = Math.max(most, s.uFL, s.uFR, s.uRL, s.uRR); } assert.ok(most > 0.4 && most < 1, `${most}`); return b.s.rolls.shed.reduce((n, v) => n + v, 0); };
  const thrown = () => { const b = at(made()); slide(b); return b.s.rolls.shed.reduce((n, v) => n + v, 0); }, a = only({}, () => [carve(), thrown()]), b = only({ scrub: 1 }, () => [carve(), thrown()]);
  assert.ok(b[0] < 0.15 * a[0], `${b[0] / a[0]}`); assert.ok(b[1] > 0.9 * a[1] && b[1] <= a[1], `${b[1] / a[1]}`);
});
test('the hook: what a slide does to the surface is rolled out, so the wheels pull harder as they grip again', () => {
  const hook = (side) => { const b = at(made()), bs = b.sim.s; let out = false, most = 0; const th = newThumb(); th.stance = 1; th.size(390, 844, 590, 1); th.down(1, 195, 690, 0);
    for (let k = 1; k < 190; k++) { const t = k * 1000 / 60, f = Math.min(1, Math.max(0, (t - 400) / 90)) * Math.max(0, Math.min(1, 1 - (t - 1500) / 200)); th.feel(false, b.s.on); th.move(1, 195 + side * 100 * f, 690, t); const i = th.read(t); b.step({ steer: i.steer, thr: i.thr, btn: i.btn, intent: th.intent(t, bs.speed) }, {}, () => {}); if (Math.abs(bs.slide) > 0.6) out = true; if (out && t > 1500 && Math.abs(bs.slide) < 0.4) most = Math.max(most, Math.abs(bs.latA)); } assert.ok(out); return most; };
  const both = () => hook(1) + hook(-1), was = only({}, both), now = only({ fresh: 1 }, both), holds = only({ fresh: 1, holds: 1 }, both); assert.ok(now > 1.02 * was, `${now / was}`); assert.ok(holds > 1.06 * was, `${holds / was}`);
});

test('past its limit a wheel holds on as the gear bench solves it: longer when slow or heavily loaded, and with less grip far across', () => {
  const w = compileWheel({ diameter: 0.072, contactPatch: 0.044, duroA: 78, rebound: 0.7 }), none = { limit: 0, slide: 0 }, mu = (deg, v, n = 233, f = none) => urethaneMu(w, deg * Math.PI / 180, v, n, n, 0, 0, 0, f);
  const before = only({}, () => mu(20, 10)); only({ holds: 1 }, () => {
    for (const [v, deg, bench] of [[5, 13, 1.1], [5, 24, 1.11], [5, 36, 1.03], [5, 60, 0.63], [11, 13, 1.09], [11, 24, 1.0], [11, 36, 0.65], [11, 60, 0.46], [16, 13, 1.05], [16, 24, 0.88], [16, 45, 0.45]]) assert.ok(Math.abs(mu(deg, v) - bench) < 0.12, `${v} m/s ${deg}: ${mu(deg, v)} ${bench}`);
    assert.ok(mu(20, 10) > before + 0.2 && mu(25, 10, 400) > mu(25, 10, 120) && mu(80, 10) < mu(50, 10)); assert.equal(mu(20, 10, 233, null), urethaneMu(w, 20 * Math.PI / 180, 10, 233, 233), 'ready-made boards: untouched');
  });
  let was = 9; only({ holds: 1 }, () => { for (let a = 16; a < 88; a += 2) { const m = mu(a, 10); assert.ok(m <= was + 1e-3, `${a}: ${m} ${was}`); was = m; } }); // it never grips again further out
});

const T = await import(process.env.THREE_PATH || 'three').catch(() => null);
test('the sanded surface covers the whole running surface, also when one edge is worn past its lip and the other is not', { skip: T ? false : 'three is not installed (set THREE_PATH to three.module.js)' }, async () => {
  const { createBoard } = await import('../../site/v3/game/render/board.js'), board = createBoard(T);
  for (const [a, b] of [[9, 7], [9, 8], [7, 9], [2, 2], [12, 3], [32, 9]]) {
    const wide = []; board.set(made({ lip: 'round', ...W.lipped({ patch: 44, lip: 'round' }) }, { in: a, out: b, grit: 0.9 }), { deck: 0xc98d4f, wheels: 0xffffff, trucks: 0x9aa0a8 }); board.group.updateMatrixWorld(true);
    board.group.traverse((o) => { if (o.isMesh && o.material.bumpMap) { const s = new T.Box3().setFromObject(o).getSize(new T.Vector3()); wide.push(s.z * 1000); } }); assert.equal(wide.length, 4); for (const w of wide) assert.ok(w > 40, `${a}/${b}: ${w} mm`);
  }
});
