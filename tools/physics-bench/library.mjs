/* The recordings: one folder per rider in the git-ignored data/calibration/bench/, holding rider.json and his files. Every score starts from the
   original files, so a rebuilt road or a better import can't leave old numbers behind. Each file and run is checked here, and refused or
   flagged with the reason in plain words. */
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve, basename } from 'node:path';
import { importFiles, parseCsv, gameRoads, descents } from '../calibration/racebox.mjs';
import { loadTrackCourse, placeRuns, alignRunToRoad } from '../calibration/loss.mjs';
import { lineCourse, slidesOf } from '../calibration/riders.mjs';
import { routeHeight } from '../calibration/validity.mjs';
import { pieces } from './events.mjs';
import { ROOT, roadPrint } from './physics.mjs';

const G = 9.81, IN = 0.0254;
const main = ROOT.split(/[\\/]_worktrees[\\/]/)[0];
export const STORE = process.env.PHYSICS_BENCH_DATA || resolve(main, 'data', 'calibration', 'bench');
const median = (a) => [...a].sort((x, y) => x - y)[a.length >> 1] ?? NaN;
const read = (f) => JSON.parse(readFileSync(f, 'utf8'));

// @sec: gear
/** The rider's board as the game's hardware spec: a preset with what is known about his own parts put over it. Everything else is the preset's, and assumed.
    No grip numbers may be given: the game has to work those out from the wheel, and that is part of what is judged. */
export function boardOf(gear = {}, presets) {
  if (gear.spec) { const s = structuredClone(gear.spec); if (s.wheels.urethane) throw new Error('rider.json gives grip numbers; leave them out'); s.id = 'bench'; return s; } // a whole HardwareSpec, as the board workshop writes it
  const base = presets[gear.like || 'ryan_zm1']; if (!base) throw new Error(`no board preset called ${gear.like}`);
  const s = structuredClone(base), w = gear.wheels;
  if (gear.wheelbaseInches) s.deck.wheelbaseInner = gear.wheelbaseInches * IN;
  for (const end of ['front', 'rear']) if (gear[end]) Object.assign(s[end], gear[end]);
  if (w) {
    if (w.grip || w.muPeak || w.urethane) throw new Error('rider.json gives grip numbers; leave them out');
    s.wheels = { ...s.wheels, name: w.name || 'his wheels', diameter: w.diameterMm ? w.diameterMm / 1000 : s.wheels.diameter, contactPatch: w.patchMm ? w.patchMm / 1000 : s.wheels.contactPatch, duroA: w.duroA ?? s.wheels.duroA,
      lipProfile: w.lips || s.wheels.lipProfile, rebound: w.rebound ?? s.wheels.rebound, massEach: w.gramsEach ? w.gramsEach / 1000 : s.wheels.massEach, coreOffsetPct: s.wheels.coreOffsetPct, urethane: null };
  }
  s.id = 'bench'; return s;
}

