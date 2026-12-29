// Gear bench: speed wobble (tools/gear-lab/wobble.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { boardOf, GRID } from '../../tools/gear-lab/board.mjs';
import { truckTables, rider, wheelsOver, answer } from '../../tools/gear-lab/board_time.mjs';
import { eig, terms, linear, modes, worst, onset, shape, backwards, holdsUpFrom, wobbleOf, grows, best, habit, onsetWith, slowest } from '../../tools/gear-lab/wobble.mjs';
import { freshBuild } from '../../site/v3/game/skater/workshop.js';

const D = Math.PI / 180, G = 9.81, near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} against ${b}`);
const b = boardOf(freshBuild('none')), p = wobbleOf(b), tense = (q, k, damp = q.ankle.damp) => ({ ...q, ankle: { stiff: k * q.rider.kg * G * q.rider.high, damp } }), stiffer = (q, k) => ({ ...q, stiffAt: (V) => q.stiffAt(V).map((c) => k * c) });

test('eigenvalues: known ones, and the sums of their powers are the matrix\'s traces', () => {
  const e = eig([[-3, 2], [-2, -3]]).sort((x, y) => x[1] - y[1]); near(e[0][0], -3, 1e-12, 're'); near(e[0][1], -2, 1e-12, 'im'); near(e[1][1], 2, 1e-12, 'im');
  let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647 - 0.5, n = 9, A = Array.from({ length: n }, () => Array.from({ length: n }, rnd)), ev = eig(A), mul = (X, Y) => X.map((r) => Y[0].map((_, j) => r.reduce((t, v, k) => t + v * Y[k][j], 0))), tr = (X) => X.reduce((t, r, i) => t + r[i], 0), A2 = mul(A, A), A3 = mul(A2, A);
  const pw = (z, k) => { let o = [1, 0]; for (let i = 0; i < k; i++) o = [o[0] * z[0] - o[1] * z[1], o[0] * z[1] + o[1] * z[0]]; return o; }; assert.equal(ev.length, n);
  [[A, 1], [A2, 2], [A3, 3]].forEach(([X, k]) => { const sum = ev.reduce((t, z) => { const q = pw(z, k); return [t[0] + q[0], t[1] + q[1]]; }, [0, 0]); near(sum[0], tr(X), 1e-9, `trace of the power ${k}`); near(sum[1], 0, 1e-9, 'no imaginary part left over'); });
});

// A rider stiff on his board on wheels that do not slip: the lean obeys one equation (Hubbard 1979; Kremnev and Kuleshov 2008).
const book = (kf, kr) => { const m = 80, h = 0.9, I = 10, L = 0.5, c = 0.3, K = 300; return { m, h, I, L, c, K, kf, kr, p: { kg: m, yaw: 0.5, a: L - c, c, rider: { kg: m, high: h, x: 0, turn: I }, deck: { sum: 0, cross: 0, turn: 0.02 }, ends: [{ turn: kf, give: 0, spring: K / 2, bush: 0, tips: 0, arm: 0, x: L - c, kg: 0 }, { turn: kr, give: 0, spring: K / 2, bush: 0, tips: 0, arm: 0, x: -c, kg: 0 }], ankle: { stiff: 3e6, damp: 300 }, relax: 1e-4, stiffAt: () => [3e7, 3e7] } }; };
test('a rider stiff on his board, wheels that do not slip: the textbook\'s swing and damping', () => {
  const t = book(0.6, 0.3), kappa = (t.kf + t.kr) / t.L;
  for (const V of [2, 5, 10]) { const a2 = t.I + t.m * t.h * t.h, a1 = t.m * t.h * V * (t.c * kappa - t.kr), a0 = t.K + t.m * t.h * V * V * kappa - t.m * G * t.h, re = -a1 / 2 / a2, im = Math.sqrt(4 * a2 * a0 - a1 * a1) / 2 / a2, got = modes(t.p, V, { hz: 1 }).filter((q) => q.per != null && q.hz < 10)[0]; near(got.re / re, 1, 0.003, `damping at ${V} m/s`); near(got.im / im, 1, 0.003, `swing at ${V} m/s`); }
  assert.equal(onset(t.p, { hz: 1, to: 30 }), null, 'his weight ahead of where the trucks\' steering balances: it never shakes');
  const back = book(0.3, 0.6); assert.ok(onset(back.p, { hz: 1, to: 30 })?.from, 'the same board the other way round shakes at any speed');
  near(holdsUpFrom(t.p, { hz: 1 }), Math.sqrt((t.m * G * t.h - t.K) / (t.m * t.h * kappa)), 0.03, 'the speed from which the steering holds him up');
});

test('the trucks at small swings: a side force tips the deck by as much as the lean moves the axle sideways', () => {
  for (const e of p.ends) { near(e.tips / -e.arm, 1, 0.02, 'virtual work'); assert.ok(e.bush > e.spring && e.bush < 3 * e.spring + 50, 'the weight eases what the bushings hold'); assert.ok(e.turn > 0.2 && e.turn < 1.6); assert.ok(e.loss(3) > 0.03 && e.loss(3) < 0.4, `${e.loss(3)}`); }
  assert.ok(p.ends[0].turn > 2 * p.ends[1].turn, 'the race board steers with its front truck'); near(p.a + p.c, b.base, 1e-9, 'wheelbase'); assert.ok(p.rider.high > 0.8 && p.rider.high < 0.9 && p.rider.kg > 85 && p.rider.kg < 90, 'the rider above his soles');
});

test('its turning half is the board ridden in time: the deck leant a little and held', () => {
  const grid = { angles: GRID.angles.filter((a) => a <= 20 * D), loads: GRID.loads }, bt = boardOf(freshBuild('none'), { grid }), who = rider(bt), V = 8, lean = 0.25 * D, a = answer(bt, who, { V, lean, trucks: truckTables(bt, { leans: [0, 1, 2], n: 2 }), wheel: wheelsOver(bt, [7, 8, 9]) });
  const q = { ...p, deck: { ...p.deck, sum: 0, cross: 0 }, rider: { ...p.rider, high: 0 }, ends: p.ends.map((e) => ({ ...e, arm: 0, kg: 0 })) }, { M, f, wheels } = terms(q, V), x = new Array(9).fill(0), dt = 1e-4, rows = []; // board_time's rider is a weight at the wheels' level and its deck does what it is told
  for (let k = 0; k * dt <= 2.5; k++) { x[1] = lean * Math.min(1, k * dt / 0.1); const at = (row) => row.reduce((n, c, j) => n + c * x[j], 0), ay = at(f[0]) / M[0][0], az = at(f[1]) / M[1][1], dF = wheels.map(at); if (k % 100 === 0) rows.push([k * dt, ay / G]); x[0] += x[4] * dt; x[3] += ay * dt; x[4] += az * dt; x[7] += dF[0] * dt; x[8] += dF[1] * dt; }
  const g = rows.at(-1)[1], rise = rows.find((r) => r[1] >= 0.9 * g)[0]; near(g / a.g, 1, 0.025, 'the turn it settles on'); near(rise, a.rise, 0.03, 'how soon');
});

test('the race board: wheels that slip make it shake, and the same things calm it that calm a rider', () => {
  const up = holdsUpFrom(p); assert.ok(up > 1 && up < 3, `holds him up from ${up} m/s`);
  assert.equal(onset(stiffer(p, 30), { to: 30 }), null, 'on wheels that hardly slip it never shakes forwards');
  const o = onset(p); assert.ok(o && !o.from && o.V > 4 && o.V < 12 && o.hz > 0.8 && o.hz < 2.5, JSON.stringify(o));
  const fast = onset(p, { per: Math.LN2 }); assert.ok(fast.V > o.V + 3, 'it doubles within a swing only well above that');
  const at = (q, V = 15) => worst(q, V).grows, m = worst(p, 15); assert.ok(m.hz > 1.5 && m.hz < 4, `${m.hz} swings a second`);
  assert.ok(at(backwards(p)) > 1.5 * at(p), 'switch on split trucks is worse'); assert.ok(onset(backwards(p)).from, 'and shakes from the start');
  assert.ok(at(tense(p, 2)) > 1.5 * at(p) && at(tense(p, 0.45)) < 0.2 * at(p), 'tense ankles feed it, loose ones calm it');
  const made = (o2) => wobbleOf(boardOf(freshBuild('none'), o2)); assert.ok(at(made({ share: 0.8 })) < at(p) && at(p) < at(made({ share: 0.4 })), 'weight forward calms it'); assert.ok(at(made({ high: 0.6 })) < at(p), 'so does riding low');
  // what swings: the board goes from side to side under him, his own middle hardly moves
  const s = shape(p, 20, worst(p, 20)), pol = (r, deg) => [r * Math.cos(deg * D), r * Math.sin(deg * D)], y = pol(...s.sideways), up2 = pol(p.rider.high * s.rider[0], s.rider[1]), mid = Math.hypot(y[0] + up2[0], y[1] + up2[1]); assert.ok(mid < 0.5 * s.sideways[0], `his middle moves ${mid} m per rad of deck lean, the board ${s.sideways[0]}`);
  assert.ok(s.rider[0] > 1.2, 'he leans further than the deck');
});

test('modes come once each, switch twice is forwards again, and a shake left alone grows as its eigenvalue says at any time step', () => {
  for (const V of [5, 10, 20]) { const ms = modes(p, V); for (const a of ms) assert.equal(ms.filter((q) => Math.hypot(q.re - a.re, q.im - a.im) < 1e-6 * Math.hypot(a.re, a.im)).length, 1); near(worst(backwards(backwards(p)), V).grows, worst(p, V).grows, 1e-9, 'twice round'); }
  const V = 15, m = worst(p, V), A = linear(p, V, { hz: m.hz }), f = (x) => A.map((r) => r.reduce((n, c, j) => n + c * x[j], 0)), add = (x, k, h) => x.map((v, i) => v + h * k[i]);
  const run = (dt) => { let x = new Array(9).fill(0); x[2] = 0.01; const peaks = []; let last = [0, 0], n = Math.round(6 / dt); for (let k = 0; k < n; k++) { const k1 = f(x), k2 = f(add(x, k1, dt / 2)), k3 = f(add(x, k2, dt / 2)), k4 = f(add(x, k3, dt)); x = x.map((v, i) => v + dt / 6 * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i])); const t = (k + 1) * dt, d = [x[1], last[0]]; if (t > 2.5 && last[0] > last[1] && last[0] > x[1] && last[0] > 0) peaks.push([t - dt, last[0]]); last = d; } const a = peaks[0], z = peaks.at(-1); return { grows: Math.log(z[1] / a[1]) / (z[0] - a[0]), hz: (peaks.length - 1) / (z[0] - a[0]) }; };
  const one = run(2e-4), half = run(1e-4); near(one.grows / m.grows, 1, 0.03, 'growth in time'); near(one.hz / m.hz, 1, 0.01, 'swings in time'); near(half.grows / one.grows, 1, 0.005, 'half the step');
});

test('split angles calm a board: the same trucks at the same angle both ends shake sooner and faster', () => {
  const with_ = (front, rear) => { const x = freshBuild('none'); return wobbleOf(boardOf({ ...x, front: { ...x.front, angle: front }, rear: { ...x.rear, angle: rear } })); }, same = with_(40, 40), split = onset(p), o = onset(same);
  assert.ok(o.from || o.V < split.V - 3, `same angles shake from ${o.V} m/s, split from ${split.V}`); assert.ok(worst(same, 15).grows > 1.3 * worst(p, 15).grows, 'and faster at 15 m/s');
  assert.ok(onset(same, { per: Math.LN2 }).V < onset(p, { per: Math.LN2 }).V - 3, 'and double within a swing sooner'); assert.ok(worst(with_(55, 10), 15).grows < worst(p, 15).grows, 'a flatter rear truck calms it further');
});

// @sec: a rider who reacts
test('late ankles on a deck that can neither lean nor steer: the textbook\'s edge of what holds an upside-down pendulum, met at its own swing', () => {
  const m = 80, h = 0.9, I = 10, Ia = m * h * h + I, a = m * G * h / Ia; // x'' = a x - p x(t - tau) - d x'(t - tau) is on the edge at p = (w^2 + a) cos(w tau), d = (w^2 + a) sin(w tau) / w, swinging at w, and can be held at all only while tau < sqrt(2 / a) (Stepan)
  const q = { kg: m, yaw: 0.5, a: 0.2, c: 0.3, rider: { kg: m, high: h, x: 0, turn: I }, deck: { sum: 0, cross: 0, turn: 0.02 }, ends: [0, 1].map((i) => ({ turn: 0, give: 0, spring: 2e5, bush: 2e5, tips: 0, arm: 0, x: i ? -0.3 : 0.2, kg: 0, load: m * G / 2 })), ankle: { stiff: 0, damp: 0 }, relax: 1e-4, stiffAt: () => [3e7, 3e7] };
  for (const tau of [0.15, 0.3]) for (const w of [1, 2, 4, 6, 9]) { const P = (w * w + a) * Math.cos(w * tau) * Ia, Dd = (w * w + a) * Math.sin(w * tau) / w * Ia, e = eig(linear(q, 1, { hz: 3, react: { P, D: Dd, tau } })).filter((x) => x[1] > 0.3 && x[1] < 30).sort((x, y) => y[0] - x[0])[0]; near(e[0], 0, 1e-3, `on the edge it neither grows nor dies, ${tau} s late at ${w} rad/s`); near(e[1], w, 2e-3, 'and swings at the edge\'s own rate'); }
  const t = slowest(q, 1, { most: { P: 6, D: 1500 }, n: 16 }), limit = Math.sqrt(2 / a); assert.ok(t <= 1.005 * limit && t > 0.88 * limit, `the slowest reaction that holds, ${t} s, is not beyond the limit of ${limit} s and within its last tenth, where what holds is a strip of gains under 1 % wide`);
});

test('a rider who rights himself late: damping at once calms the shake, the same damping late feeds it; walking-pace habits shake at speed; the best that late is to do little', () => {
  const mgh = p.rider.kg * G * p.rider.high, alone = worst(p, 15).grows;
  near(grows(p, 15, { P: 0, D: 0, tau: 0.2 }), alone, 0.05, 'a rider who does nothing is the passenger');
  assert.ok(grows(p, 15, { P: 0, D: 50, tau: 1e-3 }) < 0, 'damping his lean with no delay calms it'); assert.ok(grows(p, 15, { P: 0, D: 50, tau: 0.2 }) > 2 * alone, '0.2 s late it feeds it');
  const r = { P: mgh, D: 100, tau: 0.3 }; near(grows(p, 25, { ...r, parts: 6 }) / grows(p, 25, r), 1, 0.01, 'the delay in three pieces or in six');
  const h = habit(p, 0.2), o = onsetWith(p, h); assert.ok(h.grows < -1, 'his habits hold him at walking pace'); assert.ok(grows(p, 1, { P: 0, D: 0, tau: 0.2 }) > 1, 'where a passenger falls over');
  assert.ok(o && !o.from && o.V > 2.5 && o.V < 6, `kept, they start a shake at ${o?.V} m/s`); assert.ok(grows(p, 15, h) > 3 * alone, 'which at 15 m/s grows far faster than under a passenger');
  const q = best(p, 15, 0.2); assert.ok(q.holds && q.grows < -1, 'the best that late holds it'); assert.ok(Math.abs(q.P) < 0.5 * mgh && Math.abs(q.D) < 40 && Math.abs(h.D) > 3 * Math.abs(q.D), `by doing little: P ${q.P / mgh} m g h, D ${q.D} against his habit's ${h.D}`);
  assert.ok(best(tense(p, 2), 15, 0.2).grows > q.grows + 1, 'tense ankles leave even the best reaction less');
});

