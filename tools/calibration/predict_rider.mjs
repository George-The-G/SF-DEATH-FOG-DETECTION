/* Predicts a rider's recorded runs with sim2, changing nothing but his gear, and compares with how much he differs from himself.
   Two things are judged: speed gained over clean 3 s stretches of tuck, and speed lost in each braking slide. Every stretch starts from the
   recording 1.5 s before it; the pilot is told where he brakes, to which side, and how far to turn the board. Nothing is fitted here.
   Runs listed in `exam.json` beside the file ({ "runs": [ids] }) are left out unless --exam is given. Use that only for a final verdict,
   never to choose or tune anything.
   Usage: node tools/calibration/predict_rider.mjs <runs.json> [--gear mach1|ryan] [--wind file] [--mu x] [--peak x] [--mass kg] [--cda m2] [--aim deg|own] [--exam] [--only run] [--json] */
import { readFileSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { PRESETS, compileWheel } from '../../site/v3/game/skater/hardware.js';
import { createPolicy } from '../../spikes/controller/policy.mjs';
import { evalRollout } from './loss.mjs';
import { makeTrackingPilot } from './fit_run.mjs';
import { dragWindows } from './validity.mjs';
import { loadRuns, slidesOf } from './riders.mjs';

/** What fit_basics.mjs found for Ryan and his PolYmers wheel. */
const RYAN = { muPeak: 1.26, muSlideBase: 0.82, speedHalfV: 43.3742, crr: 0.0022, mass: 90.7, tuckCdA: 0.33 };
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

export const rms = (a) => Math.sqrt(a.reduce((s, x) => s + x * x, 0) / Math.max(1, a.length));
export const median = (a) => [...a].sort((x, y) => x - y)[a.length >> 1];

// @sec: command line
const args = process.argv.slice(2), flag = (n) => args.includes(`--${n}`), opt = (n, d) => (flag(n) ? args[args.indexOf(`--${n}`) + 1] : d);
const { course, runs: all } = loadRuns(args[0]), wf = opt('wind', ''), wind = wf && existsSync(wf) ? JSON.parse(readFileSync(wf, 'utf8')).runs : {};
const examFile = resolve(dirname(args[0]), 'exam.json'), EXAM = existsSync(examFile) ? JSON.parse(readFileSync(examFile, 'utf8')).runs : [];
const runs = all.filter((r) => (flag('only') ? r.id === opt('only') : true) && (flag('exam') || !EXAM.includes(r.id)));
const gear = opt('gear', 'mach1') === 'ryan' ? { spec: structuredClone(PRESETS.ryan_zm1), grip: { muPeak: RYAN.muPeak, muSlideBase: RYAN.muSlideBase, speedHalfV: RYAN.speedHalfV, crr: RYAN.crr } } : mach1Gear();
if (flag('mu')) gear.grip.muSlideBase = +opt('mu'); if (flag('peak')) gear.grip.muPeak = +opt('peak');
gear.spec.wheels.urethane = gear.grip;
const mass = +opt('mass', RYAN.mass), rider = { mass, tuckCdA: +opt('cda', RYAN.tuckCdA), standCdA: 0.98, gloveMaxFrac: 0.24, gloveMu: 0.18 }, aim = opt('aim', '40');
const weights = JSON.parse(readFileSync(new URL('../../spikes/controller/weights.json', import.meta.url), 'utf8')).weights;

/** The run with the angle the pilot should hold in each slide: `aim` degrees at least, or his own from the gyro. */
function asked(run, zones) {
  if (aim === 'own') return { ...run, samples: run.samples.map((p) => ({ ...p, slipDeg: Math.max(-85, Math.min(85, p.slipDeg)) })) };
  const samples = run.samples.map((p) => ({ ...p }));
  for (const z of zones) {
    const mid = run.samples[(z.i0 + z.i1) >> 1], side = Math.sign(mid.slipDeg) || 1;
    for (let i = Math.max(0, z.i0 - 5); i <= z.i1; i++) samples[i].slipDeg = side * +aim;
  }
  return { ...run, samples };
}

const out = { gear: gear.spec.id, grip: gear.grip, mass, runs: [] };
for (const run of runs) {
  const w = wind[run.id] || { windX: 0, windZ: 0, rhoAir: 1.15 }, env = { windX: w.windX, windZ: w.windZ, rhoAir: w.rhoAir, airC: w.tempC ?? 20 };
  const base = { hardware: gear.spec, riderOpts: rider, envOpts: env, recordTrace: true }, zones = slidesOf(run.samples), ask = asked(run, zones);
  const tuck = dragWindows(course, run, { env, mass: mass + 4 }).map((win) => {
    const pilot = makeTrackingPilot(course, run, { gloveDownStyle: 0 });
    const { trace } = evalRollout(course, run, (t, sim, ref) => ({ ...pilot(t, sim, ref), heightTarget: 0.03, footBrake: 0, kickUrgency: 0, push: 0 }), { ...base, tStart: Math.max(0, win.t0 - 1.5), tScoreStart: win.t0, tEnd: win.t1 });
    const a = trace[0], b = trace[trace.length - 1]; return { s: win.s, cda: win.cda, off: (b.spdSim - a.spdSim) - (b.spdReal - a.spdReal), gained: b.spdReal - a.spdReal };
  });
  const slides = zones.map((z) => {
    const t0 = run.samples[z.i0].t, t1 = run.samples[z.i1].t, pilot0 = makeTrackingPilot(course, ask), act = createPolicy(weights, 'angle'), wish = { side: 0, angle: 0, since: 0, kick: 0, left: 0 };
    const { trace } = evalRollout(course, run, (t, sim, ref) => {
      const i = pilot0(t, sim, ref), side = Math.sign(i.slideTarget || 0); if (side !== wish.side) { wish.side = side; wish.since = 0; } else wish.since++;
      wish.angle = Math.abs(i.slideTarget || 0); return act(i, wish, sim.bio.s, sim.s);
    }, { ...base, tStart: Math.max(0, t0 - 1.5), tScoreStart: t0 - 0.2, tEnd: t1 + 0.4 });
    const a = trace[0], b = trace[trace.length - 1], slid = trace.filter((q) => Math.abs(q.slipSim) > 20), real = run.samples.slice(z.i0, z.i1 + 1);
    return { s: real[0].s, v: a.spdReal, dur: t1 - t0, lost: a.spdReal - b.spdReal, off: (a.spdSim - b.spdSim) - (a.spdReal - b.spdReal), lost0: a.spdSim - b.spdSim, angle: median(real.map((p) => Math.abs(p.slipDeg))), miss: Math.abs(real[real.length >> 1].slipMiss ?? 0),
      force: median(real.map((p) => Math.hypot(p.foreG, p.sideG))), simAngle: slid.length ? median(slid.map((q) => Math.abs(q.slipSim))) : null, simForce: slid.length ? median(slid.map((q) => Math.hypot(q.latGSim, q.lonGSim))) : null };
  });
  out.runs.push({ id: run.id, tuck, slides });
}
// How much he differs from himself: the same slide in his other runs, where both begin within 15 m of each other
out.self = runs.flatMap((r, k) => slidesOf(r.samples).flatMap((z) => runs.slice(k + 1).flatMap((o) => {
  const lost = (run, q) => (run.samples[q.i0].speed - run.samples[q.i1].speed) * 3.6, near = slidesOf(o.samples).map((q) => ({ q, d: Math.abs(o.samples[q.i0].s - r.samples[z.i0].s) })).sort((x, y) => x.d - y.d)[0];
  return near && near.d < 15 ? [lost(r, z) - lost(o, near.q)] : [];
})));
if (flag('json')) console.log(JSON.stringify(out));
else {
  console.log(gear.spec.id, 'grip', JSON.stringify(gear.grip), 'mass', mass, 'aim', aim);
  const say = (name, rs) => {
    const t = rs.flatMap((r) => r.tuck), z = rs.flatMap((r) => r.slides), m = z.reduce((s, q) => s + q.lost, 0) / z.length;
    console.log(name.padEnd(14), `tuck: drag area ${median(t.map((q) => q.cda)).toFixed(2)} m2, off ${rms(t.map((q) => q.off)).toFixed(1)} (bias ${median(t.map((q) => q.off)).toFixed(1)}) km/h over 3 s, ${t.length} stretches | slides ${z.length}: lost ${median(z.map((q) => q.lost)).toFixed(1)}, sim off ${rms(z.map((q) => q.off)).toFixed(1)} (bias ${median(z.map((q) => q.off)).toFixed(1)}), the mean off ${rms(z.map((q) => q.lost - m)).toFixed(1)} km/h | force ${median(z.map((q) => q.force)).toFixed(2)} sim ${median(z.map((q) => q.simForce).filter(Boolean)).toFixed(2)} g | angle ${median(z.map((q) => q.angle)).toFixed(0)} sim ${median(z.map((q) => q.simAngle).filter(Boolean)).toFixed(0)} | slid ${z.filter((q) => q.simAngle).length}`);
  };
  for (const r of out.runs) say(r.id, [r]); if (out.runs.length > 1) say('all', out.runs);
  if (out.self.length) console.log('the same slide in two of his runs differs by', rms(out.self).toFixed(1), 'km/h, pairs', out.self.length);
}
