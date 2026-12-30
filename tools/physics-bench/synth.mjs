/* Made-up rides with a known answer: the game's own rider goes down a made-up road, and the ride is written out the way a RaceBox would have
   recorded it: 25 times a second, a sample missing now and then, noise, the box screwed on at any angle. If the benchmark is any good, the physics
   that made the ride scores as right, and changed physics scores as wrong. No recording of a real person is needed for that. */
import { lineCourse } from '../calibration/riders.mjs';

const G = 9.81, DEG = 180 / Math.PI, clamp = (x, a, b) => Math.min(b, Math.max(a, x));
/** Repeatable random numbers, 0 to 1. */
export function dice(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/** A made-up mountain road: straights and bends every 4 m, about 9 % down. */
export function madeUpRoad(length = 2400) {
  const poly = [[0, 400, 0]]; let h = 0.3, x = 0, y = 400, z = 0;
  for (let s = 0; s < length; s += 4) {
    const k = Math.floor(s / 110), into = (s % 110) / 110, bend = into > 0.5 ? (k % 2 ? 1 : -1) * Math.sin((into - 0.5) * 2 * Math.PI) * [0.02, 0.028, 0.014, 0.034][k % 4] : 0;
    h += bend * 4; x += 4 * Math.cos(h); z += 4 * Math.sin(h); y -= 4 * (0.088 + 0.02 * Math.sin(s / 170)); poly.push([x, y, z]);
  }
  return poly;
}

/** One ride with `physics`: { rows: [{ t, x, y, z, v, psi, bank }] at 60 Hz, slides }. The rider tucks on the straights and slides before the tighter bends. */
export function rideDown(physics, poly, { seed = 1, spec, mass = 91, cda = 0.33, tweak = null, seconds = 240 } = {}) {
  const course = lineCourse(poly, 'made-up'), rnd = dice(seed), sim = physics.sim2.createSim2(course, { hardware: spec, mass, tuckCdA: cda, standCdA: 0.98 }), s = sim.s;
  tweak?.(sim.hw);
  const wish = physics.sense.freshWish(), rows = [], dir = (at) => { const i = clamp(Math.floor(at / 4), 0, poly.length - 2); return Math.atan2(poly[i + 1][2] - poly[i][2], poly[i + 1][0] - poly[i][0]); };
  const bendAt = (at) => { const e = dir(at + 4) - dir(at - 4); return Math.atan2(Math.sin(e), Math.cos(e)) / 8; };
  sim.place(poly[1][0], poly[1][2], dir(4), 7, 0.6); let hold = 0, side = 0, last = -99, slides = 0;
  for (let k = 0; k < seconds * 60; k++) {
    const q = course.projectRoute(s.x, s.z), t = k / 60; if (q.s > course.lengthM - 30) break;
    const ahead = q.s + s.speed * 0.45, e = dir(ahead) - s.h, err = Math.atan2(Math.sin(e), Math.cos(e)), tight = Math.max(...[1, 1.5, 2].map((a) => Math.abs(bendAt(q.s + s.speed * a))));
    let lean = clamp((bendAt(ahead) * s.speed * s.speed / G + 1.2 * err - 0.05 * q.lat) * 0.85, -0.9, 0.9), kick = 0, height = tight > 0.008 || Math.abs(lean) > 0.35 ? 0.4 : 0.03;
    if (!hold && t - last > 3 && s.speed * s.speed * tight / G > 0.5 && s.speed > 9.5 && Math.abs(q.lat) < 2.5) { side = Math.sign(bendAt(q.s + s.speed * 1.5)) || 1; hold = Math.round(40 + 40 * rnd()); slides++; }
    if (hold) { hold--; lean = side * 0.8; kick = 0.75 + 0.2 * rnd(); height = 0.25; if (!hold) last = t; }
    const intent = { leanTarget: lean, heightTarget: height, foreAftTarget: 0.12, twistTarget: 0, gloveIntent: height < 0.3 && hold ? 0.7 : 0, kickUrgency: kick, push: s.speed < 4 ? 1 : 0 };
    physics.sense.readWish(wish, intent, s.speed); sim.stepIntent(physics.sense.sense(intent, wish, sim.bio.s, s, physics.weights.WEIGHTS), { rhoAir: 1.17, airC: 18 });
    rows.push({ t, x: s.x, y: q.y, z: s.z, v: s.speed, psi: s.psi, slip: s.slide * DEG, s: q.s, fakie: s.fakie });
  }
  return { rows, slides };
}

/** The ride as a RaceBox CSV. `up` which gyro axis points up and its sign; `gps` noise in metres, `gyro` in degrees a second. */
export function toCsv(rows, { seed = 7, up = [2, -1], gps = 0.25, speed = 0.05, gyro = 1.5, lost = 0.02, lat0 = 37.2, lon0 = -122, start = '2020-01-01T10:00:00Z' } = {}) {
  const rnd = dice(seed), noise = () => Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(2 * Math.PI * rnd()), out = [], t0 = Date.parse(start), my = 110985, mx = 111320 * Math.cos(lat0 / DEG);
  let driftX = 0, driftY = 0, driftH = 0, j = 0;
  const end = rows[rows.length - 1].t;
  for (let i = 0; i * 0.04 < end; i++) {
    const t = i * 0.04; while (j < rows.length - 2 && rows[j + 1].t <= t) j++;
    const a = rows[j], b = rows[j + 1], f = clamp((t - a.t) * 60, 0, 1), mix = (k) => a[k] + (b[k] - a[k]) * f, turn = Math.atan2(Math.sin(b.psi - a.psi), Math.cos(b.psi - a.psi)) * 60 * DEG;
    driftX += -driftX * 0.002 + noise() * gps * 0.06; driftY += -driftY * 0.002 + noise() * gps * 0.06; driftH += -driftH * 0.002 + noise() * gps * 0.06; // GPS wanders slowly rather than jumping about
    if (rnd() < lost) continue;
    const w = [0, 1, 2].map(() => gyro * noise() * 0.3 + 0.2); w[up[0]] += -up[1] * turn; // + is a left turn seen from above, as in the recordings
    out.push([out.length + 1, new Date(t0 + i * 40).toISOString(), lat0 - (mix('z') + driftY) / my, lon0 + (mix('x') + driftX) / mx, (mix('y') + driftH).toFixed(2), ((mix('v') + speed * noise() * 0.5) * 3.6).toFixed(2), 0, 0, 1, ...w.map((q) => q.toFixed(2))].join(','));
  }
  return ['Format,RaceBox CSV', 'Track,Made up', '', 'Record,Time,Latitude,Longitude,Altitude (m),Speed (km/h),GForceX (g),GForceY (g),GForceZ (g),GyroX (deg/s),GyroY (deg/s),GyroZ (deg/s)', ...out].join('\n');
}
