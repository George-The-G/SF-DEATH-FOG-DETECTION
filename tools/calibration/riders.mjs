/* Loads any rider's imported runs (racebox.mjs, import_r4w.py) with the road they were ridden on, and splits them into what he did. */
import { readFileSync } from 'node:fs';
import { loadTrackCourse, alignRunToRoad } from './loss.mjs';
import { line } from './racebox.mjs';
import { stretches } from './validity.mjs';
import { PRESETS, compileWheel } from '../../site/v3/game/skater/hardware.js';

/** A course on a makeshift road: height and slope of its middle line, no camber, no edges. */
export function lineCourse(poly, trackId) {
  const l = line(poly), projectRoute = (x, z) => { const q = l.near(x, z); return { s: q.s, lat: q.lat, y: q.y, gx: q.slope * q.tx, gz: q.slope * q.tz, dist: q.d }; };
  const at = (x, z) => ({ ...projectRoute(x, z), lift: 0, onRoad: true });
  return { trackId, poly, arc: l.arc, lengthM: l.length, projectRoute, at, y: (x, z) => at(x, z).y, makeshift: true };
}

/** { course, runs } of one imported file. Runs are aligned to the road, in sim2's terms, + to the right. */
export function loadRuns(file) {
  const d = JSON.parse(readFileSync(file, 'utf8')), course = d.poly ? lineCourse(d.poly, d.track) : loadTrackCourse(d.track);
  return { course, runs: d.runs.map((raw) => {
    const run = alignRunToRoad(course, raw), from = raw.activeWindow[0];
    if (raw.samples[0].slipMiss !== undefined) run.samples.forEach((p) => { p.slipMiss = raw.samples[from + Math.round((p.tOrig - raw.samples[from].t) / 0.04)]?.slipMiss; });
    return { ...run, startTime: raw.startTime, hasTilt: raw.tilt !== false };
  }) };
}

/** What he does at each sample: slide, tuck (fast, straight, no brake), carve (over 0.35 g to the side), push, stop, or other. */
export function moves(samples) {
  const out = samples.map((p) => (p.phase === 'brake' ? 'slide' : p.phase === 'push' || p.phase === 'stop' ? p.phase : Math.abs(p.sideG) > 0.35 ? 'carve' : p.speed > 9 && p.phase === 'ride' ? 'tuck' : 'other'));
  return out;
}

/** His slides: braking harder than 0.3 g for 0.4 s or more above 8 m/s. */
export const slidesOf = (samples) => stretches(samples, 'brake', 0.4).filter((z) => samples[z.i0].speed > 8);

/** What fit_basics.mjs found for Ryan and his PolYmers wheel. */
export const RYAN = { muPeak: 1.26, muSlideBase: 0.82, speedHalfV: 43.3742, crr: 0.0022, mass: 90.7, tuckCdA: 0.33 };
const IN = 0.0254;

/** A second rider's board. Told by George: ZM-1 trucks, 20 inch wheelbase, Venom Magnum Mach 1, 78 mm, 76A, 70 mm patch. From a shop page: sharp lips,
    268 g, offset core, "high rebound". ASSUMED: rebound 0.85, and deck, bushings, truck angles, weight, glove and tuck like Ryan's.
    The grip is Ryan's fitted grip times what the wheel table says this wheel has more. */
export function mach1Gear() {
  const s = structuredClone(PRESETS.ryan_zm1), ryan = compileWheel(s.wheels, s.bearings);
  s.id = 'mach1_zm1'; s.name = 'ZM-1 20" / Venom Magnum Mach 1'; s.deck.wheelbaseInner = 20 * IN;
  s.wheels = { ...s.wheels, name: 'Venom Magnum Mach 1 78mm 76a', diameter: 0.078, contactPatch: 0.070, duroA: 76, lipProfile: 'square', rebound: 0.85, massEach: 0.268, urethane: null };
  const w = compileWheel(s.wheels, s.bearings), more = (k) => w[k] / ryan[k];
  return { spec: s, grip: { muPeak: RYAN.muPeak * more('muPeak'), muSlideBase: RYAN.muSlideBase * more('muSlideBase'), speedHalfV: RYAN.speedHalfV, crr: RYAN.crr } };
}