test('tighter kingpin nuts: nothing for a passenger, a little for every rider who keeps one way of reacting; a late push toward upright that also damps holds nothing at 10 to 20 m/s', () => {
  /* review of PR 449: six riders, [P as a share of m g h, D, seconds late]; both nuts two turns tighter, which the tuning page allows */
  const build = freshBuild('none'), tight = wobbleOf(boardOf({ ...build, front: { ...build.front, nut: build.front.nut + 16 }, rear: { ...build.rear, nut: build.rear.nut + 16 } })), mgh = p.rider.kg * G * p.rider.high;
  assert.ok(tight.ends.every((e, i) => e.bush > 1.3 * p.ends[i].bush), 'the bushings\' spring grows'); near(worst(tight, 15).grows, worst(p, 15).grows, 0.05, 'a passenger\'s shake at 15 m/s');
  for (const [P, D, tau] of [[0.1, 20, 0.1], [0.1, 20, 0.2], [0.2, 50, 0.1], [0.2, 50, 0.2], [0.19, 166, 0.2], [0.5, 100, 0.15]]) { const r = { P: P * mgh, D, tau }, a = onsetWith(p, r), c = onsetWith(tight, r), who = `P ${P} D ${D}, ${tau} s late`;
    assert.ok(a && c && c.V >= a.V + 0.1 && c.V < a.V + 1, `${who}: the shake starts a little later, ${a?.V} then ${c?.V} m/s`);
    for (const V of [8, 15]) { const g0 = grows(p, V, r), g1 = grows(tight, V, r); assert.ok(g1 < g0 && g1 > g0 - 0.8, `${who}: at ${V} m/s it grows a little slower, ${g0} then ${g1}`); } }
  for (const tau of [0.1, 0.2]) for (const V of [10, 15, 20]) for (let i = 0; i <= 12; i++) for (let j = 0; j <= 12; j++) { if (!i && !j) continue; const P = 0.9 * i / 12, D = 240 * (j / 12) ** 2; assert.ok(grows(p, V, { P: P * mgh, D, tau }) > 0, `P ${P} m g h, D ${D}, ${tau} s late holds at ${V} m/s`); }
  assert.ok(grows(p, 30, { P: 0.25 * mgh, D: 2, tau: 0.2 }) < -0.5, 'from 26 m/s a faint push 0.2 s late does hold: there it comes half a swing late');
});
