/* EXPERIMENT, not in the game: what a rider expects of the next moment. Good riders do not wait for the wheels to let go; they know roughly where that will be, and are already on
   the way to the pose they will hold the slide in.

   The ride is worked out by rules, so it can be worked out a little early: the same board, carried on by itself for up to `ticks`, with the thumb going on the way it is going.
   That is a guess, as a rider's is. A thumb that changes its mind changes the guess, and the pose follows. Reads the ride, changes nothing in it. */
import { createSlider } from './slide.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

/** createAhead(): see(slider, course, input, ticks) gives what show() of the slider would say that many ticks from now, plus
    in: seconds until the wheels let go, 0 once they have, Infinity if nothing is coming; time: how far ahead it looked, s. */
export function createAhead() {
  let sim = null, on = null, steer = 0, thr = 0, vs = 0, vt = 0, kept; const out = {}, input = { steer: 0, thr: 0, btn: 0 };
  return function see(now, course, i, ticks) {
    if (on !== course) { sim = createSlider(course); on = course; } Object.assign(sim.opt, now.opt); sim.load(kept = now.save(kept));
    vs += (i.steer - steer - vs) * 0.35; vt += (i.thr - thr - vt) * 0.35; steer = i.steer; thr = i.thr; // where the thumb is going, tick by tick
    const n = Math.max(1, Math.round(ticks)); let go = now.s.on ? 0 : Infinity, a = i.steer, b = i.thr, da = vs, db = vt;
    for (let t = 0; t < n; t++) { a = clamp(a + da, -127, 127); b = clamp(b + db, -127, 127); da *= 0.8; db *= 0.8; input.steer = Math.round(a); input.thr = Math.round(b); input.btn = i.btn & ~2; sim.step(input, null); if (go === Infinity && sim.s.on) go = (t + 1) / 60; }
    sim.show(out); out.in = go; out.time = n / 60; return out;
  };
}
