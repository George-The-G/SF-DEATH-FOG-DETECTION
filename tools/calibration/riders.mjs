/* Loads any rider's imported runs (racebox.mjs, import_r4w.py) with the road they were ridden on, and splits them into what he did. */
import { readFileSync } from 'node:fs';
import { loadTrackCourse, alignRunToRoad } from './loss.mjs';
import { line } from './racebox.mjs';
import { stretches } from './validity.mjs';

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
