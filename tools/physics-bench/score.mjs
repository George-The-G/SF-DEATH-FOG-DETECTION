/* Turns ridden pieces into scores: how far off, how sure, against what bar, and whether one version of the physics is really better than another. */
import { pieces, ride, mean, median, rms } from './events.mjs';
import { dice } from './synth.mjs';

/** What is not known about a ride, and how far it could reasonably be off. Each is tried both ways; how much the average error moves is how well the recordings can judge. */
const UNKNOWN = {
  roll: [['wind', { head: -1 }, { head: 1 }], ['weight', 'light', 'heavy']],
  carve: [['posture', { drag: 0.8 }, { drag: 1.4 }], ['wind', { head: -1 }, { head: 1 }], ['weight', 'light', 'heavy']],
  slide: [['weight on the hand', { hand: 0 }, { hand: 0.2 }], ['lean of the deck', { tip: 0.05 }, { tip: 0.25 }], ['how hard his legs press', { press: 0.98 }, { press: 1.08 }], ['temperature', 'cold', 'warm'], ['slide angle', { turn: -3 }, { turn: 3 }], ['posture', { drag: 0.8 }, { drag: 1.3 }], ['weight', 'light', 'heavy']],
};
const SPEED_NOISE = 0.5; // km/h, what the recorder's speed can be off over a piece [ASSUMED]
const RIG = { roll: 0.2, carve: 0.3, slide: 0.6, force: 0.02 }; // km/h the rig itself is off on made-up rides whose right answer is known (synth.mjs)

/** Drag area that makes his rolling fit, from every run but `skip`: his posture is not the physics' business, but it has to be known before anything else can be judged. */
function dragFrom(rolls, skip, start) {
  const use = rolls.filter((r) => r.run !== skip), q = use.length >= 5 ? use : rolls; if (q.length < 5) return start;
  let lo = 0.12, hi = 0.8; for (let i = 0; i < 30; i++) { const m = (lo + hi) / 2; if (median(q.map((r) => r.off0 + r.per * (m - start))) > 0) lo = m; else hi = m; } // too fast: more drag
  return (lo + hi) / 2;
}

/** Every piece of a rider's runs ridden once, and again for each unknown: rows of { key, rider, run, set, place, kind, real, sim, off, ..., moved }. */
export function rideAll(physics, lib, { statusOf = () => 'seen', change = {}, unknowns = true, usual = null } = {}) {
  const { rider, spec, runs } = lib; if (!runs.length) return { rows: [], drag: new Map() };
  const start = rider.cda ?? 0.33, [light, heavy] = rider.massRange || [rider.mass * 0.92, rider.mass * 1.08], base = { mass: rider.mass, usual: usual ?? rider.usualAngle, ...change };
  const cut = runs.map((run) => ({ run, list: pieces(run) }));
  const rolls = cut.flatMap(({ run, list }) => list.filter((p) => p.kind === 'roll').map((p) => { const a = ride(physics, run, p, spec, { ...base, cda: start }), b = ride(physics, run, p, spec, { ...base, cda: start * 1.2 }); return { run, off0: a.off, per: (b.off - a.off) / (0.2 * start) }; }));
  const rows = [], drag = new Map();
  for (const { run, list } of cut) {
    const cda = dragFrom(rolls, run, start); drag.set(run.name, cda);
    list.forEach((p, k) => {
      const go = (o) => { const m = o === 'light' ? { mass: light } : o === 'heavy' ? { mass: heavy } : o === 'cold' ? { warmer: run.airC === null ? -10 : -4 } : o === 'warm' ? { warmer: run.airC === null ? 10 : 4 } : o; const { drag: d = 1, ...rest } = m; return ride(physics, run, p, spec, { ...base, cda: cda * d, ...rest }); }, r = go({});
      const moved = unknowns ? Object.fromEntries(UNKNOWN[p.kind].map(([name, a, b]) => { const x = go(a), y = go(b); return [name, [(x.off - y.off) / 2, ((x.force ?? 0) - (y.force ?? 0)) / 2]]; })) : {};
      rows.push({ key: `${run.print}:${p.kind}:${k}`, rider: rider.code, run: run.name, status: statusOf(run), road: run.road.name, s: p.s, v: p.v, side: p.side, dur: p.t1 - p.t0, kind: p.kind, sure: p.sure ?? null, real: r.real, sim: r.sim, off: r.off, force: r.force, forceReal: r.forceReal, bend: r.bend, slip: r.slip, loose: r.loose, moved });
    });
  }
  return { rows: placed(rows), drag };
}