// @sec: is this recording any good?
/** What is wrong with a run: { refuse: [reasons], warn: [reasons] }. `run` is aligned to `course`; `raw` is as imported. */
export function inspect(course, run, raw, { skateboard = 33, mass = 80 } = {}) {
  const refuse = [], warn = [], S = run.samples, move = S.filter((p) => p.speed > 5);
  if (move.length < 500) refuse.push(`only ${Math.round(move.length / 25)} s of riding above 18 km/h`);
  const top = [...S.map((p) => p.speed)].sort((a, b) => a - b)[Math.floor(S.length * 0.995)] ?? 0;
  if (top > skateboard) refuse.push(`goes ${Math.round(top * 3.6)} km/h: a car or a motorbike, or the wrong unit`);
  // speed column against how fast the position moves
  const ratio = []; for (let i = 25; i < S.length; i += 25) if (S[i].speed > 5) ratio.push(Math.hypot(S[i].x - S[i - 25].x, S[i].z - S[i - 25].z) / (S[i].t - S[i - 25].t) / ((S[i].speed + S[i - 25].speed) / 2));
  if (ratio.length && Math.abs(median(ratio) - 1) > 0.06) refuse.push(`speed and position disagree by ${Math.round(100 * (median(ratio) - 1))} %`);
  else if (ratio.length && Math.abs(median(ratio) - 1) > 0.02) warn.push(`speed and position disagree by ${(100 * (median(ratio) - 1)).toFixed(1)} %; slides are judged up to ${Math.round(3.6 * top * Math.abs(median(ratio) - 1))} km/h off by that`);
  // nothing but gravity and pushing may speed a board up
  let gain = 0, n = 0; for (let i = 0; i + 75 < S.length; i += 25) {
    const a = S[i], b = S[i + 75]; if (a.speed < 8 || b.t - a.t > 3.5) continue; n++;
    const e = (b.speed ** 2 - a.speed ** 2) / 2 / G + routeHeight(course, b.s) - routeHeight(course, a.s); if (e > 0.012 * Math.max(5, b.s - a.s) + 0.3) gain++;
  }
  const share = gain / Math.max(1, n);
  if (n > 10 && share > 0.25) refuse.push(`gains more speed than the hill gives in ${Math.round(100 * share)} % of the ride: a motor, a strong wind, or the wrong road or height`);
  else if (share > 0.08) warn.push(`gains more speed than the hill gives in ${Math.round(100 * share)} % of the ride (tailwind, or the road's height is off)`);
  const drag = airDrag(course, run, mass);
  if (drag !== null && (drag > DRAG[3] || drag < DRAG[0])) refuse.push(`rolling, he would need a drag area of ${drag.toFixed(2)} m2, which no rider has: height in the wrong unit, or a wrong weight`);
  else if (drag !== null && (drag > DRAG[2] || drag < DRAG[1])) warn.push(`rolling, he would need a drag area of ${drag.toFixed(2)} m2, unusual for a rider: check his weight, the height in the file, and the wind`);
  const away = raw.alignment?.medianLatErrM; if (away > 7) refuse.push(`lies ${away.toFixed(0)} m from the road`);
  if ((raw.longestGapS ?? 0) > 0.25) warn.push(`samples missing, up to ${raw.longestGapS} s; what happened there is not scored`);
  if (raw.samples[0].slipMiss !== undefined && raw.gyro && !raw.gyro.used) warn.push('the gyro does not follow the path (box loose or not on the board): slide angles not used');
  if (raw.samples[0].slipMiss === undefined) warn.push('no gyro check in this file: slide angles not used');
  if (raw.samples[0].slipMiss !== undefined && !raw.gyro) warn.push('no gyro in this file: slide angles not used');
  return { refuse, warn };
}

const DRAG = [0.08, 0.18, 0.58, 0.78]; // m2: below or above the outer ones a run is refused, outside the inner ones flagged
/** The drag area that explains his rolling, from height, speed and weight alone, so that physics under test can't get a recording refused.
    Rolling resistance is taken as 0.008, which gives back about the right area on made-up rides. Null with too little rolling. */
export function airDrag(course, run, mass) {
  let air = 0, lost = 0, n = 0; const S = run.samples;
  for (const p of pieces(run)) if (p.kind === 'roll') {
    const w = S.filter((q) => q.t >= p.t0 && q.t <= p.t1), a = w[0], b = w[w.length - 1], go = b.s - a.s; if (!(go > 5)) continue; n++;
    lost += mass * (G * (routeHeight(course, a.s) - routeHeight(course, b.s)) - (b.speed ** 2 - a.speed ** 2) / 2 - 0.008 * G * go); for (let i = 1; i < w.length; i++) air += 0.6 * w[i].speed ** 3 * (w[i].t - w[i - 1].t);
  }
  return n >= 5 ? lost / air : null;
}

/** How late the slide angle runs against the speed, in seconds (+: the angle comes too late), or null with too few slides. The import sets the gyro's
    delay from corners, where the board already points a little into the bend before the path follows; that alone can put it 0.1 s off. In a slide the
    board brakes when it is turned and not before, so the shift that makes braking follow the angle best is the right one. */
