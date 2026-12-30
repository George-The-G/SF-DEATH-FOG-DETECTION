/** The deck part of the gear test bench (tools/gear-lab): the shell against textbook answers, the deck against statics, the foot against friction on a flat deck. What is said of real decks takes longer: `node tools/gear-lab/decklab.mjs check`. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { shell, laminate, even } from '../../tools/gear-lab/shell.mjs';
import { deckOf, onTrucks, answer, under, feetAt, mountTilt, riseAt, lineAt } from '../../tools/gear-lab/deck.mjs';
import { footOn } from '../../tools/gear-lab/foot.mjs';
import { stance, leans, deckTable } from '../../tools/gear-lab/stance.mjs';
import { freshBuild, beyond } from '../../site/v3/game/skater/workshop.js';
import { truckPoints } from '../../site/v3/game/skater/truck_points.js';
import { read } from '../../tools/gear-lab/table.mjs';

const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} against ${b}`), even1 = (E, nu, t) => laminate([{ t, E1: E, E2: E, G: E / 2 / (1 + nu), nu }]);

test('shell: a rigid movement strains nothing, even a curved deck with a drop', () => {
  const on = onTrucks({ concave: 15, micro: 10, rocker: 8 }), d = deckOf({ concave: 15, micro: 10, rocker: 8 }), D = laminate(d.plies), s = shell({ along: even(-0.4, 0.4, 20), across: even(-1, 1, 6), surface: (x, v) => [x, v * 0.1, riseAt(d, x, v)], stiff: () => D });
  const rigid = s.energy(s.field(([x, y, z]) => [1 + 0.3 * z - 0.2 * y, 0.2 * x - 0.1 * z, 0.1 * y - 0.3 * x])), bent = s.energy(s.field(([x]) => [0, 0, x * x])); assert.ok(Math.abs(rigid) < 1e-6 * bent, `${rigid} against ${bent}`); assert.ok(on.mass > 1);
});

test('shell: a clamped strip bends, a free one twists, as the books say', () => {
  const L = 1, b = 0.2, t = 0.01, E = 1e10, nu = 0.3, D = even1(E, 0, t), s = shell({ along: even(0, L, 12), across: even(-b / 2, b / 2, 4), surface: (x, y) => [x, y, 0], stiff: () => D });
  for (const y of even(-b / 2, b / 2, 8)) { const q = s.spot(0, y); for (let k = 0; k < 3; k++) s.spring(s.moves(q, k), 1e12); s.spring(q.ids.map((n, m) => [3 * n + 2, q.Na[m]]), 1e10); }
  const f = new Float64Array(s.size); for (const y of even(-b / 2, b / 2, 40)) for (const [i, v] of s.moves(s.spot(L, y), 2)) f[i] -= (100 * v) / 41; const u = s.solve(f), end = s.spot(L, 0); near(s.moved(u, end)[2], -0.2, 0.0004, 'F L^3 / 3 E I'); near(s.turned(u, end)[1], 0.3, 0.001, 'F L^2 / 2 E I');
  const p = shell({ along: even(0, L, 12), across: even(-b / 2, b / 2, 4), surface: (x, y) => [x, y, 0], stiff: () => even1(E, nu, t) }), th = 0.1, w = p.energy(p.field(([x, y]) => [0, 0, th * x * y])); near(w / (th * th * L), (E / 2 / (1 + nu)) * b * t ** 3 / 3, 0.5, 'G b t^3 / 3');
});

test('shell: the Scordelis-Lo roof sinks 0.3006', () => {
  const R = 25, L = 50, ph = (40 * Math.PI) / 180, D = even1(4.32e8, 0, 0.25), s = shell({ along: even(0, L, 10), across: even(-ph, ph, 10), surface: (a, b) => [a, R * Math.sin(b), R * Math.cos(b)], stiff: () => D });
  for (const a of [0, L]) for (const b of even(-ph, ph, 60)) for (const k of [1, 2]) s.spring(s.moves(s.spot(a, b), k), 1e11); s.spring(s.moves(s.spot(L / 2, 0), 0), 1e6);
  const f = new Float64Array(s.size); s.each((q, w) => { for (const [i, v] of s.moves(q, 2)) f[i] -= 90 * w * v; }); near(s.moved(s.solve(f), s.spot(L / 2, ph))[2], -0.3006, 0.001, 'middle of the free edge');
});

test('laminate: cloth at 45 degrees twists hard, milling the bottom away takes stiffness', () => {
  const ply = (angle) => ({ t: 0.001, E1: 1e11, E2: 1e10, G: 4e9, nu: 0.3, angle }), a = laminate([ply(0)]), b = laminate([ply(Math.PI / 4)]), c = laminate([ply(Math.PI / 2)]); assert.ok(b[5][5] > 5 * a[5][5]); near(c[3][3], a[4][4], 1e-6 * a[4][4], 'turned a quarter'); assert.ok(laminate([ply(0)], 0.0004)[3][3] < a[3][3]);
});

test('deck: weight and lean arrive at the trucks whole, and work both ways alike', () => {
  const on = onTrucks({ concave: 14, flush: 4 }), xs = feetAt(on.d, 2, 1), a = answer(on, xs), r = under(on, a, xs, 900, 0.6);
  for (const q of a.turn) near(q.to[0] + q.to[1], 1, 1e-3, 'lean'); near(a.down[0].sink[1], a.down[1].sink[0], 1e-6 * a.down[0].sink[1], 'sinks at one foot from the other as the other way round'); near(r.front, (0.6 * xs[0] + 0.4 * xs[1] - on.plates[1].axle[0]) / (on.plates[0].axle[0] - on.plates[1].axle[0]), 1e-6, 'lever');
  assert.ok(r.sink.every((v) => v > 0.2 && v < 10) && r.steeper.every((v) => v > 0)); const twice = under(on, a, xs, 1800, 0.6); near(twice.sink[0], 2 * r.sink[0], 1e-9, 'in proportion');
  const fine = answer(onTrucks({ concave: 14, flush: 4 }, { fine: 2 }), xs); near(fine.down[0].sink[0] / a.down[0].sink[0], 1, 0.02, 'finer mesh, sink'); near(fine.torsion / a.torsion, 1, 0.03, 'finer mesh, twist');
  const mirror = answer(on, xs, { toes: 1 }); near(mirror.down[0].sink[0], a.down[0].sink[0], 1e-9, 'regular and goofy');
});

test('deck: nose, tail and axles sit where the page puts them', () => {
  for (const shape of ['none', 'single', 'double']) {
    const b = freshBuild(shape), on = onTrucks(b), { d } = on, past = beyond(b); near(d.inner * 2 / 0.0254, b.wb, 1e-9, 'wheelbase'); near(d.ends[0] - d.inner, past.nose / 1000, 1e-9, 'nose'); near(d.ends[1] - d.inner, past.tail / 1000, 1e-9, 'tail'); near(d.ends[0] + d.ends[1], b.length * 0.0254, 1e-6, 'length');
    ['front', 'rear'].forEach((e, k) => { const [out, down] = truckPoints(b[e]).axle; near(Math.abs(on.plates[k].axle[0]) - d.inner, out / 1000, 1e-9, `${e} axle out`); near(on.plates[k].axle[2], -down / 1000, 1e-9, `${e} axle down`); });
  }
  const s = deckOf(freshBuild('single')); assert.ok(s.ends[1] > s.ends[0] + 0.05, 'a single kick has the longer tail'); near(onTrucks({ reach: [30, 40] }).plates[1].axle[0], -deckOf({}).inner - 0.04, 1e-9, 'reach given by hand');
});

test('deck: shape and height are what the settings say', () => {
  const d = deckOf({ concave: 12, micro: 10, rocker: 5 }); near(lineAt(d, 0), -0.015, 1e-4, 'middle'); near(lineAt(d, d.at), 0, 1e-6, 'mount'); near(riseAt(d, 0, 1) - riseAt(d, 0, 0), 0.012, 1e-6, 'rail'); near(mountTilt(d), 0, 1e-6, 'level mounts'); near(mountTilt(deckOf({ rocker: 10, tilt: 1 })), 0.02 / d.at, 0.002, 'mounts along the curve');
  const cut = deckOf({ mount: [2, 0] }), a2 = onTrucks({ mount: [2, 0] }).plates, a0 = onTrucks({}).plates; near(mountTilt(cut, 0), Math.PI / 90, 1e-9, 'front mount'); near(mountTilt(cut, 1), 0, 1e-9, 'rear mount'); assert.ok(a2[0].axle[0] > a0[0].axle[0] + 0.001 && a2[1].axle[0] === a0[1].axle[0], 'its truck turns with it');
  const high = (b) => stance({ length: 34, wb: 21, ...b }, { feet: false }).heights[0]; near(high({}) - high({ flush: 5 }), 5, 0.4, 'flush'); assert.ok(high({}) - high({ micro: 8, footF: 4 }) > 5);
  const soft = stance({ layup: 'maple7' }, { feet: false }).a, stiff = stance({ layup: 'race' }, { feet: false }).a, apart = (a) => { const [f, r] = leans(a, [20, 0], 100, 100); return f - r; }; assert.ok(apart(soft) > 3 * apart(stiff), 'a soft deck lets the trucks lean apart'); near(leans(stiff, [20, 0], 100, 100).reduce((n, v) => n + 100 * v, 0), 20, 0.05, 'the bushings carry it all');
});

test('foot: a flat deck holds what the grip tape does, concave more the way he presses', () => {
  const flat = deckOf({ concave: 0 }), bowl = deckOf({ concave: 14 }), at = (d, k) => footOn(d, feetAt(d, 2, 1)[k], k, { mu: 1 }), f = at(flat, 1), g = at(bowl, 1), mu = (445 / 400) ** -0.04;
  for (const [x, y] of [[0, 1], [0, -1], [1, 0]]) near(f.carry(x, y).hold, mu, 0.01, 'friction'); assert.ok(g.carry(0, -1, { cy: -0.06 }).hold > 1.1 * mu); assert.ok(g.carry(0, 1, { cy: -0.06 }).hold < mu, 'and less the other way'); assert.equal(f.carry(0, 1, { cy: 0.2 }), null);
  for (const cy of [0, -0.05]) for (const bed of [1.5e7, 6e7]) near(footOn(flat, 0.2, 0, { mu: 1, bed }).carry(0, -1, { cy }).hold, mu, 0.01, 'how soft the sole is does not change the limit'); assert.ok(g.carry(0, 1).hold > 1.05 * mu && g.carry(0, 1).slip > 2 * f.carry(0, 1).slip, 'concave holds more in the end, after more movement');
  assert.ok(f.reach(-1) > 0.07 && f.reach(-1) < 0.142); const wide = footOn(flat, 0.2, 1, { toes: 1, mu: 1 }); near(wide.carry(0, 1, { cy: 0.05 }).hold, f.carry(0, -1, { cy: -0.05 }).hold, 0.01, 'mirrored');
});

test('deck table: reads back what the model says', () => {
  const b = { concave: 12, stiff: 40 }, t = JSON.parse(JSON.stringify(deckTable(b, { front: [0, 4], back: [1] }))), on = onTrucks(b), a = answer(on, feetAt(on.d, 4, 1)); near(read(t, 'sinkFF')(4, 1), a.down[0].sink[0] * 1e6, 1e-3, 'sink'); near(read(t, 'leanF')(4, 1), a.turn[0].to[0], 1e-4, 'lean'); assert.equal(t.made.torsion, Math.round(a.torsion));
  const made = (front) => deckTable({ ...freshBuild('single'), ...front }, { front: [2], back: [1] }).made, own = freshBuild('single'), other = made({ front: { ...own.front, riser: own.front.riser + 4 } }); assert.ok(other.height[0] > made({}).height[0] + 5 && other.height[1] === made({}).height[1], 'a table says which trucks it was made with'); assert.equal(made({}).reach.length, 2);
});
