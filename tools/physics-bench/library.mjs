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
export function inspect(course, run, raw, { skateboard = 33 } = {}) {
  const refuse = [], warn = [], S = run.samples, move = S.filter((p) => p.speed > 5);
  if (move.length < 500) refuse.push(`only ${Math.round(move.length / 25)} s of riding above 18 km/h`);
  const top = [...S.map((p) => p.speed)].sort((a, b) => a - b)[Math.floor(S.length * 0.995)] ?? 0;
  if (top > skateboard) refuse.push(`goes ${Math.round(top * 3.6)} km/h: a car or a motorbike, or the wrong unit`);
  // speed column against how fast the position moves
  const ratio = []; for (let i = 25; i < S.length; i += 25) if (S[i].speed > 5) ratio.push(Math.hypot(S[i].x - S[i - 25].x, S[i].z - S[i - 25].z) / (S[i].t - S[i - 25].t) / ((S[i].speed + S[i - 25].speed) / 2));
  if (ratio.length && Math.abs(median(ratio) - 1) > 0.06) refuse.push(`speed and position disagree by ${Math.round(100 * (median(ratio) - 1))} %`);
  // nothing but gravity and pushing may speed a board up
  let gain = 0, n = 0; for (let i = 0; i + 75 < S.length; i += 25) {
    const a = S[i], b = S[i + 75]; if (a.speed < 8 || b.t - a.t > 3.5) continue; n++;
    const e = (b.speed ** 2 - a.speed ** 2) / 2 / G + routeHeight(course, b.s) - routeHeight(course, a.s); if (e > 0.012 * Math.max(5, b.s - a.s) + 0.3) gain++;
  }
  const share = gain / Math.max(1, n);
  if (n > 10 && share > 0.25) refuse.push(`gains more speed than the hill gives in ${Math.round(100 * share)} % of the ride: a motor, a strong wind, or the wrong road or height`);
  else if (share > 0.08) warn.push(`gains more speed than the hill gives in ${Math.round(100 * share)} % of the ride (tailwind, or the road's height is off)`);
  const away = raw.alignment?.medianLatErrM; if (away > 7) refuse.push(`lies ${away.toFixed(0)} m from the road`);
  if ((raw.longestGapS ?? 0) > 0.25) warn.push(`samples missing, up to ${raw.longestGapS} s; what happened there is not scored`);
  if (raw.samples[0].slipMiss !== undefined && raw.gyro && !raw.gyro.used) warn.push('the gyro does not follow the path (box loose or not on the board): slide angles not used');
  if (raw.samples[0].slipMiss === undefined) warn.push('no gyro check in this file: slide angles not used');
  return { refuse, warn };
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

/** Without a leading mark some programs add, and without lines from before the box had found its satellites. */
export function tidy(text) {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/), at = lines.findIndex((l) => /^Record,/.test(l)); if (at < 0) return lines.join('\n');
  const names = lines[at].split(','), lat = names.findIndex((n) => /^Latitude/.test(n)), lon = names.findIndex((n) => /^Longitude/.test(n)), v = names.findIndex((n) => /^Speed/.test(n));
  return [...lines.slice(0, at + 1), ...lines.slice(at + 1).filter((l) => { const f = l.split(','); return [lat, lon].every((k) => f[k] && Number.isFinite(+f[k]) && Math.abs(+f[k]) > 0.001) && f[v] !== '' && Number.isFinite(+f[v]); })].join('\n');
}

// @sec: loading
/** Fingerprint of a ride by where and how fast it went, so that the same ride under another file name is found. */
const ridePrint = (raw) => createHash('sha256').update(raw.samples.filter((_, i) => i % 100 === 0).map((p) => p.speed.toFixed(1)).join()).digest('hex').slice(0, 8);

/** All of a rider's runs: { rider, spec, roads: [{ name, track, print, course }], runs, refused, files }. Names are neutral ("B road 2, run 3"):
    dates, places and file names stay out of everything that is printed. */