export function angleDelay(samples) {
  const soft = (q, w) => q.map((_, i) => { let s = 0, n = 0; for (let k = Math.max(0, i - w); k <= Math.min(q.length - 1, i + w); k++) { s += q[k]; n++; } return s / n; });
  const zones = slidesOf(samples).filter((z) => samples[z.i1].slipMiss <= 10 && z.i0 > 40 && z.i1 < samples.length - 40); if (zones.length < 3) return null;
  const turned = soft(soft(soft(samples.map((p) => Math.abs(Math.sin((p.slipDeg * Math.PI) / 180))), 2), 2), 1); let best = null; const score = [];
  for (let d = -7; d <= 7; d++) {
    let c = 0; for (const z of zones) { const a = [], b = []; for (let i = z.i0 - 15; i <= z.i1 + 15; i++) { a.push(-samples[i].foreG); b.push(turned[i + d]); } c += fit(a, b) / zones.length; }
    score.push(c); if (!best || c > best.c) best = { c, d };
  }
  const k = best.d + 7, [l, m, r] = [score[k - 1], score[k], score[k + 1]], part = l !== undefined && r !== undefined ? (l - r) / (2 * (l - 2 * m + r)) : 0; // between two samples
  return best.c > 0.7 ? (best.d + part) * 0.04 : null;
}
/** Correlation of two lists. */
function fit(a, b) { const n = a.length, ma = a.reduce((s, x) => s + x, 0) / n, mb = b.reduce((s, x) => s + x, 0) / n; let ab = 0, aa = 0, bb = 0; for (let i = 0; i < n; i++) { ab += (a[i] - ma) * (b[i] - mb); aa += (a[i] - ma) ** 2; bb += (b[i] - mb) ** 2; } return ab / Math.sqrt(aa * bb || 1); }
/** Move the slide angle earlier by `d` seconds. */
function shiftAngle(samples, d) { const q = samples.map((p) => [p.slipDeg, p.slipMiss]); samples.forEach((p, i) => { const x = Math.min(q.length - 1, Math.max(0, i + d / 0.04)), k = Math.min(q.length - 2, Math.floor(x)); p.slipDeg = q[k][0] + (q[k + 1][0] - q[k][0]) * (x - k); p.slipMiss = q[Math.round(x)][1]; }); }

// @sec: cleaning a file
/** A file without its broken lines, cut where the clock jumps: { parts: [text], notes: [what was wrong, in words] }. Lines with a value missing go. So do
    stretches where the position leaps further than the speed allows, until it leaps back: the import then sees missing samples there, which are not scored. */