/** Gives every row its place: pieces of one kind on one road that start within 40 m of each other share one, whichever run they are from. */
export function placed(rows) {
  const at = {}; for (const r of [...rows].sort((a, b) => a.s - b.s)) { const g = `${r.rider}|${r.road}|${r.kind}`, q = at[g]; if (!q || r.s - q.s > 40) at[g] = { s: r.s, n: (q?.n ?? -1) + 1 }; r.place = `${g}|${at[g].n}`; }
  return rows;
}

/** The same place in two of his runs: how much he differs from himself (rms of the difference). */
export function himself(rows, what = 'real') {
  const d = []; for (let i = 0; i < rows.length; i++) for (let j = i + 1; j < rows.length; j++) { const a = rows[i], b = rows[j]; if (a.rider === b.rider && a.road === b.road && a.run !== b.run && a.kind === b.kind && Math.abs(a.s - b.s) < 15) d.push(a[what] - b[what]); }
  return { value: d.length >= 5 ? rms(d) : null, n: d.length };
}

/** A guess that knows no physics: he loses speed here at the rate he did on average in his other runs, for as long as this piece lasts. */
function guesses(rows) { return rows.map((r) => { const o = rows.filter((q) => q.rider === r.rider && q.run !== r.run), use = o.length >= 3 ? o : rows.filter((q) => q !== r); return mean(use.map((q) => q.real / q.dur)) * r.dur - r.real; }); }

const ENOUGH = 10; // places; with fewer the ranges can't be trusted, whatever is done to them, and no verdict is given
/** Student's t for 95 % over its value for very many places: a few places say less about their own scatter than many do. */
const wider = (n) => { const d = n - 1, z = 1.96; return (1 + (z * z + 1) / (4 * d) + (5 * z ** 4 + 16 * z * z + 3) / (96 * d * d)) * Math.sqrt(n / d); };

/** Draws whole places again and again (the same corner in five runs is one place), and returns f's middle 95 %, widened for few places. */
export function spread(rows, f, { times = 1000, seed = 1 } = {}) {
  const groups = [...rows.reduce((m, r, i) => m.set(r.place, [...(m.get(r.place) || []), i]), new Map()).values()], rnd = dice(seed), out = [];
  if (groups.length < 4) return [NaN, NaN];
  for (let t = 0; t < times; t++) { const pick = []; for (let g = 0; g < groups.length; g++) pick.push(...groups[Math.floor(rnd() * groups.length)]); out.push(f(pick)); }
  out.sort((a, b) => a - b); const mid = f(rows.map((_, i) => i)), w = wider(groups.length); return [mid + w * (out[Math.floor(times * 0.025)] - mid), mid + w * (out[Math.floor(times * 0.975)] - mid)];
}

// @sec: the tests
const SPEED = 'km/h', LEAST = { 'km/h': 0.1, g: 0.015, '%': 1, deg: 0.3 }; // a smaller change than this doesn't matter, however sure it is
/** The tests: name, which pieces, what is compared, unit. */
export const TESTS = [
  { id: 'roll.speed', kind: 'roll', say: 'Speed gained rolling straight, 3 s', unit: SPEED },
  { id: 'carve.speed', kind: 'carve', say: 'Speed kept through gripped corners', unit: SPEED },
  { id: 'carve.hold', kind: 'carve', say: 'Corners he gripped that the board grips too', unit: '%' },
  { id: 'slide.speed', kind: 'slide', say: 'Speed lost in a slide', unit: SPEED },
  { id: 'slide.force', kind: 'slide', say: 'How hard the wheels hold while sliding', unit: 'g' },
  { id: 'slide.path', kind: 'slide', say: 'How far a slide still turns him', unit: 'g' },
  { id: 'rider.speed', kind: 'thumb', say: 'Same slide by the game\'s rider: speed lost', unit: SPEED },
  { id: 'rider.angle', kind: 'thumb', say: 'How near he can bring the board to the angle', unit: 'deg' },
  { id: 'rider.top', kind: 'thumb', say: 'Widest angle the game\'s rider gets to', unit: 'deg' },
  { id: 'rider.falls', kind: 'thumb', say: 'Slides in which he keeps his balance', unit: '%' },
];

