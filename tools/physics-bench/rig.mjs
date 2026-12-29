/* The board on a test rig. The rider is left out: the rig stands on the board with his weight and turns it as he did, and the wheels, trucks, air
   and slope do the rest. It is told where he starts, how fast, which way his path bends and, in a slide, how far the board is turned.
   It is never told his speed after the start. So what the board loses is the simulation's own answer. */
const LEAN = 0.38; // rad, as far as the rig tips the deck
const G = 9.81, TICK = 1 / 60, clamp = (x, a, b) => Math.min(b, Math.max(a, x));

/** The recording at time `t`, blended between samples. */
export function sampler(samples) {
  let i = 0;
  return (t) => {
    while (i > 0 && samples[i].t > t) i--;
    while (i < samples.length - 2 && samples[i + 1].t <= t) i++;
    const a = samples[i], b = samples[Math.min(samples.length - 1, i + 1)], f = b.t > a.t ? clamp((t - a.t) / (b.t - a.t), 0, 1) : 0, mix = (k) => a[k] + (b[k] - a[k]) * f;
    return { t, speed: mix('speed'), sideG: mix('sideG'), foreG: mix('foreG'), latG: mix('latG'), slipDeg: mix('slipDeg'), s: mix('s'), x: mix('x'), z: mix('z'), h: a.h + Math.atan2(Math.sin(b.h - a.h), Math.cos(b.h - a.h)) * f };
  };
}

/** Ride samples from t0 to t1 on the rig. `slide`: hold the recorded angle (`angle(t)` in degrees, + nose right); otherwise the board is free to turn and only
    steered along his path. `cda` m2, `mass` kg, `hand` share of his weight on the slide glove, `press` how hard his legs press in a slide, 1 for his plain
    weight, `tip` how far the deck leans into the slide (rad), `head` m/s of wind against him. Returns rows at 25 Hz. */
export function rideRig(physics, course, samples, { t0, t1, spec, mass, cda, rho = 1.2, airC = 18, hand = 0, press = 1, tip = 0.15, slide = false, angle = null, grip = 1, head = 0, tweak = null }) {
  const sim = physics.board.createBoardSim(course, spec), at = sampler(samples), p0 = at(t0), first = samples.find((p) => p.t >= t0), s = sim.s, hw = sim.hw;
  tweak?.(hw);
  sim.place(p0.x, p0.z, first.h, p0.speed);
  const rows = []; let extra = 0, twist = 0, hold = 0, gone = 0, then = t0, was = false;
  const run = [0]; samples.forEach((p, i) => { if (i) run.push(run[i - 1] + (p.speed + samples[i - 1].speed) / 2 * (p.t - samples[i - 1].t)); });
  const dist = (t) => { let lo = 0, hi = samples.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (samples[m].t <= t) lo = m; else hi = m; } const f = clamp((t - samples[lo].t) / Math.max(1e-6, samples[hi].t - samples[lo].t), 0, 1); return run[lo] + (run[hi] - run[lo]) * f; };
  const from = dist(t0), far = (t) => dist(t) - from;
  if (slide && angle) s.psi = first.h + (angle(t0) * Math.PI) / 180;
  for (let k = 0; k <= Math.round((t1 - t0) / TICK); k++) {
    const t = t0 + k * TICK, want = at(t);
    if (k % 2 === 0) rows.push({ t, v: s.speed, real: want.speed, side: s.latA / G, sideReal: want.sideG, fore: s.lonA / G, foreReal: want.foreG, slip: (s.slide * 180) / Math.PI, slipReal: want.slipDeg, load: s.nFL + s.nFR + s.nRL + s.nRR });
    // his path, looked up by how far the board has come, so that a wrong speed doesn't also become a wrong line
    gone += s.speed * TICK; while (then < t1 + 1 && far(then) < gone) then += TICK / 2;
    const p = at(then), e = Math.atan2(Math.sin(p.h - s.h), Math.cos(p.h - s.h)), off = -(p.x - s.x) * Math.sin(p.h) + (p.z - s.z) * Math.cos(p.h);
    const bend = (p.latG * G) / Math.max(9, p.speed * p.speed) + 0.2 * e + 0.01 * clamp(off, -2, 2), ask = bend * s.speed * s.speed, have = s.latA - G * Math.tan(s.bank), miss = ask - have, way = s.fakie ? -1 : 1;
    const turned = slide && angle ? (angle(t) * Math.PI) / 180 : 0, loose = Math.abs(s.slide) > 0.2 || Math.abs(turned) > 0.2;
    // the deck's lean that the trucks need for this bend, plus what the wheels' creep adds, built up slowly
    if (loose) extra *= 0.95; else extra = clamp(extra + clamp(miss / Math.max(9, s.speed * s.speed), -0.02, 0.02) / hw.turnGain * 0.15, -0.12, 0.12);
    const lean = loose ? tip * Math.sign(turned) * way : clamp(bend / hw.turnGain + extra, -LEAN, LEAN) * way;
    const rail = (truck, phi) => physics.hardware.bushingTorque(truck.bush, lean, 0) + 120 * (lean - phi);
    // in a slide the rig sets the board to the recorded angle to the path it is really on, and lets it go once it is straight again
    twist = 0;
    if (slide && angle) {
      const next = (angle(t + TICK) * Math.PI) / 180, held = Math.abs(turned) > 0.09 || Math.abs(next) > 0.09;
      if (held) { hold += (-s.tauYaw - hold) * 0.5; twist = hold; s.psi = s.h + turned + (s.fakie ? Math.PI : 0); s.r = s.latA / Math.max(3, s.speed) + (next - turned) / TICK; was = true; } else { if (was) s.r = s.latA / Math.max(3, s.speed); was = false; hold = 0; }
    }
    sim.step({ riderMass: mass, comHeight: 0.6, footRollTorqueF: rail(hw.front, s.phiF), footRollTorqueR: rail(hw.rear, s.phiR), footRollDamp: 30, footYawTorque: twist, yOutVel: 0, xCop: 0.04, legForceN: mass * G * (loose ? press - hand : 1),
      gloveLoadN: loose ? mass * G * hand : 0, gloveX: 0.1, gloveY: 0.5 * Math.sign(turned || 1), gloveMu: 0.18, cda: typeof cda === 'function' ? cda(s) : cda, rhoAir: rho, airC, grip, windX: -head * Math.cos(first.h), windZ: -head * Math.sin(first.h) });
  }
  return rows;
}