export function tidy(text) {
  const lines = text.replace(/^\uFEFF/, '').replace(/"/g, '').split(/\r?\n/), at = lines.findIndex((l) => /^Record,/.test(l)); if (at < 0) return { parts: [text], notes: [] };
  const names = lines[at].split(','), col = (re) => names.findIndex((n) => re.test(n)), [T, LA, LO, V] = [/^Time/, /^Latitude/, /^Longitude/, /^Speed/].map(col), notes = [];
  const need = [LA, LO, V, col(/^Altitude/), ...[/^GyroX/, /^GyroY/, /^GyroZ/].map(col)].filter((k) => k >= 0), gyro = need.filter((k) => /^Gyro/.test(names[k]));
  const all = lines.slice(at + 1).filter(Boolean).map((l) => l.split(',')), blankGyro = gyro.length && all.every((f) => gyro.every((k) => !f[k])); if (blankGyro) for (const f of all) for (const k of gyro) f[k] = '0'; // nothing recorded: use the file without angles
  const good = all.filter((f) => f.length >= names.length && Number.isFinite(Date.parse(f[T])) && need.every((k) => f[k] !== '' && Number.isFinite(+f[k])) && (Math.abs(+f[LA]) > 0.001 || Math.abs(+f[LO]) > 0.001));
  if (good.length < all.length * 0.98) notes.push(`${Math.round(100 * (1 - good.length / all.length))} % of the lines have values missing and were left out`);
  if (good.some((f) => Math.abs(+f[LA]) > 90 || Math.abs(+f[LO]) > 180)) throw new Error('latitudes beyond 90 degrees: latitude and longitude are swapped, or not in degrees');
  const unit = /m\/s/.test(names[V]) ? 1 : /mph/i.test(names[V]) ? 0.44704 : 1 / 3.6, q = good.map((f) => ({ f, t: Date.parse(f[T]) / 1000, v: +f[V] * unit }));
  const apart = (a, b) => Math.hypot((+b.f[LA] - +a.f[LA]) * 111000, (+b.f[LO] - +a.f[LO]) * 111000 * Math.cos((+a.f[LA] * Math.PI) / 180)), leap = (a, b) => b.t > a.t && b.t - a.t < 5 && apart(a, b) > 1.5 * Math.max(a.v, b.v) * (b.t - a.t) + 1.5;
  const leaps = []; for (let i = 1; i < q.length; i++) if (leap(q[i - 1], q[i])) leaps.push(i);
  for (let k = 0; k < leaps.length; k++) {
    let end = k; while (end + 1 < leaps.length && q[leaps[end + 1]].t - q[leaps[k]].t < 10) end++; // out and back again, perhaps in several steps
    let from = leaps[k] - (end === k ? 8 : 4); while (from > 1 && q[from].v > 3 && apart(q[from - 1], q[from]) < 0.02) from--; // it stood still before the leap: a tunnel
    const to = leaps[end] + (end === k ? 8 : 4); for (let i = Math.max(0, from); i < Math.min(q.length, to); i++) q[i].out = true; k = end;
  }
  if (leaps.length) notes.push(`the position leaps ${leaps.length === 1 ? 'once' : `${leaps.length} times`} further than the speed allows; what happened there is not scored`);
  const parts = [[]]; let last = null, cuts = 0;
  for (const e of q.filter((x) => !x.out)) {
    if (last && (e.t - last.t > 5 || e.t < last.t - 0.5)) { parts.push([]); if (e.t < last.t || e.t - last.t > 600) cuts++; }
    parts[parts.length - 1].push(e.f.join(',')); last = e;
  }
  if (cuts) notes.push(`the clock jumps ${cuts === 1 ? 'once' : `${cuts} times`}; the file is cut there`);
  return { parts: parts.map((p) => [...lines.slice(0, at + 1), ...p].join('\n')), notes };
}

// @sec: loading
const hashOf = (x) => createHash('sha256').update(JSON.stringify(x)).digest('hex').slice(0, 10);
/** rider.json, with what is wrong with it said in words. */
function riderFile(dir) {
  const f = resolve(dir, 'rider.json'); if (!existsSync(f)) throw new Error(`there is no rider.json in the folder ${basename(dir)}`);
  let r; try { r = read(f); } catch (e) { throw new Error(`rider.json of ${basename(dir)} can't be read: ${e.message}`); }
  if (!(r.mass > 30 && r.mass < 200) || !r.code) throw new Error(`rider.json of ${basename(dir)} needs a code (the name that gets printed) and a mass in kg between 30 and 200`); return r;
}

/** Fingerprint of a ride by where and how fast it went, so that the same ride under another file name is found. */
const ridePrint = (raw) => createHash('sha256').update(raw.samples.filter((_, i) => i % 100 === 0).map((p) => p.speed.toFixed(1)).join()).digest('hex').slice(0, 8);

/** A ride's speeds, coarsely, to find the same ride again when it was exported in another unit or cut a little differently. */
const signature = (samples) => samples.filter((_, i) => i % 50 === 0).map((p) => +p.speed.toFixed(1));
const alike = (a, b) => Math.min(a.length, b.length) >= 8 && Math.abs(a.length - b.length) <= 2 && [-1, 0, 1].some((d) => { let s = 0, n = 0; for (let i = 0; i < a.length; i++) if (b[i + d] !== undefined) { s += Math.abs(a[i] - b[i + d]); n++; } return s / n < 0.2; });

/** All of a rider's runs: { rider, spec, roads: [{ name, track, print, course }], runs, refused, files }. Names are neutral ("B road 2, run 3"):
    dates, places and file names stay out of everything that is printed. */
export function loadRider(id, presets, { store = STORE } = {}) {
  const dir = resolve(store, id), rider = riderFile(dir), spec = boardOf(rider.gear, presets), refused = [], sets = [], texts = [], said = new Map(); let count = 0;
  for (const f of rider.files || readdirSync(dir).filter((q) => /\.csv$/i.test(q)).sort()) {
    const path = resolve(dir, f), label = `file ${++count}`;
    if (/\.json$/i.test(f)) { const d = read(path); sets.push({ track: d.track, d }); continue; }
    try {
      const { parts, notes } = tidy(readFileSync(path, 'utf8')), why = []; let kept = 0;
      for (const text of parts) {
        const d = parseCsv(text), rate = median(d.t.slice(1).map((t, i) => t - d.t[i]));
        if (rate > 0.11) why.push(`only ${(1 / rate).toFixed(0)} samples a second; 10 or more are needed, 25 is best`);
        else if (d.t.length < 500) why.push(`only ${d.t.length} usable lines`);
        else if (!descents(d).length) why.push('no ride downhill in it');
        else { texts.push({ name: `${basename(f)}#${kept++}`, text }); }
      }
      if (!kept) throw new Error([why[0], ...notes].join('; ')); for (const t of texts.slice(-kept)) said.set(t.name, notes);
    } catch (e) { refused.push({ name: label, why: [e.message] }); }
  }
  for (const [track, o] of texts.length ? importFiles(texts, gameRoads()) : []) sets.push({ track, d: { origin: [o.road.x0, o.road.y0], poly: o.makeshift ? o.road.line.poly : undefined, runs: o.runs } });
  const runs = [], roads = [], seen = [];
  for (const { track, d } of sets) {
    const course = d.poly ? lineCourse(d.poly, track) : loadTrackCourse(track), road = { name: `road ${roads.length + 1}`, track, print: d.poly ? `made ${hashOf(d.poly.map((p) => p.map((x) => x.toFixed(1))))}` : roadPrint(track), course }; roads.push(road);
    const placed = d.poly ? d.runs : placeRuns(course, d);
    placed.forEach((raw, k) => {
      const name = `${rider.code} ${road.name} run ${k + 1}`, print = ridePrint(raw), sign = signature(raw.samples);
      if (seen.some((q) => alike(q, sign))) { refused.push({ name, why: ['the same ride is already here'] }); return; } seen.push(sign);
      let run; try { run = alignRunToRoad(course, raw); } catch { refused.push({ name, why: ['is not on the road it was matched to'] }); return; }
      const from = raw.activeWindow[0], t0 = raw.samples[from].t, gyro = !!raw.gyro?.used;
      run.samples.forEach((p) => { p.slipMiss = gyro ? raw.samples[from + Math.round((p.tOrig - t0) / 0.04)]?.slipMiss ?? 99 : 99; });
      const { refuse, warn } = inspect(course, { ...run, gyro, holes: (raw.holes || []).map(([a, b]) => [a - t0, b - t0]), skip: [] }, raw, { mass: rider.mass }); warn.push(...(said.get(raw.file) || []));
      if (refuse.length) { refused.push({ name, why: refuse }); return; }
      const delay = gyro ? angleDelay(run.samples) : null;
      runs.push({ delay, gyro, name, print, sign, rider: rider.code, airC: rider.airC?.[(raw.startTime || '').slice(0, 13)] ?? null, road, course, samples: run.samples, holes: (raw.holes || []).map(([a, b]) => [a - t0, b - t0]), warn, alt: median(raw.samples.filter((p) => Number.isFinite(p.alt)).map((p) => p.alt)) || 0,
        skip: (rider.skip || []).filter((q) => q.track === track).map((q) => [q.fromM, q.toM]) });
    });
  }
  const known = runs.map((r) => r.delay).filter((d) => d !== null), usual = known.length ? median(known) : 0; // a run with too few slides to tell gets the rider's usual delay
  for (const r of runs) if (r.gyro) shiftAngle(r.samples, r.delay ?? usual);
  return { id, rider, spec, roads, runs, refused, setup: hashOf([rider.mass, rider.massRange, rider.cda, rider.gear, rider.airC, rider.skip, rider.usualAngle]) };
}

/** A new rider: his CSVs copied into the store beside a rider.json to fill in. An existing rider.json is left alone. */
export function addRider(id, files, { store = STORE } = {}) {
  if (!/^[a-z0-9-]+$/i.test(id || '')) throw new Error('the folder name may hold letters, digits and dashes only');
  if (!files.length) throw new Error('name the CSV files to take in'); for (const q of files) if (!existsSync(q)) throw new Error(`there is no file ${q}`);
  const dir = resolve(store, id), f = resolve(dir, 'rider.json'), fresh = !existsSync(f); mkdirSync(dir, { recursive: true });
  let copied = 0; for (const q of files) { const to = resolve(dir, basename(q)); if (!existsSync(to)) { copyFileSync(q, to); copied++; } }
  if (fresh) writeFileSync(f, JSON.stringify({ code: `Rider ${riders(store).length + 1}`, mass: 80, massRange: [70, 90], stance: 'regular', gear: { like: 'ryan_zm1', wheelbaseInches: 20, wheels: { name: '', diameterMm: 76, patchMm: 65, duroA: 78, lips: 'square', gramsEach: 215, rebound: 0.8 } }, airC: {}, skip: [] }, null, 2));
  return { copied, fresh, file: f };
}

/** Every rider in the store. */
export const riders = (store = STORE) => (existsSync(store) ? readdirSync(store).filter((d) => existsSync(resolve(store, d, 'rider.json'))) : []);

// @sec: what has been looked at before
/* ledger.json: { "<ride print>": { status, by: [{ when, physics }] } }. A ride is `fresh` until it is first scored with --open, `spent` after that, and
   `tuned` when numbers of the physics were chosen on it. Only fresh rides test the physics without favour, and each does it once. */
export function ledger(store = STORE) {
  const f = resolve(store, 'ledger.json'), all = existsSync(f) ? read(f) : {}, entry = (r) => all[r.print] || Object.values(all).find((e) => e.sign && alike(e.sign, r.sign));
  return { of: (r) => entry(r)?.status || 'fresh', note: (r, status, by) => { const e = entry(r) || (all[r.print] = { by: [] }); e.sign = r.sign; if (e.status !== 'tuned') e.status = status; if (by) e.by.push(by); }, save: () => writeFileSync(f, JSON.stringify(all)), all,
    learn: (r) => { const e = entry(r); if (!e || e.sign) return false; e.sign = r.sign; return true; } }; // entries from before speeds were kept
}