/** One test over some rows. With too few places the numbers are given, but no verdict. */
export function judge(test, rows) { const j = score(test, rows); if (j.value !== undefined && j.places < ENOUGH) { j.verdict = `only ${j.places} places, too few to say`; j.leans = false; j.beats = false; } return j; }

/** { value, spread, bias, biasSpread, limit, bar, guess, n, places, verdict, note }. */
function score(test, rows) {
  let R = rows.filter((r) => r.kind === test.kind), offs, bar = null, guess = null, limit = 0;
  const unsure = (k) => { const names = Object.keys(R[0]?.moved || {}); return Math.sqrt(names.reduce((s, n) => s + mean(R.map((r) => r.moved[n][k])) ** 2, 0)); };
  if (test.id === 'slide.force' ) R = R.filter((r) => r.force !== null && r.forceReal !== null);
  if (test.id === 'slide.path') R = R.filter((r) => r.bend !== null && r.sure);
  const n = R.length, places = new Set(R.map((r) => r.place)).size; if (n < 5 || places < 4) return { id: test.id, unit: test.unit, n, places, verdict: 'too few to say' };
  if (test.id === 'carve.hold') { const f = (k) => 100 * mean(k.map((i) => (R[i].loose ? 0 : 1))), all = R.map((_, i) => i), top = [...R].sort((a, b) => b.side - a.side)[0]; return { id: test.id, unit: '%', n, places, value: f(all), spread: spread(R, f), top: top.side, verdict: f(all) >= 98 ? 'good' : f(all) >= 90 ? 'fair' : 'poor' }; }
  if (test.id === 'rider.falls') { const f = (k) => 100 * mean(k.map((i) => 1 - R[i].fell)), v = f(R.map((_, i) => i)); return { id: test.id, unit: '%', n, places, value: v, spread: spread(R, f), verdict: v >= 98 ? 'good' : v >= 90 ? 'fair' : 'poor' }; }
  if (test.id === 'rider.angle') { const f = (k) => mean(k.map((i) => R[i].angle)), v = f(R.map((_, i) => i)); return { id: test.id, unit: 'deg', n, places, value: v, spread: spread(R, f), verdict: v <= 6 ? 'good' : v <= 10 ? 'fair' : 'poor' }; }
  if (test.id === 'slide.force') { offs = R.map((r) => r.force - r.forceReal); bar = himself(R, 'forceReal'); guess = R.map((r) => { const o = R.filter((q) => q.rider === r.rider && q.run !== r.run); return mean((o.length > 2 ? o : R).map((q) => q.forceReal)) - r.forceReal; }); limit = Math.hypot(unsure(1), RIG.force); }
  else if (test.id === 'slide.path') { offs = R.map((r) => r.bend); limit = 0.05; }
  else if (test.id === 'rider.top') { offs = R.map((r) => r.top); limit = 4; }
  else { offs = R.map((r) => r.off); bar = himself(R); guess = guesses(R); limit = Math.hypot(unsure(0), RIG[test.kind] ?? 0.5, SPEED_NOISE / Math.sqrt(places)); }
  const all = offs.map((_, i) => i), e = (k) => rms(k.map((i) => offs[i])), b = (k) => mean(k.map((i) => offs[i])), out = { id: test.id, unit: test.unit, n, places, value: e(all), spread: spread(R, e), bias: b(all), biasSpread: spread(R, b), limit, bar: bar?.value ?? null, barPairs: bar?.n ?? 0, guess: guess ? rms(guess) : null };
  if (guess) out.beats = spread(R, (k) => rms(k.map((i) => offs[i])) - rms(k.map((i) => guess[i])))[1] < 0;
  // The lean counts as real only when it is clear of both chance and everything that isn't known about the ride
  out.leans = Math.min(Math.abs(out.biasSpread[0]), Math.abs(out.biasSpread[1])) > limit && Math.sign(out.biasSpread[0]) === Math.sign(out.biasSpread[1]);
  // Being within his own spread means nothing where a guess is just as near: then the test can't tell good physics from none
  out.verdict = guess && !out.beats ? (out.leans ? 'poor' : 'no better than a guess') : out.leans ? 'leans one way' : out.bar === null ? 'beats a guess' : out.value <= out.bar ? 'good' : 'fair';
  if (test.id === 'slide.path' || test.id === 'rider.top') out.verdict = out.leans ? 'leans one way' : Math.abs(out.bias) > limit ? 'may lean one way' : 'good';
  return out;
}

