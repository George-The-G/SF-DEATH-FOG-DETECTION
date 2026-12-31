/* What the gear does while things change. gear.mjs holds a turn and reads it off; here nothing is held: carves are linked, the thumb flicks, the road is rough, a stone sits under one wheel, slides follow each other on warm wheels, a shake grows or dies.
     node tools/gear-test/moving.mjs [run] [--only wheels.dia,truck] [--base none] [--save f.json] [--full]   every setting in even steps through the moving rides, with the shape of its effect
     node tools/gear-test/moving.mjs show f.json [--full]
     node tools/gear-test/moving.mjs pairs [--base none] [--save f.json]      settings turned two at a time: which ones change what another one does
   The game's own body and board (rides.js mount), its own rough pavement (world/pave.js). Same code, same numbers. Guide: README.md, "While things change". */
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { readFileSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { createBody } from '../../site/v3/game/skater/player2.js';
import { createPave } from '../../site/v3/game/world/pave.js';
import { newThumb } from '../../site/v3/game/ui/hand.js';
import { specOf } from '../../site/v3/game/skater/workshop.js';
import { settings, BASES, baseOf } from '../../site/v3/game/open/settings.js';

const { PI, sin, cos, abs, max, min, sqrt, hypot, exp, log } = Math, DEG = 180 / PI, MPH = 2.23694, G = 9.81, turnBy = (a, b) => Math.atan2(sin(a - b), cos(a - b));
const mean = (a) => a.reduce((n, v) => n + v, 0) / a.length, rms = (a) => sqrt(mean(a.map((v) => v * v)));

// @sec: roads
/** A straight street, `grade` m down for each m along it. kind: 'bad' or 'dirt' for the game's own rough surfaces. stone: { x, z, high, wide } one bump on it, m. */
function road(grade, { kind, stone } = {}) {
  const w = { minute: 0, collide(x, z, r, o) { return Object.assign(o, { x, z, nx: 0, nz: 0, hits: 0, wedged: false }); }, nearestRoad: (x) => ({ x, z: 0, tx: 1, tz: 0, edge: 0 }),
    surface(x, z, dx, dz, o) { const ny = 1 / sqrt(1 + grade * grade); Object.assign(o, { y: -x * grade, nx: grade * ny, ny, nz: 0, wet: 0, onRoad: true, edge: 0, node: 0, s: x + 5e4 });
      if (stone) { const d = ((x - stone.x) ** 2 + (z - stone.z) ** 2) / stone.wide ** 2; if (d < 9) o.y += stone.high * exp(-d); o.rough = 0.001; } return o; } };
  if (kind) createPave(w, { v: 1, streets: { 0: [[0, 1e5, kind]] } }); return w;
}
function mount(setup, v, grade, how, i = 0) { const b = createBody(road(grade, how)); b.setPreset(null, { build: setup.build, lb: setup.lb }); b.place(17.3 * i, 3.7 * i, 0, v); if (setup.also) { const q = specOf(setup.build, setup.lb); setup.also(q); b.sim.setHardware(q); } return b; } // also: to try out a number the page does not reach
const keys = (b, steer, thr = 0) => b.step({ steer: Math.round(steer * 127), thr: Math.round(thr * 127), btn: 0 }, {}, () => {});

// @sec: rides
/** Carves linked at `hz` a second: how much the board turns (deg/s, the size of its swing) and how far it runs behind the thumb. The slope keeps his speed about even. */
const linked = (name, v, hz, lean = 0.5) => (setup) => {
  const b = mount(setup, v, 0.03), bs = b.sim.s, per = Math.round(60 / hz), n = per * Math.max(3, Math.round(3 * hz)); let h = bs.h, S = 0, C = 0, tilt = 0;
  for (let k = 0; k < per * 2 + n; k++) { const w = 2 * PI * k / per; keys(b, lean * sin(w)); const r = turnBy(bs.h, h) * 60 * DEG; h = bs.h; if (k >= per * 2) { S += r * sin(w); C += r * cos(w); tilt = max(tilt, abs(bs.tilt) * DEG); } }
  return { [`${name}Turn`]: 2 * hypot(S, C) / n, [`${name}LateMs`]: ((Math.atan2(-C, S) / (2 * PI) + 1) % 1) * 1000 / hz };
};
/** A quick flick: half lean asked at once, taken back after 0.3 s. How soon the board turns, how hard at most, how much it swings after. */
function flick(setup) {
  const b = mount(setup, 9, 0.03), bs = b.sim.s, r = []; let h = bs.h; for (let k = 0; k < 30; k++) { keys(b, 0); h = bs.h; }
  for (let k = 0; k < 150; k++) { keys(b, k < 18 ? 0.6 : 0); r.push(turnBy(bs.h, h) * 60 * DEG); h = bs.h; }
  const top = max(...r), i = r.findIndex((q) => q >= top / 2); return { flickTurn: top, flickMs: (i - (r[i] - top / 2) / max(1e-6, r[i] - (r[i - 1] ?? 0))) * 1000 / 60, flickBack: 100 * max(0, -min(...r)) / top };
}
/** Straight over the game's bad pavement: how much the board shimmies, how far he is pushed about, what it costs. mph 22 on level ground, and 40 in a tuck down a hill. */
const STARTS = [0, 1, 2, 3, 4, 5]; // the short bumps differ from place to place
const rough = (name, v, grade, thr) => (setup) => {
  const go = (how, i) => { const b = mount(setup, v, grade, how, i), bs = b.sim.s, r = [], bal = []; for (let k = 0; k < 480; k++) { keys(b, 0, thr); if (k > 60) { r.push(bs.r * DEG); bal.push(abs(b.sim.bio.s.balanceErr) * DEG); } } return { yaw: rms(r), bal: mean(bal), v: bs.speed, side: abs(bs.z) }; };
  const a = go(), q = STARTS.map((i) => go({ kind: 'bad' }, i)); return { [`${name}Shimmy`]: mean(q.map((o) => o.yaw)), [`${name}Costs`]: (a.v - mean(q.map((o) => o.v))) * MPH };
};
/** A stone 8 mm high under one side's wheels at 27 mph: how far it knocks the board off its line. */
function stone(setup) {
  const at = 0.5 * (setup.build.front.hanger + setup.build.wheels.patch) * 1e-3, run = (s, x) => { const b = mount(setup, 12, 0.02, { stone: { x, z: at, high: s, wide: 0.05 } }), bs = b.sim.s; let r = 0; for (let k = 0; k < 150; k++) { keys(b, 0); r = max(r, abs(bs.r) * DEG); } return r; };
  return { stoneTurn: mean([14, 14.013, 14.027, 14.04].map((x) => run(0.008, x))) }; // the board is worked out every 5 cm here, so the stone is met in four places
}
/** Five slides by thumb, one after the other, each begun at the same speed. The first and the fifth: how hard they slow him, and how the first one hooks up. */
function slides(setup) {
  const V = 14, b = mount(setup, V, 0.05), bs = b.sim.s, th = newThumb(); th.stance = 1; th.size(390, 844, 590, 1); th.down(1, 195, 690, 0); const out = []; let t = 0;
  for (let i = 0; i < 5; i++) {
    const side = i % 2 ? -1 : 1, from = 500, held = 1500, end = 3300, t0 = t; let on = -1, v0 = 0, v1 = 0, ton = 0, tof = 0, snap = 0, peak = 0, over = 0, last = 0, hot = 0, back = NaN;
    const f0 = V / max(1, bs.speed); bs.vx *= f0; bs.vz *= f0; bs.speed = V;
    for (; t - t0 < end; ) {
      t += 1000 / 60; const q = t - t0, f = min(1, max(0, (q - from) / 90)), o = q < held ? f : f * max(0, 1 - (q - held) / 200), set = -0.25 * min(1, q / 200) * (1 - f);
      th.feel(b.s.air > 0, b.s.on); th.move(1, 195 + side * (95 * o + 78 * set), 690, t); const k = th.read(t); b.step({ steer: k.steer, thr: k.thr, btn: k.btn, intent: th.intent(t, bs.speed) }, {}, () => {});
      const a = side * bs.slide * DEG; if (q > from && on < 0 && abs(a) > 12.6) { on = q; v0 = bs.speed; } if (on > 0 && q < held) { v1 = bs.speed; tof = q; } hot = max(hot, bs.tRL, bs.tRR);
      const g = abs(bs.latA) / G; if (q > held) { snap = max(snap, (g - last) * 60); peak = max(peak, g); if (Number.isNaN(back) && abs(a) < 8) back = q - held; if (!Number.isNaN(back)) over = max(over, abs(bs.r) * DEG); } last = g;
    }
    out.push(on > 0 && tof > on + 200 ? { slow: (v0 - v1) / ((tof - on) / 1000) / G, start: on - from, snap, peak, over, hot } : null);
  }
  const [a, , , , e] = out, mid = (k) => { const l = out.filter(Boolean).map((q) => q[k]); return l.length ? mean(l) : NaN; };
  return { slideSlow: mid('slow'), slideStart: mid('start'), hookG: mid('peak'), hookSnap: mid('snap'), hookSwing: mid('over'), warmFade: a && e ? 100 * (1 - e.slow / a.slow) : NaN, warmC: e ? e.hot : NaN };
}
/** A small nudge at speed, held against the same ride without it: how much of each swing is left in the next one to the other side, %. Above 100 the shake grows. */
export const swings = (r) => { // how high r stands at each turning point, down to a hundredth of the highest one
  const out = []; for (let k = 2; k < r.length - 1; k++) { const a = r[k - 1], b = r[k], c = r[k + 1]; if ((b - a) * (c - b) <= 0 && abs(a - 2 * b + c) > 1e-12) out.push([k, abs(b - (c - a) ** 2 / (8 * (a - 2 * b + c)))]); }
  const top = max(...out.map((q) => q[1])); return out.filter((q) => q[1] > 0.01 * top).map((q) => q[1]);
};
const shake = (mph) => (setup) => {
  const go = (n) => { const b = mount(setup, mph / MPH, 0.03), bs = b.sim.s, r = []; for (let k = 0; k < 40; k++) keys(b, 0, 0.5); bs.phiFV += 0.6 * n; bs.phiRV += 0.6 * n; bs.r += 0.15 * n; for (let k = 0; k < 90; k++) { keys(b, 0, 0.5); r.push(bs.r); } return r; };
  const still = go(0), h = swings(go(1).map((v, k) => v - still[k])).slice(0, 5); return { [`shake${mph}`]: h.length < 2 ? 0 : 100 * (h.at(-1) / h[0]) ** (1 / (h.length - 1)) };
};
/** On the flat, carving from side to side without a push: what is left of 11 mph after 10 s. */
function pump(setup) { const b = mount(setup, 5, 0); for (let k = 0; k < 600; k++) keys(b, 0.8 * sin(2 * PI * k / 55)); return { pumpMph: b.sim.s.speed * MPH }; }

const RIDES = [linked('slow', 6, 0.6), linked('quick', 9, 1.1), linked('fast', 14, 1.1), flick, rough('rough', 10, 0.02, 0), rough('tuck', 18, 0.07, 1), stone, slides, shake(35), shake(55), pump];
export const measure = (setup) => Object.assign({}, ...RIDES.map((f) => f(setup)));
/** [key, words, unit, the least a rider would notice]. The last is our own judgement [ASSUMED]: about 7 % of a turn or a pull, 20 ms, a twentieth of a swing. */
export const MOVING = [
  ['slowTurn', 'Slow linked carves, 13 mph: turn', 'deg/s', 3], ['slowLateMs', '  behind the thumb', 'ms', 20], ['quickTurn', 'Quick linked carves, 20 mph: turn', 'deg/s', 2], ['quickLateMs', '  behind the thumb', 'ms', 20], ['fastTurn', 'The same at 31 mph: turn', 'deg/s', 1.5], ['fastLateMs', '  behind the thumb', 'ms', 20],
  ['flickTurn', 'Quick flick, 20 mph: hardest turn', 'deg/s', 2], ['flickMs', '  half way there after', 'ms', 20], ['flickBack', '  swings back by', '%', 8],
  ['roughShimmy', 'Bad pavement, 22 mph: shimmy', 'deg/s', 0.6], ['roughCosts', '  costs', 'mph', 0.5], ['tuckShimmy', 'Bad pavement, 40 mph tuck: shimmy', 'deg/s', 0.6], ['tuckCosts', '  costs', 'mph', 0.5], ['stoneTurn', 'Stone under one side: knocks it round', 'deg/s', 1.5],
  ['slideSlow', 'Five slides: slows him', 'g', 0.03], ['slideStart', '  swipe to slide', 'ms', 25], ['hookG', '  hooks up with', 'g', 0.05], ['hookSnap', '  how suddenly', 'g/s', 1], ['hookSwing', '  swings after it', 'deg/s', 10], ['warmFade', '  fifth weaker than first', '%', 5], ['warmC', '  wheel surface warmer by', 'C', 10],
  ['shake35', 'A nudge at 35 mph: each swing keeps', '%', 5], ['shake55', 'A nudge at 55 mph: each swing keeps', '%', 5], ['pumpMph', 'Carving on the flat, left of 11 mph', 'mph', 0.4],
].map(([key, name, unit, feel]) => ({ key, name, unit, feel }));

// @sec: working through a list
if (!isMainThread) parentPort.on('message', ({ i, setup }) => parentPort.postMessage({ i, m: measure(setup) }));
export async function all(setups) {
  const seen = new Map(), uniq = []; const at = setups.map((s) => { const k = JSON.stringify(s); if (!seen.has(k)) { seen.set(k, uniq.length); uniq.push(s); } return seen.get(k); }), out = new Array(uniq.length); let next = 0, done = 0;
  await new Promise((ok, fail) => { for (let n = 0; n < min(availableParallelism(), uniq.length); n++) { const w = new Worker(fileURLToPath(import.meta.url)), go = () => { if (next < uniq.length) { const i = next++; w.postMessage({ i, setup: uniq[i] }); } else w.terminate(); }; w.on('error', fail); w.on('message', ({ i, m }) => { out[i] = m; if (++done === uniq.length) ok(); go(); }); go(); } });
  return at.map((i) => out[i]);
}
const copy = (o) => structuredClone(o);
/** What the ride's own luck does: the same board under a rider a hair heavier or lighter. A difference below this is no finding. */
const HAIR = [-0.6, -0.3, 0.3, 0.6];

// @sec: what a row of numbers says
const fin = (v) => Number.isFinite(v);
/** xs, ys of one setting over what people use; noise: the ride's own luck. -> { d (low to high), steps (the largest difference inside, over what is noticed), shape } */
export function shapeOf(xs, ys, feel, noise = 0) {
  const p = xs.map((x, i) => [x, ys[i]]).filter((q) => fin(q[1])); if (p.length < 3) return { d: NaN, steps: 0, shape: '-' };
  const y = p.map((q) => q[1]), lo = min(...y), hi = max(...y), d = y.at(-1) - y[0], floor = max(0.5 * feel, 2 * noise), size = hi - lo; if (size < max(feel, 2 * noise)) return { d, steps: size / feel, shape: 'none' };
  const line = p.map((q) => y[0] + d * (q[0] - p[0][0]) / (p.at(-1)[0] - p[0][0])), off = y.map((v, i) => v - line[i]), bend = max(...off.map(abs)), outside = max(hi - max(y[0], y.at(-1)), min(y[0], y.at(-1)) - lo);
  if (outside > floor) return { d, steps: size / feel, shape: 'turns round' };
  if (bend > max(floor, 0.18 * abs(d))) { const jump = y.slice(1).map((v, i) => abs(v - y[i])), k = jump.indexOf(max(...jump)); return { d, steps: size / feel, shape: jump[k] > 0.6 * abs(d) ? `jumps between ${p[k][0]} and ${p[k + 1][0]}` : `bends, most of it ${abs(y[Math.floor(y.length / 2)] - y[0]) > abs(d) / 2 ? 'at the low end' : 'at the high end'}` }; }
  return { d, steps: size / feel, shape: 'even' };
}
/** What a row says in words: how far it moves in steps (a step is the least a rider would notice) and in percent of where it starts. */
export const size = (steps, d, from) => `${steps.toFixed(1)} step${steps.toFixed(1) === '1.0' ? '' : 's'}, ${fin(d) && abs(from) > 1e-9 ? `${d < 0 ? '' : '+'}${(100 * d / abs(from)).toFixed(0)} %` : '-'}`;
/** Do the boards go opposite ways? { board: change low to high, in steps }, or null. Half a step each way at least. */
export const against = (byBoard) => { const v = Object.values(byBoard).filter(fin); return max(...v) >= 0.5 && min(...v) <= -0.5 ? byBoard : null; };
const num = (v) => (!fin(v) ? '-' : `${+v.toFixed(abs(v) < 3 ? 2 : abs(v) < 30 ? 1 : 0)}`);
function print(data, full) {
  for (const [key, s] of Object.entries(data.settings)) {
    const lines = [], keep = []; for (const q of MOVING) { const ys = s.at.map((_, i) => mean(Object.values(s.m).map((r) => r[i][q.key]))), nz = mean(Object.values(data.noise).map((n) => n[q.key])), use = s.at.map((a, i) => [a, ys[i]]).filter(([a]) => a.usual), r = s.list ? { steps: (max(...ys.filter(fin)) - min(...ys.filter(fin))) / q.feel, shape: '' } : shapeOf(use.map(([a]) => a.v), use.map(([, y]) => y), q.feel, nz);
      const u = s.at.map((a, i) => i).filter((i) => s.at[i].usual), split = s.list ? null : against(Object.fromEntries(Object.entries(s.m).map(([b, r]) => [b, (r[u.at(-1)][q.key] - r[u[0]][q.key]) / q.feel])));
      const own = split && max(...Object.values(split).map(abs)) >= 1, felt = r.steps >= 1 && r.steps * q.feel > 2 * nz, ends = s.list ? [min(...ys.filter(fin)), max(...ys.filter(fin))] : [use[0][1], use.at(-1)[1]]; if (felt) keep.push(r.steps); if (felt || own || full) lines.push([`      ${q.name.padEnd(42)} ${ys.map((y) => num(y).padStart(6)).join(' ')} ${q.unit.padEnd(5)} ${size(r.steps, ends[1] - ends[0], ends[0]).padEnd(18)} ${r.shape}${own ? `  BOARDS DIFFER: ${Object.entries(split).map(([b, v]) => `${b} ${v < 0 ? '' : '+'}${v.toFixed(1)}`).join(', ')}` : ''}`, r.steps]); }
    console.log(`\n## ${s.name} (${key})  ${keep.length ? `felt in ${keep.length} of ${MOVING.length}, most ${max(...keep).toFixed(1)} steps` : lines.length && !full ? 'on average nothing a rider would notice' : 'NOTHING A RIDER WOULD NOTICE'}`); console.log(`      ${''.padEnd(42)} ${s.at.map((a) => (a.usual ? `${a.name ?? a.v}` : `(${a.v})`).slice(0, 6).padStart(6)).join(' ')} ${s.unit}`); for (const [l] of lines) console.log(l);
  }
}

if (isMainThread && process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2), opt = (k) => { const i = args.indexOf(`--${k}`); return i < 0 ? '' : args.splice(i, 2)[1]; }, flag = (k) => { const i = args.indexOf(`--${k}`); if (i >= 0) args.splice(i, 1); return i >= 0; };
  const only = opt('only').split(',').filter(Boolean), save = opt('save'), full = flag('full'), one = opt('base'), bases = one ? [one] : Object.keys(BASES), [cmd = 'run', file] = args;
  const mine = settings({ fine: 7 }).filter((s) => !s.key.startsWith('gear.') && (!only.length || only.some((o) => s.key === o || s.key.startsWith(`${o}.`))));
  if (cmd === 'show') print(JSON.parse(readFileSync(file, 'utf8')), full);
  else if (cmd === 'run') {
    const jobs = [], put = (setup) => jobs.push(setup) - 1, noise = {}, set = {};
    for (const b of bases) noise[b] = [0, ...HAIR].map((d) => put({ ...baseOf(b), lb: 200 + d }));
    for (const s of mine) set[s.key] = Object.fromEntries(bases.map((b) => [b, s.ways[0].at.map((q) => put(q.setup(baseOf(b))))]));
    const got = await all(jobs), data = { noise: {}, settings: {} };
    for (const b of bases) data.noise[b] = Object.fromEntries(MOVING.map(({ key }) => { const v = noise[b].map((i) => got[i][key]).filter(fin); return [key, v.length ? (max(...v) - min(...v)) / 2 : 0]; }));
    for (const s of mine) data.settings[s.key] = { name: s.name, unit: s.unit, list: !!s.list, at: s.ways[0].at.map(({ v, name, usual }) => ({ v, name, usual })), m: Object.fromEntries(bases.map((b) => [b, set[s.key][b].map((i) => got[i])])) };
    if (save) writeFileSync(save, JSON.stringify(data)); print(data, full);
  } else if (cmd === 'pairs') {
    /* Each two numbers at the low and the high end of what people use, on one board: how much of what the two do together is not the sum of what each does by itself. */
    const base = one || 'single', S = mine.filter((s) => !s.list), ends = (s) => { const u = s.ways[0].at.filter((q) => q.usual); return [u[0], u.at(-1)]; }, jobs = [], cells = [];
    for (let i = 0; i < S.length; i++) for (let j = i + 1; j < S.length; j++) cells.push({ a: S[i].key, b: S[j].key, at: ends(S[i]).flatMap((p) => ends(S[j]).map((q) => jobs.push(q.setup(p.setup(baseOf(base)))) - 1)) });
    const got = await all(jobs), rows = []; for (const c of cells) for (const q of MOVING) { const [ll, lh, hl, hh] = c.at.map((i) => got[i][q.key]); if (![ll, lh, hl, hh].every(fin)) continue; const alone = [(hl - ll) / q.feel, (hh - lh) / q.feel]; rows.push({ a: c.a, b: c.b, key: q.key, atLow: alone[0], atHigh: alone[1], more: (alone[1] - alone[0]) }); }
    rows.sort((x, y) => abs(y.more) - abs(x.more)); if (save) writeFileSync(save, JSON.stringify(rows)); console.log('what `a` does (low to high, in steps a rider would notice) with `b` low and with `b` high'); for (const r of rows.slice(0, 60)) console.log(`${r.a.padEnd(15)} with ${r.b.padEnd(15)} ${r.key.padEnd(12)} ${r.atLow.toFixed(1).padStart(6)} ${r.atHigh.toFixed(1).padStart(6)}`);
  } else { console.error('run, show or pairs'); process.exitCode = 2; }
}