export function loadRider(id, presets, { store = STORE } = {}) {
  const dir = resolve(store, id), rider = read(resolve(dir, 'rider.json')), spec = boardOf(rider.gear, presets), refused = [], sets = [], texts = [];
  for (const f of rider.files || readdirSync(dir).filter((q) => /\.csv$/i.test(q)).sort()) {
    const path = resolve(dir, f), label = `file ${texts.length + refused.length + 1}`;
    if (/\.json$/i.test(f)) { const d = read(path); sets.push({ track: d.track, d }); continue; }
    try {
      const text = tidy(readFileSync(path, 'utf8')), d = parseCsv(text), rate = median(d.t.slice(1).map((t, i) => t - d.t[i]));
      if (rate > 0.11) throw new Error(`only ${(1 / rate).toFixed(0)} samples a second; 10 or more are needed, 25 is best`);
      if (d.t.length < 500) throw new Error(`only ${d.t.length} usable lines`);
      if (!descents(d).length) throw new Error('no ride downhill in it');
      texts.push({ name: basename(f), text });
    } catch (e) { refused.push({ name: label, why: [e.message] }); }
  }
  for (const [track, o] of texts.length ? importFiles(texts, gameRoads()) : []) sets.push({ track, d: { origin: [o.road.x0, o.road.y0], poly: o.makeshift ? o.road.line.poly : undefined, runs: o.runs } });
  const runs = [], roads = [], seen = new Set();
  for (const { track, d } of sets) {
    const course = d.poly ? lineCourse(d.poly, track) : loadTrackCourse(track), road = { name: `road ${roads.length + 1}`, track, print: d.poly ? 'made from the rides' : roadPrint(track), course }; roads.push(road);
    const placed = d.poly ? d.runs : placeRuns(course, d);
    placed.forEach((raw, k) => {
      const name = `${rider.code} ${road.name} run ${k + 1}`, print = ridePrint(raw);
      if (seen.has(print)) { refused.push({ name, why: ['the same ride is already here'] }); return; } seen.add(print);
      let run; try { run = alignRunToRoad(course, raw); } catch { refused.push({ name, why: ['is not on the road it was matched to'] }); return; }
      const from = raw.activeWindow[0], t0 = raw.samples[from].t, gyro = !!raw.gyro?.used;
      run.samples.forEach((p) => { p.slipMiss = gyro ? raw.samples[from + Math.round((p.tOrig - t0) / 0.04)]?.slipMiss ?? 99 : 99; });
      const { refuse, warn } = inspect(course, run, raw);
      if (refuse.length) { refused.push({ name, why: refuse }); return; }
      const delay = gyro ? angleDelay(run.samples) : null;
      runs.push({ delay, gyro, name, print, rider: rider.code, airC: rider.airC?.[(raw.startTime || '').slice(0, 13)] ?? null, road, course, samples: run.samples, holes: (raw.holes || []).map(([a, b]) => [a - t0, b - t0]), warn, alt: median(raw.samples.filter((p) => Number.isFinite(p.alt)).map((p) => p.alt)) || 0,
        skip: (rider.skip || []).filter((q) => q.track === track).map((q) => [q.fromM, q.toM]) });
    });
  }
  const known = runs.map((r) => r.delay).filter((d) => d !== null), usual = known.length ? median(known) : 0; // a run with too few slides to tell gets the rider's usual delay
  for (const r of runs) if (r.gyro) shiftAngle(r.samples, r.delay ?? usual);
  return { id, rider, spec, roads, runs, refused };
}

/** A new rider: his CSVs copied into the store beside a rider.json to fill in. An existing rider.json is left alone. */
export function addRider(id, files, { store = STORE } = {}) {
  if (!/^[a-z0-9-]+$/i.test(id)) throw new Error('the folder name may hold letters, digits and dashes only');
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
  const f = resolve(store, 'ledger.json'), all = existsSync(f) ? read(f) : {};
  return { of: (print) => all[print]?.status || 'fresh', note: (print, status, by) => { const e = all[print] || (all[print] = { by: [] }); if (e.status !== 'tuned') e.status = status; if (by) e.by.push(by); }, save: () => writeFileSync(f, JSON.stringify(all, null, 1)), all };
}