/** Is `b` better than `a` on the same pieces? Paired, so that what the pieces have in common drops out. An average error smaller than `limit` is not held
    against either. And a verdict has to hold whatever is assumed about the ride: if a lighter hand or a colder day would turn it round, the recordings
    can't tell, and a benchmark that said "better" would teach the physics those. */
export function versus(test, A, B, limit = 0) {
  const at = new Map(B.map((r) => [r.key, r])), P = A.filter((r) => r.kind === test.kind && at.has(r.key)).map((r) => [r, at.get(r.key)]), share = test.unit === '%', part = test.id === 'slide.force' ? 1 : 0;
  const val = { 'slide.force': (r) => (r.force === null || r.forceReal === null ? null : r.force - r.forceReal), 'slide.path': (r) => (r.sure ? r.bend : null), 'carve.hold': (r) => (r.loose ? 100 : 0), 'rider.angle': (r) => r.angle, 'rider.top': (r) => r.top, 'rider.falls': (r) => 100 * r.fell }[test.id], moves = !val || part;
  const Q = P.map(([a, b]) => ({ place: a.place, a: val ? val(a) : a.off, b: val ? val(b) : b.off, moved: moves ? a.moved : {} })).filter((q) => q.a !== null && q.b !== null); if (Q.length < 5) return null;
  const left = (a) => { const m = mean(a); return share ? m : Math.sqrt(Math.max(0, mean(a.map((x) => (x - m) ** 2)) + Math.max(0, Math.abs(m) - limit) ** 2)); };
  const f = (k) => left(k.map((i) => Q[i].b)) - left(k.map((i) => Q[i].a)), sp = spread(Q, f), d = f(Q.map((_, i) => i));
  // the same question with each unknown at either end, now counting the whole error
  const turns = Object.keys(Q[0].moved || {}).filter((n) => [-1, 1].some((w) => { const e = (key) => rms(Q.map((q) => q[key] + w * q.moved[n][part])); return (e('b') - e('a')) * d < 0; }));
  const together = Math.hypot(...Object.keys(Q[0].moved || {}).map((n) => mean(Q.map((q) => q.moved[n][part])))), whole = (key, w) => rms(Q.map((q) => q[key] + w * together)); // and with several of them a little off at once
  if (together && !turns.length && [-1, 1].some((w) => (whole('b', w) - whole('a', w)) * d < 0)) turns.push('several of these together');
  const places = new Set(Q.map((q) => q.place)).size, verdict = Q.every((q) => Math.abs(q.a - q.b) < 1e-9) ? 'identical' : places < ENOUGH ? 'too few places' : Math.abs(d) < LEAST[test.unit] || !(sp[1] < 0 || sp[0] > 0) ? 'no clear difference' : turns.length ? 'can not be told' : d < 0 ? 'better' : 'worse';
  return { id: test.id, n: Q.length, from: left(Q.map((q) => q.a)), to: left(Q.map((q) => q.b)), lean: [mean(Q.map((q) => q.a)), mean(Q.map((q) => q.b))], limit, change: d, spread: sp, turns, verdict };
}
